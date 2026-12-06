// What a user is told and what a computer is checked for: the machine's timing and the make's gate on it, the doctor's
// render speed, folder, hearing and lift-gate lines, the one requirements record, the plan estimate, setup's background models.
require("./_env"); // isolated even when run on its own
const { withConfig } = require("./_env");
const test = require("node:test");
const assert = require("node:assert/strict");
const fs = require("node:fs");
const path = require("node:path");

const { tmp } = require("./_fixtures");
const config = require("../config");
const doctor = require("../lib/doctor");
const machine = require("../lib/machine");
const make = require("../lib/make");
const requirements = require("../lib/requirements");
const store = require("../lib/store");
const setup = require("../lib/setup");
const opus = require("../lib/opus");

const NOW = Date.parse("2026-10-29T12:00:00Z");
const quiet = () => ({ ok: false, out: "" });
// A measurement as a laptop RTX 4050 gives (ms a frame by class), and one a weak integrated GPU gives.
const FAST = { at: new Date(NOW).toISOString(), platform: process.platform, arch: process.arch, gpu: "", ramGb: Math.round(require("node:os").totalmem() / 1024 ** 3), suite: "x", msPerFrame: { flat: 70, lit3d: 170, dof: 30, trace: 2500, hf: 145 } };
const SLOW = { ...FAST, msPerFrame: { flat: 1500, lit3d: 4000, dof: 900, hf: 3000 } };
const MIDDLE = { ...FAST, msPerFrame: { flat: 400, lit3d: 1500, dof: 200, hf: 600 } };

test("machine: a film's render minutes by class, the tier, and a gate that stops only when even 2D-only looks cannot finish", () => {
  assert.equal(machine.minutes(FAST, "flat", 60), 1 + (60 * 30 * 70) / 60000);
  assert.deepEqual(machine.standing(FAST, 60, 30), { tier: "fast", flat: 3.1, lit3d: 6.1, limit: 30 });
  assert.equal(machine.standing(MIDDLE, 60, 30).tier, "limited", "2D fits, lit 3D (46 min) does not");
  assert.equal(machine.standing(SLOW, 60, 30).tier, "none");
  assert.equal(machine.gate(FAST, 60, 30), "");
  assert.equal(machine.gate(MIDDLE, 60, 30), "", "a limited computer is warned, never stopped");
  const stop = machine.gate(SLOW, 60, 30);
  assert.match(stop, /would take about 46 minutes to render a 60 s reel even in 2D-only looks, and a render may take 30 \(machine\.js measured 1500 ms a frame\): make a reel of about 38 s or less/);
  assert.equal(machine.secondsIn(FAST, "lit3d", 15), Math.floor((14 * 60000) / (30 * 170)));
});

test("machine: what the film agent is told, and a reading only while the machine is the one measured", () => {
  assert.match(machine.line(FAST, 45, 30), /^about 3 min for 45 s of 2D looks here; inside the 15-minute budget it renders about 164 s of lit 3D, 11 s of traced hero shot and 12 s of HyperFrames beats \(the rest 2D\)$/, "a page's own render counts: about a minute a beat second before its frames play");
  assert.equal(machine.secondsIn(FAST, "hf", 15), Math.floor((14 * 60000) / (30 * 145 + 64000)));
  assert.match(machine.line({ ...FAST, msPerFrame: { flat: 70, lit3d: 170, dof: 30, hf: 145 } }, 45, 30), /164 s of lit 3D and 12 s of HyperFrames beats/, "a reading from before the traced class says nothing of it");
  assert.equal(machine.line(null), "its time depends on this computer");
  const file = path.join(tmp("machine"), "machine.json");
  assert.equal(machine.read(file), null);
  fs.writeFileSync(file, JSON.stringify({ ...FAST, msPerFrame: { flat: 0 } }));
  assert.equal(machine.read(file), null, "a record with no real timing is none");
  const here = machine.identity(quiet);
  fs.writeFileSync(file, JSON.stringify({ ...FAST, ...here }));
  const m = machine.read(file);
  assert.equal(machine.staleWhy(m, NOW, quiet), "");
  assert.match(machine.staleWhy({ ...m, gpu: "NVIDIA GeForce RTX 3060" }, NOW, quiet), /the gpu changed/);
  assert.match(machine.staleWhy({ ...m, ramGb: 99 }, NOW, quiet), /the memory changed/);
  assert.match(machine.staleWhy({ ...m, at: "2026-06-01T00:00:00Z" }, NOW, quiet), /over 60 days old/);
});

