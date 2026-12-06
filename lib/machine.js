/**
 * What this computer renders, measured: the perf suite (bench/plates/perf.json, one plate a class of picture, each timed
 * by `render.ts perf` with the full render's own sub-frames: 2D layers, lit 3D with ambient occlusion, depth of field, a traced hero shot, a HyperFrames beat) writes state/machine.json, {at, platform, gpu, ramGb, suite,
 * msPerFrame: {class: ms}}. `npm run doctor` and `npm run setup` measure it (about a minute); a make that finds none
 * measures it before its first Claude call, and stops there when even the cheapest picture cannot finish a film of the
 * reel's length inside config.budgets.renderMinutes (gate): a computer that cannot render a reel says so before the
 * commission, the research and the voice are paid for, never after (docs/SETUP.md, Requirements).
 *
 * The estimate is one worker's cost (the render's second worker is worth 1.1-1.4x on a roomy machine: left out, so the
 * gate leans to the safe side) and the suite is timed at the engine's default frame: 4:5 and 3:4 draw fewer pixels than
 * 9:16 and 16:9, so they come in under it.
 */
const fs = require("fs");
const os = require("os");
const path = require("path");
const crypto = require("crypto");
const { spawnSync } = require("child_process");
const config = require("../config");
const { STATE_DIR, FACTORY_ROOT } = require("./util/paths");
const { writeJsonAtomic } = require("./util/json");

const FILE = () => path.join(STATE_DIR, "machine.json");
const SUITE = path.join(FACTORY_ROOT, "bench", "plates", "perf.json");
/** The picture classes the suite times, by the plate that stands for each (a plate of SUITE). */
const CLASSES = {
  flat: { plate: "perf-flat", what: "drawn 2D layers" },
  lit3d: { plate: "perf-lit3d", what: "lit 3D" },
  dof: { plate: "perf-dof", what: "depth of field" },
  trace: { plate: "perf-trace", what: "a traced hero shot" },
  hf: { plate: "perf-hf", what: "HyperFrames beats' frames played" },
};
// The GPUs by name: a dedicated one (or an Apple M-series) renders at the speeds the limits assume; software drawing takes hours.
// (lib/doctor.js checkMachine reads them, and the requirements the site shows carry them: lib/requirements.js)
const GPU = { dedicated: /nvidia|geforce|quadro|\brtx\b|radeon (rx|pro)|\barc(\(tm\))? a\d|apple m\d/i, software: /microsoft basic|swiftshader|llvmpipe|virtualbox|vmware|parallels|hyper-v/i };
const FPS = 30;
// The frames a film's start-up and encode take apart from its pictures, in minutes.
const OVERHEAD_MIN = 1;
const STALE_DAYS = 60;

const suiteHash = () => { try { return crypto.createHash("sha256").update(fs.readFileSync(SUITE)).digest("hex").slice(0, 12); } catch { return ""; } };
const probe = (cmd, args) => { const r = spawnSync(cmd, args, { encoding: "utf8", timeout: 15000, windowsHide: true }); return { ok: r.status === 0, out: String(r.stdout || "") }; };

/** The video controllers' names, where the system says so cheaply (Windows: Win32_VideoController; macOS: system_profiler; Linux: lspci). */
function gpuNames(run = probe, platform = process.platform) {
  const r = platform === "win32" ? run("powershell", ["-NoProfile", "-NonInteractive", "-Command", "(Get-CimInstance Win32_VideoController).Name"])
    : platform === "darwin" ? run("system_profiler", ["SPDisplaysDataType"]) : run("lspci", []);
  if (!r.ok) return [];
  return platform === "win32" ? r.out.split(/\r?\n/).map((l) => l.trim()).filter(Boolean)
    : platform === "darwin" ? [...r.out.matchAll(/Chipset Model:\s*(.+)/g)].map((m) => m[1].trim())
      : r.out.split(/\r?\n/).filter((l) => /VGA|3D controller|Display controller/i.test(l)).map((l) => l.replace(/^.*?(VGA compatible controller|3D controller|Display controller):\s*/i, "").trim());
}

/** The machine as it is now: what a measurement is only good for while it stays the same. */
const identity = (run) => ({ platform: process.platform, arch: process.arch, gpu: gpuNames(run).join(", "), ramGb: Math.round(os.totalmem() / 1024 ** 3), suite: suiteHash() });

/** state/machine.json, or null (none, unreadable, or not a measurement). */
function read(file = FILE()) {
  try {
    const m = JSON.parse(fs.readFileSync(file, "utf8"));
    return m && typeof m.msPerFrame === "object" && Object.keys(CLASSES).every((k) => typeof m.msPerFrame[k] === "number" && m.msPerFrame[k] > 0) ? m : null;
  } catch { return null; }
}

/** Why a measurement no longer holds on this machine ("" while it does): a new GPU, memory, system or suite, or its age. */
function staleWhy(m, now = Date.now(), run = probe) {
  const here = identity(run);
  for (const k of ["platform", "arch", "gpu", "ramGb", "suite"]) if (String(m[k]) !== String(here[k])) return `the ${k === "ramGb" ? "memory" : k} changed`;
  return now - Date.parse(m.at) > STALE_DAYS * 86400000 ? `it is over ${STALE_DAYS} days old` : "";
}

