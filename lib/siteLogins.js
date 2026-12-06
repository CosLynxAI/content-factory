/**
 * The logins the factory reads through: whether the owner's own Chrome, the one the factory's skill sessions browse in, is
 * logged in to each site whose login gives the reels more, read by an agent on the onboard skill (task prints what to
 * check, record keeps its answer, sitesOf checks it: node run.js logins and logins record). No login is needed for a reel
 * to be made: logged out, every site falls back to what any visitor sees (SITES' `without`), so the doctor says each one
 * as a WARN with what a login would give (lines). The last check is kept in state/site-logins.json, so the studio's
 * Machine page shows it without a session (saved). The task carries the brand's Instagram handle only; the lines never print it.
 */
const fs = require("fs");
const path = require("path");
const { STATE_DIR } = require("./util/paths");
const { writeJsonAtomic } = require("./util/json");
const { account: handleOf } = require("./channel");
const { IG_ACCOUNTS } = require("./checkpoints");

const FILE = () => path.join(STATE_DIR, "site-logins.json");
const STATES = ["in", "out", "blocked"];
const clip = (s, n) => String(s ?? "").replace(/\s+/g, " ").trim().slice(0, n);

// Each site: where the session looks, how it tells a login, what a login gives and what the factory does without one.
const SITES = [
  { key: "instagram", name: "Instagram", open: (a) => `https://www.instagram.com/${a ? `${a}/` : ""}`,
    tell: (a) => `a login page, or "Log in" / "Sign up" in place of the sidebar, is out.${a ? ` Logged in, "own" is true only when this profile shows its own "Edit profile" button or link (another's profile shows "Follow" or "Message"). With "own" true, "accountType" says what the account is: "personal" when the profile shows no "Professional dashboard" link or button; with one, open it (read only, never a setting) and read what names the account's type: "business" when it says the account is a business account or offers "Switch to creator account", "creator" when it says creator or offers "Switch to business account"; "unknown" when nothing there says it.` : ""}`,
    gives: "reels posted for you, their numbers read, competitors' reels read in full, and its keyword and hashtag search, which finds new competitors",
    without: (posting) => `${posting ? "each reel waits on its page for you to post it" : "posting stays yours"}; competitors' reels are read as a logged-out visitor sees them, cut off by Instagram's login wall, and its search, which finds new competitors, is skipped` },
  { key: "tiktok", name: "TikTok", open: () => "https://www.tiktok.com/",
    tell: () => "a \"Log in\" button in the sidebar or header, with no profile picture, is out.",
    gives: "the research reads competitors' TikToks and its trends in full", without: () => "the research reads TikTok as a logged-out visitor, cut off by its login wall, and leans on YouTube and the web" },
  { key: "x", name: "X", open: () => "https://x.com/home",
    tell: () => "a redirect to a login or sign-up page is out; a home timeline with a compose box is in.",
    gives: "the research reads accounts and threads on X in full", without: () => "the research skips X's walled pages and reads the other platforms" },
  { key: "pinterest", name: "Pinterest", open: () => "https://www.pinterest.com/",
    tell: () => "\"Log in\" and \"Sign up\" buttons in the header are out; a home feed with a profile picture is in.",
    gives: "the research reads Pinterest's boards in full", without: () => "the research reads Pinterest as a logged-out visitor and leans on the other platforms" },
  { key: "searchConsole", name: "Google Search Console", open: () => "https://search.google.com/search-console",
    tell: () => "a Google sign-in page is out; a property list, a property's overview or an add-property page is in (it needs no property to be in).",
    gives: "the research reads your own site's search queries", without: () => "the research reads what people search from Google Trends and sites' search suggestions alone" },
];

/** An answer's sites, checked: { key: { state, own?, accountType?, detail } } for the known sites, the rest dropped. */
function sitesOf(reply) {
  const out = {};
  for (const r of Array.isArray(reply?.sites) ? reply.sites : []) {
    const site = SITES.find((s) => s.key === r?.key);
    if (!site || !STATES.includes(r?.state)) continue;
    const type = site.key === "instagram" && r.state === "in" && r.own === true && IG_ACCOUNTS.includes(r.accountType) ? r.accountType : "";
    out[site.key] = { state: r.state, ...(site.key === "instagram" ? { own: r.own === true, ...(type ? { accountType: type } : {}) } : {}), detail: clip(r.detail, 120) };
  }
  return out;
}

/** The Instagram handle a check reads (the channel's, or `raw`: the studio's draft, not yet saved), or "" for none that is a handle. */
const handleFor = (raw = handleOf("instagram")) => (/^[\w.]{1,30}$/.test(raw) ? raw : "");

/** The logins check as the logins verb prints it (the onboard skill: The logins): each site's address and how a login shows, and the answer's shape. */
function task(account = handleFor()) {
  return `THE LOGINS (the onboard skill: The logins). Each site, its key: its address, then how a login shows:
${SITES.map((s) => `- ${s.key}: ${s.open(account)}: ${s.tell(account)}`).join("\n")}

Write the answer as one JSON file, then: node run.js logins record <the file>
{"sites": [{"key": "<the key>", "state": "in | out | blocked", "own": <Instagram only: true or false>, "accountType": "<Instagram only: business | creator | personal | unknown>", "detail": "<what you saw, at most 120 characters>"}]}`;
}

/** The check's answer `raw` (the sites the agent read) saved: { at, account, sites } (sitesOf). Throws when no site holds. */
function record(raw, { file = FILE(), account = handleFor() } = {}) {
  const sites = sitesOf(raw);
  if (!Object.keys(sites).length) throw new Error(`the answer names no site the check knows (${SITES.map((x) => x.key).join(", ")}) with a state of ${STATES.join(", ")}`);
  const result = { at: new Date().toISOString(), account: !!account, sites };
  writeJsonAtomic(file, result);
  return result;
}

/** The last check as saved, or null. */
function saved(file = FILE()) {
  try { return JSON.parse(fs.readFileSync(file, "utf8")); } catch { return null; }
}

/** A check as the doctor's lines, one a site: PASS logged in; WARN logged out, with what the factory does instead and what a login gives. `posting`: the studio's switch. */
function lines(result, { posting = false, when = "" } = {}) {
  const fix = (s) => `log in to ${s.name} in your normal Chrome (the one with the Claude extension) for better results: ${s.gives}`;
  return SITES.map((s) => {
    const r = result?.sites?.[s.key];
    const name = `${s.name} login`;
    const at = when ? ` (checked ${when})` : "";
    if (!r) return { level: "WARN", name, detail: `not read by the check${at}: the factory reads it as a logged-out visitor would`, fix: fix(s) };
    if (r.state === "blocked") return { level: "WARN", name, detail: `a captcha or checkpoint stopped the check${at}: ${s.without(posting)}`, fix: `open ${s.name} in your normal Chrome and clear it` };
    if (r.state === "out") return { level: "WARN", name, detail: `logged out${at}: ${s.without(posting)}`, fix: fix(s) };
    if (s.key === "instagram" && result.account && !r.own) return { level: "WARN", name, detail: `logged in, but not as the brand account${at}: ${s.without(posting)}`, fix: "log in as the brand account in your normal Chrome, or fix the handle on the studio's Channel page" };
    return { level: "PASS", name, detail: `logged in${at}${s.key === "instagram" && !result.account ? "; set the brand's handle on the Channel page to check it is the brand account" : ""}`, fix: "" };
  });
}

/**
 * The brand's Instagram account type: "business", "creator" or "personal" as the owner gave it (setup, the studio's
 * Machine page), else as the last login check read it, else "" (not known: a reel is made as for a creator account).
 */
function accountType({ said = require("./checkpoints").settings().igAccount, last = saved } = {}) {
  return said || last()?.sites?.instagram?.accountType || "";
}

// What a business account loses, and how to switch: said once in setup and once on the studio's Machine page.
const BUSINESS_NOTE = "Your Instagram is a business account: Meta lets a business account use only its own commercial music library, and may mute other music, so your reels carry no trending track (they get licensed music instead) and lose the reach trending audio brings. A creator account keeps trending audio and the professional tools: on Instagram, Settings, then Account type and tools, then Switch to creator account (from a personal account: Switch to professional account, then Creator).";

module.exports = { SITES, handleFor, task, record, saved, lines, sitesOf, accountType, BUSINESS_NOTE };
