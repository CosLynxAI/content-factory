require("./_env"); // isolated even when run on its own
const { withConfig } = require("./_env");
// The run reporter (lib/debugReport.js): the issue reports (the issues gathered from a run's own record, one read-only
// Claude call whose reply is checked at the trust boundary, scrubbed of everything private) and the run reports (the
// run's numbers by code alone, with nothing personal or of the machine in them, and the posted reel's numbers sent later
// as an update), the backend's schema v2, the outbox's retry, the studio's switch, and the owner's pull. No network, no
// claude: every call is a fake.
const test = require("node:test");
const assert = require("node:assert/strict");
const fs = require("fs");
const path = require("path");
const config = require("../config");
const events = require("../lib/events");
const checkpoints = require("../lib/checkpoints");
const dr = require("../lib/debugReport");
const { STATE_DIR } = require("../lib/util/paths");

const T = (s) => `2026-10-22T10:${String(s).padStart(2, "0")}:00.000Z`;
const JOB = "2026-10-22-reel-why-ads-change-815ea650-eee555";

// A run's record as lib/events.js writes it: a treatment kept past its cap below the gold reels, a story that failed
// at the film, a plan limit (no issue), a reel the final judge scored 6, and a post that did not go out.
const record = () => [
  { t: T(0), step: "run", kind: "start", run: "2026-10-22T10-00-00-000Z-a1b2c3", who: "cli", pid: 1 },
  { t: T(1), step: "preflight", kind: "start" },
  { t: T(1), step: "preflight", kind: "done", ms: 3 },
  { t: T(2), step: "script", kind: "note", attempt: 3, hard: [], loose: ["the hook runs 9 words"], job: JOB },
  { t: T(3), step: "script", kind: "note", issue: { kind: "passed-below-bar", what: "the treatment's cap was hit; attempt 3 goes on, below the gold reels", why: "THE GOLD GATE put this treatment below gold-decoy: no turn" }, job: JOB },
  { t: T(4), step: "film", kind: "error", message: "the stills sat below the bar twice", code: "STILLS_BELOW", job: JOB },
  { t: T(4), step: "run", kind: "note", issue: { kind: "failed", what: "the reel of \"Why ads change\" failed", why: "the stills sat below the bar twice", code: "STILLS_BELOW" }, job: JOB },
  { t: T(5), step: "commission", kind: "error", message: "usage limit reached", code: "PLAN_LIMIT" },
  { t: T(6), step: "C4", kind: "note", judge: "final", film: "reel.mp4", verdict: "fix", score: 6, notes: ["0:03 the hook shows a logo, not the thing"], job: JOB },
  { t: T(7), step: "director", kind: "done", job: JOB },
  { t: T(8), step: "post", kind: "note", issue: { kind: "failed", what: "reel-0 was not posted", why: "Instagram's page has changed", code: "UI_CHANGED" } },
  { t: T(9), step: "run", kind: "done", made: ["reel-1"] },
];

test("debug report: the issues come from the run's own record; a story's failure takes the step it failed at; a plan limit is none", () => {
  const got = dr.gather(record());
  assert.deepEqual(got.issues.map((x) => [x.stage, x.kind]), [["script", "passed-below-bar"], ["film", "failed"], ["C4", "bad-result"], ["post", "failed"]]);
  const [below, failed, judged] = got.issues;
  assert.match(below.why, /below gold-decoy/);
  assert.equal(failed.stage, "film", "the error line is merged into the story's failure, never its own issue; its text is never kept");
  assert.ok(got.issues.every((x) => !("evidence" in x)), "no raw log line");
  assert.equal(judged.what, "the judge (final) said fix (6/10) and named 1 weakness(es)");
  assert.equal(judged.why, "", "the judge's own words are never kept");
  assert.deepEqual(got.run, { id: "2026-10-22T10-00-00-000Z-a1b2c3", startedAt: T(0), endedAt: T(9), outcome: "made", score: 6 });
  assert.deepEqual(got.jobs, [JOB]);
});

test("debug report: the outcome is posted, made, failed, nothing or crashed; a crash merges the error lines it left", () => {
  const base = record().slice(0, 3);
  const end = { t: T(9), step: "run", kind: "done", made: [] };
  assert.equal(dr.gather([...base, { t: T(5), step: "post", kind: "done", shared: true }, end]).run.outcome, "posted");
  assert.equal(dr.gather([...base, { t: T(5), step: "director", kind: "done" }, end]).run.outcome, "made");
  assert.equal(dr.gather([...base, { t: T(5), step: "preflight", kind: "error", message: "no film engine" }, end]).run.outcome, "failed");
  const quiet = dr.gather([...base, end]);
  assert.deepEqual([quiet.run.outcome, quiet.issues], ["nothing", []], "a clean run has nothing to report");
  const crash = Object.assign(new Error("Cannot read properties of undefined (reading 'slug')"), { stack: "TypeError: x\n    at cycle (lib/index.js:300:5)" });
  const got = dr.gather([...base, { t: T(5), step: "film", kind: "error", message: crash.message }, end], { crash });
  assert.equal(got.run.outcome, "crashed");
  assert.deepEqual(got.issues.map((x) => [x.stage, x.kind, x.why]), [["film", "error", "an uncaught error: a bug in the factory"]]);
  const before = dr.gather([], { crash: new Error("config.js: x"), now: new Date(T(30)) });
  assert.match(before.run.id, /^crash-2026-10-22T10-30-00-000Z$/, "a crash before any run is a run of its own");
});

