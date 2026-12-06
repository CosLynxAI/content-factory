/**
 * The film engine (factory/engine): P(doom)'s three.js engine (MIT, Giacomo Magnanini) made reusable
 * for reels: the kits draw on P(doom)'s renderer (HDR, an emission glow pass, halation, a tone curve on lit 3D, film
 * grain, vignette, adaptive sub-frame motion blur, kerned type with a width axis, single-stroke fonts, GPU lines).
 *
 * A job gets its own copy (agent-pdoom/): the engine's sources, node_modules shared through a
 * junction, the house fonts copied from the library and the engine's own (a copy, so nothing the agent
 * does in its workspace can reach the library's files), and public/data/ written from this
 * reel's voice and music (engineData.js). A kit clip (lib/kitClip.js) and the plates bench (lib/bench/plates.js) render
 * in a fresh copy of their own, with bun.
 */
const fs = require("fs");
const crypto = require("crypto");
const path = require("path");
const { spawnSync } = require("child_process");
const { lyricsJson, audioJson } = require("./engineData");
const { frameOf } = require("./frame");
const brand = require("./brand");
const brandKit = require("./brandKit");
const { resolveBin } = require("./opus");
const { killTree } = require("./util/proc");
const { alive } = require("./util/disk");
const { writeJsonAtomic } = require("./util/json");
const { googleChrome } = require("./util/chrome");
const { FACTORY_ROOT } = require("./util/paths");
const config = require("../config");

const ENGINE_DIR = path.join(FACTORY_ROOT, "engine");
// The type library (engine/fonts/fonts.json: every face a reel may show, with its licence) and the single-stroke
// fonts (from P(doom)'s repository), and the typewriter of the paper kit.
const ENGINE_FONTS = path.join(ENGINE_DIR, "fonts");
const TYPEWRITER_FONT = path.join(ENGINE_FONTS, "SpecialElite-Regular.ttf");
const SOURCES = ["src", "scripts", "plates", "kits", "index.html", "package.json", "bun.lock", "tsconfig.json", "tsconfig.scripts.json", "vite.config.ts", "LICENSE", "ENGINE.md"];

/** A render's sub-frames and shutter: a kit clip's, and the plates bench's timing of it. */
const PERF_FLAGS = ["--samples", "auto", "--max-samples", "36", "--shutter", "0.5"];
// On Windows `bun` is often an npm .cmd shim: run the bun.exe it launches, without a shell.
let bunPath = null;
// (a name not found yet is looked up again: bun installed from the studio's Machine page is found with no restart)
const bun = () => (bunPath && path.isAbsolute(bunPath) ? bunPath : (bunPath = resolveBin("bun")));
const bunOk = () => spawnSync(bun(), ["--version"], { encoding: "utf8", timeout: 15000, windowsHide: true }).status === 0;
/**
 * The engine's packages its package.json names (dependencies and devDependencies) that its node_modules
 * lacks: an engine updated with a new package needs `bun install` again. Every name when package.json is unreadable.
 */
function missingDeps(engineDir = ENGINE_DIR) {
  let pkg = null;
  try { pkg = JSON.parse(fs.readFileSync(path.join(engineDir, "package.json"), "utf8")); } catch { return ["package.json"]; }
  const names = Object.keys({ ...(pkg.dependencies || {}), ...(pkg.devDependencies || {}) });
  return names.filter((d) => !fs.existsSync(path.join(engineDir, "node_modules", d, "package.json")));
}

const offline = () => process.env.FACTORY_OFFLINE === "1";

/**
 * Installs the engine's dependencies once (bun install in `dir`, factory/engine). Returns true when ready. Never under
 * FACTORY_OFFLINE (the tests): a worktree's engine/node_modules can be a junction to the shared install, which an
 * install through it wipes.
 */
function installEngine({ dir = ENGINE_DIR } = {}) {
  if (!missingDeps(dir).length) return true;
  if (offline() || !bunOk()) return false;
  const r = spawnSync(bun(), ["install"], { cwd: dir, encoding: "utf8", timeout: 10 * 60 * 1000, windowsHide: true });
  return r.status === 0 && !missingDeps(dir).length;
}

/**
 * Why this machine's ffmpeg cannot make a reel, or "" when it can: ffprobe beside it, libx264 (the renders and the mix
 * encode with it) and the soxr resampler (every narration take is resampled with it). Asked before a run's first paid
 * call: without them each take is paid for, then lost, and the story is voiced again the next run.
 */
