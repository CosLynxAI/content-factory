require("./_env"); // isolated even when run on its own
const test = require("node:test");
const assert = require("node:assert/strict");
const fs = require("fs");
const path = require("path");

const config = require("../config");
const queue = require("../lib/queue");
const insights = require("../lib/insights");

const NOW = Date.UTC(2026, 9, 20, 12);
const H = 3600 * 1000;
const iso = (ms) => new Date(ms).toISOString();
const piece = (n, extra = {}) => ({ key: `k${n}`, id: `reel-${n}`, format: "reel", status: "posted", title: `Story ${n}`, hook: `Hook ${n}`, shareClickedAt: iso(NOW - n * 24 * H), postedAt: iso(NOW - n * 24 * H + 60000), ...extra });
const resetLedger = (items) => fs.writeFileSync(path.join(queue.STATE_DIR, "queue.json"), JSON.stringify({ items }));

// ---------------------------------------------------------------- which posts, and which piece is which

test("stats: due are the live pieces under 14 days old not read in the last 20 h", () => {
  const items = [
    piece(1),
    piece(2, { stats: { views: 10, readAt: iso(NOW - 5 * H) } }),
    piece(3, { stats: { views: 10, readAt: iso(NOW - 21 * H) } }),
    piece(4, { status: "unconfirmed", postedAt: undefined }),
    piece(5, { status: "rejected" }),
    piece(20),
  ];
  assert.deepEqual(insights.due(items, NOW).map((it) => it.id), ["reel-1", "reel-3", "reel-4"]);
});

test("stats: a piece is the reel Instagram dates nearest its Share click; a feed post is never one, and no post is given twice", () => {
  const a = piece(1);
  const b = piece(1, { key: "kb", id: "reel-1b", shareClickedAt: iso(Date.parse(piece(1).shareClickedAt) + 4 * 60000) });
  const c = piece(2);
  const posts = [
    { id: "p1", at: Date.parse(a.shareClickedAt) + 90000, kind: "reel" },
    { id: "p2", at: Date.parse(b.shareClickedAt) + 60000, kind: "reel" },
    // a photo posted by hand, nearer the reel's minute: not it
    { id: "p3", at: Date.parse(c.shareClickedAt) + 30000, kind: "feed" },
    { id: "p4", at: Date.parse(c.shareClickedAt) + 120000, kind: "reel" },
    // an hour out: nobody's
    { id: "p5", at: Date.parse(a.shareClickedAt) + 3600000, kind: "reel" },
  ];
  const pairs = insights.match([a, b, c], posts).map(([it, p]) => `${it.key}=${p.id}`).sort();
  assert.deepEqual(pairs, ["k1=p1", "k2=p4", "kb=p2"]);
  assert.deepEqual(insights.match([a], [{ id: "x", at: NaN }]), []);
});

test("stats: refresh keeps the numbers and the link on the ledger, and a live 'unconfirmed' piece becomes posted", async () => {
  const sure = piece(3);
  const unsure = piece(1, { status: "unconfirmed", postedAt: undefined });
  resetLedger([sure, unsure, piece(5, { status: "rejected" })]);
  const reader = {
    name: "web",
    list: async () => [
      { id: "a", at: Date.parse(sure.shareClickedAt) + 60000, kind: "reel", permalink: "https://www.instagram.com/reel/AAA/" },
      { id: "b", at: Date.parse(unsure.shareClickedAt) + 120000, kind: "reel", permalink: "https://www.instagram.com/reel/BBB/" },
    ],
    stats: async (p) => ({ views: p.id === "a" ? 1200 : 300, likes: 40 }),
  };
  assert.deepEqual(await insights.refresh({ now: NOW, reader }), { read: 2, kind: "web" });
  const items = queue.load().items;
  const got = items.find((it) => it.key === sure.key);
  assert.equal(got.permalink, "https://www.instagram.com/reel/AAA/");
  assert.equal(got.stats.views, 1200);
  assert.equal(got.stats.source, "web");
  assert.equal(got.stats.ageDays, 3);
  const live = items.find((it) => it.key === unsure.key);
  assert.equal(live.status, "posted");
  assert.equal(live.confirmedBy, "stats");
  assert.equal(live.postedAt, unsure.shareClickedAt, "live since its Share click, by this machine's clock (the cap and the spacing count from it)");
  // read: not due again within the day
  assert.deepEqual(await insights.refresh({ now: NOW + H, reader }), { read: 0, kind: "web" });
});

