// The call receipts (lib/opus): every claude run leaves exactly one, however it ends (an answer, an error,
// an exit with no answer, a time-out, a program that never started, a stop), with the model and effort its
// own arguments carried; a mark reads the runs after it.
// No real Claude: `claude` here is a small node script, as in claude.test.js.
require("./_env");
const test = require("node:test");
const assert = require("node:assert/strict");
const fs = require("node:fs");
const os = require("node:os");
const path = require("node:path");
const childProcess = require("node:child_process");
const { tmp, withSettings } = require("./_fixtures");

// The fake claude: spawn() of this name runs the script below instead (installed before lib/opus loads,
// which takes spawn as it loads). It answers with its usage and cost, or with Claude Code's own error result
// when the prompt says FAIL.
const FAKE_BIN = "fake-claude-for-receipts";
const FAKE = path.join(tmp("fake-claude"), "claude.js");
fs.writeFileSync(FAKE, `let input = "";
process.stdin.setEncoding("utf8");
process.stdin.on("data", (d) => { input += d; });
process.stdin.on("end", () => {
  if (input.includes("FAIL")) return process.stdout.write(JSON.stringify({ type: "result", is_error: true, result: "API Error: overloaded", usage: { input_tokens: 5, output_tokens: 0 }, total_cost_usd: 0.01 }));
  // (a call that opens its images takes more than one turn; NOREAD answers without opening them)
  const turns = input.includes("Read tool") && !input.includes("NOREAD") ? 4 : 1;
  process.stdout.write(JSON.stringify({ type: "result", result: "ok", usage: { input_tokens: 3, cache_read_input_tokens: 70, cache_creation_input_tokens: 20, output_tokens: 4 }, total_cost_usd: 0.25, num_turns: turns }));
});
`);
const realSpawn = childProcess.spawn;
childProcess.spawn = (bin, args, opts) => (bin === FAKE_BIN ? realSpawn(process.execPath, [FAKE, ...args], opts) : realSpawn(bin, args, opts));

const config = require("../config");
config.machine.claudeBin = FAKE_BIN;
const opus = require("../lib/opus");

const node = (code) => [process.execPath, ["-e", code]];
/** One run of the fake claude on `input` at `stage`'s model and effort (opus.stage), given `images` to look at: its answer. */
const call = (input, { stage, model = null, effort = null, images = 0 } = {}) => opus.runClaude(opus.claudeArgs([], { model, effort }), { input, cwd: os.tmpdir(), timeoutMs: 20000, ...(stage ? { stage } : {}), images }).then((r) => r.text);

test("an answer leaves one receipt: its stage, the model and effort its arguments carried, the time, the tokens and the cost", async () => {
  assert.deepEqual(opus.stage("tasks"), { model: "", effort: config.models.tasks.effort, stage: "tasks" });
  const mark = opus.callMark();
  assert.equal(await call("p", opus.stage("tasks")), "ok");
  const calls = opus.callsSince(mark);
  assert.equal(calls.length, 1);
  const [r] = calls;
  assert.deepEqual([r.stage, r.model, r.effort, r.ok, r.error], ["tasks", config.models.model, config.models.tasks.effort, true, ""], "a stage that names no model runs config.models.model");
  assert.deepEqual([r.inputTokens, r.cacheReadTokens, r.cacheWriteTokens, r.outputTokens, r.costUsd], [3, 70, 20, 4, 0.25], "the cache's reads and writes are the real input");
  assert.ok(Number.isInteger(r.ms) && r.ms >= 0, String(r.ms));
  assert.ok(Date.parse(r.at) <= Date.now(), r.at);
  // a stage's own model and effort reach the receipt as they reached the child
  await withSettings({ "models.tasks.model": "claude-test-model", "models.tasks.effort": "medium" }, () => call("p", opus.stage("tasks")));
  // a call that names no stage is a plain "call"
  await call("p");
  assert.deepEqual(opus.callsSince(mark + 1).map((c) => [c.stage, c.model, c.effort]), [["tasks", "claude-test-model", "medium"], ["call", config.models.model, config.models.effort]]);
  // a call given images to look at (a judge) says how many; every other call, none
  const dir = tmp("receipt-images");
  const images = ["still-1.jpg", "still-2.jpg", "ref-sheet16.jpg"].map((f) => path.join(dir, f));
  for (const f of images) fs.writeFileSync(f, "x");
  await call(`Look: call the Read tool on ${images.join(", ")}.`, { ...opus.stage("filmView"), images: images.length });
  assert.deepEqual(opus.callsSince(mark).map((c) => [c.stage, c.images, c.turns]), [["tasks", 0, 1], ["tasks", 0, 1], ["call", 0, 1], ["filmView", 3, 4]]);
});

