/**
 * Instagram's posting rules, shared by the publisher (lib/instagramChrome.js: Claude in Chrome on the owner's own
 * Chrome) and lib/index.js publishNow: when a post may go out (canPostNow: the daily cap, the spacing and the posting
 * hours), whether the caption ends on the channel's site line (siteLineDue) and the page script that reads the caption Instagram's
 * composer will post (readComposerCaption), which the publisher's CHECK script runs in the Instagram tab.
 *
 * Nothing is shared unless the studio's posting switch is on; with it off, no browser is started and each reel waits
 * for the owner to post it by hand (the studio's Post it yourself).
 */
const path = require("path");
const config = require("../config");
const { logger } = require("./util/log");
const queue = require("./queue");

const DEBUG_DIR = path.join(queue.STATE_DIR, "ig-debug");
// The words of the composer's button that shares the post: the caption read is the one it would post.
const SEL = { share: ["Share"] };

/**
 * The caption the create flow will post, read in the page: the composer's own copy, in the React context
 * above its Share button (it is not the editor's text). null when it cannot be found. The button is the top
 * dialog's innermost visible "Share" and its button, enabled or not: the caption read is the one that Share would
 * post. Self-contained: lib/instagramChrome.js runs its source in the page.
 */
const readComposerCaption = (shareText) => {
  const top = [...document.querySelectorAll('div[role="dialog"]')].pop();
  let share = null;
  for (const el of top ? top.querySelectorAll('button, div[role="button"], a[role="link"], span, div') : []) {
    const t = (el.innerText || "").trim();
    if (t !== shareText || [...el.children].some((c) => (c.innerText || "").trim() === t)) continue;
    const r = el.getBoundingClientRect();
    if (r.width === 0 || r.height === 0) continue;
    share = el.closest('button, div[role="button"], a') || el;
    break;
  }
  const key = share && Object.keys(share).find((k) => k.startsWith("__reactFiber$"));
  for (let f = key ? share[key] : null, i = 0; f && i < 150; f = f.return, i++) {
    try {
      const v = f.memoizedProps && f.memoizedProps.value;
      if (v && typeof v === "object" && typeof v.caption === "string") return v.caption;
    } catch { /* a getter that throws: not it */ }
  }
  return null;
};

/**
 * The posting window config.instagram.postHours names ("17-23": local hours, the end hour excluded; "22-2"
 * wraps past midnight) as {start, end, label}, or null for any time. A value that is no such window means
 * any time too (never "never"), with one warning per value.
 */
const warnedHours = new Set();
function postWindow(value, warn = (m) => logger.warn(m)) {
  const s = String(value ?? "").replace(/\s+/g, "");
  if (!s) return null;
  const m = /^(\d{1,2})-(\d{1,2})$/.exec(s);
  const [start, end] = m ? [Number(m[1]), Number(m[2])] : [];
  if (m && start <= 23 && end <= 24 && start !== end) return { start, end, label: s };
  if (!warnedHours.has(s)) {
    warnedHours.add(s);
    warn(`Factory: config.instagram.postHours "${s}" is not a window of local hours like 17-23; posting at any time.`);
  }
  return null;
}

/** Whether local hour `h` is inside a posting window (its end hour excluded; a start after the end wraps past midnight). */
const inHours = (h, { start, end }) => (start < end ? h >= start && h < end : h >= start || h < end);

/**
 * Whether a post may go out now: the daily cap (config.instagram.dailyCap) and the spacing (config.instagram.minGapMinutes),
 * counted from everything that may be live, and the posting hours (config.instagram.postHours, the machine's
 * local time) when they are set. (The posting switch is not checked here: it decides dry run or real post.)
 */
function canPostNow(now = Date.now()) {
  const day = queue.postedSince(24 * 3600 * 1000);
  if (day.length >= config.instagram.dailyCap) return { ok: false, reason: `daily cap ${config.instagram.dailyCap} reached` };
  const recent = queue.postedSince(config.instagram.minGapMinutes * 60 * 1000);
  if (recent.length) return { ok: false, reason: `last post was under ${config.instagram.minGapMinutes} min ago` };
  const hours = postWindow(config.instagram.postHours);
  if (hours && !inHours(new Date(now).getHours(), hours)) return { ok: false, reason: `outside the posting hours (${hours.label})` };
  return { ok: true };
}

/**
 * Whether the next reel's caption ends with the channel's site line (config.channel.site): the line is set,
 * `every` is above 0, and none of the last every - 1 reels that went out or wait to go out carried it (the
 * waiting ones, rendered or held for the final judge's look, newest first, then the posted, sharing or unconfirmed
 * ones by their post time). The waiting ones count too, so reels made while nothing posts (a dry run, the posting
 * hours, a judge still to look) never carry it in a row. Deterministic; false when the ledger cannot be read.
 */
function siteLineDue(items = null) {
  const { line, every } = config.channel.site;
  if (!line.trim() || !(every > 0)) return false;
  let list;
  try {
    list = items || queue.load().items;
  } catch (e) {
    logger.warn(`Instagram: the ledger cannot be read, so this caption goes without the site line (${e.message}).`);
    return false;
  }
  const at = (it) => Date.parse(it.postedAt || it.shareClickedAt || it.createdAt) || 0;
  // (a reel the final judge has yet to look at is recorded held, "send-judge-pending", and is released to post)
  const waiting = list.filter((it) => it.status === "rendered" || it.heldBy === "send-judge-pending").sort((a, b) => (Date.parse(b.createdAt) || 0) - (Date.parse(a.createdAt) || 0));
  const out = list.filter((it) => queue.LIVE.has(it.status)).sort((a, b) => at(b) - at(a));
  return ![...waiting, ...out].slice(0, every - 1).some((it) => it.siteLine === true);
}

module.exports = { canPostNow, postWindow, siteLineDue, readComposerCaption, SEL, DEBUG_DIR };
