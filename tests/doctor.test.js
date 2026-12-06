// npm run doctor (lib/doctor.js): every check with fakes for the machine, so no test runs ffmpeg, bun, the
// claude CLI or Chrome, and none reaches the network. And config.js itself: as shipped it has no problem but its empty channel (section 1, a template),
// the doctor's schema holds exactly its settings, and a run refuses to start on a wrong value.
require("./_env"); // isolated even when run on its own
const { withConfig } = require("./_env");
const test = require("node:test");
const assert = require("node:assert/strict");
const fs = require("node:fs");
const path = require("node:path");
const os = require("node:os");
const { spawnSync } = require("node:child_process");

const fx = require("./_fixtures");
const { ROOT, tmp, withSettings } = fx;
const config = require("../config");
const doctor = require("../lib/doctor");

const levels = (results) => results.map((r) => r.level);
const byName = (results) => Object.fromEntries(results.map((r) => [r.name, r]));
const fake = (answers) => (cmd, args) => { const a = answers[path.basename(String(cmd)).replace(/\.exe$/i, "")]; return typeof a === "function" ? a(args) : a || { ok: false, out: "" }; };
// Every setting's path: config.js's values (a list, or a map the schema checks whole like the subject's classes,
// is one value), the schema's validators.
const settings = (o, schema = doctor.SCHEMA, at = "") => Object.entries(o).flatMap(([k, v]) => (v && typeof v === "object" && !Array.isArray(v) && typeof schema?.[k] !== "function" ? settings(v, schema?.[k], `${at}${k}.`) : [`${at}${k}`]));
const rules = (o, at = "") => Object.entries(o).flatMap(([k, v]) => (typeof v === "function" ? [`${at}${k}`] : rules(v, `${at}${k}.`)));

/** A film engine with everything in place: its packages, Google Chrome and the house fonts (each a fake). */
function engineParts() {
  const engineDir = tmp("engine");
  fs.writeFileSync(path.join(engineDir, "package.json"), JSON.stringify({ dependencies: { three: "1", "d3-geo": "1" }, devDependencies: { vite: "1", "playwright-core": "1" } }));
  for (const d of ["three", "d3-geo", "vite", "playwright-core"]) {
    fs.mkdirSync(path.join(engineDir, "node_modules", d), { recursive: true });
    fs.writeFileSync(path.join(engineDir, "node_modules", d, "package.json"), "{}");
  }
  const fontsDir = tmp("fonts");
  fs.writeFileSync(path.join(fontsDir, "fonts.json"), "x");
  // (bun answers its version, and render.ts gpu the GPU it draws on)
  const bun = (args) => ({ ok: true, out: args[0] === "--version" ? "1.3.0" : "gpu: ANGLE (NVIDIA, Vulkan 1.4 (NVIDIA GeForce RTX 4050 Laptop GPU), NVIDIA) (ANGLE vulkan)\n\nclock: 12:00:00 UTC" });
  return { run: fake({ bun }), bin: "bun", engineDir, chrome: () => "C:/x/chrome.exe", fontsDir };
}

test("config.js as shipped: every value has the right type and range, the schema holds exactly its settings, no Claude step at max effort", () => {
  assert.deepEqual(doctor.configProblems(config), []);
  assert.deepEqual(levels(doctor.checkConfig(config)), ["PASS"]);
  assert.deepEqual(settings(config).sort(), rules(doctor.SCHEMA).sort(), "a setting with no check, or a check with no setting");
  const stages = Object.entries(config.models).filter(([, s]) => s && typeof s === "object");
  assert.deepEqual(stages.map(([name]) => name).sort(), ["director", "filmView", "tasks"]);
  assert.ok([config.models.effort, ...stages.map(([, s]) => s.effort)].every((e) => e !== "max"), "no stage at max");
});

