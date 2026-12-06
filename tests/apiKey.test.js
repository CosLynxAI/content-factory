// The API-key mode (lib/opus.js auth): which calls get ANTHROPIC_API_KEY, the plan limit carried on the key up to the
// day's cap, a refused or missing key that falls back to the plan, and the plan limit read only from Claude Code's real
// words. No real Claude: `claude` is a node one-liner that says whether it was given the key.
require("./_env");
const test = require("node:test");
const assert = require("node:assert/strict");
const fs = require("node:fs");
const os = require("node:os");
const path = require("node:path");
const { setConfig } = require("./_env");
const opus = require("../lib/opus");
const checkpoints = require("../lib/checkpoints");
const { logger } = require("../lib/util/log");
const { STATE_DIR } = require("../lib/util/paths");

const KEY = "sk-ant-api03-test-key-0123456789";
// On the plan (no key in its environment) it says `planSays`; on the key it answers with the key it got, at $0.40 a call,
// or stops at its --max-budget-usd when that is less, as Claude Code does.
const fake = (planSays = "") => [process.execPath, ["-e", `process.stdin.resume(); process.stdin.on("end", () => {
  const k = process.env.ANTHROPIC_API_KEY || "";
  const b = process.argv.indexOf("--max-budget-usd");
  if (k && b > 0 && Number(process.argv[b + 1]) < 0.4) { console.log(JSON.stringify({ type: "result", subtype: "error_max_budget_usd", is_error: true, total_cost_usd: Number(process.argv[b + 1]) })); return; }
  ${planSays ? `if (!k) { console.log(JSON.stringify({ type: "result", is_error: true, result: ${JSON.stringify(planSays)} })); return; }` : ""}
  // (a key Anthropic refuses)
  if (k === "sk-ant-refused-000000") { console.log(JSON.stringify({ type: "result", is_error: true, result: "Invalid API key · Fix external API key" })); return; }
  console.log(JSON.stringify({ type: "result", result: k ? "on the key" : "on the plan", total_cost_usd: k ? 0.4 : 0 }));
});`, "--"]];
const call = (bin, args, opts = {}) => opus.runClaude([...args], { input: "x", cwd: os.tmpdir(), timeoutMs: 20000, bin, ...opts }).then((r) => r.text, (e) => e);
const SPEND = path.join(STATE_DIR, "api-spend.json");

function setup(t, { claude, keyUsdDay, key }) {
  const undo = setConfig({ "keys.anthropic": key });
  assert.equal(checkpoints.change({ claude, keyUsdDay }), "");
  fs.rmSync(SPEND, { force: true });
  const said = [];
  const warn = logger.warn;
  logger.warn = (m) => { said.push(String(m)); };
  const wait = { ...opus.LIMIT_WAIT };
  opus.LIMIT_WAIT.maxMs = 0;
  t.after(() => { undo(); logger.warn = warn; Object.assign(opus.LIMIT_WAIT, wait); checkpoints.change({ claude: "plan", keyUsdDay: 0 }); });
  return said;
}

test("the plan limit: only Claude Code's own limit words, never a reply or an error that mentions a limit", () => {
  const real = [
    "Claude AI usage limit reached|1760000000",
    "Claude usage limit reached. Your limit will reset at 5pm (Europe/London).",
    "You've hit your limit · resets 3pm",
    "You've hit your session limit · resets 3pm",
    "You’ve hit your weekly limit · resets Oct 27, 9am",
    "5-hour limit reached ∙ resets 3pm",
    "Weekly limit reached ∙ resets Mon 9am",
    'API Error: 429 {"type":"error","error":{"type":"rate_limit_error","message":"Number of request tokens has exceeded your per-minute rate limit"}}',
  ];
  for (const m of real) assert.match(m, opus.PLAN_LIMIT, m);
  const near = [
    "the rate limit and quota scene",
    "FAILED: the quota chart (429 too many) would not render",
    "HTTP 429 Too Many Requests from upload.wikimedia.org",
    "status: 429",
    "retry limit reached after 3 tries",
    "the counter resets 3 times a day",
    "context limit reached, compacting",
    "usage limit of the OpenRouter key",
    "API Error: overloaded",
    "Prompt is too long",
  ];
  for (const m of near) assert.doesNotMatch(m, opus.PLAN_LIMIT, m);
});

test("on the plan (the default) no call gets the key, even with one in .env", async (t) => {
  setup(t, { claude: "plan", keyUsdDay: 0, key: KEY });
  const [bin, args] = fake();
  assert.equal(await call(bin, args), "on the plan");
  assert.deepEqual(opus.auth(), { mode: "plan", key: KEY, capUsd: 0, spentUsd: 0 });
});

