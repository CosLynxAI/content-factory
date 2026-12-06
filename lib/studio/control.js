/**
 * The studio's hold on a run, which lives in its own process (node run.js --make, detached: closing the app or the
 * browser never stops it): what started a run (FACTORY_RUN_BY, which the studio sets on the run it starts), the Stop
 * it asks for (state/studio-stop.json, the pid of the run to stop: the director session reads it every 2 s and stops,
 * the same stop a Ctrl+C makes), the New reel it keeps queued while another run holds the factory
 * (state/studio-queue.json), and the app's key (state/studio-key: kept across starts, so a bookmarked studio stays
 * signed in; newStudioKey for a new one).
 */
const fs = require("fs");
const path = require("path");
const crypto = require("crypto");
const { spawn } = require("child_process");
const { STATE_DIR, FACTORY_ROOT } = require("../util/paths");
const { writeJsonAtomic } = require("../util/json");

const STOP = path.join(STATE_DIR, "studio-stop.json");
const QUEUE = path.join(STATE_DIR, "studio-queue.json");
// The makes' request files (node run.js --make --request <file>): the New reel's and the idea step's, by their id.
const MAKES = path.join(STATE_DIR, "studio-makes");
const KEY = path.join(STATE_DIR, "studio-key");
// A Stop older than this is for a run long gone (Windows reuses pids): never taken for this one's.
const STOP_FRESH_MS = 5 * 60 * 1000;

const read = (file) => { try { return JSON.parse(fs.readFileSync(file, "utf8")); } catch { return null; } };

/**
 * The app's key: the one kept in `file`, else a new one written there (mode 0o600, this user's only on macOS and Linux;
 * Windows ignores the mode, so there the file has the state folder's permissions).
 */
function studioKey(file = KEY) {
  // (only a missing or garbled file makes a new key: the studio reads it on every call, and a read refused for a moment
  // (an antivirus scan) must fail that call, never sign every tab out)
  try { const kept = fs.readFileSync(file, "utf8").trim(); if (/^[\w-]{32,}$/.test(kept)) return kept; } catch (e) { if (e.code !== "ENOENT") throw e; }
  return newStudioKey(file);
}

/** A new key in `file` (node run.js --new-studio-key): every tab, bookmark and media address made with the old one stops working. */
function newStudioKey(file = KEY) {
  const key = crypto.randomBytes(24).toString("base64url");
  fs.mkdirSync(path.dirname(file), { recursive: true });
  // (written over the old one, never deleted first: a studio reading it in between would make a key of its own)
  fs.writeFileSync(file, key, { mode: 0o600 });
  return key;
}

/** Who started this process's run: the studio, else the command line (a host pipeline's run never comes through run.js). */
const startedBy = () => (process.env.FACTORY_RUN_BY === "app" ? "app" : "cli");

/** Asks the run with this pid to stop. */
const requestStop = (pid) => writeJsonAtomic(STOP, { pid, at: Date.now() });

/** True (once) when the studio asked this process's run to stop. */
function stopAsked() {
  const asked = read(STOP);
  if (!asked || asked.pid !== process.pid || !(Date.now() - asked.at < STOP_FRESH_MS)) return false;
  try { fs.rmSync(STOP, { force: true }); } catch { /* asked once is enough */ }
  return true;
}

/** The New reel or paused film waiting for the factory ({ at, make | resume, tries? }), or null. */
const queued = () => read(QUEUE);
const queue = (extra = {}) => writeJsonAtomic(QUEUE, { at: new Date().toISOString(), ...extra });
const unqueue = () => { try { fs.rmSync(QUEUE, { force: true }); } catch { /* the next tick */ } };

// A reel whose process cannot start is queued again this many times in all.
const START_TRIES = 3;

/**
 * Starts a New reel in its own process, detached from the studio's, and returns its pid; `onExit` is called when it
 * ends. `make` is its request file (node run.js --make --request <file>, the command line's one code path, lib/make.js),
 * or `resume` a paused film's job folder (node run.js --resume <job>).
 */
function spawnRun(onExit = () => {}, { make, resume, tries = 0, spawnFn = spawn } = {}) {
  const child = spawnFn(process.execPath, ["run.js", ...(resume ? ["--resume", resume] : ["--make", "--request", make])], { cwd: FACTORY_ROOT, detached: true, stdio: "ignore", windowsHide: true, env: { ...process.env, FACTORY_RUN_BY: "app" } });
  child.on("error", () => {
    // (a process that never started: the reel is queued again for the studio's next tick to start; past START_TRIES it is let go)
    if (tries + 1 < START_TRIES) try { queue({ ...(resume ? { resume } : { make }), tries: tries + 1 }); } catch { /* lost */ }
    onExit();
  });
  child.on("exit", onExit);
  child.unref();
  return child.pid;
}

/**
 * Posts the reel with ledger key `key` now, the studio's Post now: node run.js --publish --id <key> in its own process,
 * detached as a run is, through publishNow and every gate it keeps; returns its pid. `onExit` is called when it ends.
 */
function spawnPost(key, onExit = () => {}) {
  const child = spawn(process.execPath, ["run.js", "--publish", "--id", key], { cwd: FACTORY_ROOT, detached: true, stdio: "ignore", windowsHide: true, env: { ...process.env, FACTORY_RUN_BY: "app" } });
  child.on("error", () => onExit());
  child.on("exit", onExit);
  child.unref();
  return child.pid;
}

/**
 * The window the owner signs in to the product's app in (node run.js --app-login <url>, lib/appCapture.js): its own
 * process, detached as a run is; the window stays until the owner closes it. Returns its pid.
 */
function spawnAppLogin(url) {
  const child = spawn(process.execPath, ["run.js", "--app-login", url], { cwd: FACTORY_ROOT, detached: true, stdio: "ignore", windowsHide: true, env: { ...process.env, FACTORY_RUN_BY: "app" } });
  child.on("error", () => {});
  child.unref();
  return child.pid;
}

module.exports = { studioKey, newStudioKey, spawnAppLogin, startedBy, requestStop, stopAsked, queued, queue, unqueue, spawnRun, spawnPost, STOP, KEY, MAKES, START_TRIES };
