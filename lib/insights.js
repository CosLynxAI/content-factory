/**
 * How the posted pieces did on Instagram, read back so the next ones learn from the audience.
 *
 *  - With an Instagram API token (FACTORY_IG_GRAPH_TOKEN, a professional account): the official insights of
 *    each post: views, reach, average watch time, the share of viewers who skipped it in its first
 *    3 s, shares, saves, likes and comments.
 *  - Without one (config.instagram.stats=web, or auto while the studio's posting switch is on): the counts any viewer sees (plays, likes,
 *    comments), the reel's own insights panel when instagram.com shows it to the account (reach, shares, saves,
 *    average watch time) and the text of its top comments (never who wrote them), read from the brand account's own
 *    profile (channel.accounts.instagram) by an agent on the research skill in the owner's own browser, read-only
 *    (task prints what to read, record reads its answer into the ledger through answerReader: node run.js stats).
 *
 * A posted piece is matched to its Instagram post by the minute it went out (the API), or by the day
 * and the opening of its caption (the profile). A piece held as "unconfirmed" (or left "sharing" by a
 * run that ended after its Share click) that turns out to be live is marked posted; one the account's
 * posts span but none of them is, seen so twice a day apart, gets `missingAt` (deleted, or lost after
 * its Share) and a warning. Its numbers are read again at most once a day for STATS_DAYS days
 * and kept on its ledger entry (`stats`, `permalink`).
 * statsBlock() is what the concept writer reads (and statsPart(), fenced, what the reframe and the topic bank read):
 * which questions, concepts and hooks this audience stayed for, sent on and said in its comments, against the
 * channel's own median, so the account's size never matters.
 * audienceLines() is what the film agent reads: how fast viewers skip and how much they watch.
 */
const fs = require("fs");
const path = require("path");
const config = require("../config");
const { logger } = require("./util/log");
const { writeJsonAtomic } = require("./util/json");
const { shortHash } = require("./util/hash");
const queue = require("./queue");

const DAY = 24 * 3600 * 1000;
// Numbers settle over the first week or two: a post's are read again at most every
// config.instagram.statsEveryHours, and after config.instagram.statsDays they are kept as they are.
// A post is the piece's when Instagram dates it this close to the Share click.
const MATCH_MS = 20 * 60 * 1000;
// Posts this young are listed as early, never ranked: a reel's reach is still growing.
const SETTLED_MS = 2 * DAY;
// A ranking needs this many settled posts; fewer is an anecdote.
const MIN_POSTS = 3;
// The whole read, whatever it waits on, never holds a cycle longer than this.
const READ_BUDGET_MS = 20 * 60 * 1000;
const TOKEN_FILE = path.join(queue.STATE_DIR, "instagram-token.json");

const num = (...xs) => {
  for (const x of xs) {
    if (x === null || x === undefined || x === "") continue;
    const n = Number(x);
    if (Number.isFinite(n)) return n;
  }
  return undefined;
};
const when = (it) => Date.parse(it.shareClickedAt || it.postedAt || "");
// A piece left "sharing" this long after its Share click was never settled (the process ended after the
// click): it is looked for on the account like an "unconfirmed" one. (Younger, a publish may still be on it.)
const SHARING_STALE_MS = 30 * 60 * 1000;
// Never confirmed by the flow: on the account, such a piece is marked posted.
const UNSETTLED = new Set(["unconfirmed", "sharing"]);

/**
 * Posted (or possibly live) pieces whose numbers are due: never read, or read over statsEveryHours ago,
 * under statsDays old, and not found missing from the account.
 */
function due(items, now = Date.now()) {
  const { statsDays, statsEveryHours } = config.instagram;
  return items.filter((it) => {
    if (!it || !["posted", "unconfirmed", "sharing"].includes(it.status) || it.missingAt) return false;
    const at = when(it);
    if (!Number.isFinite(at) || now - at > statsDays * DAY) return false;
    if (it.status === "sharing" && !(now - Date.parse(it.shareClickedAt || "") > SHARING_STALE_MS)) return false;
    const read = Date.parse(it.stats?.readAt || "");
    return !Number.isFinite(read) || now - read >= statsEveryHours * 3600 * 1000;
  });
}