test("an image call that answers in one turn opened none of its images: the receipt says one turn and the log warns", async () => {
  const { logger } = require("../lib/util/log");
  const warned = [];
  const warn = logger.warn;
  logger.warn = (m) => { warned.push(String(m)); };
  try {
    const dir = tmp("receipt-noread");
    const image = path.join(dir, "sheet.jpg");
    fs.writeFileSync(image, "x");
    const mark = opus.callMark();
    await call(`Look. NOREAD: call the Read tool on ${image}.`, { stage: "concepts", images: 1 });
    await call(`Look: call the Read tool on ${image}.`, { stage: "concepts", images: 1 });
    assert.deepEqual(opus.callsSince(mark).map((c) => c.turns), [1, 4]);
    assert.deepEqual(warned.filter((w) => /answered without opening any/.test(w)), ["Factory: the concepts call was given 1 image(s) to look at and answered without opening any."]);
  } finally {
    logger.warn = warn;
  }
});

test("an error, an exit with no answer, a time-out, a program that never started and a stop each leave one receipt", { timeout: 60000 }, async () => {
  const mark = opus.callMark();
  await assert.rejects(call("FAIL", { stage: "topics" }), /claude -p failed: API Error: overloaded/);
  const [exitBin, exitArgs] = node("process.exit(3)");
  await assert.rejects(opus.runClaude([...exitArgs, "--", "--model", "m-exit", "--effort", "low"], { input: "", cwd: os.tmpdir(), timeoutMs: 20000, bin: exitBin, stage: "lessons" }), /exited 3/);
  const [hangBin, hangArgs] = node("setInterval(() => {}, 1000)");
  await assert.rejects(opus.runClaude([...hangArgs, "--", "--effort", "max"], { input: "", cwd: os.tmpdir(), timeoutMs: 3000, bin: hangBin, stage: "reelAgent" }), /timed out after 3s/);
  const nowhere = path.join(os.tmpdir(), "no-such-claude-binary.exe");
  await assert.rejects(opus.runClaude(["--model", "m-missing"], { input: "", cwd: os.tmpdir(), timeoutMs: 5000, bin: nowhere, stage: "sendJudge" }), (e) => e.code === "OPUS_UNAVAILABLE");
  // a run asked for while its session stops is refused, and still leaves its receipt
  await opus.session(async () => {
    opus.abortSession();
    await assert.rejects(call("p", { stage: "editor" }), (e) => e.code === "ABORTED");
  });
  const calls = opus.callsSince(mark);
  assert.equal(opus.callMark(), mark + 5, "one receipt per run");
  assert.deepEqual(calls.map((c) => [c.stage, c.ok]), [["topics", false], ["lessons", false], ["reelAgent", false], ["sendJudge", false], ["editor", false]]);
  const [failed, exited, timedOut, unstarted, stopped] = calls;
  assert.equal(failed.error, "claude -p failed: API Error: overloaded");
  assert.deepEqual([failed.inputTokens, failed.costUsd], [5, 0.01], "an error result is still billed");
  assert.match(exited.error, /^claude -p exited 3/);
  assert.deepEqual([exited.model, exited.effort], ["m-exit", "low"], "read from the arguments that reached the child");
  assert.equal(timedOut.error, "timeout");
  assert.deepEqual([timedOut.model, timedOut.effort], ["", "max"], "a flag that is absent is empty");
  assert.ok(timedOut.ms >= 2500, `measured from the spawn: ${timedOut.ms} ms`);
  assert.deepEqual([unstarted.error, unstarted.model], ["OPUS_UNAVAILABLE", "m-missing"]);
  assert.deepEqual([stopped.error, stopped.ms, stopped.model], ["ABORTED", 0, config.models.model], "never started: no time");
  for (const c of calls) assert.ok(c.error.length <= 120, c.error);
});

test("a receipt says the prompt's size and when the first and last output, the answer and the exit came: an answer whose process never exits shows as one", { timeout: 30000 }, async () => {
  const mark = opus.callMark();
  await call("a prompt", { stage: "topics" });
  const [quick] = opus.callsSince(mark);
  assert.ok(quick.promptChars > 1, String(quick.promptChars));
  assert.ok(quick.firstOutMs !== null && quick.firstOutMs <= quick.answerMs && quick.answerMs <= quick.ms && quick.exitMs !== null, JSON.stringify(quick));
  // (an answer in hand, then a process that never exits: ended at its time-out with the answer kept)
  const [bin, args] = node('process.stdout.write(JSON.stringify({ type: "result", result: "done" })); setInterval(() => {}, 1000)');
  const after = opus.callMark();
  assert.equal((await opus.runOnce([...args, "--", "--append-system-prompt", "sys"], { input: "x".repeat(500), cwd: os.tmpdir(), timeoutMs: 3000, bin, stage: "reelAgent" })).text, "done");
  const [hung] = opus.callsSince(after);
  assert.equal(hung.promptChars, 503, "stdin's and the system prompt's");
  assert.ok(hung.ok && hung.answerMs < 2500 && hung.ms >= 2500, JSON.stringify(hung));
  for (let i = 0; i < 50 && hung.exitMs === null; i++) await new Promise((r) => setTimeout(r, 100));
  assert.ok(hung.exitMs >= hung.ms - 50, `the exit came only with the kill: ${JSON.stringify(hung)}`);
});

