// How the factory runs Claude Code and its other long children (lib/opus, lib/util/proc): the
// reply parsing, time-outs that kill the whole process tree, a stop, and the environment a child gets. No real Claude: `claude` here is a small node script that reports
// the arguments, the prompt and the environment it was started with.
require("./_env");
const test = require("node:test");
const assert = require("node:assert/strict");
const fs = require("node:fs");
const os = require("node:os");
const path = require("node:path");
const childProcess = require("node:child_process");
const { tmp, waitFor, alive } = require("./_fixtures");

// The fake claude: spawn() of this name runs the script below instead (installed before lib/opus loads,
// which takes spawn as it loads).
const FAKE_BIN = "fake-claude-for-tests";
const FAKE = path.join(tmp("fake-claude"), "claude.js");
fs.writeFileSync(FAKE, `let input = "";
process.stdin.setEncoding("utf8");
process.stdin.on("data", (d) => { input += d; });
process.stdin.on("end", () => {
  const report = { argv: process.argv.slice(2), input, env: process.env, cwd: process.cwd() };
  process.stdout.write(JSON.stringify({ type: "result", result: JSON.stringify(report), usage: { input_tokens: 3, output_tokens: 4 }, total_cost_usd: 0.25, session_id: "fake-session" }));
});
`);
const realSpawn = childProcess.spawn;
// (how many times the fake was started)
let fakeRuns = 0;
childProcess.spawn = (bin, args, opts) => (bin === FAKE_BIN ? (fakeRuns++, realSpawn(process.execPath, [FAKE, ...args], opts)) : realSpawn(bin, args, opts));

const config = require("../config");
config.machine.claudeBin = FAKE_BIN;
const opus = require("../lib/opus");
const { runTree, childEnv } = require("../lib/util/proc");

const node = (code) => [process.execPath, ["-e", code]];
/** Node code that starts a grandchild, writes both pids to `file` and then waits forever. */
const treeCode = (file, before = "") => `${before}
const g = require("child_process").spawn(process.execPath, ["-e", "setInterval(() => {}, 1000)"], { stdio: "inherit" });
require("fs").writeFileSync(${JSON.stringify(file)}, JSON.stringify([process.pid, g.pid]));
setInterval(() => {}, 1000);`;
const pidsOf = (file) => JSON.parse(fs.readFileSync(file, "utf8"));
const allDead = (pids) => waitFor(() => pids.every((p) => !alive(p)), 15000);
const after = (name, value) => (argv) => argv[argv.indexOf(name) + 1] === value;

/** Runs fn with these environment variables set, then puts the environment back. */
async function withEnv(vars, fn) {
  const saved = { ...process.env };
  Object.assign(process.env, vars);
  try { return await fn(); } finally {
    for (const k of Object.keys(process.env)) if (!(k in saved)) delete process.env[k];
    Object.assign(process.env, saved);
  }
}

test("under test, a claude named by its full path is refused like a bare `claude`: a step a test forgot to stub never starts the real one", async () => {
  const saved = config.machine.claudeBin;
  try {
    // (SETUP.md: machine.claudeBin takes claude's full path where it is not on PATH)
    for (const bin of ["C:/Users/me/AppData/Roaming/npm/claude.cmd", "C:\\Program Files\\Claude\\claude.exe", '"C:\\tools\\Claude.EXE"', "/usr/local/bin/claude", " Claude "]) {
      config.machine.claudeBin = bin;
      const e = await opus.runClaude(["--version"], { input: "", cwd: os.tmpdir(), timeoutMs: 5000 }).catch((x) => x);
      assert.equal(e.code, "OPUS_UNAVAILABLE", bin);
      assert.match(e.message, /a test reached the real Claude Code/, bin);
    }
  } finally {
    config.machine.claudeBin = saved;
  }
  assert.equal(JSON.parse((await opus.runClaude(opus.claudeArgs([]), { input: "p", cwd: os.tmpdir(), timeoutMs: 20000 })).text).argv[0], "-p", "a fake of another name still runs");
});

test("on the plan only: a Claude run never gets an API key or a secret; a nested-session marker is dropped; the output cap has a floor", async () => {
  await withEnv({ ANTHROPIC_API_KEY: "sk-ant-test", OPENROUTER_API_KEY: "or-test", GITHUB_PAT: "ghp-test", CLAUDECODE: "1", CLAUDE_CODE_ENTRYPOINT: "cli", CLAUDE_CODE_MAX_OUTPUT_TOKENS: "8000" }, async () => {
    const { env } = JSON.parse((await opus.runClaude(opus.claudeArgs([]), { input: "p", cwd: os.tmpdir(), timeoutMs: 20000 })).text);
    for (const k of ["ANTHROPIC_API_KEY", "OPENROUTER_API_KEY", "GITHUB_PAT", "CLAUDECODE", "CLAUDE_CODE_ENTRYPOINT"]) assert.equal(env[k], undefined, k);
    assert.equal(env.CLAUDE_CODE_MAX_OUTPUT_TOKENS, String(config.models.maxOutputTokens), "a lower cap from the parent shell is raised to config.models.maxOutputTokens");
    assert.equal(env.CLAUDE_CODE_DISABLE_BACKGROUND_TASKS, "1", "subagents and shells in the foreground: a headless session's end never kills its builders");
    assert.ok(env.PATH || env.Path);
  });
});

