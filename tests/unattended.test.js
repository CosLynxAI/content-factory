require("./_env"); // isolated even when run on its own
// A run with nobody watching: the mode a run takes, setup's start-at-login question, the disk floor's tighter prune,
// keeping the machine awake, a checkpoint's decision written whole, and a reel whose process cannot start.
const test = require("node:test");
const assert = require("node:assert/strict");
const fs = require("node:fs");
const path = require("node:path");
const { withConfig } = require("./_env");
const control = require("../lib/studio/control");

const clean = () => control.unqueue();

test("a New reel's run takes the studio's mode, Director too; a command line's is Autopilot", () => {
  const checkpoints = require("../lib/checkpoints");
  const was = process.env.FACTORY_RUN_BY;
  try {
    fs.writeFileSync(checkpoints.SETTINGS, JSON.stringify({ mode: "director" }));
    process.env.FACTORY_RUN_BY = "app";
    assert.equal(checkpoints.mode(), "director");
    process.env.FACTORY_RUN_BY = "";
    assert.equal(checkpoints.mode(), "autopilot");
  } finally {
    process.env.FACTORY_RUN_BY = was || "";
    fs.rmSync(checkpoints.SETTINGS, { force: true });
  }
});

test("setup: start at login is asked once, Enter is yes; no removes one set before; a system without one is not asked", async () => {
  const { offerAutostart, AUTOSTART_Q } = require("../lib/setup");
  assert.equal(AUTOSTART_Q, "Start the studio when you log in, so scheduled reels run without a terminal?");
  const fake = (on) => { const did = []; return { did, status: () => ({ supported: true, on }), install: () => { did.push("install"); return ""; }, remove: () => { did.push("remove"); return ""; } }; };
  const io = (answer, asked = []) => ({ asked, question: async (q) => { asked.push(q); return answer; } });
  const log = console.log;
  console.log = () => {};
  try {
    const yes = fake(false);
    const ask = io("");
    assert.equal(await offerAutostart(ask, yes), true);
    assert.deepEqual([yes.did, ask.asked], [["install"], [`  ${AUTOSTART_Q} [Y/n] `]]);
    const no = fake(true);
    assert.equal(await offerAutostart(io("n"), no), false);
    assert.deepEqual(no.did, ["remove"]);
    const none = { status: () => ({ supported: false, on: false }) };
    const quiet = io("");
    assert.equal(await offerAutostart(quiet, none), false);
    assert.deepEqual(quiet.asked, []);
    const failing = { ...fake(false), install: () => "schtasks /Create did not work" };
    assert.equal(await offerAutostart(io(""), failing), false);
  } finally {
    console.log = log;
  }
});

test("the disk floor: a tight prune clears a finished job's media and workspace after a day, keeping a reel that may still go out or is held", () => {
  const { pruneState } = require("../lib/index");
  const queue = require("../lib/queue");
  const DAY = 24 * 3600e3;
  const jobs = path.join(queue.STATE_DIR, "jobs");
  const job = (name) => {
    const dir = path.join(jobs, name);
    fs.mkdirSync(path.join(dir, "agent-1", "out"), { recursive: true });
    fs.writeFileSync(path.join(dir, "reel.mp4"), "film");
    fs.writeFileSync(path.join(dir, "voice.wav"), "voice");
    fs.writeFileSync(path.join(dir, "caption.txt"), "x");
    fs.writeFileSync(path.join(dir, "agent-1", "out", "hero.mp4"), "render");
    return dir;
  };
  const dirs = { failed: job("2026-10-17-reel-failed-0b0b01"), waiting: job("2026-10-17-reel-waiting-0b0b02"), held: job("2026-10-17-reel-held-0b0b03") };
  const now = Date.now();
  try {
    queue.add({ key: "reel:failed", id: "failed", format: "reel", status: "failed", dir: dirs.failed });
    queue.add({ key: "reel:waiting", id: "waiting", format: "reel", status: "rejected", heldBy: "send-judge-pending", dir: dirs.waiting, upload: [path.join(dirs.waiting, "reel.mp4")] });
    queue.add({ key: "reel:held", id: "held", format: "reel", status: "rejected", heldBy: "send-judge", dir: dirs.held, upload: [path.join(dirs.held, "reel.mp4")] });
    for (const d of Object.values(dirs)) fs.utimesSync(d, new Date(now - 2 * DAY), new Date(now - 2 * DAY));
    withConfig({ "advanced.keepDays": { unpostedMedia: 21, workspaces: 21, quarantine: 14, debugShots: 14, voiceCache: 30 } }, () => {
      pruneState(now);
      assert.ok(fs.existsSync(path.join(dirs.failed, "voice.wav")), "two days old: kept at keepDays");
      pruneState(now, { tight: true });
    });
    assert.deepEqual([fs.existsSync(path.join(dirs.failed, "voice.wav")), fs.existsSync(path.join(dirs.failed, "agent-1"))], [false, false], "a failed job's media and workspace go");
    assert.ok(fs.existsSync(path.join(dirs.failed, "caption.txt")), "its record stays");
    assert.deepEqual([fs.existsSync(path.join(dirs.waiting, "voice.wav")), fs.existsSync(path.join(dirs.waiting, "agent-1"))], [true, true], "one waiting for the judge keeps all");
    assert.deepEqual([fs.existsSync(path.join(dirs.held, "reel.mp4")), fs.existsSync(path.join(dirs.held, "voice.wav"))], [true, false], "a held reel keeps the reel it may still post with, as at keepDays");
  } finally {
    for (const d of Object.values(dirs)) require("./_env").removeTree(d);
    fs.rmSync(path.join(queue.STATE_DIR, "queue.json"), { force: true });
  }
});