test("a session killed at its time box before its result event is priced from its own messages' usage, each message once", { timeout: 30000 }, async () => {
  const say = (id, model, usage) => JSON.stringify({ type: "assistant", message: { id, model, usage } });
  const lines = [
    say("m1", "claude-opus-5-5", { input_tokens: 10, output_tokens: 5, cache_read_input_tokens: 0, cache_creation_input_tokens: 0 }),
    // (one message streamed as two events: its last usage counts, once)
    say("m2", "claude-opus-5-5", { input_tokens: 0, output_tokens: 1, cache_read_input_tokens: 1000000, cache_creation_input_tokens: 0 }),
    say("m2", "claude-opus-5-5", { input_tokens: 0, output_tokens: 100000, cache_read_input_tokens: 1000000, cache_creation_input_tokens: 1000000, cache_creation: { ephemeral_1h_input_tokens: 500000 } }),
    say("m3", "some-unlisted-model", { input_tokens: 7, output_tokens: 0 }),
  ];
  const [bin, args] = node(`process.stdout.write(${JSON.stringify(`${lines.join("\n")}\n`)}); setInterval(() => {}, 1000)`);
  const mark = opus.callMark();
  const logFile = path.join(os.tmpdir(), "agent.build.kits.exit.log");
  await assert.rejects(opus.runOnce(args, { input: "", cwd: os.tmpdir(), timeoutMs: 3000, bin, stream: true, stage: "reelAgent", logFile }), /timed out/);
  const [r] = opus.callsSince(mark);
  assert.equal(r.log, "agent.build.kits.exit.log", "the turn's log names it on the receipt: its minutes are measured run over run");
  assert.deepEqual([r.inputTokens, r.outputTokens, r.cacheReadTokens, r.cacheWriteTokens, r.turns, r.costEstimated], [17, 100005, 1000000, 1000000, 3, true]);
  // m1 10 in + 5 out; m2 1M read at 0.20, 100K out at 20, 500K 5-minute writes at 5 and 500K 1-hour writes at 8; m3 nothing
  assert.equal(r.costUsd, Math.round(((10 * 4 + 5 * 20) / 1e6 + 0.2 + 2 + 2.5 + 4) * 1e6) / 1e6);
});

test("a mark taken before two calls returns exactly those two", async () => {
  await call("p", { stage: "topics" });
  const mark = opus.callMark();
  await call("p", { stage: "concepts" });
  await assert.rejects(call("FAIL", { stage: "treatment" }));
  assert.deepEqual(opus.callsSince(mark).map((c) => c.stage), ["concepts", "treatment"]);
});

test("the receipts keep the newest 2,000; a mark counts every run, so it stays valid after the oldest go", async () => {
  const before = opus.callMark();
  await opus.session(async () => {
    opus.abortSession(); // every run below is refused at once, and leaves its receipt
    for (let i = 0; i < 2001; i++) await opus.runClaude(["--model", `m${i}`], { input: "", cwd: os.tmpdir(), timeoutMs: 1000, stage: "cap" }).catch(() => {});
  });
  assert.equal(opus.callMark(), before + 2001, "every run counts");
  const since = opus.callsSince(before);
  assert.equal(since.length, 2000, "the oldest went");
  assert.deepEqual([since[0].model, since.at(-1).model], ["m1", "m2000"]);
  assert.deepEqual(opus.callsSince(opus.callMark() - 2).map((c) => c.model), ["m1999", "m2000"]);
  assert.deepEqual(opus.callsSince(opus.callMark()), []);
});

