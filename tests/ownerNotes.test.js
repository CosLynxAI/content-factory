// The owner's live notes to a film's director and builders (lib/ownerNotes.js): kept a line each, handed over once to each
// reader by the session's hook (a real child process on real stdin, as Claude Code runs it), refused by the studio where no
// director can read them, counted as a round of their own, shown to the judge, and never a sign of life in a dead job.
require("./_env");
const test = require("node:test");
const assert = require("node:assert/strict");
const fs = require("node:fs");
const http = require("node:http");
const path = require("node:path");
const { spawn } = require("node:child_process");
const { tmp } = require("./_fixtures");
const { withConfig } = require("./_env");
const notes = require("../lib/ownerNotes");
const ds = require("../lib/directorSession");
const queue = require("../lib/queue");
const checkpoints = require("../lib/checkpoints");
const events = require("../lib/events");

const HOOK = path.join(__dirname, "..", "lib", "ownerNotes.js");
/** One run of the hook as Claude Code runs it: { out, code }. */
const runHook = (job, input) => new Promise((resolve) => {
  const p = spawn(process.execPath, [HOOK, "hook", job], { windowsHide: true });
  let out = "";
  p.stdout.on("data", (d) => { out += d; });
  p.on("close", (code) => resolve({ out, code }));
  p.stdin.on("error", () => {});
  p.stdin.end(typeof input === "string" ? input : JSON.stringify(input));
});
const said = (r) => (r.out ? JSON.parse(r.out) : null);

/** A director film's job folder in its jobs folder, in the ledger as `status`, with the settings file its session writes. */
function film(jobs = tmp("jobs"), status = "making", name = `2026-11-13-reel-notes-${Math.random().toString(16).slice(2, 8)}`) {
  const dir = path.join(jobs, name);
  fs.mkdirSync(path.join(dir, "agent-pdoom"), { recursive: true });
  fs.writeFileSync(path.join(dir, "session-settings.json"), "{}");
  queue.add({ key: `reel:director:${name}`, id: name, format: "reel", status, title: name, dir });
  return { jobs, name, dir };
}
/** The director's brief for the shared files' builder (out/beats/shared/brief.md). */
const sharedBrief = (dir) => { fs.mkdirSync(path.join(dir, "agent-pdoom", "out", "beats", "shared"), { recursive: true }); fs.writeFileSync(path.join(dir, "agent-pdoom", "out", "beats", "shared", "brief.md"), "the paper ground css, which b1-hook and b2-page load"); };
const post = (director, tool = "Bash", more = {}) => ({ hook_event_name: "PostToolUse", session_id: "s1", cwd: "x", tool_name: tool, tool_input: { command: "ls" }, ...more });
/** The film's beats `ids` (out/beats.json) with their boards (each beat's brief.md, BRIEF.md). */
const boards = (dir, ids) => {
  const ws = path.join(dir, "agent-pdoom");
  for (const b of ids) { fs.mkdirSync(path.join(ws, "out", "beats", b), { recursive: true }); fs.writeFileSync(path.join(ws, "out", "beats", b, "brief.md"), `${b}: what the viewer must get`); }
  fs.writeFileSync(path.join(ws, "out", "beats.json"), JSON.stringify(ids.map((id) => ({ id }))));
  fs.writeFileSync(path.join(ws, "out", "beats", "BRIEF.md"), "the film in three lines");
};
/** `beat`'s stills made (its contact sheet in out/hf/<beat>/). */
const stills = (dir, beat) => {
  const sheet = path.join(dir, "agent-pdoom", "out", "hf", beat, "contact-sheet.jpg");
  fs.mkdirSync(path.dirname(sheet), { recursive: true });
  fs.writeFileSync(sheet, "x");
};
const builder = (agent, tool, input) => post(undefined, tool, { agent_id: agent, agent_type: "beat-builder", tool_input: input });

