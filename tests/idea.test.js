// The idea step's context (lib/idea.js): the brand's own reels, their numbers and what they taught reach the pick; another
// brand's never do; no e-mail address reaches it; a brand-new channel reads "none yet".
require("./_env"); // isolated even when run on its own
const test = require("node:test");
const assert = require("node:assert/strict");
const fs = require("node:fs");
const path = require("node:path");
const idea = require("../lib/idea");
const queue = require("../lib/queue");
const ratings = require("../lib/ratings");
const channels = require("../lib/channels");
const { STATE_DIR } = require("../lib/util/paths");

const JOBS = path.join(STATE_DIR, "jobs");
const job = (name, files = {}, root = JOBS) => {
  const dir = path.join(root, name);
  fs.mkdirSync(dir, { recursive: true });
  for (const [f, text] of Object.entries(files)) { fs.mkdirSync(path.dirname(path.join(dir, f)), { recursive: true }); fs.writeFileSync(path.join(dir, f), text); }
  return dir;
};
const reel = (key, at, o) => { queue.add({ key, id: key, format: "reel", ...o }); queue.update(key, { createdAt: at }); };
const line = (text, title) => text.split("\n").find((l) => l.includes(`"${title}"`)) || "";

test("a brand-new channel: every part of the context says none yet, nothing is made up", () => {
  assert.equal(idea.lessons(), "None yet: no reel of this brand has been rated, held or judged.");
  assert.deepEqual(idea.recentReels(), []);
  const t = idea.task(process.cwd());
  for (const part of [/THE CHANNEL: [^\n]*<<<CHANNEL-/, /THE RECENT REELS[^\n]*\nnone yet\n/, /WHAT THE LAST REELS TAUGHT/, /"frame": "<optional: 9:16 \| 3:4 \| 4:5 \| 16:9>"/, /"voice": "<optional: off \| adam \(/, /"goal": "<optional/, /"creative": \{"objective"/, /"music": "<optional: trend:/]) assert.match(t, part);
  assert.doesNotMatch(t, /THE MARKET RESEARCH|THE HOUSE RULES|THE STORY FORMATS|THE COMMUNITIES|pitch read/, "the channel's brief, its reels and lessons, the ask and the shape only");
});

test("the market says its age and marks face-led outliers", (tt) => {
  const updated = new Date(Date.now() - 5 * 864e5).toISOString().slice(0, 10);
  tt.mock.method(require("../lib/research"), "evidence", () => ({ updated, outliers: [{ url: "https://www.instagram.com/reel/F/", views: "1M", ratio: 9, face: true }] }));
  const m = idea.market();
  assert.match(m, new RegExp(`updated ${updated}, 5 day\\(s\\) ago[^\\n]*an outlier marked face is carried by a person on camera`));
  assert.match(m, /"face": true/);
});

test("the lessons: the owner's rating, line and last note, the gate's held verdict and its top cause, the ledger's reason, tagged idea or making; this brand only, never outside state/jobs, no address", (tt) => {
  const mine = channels.currentId();
  const held = job("2026-11-12-reel-held-a1", { "brief.json": JSON.stringify({ audience: "builders" }) });
  const judged = job("2026-11-11-reel-judged-b2", {
    "out/c4/verdict-1.json": JSON.stringify({ pass: false, why: ["overall is under 8.5", "hook 7 is under a single look's floor (7.5)", "a third"], root_causes: [{ rank: 1, cause: "the payoff locks down for 6 s", fix: "move the camera through the hold" }] }),
    "owner-notes.jsonl": `${JSON.stringify({ id: "n-abc-123456", at: "2026-11-11T11:00:00Z", text: "an older live note" })}\n${JSON.stringify({ id: "n-abc-234567", at: "2026-11-11T12:00:00Z", text: "the hook is too slow, tell mailto:me@example.com" })}\n`,
  });
  const passed = job("2026-11-10-reel-passed-c3", { "out/c4/verdict-1.json": JSON.stringify({ overall: 8.9, pass: true, root_causes: [{ cause: "never shown" }] }) });
  const other = job("2026-11-13-reel-other-brand-d4", { "failed.md": "Flaw: the other brand's secret flaw\n" });
  const outside = job("elsewhere", { "failed.md": "Flaw: a file outside the jobs\n" }, path.join(STATE_DIR, ".."));
  const site = job("2026-11-09-reel-https-acme-f6", { "brief.json": JSON.stringify({ brief: "https://acme.example/", url: "https://acme.example/" }) });
  reel("r-held", "2026-11-12T10:00:00Z", { status: "rejected", title: "Held film", dir: held, reason: "Held: the heading only", brand: mine });
  reel("r-judged", "2026-11-11T10:00:00Z", { status: "rejected", title: "Judged film", dir: judged, brand: mine });
  reel("r-passed", "2026-11-10T10:00:00Z", { status: "rendered", title: "Passed film", dir: passed, brand: mine });
  reel("r-site", "2026-11-09T10:00:00Z", { status: "failed", title: "https://acme.example/", dir: site, error: "spawn ENOENT", brand: mine });
  reel("r-old", "2026-10-21T10:00:00Z", { status: "rejected", title: "Old film", reason: "the send judge scored it 7/10", audience: "marketers", brand: mine });
  reel("r-thin", "2026-10-20T12:00:00Z", { status: "skipped", title: "Thin film", reason: "too thin to teach: 0 facts", brand: mine });
  reel("r-outside", "2026-10-20T10:00:00Z", { status: "rejected", title: "Outside film", dir: outside, reason: "read from the ledger only", brand: mine });
  reel("r-making", "2026-11-14T10:00:00Z", { status: "making", title: "Being made", dir: job("2026-11-14-reel-making-e5", { "out/c4/verdict-1.json": JSON.stringify({ overall: 6, pass: false, why: ["round 1 only"] }) }), brand: mine });
  reel("r-other", "2026-11-13T10:00:00Z", { status: "rejected", title: "Other brand's film", dir: other, reason: "theirs", brand: "another-brand" });
  ratings.add({ job: path.basename(passed), story: 5, picture: 4.5, classes: ["voice"], pictureLine: "flat voice, write to owner@example.com or me%40example.com; keep logo@2x.png" });
  tt.mock.method(channels, "list", () => [{ id: mine }, { id: "another-brand" }]);

  const l = idea.lessons(null, { n: 20 });
  assert.equal(l.split("\n").length, 6, l);
  assert.match(line(l, "Held film"), /^- \(making\) 2026-11-12 "Held film": rejected: Held: the heading only$/);
  assert.match(line(l, "Judged film"), /: the owner's last note: "the hook is too slow, tell \[an address\]"; the film judge scored it below its line, at no score \(overall is under 8\.5; hook 7 is under a single look's floor \(7\.5\)\); the judges' top cause: the payoff locks down for 6 s \(fix: move the camera through the hold\)$/, "the owner's newest live note; no score is said so");
  assert.match(line(l, "Passed film"), /: the owner rated it story 5\/10, picture 4\.5\/10 \("flat voice, write to \[an address\] or \[an address\]; keep logo@2x\.png"\) \(missed: [^)]+\)$/, "a passed film's own causes are no lesson; the owner's rating is");
  assert.match(line(l, "Old film"), /^- \(making\) .*: rejected: the send judge scored it 7\/10/);
  assert.match(line(l, "Thin film"), /^- \(idea\) .*: skipped: too thin to teach/);
  assert.match(line(l, "Outside film"), /: rejected: read from the ledger only$/, "a folder outside state/jobs is never read");
  assert.doesNotMatch(l, /@example\.com|another|secret|never shown|round 1 only|outside the jobs|acme|ENOENT|older live note/, "no other brand, no address, no film still being made, no failed run's error");
  assert.equal(idea.lessons(null, { n: 2 }).split("\n").length, 2, "bounded");

  tt.mock.method(channels, "list", () => [{ id: mine }]);
  reel("r-untagged", "2026-10-01T10:00:00Z", { status: "skipped", title: "Untagged film", reason: "an old reel" });
  queue.update("r-untagged", { brand: undefined });
  assert.match(idea.lessons(null, { n: 20 }), /"Untagged film": skipped: an old reel/, "an untagged reel is the one current brand's");
  const theirs = idea.lessons("another-brand", { n: 20 });
  assert.match(theirs, /"Other brand's film": flaw: the other brand's secret flaw/);
  assert.doesNotMatch(theirs, /Untagged|Held film/, "a make on another brand's channel reads its own reels, never this copy's untagged ones");
  tt.mock.method(channels, "list", () => [{ id: mine }, { id: "another-brand" }]);

  // (a posted reel's numbers once settled, "not settled" while they grow)
  const ago = (days) => new Date(Date.now() - days * 864e5).toISOString();
  reel("r-posted", "2026-10-02T10:00:00Z", { status: "posted", title: "Posted film", postedAt: ago(10), stats: { views: 1200, shares: 3, saves: 4 }, brand: mine });
  reel("r-fresh", "2026-10-03T10:00:00Z", { status: "posted", title: "Fresh film", postedAt: ago(0.5), stats: { views: 40 }, brand: mine });
  const recent = idea.recentReels(20);
  assert.deepEqual(recent.map((x) => [x.title, x.audience]).slice(0, 8), [["Being made", ""], ["Held film", "builders"], ["Judged film", ""], ["Passed film", ""], ["a film of acme.example", ""], ["Old film", "marketers"], ["Thin film", ""], ["Outside film", ""]], "the brief's audience, else the ledger's; a page's address is never a title; another brand's reel is never listed");
  assert.deepEqual([recent.find((x) => x.title === "Posted film").did, recent.find((x) => x.title === "Fresh film").did, recent.find((x) => x.title === "Held film").did], ["1,200 views, 3 shares, 4 saves", "numbers not settled yet", ""]);

  const t = idea.task(process.cwd());
  assert.doesNotMatch(t, /Other brand's film|secret flaw|@example\.com/);
  assert.match(t, /THE RECENT REELS[\s\S]*"Held film" \(rejected, for builders\)/);
});

test("the pick's frame, voice, music, goal and creative brief land in the request with their why and in ask.md's system pick, never as the owner's", () => {
  const a = {
    idea: "Why one-shot drafts look alike", title: "One prompt, one look", why: "the week's top question", frame: "4:5", market: [{ url: "https://www.instagram.com/reel/AAA/", why: "its hook: a photo everyone has taken" }], voice: "george", music: "trend:night-drive", goal: "comments asking how",
    creative: { tone: "dry and precise", cta: "Comment HOW", mandatories: [{ kind: "text", text: "the draft beside the fix" }], mustNots: ["promise views"] },
    picks: { frame: "the feed's tallest still frame", voice: "a warm storyteller for builders", tone: "the brief's tone of voice", mandatories: "the reveal needs the comparison" },
    show: [{ what: "the two drafts side by side", from: "https://drafts.example.com/gallery" }],
  };
  const { r } = idea.record(a, process.cwd());
  assert.deepEqual(r.show, [{ what: "the two drafts side by side", from: "https://drafts.example.com/gallery" }], "what the film shows rides into the job");
  assert.deepEqual([r.frame, r.voice, r.music, r.goal, r.creative.tone, r.picks.frame, r.picks.voice, r.picks.goal, r.picks.tone], ["4:5", "george", "trend:night-drive", "comments asking how", "dry and precise", "the feed's tallest still frame", "a warm storyteller for builders", "the week's top question", "the brief's tone of voice"]);
  const [owner, picked] = require("../lib/campaign").askOf(r).split("# The system's pick");
  assert.doesNotMatch(owner, /Goal|Tone|Must|Comment HOW|night-drive/, "a picked field is never the owner's, so never a clause the judge holds the film to");
  for (const row of [/- Frame: 4:5 \(the feed's tallest still frame\)/, /- Voice: george \(a warm storyteller for builders\)/, /- Music: trend:night-drive/, /- Goal: comments asking how/, /- Tone: dry and precise \(the brief's tone of voice\)/, /- Call to action: Comment HOW/, /- Must show: the draft beside the fix \(text\) \(the reveal needs the comparison\)/, /- Must not: promise views/, /- Takes after \(market reels: [^\n]*\): https:\/\/www\.instagram\.com\/reel\/AAA\/ \(its hook: a photo everyone has taken\) \(the week's top question\)/]) assert.match(picked, row);
  assert.deepEqual(r.market, [{ url: "https://www.instagram.com/reel/AAA/", why: "its hook: a photo everyone has taken" }], "the market reels the pick takes after ride in the request");});

test("a pick that names no market reel, with no owner example, gets at most two of the research's proven reels on its own subject, none off it and none for a filler word", (tt) => {
  const reel = (id, ratio, more) => ({ url: `https://www.instagram.com/reel/${id}/`, ratio, ...more });
  tt.mock.method(require("../lib/research"), "evidence", () => ({ outliers: [
    reel("ON1", 4, { topic: "a sourdough loaf collapses at altitude", why: "the fall on camera" }),
    reel("ON2", 9, { topic: "proofing bread up high" }),
    reel("ON3", 3, { angle: "baking at altitude", captionHook: "thin air" }),
    reel("OFF", 50, { topic: "cats about their keyboards", why: "cute" }),
    reel("LOW", 1, { topic: "sourdough at altitude" }),
  ] }));
  const a = { idea: "Why proofing sourdough bread at altitude collapses the loaf, and what that is about", title: "Altitude eats your loaf", why: "the week's top question" };
  const { r } = idea.record(a, process.cwd());
  assert.deepEqual(r.market.map((m) => m.url), ["https://www.instagram.com/reel/ON1/", "https://www.instagram.com/reel/ON2/"], "two at most, the best fit first; the cat reel shares only 'about', a common word; a reel under the ratio never");
  assert.match(r.market[0].why, /^a competitor's reel at 4x its account's typical views on a sourdough loaf collapses at altitude: the fall on camera$/);
  assert.match(r.picks.market, /attached by the idea step/);
  assert.deepEqual(idea.onSubject({ title: "Tax deadlines for freelancers", idea: "the quarterly filing" }), [], "nothing on the subject: none attached");
});

test("an idea miss: a held film's hook or story under a look's floor is tagged (idea) with its scores; the market's outliers reach the director with their links and numbers", (tt) => {
  const mine = channels.currentId();
  tt.mock.method(channels, "list", () => [{ id: mine }]);
  const weak = job("2026-11-20-reel-weak-hook-a7", { "out/c4/verdict-1.json": JSON.stringify({ pass: false, overall: 6.67, axes: { hook: 6.33, story: 7.67 }, why: ["overall is under 8.5"], root_causes: [{ cause: "the sheet sits still" }] }) });
  const made = job("2026-11-22-reel-made-c9", { "out/c4/verdict-1.json": JSON.stringify({ pass: false, overall: 7, axes: { hook: 8, story: 7.5 }, why: ["overall is under 8.5"] }) });
  reel("r-weak", "2026-11-20T10:00:00Z", { status: "rejected", title: "Weak hook film", dir: weak, brand: mine });
  reel("r-made", "2026-11-22T10:00:00Z", { status: "rejected", title: "Made film", dir: made, brand: mine });
  const l = idea.lessons(null, { n: 20 });
  assert.match(line(l, "Weak hook film"), /^- \(idea\) .*the film judge scored it below its line, at 6\.67 \(overall is under 8\.5\), hook 6\.33, story 7\.67/);
  assert.match(line(l, "Made film"), /^- \(making\) /, "a hook and story at the floor are the making's");
  // (reel a668f7: the captions' render timed out before any verdict: the machine's miss, never the idea's)
  const broke = job("2026-11-26-reel-broke-g4", { "failed.md": "# Failed at the mix\r\n\r\nFlaw: the captions' layer timed out on every chunk.\r\nFix: re-run the mix on a freed computer.\r\n" });
  reel("r-broke", "2026-11-26T10:00:00Z", { status: "rejected", title: "Broke film", dir: broke, brand: mine });
  assert.match(line(idea.lessons(null, { n: 20 }), "Broke film"), /^- \(render\) .*flaw: the captions' layer timed out on every chunk\.; next time: re-run the mix on a freed computer\.$/, "Flaw and Fix (CRLF too), never a stray \\r");
  assert.deepEqual(idea.recentReels(20).filter((x) => x.stopped).map((x) => x.title), ["Broke film", "a film of acme.example"], "only the machine-stopped reels (a failed.md, a failed run)");
  assert.match(idea.task(process.cwd()), /"Broke film"[^\n]*\(the machine stopped it before any film: its idea is open to make again/, "the recent reels never ban its idea");
  const evidence = { updated: "2026-11-12", outliers: [{ url: "https://www.instagram.com/reel/AAA/", views: "447K", ratio: 6, firstFrame: "a RAW photo, 5MB", captionHook: "Where did the data go?", format: "paradox then diagram", baseline: [{ url: "x" }] }], questions: [{ question: "How much does it cost?", heat: "976 likes", url: "https://www.instagram.com/reel/BBB/" }] };
  tt.mock.method(require("../lib/research"), "evidence", () => evidence);
  const m = idea.market();
  for (const part of [/"url": "https:\/\/www\.instagram\.com\/reel\/AAA\/"/, /"views": "447K"/, /"ratio": 6/, /"firstFrame": "a RAW photo, 5MB"/, /"captionHook": "Where did the data go\?"/, /"url": "https:\/\/www\.instagram\.com\/reel\/BBB\/"/]) assert.match(m, part);
  assert.doesNotMatch(m, /baseline/, "an outlier's baseline reels stay the factory's");
  // (run b20c6f: Threads' visible counts outranked the audience's own Reddit questions, whose votes were not seen)
  const q = (question, where, heat) => ({ question, where, heat });
  tt.mock.method(require("../lib/research"), "evidence", () => ({ questions: [q("NYT memo", "Threads", "257K views"), q("Photoshop tag", "Threads", "90K views"), q("C2PA", "X", "12K likes"), q("Shorts at 0 views", "r/NewTubers", "votes not seen")] }));
  const mixed = idea.market();
  assert.deepEqual(JSON.parse(/<<<MARKET-[^\n]+\n([\s\S]*)\nMARKET-/.exec(mixed)[1]).questions.map((x) => x.question), ["NYT memo", "C2PA", "Shorts at 0 views", "Photoshop tag"], "each source takes its turn");
  assert.match(mixed, /a question's heat compares only within its own source, and a heat not seen is unknown, never low/);
  tt.mock.method(require("../lib/research"), "evidence", () => evidence);
  const ago = (d) => new Date(Date.now() - d * 864e5).toISOString().slice(0, 10);
  // (a mark saved months ago is stale: rising is read against today from the first reel's day)
  evidence.competitors = [{ name: "Old rival", url: "https://www.instagram.com/old/", what: "tutorials", rising: true, since: ago(200), date: "2026-11-12" }, { name: "New rival", url: "https://new.example/", what: "a studio, $49 a month", rising: false, since: ago(10), firstSeen: "2026-11-12" }];
  evidence.outliers[0].gated = "LINK";
  const c = JSON.parse(/<<<MARKET-[^\n]+\n([\s\S]*)\nMARKET-/.exec(idea.market())[1]);
  assert.deepEqual(c.competitors.map((x) => [x.name, x.rising]), [["New rival", true], ["Old rival", undefined]], "the writers see the rivals, rising today first, a stale mark dropped");
  assert.equal(c.outliers[0].gated, "LINK", "a keyword-gated outlier is marked");
});

test("idea record in an idea task: its idea whole (refused over the brief's length, never cut), ideas.md whole, a grabbed hero by its file, written as the make request", () => {
  fs.mkdirSync(path.join(STATE_DIR, "tasks"), { recursive: true });
  const ws = fs.mkdtempSync(path.join(STATE_DIR, "tasks", "research-record-"));
  fs.writeFileSync(path.join(ws, "ideas.md"), "1. The quota wall: 40 replies.\n");
  fs.mkdirSync(path.join(ws, "public", "media"), { recursive: true });
  fs.writeFileSync(path.join(ws, "public", "media", "limits.png"), "png");
  const a = { idea: "The quota wall: why it happens", title: "The quota wall", why: "a question with heat", show: [{ what: "the limits page", from: "https://docs.example.com/limits", got: "public/media/limits.png" }, { what: "a server room", from: "vault:abc123", got: "public/media/none.png" }] };
  assert.throws(() => idea.record({ ...a, why: "" }, ws), /no why/);
  assert.throws(() => idea.record({ ...a, idea: "x ".repeat(400) }, ws), /the idea is 799 characters, over 600: tighten it \(it is never cut\)/);
  const { r, file } = idea.record(a, ws);
  assert.equal(r.idea, "The quota wall: why it happens");
  assert.match(r.ideas, /The quota wall: 40 replies/, "the research's ideas.md rides whole");
  assert.deepEqual(r.show, [{ what: "the limits page", from: "https://docs.example.com/limits", got: path.join(ws, "public", "media", "limits.png") }, { what: "a server room", from: "vault:abc123" }], "a picture in the folder by its file; none there, its words only");
  assert.equal(file, path.join(require("../lib/studio/control").MAKES, `${r.id}.json`));
  assert.equal(JSON.parse(fs.readFileSync(file, "utf8")).check, false);
  fs.rmSync(ws, { recursive: true, force: true });
});
test("idea start: a step whose session crashed or recorded no reel is a failure, said on its stamp with why, until a reel is made", async () => {
  assert.equal(await idea.start({}, { run: () => 0 }).done, "");
  assert.deepEqual(Object.keys(idea.failed()), ["at", "why"]);
  assert.equal(idea.failed().why, "recorded no reel");
  assert.equal(await idea.start({}, { run: () => 3 }).done, "");
  assert.equal(idea.failed().why, "ended with exit code 3, no reel recorded");
  assert.equal(await idea.start({}, { run: () => { throw new Error("the session crashed"); } }).done, "");
  assert.equal(idea.failed().why, "failed: the session crashed");
});