test("claude -p: a long non-stream reply is parsed whole, a stream reply keeps only what it needs; an early exit rejects", async () => {
  const big = "x".repeat(30000);
  const [bin, args] = node(`process.stdout.write(JSON.stringify({ type: "result", result: ${JSON.stringify(big)}, usage: { input_tokens: 1, output_tokens: 2 } }))`);
  const r = await opus.runClaude(args, { input: "", cwd: os.tmpdir(), timeoutMs: 20000, bin });
  assert.equal(r.text.length, 30000, "the result, not the last 20k chars of the JSON envelope");
  const [bin2, args2] = node(`for (let i = 0; i < 50; i++) console.log(JSON.stringify({ type: "assistant", pad: "y".repeat(2000) })); console.log(JSON.stringify({ type: "result", result: "DONE" }))`);
  assert.equal((await opus.runClaude([...args2, "--", "--output-format", "json"], { input: "", cwd: os.tmpdir(), timeoutMs: 20000, stream: true, bin: bin2 })).text, "DONE");
  // newer Claude Code versions put other keys before "type" in the result event
  const [bin3, args3] = node(`console.log(JSON.stringify({ type: "assistant", pad: "z".repeat(5000) })); console.log(JSON.stringify({ duration_api_ms: 1, type: "result", subtype: "success", result: "DONE", total_cost_usd: 2.5 }))`);
  const r3 = await opus.runClaude([...args3, "--", "--output-format", "json"], { input: "", cwd: os.tmpdir(), timeoutMs: 20000, stream: true, bin: bin3 });
  assert.equal(r3.text, "DONE");
  assert.equal(r3.raw.total_cost_usd, 2.5);
  // an error result and a refusal for load carry their status: a 429 is infrastructure, never the story's fault
  const [bin4, args4] = node(`process.stdout.write(JSON.stringify({ type: "result", is_error: true, result: "API Error: overloaded", api_error_status: 429 }))`);
  const e4 = await opus.runClaude(args4, { input: "", cwd: os.tmpdir(), timeoutMs: 20000, bin: bin4 }).catch((e) => e);
  assert.match(e4.message, /claude -p failed: API Error: overloaded/);
  assert.equal(e4.apiErrorStatus, 429);
  assert.ok(opus.isInfraFailure(e4));
  // an exit before the prompt is read rejects instead of crashing the process
  const [bin5, args5] = node("process.exit(3)");
  await assert.rejects(opus.runClaude(args5, { input: "z".repeat(5 * 1024 * 1024), cwd: os.tmpdir(), timeoutMs: 20000, bin: bin5 }), /exited 3/);
  // a claude that cannot be started is OPUS_UNAVAILABLE (infrastructure)
  const missing = await opus.runClaude([], { input: "", cwd: os.tmpdir(), timeoutMs: 5000, bin: path.join(os.tmpdir(), "no-such-claude-binary.exe") }).catch((e) => e);
  assert.equal(missing.code, "OPUS_UNAVAILABLE");
  assert.ok(opus.isInfraFailure(missing));
});

test("claude -p time-out: no answer rejects, and the whole process tree is killed", { timeout: 60000 }, async () => {
  const file = path.join(tmp("tree"), "pids.json");
  const [bin, args] = node(treeCode(file));
  await assert.rejects(opus.runClaude(args, { input: "", cwd: os.tmpdir(), timeoutMs: 5000, bin }), /timed out after 5s/);
  assert.ok(await allDead(pidsOf(file)), "the claude process and what it started are gone");
});

test("claude -p time-out with the answer in hand: the answer, not a time-out (a session or a text call that hangs after its result)", { timeout: 60000 }, async () => {
  const file = path.join(tmp("tree"), "pids.json");
  const [bin, args] = node(treeCode(file, `console.log(JSON.stringify({ type: "result", result: "DONE", usage: { input_tokens: 1, output_tokens: 1 } }));`));
  const r = await opus.runClaude([...args, "--", "--output-format", "json"], { input: "", cwd: os.tmpdir(), timeoutMs: 5000, stream: true, bin });
  assert.equal(r.text, "DONE");
  assert.ok(await allDead(pidsOf(file)), "the hung session is killed, with its children");
  // (a text call, its one JSON envelope written whole: the bench's params calls that "timed out" after their answer)
  const file2 = path.join(tmp("tree"), "pids.json");
  const [bin2, args2] = node(treeCode(file2, `process.stdout.write(JSON.stringify({ type: "result", result: "WHOLE", usage: { input_tokens: 1, output_tokens: 1 } }));`));
  const r2 = await opus.runClaude(args2, { input: "", cwd: os.tmpdir(), timeoutMs: 5000, bin: bin2 });
  assert.equal(r2.text, "WHOLE");
  assert.ok(await allDead(pidsOf(file2)));
});