test("stats: a reader that fails or hangs never throws and never holds the cycle", async () => {
  resetLedger([piece(1)]);
  const broken = { name: "web", list: async () => { throw new Error("logged out"); }, stats: async () => ({}) };
  const r = await insights.refresh({ now: NOW, reader: broken });
  assert.equal(r.read, 0);
  assert.match(r.error, /logged out/);
  const hung = { name: "web", list: () => new Promise(() => {}), stats: async () => ({}) };
  const t0 = Date.now();
  const h = await insights.refresh({ now: NOW, reader: hung, budgetMs: 200 });
  assert.equal(h.read, 0);
  assert.ok(Date.now() - t0 < 5000);
  assert.equal(queue.load().items[0].stats, undefined, "nothing is written from a failed read");
});

test("stats: nothing is read without a way to read it (no token, posting off in the studio, config.instagram.stats auto)", async () => {
  resetLedger([piece(1)]);
  assert.equal(insights.readerKind(), null);
  assert.deepEqual(await insights.refresh({ now: NOW }), { read: 0, kind: null });
});

// ---------------------------------------------------------------- the official API

function fakeGraph(routes) {
  const calls = [];
  const fetchImpl = async (url) => {
    calls.push(url);
    const key = Object.keys(routes).find((k) => url.pathname.endsWith(k) && (!routes[k].when || routes[k].when(url)));
    const r = key ? routes[key] : { status: 404, body: { error: { message: "no route" } } };
    return { ok: (r.status || 200) < 400, status: r.status || 200, json: async () => (typeof r.body === "function" ? r.body(url) : r.body) };
  };
  return { fetchImpl, calls };
}

test("stats API: posts and their insights are read; watch time in seconds, the skip rate as a share; a refused metric falls back", async (t) => {
  const keep = { ...config.instagram };
  t.after(() => Object.assign(config.instagram, keep));
  Object.assign(config.instagram, { graphToken: "SECRET-TOKEN", graphHost: "graph.instagram.com", graphVersion: "v25.0", graphUser: "me" });
  const { fetchImpl, calls } = fakeGraph({
    "/me/media": { body: { data: [{ id: "17", permalink: "https://www.instagram.com/reel/X/", timestamp: "2026-10-19T12:01:00+0000", media_product_type: "REELS", like_count: 9, comments_count: 2 }, { id: "18", timestamp: "2026-10-18T12:00:00+0000", media_product_type: "FEED" }] } },
    "/17/insights": { body: { data: [{ name: "views", total_value: { value: 5400 } }, { name: "reach", values: [{ value: 4100 }] }, { name: "saved", total_value: { value: 31 } }, { name: "shares", total_value: { value: 52 } }, { name: "ig_reels_avg_watch_time", total_value: { value: 18450 } }, { name: "reels_skip_rate", total_value: { value: 41.5 } }] } },
    "/18/insights": { body: (url) => (/views/.test(url.searchParams.get("metric")) ? { error: { code: 100, message: "metric[0] must be one of the following values: reach, ..." } } : { data: [{ name: "reach", total_value: { value: 70 } }] }), when: () => true },
  });
  const reader = insights.graphReader({ fetchImpl });
  const posts = await reader.list();
  assert.deepEqual(posts.map((p) => [p.id, p.kind, p.at]), [["17", "reel", Date.UTC(2026, 9, 19, 12, 1)], ["18", "feed", Date.UTC(2026, 9, 18, 12)]]);
  assert.equal(calls[0].origin + calls[0].pathname, "https://graph.instagram.com/v25.0/me/media");
  assert.equal(calls[0].searchParams.get("access_token"), "SECRET-TOKEN");
  assert.deepEqual(await reader.stats(posts[0]), { views: 5400, reach: 4100, likes: 9, comments: 2, shares: 52, saves: 31, avgWatchS: 18.5, skipRate: 0.415 });
  assert.deepEqual(await reader.stats(posts[1]), { reach: 70 });
});

