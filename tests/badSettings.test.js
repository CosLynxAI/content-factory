require("./_env"); // isolated even when run on its own
// Every bad setting a buyer can make, handled with no crash and no stack trace: channel.json missing, empty, not JSON,
// the wrong kind of JSON, a wrong value in any field, unknown keys, over-long values, a broken audience, accent, persona,
// research or topic source, a file that cannot be read; config.js with a wrong value, a deleted section or an edit that
// does not load; .env with no keys; no state folder. For each: the doctor names the file and the field with its fix, a
// command stops with readable lines and exit 1, the studio still serves its pages and reports it on the Machine page,
// and its save refuses bad input and writes nothing.
const test = require("node:test");
const assert = require("node:assert/strict");
const fs = require("node:fs");
const path = require("node:path");
const { spawnSync } = require("node:child_process");
const { tmp, ROOT } = require("./_fixtures");
const config = require("../config");
const channelFile = require("../lib/channelFile");
const doctor = require("../lib/doctor");
const { createStudio } = require("../lib/studio/server");

// config.js as it ships (section 1 the empty template), loaded again apart from the tests' own channel
const TEMPLATE = (() => {
  const k = require.resolve("../config");
  const keep = require.cache[k];
  delete require.cache[k];
  try { return structuredClone(require("../config")); } finally { require.cache[k] = keep; }
})();
const FIXTURE = JSON.parse(fs.readFileSync(path.join(__dirname, "fixtures", "channel.json"), "utf8"));
/** The tests' good channel with these parts of it replaced (each part's keys whole). */
const good = ({ channel = {}, topics = {} } = {}) => ({ channel: { ...FIXTURE.channel, ...channel }, topics: { ...FIXTURE.topics, ...topics } });
const fileWith = (text) => { const f = path.join(tmp("bad-channel"), "channel.json"); fs.writeFileSync(f, text); return f; };

/** Runs fn with config.js's own channel and sources and `file` laid over them, as a fresh copy would load it. */
async function withChannel(file, fn) {
  const keep = { channel: config.channel, topics: config.topics, note: Object.getOwnPropertyDescriptor(config, "channelFile") };
  config.channel = structuredClone(TEMPLATE.channel);
  config.topics = structuredClone(TEMPLATE.topics);
  channelFile.apply(config, file);
  try { return await fn(); } finally {
    config.channel = keep.channel;
    config.topics = keep.topics;
    Object.defineProperty(config, "channelFile", keep.note);
  }
}

