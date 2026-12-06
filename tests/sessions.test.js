// Several agent sessions at once (parallel builders): its own failure ends it alone while a run stop ends them all, their
// trees too; calls on the API key share what is left of its cap; renders past the machine's slots wait for one. No real Claude and no real render: node processes stand in for them.
require("./_env");
const test = require("node:test");
const assert = require("node:assert/strict");
const fs = require("node:fs");
const path = require("node:path");
const { spawn } = require("node:child_process");
const { tmp } = require("./_fixtures");
const opus = require("../lib/opus");
const disk = require("../lib/util/disk");
const { STATE_DIR } = require("../lib/util/paths");

const DEAD = 4194311; // (no process has it: not a multiple of 4 on Windows, past pid_max on Linux)
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
async function waitFor(fn, ms = 15000) {
  for (const end = Date.now() + ms; Date.now() < end; await sleep(100)) if (fn()) return true;
  return fn();
}
// A process that runs until killed, its command line carrying `marks` (render.ts, vite and a workspace, as the real ones do).
const procs = [];
const hang = (...marks) => { const c = spawn(process.execPath, ["-e", "setInterval(() => {}, 1e6)", ...marks], { stdio: "ignore", windowsHide: true }); procs.push(c.pid); return c; };
test.after(() => { for (const pid of procs) try { process.kill(pid, "SIGKILL"); } catch { /* gone */ } });

test("a session's own failure ends it alone; a run stop ends every session and the processes under them", { timeout: 120000 }, async () => {
  const dir = tmp("scopes");
  // a stand-in for claude: it starts a child of its own (a render's Chrome) and runs until killed
  const tree = (pidFile) => ["-e", "const c = require('child_process').spawn(process.execPath, ['-e', 'setInterval(() => {}, 1e6)'], { stdio: 'ignore' }); require('fs').writeFileSync(process.argv[1], String(c.pid)); setInterval(() => {}, 1e6);", pidFile];
  const call = (pidFile) => opus.runOnce(tree(pidFile), { input: "", cwd: dir, timeoutMs: 120000, bin: process.execPath });
  const grandchild = (f) => Number(fs.readFileSync(f, "utf8"));
  const [fa, fb] = [path.join(dir, "a"), path.join(dir, "b")];
  const b = opus.session(() => call(fb));
  const a = opus.session(async () => {
    const run = call(fa);
    assert.ok(await waitFor(() => fs.existsSync(fa)));
    opus.abortSession("STOPPED: the builder of beat 2 skipped its kit board");
    return run;
  });
  const ea = await a.catch((e) => e);
  assert.equal(ea?.code, "ABORTED");
  assert.match(ea.message, /beat 2 skipped/, "it says why");
  assert.ok(await waitFor(() => !disk.alive(grandchild(fa))), "the failed session's tree is gone");
  assert.ok(await waitFor(() => fs.existsSync(fb)));
  assert.ok(disk.alive(grandchild(fb)), "its sibling runs on");
  assert.equal(opus.isAborted(), false, "the run is not stopped");
  // (the same for the factory's own session stops: a refused read)
  const handed = path.join(STATE_DIR, "kit-boards-test.png");
  fs.writeFileSync(handed, "png");
  await assert.rejects(opus.session(() => opus.runClaude(["--tools", "Read"], { input: `Open ${handed}`, cwd: dir, timeoutMs: 1000, bin: process.execPath })), (e) => e.code === "ABORTED" && e.denied?.length === 1);
  assert.ok(disk.alive(grandchild(fb)) && !opus.isAborted(), "still running, the run still on");
  // the owner's Stop: every session ends, with what is under it
  try {
    opus.abortAll("you stopped this reel in the studio");
    const eb = await b.catch((e) => e);
    assert.equal(eb?.code, "ABORTED");
    assert.ok(await waitFor(() => !disk.alive(grandchild(fb))), "the sibling's tree is gone");
  } finally {
    opus.resetAbort();
  }
});

test("calls on the API key share what is left of the day's cap: together they never hold more; a hold goes back when its call ends, and with its process", () => {
  const file = path.join(tmp("reserve"), "api-reserve.json");
  const spend = path.join(STATE_DIR, "api-spend.json");
  const day = new Date().toLocaleDateString("en-CA");
  fs.writeFileSync(spend, JSON.stringify({ day, usd: 2 }));
  try {
    // ($10 a day, $2 spent: $8 left)
    const a = opus.reserveKey(10, { session: true, file });
    const b = opus.reserveKey(10, { session: true, file });
    assert.deepEqual([a.usd, b.usd], [2, 2], "a session holds a quarter of what is left");
    const c = opus.reserveKey(10, { file });
    assert.equal(c.usd, 4, "a text call, all that is free");
    assert.equal(opus.reserveKey(10, { file }), null, "nothing is free: the next waits");
    assert.ok(a.usd + b.usd + c.usd <= 8);
    opus.releaseKey(b, { file });
    assert.equal(opus.reserveKey(10, { file }).usd, 2, "a call that ended gives its share back");
    // (a hold of a process that died is dropped)
    fs.writeFileSync(file, JSON.stringify({ day, holds: [{ id: "x", pid: DEAD, usd: 8 }] }));
    assert.equal(opus.reserveKey(10, { file }).usd, 8);
    // (alone, the last cents round up as they always did: a call is never started on the key with nothing)
    fs.writeFileSync(file, JSON.stringify({ day, holds: [] }));
    fs.writeFileSync(spend, JSON.stringify({ day, usd: 9.995 }));
    assert.equal(opus.reserveKey(10, { file }).usd, 0.01);
  } finally {
    fs.rmSync(spend, { force: true });
  }
});

test("renders past the machine's slots wait and go on when one frees, a crashed one's slot freed by its pid; past the wait, a plain note", { timeout: 60000 }, async () => {
  const dir = tmp("slots");
  const [a, b] = [hang(), hang()];
  assert.ok(disk.takeSlot({ dir, pid: a.pid, slots: 2 }).held && disk.takeSlot({ dir, pid: b.pid, slots: 2 }).held);
  const said = [];
  let got = null;
  const waiting = disk.renderSlot({ dir, slots: 2, pollMs: 50, timeoutMs: 30000, say: (m) => said.push(m) }).then((r) => (got = r));
  await sleep(400);
  assert.equal(got, null, "a third render waits");
  assert.deepEqual(said, ["waiting for a render slot: 2 render(s) run on this machine now"], "and says so once");
  a.kill("SIGKILL");
  const r = await waiting;
  assert.equal(r.ok, true, "a slot freed by a render that died is taken");
  assert.equal(disk.takeSlot({ dir, slots: 2 }).held, true, "a render holds one slot, however often it asks");
  r.release();
  assert.equal(disk.takeSlot({ dir, slots: 4, room: () => 1e9 }).held, false, "beside a running render, one more needs the memory for it");
  const late = await disk.renderSlot({ dir, slots: 1, pollMs: 20, timeoutMs: 150 });
  assert.equal(late.ok, false);
  assert.match(late.note, /^nothing was rendered: this machine's 1 render slot\(s\) stayed taken .* render again once one ends$/);
  assert.ok(disk.slotCount(16) === 4 && disk.slotCount(2) === 1);
});