/**
 * Times the suite (a minute on a laptop RTX 4050, longer on a slower computer) and writes state/machine.json; returns it.
 * Throws with the engine's own words when a plate does not render (the doctor says it; a make goes on without a gate).
 */
async function measure({ render = (dir, o) => require("./bench/plates").renderPlates(dir, o), run = probe, dir = path.join(STATE_DIR, "machine-perf"), file = FILE(), now = Date.now() } = {}) {
  const plates = JSON.parse(fs.readFileSync(SUITE, "utf8"));
  const results = await render(dir, { plates, media: null, perf: true, stills: false, perfArgs: require("./filmEngine").PERF_FLAGS });
  try { require("./cleanup").removeTree(dir); } catch { /* a folder left behind costs nothing */ }
  const msPerFrame = {};
  for (const [name, c] of Object.entries(CLASSES)) {
    const r = results.find((x) => x.id === c.plate);
    if (!r || r.error || !(r.msPerFrame > 0)) throw new Error(`the ${c.what} plate did not render (${String(r?.error || "no result").split("\n")[0].slice(0, 200)})`);
    msPerFrame[name] = Math.round(r.msPerFrame * 10) / 10;
  }
  const m = { at: new Date(now).toISOString(), ...identity(run), msPerFrame };
  writeJsonAtomic(file, m);
  return m;
}

// (a HyperFrames beat's page renders in Chromium before the engine plays its frames, which is all the hf plate times: lib/kits.js PAGE_S)
const pageMs = (name) => (name === "hf" ? require("./kits").PAGE_S * 1000 : 0);
/** The minutes a film of `seconds` takes when every frame is of class `name` (one worker, with the start-up and encode; a page's own render too). */
const minutes = (m, name, seconds) => OVERHEAD_MIN + (seconds * (FPS * m.msPerFrame[name] + pageMs(name))) / 60000;

/**
 * What the studio's New reel prices a film by (the page multiplies by the length typed): the minutes one film second costs in
 * the 2D and the lit 3D classes on this computer (`flat`, `lit3d`), the fixed minutes (`overhead`) and the render limit; null when
 * the computer was never timed. A measurement from another set-up is shown too, as `stale` (its reason): the studio says so.
 */
function perSecond(m = read(), { limit = config.budgets.renderMinutes, stale = () => (m ? staleWhy(m) : "") } = {}) {
  if (!m) return null;
  const rate = (k) => Math.round(((FPS * m.msPerFrame[k]) / 60000) * 1000) / 1000;
  return { flat: rate("flat"), lit3d: rate("lit3d"), overhead: OVERHEAD_MIN, limit, ...(stale() ? { stale: stale() } : {}) };
}

/** The film seconds of class `name` that fit in `budget` minutes. */
const secondsIn = (m, name, budget) => Math.max(0, Math.floor(((budget - OVERHEAD_MIN) * 60000) / (FPS * m.msPerFrame[name] + pageMs(name))));

/**
 * How this machine stands for a film of `seconds`: {tier, flat, lit3d (minutes a render takes in each), limit}.
 * fast: lit 3D finishes in a quarter of the limit; ok: in half (the film agent's own planning budget); slow: inside the
 * limit; limited: only the 2D looks do; none: not even those.
 */
function standing(m, seconds, limit = config.budgets.renderMinutes) {
  const flat = minutes(m, "flat", seconds), lit3d = minutes(m, "lit3d", seconds);
  const tier = flat > limit ? "none" : lit3d > limit ? "limited" : lit3d <= limit / 4 ? "fast" : lit3d <= limit / 2 ? "ok" : "slow";
  return { tier, flat: Math.round(flat * 10) / 10, lit3d: Math.round(lit3d * 10) / 10, limit };
}

/** The make's stop, or "": even the cheapest looks would take longer than a render may. */
function gate(m, seconds, limit = config.budgets.renderMinutes) {
  const s = standing(m, seconds, limit);
  if (s.tier !== "none") return "";
  const fits = secondsIn(m, "flat", limit);
  return `this computer would take about ${Math.ceil(s.flat)} minutes to render a ${seconds} s reel even in 2D-only looks, and a render may take ${limit} (machine.js measured ${m.msPerFrame.flat} ms a frame): make a reel of about ${fits} s or less (the New reel form's length), or make reels on a computer with a dedicated GPU or an Apple M-series chip`;
}

/** What the film agent is told of this machine: the render's time here, and how much of each look fits its budget. */
function line(m, seconds = require("./forms").lengthOf(require("./forms").formOf(null)).max, limit = config.budgets.renderMinutes) {
  if (!m) return "its time depends on this computer";
  const half = limit / 2;
  return `about ${Math.ceil(standing(m, seconds, limit).flat)} min for ${seconds} s of 2D looks here; inside the ${half}-minute budget it renders about ${secondsIn(m, "lit3d", half)} s of lit 3D${m.msPerFrame.trace ? `, ${secondsIn(m, "trace", half)} s of traced hero shot` : ""} and ${secondsIn(m, "hf", half)} s of HyperFrames beats (the rest 2D)`;
}

module.exports = { CLASSES, GPU, FPS, SUITE, FILE, gpuNames, identity, read, staleWhy, measure, minutes, perSecond, secondsIn, standing, gate, line };