test("on the API key every call gets it, its cost is counted, and the receipt says so", async (t) => {
  setup(t, { claude: "apiKey", keyUsdDay: 0, key: KEY });
  const [bin, args] = fake();
  const mark = opus.callMark();
  assert.equal(await call(bin, args), "on the key");
  assert.equal(await call(bin, args), "on the key");
  assert.deepEqual(opus.callsSince(mark).map((c) => c.auth), ["apiKey", "apiKey"]);
  assert.equal(opus.auth().spentUsd, 0.8);
  assert.ok(!fs.readFileSync(SPEND, "utf8").includes(KEY), "the spend file never holds the key");
});

test("on the API key with none in .env: one warning, and the calls run on the plan", async (t) => {
  const said = setup(t, { claude: "apiKey", keyUsdDay: 0, key: "" });
  const [bin, args] = fake();
  assert.equal(await call(bin, args), "on the plan");
  assert.equal(await call(bin, args), "on the plan");
  assert.equal(said.filter((m) => /ANTHROPIC_API_KEY is not set/.test(m)).length, 1);
});

test("a plan limit with no daily cap waits as before: the key is never used", async (t) => {
  setup(t, { claude: "plan", keyUsdDay: 0, key: KEY });
  const [bin, args] = fake("You've hit your limit · resets 3pm");
  const e = await call(bin, args);
  assert.equal(e.code, "PLAN_LIMIT");
  assert.equal(opus.auth().spentUsd, 0);
});

test("a plan limit with a key and a cap goes on on the key, with one log line, and stops at the cap, mid-call; then it waits for the plan", async (t) => {
  const said = setup(t, { claude: "plan", keyUsdDay: 1, key: KEY });
  const [bin, args] = fake("You've hit your limit · resets 3pm");
  assert.equal(await call(bin, args), "on the key", "the limited call is asked again on the key");
  assert.equal(await call(bin, args), "on the key", "the next call goes straight to the key");
  assert.equal(said.filter((m) => /goes on with your Anthropic API key/.test(m)).length, 1, said.join("\n"));
  assert.ok(!said.some((m) => m.includes(KEY)), "no log line holds the key");
  // ($0.80 spent: the next call is given the $0.20 left, stops there, and goes on on the plan, which is limited and waited for)
  let mark = opus.callMark();
  let e = await call(bin, args);
  assert.equal(e.code, "PLAN_LIMIT");
  assert.deepEqual(opus.callsSince(mark).map((c) => c.auth), ["apiKey", "plan"]);
  assert.equal(opus.auth().spentUsd, 1, "never past the cap");
  mark = opus.callMark();
  e = await call(bin, args);
  assert.equal(e.code, "PLAN_LIMIT");
  assert.deepEqual(opus.callsSince(mark).map((c) => c.auth), ["plan"], "past the cap, only the plan is asked");
});

test("two calls on the key at once never hold more than what is left of the cap: the second waits for the first's share", async (t) => {
  setup(t, { claude: "plan", keyUsdDay: 1, key: KEY });
  opus.LIMIT_WAIT.keyPollMs = 50;
  // (on the key it answers, after a moment, with the --max-budget-usd it was given)
  const args = ["-e", `process.stdin.resume(); process.stdin.on("end", () => {
    if (!process.env.ANTHROPIC_API_KEY) { console.log(JSON.stringify({ type: "result", is_error: true, result: "You've hit your limit · resets 3pm" })); return; }
    setTimeout(() => console.log(JSON.stringify({ type: "result", result: process.argv[process.argv.indexOf("--max-budget-usd") + 1], total_cost_usd: 0.4 })), 300);
  });`, "--"];
  const got = await Promise.all([call(process.execPath, args), call(process.execPath, args)]);
  assert.deepEqual(got.sort(), ["0.6", "1"], "the first holds the $1 left; the second, what is left once it ends");
  assert.equal(opus.auth().spentUsd, 0.8);
});

test("only Claude Code's own error text refuses the key: an agent's failed answer that mentions an invalid API key does not", async (t) => {
  const said = setup(t, { claude: "apiKey", keyUsdDay: 0, key: KEY });
  const bin = process.execPath;
  const args = ["-e", `process.stdin.resume(); process.stdin.on("end", () => { console.log(JSON.stringify({ type: "result", result: "the scene explains an invalid API key" })); process.exit(3); });`, "--"];
  const e = await call(bin, args);
  assert.ok(e instanceof Error && !e.keyRefused, String(e));
  assert.equal(said.filter((m) => /refused the API key/.test(m)).length, 0);
});

test("a key Anthropic refuses: one warning, the same call again on the plan, and the plan from then on (never a stop)", async (t) => {
  const said = setup(t, { claude: "apiKey", keyUsdDay: 0, key: "sk-ant-refused-000000" });
  const [bin, args] = fake();
  const mark = opus.callMark();
  assert.equal(await call(bin, args), "on the plan");
  assert.equal(await call(bin, args), "on the plan");
  assert.deepEqual(opus.callsSince(mark).map((c) => c.auth), ["apiKey", "plan", "plan"]);
  assert.equal(said.filter((m) => /refused the API key/.test(m)).length, 1);
});

