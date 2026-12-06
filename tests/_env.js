// Preloaded by `npm test` (node --require) and required at the top of every test file, so a file
// run on its own is isolated too: no .env (the factory's or its host's) reaches a test, no real key or
// posting flag is set, and every state file, the host folder and the run locks live in a throwaway dir.
// Nothing here ever reaches the network.
//
// Settings: the .env names (keys, the go-live switches, the Instagram account, the host) are set in
// process.env before config.js loads; every other setting, the channel too, is set on the config object
// itself (withConfig below), as a buyer edits config.js.
const fs = require("fs");
const os = require("os");
const path = require("path");

// No test ever installs a package: a worktree's node_modules (and engine/node_modules) can be a junction to the shared
// install, and an install through it wipes that. Before any module of the factory takes its child_process functions,
// each refuses a package install (bun, npm, pnpm, yarn, pip, winget, brew) by throwing, and the attempt fails this
// test file at its exit even when the code caught the throw. lib/filmEngine.js installEngine refuses on its own under
// FACTORY_OFFLINE (set below), so a child the tests start does not install either.
const INSTALL = /\b(?:bun|npm|pnpm|yarn|pip3?|winget|brew)(?:\.cmd|\.exe)?["']?\s+(?:install|ci|add|i)\b|\b(?:bun|npm)(?:\.cmd|\.exe)?["']?\s+run\s+engine:install\b|-m\s+pip\s+install\b/i;
const installs = [];
const childProcess = require("child_process");
for (const name of ["spawn", "spawnSync", "exec", "execSync", "execFile", "execFileSync"]) {
  const real = childProcess[name];
  const guarded = function (cmd, args, ...rest) {
    const line = [cmd, ...(Array.isArray(args) ? args : [])].join(" ");
    if (INSTALL.test(line)) {
      installs.push(line);
      throw new Error(`a test spawned a package install (${line.slice(0, 160)}): stub it (tests/_env.js)`);
    }
    return real.call(this, cmd, args, ...rest);
  };
  // (util.promisify(exec) and its kin read their custom promisified form off the function)
  for (const s of Object.getOwnPropertySymbols(real)) guarded[s] = real[s];
  childProcess[name] = guarded;
}
process.on("exit", () => {
  if (!installs.length) return;
  console.error(`A test spawned ${installs.length} package install(s), each refused: ${installs.join(" | ").slice(0, 400)}`);
  process.exitCode = 1;
});

// config.js loads factory/.env (or the host's) with dotenv: here that load does nothing, so a test sees
// the defaults and what it sets itself, never the machine's settings (its account, a key).
require("dotenv").config = () => ({ parsed: {} });

for (const key of ["OPENROUTER_API_KEY", "ELEVENLABS_API_KEY", "ANTHROPIC_API_KEY", "FACTORY_IG_GRAPH_TOKEN", "FACTORY_STORE_KEY", "FACTORY_OWNER_KEY"]) process.env[key] = "";
process.env.FACTORY_ENABLED = "false";
// (never the machine's channel.json: lib/channelFile.js; the tests' own channel is laid on below)
process.env.FACTORY_CHANNEL_FILE = "none";
// (node --test sets it per file; a file run alone sets it here; never in the runner itself)
if (!process.env.NODE_TEST_CONTEXT && !process.execArgv.includes("--test")) process.env.NODE_TEST_CONTEXT = "standalone";

// (named for its process: a run killed before its exit handler (a timeout, a closed window) cannot remove its folder,
// so each run first removes every test folder, and every scripts/release-test.js tree, whose process is gone)
const { removeTree } = require("../lib/cleanup");
const alive = (pid) => { try { process.kill(pid, 0); return true; } catch (e) { return e.code === "EPERM"; } };
// (a child of a test whose own temp folder is already gone starts it again, so its sweep and its own folder have somewhere to be)
fs.mkdirSync(os.tmpdir(), { recursive: true });
for (const name of fs.readdirSync(os.tmpdir())) {
  const pid = /^factory-(?:release-)?test-(\d+)-/.exec(name)?.[1];
  if (pid && !alive(Number(pid))) try { removeTree(path.join(os.tmpdir(), name)); } catch { /* a file still held: the next run */ }
}
const TMP_ROOT = fs.mkdtempSync(path.join(os.tmpdir(), `factory-test-${process.pid}-`));
// (and it is the temp folder: what the code, a child (a trial, Chrome, bun) or a killed one leaves in os.tmpdir() goes with it)
for (const key of ["TEMP", "TMP", "TMPDIR"]) process.env[key] = TMP_ROOT;
process.env.FACTORY_HOST_DIR = path.join(TMP_ROOT, "host");
fs.mkdirSync(process.env.FACTORY_HOST_DIR);

// The library a test reads (lib/util/paths.js LIBRARY_DIR): a throwaway view of this checkout's library/, so no test writes or
// deletes in the real one (a run's end deletes the films and recordings it used: lib/store.js cleanRun) and each test file
// starts from the library as it was. Its notes are copies, every other file a hard link (free on one disk; a delete or an
// atomic replace never reaches the original), the vendored repositories and the bench's sources one link each (nothing
// in a test writes them). A test's child process (a trial) shares its parent's view, as both shared the library.
// shortcut: a media file rewritten in place (not replaced) reaches the original through its hard link; the factory's writers
// write new files or replace whole ones. Upgrade to copies if one ever rewrites in place.
// (the runner of `npm test` (node --test) runs no test: each test file's own process makes its own view)
if (!process.env.FACTORY_LIBRARY_DIR && !process.execArgv.includes("--test")) {
  const LINKED = new Set(["repos", "sources"]);
  const real = path.join(__dirname, "..", "library");
  const view = (from, to) => {
    fs.mkdirSync(to, { recursive: true });
    for (const e of fs.readdirSync(from, { withFileTypes: true })) {
      const [a, b] = [path.join(from, e.name), path.join(to, e.name)];
      if (e.isDirectory()) {
        if (from === real && LINKED.has(e.name)) fs.symlinkSync(a, b, "junction");
        else view(a, b);
      } else if (e.isFile()) {
        if (/\.(json|md|txt)$/i.test(e.name)) fs.copyFileSync(a, b);
        else try { fs.linkSync(a, b); } catch { fs.copyFileSync(a, b); }
      }
    }
  };
  if (fs.existsSync(real)) view(real, path.join(TMP_ROOT, "library"));
  process.env.FACTORY_LIBRARY_DIR = path.join(TMP_ROOT, "library");
}
// (and never the owner's own copies of the films (owner/media, lib/recipes.js): a run would copy THE TARGET's video into the
// view and add the beats seat, so the calls a test expects would depend on what this machine's owner keeps)
if (!process.env.FACTORY_OWNER_MEDIA) process.env.FACTORY_OWNER_MEDIA = path.join(TMP_ROOT, "owner-media");
// (nor this machine's brand/ (lib/brand.js dir): a kit file it holds would pass a check that expects it missing)
process.env.FACTORY_BRAND_DIR = path.join(TMP_ROOT, "brand");

// config.js, as a test sees it: the state folder (ledger, locks, caches, jobs) is the throwaway one, set
// before anything loads lib/util/paths.js. A FACTORY_STATE_DIR left in the shell (a sandbox's, or the live state's) would
// win in paths.js and in every child a test starts: it is the throwaway folder too.
process.env.FACTORY_STATE_DIR = path.join(TMP_ROOT, "factory-state");
// (and a session's workspace and skill: a test that needs one sets its own)
delete process.env.FACTORY_WORKSPACE;
delete process.env.FACTORY_SKILL;
const config = require("../config");
// The channel the tests read: tests/fixtures/channel.json, laid on as if it were config.js's own section 1 (which
// ships as an empty template), so no test depends on what config.js ships or on the machine's channel.json, and the
// studio still sees no channel.json (FACTORY_CHANNEL_FILE stays "none").
const channelFile = require("../lib/channelFile");
channelFile.apply(config, path.join(__dirname, "fixtures", "channel.json"));
channelFile.apply(config, null);
const liveState = config.machine.stateDir;
config.machine.stateDir = process.env.FACTORY_STATE_DIR;
fs.mkdirSync(config.machine.stateDir);
// (what this machine's library holds, as a copy: the recipes' outputs it made and the sources found gone, so a test
// reads the library this machine has; a test's writes go to the copy, never the live state)
for (const f of ["library-downloads.json", "library-unavailable.json"]) try { fs.copyFileSync(path.resolve(__dirname, "..", liveState, f), path.join(config.machine.stateDir, f)); } catch { /* a fresh clone: none */ }
// (the free space of the disk the tests run on is not what a test checks: one that checks it sets its own floor)
config.machine.minFreeGB = 0;
// (a library file not on disk is left out, never downloaded: a test that downloads passes its own store, lib/store.js)
config.machine.libraryStore = "";
config.machine.backend = "";
// (nor made from its recipe: no film is watched and no viewer started, and a repository's fetch fails as a refused
// connection would, so nothing is marked gone; the recipes' own tests stand in for the watching and the download)
process.env.FACTORY_OFFLINE = "1";
// (no test downloads or runs the local voice: with no key a test's machine has none, and its reels are unnarrated;
// the local voice's own tests set a model and stub it)
config.voice.local.model = "";
// (nor the local transcriber: a test that hears footage passes its own, or sets a model and stubs it)
config.voice.local.hear = "";

/**
 * Sets config values by their path in config.js ({ "budgets.reelAgentMinutes": 60, "quality.rounds.publish": 1 })
 * and returns a function that puts them back. A path config.js does not have throws, so a test never sets a
 * value nothing reads. "switches.<key>" sets one of the studio's settings (lib/checkpoints.js: the reel-quality
 * switches, igAccount, post), as the owner sets it in setup or the studio.
 */
function setConfig(changes) {
  const undo = [];
  const switches = Object.entries(changes).filter(([k]) => k.startsWith("switches."));
  if (switches.length) {
    const checkpoints = require("../lib/checkpoints");
    const was = fs.existsSync(checkpoints.SETTINGS) ? fs.readFileSync(checkpoints.SETTINGS) : null;
    const problem = checkpoints.change(Object.fromEntries(switches.map(([k, v]) => [k.slice("switches.".length), v])));
    if (problem) throw new Error(`a switch the studio refuses: ${problem}`);
    undo.push([{ set _(v) { if (was) fs.writeFileSync(checkpoints.SETTINGS, was); else fs.rmSync(checkpoints.SETTINGS, { force: true }); } }, "_", null]);
  }
  for (const [key, value] of Object.entries(changes).filter(([k]) => !k.startsWith("switches."))) {
    const parts = key.split(".");
    const last = parts.pop();
    const obj = parts.reduce((o, p) => {
      if (!o || typeof o[p] !== "object") throw new Error(`config has no section ${parts.join(".")} (setting ${key})`);
      return o[p];
    }, config);
    if (!(last in obj)) throw new Error(`config has no setting ${key}`);
    undo.push([obj, last, obj[last]]);
    obj[last] = value;
  }
  return () => { for (const [obj, k, v] of undo.reverse()) obj[k] = v; };
}

/** Runs fn (sync or async) with these config values set (see setConfig); puts them back after. */
function withConfig(changes, fn) {
  const restore = setConfig(changes);
  let out;
  try { out = fn(); } catch (e) { restore(); throw e; }
  if (out && typeof out.then === "function") return out.finally(restore);
  restore();
  return out;
}

/**
 * The test render scale (lib/frame.js FACTORY_TEST_RENDER): every frame a sixth a side (9:16 at 180x320), its zones and type
 * with it, so a reel, a mix or a render is made tiny while every step, join, file and check still runs. A file that renders
 * whole reels calls it first, before the film modules load (they take the frame once); its child processes inherit it.
 * The other files keep the real frames their numbers are about.
 */
const tinyRender = () => { process.env.FACTORY_TEST_RENDER = "6"; };

// (lib/cleanup.js's removeTree never follows a link: a workspace holds a node_modules junction to the engine's shared install)
process.on("exit", () => { try { removeTree(TMP_ROOT); } catch { /* a file still held: the next run's sweep above */ } });

module.exports = { TMP_ROOT, removeTree, setConfig, withConfig, tinyRender, installs, INSTALL };
