/**
 * What a computer and a person need to make reels with Content Factory, as one record: the site's FAQ and /buy, its free
 * compatibility check and docs/SETUP.md's requirements block all read it, none keeps a copy. It is built from what the
 * code itself tests (the doctor's Node and memory floors, config.machine's free space and the render limit, the GPU
 * patterns of lib/machine.js, the installs setup offers) and the figures the run reports carry (REEL).
 *
 *   node scripts/make-release.js <release folder>    writes requirements.json beside the release
 *   node lib/requirements.js --setup                                           writes SETUP.md's block (tests/requirements.test.js holds the two together)
 */
const fs = require("fs");
const path = require("path");
const config = require("../config");

// What one reel takes, until a copy's own reels say (opus.planEstimate): the studio's estimate from v2's last two finished
// reels (2026-11-13/14), active hours, five-hour plan windows (account-wide) and the same calls at API prices.
const REEL = { hours: [9, 9.5], windows: [2, 2.1], usd: [118, 141], measured: true };
// The free space a copy needs at install: a run's own floor (machine.minFreeGB) and the cache beside it, plus the checkout,
// its packages, the core pack and a few finished reels' folders.
const HEADROOM_GB = 12;
const BLOCK = { start: "<!-- requirements:start (generated: node lib/requirements.js --setup) -->", end: "<!-- requirements:end -->" };

/** The record. `doctor` and `setup` are what the code tests and installs; the tests pass their own. */
function data({ doctor = require("./doctor"), setup = require("./setup"), machine = require("./machine"), cfg = config } = {}) {
  const disk = Math.ceil((cfg.machine.minFreeGB + cfg.machine.cacheGB + HEADROOM_GB) / 5) * 5;
  const r = {
    version: 1,
    os: ["Windows 10 or 11", "macOS (Apple Silicon, or an Intel Mac with a dedicated GPU; Metal's render speed is not yet measured on a Mac)", "Linux (Debian or Ubuntu, Fedora or Arch, with the GPU's own driver)"],
    memoryGb: 16,
    gpu: "a dedicated GPU (NVIDIA, AMD or Intel Arc) or an Apple M-series chip; a laptop's integrated GPU renders several times slower, and software drawing takes hours",
    gpuPatterns: { dedicated: machine.GPU.dedicated.source, software: machine.GPU.software.source },
    diskFreeGb: disk,
    runFreeGb: cfg.machine.minFreeGB,
    renderMinutes: cfg.budgets.renderMinutes,
    tools: { node: doctor.MIN_NODE, installedBySetup: Object.values(setup.NAMED).filter((n) => !/^Demucs/.test(n)), optional: ["Demucs (about 2 GB with PyTorch): the sound study and the sound judge hear stems"] },
    plan: { name: "a Claude Pro, Max or Ultra plan", note: "on Max and Ultra the studio runs Claude Opus 5.5 at xhigh and high effort; on Pro one step lower, at high and medium, so a reel fits its limits; a plan's limit pauses a reel part-way and it goes on when the limit resets", measured: false },
    reel: { hours: REEL.hours, windows: REEL.windows, usd: REEL.usd, measured: REEL.measured, language: "English unless the channel file sets another (an ElevenLabs or OpenRouter key narrates in many languages; the free voice on your computer is English only)" },
    use: "free and open source (MIT): make reels for your own brands or for clients",
    // (what lib/machine.js times: a 60 s reel's render on a laptop RTX 4050)
    reference: "on a laptop RTX 4050 a 60 s reel renders in about 5 minutes; npm run doctor times your computer",
  };
  return { ...r, rows: rowsOf(r) };
}

const range = ([a, b], unit = "") => `${unit}${a} to ${unit}${b}`;

/** The rows every page shows ([label, text], plain text): the site's FAQ, /buy and the release's own SETUP.md read these, never their own wording. */
function rowsOf(r) {
  return [
    ["System", r.os.join("; ")],
    ["Memory", `${r.memoryGb} GB`],
    ["GPU", r.gpu],
    ["Disk", `${r.diskFreeGb} GB free at install: a run needs ${r.runFreeGb} GB of it free, because a render spools up to 20 GB of frames`],
    ["Render speed", `${r.reference}; a render may take ${r.renderMinutes} minutes, and a make that cannot finish one says so before it spends anything`],
    ["Tools", `Node.js ${r.tools.node} or newer, ${r.tools.installedBySetup.filter((n) => n !== "Node.js").join(", ")}: npm run setup installs each for you; optional: ${r.tools.optional.join("; ")}`],
    ["Claude", `${r.plan.name}${r.plan.measured ? "" : `; ${r.plan.note}`}`],
    ["Time and cost", `about ${range(r.reel.hours)} hours of work and about ${range(r.reel.windows)} five-hour Claude plan windows a reel (${range(r.reel.usd, "$")} at API prices), measured on our last two reels; a smaller plan's window holds less. It runs unattended and pauses and resumes across plan windows by itself, so a reel can take longer than that from start to finish`],
    ["Language", r.reel.language],
    ["Use", r.use],
  ];
}

/** The requirements as Markdown lines (SETUP.md's block): the record's rows. */
function markdown(r = data()) {
  return ["| Need | |", "| --- | --- |", ...r.rows.map(([k, v]) => `| ${k} | ${v} |`)].join("\n");
}

/** SETUP.md's text with the block between BLOCK's markers rewritten (`text` as it is when it has none). */
function inSetup(text, block = markdown()) {
  const a = text.indexOf(BLOCK.start), b = text.indexOf(BLOCK.end);
  return a < 0 || b < a ? text : `${text.slice(0, a)}${BLOCK.start}\n${block}\n${text.slice(b)}`;
}

module.exports = { REEL, BLOCK, data, markdown, inSetup };

if (require.main === module) {
  const file = path.join(__dirname, "../docs/SETUP.md");
  if (process.argv.includes("--setup")) {
    const next = inSetup(fs.readFileSync(file, "utf8"));
    fs.writeFileSync(file, next);
    console.log("docs/SETUP.md's requirements block is written.");
  } else console.log(JSON.stringify(data(), null, 2));
}