const unreadable = () => { const f = path.join(tmp("bad-channel"), "channel.json"); fs.mkdirSync(f); return f; };
// [case, the file (a path maker, or its text, or its data), the paths the doctor must name]
const CASES = [
  ["empty", () => fileWith(""), ["channel.json"]],
  ["blank lines only", () => fileWith("\n  \n"), ["channel.json"]],
  ["not JSON", () => fileWith('{ "channel": { name: "x" '), ["channel.json"]],
  ["a JSON list", () => fileWith("[1, 2]"), ["channel.json"]],
  ["a JSON string", () => fileWith('"my channel"'), ["channel.json"]],
  ["null", () => fileWith("null"), ["channel.json"]],
  ["a part that is no object", () => fileWith('{"channel": "x"}'), ["channel.json"]],
  ["a part it does not take", () => fileWith('{"channel": {}, "budgets": {}}'), ["channel.json"]],
  ["a file that cannot be read", unreadable, ["channel.json"]],
  ["a wrong type in every field", good({ channel: { topic: 5, name: [], brand: 7, form: 3, stories: 4, product: "x", audiences: "x", frame: "1:1", subject: "x", brief: 9, persona: "x", site: 3, offer: [] } }),
    ["topic", "name", "brand", "form", "stories", "product", "audiences", "frame", "subject", "brief", "persona", "site", "offer"].map((k) => `channel.${k}`)],
  ["over-long values", good({ channel: { name: "n".repeat(61), topic: "t".repeat(201), brief: "b".repeat(4001), subject: { ...FIXTURE.channel.subject, scope: "s".repeat(1001), commonWords: Array.from({ length: 501 }, (_, i) => `w${i}`) } } }),
    ["channel.name", "channel.topic", "channel.brief", "channel.subject.scope", "channel.subject.commonWords"]],
  ["no audience", good({ channel: { audiences: [] } }), ["channel.audiences"]],
  ["audiences that are not objects", good({ channel: { audiences: [null, 5, "x"] } }), ["channel.audiences[0]", "channel.audiences[1]", "channel.audiences[2]"]],
  ["shares that are not numbers above 0", good({ channel: { audiences: FIXTURE.channel.audiences.map((a, i) => ({ ...a, share: [-1, "half", 0][i % 3] })) } }), ["channel.audiences[0].share", "channel.audiences[1].share"]],
  ["shares that do not add up to 1", good({ channel: { audiences: FIXTURE.channel.audiences.map((a) => ({ ...a, share: 0.9 })) } }), ["channel.audiences"]],
  ["a brand colour that is no colour", good({ channel: { brand: { palette: [{ hex: "lime", role: "accent" }] } } }), ["channel.brand"]],
  ["a brand face that is markup", good({ channel: { brand: { faces: { text: { family: "<script>\"x", file: "brand/fonts/x.ttf" } } } } }), ["channel.brand"]],
  ["a brand file that leaves brand/", good({ channel: { brand: { logo: { full: "brand/../../secret.png" } } } }), ["channel.brand"]],
  ["a persona of the wrong shape", good({ channel: { persona: { stances: "x", purpose: 5, mood: "calm" } } }), ["channel.persona"]],
  ["a persona that is a list", good({ channel: { persona: ["calm"] } }), ["channel.persona"]],
  ["topic sources that are malformed", good({ topics: { subreddits: "x", feeds: ["http://plain.example/feed"] } }),
    ["topics.subreddits", "topics.feeds"]],
  ["a subject of the wrong shape", good({ channel: { subject: { ...FIXTURE.channel.subject, classes: "x", commonWords: "x", viewerWorld: "x" } } }),
    ["channel.subject.classes", "channel.subject.commonWords", "channel.subject.viewerWorld"]],
];

