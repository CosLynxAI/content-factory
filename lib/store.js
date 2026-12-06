/**
 * The library's large files, through one path on every machine. Every run takes the same path (no switch,
 * no "use what is on disk"), so the bench and every agent see exactly what an install gets. Two kinds:
 *  - a FILE that is ours or freely licensed (library/store.json: {bytes, sha256}; library/release.json and shippable()
 *    say which may ship): downloaded from the public GitHub Release `library` of the repo, GET
 *    <config.machine.libraryStore>/<sha256> (each asset is named by its file's sha256; no key), kept only when its size and
 *    sha256 match. A repository travels as one bundle (repos/<name>.json.gz: every file, base64, in one gzipped JSON)
 *    unpacked into library/repos/<name>/.
 *  - a RECIPE for every third-party item (library/recipes.json, lib/recipes.js): never a file of ours to send, but made
 *    here from its public source: a film downloaded with its frames made from it (the downloadFilms switch), else its
 *    frames (and a still from one) made by watching its public page in the user's own Chrome (lib/filmView.js), in a
 *    background process the run never waits for (a film not watched yet is read through its study); a trending track
 *    downloaded (never for an ad: lib/campaign.js ad); a repository's code from its GitHub archive. Each is checked against the
 *    recipe. One whose source is gone is marked unavailable and passed over; a run never fails on it.
 * A film's video and a trending track's recording are the run's own: each is noted with the run that had it (the make's
 * launcher, FACTORY_RUN_PID, whose verbs each run in a process of their own; else the process itself) in
 * state/run-downloads.json and deleted when that run ends (cleanRun, lib/directorSession.js direct), its frames and
 * catalogs kept; the next reel that picks the film or the track has it again. The owner's own copies (owner/media) are never touched.
 * Each is had the first time a run needs it, at its own path under library/, and recorded in state/library-downloads.json
 * ({path: its sha256, or its recipe's id}). A file counts only once recorded: a recipe's only once this machine made it from
 * the recipe; a store file whose bytes on disk are already the listed ones is recorded as it is (they are the bytes the
 * release serves). An update that changes a listed sha256 or a recipe has it again. library/recipes.json's `none` lists
 * third-party items with no public source left: no machine uses them.
 */
const fs = require("fs");
const path = require("path");
const crypto = require("crypto");
const zlib = require("zlib");
const os = require("os");
const { execFileSync } = require("child_process");
const config = require("../config");
const recipes = require("./recipes");
const { logger } = require("./util/log");
const { writeJsonAtomic, retryBusy } = require("./util/json");
const { removeTree } = require("./cleanup");
const { STATE_DIR } = require("./util/paths");
const { Readable } = require("stream");
const { pipeline } = require("stream/promises");

const LIB = require("./util/paths").LIBRARY_DIR;
const MANIFEST = path.join(LIB, "store.json");
const BUNDLE = /^repos\/([^/]+)\.json\.gz$/;
const AUDIO = /\.(mp3|m4a|wav|flac|ogg|aac)$/i;
// A download's time-out: 10 minutes, or the file's time at 200 KB/s (a slow line) when that is longer (a 224 MB model).
// (whole milliseconds: AbortSignal.timeout throws on a fraction, which every file over 120 MB gave)
const timeoutMs = (bytes) => Math.max(10 * 60 * 1000, Math.ceil((Number(bytes) || 0) / 200));

/** A store.json's files ({} when there is none). */
const filesIn = (file) => { try { return JSON.parse(fs.readFileSync(file, "utf8")).files || {}; } catch { return {}; } };

const RELEASE = path.join(LIB, "release.json");
const SHIP = new Set(["keep", "attribution"]);
let verdictList = null;
/** library/release.json's verdicts: {"sfx/a.mp3" or a folder "music/": {verdict, licence, licenceFile, credit, source}}; {} when there is none. */
function verdicts() {
  if (!verdictList) { try { verdictList = JSON.parse(fs.readFileSync(RELEASE, "utf8")).verdicts || {}; } catch { verdictList = {}; } }
  return verdictList;
}

/** A library path's verdict as {key, verdict, ...}: its own entry, else the longest folder entry ("music/") it sits in; null for none. */
function verdictOf(rel, list = verdicts()) {
  if (list[rel]) return { key: rel, ...list[rel] };
  let best = "";
  for (const k of Object.keys(list)) if (k.endsWith("/") && rel.startsWith(k) && k.length > best.length) best = k;
  return best ? { key: best, ...list[best] } : null;
}

// A gold reel is a creator's post: only our own study of it (meta.json, study.md, motion.json, breakdown.json, sound.json) is ever
// ours to send, whatever release.json says; its video, hook strip, sheets, watch strips, any other frame and prompt.md
// (the owner's raw notes, which quote the creator) never are: they come from its recipe.
const CREATORS_OWN = /^videos\/gold-[^/]+\/(?!(meta|motion|breakdown|sound)\.json$|study\.md$)/;

/** Whether a library path is ours to send (the backend, a release): its verdict is keep or attribution (no verdict: never), and it is not a gold reel's own media. */
const shippable = (rel, list) => !CREATORS_OWN.test(rel) && SHIP.has(verdictOf(rel, list)?.verdict);

let files = null;
/** library/store.json's files: {"models/m.onnx": {bytes, sha256}, ...}; {} when there is none. */
function manifest() {
  if (!files) files = filesIn(MANIFEST);
  return files;
}