function ffmpegMissing(run = (bin, args) => spawnSync(bin, args, { timeout: 30000, windowsHide: true }).status === 0) {
  if (!run("ffprobe", ["-version"])) return "ffmpeg and ffprobe are not on PATH (node run.js --doctor says how to install them)";
  const sound = ["-f", "lavfi", "-i", "anullsrc=r=44100", "-t", "0.1", "-af", "aresample=48000:resampler=soxr", "-f", "null", "-"];
  const picture = ["-f", "lavfi", "-i", "color=s=64x64:d=0.1", "-c:v", "libx264", "-f", "null", "-"];
  if (!run("ffmpeg", ["-hide_banner", "-loglevel", "error", ...sound]) || !run("ffmpeg", ["-hide_banner", "-loglevel", "error", ...picture])) return "this ffmpeg lacks libx264 or the soxr resampler (install a full build: node run.js --doctor says which)";
  return "";
}

/** Why the engine cannot run here, or "" when it can (a full ffmpeg, bun, its install, Google Chrome, HyperFrames' Chrome, the house fonts). */
function engineMissing() {
  const ff = module.exports.ffmpegMissing();
  if (ff) return ff;
  if (!bunOk()) return "bun is not installed (https://bun.sh)";
  if (!installEngine()) return offline() ? "the engine's packages are not installed, and FACTORY_OFFLINE installs nothing (npm run engine:install)" : "bun install failed in factory/engine";
  // the renderer drives Google Chrome (playwright's "chrome" channel)
  if (!googleChrome()) return "Google Chrome is not installed (the renderer drives it headless)";
  if (!require("./util/hfguard").ensureChrome()) return "HyperFrames could not fetch its Chrome (run: node node_modules/hyperframes/bin/hyperframes.mjs browser ensure)";
  if (![path.join(ENGINE_FONTS, "fonts.json"), TYPEWRITER_FONT].every((f) => fs.existsSync(f))) return "the house fonts are missing from engine/fonts (restore the folder from the factory's repository)";
  return "";
}

/** Copies a tree (the fonts, ~11 MB: a hard link would let a write in the workspace change the library's file). */
function copyTree(from, to) {
  fs.mkdirSync(to, { recursive: true });
  for (const e of fs.readdirSync(from, { withFileTypes: true })) {
    const a = path.join(from, e.name), b = path.join(to, e.name);
    if (e.isDirectory()) copyTree(a, b);
    else if (!fs.existsSync(b)) fs.copyFileSync(a, b);
  }
}

/** The shared install's link: a junction on Windows (no admin rights or Developer Mode), a plain symlink on macOS and Linux. */
const linkType = (platform = process.platform) => (platform === "win32" ? "junction" : "dir");

/**
 * A fresh copy of the engine in workDir, ready for this piece's scenes, its look cast from `kit` (the channel's brand kit:
 * its colours as the palette roles, its text face as TYPE.claim and TYPE.label, its faces, logos and pictures copied into
 * public/; null keeps the engine's own look, as the plates are drawn: they are the engine's, never a channel's) and its
 * frame with `frame` (the channel's: lib/frame.js). `brandDir`: the kit's brand/ folder (a make's own channel's); `format`: its
 * series format, whose parts go into src/series/ (the channel's with a kit, none for the plates).
 */
function prepareEngine(workDir, { kit = brand.kit(), frame = config.channel.frame, brandDir = brand.dir(), format = kit ? config.channel.format : null } = {}) {
  fs.mkdirSync(workDir, { recursive: true });
  for (const entry of SOURCES) {
    // (plates/: the kits drawn for this frame, lib/kits.js)
    const from = entry === "plates" ? require("./kits").plateDir(frame) : path.join(ENGINE_DIR, entry);
    if (fs.existsSync(from)) fs.cpSync(from, path.join(workDir, entry), { recursive: true });
  }
  const nm = path.join(workDir, "node_modules");
  // (existsSync follows the link: a junction whose target moved reads as missing and must be replaced)
  try { if (fs.lstatSync(nm).isSymbolicLink() && !fs.existsSync(nm)) fs.unlinkSync(nm); } catch { /* none yet */ }
  if (!fs.existsSync(nm)) fs.symlinkSync(path.join(ENGINE_DIR, "node_modules"), nm, linkType());
  copyTree(ENGINE_FONTS, path.join(workDir, "public/fonts"));
  for (const d of ["public/data", "public/media", "out"]) fs.mkdirSync(path.join(workDir, d), { recursive: true });
  const look = path.join(workDir, "src/look.ts");
  const staged = brandKit.stage(kit, workDir, brandDir);
  if (staged.roles) castRoles(look, { ...staged.roles, ...staged.type });
  if (staged.fonts.length) castFonts(look, staged.fonts);
  // (and its motion: the brand's curves and pace over the engine's EASE and DUR tokens)
  if (kit?.motion?.curves || kit?.motion?.pace) castMotion(look, kit.motion);
  fs.writeFileSync(path.join(workDir, "src/format.ts"), framedFormat(frame));
  // (the channel's series format: its fixed parts, imported by every reel)
  require("./seriesFormat").stage(workDir, format, brandDir);
}

