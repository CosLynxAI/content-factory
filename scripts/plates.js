#!/usr/bin/env node
/**
 * Publishes the kit plates (engine/plates/<id>.jpg, and engine/plates-wide/<id>.jpg for 16:9: what the planner's boards and the film agent's plates/ show): renders
 * the plates of bench/plates/plates.json, each in its cast (bench/plates/looks.json), a few at a time, and writes the
 * stills each publishes (lib/bench/plates.js publishes) at PLATE_PX on the long side, and the strips of the frames it takes
 * (a transition card's six: library/craft/cuts/<card>.jpg, wide/ for 16:9; a kit's motion: plates/strips/<kit>.jpg). With no ids it
 * publishes every plate and deletes any plate or strip file no manifest plate publishes. A kit change re-plates its kit here, never by hand.
 *
 *   node scripts/plates.js [--frame 16:9] [<plate id | kit id | card id> ...]
 *   node scripts/plates.js --stale     both frames, only the plates whose example scene file changed since they were rendered (bench/plates/hashes.json)
 *   node scripts/plates.js --clips <dir> [--frame 9:16|16:9] [--seconds 4] [<plate id> ...]   each plate (a look shown as footage: a showcase) as a short clip of the film's own
 *                                      quality, <dir>/<id>.mp4, 4 s around its first still; 16:9 unless --frame says; the owner's clips for a make's footage (the footage read marks them showcase)
 *   node scripts/plates.js --ms [all | <id> ...]   each kit's cost a frame, timed by the plates bench: 12 frames from its plate's first still with
 *                                      the render's own sub-frames at 9:16 (a 16:9 frame draws the same pixels), written by kit to bench/plates/ms.json; with no
 *                                      ids only the kits without a line yet, so a stopped run goes on
 *   node scripts/plates.js --range [<kit id> ...]   each still kit's range tile (plates/range/<kit>.jpg, 9:16: its plate with its dials at their
 *                                      default, bottom and top, then as the plate sets them), which its board tile shows; with no ids every still
 *                                      kit with a dial to move
 */
const fs = require("fs");
const path = require("path");
const P = require("../lib/bench/plates");
const kits = require("../lib/kits");
const { plateDir } = kits;
const { STATE_DIR } = require("../lib/util/paths");
const { ffmpeg } = require("../lib/util/media");
const { PERF_FLAGS } = require("../lib/filmEngine");
const { removeTree } = require("../lib/cleanup");

// (the boards tile a plate at 216 px and an agent reads it whole: 720 px keeps every label legible at a seventh of the bytes)
const PLATE_PX = 720;
// (plates rendered at once: one engine render at a time, small enough to leave the machine to other work)
const BATCH = 8;

// The stretch a plate is timed over: 12 frames from its first still, and 2 for a path-traced hero shot (a frame of it takes minutes).
const msSeconds = (p) => (p.params?.trace ? 0.07 : 0.4);

/**
 * Times the plates that name a kit with no line yet (every one on a first run: it goes on where a stopped run left off), `all` of them again, or those
 * named, and writes their kits' ms a frame to bench/plates/ms.json after each batch; the kits of plates not timed keep their line.
 */
async function measure(ids) {
  const all = P.loadPlates(), have = kits.msTable().ms, kitsOf = (p) => Object.keys(P.publishes(p));
  const pick = ids.includes("all") ? all : ids.length ? all.filter((p) => [p.id, ...kitsOf(p)].some((k) => ids.includes(k))) : all.filter((p) => kitsOf(p).some((k) => !(have[k] > 0)));
  const plates = pick.filter((p) => kitsOf(p).length).sort((a, b) => a.look.localeCompare(b.look));
  if (!plates.length && ids.length) throw new Error(`no plate publishes ${ids.join(", ")} (bench/plates/plates.json)`);
  if (!plates.length) return console.log("every kit has its cost a frame (--ms all times them again)");
  const work = path.join(STATE_DIR, `plates-work-${process.pid}`), ms = { ...have }, failed = [];
  try {
    for (let i = 0; i < plates.length; i += BATCH) {
      for (const r of await P.renderPlates(work, { plates: plates.slice(i, i + BATCH), stills: false, perf: true, perfSeconds: msSeconds, perfArgs: PERF_FLAGS, frame: "9:16" })) {
        if (r.error || !(r.msPerFrame > 0)) { failed.push(`${r.id}: ${String(r.error || "no timing").split("\n")[0].slice(0, 200)}`); continue; }
        for (const id of kitsOf(plates.find((p) => p.id === r.id))) ms[id] = Math.round(r.msPerFrame * 10) / 10;
        console.log(`${r.id} ${r.msPerFrame} ms a frame`);
      }
      P.recordMs(ms, all);
    }
  } finally {
    removeTree(work);
  }
  if (failed.length) throw new Error(`${failed.length} plates were not timed:\n${failed.join("\n")}`);
}