test("channel.json, every bad file: the doctor names the file and the field with the fix, a command stops on readable lines, the studio serves its pages, and its save writes nothing", { timeout: 120000 }, async () => {
  const studio = createStudio({ token: "t0ken", spawnRun: () => { throw new Error("no run here"); }, doctor: async () => doctor.checkConfig(config) });
  const port = await studio.listen(0);
  const call = async (p, body) => {
    const r = await fetch(`http://127.0.0.1:${port}${p}`, { method: body ? "POST" : "GET", headers: { "x-studio-token": "t0ken", "content-type": "application/json" }, body: body && JSON.stringify(body) });
    return { status: r.status, body: r.headers.get("content-type")?.includes("json") ? await r.json() : await r.text() };
  };
  try {
    for (const [name, make, want] of CASES) {
      const file = typeof make === "function" ? make() : fileWith(JSON.stringify(make));
      const before = fs.statSync(file).isFile() ? fs.readFileSync(file, "utf8") : null;
      await withChannel(file, async () => {
        // the doctor: each FAIL is channel.json's, names its field, and says where to fix it
        const fails = doctor.checkConfig(config).filter((l) => l.level === "FAIL");
        const names = fails.map((l) => l.name);
        for (const p of want) assert.ok(names.includes(p === "channel.json" ? p : `channel.json ${p}`), `${name}: ${p} named (${names.join("; ")})`);
        assert.ok(fails.every((l) => l.name.startsWith("channel.json") && /channel\.json|npm start/.test(l.fix) && l.detail.length < 400), `${name}: ${JSON.stringify(fails)}`);
        // (and the doctor's other lines read the channel without a crash; a file it cannot read is its one line)
        assert.doesNotThrow(() => { doctor.channelInfo(config); doctor.checkEnv({}, config); }, name);
        // the studio: its pages, the channel as it stands, and the doctor's line on the Machine page
        assert.equal((await call("/")).status, 200, name);
        const state = await call("/api/state");
        assert.equal(state.status, 200, `${name}: ${JSON.stringify(state.body)}`);
        assert.equal(state.body.setup, false, `${name}: a channel.json is there, so no onboarding`);
        const page = await call("/api/channel");
        assert.equal(page.status, 200, name);
        assert.equal(page.body.problem, config.channelFile.problem, name);
        const machine = await call("/api/doctor");
        assert.ok(machine.body.results.some((r) => r.level === "FAIL" && r.name.startsWith("channel.json")), name);
        // its save: the bad channel as it stands, or a bad value laid on it, is refused and nothing is written
        const saved = await call("/api/channel", { channel: { ...config.channel, brand: { palette: [{ hex: "red", role: "accent" }] } }, topics: config.topics });
        assert.equal(saved.status, 400, name);
        assert.ok(saved.body.problems.some((p) => p.path === "channel.brand"), name);
        assert.equal(fs.statSync(file).isFile() ? fs.readFileSync(file, "utf8") : null, before, `${name}: nothing written`);
      });
      // a command: exit 1, one readable line a problem and one with the fix, never a stack trace
      const run = spawnSync(process.execPath, ["run.js", "--queue"], { cwd: ROOT, encoding: "utf8", timeout: 60000, windowsHide: true, env: { ...process.env, FACTORY_CHANNEL_FILE: file } });
      assert.equal(run.status, 1, `${name}: ${run.stderr}`);
      assert.equal(run.stdout, "", name);
      const lines = run.stderr.trim().split(/\r?\n/);
      assert.ok(lines.every((l) => /^(channel\.json|To fix channel\.json|Fix channel\.json|\.\.\.and \d+ more)/.test(l)), `${name}: ${run.stderr}`);
      assert.ok(!/^\s+at /m.test(run.stderr), `${name}: no stack trace`);
    }
  } finally {
    await studio.close();
  }
});

test("channel.json missing (a fresh copy): one FAIL sends the buyer to the onboarding, the studio opens on it, and nothing names a missing file", async () => {
  await withChannel(path.join(tmp("no-channel"), "channel.json"), async () => {
    assert.deepEqual(doctor.checkConfig(config).map((l) => [l.level, l.name]), [["FAIL", "channel"]]);
    const results = await doctor.runDoctor({ env: {}, deps: { probe: () => ({ ok: false, out: "" }), node: "24.0.0", chrome: { reachable: async () => true, program: () => "" }, stateDir: tmp("doctor-state"), engine: { run: () => ({ ok: false, out: "" }), bin: "bun", chrome: () => "", fontsDir: tmp("fonts") }, libraryDir: tmp("library"), store: { files: {} }, ledger: () => ({ items: [] }), autostart: { schedule: () => ({ on: false }) } } });
    assert.ok(!results.some((r) => r.level === "INFO"), "nothing is said of a channel before there is one");
    // the defaults name no channel's sources
    assert.deepEqual([config.topics.subreddits, config.topics.feeds], [[], []]);
    const studio = createStudio({ token: "t0ken", spawnRun: () => 1 });
    const port = await studio.listen(0);
    try {
      const state = await (await fetch(`http://127.0.0.1:${port}/api/state`, { headers: { "x-studio-token": "t0ken" } })).json();
      assert.equal(state.setup, true, "the studio opens on its onboarding");
    } finally { await studio.close(); }
  });
  const run = spawnSync(process.execPath, ["run.js", "--queue"], { cwd: ROOT, encoding: "utf8", timeout: 60000, windowsHide: true, env: { ...process.env, FACTORY_CHANNEL_FILE: "none" } });
  assert.equal(run.status, 1);
  assert.match(run.stderr.trim(), /^No channel yet \(a fresh copy has no channel\.json\): Run npm start: the studio opens on its onboarding/);
  assert.equal(run.stderr.trim().split("\n").length, 1, "one line");
  // the library sync needs no channel (setup runs it before the onboarding): it passes the check and reaches its lock,
  // held here by another live run so nothing is synced
  const noChannel = `config.channel = ${JSON.stringify(TEMPLATE.channel)}; config.topics = ${JSON.stringify(TEMPLATE.topics)}; require(${JSON.stringify(path.join(ROOT, "lib/channelFile"))}).apply(config, ${JSON.stringify(path.join(tmp("no-channel-sync"), "channel.json"))});`;
  assert.match(runWith(noChannel).stderr, /^No channel yet/, "the child has no channel");
  const sync = runWith(`${noChannel} require("fs").writeFileSync(require("path").join(require(${JSON.stringify(path.join(ROOT, "lib/util/paths"))}).STATE_DIR, "factory.lock"), JSON.stringify({ pid: process.ppid, label: "test", at: Date.now(), beat: Date.now(), nonce: "x" }));`, ["--sync-library"]);
  assert.equal(sync.status, 1);
  assert.doesNotMatch(sync.stderr + sync.stdout, /No channel yet/);
  assert.match(sync.stderr + sync.stdout, /another run \(test, pid \d+\) is in progress; skipping sync-library/);
});