test("claude -p with background agents: a turn that ends while they run, or a session woken again after its result, is never cut at the grace", { timeout: 90000 }, async () => {
  const ev = (o) => `console.log(${JSON.stringify(JSON.stringify(o))});`;
  // (the director ends its turn with two builders running; they finish, the session wakes and works past the grace, then ends)
  const [bin, args] = node(`${ev({ type: "result", result: "WAITING" })}${ev({ type: "system", subtype: "background_tasks_changed", tasks: [{ task_id: "a" }, { task_id: "b" }] })}
setTimeout(() => { ${ev({ type: "system", subtype: "background_tasks_changed", tasks: [] })} }, 1000);
setTimeout(() => { ${ev({ type: "system", subtype: "init" })}${ev({ type: "assistant", message: { content: [] } })} }, 2000);
setTimeout(() => { ${ev({ type: "result", result: "FINAL" })} process.exit(0); }, 34000);`);
  const r = await opus.runClaude([...args, "--", "--output-format", "json"], { input: "", cwd: os.tmpdir(), timeoutMs: 50000, stream: true, bin });
  assert.equal(r.text, "FINAL", "the last turn's answer, the builders' work never killed");
});

test("a stop kills the running claude processes and refuses new runs until it is reset", { timeout: 60000 }, async () => {
  const file = path.join(tmp("tree"), "pids.json");
  const [bin, args] = node(treeCode(file));
  try {
    const run = opus.runClaude(args, { input: "", cwd: os.tmpdir(), timeoutMs: 60000, bin }).catch((e) => e);
    assert.ok(await waitFor(() => fs.existsSync(file) && fs.statSync(file).size > 0, 10000), "the run started");
    opus.abortAll();
    const e = await run;
    assert.equal(e.code, "ABORTED");
    assert.ok(await allDead(pidsOf(file)));
    const again = await opus.runClaude(args, { input: "", cwd: os.tmpdir(), timeoutMs: 60000, bin }).catch((x) => x);
    assert.equal(again.code, "ABORTED", "no new run while stopped");
    assert.ok(opus.isInfraFailure(again), "a stop is never the story's fault");
  } finally {
    opus.resetAbort();
  }
});

test("runTree: the exit code and output of a long command; on its time-out the whole tree is killed; it never rejects", { timeout: 60000 }, async () => {
  assert.deepEqual(await runTree(process.execPath, ["-e", "process.stdout.write('hi'); process.exit(3)"], { cwd: os.tmpdir(), timeoutMs: 20000 }), { status: 3, out: "hi" });
  const file = path.join(tmp("tree"), "pids.json");
  const r = await runTree(process.execPath, ["-e", treeCode(file)], { cwd: os.tmpdir(), timeoutMs: 5000 });
  assert.notEqual(r.status, 0, "a time-out is a failure (the killed child's code, or -1)");
  assert.match(r.out, /\(timed out after 5 s\)/);
  assert.ok(await allDead(pidsOf(file)), "a render's Vite, Chrome and ffmpeg die with it");
  const missing = await runTree(path.join(os.tmpdir(), "no-such-renderer.exe"), [], { cwd: os.tmpdir(), timeoutMs: 5000 });
  assert.equal(missing.status, -1);
  // its children get the allow-listed environment, never a secret
  await withEnv({ SOME_SERVICE_TOKEN: "t0ken-value" }, async () => {
    const env = await runTree(process.execPath, ["-e", "process.stdout.write(String(process.env.SOME_SERVICE_TOKEN))"], { cwd: os.tmpdir(), timeoutMs: 20000, env: { FACTORY_ENGINE_WORKERS: "2" } });
    assert.equal(env.out, "undefined");
  });
  assert.equal(childEnv({ FACTORY_ENGINE_WORKERS: "2" }).FACTORY_ENGINE_WORKERS, "2");
});

test("resolveBin: on Windows the claude .cmd shim resolves to the exe it launches; absolute, quoted and extensionless paths too", () => {
  const dir = tmp("bin");
  fs.mkdirSync(path.join(dir, "node_modules/@anthropic-ai/claude-code/bin"), { recursive: true });
  const exe = path.join(dir, "node_modules/@anthropic-ai/claude-code/bin/claude.exe");
  fs.writeFileSync(exe, "");
  fs.writeFileSync(path.join(dir, "claude.cmd"), `@ECHO off\r\n"%dp0%\\node_modules\\@anthropic-ai\\claude-code\\bin\\claude.exe"   %*\r\n`);
  assert.equal(path.resolve(opus.resolveBin("claude", { platform: "win32", pathEnv: dir })), path.resolve(exe));
  assert.equal(opus.resolveBin("claude", { platform: "linux", pathEnv: dir }), "claude", "other platforms are untouched");
  assert.equal(opus.resolveBin("claude", { platform: "win32", pathEnv: "", home: dir }), "claude");
  assert.equal(opus.resolveBin("C:\\x\\claude.exe", { platform: "win32", pathEnv: dir }), "C:\\x\\claude.exe");
  // Claude Code's own installer: ~/.local/bin/claude.exe, found when that folder is off PATH
  const home = tmp("home");
  fs.mkdirSync(path.join(home, ".local", "bin"), { recursive: true });
  fs.writeFileSync(path.join(home, ".local", "bin", "claude.exe"), "");
  assert.equal(opus.resolveBin("claude", { platform: "win32", pathEnv: "", home }), path.join(home, ".local", "bin", "claude.exe"));
  const dir2 = tmp("bin2");
  const exe2 = path.join(dir2, "claude.exe");
  fs.writeFileSync(exe2, "");
  assert.equal(opus.resolveBin(path.join(dir2, "claude"), { platform: "win32", pathEnv: "" }), exe2, "absolute without extension");
  assert.equal(opus.resolveBin(`"${exe2}"`, { platform: "win32", pathEnv: "" }), exe2, "quoted");
  assert.equal(opus.resolveBin("claude", { platform: "win32", pathEnv: `"${dir2}"` }), exe2, "quoted PATH entry");
});