/** The plates named (all, with none) rendered as showcase clips into the folder after --clips (renderPlates `clips`). */
async function clipPlates(args) {
  const opt = (k) => { const i = args.indexOf(k); return i >= 0 ? args[i + 1] : undefined; };
  const dir = path.resolve(opt("--clips") || ""), frame = opt("--frame") || "16:9", seconds = Number(opt("--seconds")) || undefined;
  if (!opt("--clips") || opt("--clips").startsWith("--")) throw new Error("--clips takes the folder the clips are written to");
  if (!["9:16", "16:9"].includes(frame)) throw new Error(`--frame ${frame}: plates are drawn for 9:16 (every upright frame) and 16:9`);
  const ids = args.filter((a, i) => !a.startsWith("--") && !["--clips", "--frame", "--seconds"].includes(args[i - 1]));
  const all = P.loadPlates();
  const plates = (ids.length ? all.filter((p) => ids.includes(p.id)) : all).sort((a, b) => a.look.localeCompare(b.look));
  const unknown = ids.filter((id) => !plates.some((p) => p.id === id));
  if (unknown.length) throw new Error(`no plate ${unknown.join(", ")} (bench/plates/plates.json)`);
  const work = path.join(STATE_DIR, `plates-work-${process.pid}`), failed = [];
  try {
    for (let i = 0; i < plates.length; i += BATCH) {
      for (const r of await P.renderPlates(work, { plates: plates.slice(i, i + BATCH), perf: false, stills: false, perfArgs: PERF_FLAGS, clips: { dir, seconds }, frame })) {
        if (r.error) failed.push(`${r.id}: ${r.error}`); else console.log(`clip ${r.id} ${frame}: ${r.clip}`);
      }
    }
  } finally {
    removeTree(work);
  }
  if (failed.length) throw new Error(`${failed.length} clips did not render:\n${failed.join("\n")}`);
}

// A range tile's four settings, left to right (kits.recipeOf `at`; null: the plate's own).
const RANGE = [["default", "default"], ["min", "bottom"], ["max", "top"], [null, "plate"]];

/**
 * Kit `id`'s range tile as plates to render: plate `p` (the one that publishes it) at its kit's still, once a RANGE setting, its
 * long params kept (a recipe leaves them out) and its frames left out (the dials hold at 9:16); [] when moving its dials changes nothing.
 */
function rangePlates(p, id) {
  const shots = RANGE.map(([at]) => kits.recipeOf(id, { at }));
  if (!shots[3] || shots.every((s) => JSON.stringify(s.params) === JSON.stringify(shots[3].params))) return [];
  const { plates, strips, cards, frames, ...base } = P.atFrame(p, "9:16");
  return shots.map((s, i) => ({ ...base, id: `${id}-range-${RANGE[i][1]}`, at: [P.publishes(p)[id]], params: { ...base.params, ...s.params } }));
}

/** The range tiles of the still kits named (with none, every one with a dial to move): plates/range/<kit>.jpg at 9:16. */
// shortcut: range tiles are not hash-tracked (bench/plates/hashes.json); run --range again after --stale re-plates a kit
async function rangeTiles(ids) {
  const all = P.loadPlates(), motion = new Set(all.flatMap((p) => P.strips(p).filter((s) => s.kind === "kit").map((s) => s.id)));
  const want = all.flatMap((p) => Object.keys(P.publishes(p)).filter((id) => (ids.length ? ids.includes(id) : !motion.has(id))).map((id) => ({ id, plates: rangePlates(p, id) })));
  const unknown = ids.filter((id) => !want.some((w) => w.id === id && w.plates.length));
  if (unknown.length) throw new Error(`no still kit with a dial to move: ${unknown.join(", ")}`);
  const jobs = want.filter((w) => w.plates.length), work = path.join(STATE_DIR, `plates-work-${process.pid}`), failed = [];
  try {
    for (let i = 0; i < jobs.length; i += BATCH / RANGE.length) {
      const part = jobs.slice(i, i + BATCH / RANGE.length), got = await P.renderPlates(work, { plates: part.flatMap((j) => j.plates), perf: false, frame: "9:16" });
      for (const j of part) {
        const files = j.plates.map((q) => got.find((r) => r.id === q.id)).map((r) => (r && !r.error ? r.images[0]?.file : null));
        if (files.some((f) => !f)) { failed.push(`${j.id}: ${got.find((r) => j.plates.some((q) => q.id === r.id) && r.error)?.error || "a still was not written"}`); continue; }
        kits.strip(files, RANGE.map(([, label]) => label), path.join(kits.rangeDir("9:16"), `${j.id}.jpg`), "9:16");
        console.log(`range tile ${j.id}`);
      }
    }
  } finally {
    removeTree(work);
  }
  if (failed.length) throw new Error(`${failed.length} range tiles did not render:\n${failed.join("\n")}`);
}

