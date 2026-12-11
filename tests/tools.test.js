// The toolbox (lib/tools): node run.js <verb>, each verb printing up to 12 KB (the rest in a file it names) plus paths, one calls.jsonl row
// with its units, metered by config.js budgets.tools; TOOLS.md generated from the verbs; a session runs the verbs and no
// other run.js command.
const { withConfig } = require("./_env");
const test = require("node:test");
const assert = require("node:assert/strict");
const fs = require("node:fs");
const path = require("node:path");
const { spawnSync } = require("node:child_process");

const tools = require("../lib/tools");
const { VERBS } = require("../lib/tools/verbs");
const config = require("../config");
const { tmp } = require("./_fixtures");

const ROOT = path.resolve(__dirname, "..");
const slash = (f) => path.resolve(f).split(path.sep).join("/");

// Each verb's own shape (usage, meter, units) with its work stubbed: a long answer and a file (a verb makes no model call).
for (const [name, v] of Object.entries(VERBS)) {
  test(`toolbox verb ${name}: 12 KB printed, the rest named, plus its paths, a calls.jsonl row, ${v.meter ? "refused past its budget" : "never metered"}`, async (tt) => {
    const ws = tmp(`tools-${name}`);
    tt.after(() => tools._set(null));
    tools._set({ [name]: { ...v, units: v.units && (() => 100), run: async () => { fs.writeFileSync(path.join(ws, "made.txt"), "x"); return { text: "y".repeat(tools.OUT_BYTES + 5000), files: ["made.txt"], units: v.meter === "calls" ? undefined : 100 }; } } });
    const out = [];
    assert.equal(await tools.run(name, ["a b"], { ws, print: (s) => out.push(s) }), 0);
    const [shown] = out;
    assert.ok(Buffer.byteLength(shown) < tools.OUT_BYTES + 800, `${Buffer.byteLength(shown)} bytes`);
    assert.ok(shown.endsWith(`CUT at 12 KB of 17 KB: Read the rest (the whole output: ${slash(path.join(ws, "tools", `${name}-1.txt`))})\nfile: ${slash(path.join(ws, "made.txt"))}`), shown.slice(-300));
    assert.equal(fs.readFileSync(path.join(ws, "tools", `${name}-1.txt`), "utf8").length, tools.OUT_BYTES + 5001);
    const [row] = tools.calls(ws);
    assert.deepEqual([row.verb, row.args, row.ok, row.files, "usd" in row], [name, ["a b"], true, ["made.txt"], false]);
    if (!v.meter) return;
    const budget = config.budgets.tools[name];
    assert.ok(Number.isInteger(budget), `config.js budgets.tools.${name}`);
    // (spent: the calls already made fill the budget)
    fs.writeFileSync(path.join(ws, "calls.jsonl"), `${JSON.stringify({ verb: name, units: budget })}\n`.repeat(v.meter === "calls" ? budget : 1));
    const said = [];
    assert.equal(await tools.run(name, [], { ws, print: (s) => said.push(s) }), 2);
    assert.match(said[0], new RegExp(`^${name} refused: its budget for this make is spent \\(config\\.js budgets\\.tools\\.${name}`));
  });
}

test("toolbox: a path a verb takes is inside its folder, never out of it nor on another drive", () => {
  const { within } = require("../lib/util/paths");
  const root = path.resolve(tmp("tools-within"));
  assert.deepEqual([within(root, path.join(root, "out", "a.mp4")), within(root, root), within(root, path.join(root, "..", "x.mp4")), within(root, path.join(root, "..x.mp4"))], [true, false, false, true]);
  if (process.platform === "win32") assert.equal(within("C:\\ws", "D:\\x\\a.mp3"), false, "another drive is outside");
});

test("toolbox voice: an audition spends the characters it is metered at; a take the cache held spends none", async (tt) => {
  const voice = require("../lib/voice"), board = require("../lib/boardSound");
  const [audition, take] = [voice.auditionHook, board.take];
  tt.after(() => { voice.auditionHook = audition; board.take = take; });
  const job = tmp("tools-voice"), ws = path.join(job, "agent-pdoom"), sb = { scenes: [{ voiceover: "Your cache lies to you." }, { voiceover: "Here is why it does that." }] };
  fs.mkdirSync(ws, { recursive: true });
  fs.writeFileSync(path.join(job, "storyboard.json"), JSON.stringify(sb));
  voice.auditionHook = async () => ({ takes: [], ties: [], dir: path.join(ws, "audition") });
  board.take = async () => ({ voice: { seconds: 3, voice: "liam", provider: "elevenlabs", file: "voice.wav", manifestFile: "voice.json" }, cached: true, settled: { seconds: 3, sb }, long: "" });
  const said = [], print = (s) => said.push(s);
  // (a picture scene names its hero: a piece in the workspace, or a drawn one's chosen.md thing; one not in hand is named before the take)
  const pictured = { scenes: [{ ...sb.scenes[0], what: "the stale page", hero: "media/stale.png" }, { ...sb.scenes[1], what: "the cache's own log", hero: "the cache log" }, { voiceover: "And then?" }, { voiceover: "So.", what: "the fix", hero: "a drawn diagram" }] };
  fs.writeFileSync(path.join(job, "storyboard.json"), JSON.stringify(pictured));
  const fj = require("../lib/filmJudge");
  assert.deepEqual(fj.heroless(job).away, ['scene 1: "media/stale.png"', 'scene 2: "the cache log"', 'scene 4: "a drawn diagram"'], "named but not in hand: the audition says so before the take");
  fs.mkdirSync(path.join(ws, "media"), { recursive: true });
  fs.writeFileSync(path.join(ws, "media", "stale.png"), "x");
  fs.mkdirSync(path.join(ws, "out"), { recursive: true });
  fs.writeFileSync(path.join(ws, "out", "chosen.md"), "- the cache log: a scout could not get it (it is private)\n- the drawn line about the cache logic\n");
  assert.deepEqual(fj.heroless(job).away, ['scene 4: "a drawn diagram"'], "a piece in hand, or drawn with its reason, by its thing");
  fs.writeFileSync(path.join(job, "storyboard.json"), JSON.stringify(sb));
  fs.rmSync(path.join(ws, "calls.jsonl"), { force: true });
  assert.equal(await tools.run("voice", ["audition"], { ws, print }), 0);
  assert.equal(await tools.run("voice", ["take"], { ws, print }), 0);
  assert.equal(await tools.run("voice", ["take"], { ws, print }), 0, "a re-voice is never blocked");
  const [heard, taken] = tools.calls(ws);
  assert.ok(heard.units > 0 && heard.units === await VERBS.voice.units(["audition"], { ws }), `an audition spends ${heard.units}`);
  assert.equal(taken.units, 0, "the cache held the take: nothing was spent");
});