/** A post's code from its link ("https://www.instagram.com/reel/Dd0ptHHE_vb/" -> "Dd0ptHHE_vb"). */
const codeOf = (link) => (/\/(?:reel|p)\/([\w-]+)/.exec(String(link || "")) || [])[1] || "";

/** Whether two captions open alike: their first 40 letters and digits (at least 12), case and punctuation aside. */
function sameStart(a, b) {
  const n = (s) => String(s || "").toLowerCase().replace(/[^\p{L}\p{N}]+/gu, " ").trim();
  const x = n(a);
  const y = n(b);
  const k = Math.min(40, x.length, y.length);
  return k >= 12 && x.slice(0, k) === y.slice(0, k);
}

/**
 * Pairs each piece with its post on the account: [[item, post]]. A post whose link the piece already
 * has is its; a post dated to the minute (the API) is the one closest to the piece's Share click,
 * within MATCH_MS; a post dated only to the day (the browser) is the one whose caption opens as the
 * piece's did, within 2 days. Every piece is a reel: a feed post (a photo posted by hand) is never
 * one, and no post is given to two pieces.
 */
function match(items, posts) {
  const pairs = [];
  for (const it of items) {
    const at = when(it);
    for (const p of posts) {
      if (p.kind && p.kind !== "reel") continue;
      let d;
      if (p.code && codeOf(it.permalink) === p.code) d = 0;
      else if (p.dayOnly) {
        // (a preview with no readable day is no one's: by its caption alone, it could be a year old)
        if (!Number.isFinite(p.at) || !Number.isFinite(at) || !sameStart(it.caption, p.caption)) continue;
        if (Math.abs(p.at - at) > 2 * DAY) continue;
        d = Math.abs(p.at - at) + 1;
      } else {
        if (!Number.isFinite(at) || !Number.isFinite(p.at) || Math.abs(p.at - at) > MATCH_MS) continue;
        d = Math.abs(p.at - at) + 1;
      }
      pairs.push({ it, p, d });
    }
  }
  // (two day-only posts or pieces that open alike on one day tie: the order of the lists is no evidence, so none of the tie is paired)
  const caption = pairs.filter((x) => x.p.dayOnly && x.d > 0);
  const tied = new Set(caption.filter((x) => caption.some((y) => y !== x && y.d === x.d && (y.it === x.it || y.p === x.p))));
  const open = pairs.filter((x) => !tied.has(x));
  open.sort((a, b) => a.d - b.d);
  const pieces = new Set();
  const taken = new Set();
  const out = [];
  for (const { it, p } of open) {
    if (pieces.has(it.key) || taken.has(p.id)) continue;
    pieces.add(it.key);
    taken.add(p.id);
    out.push([it, p]);
  }
  return out;
}

// ------------------------------------------------------------------ the official API (FACTORY_IG_GRAPH_TOKEN)

/** The token to use: the newest refresh of FACTORY_IG_GRAPH_TOKEN (kept in state/), else FACTORY_IG_GRAPH_TOKEN itself. */
function graphToken() {
  const own = config.instagram.graphToken;
  if (!own) return "";
  try {
    const kept = JSON.parse(fs.readFileSync(TOKEN_FILE, "utf8"));
    // (a token put in .env since the refresh replaces it)
    if (kept.from === shortHash(own, 16) && kept.token) return kept.token;
  } catch { /* none kept */ }
  return own;
}

async function graphGet(pathname, params = {}, { token = graphToken(), fetchImpl = fetch } = {}) {
  const { graphHost, graphVersion } = config.instagram;
  const url = new URL(`https://${graphHost}/${graphVersion ? `${graphVersion}/` : ""}${pathname}`);
  for (const [k, v] of Object.entries(params)) url.searchParams.set(k, String(v));
  url.searchParams.set("access_token", token);
  const res = await fetchImpl(url, { signal: AbortSignal.timeout(30000) });
  const j = await res.json().catch(() => ({}));
  if (!res.ok || j.error) {
    // (never the URL: it carries the token)
    throw Object.assign(new Error(`Instagram API ${pathname.split("/").pop()}: ${String(j.error?.message || `HTTP ${res.status}`).slice(0, 200)}`), { code: j.error?.code });
  }
  return j;
}

