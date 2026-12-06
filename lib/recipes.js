/**
 * The library's third-party items as recipes (library/recipes.json), never as files from our backend: the gold reels and
 * the other library films (the frames this machine's agents and judges study: contact.jpg, sheet16.jpg, hook.jpg, a
 * technique's strip, and with the downloadFilms switch on the film itself, video.mp4), the trending tracks (for a film
 * that is no ad), the stills taken from others' films and the repositories that cannot ship. Each is made on
 * the machine that needs it, from its public source:
 *  - a film, with downloadFilms on (lib/checkpoints.js, the default) and a `download` in its recipe: its video downloaded
 *    (yt-dlp for a page, a plain https download for a file), cut as its recipe says, kept as video.mp4 for the run (lib/store.js
 *    cleanRun deletes it when the run ends) so the agents study
 *    its whole motion and sound, and its frames made from it with ffmpeg. A download that fails while its source is
 *    neither gone nor changed (a bot check, a rate limit, a refusal, a time-out, no yt-dlp here) falls back to watching;
 *  - a film otherwise: its frames WATCHED on its public page in the user's own Chrome (lib/filmView.js: screenshots at the
 *    moments each file needs);
 *  - a track: its audio downloaded with yt-dlp and cut from its `at`;
 *  - a repository: its own GitHub archive.
 * The owner's own copy of a film's video or a track (owner/media/<its library path>, kept out of the library) is used
 * before the network. Each made file is checked against what the recipe expects (seconds, frames, size and a perceptual
 * print: never a byte hash, since re-encodes and screenshots differ) and only then moved into the library. A source that
 * is gone, or that now gives something else, marks the item unavailable in state/library-unavailable.json: the readers
 * pass it over (a gold reel is then read through its study), the doctor counts it, and it is tried again after
 * DEAD_DAYS. lib/store.js is the one way in: nothing here is called but through it.
 *
 * library/recipes.json (the public items) and owner/recipes.json (the owner's private ones, same shape): {note, steps (STEPS' text, written by scripts/make-recipes.js), items: {key: recipe}, none: {path: what
 * it was}}. A key is the library path it makes: "videos/<slug>/" (a film: its `files`), "repos/<name>/" (a repository's
 * folder) or one file ("music/<mood>/<file>.mp3", "sources/..."). The fields:
 *   film   {source, get: "view", seconds, size?: "WxH" (its picture), cut?: [from, seconds] (where the film starts in its
 *           source), files: {"contact.jpg": {how, size, print}, "sheet16.jpg"|"hook.jpg"|"strip-<from>-<to>.jpg": {size, print}},
 *           download?: {source, get: "yt-dlp"|"http", fit?: "WxH@fps", video?: {seconds, frames, print}}}
 *   music  {source, at, seconds, print}                         (yt-dlp, the audio cut from `at`)
 *   still  {from: "videos/<slug>/" | the public address of a video, get: "view", at, crop?, size, print}
 *   repo   {source: "https://github.com/<o>/<r>", commit, keep: [paths, never a media file], files, print}
 */
const fs = require("fs");
const path = require("path");
const crypto = require("crypto");
const zlib = require("zlib");
const media = require("./util/media");
// (read through the module, so a test's stand-in for ffmpeg or ffprobe is the one called)
const ffmpeg = (...a) => media.ffmpeg(...a), probe = (...a) => media.probe(...a), decodePcm = (...a) => media.decodePcm(...a);
const { writeJsonAtomic } = require("./util/json");
const { STATE_DIR } = require("./util/paths");
const { removeTree } = require("./cleanup");

const FILE = path.join(require("./util/paths").LIBRARY_DIR, "recipes.json");
// The owner's private recipes (other creators' reels, trending tracks, all-rights-reserved sources): owner/ is git-ignored
// in the public repo, so a copy without this file simply has fewer recipes.
const OWNER_FILE = path.join(__dirname, "../owner/recipes.json");
const DEAD_FILE = path.join(STATE_DIR, "library-unavailable.json");
const DEAD_DAYS = 7;
// The owner's own copies of the films and tracks, kept out of the library (never committed, never in a release).
// (FACTORY_OWNER_MEDIA: the tests' own empty folder, tests/_env.js, so no test reads the owner's copies)
const OWNER = path.resolve(process.env.FACTORY_OWNER_MEDIA || path.join(__dirname, "../owner/media"));
// A film's whole download and its frames; a track's or a repository's is a fraction of it.
const TIMEOUT_MS = 12 * 60 * 1000;
const MAX_BYTES = 900 * 1024 * 1024;
// What a repository recipe may never keep: another's media is never fetched, whatever repository it sits in.
const MEDIA = /\.(mp4|m4v|mov|webm|mkv|avi|gif|mp3|m4a|wav|flac|ogg|aac|opus)$/i;