test("failures that say nothing about the story are infrastructure; a tampered workspace never is", () => {
  const fsError = (code) => Object.assign(new Error(`${code}: no space left on device, write`), { code });
  for (const e of [{ code: "ABORTED" }, { code: "VOICE_FAILED" }, { code: "NO_BROWSER" }, { code: "PLAN_LIMIT" }, { code: "ENGINE_MISSING" }, { message: "claude -p failed", apiErrorStatus: 429 }, fsError("ENOSPC"), fsError("EBUSY")]) assert.ok(opus.isInfraFailure(e), JSON.stringify(e.message || e.code));
  for (const e of [new Error("Storyboard failed the gates twice"), new Error("These numbers are not in the article: 429"), { code: "VOICE_SCRIPT_FAILED", message: "moderation" }]) assert.ok(!opus.isInfraFailure(e), e.message);
  // a story's failure that quotes a limit is still the story's: only Claude Code's own output says plan limit
  for (const m of ["Agent gave up: the scene about API quota could not be drawn", "Storyboard for rate-limit-429-too-many failed the gates 3 times", "Claude usage limit reached; resets at 5pm", "ENOSPC: no space left on device"]) assert.ok(!opus.isInfraFailure(new Error(m)), m);
  assert.ok(!opus.isInfraFailure({ code: "WORKSPACE_TAMPERED", message: "usage limit reached", apiErrorStatus: 429 }), "whatever it carries");
});

test("claude -p: a plan limit is read from Claude Code's own error output, never from the agent's words", async (t) => {
  // (a limit no wait can outlast fails at once: the wait itself is the next test's)
  const saved = { ...opus.LIMIT_WAIT };
  opus.LIMIT_WAIT.maxMs = 0;
  t.after(() => Object.assign(opus.LIMIT_WAIT, saved));
  const run = (code, opts = {}) => {
    const [bin, args] = node(code);
    const more = opts.args ? ["--", ...opts.args] : [];
    return opus.runClaude(opts.stream ? [...args, "--", "--output-format", "json"] : [...args, ...more], { input: "", cwd: os.tmpdir(), timeoutMs: 20000, bin, ...opts }).catch((e) => e);
  };
  const limited = [
    await run(`process.stdout.write(JSON.stringify({ type: "result", is_error: true, result: "Claude AI usage limit reached|1760000000" }))`),
    await run(`process.stderr.write("You've hit your limit · resets 3pm"); process.exit(1)`),
    await run(`console.log(JSON.stringify({ type: "result", is_error: true, result: "5-hour limit reached ∙ resets 3pm" }))`, { stream: true }),
  ];
  for (const e of limited) {
    assert.equal(e.code, "PLAN_LIMIT", e.message);
    assert.ok(opus.isInfraFailure(e));
  }
  // signed out: Claude is unavailable, never the work's failure
  const signedOut = await run(`process.stdout.write(JSON.stringify({ type: "result", is_error: true, result: "Not logged in · Please run /login" }))`);
  assert.equal(signedOut.code, "OPUS_UNAVAILABLE", signedOut.message);
  assert.ok(opus.isInfraFailure(signedOut));
  // a model the plan lacks: its own class, failed at once (never waited on or asked again) with the fix, no story's attempt
  const noModel = await run(`process.stdout.write(JSON.stringify({ type: "result", is_error: true, result: "There's an issue with the selected model (claude-opus-5-5). It may not exist or you may not have access to it. Run --model to pick a different model." }))`, { args: ["--model", "claude-opus-5-5"] });
  assert.equal(noModel.code, "MODEL_ACCESS", noModel.message);
  assert.match(noModel.message, /^your Claude plan cannot use the model "claude-opus-5-5": set one it has in config\.js/);
  assert.ok(opus.isInfraFailure(noModel));
  const notFound = await run(`process.stderr.write('API Error: 404 {"type":"error","error":{"type":"not_found_error","message":"model: claude-x"}}'); process.exit(1)`);
  assert.equal(notFound.code, "MODEL_ACCESS", notFound.message);
  // (the model's own refusal words only: a failure that merely names the model is not a model the plan lacks)
  for (const said of ["The model claude-x is not available on your plan", "the requested model is not supported for tool use"]) assert.match(said, opus.MODEL_ACCESS, said);
  for (const said of ["Prompt is too long for the model's context, not supported", "rate limited: model overloaded, not available right now"]) assert.doesNotMatch(said, opus.MODEL_ACCESS, said);
  const story = [
    // the agent's transcript and its answer talk about quotas; Claude Code itself reported nothing
    await run(`console.log(JSON.stringify({ type: "assistant", text: "the rate limit and quota scene" })); process.exit(1)`, { stream: true }),
    await run(`console.log(JSON.stringify({ type: "result", result: "FAILED: the quota chart (429 too many) would not render" })); process.exit(2)`, { stream: true }),
  ];
  for (const e of story) {
    assert.ok(e instanceof Error && e.code === undefined, e.message);
    assert.ok(!opus.isInfraFailure(e), e.message);
  }
});