test("add: a note trimmed, 1-2000 characters, its beat a beat id; kept a line each, CRLF read too", () => {
  const { dir } = film();
  for (const bad of [{ text: "  " }, { text: "x".repeat(2001) }, { text: 5 }, { text: "ok", beat: "b3 hook" }, { text: "ok", beat: "../b3" }, { text: "ok", beat: "x".repeat(65) }]) assert.throws(() => notes.add(dir, bad), /a note is|beat is a beat id/);
  assert.equal(notes.add(tmp(), { text: "ok", beat: "hook" }).beat, "hook", "a storyboard's own ids, whatever their shape");
  const n = notes.add(dir, { text: "  warmer end  ", beat: "b3-hook" });
  assert.deepEqual([n.text, n.beat, /^n-[a-z0-9]+-[0-9a-f]{6}$/.test(n.id)], ["warmer end", "b3-hook", true]);
  fs.appendFileSync(path.join(dir, notes.FILE), `${JSON.stringify({ id: "n-zz-abcdef", at: "2026-11-13T00:00:00Z", text: "crlf" })}\r\nnot json\r\n`);
  assert.deepEqual(notes.list(dir).map((x) => [x.text, x.delivered, x.readBy]), [["warmer end", false, []], ["crlf", false, []]]);
});

test("hook: after the director's compaction it hands over where the film stands, its next action and the owner's last decisions, then the ask; the skill named for a lost detail, never re-read whole; never at another start nor to a subagent", async () => {
  const { dir } = film();
  fs.writeFileSync(path.join(dir, "ask.md"), "# The owner's ask\n\nEnd on the CTA.\n");
  fs.mkdirSync(path.join(dir, "decisions"), { recursive: true });
  fs.writeFileSync(path.join(dir, "decisions", "story.json"), JSON.stringify({ at: "2026-12-01T10:00:00Z", choice: "b", note: "the second hook" }));
  assert.deepEqual(notes.hooks(dir).SessionStart, [{ matcher: "compact", hooks: [{ type: "command", command: notes.hookCommand(dir), timeout: 10 }] }]);
  const r = said(await runHook(dir, { hook_event_name: "SessionStart", source: "compact", session_id: "s1" }));
  assert.equal(r.hookSpecificOutput.hookEventName, "SessionStart");
  assert.match(r.hookSpecificOutput.additionalContext, /^Your context was compacted\. Where the film stands[^\n]*\n\n# Where the film stands\nsteps: Idea done > Story NOW > [^\n]*\nnext: Prep: the story [^\n]*\n\n# The owner's last decisions[^\n]*\n- story: b: the second hook\n\n# The owner's ask\n\nEnd on the CTA\.\n\nThe prep skill is at [^\n]*SKILL\.md if a detail was lost: open only the part you need, then go on from the step marked NOW\.$/);
  assert.doesNotMatch(r.hookSpecificOutput.additionalContext, /whole/);
  for (const e of [{ source: "startup" }, { source: "resume" }, { source: "compact", agent_id: "a1", agent_type: "beat-builder" }]) assert.equal((await runHook(dir, { hook_event_name: "SessionStart", ...e })).out, "", JSON.stringify(e));
  // (K1: past 10,000 characters Claude Code shows a hook's context as a 2 KB preview: a long ask and long notes still fit whole, the idea's pick named first, Must not kept)
  const pick = require("../lib/campaign").askOf({ brief: "End on the CTA.", idea: "x ".repeat(4000), picks: { idea: "why", mustNots: "the rule" }, creative: { mustNots: ["No handles on screen"] }, pitch: { frame: "f", hook: "“h” ".repeat(400), turn: "t" }, reads: [{ hook: 6, story: 6, value: 6, fix: "y ".repeat(800) }] });
  fs.writeFileSync(path.join(dir, "ask.md"), pick);
  for (let i = 0; i < 4; i++) notes.add(dir, { text: `note ${i} ${"z ".repeat(900)}` });
  const big = await runHook(dir, { hook_event_name: "SessionStart", source: "compact", session_id: "s1" }), ctx = said(big).hookSpecificOutput.additionalContext;
  assert.ok(ctx.length < 9500 && Buffer.byteLength(big.out) < 10240, `${ctx.length} characters`);
  assert.match(ctx, /^Your context was compacted[^\n]*\n\n# Where the film stands\n[\s\S]*# The owner's ask\n[\s\S]*End on the CTA\.[\s\S]*\(The idea's pick and its reads: Read ask\.md\.\)[\s\S]*- Must not: No handles on screen/);
  assert.doesNotMatch(ctx, /- Idea: |- Its pitch: /);
});

test("hook: the director gets each note once, two hooks at once included, with the stream's size; a judge or scout never; Stop blocks only with something new; any error is silence", async () => {
  const { dir } = film();
  assert.deepEqual(await runHook(dir, post()), { out: "", code: 0 }, "no notes: nothing said");
  fs.writeFileSync(path.join(dir, "director.jsonl"), "x".repeat(123));
  notes.add(dir, { text: "the hook is too slow", beat: "b1-hook" });
  notes.add(dir, { text: "use the real dashboard" });
  for (const agent_type of ["film-judge", "material-scout"]) assert.equal((await runHook(dir, post(undefined, "Read", { agent_id: "a1", agent_type }))).out, "", agent_type);
  const both = await Promise.all([runHook(dir, post()), runHook(dir, post())]);
  assert.deepEqual(both.map((r) => r.code), [0, 0]);
  // (two hooks at once may share the notes out, never both give one)
  const given = both.filter((r) => r.out).map((r) => said(r).hookSpecificOutput).flatMap((c) => { assert.equal(c.hookEventName, "PostToolUse"); assert.match(c.additionalContext, /^The owner says \(live, while you work; it wins like ask\.md\):\n/); return c.additionalContext.split("\n").slice(1); });
  assert.deepEqual(given.sort(), ["- (beat b1-hook) the hook is too slow", "- use the real dashboard"], "each note given once");
  assert.deepEqual(notes.list(dir).map((x) => [x.delivered, x.streamAt, x.readBy]), [[true, 123, ["director"]], [true, 123, ["director"]]]);
  assert.equal((await runHook(dir, post())).out, "", "once only");
  assert.equal((await runHook(dir, { hook_event_name: "Stop", stop_hook_active: false })).out, "", "a stop with nothing new goes on as it is");
  notes.add(dir, { text: "end on the CTA" });
  assert.deepEqual(said(await runHook(dir, { hook_event_name: "Stop", stop_hook_active: true })), { decision: "block", reason: "The owner says (live, while you work; it wins like ask.md):\n- end on the CTA" });
  // (a hook that breaks says nothing and exits 0: the director's tool call is never touched)
  for (const [job, input] of [[dir, "not json"], [path.join(dir, "gone"), post()], [dir, ""]]) assert.deepEqual(await runHook(job, input), { out: "", code: 0 });
});

test("hook: a builder learns its beat from what it writes and gets the notes on it that the director had not read when it started; a note on the whole film is the director's", async () => {
  const { dir } = film();
  const early = notes.add(dir, { text: "already in the brief" });
  notes.markDelivered(dir, early.id, new Date(Date.now() - 60000));
  assert.equal((await runHook(dir, builder("a1", "Read", { file_path: "C:/f/agent-pdoom/out/beats/BRIEF.md" }))).out, "", "seen; a note the director read before it started is in its brief");
  assert.equal((await runHook(dir, builder("a2", "Bash", { command: "node lib/util/hfguard.js still b4-proof --at 1,2" }))).out, "");
  notes.add(dir, { text: "make the clock red", beat: "b3-clock" });
  const film1 = notes.add(dir, { text: "less text everywhere" });
  // a1 writes its beat (a Windows path): it gets its beat's note alone; a2 (b4-proof) nothing
  const a1 = said(await runHook(dir, builder("a1", "Write", { file_path: "C:\\Users\\x y\\job\\agent-pdoom\\hf\\b3-clock\\index.html", content: "<html>" })));
  assert.equal(a1.hookSpecificOutput.additionalContext, "The owner says (live, while you build; it wins over your brief, and your reply says what you changed for it):\n- (beat b3-clock) make the clock red");
  assert.equal((await runHook(dir, builder("a2", "Read", { file_path: "x" }))).out, "", "a note on the whole film is the director's");
  assert.equal((await runHook(dir, builder("a1", "Edit", { file_path: "hf/b3-clock/index.html" }))).out, "", "once each");
  // (the director still reads them all, once; the page shows who read each)
  assert.match(said(await runHook(dir, post())).hookSpecificOutput.additionalContext, /make the clock red\n- less text everywhere$/);
  const readBy = Object.fromEntries(notes.list(dir).map((n) => [n.text, n.readBy]));
  assert.deepEqual(readBy["make the clock red"], ["director", "b3-clock builder"]);
  assert.deepEqual(readBy[film1.text], ["director"]);
  // (a mark made by hand, a folder or a file with no record, never stands for a delivery)
  const forged = notes.add(dir, { text: "forged?" });
  fs.mkdirSync(path.join(dir, notes.DELIVERED, forged.id));
  assert.equal(notes.list(dir).find((n) => n.id === forged.id).delivered, false);
  assert.deepEqual(readBy["already in the brief"], ["director"]);
  assert.deepEqual(notes.beatsOf({ tool_name: "Read", tool_input: { file_path: "out/beats/b9-x/brief.md" } }), [], "a read of another beat's brief is no claim on it");
  assert.deepEqual(notes.beatsOf({ tool_name: "Write", tool_input: { file_path: "C:\\ws\\src\\scenes\\b4-dive.ts" } }), ["b4-dive"], "a scene of the beat's own is its beat's work");
  assert.deepEqual(notes.beatsOf({ tool_name: "Bash", tool_input: { command: "node lib/util/hfguard.js motion b5-turn --at 0-4" } }), ["b5-turn"], "a motion draft of a beat is its beat's work");
});

test("the film session's settings: the hooks by quoted forward-slash paths, the notes files closed to its edits; a task session has no hooks", () => {
  const { dir } = film(path.join(tmp("jobs with space")));
  const a = ds.sessionArgs(dir, "build");
  const settings = JSON.parse(fs.readFileSync(a[a.indexOf("--settings") + 1], "utf8"));
  const cmd = settings.hooks.PostToolUse[0].hooks[0].command;
  assert.equal(cmd, `"${process.execPath.split(path.sep).join("/")}" "${HOOK.split(path.sep).join("/")}" hook "${dir.split(path.sep).join("/")}"`);
  assert.equal(settings.hooks.Stop[0].hooks[0].command, cmd);
  assert.deepEqual(settings.hooks.PreToolUse, [{ matcher: "Bash", hooks: [{ type: "command", command: cmd, timeout: 10 }] }], "the shell only, never a launch or a cap");
  const deny = a.slice(a.indexOf("--disallowedTools") + 1);
  const rule = (x) => require("../lib/util/agentPolicy").rulePath(path.join(dir, x));
  for (const r of [`Edit(${rule(notes.FILE)})`, `Edit(${rule(notes.DELIVERED)}/**)`, `Edit(${rule(notes.AGENTS)}/**)`]) assert.ok(deny.includes(r), r);
  const task = ds.newTask("research", "x");
  const t = ds.sessionArgs(task, "research");
  assert.equal(JSON.parse(fs.readFileSync(t[t.indexOf("--settings") + 1], "utf8")).hooks, undefined);
});

test("a cd out of the workspace, the director's or a builder's, is refused before it runs with its reason; a cd into the workspace and any other command go on to the session's rules", async () => {
  const { dir } = film();
  const ws = path.join(dir, "agent-pdoom");
  const bash = (command, more = {}) => runHook(dir, { hook_event_name: "PreToolUse", tool_name: "Bash", tool_input: { command }, ...more });
  for (const c of [`cd "${dir}" && node run.js job status`, "cd C:/x; ls", "ls out\ncd ..", "node run.js film render b1 | (cd .. && ls)", "pushd x", "cd", `cd "${ws}" && cd ..`]) {
    const r = said(await bash(c, c.startsWith("ls") ? { agent_id: "a1", agent_type: "beat-builder" } : {}));
    assert.equal(r?.hookSpecificOutput?.permissionDecision, "deny", c);
    assert.match(r.hookSpecificOutput.permissionDecisionReason, /^no cd out of the workspace: you are already in it \(/, c);
  }
  const fwd = ws.split(path.sep).join("/");
  for (const c of ["node run.js job status", "node lib/util/hfguard.js still b1-cdn --at 1", "node run.js ask --question \"abcd\"", `cd "${ws}" && node run.js job status`, `cd ${fwd}/ && node run.js film join`, "cd . && node run.js job status"]) assert.deepEqual(await bash(c), { out: "", code: 0 }, c);
});

test("a mixed reel with no caption is sent back for its caption alone; no verdict is asked for", () => {
  const { dir } = film();
  fs.writeFileSync(path.join(dir, "reel.mp4"), "mp4");
  assert.equal(ds.nudgeFor(dir), "handoff");
});

test("settleDead: a note written into a dead job is no sign of life", () => {
  const { dir } = film();
  const old = new Date(Date.now() - 2 * 864e5);
  for (const f of fs.readdirSync(dir)) fs.utimesSync(path.join(dir, f), old, old);
  notes.add(dir, { text: "are you there?" });
  notes.markDelivered(dir, notes.list(dir)[0].id);
  ds.settleDead();
  assert.equal(queue.load().items.find((x) => x.dir === dir).status, "paused");
});

test("a checkpoint wait ends at a note the director has not read, with no choice recorded, so its hook hands it over now", async () => {
  const { dir } = film();
  const before = process.env.FACTORY_RUN_BY;
  process.env.FACTORY_RUN_BY = "app";
  fs.writeFileSync(checkpoints.SETTINGS, JSON.stringify({ mode: "copilot" }));
  events.begin({ who: "app" });
  events.job(dir);
  try {
    const waiting = checkpoints.ask("concepts", { choices: ["go", "again"], fallback: "go", timeoutMs: 10000, poll: 20 });
    await new Promise((r) => setTimeout(r, 80));
    assert.ok(checkpoints.openWait(dir), "it waits");
    notes.add(dir, { text: "a darker direction" });
    const got = await waiting;
    assert.deepEqual([got.byNote, got.choice], [true, undefined]);
    assert.equal(checkpoints.openWait(dir), null, "the wait is closed: the director may ask again");
    assert.equal((await checkpoints.ask("concepts", { choices: ["go"], fallback: "go", timeoutMs: 10000, poll: 20, maxMs: 50 })).byNote, true, "a note still unread ends the next wait at once");
    // (the ask verb says the note itself, claimed once: a session whose hook never ran is not stopped at every ask)
    const out = [];
    assert.equal(await require("../lib/tools").run("ask", ["concepts", "--question", "Which direction?", "--choices", "go|again"], { ws: path.join(dir, "agent-pdoom"), print: (s) => out.push(s) }), 0);
    assert.match(out[0], /^The owner says \(live, while you work; it wins like ask\.md\):\n- a darker direction\nThe owner sent a live note: this wait \(concepts-[0-9a-f]{12}\) is closed with no choice\./);
    assert.deepEqual([notes.undelivered(dir), (await runHook(dir, post())).out], [[], ""]);
    assert.equal((await checkpoints.ask("concepts", { choices: ["go"], fallback: "go", timeoutMs: 10000, poll: 20, maxMs: 50 })).pending, true, "read: the wait waits");
  } finally {
    events.end();
    if (before === undefined) delete process.env.FACTORY_RUN_BY; else process.env.FACTORY_RUN_BY = before;
    fs.rmSync(checkpoints.SETTINGS, { force: true });
  }
});

// ---- the studio --------------------------------------------------------------------------------------------------
const { createStudio } = require("../lib/studio/server");
async function openStudio(opts) {
  const studio = createStudio({ token: "t0ken", spawnRun: () => 999999, ...opts });
  await studio.listen(0);
  return studio;
}
const call = (studio, p, body) => new Promise((resolve, reject) => {
  const data = body === undefined ? null : JSON.stringify(body);
  const req = http.request({ host: "127.0.0.1", port: studio.port(), path: p, method: data ? "POST" : "GET", headers: { host: `127.0.0.1:${studio.port()}`, "x-studio-token": "t0ken", ...(data ? { "content-type": "application/json", "content-length": Buffer.byteLength(data) } : {}) } }, (res) => {
    const chunks = [];
    res.on("data", (c) => chunks.push(c));
    res.on("end", () => { const b = Buffer.concat(chunks); let j = null; try { j = JSON.parse(b.toString("utf8")); } catch { /* a file */ } resolve({ status: res.statusCode, body: j, bytes: b.length }); });
  });
  req.on("error", reject);
  req.end(data || undefined);
});

test("studio: POST /api/director-note keeps the owner's note for a director film being made or paused; refused in the demo, for no director film, another agent, or a finished reel", async () => {
  const jobs = tmp("jobs");
  const live = film(jobs), paused = film(jobs, "paused"), done = film(jobs, "rendered"), chat = film(jobs);
  fs.rmSync(path.join(chat.dir, "session-settings.json"));
  const studio = await openStudio({ jobs });
  try {
    const ok = await call(studio, "/api/director-note", { job: live.name, text: " warmer light ", beat: "b2-lens" });
    assert.equal(ok.status, 200);
    assert.deepEqual([ok.body.note.text, ok.body.note.beat], ["warmer light", "b2-lens"]);
    assert.equal((await call(studio, "/api/director-note", { job: paused.name, text: "goes on at its resume" })).status, 200, "a paused film takes it: its resume's first step reads it");
    for (const [body, status, error] of [
      [{ job: live.name, text: "" }, 400, /1-2000 characters/],
      [{ job: live.name, text: "x".repeat(2001) }, 400, /1-2000 characters/],
      [{ job: live.name, text: "ok", beat: "../b1" }, 400, /beat id/],
      [{ job: "nope", text: "ok" }, 404, /no such job/],
      [{ job: done.name, text: "ok" }, 409, /^this reel is finished$/],
      [{ job: chat.name, text: "ok" }, 409, /not made by a director session/],
    ]) {
      const r = await call(studio, "/api/director-note", body);
      assert.equal(r.status, status, JSON.stringify(body));
      assert.match(r.body.error, error);
    }
    await withConfig({ "models.directorAgent": "codex exec" }, async () => {
      const r = await call(studio, "/api/director-note", { job: live.name, text: "ok" });
      assert.deepEqual([r.status, /Claude Code director only/.test(r.body.error)], [409, true]);
      assert.match((await call(studio, `/api/director?job=${live.name}`)).body.noteRefused, /Claude Code director only/, "the page reads the same refusal");
    });
    // GET /api/director: the notes, the refusal (null: a note goes now), the storyboard, the recent pictures, the step
    const d = (await call(studio, `/api/director?job=${live.name}`)).body;
    assert.deepEqual([d.notes.map((n) => [n.text, n.beat, n.delivered, n.readBy]), d.noteRefused], [[["warmer light", "b2-lens", false, []]], null]);
    assert.equal((await call(studio, `/api/director?job=${done.name}`)).body.noteRefused, "this reel is finished");
  } finally {
    await studio.close();
  }
  const demo = await openStudio({ demo: path.join(__dirname, "..", "fixtures", "studio-demo", "demo-reel") });
  try {
    const r = await call(demo, "/api/director-note", { job: "demo-reel", text: "ok" });
    assert.deepEqual([r.status, r.body.error], [409, "the demo takes no notes"]);
  } finally {
    await demo.close();
  }
});

test("studio: /api/director shows the storyboard a beat each, the newest pictures and clips (served from the job, frame dumps left out), the steps, and each line's place in the stream", async () => {
  const { jobs, name, dir } = film();
  const ws = path.join(dir, "agent-pdoom"), now = Date.now(), w = (rel, body = "x", ago = 0) => { const f = path.join(ws, rel); fs.mkdirSync(path.dirname(f), { recursive: true }); fs.writeFileSync(f, body); const t = new Date(now - ago); fs.utimesSync(f, t, t); };
  fs.writeFileSync(path.join(dir, "storyboard.json"), JSON.stringify({ scenes: [{ id: "b1-hook", what: "the real draft", onScreen: "slideshow?", voiceover: "This came from one prompt." }, { voiceover: "So why a slideshow?" }, { id: "b2-three", what: "three drafts", voiceover: "Three runs." }] }));
  w("out/beats.json", JSON.stringify([{ id: "b1-hook", from: 0, to: 4 }, { id: "b2-three", from: 4, to: 8 }, { id: "b3-end", from: 8, to: 10 }]));
  w("out/beats/b1-hook/brief.md", "# b1-hook\n\n- **Words**: This came from one prompt.\n");
  w("out/beats/b2-three/brief.md", "# b2\n\nThree drafts side by side.\n\n- **Material**: media/founder.jpg, media/cofounder-old.jpg; the film reel.mp4\n");
  w("grabbed.jsonl", `${JSON.stringify({ kind: "desktop", file: "capture/123/assets/founder.jpg", url: "https://example.com/team" })}\n{"cut`);
  w("hf/b2-three/index.html", "<html>");
  w("out/hf/b1-hook/frame-00.png", "png", 5000);
  w("out/hf/b1-hook/contact-sheet.jpg", "jpg", 1000);
  w("public/media/hf-b1-hook/f_0001.png", "frame");
  w("plates/kit.jpg", "plate");
  w("look/123/read-01.jpg", "strip");
  w("public/media/founder.jpg", "jpg", 3000);
  w("capture/123/assets/founder.jpg", "jpg", 3000);
  w("footage/owner/clip.mp4", "mp4", 4000);
  fs.writeFileSync(path.join(dir, "director.jsonl"), `${JSON.stringify({ type: "system", subtype: "init", model: "m" })}\n${JSON.stringify({ type: "assistant", message: { content: [{ type: "text", text: "Building." }] } })}\n`);
  const studio = await openStudio({ jobs });
  try {
    const d = (await call(studio, `/api/director?job=${name}`)).body;
    assert.deepEqual(d.storyboard.map((b) => [b.id, b.from, b.to, b.words, b.brief, b.status, b.still]), [
      ["b1-hook", 0, 4, "This came from one prompt. So why a slideshow?", "Words: This came from one prompt.", "built", "agent-pdoom/out/hf/b1-hook/frame-00.png"],
      ["b2-three", 4, 8, "Three runs.", "Three drafts side by side.", "building", null],
      ["b3-end", 8, 10, "", null, "script", null],
    ]);
    assert.deepEqual([d.storyboard[0].what, d.storyboard[0].onScreen], ["the real draft", "slideshow?"]);
    assert.deepEqual(d.recent.map((r) => [r.path, r.kind]), [
      ["agent-pdoom/public/media/founder.jpg", "image"],
      ["agent-pdoom/footage/owner/clip.mp4", "video"],
      ["agent-pdoom/out/hf/b1-hook/frame-00.png", "image"],
    ], "newest first; a capture's copy once; no frame dump, plate, contact sheet or the director's look strips");
    assert.equal(d.recent[0].label, "public/media/founder.jpg");
    // (each says what it is and the beats whose briefs name it)
    assert.deepEqual(d.recent.map((r) => [r.what, r.beats]), [["a page capture from example.com", ["b2-three"]], ["your footage: clip.mp4", []], ["beat b1-hook, a still", ["b1-hook"]]]);
    const served = await call(studio, `/api/file?job=${name}&path=${encodeURIComponent(d.recent[1].path)}`);
    assert.deepEqual([served.status, served.bytes], [200, 3]);
    assert.equal((await call(studio, `/api/file?job=${name}&path=${encodeURIComponent("../../outside.jpg")}`)).status, 404);
    assert.deepEqual(d.step.steps.map((s) => [s.id, s.title, s.state]), [["idea", "Idea", "done"], ["story", "Story", "done"], ["material", "Material", "done"], ["voice", "Voice", "now"], ["look", "Look", "next"], ["film", "Film", "next"], ["sound", "Sound", "next"], ["done", "Done", "next"]], "material in hand: the steps before it passed");
    assert.deepEqual(d.lines.map((l) => [l.text, l.off]), [["Started on m", 0], ["Building.", JSON.stringify({ type: "system", subtype: "init", model: "m" }).length + 1]]);
  } finally {
    await studio.close();
  }
});

test("the stream's lines: read back past a picture's tool result longer than a chunk, then only what was written since; a plan-limit warning is no stop", () => {
  const { streamLines } = require("../lib/directorSession");
  const file = path.join(tmp(), "director.jsonl");
  const say = (text) => `${JSON.stringify({ type: "assistant", message: { content: [{ type: "text", text }] } })}\n`;
  const picture = `${JSON.stringify({ type: "user", message: { content: [{ type: "tool_result", content: [{ type: "image", data: "A".repeat(3 << 20) }] }] } })}\n`;
  fs.writeFileSync(file, say("before the picture") + picture + say("after it") + JSON.stringify({ type: "rate_limit_event", rate_limit_info: { status: "allowed_warning" } }) + "\n");
  assert.deepEqual(streamLines(file).map((l) => l.text), ["before the picture", "after it"]);
  fs.appendFileSync(file, JSON.stringify({ type: "rate_limit_event", rate_limit_info: { status: "rejected" } }) + "\n" + say("more").slice(0, 20));
  assert.deepEqual(streamLines(file).map((l) => l.kind), ["say", "say", "wait"], "a line still being written waits for its end");
  fs.appendFileSync(file, say("more").slice(20));
  const lines = streamLines(file);
  assert.deepEqual(lines.map((l) => l.text).slice(-1), ["more"]);
  assert.equal(fs.readFileSync(file).subarray(lines.at(-1).off).toString().startsWith("{"), true, "off is where its line starts");
  assert.deepEqual(streamLines(file, 2).map((l) => l.text), [lines.at(-2).text, "more"]);
});

test("the stream's lines: a picture's tool result still being written past a chunk is never read from its middle", () => {
  const { streamLines } = require("../lib/directorSession");
  const file = path.join(tmp(), "director.jsonl");
  const say = (text) => `${JSON.stringify({ type: "assistant", message: { content: [{ type: "text", text }] } })}\n`;
  const picture = JSON.stringify({ type: "user", message: { content: [{ type: "tool_result", content: [{ type: "image", data: "A".repeat(3 << 19) }] }] } });
  fs.writeFileSync(file, say("before") + picture.slice(0, picture.length - 10));
  assert.deepEqual(streamLines(file).map((l) => l.text), ["before"]);
  fs.appendFileSync(file, picture.slice(-10) + "\n" + say("after"));
  assert.deepEqual(streamLines(file).map((l) => l.text), ["before", "after"]);
});