test("machine: measure times the suite's plates (no stills, the render's own flags), writes state/machine.json and clears its workspace; a plate that fails says which", async () => {
  const plates = JSON.parse(fs.readFileSync(machine.SUITE, "utf8"));
  assert.deepEqual(plates.map((p) => p.id), Object.values(machine.CLASSES).map((c) => c.plate), "one plate a class");
  // (every plate of the suite is a valid plate of the engine's own manifest rules)
  assert.equal(require("../lib/bench/plates").loadPlates({ file: machine.SUITE }).length, 5);
  const file = path.join(tmp("measure"), "machine.json");
  let seen;
  const ms = { "perf-flat": 70, "perf-lit3d": 170, "perf-dof": 30, "perf-trace": 2500, "perf-hf": 145 };
  const render = async (dir, o) => { seen = o; return o.plates.map((p) => ({ id: p.id, msPerFrame: ms[p.id], error: null })); };
  const m = await machine.measure({ render, run: quiet, dir: path.join(tmp("measure-dir"), "ws"), file, now: NOW });
  assert.deepEqual([seen.stills, seen.perf, seen.media, seen.perfArgs], [false, true, null, require("../lib/filmEngine").PERF_FLAGS]);
  assert.deepEqual(m.msPerFrame, { flat: 70, lit3d: 170, dof: 30, trace: 2500, hf: 145 });
  assert.deepEqual(machine.read(file).msPerFrame, m.msPerFrame);
  await assert.rejects(machine.measure({ render: async (dir, o) => o.plates.map((p) => (p.id === "perf-lit3d" ? { id: p.id, msPerFrame: null, error: "[perf-lit3d] Error: no webgl\nmore" } : { id: p.id, msPerFrame: 50, error: null })), run: quiet, dir: tmp("measure-dir2"), file }), /lit 3D plate did not render \(\[perf-lit3d\] Error: no webgl\)/);
});