test("the disk floor: the oldest finished reels waiting for sign-off are parked (project saved, heavy workspace gone, the reel kept) until there is room; a running job is never parked", () => {
  const { pruneState, parkPending, parkNote } = require("../lib/index");
  const queue = require("../lib/queue");
  const jobs = path.join(queue.STATE_DIR, "jobs");
  const job = (name) => {
    const dir = path.join(jobs, name), ws = path.join(dir, "agent-pdoom");
    fs.mkdirSync(path.join(ws, "src"), { recursive: true });
    fs.mkdirSync(path.join(ws, "out"), { recursive: true });
    fs.mkdirSync(path.join(ws, "public", "media"), { recursive: true });
    fs.writeFileSync(path.join(ws, "src", "scene.ts"), "export {}");
    fs.writeFileSync(path.join(ws, "public", "media", "clip.mp4"), "x".repeat(2e6));
    fs.writeFileSync(path.join(ws, "out", "hero.mp4"), "x".repeat(2e6));
    for (const f of ["reel.mp4", "cover.jpg", "caption.txt"]) fs.writeFileSync(path.join(dir, f), f);
    return dir;
  };
  const dirs = { old: job("2026-10-17-reel-old-0c0c01"), mid: job("2026-10-17-reel-mid-0c0c02"), running: job("2026-10-17-reel-running-0c0c03") };
  try {
    queue.add({ key: "reel:old", id: "old", format: "reel", status: "rendered", approval: "waiting", dir: dirs.old, upload: [path.join(dirs.old, "reel.mp4")] });
    queue.add({ key: "reel:mid", id: "mid", format: "reel", status: "rendered", approval: "waiting", dir: dirs.mid, upload: [path.join(dirs.mid, "reel.mp4")] });
    queue.add({ key: "reel:running", id: "running", format: "reel", status: "making", dir: dirs.running });
    assert.match(parkNote(true), /parks .*old, mid/s, "the refusal names the reels it can park");
    let room = false;
    // (the disk is short until the first reel is parked: only the oldest goes)
    assert.equal(parkPending(() => !fs.existsSync(path.join(dirs.old, "parked.json")) && !queue.load().items.find((i) => i.id === "old").parked), 1);
    const [old, mid, running] = ["old", "mid", "running"].map((id) => queue.load().items.find((i) => i.id === id));
    assert.match(old.parked.note, /parked to free disk.*project archive restored/s);
    assert.ok(fs.existsSync(path.join(dirs.old, "project.zip")), "its project is saved first");
    assert.deepEqual([fs.existsSync(path.join(dirs.old, "agent-pdoom", "public", "media", "clip.mp4")), fs.existsSync(path.join(dirs.old, "agent-pdoom", "out", "hero.mp4"))], [false, false], "the heavy material goes");
    assert.ok(fs.existsSync(path.join(dirs.old, "agent-pdoom", "src", "scene.ts")), "its code stays");
    assert.deepEqual(["reel.mp4", "cover.jpg", "caption.txt"].map((f) => fs.existsSync(path.join(dirs.old, f))), [true, true, true], "everything posting needs stays");
    assert.equal(old.status, "rendered", "a parked reel still posts");
    assert.ok(!mid.parked && fs.existsSync(path.join(dirs.mid, "agent-pdoom", "out", "hero.mp4")), "the next one waits until it is needed");
    assert.equal(parkPending(() => true), 1, "the next pass takes the next");
    assert.ok(!running.parked && fs.existsSync(path.join(dirs.running, "agent-pdoom", "out", "hero.mp4")), "a running job is never parked");
    assert.equal(parkPending(() => true), 0, "nothing is parked twice");
    // (a tight prune parks too, and a parked reel's project is not among the archives it deletes)
    fs.rmSync(path.join(dirs.mid, "agent-pdoom", "out", "hero.mp4"), { force: true });
    pruneState(Date.now(), { tight: true });
    assert.ok(fs.existsSync(path.join(dirs.old, "project.zip")));
    void room;
  } finally {
    for (const d of Object.values(dirs)) require("./_env").removeTree(d);
    fs.rmSync(path.join(queue.STATE_DIR, "queue.json"), { force: true });
  }
});