test("debug report: scrubbed of secrets, tokens, e-mail addresses, names and user folders; slugs and run ids stay", () => {
  const known = { secrets: ["or-live-0123456789abcdef"], names: ["Jane Example", "janex"], home: "C:\\Users\\janex" };
  const text = [
    "OpenRouter refused or-live-0123456789abcdef",
    "open http://127.0.0.1:4711/#token=AbC_dEf-123 now",
    "GET https://api.example.com/v1?key=zzz123&q=1",
    "Authorization: Bearer abcdefgh12345678",
    "cookie: sessionid=12345",
    "sk-or-v1-0123456789abcdefABCDEF",
    "token AbCdEfGhIjKlMnOpQrStUvWxYz0123456789",
    "mail jane.doe@example.com about it",
    "C:\\Users\\janex\\factory\\state\\jobs\\x.json and C:/Users/janex/factory and /home/bob/factory and /Users/carol/f",
    "Jane Example ran it",
    `job ${JOB} run 2026-10-22T10-00-00-000Z-a1b2c3 lib/make.js:604`,
  ].join("\n");
  const s = dr.scrub(text, known);
  for (const gone of ["or-live-0123456789abcdef", "AbC_dEf-123", "zzz123", "abcdefgh12345678", "sessionid", "sk-or-v1", "AbCdEfGhIjKlMnOpQrStUvWxYz0123456789", "jane.doe", "example.com about", "janex", "bob", "carol", "Jane Example"]) assert.ok(!s.includes(gone), `${gone} left in:\n${s}`);
  assert.match(s, /#token=\[secret\]/);
  assert.match(s, /mail \[email\] about/);
  assert.match(s, /~\\factory\\state\\jobs\\x\.json and ~\/factory and ~\/factory and ~\/f/);
  assert.ok(s.includes(`job ${JOB} run 2026-10-22T10-00-00-000Z-a1b2c3 lib/make.js:604`), "what the owner needs to find the issue stays");
  // (the machine's own list: every environment value named like a secret)
  process.env.TEST_REPORT_API_KEY = "a-key-only-this-test-knows";
  try {
    assert.ok(dr.scrubList().secrets.includes("a-key-only-this-test-knows"));
    assert.equal(dr.scrub("sent a-key-only-this-test-knows"), "sent [secret]");
  } finally { delete process.env.TEST_REPORT_API_KEY; }
  // (a make's own footage and examples are the owner's: their names and links never reach a report)
  const dir = path.join(STATE_DIR, "makes", "report-test");
  const clips = path.join(dir, "clips");
  fs.mkdirSync(clips, { recursive: true });
  fs.writeFileSync(path.join(clips, "acme-q3-launch-secret.mp4"), "");
  const was = process.env.FACTORY_CAMPAIGN;
  process.env.FACTORY_CAMPAIGN = JSON.stringify({ make: true, dir, footage: [clips, path.join(dir, "ceo-take-2.mov")], examples: ["https://www.instagram.com/reel/AbC123xyz/"] });
  try {
    const out = dr.scrub("inputs: left out: acme-q3-launch-secret.mp4: no speech; ceo-take-2.mov could not be read; example https://www.instagram.com/reel/AbC123xyz/ is private");
    for (const gone of ["acme-q3", "ceo-take", "AbC123xyz"]) assert.ok(!out.includes(gone), `${gone} left in: ${out}`);
    assert.match(out, /left out: \[owner's file\]: no speech/);
  } finally { if (was === undefined) delete process.env.FACTORY_CAMPAIGN; else process.env.FACTORY_CAMPAIGN = was; }
});

const FACTORY = { version: "1.0.0", commit: "0123abc", node: "24.1.0" };

// A run whose reel passed (8.5/10, made) after weaknesses it went on past: a story hand-in refused once and a script
// one twice, each fixed by a redo; a board exit refused and fixed; warnings (a capture that timed out on the owner's
// page, the plan's limit, a degraded path's own); the final judge's notes on a pass.
const PASS_RUN = "2026-11-01T20-00-00-000Z-a7b8c9";
const passRecord = (clip) => [
  { t: T(0), step: "run", kind: "start", run: PASS_RUN, who: "cli", pid: 1 },
  { t: T(1), step: "story", kind: "note", attempt: 1, problems: ["the concept has no loop", "the beat names no faces"], job: JOB },
  { t: T(2), step: "story", kind: "note", attempt: 2, problems: [], job: JOB },
  { t: T(4), step: "C1", kind: "note", checkpoint: "concepts", decided: "A", by: "owner", job: JOB },
  { t: T(5), step: "script", kind: "note", attempt: 1, problems: ["line 3's key words go by too fast to read", `line 5's fact is copied from ${clip}'s description, not the article`], job: JOB },
  { t: T(6), step: "script", kind: "note", attempt: 2, problems: ["the close's call to action is refused"], job: JOB },
  { t: T(7), step: "script", kind: "note", attempt: 3, problems: [], job: JOB },
  { t: T(8), step: "board", kind: "warn", message: "Factory: card shot of https://www.acme-launch.example.com/pricing failed (capture of the page took longer than 75s).", job: JOB },
  { t: T(8), step: "board", kind: "warn", message: `Factory agent: stills-judge.json not written (EPERM: ${path.join(STATE_DIR, "jobs", JOB, "stills-judge.json")}).`, job: JOB },
  { t: T(9), step: "board", kind: "warn", message: "Factory: the Claude plan's limit stopped the stills run; waiting until 22:00:00 to go on.", job: JOB },
  { t: T(9), step: "board", kind: "note", degraded: { what: "no music track could be had for the film", why: "" }, job: JOB },
  { t: T(9), step: "board", kind: "warn", message: "Factory: board: no music track could be had for the film.", job: JOB },
  { t: T(10), step: "board", kind: "note", attempt: 1, problems: ["[reveal] step 2 has no strip that changes"], job: JOB },
  { t: T(11), step: "board", kind: "note", attempt: 2, problems: [], job: JOB },
  { t: T(13), step: "C4", kind: "note", judge: "final", film: "reel.mp4", verdict: "send", score: 8.5, level: "", weaker: "", fixes: [], unsupported: [], notes: ["4 s: judge: a build lands and then the frame just sits"], job: JOB },
  { t: T(14), step: "director", kind: "done", job: JOB },
  { t: T(15), step: "run", kind: "done", made: ["reel-1"] },
];

test("debug report: a passing run reports what it went on past: refused hand-ins and their redos, warnings, and each judge's named weaknesses, scrubbed", async () => {
  const dir = path.join(STATE_DIR, "makes", "report-pass");
  fs.mkdirSync(dir, { recursive: true });
  const clip = path.join(dir, "acme-q3-launch-secret.mp4");
  fs.writeFileSync(clip, "");
  const lines = passRecord(clip);
  const got = dr.gather(lines);
  assert.equal(got.run.outcome, "made");
  assert.deepEqual(got.issues.map((x) => [x.stage, x.kind]), [
    ["story", "warning"], ["script", "warning"], ["board", "warning"], ["board", "warning"], ["board", "warning"], ["C4", "bad-result"],
  ]);
  const [story, script, warned, , exit, final] = got.issues;
  assert.equal(story.what, "the story hand-in was refused once: redo 1 fixed it");
  assert.equal(script.what, "the script hand-in was refused 2 times: redo 2 fixed it");
  assert.equal(exit.what, "the board hand-in was refused once: redo 1 fixed it");
  assert.equal(warned.what, "the board step went on past 2 warning(s)", "the plan's limit and a degraded path's own warning are not counted");
  // (the whole report: every string scrubbed of the owner's page and file, a mail and the factory's folders)
  fs.mkdirSync(events.RUN_DIR, { recursive: true });
  fs.writeFileSync(path.join(events.RUN_DIR, `${PASS_RUN}.jsonl`), lines.map((l) => JSON.stringify(l)).join("\n"));
  const was = process.env.FACTORY_CAMPAIGN;
  process.env.FACTORY_CAMPAIGN = JSON.stringify({ make: true, dir, footage: [clip], examples: [], url: "https://www.acme-launch.example.com/" });
  try {
    const out = await dr.report({ runId: PASS_RUN, base: "", key: "", dir: path.join(STATE_DIR, "reports-pass") });
    assert.equal(dr.problem(out), "", "the backend's schema v2, unchanged");
    assert.equal(out.issues.length, got.issues.length);
    assert.deepEqual([out.issues[0].flaw, out.issues[0].fix], ["", ""], "no model reads it: the flaw and the fix are the owner's to find");
    assert.match(out.summary, /^made: 6 issue\(s\)/, "the summary by code");
    const text = JSON.stringify(out);
    for (const gone of ["acme-q3-launch-secret", "acme-launch.example.com", "jane@example.com", STATE_DIR.split("\\").join("\\\\")]) assert.ok(!text.includes(gone), `${gone} left in the report`);
  } finally { if (was === undefined) delete process.env.FACTORY_CAMPAIGN; else process.env.FACTORY_CAMPAIGN = was; }
});

test("issue report: what is built holds to the backend's schema v2, and the validator refuses what it would", () => {
  const got = dr.gather(record());
  const r = dr.build({ run: got.run, issues: got.issues.map((x) => ({ ...x, flaw: "", fix: "" })), summary: "", known: { secrets: [], names: [] }, factory: FACTORY });
  assert.equal(dr.problem(r), "");
  assert.deepEqual(Object.keys(r), ["v", "kind", "factory", "run", "issues", "summary"]);
  assert.deepEqual([r.v, r.kind, r.factory], [2, "issue", FACTORY], "no system: the factory's version, commit and Node's");
  assert.match(r.summary, /^made: 4 issue\(s\); first: script:/, "a summary of its own without the agent's");
  const huge = dr.build({ run: { ...got.run, outcome: "crashed" }, issues: Array.from({ length: 60 }, () => ({ stage: "film", kind: "error", what: "w".repeat(400), why: "y".repeat(600), flaw: "f".repeat(600), fix: "x".repeat(600), evidence: Array.from({ length: 12 }, () => "e".repeat(400)) })), summary: "", known: {}, factory: FACTORY });
  assert.equal(dr.problem(huge), "", "capped, cut to 40 issues and to 64 KB");
  const bad = (patch) => dr.problem({ ...structuredClone(r), ...patch(structuredClone(r)) });
  assert.equal(bad(() => ({ extra: 1 })), "report");
  assert.equal(bad(() => ({ v: 1 })), "v");
  assert.equal(bad(() => ({ kind: "crash" })), "kind");
  assert.equal(bad((x) => ({ factory: { ...x.factory, commit: "XYZ" } })), "factory.commit");
  assert.equal(bad((x) => ({ factory: { ...x.factory, os: "win32" } })), "factory", "never the system");
  assert.equal(bad((x) => ({ run: { ...x.run, outcome: "fine" } })), "run.outcome");
  assert.equal(bad((x) => ({ run: { ...x.run, score: 11 } })), "run.score");
  assert.equal(bad((x) => ({ run: { ...x.run, endedAt: "yesterday" } })), "run.endedAt");
  assert.equal(bad(() => ({ issues: [] })), "issues");
  assert.equal(bad((x) => ({ issues: [{ ...x.issues[0], kind: "oops" }] })), "issues[0].kind");
  assert.equal(bad((x) => ({ issues: [{ ...x.issues[0], what: "w".repeat(301) }] })), "issues[0].what");
  assert.equal(bad((x) => ({ issues: [{ ...x.issues[0], note: "" }] })), "issues[0]");
  assert.deepEqual([dr.KINDS, dr.OUTCOMES], [["error", "failed", "passed-below-bar", "held", "warning", "bad-result"], ["posted", "made", "held", "failed", "nothing", "crashed"]]);
});

test("debug report: the endpoint is the backend's site; kept locally always, sent only while the studio's switch is on (off by default); a failed send waits in the outbox for the next run", async () => {
  assert.equal(dr.endpoint("https://coslynx.com"), "https://coslynx.com/api/factory");
  assert.equal(dr.endpoint(""), "");
  assert.deepEqual([dr.supportLink("2026-10-30T10-00-00-000Z-d4e5f6", "https://coslynx.com/api/factory"), dr.supportLink("x", "")], ["https://coslynx.com/support?report=2026-10-30T10-00-00-000Z-d4e5f6", ""]);
  const dir = path.join(config.machine.stateDir, "reports-test");
  // (a real run's record, written by lib/events.js)
  const runId = events.begin({ who: "cli" });
  events.issue("treatment", { kind: "passed-below-bar", what: "kept past the cap", why: "below the gold reels for a@example.com" });
  events.end({ made: [] });
  const sent = [];
  const fetchFn = (status) => async (url, init) => { sent.push({ url, init, body: JSON.parse(init.body) }); if (status === "down") throw new Error("ECONNREFUSED"); return { status }; };
  const opts = { runId, base: "https://coslynx.example/api/factory", key: "licence-key-for-tests", dir };
  fs.rmSync(checkpoints.SETTINGS, { force: true });
  try {
    assert.equal(checkpoints.settings().reports, false, "off unless turned on");
    const off = await dr.report({ ...opts, fetchFn: fetchFn(201) });
    assert.deepEqual([sent.length, fs.existsSync(path.join(dir, `${runId}.json`))], [0, true], "off: kept, never sent");
    assert.equal(off.issues[0].why, "below the gold reels for [email]");
    assert.equal(checkpoints.change({ reports: true }), "");
    await dr.report({ ...opts, fetchFn: fetchFn(503) });
    assert.deepEqual(sent.map((x) => x.body.kind), ["run", "issue"], "the numbers first, then the issues");
    assert.equal(sent[1].url, "https://coslynx.example/api/factory/report");
    assert.equal(sent[1].init.headers.Authorization, "Bearer licence-key-for-tests");
    assert.deepEqual([dr.problemRun(sent[0].body), dr.problem(sent[1].body)], ["", ""]);
    assert.deepEqual(fs.readdirSync(path.join(dir, "outbox")).sort(), [`${runId}.json`, `${runId}.run.json`], "a 503 waits");
    assert.ok(fs.existsSync(path.join(dir, "runs", `${runId}.json`)), "the run report is kept");
    sent.length = 0;
    await dr.report({ ...opts, fetchFn: fetchFn("down") });
    assert.equal(sent.length, 3, "the backend down: the outbox stops at its first try, then this run's two reports are tried");
    assert.equal(fs.readdirSync(path.join(dir, "outbox")).length, 2);
    sent.length = 0;
    // (a report that reached the backend: the log says where to write to us about the run, the form arriving with its id)
    const said = [], info = require("../lib/util/log").logger.info;
    require("../lib/util/log").logger.info = (m) => said.push(String(m));
    try { await dr.report({ ...opts, fetchFn: fetchFn(201) }); } finally { require("../lib/util/log").logger.info = info; }
    assert.equal(sent.length, 4, "the next run sends the outbox, then its own");
    assert.ok(said.includes(`Factory report: stuck, or the reel is not what you wanted? Write to us about this run: https://coslynx.example/support?report=${encodeURIComponent(runId)}`), said.join(", "));
    assert.deepEqual(fs.readdirSync(path.join(dir, "outbox")), []);
    sent.length = 0;
    await dr.report({ ...opts, fetchFn: fetchFn(400) });
    assert.deepEqual(fs.readdirSync(path.join(dir, "outbox")), [], "a report the backend refuses as it is never waits");
    sent.length = 0;
    await dr.report({ ...opts, key: "", fetchFn: fetchFn(201) });
    assert.equal(sent.length, 0, "no licence key: nothing is sent");
    // (afterRun never throws and marks the crash it covered)
    const crash = new Error("boom");
    await dr.afterRun({ crash, fetchFn: async () => assert.fail("no key, no send"), key: "", dir });
    assert.equal(crash.reported, true);
  } finally {
    fs.rmSync(checkpoints.SETTINGS, { force: true });
  }
});

test("debug report: a launcher's failed task has its own issue and a failed outcome; the job's flaw and fix go on the session's issues alone, scrubbed", async () => {
  const dir = path.join(config.machine.stateDir, "reports-task-test");
  const extra = [{ stage: "research", kind: "failed", what: "the research session ended: exit code 1", why: "" }];
  const out = await dr.report({ extra, note: { flaw: "the market verb was refused for a@example.com", fix: "record again" }, key: "", dir });
  assert.equal(dr.problem(out), "");
  assert.equal(out.run.outcome, "failed");
  assert.deepEqual(out.issues.map((x) => [x.stage, x.kind, x.flaw, x.fix]), [["research", "failed", "the market verb was refused for [email]", "record again"]]);
  const runId = events.begin({ who: "cli" });
  events.issue("treatment", { kind: "warning", what: "a step's warning" });
  events.issue("director", { kind: "held", what: "the film gate held the film" });
  events.end({ made: [] });
  const film = await dr.report({ runId, note: { flaw: "the type", fix: "draw it" }, key: "", dir });
  assert.deepEqual(film.issues.map((x) => [x.stage, x.flaw, x.fix]), [["treatment", "", ""], ["director", "the type", "draw it"]]);
});

test("setup: the reports are asked once, after saying they are public and what they hold; Enter is no", async () => {
  const { offerReports, REPORTS_Q } = require("../lib/setup");
  const io = (answer, asked = []) => ({ asked, question: async (q) => { asked.push(q); return answer; } });
  const said = [];
  const log = console.log;
  console.log = (l) => said.push(l);
  try {
    const saved = [];
    const ask = io("");
    assert.equal(await offerReports(ask, (on) => { saved.push(on); return ""; }), false);
    assert.equal(await offerReports(io("y"), (on) => { saved.push(on); return ""; }), true);
    assert.deepEqual(saved, [false, true]);
    assert.deepEqual(ask.asked, [`  ${REPORTS_Q} [y/N] `]);
    const text = said.join("\n");
    assert.match(text, /Run reports are posted publicly as GitHub issues on github\.com\/CosLynxAI\/content-factory, so anyone can read them\./);
    assert.match(text, /never your brand, channel, topic, captions, story, files, paths, accounts or e-mail\./);
    assert.doesNotMatch(text, /unless turned off/);
    assert.match(text, /run report/);
    assert.match(text, /Machine page/);
  } finally {
    console.log = log;
  }
});

test("debug report: state/reports/ keeps the newest reports only, its outbox aside", () => {
  const dir = require("./_fixtures").tmp("reports-cap");
  fs.mkdirSync(path.join(dir, "outbox"));
  for (let i = 0; i < 5; i++) {
    const f = path.join(dir, `r${i}.json`);
    fs.writeFileSync(f, "{}");
    const at = new Date(Date.now() - (5 - i) * 60000);
    fs.utimesSync(f, at, at);
  }
  fs.writeFileSync(path.join(dir, "outbox", "w.json"), "{}");
  dr.pruneReports(dir, 3);
  assert.deepEqual(fs.readdirSync(dir).sort(), ["outbox", "r2.json", "r3.json", "r4.json"]);
  assert.deepEqual(fs.readdirSync(path.join(dir, "outbox")), ["w.json"]);
});

// ---- the run report -----------------------------------------------------------------------------------------------

// What a run's record and job folder hold that must never leave the machine: the reel's words, a person's name, an
// e-mail address, a folder, the owner's notes. The run report is built from all of it.
const PRIVATE = ["Jane Example", "jane@example.com", "C:\\Users\\janex", "/home/janex", "janex", "Why ads change", "my client's launch", "too slow here", "custom: a photo of Jane"];
const RUN = "2026-10-24T10-00-00-000Z-d4e5f6";
const numbersRecord = () => [
  { t: T(0), step: "run", kind: "start", run: RUN, who: "app", pid: 1 },
  { t: T(1), step: "preflight", kind: "done", ms: 1200 },
  { t: T(2), step: "director", kind: "note", title: "Why ads change", pages: ["C:\\Users\\janex\\notes.txt"], job: JOB },
  { t: T(3), step: "C1", kind: "note", checkpoint: "concepts", decided: "a", by: "owner", job: JOB },
  { t: T(5), step: "C2", kind: "note", checkpoint: "treatment", check: [], made: "the owner's edit", changed: [{ line: 1, field: "say" }, { line: 3, field: "kit", from: "freeze", to: "Jane's own kit" }, { line: 4, field: "medium", from: "map", to: "photo" }], job: JOB },
  { t: T(6), step: "director", kind: "wait", why: "the plan's limit", until: T(20), job: JOB },
  { t: T(8), step: "director", kind: "note", judge: "first", film: "films/first.mp4", verdict: "fix", score: 6, notes: ["0:03 too slow here for jane@example.com"], job: JOB },
  { t: T(9), step: "director", kind: "done", ms: 4800000, job: JOB },
  { t: T(10), step: "C4", kind: "note", judge: "final", film: "reel.mp4", verdict: "send", score: 8.5, job: JOB },
  { t: T(12), step: "post", kind: "note", checkpoint: "post", decided: "approve", by: "owner", job: JOB },
  { t: T(13), step: "post", kind: "done", ms: 50000, shared: true, job: JOB },
  { t: T(14), step: "run", kind: "done", made: ["reel-1"] },
];
const CALLS = [
  { stage: "treatment", ms: 300000, inputTokens: 10, cacheReadTokens: 1000, cacheWriteTokens: 100, outputTokens: 500, costUsd: 1.25, ok: true, auth: "plan" },
  { stage: "reelAgent", ms: 4000000, inputTokens: 20, cacheReadTokens: 50000, cacheWriteTokens: 2000, outputTokens: 9000, costUsd: 6.5, ok: true, auth: "plan" },
  { stage: "sendJudge", ms: 90000, inputTokens: 5, cacheReadTokens: 0, cacheWriteTokens: 0, outputTokens: 50, costUsd: 0.2, ok: false, auth: "plan" },
];
// A job folder whose files carry the reel's words and the owner's notes beside the ids the report may take.
function numbersJob() {
  const dir = path.join(config.machine.stateDir, "jobs", JOB);
  fs.mkdirSync(path.join(dir, "decisions"), { recursive: true });
  const script = [{ say: "Jane Example said", kit: "freeze", medium: "map" }, { say: "x", kit: "Jane's own kit", medium: "custom: a photo of Jane" }, { say: "y", kit: "", medium: "photo" }];
  fs.writeFileSync(path.join(dir, "storyboard.json"), JSON.stringify({ id: "reel-why-ads-change", title: "Why ads change", form: "explainer", caption: "my client's launch, by jane@example.com", treatment: { script } }));
  return dir;
}
// Every key and string of `value`, walked.
function walk(value, at = "", out = { keys: [], strings: [] }) {
  if (typeof value === "string") out.strings.push([at, value]);
  else if (value && typeof value === "object") for (const [k, v] of Object.entries(value)) { if (!Array.isArray(value)) out.keys.push([`${at}.${k}`, k, v]); walk(v, `${at}.${k}`, out); }
  return out;
}

test("run report: the run's numbers by code alone: outcome, judges and rounds, stages, calls and cost, studio, kits and mediums, the copy", () => {
  numbersJob();
  const lines = numbersRecord();
  const got = dr.runReport({ lines, got: dr.gather(lines), calls: CALLS, limitWaitMs: 61234.4, peaks: { ramMb: 9216.4, ramStage: "director", diskMb: 3100, diskStage: "C:\Users\jane", samples: 40 }, mode: "copilot", factory: FACTORY, now: Date.parse(T(30)) });
  const r = got.report;
  assert.equal(got.job, JOB);
  assert.equal(dr.problemRun(r), "");
  assert.deepEqual(r.run, { id: RUN, startedAt: T(0), endedAt: T(14), outcome: "posted", score: 8.5, stoppedAt: "", mode: "copilot", form: "explainer" });
  assert.deepEqual(r.judges, [
    { stage: "director", judge: "first", verdict: "fix", score: 6 }, { stage: "C4", judge: "final", verdict: "send", score: 8.5 },
  ]);
  assert.deepEqual(r.stages, [{ stage: "preflight", ms: 1200, ok: true }, { stage: "director", ms: 4800000, ok: true }, { stage: "post", ms: 50000, ok: true }]);
  assert.deepEqual([r.calls.n, r.calls.failed, r.calls.costUsd, r.calls.outputTokens, r.calls.auth, r.calls.limitWaits, r.calls.limitWaitMs], [3, 1, 7.95, 9550, "plan", 1, 61234]);
  assert.deepEqual(r.calls.stages.map((s) => [s.stage, s.n, s.costUsd]), [["treatment", 1, 1.25], ["reelAgent", 1, 6.5], ["sendJudge", 1, 0.2]]);
  assert.deepEqual(r.studio.checkpoints, [{ checkpoint: "concepts", by: "owner", choice: "other" }, { checkpoint: "post", by: "owner", choice: "approve" }], "a choice off the list is other");
  assert.deepEqual(r.studio.edits, [{ line: 0, field: "say", from: "", to: "" }, { line: 2, field: "kit", from: "freeze", to: "other" }, { line: 3, field: "medium", from: "map", to: "photo" }], "a text field by its name alone; a kit off the catalog is other");
  assert.equal(r.studio.asked, 0);
  assert.deepEqual(r.beats, [{ kit: "freeze", medium: "map" }, { kit: "other", medium: "custom" }, { kit: "", medium: "photo" }]);
  assert.equal(r.performance, null);
  assert.deepEqual(r.peaks, { ramMb: 9216, ramStage: "director", diskMb: 3100, diskStage: "" }, "the peaks as numbers and a step id, nothing else");
  assert.equal(dr.problemRun({ ...r, peaks: { ...r.peaks, ramStage: "C:\Users\jane" } }), "peaks");
  assert.equal(dr.problemRun({ ...r, peaks: { ...r.peaks, total: 16384 } }), "peaks", "never the machine's own memory");
  assert.equal(dr.problemRun({ ...r, peaks: null }), "");
  assert.deepEqual(Object.keys(r.copy), ["installedDays", "firstReelDays", "reelsWeek", "reels"]);
  assert.equal(dr.runReport({ lines: [], got: dr.gather([], { crash: new Error("x") }), mode: "autopilot", factory: FACTORY }), null, "a crash before any run has no numbers");
  const failed = [...lines.slice(0, 6), { t: T(9), step: "director", kind: "error", message: "the film failed", job: JOB }, lines.at(-1)];
  assert.deepEqual(["outcome", "stoppedAt"].map((k) => dr.runReport({ lines: failed, got: dr.gather(failed), mode: "copilot", factory: FACTORY }).report.run[k]), ["failed", "director"]);
});

test("run report: a step that warned (a capture with no browser) is not ok; the same step run again without a warning is", () => {
  const lines = [
    { t: T(0), step: "run", kind: "start", run: RUN, who: "app", pid: 1 },
    { t: T(1), step: "director", kind: "start", job: JOB },
    { t: T(2), step: "director", kind: "note", warn: "No real material was found", fix: "log in", job: JOB },
    { t: T(3), step: "director", kind: "done", ms: 1000, job: JOB },
    { t: T(4), step: "director", kind: "start", job: JOB },
    { t: T(5), step: "director", kind: "done", ms: 2000, job: JOB },
    { t: T(6), step: "run", kind: "done" },
  ];
  const r = dr.runReport({ lines, got: dr.gather(lines), mode: "copilot", factory: FACTORY }).report;
  assert.deepEqual(r.stages, [{ stage: "director", ms: 1000, ok: false }, { stage: "director", ms: 2000, ok: true }]);
  assert.equal(dr.problemRun(r), "");
});

test("run report: a path that went on without a stage (events.degraded) is a warning issue of the run and makes its step not ok", () => {
  const lines = [
    { t: T(0), step: "run", kind: "start", run: RUN, who: "app", pid: 1 },
    { t: T(1), step: "voice", kind: "note", degraded: { what: "the voice is the local one", why: "no ElevenLabs key" } },
    { t: T(2), step: "director", kind: "start", job: JOB },
    { t: T(3), step: "director", kind: "note", degraded: { what: "the material scout did not run", why: "" }, job: JOB },
    { t: T(4), step: "director", kind: "done", ms: 1000, job: JOB },
    { t: T(5), step: "run", kind: "done" },
  ];
  const got = dr.gather(lines);
  assert.deepEqual(got.issues.map((x) => [x.stage, x.kind, x.what, x.why]), [["voice", "warning", "the voice is the local one", "no ElevenLabs key"], ["director", "warning", "the material scout did not run", ""]]);
  assert.deepEqual(dr.runReport({ lines, got, mode: "copilot", factory: FACTORY }).report.stages, [{ stage: "director", ms: 1000, ok: false }]);
});

test("run report: never the system, a path, a name, an e-mail, an account or any free text, whatever the run's record holds", () => {
  numbersJob();
  const lines = numbersRecord();
  const r = dr.runReport({ lines, got: dr.gather(lines), calls: CALLS, mode: "copilot", factory: FACTORY }).report;
  const { keys, strings } = walk(r);
  const FORBIDDEN = /^(os|platform|arch|gpu|cpu|memory|ram|hostname|host|machine|path|paths|dir|folder|file|files|home|user|username|name|names|email|e-?mail|account|accounts|handle|handles|title|caption|topic|question|hook|say|text|words|comment|comments|topComments|ip)$/i;
  for (const [at, k] of keys) assert.ok(!FORBIDDEN.test(k), `a forbidden field: ${at}`);
  for (const [at, k, v] of keys) if (/note|feedback/i.test(k)) assert.notEqual(typeof v, "string", `${at} is a count or a yes/no, never the words`);
  for (const [at, s] of strings) {
    assert.match(s, /^$|^[a-z0-9][a-z0-9 ._:-]*$/i, `${at} is an id: "${s}"`);
    assert.ok(!/[\\/@]/.test(s) || /^\d{4}-\d\d-\d\dT/.test(s), `${at} holds no path or address: "${s}"`);
  }
  const text = JSON.stringify(r);
  for (const p of PRIVATE) assert.ok(!text.includes(p), `"${p}" left the machine`);
  // (and the schema refuses one that would)
  assert.equal(dr.problemRun({ ...r, run: { ...r.run, os: "win32" } }), "run");
  assert.equal(dr.problemRun({ ...r, factory: { ...r.factory, os: "win32" } }), "factory");
  assert.equal(dr.problemRun({ ...r, judges: [{ stage: "film", judge: "C:\\Users\\janex", verdict: "", score: null }] }), "judges");
  assert.equal(dr.problemRun({ ...r, beats: [{ kit: "jane@example.com", medium: "" }] }), "beats");
  assert.equal(dr.problemRun({ ...r, studio: { ...r.studio, feedback: "too slow here" } }), "studio");
  assert.equal(dr.problemRun({ ...r, performance: { views: 1, reach: 1, likes: 1, comments: 1, shares: 1, saves: 1, avgWatchPct: 1, hold3sPct: 1, ageDays: 1, source: "web", topComments: ["hi"] } }), "performance");
  assert.equal(dr.problemRun({ ...r, brand: "a".repeat(64) }), "report", "no brand, not even as a hash");
  assert.equal(dr.problemRun({ ...r, gpu: "RTX" }), "report");
});

test("run report: a posted reel's numbers go later as an update of the same run, at most every two days, with its outcome and the owner's note as a yes", async () => {
  const queue = require("../lib/queue");
  const dir = path.join(config.machine.stateDir, "reports-updates");
  numbersJob();
  const lines = numbersRecord();
  const { report: r } = dr.runReport({ lines, got: dr.gather(lines), mode: "copilot", factory: FACTORY });
  const held = { ...r, run: { ...r.run, outcome: "held", endedAt: new Date().toISOString() } };
  fs.mkdirSync(path.join(dir, "runs"), { recursive: true });
  fs.writeFileSync(path.join(dir, "runs", `${RUN}.json`), JSON.stringify({ job: JOB, report: held }));
  assert.deepEqual(dr.updates({ dir }), [], "no numbers yet");
  queue.add({ key: "reel-1", id: "reel-1", dir: path.join(config.machine.stateDir, "jobs", JOB), status: "posted", seconds: 40, feedback: "too slow here, Jane" });
  queue.update("reel-1", { stats: { views: 1200, reach: 900, shares: 12, saves: 30, likes: 80, comments: 4, avgWatchS: 20, skipRate: 0.35, ageDays: 2.04, source: "api", readAt: new Date().toISOString(), topComments: ["jane@example.com loved it"] } });
  const [u] = dr.updates({ dir });
  assert.equal(dr.problemRun(u), "");
  assert.equal(u.run.id, RUN, "the same run");
  assert.equal(u.run.outcome, "posted", "a held reel the owner posted is posted");
  assert.equal(u.studio.feedback, true);
  assert.deepEqual(u.performance, { views: 1200, reach: 900, likes: 80, comments: 4, shares: 12, saves: 30, avgWatchPct: 50, hold3sPct: 65, ageDays: 2, source: "api" });
  assert.ok(!JSON.stringify(u).includes("jane"), "never the comments or the note");
  queue.update("reel-1", { stats: { views: 2000, readAt: new Date(Date.now() + 1000).toISOString() } });
  assert.deepEqual(dr.updates({ dir }), [], "new numbers within two days wait");
  assert.equal(dr.updates({ dir, now: Date.now() + 2.1 * 24 * 3600 * 1000 })[0].performance.views, 2000);
});

test("the orchestration table: per act its calls, sessions, minutes, true $, cache reads and compactions; each decision file kept, changed or dropped; the notes by status", () => {
  const dir = path.join(STATE_DIR, "jobs", "2026-10-28-reel-orchestration-table");
  fs.rmSync(dir, { recursive: true, force: true });
  fs.mkdirSync(dir, { recursive: true });
  const call = (act, ms, costUsd, more = {}) => ({ act, stage: "x", ms, costUsd, cacheReadTokens: 1000, compactions: 0, contextMax: 50000, ...more });
  fs.writeFileSync(path.join(dir, "calls.json"), JSON.stringify({ calls: [
    call("treatment", 60000, 3.16, { session: "s1" }), call("treatment", 30000, 1, { session: "s1", resumed: true }),
    call("film", 540000, 8.15, { session: "s2", compactions: 1, compactMs: 72000, contextMax: 268392, log: "agent.log" }), call("film", 60000, 0.8, { session: "s2", log: "agent.build.kits.exit.log" }), call("", 6000, 0.06, { stage: "lessons" }),
  ] }));
  const file = (step, p) => ({ t: T(1), step, kind: "file", path: p });
  fs.writeFileSync(path.join(dir, events.EVENTS), [file("treatment", "storyboard.json"), file("film", "storyboard.json"), file("treatment", "brief.md"), file("treatment", "story.md"), file("film", "out/x.json")].map((l) => JSON.stringify(l)).join("\n"));
  fs.writeFileSync(path.join(dir, "storyboard.json"), "{}");
  fs.writeFileSync(path.join(dir, "brief.md"), "");
  fs.writeFileSync(path.join(dir, "notes.json"), JSON.stringify([{ status: "made" }, { status: "open" }, { kept: true }]));
  const t = dr.orchestration(dir);
  assert.deepEqual(t.acts, [
    { act: "treatment", calls: 2, sessions: 1, minutes: 1.5, costUsd: 4.16, cacheReadTokens: 2000, compactions: 0, compactMinutes: 0, contextMax: 50000 },
    { act: "film", calls: 2, sessions: 1, minutes: 10, costUsd: 8.95, cacheReadTokens: 2000, compactions: 1, compactMinutes: 1.2, contextMax: 268392 },
    { act: "lessons", calls: 1, sessions: 0, minutes: 0.1, costUsd: 0.06, cacheReadTokens: 1000, compactions: 0, compactMinutes: 0, contextMax: 50000 },
  ]);
  assert.deepEqual(t.totals, { calls: 5, minutes: 11.6, costUsd: 13.17, cacheReadTokens: 5000, compactions: 1, compactMinutes: 1.2 });
  assert.deepEqual(t.turns, [{ log: "agent.log", minutes: 9 }, { log: "agent.build.kits.exit.log", minutes: 1 }], "each agent turn's minutes, a corrective turn apart");
  assert.deepEqual(t.decisions, [{ file: "storyboard.json", by: "treatment", fate: "changed", changedBy: ["film"] }, { file: "brief.md", by: "treatment", fate: "kept" }, { file: "story.md", by: "treatment", fate: "dropped" }]);
  assert.deepEqual(t.notes, { made: 1, open: 1, unrecorded: 1 });
  const text = dr.orchestrationText(t);
  assert.match(text, /^act {11}calls/);
  assert.match(text, /\ntotal {9}5 {6}.*13\.17/);
  assert.match(text, /\nturns: agent\.log 9 min, agent\.build\.kits\.exit\.log 1 min\n/);
  assert.match(text, /storyboard\.json: changed \(by treatment; changed in film\)/);
  assert.equal(t.window, undefined, "no stream window, none shown");
  const calls = JSON.parse(fs.readFileSync(path.join(dir, "calls.json"), "utf8"));
  fs.writeFileSync(path.join(dir, "calls.json"), JSON.stringify({ ...calls, window: 0.4 }));
  assert.match(dr.orchestrationText(dr.orchestration(dir)), /\nplan window: 40% of the 5-hour window while this reel ran, account-wide \(every session on the plan\); this reel's own sessions: \$13\.17\n/, "the account-wide window beside the reel's own spend");
  assert.equal(dr.orchestration(path.join(dir, "none")), null, "no receipts, no table");
  fs.rmSync(dir, { recursive: true, force: true });
});

test("debug report: a public report holds no topic, brand, path, e-mail, link or handle, and the checkers refuse one that does", () => {
  const banned = ["acmewidgets", "rocketry"];
  const dirty = "Acmewidgets rocketry broke at C:/Users/bob/reel.mp4 and /home/bob/x/y.json, mail bob@example.com, see https://acmewidgets.com/a or @bob, \"My Secret Topic\"";
  const out = dr.build({ run: { id: "r1", startedAt: T(0), endedAt: T(1), outcome: "failed", score: null }, banned, known: { secrets: [], names: [], home: "", given: [], roots: [] },
    issues: [{ stage: "film", kind: "failed", what: dirty, why: dirty, flaw: dirty, fix: dirty, evidence: ["raw log line"] }] });
  const text = JSON.stringify(out);
  for (const bit of ["Acmewidgets", "rocketry", "bob", "example.com", "https", "Secret Topic", "reel.mp4", "raw log line"]) assert.ok(!text.includes(bit), bit);
  assert.equal(dr.problem(out, banned), "");
  const bad = (field, v) => dr.problem({ ...out, issues: [{ ...out.issues[0], [field]: v }] }, banned);
  assert.equal(bad("flaw", "see https://x.example/a"), "issues[0].flaw");
  assert.equal(bad("fix", "mail a@b.co"), "issues[0].fix");
  assert.equal(bad("why", "in C:\\Users\\bob\\x"), "issues[0].why");
  assert.equal(bad("what", "in /home/bob/x"), "issues[0].what");
  assert.equal(bad("what", "ask @bob"), "issues[0].what");
  assert.equal(bad("what", "the Acmewidgets reel"), "issues[0].what");
  assert.equal(dr.problem({ ...out, issues: [{ ...out.issues[0], evidence: [] }] }, banned), "issues[0]", "no evidence key");
  const numbers = dr.runReport({ lines: record(), got: dr.gather(record()), mode: "autopilot" }).report;
  assert.equal(dr.problemRun(numbers, banned), "");
  assert.equal(dr.problemRun({ ...numbers, run: { ...numbers.run, form: "acmewidgets" } }, banned), "private text");
  assert.equal(dr.problemRun({ ...numbers, run: { ...numbers.run, form: "acme.com" } }, banned), "private text");
});
