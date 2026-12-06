/**
 * The owner's example videos for one reel ("make it like this": node run.js --make --example <link or file>..., New
 * reel's example links and files), never added to the library, the store or a release. The director studies them itself
 * (the prep and build skills), as it studies the shelf's gold reels. What stays here is code:
 *  - download: a link had through yt-dlp (lib/util/ytdlp.js: a public page only, lib/captureProxy.js), at most MAX_BYTES;
 *    strips: a video's 16-frame sheet and its first 3 s frame by frame; the type study's measured word changes and
 *    their crops (typeEvents, typeFrames, typeProblems) and the caption read (captionsOf), for the gold intake;
 *  - marketPosts: the market's posts that match a run's form;
 *  - foils: the market reels a pick takes after, as ask.md names them;
 *  - a make's <make>/examples/examples.json, where one holds studies, read back (load, lines, slugs), laid into the
 *    run's frozen view of the library (into) and cleaned when the run ends (cleanRun), the study cache
 *    (state/examples/<key>/) kept KEEP_DAYS.
 */
const fs = require("fs");
const path = require("path");
const crypto = require("crypto");
const { logger } = require("./util/log");
const { ffmpeg } = require("./util/media");
const { writeJsonAtomic } = require("./util/json");
const { STATE_DIR } = require("./util/paths");

const MAX = 3;
const MAX_BYTES = 500 * 1024 * 1024;
const URL_RE = /^https?:\/\/[^\s@]+$/i;

// Bumped whenever the study prompt or its recipes change: every cached study is then made again.
const STUDY_VERSION = 2;
const CACHE = path.join(STATE_DIR, "examples");
const KEEP_DAYS = 30;
const dirOf = (c) => (c?.dir ? path.join(c.dir, "examples") : null);
const sha = (s) => crypto.createHash("sha256").update(String(s)).digest("hex");
/** A file's bytes hashed in chunks (an upload of up to MAX_BYTES), or null when it cannot be read. */
function fileHash(file) {
  let fd;
  try {
    fd = fs.openSync(file, "r");
    const h = crypto.createHash("sha256"), buf = Buffer.alloc(1 << 20);
    for (let n; (n = fs.readSync(fd, buf, 0, buf.length, null)) > 0;) h.update(buf.subarray(0, n));
    return h.digest("hex");
  } catch { return null; } finally { if (fd !== undefined) fs.closeSync(fd); }
}
/** An example's cache key: the study version with its link, or with its file's bytes (an edited upload is studied again). */
const keyOf = (src) => sha(`${STUDY_VERSION}
${URL_RE.test(src) ? src : fileHash(src) || path.resolve(src)}`).slice(0, 24);
/** An example's study folder in the cache. */
const folderOf = (e) => path.join(CACHE, e.key);
/** An example's slug: its place and its source's hash (one folder per source, read back when the same make runs again). */
const slugOf = (src, i) => `example-${i + 1}-${sha(src).slice(0, 6)}`;
const readJson = (f) => { try { return JSON.parse(fs.readFileSync(f, "utf8")); } catch { return null; } };

/** The run's examples, as its inputs step left them: [{ slug, src, title, what, hook, style, group, device, story, take, leave, ... }]. */
function load(c = require("./campaign").get()) {
  const dir = dirOf(c);
  const j = dir && readJson(path.join(dir, "examples.json"));
  return Array.isArray(j?.examples) ? j.examples : [];
}

/**
 * The make's example files measured for the target grammar (lib/mediums.js targetFilms): each one's looks and motion print
 * kept in the study cache, and the make's manifest written with them (what `load` reads back). A link is had and studied
 * by the director; a file that cannot be read is left out, the film's target then the global bar. Returns the slugs measured.
 */
