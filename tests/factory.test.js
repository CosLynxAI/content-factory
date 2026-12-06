// Content factory: the caption, the ledger and its locks, pruning, the library's
// repo links, and the voice. No network, no Claude, no renders.
require("./_env"); // isolated even when run on its own
const test = require("node:test");
const assert = require("node:assert/strict");
const fs = require("node:fs");
const path = require("node:path");

const { tmp, hasFfmpeg } = require("./_fixtures");
const library = require("../lib/library");
const opus = require("../lib/opus");

// No Claude, ever: a test that reaches it fails loudly.
const noClaude = async () => { throw new Error("a test reached Claude"); };
opus.ask = noClaude;
opus.runClaude = noClaude;

// ---------------------------------------------------------------- sources, sound, caption, library, ledger



test("the caption check before Share: an empty or different composer caption never passes the posting gate", () => {
  // (the gate of lib/instagramChrome.js: the CHECK script sends the hash of the composer's caption, spacing aside,
  // or "none" when it cannot be read or is empty; instagramChrome.test.js runs that script in a page)
  const { ChromePublisher, captionHash } = require("../lib/instagramChrome");
  const want = captionHash("Line one. Line two #ai");
  const ask = (got) => new ChromePublisher({ run: () => assert.fail("no session") }).answer(got, { want, dryRun: false, onBeforeShare: () => {}, shouldStop: () => false, gate: { said: "", text: "", why: null } }).split(":")[0];
  assert.equal(ask(want), "GO");
  assert.equal(ask("none"), "STOP", "the 2026-10-12 captionless reel");
  assert.equal(ask(captionHash("Line one.")), "STOP");
});

test("library: a repo link gives its name and the folder it points at; any other link gives none", () => {
  assert.deepEqual(library.parseRepo("https://github.com/studio-x/motion-skills/tree/main/skills/split-screen"), { name: "motion-skills", sub: "skills/split-screen" });
  assert.deepEqual(library.parseRepo("https://github.com/a/b.git"), { name: "b", sub: "" });
  assert.equal(library.parseRepo("https://example.com/a/b"), null);
});

test("queue retries a failed source once, then leaves it", () => {
  const queue = require("../lib/queue");
  const file = path.join(queue.STATE_DIR, "queue.json");
  fs.rmSync(file, { force: true });
  try {
    const a = { origin: "t", slug: "s" };
    const k = queue.key("t", "s", "reel");
    assert.equal(queue.has(a, "reel"), false);
    queue.add({ key: k, status: "failed" });
    assert.equal(queue.has(a, "reel"), false);
    queue.add({ key: k, status: "failed" });
    assert.equal(queue.has(a, "reel"), true);
    // a failed entry from before attempts were counted is one attempt: its next failure is the second
    fs.rmSync(file, { force: true });
    require("../lib/util/json").writeJsonAtomic(file, { items: [{ key: k, status: "failed" }] });
    assert.equal(queue.has(a, "reel"), false);
    queue.add({ key: k, status: "failed" });
    assert.equal(queue.load().items[0].attempts, 2);
    assert.equal(queue.has(a, "reel"), true, "two attempts, as has() counts them");
  } finally {
    fs.rmSync(file, { force: true });
  }
});

test("state files reach the disk before they replace the old one", () => {
  const { writeJsonAtomic } = require("../lib/util/json");
  const file = path.join(tmp("atomic"), "state.json");
  const order = [];
  const saved = { fsyncSync: fs.fsyncSync, renameSync: fs.renameSync };
  fs.fsyncSync = (fd) => { order.push("fsync"); return saved.fsyncSync(fd); };
  fs.renameSync = (a, b) => { order.push("rename"); return saved.renameSync(a, b); };
  try {
    writeJsonAtomic(file, { a: 1 });
  } finally {
    Object.assign(fs, saved);
  }
  assert.deepEqual(order, ["fsync", "rename"]);
  assert.deepEqual(JSON.parse(fs.readFileSync(file, "utf8")), { a: 1 });
  assert.deepEqual(fs.readdirSync(path.dirname(file)), ["state.json"], "no temp file is left");
});

// ---------------------------------------------------------------- the ledger and the locks

