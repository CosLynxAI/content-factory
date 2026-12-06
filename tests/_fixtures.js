// What the tests share: the commissioned article the suites test against (fixtures/article.json),
// the subject its fixtures are about (TECH_SUBJECT), throwaway folders, and which outside tools this
// machine has. A test that needs a tool is skipped without it ({ skip: !hasFfmpeg }), never passed silently.
//
// Everything that loads the factory's config is read lazily (a getter), so a test file can set its
// environment first and still destructure this at the top.
const { TMP_ROOT, withConfig, removeTree } = require("./_env");
const fs = require("fs");
const path = require("path");
const { spawnSync } = require("child_process");
const nodeTest = require("node:test");

const ROOT = path.resolve(__dirname, "..");

// The folders a test makes go when it ends, passed or failed (an agent's workspace is a 70 MB copy of the engine, and a
// file makes dozens); one made outside a test (a file's shared fixture) stays until the process exits.
let depth = 0;
let made = [];
nodeTest.beforeEach(() => { if (depth++ === 0) made = []; });
nodeTest.afterEach(() => { if (--depth === 0) for (const d of made.splice(0)) try { removeTree(d); } catch { /* still held: the exit's removal */ } });

/** A fresh folder for one test, inside this process's test dir (removed when the test ends, or the process exits). */
const tmp = (name = "t") => { const d = fs.mkdtempSync(path.join(TMP_ROOT, `${name}-`)); if (depth) made.push(d); return d; };

const cached = (fn) => { let done = false; let v; return () => (done ? v : ((done = true), (v = fn()))); };
const runs = (bin, args) => { try { return spawnSync(bin, args, { windowsHide: true, timeout: 30000 }).status === 0; } catch { return false; } };

// The commissioned article (fixtures/article.json): bank question b001 pegged to a daylight-saving news item, with
// its reference page and a vetted brief (two story facts, two known facts). Read once, parsed on every use, so a
// test that changes its copy never changes another test's.
const articleText = cached(() => fs.readFileSync(path.join(ROOT, "fixtures/article.json"), "utf8"));

// The subject the fixtures are about (the article and the treatment): AI and the tech people use
// (tests/fixtures/subject-tech.json).
const techSubject = cached(() => JSON.parse(fs.readFileSync(path.join(__dirname, "fixtures", "subject-tech.json"), "utf8")));

/** Runs fn (sync or async) with a narration key set, as every reel needs; restores it after. */
function withVoice(fn) {
  return withConfig({ "keys.elevenlabs": "test-key" }, fn);
}

/** Runs fn with some config values changed by their path ("quality.rounds.publish"); restores them after (sync or async). */
const withSettings = withConfig;

/** Waits (polling) until check() is true or `ms` pass; returns check()'s last value. */
async function waitFor(check, ms = 10000, every = 100) {
  const end = Date.now() + ms;
  for (;;) {
    const v = check();
    if (v || Date.now() > end) return v;
    await new Promise((r) => setTimeout(r, every));
  }
}

/** True while a process with this pid exists. */
const alive = (pid) => { try { process.kill(pid, 0); return true; } catch (e) { return e.code === "EPERM"; } };

const tools = {
  hasFfmpeg: cached(() => runs("ffmpeg", ["-version"])),
  hasFfprobe: cached(() => runs("ffprobe", ["-version"])),
  // (the factory as a git checkout, not an unpacked ZIP: what git grep searches)
  inGitCheckout: cached(() => runs("git", ["-C", ROOT, "rev-parse", "--is-inside-work-tree"])),
  hasBun: cached(() => runs(require("../lib/opus").resolveBin("bun"), ["--version"])),
  hasChrome: cached(() => !!require("../lib/util/chrome").googleChrome()),
  // the film engine's install (bun install in engine/)
  hasEngine: cached(() => ["three", "vite", "playwright-core"].every((d) => fs.existsSync(path.join(ROOT, "engine/node_modules", d)))),
  // the sound effects the catalog lists, on disk (node run.js --sync-library downloads them)
  hasSfx: cached(() => Object.keys(JSON.parse(fs.readFileSync(path.join(ROOT, "library/sfx/catalog.json"), "utf8"))).every((f) => fs.existsSync(path.join(ROOT, "library/sfx", f)))),
  // the library's third-party films are on disk (made from their recipes; a fresh clone, or CI, has none of them)
  hasWithheldFilms: cached(() => {
    const dir = path.join(ROOT, "library/videos");
    return fs.existsSync(dir) && fs.readdirSync(dir).some((slug) => fs.existsSync(path.join(dir, slug, "video.mp4")) && !require("../lib/store").shippable(`videos/${slug}/video.mp4`));
  }),
  // the library's repositories on disk (node run.js --sync-library: from the store, or their recipes)
  hasRepos: cached(() => fs.existsSync(path.join(ROOT, "library/repos/hyperframes"))),
};
/** Why a test is skipped without the sound effects on disk, and without the owner's whole library. */
const NO_SFX = "needs the sound effects on disk: node run.js --sync-library downloads them";
const NO_WITHHELD = "needs the library's third-party films on disk: node run.js --sync-library makes them from their recipes (library/recipes.json)";
const NO_REPOS = "needs the library's repositories on disk: node run.js --sync-library downloads them";

/** Writes a small video with ffmpeg (lavfi source), or throws. */
function makeVideo(file, { size = "64x64", seconds = 2, color = "black", src = null, fps = 30 } = {}) {
  const input = src || `color=c=${color}:s=${size}:d=${seconds}:r=${fps}`;
  const r = spawnSync("ffmpeg", ["-hide_banner", "-loglevel", "error", "-y", "-f", "lavfi", "-i", input, "-r", String(fps), "-c:v", "libx264", "-preset", "ultrafast", "-pix_fmt", "yuv420p", file], { windowsHide: true, encoding: "utf8" });
  if (r.status !== 0) throw new Error(`ffmpeg could not make ${file}: ${r.stderr}`);
  return file;
}

/**
 * Answers job `dir`'s checkpoints as the run waits at them, as the owner's click would: each wait of a checkpoint named in
 * `answers` takes its next decision ({ choice, by, note?, edit? }), the last one again for any later wait. Returns the stop.
 */
function answering(dir, answers) {
  const checkpoints = require("../lib/checkpoints");
  const left = Object.fromEntries(Object.entries(answers).map(([k, v]) => [k, [].concat(v)]));
  const timer = setInterval(() => {
    const w = checkpoints.openWait(dir);
    const next = w && left[w.checkpoint];
    if (next?.length) checkpoints.decide(dir, w.wait, next.length > 1 ? next.shift() : next[0]);
  }, 5);
  return () => clearInterval(timer);
}

module.exports = {
  answering,
  ROOT,
  tmp,
  withVoice,
  withSettings,
  waitFor,
  alive,
  makeVideo,
  get TECH_SUBJECT() { return structuredClone(techSubject().subject); },
  get ARTICLE() { return JSON.parse(articleText()); },
  get hasFfmpeg() { return tools.hasFfmpeg(); },
  get hasFfprobe() { return tools.hasFfprobe(); },
  get inGitCheckout() { return tools.inGitCheckout(); },
  get hasBun() { return tools.hasBun(); },
  get hasChrome() { return tools.hasChrome(); },
  get hasEngine() { return tools.hasEngine(); },
  get hasSfx() { return tools.hasSfx(); },
  NO_SFX,
  get hasWithheldFilms() { return tools.hasWithheldFilms(); },
  NO_WITHHELD,
  get hasRepos() { return tools.hasRepos(); },
  NO_REPOS,
};