test("claude -p: a plan limit is waited out and the run goes on: a session resumed, a text call asked again, the wait on no clock", { timeout: 60000 }, async (t) => {
  const saved = { ...opus.LIMIT_WAIT };
  // (the session's reset is a minute ahead and the wait ends 59 s before it, so the reset time is read however late a
  // loaded machine hands the error over; a poll of 10 min would outlast the test, so a pass proves the reset was read)
  Object.assign(opus.LIMIT_WAIT, { pollMs: 10 * 60 * 1000, marginMs: -59000 });
  t.after(() => Object.assign(opus.LIMIT_WAIT, saved));
  // (when each wait starts: the warning is logged as the call begins to wait)
  const { logger } = require("../lib/util/log");
  const waitsFrom = [];
  const warn = logger.warn;
  logger.warn = (m) => { if (/waiting until/.test(m)) waitsFrom.push(Date.now()); return warn.call(logger, m); };
  t.after(() => { logger.warn = warn; });
  const dir = tmp("plan-limit");
  // a claude that hits the limit on its first run, and answers with its arguments and prompt on the next
  const script = (stream, name = String(stream)) => {
    const count = JSON.stringify(path.join(dir, `runs-${name}`));
    return node(`const fs = require("fs"); const n = fs.existsSync(${count}) ? +fs.readFileSync(${count}, "utf8") : 0; fs.writeFileSync(${count}, String(n + 1));
let input = ""; process.stdin.on("data", (d) => { input += d; }); process.stdin.on("end", () => {
  if (n === 0) {
    ${stream ? `console.log(JSON.stringify({ type: "system", subtype: "init", session_id: "s1" }));
    const resetsAt = Math.ceil(Date.now() / 1000) + 60; fs.writeFileSync(${count} + ".reset", String(resetsAt * 1000));
    console.log(JSON.stringify({ type: "rate_limit_event", rate_limit_info: { status: "rejected", resetsAt }, session_id: "s1" }));` : ""}
    console.log(JSON.stringify({ type: "result", is_error: true, result: "You've hit your session limit · resets 3pm", session_id: "s1" }));
  } else console.log(JSON.stringify({ type: "result", result: JSON.stringify({ argv: process.argv.slice(1), input, at: Date.now() }) }));
});`);
  };
  const before = opus.limitWaitedMs();
  const [bin, args] = script(true);
  const [clock0, wall0] = [opus.clock(), Date.now()];
  const logFile = path.join(dir, "session.log");
  const session = JSON.parse((await opus.runClaude([...args, "--", "--no-session-persistence", "--output-format", "json"], { input: "build it", cwd: os.tmpdir(), timeoutMs: 120000, stream: true, bin, stage: "reelAgent", logFile })).text);
  assert.ok(session.argv.includes("--resume") && session.argv[session.argv.indexOf("--resume") + 1] === "s1", "the session is resumed");
  assert.ok(session.input.startsWith(opus.RESUME_PROMPT) && /you have 1 minute left, and the run is now stopped at \d\d:\d\d UTC\.$/.test(session.input), `told its time box past the wait: ${session.input}`);
  assert.ok(fs.readFileSync(logFile, "utf8").includes('"session_id":"s1"'), "the resumed run's transcript follows the stopped one's in the same log");
  assert.ok(!session.argv.includes("--no-session-persistence"), "an agent's session is kept, so it can be resumed");
  const until = +fs.readFileSync(path.join(dir, "runs-true.reset"), "utf8") + opus.LIMIT_WAIT.marginMs;
  assert.ok(session.at >= until, "it ran again only once the reset time the session read had come");
  // (the wait lasts from when it began to that time: none when a loaded machine handed the error over later)
  const owed = Math.max(0, until - waitsFrom[0]);
  assert.ok(opus.limitWaitedMs() - before >= owed, `it waited for the reset time the session read (${owed} ms)`);
  // (measured against the wall: the two claude runs themselves take seconds on a loaded machine)
  assert.ok(Date.now() - wall0 - (opus.clock() - clock0) >= owed, "the wait is on no budget clock");
  // a text call with no reset time is asked again, the same prompt, after pollMs
  opus.LIMIT_WAIT.pollMs = 200;
  const [bin2, args2] = script(false);
  const asked = JSON.parse((await opus.runClaude([...args2, "--"], { input: "rank these", cwd: os.tmpdir(), timeoutMs: 120000, bin: bin2 })).text);
  assert.equal(asked.input, "rank these");
  assert.ok(!asked.argv.includes("--resume"));
  // two calls waiting at once (the comparison's two) put their wait on the clock once
  const [binA, argsA] = script(false, "a");
  const [binB, argsB] = script(false, "b");
  opus.LIMIT_WAIT.pollMs = 2000;
  const twoFrom = opus.limitWaitedMs();
  const t0 = Date.now();
  await Promise.all([opus.runClaude([...argsA, "--"], { input: "a", cwd: os.tmpdir(), timeoutMs: 120000, bin: binA }), opus.runClaude([...argsB, "--"], { input: "b", cwd: os.tmpdir(), timeoutMs: 120000, bin: binB })]);
  const counted = opus.limitWaitedMs() - twoFrom;
  assert.ok(counted >= 2000 && counted <= Date.now() - t0, `the time while any call waited, once (${counted} ms)`);
  // a stop ends the wait
  fs.rmSync(path.join(dir, "runs-false"));
  opus.LIMIT_WAIT.pollMs = 20000;
  const waits = waitsFrom.length;
  const waiting = opus.runClaude([...args2, "--"], { input: "x", cwd: os.tmpdir(), timeoutMs: 120000, bin: bin2 }).catch((e) => e);
  // (stopped once it is waiting, however long the refused run takes to come back)
  await waitFor(() => waitsFrom.length > waits, 30000);
  opus.abortAll();
  try { assert.equal((await waiting).code, "ABORTED"); } finally { opus.resetAbort(); }
});

