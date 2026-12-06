/**
 * One factory at a time: the host pipeline's factory pass and a manual run.js share the ledger,
 * the job dirs and the Instagram tab, so overlapping runs could clobber files or post twice.
 * The lock is a file created atomically (O_EXCL) holding the owner's pid and a heartbeat that
 * the owner refreshes while it works. It is taken over only when its owner is gone or its
 * heartbeat has stopped (a crashed run, or Windows reusing a dead run's pid), never just
 * because a legitimate run is long: a cycle with an agent film can run for hours.
 */
const fs = require("fs");
const path = require("path");
const crypto = require("crypto");
const { STATE_DIR, assertTestState } = require("./util/paths");
const { writeJsonAtomic, retryBusy } = require("./util/json");

const FILE = path.join(STATE_DIR, "factory.lock");
const BEAT_MS = 2 * 60 * 1000;
const STALE_MS = 20 * 60 * 1000;
// An owner whose process is alive is waited out much longer: a long synchronous step (an ffmpeg mix)
// can starve its heartbeat, and taking the lock then would let a second run work in the same job
// folder. (A dead run's pid reused by another process costs at most this long.)
const LIVE_STALE_MS = 60 * 60 * 1000;

const alive = (pid) => {
  try { process.kill(pid, 0); return true; } catch (e) { return e.code === "EPERM"; }
};

const readOwner = () => {
  try { return JSON.parse(fs.readFileSync(FILE, "utf8")); } catch { return null; }
};

// This process's mark on the lock it holds: the heartbeat and the release touch the file only while it is still there.
let nonce = null;
const write = (label, flag) => {
  const mark = crypto.randomBytes(8).toString("hex");
  fs.writeFileSync(FILE, JSON.stringify({ pid: process.pid, label, at: Date.now(), beat: Date.now(), nonce: mark }), { flag });
  nonce = mark;
};
/** The lock file as it is now, when it is still this process's own (its nonce): else null. */
const ours = () => { const owner = readOwner(); return owner && owner.pid === process.pid && owner.nonce === nonce ? owner : null; };
/** Rewrites the lock atomically, so a reader never sees it half-written. */
const rewrite = (data) => writeJsonAtomic(FILE, data, { space: 0 });
const ageMs = () => { try { return Date.now() - fs.statSync(FILE).mtimeMs; } catch { return Infinity; } };

function tryAcquire(label, { now = Date.now() } = {}) {
  fs.mkdirSync(STATE_DIR, { recursive: true });
  try {
    write(label, "wx");
    return true;
  } catch (e) {
    if (e.code !== "EEXIST") throw e;
  }
  const owner = readOwner();
  const lastBeat = owner ? Number(owner.beat || owner.at) || 0 : 0;
  // An unreadable lock is only stale when the file itself is old (it may be mid-write).
  const stale = !owner ? ageMs() > STALE_MS : owner.pid === process.pid || !alive(owner.pid) || now - lastBeat > LIVE_STALE_MS;
  if (!stale) return false;
  // Take over by moving the stale file aside: a rename succeeds for one process only, and the moved
  // file must be the very lock judged stale (another run may have taken over in between: put it back).
  const grave = `${FILE}.${process.pid}.stale`;
  try { fs.renameSync(FILE, grave); } catch { return false; }
  let moved = null;
  try { moved = JSON.parse(fs.readFileSync(grave, "utf8")); } catch { /* unreadable: it was the stale one */ }
  if (owner && moved && (moved.pid !== owner.pid || Number(moved.beat || moved.at) !== lastBeat)) {
    try { fs.renameSync(grave, FILE); } catch { /* it is gone; nothing to restore */ }
    return false;
  }
  try { fs.rmSync(grave, { force: true }); } catch { /* held by an antivirus: a leftover beside the lock costs nothing */ }
  try {
    write(label, "wx");
    return true;
  } catch {
    return false; // someone else took it over first
  }
}

// Not re-entrant: a nested call is refused (tryAcquire would take this process's own lock over as stale).
let held = false;
/** Runs fn under the factory lock; returns null (and logs) when another run holds it. */
async function withFactoryLock(label, fn, { logger = console } = {}) {
  assertTestState();
  if (held) {
    logger.warn(`Factory: this process already holds the lock; skipping ${label}.`);
    return null;
  }
  if (!tryAcquire(label)) {
    const owner = readOwner() || {};
    logger.warn(`Factory: another run (${owner.label || "?"}, pid ${owner.pid || "?"}) is in progress; skipping ${label}.`);
    return null;
  }
  // Heartbeat: proves this run is alive however long it takes. A lock another run took over (this one's beat
  // starved past LIVE_STALE_MS) holds that run's nonce: it is never written over.
  const beat = setInterval(() => {
    const owner = ours();
    if (owner) {
      try { rewrite({ ...owner, beat: Date.now() }); } catch { /* next beat */ }
    }
  }, BEAT_MS);
  beat.unref();
  held = true;
  try {
    return await fn();
  } finally {
    held = false;
    clearInterval(beat);
    // (a file an antivirus holds a moment is waited out; one it keeps is this process's own, which the next run takes over)
    try { if (ours()) retryBusy(() => fs.rmSync(FILE, { force: true })); } catch { /* never in place of the run's own outcome */ }
  }
}

/**
 * The run holding the lock file `file` (another state folder's, such as the live one a benchmark runs beside):
 * its { pid, label, at, beat } while its process is alive and its heartbeat is within LIVE_STALE_MS, else null.
 */
function liveOwner(file = FILE, { now = Date.now() } = {}) {
  let owner;
  try { owner = JSON.parse(fs.readFileSync(file, "utf8")); } catch { return null; }
  const beat = Number(owner?.beat || owner?.at) || 0;
  return owner && Number(owner.pid) > 0 && alive(Number(owner.pid)) && now - beat <= LIVE_STALE_MS ? owner : null;
}

module.exports = { withFactoryLock, tryAcquire, liveOwner, alive, FILE, STALE_MS, LIVE_STALE_MS };