// The frames each film file shows (film seconds) and its tiles. A contact sheet is 3x3 frames, made one of three ways
// (its recipe's `how`): the gold reels' opening 4.5 s at 2 a second, the hand-made films' first 9 s at 1 a second, the
// gallery films' 9 frames spread over the whole film. The sheet is 16 frames spread over it, 4x4; the hook strip its
// first 3 s at 8 a second; a technique's strip 4 frames evenly over its stretch, 2x2 (shown beside the
// line that uses the technique). Our own films, whose videos ship, make the same files from their video (shelf.js).
const CONTACT = { opening: { input: ["-t", "4.5"], vf: "fps=2,scale=360:-2" }, first9: { input: ["-t", "9"], vf: "fps=1,scale=360:-2" }, spread: { vf: (s) => `fps=9/${s.toFixed(3)},scale=360:-1` }, tile: "3x3", q: 3 };
const SHEET = { frames: 16, width: 320, tile: "4x4", q: 4 };
const HOOK = { seconds: 3, fps: 8, q: 4, vertical: { width: 180, tile: "6x4" }, landscape: { width: 270, tile: "4x6" } };
const STRIP = { tile: 640 };
const ENCODE = ["-c:v", "libx264", "-crf", "18", "-preset", "medium", "-pix_fmt", "yuv420p"];
const STEPS = {
  download: 'with the downloadFilms switch on: get "yt-dlp": python -m yt_dlp -f "bv*+ba/b" --merge-output-format mp4 <download.source>; get "http": the file <download.source> serves. With cut [from, seconds] or download.fit "WxH@fps": ffmpeg -ss <from> -t <seconds> -i <got> -vf scale=<W>:<H>,fps=<fps> -c:v libx264 -crf 18 -preset medium -pix_fmt yuv420p -c:a aac -b:a 128k -movflags +faststart; kept as video.mp4, and each frame file made from it with ffmpeg at the moments below. A site that walls the download off, or no yt-dlp here: watched instead (view)',
  music: "for a film that is no ad: python -m yt_dlp -f ba <source>, then ffmpeg -ss <at> -t <seconds> -i <got> -vn -c:a libmp3lame -q:a 2 (a negative at: that much silence first)",
  view: "the film's public page (or the address of its video file) opened in the user's own Chrome through Claude in Chrome (lib/filmView.js), logged out of nothing and read-only: one script pauses its video, seeks it to each moment a file needs (from the recipe's cut start) and paints the frames into a grid over the page, and the session screenshots each page of the grid; the frames are cut from the screenshots and tiled. Nothing is downloaded; the screenshots stay in this machine's library",
  "contact.jpg": "3x3 tiles of the recipe's size, by its how: \"opening\" the frames at 0, 0.5 .. 4 s; \"first9\" at 0, 1 .. 8 s; \"spread\" at k x <seconds> / 9",
  "sheet16.jpg": "4x4 tiles of the recipe's size, the frames at k x <seconds> / 16",
  "hook.jpg": "the frames at 0, 0.125 .. 2.875 s, 6x4 tiles 180 px wide (a 9:16 film; else 4x6 tiles 270 px wide)",
  "strip-<from>-<to>.jpg": "the frames at <from> + k x (<to> - <from>) / 3 (k 0..3), 2x2 tiles within 640 px",
  still: "the frame at <at> of its film (or of the video at its address), cropped (<crop>: w:h:x:y in the film's picture) and scaled to <size>",
  repo: "the GitHub archive https://codeload.github.com/<owner>/<repo>/tar.gz/<commit>, only the paths in keep (never a media file)",
  check: "each made file is checked against the recipe: seconds within max(0.3 s, 2%) (a track 0.5 s or 1%), frames within max(3, 3%), size within 3%, the perceptual print (a 256-bit difference hash of the image, or of 16 frames across a video, within 25%; a track's 64-step loudness within 3 dB on average), a repository's files and the hash of their text exactly",
};

// ------------------------------------------------------------------------------------------- recipes.json

let loaded = null;
/** recipes.json's {items, none} merged with the owner's (owner/recipes.json, when it exists): {} each when there is none. */
function list(file = FILE, ownerFile = OWNER_FILE) {
  if (loaded?.file !== file || loaded.ownerFile !== ownerFile) {
    const read = (f) => { try { return JSON.parse(fs.readFileSync(f, "utf8")); } catch { return {}; } };
    const [v, o] = [read(file), read(ownerFile)];
    loaded = { file, ownerFile, items: { ...v.items, ...o.items }, none: { ...v.none, ...o.none } };
  }
  return loaded;
}

