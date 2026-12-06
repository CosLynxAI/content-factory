// Free space on the disk a reel is made on: a render spools up to 20 GB of frames in its workspace, so a run
// checks for room before it makes anything (lib/make.js) and the doctor says how much there is; each render
// checks it again before it starts (room, cleanup.makeRoom), and the film engine's spools share it (joinRenders, spoolShare).
const fs = require("fs");
const os = require("os");
const path = require("path");
const { sleepSync } = require("./json");

const GB = 1e9;
// What a program says when the disk filled under it, on Linux, macOS and Windows.
const FULL = /\bENOSPC\b|no space left on device|not enough space on the disk|disk (is )?full/i;

/** Whether `text` (a program's error output) says the disk is full: a failure of the machine, never of the reel. */
const diskFull = (text) => FULL.test(String(text || ""));

/** Free bytes on the disk that holds `dir` (or its nearest folder that exists), or null when the OS cannot say. */
function freeBytes(dir) {
  let at = path.resolve(dir);
  while (!fs.existsSync(at) && path.dirname(at) !== at) at = path.dirname(at);
  try {
    const s = fs.statfsSync(at);
    return Number(s.bavail) * Number(s.bsize);
  } catch {
    return null;
  }
}

/**
 * Why the disk that holds `dir` has no room to make a reel (under `minGB` free: config.machine.minFreeGB), or ""
 * when it has, when there is no floor (0), or when the OS cannot say.
 */
function tooFull(dir, minGB) {
  if (!(minGB > 0)) return "";
  const free = freeBytes(dir);
  if (free === null || free >= minGB * GB) return "";
  return `only ${(free / GB).toFixed(1)} GB free on the disk that holds ${dir}, under machine.minFreeGB (${minGB} GB): a reel's render spools up to 20 GB of frames`;
}

/**
 * Why a render that writes about `bytes` on the disk that holds `dir` would take it under `minGB` free, as a plain note of
 * how much space it needs; "" when it fits, when there is no floor (0), or when the OS cannot say.
 */
function room(dir, bytes, minGB) {
  if (!(minGB > 0)) return "";
  const free = freeBytes(dir);
  if (free === null || free - bytes >= minGB * GB) return "";
  const gb = (b) => (Math.max(0, b) / GB).toFixed(1);
  return `the render needs about ${gb(bytes)} GB and the disk that holds ${dir} has ${gb(free)} GB free, of which the factory keeps ${minGB} GB free (machine.minFreeGB): free ${gb(minGB * GB + bytes - free)} GB more on it, then render again`;
}

/** Whether process `pid` is running. */
const alive = (pid) => { try { process.kill(pid, 0); return true; } catch (e) { return e.code === "EPERM"; } };

// Where the film engine's renders running on this machine sign in, one empty file each named by its pid: they share the disk.
const RENDERS = path.join(os.tmpdir(), "factory-renders");

/**
 * Signs render `pid` in at `dir` for its life. Returns { count(): how many renders run now, this one with them (a dead
 * one's file is removed), release() }.
 */
function joinRenders(dir = RENDERS, pid = process.pid) {
  fs.mkdirSync(dir, { recursive: true });
  const mine = path.join(dir, String(pid));
  fs.writeFileSync(mine, "");
  const count = () => {
    let n = 0;
    for (const f of fs.readdirSync(dir).filter((x) => /^\d+$/.test(x))) {
      if (Number(f) === pid || alive(Number(f))) n++;
      else fs.rmSync(path.join(dir, f), { force: true });
    }
    return Math.max(1, n);
  };
  return { count, release: () => fs.rmSync(mine, { force: true }) };
}

/**
 * The spool a render may fill now, bytes: `asked` (its --spool-gb) or the room the disk that holds `dir` has over `minGB`
 * free, whichever is less, divided between the `n` renders running now. The room leaves out `reserve` (the render's own
 * film) and counts the render's own spool so far (`own`) as free. `asked` / `n` when the OS cannot say.
 */
function spoolShare(dir, { asked, own = 0, reserve = 0, minGB = 0, n = 1 }) {
  const free = freeBytes(dir);
  const roomy = free === null ? asked : free + own - reserve - minGB * GB;
  return Math.max(0, Math.min(asked, roomy) / Math.max(1, n));
}

/**
 * Runs `fn` holding the machine-wide lock `dir` (a folder, made atomically): a check-and-take (a render slot, a share of the
 * API key's cap) is never interleaved across processes. A lock a crash left is broken after `staleMs`.
 * shortcut: two waiters breaking one stale lock at the same instant can both enter; a lock is held for milliseconds to
 * seconds, so a crash inside one is rare. Upgrade to an OS lock if it ever shows.
 */
function withLock(dir, fn, { staleMs = 10000, waitMs = 60000 } = {}) {
  for (const t0 = Date.now(); !lockStep(dir, t0, staleMs, waitMs);) sleepSync(15);
  try { return fn(); } finally { unlock(dir); }
}

