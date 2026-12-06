// Where the factory keeps its state and finds its host's files (a pipeline repo around it, if any).
// The folders come from config.js (config.machine.stateDir; config.host from .env); this resolves them.
const fs = require("fs");
const os = require("os");
const path = require("path");
const config = require("../../config");

/** The factory package root (the repository root when the factory stands alone). */
const FACTORY_ROOT = path.resolve(__dirname, "../..");
/**
 * A configured path: "~" is the home folder; a relative one is taken from the factory folder, never from
 * where the process was started (inside a host pipeline that is the pipeline's root). An absolute one is
 * kept as it is.
 */
const fromFactory = (p) => {
  const s = String(p).trim().replace(/^"(.*)"$/, "$1");
  return /^~(?=$|[\\/])/.test(s) ? path.join(os.homedir(), s.slice(1)) : path.resolve(FACTORY_ROOT, s);
};
/** The ledger, lock, voice cache, jobs and logs (config.machine.stateDir). */
// (a value of the wrong kind, or a section deleted, is the doctor's FAIL: here it only must not stop the load)
const text = (v) => (typeof v === "string" && v.trim() ? v : "");
const CONFIG_STATE_DIR = fromFactory(text(config.machine?.stateDir) || "state");
// (FACTORY_STATE_DIR: a sandbox studio's throwaway state, lib/studio/sandbox.js; every process it starts inherits it)
const STATE_DIR = process.env.FACTORY_STATE_DIR ? path.resolve(process.env.FACTORY_STATE_DIR) : CONFIG_STATE_DIR;
/**
 * config.machine.toolDirs: folders searched before PATH for ffmpeg, ffprobe, bun and every other program the
 * factory and its agent start by name. Put at the front of this process's PATH once, so every child inherits it.
 */
const TOOL_DIRS = (Array.isArray(config.machine?.toolDirs) ? config.machine.toolDirs : []).filter((d) => typeof d === "string" && d.trim()).map(fromFactory);
/**
 * The folders the tools' installers put them in that exist: [before PATH, after PATH]. On macOS Homebrew's (Apple Silicon
 * /opt/homebrew, Intel /usr/local): ffmpeg-full (the Homebrew ffmpeg with libsoxr) is keg-only, never linked into bin, so
 * its bin goes first; Homebrew's own bin goes last, for a shell or a scheduler that never ran `brew shellenv`. Last too,
 * on every system, bun's ~/.bun/bin and, on macOS and Linux, ~/.local/bin (Claude Code's installer): a terminal opened
 * before the install, the login item or a desktop session may not have them on PATH.
 */
function installDirs(platform = process.platform, exists = fs.existsSync, home = os.homedir()) {
  const P = platform === "win32" ? path.win32 : path.posix;
  const prefixes = platform === "darwin" ? ["/opt/homebrew", "/usr/local"] : [];
  const own = [P.join(home, ".bun", "bin"), ...(platform === "win32" ? [] : [P.join(home, ".local", "bin")])];
  return [prefixes.map((p) => `${p}/opt/ffmpeg-full/bin`).filter((d) => exists(d)), [...prefixes.map((p) => `${p}/bin`), ...own].filter((d) => exists(d))];
}
{
  const [brewFirst, brewLast] = installDirs();
  const front = [...TOOL_DIRS, ...brewFirst];
  if (front.length || brewLast.length) {
    const rest = String(process.env.PATH || "").split(path.delimiter).filter((p) => p && !front.includes(p));
    process.env.PATH = [...front, ...rest, ...brewLast.filter((d) => !rest.includes(d))].join(path.delimiter);
  }
}
/**
 * The library (library/: the films, the craft, the music, the sound effects, the repositories, the models). FACTORY_LIBRARY_DIR
 * moves it: tests/_env.js points every test at a throwaway view of it, so no test writes or deletes in the real one.
 */
const LIBRARY_DIR = process.env.FACTORY_LIBRARY_DIR ? path.resolve(process.env.FACTORY_LIBRARY_DIR) : path.join(FACTORY_ROOT, "library");
/** The pipeline repo the factory runs inside, for its run lock and the agent's secret rules, when it does (.env FACTORY_HOST_DIR). */
const HOST_ROOT = fromFactory(text(config.host?.dir) || "..");

/**
 * Under a test runner (NODE_TEST_CONTEXT, as util/log.js reads it) the live state folder is never used: a
 * test, or a process a test starts, that did not set its own (tests/_env.js does) stops here, before it reads
 * the real ledger or takes the real lock. Called by the ledger and the factory lock. (Windows names a
 * folder in any case: "STATE" or a lowercase drive letter is the live folder too.)
 */
function assertTestState() {
  const fold = (p) => (process.platform === "win32" ? p.toLowerCase() : p);
  if (process.env.NODE_TEST_CONTEXT && fold(path.resolve(STATE_DIR)) === fold(path.join(FACTORY_ROOT, "state"))) {
    throw Object.assign(new Error("a test reached the live state folder (factory/state): set config.machine.stateDir first (tests/_env.js does)"), { code: "TEST_LIVE_STATE" });
  }
}

/**
 * How the factory names itself to the sites it fetches from: the product and our own site, which meets what archives such
 * as Wikimedia ask for (a contact), after `prefix` when a site expects a browser-like agent. Nothing of the user is in
 * it: agents read what it says into pages and tools.
 */
const userAgent = (prefix = "") => (prefix ? `${prefix}ContentFactory/1.0; +https://coslynx.com)` : "ContentFactory/1.0 (+https://coslynx.com)");

/**
 * One of the maintainers' scripts (scripts/<name>.js: the gold intake and naming), or null where it is not, which the caller says in one line.
 */
const ownerScript = (name) => {
  const file = path.join(FACTORY_ROOT, "scripts", `${name}.js`);
  return fs.existsSync(file) ? require(file) : null;
};

/** Whether `file` lies inside the folder `root` (never the folder itself, a path out of it, nor one on another drive). */
const within = (root, file) => { const r = path.relative(path.resolve(root), path.resolve(file)); return Boolean(r) && r !== ".." && !r.startsWith(`..${path.sep}`) && !path.isAbsolute(r); };

module.exports = { within, FACTORY_ROOT, LIBRARY_DIR, STATE_DIR, CONFIG_STATE_DIR, HOST_ROOT, fromFactory, userAgent, assertTestState, installDirs, ownerScript };