test("stats API: an error names the call, never the token", async (t) => {
  const keep = { ...config.instagram };
  t.after(() => Object.assign(config.instagram, keep));
  Object.assign(config.instagram, { graphToken: "SECRET-TOKEN" });
  const { fetchImpl } = fakeGraph({ "/me/media": { status: 400, body: { error: { code: 190, message: "Error validating access token" } } } });
  await assert.rejects(insights.graphReader({ fetchImpl }).list(), (e) => /Instagram API media: Error validating access token/.test(e.message) && !/SECRET/.test(e.message) && e.code === 190);
});

test("stats API: a token from Instagram Login is refreshed weekly and kept in state; a new token in .env wins", async (t) => {
  const keep = { ...config.instagram };
  t.after(() => Object.assign(config.instagram, keep));
  Object.assign(config.instagram, { graphToken: "TOKEN-A", graphHost: "graph.instagram.com" });
  let n = 0;
  const { fetchImpl, calls } = fakeGraph({ "/refresh_access_token": { body: () => ({ access_token: `TOKEN-A${++n}`, expires_in: 5184000 }) } });
  assert.equal(await insights.refreshToken({ now: NOW, fetchImpl }), true);
  assert.equal(calls[0].searchParams.get("access_token"), "TOKEN-A");
  assert.equal(await insights.refreshToken({ now: NOW + 3 * 24 * H, fetchImpl }), false, "refreshed this week already");
  const list = fakeGraph({ "/me/media": { body: { data: [] } } });
  await insights.graphReader({ fetchImpl: list.fetchImpl }).list();
  assert.equal(list.calls[0].searchParams.get("access_token"), "TOKEN-A1", "the refreshed token is used");
  assert.equal(await insights.refreshToken({ now: NOW + 8 * 24 * H, fetchImpl }), true);
  assert.equal(calls[1].searchParams.get("access_token"), "TOKEN-A1");
  config.instagram.graphToken = "TOKEN-B";
  const again = fakeGraph({ "/me/media": { body: { data: [] } } });
  await insights.graphReader({ fetchImpl: again.fetchImpl }).list();
  assert.equal(again.calls[0].searchParams.get("access_token"), "TOKEN-B", "a token put in .env since replaces the kept one");
  config.instagram.graphHost = "graph.facebook.com";
  assert.equal(await insights.refreshToken({ now: NOW + 30 * 24 * H, fetchImpl }), false, "Facebook Login tokens are not refreshed here");
});

// ---------------------------------------------------------------- the browser

/** A Claude in Chrome read that answers `reply` (an object, or a function of its prompt), its calls kept in `seen`. */
const reels = (...rs) => ({ own: true, reels: rs, error: "" });
const dayOf = (ms) => new Date(ms).toISOString().slice(0, 10);