function intake(c, sources) {
  const dir = dirOf(c), { looksOf } = require("./looks"), motion = require("./motionPrint");
  const made = [];
  (sources || []).forEach((src, i) => {
    if (URL_RE.test(src)) return;
    const key = keyOf(src), at = path.join(CACHE, key);
    try {
      if (!fs.existsSync(path.join(at, "breakdown.json"))) {
        const lk = looksOf(src), print = motion.printOf(src);
        if (!lk || !print) return;
        fs.mkdirSync(at, { recursive: true });
        motion.writePrint(path.join(at, "motion.json"), print);
        writeJsonAtomic(path.join(at, "breakdown.json"), { look: require("./perception").lookOf(lk) });
      }
      made.push({ slug: slugOf(src, i), src: path.basename(src), key });
    } catch (e) { logger.warn(`Factory: the example ${path.basename(src)} could not be measured (${e.message}); the reel's target is the global bar.`); }
  });
  if (dir && made.length) writeJsonAtomic(path.join(dir, "examples.json"), { examples: made });
  return made.map((e) => e.slug);
}

/** `src` (a link) downloaded by yt-dlp into `dir` as raw.<ext>: its path; throws a plain reason. */
async function download(src, dir) {
  const ytdlp = require("./util/ytdlp");
  await require("./captureProxy").assertCapturable(src);
  if (!(await ytdlp.runs())) throw new Error(`yt-dlp does not run here (${ytdlp.INSTALL} installs it)`);
  const r = await ytdlp.io.run(["--no-playlist", "-f", "bv*[height<=1920]+ba/b[height<=1920]/b", "--merge-output-format", "mp4", "--max-filesize", String(MAX_BYTES), "-o", `${path.join(dir, "raw").replace(/%/g, "%%")}.%(ext)s`, src], 10 * 60 * 1000);
  const got = fs.readdirSync(dir).filter((f) => /^raw\./.test(f) && !/\.(part|ytdl)$|\.f\d+\.|\.temp\./.test(f)).map((f) => path.join(dir, f))[0];
  if (r.status === 0 && got) return got;
  const why = String(r.out || "").trim().split("\n").pop().slice(0, 160);
  throw new Error(ytdlp.WALL.test(r.out || "") ? "the site asks this machine to sign in or to slow down" : /larger than max-filesize|File is larger/i.test(r.out || "") ? `it is over ${MAX_BYTES / 1048576} MB` : `it is private, removed or no video page (${why || "nothing was written"})`);
}

// ---- typeStudy: what a study says of the type ----------------------------------------------------------------------
// The breakdown's swaps (a part of the frame replaced in one step: a word card's word, a caption page) are a film's measured
// word changes. A study reads the type at each one from a full-size crop, so a grotesk is never called a serif and a riding
// caret or a face change is not missed, and every row it writes is pinned to a swap within TYPE_PIN_FRAMES frames, as the
// sound table is pinned to a measured onset.

/** Crops of at most this many word changes go to the reader, spread over the film. */
const TYPE_FRAMES = 16;
/** A type row's time is within this many frames of its measured swap. */
const TYPE_PIN_FRAMES = 2;
/** The crop leaves this share of the frame round a swap's box, and is at least this many px (the source's) a side. */
const TYPE_AIR = 0.08;
const TYPE_MIN_PX = 160;

/** The film's measured word changes (the breakdown's "swap" moments): [{id, at, box}], at most TYPE_FRAMES, evenly over the film. */
function typeEvents(bd) {
  const swaps = (bd?.moments || []).filter((m) => m?.kind === "swap" && Array.isArray(m.at) && Array.isArray(m.box)).map((m) => ({ id: m.id, at: m.at[0], box: m.box }));
  if (swaps.length <= TYPE_FRAMES) return swaps;
  return Array.from({ length: TYPE_FRAMES }, (_, i) => swaps[Math.round((i * (swaps.length - 1)) / (TYPE_FRAMES - 1))]).filter((x, i, all) => all.indexOf(x) === i);
}

/**
 * Each event's picture at full size into `dir` (type-<id>.jpg): the frame 2 frames after the swap (the word has landed),
 * cropped to the swap's box with air, in the source's own pixels (`size` [w, h], `fps`). { events, files }, in the events'
 * order; an event whose frame cannot be cut is left out of both.
 */
