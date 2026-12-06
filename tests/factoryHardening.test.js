// Edge cases: the look print, the settings config.js checks and paths from anywhere.
// No network, no Claude.
require("./_env"); // isolated even when run on its own
const test = require("node:test");
const assert = require("node:assert/strict");
const fs = require("fs");
const path = require("path");
const { spawnSync } = require("child_process");
const { ROOT, tmp } = require("./_fixtures");

test("the look print reads any palette spelling, knows an unknown ground, and sees examples played by the timeline", () => {
  const { lookPrint, copyNotes, variety, readPalette } = require("../lib/lookprint");
  assert.deepEqual(readPalette(`// ink: '#FFFFFF' (an old note)\nexport const PALETTE = {\n  "ink": "#eee",\n  bone: \`#111111\`,\n  signal: '#F2A93BFF',\n};`), { ink: "#EEEEEE", signal: "#F2A93B", bone: "#111111" });
  const ws = tmp("lookprint");
  fs.mkdirSync(path.join(ws, "src/scenes"), { recursive: true });
  fs.writeFileSync(path.join(ws, "src/look.ts"), "export const PALETTE = { ink: 'not a colour' };");
  for (const f of ["example-count.ts", "example-charts.ts"]) fs.copyFileSync(path.join(ROOT, "engine/src/scenes", f), path.join(ws, "src/scenes", f));
  fs.writeFileSync(path.join(ws, "src/timeline.ts"), "E('count', 'example-count', 0, 9, { show: 'money' }),");
  // a scene of the piece's own, with the lifecycle every scene shares with the examples
  const lifecycle = fs.readFileSync(path.join(ROOT, "engine/src/scenes/example-charts.ts"), "utf8").split("\n").filter((l) => /override|this\.ground\.render|this\.layer\.(stale|clear|upload)|this\.ctx\.comp\.draw/.test(l)).join("\n");
  fs.writeFileSync(path.join(ws, "src/scenes/dam.ts"), `${lifecycle}\n${Array.from({ length: 20 }, (_, i) => `    const course${i} = damCourseFor(${i}, { height: ${i * 12}, label: 'course ${i}' });`).join("\n")}`);
  const p = lookPrint(ws);
  assert.equal(p.ground, "light", "the grounds the film is drawn on say its ground, not the palette");
  assert.deepEqual(p.copied.map((c) => [c.scene, c.sample]), [["example-count.ts", true]], "an example played with no params of its own is the copy");
  assert.ok(p.kit.includes("rolling figure") && p.kit.includes("count objects"), "an example played as it is counts in the look");
  assert.equal(copyNotes(p).length, 1);
  assert.match(copyNotes(p)[0], /timeline\.ts plays example-count\.ts with its own sample content/);
  // the same example played with the story's params is the intended build
  fs.writeFileSync(path.join(ws, "src/timeline.ts"), "E('count', 'example-count', 0, 9, { show: 'money', params: { title: 'Rent', units: 120 } }),");
  assert.deepEqual(lookPrint(ws).copied, []);
  // with nothing played and an unreadable ink, the ground is unknown, and unknown is not dark
  fs.writeFileSync(path.join(ws, "src/timeline.ts"), "");
  const q = lookPrint(ws);
  assert.equal(q.ground, null, "an unreadable ink is not a dark ground");
  assert.ok(!variety([q, q]).some((r) => /dark grounds|mostly paper/.test(r)), "unknown grounds are not counted");
});

/** The settings config.js reads from these variables (in a fresh process, with no .env loaded). */
function configWith(vars, expr) {
  const env = { ...process.env };
  for (const [k, v] of Object.entries(vars)) if (v === undefined) delete env[k]; else env[k] = v;
  const code = `require("dotenv").config = () => ({}); const c = require("./config"); process.stdout.write(JSON.stringify(${expr}));`;
  const r = spawnSync(process.execPath, ["-e", code], { cwd: ROOT, encoding: "utf8", env, windowsHide: true });
  assert.equal(r.status, 0, r.stderr);
  return JSON.parse(r.stdout);
}