test("keep awake: each system's hold on idle sleep for the run's lifetime, a pure function of the pid; none where there is none", () => {
  const { awakeCommand, WINDOWS_SCRIPT } = require("../lib/awake");
  assert.deepEqual(awakeCommand("darwin", 4242), ["caffeinate", ["-i", "-w", "4242"]]);
  const [ps, args] = awakeCommand("win32", 4242);
  assert.equal(ps, "powershell.exe");
  assert.deepEqual(args.slice(0, 3), ["-NoProfile", "-NonInteractive", "-EncodedCommand"]);
  const script = Buffer.from(args[3], "base64").toString("utf16le");
  assert.equal(script, WINDOWS_SCRIPT(4242));
  assert.match(script, /SetThreadExecutionState\(\[uint32\]2147483649\)/, "ES_CONTINUOUS | ES_SYSTEM_REQUIRED, unsigned");
  assert.equal(2147483649, 0x80000000 + 0x1);
  assert.match(script, /Wait-Process -Id 4242\b/, "it ends with the run");
  assert.deepEqual(awakeCommand("linux", 4242), ["systemd-inhibit", ["--what=idle:sleep", "--who=content-factory", "--why=a reel is being made", "--mode=block", "tail", "--pid=4242", "-f", "/dev/null"]]);
  assert.equal(awakeCommand("linux", 4242, { inhibit: false }), null, "no systemd-inhibit: skipped");
  assert.equal(awakeCommand("freebsd", 4242), null);
  assert.equal(awakeCommand("win32", "4242; Remove-Item x"), null, "a pid is a number, never script");
});

test("a checkpoint's decision is written whole (aside, then linked into place): the first stands, nothing is left beside it", () => {
  const checkpoints = require("../lib/checkpoints");
  const dir = fs.mkdtempSync(path.join(require("node:os").tmpdir(), "decide-"));
  const first = checkpoints.decide(dir, "concepts", { choice: "B", by: "owner" });
  assert.deepEqual([first.choice, first.by], ["B", "owner"]);
  assert.equal(checkpoints.decide(dir, "concepts", { choice: "C", by: "timeout" }).choice, "B", "the first decision stands");
  assert.deepEqual(fs.readdirSync(path.join(dir, "decisions")), ["concepts.json"], "no temp file left");
  fs.rmSync(dir, { recursive: true, force: true });
});

test("a reel whose process cannot start is queued again with its request, up to START_TRIES, never lost", async () => {
  clean();
  const { EventEmitter } = require("node:events");
  const failing = () => { const c = Object.assign(new EventEmitter(), { pid: undefined, unref() {} }); setImmediate(() => c.emit("error", Object.assign(new Error("spawn node ENOENT"), { code: "ENOENT" }))); return c; };
  const make = "request.json";
  let exited = 0;
  try {
    control.spawnRun(() => exited++, { make, spawnFn: failing });
    await new Promise((r) => setImmediate(r));
    const q = control.queued();
    assert.deepEqual([q?.make, q?.tries, exited], [make, 1, 1], "queued again for the next tick, and the studio told it ended");
    control.unqueue();
    control.spawnRun(() => {}, { make, tries: control.START_TRIES - 1, spawnFn: failing });
    await new Promise((r) => setImmediate(r));
    assert.equal(control.queued(), null, "past its tries it is let go");
  } finally {
    clean();
  }
});