test("ledger: a corrupt or locked file never reads as empty; live items are never replaced or reposted; a broken item stops blocking", () => {
  const queue = require("../lib/queue");
  const file = path.join(queue.STATE_DIR, "queue.json");
  const asideBefore = new Set(fs.readdirSync(queue.STATE_DIR));
  try {
    fs.rmSync(file, { force: true });
    fs.rmSync(`${file}.bak`, { force: true });
    assert.deepEqual(queue.load(), { items: [] }, "a missing ledger is empty");
    fs.writeFileSync(file, "{ not json");
    assert.throws(() => queue.load(), /unreadable/, "with no good copy the factory stops");
    const aside = fs.readdirSync(queue.STATE_DIR).filter((f) => f.startsWith("queue.json.corrupt-") && !asideBefore.has(f));
    assert.equal(aside.length, 1, "the corrupt file is kept aside");
    for (const f of aside) fs.rmSync(path.join(queue.STATE_DIR, f));

    // the last good ledger stands in for one broken in place (a disk fault: the file is no newer than its copy)
    fs.rmSync(file, { force: true });
    queue.add({ key: "kept", status: "sharing", shareClickedAt: new Date().toISOString() });
    for (const broken of ["", "{ \"items\": [ { \"key\": "]) {
      fs.writeFileSync(file, broken);
      const before = new Date(Date.now() - 60e3);
      for (const f of [file, `${file}.bak`]) fs.utimesSync(f, before, before);
      assert.deepEqual(queue.load().items.map((x) => [x.key, x.status]), [["kept", "sharing"]], JSON.stringify(broken));
      assert.deepEqual(JSON.parse(fs.readFileSync(file, "utf8")).items.map((x) => x.key), ["kept"], "put back in place");
    }
    // A file written after its copy (a hold typed by hand with a slip in it, a save cut off before its copy) is
    // never undone by the copy, which would make a held or "sharing" reel postable again: the factory stops.
    const typed = fs.readFileSync(file, "utf8").replace('"status": "sharing"', '"status": "rejected",');
    fs.writeFileSync(file, typed);
    const later = new Date(fs.statSync(`${file}.bak`).mtimeMs + 60e3);
    fs.utimesSync(file, later, later);
    assert.throws(() => queue.load(), /newer than its last good copy/, "never read from the copy");
    assert.equal(fs.readFileSync(file, "utf8"), typed, "the edit is left in place to fix");
    assert.throws(() => queue.nextToPost(), /newer than its last good copy/, "nothing is posted from the copy either");
    for (const f of fs.readdirSync(queue.STATE_DIR).filter((f) => f.startsWith("queue.json.corrupt-") && !asideBefore.has(f))) fs.rmSync(path.join(queue.STATE_DIR, f));
    fs.writeFileSync(`${file}.bak`, "also broken");
    fs.writeFileSync(file, "");
    assert.throws(() => queue.load(), /unreadable/, "never read as empty");
    for (const f of fs.readdirSync(queue.STATE_DIR).filter((f) => f.startsWith("queue.json.corrupt-") && !asideBefore.has(f))) fs.rmSync(path.join(queue.STATE_DIR, f));

    fs.rmSync(file, { force: true });
    const up = path.join(tmp("up"), "reel.mp4");
    fs.writeFileSync(up, "x");
    queue.add({ key: "k1", status: "rendered", upload: [up] });
    queue.add({ key: "k2", status: "rendered", upload: [path.join(path.dirname(up), "missing-file.mp4")] });
    queue.add({ key: "k3", status: "rendered", upload: [up] });
    assert.equal(queue.nextToPost().key, "k1");
    for (let i = 0; i < queue.MAX_PUBLISH_ATTEMPTS; i++) queue.publishFailed("k1", "boom");
    assert.equal(queue.load().items.find((x) => x.key === "k1").status, "publish_failed");
    assert.equal(queue.nextToPost().key, "k3", "a broken item and one with missing files are skipped");

    queue.update("k3", { status: "sharing", shareClickedAt: new Date().toISOString() });
    assert.equal(queue.postedSince(3600 * 1000).length, 1, "a share in flight counts toward the cap");
    assert.throws(() => queue.add({ key: "k3", status: "rendered", upload: [up] }), /already sharing/);
    queue.update("k3", { status: "unconfirmed" });
    assert.equal(queue.nextToPost(), null, "an unconfirmed share is never retried automatically");
    // A failure that counted no attempt (Instagram's page, Chrome: publishNow records only lastError) sends the reel
    // behind the others waiting: a file the page itself refuses (no Crop button) never holds the backlog.
    queue.add({ key: "k4", status: "rendered", upload: [up] });
    queue.add({ key: "k5", status: "rendered", upload: [up] });
    queue.update("k4", { lastError: 'Instagram step "crop-original" failed: its element is not on the page.', lastErrorAt: new Date().toISOString() });
    assert.equal(queue.nextToPost().key, "k5");
  } finally {
    fs.rmSync(file, { force: true });
  }
});

test("ledger lock: a writer waits for another process's hold and both writes land; a stale lock is taken over; a refused write releases it", async () => {
  const queue = require("../lib/queue");
  const file = path.join(queue.STATE_DIR, "queue.json");
  const lock = `${file}.lock`;
  const { spawn, spawnSync } = require("node:child_process");
  fs.rmSync(file, { force: true });
  queue.add({ key: "first", status: "rendered" });
  // Another writer (run.js --hold, say): it takes the lock, reads the ledger, holds it 600 ms, then saves what it read
  // with its own entry. Without the lock this writer's add would be lost under it.
  const other = spawn(process.execPath, ["-e", `
    const fs = require("fs");
    const [file, lock] = process.argv.slice(1);
    fs.writeFileSync(lock, JSON.stringify({ pid: process.pid }), { flag: "wx" });
    const state = JSON.parse(fs.readFileSync(file, "utf8"));
    console.log("held");
    Atomics.wait(new Int32Array(new SharedArrayBuffer(4)), 0, 0, 600);
    state.items.push({ key: "other", status: "rejected" });
    fs.writeFileSync(file, JSON.stringify(state));
    fs.rmSync(lock);`, file, lock], { windowsHide: true });
  const exited = new Promise((resolve) => other.on("exit", resolve));
  await new Promise((resolve) => other.stdout.on("data", resolve));
  const t0 = Date.now();
  queue.add({ key: "mine", status: "rendered" });
  assert.ok(Date.now() - t0 >= 300, `waited ${Date.now() - t0} ms for the other writer`);
  assert.equal(await exited, 0);
  assert.deepEqual(queue.load().items.map((x) => x.key).sort(), ["first", "mine", "other"], "both writes land");
  assert.ok(!fs.existsSync(lock), "released");

  // a lock whose process is gone, or one older than any write (its process alive: the test runner), is taken over at once
  const dead = spawnSync(process.execPath, ["-e", ""]).pid;
  for (const [pid, age] of [[dead, 0], [process.ppid, 60e3]]) {
    fs.writeFileSync(lock, JSON.stringify({ pid }));
    const old = new Date(Date.now() - age);
    fs.utimesSync(lock, old, old);
    const t1 = Date.now();
    queue.update("mine", { note: `after ${pid}` });
    assert.ok(Date.now() - t1 < 5000, `taken over in ${Date.now() - t1} ms`);
    assert.equal(queue.load().items.find((x) => x.key === "mine").note, `after ${pid}`);
    assert.ok(!fs.existsSync(lock));
  }
  // a write refused inside the lock still releases it
  queue.update("mine", { status: "posted" });
  assert.throws(() => queue.add({ key: "mine", status: "rendered" }), /already posted/);
  assert.ok(!fs.existsSync(lock), "released after a throw");
  fs.rmSync(file, { force: true });
});