/**
 * Keeps a token from Instagram Login alive: one over a week since its last refresh is refreshed (a
 * long-lived token lasts 60 days) and kept in state/instagram-token.json. A token for Facebook Login
 * (graph.facebook.com) is left as it is.
 */
async function refreshToken({ now = Date.now(), fetchImpl = fetch } = {}) {
  const own = config.instagram.graphToken;
  if (!own || config.instagram.graphHost !== "graph.instagram.com") return false;
  let kept = null;
  try { kept = JSON.parse(fs.readFileSync(TOKEN_FILE, "utf8")); } catch { /* first refresh */ }
  if (kept?.from === shortHash(own, 16) && now - Date.parse(kept.refreshedAt || "") < 7 * DAY) return false;
  try {
    const url = new URL("https://graph.instagram.com/refresh_access_token");
    url.searchParams.set("grant_type", "ig_refresh_token");
    url.searchParams.set("access_token", graphToken());
    const res = await fetchImpl(url, { signal: AbortSignal.timeout(30000) });
    const j = await res.json().catch(() => ({}));
    if (!res.ok || !j.access_token) throw new Error(String(j.error?.message || `HTTP ${res.status}`).slice(0, 200));
    writeJsonAtomic(TOKEN_FILE, { from: shortHash(own, 16), token: j.access_token, refreshedAt: new Date(now).toISOString(), expiresInDays: Math.round((Number(j.expires_in) || 0) / 86400) }, { mode: 0o600 });
    return true;
  } catch (e) {
    logger.warn(`Instagram stats: the API token was not refreshed (${e.message}); it lasts 60 days from its last refresh.`);
    return false;
  }
}

const REEL_METRICS = ["views", "reach", "saved", "shares", "likes", "comments", "ig_reels_avg_watch_time", "reels_skip_rate"];
const FEED_METRICS = ["views", "reach", "saved", "shares", "likes", "comments"];
// Offered for every post on every recent API version: the fallback when a metric above is refused.
const BASE_METRICS = ["reach", "saved", "shares", "likes", "comments"];

function graphReader({ fetchImpl = fetch } = {}) {
  const get = (p, params) => graphGet(p, params, { fetchImpl });
  return {
    name: "api",
    async list() {
      const j = await get(`${config.instagram.graphUser}/media`, { fields: "id,permalink,timestamp,media_product_type,like_count,comments_count", limit: 50 });
      return (j.data || []).map((m) => ({
        id: String(m.id),
        permalink: m.permalink || "",
        at: Date.parse(m.timestamp || ""),
        kind: m.media_product_type === "REELS" ? "reel" : m.media_product_type === "FEED" ? "feed" : null,
        likes: num(m.like_count),
        comments: num(m.comments_count),
      }));
    },
    async stats(post) {
      let j;
      try {
        j = await get(`${post.id}/insights`, { metric: (post.kind === "reel" ? REEL_METRICS : FEED_METRICS).join(",") });
      } catch (e) {
        // (code 100: a metric this post or this API version does not offer)
        if (e.code !== 100) throw e;
        j = await get(`${post.id}/insights`, { metric: BASE_METRICS.join(",") });
      }
      const v = {};
      for (const d of j.data || []) v[d.name] = num(d.total_value?.value, d.values?.[0]?.value);
      return clean({
        views: v.views,
        reach: v.reach,
        likes: num(v.likes, post.likes),
        comments: num(v.comments, post.comments),
        shares: v.shares,
        saves: v.saved,
        avgWatchS: Number.isFinite(v.ig_reels_avg_watch_time) ? Math.round(v.ig_reels_avg_watch_time / 100) / 10 : undefined,
        // a share of viewers: the API's percentage as 0..1
        skipRate: Number.isFinite(v.reels_skip_rate) ? Math.round((v.reels_skip_rate > 1 ? v.reels_skip_rate / 100 : v.reels_skip_rate) * 1000) / 1000 : undefined,
      });
    },
  };
}