test("the debug report's scrub takes the key out", () => {
  const { scrub, scrubList } = require("../lib/debugReport");
  const out = scrub(`claude -p failed with ${KEY}`, scrubList({ env: { ANTHROPIC_API_KEY: KEY } }));
  assert.ok(!out.includes(KEY), out);
});

test("the studio's setting: plan or apiKey, and a cap of 0 to 10000 USD; anything else is refused", (t) => {
  t.after(() => checkpoints.change({ claude: "plan", keyUsdDay: 0 }));
  assert.match(checkpoints.change({ claude: "key" }), /claude is one of plan, apiKey/);
  assert.match(checkpoints.change({ keyUsdDay: -1 }), /keyUsdDay is a number/);
  assert.match(checkpoints.change({ keyUsdDay: "5" }), /keyUsdDay is a number/);
  assert.equal(checkpoints.change({ claude: "apiKey", keyUsdDay: 5 }), "");
  assert.deepEqual([checkpoints.settings().claude, checkpoints.settings().keyUsdDay], ["apiKey", 5]);
});

test("the doctor says which mode is on and checks the key with Anthropic (a free call), never showing it; a missing or refused key only warns", async () => {
  const doctor = require("../lib/doctor");
  const asked = [];
  const answer = (status) => async (url, o) => { asked.push([url, o.headers["x-api-key"]]); return { ok: status === 200, status }; };
  const plan = await doctor.checkClaudeAuth({ a: { mode: "plan", key: KEY, capUsd: 0, spentUsd: 0 }, fetchFn: answer(200) });
  assert.equal(plan.level, "PASS");
  assert.match(plan.detail, /on your Claude plan/);
  assert.equal(asked.length, 0, "on the plan with no cap the key is not used, so not asked about");
  const ok = await doctor.checkClaudeAuth({ a: { mode: "apiKey", key: KEY, capUsd: 0, spentUsd: 0 }, fetchFn: answer(200) });
  assert.equal(ok.level, "PASS");
  assert.deepEqual(asked, [["https://api.anthropic.com/v1/models?limit=1", KEY]]);
  const refused = await doctor.checkClaudeAuth({ a: { mode: "plan", key: KEY, capUsd: 3, spentUsd: 1.5 }, fetchFn: answer(401) });
  assert.equal(refused.level, "WARN");
  assert.match(refused.detail, /up to \$3 a day \(\$1\.50 spent today\), but Anthropic refuses the key \(HTTP 401\): the calls run on the plan/);
  const missing = await doctor.checkClaudeAuth({ a: { mode: "apiKey", key: "", capUsd: 0, spentUsd: 0 }, fetchFn: answer(200) });
  assert.equal(missing.level, "WARN");
  assert.match(missing.detail, /ANTHROPIC_API_KEY is not set/);
  const down = await doctor.checkClaudeAuth({ a: { mode: "apiKey", key: KEY, capUsd: 0, spentUsd: 0 }, fetchFn: async () => { throw new Error("ENOTFOUND"); } });
  assert.equal(down.level, "WARN");
  for (const r of [plan, ok, refused, missing, down]) assert.ok(!JSON.stringify(r).includes(KEY), "the key is never shown");
});

test("setup's question: Enter keeps the plan; a key goes into .env, never echoed, and the studio is set to it", async () => {
  const { offerAuth } = require("../lib/setup");
  const file = path.join(fs.mkdtempSync(path.join(os.tmpdir(), "auth-env-")), ".env");
  fs.writeFileSync(file, "OPENROUTER_API_KEY=x\n");
  const io = (...answers) => ({ asked: [], question(q, o) { this.asked.push([q, o]); return Promise.resolve(answers.shift() ?? ""); } });
  const saved = [];
  const save = (c) => { saved.push(c); return ""; };
  const cfg = { keys: { anthropic: "" } }, env = {};
  assert.equal(await offerAuth(io(""), cfg, { save, file, env }), "plan");
  const asking = io("key", KEY);
  assert.equal(await offerAuth(asking, cfg, { save, file, env }), "apiKey");
  assert.deepEqual([cfg.keys.anthropic, env.ANTHROPIC_API_KEY], [KEY, KEY], "this setup's own calls run on the key at once");
  assert.deepEqual(asking.asked[1][1], { secret: true }, "the key is typed unseen");
  assert.match(fs.readFileSync(file, "utf8"), new RegExp(`^ANTHROPIC_API_KEY=${KEY}$`, "m"));
  assert.match(fs.readFileSync(file, "utf8"), /^OPENROUTER_API_KEY=x$/m, "the other keys are kept");
  assert.equal(await offerAuth(io("key", ""), { keys: { anthropic: "" } }, { save, file, env: {} }), "plan", "no key: the plan");
  assert.deepEqual(saved, ["plan", "apiKey", "plan"]);
});