function typeFrames(video, dir, events, { size, fps }) {
  const [W, H] = size;
  const made = events.flatMap((e) => {
    const x0 = Math.max(0, Math.floor((e.box[0] - TYPE_AIR) * W)), y0 = Math.max(0, Math.floor((e.box[1] - TYPE_AIR) * H));
    const w = Math.max(TYPE_MIN_PX, Math.ceil((e.box[2] + TYPE_AIR) * W) - x0), h = Math.max(TYPE_MIN_PX, Math.ceil((e.box[3] + TYPE_AIR) * H) - y0);
    const cw = 2 * Math.floor(Math.min(w, W - x0) / 2), ch = 2 * Math.floor(Math.min(h, H - y0) / 2), file = path.join(dir, `type-${e.id}.jpg`);
    try {
      ffmpeg(["-ss", (e.at + 2 / fps).toFixed(3), "-i", video, "-frames:v", "1", "-vf", `crop=${cw}:${ch}:${x0}:${y0}`, "-q:v", "2", file], { timeoutMs: 60000 });
      return [{ e, file }];
    } catch {
      return [];
    }
  });
  return { events: made.map((m) => m.e), files: made.map((m) => m.file) };
}

/** The study call's words about the type frames (its prompt's tail), "" with no word change measured. */
const typeAsk = (events) => (events.length
  ? `TYPE EVENTS: the last ${events.length} images are full-size crops of the measured word changes, in this order, each cut 2 frames after the change: ${events.map((e) => `${e.id} at ${e.at.toFixed(2)} s`).join("; ")}.`
  : "TYPE EVENTS: no word change was measured in this film.");

/** The "## 7. Type" section the study is asked for, as its prompt words it (the same for a gold reel and an example). */
const TYPE_SECTION = `## 7. Type
(from the type frames: one row per TYPE EVENT, | time | moment | face (what is visible: serif or sans, width, weight, case, contrast of stroke) | size against the running words | entry | what carries or covers it | sound |, its moment the swap's id and its time that swap's measured time; "what carries or covers it" is the thing the word rides on or is hidden by (a caret, a bar, a matte, a flash, a cut); say "unmeasured" for what the frame does not show; with no TYPE EVENT, one sentence saying so)`;

const cellsOfRow = (l) => l.trim().replace(/^\||\|$/g, "").split("|").map((c) => c.trim());

/**
 * What in a study's "## 7. Type" breaks its pin to the measure, as lines: a row whose moment is not one of the film's word
 * changes or whose time is not that change's within TYPE_PIN_FRAMES frames, and a missing table where words changed.
 * `bd`: the breakdown ({fps}); `events`: the word changes the reader was shown (typeFrames'). [] with no word change and any section.
 */