test("under a test runner the live state folder is refused however config.js spells it (Windows names a folder in any case)", () => {
  const root = path.join(__dirname, "..");
  // A process a test starts without tests/_env: config.js's own stateDir, the .env never read. It only asks the guard.
  const script = path.join(tmp("live-state"), "guard.js");
  fs.writeFileSync(script, [
    `require(${JSON.stringify(require.resolve("dotenv"))}).config = () => ({ parsed: {} });`,
    `require(${JSON.stringify(path.join(root, "config"))}).machine.stateDir = process.argv[2];`,
    `try { require(${JSON.stringify(path.join(root, "lib", "util", "paths"))}).assertTestState(); console.log("allowed"); } catch (e) { console.log(e.code); }`,
  ].join("\n"));
  const guard = (dir) => require("node:child_process").spawnSync(process.execPath, [script, dir], { encoding: "utf8", windowsHide: true, env: { ...process.env, NODE_TEST_CONTEXT: "child", FACTORY_STATE_DIR: "" } }).stdout.trim();
  const live = path.join(root, "state");
  const spellings = ["state", "./state/", live, ...(process.platform === "win32" ? [path.join(root, "STATE"), live.replace(/^[A-Z]:/, (d) => d.toLowerCase()), live.toUpperCase()] : [])];
  for (const dir of spellings) assert.equal(guard(dir), "TEST_LIVE_STATE", dir);
  assert.equal(guard(tmp("own-state")), "allowed", "a test's own folder");
});

test("factory lock: one run at a time, a dead owner's lock is taken over", async () => {
  const { withFactoryLock, FILE } = require("../lib/lock");
  const quiet = { warn: () => {} };
  fs.rmSync(FILE, { force: true });
  const inner = await withFactoryLock("outer", async () => {
    // A second process would be refused while the first holds it: simulate with a foreign live pid.
    const mine = fs.readFileSync(FILE, "utf8");
    fs.writeFileSync(FILE, JSON.stringify({ pid: process.ppid || 4, label: "other", at: Date.now() }));
    const r = await withFactoryLock("second", async () => "ran", { logger: quiet });
    fs.writeFileSync(FILE, mine);
    return r;
  }, { logger: quiet });
  assert.equal(inner, null, "refused while another live run holds the lock");
  assert.equal(fs.existsSync(FILE), false, "released after the run");
  fs.writeFileSync(FILE, JSON.stringify({ pid: 999999, label: "crashed", at: Date.now() }));
  assert.equal(await withFactoryLock("after-crash", async () => "ran", { logger: quiet }), "ran", "a dead owner's lock is stale");
  assert.equal(fs.existsSync(FILE), false);
});

test("lock: a dead owner is taken over at once, a live one waited out an hour, an unreadable lock only once it is 20 minutes old", () => {
  const { tryAcquire, FILE, STALE_MS, LIVE_STALE_MS } = require("../lib/lock");
  assert.equal(STALE_MS, 20 * 60 * 1000);
  assert.equal(LIVE_STALE_MS, 60 * 60 * 1000);
  fs.rmSync(FILE, { force: true });
  fs.mkdirSync(path.dirname(FILE), { recursive: true });
  fs.writeFileSync(FILE, "{ half-writ");
  assert.equal(tryAcquire("t"), false, "a fresh, half-written lock is someone's");
  const old = (Date.now() - STALE_MS - 60000) / 1000;
  fs.utimesSync(FILE, old, old);
  assert.equal(tryAcquire("t"), true, "an old unreadable lock is stale");
  fs.rmSync(FILE, { force: true });
  // A live owner (this test's parent process) whose heartbeat is older than 20 min but under 60 is
  // still working: a long synchronous step can starve the beat.
  fs.writeFileSync(FILE, JSON.stringify({ pid: process.ppid, label: "other", at: Date.now() - STALE_MS * 2, beat: Date.now() - STALE_MS * 2 }));
  assert.equal(tryAcquire("t"), false, "a live owner is waited out");
  fs.writeFileSync(FILE, JSON.stringify({ pid: process.ppid, label: "other", at: 0, beat: Date.now() - LIVE_STALE_MS - 60000 }));
  assert.equal(tryAcquire("t"), true, "a live owner silent for an hour has hung");
  fs.writeFileSync(FILE, JSON.stringify({ pid: 999999, label: "dead", at: Date.now(), beat: Date.now() }));
  assert.equal(tryAcquire("t"), true, "a dead owner's lock is taken over");
  assert.ok(!fs.readdirSync(path.dirname(FILE)).some((f) => f.endsWith(".stale")), "the moved-aside lock is gone");
  fs.rmSync(FILE, { force: true });
});

test("locks on Windows: a lock file an antivirus keeps from being deleted (EBUSY) never fails a take-over or a release, of the factory lock or the ledger's", async () => {
  const { tryAcquire, withFactoryLock, FILE } = require("../lib/lock");
  const queue = require("../lib/queue");
  const ledgerLock = path.join(queue.STATE_DIR, "queue.json.lock");
  const rm = fs.rmSync;
  let busy = 0;
  fs.rmSync = (p, o) => {
    if (String(p).endsWith(".stale") || (p === FILE && busy-- > 0)) throw Object.assign(new Error(`EBUSY: resource busy or locked, unlink '${p}'`), { code: "EBUSY" });
    return rm(p, o);
  };
  try {
    fs.writeFileSync(FILE, JSON.stringify({ pid: 999999, label: "dead", at: Date.now(), beat: Date.now() }));
    assert.equal(tryAcquire("t"), true, "the factory lock taken over");
    rm(FILE, { force: true });
    fs.writeFileSync(ledgerLock, JSON.stringify({ pid: 999999 }));
    assert.doesNotThrow(() => queue.update("none", { note: "x" }), "the ledger's taken over");
    assert.ok(!fs.existsSync(ledgerLock), "released");
    // the factory lock's release: held a moment, then gone; the run's own result is what comes back
    busy = 2;
    assert.equal(await withFactoryLock("busy-release", async () => "ran", { logger: { warn: () => {} } }), "ran");
    assert.ok(!fs.existsSync(FILE), "released once the antivirus let go");
  } finally {
    fs.rmSync = rm;
    for (const f of fs.readdirSync(queue.STATE_DIR).filter((n) => n.endsWith(".stale"))) rm(path.join(queue.STATE_DIR, f), { force: true });
    rm(FILE, { force: true });
  }
});

