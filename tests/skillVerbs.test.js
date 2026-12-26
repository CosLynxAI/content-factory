require("./_env"); // isolated even when run on its own
// The skills' verbs (step 4b: the factory makes no model call): each prints its task, and `record` checks the agent's
// answer at the trust boundary and keeps it. The launcher gives each skill its own verbs alone. No agent runs here.
const test = require("node:test");
const assert = require("node:assert/strict");
const fs = require("node:fs");
const path = require("node:path");

const tools = require("../lib/tools");
const ds = require("../lib/directorSession");
const queue = require("../lib/queue");
const { STATE_DIR } = require("../lib/util/paths");
const { tmp, withSettings } = require("./_fixtures");

/** Runs verb `name` in `ws`: { code, out }. */
async function run(name, args, ws) {
  let out = "";
  const code = await tools.run(name, args, { ws, print: (s) => { out += `${s}\n`; } });
  return { code, out };
}
const answer = (ws, value, name = "answer.json") => { const f = path.join(ws, name); fs.writeFileSync(f, typeof value === "string" ? value : JSON.stringify(value)); return name; };

test("launcher: each skill runs its own verbs alone; a task's folder holds what it is asked; the film's verbs are Prep's and Build's", () => {
  assert.deepEqual(ds.verbsOf("research").sort(), ["chrome", "grab", "idea", "market", "research", "stats"], "the idea step is the research session's, never a film's: it would queue a second make");
  assert.deepEqual(ds.verbsOf("onboard").sort(), ["channel", "logins", "research"]);
  assert.deepEqual(ds.verbsOf("post"), ["caption"]);
  assert.deepEqual(ds.verbsOf("gold-study"), ["watch", "shelf"], "a gold study reads the shelf and watches its films");
  const film = [...ds.verbsOf("prep"), ...ds.verbsOf("build")];
  for (const v of ["job", "judge", "caption", "channel"]) assert.ok(film.includes(v), v);
  for (const v of ["market", "stats", "logins"]) assert.ok(!film.includes(v), v);
  assert.throws(() => ds.newTask("build"), /a task runs one of the skills/);
  assert.ok(Object.values(require("../lib/tools/verbs").VERBS).every((v) => Array.isArray(v.skills) && v.skills.length), "every verb names the skills that run it");
  assert.throws(() => ds.newTask("nope"), /a task runs one of the skills/);
  const dir = ds.newTask("research", "The numbers only.", { tasks: tmp("tasks") });
  assert.equal(fs.readFileSync(path.join(dir, "task.md"), "utf8"), "The numbers only.\n");
  assert.ok(ds.prompt(dir, "research").startsWith(`Follow the research skill: read ${path.join(__dirname, "..", ".agents", "skills", "research", "SKILL.md")} `), "by its absolute path: the session runs in its folder");
  assert.match(ds.prompt(dir, "research"), /Before your first read in the owner's Chrome: call list_connected_browsers; none listed, call it once more; still none: node run\.js chrome none/);
  const args = ds.sessionArgs(dir, "research");
  const allowed = args.slice(args.indexOf("--allowedTools") + 1, args.indexOf("--disallowedTools"));
  assert.ok(allowed.some((a) => a.includes("node run.js market")) && !allowed.some((a) => /node run\.js (logins|caption|job|render)/.test(a)), "its verbs, no other");
  assert.ok(args.includes("--chrome") && args.includes("dontAsk"), "the research reads in the owner's Chrome, every tool not allowed refused");
  const denied = args.slice(args.indexOf("--disallowedTools") + 1).join(" ");
  assert.match(denied, /studio-key/);
  assert.match(denied, /licence\.json/);
  assert.ok(!ds.sessionArgs(dir, "post").includes("--chrome"), "the post skill's browsing is the posting session's alone");
  assert.ok(ds.skillSection("post", "Post the reel").startsWith("You post one reel to Instagram"));
  assert.throws(() => ds.skillSection("post", "No such section"), /no section/);
});

test("caption: the agent's caption is checked against Instagram's limits, its material's credits added once, kept as the job's caption.txt and on its ledger entry", async () => {
  const job = path.join(STATE_DIR, "jobs", "2026-11-04-reel-caption-test");
  const ws = path.join(job, "agent-pdoom");
  fs.mkdirSync(ws, { recursive: true });
  fs.writeFileSync(path.join(ws, "a.jpg"), "x");
  fs.writeFileSync(path.join(ws, "grabbed.jsonl"), `${[{ file: "a.jpg", url: "https://example.org/a.jpg", credit: "Photo: A. Person (CC BY)" }, { file: "a.jpg", url: "https://example.org/a.jpg", credit: "Photo: A. Person (CC BY)" }].map((r) => JSON.stringify(r)).join("\n")}\n`);
  queue.add({ key: `reel:director:${path.basename(job)}`, id: path.basename(job), format: "reel", status: "rendered", title: "t", dir: job });
  const refused = async (text, why) => { const r = await run("caption", [answer(ws, text, "caption.txt")], ws); assert.equal(r.code, 2, why); return r.out; };
  assert.match(await refused("   ", "empty"), /it is empty/);
  assert.match(await refused("A hook.\n\n#a #b #c #d #e #f", "six hashtags"), /6 hashtags, past Instagram's 5/);
  assert.match(await refused("See https://example.org for more", "a link"), /holds a link/);
  assert.match(await refused("Thanks @someone", "a handle"), /@handle/);
  assert.match(await refused("Big news \u{1F680}", "an emoji past the BMP"), /Basic Multilingual Plane/);
  assert.match(await refused("x".repeat(2190), "past 2200 with its credits"), /past Instagram's 2200/);
  const said = "Why the bridge sang.\n\nIt was the wind, not the steel.\n\n#bridges #physics";
  const ok = await run("caption", [answer(ws, `${said}\r\n`, "caption.txt")], ws);
  assert.equal(ok.code, 0, ok.out);
  const kept = "Why the bridge sang.\n\nIt was the wind, not the steel.\n\nCredits: Photo: A. Person (CC BY)\n\n#bridges #physics";
  assert.equal(fs.readFileSync(path.join(job, "caption.txt"), "utf8"), `${kept}\n`);
  assert.equal(queue.load().items.find((x) => x.key === `reel:director:${path.basename(job)}`).caption, kept);
  // (once the film is rendered, only the material it drew or loaded is credited: research leftovers drop out)
  fs.writeFileSync(path.join(ws, "b.jpg"), "x");
  fs.appendFileSync(path.join(ws, "grabbed.jsonl"), `${JSON.stringify({ file: "b.jpg", url: "https://example.org/b.jpg", credit: "Photo: B. Person (CC BY)" })}\n`);
  fs.mkdirSync(path.join(ws, "out"), { recursive: true });
  fs.writeFileSync(path.join(ws, "out", "film-silent.mp4.json"), JSON.stringify({ media: { loaded: ["b.jpg"] } }));
  const ok2 = await run("caption", [answer(ws, said, "caption.txt")], ws);
  assert.equal(ok2.code, 0, ok2.out);
  assert.equal(fs.readFileSync(path.join(job, "caption.txt"), "utf8"), "Why the bridge sang.\n\nIt was the wind, not the steel.\n\nCredits: Photo: B. Person (CC BY)\n\n#bridges #physics\n");
  // (film join's media log, as the pages named them: a cut-out of a.jpg, a baked post by its snapshot's name)
  fs.appendFileSync(path.join(ws, "grabbed.jsonl"), `${JSON.stringify({ file: "public/media/tw-x-dark.jpg", url: "https://example.org/x", credit: "Post: X" })}\n`);
  fs.writeFileSync(path.join(ws, "out", "film-silent.mp4.json"), JSON.stringify({ media: { loaded: ["a.cut.png", "tw-x-dark"] } }));
  assert.equal((await run("caption", [answer(ws, said, "caption.txt")], ws)).code, 0);
  assert.match(fs.readFileSync(path.join(job, "caption.txt"), "utf8"), /\n\nCredits: Photo: A\. Person \(CC BY\); Post: X\n\n#bridges/);
  assert.equal((await run("caption", [answer(ws, said, "caption.txt"), "--job", "no-such-job"], ws)).code, 2);
  // (a film's session reaches its own job only: another job's caption is never written from it)
  const other = path.join(path.dirname(job), "2026-01-01-other-reel-abc123");
  fs.mkdirSync(other, { recursive: true });
  const cross = await run("caption", [answer(ws, said, "caption.txt"), "--job", path.basename(other)], ws);
  assert.deepEqual([cross.code, /another job/.test(cross.out), fs.existsSync(path.join(other, "caption.txt"))], [2, true, false]);
  assert.equal((await run("caption", [answer(ws, said, "caption.txt"), "--job", path.basename(job)], ws)).code, 0, "its own job by name is fine");
  fs.rmSync(other, { recursive: true, force: true });
  // (--cover: a frame of the job's reel.mp4 becomes cover.jpg; refused with no reel or a bad second)
  assert.equal((await run("caption", [answer(ws, said, "caption.txt"), "--cover", "1"], ws)).code, 2);
  require("../lib/util/media").ffmpeg(["-f", "lavfi", "-i", "testsrc2=size=108x192:rate=30:duration=2", "-pix_fmt", "yuv420p", path.join(job, "reel.mp4")]);
  assert.equal((await run("caption", [answer(ws, said, "caption.txt"), "--cover", "soon"], ws)).code, 2);
  assert.equal((await run("caption", [answer(ws, said, "caption.txt"), "--cover", "1.2"], ws)).code, 0);
  assert.ok(fs.statSync(path.join(job, "cover.jpg")).size > 0);
});

test("market: prints the research asked as data with the answer's shape; record keeps only what holds, merges the evidence and marks the research done", async () => {
  const ws = tmp("market");
  // (a fresh copy, no channel and no research the studio asked: refused with where it is asked, never a task with no topic)
  const none = await withSettings({ "channel.topic": "" }, () => run("market", [], ws));
  assert.equal(none.code, 2);
  assert.match(none.out, /no topic yet.*onboarding/);
  const task = await run("market", [], ws);
  assert.equal(task.code, 0);
  assert.match(task.out, /THE RESEARCH \(the research skill\)/);
  assert.match(task.out, /node run\.js market record <the file>/);
  assert.match(task.out, /<<<CHANNEL-/, "the channel as fenced data");
  assert.equal((await run("market", ["record"], ws)).code, 2, "no file");
  assert.equal((await run("market", ["record", answer(ws, "not json")], ws)).code, 2);
  assert.equal((await run("market", ["record", answer(ws, { competitors: [{ name: "X", url: "javascript:alert(1)" }] })], ws)).code, 2, "nothing that holds");
  const r = await run("market", ["record", answer(ws, { competitors: [{ name: "Rival", url: "https://www.instagram.com/rival/", what: "explainers" }], findings: [{ what: "They ask how it works.", source: "https://www.reddit.com/r/x/comments/1" }] })], ws);
  assert.equal(r.code, 0, r.out);
  assert.match(r.out, /1 competitor\(s\)/);
  const research = require("../lib/research");
  assert.equal(JSON.parse(fs.readFileSync(research.FILE(), "utf8")).status, "done");
  assert.equal(research.evidence().competitors[0].name, "Rival");
});

test("stats: the agent's read of the brand's own profile is checked; another account's profile, a logged-out or limited read gives nothing", async () => {
  await withSettings({ "channel.accounts.instagram": "the_channel" }, async () => {
    const ws = tmp("stats");
    const task = await run("stats", [], ws);
    assert.equal(task.code, 0);
    assert.match(task.out, /@the_channel/);
    assert.match(task.out, /node run\.js stats record <the file>/);
    for (const [raw, why] of [[{ own: false, reels: [] }, /not the logged-in account's own profile/], [{ error: "logged_out" }, /not logged in/], [{ own: true, error: "limited" }, /limiting reads/]]) {
      const r = await run("stats", ["record", answer(ws, raw)], ws);
      assert.equal(r.code, 2);
      assert.match(r.out, why);
    }
    const insights = require("../lib/insights");
    const reader = insights.answerReader({ own: true, reels: [{ code: "AbC1", views: "1.2K", date: "2026-11-01", caption: "Why the bridge sang" }, { code: "AbC1", views: "9" }, { code: "bad code!" }] }, "the_channel");
    const posts = await reader.list();
    assert.deepEqual(posts.map((p) => [p.code, p.views]), [["AbC1", 1200]], "each reel once, a code that is none dropped");
    assert.equal(posts[0].permalink, "https://www.instagram.com/reel/AbC1/");
  });
});

test("logins: prints each site and how a login shows; record keeps the known sites alone and says each as the doctor does", async () => {
  const ws = tmp("logins");
  const task = await run("logins", ["--instagram", "the_channel"], ws);
  assert.match(task.out, /https:\/\/www\.instagram\.com\/the_channel\//);
  assert.match(task.out, /node run\.js logins record <the file>/);
  assert.equal((await run("logins", ["record", answer(ws, { sites: [{ key: "myspace", state: "in" }, { key: "x", state: "maybe" }] })], ws)).code, 2);
  const r = await run("logins", ["record", answer(ws, { sites: [{ key: "x", state: "in", detail: "a home timeline" }, { key: "tiktok", state: "out" }, { key: "instagram", state: "in", own: true, accountType: "business" }] }), "--instagram", "the_channel"], ws);
  assert.equal(r.code, 0, r.out);
  assert.match(r.out, /PASS X login: logged in/);
  assert.match(r.out, /WARN TikTok login: logged out/);
  const saved = require("../lib/siteLogins").saved();
  assert.deepEqual([saved.sites.instagram.accountType, saved.account], ["business", true]);
  assert.equal(require("../lib/siteLogins").handleFor("not a handle!"), "");
});

test("channel: works on a make's own channel alone; record lays the agent's name and topic by the doctor's rules and never writes this copy's channel", async (t) => {
  const ws = tmp("channel");
  const keep = process.env.FACTORY_CHANNEL_FILE;
  t.after(() => { if (keep === undefined) delete process.env.FACTORY_CHANNEL_FILE; else process.env.FACTORY_CHANNEL_FILE = keep; });
  delete process.env.FACTORY_CHANNEL_FILE;
  assert.equal((await run("channel", [], ws)).code, 2, "no make's channel");
  const outside = path.join(tmp("not-a-make"), "channel.json");
  fs.writeFileSync(outside, "{}");
  process.env.FACTORY_CHANNEL_FILE = outside;
  assert.equal((await run("channel", [], ws)).code, 2, "a channel file outside state/makes/");
  const mc = require("../lib/makeChannel");
  const file = path.join(STATE_DIR, "makes", "m1", "channel.json");
  fs.mkdirSync(path.dirname(file), { recursive: true });
  const base = mc.template();
  require("../lib/channelFile").write({ channel: { ...base.channel, name: "acme.example", topic: "acme.example" }, topics: base.topics }, file);
  fs.writeFileSync(path.join(path.dirname(file), "make.json"), JSON.stringify({ brief: "Our invoicing app for plumbers", url: "https://acme.example/" }));
  process.env.FACTORY_CHANNEL_FILE = file;
  const task = await run("channel", [], ws);
  assert.equal(task.code, 0, task.out);
  assert.match(task.out, /<<<BRIEF-[\s\S]*Our invoicing app for plumbers/);
  assert.match(task.out, /node run\.js channel record <the file>/);
  assert.equal((await run("channel", ["record", answer(ws, { nothing: true })], ws)).code, 2, "no topic, name or setup that holds");
  const r = await run("channel", ["record", answer(ws, { name: "Acme", topic: "Invoicing for plumbers who hate paperwork" })], ws);
  assert.equal(r.code, 0, r.out);
  const got = require("../lib/channelFile").read(file).data.channel;
  assert.deepEqual([got.name, got.topic], ["Acme", "Invoicing for plumbers who hate paperwork"]);
  assert.equal(mc.onboarded(path.dirname(file)), true, "a recorded setup is marked, so a retried make does not onboard again");
});

test("judge film: a hold outside every beat is the nearest beat's (a tail the last one's), so its notes.md can excuse it", () => {
  const { beatAt } = require("../lib/tools/verbs");
  const beats = [{ id: "b1", from: 0, to: 4 }, { id: "b2", from: 5, to: 9 }];
  assert.deepEqual([beatAt(beats, 2), beatAt(beats, 4.2), beatAt(beats, 4.8), beatAt(beats, 11), beatAt([], 1)], ["b1", "b1", "b2", "b2", ""]);
});

test("hfguard render from the command line: no free slot in its wait fails with the slot's note, never an exit a caller reads as rendered", () => {
  const hf = require("../lib/util/hfguard");
  const ws = tmp("hf-queue");
  fs.mkdirSync(path.join(ws, "hf", "b1"), { recursive: true });
  fs.writeFileSync(path.join(ws, "hf", "b1", "index.html"), "<!doctype html><html><head></head><body></body></html>");
  const r = hf.run(["render", "b1"], { workspace: ws, spawn: () => { throw new Error("no render"); }, slot: { timeoutMs: 1, pollMs: 1, slots: 0, dir: path.join(ws, "slots") } });
  assert.equal(r.status, 1);
  assert.match(r.out, /^hfguard: hf-b1: /);
  // (L1: a builder's render or motion draft waits for a slot as long as its shell cap leaves past its own run, never a fixed short wait)
  const cap = { BASH_DEFAULT_TIMEOUT_MS: String(35 * 60000) }, own = hf.RENDER_MS + 60000;
  assert.deepEqual([hf.cliSlot("motion", cap).timeoutMs, hf.cliSlot("render", cap).timeoutMs + 5 * 60000], [35 * 60000 - own, 35 * 60000 - own], "a render's still after it counted");
  assert.deepEqual([hf.cliSlot("motion", {}), hf.cliSlot("motion", { BASH_DEFAULT_TIMEOUT_MS: "60000" }).timeoutMs], [{}, 0], "outside a session the slot's own wait; a cap too short waits none");
});

test("chrome none in a research task: chrome.md in its folder names what the ideas go without, and the line goes atop ideas.md", async () => {
  const dir = ds.newTask("research", "Pick the next reel.", { tasks: tmp("tasks") }), was = process.env.FACTORY_SKILL;
  process.env.FACTORY_SKILL = "research";
  try {
    const r = await run("chrome", ["none"], dir);
    assert.equal(r.code, 0, r.out);
    assert.match(fs.readFileSync(path.join(dir, "chrome.md"), "utf8"), /without it, the brand's own accounts, this week's Instagram and TikTok trends and live competitor outliers/);
    assert.match(r.out, /put this line at the top of ideas\.md: never wait for the browser or ask the owner/);
  } finally {
    if (was === undefined) delete process.env.FACTORY_SKILL; else process.env.FACTORY_SKILL = was;
  }
});