const clean = (o) => Object.fromEntries(Object.entries(o).filter(([, v]) => Number.isFinite(v)));

// ------------------------------------------------------------------ the profile, read by an agent (no token)

// The reels one read opens at most: a fortnight of posts at the daily cap.
const MAX_REELS = 24;

// The top comments a reel's page lists that a read keeps, and how long each.
const TOP_COMMENTS = 5;
const COMMENT_CHARS = 200;
const EMAIL = /[\w.+-]+@[\w-]+\.[\w.-]+/g;

/** A watch time as the insights panel shows it ("12s", "12.4 sec", "0:12", "1m 5s") in seconds; undefined for anything else. */
function parseSeconds(text) {
  const t = String(text ?? "").trim().toLowerCase();
  const clock = /^(\d+):([0-5]\d)$/.exec(t);
  if (clock) return Number(clock[1]) * 60 + Number(clock[2]);
  const m = /^(?:(\d+)\s*m(?:in(?:utes?)?)?\s*)?(?:(\d+(?:\.\d+)?)\s*s(?:ec(?:onds?)?)?)?$/.exec(t);
  return m && (m[1] || m[2]) ? Math.round(((Number(m[1]) || 0) * 60 + (Number(m[2]) || 0)) * 10) / 10 : undefined;
}

/** A comment's text as kept: one line, no handle and no e-mail address (nobody is named), capped; "" when nothing is left. */
const commentOf = (v) => String(v ?? "").replace(EMAIL, "").replace(/@[\w.]+/g, "").replace(/\s+/g, " ").trim().slice(0, COMMENT_CHARS);

/** "4,089" -> 4089, "1.2K" -> 1200, "3M" -> 3000000; undefined for anything else. */
function parseCount(text) {
  const m = /^\s*(\d[\d,]*(?:\.\d+)?)\s*([KkMm])?\s*$/.exec(String(text ?? ""));
  if (!m) return undefined;
  const n = Number(m[1].replace(/,/g, ""));
  return Math.round(n * (m[2] ? (/k/i.test(m[2]) ? 1e3 : 1e6) : 1));
}

/**
 * A reel as the reply gives it, checked at the trust boundary: {code, pinned, views, likes, comments, at, caption,
 * reach, shares, saves, avgWatchS, topComments} or null (the insights' numbers undefined where its panel showed none;
 * the comments' words only, no handle or e-mail, at most TOP_COMMENTS).
 */
function reelOf(r) {
  const code = String(r?.code ?? "").trim();
  if (!/^[\w-]{1,40}$/.test(code)) return null;
  const day = /^(\d{4})-(\d{2})-(\d{2})$/.exec(String(r?.date ?? "").trim());
  // (a day only: noon UTC of it, as the profile dates a post)
  const at = day ? Date.UTC(Number(day[1]), Number(day[2]) - 1, Number(day[3]), 12) : NaN;
  const i = r?.insights && typeof r.insights === "object" ? r.insights : {};
  const said = [...new Set((Array.isArray(r?.topComments) ? r.topComments : []).map(commentOf).filter(Boolean))].slice(0, TOP_COMMENTS);
  return { code, pinned: r?.pinned === true, views: parseCount(r?.views), likes: parseCount(r?.likes), comments: parseCount(r?.comments), at: Number.isFinite(at) ? at : undefined, caption: String(r?.caption ?? "").replace(/\s+/g, " ").trim().slice(0, 120),
    reach: parseCount(i.reach), shares: parseCount(i.shares), saves: parseCount(i.saves), avgWatchS: parseSeconds(i.avgWatch), topComments: said };
}

/**
 * The posted reels' numbers as the stats verb prints the task (the research skill: The posted reels' numbers): the brand
 * account, the days to read back to, and the answer's shape.
 */