test("pruning old jobs keeps the shared node_modules behind a workspace junction", () => {
  const { pruneState } = require("../lib/index");
  const queue = require("../lib/queue");
  const shared = tmp("shared-nm");
  fs.writeFileSync(path.join(shared, "keep.txt"), "do not delete");
  const job = path.join(queue.STATE_DIR, "jobs", "2020-01-01-reel-old");
  const ws = path.join(job, "agent-pdoom");
  const orphan = path.join(queue.STATE_DIR, "jobs", "2020-01-01-reel-gone-abc123");
  try {
    // a piece that may still go out keeps its media; one with no future post keeps only its record
    queue.add({ key: "reel:test-old", format: "reel", status: "rendered", dir: job, upload: [path.join(job, "reel.mp4")] });
    fs.mkdirSync(path.join(orphan, "assets"), { recursive: true });
    for (const f of ["reel.mp4", "voice.wav", "storyboard.json", "caption.txt"]) fs.writeFileSync(path.join(orphan, f), "x");
    const old = (Date.now() - 30 * 24 * 3600e3) / 1000;
    fs.utimesSync(orphan, old, old);
    fs.mkdirSync(path.join(ws, "out"), { recursive: true });
    fs.symlinkSync(shared, path.join(ws, "node_modules"), process.platform === "win32" ? "junction" : "dir");
    fs.writeFileSync(path.join(job, "reel.mp4"), "film");
    // every session's log and brief: the stills session's, the build's and the final fix's
    const sessions = ["agent.stills.log", "agent-prompt.stills.md", "agent.log", "agent-prompt.md", "agent.fix.log", "agent-prompt.fix.md"];
    for (const f of sessions) fs.writeFileSync(path.join(job, f), "log");
    fs.utimesSync(job, old, old);
    pruneState();
    assert.ok(fs.existsSync(path.join(shared, "keep.txt")), "the junction target survives");
    assert.ok(!fs.existsSync(ws), "the workspace is gone");
    for (const f of sessions) assert.ok(!fs.existsSync(path.join(job, f)), `${f} goes with it`);
    assert.ok(fs.existsSync(path.join(job, "reel.mp4")), "a piece waiting to be posted keeps its reel");
    assert.deepEqual(fs.readdirSync(orphan).sort(), ["caption.txt", "storyboard.json"], "an old job that will never be posted keeps only its record");
  } finally {
    require("./_env").removeTree(orphan);
    require("./_env").removeTree(job);
    fs.rmSync(path.join(queue.STATE_DIR, "queue.json"), { force: true });
  }
});

test("pruning: the studio's run logs older than keepDays.workspaces go, and so do their runs' lines in the run index", () => {
  const { pruneState } = require("../lib/index");
  const events = require("../lib/events");
  const config = require("../config");
  const log = (id) => path.join(events.RUN_DIR, `${id}.jsonl`);
  const before = fs.existsSync(events.RUNS) ? fs.readFileSync(events.RUNS, "utf8") : "";
  fs.mkdirSync(events.RUN_DIR, { recursive: true });
  try {
    for (const id of ["old-run", "new-run"]) {
      fs.writeFileSync(log(id), "{}\n");
      fs.appendFileSync(events.RUNS, [{ kind: "start", run: id }, { kind: "end", run: id }].map((l) => `${JSON.stringify(l)}\n`).join(""));
    }
    const old = (Date.now() - (config.advanced.keepDays.workspaces + 1) * 24 * 3600e3) / 1000;
    fs.utimesSync(log("old-run"), old, old);
    pruneState();
    assert.deepEqual([fs.existsSync(log("old-run")), fs.existsSync(log("new-run"))], [false, true]);
    const index = fs.readFileSync(events.RUNS, "utf8");
    assert.ok(!index.includes('"old-run"') && index.includes('"new-run"'), index);
  } finally {
    for (const id of ["old-run", "new-run"]) fs.rmSync(log(id), { force: true });
    fs.writeFileSync(events.RUNS, before);
  }
});

test("pruning: a stray file in the jobs folder (desktop.ini, .DS_Store) never stops the jobs after it", () => {
  const { pruneState } = require("../lib/index");
  const queue = require("../lib/queue");
  const jobs = path.join(queue.STATE_DIR, "jobs");
  const orphan = path.join(jobs, "2020-01-02-reel-stray-abc123");
  const strays = [".DS_Store", "desktop.ini"].map((f) => path.join(jobs, f));
  const old = (Date.now() - 30 * 24 * 3600e3) / 1000;
  try {
    fs.mkdirSync(orphan, { recursive: true });
    for (const f of ["reel.mp4", "storyboard.json"]) fs.writeFileSync(path.join(orphan, f), "x");
    fs.utimesSync(orphan, old, old);
    for (const f of strays) { fs.writeFileSync(f, "x"); fs.utimesSync(f, old, old); }
    assert.doesNotThrow(() => pruneState());
    assert.deepEqual(fs.readdirSync(orphan), ["storyboard.json"], "the job is still pruned");
    for (const f of strays) assert.ok(fs.existsSync(f), "a file that is not a job is left alone");
  } finally {
    require("./_env").removeTree(orphan);
    for (const f of strays) fs.rmSync(f, { force: true });
  }
});