test("a stop says why on every call it refuses: the owner's Stop never reads as the factory shutting down", () => {
  try {
    opus.abortAll("you stopped this reel in the studio");
    assert.equal(opus.abortedError().message, "you stopped this reel in the studio");
    assert.equal(opus.abortedError().code, "ABORTED");
    opus.abortAll();
    assert.equal(opus.abortedError().message, "you stopped this reel in the studio", "a later stop with no reason keeps the first one's");
  } finally { opus.resetAbort(); }
  opus.abortAll();
  try { assert.equal(opus.abortedError().message, "the factory is shutting down"); } finally { opus.resetAbort(); }
});

test("claude -p: a network that is down is waited for, never the story's failure", { timeout: 60000 }, async (t) => {
  const saved = { ...opus.LIMIT_WAIT };
  Object.assign(opus.LIMIT_WAIT, { offlinePollMs: 200, offlineMaxMs: 0 });
  t.after(() => Object.assign(opus.LIMIT_WAIT, saved));
  const dir = tmp("offline");
  const count = JSON.stringify(path.join(dir, "runs"));
  // a claude that cannot reach the API on its first run, and answers on the next
  const [bin, args] = node(`const fs = require("fs"); const n = fs.existsSync(${count}) ? +fs.readFileSync(${count}, "utf8") : 0; fs.writeFileSync(${count}, String(n + 1));
console.log(JSON.stringify(n === 0 ? { type: "result", is_error: true, result: "API Error: Can't reach the API server — check your internet or DNS (ENOTFOUND)" } : { type: "result", result: "ok" }));`);
  const down = await opus.runClaude([...args, "--"], { input: "", cwd: os.tmpdir(), timeoutMs: 20000, bin }).catch((e) => e);
  assert.equal(down.code, "OFFLINE", down.message);
  assert.ok(opus.isInfraFailure(down), "it uses up none of the story's attempts");
  fs.rmSync(path.join(dir, "runs"));
  opus.LIMIT_WAIT.offlineMaxMs = 60000;
  assert.equal((await opus.runClaude([...args, "--"], { input: "", cwd: os.tmpdir(), timeoutMs: 120000, bin })).text, "ok", "asked again once the wait is over");
});

test("a plan-limit wait shows on the run's open step with the time it lasts to, alerts the phone once, and is closed when the call goes on", { timeout: 60000 }, async (t) => {
  const events = require("../lib/events");
  const alerts = require("../lib/alerts");
  const saved = { limit: { ...opus.LIMIT_WAIT }, send: alerts.send };
  const sent = [];
  alerts.send = async (text) => { sent.push(text); return 0; };
  Object.assign(opus.LIMIT_WAIT, { pollMs: 200, marginMs: 0 });
  t.after(() => { Object.assign(opus.LIMIT_WAIT, saved.limit); alerts.send = saved.send; });
  const count = JSON.stringify(path.join(tmp("limit-event"), "runs"));
  const [bin, args] = node(`const fs = require("fs"); const n = fs.existsSync(${count}) ? +fs.readFileSync(${count}, "utf8") : 0; fs.writeFileSync(${count}, String(n + 1));
console.log(JSON.stringify(n < 2 ? { type: "result", is_error: true, result: "You've hit your session limit · resets 3pm" } : { type: "result", result: "ok" }));`);
  const run = events.begin({ who: "test" });
  try {
    events.start("treatment");
    assert.equal((await opus.runClaude([...args, "--"], { input: "", cwd: os.tmpdir(), timeoutMs: 120000, bin })).text, "ok");
  } finally {
    events.end();
  }
  const lines = fs.readFileSync(path.join(events.RUN_DIR, `${run}.jsonl`), "utf8").trim().split("\n").map((l) => JSON.parse(l)).filter((l) => l.kind === "wait");
  assert.equal(lines.length, 2, "one wait however many polls, then its end");
  assert.equal(lines[0].step, "treatment");
  assert.match(lines[0].why, /^waiting for the plan limit until \d\d?:\d\d/);
  assert.ok(Date.parse(lines[0].until) > Date.parse(lines[0].t));
  assert.equal(lines[1].over, true);
  assert.equal(sent.length, 1);
  assert.match(sent[0], /waiting for the plan limit until \d\d?:\d\d[^;]*; it goes on by itself/);
});