function task({ now = Date.now() } = {}) {
  const account = require("./instagramChrome").igAccount();
  const day = (t) => new Date(t).toISOString().slice(0, 10);
  return `THE POSTED REELS' NUMBERS (the research skill: The posted reels' numbers): the account @${account}, its own reels tab https://www.instagram.com/${account}/reels/; today is ${day(now)}; read back to ${day(now - (config.instagram.statsDays + 1) * DAY)} (pinned reels whatever their age), ${MAX_REELS} reels at most, ${TOP_COMMENTS} top comments a reel at most; ${MAX_REELS + 1} pages at most.

Write the answer as one JSON file, then: node run.js stats record <the file>
{"own": <true only when the profile is the logged-in account's own>, "reels": [{"code": "<the part after /reel/>", "pinned": <true or false>, "views": "<plays as shown>", "likes": "<as shown>", "comments": "<as shown>", "date": "YYYY-MM-DD", "caption": "<its first 120 characters>", "insights": {"reach": "<as shown>", "shares": "<as shown>", "saves": "<as shown>", "avgWatch": "<as shown, like 12s>"}, "topComments": ["<a comment's words>"]}], "error": "<'' | logged_out | limited>"}`;
}

/**
 * A reader (refresh's) of the brand account's reels as the agent's answer `raw` gives them: the reels tab's plays and each
 * reel's likes, comments, day, caption, insights and top comments' words (reelOf). Nothing is read from a profile that is
 * not the logged-in account's own (IG_ACCOUNT), a logged-out or limited read throws.
 */
function answerReader(raw, account) {
  if (raw?.error === "logged_out") throw new Error("Instagram is not logged in in the browser the numbers were read in");
  if (raw?.error === "limited") throw new Error("Instagram is limiting reads; read again next time");
  if (raw?.own !== true) throw Object.assign(new Error(`instagram.com/${account}/ is not the logged-in account's own profile`), { code: "IG_ACCOUNT" });
  const seen = new Set();
  const reels = (Array.isArray(raw.reels) ? raw.reels : []).map(reelOf).filter((r) => r && !seen.has(r.code) && seen.add(r.code)).slice(0, MAX_REELS);
  return {
    name: "web",
    async list() {
      return reels.map((r) => ({ id: r.code, code: r.code, kind: "reel", permalink: `https://www.instagram.com/reel/${r.code}/`, views: r.views, at: r.at, caption: r.caption, dayOnly: true, pinned: r.pinned }));
    },
    async stats(post) {
      const r = reels.find((x) => x.code === post.code) || {};
      return { ...clean({ views: r.views, likes: r.likes, comments: r.comments, reach: r.reach, shares: r.shares, saves: r.saves, avgWatchS: r.avgWatchS }), ...(r.topComments?.length ? { topComments: r.topComments } : {}) };
    },
  };
}

/** The agent's answer `raw` read into the ledger (refresh with answerReader): {read, kind, error?}. Throws as answerReader does. */
async function record(raw, { now = Date.now() } = {}) {
  return refresh({ now, reader: answerReader(raw, require("./instagramChrome").igAccount()) });
}

/** The reader config.instagram.stats allows here: "api" with a token, "web" (an agent reads the profile: task, record), or null. */
function readerKind() {
  const want = config.instagram.stats;
  if (want === "off") return null;
  if (config.instagram.graphToken && want !== "web") return "api";
  if (want === "web" || (want === "auto" && require("./checkpoints").settings().post)) return "web";
  return null;
}

/**
 * Pieces the account's posts span but none of them is: deleted, or lost after the Share click. Said only
 * on sure ground, since a flagged piece is never looked for again: not while any preview is unsure (no
 * caption or no day: a post still processing, a captionless one, a read Instagram refused), never past
 * the span of the unpinned posts (pinned ones lead the grid however old they are), and in two sightings
 * a day apart (`missingSeenAt`, then `missingAt`): a caption edited since, or a grid read short, gets
 * another look.
 */