test("toolbox: an unknown verb and a tool's refusal exit 2; a failure exits 1 and is still logged", async (tt) => {
  const ws = tmp("tools-codes");
  tt.after(() => tools._set(null));
  assert.equal(await tools.run("nope", [], { ws, print: () => {} }), 2);
  tools._set({ a: { line: "a", run: async () => { throw Object.assign(new Error("not written: 2 problem(s)\n- one\n- two"), { refused: true }); } }, b: { line: "b", run: async () => { throw new Error("broke"); } }, c: { line: "c", units: async () => { throw new Error("bad\n- why"); }, run: async () => ({ text: "" }) } });
  const said = [];
  assert.equal(await tools.run("a", [], { ws, print: (s) => said.push(s) }), 2);
  assert.equal(await tools.run("c", [], { ws, print: (s) => said.push(s) }), 1);
  assert.deepEqual(said, ["a failed: not written: 2 problem(s)\n- one\n- two", "c failed: bad\n- why"], "every problem a failure names reaches the agent");
  const out = [];
  assert.equal(await tools.run("b", [], { ws, print: (s) => out.push(s) }), 1);
  assert.equal(out[0], "b failed: broke");
  assert.deepEqual(tools.calls(ws).map((c) => [c.verb, c.ok]), [["a", false], ["b", false]]);
});

test("toolbox: a verb run by hand outside any workspace never writes into the current folder: no calls.jsonl, its long output under the state folder", async (tt) => {
  const here = tmp("tools-by-hand"), cwd = process.cwd(), env = process.env.FACTORY_WORKSPACE;
  tt.after(() => { tools._set(null); process.chdir(cwd); if (env === undefined) delete process.env.FACTORY_WORKSPACE; else process.env.FACTORY_WORKSPACE = env; });
  delete process.env.FACTORY_WORKSPACE;
  process.chdir(here);
  tools._set({ long: { line: "long", run: async () => ({ text: "y".repeat(tools.OUT_BYTES + 10) }) } });
  const out = [];
  assert.equal(await tools.run("long", [], { print: (s) => out.push(s) }), 0);
  assert.deepEqual(fs.readdirSync(here), [], "nothing in the current folder");
  const file = /Read the rest \(the whole output: (.+)\)$/.exec(out[0])?.[1];
  assert.ok(path.isAbsolute(file) && !file.includes("\\"), "the path is absolute with forward slashes");
  assert.ok(file && fs.existsSync(path.resolve(here, file)) && path.resolve(here, file).startsWith(path.join(config.machine.stateDir, "tools")), out[0].slice(-200));
});

test("toolbox: TOOLS.md is what node run.js help --write makes of the verbs, each marked with its skills; a skill session's help lists only its own (edit lib/tools/verbs.js, then regenerate)", () => {
  assert.equal(fs.readFileSync(tools.TOOLS_MD, "utf8").replace(/\r\n/g, "\n"), tools.toolsMd());
  for (const name of Object.keys(VERBS)) assert.ok(tools.toolsMd().includes(`\`node run.js ${name}\``), name);
  assert.match(tools.toolsMd(), /- `node run\.js market` .*\(skills: research\)\n/);
  const ds = require("../lib/directorSession");
  for (const skill of ["prep", "build", "research", "onboard", "post"]) {
    const listed = [...tools.index("node run.js", skill).matchAll(/^- `node run\.js (\S+)`/gm)].map((m) => m[1]);
    assert.deepEqual(listed, ds.verbsOf(skill), skill);
  }
  assert.equal(ds.sessionEnv(tmp("tools-env"), "research").FACTORY_SKILL, "research", "a session's help knows its skill");
});