test("parseJson takes the first JSON object of a reply, fences and prose around it", () => {
  const { parseJson } = require("../lib/util/json");
  assert.deepEqual(parseJson('Sure!\n```json\n{"a": "b}", "c": [1]}\n```\nDone'), { a: "b}", c: [1] });
  assert.throws(() => parseJson("no json here"), /no JSON object/);
  assert.throws(() => parseJson('{"a": 1'), /unterminated/);
});

test("a file a session is handed but may not read stops the run: before the call when the prompt hands it outside its folders, after its one send-back when the log shows its Read refused again", async () => {
  const { STATE_DIR } = require("../lib/util/paths");
  const board = path.join(STATE_DIR, "kit-boards", "board-1-denied.jpg");
  fs.mkdirSync(path.dirname(board), { recursive: true });
  fs.writeFileSync(board, "jpg");
  const ws = tmp("denied-ws");
  const prompt = `READ FIRST: ${board}, material/material.jpg.`;
  try {
    // handed outside the workspace and every --add-dir: stopped before the session is started (the binary does not exist)
    const never = path.join(os.tmpdir(), "no-such-claude-binary.exe");
    const e = await opus.runClaude(["--tools", "Read", "Bash", "--add-dir", ws], { input: prompt, cwd: ws, timeoutMs: 5000, bin: never, stage: "story" }).catch((x) => x);
    assert.equal(e?.code, "ABORTED");
    assert.match(e.message, /^STOPPED: the story session was handed files outside its folders: .*board-1-denied\.jpg/);
    opus.resetAbort();
    assert.deepEqual(opus.unreachable(["--tools", "Read", "--add-dir", ws, path.dirname(board)], { input: prompt, cwd: ws }), [], "an --add-dir of its folder makes it reachable");
    assert.deepEqual(opus.unreachable(["--tools", ""], { input: prompt, cwd: ws }), [], "a session with no Read is handed nothing to open");
    assert.deepEqual(opus.unreachable(["--tools", "Read"], { input: `THE VAULT: node vaultTool.js --log ${board} search "x"`, cwd: ws }), [], "a command flag's value is the tool's to write, never handed (run 5's vault --log)");
    // the session ran, and its log shows the handed board's Read refused for lying outside its folders, asked again (a text
    // call: keepSession false) and refused again: stopped, never a pass
    const denial = (f) => JSON.stringify({ type: "system", subtype: "permission_denied", tool_name: "Read", tool_use_id: "t1", decision_reason_type: "workingDir", decision_reason: "Path is outside allowed working directories", message: `Claude requested permissions to read from ${f}, but you haven't granted it yet.` });
    const [bin, args] = node(`console.log(${JSON.stringify(denial(board))}); console.log(JSON.stringify({ type: "result", result: "STORY" }))`);
    const logFile = path.join(ws, "agent.story.log");
    const reach = ["--", "--tools", "Read", "--add-dir", path.dirname(board)];
    const d = await opus.runClaude([...args, ...reach], { input: prompt, cwd: ws, timeoutMs: 20000, stream: true, keepSession: false, logFile, bin, stage: "story" }).catch((x) => x);
    assert.equal(d?.code, "ABORTED");
    assert.match(d.message, /^STOPPED: the story session was refused files it was told to read, again after it was sent back: .*board-1-denied\.jpg/);
    assert.deepEqual(opus.deniedReads(logFile), [board]);
    opus.resetAbort();
    // a path it was never handed (its own wrong guess) is warned, the run goes on; so is a folder that only starts a handed file's path
    const [bin2, args2] = node(`console.log(${JSON.stringify(denial(path.join(ws, "..", "elsewhere.png")))}); console.log(JSON.stringify({ type: "result", result: "STORY" }))`);
    assert.equal((await opus.runClaude([...args2, ...reach], { input: prompt, cwd: ws, timeoutMs: 20000, stream: true, keepSession: false, logFile, bin: bin2, stage: "story" })).text, "STORY");
    const [bin3, args3] = node(`console.log(${JSON.stringify(denial(path.dirname(board)))}); console.log(JSON.stringify({ type: "result", result: "STORY" }))`);
    assert.equal((await opus.runClaude([...args3, ...reach], { input: prompt, cwd: ws, timeoutMs: 20000, stream: true, keepSession: false, logFile, bin: bin3, stage: "story" })).text, "STORY");
  } finally { opus.resetAbort(); }
});