test("config.js: a wrong type, a value out of range or a typo is named with its path and what it takes", () => {
  const c = structuredClone(config);
  Object.assign(c.instagram, { dailyCap: "two", postHours: "evenings", dailycap: 3 });
  c.budgets.directorMinutes = 900;
  c.voice.takes = 9;
  Object.assign(c.topics, { subreddits: ["r/ChatGPT"], feeds: ["http://feeds.example.org/rss"] });
  c.budgets.voiceMinutes = 0;
  c.film.noveltyWindow = 300;
  c.film.speed = "fast";
  c.quality.rounds.publish = 5;
  delete c.budgets.taskMinutes;
  const found = Object.fromEntries(doctor.configProblems(c).map((p) => [p.path, p]));
  assert.match(found["instagram.dailyCap"].problem, /a whole number from 1 to 50 \(got "two"\)/);
  assert.match(found["instagram.postHours"].problem, /like "17-23"/);
  assert.equal(found["instagram.dailycap"].level, "WARN", "an unknown key is a typo warning");
  assert.equal(found["film.speed"].level, "WARN");
  assert.match(found["budgets.directorMinutes"].problem, /from 1 to 360/);
  assert.match(found["voice.takes"].problem, /from 1 to 5/);
  assert.match(found["topics.subreddits"].problem, /subreddit names without r\//);
  assert.match(found["topics.feeds"].problem, /https feed URLs/);
  assert.match(found["budgets.voiceMinutes"].problem, /from 1 to 360 \(got 0\)/);
  assert.match(found["film.noveltyWindow"].problem, /from 1 to 200 \(got 300\)/);
  assert.match(found["quality.rounds.publish"].problem, /from 0 to 2 \(got 5\)/);
  assert.match(found["budgets.taskMinutes"].problem, /is missing/);
  for (const p of ["instagram.dailyCap", "topics.subreddits", "quality.rounds.publish"]) assert.equal(found[p].level, "FAIL", p);
  const lines = doctor.checkConfig(c);
  assert.ok(lines.every((l) => l.fix.includes("config.js")), "each line says where to fix it");
});

test("config.js: the factory and the studio load the doctor with config.js, so a long run is never held to a schema updated on disk after it began", () => {
  const { spawnSync } = require("child_process");
  const r = spawnSync(process.execPath, ["-e", "for (const m of ['./lib', './lib/studio/server']) require(m); console.log(Object.keys(require.cache).some((k) => k.endsWith(require('path').join('lib', 'doctor.js'))))"], { cwd: path.join(__dirname, ".."), encoding: "utf8", env: { ...process.env, FACTORY_CHANNEL_FILE: "none" } });
  assert.equal(r.stdout.trim(), "true", r.stderr);
});

test("config.js as shipped: section 1 is an empty template, so a fresh copy (no channel.json) gets one FAIL that sends it to the onboarding, and a command stops on it", () => {
  const code = "const c = require('./config'); const d = require('./lib/doctor'); process.stdout.write(JSON.stringify(d.checkConfig(c).filter((l) => l.name.startsWith('channel') || l.name.includes('channel.'))))";
  const env = { ...process.env, FACTORY_CHANNEL_FILE: "none" };
  const r = spawnSync(process.execPath, ["-e", code], { cwd: ROOT, encoding: "utf8", env });
  const lines = JSON.parse(r.stdout || "null");
  assert.deepEqual(lines.map((l) => [l.level, l.name]), [["FAIL", "channel"]], r.stderr);
  assert.match(lines[0].fix, /npm start.*onboarding/);
  // (a command never starts on it: run.js stops before anything runs, naming the onboarding)
  const run = spawnSync(process.execPath, ["run.js", "--hold", "x"], { cwd: ROOT, encoding: "utf8", env });
  assert.equal(run.status, 1);
  assert.match(run.stderr, /No channel yet .*npm start: the studio opens on its onboarding/);
  // a channel being made (the studio's save checks it without the file's note) still gets each value's own problem
  const c = structuredClone(config);
  c.channel.topic = "";
  assert.deepEqual(doctor.configProblems(c).map((p) => p.path), ["channel.topic"]);
});

test("config.js: an object's own names (toString) are unknown keys, marked so", () => {
  const old = structuredClone(config);
  old.channel.toString = 1;
  assert.ok(doctor.configProblems(old).some((p) => p.path === "channel.toString" && p.unknown), "toString is no setting, though every object has one");
});


test("config.js instagram.postHours: an object in place of the hours is a FAIL", () => {
  const fails = (changes) => withSettings(changes, () => doctor.configProblems(config).filter((p) => p.level === "FAIL").map((p) => p.path));
  // the posting hours are a string: an object would be taken as a window with no hours, and nothing would ever post
  for (const hours of [{}, null]) assert.deepEqual(fails({ "instagram.postHours": hours }), ["instagram.postHours"], JSON.stringify(hours));
});

test("config.js channel.subject: a part of the wrong shape is a FAIL naming its path, a typo a WARN; empty lists are a subject's own choice", () => {
  const problems = (change) => {
    const c = structuredClone(config);
    change(c.channel.subject, c);
    return doctor.configProblems(c);
  };
  const paths = (change) => problems(change).map((p) => `${p.level} ${p.path}`);
  assert.deepEqual(paths(() => {}), []);
  assert.deepEqual(paths((s) => { Object.assign(s, { nearMisses: "", commonWords: [] }); }), [], "a subject with no near misses and no common words is still a subject");
  assert.deepEqual(paths((s) => {
    s.scope = " ";
    s.commonWords = ["a*b"];
    s.viewerWorld = [];
    s.stakes = "";
    s.classes = {};
    s.scopes = "a typo";
  }), [
    "FAIL channel.subject.scope", "FAIL channel.subject.commonWords", "FAIL channel.subject.viewerWorld", "FAIL channel.subject.stakes", "FAIL channel.subject.classes",
    "WARN channel.subject.scopes",
  ]);
  const found = Object.fromEntries(problems((s) => { s.commonWords = ["a*b"]; s.classes = { "Under The Hood": "how it works" }; }).map((p) => [p.path, p.problem]));
  assert.match(found["channel.subject.commonWords"], /a list of words or phrases, like .* \(a "\*" only at the end\), or \[\] \(got \["a\*b"\]\)/);
  assert.match(found["channel.subject.classes"], /at least one topic class, each "a-key": "what a question of the class is about"/);
  assert.deepEqual(paths((s, c) => { delete c.channel.subject; }), ["FAIL channel.subject"], "no subject at all");
  // a word-list entry with spaces around it is read trimmed: a WARN naming the list, never a FAIL
  const spaced = problems((s) => { s.commonWords = [" oven", "bread"]; });
  assert.deepEqual(spaced.map((p) => [p.level, p.path, p.problem]), [
    ["WARN", "channel.subject.commonWords", 'has entries with spaces around them (" oven"): each is read without them, as "oven"'],
  ]);
  assert.deepEqual(doctor.checkConfig(structuredClone({ ...config, channel: { ...config.channel, subject: { ...config.channel.subject, commonWords: ["GPU "] } } })).map((l) => [l.level, l.name]), [["WARN", "channel.json channel.subject.commonWords"]]);
  const fix = doctor.checkConfig(structuredClone({ ...config, channel: { ...config.channel, subject: { ...config.channel.subject, scope: "" } } }));
  assert.deepEqual(fix.map((l) => [l.level, l.name, l.fix]), [["FAIL", "channel.json channel.subject.scope", "edit channel.subject.scope on the studio's Channel page, or in channel.json (config.js's comment on it lists the allowed values)"]]);
});


test("config.js: a bad value stops the CLI before anything runs", () => {
  const script = path.join(tmp("doctor-cli"), "cli.js");
  fs.writeFileSync(script, [`require(${JSON.stringify(path.join(__dirname, "_env"))});`, `require(${JSON.stringify(path.join(__dirname, "..", "config"))}).quality.rounds.publish = 5;`, `require(${JSON.stringify(path.join(__dirname, "..", "run.js"))});`].join("\n"));
  const r = spawnSync(process.execPath, [script, "--queue"], { encoding: "utf8", timeout: 90000, windowsHide: true, env: { ...process.env, NODE_TEST_CONTEXT: "" } });
  assert.equal(r.status, 1, r.stderr);
  assert.match(r.stderr, /config\.js quality\.rounds\.publish must be a whole number from 0 to 2 \(got 5\)/);
});

test("config.js machine.toolDirs: its folders go first on PATH, for the factory and every program it starts", () => {
  const dir = tmp("tools");
  const script = path.join(tmp("toolDirs"), "path.js");
  fs.writeFileSync(script, [`require(${JSON.stringify(path.join(__dirname, "_env"))});`, `require(${JSON.stringify(path.join(__dirname, "..", "config"))}).machine.toolDirs = [${JSON.stringify(dir)}];`, `require(${JSON.stringify(path.join(__dirname, "..", "lib", "util", "paths"))});`, "process.stdout.write(process.env.PATH);"].join("\n"));
  const r = spawnSync(process.execPath, [script], { encoding: "utf8", timeout: 30000, windowsHide: true });
  assert.equal(r.status, 0, r.stderr);
  assert.equal(r.stdout.split(path.delimiter)[0], dir);
  assert.equal(r.stdout.split(path.delimiter).filter((p) => p === dir).length, 1);
});

test("doctor: Git, and on Windows Git Bash beside it (or CLAUDE_CODE_GIT_BASH_PATH); a missing one WARNs with a plain fix", () => {
  const git = fake({ git: (args) => ({ ok: true, out: args[0] === "--exec-path" ? "C:/Program Files/Git/mingw64/libexec/git-core" : "git version 2.47.1.windows.1" }) });
  const seen = [];
  const exists = (p) => { seen.push(p); return true; };
  assert.deepEqual(doctor.checkGit(git, { platform: "linux" }).map((r) => [r.name, r.level]), [["git", "PASS"]], "no Git Bash line off Windows");
  const win = doctor.checkGit(git, { platform: "win32", env: {}, exists });
  assert.deepEqual(win.map((r) => [r.name, r.level]), [["git", "PASS"], ["Git Bash", "PASS"]]);
  assert.equal(seen[0], path.win32.join("C:/Program Files/Git", "bin", "bash.exe"));
  assert.equal(doctor.checkGit(git, { platform: "win32", env: { CLAUDE_CODE_GIT_BASH_PATH: "D:\\Git\\bin\\bash.exe" }, exists })[1].detail, "D:\\Git\\bin\\bash.exe");
  const none = doctor.checkGit(fake({}), { platform: "win32", env: {}, exists });
  assert.deepEqual(none.map((r) => r.level), ["WARN", "WARN"]);
  assert.match(none[1].fix, /git-scm\.com.*CLAUDE_CODE_GIT_BASH_PATH/);
});

test("doctor: on Windows a Restricted PowerShell WARNs (npm and claude are .ps1 there), with a fix setup and the studio run", () => {
  const ps = (policy) => fake({ powershell: { ok: true, out: `${policy}\r\n` } });
  assert.deepEqual(doctor.checkScripts(ps("Restricted"), { platform: "linux" }), [], "Windows only");
  const [r] = doctor.checkScripts(ps("Restricted"), { platform: "win32" });
  assert.equal(r.level, "WARN");
  assert.ok(r.fix.includes(doctor.SCRIPTS_FIX));
  assert.equal(doctor.checkScripts(ps("AllSigned"), { platform: "win32" })[0].level, "WARN");
  assert.equal(doctor.checkScripts(ps("RemoteSigned"), { platform: "win32" })[0].level, "PASS");
  assert.deepEqual(doctor.checkScripts(fake({}), { platform: "win32" }), [], "no answer: nothing said");
  assert.deepEqual(require("../lib/setup").fixFor(r), { label: "Let PowerShell run npm and claude (your user only)", cmd: doctor.SCRIPTS_FIX });
});

test("doctor: on Windows onnxruntime-node that will not load WARNs for the Visual C++ runtime, and setup offers its install", () => {
  const ok = { resolve: () => "x", load: () => ({}) };
  const missing = { resolve: () => "x", load: () => { throw new Error("The specified module could not be found.\r\n\\\\?\\C:\\f\\onnxruntime_binding.node"); } };
  assert.deepEqual(doctor.checkVcRuntime({ platform: "darwin", ...missing }), [], "Windows only");
  assert.deepEqual(doctor.checkVcRuntime({ platform: "win32", resolve: () => { throw new Error("not installed"); }, load: missing.load }), [], "before npm install: the packages line says it");
  assert.equal(doctor.checkVcRuntime({ platform: "win32", ...ok })[0].level, "PASS");
  const [r] = doctor.checkVcRuntime({ platform: "win32", ...missing });
  assert.equal(r.level, "WARN");
  assert.match(r.detail, /\(The specified module could not be found\.\): a fresh Windows/, "its first line only");
  assert.match(require("../lib/setup").fixFor(r, { platform: "win32", has: () => true }).cmd, /^winget install --id Microsoft\.VCRedist\.2015\+\.(x64|arm64) -e /);
});

test("doctor: Node, ffmpeg/ffprobe and the claude CLI (asked for its version only)", () => {
  assert.equal(doctor.checkNode("20.11.1").level, "FAIL");
  assert.equal(doctor.checkNode("22.12.0").level, "PASS");
  assert.equal(doctor.checkNode("24.2.0").level, "PASS");
  const ff = fake({ ffmpeg: { ok: true, out: "ffmpeg version 7.1 Copyright (c) 2000-2024" } });
  assert.deepEqual([doctor.checkTool("ffmpeg", ff).level, doctor.checkTool("ffprobe", ff).level], ["PASS", "FAIL"]);
  assert.match(doctor.checkTool("ffprobe", ff).fix, /install ffmpeg/);
  const asked = [];
  const claude = (cmd, args) => { asked.push(args); return { ok: true, out: args[0] === "--help" ? "  --safe-mode   Start with all customizations disabled" : "2.1.287 (Claude Code)" }; };
  const c = doctor.checkClaude(config, { run: claude, resolve: (b) => b });
  assert.equal(c.level, "PASS");
  assert.equal(c.detail, "2.1.287 (Claude Code)");
  assert.deepEqual(asked, [["--version"], ["--help"]], "never a prompt");
  assert.equal(doctor.checkClaude(config, { run: fake({}), resolve: (b) => b }).level, "FAIL");
  const old = doctor.checkClaude(config, { run: (cmd, args) => ({ ok: true, out: args[0] === "--help" ? "  --bare  Minimal mode" : "2.0.1 (Claude Code)" }), resolve: (b) => b });
  assert.equal(old.level, "FAIL", "a CLI without --safe-mode cannot run a factory call");
  assert.match(old.fix, /claude update/);
});

test("doctor: the film engine is the only renderer: bun, its packages, Google Chrome and the house fonts each FAIL when missing", () => {
  const parts = engineParts();
  const lv = (results) => Object.fromEntries(results.map((r) => [r.name, r.level]));
  assert.deepEqual(lv(doctor.checkEngine(parts)), { bun: "PASS", "engine/node_modules": "PASS", "Google Chrome": "PASS", "engine fonts": "PASS", "render GPU": "PASS" });
  assert.match(byName(doctor.checkEngine(parts))["render GPU"].detail, /RTX 4050.*\(ANGLE vulkan\)$/, "the GPU and the backend the renders run on");
  // the render's GPU: a software one, or a check that failed, WARNs; never a FAIL
  const gpu = (out, ok = true) => byName(doctor.checkEngine({ ...parts, run: fake({ bun: (args) => (args[0] === "--version" ? { ok: true, out: "1.3.0" } : { ok, out }) }) }))["render GPU"];
  const soft = gpu("gpu: ANGLE (Google, Vulkan 1.3.0 (SwiftShader Device (Subzero) (0x0000C0DE)), SwiftShader driver) (ANGLE d3d11)\nWARNING: rendering on a software GPU");
  assert.equal(soft.level, "WARN");
  assert.match(soft.detail, /SwiftShader.*in software, so a reel takes hours/);
  const failed = gpu("error: Executable doesn't exist\n\nclock: 12:00:00 UTC", false);
  assert.equal(failed.level, "WARN");
  assert.match(failed.detail, /not checked: .*\(error: Executable doesn't exist\)$/, "its error's last line, not the clock");
  const noBun = doctor.checkEngine({ ...parts, run: fake({}) });
  assert.deepEqual(lv(noBun), { bun: "FAIL", "Google Chrome": "PASS", "engine fonts": "PASS" }, "without bun its packages and its GPU are not looked for");
  assert.match(noBun[0].fix, /bun\.sh.*npm run engine:install/);
  const noPackages = byName(doctor.checkEngine({ ...parts, engineDir: tmp("no-engine") }))["engine/node_modules"];
  assert.equal(noPackages.level, "FAIL");
  assert.equal(noPackages.fix, "npm run engine:install");
  // a package the engine's package.json added since the last install is missing too: it names it
  fs.rmSync(path.join(parts.engineDir, "node_modules", "d3-geo"), { recursive: true });
  const stale = byName(doctor.checkEngine(parts))["engine/node_modules"];
  assert.equal(stale.level, "FAIL");
  assert.match(stale.detail, /d3-geo/);
  const noChrome = byName(doctor.checkEngine({ ...parts, chrome: () => null }))["Google Chrome"];
  assert.equal(noChrome.level, "FAIL");
  assert.match(noChrome.detail, /renderer drives it/);
  const noFonts = byName(doctor.checkEngine({ ...parts, fontsDir: tmp("no-fonts") }))["engine fonts"];
  assert.equal(noFonts.level, "FAIL");
  assert.match(noFonts.fix, /engine\/fonts/);
  const noTypewriter = byName(doctor.checkEngine({ ...parts, typewriter: path.join(tmp("no-typewriter"), "SpecialElite-Regular.ttf") }))["engine fonts"];
  assert.equal(noTypewriter.level, "FAIL");
  assert.match(noTypewriter.fix, /engine\/fonts/);
});

test("doctor: the .env is checked by names only, and a value never reaches the report; the voice line names this machine's tier, never a FAIL", () => {
  const secret = "sk-or-v1-NEVER-PRINTED";
  const env = { OPENROUTER_API_KEY: secret, FACTORY_IG_USERNAME: "studio.test", FACTORY_IG_DAILY_CAP: "9", FACTORY_STATE_DIR: "" };
  const out = doctor.checkEnv(env, config);
  assert.ok(!JSON.stringify(out).includes(secret) && !JSON.stringify(out).includes("studio.test"), "names only");
  const by = byName(out);
  assert.deepEqual(Object.keys(by), ["voice", "transcription", "posting"], "a name config.js does not read is never reported");
  assert.equal(by.transcription.level, "PASS");
  assert.match(by.transcription.detail, /Scribe through OpenRouter/);
  // (no key: the local Whisper, free; tests/_env.js switches it off, so no key and no local transcriber is a WARN)
  assert.equal(byName(doctor.checkEnv({}, config)).transcription.level, "WARN");
  assert.equal(by.voice.level, "PASS");
  assert.match(by.voice.detail, /OPENROUTER_API_KEY is set: ElevenLabs through OpenRouter/);
  assert.equal(by.posting.level, "PASS", "posting is off in the studio by default");
  // (the tests' machine has no local voice: config.voice.local.model is "" in tests/_env.js)
  const none = byName(doctor.checkEnv({}, config)).voice;
  assert.equal(none.level, "WARN", "no key never blocks: the reels are made unnarrated");
  assert.match(none.detail, /no narration key, and config\.voice\.local\.model is empty: reels are made unnarrated/);
  assert.match(none.fix, /OPENROUTER_API_KEY in \.env.*openrouter\.ai\/keys \(about two minutes\)/);
  assert.match(byName(doctor.checkEnv({ ELEVENLABS_API_KEY: "el-key" }, config)).voice.detail, /ElevenLabs direct/);
});

test("doctor: .env.example names exactly what config.js reads from .env, and its example counts as unset", () => {
  const text = fs.readFileSync(path.join(ROOT, ".env.example"), "utf8");
  const ex = require("dotenv").parse(text);
  const source = fs.readFileSync(path.join(ROOT, "config.js"), "utf8");
  const read = new Set([...source.matchAll(/env\("([A-Z0-9_]+)"\)|process\.env\.([A-Z0-9_]+)/g)].map((m) => m[1] || m[2]));
  assert.deepEqual(Object.keys(ex).filter((k) => k !== "FACTORY_ENABLED").sort(), [...read].sort(), "FACTORY_ENABLED is the host's own");
  assert.ok(!Object.keys(ex).some((k) => /^FACTORY_(CHANNEL|CONTACT)/.test(k)), "the channel lives in config.js section 1, never in .env");
  const by = byName(doctor.checkEnv(ex, config));
  assert.equal(by.voice.level, "WARN", "a copy with no key still makes reels");
  // posting turned on in the studio needs the brand's Instagram handle (channel.accounts.instagram), never a .env value
  const handled = structuredClone(config);
  handled.channel.accounts = { instagram: "mychannel" };
  const live = byName(doctor.checkEnv({ ...ex, OPENROUTER_API_KEY: "sk-or-v1-0123" }, handled, { post: true }));
  assert.deepEqual([live.voice.level, live.posting.level], ["PASS", "PASS"]);
  handled.channel.accounts.instagram = "";
  const none = byName(doctor.checkEnv(ex, handled, { post: true })).posting;
  assert.equal(none.level, "FAIL", "nothing posts without the account it names");
  assert.match(none.fix, /Instagram handle on the studio's Channel page/);
});

test("config.js channel.persona: every field optional, each a capped string, at most 5 stances, no other key", () => {
  const problems = (persona) => {
    const c = structuredClone(config);
    c.channel.persona = persona;
    return doctor.configProblems(c).filter((p) => p.path.startsWith("channel.persona")).map((p) => `${p.level} ${p.path}: ${p.problem}`);
  };
  assert.deepEqual(problems(config.channel.persona), [], "the shipped persona");
  for (const ok of [undefined, {}, { enemy: "Hook lists copied without the why." }, { purpose: "x".repeat(200), worldview: "x".repeat(240), stances: Array(5).fill("y".repeat(140)) }]) assert.deepEqual(problems(ok), [], JSON.stringify(ok));
  for (const [bad, says] of [
    ["a fox", /\{ purpose, worldview, pain, weakness, enemy, hooks, stances \}/],
    [[], /\{ purpose, worldview, pain, weakness, enemy, hooks, stances \}/],
    [{ hooks: "x".repeat(241) }, /hooks as a string of at most 240/],
    [{ mascot: "a fox" }, /"mascot" is not one of them/],
    [{ purpose: "x".repeat(201) }, /purpose as a string of at most 200 characters/],
    [{ worldview: "x".repeat(241) }, /worldview as a string of at most 240/],
    [{ enemy: 3 }, /enemy as a string/],
    [{ stances: Array(6).fill("y") }, /stances as a list of at most 5 lines/],
    [{ stances: ["y".repeat(141)] }, /each of at most 140/],
    [{ stances: [""] }, /stances as a list/],
    [{ stances: "show it" }, /stances as a list/],
  ]) {
    const got = problems(bad);
    assert.equal(got.length, 1, JSON.stringify(bad));
    assert.match(got[0], /^FAIL channel\.persona: must be /);
    assert.match(got[0], says);
  }
});

test("config.js channel.story and channel.goal: every story field optional and capped, goal one of trust, reach, both; the shipped template passes", () => {
  const problems = (set) => {
    const c = structuredClone(config);
    set(c.channel);
    return doctor.configProblems(c).filter((p) => /^channel\.(story|goal)/.test(p.path)).map((p) => `${p.level} ${p.path}: ${p.problem}`);
  };
  assert.deepEqual(problems(() => {}), [], "the shipped template");
  for (const ok of [undefined, {}, { proposition: "x".repeat(240), proofs: Array(5).fill("y".repeat(200)), use: ["warm"], avoid: ["cheap"] }]) assert.deepEqual(problems((ch) => { ch.story = ok; }), [], JSON.stringify(ok));
  for (const g of ["trust", "reach", "both", undefined]) assert.deepEqual(problems((ch) => { ch.goal = g; }), [], String(g));
  for (const [bad, says] of [["a fox", /\{ customer, want/], [{ mascot: "a fox" }, /"mascot" is not one of them/], [{ origin: "x".repeat(301) }, /origin as a string of at most 300/], [{ proposition: 3 }, /proposition as a string/],
    [{ proofs: Array(6).fill("y") }, /proofs as a list of at most 5 lines/], [{ proofs: ["y".repeat(201)] }, /each of at most 200/], [{ avoid: [""] }, /avoid as a list/]]) {
    const got = problems((ch) => { ch.story = bad; });
    assert.equal(got.length, 1, JSON.stringify(bad));
    assert.match(got[0], says);
  }
  assert.match(problems((ch) => { ch.goal = "viral"; }).join(), /one of "trust", "reach", "both"/);
});

test("config.js channel.form: one of the forms, per channel or per audience; a product form needs its product, a logo its file, a showreel the brief", () => {
  const problems = (change) => {
    const c = structuredClone(config);
    change(c.channel);
    return doctor.configProblems(c).map((p) => `${p.level} ${p.path}`);
  };
  assert.deepEqual(problems((ch) => { ch.form = "documentary"; ch.audiences[1].form = "promo"; }), ["FAIL channel.form", "FAIL channel.audiences[1].form"]);
  const bare = (ch) => { ch.brief = ""; ch.story = {}; ch.accounts = {}; ch.product = { name: "", url: "", logo: "", pages: [], feeds: [] }; ch.audiences[1].form = "product"; };
  assert.deepEqual(problems(bare), ["FAIL channel.product.name", "WARN channel.product.url", "FAIL channel.product.pages"], "one audience's product reels need the product, and words to quote it from");
  // (a brand with no site: its brief, its story platform or its recordings are its facts, its handle the last frame's address)
  const noSite = (ch) => { bare(ch); ch.product.name = "Acme"; };
  assert.deepEqual(problems((ch) => { noSite(ch); ch.brief = "We bake in Leeds."; ch.accounts = { instagram: "acmebakes" }; }), []);
  assert.deepEqual(problems((ch) => { noSite(ch); ch.story = { proofs: ["Baked fresh at 4am every day."] }; }), ["WARN channel.product.url"], "the story platform is words to quote; no address and no handle is a WARN");
  const acme = { name: "Acme", url: "https://acme.example", logo: "", pages: ["https://acme.example/features"], feeds: [] };
  assert.deepEqual(problems((ch) => { ch.form = "product"; ch.product = acme; }), []);
  assert.deepEqual(problems((ch) => { ch.form = "launch-story"; ch.product = acme; }), ["WARN channel.product.feeds"], "a launch story's releases are its feeds' newest items: with none its release is a brief's, so none is commissioned on its own");
  assert.deepEqual(problems((ch) => { ch.form = "launch-story"; ch.product = { ...acme, feeds: ["https://acme.example/feed"] }; }), []);
  assert.deepEqual(problems((ch) => { ch.product = { ...acme, url: "acme.example", logo: "brand/none.png", feeds: ["http://acme.example/feed"] }; }), ["FAIL channel.product.url", "FAIL channel.product.feeds", "FAIL channel.product.logo"]);
  assert.deepEqual(problems((ch) => { ch.form = "showreel"; ch.brief = ""; }), ["WARN channel.brief"]);
  // (a story reel tells one of the owner's own stories: no folder is a FAIL, an empty one a WARN, one story none)
  const folder = fx.tmp("stories");
  assert.deepEqual(problems((ch) => { ch.audiences[1].form = "story"; ch.stories = ""; }), ["FAIL channel.stories"]);
  assert.deepEqual(problems((ch) => { ch.form = "story"; ch.stories = folder; }), ["WARN channel.stories"]);
  fs.writeFileSync(path.join(folder, "quit.md"), "I sat in the car for an hour.");
  assert.deepEqual(problems((ch) => { ch.form = "story"; ch.stories = folder; }), []);
  assert.deepEqual(problems((ch) => { ch.stories = 3; }), ["FAIL channel.stories"]);
  assert.deepEqual(problems((ch) => { ch.form = "story"; ch.stories = path.join(folder, "quit.md"); }), ["FAIL channel.stories"], "a file named as the folder is a FAIL, never a crash");
  assert.equal(require("../lib/forms").formOf(config.channel.audiences[0]).name, "explainer", "the channel as shipped makes explainers");
});

test("config.js channel.offer: none as shipped; a keyword needs what it sends, one word, and no link in its lines", () => {
  const problems = (offer) => {
    const c = structuredClone(config);
    c.channel.offer = offer;
    return doctor.configProblems(c).map((p) => `${p.level} ${p.path}`);
  };
  assert.deepEqual([config.channel.offer, problems(config.channel.offer)], [{ keyword: "", sends: "", how: "" }, []], "the channel as shipped offers nothing");
  assert.deepEqual(problems({ keyword: "GUIDE", sends: "the one-page checklist", how: "" }), [], "how is optional");
  assert.deepEqual(problems({ keyword: "GUIDE", sends: "", how: "by DM" }), ["FAIL channel.offer.sends"], "a keyword alone would promise nothing named");
  assert.deepEqual(problems({ keyword: "", sends: "the checklist", how: "" }), ["WARN channel.offer.keyword"], "something to send that no reel asks for");
  assert.deepEqual(problems({ keyword: "the guide", sends: "the guide", how: "" }), ["FAIL channel.offer.keyword"], "one word a viewer types");
  assert.deepEqual(problems({ keyword: "GUÍA", sends: "la guía", how: "" }), [], "in any script, as the comment gate reads it");
  assert.deepEqual(problems({ keyword: "100", sends: "the list", how: "" }), ["FAIL channel.offer.keyword"], "digits alone are a figure no story holds");
  assert.deepEqual(problems({ keyword: "GUIDE2", sends: "the list", how: "" }), [], "digits in a word are its name");
  assert.deepEqual(problems({ keyword: "GUIDE", sends: "the guide at https://studio.example/guide", how: "" }), ["FAIL channel.offer.sends"], "the link goes only in the message");
  assert.deepEqual(problems({ keyword: "GUIDE", sends: "the guide", how: "by DM\n#free" }), ["FAIL channel.offer.how"]);
  // (the caption says them, and its gates hold them: a figure no story holds, a word they reject, on every reel)
  assert.deepEqual(problems({ keyword: "GUIDE", sends: "a 30-day plan", how: "by DM within 24 hours" }), ["FAIL channel.offer.sends", "FAIL channel.offer.how"]);
  assert.deepEqual(problems({ keyword: "GUIDE", sends: "the comprehensive checklist", how: "by DM within a day" }), ["FAIL channel.offer.sends"]);
});

test("doctor: ffmpeg's build (libx264 FAIL, libsoxr FAIL; the captions need no libass)", () => {
  // (soxr is tried as the voice uses it: a resample of silence that a build without libsoxr refuses)
  const ff = (enc, soxr = true) => fake({ ffmpeg: (args) => (args.includes("-encoders") ? { ok: true, out: enc }
    : args.includes("aresample=48000:resampler=soxr") ? { ok: soxr, out: soxr ? "" : "Requested resampling engine is unavailable" } : { ok: false, out: "" }) });
  const x264 = " V....D libx264              libx264 H.264 / AVC";
  assert.deepEqual(levels(doctor.checkFfmpegBuild(ff(x264))), ["PASS"]);
  assert.deepEqual(levels(doctor.checkFfmpegBuild(ff(" V....D mpeg4  MPEG-4"))), ["FAIL"]);
  const noSoxr = doctor.checkFfmpegBuild(ff(x264, false));
  assert.deepEqual(levels(noSoxr), ["FAIL"]);
  assert.match(noSoxr[0].detail, /no soxr resampler \(libsoxr\): every narration take fails/);
  assert.deepEqual(doctor.checkFfmpegBuild(fake({})), [], "no ffmpeg: its own line fails");
});

test("doctor: the library store counts its core pack, its other files and recipes here, says which are walled or unavailable and when no browser was there to watch the films; the state folder is writable", async () => {
  const lib = tmp("store-lib");
  const files = { "models/m.onnx": { bytes: 1, sha256: "x" }, "repos/r.json.gz": { bytes: 3, sha256: "y" } };
  const items = { "videos/gold-a/": { source: "https://www.instagram.com/p/A/", get: "view", seconds: 9, files: { "contact.jpg": {} } }, "sources/a/1.jpg": { from: "videos/gold-a/", get: "view", at: 1 } };
  const deadFile = path.join(lib, ".unavailable.json");
  const base = { files, items, libraryDir: lib, deadFile, noBrowserAt: () => 0 };
  assert.deepEqual(await doctor.checkStore({ ...base, files: {}, items: {}, at: "" }), { level: "PASS", name: "library store", detail: "the core pack 0 of 0 files, 0 of 0 others here (each comes on a run's first need, 0.00 GB of the cache), 0 of 0 recipes made", fix: "" });
  const unset = await doctor.checkStore({ ...base, at: "" });
  assert.deepEqual([unset.level, unset.detail], ["WARN", "the core pack 0 of 1 files, 0 of 1 others here (each comes on a run's first need, 0.00 GB of the cache), 0 of 2 recipes made, and machine.libraryStore is not set: runs leave the other files out (a reel has no music bed)"]);
  const noCore = await doctor.checkStore({ ...base, at: "https://github.com/CosLynxAI/content-factory/releases/download/library" });
  assert.deepEqual([noCore.level, /the core pack is not all here/.test(noCore.detail), noCore.fix], ["WARN", true, "node run.js --sync-library (npm run library)"]);
  // (the core pack here: the rest is had on a run's first need)
  const cored = tmp("store-lib");
  fs.mkdirSync(path.join(cored, "repos", "r"), { recursive: true });
  fs.writeFileSync(path.join(cored, ".downloaded.json"), JSON.stringify({ "repos/r.json.gz": "y" }));
  base.libraryDir = cored;
  assert.equal((await doctor.checkStore({ ...base, at: "https://github.com/CosLynxAI/content-factory/releases/download/library" })).level, "PASS", "the rest is had on a run's first need");
  const noBrowser = await doctor.checkStore({ ...base, at: "https://github.com/CosLynxAI/content-factory/releases/download/library", noBrowserAt: () => Date.now() - 3600e3 });
  assert.deepEqual([noBrowser.level, /watched in Claude in Chrome .*no browser was connected/.test(noBrowser.detail), /Claude extension connected/.test(noBrowser.fix)], ["WARN", true, true]);
  require("../lib/recipes").markDead("videos/gold-a/", "a sign-in wall", deadFile, { blocked: true });
  const walled = await doctor.checkStore({ ...base, at: "https://github.com/CosLynxAI/content-factory/releases/download/library" });
  assert.deepEqual([walled.level, /1 films' pages asked for a sign-in or a check \(videos\/gold-a\/\): runs read their studies/.test(walled.detail), /log in to the site/.test(walled.fix)], ["WARN", true, true]);
  require("../lib/recipes").markDead("videos/gold-a/", "contact.jpg does not match its recipe", deadFile);
  const gone = await doctor.checkStore({ ...base, at: "https://github.com/CosLynxAI/content-factory/releases/download/library" });
  assert.deepEqual([gone.level, gone.detail], ["WARN", "the core pack 1 of 1 files, 0 of 1 others here (each comes on a run's first need, 0.00 GB of the cache), 0 of 2 recipes made; 1 unavailable, their sources gone (videos/gold-a/): runs pass them over"]);
  assert.match(gone.fix, /tried again a week after/);
  assert.equal(doctor.checkState(tmp("state-ok")).level, "PASS");
  const file = path.join(tmp("state-bad"), "a-file");
  fs.writeFileSync(file, "x");
  assert.equal(doctor.checkState(path.join(file, "state")).level, "FAIL");
});

test("doctor: the lift gate's models are on disk or in the store, and its packages installed; otherwise the agent traces subjects by hand", () => {
  const lib = tmp("lift-lib");
  const rels = Object.values(require("../lib/util/liftguard").MODELS).map((m) => m.rel);
  const all = () => true;
  const listed = Object.fromEntries(rels.map((r) => [r, { bytes: 1, sha256: "x" }]));
  const unlisted = doctor.checkLift({ libraryDir: lib, files: {}, has: all });
  assert.deepEqual([unlisted.level, unlisted.name], ["WARN", "lift gate"]);
  assert.match(unlisted.detail, /models\/birefnet-lite\.onnx and models\/depth-anything-v2-small\.onnx and models\/mobile-sam-encoder\.onnx and models\/sam-mask-decoder\.onnx are neither in the library nor in library\/store\.json: .*by hand, and the depth is a guess/);
  const stored = doctor.checkLift({ libraryDir: lib, files: listed, has: all });
  assert.deepEqual([stored.level, /downloading from the library store: 0 of 4 models here \(0 of 0 MB\)/.test(stored.detail)], ["PASS", true]);
  for (const r of rels) { fs.mkdirSync(path.dirname(path.join(lib, r)), { recursive: true }); fs.writeFileSync(path.join(lib, r), "x"); }
  assert.deepEqual(doctor.checkLift({ libraryDir: lib, files: {}, has: all }), { level: "PASS", name: "lift gate", detail: "the subject, part and depth models are in library/models, and onnxruntime-node is installed", fix: "" });
  const noOrt = doctor.checkLift({ libraryDir: lib, files: {}, has: (m) => m !== "onnxruntime-node" });
  assert.equal(noOrt.level, "WARN");
  assert.match(noOrt.fix, /^npm install \(on an Intel Mac/);
  assert.match(noOrt.detail, /onnxruntime-node does not load here/);
  assert.match(doctor.checkLift({ libraryDir: lib, files: {}, has: () => false }).detail, /sharp is not installed/);
});

test("doctor: a shelf film with its video but no sheet16.jpg, hook.jpg or motion.json is a WARN; nothing is checked while there is no library/shelf.json", () => {
  const lib = tmp("shelf");
  assert.deepEqual(doctor.checkSheets(lib), [], "no shelf yet");
  const film = (slug, files) => { const d = path.join(lib, "videos", slug); fs.mkdirSync(d, { recursive: true }); for (const f of files) fs.writeFileSync(path.join(d, f), "x"); };
  film("with-sheet", ["video.mp4", "sheet16.jpg", "hook.jpg", "motion.json"]);
  film("without-sheet", ["video.mp4"]);
  film("code-only", ["meta.json"]);
  fs.writeFileSync(path.join(lib, "shelf.json"), JSON.stringify({ version: 1, films: [{ slug: "with-sheet" }, { slug: "without-sheet" }, { slug: "code-only" }], negative: [{ slug: "a-negative" }] }));
  const [w] = doctor.checkSheets(lib);
  assert.equal(w.level, "WARN");
  assert.equal(w.detail, "1 shelf film(s) have a video but no sheet16.jpg, hook.jpg, motion.json or (a gold film) breakdown.json: without-sheet (sheet16.jpg, hook.jpg, motion.json)");
  assert.equal(w.fix, "run node run.js --shelf-sheets (commit the motion prints and breakdowns it makes; the sheets come from each film's recipe)");
  film("without-sheet", ["sheet16.jpg", "hook.jpg"]);
  assert.equal(doctor.checkSheets(lib)[0].detail, "1 shelf film(s) have a video but no sheet16.jpg, hook.jpg, motion.json or (a gold film) breakdown.json: without-sheet (motion.json)");
  film("without-sheet", ["motion.json"]);
  assert.deepEqual(levels(doctor.checkSheets(lib)), ["PASS"]);
  fs.writeFileSync(path.join(lib, "shelf.json"), "{ not json");
  assert.deepEqual(levels(doctor.checkSheets(lib)), ["WARN"], "a broken shelf is a WARN too, never a FAIL");
});

test("doctor: a gold film not fully heard (lib/hearing.js fullyHeard: named here, its sound.json, its study's sound written from it) is a WARN on the owner's copy and silent on a buyer's; all heard is a PASS", () => {
  const lib = tmp("heard");
  const gold = (slug, bd, { sound = true, studyHeard = true } = {}) => {
    const d = path.join(lib, "videos", slug);
    fs.mkdirSync(d, { recursive: true });
    if (bd) fs.writeFileSync(path.join(d, "breakdown.json"), JSON.stringify(bd));
    if (sound) fs.writeFileSync(path.join(d, "sound.json"), JSON.stringify({ v: require("../lib/soundRead").V }));
    fs.writeFileSync(path.join(d, "meta.json"), JSON.stringify({ study: { by: "old", heard: studyHeard } }));
  };
  gold("gold-heard-one", { heard: "claude+clap" });
  gold("gold-never-heard", { heard: "" });
  gold("gold-no-breakdown", null);
  gold("gold-no-sound", { heard: "claude+clap" }, { sound: false });
  gold("gold-study-moved", { heard: "claude+clap" }, { studyHeard: false });
  gold("pm-not-gold", { heard: "" });
  assert.deepEqual(doctor.checkHeard(lib, false), [], "a buyer's copy is not told");
  const [w] = doctor.checkHeard(lib, true);
  assert.equal(w.level, "WARN");
  assert.match(w.detail, /^4 of 5 gold films are not fully heard .*: gold-never-heard, gold-no-breakdown, gold-no-sound, gold-study-moved$/);
  assert.match(w.fix, /--shelf-sheets --only <slug> \(names it\), then node run.js --gold-restudy <slug>/);
  for (const s of ["gold-never-heard", "gold-no-breakdown", "gold-no-sound", "gold-study-moved"]) gold(s, { heard: "claude+clap" });
  assert.deepEqual(levels(doctor.checkHeard(lib, true)), ["PASS"]);
});

test("doctor: the two newest reel attempts both failed is a WARN with their errors; an empty ledger says nothing", () => {
  const ledger = (items) => () => ({ items });
  assert.deepEqual(doctor.checkReels(ledger([])), []);
  const day = (d) => `2026-10-${String(d).padStart(2, "0")}T08:00:00.000Z`;
  const items = [
    { key: "reel:a", format: "reel", status: "rendered", createdAt: day(9) },
    { key: "reel:b", format: "reel", status: "failed", error: `the film engine cannot run here: ${"x".repeat(300)}`, createdAt: day(11) },
    { key: "reel:c", format: "reel", status: "skipped", reason: "too thin to teach", createdAt: day(12) },
    { key: "reel:d", format: "reel", status: "failed", error: "the agent's film\nfailed its review", createdAt: day(10) },
  ];
  const [w] = doctor.checkReels(ledger(items));
  assert.equal(w.level, "WARN");
  assert.match(w.detail, /^the last two reels failed: "the film engine cannot run here: x+"; "the agent's film failed its review"; see their job folders' agent\.log$/);
  assert.equal(w.detail.match(/"the film engine[^"]*"/)[0].length, 122, "each error cut to 120 characters");
  const after = [...items, { key: "reel:e", format: "reel", status: "rendered", createdAt: day(13) }];
  assert.deepEqual(doctor.checkReels(ledger(after)).map((r) => [r.level, r.detail]), [["PASS", "the newest reel is rendered"]]);
  assert.deepEqual(levels(doctor.checkReels(ledger(items.slice(0, 2)))), ["PASS"], "one failure after a made reel");
  const [unreadable] = doctor.checkReels(() => { throw new Error("unreadable"); });
  assert.equal(unreadable.level, "WARN");
  // (a ledger removed forgets every reel made and posted: the same sources made again, the daily cap read as empty)
  assert.match(unreadable.fix, /queue\.json\.bak/, "its last good copy is the way back");
  assert.doesNotMatch(unreadable.fix, /\bremove\b/, "never advised away");
});

test("doctor: the Instagram account's type, read by the login check only from the brand's own logged-in profile, the owner's word first; a business account's note says what it loses and how to switch", async () => {
  const sl = require("../lib/siteLogins");
  const reply = (r) => sl.sitesOf({ sites: [{ key: "instagram", state: "in", own: true, ...r }] }).instagram;
  assert.equal(reply({ accountType: "business" }).accountType, "business");
  assert.equal(reply({ accountType: "creator" }).accountType, "creator");
  assert.equal(reply({ accountType: "unknown" }).accountType, undefined, "unknown is not a type");
  assert.equal(reply({ accountType: "business", own: false }).accountType, undefined, "another account's profile says nothing of the brand's");
  assert.equal(sl.sitesOf({ sites: [{ key: "instagram", state: "out", own: true, accountType: "business" }] }).instagram.accountType, undefined);
  assert.match(sl.task("brand"), /"accountType"/);
  assert.match(sl.task("brand"), /Professional dashboard/);
  const seen = (type) => () => ({ sites: { instagram: { state: "in", own: true, ...(type ? { accountType: type } : {}) } } });
  assert.equal(sl.accountType({ said: "", last: seen("business") }), "business", "the login check's word");
  assert.equal(sl.accountType({ said: "creator", last: seen("business") }), "creator", "the owner's word first");
  assert.equal(sl.accountType({ said: "", last: seen("") }), "", "not known");
  assert.equal(sl.accountType({ said: "", last: () => null }), "");
  assert.match(sl.BUSINESS_NOTE, /commercial music library/);
  assert.match(sl.BUSINESS_NOTE, /Account type and tools/);
  assert.match(sl.BUSINESS_NOTE, /Switch to creator account/);
});

test("doctor: the reel-quality switches are one INFO line, naming those turned off", () => {
  const all = Object.fromEntries(require("../lib/checkpoints").QUALITY.map((k) => [k, true]));
  assert.deepEqual(doctor.checkQuality(all), { level: "INFO", name: "reel quality", detail: "every switch on", fix: "" });
  assert.match(doctor.checkQuality({ ...all, aiLabel: false, downloadFilms: false }).detail, /^off: downloadFilms, aiLabel/);
});

test("doctor: the logins, one onboard-skill session on every site; never a FAIL: logged out each says its fallback and what a login gives; the handle is never printed", async () => {
  const sl = require("../lib/siteLogins");
  const all = (state, extra = {}) => ({ at: "2026-10-22T06:00:00.000Z", account: true, sites: Object.fromEntries(sl.SITES.map((s) => [s.key, { state, ...(s.key === "instagram" ? { own: true } : {}), detail: "" }])), ...extra });
  const ok = await doctor.checkLogins({ live: true, check: async () => all("in"), post: true });
  assert.deepEqual(ok.map((l) => l.level), sl.SITES.map(() => "PASS"));
  const out = await doctor.checkLogins({ live: true, check: async () => all("out"), post: true });
  assert.ok(out.every((l) => l.level === "WARN"), "never a FAIL: every site falls back");
  assert.match(out[0].detail, /^logged out: each reel waits on its page for you to post it/);
  assert.match(out[0].fix, /for better results: reels posted for you/);
  assert.match(out.find((l) => l.name === "Pinterest login").detail, /the research reads Pinterest as a logged-out visitor/);
  const other = await doctor.checkLogins({ live: true, check: async () => ({ ...all("in"), sites: { ...all("in").sites, instagram: { state: "in", own: false } } }) });
  assert.match(other[0].detail, /not as the brand account/);
  const none = await doctor.checkLogins({ live: true, check: async () => { throw Object.assign(new Error("the logins session recorded no answer"), { code: "NO_ANSWER" }); }, post: false });
  assert.deepEqual([none.length, none[0].level], [1, "WARN"]);
  assert.match(none[0].fix, /Claude extension/);
  const limit = await doctor.checkLogins({ live: true, check: async () => { throw Object.assign(new Error("usage limit"), { code: "PLAN_LIMIT" }); } });
  assert.match(limit[0].detail, /^not checked/);
  // not live: the last check as saved, with when; none yet, one INFO line
  const last = await doctor.checkLogins({ last: () => all("in") });
  assert.match(last[0].detail, /^logged in \(checked 2026-10-22 06:00\)/);
  assert.equal((await doctor.checkLogins({ last: () => null }))[0].level, "INFO");
  // the task: every site's address; the agent's answer weighed in Node and saved
  const tmp = fs.mkdtempSync(path.join(os.tmpdir(), "logins-"));
  try {
    await withConfig({ "channel.accounts": { instagram: "secret_name" } }, async () => {
      assert.ok(sl.SITES.every((s) => sl.task().includes(s.open("secret_name"))));
      const reply = { browser: "connected", sites: [{ key: "instagram", state: "in", own: true }, { key: "tiktok", state: "out" }, { key: "nope", state: "in" }, { key: "x", state: "maybe" }] };
      const r = sl.record(reply, { file: path.join(tmp, "l.json") });
      assert.deepEqual(Object.keys(r.sites), ["instagram", "tiktok"], "an unknown site or state is dropped");
      assert.deepEqual(sl.saved(path.join(tmp, "l.json")).sites, r.sites);
      assert.ok(!JSON.stringify(sl.lines(r, { posting: true })).includes("secret_name"), "the handle is never printed");
      assert.throws(() => sl.record({ browser: "none" }, { file: path.join(tmp, "n.json") }), /names no site/);
    });
  } finally {
    fs.rmSync(tmp, { recursive: true, force: true });
  }
});

test("doctor: the free space on the state folder's disk, against machine.minFreeGB (a render spools up to 20 GB)", () => {
  const at = (minFreeGB) => ({ ...config, machine: { ...config.machine, minFreeGB } });
  const ok = doctor.checkDisk("D:/state", at(25), () => 46.1e9);
  assert.deepEqual([ok.level, ok.detail], ["PASS", "46.1 GB free on the disk that holds D:/state (a reel needs 25 GB)"]);
  const full = doctor.checkDisk("D:/state", at(25), () => 3e9);
  assert.equal(full.level, "FAIL", "no reel is made with less");
  assert.match(full.detail, /^3\.0 GB free on the disk that holds D:\/state, under machine\.minFreeGB \(25 GB\): no reel is made/);
  assert.match(full.fix, /machine\.stateDir/);
  assert.equal(doctor.checkDisk("D:/state", at(0), () => 3e9).level, "PASS", "no floor");
  assert.equal(doctor.checkDisk("D:/state", at(25), () => null).level, "WARN", "the OS cannot say");
});

test("doctor: memory and GPU are advice only: under 16 GB, an integrated GPU or none with a driver WARN, never FAIL; a GPU the system does not name is left unsaid", () => {
  const GB = 1024 ** 3;
  const at = (platform, out, totalmem = 32 * GB) => doctor.checkMachine(fake({ powershell: { ok: true, out }, system_profiler: { ok: true, out }, lspci: { ok: true, out } }), { platform, totalmem });
  const brief = (lines) => lines.map((r) => `${r.level} ${r.name}`);
  assert.deepEqual(brief(at("win32", "Intel(R) UHD Graphics\r\nNVIDIA GeForce RTX 4050 Laptop GPU\r\n", 15.7 * GB)), ["PASS memory", "PASS GPU"], "a 16 GB laptop with a dedicated GPU");
  assert.match(at("win32", "NVIDIA GeForce RTX 4050 Laptop GPU")[1].detail, /RTX 4050/);
  const small = at("win32", "Intel(R) Iris(R) Xe Graphics", 8 * GB);
  assert.deepEqual(brief(small), ["WARN memory", "WARN GPU"]);
  assert.match(small[0].detail, /^8\.0 GB, under the 16 GB/);
  assert.match(small[1].detail, /integrated GPU/);
  assert.deepEqual(brief(at("win32", "Microsoft Basic Display Adapter")), ["PASS memory", "WARN GPU"]);
  assert.match(at("win32", "Microsoft Basic Display Adapter")[1].detail, /no GPU driver/);
  assert.deepEqual(brief(at("darwin", "Graphics/Displays:\n\n    Apple M2 Pro:\n\n      Chipset Model: Apple M2 Pro\n      Type: GPU\n")), ["PASS memory", "PASS GPU"]);
  assert.deepEqual(brief(at("win32", "Intel(R) Arc(TM) A770 Graphics")), ["PASS memory", "PASS GPU"], "Windows names an Arc card with its (TM)");
  assert.deepEqual(brief(at("linux", "00:02.0 VGA compatible controller: Intel Corporation Alder Lake-P GT2 [Iris Xe Graphics]\n00:1f.3 Audio device: Intel Corporation\n")), ["PASS memory", "WARN GPU"]);
  assert.deepEqual(brief(doctor.checkMachine(fake({}), { platform: "linux", totalmem: 64 * GB })), ["PASS memory"], "no lspci: nothing to say of the GPU");
});

test("doctor: the whole run with a fake machine, and its report", async () => {
  const ffmpeg = (args) => ({ ok: true, out: args.includes("-encoders") ? " V....D libx264  libx264 H.264" : args.includes("-filters") ? " ... ass  V->V  Render ASS subtitles" : "ffmpeg version 7" });
  const { run: _ownProbe, ...engine } = engineParts(); // the whole run's probe answers for bun
  const run = fake({ ffmpeg, ffprobe: { ok: true, out: "ffprobe version 7" }, bun: { ok: true, out: "1.3.0" }, claude: { ok: true, out: "2.1.287 (Claude Code)" } });
  const deps = { probe: run, node: "24.0.0", chrome: { reachable: async () => true, program: () => "" }, stateDir: tmp("doctor-state"), engine, libraryDir: tmp("doctor-library"), store: { files: {} }, ledger: () => ({ items: [] }) };
  const results = await doctor.runDoctor({ env: { OPENROUTER_API_KEY: "x" }, deps });
  const names = results.map((r) => r.name);
  assert.deepEqual(names.slice(0, 2), ["channel", "platform length"], "what this setup makes and whether its reels fit its platforms, first");
  for (const n of ["Node.js", "ffmpeg", "ffmpeg build", "ffprobe", "bun", "engine/node_modules", "Google Chrome", "engine fonts", "claude CLI", "voice", "library store", "state folder", "config.js"]) assert.ok(names.includes(n), n);
  assert.ok(!names.includes("Instagram login") && names.includes("logins"), "no session unless asked: the last check, none yet");
  assert.ok(!names.includes("shelf sheets") && !names.includes("last reels"), "no shelf and an empty ledger: nothing to say");
  assert.deepEqual(levels(results.filter((r) => ["bun", "engine/node_modules", "Google Chrome", "engine fonts"].includes(r.name))), ["PASS", "PASS", "PASS", "PASS"]);
  const text = doctor.report(results);
  assert.match(text, /^PASS {2}Node\.js: 24\.0\.0$/m);
  assert.match(doctor.report([{ level: "WARN", name: "x", detail: "y", fix: "z" }]), /^WARN {2}x: y\n {6}fix: z/m, "a fix under each WARN");
  assert.match(text, /\d+ passed, \d+ warning\(s\), \d+ failure\(s\)\.?/);
  const failed = doctor.report([{ level: "FAIL", name: "x", detail: "y", fix: "z" }]);
  assert.match(failed, /fix the FAIL lines before a run/);
});

test("config.js channel.accounts: optional, one handle per known platform, each a handle or empty", () => {
  const problems = (accounts) => {
    const c = structuredClone(config);
    c.channel.accounts = accounts;
    return doctor.configProblems(c).filter((p) => p.path.startsWith("channel.accounts")).map((p) => p.problem);
  };
  for (const ok of [undefined, {}, { instagram: "the_channel", tiktok: "@the-channel", youtube: "", x: "the_channel", linkedin: "the-company" }]) assert.deepEqual(problems(ok), [], JSON.stringify(ok));
  for (const [bad, says] of [["the_channel", /\{ instagram, tiktok, youtube, x, linkedin \}/], [{ mastodon: "x" }, /"mastodon" is not one of them/], [{ instagram: "the-channel" }, /instagram as "" or a handle \(letters, digits/], [{ x: "https://x.com/a" }, /x as "" or a handle/], [{ tiktok: 3 }, /tiktok/]]) {
    const got = problems(bad);
    assert.equal(got.length, 1, JSON.stringify(bad));
    assert.match(got[0], says);
  }
});

test("doctor: the measure's person finder passes when it runs, and warns with its fix when onnxruntime-node or its model is missing", () => {
  const { checkPerson } = require("../lib/doctor");
  assert.equal(checkPerson({ available: () => true }).level, "PASS");
  const w = checkPerson({ available: () => false });
  assert.equal(w.level, "WARN");
  assert.match(w.detail, /selfie-segmentation\.onnx/);
});

test("the forms' own shape: every shipped form passes, and a delivery field that is missing or not one of its values is a FAIL naming it", () => {
  const { FORMS } = require("../lib/forms");
  assert.deepEqual(doctor.formShapeProblems(), []);
  const bad = doctor.formShapeProblems({ launch: { ...FORMS.launch, voice: "loud", frames: ["16:9", "21:9"], seconds: [30, 31], firstPerson: true, hook: undefined, shelf: "" } });
  assert.deepEqual(bad.map((p) => p.path).sort(), ["forms.launch.firstPerson", "forms.launch.frames", "forms.launch.hook", "forms.launch.seconds", "forms.launch.shelf", "forms.launch.voice"]);
  assert.ok(bad.every((p) => p.level === "FAIL"));
});

test("the doctor reads config.voice.local.voices: a Kokoro voice or a blend per narrator", () => {
  const doctor = require("../lib/doctor");
  const local = (voices) => doctor.configProblems({ voice: { local: { model: "", voices, hear: "" } } }, { voice: doctor.SCHEMA.voice }).filter((p) => /voices/.test(p.path));
  assert.deepEqual(local(require("../config").voice.local.voices), [], "the shipped cast passes");
  assert.equal(local({ adam: "am_fenrir", eric: { a: "am_fenrir", b: "am_puck", mix: 0.2 } }).length, 0);
  assert.equal(local({ adam: "Fenrir" }).length, 1, "a name that is not Kokoro's");
  assert.equal(local({ adam: { a: "am_fenrir", b: "am_puck", mix: 2 } }).length, 1, "a mix past 1");
});

test("config.js channel.brand: a channel set up with a kit of one colour and no faces is a WARN that says how to fill it; a kit with faces, or a copy not set up yet, is none", () => {
  const brandWarn = (change, setUp = true) => {
    const c = structuredClone(config);
    c.channelFile = { data: setUp ? {} : null };
    change(c.channel);
    return doctor.configProblems(c).filter((p) => p.path === "channel.brand").map((p) => p.problem);
  };
  const [one] = brandWarn((ch) => { ch.brand = { palette: [{ hex: "#A855F7", role: "accent" }] }; ch.product = { ...ch.product, logo: "" }; });
  assert.match(one, /^the brand kit is one colour with no faces and no logo: .*Channel page.*send its fonts and logo$/);
  assert.match(brandWarn((ch) => { ch.brand = { palette: [{ hex: "#A855F7", role: "accent" }] }; ch.product = { ...ch.product, logo: "lib/studio/public/icon.svg" }; })[0], /one colour with no faces: .*send its fonts$/, "the product's own logo is a mark");
  assert.deepEqual(brandWarn((ch) => { ch.brand = { palette: [{ hex: "#A855F7", role: "accent" }] }; }, false), [], "a copy not set up yet");
  assert.deepEqual(brandWarn((ch) => { ch.brand = { palette: [{ hex: "#A855F7", role: "accent" }, { hex: "#111111", role: "ink" }] }; }).filter((p) => /brand kit is/.test(p)), [], "two colours");
  const face = { family: "Schibsted Grotesk", file: "brand/fonts/SchibstedGrotesk-700.ttf", weight: 700 };
  const three = [{ hex: "#7C3AED", role: "accent" }, { hex: "#0A0A0A", role: "ground" }, { hex: "#FAFAFA", role: "ink" }];
  assert.match(brandWarn((ch) => { ch.brand = { palette: three, faces: {} }; })[0], /^the brand kit has no face: .*faces\.text/, "no face says what to set");
  assert.match(brandWarn((ch) => { ch.brand = { palette: three.slice(1), faces: { text: face } }; })[0], /^the brand kit has no accent colour: .*role "accent"/, "no accent");
  assert.match(brandWarn((ch) => { ch.brand = { palette: three.slice(1), faces: {} }; })[0], /no accent colour and no face/);
  assert.deepEqual(brandWarn((ch) => { ch.brand = { palette: three, faces: { text: face } }; }).filter((p) => /brand kit has/.test(p)), [], "accent and a face: no warning");
});

test("doctor: the install token line is a WARN with the fix when FACTORY_STORE_KEY is empty, a PASS when set, and never shows the value", () => {
  const empty = doctor.checkToken({ FACTORY_STORE_KEY: " " })[0];
  assert.deepEqual([empty.level, empty.name, empty.fix], ["WARN", "install token", "npm run setup"]);
  const set = doctor.checkToken({ FACTORY_STORE_KEY: "secret-token" })[0];
  assert.equal(set.level, "PASS");
  assert.ok(!JSON.stringify(set).includes("secret-token"));
});