test("pruning: a factory temp folder Windows kept from its delete goes after a day; a live one and anyone else's stay", () => {
  const { pruneState } = require("../lib/index");
  const os = require("os");
  const made = ["factory-shot-", "factory-judge-", "other-"].map((p) => fs.mkdtempSync(path.join(os.tmpdir(), p)));
  const live = fs.mkdtempSync(path.join(os.tmpdir(), "factory-opus-"));
  // (HyperFrames' extracted-frame cache: an entry a day old goes, a fresh one stays)
  const hfCache = path.join(os.tmpdir(), `hyperframes-extract-cache-${process.getuid?.() ?? "u"}`);
  fs.mkdirSync(hfCache, { recursive: true });
  const [hfOld, hfNew] = ["old", "new"].map((k) => fs.mkdtempSync(path.join(hfCache, `hfcache-test-${k}-`)));
  const old = (Date.now() - 2 * 24 * 3600e3) / 1000;
  try {
    for (const d of [...made, hfOld]) { fs.writeFileSync(path.join(d, "Local State"), "x"); fs.utimesSync(d, old, old); }
    pruneState(Date.now() + 30 * 24 * 3600e3);
    assert.deepEqual(made.map((d) => fs.existsSync(d)), [false, false, true]);
    assert.ok(fs.existsSync(live), "a folder of a call still running (under a day old by the clock, whatever `now` the jobs are pruned at) stays");
    assert.deepEqual([fs.existsSync(hfOld), fs.existsSync(hfNew)], [false, true]);
  } finally {
    for (const d of [...made, live, hfOld, hfNew]) require("./_env").removeTree(d);
  }
});

test("lock: the heartbeat and the release touch only this run's own lock (its nonce): one another run took over in between is never written over or removed", async (t) => {
  const { withFactoryLock, FILE } = require("../lib/lock");
  t.mock.timers.enable({ apis: ["setInterval"] });
  const read = () => JSON.parse(fs.readFileSync(FILE, "utf8"));
  const BEAT = 2 * 60 * 1000;
  fs.rmSync(FILE, { force: true });
  try {
    await withFactoryLock("mine", async () => {
      const mine = read();
      assert.match(mine.nonce, /^[0-9a-f]{16}$/);
      // its own lock: the beat is written
      fs.writeFileSync(FILE, JSON.stringify({ ...mine, beat: 0 }));
      t.mock.timers.tick(BEAT);
      assert.ok(read().beat > 0, "its own lock beats");
      // another run took it over (this run's beat starved): even one with this process's pid is never written over
      const theirs = { pid: process.pid, label: "theirs", at: Date.now(), beat: 1, nonce: "0123456789abcdef" };
      fs.writeFileSync(FILE, JSON.stringify(theirs));
      t.mock.timers.tick(BEAT);
      assert.deepEqual(read(), theirs);
    }, { logger: { warn: () => {} } });
    assert.equal(read().label, "theirs", "nor removed when this run ends");
  } finally {
    fs.rmSync(FILE, { force: true });
  }
});

test("pruning: a reel still held (a trial, the send judge's, yours, a degraded mix) keeps the files it posts with after keepDays.unpostedMedia; one never made into a post keeps only its record", () => {
  const { pruneState } = require("../lib/index");
  const queue = require("../lib/queue");
  const old = (Date.now() - 30 * 24 * 3600e3) / 1000;
  const holds = { trial: { heldBy: "trial", heldTrial: true }, judged: { heldBy: "send-judge" }, owner: { heldBy: "owner" }, degraded: { heldBy: "mix-degraded" } };
  const dirs = {};
  try {
    for (const [name, hold] of Object.entries({ ...holds, failed: null })) {
      const dir = path.join(queue.STATE_DIR, "jobs", `2020-01-03-reel-held-${name}-0c0c0c`);
      fs.mkdirSync(path.join(dir, "assets"), { recursive: true });
      for (const f of ["reel.mp4", "contact.jpg", "cover.jpg", "caption.txt", "storyboard.json", "fixes.md", "voice.wav", "assets/scout-1.jpg"]) fs.writeFileSync(path.join(dir, f), "x");
      fs.utimesSync(dir, old, old);
      dirs[name] = dir;
      queue.add({ key: `reel:held:${name}`, id: name, format: "reel", dir, upload: [path.join(dir, "reel.mp4")], ...(hold ? { status: "rejected", ...hold } : { status: "failed" }) });
    }
    pruneState();
    // (fixes.md, the final judge's list of changes for a reel it held, is part of the record)
    for (const name of Object.keys(holds)) assert.deepEqual(fs.readdirSync(dirs[name]).sort(), ["caption.txt", "contact.jpg", "cover.jpg", "fixes.md", "reel.mp4", "storyboard.json"], name);
    assert.deepEqual(fs.readdirSync(dirs.failed).sort(), ["caption.txt", "cover.jpg", "fixes.md", "storyboard.json"]);
  } finally {
    for (const d of Object.values(dirs)) require("./_env").removeTree(d);
    fs.rmSync(path.join(queue.STATE_DIR, "queue.json"), { force: true });
  }
});

test("pruning: a film being made (a crashed run's too) or paused keeps its brief, resume.json and workspace however old, the disk tight or not", () => {
  const { pruneState } = require("../lib/index");
  const queue = require("../lib/queue");
  const old = (Date.now() - 60 * 24 * 3600e3) / 1000;
  const dirs = [];
  try {
    for (const status of ["making", "paused"]) {
      const dir = path.join(queue.STATE_DIR, "jobs", `2020-01-04-reel-${status}-0d0d0d`);
      fs.mkdirSync(path.join(dir, "agent-pdoom", "out"), { recursive: true });
      for (const f of ["brief.md", "resume.json", "ask.md", "agent-pdoom/out/beat.mp4"]) fs.writeFileSync(path.join(dir, f), "x");
      fs.utimesSync(dir, old, old);
      dirs.push(dir);
      queue.add({ key: `reel:director:${status}`, id: status, format: "reel", status, dir });
    }
    for (const tight of [false, true]) {
      pruneState(Date.now(), { tight });
      for (const dir of dirs) for (const f of ["brief.md", "resume.json", "ask.md", "agent-pdoom/out/beat.mp4"]) assert.ok(fs.existsSync(path.join(dir, f)), `${path.basename(dir)} ${f} (tight: ${tight})`);
    }
  } finally {
    for (const d of dirs) require("./_env").removeTree(d);
    fs.rmSync(path.join(queue.STATE_DIR, "queue.json"), { force: true });
  }
});