// (what a workspace's agent authors under src/; src/format.ts is written for the job's frame)
const AUTHORED = new Set(["scenes", "look.ts", "timeline.ts", "format.ts"]);
/**
 * A workspace's engine files brought current: everything prepareEngine copied that its agent never authors (the renderer,
 * its configs, src/engine, the entry, the kit cards and the manual) copied again from the engine as it is now, so a factory
 * update reaches a job made before it; the agent's own src/scenes, look.ts and timeline.ts and every folder it fills stay.
 * The plates (reference pictures, nothing a render runs) are left. A link where an engine file belongs is removed, never followed.
 */
function refreshEngine(workDir, frame = require("./frame").jobFrame(workDir)) {
  const put = (from, to) => {
    try { if (fs.lstatSync(to).isSymbolicLink()) fs.unlinkSync(to); } catch { /* not there yet */ }
    fs.cpSync(from, to, { recursive: true, force: true });
  };
  for (const entry of SOURCES.filter((e) => e !== "plates" && fs.existsSync(path.join(ENGINE_DIR, e)))) {
    if (entry !== "src") { put(path.join(ENGINE_DIR, entry), path.join(workDir, entry)); continue; }
    for (const e of fs.readdirSync(path.join(ENGINE_DIR, "src")).filter((n) => !AUTHORED.has(n))) put(path.join(ENGINE_DIR, "src", e), path.join(workDir, "src", e));
  }
  fs.writeFileSync(path.join(workDir, "src/format.ts"), framedFormat(frame));
}

/**
 * The engine's src/format.ts with frame `frame`'s size and zones (lib/frame.js) and the channel's language written over its own, the numbers every
 * scene lays out from (as shipped it holds 9:16's, so a 9:16 copy is the engine's byte for byte).
 */