test("a resumed session's result says the whole session's cost so far: each receipt and the key's spend take only the difference", { timeout: 30000 }, async () => {
  const { STATE_DIR } = require("../lib/util/paths");
  const spendFile = path.join(STATE_DIR, "api-spend.json");
  fs.rmSync(spendFile, { force: true });
  const result = (total, turns) => JSON.stringify({ type: "result", result: "ok", session_id: "s-resumed", total_cost_usd: total, num_turns: turns, usage: { input_tokens: 1, output_tokens: 1 } });
  // (a treatment chain: a session, then two patch turns resumed on it, each result its running total)
  const mark = opus.callMark();
  for (const [total, resume] of [[3.16, false], [4.16, true], [4.8, true]]) {
    const [bin, args] = node(`process.stdout.write(${JSON.stringify(result(total, 1))})`);
    await opus.runOnce([...args, "--", ...(resume ? ["--resume", "s-resumed"] : [])], { input: "", cwd: os.tmpdir(), timeoutMs: 10000, bin, stage: "treatment", key: "sk-test" });
  }
  const calls = opus.callsSince(mark);
  assert.deepEqual(calls.map((c) => [c.session, c.resumed, c.costUsd]), [["s-resumed", false, 3.16], ["s-resumed", true, 1], ["s-resumed", true, 0.64]]);
  assert.equal(Math.round(calls.reduce((a, c) => a + c.costUsd, 0) * 100) / 100, 4.8, "the receipts sum to what the session really cost");
  assert.equal(JSON.parse(fs.readFileSync(spendFile, "utf8")).usd, 4.8, "the key's daily spend counts each dollar once");
  fs.rmSync(spendFile, { force: true });
});

test("a restart in the middle of a resumed key session charges only what its result adds, not the whole total again (#481)", { timeout: 30000 }, async () => {
  const { STATE_DIR } = require("../lib/util/paths");
  const spendFile = path.join(STATE_DIR, "api-spend.json");
  fs.rmSync(spendFile, { force: true });
  const result = (total) => JSON.stringify({ type: "result", result: "ok", session_id: "s-restart", total_cost_usd: total, num_turns: 1, usage: { input_tokens: 1, output_tokens: 1 } });
  const run = async (o, total, resume) => {
    const [bin, args] = node(`process.stdout.write(${JSON.stringify(result(total))})`);
    await o.runOnce([...args, "--", ...(resume ? ["--resume", "s-restart"] : [])], { input: "", cwd: os.tmpdir(), timeoutMs: 10000, bin, stage: "treatment", key: "sk-test" });
  };
  await run(opus, 3, false);
  // (a restart: a new process has no in-memory totals, only what api-spend.json kept)
  const file = require.resolve("../lib/opus");
  const saved = require.cache[file];
  delete require.cache[file];
  try {
    const restarted = require("../lib/opus");
    await run(restarted, 4, true);
  } finally { require.cache[file] = saved; }
  assert.equal(JSON.parse(fs.readFileSync(spendFile, "utf8")).usd, 4, "the key's daily spend counts the session's $4 once");
  fs.rmSync(spendFile, { force: true });
});

test("a streamed session's receipt says the files its tools wrote, the most context a turn held and when it compacted", { timeout: 30000 }, async () => {
  const cwd = tmp("receipt-did");
  const use = (id, usage, content) => JSON.stringify({ type: "assistant", message: { id, model: "claude-opus-5-5", usage, content } });
  const lines = [
    JSON.stringify({ type: "system", subtype: "init", session_id: "s-did" }),
    use("m1", { input_tokens: 5, cache_read_input_tokens: 1000, cache_creation_input_tokens: 200 }, [{ type: "tool_use", name: "Write", input: { file_path: path.join(cwd, "out", "treatment.md") } }]),
    use("m2", { input_tokens: 5, cache_read_input_tokens: 250000, cache_creation_input_tokens: 9000 }, [{ type: "tool_use", name: "Read", input: { file_path: path.join(cwd, "a.md") } }, { type: "tool_use", name: "Edit", input: { file_path: "src/scene.ts" } }]),
    // (a tool's output that only mentions a compaction is none)
    JSON.stringify({ type: "user", message: { content: [{ type: "tool_result", content: '"subtype":"compact_boundary"' }] } }),
    JSON.stringify({ type: "system", subtype: "compact_boundary", compact_metadata: { pre_tokens: 268392, post_tokens: 9323 } }),
    use("m3", { input_tokens: 5, cache_read_input_tokens: 9000, cache_creation_input_tokens: 100 }, [{ type: "tool_use", name: "Write", input: { file_path: path.join(os.tmpdir(), "elsewhere.txt") } }]),
    JSON.stringify({ type: "result", result: "DONE", session_id: "s-did", total_cost_usd: 1.5, num_turns: 3 }),
  ];
  const [bin, args] = node(`process.stdout.write(${JSON.stringify(`${lines.join("\n")}\n`)})`);
  const mark = opus.callMark();
  await opus.runOnce(args, { input: "", cwd, timeoutMs: 10000, bin, stream: true, stage: "reelAgent" });
  const [r] = opus.callsSince(mark);
  assert.deepEqual(r.writes, ["out/treatment.md", "src/scene.ts", path.join(os.tmpdir(), "elsewhere.txt").split("\\").join("/")]);
  assert.deepEqual([r.session, r.resumed, r.contextMax, r.compactions, r.compactAt], ["s-did", false, 259005, 1, 2]);
  assert.equal(r.act, "", "outside a run a call has no step");
});

