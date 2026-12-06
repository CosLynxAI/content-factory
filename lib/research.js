/**
 * The account and market research of the studio's onboarding and its Channel page (docs/STUDIO.md, the setup), done by an
 * agent on the research skill (.agents/skills/research/SKILL.md: the market, the outliers, the brand's own accounts, the
 * week's trends and questions, the setup's proposal), read-only in a browser and on the web. The factory makes no model
 * call: it prints the task (task: the inputs, as data, and the answer's shape) and records the answer (record).
 *  - What is asked: the studio's research (state/research.json "running", its inputs as the owner typed them: inputsOf),
 *    else this copy's channel as it is now (asked).
 *  - The answer is checked at the trust boundary (foundOf): http(s) addresses only, each field capped, no credentials and
 *    no e-mail address, a commenter never named. What it found of the market is evidence and goes straight to the writers:
 *    the competitors, their outliers and ads, the formats, the market map, where the audience talks and what it says, the trends
 *    and the questions are merged, dated, into state/market.json (saveEvidence, mergeResearch; a trend ages out
 *    TREND_DAYS after it was last seen).
 *  - What it proposes of the channel's identity is never applied by itself: the studio shows the audiences' profiles,
 *    the feeds and subreddits, and the brand's brief and point of view as proposed changes (propose), and
 *    the owner's accepted ones are laid on the draft (apply) and saved to channel.json through the doctor's rules like
 *    any other edit. A setup's proposal (inputs.setup, the studio's "Let the agent set it up": every field of the
 *    channel research can know, SETUP_PARTS, checked by setupOf) is laid on the owner's draft by the doctor's own rules
 *    (fill), each part marked with why. Once the last research is REFRESH_DAYS old the studio asks again by itself (the
 *    Research starts by itself switch, lib/checkpoints.js autoResearch; off, Home offers it as one click).
 * The task carries the channel's topic, its audiences (who they are), the brand's handles and the addresses and names
 * the owner typed for the research: never the owner's name, e-mail, brand brief or the channel's contact address.
 */
const fs = require("fs");
const path = require("path");
const { logger } = require("./util/log");
const { fence, DATA_RULE } = require("./util/fence");
const { PROFILE_KEYS, PROFILE_MAX, PERSONA_MAX, STORY_MAX, STORY_LISTS, GOALS, BRIEF_MAX, STAGES, configProblems } = require("./doctor");
const config = require("../config");
const { STATE_DIR } = require("./util/paths");
const { writeJsonAtomic } = require("./util/json");
const { chosen, named } = require("./platforms");

// The longest address the research keeps.
const URL_MAX = 300;
// The market evidence (saveEvidence, evidence): each list kept at most `max`, each field within its caps ([least, most]
// characters; a list's [count, characters]), every address http(s) with no credentials.
const EVIDENCE = {
  competitors: { max: 100, fields: { name: [1, 80], what: [0, 300], hooks: ["list", 6, 160], formats: ["list", 6, 120] } },
  marketSources: { max: 30, fields: { what: [0, 200] } },
  findings: { max: 60, fields: { what: [1, 300] } },
  // (competitors' reels that beat their own account's typical views by MIN_RATIO: views as the grid shows them, typical the
  // median of its baseline reels (BASELINE), ratio the two divided; topic: 3-5 words, apart from the format; comments: how
  // many of those read and the phrases that repeat, verbatim, and angle: what would have served them better)
  // (gated: the comment keyword a reel asks for, a funnel and no bought reach)
  outliers: { max: 60, fields: { views: [1, 20], typical: [1, 20], format: [0, 80], topic: [0, 60], firstFrame: [0, 160], onScreen: [0, 160], captionHook: [0, 160], slideHook: [0, 160], trigger: ["list", 2, 40], archetype: [0, 20], engagement: [0, 20], gated: [0, 40], why: [0, 160], comments: [0, 300], angle: [0, 200] } },
  // (what is trending now that a reel could ride: kind one of TREND_KINDS, an example's address, the dated example posts
  // it was seen on, one an account, with the count of those accounts and the oldest and newest post's day; and the questions the audience asks, each with where, how hot as shown, and a thread's address when it has one)
  trends: { max: 30, fields: { name: [1, 120], what: [0, 300], how: [0, 300], idea: [0, 300] } },
  questions: { max: 40, fields: { question: [1, 200], where: [1, 60], heat: [0, 60] } },
  // (the formats trending across platforms, and the market map: its segments, who makes each, the audience it serves
  // and its gap)
  formats: { max: 30, fields: { what: [1, 160], where: [0, 120], why: [0, 200] } },
  market: { max: 12, fields: { segment: [1, 80], who: [0, 200], players: ["list", 12, 80], gap: [0, 200] } },
  // (the rivals' ads read in the public ad libraries, the longest-running first: an ad kept running for weeks is one its
  // advertiser keeps paying for, so its hook and format work; url the ad's page, runningSince the day the library says it
  // started, "" where it says none)
  ads: { max: 60, fields: { advertiser: [1, 80], hook: [1, 160], format: [0, 120], why: [0, 160] } },
};
// The market evidence's file (and the weekly outlier read's state in it), how long that read holds, and how long a skip waits.
const MARKET_FILE = () => path.join(STATE_DIR, "market.json");
const DAY = 24 * 3600 * 1000;
// A trend is gone this many days after a read last saw it (trends go stale long before the rest of the evidence).
const TREND_DAYS = 14;
const TREND_KINDS = ["meme", "audio", "format"];
// A trend is seen on this many different accounts at least: one post is an example, not a trend. Each is shown by a dated
// post (at most TREND_EXAMPLES kept, one an account), and the count is theirs, never the reply's claim.
const TREND_ACCOUNTS = 3;
const TREND_EXAMPLES = 12;
// An outlier is measured against its account's own usual reels: BASELINE.min of them at least (the median of fewer is no
// typical; a rising account's BASELINE.rising: a launch has few reels yet), at most BASELINE.max read and kept with it, so
// the median can be audited.
const BASELINE = { min: 10, rising: 5, max: 20 };