test("channel.json: a byte-order mark, unknown keys and an object's own names are no problem; an unknown key is a WARN the save refuses", async () => {
  const data = good({ channel: { colour: "red" } });
  await withChannel(fileWith(`﻿${JSON.stringify(data)}`), async () => {
    assert.equal(config.channelFile.problem, null, "a BOM is no part of the JSON");
    // (the kit's own WARN aside: the tests hold no brand files)
    assert.deepEqual(doctor.checkConfig(config).filter((l) => l.name !== "channel.json channel.brand").map((l) => [l.level, l.name]), [["WARN", "channel.json channel.colour"]]);
    const r = channelFile.save(config, { channel: { ...config.channel, shade: "x" }, topics: {} }, doctor.configProblems, path.join(tmp("chan"), "channel.json"));
    assert.deepEqual(r.problems.map((p) => p.path).sort(), ["channel.colour", "channel.shade"], "a typo is never written");
  });
  await withChannel(fileWith('{"channel":{"__proto__":{"polluted":1},"constructor":{"x":1}}}'), async () => {
    assert.equal({}.polluted, undefined);
    assert.equal(config.channel.constructor, Object, "never laid on");
  });
});

test("channel.json: a save over a file that could not be read keeps it beside the new one, and one that cannot be written is refused with its reason", async () => {
  const file = fileWith("{ broken");
  await withChannel(file, async () => {
    assert.deepEqual(channelFile.save(config, structuredClone(FIXTURE), doctor.configProblems, file).problems, []);
    assert.equal(fs.readFileSync(`${file}.unreadable`, "utf8"), "{ broken", "the owner's broken file is kept");
    assert.equal(JSON.parse(fs.readFileSync(file, "utf8")).channel.name, FIXTURE.channel.name);
  });
  await withChannel(null, async () => {
    const blocked = path.join(fileWith("x"), "channel.json"); // (a path under a file: it cannot be made)
    const r = channelFile.save(config, structuredClone(FIXTURE), doctor.configProblems, blocked);
    assert.deepEqual(r.problems.map((p) => [p.level, p.path]), [["FAIL", "channel.json"]]);
    assert.match(r.problems[0].problem, /^cannot be written \(E[A-Z]+\)/);
  });
});

/** Runs run.js --queue in a child that first applies `setup` (code run on config) under the tests' environment. */
function runWith(setup, args = ["--queue"]) {
  const script = path.join(tmp("bad-config"), "cli.js");
  fs.writeFileSync(script, [`require(${JSON.stringify(path.join(__dirname, "_env"))});`, `const config = require(${JSON.stringify(path.join(ROOT, "config"))});`, setup, `require(${JSON.stringify(path.join(ROOT, "run.js"))});`].join("\n"));
  return spawnSync(process.execPath, [script, ...args], { encoding: "utf8", timeout: 60000, windowsHide: true, env: { ...process.env, NODE_TEST_CONTEXT: "" } });
}