async function main(args = process.argv.slice(2)) {
  if (args.includes("--clips")) return clipPlates(args);
  if (args.includes("--range")) return rangeTiles(args.filter((a) => a !== "--range"));
  if (args.includes("--ms")) return measure(args.filter((a) => a !== "--ms"));
  const at = args.indexOf("--frame");
  const stale = args.includes("--stale");
  // (--stale alone is both frames: a plate is stale in a frame until it has been rendered there from its scene as it is)
  if (stale && at < 0) { for (const f of ["9:16", "16:9"]) await main([...args, "--frame", f]); return; }
  const frame = at >= 0 ? args[at + 1] : "9:16";
  const named0 = (at >= 0 ? args.filter((_, i) => i !== at && i !== at + 1) : args).filter((a) => a !== "--stale");
  const ids = stale ? P.stale(frame).map((p) => p.id) : named0;
  if (stale && !ids.length) { console.log(`no stale plate at ${frame}`); return; }
  if (!["9:16", "16:9"].includes(frame)) throw new Error(`--frame ${frame}: plates are drawn for 9:16 (every upright frame) and 16:9`);
  const PLATES = plateDir(frame);
  // (the long side at PLATE_PX)
  const scale = frame === "16:9" ? `${PLATE_PX}:-2` : `-2:${PLATE_PX}`;
  fs.mkdirSync(PLATES, { recursive: true });
  const all = P.loadPlates();
  // (grouped by cast: a batch renders once a cast, so one cast a batch keeps the renders few)
  const named = (p) => [p.id, ...Object.keys(P.publishes(p)), ...P.strips(p).map((s) => s.id)];
  const plates = (ids.length ? all.filter((p) => named(p).some((k) => ids.includes(k))) : all).slice().sort((a, b) => a.look.localeCompare(b.look));
  const unknown = ids.filter((id) => !plates.some((p) => named(p).includes(id)));
  if (unknown.length) throw new Error(`no plate publishes ${unknown.join(", ")} (bench/plates/plates.json)`);
  // (one work folder a run: two publishes at once never share or delete each other's renders)
  const work = path.join(STATE_DIR, `plates-work-${process.pid}`);
  const failed = [], done = [];
  try {
    for (let i = 0; i < plates.length; i += BATCH) {
      const part = plates.slice(i, i + BATCH);
      const got = await P.renderPlates(work, { plates: part, perf: false, frame });
      for (const [k, r] of got.entries()) {
        if (r.error) { failed.push(`${r.id}: ${r.error}`); continue; }
        const before = failed.length;
        for (const [id, at] of Object.entries(P.publishes(part[k]))) {
          const still = r.images.find((x) => Math.abs(x.at - at) < 1e-6);
          ffmpeg(["-y", "-i", still.file, "-vf", `scale=${scale}:flags=lanczos`, "-q:v", "3", path.join(PLATES, `${id}.jpg`)], { timeoutMs: 60000 });
          console.log(`plate ${id} ${frame} (${part[k].look})`);
        }
        for (const { kind, id, times } of P.strips(part[k])) {
          const files = times.map((t) => r.images.find((x) => Math.abs(x.at - t) < 0.006)?.file);
          if (files.some((f) => !f)) { failed.push(`${r.id}: the ${kind} strip ${id} lacks a still`); continue; }
          // (a card's frames are labelled by their seconds from the seam's start, a kit's from its first)
          const zero = kind === "card" && part[k].from ? part[k].from.seconds : times[0];
          kits.strip(files, times.map((t) => (t - zero).toFixed(2)), path.join(kind === "card" ? kits.cardDir(frame) : kits.stripDir(frame), `${id}.jpg`), frame);
          console.log(`${kind} strip ${id} ${frame} (${part[k].look})`);
        }
        if (failed.length === before) done.push(part[k]);
      }
    }
  } finally {
    removeTree(work);
  }
  if (done.length) P.recordHashes(frame, done);
  if (!ids.length) {
    const published = new Set(all.flatMap((p) => Object.keys(P.publishes(p))));
    for (const f of fs.readdirSync(PLATES).filter((f) => f.endsWith(".jpg") && !published.has(f.slice(0, -4)))) {
      fs.rmSync(path.join(PLATES, f));
      console.log(`deleted ${f}: no plate publishes it`);
    }
    for (const [kind, dir] of [["card", kits.cardDir(frame)], ["kit", kits.stripDir(frame)], ["range", kits.rangeDir(frame)]]) {
      const mine = kind === "range" ? published : new Set(all.flatMap((p) => P.strips(p).filter((s) => s.kind === kind).map((s) => s.id)));
      if (fs.existsSync(dir)) for (const f of fs.readdirSync(dir).filter((f) => f.endsWith(".jpg") && !mine.has(f.slice(0, -4)))) {
        fs.rmSync(path.join(dir, f));
        console.log(`deleted ${kind} strip ${f}: no plate publishes it`);
      }
    }
  }
  if (failed.length) throw new Error(`${failed.length} plates did not render:\n${failed.join("\n")}`);
}

if (require.main === module) main().catch((e) => { console.error(e.message); process.exit(1); });

module.exports = { main, rangePlates };