test("a session refused a file it was handed is sent back once with a note naming it (resumed), other sessions untouched; refused again, the run stops", async () => {
  const events = require("../lib/events");
  const { STATE_DIR } = require("../lib/util/paths");
  const board = path.join(STATE_DIR, "kit-boards", "board-2-denied.jpg");
  fs.mkdirSync(path.dirname(board), { recursive: true });
  fs.writeFileSync(board, "jpg");
  const ws = tmp("sent-back-ws");
  const prompt = `READ FIRST: ${board}.`;
  const denial = JSON.stringify({ type: "system", subtype: "permission_denied", tool_name: "Read", tool_use_id: "t1", decision_reason_type: "workingDir", message: `Claude requested permissions to read from ${board}, but you haven't granted it yet.` });
  // (a fake session: each run counted and what it was given kept; the first `deny` runs have their Read refused)
  const fake = (dir, deny) => node(`const fs = require("fs"), path = require("path");
const n = fs.readdirSync(${JSON.stringify(dir)}).length;
let input = "";
process.stdin.on("data", (d) => { input += d; }).on("end", () => {
  fs.writeFileSync(path.join(${JSON.stringify(dir)}, "run" + n + ".json"), JSON.stringify({ argv: process.argv, input }));
  if (n < ${deny}) console.log(${JSON.stringify(denial)});
  console.log(JSON.stringify({ type: "result", result: "STORY " + n, session_id: "s1" }));
});`);
  const reach = ["--", "--tools", "Read", "--add-dir", path.dirname(board)];
  const runs = (dir) => fs.readdirSync(dir).sort().map((f) => JSON.parse(fs.readFileSync(path.join(dir, f), "utf8")));
  const dir = tmp("sent-back-job");
  events.job(dir);
  try {
    events.start("story");
    // (refused once, sent back resumed with the note, opened on the redo: the redo's reply stands, the run goes on)
    const once = tmp("sent-back-once");
    const [bin, args] = fake(once, 1);
    const r = await opus.runClaude([...args, ...reach], { input: prompt, cwd: ws, timeoutMs: 20000, stream: true, logFile: path.join(ws, "agent.story.log"), bin, stage: "story" });
    assert.equal(r.text, "STORY 1");
    assert.equal(opus.isAborted(), false, "no stop: every other session runs on");
    const [first, back] = runs(once);
    assert.equal(first.input, prompt);
    assert.ok(back.argv.includes("--resume") && back.argv.includes("s1"), "the same session, resumed");
    assert.match(back.input, /^YOUR READ OF FILES YOU WERE HANDED WAS REFUSED[^]*board-2-denied\.jpg[^]*the one send-back: refused again, the run STOPS/);
    const notes = fs.readFileSync(path.join(dir, "events.jsonl"), "utf8").split("\n").filter(Boolean).map(JSON.parse).filter((l) => l.kind === "note" && Number.isInteger(l.attempt));
    assert.deepEqual(notes.map((l) => [l.attempt, l.problems.length]), [[1, 1], [2, 0]], "the refusal and the redo that fixed it, for the run's report");
    // (refused again after the send-back, its own turn's log read: the run stops, after two runs, never a third)
    const twice = tmp("sent-back-twice");
    const [bin2, args2] = fake(twice, 99);
    const e = await opus.runClaude([...args2, ...reach], { input: prompt, cwd: ws, timeoutMs: 20000, stream: true, logFile: path.join(ws, "agent.story2.log"), bin: bin2, stage: "story" }).catch((x) => x);
    assert.equal(e?.code, "ABORTED");
    assert.match(e.message, /^STOPPED: the story session was refused files it was told to read, again after it was sent back: .*board-2-denied\.jpg/);
    assert.equal(runs(twice).length, 2);
  } finally { events.job(null); opus.resetAbort(); }
});

test("deniedReads: the refused paths of a log read a line at a time from the byte a turn began at, a line longer than a chunk and in two-byte letters whole; no log lines, the result's own list", () => {
  const denial = (f) => JSON.stringify({ type: "system", subtype: "permission_denied", tool_name: "Read", decision_reason_type: "workingDir", message: `Claude requested permissions to read from ${f}, but you haven't granted it yet.` });
  const first = `${denial("/a/before.png")}\n${JSON.stringify({ type: "user", text: "é".repeat(700000) })}\n`;
  const logFile = path.join(tmp("denied-reads"), "agent.log");
  fs.writeFileSync(logFile, `${first}${denial("/a/after.png")}\n${denial("/a/last.png")}`);
  assert.deepEqual(opus.deniedReads(logFile), ["/a/before.png", "/a/after.png", "/a/last.png"]);
  assert.deepEqual(opus.deniedReads(logFile, null, Buffer.byteLength(first)), ["/a/after.png", "/a/last.png"], "only what this turn wrote");
  const list = { permission_denials: [{ tool_name: "Read", tool_input: { file_path: "/b/own.png" } }] };
  assert.deepEqual(opus.deniedReads(logFile, list, fs.statSync(logFile).size), ["/b/own.png"], "nothing of this turn in the log: the result's list");
  assert.deepEqual(opus.deniedReads(path.join(path.dirname(logFile), "none.log"), list), ["/b/own.png"]);
});