/** Where a call looks: the library folder, the store's files, the recipes, the store's address, and the state files (the tests pass their own). */
const here = (o = {}) => o.resolved ? o : ({
  resolved: true,
  lib: o.lib || LIB,
  files: o.files || manifest(),
  items: o.items || recipes.list().items,
  none: o.none || recipes.list().none,
  at: o.at ?? config.machine.libraryStore,
  gotFile: o.gotFile || (o.lib && o.lib !== LIB ? path.join(o.lib, ".downloaded.json") : path.join(STATE_DIR, "library-downloads.json")),
  deadFile: o.deadFile || (o.lib && o.lib !== LIB ? path.join(o.lib, ".unavailable.json") : recipes.DEAD_FILE),
  workDir: o.workDir || (o.lib && o.lib !== LIB ? path.join(o.lib, ".work") : path.join(STATE_DIR, "recipe-work")),
  owner: o.owner || (o.lib && o.lib !== LIB ? path.join(o.lib, ".owner") : null),
  runFile: o.runFile || (o.lib && o.lib !== LIB ? path.join(o.lib, ".run-downloads.json") : path.join(STATE_DIR, "run-downloads.json")),
  timeoutMs: o.timeoutMs,
});

/** A library path ("music/calm/x.mp3") on disk; throws for one that would land outside the library. */
function localPath(rel, lib = LIB) {
  const p = path.resolve(lib, rel);
  if (!p.startsWith(lib + path.sep)) throw new Error(`${rel} is outside the library`);
  return p;
}

const sha256 = (buf) => crypto.createHash("sha256").update(buf).digest("hex");
/** A file's sha256, read in parts (a 224 MB model never sits in memory whole). */
function fileSha(file) {
  const h = crypto.createHash("sha256");
  const fd = fs.openSync(file, "r");
  try {
    const buf = Buffer.alloc(1 << 20);
    for (let n; (n = fs.readSync(fd, buf, 0, buf.length, null)) > 0;) h.update(buf.subarray(0, n));
  } finally {
    fs.closeSync(fd);
  }
  return h.digest("hex");
}

// (in state/, never in the library: the library guard moves a file new to the library during a film into quarantine)
const gotLists = new Map();
/** What this machine has in `w.lib` through the store: {rel: sha256 or recipe id}. */
function got(w) {
  if (!gotLists.has(w.gotFile)) { let v = {}; try { v = JSON.parse(fs.readFileSync(w.gotFile, "utf8")) || {}; } catch { /* none yet */ } gotLists.set(w.gotFile, v); }
  return gotLists.get(w.gotFile);
}
/** Records what a library path now holds (read again first: another process may have recorded one meanwhile). Never fatal. */
function markGot(w, rel, id) {
  gotLists.delete(w.gotFile);
  const list = got(w);
  list[rel] = id;
  try { writeJsonAtomic(w.gotFile, list, { space: 0 }); } catch { /* had again next time */ }
}

// ------------------------------------------------------------------------------------------- the run's own downloads

/** Whether library path `rel` (made by recipe `key`) is a downloaded recording: a film's video, a trending track. */
const runMedia = (key, rel) => recipes.kindOf(key) === "music" || /\/video\.mp4$/.test(rel);
const readRun = (w) => { try { return JSON.parse(fs.readFileSync(w.runFile, "utf8")) || []; } catch { return []; } };
// (the run a download is for: a make's launcher hands its pid to every verb its session runs; a process on its own is its own run)
const runPid = () => Number(process.env.FACTORY_RUN_PID) || process.pid;
/** Notes what this run downloaded (a library path, `rel`, or a recipe's work folder, `work`): deleted when its run ends. */
function noteRun(w, entry) {
  const list = readRun(w);
  const pid = runPid();
  if (list.some((e) => e.rel === entry.rel && e.work === entry.work && e.pid === pid)) return;
  list.push({ ...entry, pid, at: Date.now() });
  try { writeJsonAtomic(w.runFile, list, { space: 0 }); } catch { /* the next run's clean finds the file on disk only by the list: a note lost leaves one video */ }
}
// An entry of a process this long gone is a crashed run's, whoever holds its pid now (Windows gives it to the next).
const RUN_STALE_MS = 24 * 3600 * 1000;
const alive = (pid) => { try { process.kill(pid, 0); return true; } catch (e) { return e.code === "EPERM"; } };
/**
 * Deletes what a run downloaded once it ends: every video.mp4 and recording this process noted, and those of a run that
 * died (its process gone, or a day old), with the recipes' work folders of their downloads; another live run's stay,
 * and so does one another live run noted too (it picked the same film, or makes it now). A film's frames, the catalogs
 * and the owner's own copies are never touched. Never throws; returns the paths deleted.
 */
function cleanRun(o, { pid = process.pid, now = Date.now() } = {}) {
  const w = here(o);
  const list = readRun(w);
  const mine = (e) => e.pid === pid || !alive(e.pid) || now - (e.at || 0) > RUN_STALE_MS;
  const theirs = new Set(list.filter((e) => !mine(e)).flatMap((e) => [e.rel, e.work]).filter(Boolean));
  const gone = [];
  for (const e of list.filter((x) => mine(x) && !theirs.has(x.rel) && !theirs.has(x.work))) {
    try {
      if (e.rel) {
        const f = localPath(e.rel, w.lib);
        if (fs.existsSync(f)) { fs.rmSync(f, { force: true }); gone.push(e.rel); }
        gotLists.delete(w.gotFile);
        const was = got(w);
        if (e.rel in was) { delete was[e.rel]; try { writeJsonAtomic(w.gotFile, was, { space: 0 }); } catch { /* the file is gone: ready() reads the disk */ } }
      }
      if (e.work) removeTree(e.work);
    } catch (err) { logger.warn(`Factory library: ${e.rel || e.work} was not deleted after the run (${err.message}).`); }
  }
  try { writeJsonAtomic(w.runFile, list.filter((e) => !mine(e)), { space: 0 }); } catch { /* cleaned again next run */ }
  if (gone.length) logger.info(`Factory library: deleted the ${gone.length} film(s) and recording(s) this run downloaded (${gone.map((r) => r.split("/").slice(-2).join("/")).join(", ")}); their frames stay.`);
  return gone;
}