// ---------------------------------------------------------------- voice (ElevenLabs, direct or through OpenRouter)

/** A short MP3 tone (the stand-in for a provider's take). */
function tone(dir, seconds) {
  const mp3 = path.join(dir, "tone.mp3");
  const r = require("child_process").spawnSync("ffmpeg", ["-hide_banner", "-loglevel", "error", "-y", "-f", "lavfi", "-i", `sine=f=220:d=${seconds}`, "-c:a", "libmp3lame", mp3], { windowsHide: true });
  assert.equal(r.status, 0, "ffmpeg made the tone");
  return mp3;
}

test("voice: alignment becomes word timings; a mismatch falls back to estimates", () => {
  const voice = require("../lib/voice");
  const { wordsFromAlignment, estimateWords, readCheck } = require("../lib/voiceAlign");
  const expected = voice.wordsOf("Hello there. Bye");
  assert.deepEqual(expected, ["Hello", "there.", "Bye"]);
  const align = (s) => ({ characters: [...s], character_start_times_seconds: [...s].map((_, i) => i * 0.1), character_end_times_seconds: [...s].map((_, i) => i * 0.1 + 0.08) });
  const words = wordsFromAlignment(align("Hello there. Bye"), expected);
  assert.equal(words.length, 3);
  assert.ok(words.every((w, i) => w.end >= w.start && (i === 0 || w.start >= words[i - 1].end)), "ordered, non-overlapping");
  assert.equal(wordsFromAlignment(align("Hello there"), expected), null, "a word-count mismatch is not trusted");
  const tagged = wordsFromAlignment(align("[curious] Hello[pause]there. Bye"), expected);
  assert.deepEqual(tagged.map((w) => [w.w, Number(w.start.toFixed(1))]), [["Hello", 1], ["there.", 2.2], ["Bye", 2.9]], "a tag sent as written is no word, and breaks the words it sits between");
  const est = estimateWords(["One.", "two", "three,", "four"], 0.5, 4.5);
  assert.ok(est[0].start >= 0.5 && est[3].end <= 4.5 && est.every((w, i) => i === 0 || w.start >= est[i - 1].end));
  const script = [{ scene: 1, text: "[curious] Hello there." }, { scene: 3, text: "Bye" }];
  assert.deepEqual(voice.sceneWindows(script, [{ start: 0, end: 0.3 }, { start: 0.4, end: 0.9 }, { start: 1.2, end: 1.5 }]).map((s) => [s.scene, s.start, s.end]), [[1, 0, 0.9], [3, 1.2, 1.5]]);
  assert.ok(readCheck("Mobile sockets die silently.", "Mobile sockets die silently").score > 0.99);
  assert.ok(readCheck("Mobile sockets die silently.", "I'm here to help you understand what's going on with mobile sockets").score < 0.5, "a reply instead of a read fails");
});

test("voice: ElevenLabs first (falling back across models on refusal), exact timings; no key, no take", { skip: !hasFfmpeg }, async () => {
  const config = require("../config");
  const voice = require("../lib/voice");
  const v = config.voice;
  const saved = { ...v, elevenlabsKey: config.keys.elevenlabs, fetch: global.fetch, orKey: config.keys.openrouter };
  const dir = tmp("voice");
  const mp3 = tone(dir, 1.2);
  // (direct ElevenLabs asks for pcm_44100 first: the mock serves raw 16-bit mono samples like the API does,
  // so the take's decoded length matches its alignment; mp3 bytes here would decode as a tenth of a second)
  const pcm = path.join(dir, "tone.pcm");
  assert.equal(require("child_process").spawnSync("ffmpeg", ["-hide_banner", "-loglevel", "error", "-y", "-i", mp3, "-f", "s16le", "-ar", "44100", "-ac", "1", pcm], { windowsHide: true }).status, 0, "ffmpeg made the pcm tone");
  const nonce = `n${Date.now()}`;
  const line = `Hello ${nonce} world.`;
  const sb = { scenes: [{ type: "hook", beats: 6, text: "x", voiceover: `[curious] ${line}` }, { type: "cta", beats: 6, text: "x" }] };
  const calls = [];
  try {
    config.keys.elevenlabs = "test-key";
    Object.assign(v, { model: "eleven_v4", fallbackModels: ["eleven_v3"], takes: 1 });
    global.fetch = async (url, init) => {
      const body = JSON.parse(init.body);
      calls.push({ url: String(url), model: body.model_id, key: init.headers["xi-api-key"] });
      if (body.model_id === "eleven_v4") return new Response("model not available", { status: 400 });
      const chars = [...body.text];
      return new Response(JSON.stringify({ audio_base64: fs.readFileSync(pcm).toString("base64"), alignment: { characters: chars, character_start_times_seconds: chars.map((_, i) => i * 0.03), character_end_times_seconds: chars.map((_, i) => i * 0.03 + 0.02) } }), { status: 200, headers: { "Content-Type": "application/json" } });
    };
    const out = await voice.synthesizeVoice(sb, dir);
    assert.deepEqual(calls.map((c) => c.model), ["eleven_v4", "eleven_v3"], "a refused model falls back to the next, without retrying a 400");
    assert.ok(calls.every((c) => c.key === "test-key" && /\/v1\/text-to-speech\/[^/]+\/with-timestamps\?output_format=pcm_44100$/.test(c.url)), "lossless first");
    assert.equal(out.provider, "elevenlabs");
    assert.equal(out.model, "eleven_v3");
    assert.equal(out.approximate, false, "ElevenLabs alignment gives exact timings");
    assert.deepEqual(out.words.map((w) => w.w), ["Hello", nonce, "world."]);
    assert.deepEqual(out.scenes.map((s) => s.scene), [1], "scenes without a voiceover line are silent");
    assert.ok(fs.existsSync(path.join(dir, "voice.wav")) && fs.existsSync(path.join(dir, "voice.json")));
    // Cached: the same script never pays twice.
    calls.length = 0;
    await voice.synthesizeVoice(sb, dir);
    assert.equal(calls.length, 0);

    config.keys.elevenlabs = "";
    config.keys.openrouter = "";
    assert.equal(await voice.synthesizeVoice({ scenes: [{ type: "hook", beats: 6, text: "x", voiceover: `Other ${nonce}` }] }, dir), null, "no key: no take");
  } finally {
    config.keys.elevenlabs = saved.elevenlabsKey;
    Object.assign(v, { model: saved.model, fallbackModels: saved.fallbackModels });
    global.fetch = saved.fetch;
    config.keys.openrouter = saved.orKey;
  }
});