test("config.js: a deleted section is named by the doctor and stops a command on one line, whichever it is; the studio's Machine page reports it", async () => {
  for (const section of ["budgets", "machine", "host", "channel", "topics"]) {
    const run = runWith(`delete config.${section};`);
    assert.equal(run.status, 1, `${section}: ${run.stderr}`);
    assert.match(run.stderr, new RegExp(`config\\.js ${section} is missing \\(a section of settings\\)`), section);
    assert.ok(!/^\s+at /m.test(run.stderr), `${section}: no stack trace`);
  }
  const keep = config.budgets;
  delete config.budgets;
  try {
    assert.ok(doctor.checkConfig(config).some((l) => l.level === "FAIL" && l.name === "config.js budgets" && /edit budgets in config\.js/.test(l.fix)));
    const studio = createStudio({ token: "t0ken", spawnRun: () => 1, doctor: async () => doctor.checkConfig(config) });
    const port = await studio.listen(0);
    try {
      const get = (p) => fetch(`http://127.0.0.1:${port}${p}`, { headers: { "x-studio-token": "t0ken" } });
      assert.equal((await get("/")).status, 200);
      const machine = await (await get("/api/doctor")).json();
      assert.ok(machine.results.some((r) => r.name === "config.js budgets"));
    } finally { await studio.close(); }
  } finally { config.budgets = keep; }
  // a section of the wrong kind says what it got
  const c = structuredClone(config);
  c.voice = "eleven";
  assert.deepEqual(doctor.configProblems(c).filter((p) => p.path === "voice").map((p) => p.problem), ['must be a section of settings, { orModels, cast, hookTakes, takes, ... } (got "eleven")']);
});

test("config.js: an edit that does not load is named with its line in one line, never a stack trace", () => {
  // (config.js as a buyer might leave it: an extra brace, compiled as it is read)
  const preload = path.join(tmp("bad-config"), "broken.js");
  fs.writeFileSync(preload, `const M = require("module"); const c = M.prototype._compile; M.prototype._compile = function (s, f) { return c.call(this, f === ${JSON.stringify(path.join(ROOT, "config.js"))} ? s.replace("const config = {", "const config = {{") : s, f); };`);
  const run = spawnSync(process.execPath, ["--require", preload, "run.js", "--queue"], { cwd: ROOT, encoding: "utf8", timeout: 60000, windowsHide: true });
  assert.equal(run.status, 1, run.stderr);
  assert.match(run.stderr.trim(), /^config\.js cannot be loaded \(line \d+\): .+\. Undo your last edit to it, or restore it with git checkout -- config\.js\.$/);
});

test(".env with no keys: the doctor warns, naming the variable and where to get one; no state folder: it is made, the ledger reads empty and the studio serves", async () => {
  const lines = doctor.checkEnv({}, config);
  const keys = lines.find((l) => l.name === "voice");
  assert.equal(keys.level, "WARN");
  assert.match(keys.fix, /OPENROUTER_API_KEY.*\.env/);
  assert.ok(!JSON.stringify(lines).includes("undefined"));
  const gone = path.join(tmp("no-state"), "state");
  const run = runWith(`config.machine.stateDir = ${JSON.stringify(gone)};`);
  assert.equal(run.status, 0, run.stderr);
  assert.equal(run.stdout.trim(), "No reels yet: the ledger is empty.");
  assert.equal(doctor.checkState(path.join(tmp("no-state"), "deep", "state")).level, "PASS", "the doctor makes it");
  const studio = createStudio({ token: "t0ken", spawnRun: () => 1, jobs: path.join(tmp("no-state"), "jobs") });
  const port = await studio.listen(0);
  try { assert.equal((await fetch(`http://127.0.0.1:${port}/api/state`, { headers: { "x-studio-token": "t0ken" } })).status, 200); } finally { await studio.close(); }
});
