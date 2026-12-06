/**
 * Disk hygiene for job folders. A reel's job holds a lot that only matters until it is posted: the
 * agent's workspace (footage cut into frame sequences, a full-quality intermediate render), the web
 * clips, the voice and effects stems, the transcript, and the reel itself. Once Instagram has it, its film moves to
 * state/posted/ (keepPosted: the newest, up to POSTED_CAP, for posting elsewhere) and only the record is kept: the owner's ask, Prep's
 * story, its score, the storyboard and the brief it handed Build, the checkpoints' answers, the caption and its credits, the
 * voice timings, the sound and music notes, the receipts of its calls, the final judge's list of changes (fixes.md), the cover, the studio's event log (events.jsonl), the run audit (audit.md) and the vault's
 * calls (vault-calls.jsonl).
 *
 * A workspace contains a node_modules JUNCTION to the engine's shared install (factory/engine/node_modules)
 * and hard links to the job's material: every link is unlinked before a tree is removed, so a delete can
 * never reach through one into what it points at.
 */
const fs = require("fs");
const path = require("path");
const disk = require("./util/disk");

/** What a posted job keeps: the record of what was made and said (the final judge's list of changes too), not the media. */
// (the project export, the captions files and the notes ledger: a film is a cheap re-render from them; your own
// footage stays until you delete the job)
const KEEP_AFTER_POST = /^(ask\.md|brief\.json|brief\.md|story\.md|story-score\.json|decisions|storyboard\.json|caption\.txt|credits\.txt|voice\.json|sound\.json|music\.json|calls\.json|fixes\.md|source\.md|c4\.json|cover\.jpg|events\.jsonl|audit\.md|vault-calls\.jsonl|project\.zip|captions\.(srt|vtt)|notes\.json|review\.json|stills|footage)$/;
// What a held reel keeps on top of its record, so the owner can still release it: the files it posts with, and the hand-over files.
const POSTING = /^(reel\.mp4|contact\.jpg|master-clean\.mp4|reel\.cc0\.mp4|reel\.nobed\.mp4|stems)$/;
const inRecord = (name, keepPosting) => KEEP_AFTER_POST.test(name) || (keepPosting && POSTING.test(name));
// A job folder's name, as lib/directorSession.js newJob makes it: <date>-reel-<slug>-<hash6>. Nothing else is ever stripped.
const JOB_NAME = /^\d{4}-\d{2}-\d{2}-reel-[a-z0-9-]+-[0-9a-f]{6}$/i;

// The posted films kept for posting elsewhere: the newest first, until they pass this (the newest always stays).
const POSTED_CAP = 1024 ** 3;

/**
 * Moves a posted job's film (`dir`/reel.mp4) to `into`/<job>.mp4 before the job is lightened, then deletes the oldest
 * there past `cap` bytes. Only a job folder's (by its name, as lightenJob); never throws: the post stands either way.
 */
function keepPosted(dir, into, cap = POSTED_CAP) {
  try {
    const src = path.join(dir, "reel.mp4");
    if (!JOB_NAME.test(path.basename(dir)) || !fs.existsSync(src)) return;
    fs.mkdirSync(into, { recursive: true });
    const dest = path.join(into, `${path.basename(dir)}.mp4`);
    try { fs.renameSync(src, dest); } catch { fs.copyFileSync(src, dest); }
    // (the licensing-safe twin goes with it when there is one: cross-posting reads the archive, not the lightened job)
    const cc0 = path.join(dir, "reel.cc0.mp4");
    if (fs.existsSync(cc0)) { try { fs.renameSync(cc0, path.join(into, `${path.basename(dir)}.cc0.mp4`)); } catch { try { fs.copyFileSync(cc0, path.join(into, `${path.basename(dir)}.cc0.mp4`)); } catch { /* the main reel stands */ } } }
    // (dated by its post, not its render: the cap keeps the latest posted)
    const now = new Date();
    fs.utimesSync(dest, now, now);
    const kept = fs.readdirSync(into).filter((n) => n.endsWith(".mp4")).map((n) => { const st = fs.statSync(path.join(into, n)); return { p: path.join(into, n), bytes: st.size, at: st.mtimeMs }; }).sort((a, b) => (b.p === dest) - (a.p === dest) || b.at - a.at); // (the one just posted first: two posts in one millisecond tie)
    let total = 0;
    for (const [i, k] of kept.entries()) if ((total += k.bytes) > cap && i > 0) fs.rmSync(k.p, { force: true });
  } catch { /* the job is lightened anyway */ }
}