const KIND = [[/^videos\/[^/]+\/$/, "film"], [/^repos\/[^/]+\/$/, "repo"], [/^music\//, "music"], [/^sources\//, "still"]];
const kindOf = (key) => KIND.find(([re]) => re.test(key))?.[1] || null;

/** Whether film recipe `r` is downloaded here: it names a download and the downloadFilms switch is on. */
const downloads = (r) => Boolean(r?.download) && require("./checkpoints").settings().downloadFilms;

/** The library paths a recipe makes: a film's files (and its video.mp4 while it is downloaded), a repository's folder, else the one file. */
const outputs = (key, r) => (kindOf(key) === "film" ? [...Object.keys(r.files || {}), ...(downloads(r) ? ["video.mp4"] : [])].map((f) => key + f) : [key]);

/** The recipe that makes library path `rel`: [key, recipe], or null. A repository's recipe makes everything in its folder. */
function recipeOf(rel, items = list().items) {
  if (items[rel] && kindOf(rel) !== "film") return [rel, items[rel]];
  const film = /^(videos\/[^/]+\/)([^/]+)$/.exec(rel);
  if (film && (items[film[1]]?.files?.[film[2]] || (film[2] === "video.mp4" && items[film[1]]?.download))) return [film[1], items[film[1]]];
  const repo = /^(repos\/[^/]+\/)/.exec(rel);
  if (repo && items[repo[1]]) return [repo[1], items[repo[1]]];
  return null;
}

/** A recipe's id: a change to it makes its files again (how a film is had, its `download`, changes none of them). */
const idOf = (r) => `recipe:${crypto.createHash("sha256").update(JSON.stringify({ ...r, download: undefined })).digest("hex").slice(0, 16)}`;

/**
 * What a recipe does that this system never does, as lines ([] when nothing): a kind no recipe may be (a sound effect),
 * a film or still with no way to watch it, a film's video outside its `download`, a source that is not a public https
 * address, a repository that keeps a media file. scripts/release-check.js and tests/release.test.js fail on any.
 */
function offending(items = list().items) {
  const out = [];
  for (const [key, r] of Object.entries(items)) {
    const kind = kindOf(key);
    if (!kind) out.push(`${key}: no recipe makes a file of this kind`);
    else if (kind === "music") {
      if (!/^https:\/\//.test(String(r?.source || ""))) out.push(`${key}: its source is not a public https address`);
    } else if (kind === "film" || kind === "still") {
      if (r?.get !== "view") out.push(`${key}: made by "${r?.get}", not "view": every film and still can be watched on its page`);
      if (kind === "film" && r?.files?.["video.mp4"]) out.push(`${key}: lists video.mp4 among its frames: a film's video is its download's`);
      if (kind === "film" && r?.download && (!["yt-dlp", "http"].includes(r.download.get) || !/^https:\/\//.test(String(r.download.source || "")))) out.push(`${key}: its download is not yt-dlp or http from a public https address`);
      const film = kind === "still" && /^videos\//.test(String(r?.from));
      if (film && !items[r.from]) out.push(`${key}: its film ${r.from} has no recipe`);
      else if (!/^https:\/\//.test(String((kind === "film" ? r?.source : film ? items[r.from].source : r?.from) || ""))) out.push(`${key}: its source is not a public https address`);
    } else if (kind === "repo") {
      for (const p of (r?.keep || []).filter((x) => MEDIA.test(x))) out.push(`${key}: keeps ${p}, a media file`);
    }
  }
  return out;
}

// ------------------------------------------------------------------------------------------- unavailable

/** state/library-unavailable.json: {key: {why, at}}. */
function deadList(file = DEAD_FILE) {
  try { return JSON.parse(fs.readFileSync(file, "utf8")) || {}; } catch { return {}; }
}
/**
 * Whether a recipe is marked unavailable: its source gone, in the last DEAD_DAYS; its page behind a wall (a sign-in, a
 * captcha: `blocked`, most often a Chrome logged out of the site), in the last BLOCKED_HOURS. An older mark is tried again.
 */
const isDead = (key, file = DEAD_FILE, now = Date.now()) => { const d = deadList(file)[key]; return Boolean(d && now - Date.parse(d.at) < (d.blocked ? BLOCKED_HOURS * 3600e3 : DEAD_DAYS * 86400e3)); };
/** Whether a recipe's source is gone (not merely walled): its readers pass it over; a walled film stays, read through its study. */
const isGone = (key, file = DEAD_FILE, now = Date.now()) => isDead(key, file, now) && !deadList(file)[key].blocked;
// A walled page is asked again after this long: logging in to the site in Chrome lets the next try through.
const BLOCKED_HOURS = 12;
function markDead(key, why, file = DEAD_FILE, { blocked = false } = {}) {
  const all = deadList(file);
  all[key] = { why: String(why).slice(0, 300), at: new Date().toISOString(), ...(blocked ? { blocked: true } : {}) };
  try { writeJsonAtomic(file, all, { space: 1 }); } catch { /* said in the log; tried again next run */ }
}
function clearDead(key, file = DEAD_FILE) {
  const all = deadList(file);
  if (!all[key]) return;
  delete all[key];
  try { writeJsonAtomic(file, all, { space: 1 }); } catch { /* a stale mark only delays a retry */ }
}

// ------------------------------------------------------------------------------------------- our own films' frames

/** One frame-tile image of `video` at `out` (written beside it, then moved in place). */
function tile(video, out, { input = [], vf, q }) {
  fs.mkdirSync(path.dirname(out), { recursive: true });
  const part = `${out}.part.jpg`;
  try {
    ffmpeg([...input, "-i", video, "-vf", vf, "-frames:v", "1", "-q:v", String(q), part], { timeoutMs: 5 * 60 * 1000 });
    fs.renameSync(part, out);
  } finally {
    fs.rmSync(part, { force: true });
  }
  return out;
}
/** A film's 16 frames spread over the whole of it (`seconds` long), 4x4. */
const makeSheet = (video, out, seconds) => {
  if (!(seconds > 0)) throw new Error("ffprobe cannot read its duration");
  return tile(video, out, { vf: `fps=${SHEET.frames}/${seconds.toFixed(3)},scale=${SHEET.width}:-2,tile=${SHEET.tile}`, q: SHEET.q });
};
/** A film's hook strip: its first 3 s, 8 frames a second. */
const makeHook = (video, out, vertical) => { const h = vertical ? HOOK.vertical : HOOK.landscape; return tile(video, out, { input: ["-t", String(HOOK.seconds)], vf: `fps=${HOOK.fps},scale=${h.width}:-2,tile=${h.tile}`, q: HOOK.q }); };
/** A film's contact sheet, 3x3 frames, made `how` (CONTACT); `seconds` is the film's. */
function makeContact(video, out, how, seconds) {
  const c = CONTACT[how];
  if (!c || how === "tile" || how === "q") throw new Error(`no contact sheet is made "${how}"`);
  return tile(video, out, { input: c.input || [], vf: `${typeof c.vf === "function" ? c.vf(seconds) : c.vf},tile=${CONTACT.tile}`, q: CONTACT.q });
}

// ------------------------------------------------------------------------------------------- what a watched film's files show

const even = (n) => Math.max(2, 2 * Math.round(n / 2));
/** A recipe's picture as width / height (its `size`; a reel's 9:16 when it names none). */
function aspectOf(r) {
  const [w, h] = String(r?.size || "").split("x").map(Number);
  return w > 0 && h > 0 ? w / h : 9 / 16;
}
/** "strip-1.4-4.2.jpg" -> [1.4, 4.2], or null. */
const stripOf = (name) => { const m = /^strip-(\d+(?:\.\d+)?)-(\d+(?:\.\d+)?)\.jpg$/.exec(name); return m && Number(m[2]) > Number(m[1]) ? [Number(m[1]), Number(m[2])] : null; };
/** A strip's file name for the stretch [from, to]. */
const stripName = (from, to) => `strip-${Number(from.toFixed(3))}-${Number(to.toFixed(3))}.jpg`;

/**
 * What film file `name` of recipe `r` shows: {at: [film seconds, in tile order], cols, rows, w, h} (each tile w x h:
 * the recipe's size over its grid, else the step's own width at the film's shape); null for a file no step makes.
 */
function tilesOf(name, r) {
  const S = Number(r.seconds) || 0, a = aspectOf(r), spec = r.files?.[name] || {};
  // (ffmpeg's fps filter shows, for its n-th frame at `rate` a second, the last frame before (n + 1/2) / rate: just before it)
  const fps = (rate, n, upTo = S) => Array.from({ length: n }, (_, i) => Math.max(0, (i + 0.5) / rate - 0.02)).filter((t) => t < Math.min(upTo, S));
  let at, cols, rows, width;
  if (name === "contact.jpg") {
    const how = spec.how || "opening";
    at = how === "opening" ? fps(2, 9, 4.5) : how === "first9" ? fps(1, 9, 9) : fps(9 / S, 9);
    [cols, rows, width] = [3, 3, 360];
  } else if (name === "sheet16.jpg") [at, cols, rows, width] = [fps(SHEET.frames / S, 16), 4, 4, SHEET.width];
  else if (name === "hook.jpg") {
    const v = a < 1;
    [at, cols, rows, width] = [fps(HOOK.fps, 24, HOOK.seconds), v ? 6 : 4, v ? 4 : 6, v ? HOOK.vertical.width : HOOK.landscape.width];
  } else if (stripOf(name)) {
    const [from, to] = stripOf(name);
    at = [0, 1, 2, 3].map((i) => Math.min(S - 0.1, from + (i * (to - from)) / 3));
    [cols, rows, width] = [2, 2, a >= 1 ? STRIP.tile : STRIP.tile * a];
  } else return null;
  const [sw, sh] = String(spec.size || "").split("x").map(Number);
  const [w, h] = sw > 0 && sh > 0 ? [Math.round(sw / cols), Math.round(sh / rows)] : [even(width), even(width / a)];
  return { at: at.filter((t) => t >= 0), cols, rows, w, h };
}

/**
 * How recipe `key` is watched: {source, aspect, moments: [{t (source seconds), width, name, i}]}, `names` its files (a
 * film's; all of them by default); null for a recipe that is not watched. `items` finds a still's film.
 */
function viewOf(key, r, { names = null, items = list().items } = {}) {
  const kind = kindOf(key);
  if (kind === "film") {
    const from = Number(r.cut?.[0]) || 0;
    const moments = (names || Object.keys(r.files || {})).flatMap((name) => { const t = tilesOf(name, r); return t ? t.at.map((s, i) => ({ t: from + s, width: t.w, name, i })) : []; });
    return { source: r.source, aspect: aspectOf(r), moments };
  }
  if (kind === "still") {
    const film = /^videos\/[^/]+\/$/.test(String(r.from)) ? items[r.from] : null;
    if (/^videos\//.test(String(r.from)) && !film) return null;
    const base = film || { source: r.from, size: r.crop ? r.video : r.size };
    const [sw] = String(r.size || "").split("x").map(Number);
    const [cw] = String(r.crop || "").split(":").map(Number);
    const [vw] = String(base.size || "").split("x").map(Number);
    const width = sw > 0 && cw > 0 && vw > 0 ? (sw * vw) / cw : sw || 1080;
    return { source: base.source, aspect: aspectOf(base), moments: [{ t: (Number(film?.cut?.[0]) || 0) + (Number(r.at) || 0), width, name: key, i: 0 }] };
  }
  return null;
}

/** A sharp picture written to `out` as a JPEG through the filesystem, so a lock an antivirus or an indexer briefly puts on a new file (Windows) is waited out, never "unable to open for write". */
async function writeJpeg(img, quality, out) {
  const bytes = await img.jpeg({ quality }).toBuffer();
  require("./util/json").retryBusy(() => fs.writeFileSync(out, bytes));
}

/** Tiles `frames` (JPEG bytes, in tile order; a missing one stays black) `cols` x `rows`, each w x h, as a JPEG at `out`. */
async function compose(frames, { cols, rows, w, h }, out) {
  const sharp = require("sharp");
  const tiles = [];
  for (const [i, b] of frames.entries()) if (b && i < cols * rows) tiles.push({ input: await sharp(b).resize(w, h, { fit: "fill" }).toBuffer(), left: (i % cols) * w, top: Math.floor(i / cols) * h });
  await writeJpeg(sharp({ create: { width: cols * w, height: rows * h, channels: 3, background: "#000000" } }).composite(tiles), 90, out);
  return out;
}

/** A still from its frame (JPEG bytes of the whole picture): cropped by `crop` (w:h:x:y in a picture `video` px wide), scaled to `size`, at `out`. */
async function cutStill(frame, { crop, size, video }, out) {
  const sharp = require("sharp");
  let img = sharp(frame);
  if (crop) {
    const { width: W, height: H } = await sharp(frame).metadata();
    const [cw, ch, cx, cy] = String(crop).split(":").map(Number);
    const [vw, vh] = String(video || "").split("x").map(Number);
    if (!(vw > 0 && vh > 0 && cw > 0 && ch > 0)) throw new Error(`its crop ${crop} has no picture size to be read in`);
    const left = Math.round((cx / vw) * W), top = Math.round((cy / vh) * H);
    img = sharp(await img.extract({ left, top, width: Math.min(W - left, Math.round((cw / vw) * W)), height: Math.min(H - top, Math.round((ch / vh) * H)) }).toBuffer());
  }
  const [w, h] = String(size).split("x").map(Number);
  await writeJpeg(img.resize(w, h, { fit: "fill" }), 92, out);
  return out;
}

// ------------------------------------------------------------------------------------------- prints

/** An image's perceptual print: a 256-bit difference hash of it at 17x16 grey, as 64 hex digits. */
async function imagePrint(file) {
  const sharp = require("sharp");
  const data = await sharp(file).greyscale().resize(17, 16, { fit: "fill" }).raw().toBuffer();
  let hex = "";
  for (let i = 0; i < 256; i += 4) {
    let n = 0;
    for (let b = 0; b < 4; b++) { const k = i + b, y = Math.floor(k / 16), x = k % 16; n = (n << 1) | (data[y * 17 + x] < data[y * 17 + x + 1] ? 1 : 0); }
    hex += n.toString(16);
  }
  return hex;
}
/** The share of bits two prints differ in (0..1). */
function printDistance(a, b) {
  if (typeof a !== "string" || typeof b !== "string" || a.length !== b.length) return 1;
  let d = 0;
  for (let i = 0; i < a.length; i++) { let x = parseInt(a[i], 16) ^ parseInt(b[i], 16); while (x) { d += x & 1; x >>= 1; } }
  return d / (a.length * 4);
}
/** A video's print: the image print of 16 of its frames spread over it, 4x4 (made in `work`). */
async function videoPrint(video, seconds, work) {
  const out = tile(video, path.join(work, "print.jpg"), { vf: `fps=16/${seconds.toFixed(3)},scale=80:-2,tile=4x4`, q: 4 });
  try { return await imagePrint(out); } finally { fs.rmSync(out, { force: true }); }
}
/** A sound's print: its loudness in 64 equal steps, in whole dB (floor -60), joined by commas. */
function audioPrint(file) {
  const x = decodePcm(file, { sr: 8000 });
  if (!x.length) throw new Error("no sound in it");
  const n = 64, w = x.length / n, out = [];
  for (let k = 0; k < n; k++) {
    let acc = 0, c = 0;
    for (let i = Math.floor(k * w); i < Math.max(Math.floor((k + 1) * w), Math.floor(k * w) + 1) && i < x.length; i++) { acc += x[i] * x[i]; c++; }
    out.push(Math.max(-60, Math.round(10 * Math.log10(1e-9 + acc / Math.max(1, c)))));
  }
  return out.join(",");
}
/** How far two sound prints are apart: the mean dB difference once each is centred on its own mean (gain is not a difference). */
function audioDistance(a, b) {
  const p = String(a).split(",").map(Number), q = String(b).split(",").map(Number);
  if (p.length !== q.length || p.some((v) => !Number.isFinite(v)) || q.some((v) => !Number.isFinite(v))) return Infinity;
  const mean = (v) => v.reduce((s, x) => s + x, 0) / v.length;
  const [mp, mq] = [mean(p), mean(q)];
  return mean(p.map((v, i) => Math.abs(v - mp - (q[i] - mq))));
}
/** ffprobe's frame count of a video's first stream (its container's count, else counted). */
function frameCount(file) {
  const { spawnSync } = require("child_process");
  const ask = (extra) => spawnSync("ffprobe", ["-v", "error", "-select_streams", "v:0", ...extra, "-of", "csv=p=0", file], { encoding: "utf8", timeout: 120000, windowsHide: true }).stdout.trim().split(/\s|,/)[0];
  const n = Number(ask(["-show_entries", "stream=nb_frames"]));
  return n > 0 ? n : Number(ask(["-count_packets", "-show_entries", "stream=nb_read_packets"])) || 0;
}
/** A sound file's seconds (ffprobe's container duration). */
function audioSeconds(file) {
  const { spawnSync } = require("child_process");
  const s = Number(spawnSync("ffprobe", ["-v", "error", "-show_entries", "format=duration", "-of", "csv=p=0", file], { encoding: "utf8", timeout: 60000, windowsHide: true }).stdout.trim());
  return Number.isFinite(s) ? s : 0;
}
/** A repository folder's print: the sha256 of its sorted paths and their texts' hashes (line ends made \n), and its file count. */
function treePrint(files) {
  const lines = [...files.keys()].sort().map((p) => `${p}\0${crypto.createHash("sha256").update(Buffer.from(files.get(p).toString("latin1").replace(/\r\n/g, "\n"), "latin1")).digest("hex")}`);
  return { files: lines.length, print: crypto.createHash("sha256").update(lines.join("\n")).digest("hex") };
}
const sizeOf = (file) => { const p = probe(file); return `${p.width}x${p.height}`; };

// ------------------------------------------------------------------------------------------- checks

const within = (got, want, abs, rel) => Math.abs(got - want) <= Math.max(abs, rel * want);
const sizeClose = (got, want) => { const [a, b] = String(got).split("x").map(Number), [c, d] = String(want).split("x").map(Number); return c > 0 && d > 0 && within(a, c, 1, 0.03) && within(b, d, 1, 0.03); };
const PRINT_OFF = 0.25, SOUND_OFF = 3;

/**
 * What image `file` (made for `want`) misses of its recipe: "" when it passes. A value the recipe does not give is not
 * checked (a recipe written before its first view, as a new gold reel's is, names its source and steps only).
 */
async function check(file, want = {}) {
  if (want.size && !sizeClose(sizeOf(file), want.size)) return `${sizeOf(file)}, not ${want.size}`;
  const off = want.print ? printDistance(await imagePrint(file), want.print) : 0;
  return off > PRINT_OFF ? `it is ${Math.round(off * 100)}% off the recipe's print` : "";
}
/** What a downloaded video (made for `want`: {seconds, frames, print}) misses of its recipe: "" when it passes. */
async function checkVideo(file, want = {}, work) {
  const { seconds } = probe(file);
  if (!(seconds > 0)) return "ffprobe reads no duration in it";
  if (want.seconds && !within(seconds, want.seconds, 0.3, 0.02)) return `${seconds.toFixed(2)} s, not ${want.seconds}`;
  const frames = want.frames ? frameCount(file) : 0;
  if (want.frames && !within(frames, want.frames, 3, 0.03)) return `${frames} frames, not ${want.frames}`;
  const off = want.print ? printDistance(await videoPrint(file, seconds, work), want.print) : 0;
  return off > PRINT_OFF ? `its frames are ${Math.round(off * 100)}% off the recipe's` : "";
}
/** What a track (made for `want`: {seconds, print}) misses of its recipe: "" when it passes. */
function checkSound(file, want = {}) {
  const seconds = audioSeconds(file);
  if (!(seconds > 0)) return "ffprobe reads no duration in it";
  if (want.seconds && !within(seconds, want.seconds, 0.5, 0.01)) return `${seconds.toFixed(2)} s, not ${want.seconds}`;
  const off = want.print ? audioDistance(audioPrint(file), want.print) : 0;
  return off > SOUND_OFF ? `its loudness is ${off.toFixed(1)} dB off the recipe's` : "";
}

// ------------------------------------------------------------------------------------------- fetching (a repository's code)

/** Why a source is gone for good (its answer), or "" when the failure may pass (the network, a rate limit). */
function goneWhy(out) {
  const text = String(out || "");
  if (/\b(429|rate.?limit|too many requests|timed out|timeout|ETIMEDOUT|ECONNRESET|ENOTFOUND|EAI_AGAIN|network|temporar|HTTP 5\d\d|50[0-9]\b)/i.test(text)) return "";
  const m = /(HTTP (?:404|410|451)|404|not found|unavailable|removed|deleted|no longer|does not exist)/i.exec(text);
  return m ? text.split("\n").filter((l) => l.trim()).pop().slice(0, 200) : "";
}

// (FACTORY_OFFLINE=1, as the tests set it: a fetch fails as a refused connection would, and no film is watched)
const offline = () => process.env.FACTORY_OFFLINE === "1";
const io = {
  download: async (url, file, timeoutMs) => {
    if (offline()) throw new Error("offline (FACTORY_OFFLINE): connection refused");
    return require("./mediaDownload").downloadFile(url, file, { maxBytes: MAX_BYTES, timeoutMs });
  },
  /** yt-dlp (lib/util/ytdlp.js): { status, out }; { noYtDlp } when it does not run here. */
  ytDlp: async (args, timeoutMs) => {
    if (offline()) return { status: 1, out: "offline (FACTORY_OFFLINE): connection refused" };
    const ytdlp = require("./util/ytdlp");
    if (!(await ytdlp.runs())) return { status: 1, out: `yt-dlp does not run here (${ytdlp.SAID}): ${ytdlp.INSTALL}`, noYtDlp: true };
    return ytdlp.io.run(args, timeoutMs);
  },
  /** A film's frames by watching it (lib/filmView.js frames). */
  frames: async (source, moments, aspect) => {
    if (offline()) throw Object.assign(new Error("offline (FACTORY_OFFLINE): no browser"), { noBrowser: true });
    return require("./filmView").frames(source, moments, aspect);
  },
};

// A site that asks this machine to sign in or to slow down is not asked again by this process for WALL_MS: its other
// films are watched instead, its tracks wait for a later run.
const WALL_MS = 30 * 60 * 1000;
const walls = new Map();
const siteOf = (url) => { try { return new URL(url).hostname.replace(/^(www|m)\./, ""); } catch { return ""; } };

/**
 * A download's source (`source`, by yt-dlp or with `http` a plain download; `audio`: its sound only) into `work`: the
 * downloaded file's path. Throws with `gone` set when the source is gone for good, `walled` when the site walls it off
 * or yt-dlp does not run here (it may pass).
 */
async function fetchSource(source, work, { audio = false, http = false, timeoutMs }) {
  const site = siteOf(source);
  if (walls.get(site) > Date.now()) throw Object.assign(new Error(`${site} asked this machine to wait`), { walled: site });
  const walled = (out) => {
    if (!require("./util/ytdlp").WALL.test(out)) return {};
    walls.set(site, Date.now() + WALL_MS);
    return { walled: site };
  };
  fs.mkdirSync(work, { recursive: true });
  // (yt-dlp's own leftovers are never the source: a part, its download state, one format of two, a merge cut short)
  const got = () => fs.readdirSync(work).filter((f) => f.startsWith("got.") && !/\.(part|ytdl)$|\.f\d+\.|\.temp\./.test(f)).map((f) => path.join(work, f))[0];
  if (got()) return got();
  if (http) {
    const file = path.join(work, `got${path.extname(new URL(source).pathname).toLowerCase().replace(/[^.a-z0-9]/g, "") || ".bin"}`);
    try { await io.download(source, file, timeoutMs); } catch (e) { throw Object.assign(new Error(e.message), { gone: goneWhy(e.message), ...walled(e.message) }); }
    return file;
  }
  const args = ["--no-playlist", "--continue", "-f", audio ? "ba/b" : "bv*+ba/b", ...(audio ? [] : ["--merge-output-format", "mp4"]), "-o", `${path.join(work, "got").replace(/%/g, "%%")}.%(ext)s`, source];
  const res = await io.ytDlp(args, timeoutMs);
  if (res.status !== 0 || !got()) {
    const why = String(res.out || "yt-dlp wrote nothing").trim().split("\n").filter(Boolean).pop() || "yt-dlp wrote nothing";
    throw Object.assign(new Error(`yt-dlp: ${why.slice(0, 200)}`), res.noYtDlp ? { walled: "yt-dlp" } : { gone: goneWhy(res.out), ...walled(res.out) });
  }
  return got();
}

/** A technique's strip of `video` (four frames over the stretch, 2x2, each within STRIP.tile px) at `out`. */
function makeStrip(video, r, name, out) {
  const t = tilesOf(name, r);
  const tiles = t.at.map((_, k) => `[${k}:v]scale=${t.w}:${t.h},setsar=1[f${k}]`).join(";");
  ffmpeg([...t.at.flatMap((s) => ["-ss", Math.max(0, s).toFixed(3), "-i", video]), "-filter_complex", `${tiles};[f0][f1][f2][f3]xstack=inputs=4:layout=0_0|w0_0|0_h0|w0_h0`, "-frames:v", "1", "-q:v", "3", out], { timeoutMs: 60000 });
  return out;
}

// ------------------------------------------------------------------------------------------- building

/**
 * Makes recipe `key`'s files that `want` lists (library paths; default all of them) into `work`, checks each, and moves them
 * to `lib`. `ready(rel)` says a file of it is already in the library as this recipe made it; a file already in its place
 * that fits the recipe's print (a copy from before) counts as made (`kept`). A film with `download` (downloads(r)) is
 * downloaded and its frames made from its video; one whose download is walled off is watched instead, only when
 * `viewable`. A film or a still is watched only with `view` (the background viewer, lib/filmView.js); without it what is
 * left to watch is returned as `queued`. `items` finds a still's film; `owner` holds the owner's own copies. Resolves to
 * {made, kept, queued} or throws ({gone} when the source is gone for good, {mismatch} when what came is not what the
 * recipe expects, {noBrowser} when no browser is connected).
 */
async function build(key, r, { lib, work, ready = () => false, view = false, viewable = true, download = downloads(r), owner = OWNER, items = list().items, timeoutMs = TIMEOUT_MS, want = outputs(key, r) }) {
  const kind = kindOf(key);
  if (!kind) throw new Error(`${key} is no kind of recipe`);
  fs.mkdirSync(work, { recursive: true });
  const made = [], kept = [];
  const place = (from, rel) => {
    const dest = path.join(lib, rel);
    fs.mkdirSync(path.dirname(dest), { recursive: true });
    const tmp = `${dest}.${process.pid}.new`;
    // (a full disk leaves no half copy in the library)
    try {
      fs.copyFileSync(from, tmp);
      require("./util/json").retryBusy(() => fs.renameSync(tmp, dest));
    } finally {
      fs.rmSync(tmp, { force: true });
    }
    made.push(rel);
  };
  const verify = async (name, file, spec) => {
    const off = await check(file, spec);
    if (off) throw Object.assign(new Error(`${name} does not match its recipe (${off})`), { mismatch: true });
  };
  const fits = async (rel, spec) => {
    const f = path.join(lib, rel);
    const sound = kind === "music";
    if (!(sound ? r.print : spec?.print) || !fs.existsSync(f)) return false;
    if (await (sound ? Promise.resolve(checkSound(f, r)) : check(f, spec)).catch(() => "unread")) return false;
    made.push(rel);
    kept.push(rel);
    return true;
  };

  // (the owner's own copy of a made file, kept out of the library, checked as a download is)
  const ownCopy = (rel) => { const f = path.join(owner, rel); return fs.existsSync(f) ? f : null; };
  /** A film downloaded: its video (kept, or the owner's copy, or fetched and cut), then each frame file made from it. */
  async function buildDownload() {
    const d = r.download;
    const names = want.map((rel) => rel.slice(key.length));
    let video = path.join(lib, key, "video.mp4");
    // (a video from before an edit to the recipe's frames: its download is unchanged, so it is checked and kept, never fetched again)
    if (!ready(`${key}video.mp4`) && fs.existsSync(video) && !(await checkVideo(video, d.video, work).catch(() => "unread"))) {
      made.push(`${key}video.mp4`);
      kept.push(`${key}video.mp4`);
    } else if (!ready(`${key}video.mp4`)) {
      video = path.join(work, "video.mp4");
      const own = ownCopy(`${key}video.mp4`);
      if (own) fs.copyFileSync(own, video);
      else {
        const got = await fetchSource(d.source, work, { http: d.get === "http", timeoutMs });
        if (r.cut || d.fit) {
          const [w, h, fps] = d.fit ? /^(\d+)x(\d+)@([\d.]+)$/.exec(d.fit).slice(1) : [];
          ffmpeg([...(r.cut ? ["-ss", String(r.cut[0]), "-t", String(r.cut[1])] : []), "-i", got, ...(d.fit ? ["-vf", `scale=${w}:${h},fps=${fps}`] : []), ...ENCODE, "-c:a", "aac", "-b:a", "128k", "-movflags", "+faststart", video], { timeoutMs });
        } else if (path.extname(got) === ".mp4") fs.renameSync(got, video);
        else throw Object.assign(new Error(`the source gave a ${path.extname(got)} file and the recipe has no fit`), { mismatch: true });
      }
      const off = await checkVideo(video, d.video, work);
      if (off) throw Object.assign(new Error(`video.mp4 does not match its recipe (${off})`), { mismatch: true });
    }
    const { width, height, seconds } = probe(video);
    const makers = { "contact.jpg": (out) => makeContact(video, out, r.files["contact.jpg"].how || "opening", seconds), "sheet16.jpg": (out) => makeSheet(video, out, seconds), "hook.jpg": (out) => makeHook(video, out, height > width) };
    const frames = [];
    for (const n of names) if ((makers[n] || stripOf(n)) && !ready(key + n) && !(await fits(key + n, r.files[n]))) frames.push(n);
    for (const n of frames) {
      const out = path.join(work, n);
      if (makers[n]) makers[n](out);
      else makeStrip(video, r, n, out);
      await verify(n, out, r.files[n]);
    }
    // (a video downloaded only to make frames from goes with the work folder)
    if (video.startsWith(work) && want.includes(`${key}video.mp4`)) place(video, `${key}video.mp4`);
    for (const n of frames) place(path.join(work, n), key + n);
    return { made, kept, queued: [], downloaded: true };
  }

  if (kind === "music") {
    if (await fits(key, null).catch(() => false)) return { made, kept, queued: [] };
    const out = path.join(work, "out.mp3");
    const own = ownCopy(key);
    if (own) fs.copyFileSync(own, out);
    else {
      const got = await fetchSource(r.source, work, { audio: true, timeoutMs });
      const at = Number(r.at) || 0;
      ffmpeg([...(at > 0 ? ["-ss", String(at)] : []), "-i", got, ...(r.seconds ? ["-t", String(r.seconds + Math.min(0, at))] : []), "-vn", ...(at < 0 ? ["-af", `adelay=${Math.round(-at * 1000)}:all=1`] : []), "-c:a", "libmp3lame", "-q:a", "2", out], { timeoutMs });
    }
    const off = checkSound(out, r);
    if (off) throw Object.assign(new Error(`${key} does not match its recipe (${off})`), { mismatch: true });
    place(out, key);
    return { made, kept, queued: [] };
  }
  if (kind === "film" && download) {
    try {
      return await buildDownload();
    } catch (e) {
      if (e.gone || e.mismatch || !viewable) throw e;
      // (walled off, refused, timed out, or no yt-dlp here: the film is watched instead, its video left for a later run)
      want = want.filter((rel) => !rel.endsWith("/video.mp4"));
    }
  }
  if (kind === "film" || kind === "still") {
    if (r.get !== "view") throw Object.assign(new Error(`${key} is made by "${r.get}", not by watching its page`), { mismatch: true });
    const names = kind === "film" ? want.map((rel) => rel.slice(key.length)).filter((n) => tilesOf(n, r)) : [key];
    const todo = [];
    for (const n of names) if (!ready(kind === "film" ? key + n : key) && !(await fits(kind === "film" ? key + n : key, kind === "film" ? r.files[n] : r))) todo.push(n);
    if (!todo.length) return { made, kept, queued: [] };
    if (!view) return { made, kept, queued: todo };
    const how = viewOf(key, r, { names: kind === "film" ? todo : null, items });
    if (!how) throw new Error(`${key}: its film ${r.from} has no recipe`);
    const got = await io.frames(how.source, how.moments, how.aspect);
    const frameAt = (m) => got.get(Math.max(0, Math.round(m.t * 1000) / 1000));
    for (const n of todo) {
      const out = path.join(work, kind === "film" ? n : "still.jpg");
      if (kind === "film") await compose(how.moments.filter((m) => m.name === n).map(frameAt), tilesOf(n, r), out);
      else await cutStill(frameAt(how.moments[0]), { crop: r.crop, size: r.size, video: (items[r.from] || r).size || r.video }, out);
      await verify(n, out, kind === "film" ? r.files[n] : r);
    }
    for (const n of todo) place(path.join(work, kind === "film" ? n : "still.jpg"), kind === "film" ? key + n : key);
    return { made, kept, queued: [] };
  }
  // a repository: its GitHub archive at the commit, only the kept paths, unpacked whole
  const m = /^https:\/\/github\.com\/([^/]+)\/([^/#?]+?)\/?$/.exec(r.source || "");
  if (!m || !/^[0-9a-f]{7,40}$/.test(r.commit || "")) throw new Error(`${key}: its source is not a GitHub repository at a commit`);
  if ((r.keep || []).some((p) => MEDIA.test(p))) throw Object.assign(new Error(`${key} keeps a media file: refused`), { mismatch: true });
  const onDisk = (r.keep || []).every((p) => fs.existsSync(path.join(lib, key, p))) && new Map((r.keep || []).map((p) => [p, fs.readFileSync(path.join(lib, key, p))]));
  if (onDisk && r.print) { const t = treePrint(onDisk); if (t.files === r.files && t.print === r.print) return { made: [key], kept: [key], queued: [] }; }
  const got = path.join(work, "got.tar.gz");
  if (!fs.existsSync(got)) {
    try { await io.download(`https://codeload.github.com/${m[1]}/${m[2]}/tar.gz/${r.commit}`, got, timeoutMs); } catch (e) { throw Object.assign(new Error(e.message), { gone: goneWhy(e.message) }); }
  }
  const keep = new Map();
  // (an archive that does not read, or gives other files, is never read again: the next try downloads it afresh)
  try {
    const all = untar(zlib.gunzipSync(fs.readFileSync(got)));
    for (const p of r.keep || []) {
      if (!all.has(p)) throw Object.assign(new Error(`${p} is not in ${m[1]}/${m[2]} at ${r.commit}`), { mismatch: true });
      keep.set(p, all.get(p));
    }
    const t = treePrint(keep);
    if (t.files !== r.files || t.print !== r.print) throw Object.assign(new Error("its files are not the recipe's"), { mismatch: true });
  } catch (e) {
    fs.rmSync(got, { force: true });
    throw e;
  }
  const dir = path.join(lib, key);
  const tmp = `${dir.replace(/[\\/]+$/, "")}.${process.pid}.part`;
  removeTree(tmp);
  try {
    for (const [p, b] of keep) {
      const f = path.resolve(tmp, p);
      if (!f.startsWith(tmp + path.sep)) throw new Error(`${p} leaves the repository`);
      fs.mkdirSync(path.dirname(f), { recursive: true });
      fs.writeFileSync(f, b);
    }
    removeTree(dir);
    require("./util/json").retryBusy(() => fs.renameSync(tmp, dir.replace(/[\\/]+$/, "")));
  } finally {
    removeTree(tmp);
  }
  made.push(key);
  return { made, kept, queued: [] };
}

/** A tar's files (ustar, with pax and GNU long names) as a Map of path -> bytes, the archive's top folder dropped. */
function untar(buf) {
  const out = new Map();
  let i = 0, long = null, pax = null;
  while (i + 512 <= buf.length) {
    const h = buf.subarray(i, i + 512);
    if (h.every((b) => b === 0)) break;
    const str = (a, n) => h.subarray(a, a + n).toString("utf8").replace(/\0[\s\S]*$/, "");
    const size = parseInt(str(124, 12).trim() || "0", 8) || 0;
    const type = String.fromCharCode(h[156] || 48);
    const body = buf.subarray(i + 512, i + 512 + size);
    i += 512 + Math.ceil(size / 512) * 512;
    if (type === "x") { pax = /(?:^|\n)\d+ path=([^\n]*)\n/.exec(body.toString("utf8"))?.[1] || null; continue; }
    if (type === "g") continue;
    if (type === "L") { long = body.toString("utf8").replace(/\0[\s\S]*$/, ""); continue; }
    const name = pax || long || [str(345, 155), str(0, 100)].filter(Boolean).join("/");
    pax = long = null;
    if (type === "0" || type === "7") out.set(name.split("/").slice(1).join("/"), Buffer.from(body));
  }
  return out;
}

module.exports = { CONTACT, STRIP, FILE, OWNER_FILE, DEAD_FILE, DEAD_DAYS, BLOCKED_HOURS, OWNER, STEPS, TIMEOUT_MS, MEDIA, list, kindOf, downloads, outputs, recipeOf, idOf, offending, deadList, isDead, isGone, markDead, clearDead, build, fetchSource, check, untar, imagePrint, printDistance, videoPrint, audioPrint, audioSeconds, frameCount, treePrint, sizeOf, makeSheet, makeHook, makeContact, makeStrip, tilesOf, viewOf, stripOf, stripName, compose, walls, io };