// What one research brings back at most, and what the owner may hand it.
const FOUND = { competitors: 100, marketSources: 12, findings: 20, outliers: 40, feeds: 10, subreddits: 10, formats: 20, market: 12, posts: 6, hooks: 8, trends: 20, questions: 30, ads: 30 };
// How deep one research goes: the competitors it reads post by post, and its pages in all at a person's pace (about 15 s a
// page: an hour or so).
const DEEP = { study: 30, pages: 250 };
// The studio researches again, in the background, once the last research is this old; a competitor whose first reel on
// the subject is under RISING_DAYS old is rising, so a launch inside the last window is still caught by the next.
const REFRESH_DAYS = 30;
const RISING_DAYS = 2 * REFRESH_DAYS;
const PLATFORMS = ["instagram", "tiktok", "youtube", "x", "linkedin"];
// The hook archetype an outlier is read for (library/craft/research.md "The hooks database") and how far a reel must beat its
// account's typical views to be an outlier. A low engagement never rejects a reel on its own: only an observed paid
// cause (a paid-partnership label, a boost or a giveaway, the answer's `paid`, or PAID in its words) does; low rates are kept as read.
const PAID = /(?<!\b(?:no|not|without|never) (?:an? )?)(?:\bpaid[- ]?partner(?:ship)?\b|\bsponsored\b|\b(?:boosted|promoted) (?:post|reel)\b|(?:^|\s)#ad\b|\bgiveaway\b)/i;
const ARCHETYPES = ["fortuneteller", "experimenter", "teacher", "magician", "investigator", "contrarian"];
const MIN_RATIO = 2;
const INPUTS = { own: 5, competitors: 10, carried: 20, communities: 10 };
// (subreddits and feeds take turns, so ten subreddits never crowd out every feed)
const interleave = (a, b) => Array.from({ length: Math.max(a.length, b.length) }, (_, i) => [a[i], b[i]]).flat().filter(Boolean);
const EMAIL = /[\w.+-]+@[\w-]+\.[\w.-]+/;
const SUBREDDIT = /^[A-Za-z0-9_]{2,21}$/;
// Reddit answers the factory's named reader 404 or 429 (a browser's name is never borrowed: docs/SECURITY.md) and Claude in
// Chrome refuses the site, so a subreddit is read only as a web search shows it.
const REDDIT_ROUTE = "a subreddit only through WebSearch (site:reddit.com/r/<name>): Reddit refuses the page reader and Claude in Chrome";

const list = (v) => (Array.isArray(v) ? v : []);
const plain = (v) => v !== null && typeof v === "object" && !Array.isArray(v);
// (a field is one line, capped; an e-mail address in it is left out: no credentials and nothing personal is kept)
const clip = (v, n) => String(v ?? "").replace(new RegExp(EMAIL, "g"), "").replace(/\s+/g, " ").trim().slice(0, n);
// (what the audience wrote, clipped with any @handle or u/name left out: a commenter is never kept)
const unnamed = (v, n) => clip(String(v ?? "").replace(/(^|[^\w])(?:@|\/?u\/)[\w.-]{2,}/g, "$1"), n);
/** Today on this computer's clock, YYYY-MM-DD. */
const today = (d = new Date()) => `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}-${String(d.getDate()).padStart(2, "0")}`;

// The query parameters that name a page rather than ride along with a visit (a video's v, an item's or an ad's id, a
// post's p or fbid): kept, so two videos on one watch page are never one address.
const PAGE_PARAMS = ["v", "id", "ad_id", "p", "fbid", "story_fbid"];
const pageQuery = (u) => { const q = PAGE_PARAMS.filter((k) => /^[\w-]{1,64}$/.test(u.searchParams.get(k) || "")).map((k) => `${k}=${u.searchParams.get(k)}`); return q.length ? `?${q.join("&")}` : ""; };
/**
 * An http(s) address as its origin, path and the query that names its page (PAGE_PARAMS: "" for anything else): no user
 * or password, no other query and no fragment, where a session token or a tracker would ride.
 */
function cleanUrl(v) {
  try {
    const u = new URL(String(v ?? "").trim());
    if (!/^https?:$/.test(u.protocol) || u.username || u.password) return "";
    const out = `${u.origin}${u.pathname}${pageQuery(u)}`;
    return out.length <= URL_MAX && !EMAIL.test(decodeURIComponent(out)) ? out : "";
  } catch {
    return "";
  }
}
/** An account's page (cleanUrl), never a search or a video page ("youtube.com/watch?v=..."). */
const accountUrl = (v) => { const u = cleanUrl(v); return /\/(watch|results|search)\/?(?:\?|$)/i.test(u) ? "" : u; };
/**
 * A post's address without the account's name in its path, where the platform opens it the same without:
 * instagram.com/reel/<id>, tiktok.com/@/video/<id>, x.com/i/status/<id> (a short on a video site has none).
 */
const reelUrl = (v) => cleanUrl(v)
  .replace(/^(https?:\/\/(?:www\.)?instagram\.com)\/[^/]+\/(reels?|p)\//i, "$1/$2/")
  .replace(/^(https?:\/\/(?:www\.)?tiktok\.com)\/@[^/]+\/(video|photo)\//i, "$1/@/$2/")
  .replace(/^(https?:\/\/(?:www\.)?(?:x|twitter)\.com)\/(?!i\/)[^/]+\/status\//i, "$1/i/status/");
/**
 * A count as a page or a reader writes it ("1.2M", "34K", "1,234", "980", "1.2M views", "~45K", "45K avg", "1 234") as a
 * number; null for anything else.
 */
function count(v) {
  const m = /^[~≈]?\s*(\d[\d.,\s]*?)\s*([kmb])?(?:\s+[\p{L}.]+)*$/iu.exec(String(v ?? "").trim());
  if (!m) return null;
  const d = m[1].replace(/\s/g, "");
  // (with a suffix a comma is a decimal point, "1,2M", unless it groups thousands, "1,234K"; without one, separators group
  // thousands: views are whole)
  const n = m[2] ? Number(/^\d{1,3}(,\d{3})+$/.test(d) ? d.replace(/,/g, "") : d.replace(",", ".")) * { k: 1e3, m: 1e6, b: 1e9 }[m[2].toLowerCase()] : Number(d.replace(/[.,]/g, ""));
  return Number.isFinite(n) && n > 0 ? Math.round(n) : null;
}
/** How far a reel beat its account: its views over the account's typical (median) views, to one decimal; 0 when either is unreadable. */
/** An engagement as a number (a visible 0% is 0), or "unknown" when the likes are hidden or no engagement was read. */
const engagementOf = (v) => {
  if (v === null || v === undefined || String(v).trim() === "" || String(v).trim().toLowerCase() === "unknown") return "unknown";
  const n = Number(String(v).replace(/[^0-9.]/g, ""));
  return Number.isFinite(n) && n >= 0 && n <= 100 ? n : "unknown";
};
const ratioOf = (views, typical) => { const v = count(views), t = count(typical); return v && t ? Math.round((v / t) * 10) / 10 : 0; };

/** An address as two of the same are matched: no scheme, no www., no trailing slash, the host in lower case, the query that names its page kept (PAGE_PARAMS). */
const urlKey = (u) => { try { const x = new URL(u); return `${x.hostname.replace(/^www\./, "").toLowerCase()}${x.pathname.replace(/\/+$/, "")}${pageQuery(x)}`; } catch { return String(u); } };
/** A page as two of the same are matched with its whole query ("item?id=1&tab=2" and "item?id=1" are two reads): the read's own key. */
const pageKey = (u) => { try { const x = new URL(u); return `${x.hostname.replace(/^www\./, "").toLowerCase()}${x.pathname.replace(/\/+$/, "")}${x.search}`; } catch { return String(u); } };
/** Where `node run.js research <url>` keeps page `url` read as text in workspace `ws`: research/<key>.md. */
const researchFile = (ws, url) => path.join(ws, "research", `${require("crypto").createHash("sha1").update(pageKey(url)).digest("hex").slice(0, 12)}.md`);
/** An ad as two of the same are matched: its address and the id that names it (pageKey). */
const adKey = (a) => pageKey(a?.url);
/** Ads in the order they are kept: the one running longest (the earliest start) first, those with no start day last. */
const longest = (a, b) => (a.runningSince || "9").localeCompare(b.runningSince || "9");

/**
 * The owner's inputs, from the studio's body: up to 5 of their own addresses, 10 competitors (a name, an address or
 * both), the last research's finds carried beside them (`carried`: carriedOf, never the owner's list) and 10 communities (an address, or a subreddit as r/name), the topic, the audiences (key and who) and the
 * platforms (the saved channel's when it names none) of the draft being set up; and for the setup run (`setup: true`)
 * the product the owner sells, if any. What is not an http(s) address or a name is dropped.
 */
function inputsOf(raw) {
  const own = [...new Set(list(raw?.own).map(cleanUrl).filter(Boolean))].slice(0, INPUTS.own);
  // (a line as typed: "A Rival https://...", a name or an address)
  const line = (s) => { const m = /^(.*?)\s*(https?:\/\/\S+)?$/.exec(s.trim()); return { name: m[1], url: m[2] || "" }; };
  const competitors = list(raw?.competitors).map((c) => (typeof c === "string" ? line(c) : c)).map((c) => ({ name: clip(c?.name, 80), url: cleanUrl(c?.url) }))
    .filter((c) => c.name || c.url).slice(0, INPUTS.competitors);
  const communities = [...new Set(list(raw?.communities).map((c) => {
    const r = /^(?:\/?r\/)([A-Za-z0-9_]{2,21})\/?$/.exec(String(c ?? "").trim());
    return r ? `https://www.reddit.com/r/${r[1]}/` : cleanUrl(c);
  }).filter(Boolean))].slice(0, INPUTS.communities);
  const audiences = list(raw?.audiences).filter((a) => typeof a?.key === "string" && /^[a-z0-9-]+$/.test(a.key)).slice(0, 4).map((a) => ({ key: a.key, who: clip(a.who, 300) }));
  // (the brand's handles, channel.accounts: a handle each, without the @)
  const accounts = Object.fromEntries(PLATFORMS.map((p) => [p, String(raw?.accounts?.[p] ?? "").trim().replace(/^@/, "")]).filter(([, h]) => /^[\w.-]{1,60}$/.test(h)));
  // (the product the owner sells when they sell one, the category search's start: its name and address only)
  const product = { name: clip(raw?.product?.name, 80), url: cleanUrl(raw?.product?.url) };
  return { topic: clip(raw?.topic, 300), platforms: chosen(raw?.platforms), audiences, own, accounts, competitors, carried: carriedOf(raw?.carried), communities, setup: raw?.setup === true, ...(product.name || product.url ? { product } : {}) };
}

/** Why the session is skipped before any call ("" when it runs). */
const skipWhy = (inputs) => (inputs?.topic ? "" : "the channel has no topic yet: say what it is about first");

/*
 * The setup run's split. The owner answers only what no page can tell: what the channel is about (the topic every
 * search starts from), its name and colour (a choice, not a fact), the brand's own handles (which accounts are theirs),
 * the competitors and places they already know (optional: research finds more), the product and comment offer when
 * they sell one (what they sell and really send), and a story reel's own true stories (only they lived them). Everything
 * else is what the market shows and the agent's (SETUP_PARTS, the setup's steps of the same names): the audiences and
 * their shares, who they are and whether they are insiders, each audience in its own words, the subject,
 * the sources, the kind of reel that works in this market, the brief, the point of view with its hook style,
 * the captions' closing line, and the narrator every reel of the series is read in.
 */
const SETUP_PARTS = ["form", "audiences", "subject", "brief", "persona", "story", "goal", "captions", "profile", "sources", "narrator", "taste"];
// (the forms the agent may pick: a launch story needs the product's release feeds and a story reel the owner's own
// stories, both the owner's to give; a product reel only once they name what they sell)
const agentForms = (inputs) => ["explainer", "showreel", ...(inputs?.product?.name ? ["product"] : [])];
const SETUP_MAX = { audiences: 4, who: 300, scope: 600, nearMisses: 600, stakes: 300, classes: 8, classLine: 200, viewerWorld: 8, viewer: 60, siteLine: 150, why: 200, brief: 3000, taste: 1000 };
/** The setup run's part of the market session's JSON. */
const SETUP_JSON = `"setup": {"audiences": [{"key": "<a-z, 0-9 and ->", "share": 0.5, "who": "<= ${SETUP_MAX.who} chars", "insider": false, "profile": {${PROFILE_KEYS.map((k) => `"${k}": "<= ${PROFILE_MAX} chars"`).join(", ")}}, "awarenessStage": "${STAGES.join(" | ")}", "subreddits": ["<a name without r/>"], "feeds": ["<an https feed>"]}], "subject": {"scope": "<= ${SETUP_MAX.scope} chars", "nearMisses": "<= ${SETUP_MAX.nearMisses} chars", "classes": {"<a-key>": "<what a reel of this kind is about>"}, "viewerWorld": ["<a thing the viewer calls theirs>"], "stakes": "<= ${SETUP_MAX.stakes} chars"}, "form": "<the kind of reel>", "brief": "<markdown, <= ${SETUP_MAX.brief} chars>", "persona": {"purpose": "<what the channel is for, and the one or two pillars its content stands on: its own story, teaching, case studies that sell, trend riding, entertainment or a bold stance, <= ${PERSONA_MAX.purpose} chars>", "worldview": "", "pain": "", "weakness": "", "enemy": "", "hooks": "<its hook style>"}, "story": {${[...Object.entries(STORY_MAX).map(([k, n]) => `"${k}": "<= ${n} chars"`), ...Object.entries(STORY_LISTS).map(([k, [n, len]]) => `"${k}": ["<= ${len} chars, at most ${n}>"]`)].join(", ")}}, "goal": "${GOALS.join(" | ")}", "site": {"line": "<= ${SETUP_MAX.siteLine} chars, or empty", "every": 4}, "taste": "<the channel's taste file, <= ${SETUP_MAX.taste} chars: the rules that make the brand's best posts and the references it admires work (light, colour placement, crop, type, materials, motion), one plain sentence each, then NEVER: what would feel cheap, try-hard or plainly AI for it>", "narrator": "<the one narrator every reel of the series is read in, as the brand and its audience sound: one of ${Object.entries(require("./voice").VOICES).map(([k, v]) => `${k} (${v})`).join("; ")}>", "why": {${SETUP_PARTS.map((p) => `"${p}": "<= ${SETUP_MAX.why} chars"`).join(", ")}}}`;

/** An outlier as the outlier session returns it (the JSON's shape). */
const OUTLIER_JSON = `{"url": "<the post, its address with the account's handle>", "account": "<its account as platform/handle, as its competitor names it>", "views": "<as shown>", "baseline": [{"url": "<one of the account's last ${BASELINE.min} to ${BASELINE.max} reels of this format (${BASELINE.rising} of a rising competitor's), never this one>", "views": "<as shown>", "pinned": <true when the grid pins it>}], "paid": <true when it shows a paid-partnership label, a boost or runs a giveaway, else false>, "gated": "<the keyword it asks viewers to comment for a link (\"comment LINK\"): a funnel, still an outlier; \"\" for none>", "format": "<short>", "face": <true when a person talking on camera carries it, else false>, "topic": "<3-5 words, never a category>", "firstFrame": "<what the first frame shows, short>", "onScreen": "<the hook text on screen in its first seconds, word for word as read; \"\" when they show none, a mid-animation state or only a caption: never inferred from the caption or the topic>", "captionHook": "<the caption's first line>", "slideHook": "<a carousel's first slide, or \"\">", "trigger": ["<one or two triggers, a few words each>"], "archetype": "<${ARCHETYPES.join(" | ")}>", "engagement": "<likes plus comments over views, in percent as a number such as 4.2, exactly as the post shows them (0 when it shows 0); \"unknown\" when the likes are hidden>", "why": "<why it worked: what it does that this account's ordinary posts (near its typical views) do not, <= 160 chars>", "comments": "<how many of the comments read repeat it, as \"7 of 40 read\", then the repeated phrases verbatim in quotes (asks, objections, pains, wants), each with its likes (a like is a vote), none that is only the keyword or spam, <= 300 chars>", "angle": "<the angle that would have served those viewers better, <= 200 chars>"}`;

/** The weekly read's trends and questions as the session returns them (the JSON's shape). */
const PULSE_JSON = `"trends": [{"kind": "${TREND_KINDS.join(" | ")}", "name": "<the phrase, the audio's name or the format, <= 120 chars>", "url": "<an example post, or the audio's own page>", "what": "<what the trend is, <= 300 chars>", "how": "<how creators use it, <= 300 chars>", "examples": [<${TREND_ACCOUNTS} to ${TREND_EXAMPLES} posts of it, each by a different account, else it is no trend: {"url": "<the post>", "account": "<the handle that posted it, without the @>", "date": "<YYYY-MM-DD: the day it was posted>"}>], "idea": "<how this channel could ride it, its own take, <= 300 chars>"}], "questions": [{"question": "<as the audience asks it, <= 200 chars>", "where": "<the place's name: r/<name>, a platform, a search>", "heat": "<how often or how hot, as shown: upvotes, replies, threads, a rising %, <= 60 chars>", "url": "<one thread it is asked in, or \"\">"}]`;

/** The rivals' ads as the session returns them (the JSON's shape). */
const ADS_JSON = `"ads": [{"advertiser": "<who runs it, <= ${EVIDENCE.ads.fields.advertiser[1]} chars>", "url": "<the ad's own page in the public library>", "runningSince": "<YYYY-MM-DD: the day the library says it started, or \"\">", "hook": "<its first seconds or headline, word for word, <= ${EVIDENCE.ads.fields.hook[1]} chars>", "format": "<its form: video, image, carousel or text, in a line, <= ${EVIDENCE.ads.fields.format[1]} chars>", "why": "<why it is still running: what it does that this advertiser's other ads do not, <= ${EVIDENCE.ads.fields.why[1]} chars>"}]`;

/** The account an address names as "platform/handle" (ownerOf), "" for none. */
const accountOf = (u) => ownerOf(u).filter(Boolean).join("/");
/** A row's account: the one its address names, else its `account` field as written ("platform/handle", a platform of PLATFORMS), "" for none. */
const accountIn = (url, said) => accountOf(url) || (new RegExp(`^(${PLATFORMS.join("|")})/[\\w.-]{1,60}$`).test(String(said ?? "").trim().toLowerCase().replace(/\/@/, "/")) ? String(said).trim().toLowerCase().replace(/\/@/, "/") : "");
/**
 * The competitors a reply names, checked: an account's or a product's page each once, its name, what it makes, its hooks
 * and formats, and `since`: the day of its first reel on the subject (`firstReel`, a post with its day, never after
 * `date`: a day no post shows is none), `rising` when that is under RISING_DAYS before `date`.
 */
function competitorsOf(rows, date) {
  const F = EVIDENCE.competitors.fields;
  const lines = (v, n, len) => [...new Set(list(v).map((x) => clip(x, len)).filter(Boolean))].slice(0, n);
  const all = list(rows).map((c) => {
    // (with its handle: a product's row names its reels' account only there)
    const firstReel = cleanUrl(c?.firstReel?.url), since = firstReel ? dayOf(c?.firstReel?.date, date) : "";
    // (its reels' account: from its page or first reel, else as written, where neither address names one)
    const account = accountOf(c?.url) || accountIn(firstReel, c?.account);
    return { name: clip(c?.name, F.name[1]), url: accountUrl(c?.url), what: clip(c?.what, F.what[1]), hooks: lines(c?.hooks, F.hooks[1], F.hooks[2]), formats: lines(c?.formats, F.formats[1], F.formats[2]), ...(account ? { account } : {}), ...(since ? { firstReel, since } : {}), rising: risingNow({ since }, Date.parse(date)) };
  }).filter((c) => c.name && c.url);
  return all.filter((c, i) => all.findIndex((d) => urlKey(d.url) === urlKey(c.url)) === i).slice(0, FOUND.competitors);
}
/** Whether a competitor is rising at `now` (ms): its first reel (`since`) under RISING_DAYS old then; a saved `rising` goes stale, this never does. */
const risingNow = (c, now = Date.now()) => /^\d{4}-\d{2}-\d{2}$/.test(c?.since) && c.since >= new Date(now - RISING_DAYS * DAY).toISOString().slice(0, 10);
/** The rising competitors' accounts (accountOf), whose outliers need BASELINE.rising reels only. */
const risingOf = (competitors) => new Set(competitors.filter((c) => c.rising).flatMap((c) => [c.account, accountOf(c.firstReel)]).filter(Boolean));

/**
 * The reels an outlier is measured against, from the account's reels the reply listed (`rows`): the account's own (an
 * address naming another account is out), never the outlier itself, pinned ones left out, each once, with views that read as
 * a count; at most BASELINE.max, as [{url, views}].
 */
function baselineOf(rows, o) {
  const self = urlKey(reelUrl(o?.url)), owner = accountOf(o?.url), seen = new Set([self]), out = [];
  for (const b of list(rows)) {
    const url = reelUrl(b?.url), views = clip(b?.views, EVIDENCE.outliers.fields.views[1]), by = accountOf(b?.url);
    if (!url || !count(views) || b?.pinned === true || (owner && by && owner !== by) || seen.has(urlKey(url))) continue;
    seen.add(urlKey(url));
    out.push({ url, views });
  }
  return out.slice(0, BASELINE.max);
}
/** The median of a baseline's views, as a whole count; 0 under `min` reels. */
function medianOf(baseline, min = BASELINE.min) {
  if (baseline.length < min) return 0;
  const v = baseline.map((b) => count(b.views)).sort((a, b) => a - b), m = v.length >> 1;
  return Math.round(v.length % 2 ? v[m] : (v[m - 1] + v[m]) / 2);
}

/**
 * The outliers a reply names (foundOf's): { kept, the strongest first, and rejected, [{url, why}]: each left out with why }.
 * The top outliers across all accounts; the account's typical views are the median of the baseline reels the reply lists
 * (baselineOf, BASELINE.min of them at least, BASELINE.rising for an account in `rising`: risingOf), never a count it
 * claims, and a reel under MIN_RATIO times it is none, nor one whose reach had an observed paid cause (`paid`, or PAID in its
 * words); one a person on camera carries is marked `face`; a comment
 * keyword (`gated`) is kept and marked: engagement is a number (low rates kept as read) or "unknown", never left out.
 */
function outliersOf(rows, rising = new Set()) {
  const O = EVIDENCE.outliers.fields, kept = [], rejected = [];
  for (const o of list(rows)) {
    const min = rising.has(accountIn(o?.url, o?.account)) ? BASELINE.rising : BASELINE.min;
    const baseline = baselineOf(o?.baseline, o), typical = medianOf(baseline, min);
    const s = {
      url: reelUrl(o?.url), views: clip(o?.views, O.views[1]), typical: typical ? String(typical) : "", ratio: ratioOf(o?.views, typical), baseline,
      ...Object.fromEntries(["format", "topic", "firstFrame", "onScreen", "captionHook", "slideHook", "why"].map((f) => [f, clip(o?.[f], O[f][1])])),
      comments: unnamed(o?.comments, O.comments[1]), angle: unnamed(o?.angle, O.angle[1]),
      archetype: ARCHETYPES.includes(String(o?.archetype ?? "").toLowerCase().trim()) ? String(o.archetype).toLowerCase().trim() : "", engagement: engagementOf(o?.engagement),
      trigger: [...new Set([].concat(o?.trigger ?? []).flatMap((t) => String(t).split(",")).map((t) => clip(t, O.trigger[2]).toLowerCase()))].filter(Boolean).slice(0, O.trigger[1]),
      gated: clip(o?.gated, O.gated[1]),
      ...(o?.face === true ? { face: true } : {}),
    };
    // (the reply's own words may say so where its paid flag does not: "a paid partnership" in its why or hook)
    const why = o?.paid === true || PAID.test(["why", "format", "firstFrame", "onScreen", "captionHook", "slideHook"].map((f) => o?.[f] ?? "").join(" ")) ? "a paid reach (a paid-partnership label, a boost or a giveaway)"
      : !s.url ? "no post address"
        : !typical ? `${baseline.length} usable baseline reel(s) of the account (its own, not pinned, with views as a count), under ${min}`
          : !s.ratio ? `its views ("${s.views}") do not read as a count`
            : s.ratio < MIN_RATIO ? `${s.ratio}x its account's typical views, under ${MIN_RATIO}x` : "";
    if (why) rejected.push({ url: s.url || clip(o?.url, URL_MAX), why });
    else kept.push(s);
  }
  return { kept: kept.sort((a, b) => b.ratio - a.ratio), rejected: rejected.slice(0, FOUND.outliers) };
}

/** A day as YYYY-MM-DD that is a real day and no later than `date`; "" for anything else (a missing, future or malformed one). */
const dayOf = (v, date) => (/^\d{4}-\d{2}-\d{2}$/.test(v) && new Date(`${v}T00:00:00Z`).toJSON()?.startsWith(v) && v <= date ? v : "");

/**
 * The example posts a trend was seen on, newest first, at most TREND_EXAMPLES: each an http(s) post with the day it was
 * posted (dayOf) and the account that posted it, one an account and each post once. The account is the one the address names
 * (ownerOf) or else the handle claimed beside it; a post with neither is no example. The count of a trend is the length.
 */
function examplesOf(rows, date) {
  const posts = new Set(), accounts = new Set(), out = [];
  for (const e of list(rows)) {
    const url = reelUrl(e?.url), day = dayOf(e?.date, date), [platform, named] = ownerOf(e?.url);
    const claimed = String(e?.account ?? "").trim().replace(/^@/, "").toLowerCase();
    const handle = named || (/^[\w.-]{1,60}$/.test(claimed) ? claimed : "");
    const who = handle && `${platform || urlKey(url).split("/")[0]}/${handle}`;
    if (!url || !day || !who || posts.has(urlKey(url)) || accounts.has(who)) continue;
    posts.add(urlKey(url));
    accounts.add(who);
    out.push({ url, account: handle, date: day });
  }
  return out.sort((a, b) => b.date.localeCompare(a.date)).slice(0, TREND_EXAMPLES);
}

/**
 * What a reply found, checked at the trust boundary (the reply is the model's, from pages on the web): each address
 * http(s) with no credentials, query or fragment (cleanUrl: only the query that names its page, an ad library's public ?id= among it), each field one line within its cap, no e-mail address,
 * each list capped (FOUND), a profile only for an audience the inputs name and a stage only of STAGES, each finding
 * dated `date`; a setup run's proposal as setupOf checks it. What fails is dropped; null when nothing is left.
 */
function foundOf(raw, { keys = [], accounts = {}, own = [], date = today() } = {}) {
  const byUrl = (xs, key = (x) => urlKey(x.url)) => xs.filter((x, i) => xs.findIndex((y) => key(y) === key(x)) === i);
  const lines = (v, n, len) => [...new Set(list(v).map((x) => clip(x, len)).filter(Boolean))].slice(0, n);
  const competitors = competitorsOf(raw?.competitors, date);
  const marketSources = byUrl(list(raw?.marketSources).map((s) => ({ url: cleanUrl(s?.url), what: clip(s?.what, EVIDENCE.marketSources.fields.what[1]) })).filter((s) => s.url)).slice(0, FOUND.marketSources);
  const findings = list(raw?.findings).map((f) => ({ date, what: clip(f?.what, EVIDENCE.findings.fields.what[1]), source: cleanUrl(f?.source) })).filter((f) => f.what && f.source).slice(0, FOUND.findings);
  const outliers = byUrl(outliersOf(raw?.outliers, risingOf(competitors)).kept).slice(0, FOUND.outliers);
  const audiences = list(raw?.audiences).filter((a) => keys.includes(a?.key)).map((a) => ({
    key: a.key,
    profile: Object.fromEntries(PROFILE_KEYS.map((k) => [k, clip(a?.profile?.[k], PROFILE_MAX)])),
    awarenessStage: STAGES.includes(a?.awarenessStage) ? a.awarenessStage : "",
  })).filter((a, i, all) => all.findIndex((b) => b.key === a.key) === i && (a.awarenessStage || PROFILE_KEYS.some((k) => a.profile[k])));
  const feeds = [...new Set(list(raw?.feeds).map(cleanUrl).filter((u) => u.startsWith("https://")))].slice(0, FOUND.feeds);
  const subreddits = [...new Set(list(raw?.subreddits).map((s) => String(s ?? "").trim().replace(/^\/?r\//, "").replace(/\/$/, "")).filter((s) => SUBREDDIT.test(s)))].slice(0, FOUND.subreddits);
  const byKey = (xs, k) => xs.filter((x, i) => xs.findIndex((y) => y[k].toLowerCase() === x[k].toLowerCase()) === i);
  const F = EVIDENCE.formats.fields;
  const formats = byKey(list(raw?.formats).map((f) => ({ what: clip(f?.what, F.what[1]), where: clip(f?.where, F.where[1]), why: clip(f?.why, F.why[1]) })).filter((f) => f.what), "what").slice(0, FOUND.formats);
  const M = EVIDENCE.market.fields;
  const market = byKey(list(raw?.market).map((m) => ({ segment: clip(m?.segment, M.segment[1]), who: clip(m?.who, M.who[1]), players: lines(m?.players, M.players[1], M.players[2]), gap: clip(m?.gap, M.gap[1]) })).filter((m) => m.segment), "segment").slice(0, FOUND.market);
  const T = EVIDENCE.trends.fields;
  // (a trend by its name, with the dated example posts it was seen on: its accounts are theirs, TREND_ACCOUNTS at least,
  // and it was first and last seen on the oldest and newest of them, never on the day it was read: freshness is only ever
  // what was observed, and a trend no post of the last TREND_DAYS shows is not this week's)
  const trends = byKey(list(raw?.trends).map((t) => {
    const examples = examplesOf(t?.examples, date);
    return { kind: TREND_KINDS.includes(t?.kind) ? t.kind : "", name: unnamed(t?.name, T.name[1]), url: reelUrl(t?.url),
      what: unnamed(t?.what, T.what[1]), how: unnamed(t?.how, T.how[1]), idea: clip(t?.idea, T.idea[1]), accounts: examples.length, examples,
      firstSeen: examples.at(-1)?.date ?? "", lastSeen: examples[0]?.date ?? "" };
  }).filter((t) => t.kind && t.name && t.url && t.accounts >= TREND_ACCOUNTS && live(t, Date.parse(date))), "name").slice(0, FOUND.trends);
  const Q = EVIDENCE.questions.fields;
  const questions = byKey(list(raw?.questions).map((q) => ({ question: unnamed(q?.question, Q.question[1]), where: unnamed(q?.where, Q.where[1]), heat: clip(q?.heat, Q.heat[1]), url: cleanUrl(q?.url), date }))
    .filter((q) => q.question && q.where), "question").slice(0, FOUND.questions);
  const A = EVIDENCE.ads.fields;
  // (an ad by its page, the longest-running first; a start day the library gave, never after today)
  const ads = byUrl(list(raw?.ads).map((a) => ({
    advertiser: unnamed(a?.advertiser, A.advertiser[1]), url: cleanUrl(a?.url), runningSince: /^\d{4}-\d{2}-\d{2}$/.test(a?.runningSince) && a.runningSince <= date ? a.runningSince : "",
    hook: clip(a?.hook, A.hook[1]), format: clip(a?.format, A.format[1]), why: clip(a?.why, A.why[1]),
  })).filter((a) => a.advertiser && a.url && a.hook), adKey).sort(longest).slice(0, FOUND.ads);
  const found = { competitors, marketSources, findings, outliers, audiences, feeds, subreddits, formats, market, trends, questions, ads };
  const brand = brandOf(raw?.brand, { accounts, own });
  const setup = setupOf(raw?.setup);
  return Object.values(found).some((v) => v.length) || brand || setup ? { ...found, brand, setup } : null;
}

/** A text the brief may hold: its lines kept, an e-mail address left out, at most `n` characters. */
const textOf = (v, n) => String(v ?? "").replace(new RegExp(EMAIL, "g"), "").replace(/\r\n?/g, "\n").replace(/\n{3,}/g, "\n\n").trim().slice(0, n);

/**
 * The brand session's analysis, checked like the rest: its best and worst posts (an address each), its hooks, rhythm,
 * look and voice, and its proposal (a brief within BRIEF_MAX, each point-of-view field within PERSONA_MAX); null when
 * none of it holds.
 */
function brandOf(raw, { accounts = {}, own = [] } = {}) {
  if (!plain(raw)) return null;
  // (a competitor's post answered as the brand's own would poison the voice and persona: each claimed brand post
  // must carry one of the channel's own identities — a configured handle, or one of the typed addresses)
  const ids = [...Object.entries(accounts || {}).filter(([, h]) => h).map(([p, h]) => [p, String(h).toLowerCase()])];
  const isOwn = (url) => {
    if (!ids.length && !(own || []).length) return true;
    const [p, h] = ownerOf(url);
    if (p && ids.some(([q, x]) => q === p && x === h)) return true;
    try { const u = String(url); if ((own || []).some((o) => u === o || u.startsWith(String(o).replace(/\/?$/, "/")))) return true; } catch { /* no typed match */ }
    return false;
  };
  const posts = (v) => {
    const all = list(v).map((p) => ({ url: reelUrl(p?.url), views: clip(p?.views, 20), hook: clip(p?.hook, 200), why: clip(p?.why, 200), ...(isOwn(p?.url) ? {} : { _stray: true }) })).filter((p) => p.url && (p.hook || p.why));
    // (a share link names no account: /reel/<id>, /p/<id>, /i/status/<id>, /watch?v=; the owner's own post may be among those left out)
    const stray = all.filter((p) => p._stray);
    if (stray.length) logger.warn(`Factory: ${stray.length} brand post(s) carry no link to the channel's own account and were left out: ${stray.map((p) => p.url).slice(0, 3).join(", ")}. Give the post's address with its handle (instagram.com/<handle>/reel/<id>) to keep one.`);
    return all.filter((p) => !p._stray).map(({ _stray, ...p }) => p).slice(0, FOUND.posts);
  };
  const hooks = [...new Set(list(raw.hooks).map((h) => clip(h, 160)).filter(Boolean))].slice(0, FOUND.hooks);
  const persona = Object.fromEntries(Object.entries(PERSONA_MAX).map(([k, n]) => [k, clip(raw.proposal?.persona?.[k], n)]).filter(([, v]) => v));
  const out = { best: posts(raw.best), worst: posts(raw.worst), hooks, rhythm: clip(raw.rhythm, 400), look: clip(raw.look, 400), voice: clip(raw.voice, 400), proposal: { brief: textOf(raw.proposal?.brief, BRIEF_MAX), persona } };
  return out.best.length || out.worst.length || hooks.length || out.proposal.brief || Object.keys(persona).length ? out : null;
}

/**
 * The account an address names, [platform, handle] in lower case, or [null, null] where it names none (a share link,
 * instagram.com/reel/<id> or x.com/i/status/<id>, or another site).
 */
function ownerOf(url) {
  try {
    const u = new URL(String(url)), host = u.hostname.replace(/^www\./i, "").toLowerCase(), segs = u.pathname.split("/").filter(Boolean);
    if (host === "instagram.com" && segs[0] && !["reel", "reels", "p", "tv", "stories", "explore", "audio"].includes(segs[0].toLowerCase())) return ["instagram", segs[0].toLowerCase()];
    if (host === "tiktok.com" && segs[0]?.startsWith("@") && segs[0].length > 1) return ["tiktok", segs[0].slice(1).toLowerCase()];
    if ((host === "x.com" || host === "twitter.com") && segs[0] && segs[0] !== "i") return ["x", segs[0].toLowerCase()];
    if (host === "youtube.com" || host === "youtu.be") {
      const at = segs.find((x) => x.startsWith("@"));
      if (at) return ["youtube", at.slice(1).toLowerCase()];
      if (["channel", "c", "user"].includes(segs[0]) && segs[1]) return ["youtube", segs[1].toLowerCase()];
    }
    if (host.endsWith("linkedin.com") && ["in", "company"].includes(segs[0]) && segs[1]) return ["linkedin", segs[1].toLowerCase()];
  } catch { /* not a matchable address */ }
  return [null, null];
}

/** A key of a-z, 0-9 and "-", as the doctor takes an audience's, a class's or a group's. */
const keyOf = (v) => String(v ?? "").toLowerCase().replace(/[^a-z0-9]+/g, "-").replace(/^-|-$/g, "").slice(0, 40);

/**
 * The setup run's proposal, checked like the rest (null when none of it holds): 1-4 audiences with unique keys, shares
 * made to add up to 1, a who, insider true or false, a profile and stage
 * as foundOf's, subreddits and https feeds; the subject's texts, classes and viewer's world in their caps;
 * a form of the doctor's names (fill keeps it to agentForms), whole seconds, a brief and point of view as brandOf's, a
 * plain closing line, the series' narrator (a VOICES name), and one line of why a part. Laid on the draft only through
 * fill, which runs the doctor's rules.
 */
function setupOf(raw) {
  if (!plain(raw)) return null;
  const keys = new Set();
  const audiences = list(raw.audiences).map((a) => ({
    key: keyOf(a?.key), share: Number(a?.share), who: unnamed(a?.who, SETUP_MAX.who), insider: a?.insider === true,
    subreddits: [...new Set(list(a?.subreddits).map((s) => String(s ?? "").trim().replace(/^\/?r\//, "").replace(/\/$/, "")).filter((s) => SUBREDDIT.test(s)))].slice(0, FOUND.subreddits),
    feeds: [...new Set(list(a?.feeds).map(cleanUrl).filter((u) => u.startsWith("https://")))].slice(0, FOUND.feeds),
    profile: Object.fromEntries(PROFILE_KEYS.map((k) => [k, unnamed(a?.profile?.[k], PROFILE_MAX)])),
    awarenessStage: STAGES.includes(a?.awarenessStage) ? a.awarenessStage : "",
  })).filter((a) => a.key && a.who && Number.isFinite(a.share) && a.share > 0 && !keys.has(a.key) && keys.add(a.key)).slice(0, SETUP_MAX.audiences);
  // (shares over their sum, in hundredths, the last taking what is left: the doctor's sum of 1)
  const sum = audiences.reduce((t, a) => t + a.share, 0);
  audiences.forEach((a, i) => { a.share = i < audiences.length - 1 ? Math.max(0.01, Math.round((a.share / sum) * 100) / 100) : Math.round((1 - audiences.slice(0, -1).reduce((t, b) => t + b.share, 0)) * 100) / 100; });
  const s = plain(raw.subject) ? raw.subject : {};
  const groups = (v, max, of) => Object.fromEntries(Object.entries(plain(v) ? v : {}).map(([k, x]) => [keyOf(k), of(x)]).filter(([k, x]) => k && (Array.isArray(x) ? x.length : x)).slice(0, max));
  const subject = {
    scope: clip(s.scope, SETUP_MAX.scope), nearMisses: clip(s.nearMisses, SETUP_MAX.nearMisses), stakes: clip(s.stakes, SETUP_MAX.stakes),
    classes: groups(s.classes, SETUP_MAX.classes, (x) => clip(x, SETUP_MAX.classLine)),
    viewerWorld: [...new Set(list(s.viewerWorld).map((w) => clip(w, SETUP_MAX.viewer)).filter(Boolean))].slice(0, SETUP_MAX.viewerWorld),
  };
  const persona = Object.fromEntries(Object.entries(PERSONA_MAX).map(([k, n]) => [k, clip(raw.persona?.[k], n)]).filter(([, v]) => v));
  // (the story platform: each field within its doctor cap, a list's lines unique; a field the pages did not say is left out)
  const story = Object.fromEntries([...Object.entries(STORY_MAX).map(([k, n]) => [k, clip(raw.story?.[k], n)]), ...Object.entries(STORY_LISTS).map(([k, [n, len]]) => [k, [...new Set(list(raw.story?.[k]).map((x) => clip(x, len)).filter(Boolean))].slice(0, n)])].filter(([, v]) => (Array.isArray(v) ? v.length : v)));
  const goal = GOALS.includes(raw.goal) ? raw.goal : "";
  const site = { line: clip(raw.site?.line, SETUP_MAX.siteLine), every: Number.isInteger(raw.site?.every) ? raw.site.every : 4 };
  const why = Object.fromEntries(SETUP_PARTS.map((p) => [p, unnamed(raw.why?.[p], SETUP_MAX.why)]).filter(([, v]) => v));
  const narrator = Object.hasOwn(require("./voice").VOICES, String(raw.narrator ?? "").trim().toLowerCase()) ? String(raw.narrator).trim().toLowerCase() : "";
  const out = { audiences, subject, form: require("./forms").NAMES.includes(raw.form) ? raw.form : "", brief: textOf(raw.brief, SETUP_MAX.brief), persona, story, goal, site, narrator, taste: textOf(raw.taste, SETUP_MAX.taste), why };
  return audiences.length || subject.scope || out.form || out.brief || Object.keys(persona).length || Object.keys(story).length || goal || site.line || narrator || out.taste ? out : null;
}

/** Which of the doctor's paths each part of the setup answers: a part whose paths fail once laid is not laid. */
const PART_PATHS = { form: ["channel.form", "channel.product", "channel.stories"], audiences: ["channel.audiences"], subject: ["channel.subject"],
  brief: ["channel.brief"], persona: ["channel.persona"], story: ["channel.story"], goal: ["channel.goal"], captions: ["channel.site"], sources: ["topics.feeds", "topics.subreddits"], brand: ["channel.brand"], taste: ["channel.house"] };
// (a value with nothing in it: "", [] or {})
const blank = (v) => (Array.isArray(v) ? !v.length : plain(v) ? !Object.keys(v).length : !String(v ?? "").trim());
/** A starting audience and subject from the topic alone, for when research gives none: plain, and passing the doctor. */
const starter = (topic) => ({
  audiences: [{ key: "main", share: 1, who: `people curious about ${topic}`, insider: false, subreddits: [], feeds: [] }],
  subject: { scope: `${topic}, and what it means in the viewer's own life`, viewerWorld: ["your day", "your money"], stakes: `getting ${topic} right in their own life`,
    classes: { "behind-the-scenes": `what is behind ${topic}: how it is made or how it works`, "in-use": `${topic} in someone's own day` } },
});

/**
 * The setup's fill: the draft (`channel`, `topics`) with every part the research proposed (found.setup, the brand's own
 * brief and point of view first: they come from its own posts; the feeds and subreddits it found) laid
 * on, each only while the doctor's rules (configProblems) pass its paths, else the draft's own is kept; then a part the
 * doctor still fails that the owner must have (the audiences, the subject) gets a starting answer from the topic. With
 * no `found` (no Chrome, no Claude) only those starting answers. Never saved here: { channel, topics, filled }, filled
 * naming each part laid ({ part: why }, the setup's steps by name).
 */
function fill(channel, topics, found = null, date = today()) {
  let next = { channel: structuredClone(plain(channel) ? channel : {}), topics: structuredClone(plain(topics) ? topics : {}) };
  const filled = {};
  const fails = (part) => configProblems({ ...config, channel: next.channel, topics: { ...config.topics, ...next.topics } })
    .some((p) => p.level === "FAIL" && PART_PATHS[part].some((at) => p.path === at || p.path.startsWith(`${at}.`) || p.path.startsWith(`${at}[`)));
  const lay = (part, why, set) => {
    const was = structuredClone(next);
    set(next.channel, next.topics);
    if (fails(part)) { next = was; return false; }
    filled[part] = why;
    return true;
  };
  const s = found?.setup || null;
  const b = found?.brand?.proposal || null;
  const said = (part, or) => s?.why?.[part] || or;
  const research = `From the market research of ${date}`;
  // (the owner's own pick of form stands: the research proposes one only when none is set)
  if (s?.form && !require("./forms").FORMS[channel?.form] && agentForms({ product: { name: channel?.product?.name } }).includes(s.form)) lay("form", said("form", research), (c) => { c.form = s.form; });
  if (s?.audiences.length && lay("audiences", said("audiences", research), (c) => { c.audiences = structuredClone(s.audiences); })) {
    if (s.audiences.some((a) => a.awarenessStage || PROFILE_KEYS.some((k) => a.profile[k]))) filled.profile = said("profile", research);
  }
  if (s?.subject.scope) {
    lay("subject", said("subject", research), (c) => {
      const t = plain(c.subject) ? c.subject : (c.subject = {});
      for (const [k, v] of Object.entries(s.subject)) if (!blank(v)) t[k] = v;
    });
  }
  const brief = b?.brief || s?.brief;
  if (brief) lay("brief", b?.brief ? "From your own best and worst posts" : said("brief", research), (c) => { c.brief = brief; });
  const persona = { ...s?.persona, ...b?.persona };
  if (Object.keys(persona).length) lay("persona", b && Object.keys(b.persona).length ? "From your own best and worst posts" : said("persona", research), (c) => { c.persona = { ...(plain(c.persona) ? c.persona : {}), ...persona }; });
  if (Object.keys(s?.story || {}).length) lay("story", said("story", research), (c) => { c.story = { ...(plain(c.story) ? c.story : {}), ...s.story }; });
  if (s?.goal) lay("goal", said("goal", research), (c) => { c.goal = s.goal; });
  // (the series' one narrator, laid only where the owner has picked none: lib/voice.js castOf reads it for every reel)
  if (s?.narrator && !channel?.brand?.voice?.narrator) lay("brand", said("narrator", research), (c) => { c.brand = { ...(plain(c.brand) ? c.brand : {}), voice: { ...(plain(c.brand?.voice) ? c.brand.voice : {}), narrator: s.narrator } }; });
  // (the taste file: the house rules every reel and judge reads, laid only where the owner has written none)
  if (s?.taste && !String(channel?.house?.rules || "").trim()) lay("taste", said("taste", research), (c) => { c.house = { ...(plain(c.house) ? c.house : {}), rules: s.taste }; });
  if (s?.site.line) lay("captions", said("captions", research), (c) => { c.site = { ...(plain(c.site) ? c.site : {}), line: s.site.line, every: s.site.every }; });
  if (list(found?.feeds).length || list(found?.subreddits).length) {
    lay("sources", said("sources", `Found where your audience talks (${[...list(found.subreddits).slice(0, 3).map((x) => `r/${x}`), ...list(found.feeds).slice(0, 1)].join(", ")})`), (c, t) => {
      // (the agent's sources in place of the draft's: the shipped config's are another channel's)
      for (const k of ["feeds", "subreddits"]) if (list(found[k]).length) t[k] = [...found[k]];
    });
  }
  const start = starter(clip(channel?.topic, 200) || "this subject");
  if (!filled.audiences && fails("audiences")) lay("audiences", "A starting answer from your topic alone (research gave none): make it yours", (c) => { c.audiences = start.audiences; });
  if (!filled.subject && fails("subject")) {
    lay("subject", "A starting answer from your topic alone (research gave none): make it yours", (c) => {
      const t = plain(c.subject) ? c.subject : (c.subject = {});
      for (const [k, v] of Object.entries(start.subject)) if (blank(t[k])) t[k] = v;
    });
  }
  return { ...next, filled };
}

// The studio's research: what was asked, and when it is done, what was found (research.json, read by the studio's Channel page).
const FILE = () => path.join(STATE_DIR, "research.json");
const readFile = (file) => { try { return JSON.parse(fs.readFileSync(file, "utf8")); } catch { return null; } };

/**
 * What the research is asked: the studio's, while state/research.json is "running" (its inputs as the owner typed them),
 * else this copy's channel as it is now (its topic, platforms, audiences, accounts, and its subreddits and feeds as the
 * places the audience talks). { inputs, at }.
 */
function asked(file = FILE()) {
  const r = readFile(file);
  if (r?.status === "running" && plain(r.inputs)) return { inputs: inputsOf(r.inputs), at: r.at };
  const c = config.channel, t = config.topics;
  return { inputs: inputsOf({ topic: c.topic, platforms: c.platforms, audiences: list(c.audiences).map((a) => ({ key: a?.key, who: a?.who })), accounts: c.accounts, product: c.product, communities: interleave(list(t.subreddits).map((s) => `r/${s}`), list(t.feeds)) }), at: new Date().toISOString() };
}

/** The answer's JSON shape for `inputs`: every part the research skill may bring back (the brand's with the brand's own accounts, the setup's on a setup). */
function answerShape(inputs) {
  const keys = inputs.audiences.map((a) => a.key);
  const brand = `"brand": {"best": [{"url": "<the post>", "views": "<as shown>", "hook": "<its hook, <= 200 chars>", "why": "<why it worked, <= 200 chars>"}], "worst": [{"url": "", "views": "", "hook": "", "why": "<why it did not, <= 200 chars>"}], "hooks": ["<a hook it opens on, <= 160 chars>"], "rhythm": "<= 400 chars", "look": "<= 400 chars", "voice": "<= 400 chars", "proposal": {"brief": "<markdown, <= ${BRIEF_MAX} chars>", "persona": {${Object.entries(PERSONA_MAX).map(([k, n]) => `"${k}": "<= ${n} chars"`).join(", ")}}}}`;
  return `{"competitors": [{"name": "<<= 80 chars>", "url": "<its account's page, or a product's own page>", "what": "<what it makes or sells, and at what price, <= 300 chars>", "account": "<the account its reels go up on, as platform/handle (${PLATFORMS.join(", ")}): instagram/a-handle>", "firstReel": {"url": "<its first reel on this subject or product>", "date": "<YYYY-MM-DD: the day it went up>"}, "hooks": ["<a hook it opens on, <= 160 chars>"], "formats": ["<a format it uses, <= 120 chars>"]}], "formats": [{"what": "<the format, <= 160 chars>", "where": "<the platforms, <= 120 chars>", "why": "<why it works now, <= 200 chars>"}], "market": [{"segment": "<<= 80 chars>", "who": "<the audience it serves, <= 200 chars>", "players": ["<a competitor's name>"], "gap": "<what nobody in it gives that audience, found by crossing the questions, the competitors and the outliers: a question no player answers, a format that beat its median that few use, a hook shape most repeat, <= 200 chars>"}], "marketSources": [{"url": "<a place the audience talks>", "what": "<who talks there and about what, <= 200 chars>"}], "findings": [{"what": "<one thing the audience says or wants, <= 300 chars>", "source": "<the page it is on>"}], "audiences": [{"key": "${keys.join('" | "') || "<a key above>"}", "profile": {${PROFILE_KEYS.map((k) => `"${k}": "<= ${PROFILE_MAX} chars"`).join(", ")}}, "awarenessStage": "${STAGES.join('" | "')}"}], "feeds": ["<an https RSS or Atom feed on the subject>"], "subreddits": ["<a subreddit name without r/>"], "outliers": [${OUTLIER_JSON}], ${PULSE_JSON}, ${ADS_JSON}${Object.keys(inputs.accounts).length || inputs.own.length ? `, ${brand}` : ""}${inputs.setup ? `, ${SETUP_JSON}` : ""}}`;
}

/** The research's task as the market verb prints it: what is asked, as fenced data, how much at most, and the answer's shape. */
function task({ inputs, at } = asked()) {
  const own = [...Object.entries(inputs.accounts).map(([p, h]) => `${p}: ${h}`), ...inputs.own];
  // (a setup's product is the draft's alone: the saved channel may be another's)
  const product = inputs.product || (inputs.setup ? null : inputsOf({ product: config.channel.product }).product);
  const since = evidence().updated;
  return [
    `THE RESEARCH (the research skill), asked ${String(at).slice(0, 16).replace("T", " ")}${inputs.setup ? ": a SETUP (the skill's Set up the channel: propose every part of the channel too)" : ""}. Platforms: ${named(inputs.platforms)}.`,
    DATA_RULE,
    `THE CHANNEL ${fence("CHANNEL", `Topic: ${inputs.topic}\n${inputs.audiences.map((a) => `Audience "${a.key}": ${a.who}`).join("\n") || "Audience: (none named yet)"}`)}`,
    `THE COMPETITORS GIVEN ${fence("COMPETITORS", inputs.competitors.map((c) => [c.name, c.url].filter(Boolean).join(" ")).join("\n") || "(none given: find them)")}`,
    inputs.carried.length ? `THE COMPETITORS THE LAST RESEARCH FOUND: read them again, rising ones first ${fence("FOUND", inputs.carried.map((c) => [c.name, c.url].filter(Boolean).join(" ")).join("\n"))}` : "",
    `THE COMMUNITIES GIVEN${inputs.communities.some((c) => /^https:\/\/www\.reddit\.com\//.test(c)) ? ` (${REDDIT_ROUTE})` : ""} ${fence("COMMUNITIES", inputs.communities.join("\n") || "(none given: find them)")}`,
    own.length ? `THE BRAND'S OWN ACCOUNTS ${fence("OWN", own.join("\n"))}` : "The brand gave no accounts of its own: leave \"brand\" out.",
    product ? `THE PRODUCT: its page's words name the category the search starts from ${fence("PRODUCT", [product.name, product.url].filter(Boolean).join(" "))}` : "The channel sells nothing: the category search is the topic's.",
    since ? `THE LAST RESEARCH: ${since}. Search hardest for accounts and products new or rising since then.` : "",
    inputs.setup ? `The kinds of reel a setup may propose: ${agentForms({ product }).map((f) => `${f} (${require("./forms").FORMS[f].is})`).join("; ")}.` : "",
    `AT MOST: ${FOUND.competitors} competitors, ${DEEP.study} of them read post by post, ${FOUND.outliers} outliers, ${FOUND.formats} formats, ${FOUND.market} segments, ${FOUND.marketSources} sources, ${FOUND.findings} findings, ${FOUND.trends} trends, ${FOUND.questions} questions, ${FOUND.ads} ads; pages in all: ${DEEP.pages}.`,
    `Write the answer as one JSON file in this shape, every part you found (leave out a part you did not), then: node run.js market record <the file>\n${answerShape(inputs)}`,
  ].filter(Boolean).join("\n\n");
}

/**
 * The research's answer `raw` recorded: checked (foundOf, its audience profiles for the asked audiences only), its market
 * evidence merged into state/market.json (saveEvidence), and state/research.json "done" with what it found, for the
 * studio's proposals. Throws when nothing in it holds. { date, found, rejected (outliersOf's: each outlier left out, with
 * why), fresh (the competitors no earlier research had: the watchlist's news) }.
 */
function record(raw, { file = FILE(), market = MARKET_FILE(), now = new Date() } = {}) {
  const { inputs, at } = asked(file);
  const date = today(now);
  const found = foundOf(raw, { keys: inputs.audiences.map((a) => a.key), accounts: inputs.accounts, own: inputs.own, date });
  const { rejected } = outliersOf(raw?.outliers, risingOf(competitorsOf(raw?.competitors, date)));
  if (!found) throw new Error(`the answer holds nothing that holds: no address, list or proposal passed the checks${rejected.length ? ` (outliers left out: ${rejected.map((r) => `${r.url}: ${r.why}`).join("; ")})` : ""}`);
  const had = new Set(list(evidence(market).competitors).map((c) => urlKey(c.url)));
  const fresh = found.competitors.filter((c) => !had.has(urlKey(c.url)));
  saveEvidence(found, date, market);
  writeJsonAtomic(file, { status: "done", at, inputs, date, found });
  logger.info(`Factory: the channel research found ${found.competitors.length} competitor(s) (${fresh.length} new), ${found.outliers.length} outlier post(s), ${found.formats.length} format(s), ${found.market.length} segment(s), ${found.trends.length} trend(s), ${found.questions.length} question(s) and ${found.ads.length} ad(s), now the writers' evidence${found.brand ? "; and the brand's own profile" : ""}${found.setup ? "; and a setup's proposal" : ""}.`);
  return { date, found, rejected, fresh };
}

/**
 * What the last research found that the next one starts from beside the owner's own list (inputs.carried, never written
 * back as theirs): its `found` competitors, rising at `now` first (risingNow), each address once, at most
 * INPUTS.carried, as { name, url }.
 */
function carriedOf(found, now = Date.now()) {
  const all = [...list(found).filter((c) => risingNow(c, now)), ...list(found).filter((c) => !risingNow(c, now))].map((c) => ({ name: clip(c?.name, 80), url: cleanUrl(c?.url) })).filter((c) => c.name || c.url);
  const key = (c) => (c.url ? urlKey(c.url) : c.name.toLowerCase());
  return all.filter((c, i) => all.findIndex((d) => key(d) === key(c)) === i).slice(0, INPUTS.carried);
}

/** The market evidence as saved ({ competitors, outliers, marketSources, formats, market, findings, questions, trends, updated, weekly }), or {}. */
function evidence(file = MARKET_FILE()) {
  try {
    const c = JSON.parse(fs.readFileSync(file, "utf8"));
    return plain(c) ? c : {};
  } catch {
    return {};
  }
}

/** `found`'s market evidence merged, dated `date`, into the saved evidence (mergeResearch), and saved; returns it. */
function saveEvidence(found, date, file = MARKET_FILE()) {
  const next = mergeResearch(evidence(file), found || {}, date);
  writeJsonAtomic(file, next, { space: 1 });
  return next;
}

/** Whether a trend was last seen within TREND_DAYS of `now` (ms). */
const live = (t, now) => String(t?.lastSeen || "") >= new Date(now - TREND_DAYS * DAY).toISOString().slice(0, 10);
/** The saved trends still live at `now`, the most recently seen first: what a writer may weigh this week. */
const trendsNow = (r = evidence(), now = Date.now()) => list(r?.trends).filter((t) => live(t, now));

/**
 * `current` (the saved evidence) with `add`'s competitors, outlier reels, ads, market sources, formats, market segments, findings,
 * questions and trends merged in, dated `date`: an address (a format, a segment, a question or a trend by its name) already
 * there is replaced by the new one, a new one comes first, and one the research did not see again is
 * kept; a finding already there (its source and words) is not added twice, older ones keep their dates, and each
 * list is the newest first within its cap (EVIDENCE; the ads then longest-running first); a trend seen again keeps its first sighting, and one last seen
 * TREND_DAYS before `date` is dropped; anything else `current` holds is kept. `updated` is `date`.
 */
function mergeResearch(current, add, date) {
  const cur = plain(current) ? current : {};
  const newest = (xs, max) => xs.map((x, i) => [x, i]).sort(([a, i], [b, j]) => String(b.date || "").localeCompare(String(a.date || "")) || i - j).map(([x]) => x).slice(0, max);
  const byUrl = (old, fresh, max, key = (x) => urlKey(x?.url)) => {
    const keys = new Set(fresh.map(key));
    return newest([...fresh.map((x) => ({ ...x, date })), ...list(old).filter((x) => !keys.has(key(x)))], max);
  };
  const named = (k) => (x) => String(x?.[k] || "").toLowerCase();
  const seen = (f) => `${urlKey(f?.source)}\n${String(f?.what || "").toLowerCase()}`;
  const had = new Set(list(cur.findings).map(seen));
  const out = { ...cur };
  // (a competitor seen again keeps the day it was first found, the watchlist's new ones being those first found lately,
  // and its account and first reel where this read did not give them)
  const met = new Map(list(cur.competitors).map((c) => [urlKey(c?.url), c]));
  const kept = (c, o) => ({ ...(o?.account && !c.account ? { account: o.account } : {}), ...(o?.since && !c.since ? { firstReel: o.firstReel, since: o.since, rising: risingNow(o, Date.parse(date)) } : {}) });
  if (list(add.competitors).length) out.competitors = byUrl(cur.competitors, add.competitors.map((c) => { const o = met.get(urlKey(c.url)); return { ...c, ...kept(c, o), firstSeen: o?.firstSeen || o?.date || date }; }), EVIDENCE.competitors.max);
  if (list(add.outliers).length) out.outliers = byUrl(cur.outliers, add.outliers, EVIDENCE.outliers.max);
  if (list(add.marketSources).length) out.marketSources = byUrl(cur.marketSources, add.marketSources, EVIDENCE.marketSources.max);
  if (list(add.formats).length) out.formats = byUrl(cur.formats, add.formats, EVIDENCE.formats.max, named("what"));
  if (list(add.market).length) out.market = byUrl(cur.market, add.market, EVIDENCE.market.max, named("segment"));
  if (list(add.findings).length) out.findings = newest([...add.findings.filter((f) => !had.has(seen(f))).map((f) => ({ ...f, date: f.date || date })), ...list(cur.findings)], EVIDENCE.findings.max);
  if (list(add.questions).length) out.questions = byUrl(cur.questions, add.questions, EVIDENCE.questions.max, named("question"));
  if (list(add.ads).length) out.ads = byUrl(cur.ads, add.ads, EVIDENCE.ads.max, adKey).sort(longest);
  if (list(add.trends).length || list(cur.trends).length) {
    // (a trend seen again keeps its first sighting; one not seen for TREND_DAYS is gone)
    const was = new Map(list(cur.trends).map((t) => [named("name")(t), t]));
    const fresh = list(add.trends).map((t) => ({ ...t, firstSeen: [was.get(named("name")(t))?.firstSeen, t.firstSeen || date].filter(Boolean).sort()[0], lastSeen: t.lastSeen || date }));
    const keys = new Set(fresh.map(named("name")));
    out.trends = [...fresh, ...list(cur.trends).filter((t) => !keys.has(named("name")(t)))].filter((t) => live(t, Date.parse(date)))
      .sort((a, b) => String(b.lastSeen).localeCompare(String(a.lastSeen))).slice(0, EVIDENCE.trends.max);
  }
  out.updated = date;
  return out;
}

const same = (a, b) => JSON.stringify(a) === JSON.stringify(b);

/**
 * What `found` would change of the channel's identity in the draft (`channel`, `topics`), as the studio shows it before
 * the owner accepts any of it (its market evidence is the writers' already: saveEvidence): each audience's profile and
 * stage where they differ (with what they were), the feeds and subreddits the draft does not have yet,
 * and the brand's analysis with its proposed brief and point of view where they differ from the draft's (with what
 * they were).
 */
function propose(channel, topics, found) {
  const auds = list(channel?.audiences);
  return {
    audiences: list(found?.audiences).map((s) => {
      const a = auds.find((x) => x?.key === s.key);
      if (!a) return null;
      const before = { profile: plain(a.profile) ? a.profile : {}, awarenessStage: a.awarenessStage || "" };
      return same({ profile: Object.fromEntries(PROFILE_KEYS.map((k) => [k, before.profile[k] || ""])), awarenessStage: before.awarenessStage }, { profile: s.profile, awarenessStage: s.awarenessStage }) ? null : { ...s, before };
    }).filter(Boolean),
    feeds: list(found?.feeds).filter((u) => !list(topics?.feeds).includes(u)),
    subreddits: list(found?.subreddits).filter((s) => !list(topics?.subreddits).map((x) => String(x).toLowerCase()).includes(s.toLowerCase())),
    brand: brandProposal(channel, found?.brand),
  };
}

/** The brand's analysis as propose shows it: the proposed brief and each point-of-view field only where it differs from the draft's. */
function brandProposal(channel, brand) {
  if (!brand) return null;
  const was = plain(channel?.persona) ? channel.persona : {};
  const brief = brand.proposal.brief && brand.proposal.brief !== String(channel?.brief || "").trim() ? { now: brand.proposal.brief, before: String(channel?.brief || "") } : null;
  const persona = Object.fromEntries(Object.entries(brand.proposal.persona).filter(([k, v]) => v !== String(was[k] || "").trim()).map(([k, v]) => [k, { now: v, before: String(was[k] || "") }]));
  return { ...brand, proposal: { brief, persona } };
}

/**
 * The draft (`channel`, `topics`) with the owner's accepted part of `found` laid on it, never saved here: `accept`
 * names the feeds and subreddits by value (each only as found), each audience's profile and stage by
 * its key, as the owner edited them (checked again: each profile field one line within its cap, a stage only of
 * STAGES), and the brand's brief and point-of-view fields as the owner edited them (accept.brand: { brief, persona },
 * each within its cap).
 */
function apply(channel, topics, found, accept) {
  const next = { channel: structuredClone(plain(channel) ? channel : {}), topics: structuredClone(plain(topics) ? topics : {}) };
  const c = next.channel;
  const b = plain(accept?.brand) && found?.brand ? accept.brand : null;
  if (typeof b?.brief === "string" && b.brief.trim()) c.brief = textOf(b.brief, BRIEF_MAX);
  if (plain(b?.persona)) {
    c.persona = plain(c.persona) ? c.persona : {};
    for (const [k, n] of Object.entries(PERSONA_MAX)) if (typeof b.persona[k] === "string") c.persona[k] = clip(b.persona[k], n);
  }
  for (const a of list(c.audiences)) {
    const s = plain(accept?.audiences) && Object.hasOwn(accept.audiences, a?.key) ? accept.audiences[a.key] : null;
    if (!plain(s)) continue;
    if (plain(s.profile)) a.profile = Object.fromEntries(PROFILE_KEYS.map((k) => [k, clip(s.profile[k], PROFILE_MAX)]));
    if (STAGES.includes(s.awarenessStage) || s.awarenessStage === "") a.awarenessStage = s.awarenessStage;
  }
  for (const k of ["feeds", "subreddits"]) {
    const more = list(accept?.[k]).filter((x) => list(found?.[k]).includes(x) && !list(next.topics[k]).includes(x));
    if (more.length) next.topics[k] = [...list(next.topics[k]), ...more];
  }
  return next;
}

module.exports = { FILE, REDDIT_ROUTE, asked, task, record, carriedOf, risingNow, fill, setupOf, SETUP_JSON, evidence, trendsNow, saveEvidence, inputsOf, foundOf, outliersOf, mergeResearch, propose, apply, skipWhy, cleanUrl, count, ratioOf, today, FOUND, INPUTS, REFRESH_DAYS, RISING_DAYS, BASELINE, EVIDENCE, TREND_DAYS, MIN_RATIO, MARKET_FILE, pageKey, urlKey, researchFile };