function flagMissing(want, posts, pairs, now) {
  if (posts.some((p) => p.dayOnly && (!String(p.caption || "").trim() || !Number.isFinite(p.at)))) return;
  const oldest = Math.min(...posts.filter((p) => !p.pinned).map((p) => p.at).filter(Number.isFinite));
  for (const it of want.filter((x) => !pairs.some(([y]) => y.key === x.key))) {
    if (!(oldest < when(it) - DAY) || now - when(it) < 6 * 3600 * 1000) continue;
    const seen = Date.parse(it.missingSeenAt || "");
    if (!Number.isFinite(seen)) {
      logger.info(`Instagram stats: ${it.id} is "${it.status}" in the ledger but was not found on the account; looked for again after a day.`);
      queue.update(it.key, { missingSeenAt: new Date(now).toISOString() });
    } else if (now - seen > DAY) {
      logger.warn(`Instagram stats: ${it.id} is "${it.status}" in the ledger but not on the account a day later either (deleted, or lost after its Share); it is not looked for again.`);
      queue.update(it.key, { missingAt: new Date(now).toISOString() });
    }
  }
}

/**
 * Reads the numbers of every posted piece that is due and keeps them on its ledger entry, all within `budgetMs`.
 * A failure to read is logged and the pieces are read next time; only a ledger that cannot be read throws (no
 * run goes on without it). `reader` is the web read's (answerReader), or a test's; with none the API is read.
 * Returns {read, kind}.
 */
async function refresh({ now = Date.now(), reader = null, budgetMs = READ_BUDGET_MS } = {}) {
  const want = due(queue.load().items, now);
  const kind = reader ? reader.name : readerKind();
  if (!want.length || !kind) return { read: 0, kind };
  let timer = null;
  try {
    // The budget covers the whole read: the token and the API's answers.
    const work = (async () => {
      let source = reader;
      if (!source && kind === "api") {
        await refreshToken({ now });
        source = graphReader();
      }
      if (!source) throw new Error("the profile's numbers are read by an agent: node run.js stats");
      const posts = await source.list();
      const pairs = match(want, posts);
      flagMissing(want, posts, pairs, now);
      let read = 0;
      for (const [it, post] of pairs) {
        let stats;
        try {
          stats = await source.stats(post);
        } catch (e) {
          logger.warn(`Instagram stats: ${it.id} not read (${e.message}).`);
          continue;
        }
        // (a post with no readable day is as old as its piece)
        const at = Number.isFinite(post.at) ? post.at : when(it);
        const patch = { permalink: post.permalink || it.permalink, stats: { ...stats, readAt: new Date(now).toISOString(), ...(Number.isFinite(at) ? { ageDays: Math.round(((now - at) / DAY) * 10) / 10 } : {}), source: source.name } };
        if (it.missingSeenAt) patch.missingSeenAt = null;
        // Instagram has it: a piece whose Share was never confirmed is live. It went live at its Share
        // click, by this machine's clock like every time the daily cap and the spacing count (a
        // profile dates a post only to its day, and noon of that day can be hours before the click).
        if (UNSETTLED.has(it.status)) {
          Object.assign(patch, { status: "posted", postedAt: it.shareClickedAt || new Date(Number.isFinite(post.at) ? post.at : now).toISOString(), confirmedBy: "stats" });
          logger.info(`Instagram stats: ${it.id} was "${it.status}"; it is live (${post.permalink}), marked posted.`);
        }
        queue.update(it.key, patch);
        read++;
      }
      return read;
    })();
    // (past the budget the read is left to fail on its own)
    work.catch(() => {});
    const read = await Promise.race([work, new Promise((_, no) => { timer = setTimeout(() => { no(new Error(`over ${Math.round(budgetMs / 1000)} s`)); }, budgetMs); })]);
    logger.info(`Instagram stats: ${read} of ${want.length} due piece(s) read (${kind}).`);
    return { read, kind };
  } catch (e) {
    logger.warn(`Instagram stats: not read this time (${String(e.message).slice(0, 200)}).`);
    return { read: 0, kind, error: e.message };
  } finally {
    clearTimeout(timer);
  }
}