test("toolbox: free verbs run for real through run.js; stdout holds the answer and never a log line", () => {
  // (a workspace the environment names is a job's or a task's under the state folder)
  const ws = path.join(config.machine.stateDir, "jobs", path.basename(tmp("tools-real")), "agent-pdoom");
  fs.mkdirSync(ws, { recursive: true });
  const env = { ...process.env, FACTORY_STATE_DIR: config.machine.stateDir };
  const r = spawnSync(process.execPath, [path.join(ROOT, "run.js"), "shelf", "open", "no-such-film"], { cwd: ws, env: { ...env, FACTORY_WORKSPACE: ws }, encoding: "utf8", windowsHide: true });
  assert.equal(r.status, 2, r.stderr);
  assert.match(r.stdout, /^shelf failed: no shelf film "no-such-film"/);
  assert.equal(tools.calls(ws)[0].verb, "shelf");
  // (a workspace aimed anywhere else is refused before the verb runs; in a session, an emptied one never lets help --write through)
  for (const aimed of [tmp("tools-elsewhere")]) {
    const x = spawnSync(process.execPath, [path.join(ROOT, "run.js"), "shelf", "open", "no-such-film"], { cwd: ws, env: { ...env, FACTORY_WORKSPACE: aimed }, encoding: "utf8", windowsHide: true });
    assert.equal(x.status, 2, aimed);
    assert.match(x.stdout, /^shelf refused: FACTORY_WORKSPACE \(.*\) is no job's workspace or task's folder under /);
  }
  const write = spawnSync(process.execPath, [path.join(ROOT, "run.js"), "help", "--write"], { cwd: ws, env: { ...env, FACTORY_WORKSPACE: "", FACTORY_SKILL: "build" }, encoding: "utf8", windowsHide: true });
  assert.equal(write.status, 2);
  assert.match(write.stdout, /help --write is the owner's/);
  // (a library log line goes to stderr: a caller of watch.js or a verb reads only the answer)
  const log = spawnSync(process.execPath, ["-e", `const l = require(${JSON.stringify(path.join(ROOT, "lib/util/log"))}); l.toStderr(); l.logger.info("a log line"); console.log("the answer")`], { encoding: "utf8", windowsHide: true, env: { ...process.env, NODE_TEST_CONTEXT: "child" } });
  assert.equal(log.stdout, "the answer\n");
  assert.match(log.stderr, /a log line/);
});

test("toolbox: a film's sessions, Prep and Build, run their own verbs and no other run.js command: never posting, a make, a cycle or setup", () => {
  const RUN = "node run.js", ds = require("../lib/directorSession");
  for (const skill of ["prep", "build"]) {
    const args = ds.sessionArgs(tmp(`tools-session-${skill}`), skill);
    const allowed = args.slice(args.indexOf("--allowedTools") + 1, args.indexOf("--disallowedTools"));
    const rules = allowed.filter((t) => t.startsWith(`Bash(${RUN} `)).map((t) => t.slice(5, -1).replace(/:\*$/, ""));
    assert.deepEqual(rules.sort(), [...ds.verbsOf(skill), "help"].map((v) => `${RUN} ${v}`).sort(), skill);
    for (const v of ["market", "stats", "logins", "idea"]) assert.ok(!rules.includes(`${RUN} ${v}`), `${v} is another skill's verb`);
    assert.ok(allowed.filter((t) => t.includes("run.js")).every((t) => rules.some((r) => t === `Bash(${r}:*)`)), "no command sets its own workspace: the launcher sets it");
    for (const cmd of ["--publish", "--make x", "--sync-library", "--studio", "--app-login", "--new-studio-key", "--store-upload", "--hold 1"]) {
      assert.ok(!rules.some((r) => `${RUN} ${cmd}`.startsWith(`${r} `) || `${RUN} ${cmd}` === r), `${skill}: ${cmd}`);
    }
    // (Prep and Build: verbs and gates only, no free shell)
    assert.ok(!allowed.some((t) => /^Bash\((ls|mkdir|npm|npx|node -e)/.test(t)), skill);
  }
  assert.ok(!Object.keys(VERBS).some((v) => /publish|post|make|cycle|setup|sync|studio|login$/.test(v)), "no posting or setup verb (logins only records what onboard read)");
});

test("toolbox: a session runs help (one verb's whole doc), never help --write (the factory's own TOOLS.md)", () => {
  const ws = tmp("tools-help");
  const run = (...a) => spawnSync(process.execPath, [path.join(ROOT, "run.js"), "help", ...a], { cwd: ws, env: { ...process.env, FACTORY_WORKSPACE: ws }, encoding: "utf8", windowsHide: true });
  const lift = run("lift");
  assert.equal(lift.status, 0, lift.stderr);
  for (const flag of ["--box", "--point", "--part", "--poly", "--at", "--as", "--track", "--follow", "--camera"]) assert.ok(lift.stdout.includes(flag), flag);
  const write = run("--write");
  assert.equal(write.status, 2);
  assert.match(write.stdout, /help --write is the owner's/);
});

test("toolbox judge: film writes the one look's task (no model call), record reads its answer into the verdict: its defects first, its scores a record, never a round", async (tt) => {
  const fj = require("../lib/filmJudge");
  const pack = fj.pack;
  tt.after(() => { fj.pack = pack; });
  const ws = tmp("tools-judge");
  fs.mkdirSync(path.join(ws, "out"), { recursive: true });
  fs.writeFileSync(path.join(ws, "reel.mp4"), "x");
  fs.writeFileSync(path.join(ws, "storyboard.json"), JSON.stringify({ form: "launch" }));
  fs.writeFileSync(path.join(ws, "out", "beats.json"), JSON.stringify([{ id: "b1-hook", from: 0, to: 2.4 }, { id: "b2", from: 2.4, to: 6 }]));
  fj.pack = async (video, dir) => { fs.mkdirSync(dir, { recursive: true }); fs.writeFileSync(path.join(dir, "info.txt"), "FILM"); };
  const out = [];
  const print = (s) => out.push(s);
  const answer = (overall, ai, causes = []) => JSON.stringify({ axes: Object.fromEntries(require("../lib/filmJudge").AXES.map((a) => [a, { score: ai, evidence: "e" }])), overall, root_causes: causes });
  const c4 = path.join(ws, "out", "c4"), slash = (f) => f.split(path.sep).join("/");

  const looksDir = slash(path.join(require("../lib/util/paths").STATE_DIR, "looks"));
  // (what the maker excused rides in the task: a beat's left-out piece, the director's kept finding)
  fs.mkdirSync(path.join(ws, "out", "beats", "b2"), { recursive: true });
  fs.writeFileSync(path.join(ws, "out", "beats", "b2", "notes.md"), "## built\n\nleft out: stock.jpg: a stock photo\n");
  fs.writeFileSync(path.join(ws, "direction.md"), "- **Measured and kept:**\n  - a landing rate of 0.62/s suits a calm explainer\n");
  assert.equal(await tools.run("judge", ["film"], { ws, print }), 0);
  assert.deepEqual(JSON.parse(fs.readFileSync(path.join(c4, "task-1.json"), "utf8")).beats, [{ id: "b1-hook", from: 0, to: 2.4 }, { id: "b2", from: 2.4, to: 6 }], "out/beats.json's times");
  const [, folder] = /; the task (.+)\/task\.md\./.exec(out[0]) || [];
  assert.match(out[0], /^film pass 1: the pack .*\/pack\/; the task .*\/task\.md\./);
  assert.ok(folder.startsWith(`${looksDir}/`) && !folder.includes("tools-judge"), "the judge's folder never names the film");
  const named = `${folder}/look-1-1.json`, look = named.split("/").join(path.sep);
  assert.equal((out[0].match(/^- Read /gm) || []).length, 1, "one look");
  assert.ok(out[0].includes(`- Read ${folder}/task.md and follow it. Write your JSON answer to ${named}.`));
  assert.ok(out[0].includes("An agent with no subagents runs instead: node run.js judge look --gate film"));
  assert.ok(out[0].includes(`Then: node run.js judge record ${named}`));
  assert.ok(!fs.existsSync(path.join(c4, "cut-1.mp4")), "no cut kept for a later round");
  const task = fs.readFileSync(path.join(folder, "task.md"), "utf8");
  assert.ok(task.startsWith(fs.readFileSync(fj.SKILL, "utf8").replace(/^---\r?\n[\s\S]*?\r?\n---\r?\n/, "").trim()), "the film-judge skill's body first: a judge with no subagent reads its instructions there");
  assert.match(task, /THE FILM to judge is in the folder .*\/pack\/ \(a product launch film\)[\s\S]*THE BEATS \(id: from-to s\): b1-hook: 0-2\.4, b2: 2\.4-6\b/);
  assert.match(task, /THE MAKER EXCUSED THESE [^\n]*see whether you agree:\n- b2 2\.4-6\.0 s, its notes: left out: stock\.jpg: a stock photo\n- the maker's direction notes: Measured and kept: a landing rate of 0\.62\/s suits a calm explainer\n/);
  // record: the answer checked first, then its defects by beat and its scores recorded, the next step the director's
  assert.equal(await tools.run("judge", ["record", look], { ws, print }), 2, "no answer yet");
  fs.writeFileSync(look, "I could not open the pack.");
  assert.equal(await tools.run("judge", ["record", look], { ws, print }), 2, "an answer with no score");
  fs.writeFileSync(look, answer(7.5, 5, [{ rank: 1, at: "1", cause: "a bare title card", fix: "show the real feed" }]));
  assert.equal(await tools.run("judge", ["record", look], { ws, print }), 0);
  assert.equal(out.at(-1), `film pass 1: 1 defect:\n- b1-hook (1): a bare title card FIX: show the real feed\nRecorded with the reel: overall 6, ai_look 5 (the judge is uncalibrated for this version: no rated reel it judged); never a round or a hold.\nThen: fix what is worth fixing in the time left (render what changed, film join, sound, check), then the caption (node run.js caption).\nfile: ${slash(path.join(ws, "out/c4/verdict-1.json"))}`);
  const v = JSON.parse(fs.readFileSync(path.join(c4, "verdict-1.json"), "utf8"));
  assert.deepEqual([v.kind, v.round, v.looks.map((l) => l.file)], ["film", 1, ["look-1-1.json"]]);
  assert.deepEqual([v.judge.agent, v.judge.fresh, v.judge.independent], ["Claude Code", true, false], "what the look ran on is in the verdict, and that it is the maker's own agent");
  assert.ok(fs.existsSync(path.join(c4, "look-1-1.json")) && !fs.existsSync(folder), "the answer kept beside the verdict, its folder gone");
  assert.equal(await tools.run("judge", ["record", look], { ws, print }), 2, "pass 1's answer never counts for pass 2");
  // a second pass is the director's call, never refused; an agent with no subagents has the look answered by a fresh session
  assert.equal(await tools.run("judge", ["film"], { ws, print }), 0);
  const [, filmFolder] = /; the task (.+)\/task\.md\./.exec(out.at(-1)) || [];
  const ds = require("../lib/directorSession"), judgeLook = ds.judgeLook, asked = [];
  tt.after(() => { ds.judgeLook = judgeLook; });
  ds.judgeLook = async (f, o) => { asked.push([f, o.dirs.includes(path.join(f, "pack"))]); return answer(9, 8.5); };
  assert.equal(await tools.run("judge", ["look", "--gate", "film"], { ws, print }), 0);
  assert.deepEqual(asked, [[filmFolder.split("/").join(path.sep), true]], "a fresh session on the pass's folder");
  assert.match(out.at(-1), /^film pass 2: 1 look asked of a fresh blind session\n- look-2-1\.json: answered\nThen: node run.js judge record /);
  for (const gate of ["stills", "board"]) assert.equal(await tools.run("judge", ["look", "--gate", gate], { ws, print }), 2, "the film is the only gate");
  assert.equal(await tools.run("judge", ["record", path.join(filmFolder, "look-2-1.json")], { ws, print }), 0);
  assert.match(out.at(-1), /^film pass 2: 0 defects\nRecorded with the reel: overall 9, ai_look 8\.5 /);
  // (refused: no such kind, beats that are not [{ id, from, to }], a film outside the job, nothing to record, an answer outside a pass's folder)
  fs.writeFileSync(path.join(ws, "bad.json"), JSON.stringify([{ id: "b1" }]));
  for (const args of [["cut"], ["stills"], ["film", "--beats", "bad.json"], ["film", "../elsewhere.mp4"], ["record"], ["record", path.join(ws, "bad.json")]]) assert.equal(await tools.run("judge", args, { ws, print }), 2, args.join(" "));
});

test("toolbox research: a feed the page reader refuses is read as its items, each its title, day and address; nothing readable is said so", async (tt) => {
  const ws = fs.mkdtempSync(path.join(require("../lib/util/paths").STATE_DIR, "research-feed-")), pf = require("../lib/util/pageFetch"), out = [], print = (s) => out.push(s);
  tt.after(() => fs.rmSync(ws, { recursive: true, force: true }));
  tt.mock.method(pf, "fetchPage", async () => null);
  const rss = "<rss><channel><title>A Feed</title><item><title><![CDATA[Captions now auto-translate]]></title><link>https://news.example.com/a</link><pubDate>Sat, 28 Nov 2026 10:00:00 GMT</pubDate></item></channel></rss>";
  const atom = "<feed><title>An Atom</title><entry><title>Reels get 3 min</title><link href=\"https://news.example.com/b\"/><updated>2026-11-27T09:00:00Z</updated></entry></feed>";
  tt.mock.method(pf, "getRaw", async (u) => ({ text: u.endsWith("rss") ? rss : u.endsWith("atom") ? atom : "<html>no feed</html>" }));
  assert.equal(await tools.run("research", ["https://news.example.com/rss", "https://news.example.com/atom", "https://news.example.com/none"], { ws, print }), 0);
  const read = (u) => fs.readFileSync(require("../lib/research").researchFile(ws, u), "utf8");
  assert.equal(read("https://news.example.com/rss"), "# A Feed\n\nhttps://news.example.com/rss\n\n- Captions now auto-translate (Sat, 28 Nov 2026 10:00:00 GMT): https://news.example.com/a\n");
  assert.equal(read("https://news.example.com/atom"), "# An Atom\n\nhttps://news.example.com/atom\n\n- Reels get 3 min (2026-11-27T09:00:00Z): https://news.example.com/b\n");
  assert.match(out.join("\n"), /- https:\/\/news\.example\.com\/none: nothing worth reading there/);
});

test("toolbox research: a docs page reads from its article, not its site menu (said what was left out); an FAQ's hidden answers and its sources' links kept; its pictures and videos listed by address for grab --from", async (tt) => {
  const ws = fs.mkdtempSync(path.join(require("../lib/util/paths").STATE_DIR, "research-docs-")), pf = require("../lib/util/pageFetch"), out = [], print = (s) => out.push(s);
  tt.after(() => fs.rmSync(ws, { recursive: true, force: true }));
  const page = "https://help.example.com/app/remove-tool.html";
  const menu = `<div class="toc"><ul>${Array.from({ length: 30 }, (_, i) => `<li><a href="/app/page-${i}.html">Menu topic number ${i}</a></li>`).join("")}</ul></div>`;
  const sources = `<ul>${["a.example.org", "b.example.net", "c.example.com", "d.example.io"].map((h) => `<li><a href="https://${h}/study">A study on ${h}</a></li>`).join("")}</ul>`;
  const html = `<html><head><meta property="og:image" content="/img/hero.jpg"></head><body><main>${menu}<h1>Remove distractions with the Remove tool</h1>
<p>${"The Remove tool brushes away an object and fills the area with generated content that blends in. ".repeat(4)}</p>
<img src="data:image/png;base64,AAAA"><img src="/icons/i.svg" width="24" height="24" alt="icon">
<img srcset="/img/step-600.jpg 600w, /img/step-1200.jpg 1200w" src="/img/step-600.jpg" alt="The brush over a boat">
<video poster="/img/demo.jpg"><source src="https://cdn.example.com/demo.mp4"></video>
<button aria-expanded="false" aria-controls="faq-1">Can I turn the label off for my photos?</button><div id="faq-1" aria-hidden="true"><p>No. The metadata is attached by law whenever a generative tool is used in the edit.</p></div>
${sources}</main></body></html>`;
  const got = pf.extractHtml(html, page);
  assert.ok(!/Menu topic/.test(got.text) && /^## Remove distractions/.test(got.text), "the article first, the site menu left out");
  assert.equal(got.cut, "1 menu(s) left out (lists of 30 links into the site)");
  assert.match(got.text, /## Can I turn the label off for my photos\?\nNo\. The metadata is attached by law/, "an accordion's question and its hidden answer");
  assert.match(got.text, /A study on a\.example\.org/, "a list of links out (its sources) stays");
  const index = pf.extractHtml(`<main><h1>Release notes</h1><ul>${Array.from({ length: 12 }, (_, i) => `<li><a href="/notes/v${i}.html">Release notes for version ${i} of the desktop app</a></li>`).join("")}</ul></main>`, page);
  assert.ok(!index.cut && /version 11 of the desktop app/.test(index.text), "a page that is only its links (an index) keeps them");
  tt.mock.method(pf, "fetchPage", async (u) => ({ url: u, title: "Remove tool", text: got.text, links: [], cut: got.cut, media: [{ src: "https://help.example.com/img/hero.jpg", kind: "image" }, { src: "https://help.example.com/img/step-1200.jpg", kind: "image", w: 1200, alt: "The brush over a boat" }] }));
  assert.equal(await tools.run("research", [page], { ws, print }), 0);
  const saved = fs.readFileSync(require("../lib/research").researchFile(ws, page), "utf8");
  assert.match(saved, /^# Remove tool\n\nhttps:\/\/help\.example\.com\/app\/remove-tool\.html\n\[1 menu\(s\) left out \(lists of 30 links into the site\)\]\n\n## Remove distractions/);
  assert.match(saved, /## The page's pictures and videos: grab <file address> <out> --from https:\/\/help\.example\.com\/app\/remove-tool\.html\n- image https:\/\/help\.example\.com\/img\/hero\.jpg\n- image https:\/\/help\.example\.com\/img\/step-1200\.jpg 1200 px as the page states "The brush over a boat"\n$/);
  assert.match(out.join("\n"), /remove-tool\.html: Remove tool \(2 picture\/video file address\(es\) at its end\)/);
});

test("pageFetch: a page's media come out absolute, a srcset's widest, its icon and data: pictures left out", async () => {
  const pf = require("../lib/util/pageFetch"), page = "https://93.184.216.34/app/x.html";
  const html = `<html><head><meta property="og:image" content="/img/hero.jpg"><title>A docs page about the tool</title></head><body><main><h1>The tool</h1><p>${"Words about the tool and how it works in a photo editor. ".repeat(12)}</p><img src="data:image/png;base64,AAAA"><img src="/i.svg" width="24" height="24"><img srcset="/s-600.jpg 600w, /s-1200.jpg 1200w" alt="A step"><video poster="/p.jpg"><source src="https://cdn.example.com/demo.mp4"></video></main></body></html>`;
  const r = await pf.fetchPage(page, { steps: [], fetchImpl: async () => new Response(html, { status: 200, headers: { "content-type": "text/html" } }) });
  assert.deepEqual(r.media.map((m) => [m.kind, m.src, m.w || 0]), [["image", "https://93.184.216.34/img/hero.jpg", 0], ["image", "https://93.184.216.34/s-1200.jpg", 1200], ["image", "https://93.184.216.34/p.jpg", 0], ["video", "https://cdn.example.com/demo.mp4", 0]]);
});

test("toolbox judge: a film pass binds to the reel.mp4 the judge was shown: another file packed, or the reel changed since the pack, is refused at record", async (tt) => {
  const fj = require("../lib/filmJudge"), { fileHash } = require("../lib/util/hash");
  const pack = fj.pack;
  tt.after(() => { fj.pack = pack; });
  fj.pack = async (video, dir) => { fs.mkdirSync(dir, { recursive: true }); fs.writeFileSync(path.join(dir, "info.txt"), "FILM"); };
  const ws = tmp("tools-judge-bind"), print = () => {};
  fs.mkdirSync(path.join(ws, "out"), { recursive: true });
  fs.writeFileSync(path.join(ws, "reel.mp4"), "burned captions");
  fs.writeFileSync(path.join(ws, "master-clean.mp4"), "clean master");
  const axes = Object.fromEntries(require("../lib/filmJudge").AXES.map((a) => [a, { score: 8, evidence: "e" }]));
  const record = async (...film) => {
    assert.equal(await tools.run("judge", ["film", ...film], { ws, print }), 0);
    const { folder } = JSON.parse(fs.readFileSync(path.join(ws, "out", "c4", "task-1.json"), "utf8"));
    const looks = [path.join(folder, "look-1-1.json")];
    for (const f of looks) fs.writeFileSync(f, JSON.stringify({ axes, overall: 8.75, root_causes: [] }));
    return tools.run("judge", ["record", ...looks], { ws, print });
  };
  assert.equal(await record("master-clean.mp4"), 2, "the clean master was shown: its pass is no pass on reel.mp4");
  assert.equal(await tools.run("judge", ["film"], { ws, print }), 0);
  fs.writeFileSync(path.join(ws, "reel.mp4"), "a new mix");
  const { folder } = JSON.parse(fs.readFileSync(path.join(ws, "out", "c4", "task-1.json"), "utf8"));
  const looks = [path.join(folder, "look-1-1.json")];
  for (const f of looks) fs.writeFileSync(f, JSON.stringify({ axes, overall: 8.75, root_causes: [] }));
  assert.equal(await tools.run("judge", ["record", ...looks], { ws, print }), 2, "the reel changed after the pack");
  assert.equal(await record(), 0, "the normal path: pack reel.mp4, record");
  assert.deepEqual(JSON.parse(fs.readFileSync(path.join(ws, "out", "c4", "verdict-1.json"), "utf8")).reel, fileHash(path.join(ws, "reel.mp4")));
  // the owner's ask: its clauses ride in the pass's task; a look that leaves one unmarked is refused, a missed one is its first defect
  fs.writeFileSync(path.join(ws, "ask.md"), require("../lib/campaign").askOf({ brief: "Close on comment SYSTEM." }));
  assert.equal(await tools.run("judge", ["film"], { ws, print }), 0);
  const round2 = JSON.parse(fs.readFileSync(path.join(ws, "out", "c4", "task-2.json"), "utf8"));
  assert.deepEqual(round2.clauses, ["Close on comment SYSTEM."]);
  const looks2 = [path.join(round2.folder, "look-2-1.json")];
  for (const f of looks2) fs.writeFileSync(f, JSON.stringify({ axes, overall: 8.75, root_causes: [] }));
  assert.equal(await tools.run("judge", ["record", ...looks2], { ws, print }), 2, "no clause marked");
  for (const f of looks2) fs.writeFileSync(f, JSON.stringify({ axes, overall: 8.75, ask: [{ clause: 1, delivered: false, evidence: "ends on a logo" }], root_causes: [] }));
  assert.equal(await tools.run("judge", ["record", ...looks2], { ws, print }), 0);
  const v2 = JSON.parse(fs.readFileSync(path.join(ws, "out", "c4", "verdict-2.json"), "utf8"));
  assert.deepEqual([v2.overall, v2.pass, v2.root_causes[0].cause], [8, false, "the film misses the owner's ask: Close on comment SYSTEM. (ends on a logo)"]);
});

test("toolbox job: new makes the job folder from a make request (the chat's path: any agent writes the JSON), its brief, ask.md and workspace, listed as being made; its call logged in the new workspace", async (tt) => {
  // (a request as an agent in chat writes it: the owner's words in brief, its own choices in picks)
  const request = (body) => { const file = path.join(tmp("tools-request"), "request.json"); fs.writeFileSync(file, JSON.stringify(body)); return file; };
  const aw = require("../lib/agentWorkspace");
  const saved = aw.prepareWorkspace;
  tt.after(() => { aw.prepareWorkspace = saved; });
  aw.prepareWorkspace = (w) => fs.mkdirSync(path.join(w, "src"), { recursive: true });
  const out = [];
  const print = (s) => out.push(s);
  assert.equal(await tools.run("job", ["new", "--request", request({ brief: "Why caches lie", url: "https://example.dev/post", frame: "4:5", seconds: 40, form: "explainer", picks: { form: "a question the audience asks" } })], { ws: tmp("tools-job"), print }), 0);
  const [, dir, ws, files3] = out[0].match(/^job: (.+)\nworkspace: (.+)\nfile: (.+)\/source\.md\nfile: \3\/brief\.json\nfile: \3\/ask\.md$/) || [];
  assert.ok(dir && ws === path.join(dir, "agent-pdoom") && slash(dir) === slash(files3) && fs.existsSync(path.join(ws, "src")), out[0]);
  assert.match(path.basename(dir), /^\d{4}-\d{2}-\d{2}-reel-why-caches-lie-[0-9a-f]{6}$/, "named as a job the cleanup knows");
  assert.equal(fs.readFileSync(path.join(dir, "source.md"), "utf8"), "# Why caches lie\n\nWhy caches lie\n\nhttps://example.dev/post\n", "the title, then the idea and its page");
  const brief = JSON.parse(fs.readFileSync(path.join(dir, "brief.json"), "utf8"));
  assert.deepEqual([brief.brief, brief.idea, brief.url, brief.form, brief.frame, brief.seconds, brief.audience], ["Why caches lie", "Why caches lie", "https://example.dev/post", "explainer", "4:5", 40, "creators"]);
  const ask = fs.readFileSync(path.join(dir, "ask.md"), "utf8");
  assert.match(ask, /# The system's pick\n[\s\S]*- Form: explainer \(a question the audience asks\)[\s\S]*- Audience: creators \(the channel's main audience/, "the agent's choice and the system's fill, each with why");
  assert.doesNotMatch(ask.split("# The system's pick")[0], /Form:/, "never written as the owner's");
  assert.match(fs.readFileSync(path.join(dir, "references", "market.md"), "utf8"), /THE MARKET RESEARCH \(state\/market\.json, updated [^)]*\)[\s\S]*<<<MARKET-/, "the director gets the market's newest, fenced, never the whole file");
  assert.deepEqual(tools.calls(ws).map((c) => [c.verb, c.ok]), [["job", true]]);
  // (job status lists the owner's answers oldest first, each with its time, whatever order the files sort in)
  fs.mkdirSync(path.join(dir, "decisions"), { recursive: true });
  fs.writeFileSync(path.join(dir, "decisions", "a-film.json"), JSON.stringify({ choice: "approve", at: "2026-11-02T10:00:00.000Z" }));
  fs.writeFileSync(path.join(dir, "decisions", "b-concepts.json"), JSON.stringify({ choice: "change", at: "2026-11-01T09:30:00.000Z" }));
  out.length = 0;
  assert.equal(await tools.run("job", ["status"], { ws, print }), 0);
  assert.match(out[0], /decisions: b-concepts \(2026-11-01 09:30 UTC\): change; a-film \(2026-11-02 10:00 UTC\): approve/);
  assert.ok(out[0].indexOf("decisions:") < out[0].indexOf("# The owner's ask"), "where the film stands first, so a long ask never pushes it past the print cap");
  // (job new --ad: the film is an ad, licence-clean, in brief.json where every verb reads it: lib/campaign.js ad)
  out.length = 0;
  assert.equal(await tools.run("job", ["new", "--request", request({ brief: "Spring sale", ad: true })], { ws: tmp("tools-job-ad"), print }), 0);
  const adJob = out[0].match(/^job: (.+)\n/)[1];
  const adBrief = JSON.parse(fs.readFileSync(path.join(adJob, "brief.json"), "utf8"));
  assert.deepEqual([adBrief.brief, adBrief.frame, adBrief.ad], ["Spring sale", config.channel.frame, true]);
  assert.deepEqual([require("../lib/campaign").ad(path.join(adJob, "agent-pdoom")), require("../lib/campaign").ad(ws)], [true, false]);
  // (a job of a form with frames of its own on a 9:16 channel: its frame is the form's, written down and read by every later verb)
  out.length = 0;
  assert.equal(await tools.run("job", ["new", "--request", request({ brief: "A launch", form: "launch" })], { ws: tmp("tools-job-wide"), print }), 0);
  const wide = out[0].match(/^job: (.+)\n/)[1];
  assert.equal(JSON.parse(fs.readFileSync(path.join(wide, "brief.json"), "utf8")).frame, "16:9");
  const { jobFrame, frameOf } = require("../lib/frame");
  const was = process.env.FACTORY_WORKSPACE;
  tt.after(() => { if (was === undefined) delete process.env.FACTORY_WORKSPACE; else process.env.FACTORY_WORKSPACE = was; });
  process.env.FACTORY_WORKSPACE = path.join(wide, "agent-pdoom");
  assert.deepEqual([jobFrame(), frameOf().w, frameOf().h, jobFrame(tmp("tools-no-job"))], ["16:9", 1920, 1080, config.channel.frame], "the job's frame, else the channel's");
  delete process.env.FACTORY_WORKSPACE;
  const it = require("../lib/queue").load().items.find((x) => x.dir === dir);
  assert.deepEqual([it.status, it.format, it.title], ["making", "reel", "Why caches lie"]);
  for (const args of [["new"], ["new", "Why", "caches", "lie"], ["new", "--request", request({ brief: "x", seconds: 3 })], ["new", "--request", request({ brief: "x", form: "sonnet" })], ["new", "--request", request({ url: "ftp://x", brief: "x" })], ["new", "--request", request({ url: "https://example.dev/post" })], ["new", "--request", request({ brief: "x", channel: "new" })], ["make", "x"]]) assert.equal(await tools.run("job", args, { ws: tmp("tools-job-bad"), print }), 2, args.join(" "));
  // a fresh copy with no channel: the job is made, and the agent is told what the film lacks and where it is set up
  out.length = 0;
  await withConfig({ "channel.topic": "" }, () => tools.run("job", ["new", "--request", request({ brief: "No channel" })], { ws: tmp("tools-job-none"), print }));
  assert.match(out[0], /\nthis copy has no channel yet \(no channel\.json\).*npm start/);
  // a chat's command in the factory folder itself (no FACTORY_WORKSPACE) names no job: refused, never kept there
  await assert.rejects(VERBS.job.run(["status"], { ws: ROOT }), (e) => e.refused && /^no job here: put FACTORY_WORKSPACE=/.test(e.message));
  const linked = [".claude", ".cursor", ".gemini"].map((h) => path.join(ROOT, h, "skills", "build", "SKILL.md"));
  assert.ok(linked.every((f) => fs.existsSync(f)), "every agent finds the skills where it looks");
});

test("toolbox ask: a studio checkpoint; in Autopilot the fallback at once, recorded in the job's events with who decided", async (tt) => {
  const events = require("../lib/events");
  const was = process.env.FACTORY_RUN_BY;
  delete process.env.FACTORY_RUN_BY;
  tt.after(() => { events.job(null); if (was !== undefined) process.env.FACTORY_RUN_BY = was; });
  const ws = tmp("tools-ask");
  const out = [];
  const print = (s) => out.push(s);
  assert.equal(await tools.run("ask", ["concepts", "--question", "Which direction?", "--choices", "a|b", "--fallback", "b"], { ws, print }), 0);
  assert.equal(out[0], "concepts: b (by: director)");
  const noted = fs.readFileSync(path.join(ws, "events.jsonl"), "utf8").trim().split("\n").map((l) => JSON.parse(l)).find((l) => l.kind === "note");
  assert.deepEqual([noted.step, noted.checkpoint, noted.decided, noted.by], ["C1", "concepts", "b", "director"]);
  // (no skill asks the script or the film: only the concepts are asked)
  for (const args of [["treatment", "--question", "q"], ["film", "--question", "q"], ["post", "--question", "q"], ["board", "--question", "q"], ["concepts"], ["concepts", "--question", "q", "--choices", "a|b", "--fallback", "maybe"]]) assert.equal(await tools.run("ask", args, { ws, print }), 2, args.join(" "));
});

test("toolbox: search is ranked, any word counting (never an AND of substrings), and a track's mood folder is searched", () => {
  const { rank } = require("../lib/goldMoments");
  const rows = ["calm piano bed", "trap drums loud", "piano drums hit", "strings"];
  assert.deepEqual(rank("piano drums", rows), ["piano drums hit", "calm piano bed", "trap drums loud"], "both words first, then either");
  assert.deepEqual(rank("emotional", rows, (r) => `${r} ${r === "strings" ? "emotional" : ""}`), ["strings"]);
  assert.deepEqual(rank("nothing", rows), []);
});

test("capture --page: each file it captures is in the workspace's ledger with its credit, so the caption credits it", async () => {
  const assets = require("../lib/assets");
  const ws = tmp("capture-ledger");
  const was = assets.gatherAssets;
  assets.gatherAssets = async (article, out) => {
    fs.mkdirSync(out, { recursive: true });
    const shot = path.join(out, "page1-desktop.jpg"), image = path.join(out, "page1-image.jpg");
    for (const f of [shot, image]) fs.writeFileSync(f, "jpg");
    return [{ id: "page1-desktop", kind: "desktop", url: "https://www.example.com/a", file: shot }, { id: "page1-image", kind: "image", url: "https://cdn.example.net/x.jpg", page: "https://www.example.com/a", file: image }];
  };
  try {
    assert.equal(await tools.run("capture", ["--page", "https://www.example.com/a"], { ws, print: () => {} }), 0);
  } finally {
    assets.gatherAssets = was;
  }
  const rows = require("../lib/grab").grabbed(ws);
  assert.deepEqual(rows.map((r) => [r.kind, r.credit, r.licence || ""]), [["desktop", "example.com", "a capture of a public page or post, as commentary on it"], ["image", "example.com", ""]]);
  assert.ok(rows.every((r) => fs.existsSync(r.file)), "each row names its file");
});

test("capture --page: a second call keeps its own pages, and an id never changes address", async () => {
  const assets = require("../lib/assets");
  const ws = tmp("capture-ids");
  const was = assets.gatherAssets;
  let shown = "";
  assets.gatherAssets = async (article, out) => {
    fs.mkdirSync(out, { recursive: true });
    const url = article.links[0], file = path.join(out, "shot.jpg");
    fs.writeFileSync(file, url);
    return [{ id: shown || assets.pageKey(url) + "-desktop", kind: "desktop", url, file }];
  };
  const manifest = () => JSON.parse(fs.readFileSync(path.join(ws, "assets", "assets.json"), "utf8"));
  try {
    for (const u of ["https://www.example.com/a", "https://www.example.com/b", "https://www.example.com/a"]) assert.equal(await tools.run("capture", ["--page", u], { ws, print: () => {} }), 0);
    const rows = manifest();
    assert.equal(rows.length, 2, "two pages, the same page twice once");
    for (const r of rows) assert.equal(fs.readFileSync(path.join(ws, "public/media", `${r.id}.jpg`), "utf8"), r.url, "each id's file shows its own page");
    shown = rows[0].id; // a stand-in capture that reuses an id for another address
    assert.notEqual(await tools.run("capture", ["--page", "https://www.example.com/c"], { ws, print: () => {} }), 0);
    assert.equal(fs.readFileSync(path.join(ws, "public/media", `${rows[0].id}.jpg`), "utf8"), rows[0].url, "the refused capture overwrote nothing");
  } finally {
    assets.gatherAssets = was;
  }
});

test("capture --page: the product's pages ride along only when the product is the film's subject; a page this job captured is not captured again, and is recorded once", async () => {
  const assets = require("../lib/assets");
  const ws = tmp("capture-once");
  const was = assets.gatherAssets, asked = [];
  assets.gatherAssets = async (article, out, o) => {
    asked.push([...article.links, o.minImage]);
    fs.mkdirSync(out, { recursive: true });
    return article.links.map((url, i) => { const file = path.join(out, `${i}.jpg`); fs.writeFileSync(file, url); return { id: assets.pageKey(url) + "-desktop", kind: "desktop", url, file }; });
  };
  const capture = (...urls) => tools.run("capture", ["--page", ...urls], { ws, print: () => {} });
  try {
    await withConfig({ "channel.product": { ...config.channel.product, pages: ["https://www.example.com/product"] } }, async () => {
      fs.writeFileSync(path.join(ws, "brief.json"), JSON.stringify({ form: "explainer" }));
      assert.equal(await capture("https://www.example.com/a"), 0);
      fs.writeFileSync(path.join(ws, "brief.json"), JSON.stringify({ form: "product" }));
      assert.equal(await capture("https://www.example.com/a", "https://www.example.com/b"), 0);
    });
    assert.deepEqual(asked, [["https://www.example.com/a", 1080], ["https://www.example.com/b", "https://www.example.com/product", 1080]], "a page already captured is skipped; the product's page rides along on a product film; pictures floored at the 9:16 frame's short side");
    const rows = require("../lib/grab").grabbed(ws);
    assert.deepEqual(rows.map((r) => r.url), ["https://www.example.com/a", "https://www.example.com/b", "https://www.example.com/product"]);
    let said = "";
    assert.equal(await tools.run("capture", ["--page", "https://www.example.com/a"], { ws, print: (s) => { said += s; } }), 0);
    assert.match(said, /already captured in this job/);
  } finally {
    assets.gatherAssets = was;
  }
});

test("a path named from the factory folder (a chat's cwd: state/jobs/<job>/agent-pdoom/...) reaches the verb as meant, never doubled under the workspace", async () => {
  const { STATE_DIR, FACTORY_ROOT } = require("../lib/util/paths");
  const ws = path.join(STATE_DIR, "jobs", "2026-11-29-reel-paths-test", "agent-pdoom");
  fs.mkdirSync(ws, { recursive: true });
  fs.writeFileSync(path.join(ws, "facts.json"), "[]");
  let said = "";
  assert.equal(await tools.run("facts", [path.relative(FACTORY_ROOT, path.join(ws, "facts.json"))], { ws, print: (s) => { said += s; } }), 0, said);
  assert.match(said, /0 of 0 facts hold/);
  const row = tools.calls(ws).at(-1);
  assert.equal(row.args[0], path.join(ws, "facts.json"), "made absolute");
  fs.rmSync(path.dirname(ws), { recursive: true, force: true });
});

test("research: a page read prints its title, its opening and its file, never the page whole", async () => {
  const ws = tmp("research gist"), url = "https://pages.example/answer";
  const file = require("../lib/research").researchFile(ws, url);
  fs.mkdirSync(path.dirname(file), { recursive: true });
  fs.writeFileSync(file, `# Adobe's answer\n\n${url}\n\nBy design, not a bug.\n${"filler words ".repeat(400)}THE END\n`);
  const out = [];
  assert.equal(await tools.run("research", [url], { ws, print: (s) => out.push(s) }), 0);
  const said = out.join("\n");
  assert.match(said, /^- https:\/\/pages\.example\/answer: Adobe's answer\n {2}By design, not a bug\. filler[^\n]*\.\.\.\n {2}\(7 lines in its file below: Grep it for a claim's words, or Read a window of it by offset\)\nfile: .+\.md$/);
  assert.ok(!said.includes("THE END") && said.length < 1000);
});

test("toolbox docs: every format example in help <verb> passes the reader that takes that format", () => {
  const { EXAMPLES: E } = require("../lib/tools/verbs");
  const fj = require("../lib/filmJudge");
  for (const [verb, x] of [["voice", E.storyboard], ["board", E.board], ["sound", E.bed], ["judge", E.look]]) assert.ok(VERBS[verb].doc.includes(JSON.stringify(x)), `${verb}'s doc shows its example`);
  // (the storyboard: the script as audition and take read it, the hook lines the doc names, the beats timeline accepts)
  const voice = require("../lib/voice"), script = voice.scriptOf(E.storyboard), sb = E.storyboard.scenes;
  assert.deepEqual(script.map((s) => s.perform), sb.map((s) => s.perform));
  assert.equal(require("../lib/voiceAudition").hookCount(script.map((s) => voice.stripTags(s.text))), 2, "help voice says the hook is lines 1 and 2");
  assert.deepEqual(require("../lib/voiceLocal").plan([{ scene: 1, say: sb[0].voiceover, perform: sb[0].perform }])[0].stress, [2]);
  const job = tmp("tools-storyboard"), ws = path.join(job, "agent-pdoom");
  fs.mkdirSync(path.join(ws, "material"), { recursive: true });
  fs.writeFileSync(path.join(job, "storyboard.json"), JSON.stringify(E.storyboard));
  assert.equal(VERBS.voice.units(["audition"], { ws }), (sb[0].voiceover.length + sb[1].voiceover.length) * config.voice.hookTakes, "audition meters the two hook lines");
  let t = 0;
  const said = script.flatMap((s) => s.text.split(" ").map((w) => ({ w, scene: s.scene, start: (t += 0.4) - 0.3, end: t })));
  const tl = require("../lib/timeline");
  assert.deepEqual(tl.plan({ voice: { words: said }, storyboard: E.storyboard, band: tl.paceBand() }).timeline.beats.map((b) => b.id), ["hook", "fix"]);
  // (the board's shots and the bed plan, through the readers board and sound refuse with)
  for (const f of ["demo.mp4", "post.png"]) fs.writeFileSync(path.join(ws, "material", f), "x");
  assert.deepEqual(require("../lib/board").check(E.board, ["hook", "proof"], ws).map((s) => s.kind), ["footage", "type", "post"]);
  fs.writeFileSync(path.join(ws, "bed.json"), JSON.stringify(E.bed));
  assert.deepEqual(require("../lib/sound").planOf(path.join(ws, "bed.json"), 39.7).parts.map((p) => p.under), [10, 9, 7]);
  const look = fj.parseReply(JSON.stringify(E.look), { clauses: ["a clause of the ask"] });
  assert.deepEqual([look.overall, look.axes.ai_look, look.ask[0].delivered, look.root_causes[0].beat], [7, 6, true, "b1-hook"]);
});



test("toolbox: inherited Object properties are not verbs", async (tt) => {
  const ws = tmp("tools-inherited-props");
  for (const name of ["constructor", "toString"]) {
    const out = [];
    assert.equal(await tools.run(name, [], { ws, print: (s) => out.push(s) }), 2);
    assert.match(out.join("\n"), new RegExp(`no verb "${name}"`));
  }
  assert.deepEqual(tools.calls(ws), []);
});

test("toolbox cli: help for an inherited Object property is refused", async () => {
  const logged = [];
  const log = console.log;
  console.log = (s) => logged.push(s);
  try {
    assert.equal(await tools.cli(["help", "constructor"]), 2);
  } finally {
    console.log = log;
  }
  assert.match(logged.join("\n"), /no verb "constructor"/);
});