function typeProblems(study, bd, events = typeEvents(bd)) {
  const fps = Number(bd?.fps) || 30;
  const sec = String(study).replace(/\r\n/g, "\n").split(/^## /m).find((x) => x.startsWith("7. Type"));
  if (sec === undefined) return ['it needs "## 7. Type" (between "What makes it work" and "## 8. Sound design, in full")'];
  const rows = sec.split("\n").filter((l) => l.trim().startsWith("|") && !/^\|[\s:|-]+\|$/.test(l.trim())).map(cellsOfRow);
  if (!events.length) return [];
  const col = (re) => (rows[0] || []).findIndex((c) => re.test(c.toLowerCase()));
  const ti = col(/^time/), mi = col(/^moment/);
  if (ti < 0 || mi < 0) return ['"## 7. Type" needs a table with the columns "time" and "moment" first: word changes were measured'];
  const byId = new Map(events.map((e) => [e.id, e]));
  const out = [];
  if (rows.length < 2) out.push('"## 7. Type" has no rows: its word changes were measured');
  for (const row of rows.slice(1)) {
    const e = byId.get(String(row[mi]).replace(/[^\w]/g, "")), t = Number((/\d+(?:\.\d+)?/.exec(row[ti]) || [])[0]);
    if (!e) out.push(`type row "${row[mi]}" names no measured word change (${events.map((x) => x.id).join(", ")})`);
    else if (!Number.isFinite(t) || Math.abs(t - e.at) > TYPE_PIN_FRAMES / fps + 1e-6) out.push(`type ${e.id}: its row's time ${row[ti]} is not its measured ${e.at.toFixed(2)} s (within ${TYPE_PIN_FRAMES} frames)`);
  }
  return out;
}

// A caption-like swap: a small part of the frame in its lower half, replaced as a page of words changes.
const CAPTION_AT = 0.5;
const CAPTION_MIN_SWAPS = 4;

/**
 * The captions a film's own words are set in, as measured: { words (a page's, 1-6, from the spoken words over the swaps that
 * land in the lower half of the frame while they are said), place ("band", "top" or "middle", by where the swaps' boxes
 * sit) }, or null when under CAPTION_MIN_SWAPS such swaps land in the speech (the film has none). `words`: the transcript
 * [{w, start, end}]. THE TARGET's caption defaults (lib/captions.js targetCaptions) read it from meta.json.
 */
function captionsOf(bd, words) {
  const spoken = (Array.isArray(words) ? words : []).filter((w) => Number.isFinite(w?.start) && Number.isFinite(w?.end));
  if (!spoken.length) return null;
  const from = spoken[0].start, to = spoken[spoken.length - 1].end;
  const swaps = (bd?.moments || []).filter((m) => m?.kind === "swap" && Array.isArray(m.box) && m.at[0] >= from - 0.3 && m.at[0] <= to + 0.3 && (m.box[1] + m.box[3]) / 2 >= CAPTION_AT && m.box[2] - m.box[0] < 0.95 && m.box[3] - m.box[1] < 0.3);
  if (swaps.length < CAPTION_MIN_SWAPS) return null;
  const per = Math.round(spoken.length / swaps.length);
  if (per < 1 || per > 6) return null;
  const mids = swaps.map((m) => (m.box[1] + m.box[3]) / 2).sort((a, b) => a - b), mid = mids[Math.floor(mids.length / 2)];
  return { words: per, place: mid >= 0.62 ? "band" : mid <= 0.38 ? "top" : "middle" };
}

// The market's posts a make studies beside the owner's examples (marketPosts), at most.
const MARKET_MAX = 2;

/**
 * The market's posts that match the run's form: the outliers of state/market.json (lib/research.js evidence: the
 * competitor reels that beat their account's typical views) whose words share the form's own (its name and what it is),
 * the best fit first, then the biggest ratio, at most MARKET_MAX, none the owner gave. Each is { src, why }.
 * shortcut: a word overlap with the form's description, not a reading of the post; upgrade to the study's own verdict.
 */
function marketPosts(c = require("./campaign").get(), { evidence = require("./research").evidence() } = {}) {
  const outliers = Array.isArray(evidence?.outliers) ? evidence.outliers : [];
  if (!outliers.length) return [];
  const form = require("./forms").formFor(c);
  const stems = (t) => new Set((String(t || "").toLowerCase().match(/\p{L}{5,}/gu) || []).map((w) => w.slice(0, 5)));
  const want = stems(`${form.name.replace(/-/g, " ")} ${form.is}`);
  const given = new Set(c?.examples || []);
  return outliers
    .filter((o) => URL_RE.test(String(o?.url || "")) && !given.has(o.url) && o.ratio >= require("./research").MIN_RATIO)
    .map((o) => ({ o, fit: [...stems([o.format, o.firstFrame, o.captionHook, o.why, o.angle].join(" "))].filter((w) => want.has(w)).length }))
    .filter((x) => x.fit > 0)
    .sort((a, b) => b.fit - a.fit || b.o.ratio - a.o.ratio)
    .slice(0, MARKET_MAX)
    .map(({ o }) => ({ src: o.url, why: `a competitor's reel at ${o.ratio}x its account's typical views${o.why ? `: ${String(o.why).slice(0, 200)}` : ""}` }));
}

/** The examples' lines for WHAT THE OWNER GAVE (lib/inputs.js block); [] for none. */
function lines(c) {
  return load(c).map((e) => `- ${e.slug} (${e.src}): an example to make this reel like (study only: never its footage, words or marks).${e.what ? ` ${e.what}` : ""}${e.device ? ` Its move: ${e.device}` : ""}${e.story ? ` Its story: ${e.story}` : ""}${e.take?.length ? ` Take: ${e.take.join("; ")}.` : ""}${e.leave?.length ? ` Leave: ${e.leave.join("; ")}.` : ""}`);
}

/** The examples' slugs, in the owner's order (the film agent's references and the concept sheets take them first). */
const slugs = (c) => load(c).map((e) => e.slug);

/**
 * The market reels a pick takes after (a request's `market`, lib/make.js requestOf: [{ url, why }]), one "<url> (<why>)"
 * each for ask.md's system's pick: their subject, story and structure retold, never their words, footage or look; [] for none.
 */
const foils = (market) => (Array.isArray(market) ? market : []).filter((m) => m?.url).map((m) => `${m.url} (${m.why})`);

/**
 * The run's examples laid into its frozen view of the library (`lib`): each folder into videos/ (its media linked, its
 * notes copied) and its film at the head of the view's shelf. Never into the library itself. Returns the slugs laid in.
 */
function into(lib, c = require("./campaign").get()) {
  const library = require("./library");
  const list = load(c).filter((e) => e.key && fs.existsSync(path.join(folderOf(e), "study.md")));
  if (!list.length || path.resolve(lib) === path.resolve(library.HOME)) return [];
  for (const e of list) {
    const from = folderOf(e), to = path.join(lib, "videos", e.slug);
    fs.mkdirSync(to, { recursive: true });
    for (const f of fs.readdirSync(from)) {
      const [a, b] = [path.join(from, f), path.join(to, f)];
      if (!fs.statSync(a).isFile() || fs.existsSync(b)) continue;
      if (/\.(json|md)$/i.test(f)) fs.copyFileSync(a, b);
      else try { fs.linkSync(a, b); } catch { fs.copyFileSync(a, b); }
    }
  }
  const file = path.join(lib, "shelf.json");
  const shelf = readJson(file) || { films: [], negative: [] };
  const mine = new Set(list.map((e) => e.slug));
  shelf.films = [...list.map((e) => ({ slug: e.slug, group: e.group, device: e.device, serves: ["concept", "film"], vertical: e.vertical === true, example: true })), ...(shelf.films || []).filter((f) => !mine.has(f?.slug))];
  writeJsonAtomic(file, shelf, { space: 2 });
  logger.info(`Factory: the owner's ${list.length} example(s) lead this run's shelf (${[...mine].join(", ")}).`);
  return [...mine];
}

/**
 * The run that used the examples has ended: their sound stems go; their videos, studies and frames stay in the cache,
 * and cache folders no make has used for KEEP_DAYS go whole. Returns how many were deleted.
 */
function cleanRun(c = require("./campaign").get()) {
  const { removeTree } = require("./cleanup");
  let n = 0;
  for (const e of load(c).filter((x) => x.key)) {
    const p = path.join(folderOf(e), "stems");
    if (fs.existsSync(p)) { removeTree(p); n++; }
  }
  const old = Date.now() - KEEP_DAYS * 86400000;
  for (const d of fs.existsSync(CACHE) ? fs.readdirSync(CACHE) : []) {
    const p = path.join(CACHE, d);
    if (fs.statSync(p).mtimeMs < old) { removeTree(p); n++; }
  }
  if (n) logger.info(`Factory: deleted ${n} example stem folder(s) and study cache folder(s) unused for ${KEEP_DAYS} days.`);
  return n;
}

module.exports = { load, intake, download, marketPosts, typeEvents, typeFrames, typeAsk, typeProblems, captionsOf, TYPE_SECTION, lines, slugs, foils, into, cleanRun, slugOf, keyOf, folderOf, CACHE, MAX, MAX_BYTES, MARKET_MAX };