test("doctor: the render speed line reads the last timing, times it on npm run doctor, WARNs when only 2D looks fit and FAILs (with the length that fits) when none do", async () => {
  const cfg = () => ({ channel: { form: "explainer" }, budgets: { renderMinutes: 30 } }); // (the explainer runs 30-120 s: the doctor times the longest form in use)
  const fakeMachine = (m, stale = "") => ({ ...machine, read: () => m, staleWhy: () => stale, measure: async () => { fakeMachine.measured = true; return FAST; } });
  const none = await doctor.checkRender(cfg(), { machine: fakeMachine(null) });
  assert.deepEqual([none.level, none.name], ["WARN", "render speed"]);
  assert.match(none.detail, /not measured yet/);
  assert.match(none.fix, /npm run doctor times it/);
  assert.match((await doctor.checkRender(cfg(), { machine: fakeMachine(FAST, "the gpu changed") })).detail, /measured on another set-up \(the gpu changed\)/);
  const timed = await doctor.checkRender(cfg(), { measure: true, machine: fakeMachine(null) });
  assert.equal(fakeMachine.measured, true);
  assert.deepEqual([timed.level, /^a 120 s reel renders in about 6 min in 2D looks and 12 min in lit 3D \(a render may take 30\); ms a frame: drawn 2D layers 70, lit 3D 170, depth of field 30, a traced hero shot 2500, HyperFrames beats' frames played 145$/.test(timed.detail)], ["PASS", true]);
  assert.deepEqual(await doctor.checkRender(cfg(), { measure: true, machine: { ...fakeMachine(null), measure: async () => { throw new Error("no webgl"); } } }).then((r) => [r.level, r.detail]), ["WARN", "not measured: no webgl"]);
  const limited = await doctor.checkRender(cfg(), { machine: fakeMachine(MIDDLE) });
  assert.deepEqual([limited.level, /only the 2D looks fit$/.test(limited.detail)], ["WARN", true]);
  const stopped = await doctor.checkRender(cfg(), { machine: fakeMachine(SLOW) });
  assert.equal(stopped.level, "FAIL");
  assert.match(stopped.fix, /make a reel of about 38 s or less/);
});

test("the make: a computer that cannot finish a render stops it before the first Claude call; one never timed is timed once; --check only reads", async () => {
  const made = { channel: structuredClone(config.channel), topics: structuredClone(config.topics), seconds: { min: 30, max: 60 } };
  const deps = (render) => ({ hearing: async () => [], prune: async () => {}, engine: () => "", render });
  const base = await make.problemsOf(made, {}, deps(async () => ""));
  const slow = await make.problemsOf(made, {}, deps(async (s) => `slow for ${s} s`));
  assert.deepEqual(slow.filter((p) => !base.includes(p)), [`slow for ${made.seconds.max} s`]);
  assert.deepEqual(await make.problemsOf({ channel: null }, {}, deps(async () => { throw new Error("a make with no channel never asks"); })), []);
  // (renderProblem: the timing is read, measured once when there is none, and never measured by --check)
  const m = (read, o = {}) => ({ ...machine, read: () => read, staleWhy: () => "", measure: async () => { o.measured = (o.measured || 0) + 1; return SLOW; } });
  const o = {};
  assert.match(await make.renderProblem(60, { machine: m(null, o) }), /46 minutes/);
  assert.equal(o.measured, 1);
  assert.equal(await make.renderProblem(60, { check: true, machine: m(null, o) }), "");
  assert.equal(o.measured, 1, "--check measures nothing");
  assert.equal(await make.renderProblem(60, { machine: m(FAST, o) }), "");
  assert.equal(o.measured, 1, "a timing that holds is never taken again");
  assert.equal(await make.renderProblem(60, { machine: { ...m(null), measure: async () => { throw new Error("no webgl"); } } }), "", "a suite that cannot run lets the make go on, said in the log");
});

test("doctor: a factory or state folder inside OneDrive, iCloud Drive, Dropbox or Google Drive is a WARN naming the folder to use instead", () => {
  const ok = doctor.checkFolder({ root: "C:\\Users\\a\\ContentFactory", state: "C:\\Users\\a\\ContentFactory\\state", platform: "win32" });
  assert.deepEqual([ok.level, ok.name], ["PASS", "folder"]);
  const synced = doctor.checkFolder({ root: "C:\\Users\\a\\OneDrive - Acme\\Documents\\factory", state: "D:\\state", platform: "win32" });
  assert.equal(synced.level, "WARN");
  assert.match(synced.detail, /^the factory folder \(.*OneDrive - Acme.*\) is inside a synced folder.*EBUSY or EPERM/);
  assert.match(synced.fix, /move the factory to C:\\ContentFactory .*machine\.stateDir/);
  for (const p of ["/Users/a/Library/Mobile Documents/com~apple~CloudDocs/factory", "/Users/a/Dropbox/factory", "/home/a/Google Drive/factory", "/Users/a/iCloud Drive/f"]) {
    assert.equal(doctor.checkFolder({ root: p, state: "/tmp/state", platform: "darwin" }).level, "WARN", p);
  }
  assert.match(doctor.checkFolder({ root: "/Users/a/Dropbox/f", state: "/Users/a/Dropbox/f/state", platform: "darwin" }).fix, /~\/ContentFactory/);
  assert.match(doctor.checkFolder({ root: "/a", state: "/Users/a/OneDrive/state", platform: "linux" }).detail, /^machine\.stateDir/);
});

test("doctor: Demucs and the lift models' progress", () => {
  const imports = [];
  const run = (cmd, args) => { imports.push([cmd, args[1]]); return { ok: true, out: "" }; };
  assert.equal(doctor.checkHearing({ run, python: "python" }).level, "PASS");
  assert.match(imports[0][1], /import numpy, torch; from demucs\.apply import apply_model/);
  const none = doctor.checkHearing({ run: quiet, python: "python3" });
  assert.deepEqual([none.level, none.name, /python -m pip install demucs/.test(none.fix)], ["WARN", "local hearing", true]);
  // (setup's download: a model half here counts its part file's bytes)
  const lib = tmp("lift-progress");
  const files = { "models/a.onnx": { bytes: 100e6, sha256: "a".repeat(64) }, "models/b.onnx": { bytes: 268e6, sha256: "b".repeat(64) } };
  fs.mkdirSync(path.join(lib, "models"), { recursive: true });
  fs.writeFileSync(path.join(lib, "models/b.onnx.bbbbbbbbbbbbbbbb.download"), Buffer.alloc(1e6));
  const p = store.progress("models/", { lib, files });
  assert.deepEqual([p.files, p.ready, p.bytes, p.have], [2, 0, 368e6, 1e6]);
  const rels = Object.values(require("../lib/util/liftguard").MODELS).map((m) => m.rel);
  const line = doctor.checkLift({ libraryDir: lib, files: Object.fromEntries(rels.map((r) => [r, { bytes: 1, sha256: "x" }])), has: () => true, progress: () => ({ files: 5, ready: 3, bytes: 368e6, have: 212e6 }) });
  assert.equal(line.level, "PASS");
  assert.match(line.detail, /downloading from the library store: 3 of 5 models here \(212 of 368 MB\); setup waits for the rest/);
});

test("setup: Demucs is an install it offers, the lift models download while it asks and its end waits for what is left", async () => {
  assert.equal(setup.installCommand("demucs", "win32"), "python -m pip install demucs");
  assert.equal(setup.installCommand("demucs", "darwin"), "PIP_BREAK_SYSTEM_PACKAGES=1 python3 -m pip install --user demucs");
  assert.equal(setup.installCommand("demucs", "linux", () => "dnf"), "PIP_BREAK_SYSTEM_PACKAGES=1 python3 -m pip install --user demucs");
  const fix = setup.fixFor({ level: "FAIL", name: "local hearing" }, { platform: "win32", has: () => true });
  assert.deepEqual([fix.label, fix.cmd], ["Install Demucs (about 2 GB with PyTorch)", "python -m pip install demucs"]);
  assert.ok(setup.FIXABLE.has("local hearing"), "the studio's Machine page offers it too");
  // (finishModels: says how far they are while the download runs, and ends when it does)
  const said = [];
  const states = [{ files: 5, ready: 1, bytes: 368e6, have: 100e6 }, { files: 5, ready: 3, bytes: 368e6, have: 300e6 }, { files: 5, ready: 5, bytes: 368e6, have: 368e6 }];
  let i = 0;
  const downloading = new Promise((r) => setTimeout(r, 120));
  await setup.finishModels(downloading, { progress: () => states[Math.min(i++, 2)], log: (l) => said.push(l), tickMs: 20 });
  assert.deepEqual(said, ["  The lift models: 1 of 5 downloaded (100 of 368 MB)", "  The lift models: 3 of 5 downloaded (300 of 368 MB)"]);
  const quick = [];
  await setup.finishModels(Promise.resolve(), { progress: () => states[2], log: (l) => quick.push(l) });
  assert.deepEqual(quick, [], "all here: nothing to wait for or say");
});

test("requirements: one record from what the code tests; SETUP.md's block is that record, and a release carries it", () => {
  // (the shipped defaults: the tests' own config sets no free-space floor)
  const shipped = { machine: { minFreeGB: 25, cacheGB: 3 }, budgets: { renderMinutes: 30 } };
  const r = requirements.data({ cfg: shipped });
  assert.equal(r.tools.node, doctor.MIN_NODE);
  assert.equal(r.renderMinutes, 30);
  assert.equal(r.diskFreeGb, 40, "25 GB a run needs, the cache, and the checkout, packages and a few reels' folders");
  // (the studio's estimate from v2's last two finished reels, 2026-11-13/14)
  assert.deepEqual([r.reel.hours, r.reel.windows, r.reel.usd, r.reel.measured], [[9, 9.5], [2, 2.1], [118, 141], true]);
  assert.equal(r.plan.measured, false, "the minimum plan is the owner's one measured week, never invented");
  assert.deepEqual(r.gpuPatterns, { dedicated: machine.GPU.dedicated.source, software: machine.GPU.software.source });
  assert.ok(new RegExp(r.gpuPatterns.dedicated, "i").test("NVIDIA GeForce RTX 4050 Laptop GPU") && !new RegExp(r.gpuPatterns.dedicated, "i").test("Intel(R) UHD Graphics"));
  const md = requirements.markdown(r);
  assert.match(md, /\| Disk \| 40 GB free at install: a run needs 25 GB of it free/);
  assert.match(md, /\| Use \| free and open source \(MIT\): make reels for your own brands or for clients \|/);
  const setupMd = fs.readFileSync(path.join(__dirname, "../docs/SETUP.md"), "utf8");
  assert.equal(requirements.inSetup(setupMd, md), setupMd, "docs/SETUP.md's block is stale: node lib/requirements.js --setup");
  assert.equal(requirements.inSetup("no block here"), "no block here");
});

test("opus.planEstimate: what a reel takes of the plan, from this copy's own finished reels, else the stated figures", () => {
  const jobs = tmp("jobs");
  const none = opus.planEstimate({ jobs });
  assert.deepEqual([none.n, none.from, none.window.lo, none.window.hi], [0, "stated", 2, 2.1]);
  assert.equal(none.text, "about 9 to 9.5 hours of work, about 2.0 to 2.1 five-hour plan windows (account-wide), about $118 to $141 at API prices (measured on our last reels: yours says once you have made one)");
  // (two finished reels; a reel stopped after a few minutes and one never finished are no reel's measure)
  for (const [name, minutes, usd, end] of [["2026-10-20-reel-a", 540, 118.4, "reel.mp4"], ["2026-10-21-reel-b", 600, 141.2, "reel.mp4"], ["2026-10-22-reel-c", 12, 9, ""], ["2026-10-23-reel-d", 30, 20, "failed.md"]]) {
    const dir = path.join(jobs, name);
    fs.mkdirSync(dir, { recursive: true });
    const t = (m) => new Date(Date.UTC(2026, 9, 20) + m * 60000).toISOString();
    fs.writeFileSync(path.join(dir, "events.jsonl"), [{ t: t(0), step: "director", kind: "start" }, { t: t(minutes), step: "director", kind: "done" }].map((l) => JSON.stringify(l)).join("\n"));
    fs.writeFileSync(path.join(dir, "calls.json"), JSON.stringify({ calls: [], totals: { costUsd: usd }, window: minutes / 280 }));
    if (end) fs.writeFileSync(path.join(dir, end), "x");
  }
  const e = opus.planEstimate({ jobs });
  assert.deepEqual([e.n, e.minutes.lo, e.minutes.hi], [2, 540, 600]);
  assert.equal(e.text, "about 9 to 10 hours of work, about 1.9 to 2.1 five-hour plan windows (account-wide), about $118 to $141 at API prices (the range of your last 2 finished reels)");
});

test("the release ships the perf suite's files, the bench and requirements.json", () => {
  const { leftOut } = require("../scripts/make-release");
  for (const f of ["lib/bench/plates.js", "bench/plates/looks.json", "bench/plates/perf.json"]) assert.equal(leftOut(f), "", f);
  assert.equal(leftOut("bench/plates/plates.json"), "", "the 150 plates ship: the public repo is the only repo");
});

test("machine: New reel prices a film by the second from the timing, and says when it is from another set-up or not measured", () => {
  assert.deepEqual(machine.perSecond(FAST, { limit: 30, stale: () => "" }), { flat: 0.035, lit3d: 0.085, overhead: 1, limit: 30 });
  assert.equal(machine.perSecond(FAST, { limit: 30, stale: () => "the gpu changed" }).stale, "the gpu changed");
  assert.equal(machine.perSecond(null), null);
});

test("the studio's state carries what New reel prices a film by, from state/machine.json", async () => {
  const http = require("node:http");
  const { createStudio } = require("../lib/studio/server");
  const file = machine.FILE();
  const was = fs.existsSync(file) ? fs.readFileSync(file) : null;
  fs.mkdirSync(path.dirname(file), { recursive: true });
  fs.writeFileSync(file, JSON.stringify(FAST));
  const studio = createStudio({ token: "t0ken", spawnRun: () => 1 });
  await studio.listen(0);
  try {
    const state = await new Promise((resolve, reject) => http.get({ host: "127.0.0.1", port: studio.port(), path: "/api/state", headers: { host: `127.0.0.1:${studio.port()}`, "x-studio-token": "t0ken" } }, (res) => {
      const chunks = [];
      res.on("data", (c) => chunks.push(c));
      res.on("end", () => resolve(JSON.parse(Buffer.concat(chunks).toString("utf8"))));
    }).on("error", reject));
    assert.deepEqual([state.campaign.render.flat, state.campaign.render.lit3d, state.campaign.render.limit, state.campaign.forms.find((f) => f.name === "launch").seconds], [0.035, 0.085, config.budgets.renderMinutes, [30, 120]]);
  } finally {
    await studio.close();
    if (was) fs.writeFileSync(file, was); else fs.rmSync(file, { force: true });
  }
});