/** Removes a file or a tree, unlinking every symlink or junction inside it first (never following one). */
function removeTree(p) {
  let st;
  try { st = fs.lstatSync(p); } catch { return; }
  if (st.isSymbolicLink()) { try { fs.unlinkSync(p); } catch { fs.rmSync(p, { force: true }); } return; }
  if (st.isDirectory()) {
    // (another process may remove it between the stat and the listing: nothing left to remove)
    let names;
    try { names = fs.readdirSync(p); } catch (e) { if (e.code === "ENOENT") return; throw e; }
    for (const name of names) removeTree(path.join(p, name));
    fs.rmSync(p, { recursive: true, force: true, maxRetries: 3, retryDelay: 300 });
    return;
  }
  fs.rmSync(p, { force: true, maxRetries: 3, retryDelay: 300 });
}

/** Bytes a delete frees: links not followed, and a hard-linked file (shared with the job's material) counts as nothing. */
function treeSize(p) {
  let st;
  try { st = fs.lstatSync(p); } catch { return 0; }
  if (st.isSymbolicLink()) return 0;
  if (!st.isDirectory()) return st.nlink > 1 ? 0 : st.size;
  let n = 0;
  for (const name of fs.readdirSync(p)) n += treeSize(path.join(p, name));
  return n;
}

/**
 * Strips a job down to its record (with `keepPosting`, its reel and contact image too: a held reel the owner may
 * still release). Returns the bytes freed. Refuses anything that is not a job folder directly under `root` (a
 * hand-edited ledger with a wrong "dir" must never wipe a folder).
 */
function lightenJob(dir, { root, keepPosting = false } = {}) {
  if (!dir || !fs.existsSync(dir)) return 0;
  const abs = path.resolve(dir);
  const fold = (p) => (process.platform === "win32" ? p.toLowerCase() : p);
  if (!root || fold(path.dirname(abs)) !== fold(path.resolve(root)) || !JOB_NAME.test(path.basename(abs))) {
    throw new Error(`not a job folder: ${abs}`);
  }
  let freed = 0;
  for (const name of fs.readdirSync(dir)) {
    if (inRecord(name, keepPosting)) continue;
    const p = path.join(dir, name);
    freed += treeSize(p);
    removeTree(p);
  }
  return freed;
}

const MEDIA = /\.(mp4|mov|webm|mkv|wav|mp3|m4a|aac|jpe?g|png|webp|gif|rgb)$/i;
const NOTES = /\.(md|json)$/i;

/**
 * Trims an agent's workspace once its reel is made and delivered (the reel now lives in the job folder; a live or
 * resumable film's workspace is never trimmed, its callers see to it): the material copies and frame sequences, every
 * intermediate render and still go; its code and notes (scenes, timeline, look, treatment, cues), its review sheets, its
 * concept stills, its fonts (public/fonts) and the shared install's link (node_modules: it frees nothing, and a later
 * render of the film runs through it) stay, so the build can still be reviewed and rendered. Returns the bytes freed.
 */
// The review sheets in out/ (the first film's 16 frames, the final fix's, the cuts), the concept stills' folder and the
// beats' briefs and judges' notes (out/beats).
const REVIEW = /^((sheet16(-\d+)?|cuts)\.png|concept|beats)$/;

function trimWorkspace(workDir) {
  if (!workDir || !fs.existsSync(workDir)) return 0;
  let freed = 0;
  const drop = (p) => { freed += treeSize(p); removeTree(p); };
  for (const name of [".vite", "footage"]) drop(path.join(workDir, name));
  const out = path.join(workDir, "out");
  const kept = (name) => NOTES.test(name) || REVIEW.test(name);
  if (fs.existsSync(out)) for (const name of fs.readdirSync(out)) if (!kept(name)) drop(path.join(out, name));
  // anything else heavy the build left behind (public/'s material and frames, the references' sheets in refs/, stray renders)
  const nm = path.join(workDir, "node_modules");
  const sweep = (dir) => {
    for (const name of fs.readdirSync(dir)) {
      const p = path.join(dir, name);
      let st;
      try { st = fs.lstatSync(p); } catch { continue; }
      if (p === nm) continue;
      if (st.isSymbolicLink()) { removeTree(p); continue; }
      if (st.isDirectory()) { if (p !== out) sweep(p); continue; }
      if (MEDIA.test(name)) drop(p);
    }
  };
  sweep(workDir);
  return freed;
}