test("stats web: the budget covers the whole read; only the brand account's numbers are read, from its own profile, as the research skill's answer gives them", async (t) => {
  const keep = { stats: config.instagram.stats, accounts: config.channel.accounts };
  t.after(() => { config.instagram.stats = keep.stats; config.channel.accounts = keep.accounts; });
  config.instagram.stats = "web";
  config.channel.accounts = { instagram: "the_channel" };
  resetLedger([piece(1)]);
  const t0 = Date.now();
  const hung = await insights.refresh({ now: NOW, budgetMs: 200, reader: { name: "web", list: () => new Promise(() => {}), stats: async () => ({}) } });
  assert.ok(Date.now() - t0 < 5000, "the cycle is never held past the budget");
  assert.match(hung.error, /over \d+ s/);
  for (const [reply, said] of [[{ own: false }, /not the logged-in account's own profile/], [{ own: true, error: "logged_out" }, /not logged in/], [{ own: true, error: "limited" }, /limiting reads/]]) {
    await assert.rejects(insights.record(reply, { now: NOW }), said);
  }
  assert.equal((await insights.refresh({ now: NOW })).error, "the profile's numbers are read by an agent: node run.js stats", "no reader on the web: the agent reads them");
  assert.equal(queue.load().items[0].stats, undefined, "nothing is read from another account, or from no read");
  config.channel.accounts = { instagram: "" };
  await assert.rejects(insights.record(reels(), { now: NOW }), /accounts\.instagram is not set/);
  assert.throws(() => insights.task({ now: NOW }), /accounts\.instagram is not set/);
});

test("stats web: a reel as the read gives it is checked: its code, its counts as Instagram writes them, its day as noon UTC", () => {
  assert.deepEqual(["361", "4,089", "1.2K", "12K", "3M", "", "Pinned"].map(insights.parseCount), [361, 4089, 1200, 12000, 3000000, undefined, undefined]);
  assert.deepEqual(insights.reelOf({ code: "AAA_1-b", pinned: true, views: "2,410", likes: "1.2K", comments: "", date: "2026-09-27", caption: `AI's next\n bottleneck ${"x".repeat(200)}` }),
    { code: "AAA_1-b", pinned: true, views: 2410, likes: 1200, comments: undefined, at: Date.UTC(2026, 8, 27, 12), caption: `AI's next bottleneck ${"x".repeat(200)}`.slice(0, 120), reach: undefined, shares: undefined, saves: undefined, avgWatchS: undefined, topComments: [] });
  assert.equal(insights.reelOf({ code: "../x" }), null, "not a post's code");
  assert.equal(insights.reelOf({ code: "AAAAA", date: "27 Sep" }).at, undefined, "a day it cannot read is left out, the rest kept");
});

test("stats web: a reel's insights panel and its top comments are kept when the page shows them; no commenter is ever named", () => {
  assert.deepEqual(["12s", "12.4 sec", "0:12", "1m 5s", "1 min", "12", "soon"].map(insights.parseSeconds), [12, 12.4, 12, 65, 60, undefined, undefined]);
  const r = insights.reelOf({ code: "AAA", insights: { reach: "3.1K", shares: "41", saves: "", avgWatch: "0:09" },
    topComments: ["@a.friend look at this", "  Does this work on Android?  ", "@someone", "mail me at x@y.co please", "Does this work on Android?", "a", "b", "c", "d"] });
  assert.deepEqual([r.reach, r.shares, r.saves, r.avgWatchS], [3100, 41, undefined, 9], "a figure the panel does not show is left out");
  assert.deepEqual(r.topComments, ["look at this", "Does this work on Android?", "mail me at please", "a", "b"], "the words alone: no handle, no e-mail, no repeat, 5 at most");
});

test("stats web: the agent's reels become the pieces' numbers; its task names the brand's own reels tab and the days to read", async (t) => {
  const keep = config.channel.accounts;
  t.after(() => { config.channel.accounts = keep; });
  config.channel.accounts = { instagram: "@example_channel" };
  const ours = piece(2, { caption: "Why your 16-byte struct takes 32 bytes in memory" });
  resetLedger([ours]);
  const reply = reels({ code: "PIN", pinned: true, views: "9", date: "2026-01-02", caption: "Hello" }, { code: "AAA", views: "2,410", likes: "90", comments: "7", date: dayOf(Date.parse(ours.shareClickedAt)), caption: "Why your 16-byte struct takes 32 bytes in memory, and the fix" }, { code: "AAA", views: "1" });
  const r = await insights.record(reply, { now: NOW });
  assert.equal(r.read, 1, JSON.stringify(r));
  const got = queue.load().items[0];
  assert.equal(got.permalink, "https://www.instagram.com/reel/AAA/");
  assert.deepEqual({ views: got.stats.views, likes: got.stats.likes, comments: got.stats.comments, source: got.stats.source }, { views: 2410, likes: 90, comments: 7, source: "web" });
  const input = insights.task({ now: NOW });
  assert.ok(input.includes("https://www.instagram.com/example_channel/reels/") && input.includes(`read back to ${dayOf(NOW - (config.instagram.statsDays + 1) * 24 * H)}`) && input.includes(`today is ${dayOf(NOW)}`));
});

test("stats web: a day-dated post is the piece whose caption it opens with, within 2 days; a known link needs no caption", () => {
  const a = piece(3, { caption: "AI's next bottleneck isn't chips, it's optics. And sold out until 2027" });
  const b = piece(5, { caption: "Optogenetics just won the Nobel", permalink: "https://www.instagram.com/reel/KNOWN/" });
  const posts = [
    { id: "X", code: "X", kind: "reel", dayOnly: true, at: Date.parse(a.shareClickedAt) + 6 * H, caption: "AI’s next bottleneck isn’t chips — it’s optics. And sold out" },
    { id: "Y", code: "Y", kind: "reel", dayOnly: true, at: Date.parse(a.shareClickedAt) + 9 * 24 * H, caption: "AI's next bottleneck isn't chips, it's optics. And sold out until 2027" },
    { id: "KNOWN", code: "KNOWN", kind: "reel", dayOnly: true, at: undefined, caption: "edited later" },
  ];
  const pairs = insights.match([a, b], posts).map(([it, p]) => `${it.key}=${p.id}`).sort();
  assert.deepEqual(pairs, ["k3=X", "k5=KNOWN"]);
  assert.equal(insights.sameStart("Short", "Short"), false, "too little to tell posts apart");
});

test("stats web: two same-day reels that open alike tie, so neither is paired by list order", () => {
  const cap = "The same first line, long enough to tell nothing apart from the next one";
  const a = piece(3, { caption: `${cap} A` }), b = piece(3, { key: "kb", id: "reel-3b", caption: `${cap} B` });
  const day = Date.parse(a.shareClickedAt);
  const posts = [{ id: "X", code: "X", kind: "reel", dayOnly: true, at: day, caption: cap }, { id: "Y", code: "Y", kind: "reel", dayOnly: true, at: day, caption: cap }];
  assert.deepEqual(insights.match([a, b], posts), []);
  assert.deepEqual(insights.match([a], [posts[0]]).map(([, p]) => p.id), ["X"], "one candidate is no tie");
});

test("stats: a piece the account's posts span but none of them is, seen so twice a day apart, gets flagged and is not looked for again", async () => {
  const lost = piece(3, { caption: "A reel that never went live" });
  resetLedger([lost]);
  const reader = { name: "web", list: async () => [{ id: "Z", code: "Z", kind: "reel", dayOnly: true, at: Date.parse(lost.shareClickedAt) - 10 * 24 * H, caption: "An older post" }], stats: async () => ({}) };
  await insights.refresh({ now: NOW, reader });
  assert.deepEqual([queue.load().items[0].missingSeenAt, queue.load().items[0].missingAt], [iso(NOW), undefined], "the first sighting is only noted");
  await insights.refresh({ now: NOW + 12 * H, reader });
  assert.equal(queue.load().items[0].missingAt, undefined, "not within the day");
  await insights.refresh({ now: NOW + 25 * H, reader });
  const got = queue.load().items[0];
  assert.equal(got.missingAt, iso(NOW + 25 * H));
  assert.equal(got.status, "posted", "never back to postable");
  assert.deepEqual(insights.due([got], NOW + 2 * 24 * H), []);
  // the account's posts do not reach back to it: nothing is said, not even a first sighting, a day later either
  const young = piece(1, { caption: "Made yesterday" });
  resetLedger([young]);
  const newer = { ...reader, list: async () => [{ id: "N", kind: "reel", dayOnly: true, at: NOW, caption: "Newer" }] };
  for (const now of [NOW, NOW + 25 * H]) {
    await insights.refresh({ now, reader: newer });
    assert.deepEqual([queue.load().items[0].missingSeenAt, queue.load().items[0].missingAt], [undefined, undefined], iso(now));
  }
});

test("stats: a piece left 'sharing' (its run ended after the Share click) is looked for after 30 min and marked posted when it is live", async () => {
  const stale = piece(1, { status: "sharing", postedAt: undefined });
  const young = piece(0, { key: "kyoung", id: "reel-young", status: "sharing", postedAt: undefined, shareClickedAt: iso(NOW - 10 * 60000) });
  assert.deepEqual(insights.due([stale, young], NOW).map((it) => it.id), ["reel-1"], "a publish may still be on the young one");
  resetLedger([stale, young]);
  const reader = { name: "api", list: async () => [{ id: "a", at: Date.parse(stale.shareClickedAt) + 60000, kind: "reel", permalink: "https://www.instagram.com/reel/AAA/" }], stats: async () => ({ views: 50 }) };
  assert.equal((await insights.refresh({ now: NOW, reader })).read, 1);
  const got = queue.load().items.find((it) => it.key === stale.key);
  assert.deepEqual([got.status, got.confirmedBy, got.postedAt], ["posted", "stats", stale.shareClickedAt]);
  assert.equal(queue.load().items.find((it) => it.key === "kyoung").status, "sharing");
});

test("stats: a post whose preview has no day is matched by its link only, and never breaks the read", async () => {
  const unsure = piece(2, { status: "unconfirmed", postedAt: undefined, caption: "Why your 16-byte struct takes 32 bytes in memory" });
  const dateless = { id: "D", code: "D", kind: "reel", dayOnly: true, at: undefined, caption: unsure.caption };
  assert.deepEqual(insights.match([unsure], [dateless]), [], "by its caption alone it could be a year old");
  const known = { ...unsure, permalink: "https://www.instagram.com/reel/D/" };
  resetLedger([known]);
  const r = await insights.refresh({ now: NOW, reader: { name: "web", list: async () => [dateless], stats: async () => ({ views: 70 }) } });
  assert.equal(r.read, 1, r.error);
  const got = queue.load().items[0];
  assert.deepEqual([got.status, got.postedAt, got.stats.ageDays], ["posted", known.shareClickedAt, 2], "dated by its piece");
});

test("stats: pinned posts never stretch the span, and a preview with no caption or no day flags nothing", async () => {
  const ours = piece(3, { caption: "A reel whose caption was edited since" });
  const flagged = async (posts) => {
    resetLedger([ours]);
    await insights.refresh({ now: NOW, reader: { name: "web", list: async () => posts, stats: async () => ({}) } });
    return queue.load().items[0].missingSeenAt;
  };
  const newer = { id: "N", code: "N", kind: "reel", dayOnly: true, at: NOW - 24 * H, caption: "A newer post on another story" };
  const oldPinned = { id: "P", code: "P", kind: "reel", dayOnly: true, pinned: true, at: NOW - 200 * 24 * H, caption: "The channel's pinned intro" };
  assert.equal(await flagged([oldPinned, newer]), undefined, "only the pinned post reaches back past the piece");
  const older = { id: "O", code: "O", kind: "reel", dayOnly: true, at: NOW - 9 * 24 * H, caption: "An older post on another story" };
  assert.equal(await flagged([newer, older]), iso(NOW), "the unpinned posts span it: a first sighting");
  assert.equal(await flagged([newer, { ...older, caption: "" }]), undefined, "a captionless preview could be it");
  assert.equal(await flagged([newer, older, { id: "X", code: "X", kind: "reel", dayOnly: true, at: undefined, caption: "A post" }]), undefined, "so could one with no day");
});

// ---------------------------------------------------------------- what the next pieces read

const withStats = (n, views, extra = {}, stats = {}) => piece(n, { angle: `angle ${n}`, seconds: 40, stats: { views, readAt: iso(NOW), ...stats }, ...extra });

test("stats brief: settled posts ranked against the channel's median, with how they held and travelled; nothing before 3 have settled", () => {
  assert.equal(insights.statsBlock([withStats(3, 1000), withStats(4, 500), withStats(1, 9000)], NOW), "", "the 1-day-old post is still early");
  const block = insights.statsBlock([withStats(3, 1000, {}, { shares: 20, saves: 5, skipRate: 0.38, avgWatchS: 22 }), withStats(4, 500), withStats(5, 4000), withStats(1, 9000)], NOW);
  const lines = block.split("\n");
  assert.match(lines[0], /^HOW THE CHANNEL'S LAST 3 POSTS DID \(views against the channel's median of 1\.0k/);
  assert.match(lines[1], /^- 4\.0x the median: "Story 5", the angle "angle 5", hooked with "Hook 5"\. 4\.0k views\.$/);
  assert.match(lines[2], /^- 1\.0x the median: "Story 3".*1\.0k views, 38% skipped in the first 3 s, watched 55% of its 40 s on average, 20 shares, 5 saves \(per 1,000 views\)\.$/);
  assert.match(lines[3], /^- 0\.5x the median: "Story 4"/);
  assert.match(block, /One post is an anecdote/);
  const many = insights.statsBlock([2, 3, 4, 5, 6, 7, 8, 9].map((n) => withStats(n, n * 100)), NOW);
  assert.match(many, /the best 3 and the worst 3/);
  assert.equal(many.split("\n").filter((l) => l.startsWith("- ")).length, 6);
  assert.doesNotMatch(block, /THE SETTLED POSTS/, "every post is already shown");
  assert.match(block, /Look for what splits the winners from the losers across these posts: .*none across several posts is a rule, some is a tendency/);
});

test("stats brief: past the 12 newest, every settled post is listed compactly, for a split and its exceptions", () => {
  const rows = Array.from({ length: 14 }, (_, i) => withStats(i + 2, (i + 2) * 100, { caption: `First line ${i + 2}\n\nMore`, lever: "curiosity", class: "myth", shape: { "frame-0 medium": "paper" } }));
  const lines = insights.statsBlock(rows, NOW).split("\n");
  assert.match(lines[0], /^HOW THE CHANNEL'S LAST 12 POSTS DID .*the best 3 and the worst 3/);
  const at = lines.indexOf("THE SETTLED POSTS, NEWEST FIRST (14; raw views, so mind the account's growth):");
  assert.equal(at, 7);
  const all = lines.filter((l) => l.startsWith("* "));
  assert.equal(all.length, 14);
  assert.equal(all[0], '* 200 views; hook "Hook 2"; caption opens "First line 2"; lever curiosity; frame 0 paper; class myth');
  assert.equal(all[13], '* 1.5k views; hook "Hook 15"; caption opens "First line 15"; lever curiosity; frame 0 paper; class myth');
  assert.match(lines.at(-1), /across every settled post: .*count the losing side's posts that beat the winning side's worst/);
  const year = insights.statsBlock(Array.from({ length: 120 }, (_, i) => withStats(i + 2, (i + 2) * 100)), NOW).split("\n");
  assert.deepEqual([year.filter((l) => l.startsWith("* ")).length, year.includes("THE SETTLED POSTS, NEWEST FIRST (100, the newest; raw views, so mind the account's growth):")], [100, true], "a year of reels never fills the prompt");
});

test("stats brief: a reel says the class and the concept it was made as; an entry without them reads as it did", () => {
  const concept = "A phone and an oven clock side by side at 1:59; one rolls back by itself, the other waits for a hand.";
  const block = insights.statsBlock([withStats(3, 1000, { class: "under-the-hood", concept }), withStats(4, 500, { class: "myth" }), withStats(5, 4000, { class: 7, concept: ["junk"] })], NOW);
  const lines = block.split("\n");
  assert.match(lines[1], /^- 4\.0x the median: "Story 5", the angle "angle 5", hooked with "Hook 5"\. 4\.0k views\.$/);
  assert.equal(lines[2], `- 1.0x the median: "Story 3", the angle "angle 3", hooked with "Hook 3", made as the class under-the-hood and the concept "${concept.slice(0, -1)}". 1.0k views.`);
  assert.match(lines[3], /, made as the class myth\. /);
  assert.match(lines[4], /how the hook opens, the class and concept a reel was made as\. One post/);
  assert.doesNotMatch(insights.statsBlock([withStats(3, 1000), withStats(4, 500), withStats(5, 4000)], NOW), /made as/, "no class or concept, no mention");
});

test("stats brief: a reel's top comments are printed with it", () => {
  const rows = [withStats(3, 1000, {}, { topComments: ["Does this work on Android?"] }), withStats(4, 500), withStats(5, 4000)];
  const block = insights.statsBlock(rows, NOW);
  assert.match(block, /"Story 3".* Viewers commented: "Does this work on Android\?"\.$/m);
  assert.match(block, /and what its comments ask, object to and want next\. One post/);
});

test("stats brief: the advice says only what was read (the profile gives no hold or share numbers)", () => {
  const last = (rows) => insights.statsBlock(rows, NOW).split("\n").pop();
  const web = [withStats(3, 1000, {}, { likes: 40 }), withStats(4, 500, {}, { comments: 3 }), withStats(5, 4000)];
  assert.match(last(web), /^Learn what this audience watches, likes and comments on \(how long it stays and what it shares are not known here: weigh the views most\)/);
  assert.doesNotMatch(last(web), /stays for|sends on/);
  const api = [withStats(3, 1000, {}, { shares: 20, skipRate: 0.4 }), withStats(4, 500), withStats(5, 4000)];
  assert.match(last(api), /^Learn what this audience stays for and sends on: /);
  assert.match(last([withStats(3, 1000, {}, { avgWatchS: 20 }), withStats(4, 500), withStats(5, 4000)]), /stays for \(what it shares and saves is not known here\)/);
});