// ------------------------------------------------------------------ what the next pieces read

const fmt = (n) => (n >= 10000 ? `${Math.round(n / 1000)}k` : n >= 1000 ? `${(n / 1000).toFixed(1)}k` : String(Math.round(n)));
const median = (xs) => {
  const s = [...xs].sort((a, b) => a - b);
  return s.length ? (s.length % 2 ? s[(s.length - 1) / 2] : (s[s.length / 2 - 1] + s[s.length / 2]) / 2) : 0;
};
const quoted = (s, max) => `"${String(s || "").replace(/\s+/g, " ").trim().slice(0, max)}"`;

// The newest settled posts the detailed lines and the audience medians read.
const RECENT = 12;
// The most settled posts the split search lists (the newest): a year of daily reels would otherwise fill every prompt.
const SPLIT_MAX = 100;

/** Pieces with numbers, posted at least SETTLED_MS before `now`, newest first (all of them). */
function settled(items, now) {
  return items
    .filter((it) => it && queue.LIVE.has(it.status) && Number.isFinite(it.stats?.views) && now - when(it) >= SETTLED_MS)
    .sort((a, b) => when(b) - when(a));
}

/** One settled post in a few fields, for the split search: its views, hook, caption's first line, lever, first medium and class. */
const brief = (it) => {
  const text = (v, max) => (typeof v === "string" && v.trim() ? v.replace(/\s+/g, " ").trim().slice(0, max) : "");
  const caption = typeof it.caption === "string" ? it.caption.trim().split("\n")[0] : "";
  const parts = [
    `${fmt(it.stats.views)} views`,
    it.hook && `hook ${quoted(it.hook, 90)}`,
    caption && `caption opens ${quoted(caption, 90)}`,
    text(it.lever, 60) && `lever ${text(it.lever, 60)}`,
    text(it.shape?.["frame-0 medium"], 40) && `frame 0 ${text(it.shape["frame-0 medium"], 40)}`,
    text(it.class, 40) && `class ${text(it.class, 40)}`,
  ];
  return `* ${parts.filter(Boolean).join("; ")}`;
};

/**
 * What a reel was made as: its topic class and its concept, from the ledger ("" without them; ledger entries
 * of every age are read defensively).
 */
const madeAs = (it) => {
  const cls = typeof it?.class === "string" ? it.class.trim().slice(0, 40) : "";
  // (the concept is one sentence: its full stop would sit before the line's own)
  const concept = typeof it?.concept === "string" ? it.concept.trim().replace(/\.+$/, "") : "";
  return [cls && `the class ${cls}`, concept && `the concept ${quoted(concept, 200)}`].filter(Boolean).join(" and ");
};

/**
 * The concept writer's block: the channel's settled posts ranked against its median views, best and
 * worst, with what each was (title, angle, hook), what it was made as (its class and concept) and how it
 * held and travelled. The writer sees which classes and concepts the best and worst reels had: the
 * audience's verdict on them, without per-concept arithmetic that a reel a day is too few to support. Past the
 * lines it shows, every settled post (the newest SPLIT_MAX) follows in a few fields, and the writer is asked for what splits winners
 * from losers and how strong the split is (how many losers beat the worst winner). "" until MIN_POSTS posts have
 * settled numbers.
 */