/** The recipe that makes `rel` in `w`: [key, recipe] or null. */
const recipeOf = (rel, w) => recipes.recipeOf(rel, w.items);
/** A repository's store entry: its bundle's path, or its recipe's key. */
const repoKey = (name, w) => (w.files[`repos/${name}.json.gz`] ? `repos/${name}.json.gz` : w.items[`repos/${name}/`] ? `repos/${name}/` : null);

const adopted = new Set();
/**
 * Whether a library path is ready to read: a store file or a repository bundle recorded with its listed sha256 (or on
 * disk with exactly those bytes, recorded then), a recipe's file recorded as made from that recipe; a path in
 * recipes.json's `none`, never; anything else the store does not hold (a note, your own track), when it is on disk.
 */
function ready(rel, o) {
  const w = here(o);
  const repo = /^repos\/([^/]+)(\/|$)/.exec(rel)?.[1];
  const id = repo ? repoKey(repo, w) : rel;
  if (w.none[rel]) return false;
  const disk = localPath(repo ? `repos/${repo}` : rel, w.lib);
  if (!fs.existsSync(disk)) return false;
  const r = recipeOf(id || rel, w);
  if (r) return got(w)[r[0] === id ? id : rel] === recipes.idOf(r[1]);
  const e = id && w.files[id];
  if (!e) return true;
  if (got(w)[id] === e.sha256) return true;
  // (a store file this machine never recorded: its bytes are the backend's when their sha256 is the listed one)
  if (adopted.has(`${w.gotFile}|${id}`)) return false;
  adopted.add(`${w.gotFile}|${id}`);
  try {
    if ((repo ? sha256(pack(disk)) : fileSha(disk)) !== e.sha256) return false;
  } catch { return false; }
  markGot(w, id, e.sha256);
  return true;
}