test("voice: transcript word times map back onto the script; spelled-out numbers and misheard names share their gap", () => {
  const { wordsOf } = require("../lib/voice");
  const { wordsFromTranscript } = require("../lib/voiceAlign");
  const expected = wordsOf("[serious] LITE's CEO: sold out until early 2029. [short pause] Light wins.");
  const heard = [["Light's", 0.1, 0.4], ["CEO", 0.45, 0.8], ["sold", 1.0, 1.2], ["out", 1.25, 1.4], ["until", 1.45, 1.7], ["early", 1.75, 2.0], ["twenty", 2.1, 2.4], ["twenty-nine.", 2.45, 3.0], ["Light", 3.8, 4.1], ["wins.", 4.15, 4.5]].map(([w, start, end]) => ({ w, start, end }));
  const words = wordsFromTranscript(expected, heard, 5);
  assert.deepEqual(words.map((w) => w.w), expected);
  const at = (w) => words.find((x) => x.w === w);
  assert.deepEqual([at("sold").start, at("Light").start, at("wins.").end], [1.0, 3.8, 4.5], "matched words take the heard times");
  assert.ok(at("2029.").start >= 2.0 && at("2029.").end <= 3.0 + 1e-9, "2029 spans the two words it was spoken as");
  assert.ok(at("LITE's").start >= 0 && at("LITE's").end <= 0.45, "a misheard name keeps its place");
  for (let i = 1; i < words.length; i++) assert.ok(words[i].start >= words[i - 1].start, "times never run backwards");
  assert.equal(wordsFromTranscript(expected, [], 5).length, expected.length, "no transcript: estimated");
});

test("voice read check: number-heavy reads pass; a skipped closing line (the CTA) fails; timings stay in order", () => {
  const { readCheck, goodRead, wordsFromTranscript } = require("../lib/voiceAlign");
  const ok = (a, b) => goodRead(readCheck(a, b));
  assert.ok(ok("They raised $2B at a $40B valuation. It is the 3rd round in 12 months. GPT-4o is 2x faster.", "They raised two billion dollars at a forty billion dollar valuation. It is the third round in twelve months. GPT four oh is two times faster."));
  assert.ok(ok("It hit 1st place on SWE-bench, e.g. 72% of tasks, vs. 49% last year.", "It hit first place on SWE bench, for example seventy two percent of tasks, versus forty nine percent last year."));
  const script = "AI optics are sold out until early 2029. That is the CEO describing his own factory. These parts link AI chips together, so every cluster needs them. And sold out is the mild part of his forecast. When the next giant AI cluster gets announced, ask who is making its optics.";
  const cut = readCheck(script, script.split(" When the next")[0]);
  assert.ok(!goodRead(cut) && cut.tailMissing && cut.gap >= 5, "the CTA never said is caught even when the score alone would pass");
  const words = wordsFromTranscript(["a", "b", "c"], [{ w: "a", start: 2, end: 2.2 }, { w: "b", start: 1, end: 1.2 }, { w: "c", start: 9, end: 9.5 }], 5);
  for (let i = 1; i < words.length; i++) assert.ok(words[i].start >= words[i - 1].start, "never backwards");
  assert.ok(words.every((w) => w.end <= 5 && w.start <= 5), "never past the take");
});

test("voice: the read score survives numbers, units and acronyms; a reply instead of a read fails", () => {
  const { readCheck } = require("../lib/voiceAlign");
  const score = (expected, heard) => readCheck(expected, heard).score;
  assert.ok(score("Shipped in 2024 and nobody noticed the padding.", "Shipped in two thousand twenty-four and nobody noticed the padding") > 0.95);
  assert.ok(score("It took 800ms over gRPC and HTTP/2.", "It took 800 milliseconds over G R P C and HTTP 2") > 0.8);
  assert.ok(score("9,000 requests a second.", "9000 requests a second") > 0.95);
  assert.ok(score("Your mobile socket is already dead.", "I'm here to help you understand what's going on with your mobile socket today and what to do next") < 0.6);
});

test("voice: refusals by cause, no audio tag for any model, stability snapped for v3/v4", () => {
  const voice = require("../lib/voice");
  const { refusalOf, stabilityFor, ELEVEN_V3_V4 } = require("../lib/voiceProviders");
  const { wordsFromAlignment } = require("../lib/voiceAlign");
  const err = (status, message) => Object.assign(new Error(message), { status });
  assert.deepEqual(refusalOf(err(401, "invalid_api_key")), { scope: "provider", ms: 6 * 3600 * 1000 });
  assert.equal(refusalOf(err(401, "quota_exceeded: out of credits")), null, "out of credits: try again next reel");
  assert.equal(refusalOf(err(402, "payment required")), null);
  assert.deepEqual(refusalOf(err(422, "model eleven_v4 is not available")), { scope: "model", ms: 24 * 3600 * 1000 });
  assert.equal(refusalOf(err(400, "text too long")), null, "a script-specific error blocks nothing");
  assert.equal(refusalOf(err(503, "busy")), null);
  assert.equal(voice.stripTags("[curious] Wait. [pause] Really? [whispers] yes"), "Wait. Really? yes");
  assert.equal(voice.stripTags("It works [pause] really"), "It works really", "a pause tag is no pause: the read is natural");
  assert.equal(refusalOf(err(403, "flagged by moderation")), null, "moderation is about the script, not the key");
  assert.deepEqual(voice.castOf({ voice: "constructor" }), require("../config").voice.cast, "object keys are not voices");
  assert.ok(ELEVEN_V3_V4.test("eleven_v4") && ELEVEN_V3_V4.test("eleven_v3") && !ELEVEN_V3_V4.test("eleven_multilingual_v2"));
  assert.ok(ELEVEN_V3_V4.test("elevenlabs/eleven-v4") && !ELEVEN_V3_V4.test("elevenlabs/eleven-multilingual-v2"), "OpenRouter's model ids too");
  assert.equal(stabilityFor("eleven_v3", 0.3), 0.5);
  assert.equal(stabilityFor("eleven_v4", 0.1), 0);
  assert.equal(stabilityFor("eleven_multilingual_v2", 0.3), 0.3);
});