function framedFormat(frame, src = fs.readFileSync(path.join(ENGINE_DIR, "src/format.ts"), "utf8")) {
  const f = frameOf(frame);
  const vals = { W: f.w, H: f.h, SAFE: f.safe, CAPTIONS: f.captions, LANG: JSON.stringify(config.channel.language || "en").replace(/"/g, "'") };
  for (const [k, v] of Object.entries(vals)) {
    const re = new RegExp(`^export const ${k} = .*;$`, "m");
    if (!re.test(src)) throw new Error(`the engine's src/format.ts has no "export const ${k} = ...;" line for the frame`);
    src = src.replace(re, `export const ${k} = ${typeof v !== "object" ? v : `{ ${Object.entries(v).map(([a, b]) => `${a}: ${b}`).join(", ")} }`};`);
  }
  return src;
}

/**
 * Writes `roles` ({ role: value }: palette colours, type faces) into a workspace's src/look.ts, over the seed's values:
 * the brand's accent, so a piece starts in the channel's colour, or a plate's whole cast. A role the file lacks throws.
 */
function castRoles(lookFile, roles) {
  let src = fs.readFileSync(lookFile, "utf8");
  for (const [role, value] of Object.entries(roles)) {
    const re = new RegExp(`^(\\s*${role}:\\s*)'[^']*'`, "m");
    if (!re.test(src)) throw new Error(`${lookFile} has no ${role} role to cast`);
    src = src.replace(re, `$1'${value}'`);
  }
  fs.writeFileSync(lookFile, src);
}

/**
 * Leaves a film's type roles uncast ('') in its src/look.ts where they still hold the engine's own faces (the plates'
 * look), so the brand's faces castRoles wrote stay and the rest wait for the director's cast.
 */
function uncastType(lookFile) {
  const seed = fs.readFileSync(path.join(ENGINE_DIR, "src/look.ts"), "utf8"), src = fs.readFileSync(lookFile, "utf8");
  const role = (s, k) => new RegExp(`^\\s*${k}:\\s*'([^']*)'`, "m").exec(s)?.[1];
  castRoles(lookFile, Object.fromEntries(["key", "claim", "label", "tag"].filter((k) => role(src, k) === role(seed, k)).map((k) => [k, ""])));
}

/**
 * Writes the brand's faces (brandKit.stage's `fonts`: [{ family, file, weight }], the files in public/fonts/) as the look's
 * EXTRA_FONTS, so the engine loads them and a scene sets type in them with font(family, px).
 */
function castFonts(lookFile, fonts) {
  const src = fs.readFileSync(lookFile, "utf8");
  const re = /^(export const EXTRA_FONTS: [^=\n]*= )\[\];$/m;
  if (!re.test(src)) throw new Error(`${lookFile} has no empty EXTRA_FONTS to list the brand's faces in`);
  fs.writeFileSync(lookFile, src.replace(re, (_, head) => `${head}${JSON.stringify(fonts)};`));
}

/**
 * Writes the brand's motion language (the kit's `motion`: curves { enter, exit, move, pop } of { bezier }, and pace) over the
 * seed's MOTION in a workspace's src/look.ts, so the engine's EASE tokens move on the brand's curves and its DUR and STAGGER
 * tokens run at the brand's pace; a role the brand has no curve for keeps the house's. The UI's own transitions (`ui`) are
 * never cast: they drive recreated UI moves only. A MOTION the file lacks throws.
 */
function castMotion(lookFile, motion) {
  let src = fs.readFileSync(lookFile, "utf8");
  const curves = /^(\s*)curves: \{ enter: null, exit: null, move: null, pop: null \},$/m, pace = /^(\s*)pace: 1,$/m;
  if (!curves.test(src) || !pace.test(src)) throw new Error(`${lookFile} has no MOTION to cast the brand's motion over`);
  const b = (role) => (Array.isArray(motion.curves?.[role]?.bezier) ? `[${motion.curves[role].bezier.join(", ")}]` : "null");
  src = src.replace(curves, (_, sp) => `${sp}curves: { ${["enter", "exit", "move", "pop"].map((r) => `${r}: ${b(r)}`).join(", ")} },`);
  if (Number.isFinite(motion.pace) && motion.pace > 0) src = src.replace(pace, (_, sp) => `${sp}pace: ${motion.pace},`);
  fs.writeFileSync(lookFile, src);
}

/**
 * public/data/: this reel's narration (lyrics.json), music and script-line grid (audio.json), and the voice
 * for the preview. `sceneCount`: the number of script lines, so a silent line (no voiceover) still gets
 * its section sN (lines after the last voiced one are known only from it); `lineBeats`: an unnarrated film's beats a line, so each line's section sits on its bars.
 */
function writeEngineData(workDir, { voice = null, music = null, seconds, sceneCount = 0, lineBeats = null }) {
  const data = path.join(workDir, "public/data");
  fs.mkdirSync(data, { recursive: true });
  // (a render or another builder's edit reads them while they are rewritten: each whole, the old or the new)
  writeJsonAtomic(path.join(data, "lyrics.json"), voice ? lyricsJson(voice) : { lines: [] }, { space: 0 });
  writeJsonAtomic(path.join(data, "audio.json"), audioJson({ seconds, music, voice, sceneCount, lineBeats }), { space: 0 });
  if (voice?.file && fs.existsSync(voice.file)) fs.copyFileSync(voice.file, path.join(data, "voice.wav"));
  else fs.rmSync(path.join(data, "voice.wav"), { force: true }); // (an unnarrated settle leaves no earlier take playing in the preview)
}

/** A process's command line, or "" when it is gone. */
function commandLine(pid) {
  const r = process.platform === "win32"
    ? spawnSync("powershell", ["-NoProfile", "-NonInteractive", "-Command", `(Get-CimInstance Win32_Process -Filter "ProcessId=${Number(pid)}").CommandLine`], { encoding: "utf8", timeout: 30000, windowsHide: true })
    : spawnSync("ps", ["-o", "args=", "-p", String(pid)], { encoding: "utf8", timeout: 5000 });
  return String(r.stdout || "");
}
const isVite = (pid) => /vite/i.test(commandLine(pid));

/**
 * Stops whatever a workspace's renders left running: a render killed hard cannot run its own
 * cleanup, and one the agent left behind (its shell gone) keeps its Chrome and ffmpeg. The renderer
 * leaves its own pid in out/.render-<pid>.pid and its Vite server's in out/.vite-<pid>.pid, each with the session that
 * started it (FACTORY_SESSION): only `session`'s are stopped ("" = those no session started), every one with `all` (the
 * prune, under the factory lock). A server left without a pid file is found by the workspace path in its command line
 * (matched literally), and stopped only when the render that started it is gone: a live render's server is that render's.
 */
function stopEngineServers(workDir, { session = "", all = false } = {}) {
  const dir = path.resolve(workDir);
  const out = path.join(dir, "out");
  if (fs.existsSync(out)) {
    // renders first (their tree holds Chrome, ffmpeg and their Vite), then servers left on their own;
    // only while a pid is still what its file says: a pid from an old file may belong to anything now
    for (const [re, still] of [[/^\.render-\d+\.pid$/, (pid) => /render\.ts/i.test(commandLine(pid))], [/^\.vite-\d+\.pid$/, isVite]]) {
      let names = [];
      try { names = fs.readdirSync(out).filter((n) => re.test(n)); } catch { /* out/ is gone: nothing left to stop by its files */ }
      for (const f of names) {
        // A render that ends on its own deletes its pid file, maybe between the listing and this read:
        // one file that cannot be read or removed never keeps the others from being stopped.
        try {
          const [pid, tag = ""] = fs.readFileSync(path.join(out, f), "utf8").trim().split(/\s+/);
          if (!all && tag !== session) continue;
          if (Number(pid) > 0 && Number(pid) !== process.pid && still(Number(pid))) killTree(Number(pid));
          fs.rmSync(path.join(out, f), { force: true });
        } catch { /* gone (its render ended on its own), or held: the next stop tries it again */ }
      }
    }
  }
  if (process.platform === "win32") {
    // .Contains (case-folded) treats the path literally: [ ] * ? in a folder name are not wildcards. (an orphan only: its
    // parent, the render that started it, is no longer running)
    const needle = dir.toLowerCase().replace(/'/g, "''");
    const ps = `$all = @(Get-CimInstance Win32_Process); $up = @{}; foreach ($p in $all) { $up[[int]$p.ProcessId] = 1 }; $all | Where-Object { $_.CommandLine -and $_.CommandLine.ToLower().Contains('${needle}') -and $_.CommandLine -match 'vite' -and $_.ProcessId -ne $PID -and -not $up.ContainsKey([int]$_.ParentProcessId) } | ForEach-Object { Stop-Process -Id $_.ProcessId -Force -ErrorAction SilentlyContinue }`;
    spawnSync("powershell", ["-NoProfile", "-NonInteractive", "-Command", ps], { timeout: 60000, windowsHide: true });
  } else {
    const table = String(spawnSync("ps", ["-A", "-o", "pid=", "-o", "ppid=", "-o", "args="], { encoding: "utf8", timeout: 15000 }).stdout || "");
    for (const m of table.matchAll(/^\s*(\d+)\s+(\d+)\s+(.*)$/gm)) {
      const [pid, ppid, cmd] = [Number(m[1]), Number(m[2]), m[3]];
      // (an orphan is handed to init, or to a subreaper that is not its render)
      if (/vite/i.test(cmd) && cmd.includes(dir) && pid !== process.pid && (ppid <= 1 || !alive(ppid))) try { process.kill(pid, "SIGKILL"); } catch { /* gone */ }
    }
  }
}

/**
 * What the film engine's renderer (engine/scripts/render.ts) reads from its environment: this machine's
 * render workers and GPU backend (config.machine; "" = the engine's own choice), lib/emoji.js, which its server
 * loads for the page's emoji(), and lib/util/renderGuard.js with the disk's floor (config.machine.minFreeGB), which a video
 * takes its inputs' hash, its room and its spool's share from. Set on every render, the factory's and the
 * agent's, so a value set in a shell or .env never overrides config.js.
 */
const renderEnv = () => ({
  FACTORY_ENGINE_WORKERS: String(config.machine.renderWorkers ?? ""), FACTORY_ENGINE_ANGLE: String(config.machine.renderAngle ?? ""),
  FACTORY_EMOJI: path.join(__dirname, "emoji.js"),
  FACTORY_RENDER_GUARD: path.join(__dirname, "util/renderGuard.js"), FACTORY_MIN_FREE_GB: String(config.machine.minFreeGB ?? 0),
});

/** From the renderer's progress line ("120/900 frames  8.1 fps  eta 96s"), how far along it is and the seconds it still needs; null for any other text. */
function progressOf(text) {
  const m = [...String(text).matchAll(/(\d+)\/(\d+) frames\s+[\d.]+ fps\s+eta (\d+)s/g)].pop();
  return m ? { done: +m[1], total: +m[2], eta: +m[3] } : null;
}

module.exports = { progressOf, bun, renderEnv, missingDeps, prepareEngine, refreshEngine, framedFormat, castRoles, uncastType, castFonts, castMotion, writeEngineData, stopEngineServers, installEngine, linkType, engineMissing, ffmpegMissing, ENGINE_DIR, ENGINE_FONTS, TYPEWRITER_FONT, PERF_FLAGS };
