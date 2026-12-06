// The onboarding's account and market research (lib/research.js) and its new channel fields: the research skill's task
// (what is asked, as fenced data, and nothing of the owner), its answer checked at the trust boundary, the market evidence
// merged by address with dates and saved for the writers, the channel's proposals and their apply, the doctor's rules for
// an audience's profile and stage, and a channel.json written only when they hold. No agent runs here.
require("./_env");
const test = require("node:test");
const assert = require("node:assert/strict");
const fs = require("node:fs");
const path = require("node:path");
const fixtures = require("./_fixtures");
const { withConfig } = require("./_env");
const config = require("../config");
const research = require("../lib/research");
const doctor = require("../lib/doctor");
const channelFile = require("../lib/channelFile");
const channel = require("../lib/channel");

const KEYS = config.channel.audiences.map((a) => a.key);
// A trend is shown by dated posts on distinct accounts; its count is theirs, never the reply's claim.
const post = (account, n, day, over = {}) => ({ url: `https://www.tiktok.com/@${account}/video/${n}?lang=en`, account, date: day, ...over });
const trendOf = (over = {}) => ({ kind: "format", name: "Split-screen reply", url: "https://www.tiktok.com/@a/video/1", what: "w", how: "h", idea: "i", ...over });

// An account's usual reels at `views` each (the median an outlier is measured against), none naming an account.
const usuals = (views, n = 11) => Array.from({ length: n }, (_, i) => ({ url: `https://www.instagram.com/reel/USUAL${i}/`, views, pinned: false }));
const INPUTS = () => research.inputsOf({
  topic: config.channel.topic,
  audiences: config.channel.audiences.map((a) => ({ key: a.key, who: a.who })),
  own: ["https://www.instagram.com/some-account/", "https://example.org/shop?session=abc123#top", "javascript:alert(1)"],
  competitors: ["A Rival https://www.instagram.com/a-rival/", { name: "Another", url: "" }, "https://www.tiktok.com/@third"],
  communities: ["r/NewTubers", "https://forum.example.net/board", "ftp://x.y/z"],
});
const REPLY = {
  browser: "connected",
  competitors: [
    { name: "A Rival", url: "https://www.instagram.com/a-rival/", what: "reels on editing tricks", hooks: ["You are doing captions wrong"], formats: ["talking head with b-roll"] },
    { name: "Fourth", url: "https://www.youtube.com/@fourth", what: "long explainers cut to shorts", hooks: [], formats: ["screen recording"] },
  ],
  marketSources: [{ url: "https://www.reddit.com/r/NewTubers/", what: "new creators asking why views stall" }],
  findings: [{ what: "people think posting time matters more than the first second", source: "https://www.reddit.com/r/NewTubers/comments/1/x/" }],
  audiences: [{ key: KEYS[0], profile: { life: "posts after work", problem: "views stall at 200", tried: "hashtags", objections: "the algorithm is luck", desires: "know what to change" }, awarenessStage: "problem-aware" }],
  feeds: ["https://blog.example.com/feed.xml", "http://insecure.example.com/feed"],
  subreddits: ["r/NewTubers", "bad name!"],
};

/** Runs fn with the saved market evidence (state/market.json) set to `r` (none for undefined), put back after. */
function withEvidence(r, fn) {
  const file = research.MARKET_FILE();
  const old = fs.existsSync(file) ? fs.readFileSync(file) : null;
  fs.mkdirSync(path.dirname(file), { recursive: true });
  if (r === undefined) fs.rmSync(file, { force: true }); else fs.writeFileSync(file, JSON.stringify(r));
  const restore = () => { if (old) fs.writeFileSync(file, old); else fs.rmSync(file, { force: true }); };
  let out;
  try { out = fn(); } catch (e) { restore(); throw e; }
  if (out && typeof out.then === "function") return out.finally(restore);
  restore();
  return out;
}

test("research: the owner's inputs keep only http(s) addresses, no query or credentials, and subreddits as addresses", () => {
  const i = INPUTS();
  assert.deepEqual(i.own, ["https://www.instagram.com/some-account/", "https://example.org/shop"]);
  assert.deepEqual(i.competitors, [{ name: "A Rival", url: "https://www.instagram.com/a-rival/" }, { name: "Another", url: "" }, { name: "", url: "https://www.tiktok.com/@third" }]);
  assert.deepEqual(i.communities, ["https://www.reddit.com/r/NewTubers/", "https://forum.example.net/board"]);
  assert.equal(research.inputsOf({ topic: "x", competitors: Array(30).fill("https://a.example/") }).competitors.length, research.INPUTS.competitors);
  assert.equal(research.cleanUrl("https://user:pw@a.example/x"), "");
  assert.equal(research.cleanUrl("https://a.example/mail/jane@example.com"), "", "an e-mail address in an address");
});

test("research: with none asked, the channel's own subreddits and feeds are the communities it reads", () => {
  const got = withConfig({ "topics.subreddits": ["Sourdough"], "topics.feeds": ["https://a.example/feed"] }, () => research.asked(path.join(fixtures.tmp("asked"), "none.json")).inputs.communities);
  assert.deepEqual(got, ["https://www.reddit.com/r/Sourdough/", "https://a.example/feed"]);
  const many = withConfig({ "topics.subreddits": Array.from({ length: 12 }, (_, i) => `Sub${i}`), "topics.feeds": ["https://a.example/feed"] }, () => research.asked(path.join(fixtures.tmp("asked"), "none.json")).inputs.communities);
  assert.ok(many.includes("https://a.example/feed") && many.length === 10, "ten subreddits never crowd out every feed");
});