/** The problems config.js would have with these values set (paths as in config.js), FAIL ones only. */
function failsWith(changes) {
  const { configProblems } = require("../lib/doctor");
  const c = structuredClone(require("../config"));
  for (const [key, value] of Object.entries(changes)) {
    const parts = key.split(".");
    const last = parts.pop();
    parts.reduce((o, p) => o[p], c)[last] = value;
  }
  return configProblems(c).filter((p) => p.level === "FAIL").map((p) => p.path);
}

test("time-outs are bounded", () => {
  // (config.js ships section 1 as an empty template: its only problems are the channel's, which the onboarding's channel.json fills)
  assert.deepEqual(configWith({}, "require('./lib/doctor').configProblems(c).filter((p) => !p.path.startsWith('channel.'))"), [], "config.js as shipped has no problem but its empty channel");
  assert.deepEqual(configWith({ FACTORY_CHANNEL_FILE: path.join(__dirname, "fixtures", "channel.json") }, "require('./lib/doctor').configProblems(c).filter((p) => p.path !== 'channel.brand')"), [], "and none with a channel laid on it (its kit's own WARN aside: the tests hold no brand files)");
  // a timer past 2^31 ms would fire at once: no budget past 6 h (and opus.js caps every call there too)
  assert.deepEqual(failsWith({ "budgets.taskMinutes": 99999999, "budgets.voiceMinutes": 361 }), ["budgets.taskMinutes", "budgets.voiceMinutes"]);
  assert.deepEqual(failsWith({ "budgets.directorMinutes": "lots" }), ["budgets.directorMinutes"]);
});

test("settings: efforts are checked; FACTORY_ENABLED is the host's", () => {
  assert.deepEqual(failsWith({ "models.director.effort": "turbo", "models.tasks.effort": "max", "models.filmView.effort": "" }), ["models.director.effort"], "an effort Claude Code does not know is refused");
  assert.equal(configWith({ FACTORY_ENABLED: "true" }, "[c.enabled, c.production.enabled, c.host.enabled].every((v) => v === undefined)"), true, "FACTORY_ENABLED belongs to the host pipeline, not the factory");
  assert.deepEqual(failsWith({ "advanced.openrouterBaseUrl": "proxy.example.com" }), ["advanced.openrouterBaseUrl"]);
});

/** Runs `code` in a fresh node started in `cwd` (not the factory folder), with no .env loaded; returns its exit and output. */
function runFrom(cwd, vars, code) {
  const env = { ...process.env, ...vars };
  const pre = `require(${JSON.stringify(require.resolve("dotenv", { paths: [ROOT] }))}).config = () => ({});`;
  const r = spawnSync(process.execPath, ["-e", `${pre}\n${code}`], { cwd, encoding: "utf8", env, windowsHide: true });
  return { status: r.status, out: `${r.stdout}${r.stderr}` };
}

test("configured paths: a relative one is taken from the factory folder, wherever the process starts; an absolute one is kept", () => {
  const elsewhere = tmp("cwd");
  const state = tmp("state-rel");
  // the host's folders from .env; the state folder from config.js (machine.stateDir), set before paths.js loads
  // (FACTORY_STATE_DIR, tests/_env.js's throwaway, would win over config.js: the child has none)
  const vars = { FACTORY_HOST_DIR: "..", FACTORY_STATE_DIR: "" };
  const lib = (p) => JSON.stringify(path.join(ROOT, p));
  const r = runFrom(elsewhere, vars, `require(${lib("config.js")}).machine.stateDir = ${JSON.stringify(path.relative(ROOT, state))};
const p = require(${lib("lib/util/paths.js")});
process.stdout.write(JSON.stringify([p.STATE_DIR, p.HOST_ROOT, p.fromFactory("~/a-folder"), p.fromFactory(${JSON.stringify(path.join(elsewhere, "x"))})]));`);
  assert.equal(r.status, 0, r.out);
  const [stateDir, host, home, abs] = JSON.parse(r.out);
  assert.equal(home, path.join(require("node:os").homedir(), "a-folder"), "~ is the home folder");
  assert.equal(stateDir, state);
  assert.equal(host, path.resolve(ROOT, ".."));
  assert.equal(abs, path.join(elsewhere, "x"));
});