/** One try at the lock `dir`: true when taken (a stale one broken first); throws once it was waited for `waitMs`. */
function lockStep(dir, t0, staleMs, waitMs) {
  for (;;) {
    try { fs.mkdirSync(dir); return true; } catch (e) {
      if (e.code === "ENOENT") { fs.mkdirSync(path.dirname(dir), { recursive: true }); continue; }
      if (e.code !== "EEXIST") throw e;
      try { if (Date.now() - fs.statSync(dir).mtimeMs > staleMs) { fs.rmdirSync(dir); continue; } } catch { continue; }
      if (Date.now() - t0 > waitMs) throw new Error(`the lock ${dir} stayed held for ${Math.round(waitMs / 1000)} s`);
      return false;
    }
  }
}
const unlock = (dir) => { try { fs.rmdirSync(dir); } catch { /* broken as stale meanwhile */ } };

// Render slots: how many film renders (the engine's video, a HyperFrames beat's frames) run on this machine at once, so
// parallel builders never start more than its cores and memory hold. One slot is one empty file named by its render's pid,
// in the temp folder as it is when asked (a test's own).
const slotsDir = () => path.join(os.tmpdir(), "factory-render-slots");
// What one render takes (engine/scripts/render.ts, measured: 1.7-2.2 GB with one worker, 0.8-1.4 GB each more;
// a Chrome and an encoder keep about 4 cores busy).
const SLOT_BYTES = 3e9;
const SLOT_CORES = 4;
// A slot this old is a dead render's whose pid Windows gave to another process: no render runs 6 hours.
const SLOT_STALE_MS = 6 * 3600 * 1000;
// How long a render waits for a slot before it gives up with a note.
const SLOT_WAIT_MS = 30 * 60 * 1000;
/** The machine's render slots: one per SLOT_CORES cores, at least one. */
const slotCount = (cores = os.cpus().length) => Math.max(1, Math.floor(cores / SLOT_CORES));
/** The memory a new render may use now (macOS counts its file cache as used: a quarter of all of it stands in, as render.ts does). */
const memoryNow = () => (process.platform === "darwin" ? os.totalmem() / 4 : os.freemem());

/**
 * Takes a render slot for `pid` when one is free: fewer renders run than `slots`, and the memory left (`room()`) holds one
 * more beside those running (the first always may). A slot of a dead pid, or older than SLOT_STALE_MS, is freed first; a
 * pid holds at most one (taking it again is a no-op). Returns { held, running: the renders holding one now }.
 */
function takeSlot({ dir = slotsDir(), pid = process.pid, slots = slotCount(), room = memoryNow, now = Date.now } = {}) {
  fs.mkdirSync(dir, { recursive: true });
  return withLock(path.join(dir, ".lock"), () => {
    let running = 0;
    let mine = false;
    for (const f of fs.readdirSync(dir).filter((x) => /^\d+$/.test(x))) {
      const at = (() => { try { return fs.statSync(path.join(dir, f)).mtimeMs; } catch { return 0; } })();
      if (Number(f) === pid) mine = true;
      else if (alive(Number(f)) && now() - at < SLOT_STALE_MS) running++;
      else fs.rmSync(path.join(dir, f), { force: true });
    }
    if (mine) return { held: true, running: running + 1 };
    if (running >= slots || (running > 0 && room() < SLOT_BYTES)) return { held: false, running };
    fs.writeFileSync(path.join(dir, String(pid)), "");
    return { held: true, running: running + 1 };
  });
}

/** What a render that found no slot in time says. */
const slotNote = (o, running, ms) => `nothing was rendered: this machine's ${o.slots ?? slotCount()} render slot(s) stayed taken for ${Math.round(ms / 60000)} min (${running} render(s) running, each needs about ${SLOT_BYTES / GB} GB free and ${SLOT_CORES} cores): render again once one ends`;

/** One look for a slot: the slot taken ({ ok, release }), the wait over ({ ok: false, note }), or null to look again. */
function slotStep(o, t0, timeoutMs, told, say) {
  const r = takeSlot(o);
  if (r.held) return { ok: true, release: () => fs.rmSync(path.join(o.dir || slotsDir(), String(o.pid || process.pid)), { force: true }) };
  if (Date.now() - t0 >= timeoutMs) return { ok: false, note: slotNote(o, r.running, timeoutMs) };
  if (!told) say?.(`waiting for a render slot: ${r.running} render(s) run on this machine now`);
  return null;
}

/**
 * Waits for a render slot (takeSlot), looking every `pollMs` for up to `timeoutMs`; `say` hears once that it waits.
 * Resolves { ok: true, release } (release frees the slot; a crash frees it too, its pid gone), or { ok: false, note }.
 */
async function renderSlot({ timeoutMs = SLOT_WAIT_MS, pollMs = 2000, say = null, ...o } = {}) {
  for (let t0 = Date.now(), i = 0; ; i++) {
    const r = slotStep(o, t0, timeoutMs, i > 0, say);
    if (r) return r;
    await new Promise((res) => setTimeout(res, pollMs));
  }
}

/** renderSlot for a caller that renders synchronously (lib/util/hfguard.js: its HyperFrames render is a spawnSync). */
function renderSlotSync({ timeoutMs = SLOT_WAIT_MS, pollMs = 2000, say = null, ...o } = {}) {
  for (let t0 = Date.now(), i = 0; ; i++) {
    const r = slotStep(o, t0, timeoutMs, i > 0, say);
    if (r) return r;
    sleepSync(pollMs);
  }
}

module.exports = { freeBytes, tooFull, room, alive, joinRenders, spoolShare, diskFull, withLock, takeSlot, renderSlot, renderSlotSync, slotCount, GB };