function statsBlock(items = queue.load().items, now = Date.now()) {
  const all = settled(items, now).slice(0, SPLIT_MAX);
  const rows = all.slice(0, RECENT);
  if (rows.length < MIN_POSTS) return "";
  const mid = median(rows.map((it) => it.stats.views));
  if (!mid) return "";
  const line = (it) => {
    const s = it.stats;
    const per = (n) => (Number.isFinite(n) && s.views ? `${Math.round((n / s.views) * 1000)}` : null);
    const facts = [
      `${fmt(s.views)} views`,
      Number.isFinite(s.skipRate) ? `${Math.round(s.skipRate * 100)}% skipped in the first 3 s` : null,
      Number.isFinite(s.avgWatchS) && it.seconds ? `watched ${Math.round((s.avgWatchS / it.seconds) * 100)}% of its ${Math.round(it.seconds)} s on average` : null,
      per(s.shares) ? `${per(s.shares)} shares` : null,
      per(s.saves) ? `${per(s.saves)} saves` : null,
      per(s.likes) ? `${per(s.likes)} likes` : null,
      per(s.comments) ? `${per(s.comments)} comments` : null,
    ].filter(Boolean);
    const perK = facts.some((f) => /shares|saves|likes|comments/.test(f)) ? " (per 1,000 views)" : "";
    const made = madeAs(it);
    const said = (Array.isArray(s.topComments) ? s.topComments : []).filter((c) => typeof c === "string").map((c) => quoted(c, 140)).join(" | ");
    return `- ${(s.views / mid).toFixed(1)}x the median: ${quoted(it.title, 90)}${it.angle ? `, the angle ${quoted(it.angle, 120)}` : ""}${it.hook ? `, hooked with ${quoted(it.hook, 90)}` : ""}${made ? `, made as ${made}` : ""}. ${facts.join(", ")}${perK}.${said ? ` Viewers commented: ${said}.` : ""}`;
  };
  const ranked = [...rows].sort((a, b) => b.stats.views - a.stats.views);
  const shown = ranked.length > 6 ? [...ranked.slice(0, 3), ...ranked.slice(-3)] : ranked;
  // Said by what was read: the profile gives plays, likes and comments only; how long viewers stayed
  // (skips, watch time) and what they sent on (shares, saves) come from the API.
  const has = (...keys) => rows.some((it) => keys.some((k) => Number.isFinite(it.stats[k])));
  const held = has("skipRate", "avgWatchS");
  const sent = has("shares", "saves");
  const learn = held && sent ? "stays for and sends on"
    : held ? "stays for (what it shares and saves is not known here)"
      : sent ? "watches and sends on (how long it stays is not known here)"
        : "watches, likes and comments on (how long it stays and what it shares are not known here: weigh the views most)";
  return [
    `HOW THE CHANNEL'S LAST ${rows.length} POSTS DID (views against the channel's median of ${fmt(mid)}, so the account's size does not matter; ${ranked.length > 6 ? "the best 3 and the worst 3" : "best first"}):`,
    ...shown.map(line),
    ...(all.length > shown.length ? [`THE SETTLED POSTS, NEWEST FIRST (${all.length}${all.length === SPLIT_MAX ? ", the newest" : ""}; raw views, so mind the account's growth):`, ...all.map(brief)] : []),
    `Learn what this audience ${learn}: the kind of story, the stakes, how the hook opens${shown.some(madeAs) ? ", the class and concept a reel was made as" : ""}${shown.some((it) => it.stats.topComments?.length) ? ", and what its comments ask, object to and want next" : ""}. One post is an anecdote. Look for what splits the winners from the losers across ${all.length > shown.length ? "every settled post" : "these posts"}: how the hook opens, its lever, its class or concept, or anything else you see (one example: hooks that say what a thing did against hooks that teach how to use it). For a split you find, count each side and take its median views, then count the losing side's posts that beat the winning side's worst: none across several posts is a rule, some is a tendency; call it one or the other and weigh it so. Never repeat a past story, title or hook.`,
  ].join("\n");
}

/** How a ledger item did, as its settled numbers read (stats): "12,400 views, 31 shares, 88 saves"; "" with none. */
function howItDid(x) {
  const s = x?.stats && typeof x.stats === "object" ? x.stats : {};
  return ["views", "shares", "saves"].filter((k) => Number.isFinite(s[k])).map((k) => `${Math.round(s[k]).toLocaleString("en-US")} ${k}`).join(", ");
}

module.exports = { refresh, due, match, sameStart, median, settled, statsBlock, howItDid, graphReader, task, answerReader, record, reelOf, parseCount, parseSeconds, refreshToken, readerKind };