/** Whether the store holds a library path: a store file, a recipe's, or a path inside a stored repository (its bundle or its recipe). */
const stored = (rel, o) => { const w = here(o); const repo = /^repos\/([^/]+)\//.exec(rel)?.[1]; return Boolean(w.files[rel] || recipeOf(rel, w) || (repo && repoKey(repo, w))); };

/** Whether a recipe's file is marked unavailable, its source gone: the readers pass it over (one behind a sign-in wall stays, read through its study). */
const dead = (rel, o) => { const w = here(o); const r = recipeOf(rel, w); return Boolean(r && recipes.isGone(r[0], w.deadFile)); };

/** Whether a library path can be had: ready, or the store holds it (a recipe not marked unavailable). */
const has = (rel, o) => { const w = here(o); return ready(rel, w) || (stored(rel, w) && !dead(rel, w)); };

/** A store file's address at the release `at` (config.machine.libraryStore): the asset is named by the file's sha256. */
const urlOf = (sha, at = config.machine.libraryStore) => `${String(at).trim().replace(/\/+$/, "")}/${sha}`;

// A store that refused (401, 403), or is down (503) or out of reach: not asked again for a short
// while, BACKOFF_MS doubling up to BACKOFF_MAX_MS while it stays so (one warning each time), and asked as usual once a
// download goes through, so a store back up is used within minutes, never after the run.
const backoff = new Map();
const BACKOFF_MS = 30 * 1000;
const BACKOFF_MAX_MS = 5 * 60 * 1000;
// The last refusal by the store, per store: waiting never mends it (lib/store.js ensureCore).
const refusals = new Map();
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

/**
 * A store file's bytes, checked against store.json; throws on a network error or a mismatch (`final`: not tried again).
 * They come through a part file named for their sha256 beside the file: a download cut off (a deploy of the backend
 * mid-sync, a dropped line) goes on from where it stopped with an HTTP Range, the next try or the next run.
 */
async function fetchChecked(rel, w) {
  const want = w.files[rel];
  const part = `${path.join(w.lib, rel)}.${want.sha256.slice(0, 16)}.download`;
  let have = 0;
  try { have = fs.statSync(part).size; } catch { /* none yet */ }
  if (have >= want.bytes) { fs.rmSync(part, { force: true }); have = 0; }
  const res = await fetch(urlOf(want.sha256, w.at), { headers: have ? { Range: `bytes=${have}-` } : {}, signal: AbortSignal.timeout(timeoutMs(want.bytes - have)) });
  if (res.status === 401 || res.status === 403) {
    throw Object.assign(new Error(`the library store refused the download (HTTP ${res.status}): GitHub may be limiting this address, or the library release is gone; run npm run doctor`), { final: true, down: true, refused: true });
  }
  if (res.status === 404) throw Object.assign(new Error("the library store does not hold it (HTTP 404)"), { final: true });
  // (a busy backend says when to come back; 503 is the licence check or the store being down: later, never now; a
  // gateway's 502 or 504 is tried once more first)
  if (res.status === 429) { await sleep(Math.min(60, Number(res.headers.get("retry-after")) || 30) * 1000); throw new Error("HTTP 429"); }
  if ([502, 503, 504].includes(res.status)) throw Object.assign(new Error(`the library store is down for now: HTTP ${res.status}`), { final: res.status === 503, down: true });
  if (!res.ok) {
    // (416: the part is not a start of these bytes; the next try starts over)
    if (res.status === 416) fs.rmSync(part, { force: true });
    throw new Error(`HTTP ${res.status}`);
  }
  const goesOn = res.status === 206 && (res.headers.get("content-range") || "").startsWith(`bytes ${have}-`);
  if (res.status === 206 && !goesOn) { fs.rmSync(part, { force: true }); throw new Error("a range that does not go on from the part"); }
  fs.mkdirSync(path.dirname(part), { recursive: true });
  await pipeline(Readable.fromWeb(res.body), fs.createWriteStream(part, { flags: goesOn ? "a" : "w" }));
  const buf = fs.readFileSync(part);
  fs.rmSync(part, { force: true });
  // (a folder made only for the part goes with it: nothing half-written is left)
  try { fs.rmdirSync(path.dirname(part)); } catch { /* it holds other files */ }
  if (buf.length !== want.bytes || sha256(buf) !== want.sha256) throw new Error(`${buf.length} bytes that do not match library/store.json`);
  return buf;
}

let unset = false;
const pending = new Map();
/** Downloads `rel` once (two tries), however many callers wait on it; resolves to `write`'s result or null. */
function fetchOnce(rel, w, write) {
  if (!String(w.at || "").trim()) {
    if (!unset) logger.warn("Factory store: config.machine.libraryStore is not set, so the library's files are left out.");
    unset = true;
    return Promise.resolve(null);
  }
  const slot = path.join(w.lib, rel);
  const line = w.at;
  if (backoff.get(line)?.until > Date.now()) return Promise.resolve(null);
  if (!pending.has(slot)) {
    pending.set(slot, (async () => {
      let buf = null;
      for (let i = 1; !buf; i++) {
        try {
          buf = await fetchChecked(rel, w);
        } catch (e) {
          if (i < 2 && !e.final) continue;
          // (fetch's own TypeError: no answer at all, the address or the line)
          const down = e.down || e.name === "TypeError";
          const was = backoff.get(line);
          if (down && was?.until > Date.now()) return null;
          const ms = Math.min(BACKOFF_MAX_MS, was ? was.ms * 2 : BACKOFF_MS);
          if (down) backoff.set(line, { until: Date.now() + ms, ms });
          if (e.refused) refusals.set(line, e.message);
          logger.warn(`Factory store: ${rel} was not downloaded (${down && e.name === "TypeError" ? `the library store does not answer: ${e.cause?.code || e.message}` : e.message})${down ? `; the store is asked again in ${Math.round(ms / 1000)} s, a run meanwhile goes on with what this machine has` : ""}.`);
          return null;
        }
      }
      backoff.delete(line);
      refusals.delete(line);
      // (written once: a disk that refuses the file never costs a second download)
      try {
        const out = write(buf);
        if (out) markGot(w, rel, w.files[rel].sha256);
        return out;
      } catch (e) {
        logger.warn(`Factory store: ${rel} was downloaded but not saved (${e.message}).`);
        return null;
      }
    })().finally(() => pending.delete(slot)));
  }
  return pending.get(slot);
}

/** Writes `buf` to `dest` through a .part beside it (an antivirus holds a just-written file a moment: the rename is retried). */
function writeFile(dest, buf) {
  fs.mkdirSync(path.dirname(dest), { recursive: true });
  const part = `${dest}.${process.pid}.part`;
  try {
    fs.writeFileSync(part, buf);
    retryBusy(() => fs.renameSync(part, dest));
  } finally {
    fs.rmSync(part, { force: true });
  }
  return dest;
}

// ------------------------------------------------------------------------------------------- recipes

const building = new Map();
let saidQueued = false;
let saidPlatforms = false;
// A lock this old is stale whoever holds its pid now (Windows gives a dead process's pid to the next): no recipe's make
// takes an hour.
const LOCK_STALE_MS = 60 * 60 * 1000;
/** A lock file a process holds while it makes a recipe: another live process's (its pid, under an hour old) means it is being made there. */
function lock(file) {
  fs.mkdirSync(path.dirname(file), { recursive: true });
  try {
    fs.writeFileSync(file, String(process.pid), { flag: "wx" });
    return true;
  } catch (e) {
    if (e.code !== "EEXIST") throw e;
    let pid = 0, age = Infinity;
    try { pid = Number(fs.readFileSync(file, "utf8")); age = Date.now() - fs.statSync(file).mtimeMs; } catch { /* released meanwhile */ }
    let alive = false;
    // (pid 0 would ask this process's own group; EPERM is a live process of another user)
    if (pid > 0 && pid !== process.pid && age < LOCK_STALE_MS) try { process.kill(pid, 0); alive = true; } catch (err) { alive = err.code === "EPERM"; }
    if (alive) return false;
    fs.rmSync(file, { force: true });
    return lock(file);
  }
}

// A recipe's work folder (what a failed try left for the next to go on from) unused this long is removed: its recipe
// changed, or no run needs it any more.
const WORK_DAYS = 7;
const swept = new Set();
function sweepWork(dir, now = Date.now()) {
  if (swept.has(dir)) return;
  swept.add(dir);
  let names = [];
  try { names = fs.readdirSync(dir); } catch { return; }
  for (const n of names.filter((x) => !x.endsWith(".lock") && !names.includes(`${x}.lock`))) {
    try { if (now - fs.statSync(path.join(dir, n)).mtimeMs > WORK_DAYS * 86400e3) removeTree(path.join(dir, n)); } catch { /* gone meanwhile */ }
  }
}

/**
 * Makes recipe `key`'s files that are not ready yet (lib/recipes.js build), once a process however many callers wait,
 * and records each. A source gone for good, or one that now gives something else, marks the recipe unavailable; any other
 * failure (the network, a time-out, a rate limit) leaves its downloads in its work folder for the next try to go on from.
 * One log line per recipe. Resolves to true when every file of it is ready.
 */
function buildRecipe(key, w, only = null) {
  const r = w.items[key];
  const all = recipes.outputs(key, r).filter((rel) => !only || only(rel));
  const todo = all.filter((rel) => !ready(rel, w));
  if (!todo.length) return Promise.resolve(true);
  if (recipes.isDead(key, w.deadFile)) return Promise.resolve(false);
  // (a trending track's recording is never had for an ad: lib/campaign.js ad)
  if (recipes.kindOf(key) === "music" && require("./campaign").ad()) return Promise.resolve(false);
  // (a film on Instagram, X or YouTube is watched only while the viewPlatforms switch is on; a downloaded one needs no watching)
  const viewable = r.get !== "view" || require("./filmView").viewable(r.source || w.items[r.from]?.source || "");
  if (!viewable && !recipes.downloads(r)) {
    if (!saidPlatforms) logger.info("Factory library: films on Instagram, X and YouTube are read from their study, not watched: Research and viewing on Instagram, X and YouTube is off (the studio's Machine page, Reel quality).");
    saidPlatforms = true;
    return Promise.resolve(false);
  }
  const slot = `${w.lib}|${key}`;
  // (one make of a recipe at a time in a process: a caller that wants a file the running one does not make goes after it)
  if (building.has(slot)) { const running = building.get(slot); return todo.every((rel) => running.todo.includes(rel)) ? running : running.then(() => buildRecipe(key, w, only)); }
  const work = path.join(w.workDir, crypto.createHash("sha1").update(key).digest("hex").slice(0, 16));
  const lockFile = `${work}.lock`;
  sweepWork(w.workDir);
  const job = (async () => {
    let held = false;
    const host = (() => { try { return new URL(r.source || w.items[r.from]?.source || r.from).hostname.replace(/^www\./, ""); } catch { return "its source"; } })();
    const t0 = Date.now();
    const id = recipes.idOf(r);
    try {
      held = lock(lockFile);
      if (!held) { logger.info(`Factory library: ${key} is being made by another run now; this one goes without it.`); return false; }
      // (a download's work folder, its partial recording, is the run's too: noted only once held, so a run that went
      // without it never deletes the folder the other run is downloading into)
      if (recipes.kindOf(key) === "music" || (recipes.kindOf(key) === "film" && recipes.downloads(r))) noteRun(w, { work });
      const { made, kept = [], queued = [], downloaded = false } = await recipes.build(key, r, {
        lib: w.lib, work, want: todo, view: Boolean(w.view), viewable, items: w.items, ...(w.owner ? { owner: w.owner } : {}),
        ready: (rel) => ready(rel, w),
        ...(w.timeoutMs ? { timeoutMs: w.timeoutMs } : {}),
      });
      for (const rel of made) {
        markGot(w, rel, id);
        if (runMedia(key, rel)) noteRun(w, { rel });
      }
      const names = (l) => l.map((m) => path.basename(m)).join(", ");
      if (kept.length) logger.info(`Factory library: ${key} the copy here fits its recipe (${names(kept)}).`);
      if (queued.length) {
        // (watched in the background, never waited for: lib/filmView.js; said once a process)
        const filmView = require("./filmView");
        filmView.enqueue(key);
        if (filmView.startBackground() || !saidQueued) logger.info(`Factory library: ${key} and any other film not watched yet are being watched in the background in Claude in Chrome (lib/filmView.js, its log state/film-view.log); until then a run reads each film's study.`);
        saidQueued = true;
        return false;
      }
      recipes.clearDead(key, w.deadFile);
      removeTree(work);
      const fresh = made.filter((m) => !kept.includes(m));
      if (fresh.length) logger.info(`Factory library: ${key} ${downloaded || fresh.some((m) => /video\.mp4$/.test(m)) ? "downloaded from" : r.get === "view" && recipes.kindOf(key) !== "music" ? "watched on" : "made from"} ${host} (${names(fresh)}) in ${Math.round((Date.now() - t0) / 1000)} s.`);
      return true;
    } catch (e) {
      if (e.gone || e.mismatch) {
        recipes.markDead(key, e.message, w.deadFile);
        removeTree(work);
        logger.warn(`Factory library: ${key} is unavailable (${e.message}); runs pass it over, and try it again in ${recipes.DEAD_DAYS} days.`);
      } else if (e.blocked) {
        // (a sign-in wall or a captcha is most often a Chrome logged out of the site: the film stays on the shelf, read
        // through its study, and is watched again soon; never a week off the shelf)
        recipes.markDead(key, e.message, w.deadFile, { blocked: true });
        logger.warn(`Factory library: ${key}'s page stopped the watching (${e.message}): log in to ${host} in your Chrome (the one Claude in Chrome uses); until then runs read its study, and it is watched again in ${recipes.BLOCKED_HOURS} hours.`);
      } else if (e.noBrowser) {
        require("./filmView").markNoBrowser();
      } else logger.warn(`Factory library: ${key} was not made this time (${String(e.message).slice(0, 200)}); the next run that needs it tries again.`);
      return false;
    } finally {
      if (held) fs.rmSync(lockFile, { force: true });
    }
  })().finally(() => building.delete(slot));
  building.set(slot, Object.assign(job, { todo }));
  return job;
}
// What a stage browses: a film's frames, never its video (a video is had only when a stage picks the film: ensure).
const framesOnly = (rel) => !/\/video\.mp4$/.test(rel);
/** Recipe `key`'s frames made by watching its film (the background viewer, lib/filmView.js): true when every one is ready. */
const view = (key, o) => buildRecipe(key, { ...here(o), view: true }, framesOnly);

/** A library file's path on disk, had first (downloaded, or made from its recipe) when it is not ready; null when it cannot be had. */
async function ensure(rel, o) {
  const w = here(o);
  const dest = localPath(rel, w.lib);
  const r = recipeOf(rel, w);
  if (ready(rel, w)) {
    // (a recording another run downloaded is this run's too while it uses it: that run's end leaves it)
    if (r && runMedia(r[0], rel)) noteRun(w, { rel });
    return dest;
  }
  if (r) return (await buildRecipe(r[0], w, (x) => x === rel || (framesOnly(x) && framesOnly(rel)))) && ready(rel, w) ? dest : null;
  if (!w.files[rel]) return null;
  return fetchOnce(rel, w, (buf) => writeFile(dest, buf));
}

/** Runs `fn` over `list`, `n` at a time. */
async function eachLimit(list, n, fn) {
  const queue = [...list];
  await Promise.all(Array.from({ length: Math.min(n, queue.length) }, async () => {
    while (queue.length) await fn(queue.shift());
  }));
}

/** Every store file and recipe under a prefix ("sfx/") had: the ones that are not ready, downloaded or made. */
async function ensureAll(prefix, o) {
  const w = here(o);
  const keys = Object.keys(w.items).filter((k) => k.startsWith(prefix) && !/^repos\//.test(k));
  await eachLimit(Object.keys(w.files).filter((k) => k.startsWith(prefix) && !BUNDLE.test(k)), 4, (rel) => ensure(rel, w));
  await eachLimit(keys, 2, (k) => buildRecipe(k, w));
}

/**
 * How far the store files under a prefix are on this machine: {files, ready, bytes, have}. A download under way counts the
 * bytes of its part file (fetchChecked), so a second process, the doctor, sees one grow.
 */
function progress(prefix, o) {
  const w = here(o);
  const list = Object.entries(w.files).filter(([k]) => k.startsWith(prefix) && !BUNDLE.test(k));
  const part = (rel, e) => { try { return Math.min(e.bytes, fs.statSync(`${localPath(rel, w.lib)}.${e.sha256.slice(0, 16)}.download`).size); } catch { return 0; } };
  const done = list.filter(([rel]) => ready(rel, w));
  return { files: list.length, ready: done.length, bytes: list.reduce((n, [, e]) => n + e.bytes, 0), have: list.reduce((n, [rel, e]) => n + (done.some(([r]) => r === rel) ? e.bytes : part(rel, e)), 0) };
}

/**
 * The core pack, fetched once at setup (node run.js --sync-library) and checked at each run's start: the repositories
 * (the code the agents read) and the sound effects every reel's mix uses (about 100 MB). Everything else the store
 * serves comes the first time a run needs it, and a run starts it as soon as its plan names it.
 */
const CORE = /^(repos|sfx)\//;
// A run waits for a missing core pack as for a plan limit: the backend asked again every CORE_RETRY_MS, up to CORE_WAIT_MS.
const CORE_RETRY_MS = 60 * 1000;
const CORE_WAIT_MS = 6 * 3600 * 1000;

/** The core pack's store files not ready here (a repository by its bundle's path). */
function coreMissing(o) {
  const w = here(o);
  return Object.keys(w.files).filter((rel) => CORE.test(rel) && !ready(rel.replace(/\.json\.gz$/, ""), w));
}

/**
 * Has the core pack. Inside a run (`wait`: a step is open) it never goes on without it: while the backend is down it
 * waits as a plan limit does, the studio and the phone told why, the backend asked again each CORE_RETRY_MS, and it
 * throws (the reel never renders quieter and plainer) on a stop, a refusal by the store, or after CORE_WAIT_MS. With
 * no backend set (machine.libraryStore "") nothing can be had and the doctor says so. Setup (no run) tries once.
 */
async function ensureCore(o, { wait = Boolean(require("./events").current()), retryMs = CORE_RETRY_MS, maxMs = CORE_WAIT_MS, stopped = () => require("./opus").isAborted() } = {}) {
  const w = here(o);
  const events = require("./events");
  const t0 = Date.now();
  let told = null;
  try {
    for (;;) {
      await Promise.all([ensureRepos(w), ensureAll("sfx/", w)]);
      const missing = coreMissing(w);
      if (!missing.length || !wait || !String(w.at || "").trim()) return;
      const why = `the library's core pack (${missing.length} file${missing.length === 1 ? "" : "s"}: the sound effects and the repositories the agents read) is not all here`;
      const refused = refusals.get(w.at);
      if (refused) throw new Error(`${why}, and ${refused}`);
      if (Date.now() - t0 >= maxMs) throw new Error(`${why}, and the library store did not answer for ${Math.round(maxMs / 3600000)} hours: the reel is not made without it; start it again once coslynx.com answers`);
      if (!told) {
        told = events.current();
        if (told) events.wait(told, { why: `waiting for the library store: ${why}; it is asked again every minute`, until: new Date(t0 + maxMs).toISOString() });
        require("./alerts").send(`The reel being made is waiting for the library store (${why}); it goes on by itself.`);
        logger.warn(`Factory store: ${why}; the run waits for the library store, asking every ${Math.round(retryMs / 1000)} s (a stop ends the wait).`);
      }
      for (const end = Date.now() + retryMs; Date.now() < end;) {
        if (stopped()) throw new Error(`${why}: stopped while waiting for the library store`);
        await sleep(Math.min(1000, end - Date.now()));
      }
      backoff.delete(w.at);
    }
  } finally {
    if (told) events.wait(told, { over: true });
  }
}

/**
 * The bytes the store's other files take on this machine (those recorded here, the core pack aside): with the vault's
 * cache they make up the one cache (config.machine.cacheGB, lib/vault.js trim). They are never deleted for it: they are
 * few (library/store.json's, about 0.45 GB all told), a run's frozen view links them and the owner's upload reads them.
 */
function cachedBytes(o) {
  const w = here(o);
  const list = got(w);
  return Object.entries(w.files).filter(([rel, e]) => !CORE.test(rel) && list[rel] === e.sha256).reduce((n, [, e]) => n + e.bytes, 0);
}

/** A folder's files as one bundle: {files: {"a/b.md": base64}}, gzipped (the same folder gives the same bytes). */
function pack(dir) {
  const out = {};
  const walk = (d) => {
    for (const e of fs.readdirSync(d, { withFileTypes: true }).sort((a, b) => a.name.localeCompare(b.name))) {
      const abs = path.join(d, e.name);
      if (e.isDirectory()) walk(abs);
      else if (e.isFile()) out[path.relative(dir, abs).split(path.sep).join("/")] = fs.readFileSync(abs).toString("base64");
    }
  };
  walk(dir);
  return zlib.gzipSync(JSON.stringify({ files: out }), { level: 9 });
}

/**
 * A bundle unpacked into `dir`, whole or not at all (built beside it, then renamed; a folder there before is replaced
 * only once the new one is whole); a path that leaves `dir` throws.
 */
function unpack(buf, dir) {
  const { files: list } = JSON.parse(zlib.gunzipSync(buf).toString("utf8"));
  const tmp = `${dir}.${process.pid}.part`;
  removeTree(tmp);
  try {
    fs.mkdirSync(tmp, { recursive: true });
    for (const [rel, b64] of Object.entries(list || {})) {
      const p = path.resolve(tmp, rel);
      if (!p.startsWith(tmp + path.sep)) throw new Error(`${rel} leaves the bundle`);
      fs.mkdirSync(path.dirname(p), { recursive: true });
      fs.writeFileSync(p, Buffer.from(b64, "base64"));
    }
    const old = `${dir}.${process.pid}.old`;
    const had = fs.existsSync(dir);
    if (had) retryBusy(() => fs.renameSync(dir, old));
    try {
      retryBusy(() => fs.renameSync(tmp, dir));
    } catch (e) {
      if (had) fs.renameSync(old, dir);
      throw e;
    }
    removeTree(old);
  } catch (e) {
    removeTree(tmp);
    throw e;
  }
}

// What an unpack killed midway leaves beside library/repos/<name>/: removed once an hour old (one may be unpacking now).
const LEFTOVER = /\.\d+\.(part|old)$/;
function sweepRepos(repos, now = Date.now()) {
  let names = [];
  try { names = fs.readdirSync(repos); } catch { return; }
  for (const n of names.filter((x) => LEFTOVER.test(x))) {
    try { if (now - fs.statSync(path.join(repos, n)).mtimeMs > 3600 * 1000) removeTree(path.join(repos, n)); } catch { /* gone meanwhile */ }
  }
}

/** Every repository the store holds that is not ready here: its bundle downloaded and unpacked, or its recipe made. */
async function ensureRepos(o) {
  const w = here(o);
  sweepRepos(path.join(w.lib, "repos"));
  const dirOf = (n) => path.join(w.lib, "repos", n);
  const bundles = Object.keys(w.files).map((k) => BUNDLE.exec(k)?.[1]).filter((n) => n && !ready(`repos/${n}`, w));
  await eachLimit(bundles, 4, (n) => fetchOnce(`repos/${n}.json.gz`, w, (buf) => {
    try { unpack(buf, dirOf(n)); return true; } catch (e) { logger.warn(`Factory store: repos/${n} was not unpacked (${e.message}).`); return null; }
  }));
  await eachLimit(Object.keys(w.items).filter((k) => /^repos\/[^/]+\/$/.test(k)), 2, (k) => buildRecipe(k, w));
}

/** What the backend may hold, from this machine's library (`lib`): each shippable file's library path and where its bytes are. */
function storedFiles(bundleDir, lib = LIB, list) {
  const out = [];
  const add = (rel, file) => { if (shippable(rel, list)) out.push({ rel, file }); };
  const videos = path.join(lib, "videos");
  for (const slug of fs.existsSync(videos) ? fs.readdirSync(videos) : []) {
    if (fs.existsSync(path.join(videos, slug, "video.mp4"))) add(`videos/${slug}/video.mp4`, path.join(videos, slug, "video.mp4"));
  }
  const walkFiles = (sub, re) => {
    const walk = (d) => {
      for (const e of fs.existsSync(d) ? fs.readdirSync(d, { withFileTypes: true }) : []) {
        const abs = path.join(d, e.name);
        if (e.isDirectory()) walk(abs);
        else if (re.test(e.name)) add(path.relative(lib, abs).split(path.sep).join("/"), abs);
      }
    };
    walk(path.join(lib, sub));
  };
  walkFiles("music", AUDIO);
  walkFiles("sfx", AUDIO);
  walkFiles("sources", /\.jpg$/i);
  const models = path.join(lib, "models");
  for (const name of fs.existsSync(models) ? fs.readdirSync(models).filter((n) => n.endsWith(".onnx")) : []) add(`models/${name}`, path.join(models, name));
  const repos = path.join(lib, "repos");
  fs.mkdirSync(bundleDir, { recursive: true });
  for (const e of fs.existsSync(repos) ? fs.readdirSync(repos, { withFileTypes: true }) : []) {
    if (!e.isDirectory() || LEFTOVER.test(e.name) || !shippable(`repos/${e.name}.json.gz`, list)) continue;
    const file = path.join(bundleDir, `${e.name}.json.gz`);
    fs.writeFileSync(file, pack(path.join(repos, e.name)));
    add(`repos/${e.name}.json.gz`, file);
  }
  return out;
}

/**
 * The owner's upload (node run.js --store-upload): every shippable file of this machine's library (films that are ours,
 * the free music and sound effects, the models, the stills of open projects, the repository bundles) uploaded to the
 * GitHub Release `library` of the repo that config.machine.libraryStore names, each as an asset named by its sha256,
 * with the GitHub CLI (`gh`, signed in as an owner of the repo). The release is created when it is missing; files whose
 * sha256 is already an asset are skipped; library/store.json is written to list exactly the files the release holds.
 * Nothing withheld is ever read for it. Returns {uploaded, skipped, failed}. `lib`, `gh`, `bundleDir`, `log` and
 * `verdicts` stand in for the tests'.
 */
const ghRun = (args) => execFileSync("gh", args, { encoding: "utf8", maxBuffer: 64 << 20, timeout: 3600 * 1000 });
async function upload({ lib = LIB, at = config.machine.libraryStore, gh = ghRun, bundleDir = path.join(STATE_DIR, "store-bundles"), log = (m) => logger.info(m), verdicts: given } = {}) {
  const m = /^https:\/\/github\.com\/([^/]+\/[^/]+)\/releases\/download\/([^/]+)\/?$/.exec(String(at || "").trim());
  if (!m) throw new Error("config.machine.libraryStore is not a GitHub release address (https://github.com/<owner>/<repo>/releases/download/<tag>)");
  const [, repo, tag] = m;
  const assets = () => new Map(JSON.parse(gh(["release", "view", tag, "--repo", repo, "--json", "assets"])).assets.map((a) => [a.name, a.size]));
  let held;
  try { held = assets(); } catch {
    gh(["release", "create", tag, "--repo", repo, "--title", "Library files", "--notes", "Media the factory downloads on first need; store.json lists each by sha256."]);
    held = assets();
  }
  const list = storedFiles(bundleDir, lib, given).map(({ rel, file }) => ({ rel, file, entry: { bytes: fs.statSync(file).size, sha256: fileSha(file) } }));
  const todo = [...new Map(list.filter(({ entry }) => !held.has(entry.sha256)).map((f) => [f.entry.sha256, f])).values()];
  const stage = fs.mkdtempSync(path.join(os.tmpdir(), "library-upload-"));
  try {
    for (let i = 0; i < todo.length; i += 10) {
      const batch = todo.slice(i, i + 10);
      for (const { file, entry } of batch) fs.copyFileSync(file, path.join(stage, entry.sha256));
      try { gh(["release", "upload", tag, ...batch.map((b) => path.join(stage, b.entry.sha256)), "--repo", repo, "--clobber"]); } catch (e) { log(`Factory store: a batch was not uploaded (${e.message.split("\n")[0]}).`); }
      for (const { entry } of batch) fs.rmSync(path.join(stage, entry.sha256), { force: true });
      log(`Factory store: ${Math.min(i + 10, todo.length)} of ${todo.length} uploaded.`);
    }
  } finally {
    removeTree(stage);
  }
  held = assets();
  const failed = list.filter(({ entry }) => !held.has(entry.sha256)).map(({ rel }) => rel);
  // (a file the release does not hold is not listed: a download would not find it)
  const entries = list.filter(({ entry }) => held.has(entry.sha256)).map(({ rel, entry }) => [rel, entry]);
  // (a listed file this machine never downloaded, which files are until first need, stays listed while it is still
  // shippable and the release holds the same bytes: a missing copy is no removal)
  let before = {};
  try { before = JSON.parse(fs.readFileSync(path.join(lib, "store.json"), "utf8")).files || {}; } catch {}
  const have = new Set(entries.map(([rel]) => rel));
  for (const [rel, e] of Object.entries(before)) {
    if (!have.has(rel) && shippable(rel, given) && held.get(e?.sha256) === e?.bytes) entries.push([rel, e]);
  }
  const out = Object.fromEntries(entries.sort(([a], [b]) => a.localeCompare(b)));
  writeJsonAtomic(path.join(lib, "store.json"), { note: "The library's files that are ours or freely licensed, as the library release serves them (lib/store.js): written by node run.js --store-upload. Everything third-party is a recipe (library/recipes.json).", files: out }, { space: 1, newline: true });
  if (lib === LIB) files = out;
  for (const f of failed) log(`Factory store: not uploaded: ${f}`);
  return { uploaded: todo.length - failed.length, skipped: list.length - todo.length, failed: failed.length };
}

module.exports = { LIB, MANIFEST, CORE, manifest, verdicts, verdictOf, shippable, ready, stored, dead, has, ensure, ensureAll, progress, ensureCore, coreMissing, ensureRepos, cachedBytes, view, lock, pack, unpack, upload, urlOf, cleanRun };