// What a film-engine render leaves in its workspace's out/ when it is killed before its own cleanup
// runs: the frame spool (.spool-<pid>, up to 20 GB) and the partial film (.<name>.<pid>.part.mp4).
const RENDER_LEFTOVER = /^(\.spool-.+|\..+\.part\.mp4)$/;

/** The spool folders and partial films a killed render left in `workDir`/out (paths), or []. */
function renderLeftovers(workDir) {
  const out = path.join(workDir, "out");
  try {
    return fs.readdirSync(out).filter((name) => RENDER_LEFTOVER.test(name)).map((name) => path.join(out, name));
  } catch {
    return [];
  }
}

/** Whether a render leftover (a spool, a partial film: renderLeftovers) is a render's that no longer runs, by the pid in its name. */
const deadLeftover = (p) => { const pid = /^\.spool-(\d+)$|\.(\d+)\.part\.\w+$/.exec(path.basename(p)); return !!pid && !disk.alive(Number(pid[1] || pid[2])); };

/**
 * Removes those of renders that no longer run (deadLeftover): another session's live render in the same workspace keeps
 * its spool and part file. `all`: every one, for a workspace no render is writing to (the prune: the caller holds the
 * factory lock and has stopped any render a hard kill orphaned). Returns the bytes freed.
 */
function removeRenderLeftovers(workDir, { all = false } = {}) {
  let freed = 0;
  for (const p of renderLeftovers(workDir).filter((x) => all || deadLeftover(x))) {
    freed += treeSize(p);
    removeTree(p);
  }
  return freed;
}

// The films a workspace keeps whatever the disk: the engine's current render, and Build's joined film (film join), which
// sound reads and whose sidecar would otherwise mark it a draft.
const CURRENT_FILMS = new Set(["hero.muted.mp4", "film-silent.mp4"]);

/**
 * The renders in `workDir`/out a render may clear for room (makeRoom), paths: every other film the engine rendered there (an
 * .mp4 with its sidecar: drafts, parts, older takes) with its sidecar, and what a render no longer running left (its spool,
 * its partial film). Never the current films (CURRENT_FILMS), a running render's leftovers, the code, the beats, the
 * material, the fonts or node_modules: everything a live or resumable film needs stays.
 */
function supersededRenders(workDir) {
  const out = path.join(workDir, "out");
  let films = [];
  try { films = fs.readdirSync(out).filter((n) => /\.mp4$/i.test(n) && !CURRENT_FILMS.has(n) && fs.existsSync(path.join(out, `${n}.json`))); } catch { /* no out/ */ }
  return [...renderLeftovers(workDir).filter(deadLeftover), ...films.flatMap((n) => [path.join(out, n), path.join(out, `${n}.json`)])];
}

/**
 * Room for a render in `workDir` that writes about `bytes` on its disk, which keeps `minGB` free (config.machine.minFreeGB):
 * when the render would take the disk under that floor, the workspace's superseded renders go first (supersededRenders).
 * "" when it fits then, else a plain note of how much space it needs.
 */
function makeRoom(workDir, bytes, minGB) {
  if (!disk.room(workDir, bytes, minGB)) return "";
  // (a film still open in a player stays, and the room is measured without it)
  for (const p of supersededRenders(workDir)) try { removeTree(p); } catch { /* kept */ }
  return disk.room(workDir, bytes, minGB);
}

/** Deletes job folder `dir` whole (your own footage with it), only a job folder directly under `root`. Returns the bytes freed. */
function deleteJob(dir, { root } = {}) {
  const abs = path.resolve(dir);
  const fold = (p) => (process.platform === "win32" ? p.toLowerCase() : p);
  if (!root || fold(path.dirname(abs)) !== fold(path.resolve(root)) || !JOB_NAME.test(path.basename(abs))) throw new Error(`not a job folder: ${abs}`);
  const freed = treeSize(abs);
  removeTree(abs);
  return freed;
}

/** True while a job still holds more than its record (media, a workspace; `keepPosting` as lightenJob). A file is no job. */
function isHeavy(dir, { keepPosting = false } = {}) {
  if (!dir) return false;
  try {
    return fs.statSync(dir).isDirectory() && fs.readdirSync(dir).some((name) => !inRecord(name, keepPosting));
  } catch {
    return false;
  }
}

module.exports = { keepPosted, removeTree, treeSize, trimWorkspace, lightenJob, deleteJob, isHeavy, renderLeftovers, removeRenderLeftovers, supersededRenders, makeRoom };