test("voice through OpenRouter: one ElevenLabs take of the whole script, heard back for timings; a bad read gets one more take", { skip: !hasFfmpeg }, async () => {
  const config = require("../config");
  const voice = require("../lib/voice");
  const v = config.voice;
  const saved = { ...v, elevenlabsKey: config.keys.elevenlabs, fetch: global.fetch, orKey: config.keys.openrouter };
  const dir = tmp("orvoice");
  const mp3 = tone(dir, 2);
  const nonce = `n${Date.now()}`;
  const sb = { voice: "George", scenes: [{ type: "hook", beats: 6, text: "x", voiceover: `[curious] Hello ${nonce} world.` }, { type: "cta", beats: 6, text: "x", voiceover: "Save this one." }] };
  const calls = [];
  let takes = 0;
  try {
    config.keys.elevenlabs = "";
    Object.assign(v, { orModels: ["elevenlabs/eleven-v4"], cast: ["chris"], hookTakes: 0, takes: 1, alignModel: "elevenlabs/scribe-v2" });
    config.keys.openrouter = "or-key";
    global.fetch = async (url, init) => {
      const body = JSON.parse(init.body);
      calls.push({ url: String(url), body });
      if (/\/audio\/speech$/.test(url)) { takes++; return new Response(fs.readFileSync(mp3), { status: 200, headers: { "Content-Type": "audio/mpeg" } }); }
      // The first take skips a line; the second reads the script.
      const text = takes === 1 ? "Something else entirely was said here." : `Hello ${nonce} world. Save this one.`;
      const words = text.split(" ").map((w, i) => ({ word: w, start: Math.round((0.1 + i * 0.3) * 100) / 100, end: Math.round((0.35 + i * 0.3) * 100) / 100 }));
      return new Response(JSON.stringify({ text, words }), { status: 200, headers: { "Content-Type": "application/json" } });
    };
    const out = await voice.synthesizeVoice(sb, dir);
    const speech = calls.filter((c) => /audio\/speech$/.test(c.url));
    assert.equal(speech.length, 2, "a take that does not read the script is thrown away once");
    assert.ok(calls.every((c) => c.url.startsWith(config.advanced.openrouterBaseUrl)), "through config.advanced.openrouterBaseUrl");
    assert.equal(speech[0].body.model, "elevenlabs/eleven-v4");
    assert.equal(speech[0].body.voice, require("../lib/voice").VOICE_IDS.george, "the storyboard casts the narrator for this piece, sent by its voice id");
    assert.equal(out.voice, "george");
    assert.deepEqual(voice.castOf({ voice: "a stranger" }), ["chris"], "a name outside the cast falls back to config.voice.cast");
    assert.deepEqual(voice.castOf({}), ["chris"]);
    assert.deepEqual(voice.castOf({ voice: ["Liam", "jessica", "liam", "a stranger", "chris", "will"] }), ["liam", "jessica", "chris"], "up to 3 of the cast, best first, once each");
    assert.equal(speech[0].body.response_format, "mp3", "mp3 is 44.1 kHz; pcm is 24 kHz");
    assert.match(speech[0].body.input, /^\[curious\] Hello .* world\. Save this one\.$/, "the whole script in one take, the writer's [curious] sent as written (its direction)");
    assert.equal(calls.filter((c) => /audio\/transcriptions$/.test(c.url))[0].body.model, "elevenlabs/scribe-v2");
    assert.equal(out.provider, "openrouter");
    assert.equal(out.approximate, false, "heard-back timings are exact");
    assert.deepEqual(out.words.map((w) => [w.w, w.start]), [["Hello", 0.1], [nonce, 0.4], ["world.", 0.7], ["Save", 1], ["this", 1.3], ["one.", 1.6]]);
    assert.deepEqual(out.scenes.map((x) => [x.scene, x.start]), [[1, 0.1], [2, 1]]);

    // A transcription that answers 200 with an error body: the take is kept (estimated timings,
    // not cached), never thrown away as a bad read.
    const sb2 = { voice: "liam", scenes: [{ type: "hook", beats: 6, text: "x", voiceover: `Second ${nonce} script here.` }] };
    calls.length = 0;
    global.fetch = async (url, init) => {
      calls.push({ url: String(url), body: JSON.parse(init.body) });
      if (/\/audio\/speech$/.test(url)) return new Response(fs.readFileSync(mp3), { status: 200, headers: { "Content-Type": "audio/mpeg" } });
      return new Response(JSON.stringify({ error: { code: 400, message: "bad audio" } }), { status: 200, headers: { "Content-Type": "application/json" } });
    };
    const out2 = await voice.synthesizeVoice(sb2, dir);
    assert.equal(calls.filter((c) => /audio\/speech$/.test(c.url)).length, 1, "one take, kept");
    assert.equal(out2.approximate, true);
    assert.equal(out2.voice, "liam");
    calls.length = 0;
    await voice.synthesizeVoice(sb2, dir);
    assert.ok(calls.some((c) => /audio\/speech$/.test(c.url)), "an estimated take is not cached: the next run measures it");
  } finally {
    config.keys.elevenlabs = saved.elevenlabsKey;
    Object.assign(v, { orModels: saved.orModels, cast: saved.cast, hookTakes: saved.hookTakes, alignModel: saved.alignModel });
    global.fetch = saved.fetch;
    config.keys.openrouter = saved.orKey;
  }
});