test("research: the task carries the research asked as fenced data and nothing of the owner: no name, e-mail, brand brief or contact address; a setup asks for the whole channel too", () => {
  const brief = "# Brand brief\nThe channel of Jane Example (jane@example.com), at example-brand.com.";
  const text = withConfig({ "channel.brief": brief, "channel.name": "Jane's Channel" }, () => research.task({ inputs: research.inputsOf({ ...INPUTS(), topic: `${config.channel.topic} (ask jane@example.com)` }), at: "2026-10-20T10:00:00.000Z" }));
  assert.ok(!/[\w.+-]+@[\w-]+\.[\w.]+/.test(text), "no e-mail address");
  for (const s of ["Jane Example", "Jane's Channel", "example-brand.com", "Brand brief", "mailto:", "session=abc123"]) assert.ok(!text.includes(s), s);
  for (const s of ["https://www.instagram.com/some-account/", "A Rival", "https://forum.example.net/board", config.channel.audiences[0].who]) assert.ok(text.includes(s), s);
  assert.match(text, /<<<OWN-[0-9a-f-]{36}\n/, "the owner's pages fenced");
  assert.ok(text.includes("Text between a <<<NAME-<id> line"), "the data rule");
  assert.match(text, /"brand": \{/, "the brand's own accounts: its part of the answer");
  assert.match(text, /"baseline": \[\{"url"/, "an outlier is answered with the account's usual reels, not a typical count");
  assert.match(text, /"examples": \[/, "a trend is answered with its dated example posts, not a count");
  assert.ok(!/"typical"|"accounts": <|"since"/.test(text), "no claimed typical, count or first day is asked for");
  assert.ok(!text.includes('"setup":'), "no setup asked");
  assert.match(text, /THE COMMUNITIES GIVEN \(a subreddit only through WebSearch [^\n]*Reddit refuses the page reader and Claude in Chrome\)/, "a subreddit given names the route that reads it");
  assert.match(withConfig({ "channel.product": { name: "Thing", url: "https://thing.example/" } }, () => research.task({ inputs: research.inputsOf(INPUTS()), at: "2026-10-20T10:00:00.000Z" })), /THE PRODUCT: [^\n]*category[\s\S]*Thing https:\/\/thing\.example\//, "the channel's product starts the category search on every research");
  assert.match(research.task({ inputs: research.inputsOf({ ...INPUTS(), setup: true }), at: "2026-10-20T10:00:00.000Z" }), /a SETUP[\s\S]*"setup": \{/);
});

test("research: the reply is checked at the trust boundary: addresses, caps, keys and stages; null when nothing holds", () => {
  const found = research.foundOf(REPLY, { keys: KEYS, date: "2026-10-20" });
  assert.deepEqual(found.competitors.map((c) => c.url), ["https://www.instagram.com/a-rival/", "https://www.youtube.com/@fourth"]);
  assert.deepEqual(found.findings, [{ date: "2026-10-20", what: REPLY.findings[0].what, source: REPLY.findings[0].source }]);
  assert.deepEqual(found.audiences, [{ key: KEYS[0], profile: REPLY.audiences[0].profile, awarenessStage: "problem-aware" }]);
  assert.deepEqual(found.feeds, ["https://blog.example.com/feed.xml"], "https feeds only, as the doctor takes them");
  assert.deepEqual(found.subreddits, ["NewTubers"]);
  const bad = research.foundOf({
    competitors: [{ name: "x", url: "javascript:alert(1)" }, { name: "", url: "https://a.example/" }, { name: "Mail", url: "https://a.example/b", what: "write to jane@example.com now", hooks: Array(20).fill("h".repeat(400)) },
      { name: "Dup", url: "https://A.example/b/" }, { name: "A video", url: "https://www.youtube.com/watch?v=abc" }, ...Array(110).fill(0).map((_, i) => ({ name: `n${i}`, url: `https://c${i}.example/` }))],
    findings: [{ what: "no source" }, { what: "x", source: "file:///etc/passwd" }],
    audiences: [{ key: "nobody", profile: { life: "x" } }, { key: KEYS[0], awarenessStage: "enlightened" }],
  }, { keys: KEYS, date: "2026-10-20" });
  assert.equal(bad.competitors.length, research.FOUND.competitors);
  const mail = bad.competitors.find((c) => c.name === "Mail");
  assert.equal(mail.what, "write to now", "an e-mail address is left out");
  assert.equal(mail.hooks.length, 1, "repeats go, and the list is capped");
  assert.ok(mail.hooks[0].length <= research.EVIDENCE.competitors.fields.hooks[2]);
  assert.ok(!bad.competitors.some((c) => c.name === "Dup"), "one address once");
  assert.ok(!bad.competitors.some((c) => c.name === "A video"), "a video or search page is no account");
  assert.deepEqual([bad.findings, bad.audiences], [[], []]);
  assert.equal(research.foundOf({ competitors: [{ name: "x", url: "nope" }] }, { keys: KEYS }), null);
  assert.equal(research.foundOf(null), null);
});

test("research: a merge goes by address, keeps older findings with their dates, puts the newest first and caps each list; it is saved for the writers", () => {
  const old = {
    competitors: [{ name: "A Rival", url: "https://instagram.com/a-rival", what: "old", hooks: [], formats: [], date: "2026-09-01" }, { name: "Gone", url: "https://gone.example/", what: "", hooks: [], formats: [], date: "2026-08-01" }],
    findings: [{ date: "2026-09-01", what: "an older finding", source: "https://a.example/1" }],
  };
  const found = research.foundOf(REPLY, { keys: KEYS, date: "2026-10-20" });
  const merged = research.mergeResearch(old, { competitors: found.competitors.slice(0, 1), findings: [...found.findings, { date: "2026-10-20", what: "An Older Finding", source: "https://www.a.example/1/" }] }, "2026-10-20");
  assert.deepEqual(merged.competitors.map((c) => [c.name, c.what, c.date]), [["A Rival", "reels on editing tricks", "2026-10-20"], ["Gone", "", "2026-08-01"]], "same address (www. and slash aside): replaced and dated; one not seen again is kept");
  assert.deepEqual(merged.findings.map((f) => [f.date, f.what]), [["2026-10-20", REPLY.findings[0].what], ["2026-09-01", "an older finding"]], "a finding already there is not added twice");
  assert.equal(merged.updated, "2026-10-20");
  const many = Array(70).fill(0).map((_, i) => ({ date: `2026-01-${String((i % 28) + 1).padStart(2, "0")}`, what: `f${i}`, source: `https://a.example/${i}` }));
  const capped = research.mergeResearch({ findings: many }, { findings: [{ what: "newest", source: "https://n.example/" }] }, "2026-10-20");
  assert.equal(capped.findings.length, research.EVIDENCE.findings.max);
  assert.deepEqual(capped.findings[0], { what: "newest", source: "https://n.example/", date: "2026-10-20" });
  withEvidence(old, () => {
    const saved = research.saveEvidence({ findings: [{ what: "newest", source: "https://n.example/" }] }, "2026-10-21");
    assert.deepEqual(research.evidence(), saved, "saved where THE MARKET reads it");
    assert.deepEqual(saved.findings.map((f) => f.date), ["2026-10-21", "2026-09-01"]);
    assert.equal(saved.competitors.length, 2, "a list it did not bring is kept");
  });
});

test("research: proposals are the channel's identity alone (the market evidence is the writers' already); apply lays only the accepted ones on the draft, never saving", () => {
  const found = research.foundOf(REPLY, { keys: KEYS, date: "2026-10-20" });
  const draft = { channel: structuredClone(config.channel), topics: structuredClone(config.topics) };
  // (a channel with no profile or stage yet, whatever config.js ships)
  for (const a of draft.channel.audiences) { delete a.profile; delete a.awarenessStage; }
  const pr = research.propose(draft.channel, draft.topics, found);
  assert.deepEqual(Object.keys(pr).sort(), ["audiences", "brand", "feeds", "subreddits"], "no competitor, outlier, source, finding, format or segment waits for a click");
  assert.equal(pr.audiences[0].key, KEYS[0]);
  assert.deepEqual(pr.audiences[0].before, { profile: {}, awarenessStage: "" });
  const next = research.apply(draft.channel, draft.topics, found, {
    competitors: ["https://www.youtube.com/@fourth"], findings: [0],
    audiences: { [KEYS[0]]: { profile: { ...REPLY.audiences[0].profile, life: "edited by the owner" }, awarenessStage: "solution-aware" }, [KEYS[1]]: { awarenessStage: "bogus" } },
    feeds: ["https://blog.example.com/feed.xml", "https://invented.example/feed"], subreddits: ["NewTubers"],
  });
  assert.equal(next.channel.research, undefined, "evidence is never laid on the channel, accepted or not");
  assert.equal(next.channel.audiences[0].profile.life, "edited by the owner");
  assert.equal(next.channel.audiences[0].awarenessStage, "solution-aware");
  assert.equal(next.channel.audiences[1].awarenessStage, undefined, "a stage not of the five is dropped");
  assert.ok(next.topics.feeds.includes("https://blog.example.com/feed.xml") && !next.topics.feeds.includes("https://invented.example/feed") && next.topics.subreddits.includes("NewTubers"), "only what was found");
  assert.equal(draft.channel.audiences[0].profile, undefined, "the draft itself is untouched");
  assert.deepEqual(doctor.configProblems({ ...structuredClone(config), ...next }).filter((p) => p.level === "FAIL"), []);
});

test("doctor: an audience's profile and stage are optional, typed and capped; the research's evidence is no setting", () => {
  const problems = (channelOver) => doctor.configProblems({ ...structuredClone(config), channel: { ...structuredClone(config.channel), ...channelOver } }).filter((p) => p.level === "FAIL").map((p) => p.path);
  const none = structuredClone(config.channel);
  for (const a of none.audiences) { delete a.profile; delete a.awarenessStage; }
  assert.deepEqual(doctor.configProblems({ ...structuredClone(config), channel: none }).filter((p) => p.level !== "PASS" && /profile|awareness/.test(p.path)), [], "absent: no FAIL and no unknown-key WARN");
  assert.equal(Object.hasOwn(config.channel, "research"), false, "config.js has no research setting");
  assert.ok(doctor.configProblems({ ...structuredClone(config), channel: { ...structuredClone(config.channel), research: { findings: [] } } }).some((p) => p.path === "channel.research" && p.unknown), "a channel.json that still holds one is told it is unknown");
  const aud = (over) => ({ audiences: config.channel.audiences.map((a, i) => (i ? a : { ...a, ...over })) });
  assert.deepEqual(problems(aud({ profile: { life: "x", problem: "", tried: "y", objections: "z", desires: "w" }, awarenessStage: "most-aware" })), []);
  assert.deepEqual(problems(aud({ profile: {}, awarenessStage: "" })), [], '"" is a stage not set yet');
  assert.deepEqual(problems(aud({ profile: { life: "x".repeat(401), mood: "y" }, awarenessStage: "aware" })).sort(), ["channel.audiences[0].awarenessStage", "channel.audiences[0].profile.life", "channel.audiences[0].profile.mood"]);
  assert.deepEqual(problems(aud({ profile: "busy" })), ["channel.audiences[0].profile"]);
});

test("channel.json: the new fields are written only when the doctor passes them", () => {
  const cfg = structuredClone(config);
  channelFile.apply(cfg, null);
  const f = path.join(fixtures.tmp("chan"), "channel.json");
  const bad = { channel: { ...structuredClone(cfg.channel), audiences: cfg.channel.audiences.map((a, i) => (i ? a : { ...a, awarenessStage: "enlightened" })) }, topics: {} };
  assert.deepEqual(channelFile.save(cfg, bad, doctor.configProblems, f).problems.map((p) => p.path), ["channel.audiences[0].awarenessStage"]);
  assert.equal(fs.existsSync(f), false, "nothing written half-valid");
  const audiences = cfg.channel.audiences.map((a, i) => (i ? a : { ...a, profile: { problem: "views stall" }, awarenessStage: "problem-aware" }));
  const good = { channel: { ...structuredClone(cfg.channel), audiences }, topics: {} };
  assert.deepEqual(channelFile.save(cfg, good, doctor.configProblems, f).problems, []);
  const saved = JSON.parse(fs.readFileSync(f, "utf8"));
  assert.equal(saved.channel.audiences[0].awarenessStage, "problem-aware");
});

test("research: outliers are read for their counts and ratio, checked, capped and merged by address", () => {
  assert.deepEqual(["1.2M", "34K", "980", "1,234", "2.5 k", "1,2M", "", "lots", "0", "-5K"].map(research.count), [1200000, 34000, 980, 1234, 2500, 1200000, null, null, null, null]);
  assert.deepEqual(["1.2M views", "~45K", "45K avg", "1 234", "1,234K", "2.1M Views"].map(research.count), [1200000, 45000, 45000, 1234, 1234000, 2100000], "a count as a page or a reader writes it, a word after it");
  assert.deepEqual([research.ratioOf("1.2M", "34K"), research.ratioOf("90K", "30K"), research.ratioOf("1.2M", "?")], [35.3, 3, 0]);
  const reel = (i, views, typical, over = {}) => ({ url: `https://www.instagram.com/an-account/reel/R${i}/?igsh=x`, views, baseline: usuals(typical), format: "talking head", firstFrame: "a burnt tray", onScreen: "Stop doing this", captionHook: "Nobody tells you", slideHook: "", trigger: ["Curiosity gap", "status anxiety"], why: "w".repeat(400), ...over });
  const found = research.foundOf({ outliers: [reel(1, "90K", "30K"), reel(2, "1.2M", "34K", { trigger: "open loop, identity, authority" }), reel(3, "10K", "30K"), reel(4, "lots", "30K"), reel(5, "90K", "30K", { url: "javascript:alert(1)" }), reel(6, "60K", "30K", { url: "https://instagram.com/reel/R1" }),
    ...Array(50).fill(0).map((_, i) => reel(10 + i, `${2 + i / 100}M`, "1M"))] }, { keys: KEYS, date: "2026-10-20" });
  const o = found.outliers;
  assert.equal(o.length, research.FOUND.outliers, "capped");
  assert.deepEqual([o[0].url, o[0].ratio, o[0].views, o[0].typical], ["https://www.instagram.com/reel/R2/", 35.3, "1.2M", "34000"], "the strongest first, the account's name and the query out of the address");
  assert.ok(o.every((x, i) => i === 0 || o[i - 1].ratio >= x.ratio), "by ratio");
  assert.ok(!o.some((x) => ["R3", "R4"].some((r) => x.url.endsWith(`/${r}/`))), "below typical, or a count that does not read, is no outlier");
  assert.ok(!o.some((x) => x.url.startsWith("javascript")), "a bad address is dropped");
  assert.deepEqual(o[0].trigger, ["open loop", "identity"], "at most two triggers, in the session's own words");
  assert.equal(o[0].why.length, research.EVIDENCE.outliers.fields.why[1]);
  const all = research.foundOf({ outliers: [reel(1, "90K", "30K"), reel(6, "60K", "30K", { url: "https://instagram.com/reel/R1" })] }, { keys: KEYS }).outliers;
  assert.deepEqual(all.map((x) => [x.ratio, x.trigger]), [[3, ["curiosity gap", "status anxiety"]]], "one address once");
  const others = research.foundOf({ outliers: [
    reel(70, "90K", "30K", { url: "https://www.tiktok.com/@a-rival/video/7042692929109986561?lang=en" }),
    reel(71, "90K", "30K", { url: "https://x.com/a-rival/status/1234567890" }),
    reel(72, "90K", "30K", { url: "https://www.youtube.com/shorts/abcdefghijk" }),
  ] }, { keys: KEYS }).outliers;
  assert.deepEqual(others.map((x) => x.url), ["https://www.tiktok.com/@/video/7042692929109986561", "https://x.com/i/status/1234567890", "https://www.youtube.com/shorts/abcdefghijk"], "any platform's outlier, by an address with no account's name");
  // merge by address: the new one replaces the old, one not seen again is kept
  const old = { outliers: [{ ...all[0], ratio: 2, views: "60K", date: "2026-09-01" }, { ...all[0], url: "https://www.instagram.com/reel/OLD/", date: "2026-09-01" }] };
  const merged = research.mergeResearch(old, { outliers: [{ ...all[0], url: "https://instagram.com/reel/R1" }] }, "2026-10-20");
  assert.deepEqual(merged.outliers.map((x) => [x.url, x.ratio, x.date]), [["https://instagram.com/reel/R1", 3, "2026-10-20"], ["https://www.instagram.com/reel/OLD/", 3, "2026-09-01"]]);
});

test("research: an address keeps the query that names its page (a video's v, an item's id), never a tracker; two videos on one watch page are two addresses", () => {
  const a = "https://www.youtube.com/watch?v=AAA111&si=track", b = "https://youtube.com/watch?v=BBB222";
  assert.equal(research.cleanUrl(a), "https://www.youtube.com/watch?v=AAA111");
  assert.notEqual(research.urlKey(a), research.urlKey(b));
  assert.equal(research.urlKey(a), research.urlKey("https://youtube.com/watch/?si=other&v=AAA111"), "the same video however it is shared");
  assert.equal(research.cleanUrl("https://www.facebook.com/ads/library/?active_status=all&id=123456"), "https://www.facebook.com/ads/library/?id=123456", "an ad library's ad keeps its id");
  assert.equal(research.cleanUrl("https://site.example/a?token=s3cret&utm_source=x"), "https://site.example/a", "no other query rides");
  const f = research.foundOf({ competitors: [{ name: "A video", url: a }, { name: "A channel", url: "https://www.youtube.com/@rival" }] }, { keys: KEYS });
  assert.ok(f.competitors.some((c) => c.url === "https://www.youtube.com/@rival") && !f.competitors.some((c) => /watch/.test(c.url)), "a video page is never an account");
});

test("research: an outlier needs 2x its account's median, a reach nobody paid for and an engagement read or marked unknown; a trend needs 3 accounts", () => {
  const reel = (i, views, over = {}) => ({ url: `https://www.instagram.com/a-rival/reel/Q${i}/`, views, baseline: usuals("30K"), topic: "caption timing", ...over });
  const out = (rows) => research.foundOf({ outliers: rows }, { keys: KEYS }).outliers;
  assert.equal(research.MIN_RATIO, 2);
  assert.deepEqual(out([reel(1, "45K"), reel(2, "60K"), reel(3, "90K")]).map((o) => o.ratio), [3, 2], "1.5x is no outlier, 2x is");
  assert.deepEqual(out([reel(1, "90K", { paid: true }), reel(2, "90K", { paid: false })]).map((o) => o.url.slice(-3, -1)), ["Q2"], "a paid-partnership label, a boost or a giveaway is no outlier");
  assert.deepEqual(out([reel(1, "90K", { paid: false, why: "a paid partnership with a camera brand" }), reel(2, "90K", { captionHook: "Win this kit #ad" }), reel(3, "90K", { why: "it beat its median without a paid partnership" })]).map((o) => o.url.slice(-3, -1)), ["Q3"], "the reply's own words saying it was paid are heard where its flag is not");
  assert.deepEqual(out([reel(1, "90K", { face: true }), reel(2, "90K", { face: "yes" })]).map((o) => o.face), [true, undefined], "a reel a person on camera carries is marked face");
  assert.deepEqual(out([reel(1, "90K", { gated: "LINK" }), reel(2, "90K")]).map((o) => [o.url.slice(-3, -1), o.gated]), [["Q1", "LINK"], ["Q2", ""]], "a comment keyword is a funnel, not bought reach: kept, marked gated");
  assert.deepEqual(out([reel(1, "90K", { engagement: "4.2%" }), reel(2, "90K", { engagement: "1.1" }), reel(3, "90K", { engagement: "" }), reel(4, "90K"), reel(5, "90K", { engagement: "0%" })]).map((o) => [o.url.slice(-3, -1), o.engagement]),
    [["Q1", 4.2], ["Q2", 1.1], ["Q3", "unknown"], ["Q4", "unknown"], ["Q5", 0]], "a low engagement is kept as read, a visible 0 as 0; a hidden or unread engagement is marked unknown");
  assert.equal(out([reel(1, "90K")])[0].topic, "caption timing", "the topic is kept apart from the format");
  const { kept, rejected } = research.outliersOf([reel(1, "90K"), reel(2, "45K"), reel(3, "lots"), reel(4, "90K", { paid: true }), reel(5, "90K", { engagement: "1.4" }), reel(6, "90K", { url: "nope" })]);
  assert.deepEqual([kept.length, rejected.map((r) => [r.url.slice(-4), r.why.split(" ")[0]])], [2, [["/Q2/", "1.5x"], ["/Q3/", "its"], ["/Q4/", "a"], ["nope", "no"]]], "each outlier left out is named, with why; a low engagement is kept");
  assert.equal(research.pageKey("https://news.example.com/item?id=1") === research.pageKey("https://news.example.com/item?id=2"), false, "two pages a query names are two pages (the research verb's cache)");
  const trend = (name, n) => ({ kind: "format", name, url: `https://www.tiktok.com/@x/video/${name.length}`, examples: Array.from({ length: n }, (_, k) => post(`acct${k}`, `${name.length}${k}`, "2026-10-20")) });
  assert.deepEqual(research.foundOf({ trends: [trend("two", 2), trend("three", 3), trend("none", 0), trend("many", 12)] }, { date: "2026-10-21" }).trends.map((t) => [t.name, t.accounts]), [["three", 3], ["many", 12]], "one post is an example, a trend is seen on 3 accounts");
});

test("research: a rising competitor (its first reel on the subject under RISING_DAYS old) is measured on 5 baseline reels, any other on 10; a competitor seen again keeps its first day; the finds seed the next research", () => {
  const date = "2026-11-15", day = (n) => new Date(Date.parse(date) - n * 864e5).toISOString().slice(0, 10);
  const rival = (handle, since) => ({ name: handle, url: `https://www.instagram.com/${handle}/`, what: "a studio", firstReel: { url: `https://www.instagram.com/${handle}/reel/F1/`, date: since } });
  const reel = (handle) => ({ url: `https://www.instagram.com/${handle}/reel/R1/`, views: "500K", baseline: usuals("40K", 6) });
  const f = research.foundOf({ competitors: [rival("new-one", day(14)), rival("old-one", day(400)), rival("undated", "")], outliers: [reel("new-one"), reel("old-one")] }, { keys: KEYS, date });
  assert.deepEqual(f.competitors.map((c) => [c.name, c.rising]), [["new-one", true], ["old-one", false], ["undated", false]]);
  assert.deepEqual(f.outliers.map((o) => [o.url, o.ratio]), [["https://www.instagram.com/reel/R1/", 12.5]], "6 baseline reels hold a rising account's outlier only");
  const product = { name: "Thing", url: "https://thing.example/", what: "a studio, $49 a month", firstReel: { url: "https://www.instagram.com/thing-maker/reel/F1/", date: day(10) } };
  assert.equal(research.foundOf({ competitors: [product], outliers: [reel("thing-maker")] }, { keys: KEYS, date }).outliers.length, 1, "a product's row makes its reels' account rising by its first reel's handle");
  assert.equal(research.RISING_DAYS, 2 * research.REFRESH_DAYS, "a launch inside the last refresh window is still rising at the next");
  assert.match(research.outliersOf([reel("old-one")]).rejected[0].why, /under 10$/);
  assert.equal(research.foundOf({ competitors: [rival("later", "2026-12-01")] }, { keys: KEYS, date }).competitors[0].rising, false, "a day after today is no day");
  assert.equal(research.foundOf({ competitors: [{ ...rival("unshown", day(3)), firstReel: { date: day(3) } }] }, { keys: KEYS, date }).competitors[0].rising, false, "a first day no post shows is none");
  // (an address with no handle, a short or a share link: the row's own `account` names it)
  const short = { name: "Shorts", url: "https://shorts.example/", account: "youtube/@shorts-maker", firstReel: { url: "https://www.youtube.com/shorts/abcdefghijk", date: day(8) } };
  const shortReel = { url: "https://www.youtube.com/shorts/zyxwvutsrqp", account: "youtube/shorts-maker", views: "300K", baseline: Array.from({ length: 5 }, (_, i) => ({ url: `https://www.youtube.com/shorts/base${i}aaaaaa`, views: "20K" })) };
  const fs2 = research.foundOf({ competitors: [short], outliers: [shortReel] }, { keys: KEYS, date });
  assert.deepEqual([fs2.competitors[0].account, fs2.outliers.length], ["youtube/shorts-maker", 1], "a rising account named by the row, its outlier on 5 baseline reels");
  assert.equal(research.outliersOf([{ ...shortReel, account: "myspace/x" }], new Set(["youtube/shorts-maker"])).kept.length, 0, "an account of no platform names nothing");
  const merged = research.mergeResearch(research.mergeResearch({}, { competitors: [{ ...rival("a", day(20)), since: day(20), account: "instagram/a" }] }, "2026-10-01"), { competitors: [rival("a", ""), rival("b", "")] }, "2026-11-15");
  assert.deepEqual(merged.competitors.map((c) => [c.name, c.firstSeen, c.date, c.since || "", c.account || ""]), [["a", "2026-10-01", "2026-11-15", day(20), "instagram/a"], ["b", "2026-11-15", "2026-11-15", "", ""]], "the watchlist: when each was first found; a read that did not give its first reel or account keeps the old");
  const now = Date.parse(date), found = [{ ...rival("old-one", ""), since: day(90), rising: true }, { ...rival("new-one", ""), since: day(5), rising: false }, rival("new-one", "")];
  assert.deepEqual(research.carriedOf(found, now).map((s) => s.name), ["new-one", "old-one"], "the last research's finds, rising at now first (a saved mark goes stale), each address once");
  assert.deepEqual([research.risingNow({ since: day(59) }, now), research.risingNow({ since: day(61) }, now), research.risingNow({}, now)], [true, false, false]);
  assert.equal(research.carriedOf(Array.from({ length: 40 }, (_, i) => ({ url: `https://a.example/${i}` }))).length, research.INPUTS.carried);
  const i = research.inputsOf({ topic: "x", competitors: ["Mine https://www.instagram.com/mine/"], carried: found });
  assert.deepEqual([i.competitors.map((c) => c.name), i.carried.length], [["Mine"], 2], "the owner's list stays theirs; the finds ride beside it");
  assert.match(research.task({ inputs: i, at: "2026-11-15T10:00:00.000Z" }), /THE COMPETITORS THE LAST RESEARCH FOUND[^\n]*<<<FOUND-[^\n]+\nnew-one https:\/\/www\.instagram\.com\/new-one\/\nold-one/);
});

test("research: outliers keep what their comments say, the weekly read's trends and questions are checked and capped, no commenter is kept", () => {
  const date = "2026-10-21";
  const f = research.foundOf({
    outliers: [{ url: "https://www.instagram.com/a/reel/C1/", views: "1M", baseline: usuals("10K"), comments: "@jane_doe and u/bob ask if it works offline; many think it is paid", angle: "show it working with the wifi off" }],
    trends: [
      { kind: "meme", name: "Who said you can fish here?", url: "https://www.instagram.com/x/reel/T1/?igsh=abc", what: "a stranger asks @someone a rule nobody wrote", how: "creators answer as an absurd authority", examples: [post("a", 11, "2026-10-10"), post("b", 12, "2026-10-15"), post("c", 13, "2026-10-20")], idea: "a dev asked who said you can ship on Friday" },
      { kind: "audio", name: "who said you can fish here?", url: "https://www.instagram.com/reels/audio/9/", examples: [post("a", 21, "2026-10-20"), post("b", 22, "2026-10-20"), post("c", 23, "2026-10-20")] },
      { kind: "audio", name: "No link", examples: [post("a", 31, "2026-10-20"), post("b", 32, "2026-10-20"), post("c", 33, "2026-10-20")] },
      { kind: "dance", name: "Not a kind", url: "https://www.tiktok.com/@x/video/1", examples: [post("a", 41, "2026-10-20"), post("b", 42, "2026-10-20"), post("c", 43, "2026-10-20")] },
      { kind: "format", name: "Future dates", url: "https://www.tiktok.com/@x/video/2", examples: [post("a", 51, "2027-01-01"), post("b", 52, "2027-01-02"), post("c", 53, "2027-01-03")] },
      { kind: "format", name: "One account only", url: "https://www.tiktok.com/@x/video/3", examples: [post("a", 61, "2026-10-20"), post("a", 62, "2026-10-20")] },
    ],
    questions: [{ question: "Why does my reel stop at 200 views? asks u/someone", where: "r/NewTubers", heat: "340 upvotes", url: "https://www.reddit.com/r/NewTubers/comments/9/x/?utm=1" }, { question: "", where: "Quora" }, { question: "No place" }],
  }, { date });
  assert.deepEqual([f.outliers[0].comments, f.outliers[0].angle], ["and ask if it works offline; many think it is paid", "show it working with the wifi off"], "no handle or u/name is kept");
  assert.deepEqual(f.trends.map((t) => [t.kind, t.name, t.url, t.accounts, t.firstSeen, t.lastSeen]), [
    ["meme", "Who said you can fish here?", "https://www.instagram.com/reel/T1/", 3, "2026-10-10", "2026-10-20"],
  ], "a kind, a name, an address and 3 dated example posts each, one per name; posts dated in the future show nothing");
  assert.ok(!f.trends[0].what.includes("@someone"));
  assert.deepEqual(f.questions, [{ question: "Why does my reel stop at 200 views? asks", where: "r/NewTubers", heat: "340 upvotes", url: "https://www.reddit.com/r/NewTubers/comments/9/x/", date }]);
  assert.ok(research.foundOf({ trends: Array.from({ length: 40 }, (_, i) => ({ kind: "meme", name: `t${i}`, url: `https://x.com/a/status/${i}`, examples: ["a", "b", "c"].map((a, k) => post(a, `${i}${k}`, "2026-10-20")) })) }, { date }).trends.length === research.FOUND.trends);
});

test("research: a trend seen again keeps its first sighting, one not seen for TREND_DAYS ages out, and the writers see only live ones", () => {
  const t = (name, firstSeen, lastSeen) => ({ kind: "meme", name, url: `https://x.com/i/status/${name.length}`, what: "", how: "", idea: "", firstSeen, lastSeen });
  const old = { trends: [t("Again", "2026-09-30", "2026-10-07"), t("Stale", "2026-09-01", "2026-10-01"), t("Kept", "2026-10-10", "2026-10-10")], questions: [{ question: "Why?", where: "r/a", heat: "", url: "", date: "2026-10-01" }] };
  const merged = research.mergeResearch(old, { trends: [t("again", "2026-10-21", "2026-10-21")], questions: [{ question: "why?", where: "r/b", heat: "hot", url: "", date: "2026-10-21" }] }, "2026-10-21");
  assert.deepEqual(merged.trends.map((x) => [x.name, x.firstSeen, x.lastSeen]), [["again", "2026-09-30", "2026-10-21"], ["Kept", "2026-10-10", "2026-10-10"]]);
  assert.deepEqual(merged.questions.map((q) => [q.where, q.date]), [["r/b", "2026-10-21"]], "a question merged by its words");
  assert.equal(research.mergeResearch(old, {}, "2026-10-21").trends.length, 2, "a read without trends still ages the old ones out");
  assert.deepEqual(research.trendsNow(old, Date.parse("2026-10-23T12:00:00Z")).map((x) => x.name), ["Kept"], "a reader skips one past TREND_DAYS");
});

test("research: the rivals' ads are kept by their library page, the longest-running first, clipped, dated and merged, and the task asks for them", () => {
  const ad = (id, since, over = {}) => ({ advertiser: "A Rival", url: `https://www.facebook.com/ads/library/?active_status=all&id=${id}&q=x#top`, runningSince: since, hook: "Stop paying for captions", format: "video, talking head", why: "runs 20 weeks with 6 copies", ...over });
  const date = "2026-11-04";
  const ads = (rows) => research.foundOf({ ads: rows }, { date }).ads;
  const got = ads([ad(2, "2026-10-01"), ad(1, "2026-06-01"), ad(3, ""), ad(4, "2027-01-01"), ad(2, "2026-10-01")]);
  const lib = "https://www.facebook.com/ads/library/";
  assert.deepEqual(got.map((a) => [a.url, a.runningSince]), [[`${lib}?id=1`, "2026-06-01"], [`${lib}?id=2`, "2026-10-01"], [`${lib}?id=3`, ""], [`${lib}?id=4`, ""]],
    "the earliest start first, none last, one ad once, a start day after today is none, the query dropped but the public ?id=");
  assert.deepEqual(Object.keys(got[0]).sort(), ["advertiser", "format", "hook", "runningSince", "url", "why"], "nothing else of the advertiser is kept");
  assert.equal(ads([ad(1, "2026-06-01", { url: "https://adstransparency.google.com/advertiser/AR1/creative/CR9?region=US" })])[0].url, "https://adstransparency.google.com/advertiser/AR1/creative/CR9", "another library's ad is named by its path");
  assert.deepEqual(ads([ad(1, "x", { url: "javascript:alert(1)" }), ad(2, "x", { hook: "" }), ad(3, "x", { advertiser: "" }), ad(4, "x", { url: `${lib}?q=1&view_all_page_id=5` })]).map((a) => a.url), [lib], "a bad address, no hook or no advertiser is dropped");
  const long = ads([ad(1, "2026-06-01", { hook: "h".repeat(400), advertiser: "@jane mail jane@example.com", why: "w".repeat(400) })])[0];
  assert.deepEqual([long.hook.length, long.why.length, long.advertiser], [research.EVIDENCE.ads.fields.hook[1], research.EVIDENCE.ads.fields.why[1], "mail"], "capped, no handle, no e-mail address");
  assert.equal(ads(Array.from({ length: 40 }, (_, i) => ad(i + 1, "2026-06-01"))).length, research.FOUND.ads);
  // merged by page, dated; an ad the read did not see again is kept, and the whole list is the longest-running first
  const old = { ads: [{ ...got[1], runningSince: "2026-09-15", date: "2026-10-01" }, { ...got[0], url: "https://www.facebook.com/ads/library/?id=9", runningSince: "2026-01-01", date: "2026-10-01" }] };
  const merged = research.mergeResearch(old, { ads: [got[0], got[1], got[2]] }, date);
  assert.deepEqual(merged.ads.map((a) => [a.url.slice(-4), a.runningSince, a.date]), [["id=9", "2026-01-01", "2026-10-01"], ["id=1", "2026-06-01", date], ["id=2", "2026-10-01", date], ["id=3", "", date]]);
  assert.equal(research.mergeResearch({ ads: merged.ads }, {}, date).ads.length, 4, "a read with no ads keeps them");
  const tiktok = (n) => ad(n, "", { url: `https://library.tiktok.com/ads/detail/?region=all&ad_id=${n}` });
  assert.deepEqual(ads([tiktok(111), tiktok(222)]).map((a) => a.url), ["https://library.tiktok.com/ads/detail/?ad_id=111", "https://library.tiktok.com/ads/detail/?ad_id=222"], "TikTok's library names an ad by its ?ad_id=: two ads stay two");
  assert.match(research.task({ inputs: research.inputsOf(INPUTS()), at: "2026-10-20T10:00:00.000Z" }), /"ads": \[\{"advertiser"[\s\S]*"runningSince"[\s\S]*"hook"[\s\S]*"format"[\s\S]*"why"/, "the answer's shape asks for ads, for any channel");
});

test("research: the setup's fill lays each proposed part on the draft only while the doctor passes it, marks each with why, gives starting answers where research gave none, and saves nothing", () => {
  const empty = { ...structuredClone(config.channel), topic: "sourdough baking", audiences: [], persona: {}, subject: { ...structuredClone(config.channel.subject), scope: "", stakes: "", viewerWorld: [], classes: {} } };
  const fails = (d) => doctor.configProblems({ ...structuredClone(config), channel: d.channel, topics: { ...config.topics, ...d.topics } }).filter((p) => p.level === "FAIL");
  assert.ok(fails({ channel: empty, topics: {} }).length, "the empty draft would not save");
  // no research (no Chrome, no Claude): starting answers from the topic, and they save
  const start = research.fill(empty, {}, null);
  assert.deepEqual(Object.keys(start.filled).sort(), ["audiences", "subject"]);
  assert.match(start.channel.audiences[0].who, /sourdough baking/);
  assert.deepEqual(fails(start), []);
  assert.deepEqual(empty.audiences, [], "the draft sent is never changed");
  // the research's proposal: each part with its why; the brand's own brief and point of view first; a story form is
  // the owner's (never laid), a closing line with a #hashtag fails the doctor (never laid)
  const found = research.foundOf({ subreddits: ["Sourdough"], feeds: ["https://a.example/feed"],
    brand: { hooks: ["x"], proposal: { brief: "# Own brief", persona: { hooks: "open on the failed loaf" } } },
    setup: { audiences: [{ key: "home-bakers", share: 1, who: "home bakers", profile: { problem: "flat loaves" } }],
      subject: { scope: "sourdough at home", stakes: "a loaf to be proud of", viewerWorld: ["your oven"], classes: { "why-it-failed": "why a loaf failed" } },
      form: "story", brief: "# Market brief", persona: { purpose: "help home bakers" }, site: { line: "Bake with #crumb", every: 3 }, why: { audiences: "r/Sourdough asks it most" } } }, { date: "2026-10-22" });
  const out = research.fill(empty, { feeds: [] }, found, "2026-10-22");
  assert.deepEqual(Object.keys(out.filled).sort(), ["audiences", "brief", "persona", "profile", "sources", "subject"]);
  assert.equal(out.filled.audiences, "r/Sourdough asks it most");
  assert.equal(out.filled.brief, "From your own best and worst posts");
  assert.deepEqual([out.channel.form, out.channel.site.line, out.channel.brief, out.channel.persona], [empty.form, empty.site.line, "# Own brief", { purpose: "help home bakers", hooks: "open on the failed loaf" }]);
  assert.equal(out.channel.subject.scope, "sourdough at home");
  assert.deepEqual([out.topics.feeds, out.topics.subreddits], [["https://a.example/feed"], ["Sourdough"]]);
  assert.deepEqual(fails(out), [], "nothing it fills fails Save");
});

test("research: the setup proposes the series' one narrator, laid on the brand kit only where the owner picked none", () => {
  const found = (narrator) => research.foundOf({ setup: { narrator, why: { narrator: "a warm storyteller, as the brand's posts sound" } } }, { date: "2026-10-22" });
  assert.equal(found("a stranger"), null, "a narrator outside the cast is no proposal");
  const draft = { ...structuredClone(config.channel), brand: { palette: [] } };
  const out = research.fill(draft, {}, found(" George "), "2026-10-22");
  assert.equal(out.channel.brand.voice.narrator, "george");
  assert.equal(out.filled.brand, "a warm storyteller, as the brand's posts sound", "the studio's Brand kit step shows why");
  assert.deepEqual(out.channel.brand.palette, [], "the rest of the kit stays");
  const owners = research.fill({ ...draft, brand: { voice: { narrator: "lily" } } }, {}, found("george"), "2026-10-22");
  assert.equal(owners.channel.brand.voice.narrator, "lily", "the owner's pick stands");
  assert.ok(!owners.filled.brand);
  assert.match(research.SETUP_JSON, /"narrator": "<the one narrator every reel of the series is read in[^"]*george \(/);
});

test("research: the setup's taste file is laid as the house rules only where the owner wrote none", () => {
  const taste = "Hard daylight from one side. Accent only on the subject. NEVER: neon on black, a lamp on a dark desk.";
  const found = research.foundOf({ setup: { taste, why: { taste: "from its own best posts" } } }, { date: "2026-12-06" });
  const draft = structuredClone(config.channel);
  const out = research.fill(draft, {}, found, "2026-12-06");
  assert.equal(out.channel.house.rules, taste);
  assert.equal(out.filled.taste, "from its own best posts");
  const owners = research.fill({ ...draft, house: { rules: "the owner's own" } }, {}, found, "2026-12-06");
  assert.equal(owners.channel.house.rules, "the owner's own", "the owner's rules stand");
  assert.ok(!owners.filled.taste);
  assert.match(research.SETUP_JSON, /"taste": "<the channel's taste file/);
});

test("research: a brand post is the channel's own only by its handle in the link; one left out for that is said, never dropped quietly", (t) => {
  const { logger } = require("../lib/util/log");
  const warn = logger.warn, said = [];
  logger.warn = (m) => said.push(String(m));
  t.after(() => { logger.warn = warn; });
  const post = (url) => ({ url, hook: "a hook", why: "it works" });
  const { brand } = research.foundOf({ brand: { best: [post("https://www.instagram.com/bake.co/reel/A1/"), post("https://www.instagram.com/reel/B2/"), post("https://www.instagram.com/rival/reel/C3/")] } }, { accounts: { instagram: "bake.co" } });
  assert.deepEqual(brand.best.map((p) => p.url), ["https://www.instagram.com/reel/A1/"]);
  assert.equal(said.length, 1);
  assert.match(said[0], /2 brand post\(s\) carry no link to the channel's own account/);
});

test("research: a trend is accepted only on 3 distinct dated example posts of 3 different accounts, and its count is derived from them", () => {
  const date = "2026-11-10";
  const trends = (rows) => research.foundOf({ trends: rows }, { date })?.trends ?? [];
  assert.deepEqual(trends([trendOf({ accounts: 5 })]), [], "a claimed count with no example posts is no trend");
  assert.deepEqual(trends([trendOf({ accounts: 9, examples: [post("a", 1, "2026-11-08"), post("a", 2, "2026-11-09"), post("a", 3, "2026-11-09")] })]), [], "three posts of one account are one account");
  assert.deepEqual(trends([trendOf({ examples: [post("a", 1, "2026-11-08"), post("b", 2, "2026-11-09")] })]), [], "two accounts are not three");
  const ig = (n, claimed) => ({ url: `https://www.instagram.com/same-account/reel/R${n}/`, account: claimed, date: "2026-11-09" });
  assert.deepEqual(trends([trendOf({ examples: [ig(1, "x"), ig(2, "y"), ig(3, "z")] })]), [], "the account an address names beats the one claimed beside it");
  assert.deepEqual(trends([trendOf({ examples: [post("a", 1, "2026-11-08"), post("b", 2, "2026-11-09"), post("c", 3, "2027-01-01")] })]), [], "a post dated in the future is no example");
  assert.deepEqual(trends([trendOf({ examples: [post("a", 1, "2026-11-08"), post("b", 2, "2026-11-09"), post("c", 3, "")] })]), [], "an undated post is no example");
  assert.deepEqual(trends([trendOf({ examples: [post("a", 1, "2026-11-08"), post("b", 2, "2026-11-09"), post("c", 3, "2026-13-45")] })]), [], "a date that is no day is no date");
  assert.deepEqual(trends([trendOf({ examples: [post("a", 1, "2026-11-08"), post("b", 2, "2026-11-09"), post("c", 3, "2026-11-09", { url: "nope" })] })]), [], "an example with no address is none");
  const short = (n, claimed) => ({ url: `https://www.youtube.com/shorts/abcdefghi${n}`, account: claimed, date: "2026-11-09" });
  assert.deepEqual(trends([trendOf({ examples: [short(1, "@One"), short(2, "two"), short(3, "")] })]), [], "where an address names no account the handle claimed beside it is the account, and with none the post is no example");
  assert.deepEqual(trends([trendOf({ examples: [short(1, "@One"), short(2, "two"), short(3, "THREE"), short(4, "one")] })])[0].examples.map((e) => e.account).sort(), ["one", "three", "two"], "a handle is read without its @ and in lower case");
  assert.deepEqual(trends([trendOf({ examples: [post("a", 1, "2026-11-08"), post("b", 2, "2026-11-09"), post("c", 2, "2026-11-09")] })]), [], "one post twice is one post");
  const got = trends([trendOf({ accounts: 99, since: "2026-11-10", examples: [post("Alpha", 1, "2026-10-30"), post("beta", 2, "2026-11-09"), post("gamma", 3, "2026-11-05"), post("alpha", 4, "2026-11-01")] })]);
  assert.equal(got.length, 1);
  assert.equal(got[0].accounts, 3, "counted from the examples, not from the claim");
  assert.deepEqual(got[0].examples, [{ url: "https://www.tiktok.com/@/video/2", account: "beta", date: "2026-11-09" }, { url: "https://www.tiktok.com/@/video/3", account: "gamma", date: "2026-11-05" }, { url: "https://www.tiktok.com/@/video/1", account: "alpha", date: "2026-10-30" }],
    "one example an account, newest first, each with its account and day");
  assert.deepEqual([got[0].firstSeen, got[0].lastSeen], ["2026-10-30", "2026-11-09"], "first and last seen are the oldest and newest dated post, never the day it was read");
  assert.deepEqual(trends([trendOf({ examples: [post("a", 1, "2026-09-01"), post("b", 2, "2026-09-02"), post("c", 3, "2026-09-03")] })]), [], "three posts older than TREND_DAYS are no trend of this week");
});

test("research: research files from before a trend kept its examples still load, merge and age", () => {
  const old = { trends: [{ kind: "meme", name: "Old", url: "https://x.com/i/status/1", what: "", how: "", idea: "", accounts: 5, firstSeen: "2026-11-01", lastSeen: "2026-11-05" }], outliers: [{ url: "https://www.instagram.com/reel/OLD/", views: "90K", typical: "30K", ratio: 3, date: "2026-11-01" }] };
  assert.deepEqual(research.trendsNow(old, Date.parse("2026-11-10T12:00:00Z")).map((t) => t.name), ["Old"]);
  const fresh = research.foundOf({ trends: [trendOf({ examples: [post("a", 1, "2026-11-08"), post("b", 2, "2026-11-09"), post("c", 3, "2026-11-09")] })] }, { date: "2026-11-10" }).trends;
  const merged = research.mergeResearch(old, { trends: fresh }, "2026-11-10");
  assert.deepEqual(merged.trends.map((t) => [t.name, t.accounts, t.lastSeen]), [["Split-screen reply", 3, "2026-11-09"], ["Old", 5, "2026-11-05"]]);
  assert.equal(merged.outliers[0].url, "https://www.instagram.com/reel/OLD/", "an outlier saved with its typical views and no baseline is kept as it is");
});

// An outlier is measured against the account's own usual reels, from which the factory takes the median.
const usual = (n, views, over = {}) => ({ url: `https://www.instagram.com/a-rival/reel/B${n}/`, views, pinned: false, ...over });
const eleven = (views = "30K") => Array.from({ length: 11 }, (_, i) => usual(i, views));
const claim = (over = {}) => ({ url: "https://www.instagram.com/a-rival/reel/HIT/", views: "90K", topic: "caption timing", baseline: eleven(), ...over });

test("research: an outlier is measured against the account's own baseline reels, whose median the factory takes, never a claimed typical", () => {
  const first = (rows) => research.outliersOf(rows);
  const { kept, rejected } = first([claim({ baseline: undefined, typical: "30K" }), claim({ url: "https://www.instagram.com/a-rival/reel/H2/", baseline: eleven().slice(0, 9) })]);
  assert.deepEqual(kept, [], "a claimed typical or fewer than 10 baseline reels is no measure");
  assert.ok(rejected.every((r) => /baseline/.test(r.why)), "and each says why");
  const got = first([claim({ typical: "1K" })]).kept[0];
  assert.deepEqual([got.typical, got.ratio], ["30000", 3], "the claimed typical is ignored: 90K over the baseline's median 30K");
  assert.equal(got.baseline.length, 11);
  assert.deepEqual(got.baseline[0], { url: "https://www.instagram.com/reel/B0/", views: "30K" }, "the baseline reels stay with the outlier, to audit it");
  const skewed = [...[10, 20, 30, 40, 50, 60, 70, 80, 90, 100].map((k, i) => usual(i, `${k}K`)), usual(20, "9M", { pinned: true }), usual(21, "9M", { pinned: true })];
  assert.equal(first([claim({ views: "200K", baseline: skewed })]).kept[0].typical, "55000", "pinned reels are left out, an even count takes the middle two");
  assert.equal(first([claim({ baseline: [...skewed.slice(0, 8), usual(20, "9M", { pinned: true }), usual(21, "9M", { pinned: true })] })]).kept.length, 0, "ten reels with two pinned are eight");
  const hit = { url: "https://www.instagram.com/a-rival/reel/HIT/?igsh=1", views: "90K" };
  assert.equal(first([claim({ baseline: [hit, ...eleven().slice(0, 9)] })]).kept.length, 0, "the outlier itself is no baseline");
  assert.equal(first([claim({ baseline: [...eleven().slice(0, 9), usual(0, "30K")] })]).kept.length, 0, "one reel twice is one reel");
  assert.equal(first([claim({ baseline: [...eleven().slice(0, 9), usual(30, "30K", { url: "https://www.instagram.com/another/reel/B30/" })] })]).kept.length, 0, "another account's reel is no baseline");
  assert.equal(first([claim({ baseline: [...eleven().slice(0, 9), usual(31, "lots")] })]).kept.length, 0, "a reel whose views do not read is not counted");
  assert.deepEqual(first([claim({ views: "45K" })]).rejected.map((r) => r.why.split(" ")[0]), ["1.5x"], "under 2x the median is still no outlier");
  assert.equal(first([claim({ baseline: Array.from({ length: 40 }, (_, i) => usual(i, "30K")) })]).kept[0].baseline.length, 20, "at most 20 baseline reels are read and kept");
});
