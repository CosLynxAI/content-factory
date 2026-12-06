/**
 * The factory's ledger (factory/state/queue.json, git-ignored): what was produced, what is
 * waiting to be posted, what was posted when. It is the dedupe memory (a source is never
 * made twice) and the source of the Instagram daily cap and spacing.
 *
 * Item status:
 *   rendered -> sharing -> posted          the normal path
 *   sharing  -> unconfirmed                Share was clicked but Instagram never confirmed:
 *                                          it may be live, so it is NEVER retried automatically
 *                                          and it counts toward the cap and spacing
 *   rendered -> publish_failed             publishing failed MAX_PUBLISH_ATTEMPTS times
 *   rendered -> posted                     posted by hand (postedBy "hand": the studio's "I posted it"), from a held
 *                                          or failed one too
 *   failed                                 production failed (retried once, then left)
 *   skipped                                the editor found the story too thin to teach: never weighed again
 *   rejected                               held: never posted automatically. `heldBy` says who holds it: a
 *                                          trial, the send judge, "mix-degraded" (its mix gave up the captions
 *                                          or the narration), or "owner" (you, node run.js --hold)
 * Review a rendered item by opening its dir (reel.mp4, contact.jpg, caption.txt). Hold, release or leave a note on
 * one with node run.js --hold / --release, never by editing this file.
 *
 * state/shared.json records every Share click before it is made, and is only ever added to: a reel whose last
 * record there is a click is never posted again, whatever this file says (a stale editor buffer that brings a
 * "sharing" or "posted" reel back to "rendered" cannot post it twice).
 *
 * Every story's item names the audience it was made for (`audience`, a key of config.js channel.audiences): the
 * next runs keep the audiences' shares from it. A reel whose caption ended with the channel's site line has
 * `siteLine: true`, which spaces that line out (instagram.siteLineDue).
 */
const fs = require("fs");
const path = require("path");
const { writeJsonAtomic, retryBusy, sleepSync } = require("./util/json");
const { alive } = require("./lock");
const { logger } = require("./util/log");
// One state dir for the whole factory (config.machine.stateDir lets tests and a second checkout use their
// own ledger, lock and caches: never the live ones a running factory depends on).
const { STATE_DIR, assertTestState } = require("./util/paths");
const config = require("../config");
const FILE = path.join(STATE_DIR, "queue.json");
// (the first try at posting a reel, and config.quality.rounds.publish more)
const MAX_PUBLISH_ATTEMPTS = 1 + config.quality.rounds.publish;
// Statuses that mean "this may be on Instagram": counted for the cap, never posted again.
const LIVE = new Set(["posted", "sharing", "unconfirmed"]);

// The last ledger the factory wrote, written after it: it stands in for a ledger broken in place.
const BACKUP = `${FILE}.bak`;

// Every read-modify-write of the ledger files (this one and shared.json) runs under LOCK: node run.js --hold,
// --release may write while a cycle does, and two writes made from the same read lose one.
const LOCK = `${FILE}.lock`;
// A write holds it for milliseconds, a few seconds at worst (its read and its two renames each wait out an
// antivirus, retryBusy): one older than LOCK_STALE_MS, or whose process is gone, was left by a crash.
const LOCK_STALE_MS = 30 * 1000;
let locked = 0;

/** Moves a stale lock aside (its process gone, or older than LOCK_STALE_MS); whether it did. */
function takeStale() {
  let seen;
  let age;
  try { seen = fs.readFileSync(LOCK, "utf8"); age = Date.now() - fs.statSync(LOCK).mtimeMs; } catch { return false; }
  let pid = 0;
  try { pid = Number(JSON.parse(seen).pid) || 0; } catch { /* half-written: its age alone tells */ }
  if (!(pid && (pid === process.pid || !alive(pid))) && age <= LOCK_STALE_MS) return false;
  // (a rename succeeds for one taker only, and the file moved must be the one judged stale: another may be put back)
  const grave = `${LOCK}.${process.pid}.stale`;
  try { fs.renameSync(LOCK, grave); } catch { return false; }
  try { if (fs.readFileSync(grave, "utf8") !== seen) fs.renameSync(grave, LOCK); } catch { /* gone: nothing to put back */ }
  try { fs.rmSync(grave, { force: true }); } catch { /* held by an antivirus: a leftover beside the lock costs nothing */ }
  return true;
}

/**
 * Runs `fn` (synchronous) holding the ledger's lock, and returns what it returns: it waits for the lock (a writer
 * that holds it a moment), takes over a stale one, and always releases its own. Re-entrant: load() restores a broken
 * ledger under it, inside a writer's hold or not, and a caller that reads an entry and writes on what it read holds
 * it around both (publishNow before its Share click). Throws when the lock cannot be made at all.
 */
function withLock(fn) {
  if (locked) return fn();
  assertTestState();
  fs.mkdirSync(STATE_DIR, { recursive: true });
  const mine = JSON.stringify({ pid: process.pid, at: new Date().toISOString(), n: Math.random() });
  // (by then a held lock was taken over as stale: one still refused cannot be made)
  const until = Date.now() + 2 * LOCK_STALE_MS;
  for (;;) {
    try {
      fs.writeFileSync(LOCK, mine, { flag: "wx" });
      break;
    } catch (e) {
      // (EPERM: Windows refuses a new file in the name of one still being deleted)
      if (!["EEXIST", "EPERM", "EBUSY"].includes(e.code) || Date.now() > until) throw new Error(`the ledger's lock ${LOCK} cannot be taken (${e.code || e.message})`);
    }
    if (!takeStale()) sleepSync(20);
  }
  locked++;
  try {
    return fn();
  } finally {
    locked--;
    try { if (retryBusy(() => fs.readFileSync(LOCK, "utf8")) === mine) retryBusy(() => fs.rmSync(LOCK, { force: true })); } catch { /* taken over: not ours to remove */ }
  }
}

function parse(raw) {
  const state = JSON.parse(raw);
  if (!state || !Array.isArray(state.items)) throw new Error("no items array");
  return state;
}

const newer = (a, b) => { try { return fs.statSync(a).mtimeMs > fs.statSync(b).mtimeMs; } catch { return false; } };

/**
 * A missing ledger is empty. Anything else (a locked or corrupt file) must never read as empty:
 * that would re-make every source and bypass the posting cap. A corrupt file is kept aside and the
 * last good ledger (BACKUP) put back in its place. One written after that copy (an edit by hand, or a
 * save cut off before its copy) holds what the copy does not, a hold or a "sharing" mark, and the copy
 * would undo it: then, as with no good copy, the factory stops.
 */
function load() {
  assertTestState();
  const raw = readLedger();
  try {
    return raw === null ? { items: [] } : parse(raw);
  } catch {
    // (under the lock, read again: a writer may have saved a good ledger since this read)
    return withLock(restore);
  }
}

/** The ledger's text, null when there is none; a file another program holds is retried, then thrown. */
function readLedger() {
  try {
    return retryBusy(() => fs.readFileSync(FILE, "utf8"));
  } catch (e) {
    if (e.code === "ENOENT") return null;
    throw e;
  }
}

/** load() for a ledger that did not parse, as load() says. */
function restore() {
  const raw = readLedger();
  try {
    return raw === null ? { items: [] } : parse(raw);
  } catch (e) {
    const aside = `${FILE}.corrupt-${Date.now()}`;
    try { fs.copyFileSync(FILE, aside); } catch { /* best effort */ }
    let good = null;
    try { good = parse(fs.readFileSync(BACKUP, "utf8")); } catch { /* no good copy either */ }
    if (!good) throw new Error(`Factory ledger ${FILE} is unreadable (${e.message}); a copy is at ${aside}. Fix or remove it to continue.`);
    if (newer(FILE, BACKUP)) throw new Error(`Factory ledger ${FILE} is unreadable (${e.message}) and newer than its last good copy (${BACKUP}), which would undo what changed (an edit by hand?). Fix it, or copy ${BACKUP} over it to drop the change; a copy is at ${aside}.`);
    // (restored at once, both copies: every later read finds a good ledger, and the bad one is kept aside only once)
    save(good);
    logger.warn(`Factory ledger ${FILE} was unreadable (${e.message}); the last good one is back in its place and the bad one is at ${aside}.`);
    return good;
  }
}

function save(state) {
  assertTestState();
  writeJsonAtomic(FILE, state);
  writeJsonAtomic(BACKUP, state);
}

// Keys use "/" whatever the OS wrote into the origin, so a Windows ledger still dedupes elsewhere.
const slash = (s) => String(s || "").replace(/\\/g, "/");
const key = (origin, slug, format) => `${format}:${slash(origin)}:${slug}`;
/** The item for a key, whichever slashes the ledger or the caller wrote it with. */
const find = (items, k) => items.find((it) => slash(it.key) === slash(k));
/** The ledger entry for a source in a format, or null. */
const entryFor = (article, format) => find(load().items, key(article.origin, article.slug, format)) || null;

function has(article, format) {
  // A source that failed config.production.maxAttempts times is not retried automatically: its key stays in the ledger.
  const it = entryFor(article, format);
  return !!it && (it.status !== "failed" || (it.attempts || 1) >= config.production.maxAttempts);
}

/** Adds or replaces an item. Something that may already be on Instagram is never replaced. */
function add(item) {
  return withLock(() => {
    const state = load();
    const prev = find(state.items, item.key);
    if (prev && LIVE.has(prev.status)) throw Object.assign(new Error(`"${item.key}" is already ${prev.status} on Instagram; not replacing it.`), { code: "ALREADY_POSTED" });
    state.items = state.items.filter((it) => slash(it.key) !== slash(item.key));
    // (a failed entry with no attempts count is one attempt, as has() reads it)
    const attempts = item.status === "failed" ? (prev && prev.status === "failed" ? (prev.attempts || 1) + 1 : 1) : undefined;
    // (the brand it was made for: a studio with more than one lists the current brand's)
    state.items.push({ brand: require("./channels").currentId(), ...item, ...(attempts ? { attempts } : {}), createdAt: new Date().toISOString() });
    save(state);
    return item;
  });
}

function update(k, patch) {
  return withLock(() => {
    const state = load();
    const it = find(state.items, k);
    if (it) Object.assign(it, patch, { updatedAt: new Date().toISOString() });
    save(state);
    return it;
  });
}

/** Records a failed publish; after MAX_PUBLISH_ATTEMPTS the item stops blocking the queue. */
function publishFailed(k, error) {
  return withLock(() => {
    const state = load();
    const it = find(state.items, k);
    if (!it) return null;
    it.publishAttempts = (it.publishAttempts || 0) + 1;
    it.lastError = String(error).slice(0, 500);
    it.lastErrorAt = new Date().toISOString();
    if (it.publishAttempts >= MAX_PUBLISH_ATTEMPTS) it.status = "publish_failed";
    it.updatedAt = it.lastErrorAt;
    save(state);
    return it;
  });
}

const SHARED = path.join(STATE_DIR, "shared.json");

/** The Share records, oldest first: [] when there are none; an unreadable file throws (it must never read as none). */
function readShared() {
  let raw;
  try {
    raw = retryBusy(() => fs.readFileSync(SHARED, "utf8"));
  } catch (e) {
    if (e.code === "ENOENT") return [];
    throw e;
  }
  let shares;
  try { shares = JSON.parse(raw).shares; } catch (e) { shares = e; }
  if (!Array.isArray(shares)) throw new Error(`${SHARED} is unreadable (${shares?.message || "no shares list"}): nothing is posted until it is fixed.`);
  return shares;
}

/**
 * Adds a record to state/shared.json: a Share click on `k`, written before the click; with `unclicked`, a click the
 * publisher knows never happened (no enabled Share, a stop before one), which makes the reel postable again.
 */
function recordShare(k, { unclicked = false } = {}) {
  withLock(() => {
    const shares = readShared();
    shares.push({ key: slash(k), at: new Date().toISOString(), ...(unclicked ? { unclicked: true } : {}) });
    writeJsonAtomic(SHARED, { shares });
  });
}

/** The keys whose last record in state/shared.json is a Share click: never posted again. */
function sharedKeys() {
  const last = new Map();
  for (const s of readShared()) last.set(slash(s?.key), !s?.unclicked);
  return new Set([...last].filter(([, clicked]) => clicked).map(([k]) => k));
}

/** Whether `k`'s Share was clicked (sharedKeys). */
const wasShared = (k) => sharedKeys().has(slash(k));

/**
 * Whether nothing but the sign-off could still hold `it`: no approval asked (lib/campaign.js), or approved. A judge
 * that releases a reel ("rendered") never gives the approval: a reel still "waiting" or "sent back" is never posted.
 */
const approved = (it) => !it?.approval || it.approval === "approved";

/**
 * Next item to post: rendered, its sign-off given when one was asked (approved), with its files still on disk, its Share
 * never clicked; fewest failed attempts first, then the one whose last failure is oldest (none first: a failure that counts no attempt, a step whose element is not on
 * the page, is also how a file Instagram refuses fails), then oldest. One broken item can never hold the queue.
 */
function nextToPost() {
  const shared = sharedKeys();
  return load().items
    .filter((it) => it.status === "rendered" && approved(it))
    .filter((it) => {
      if (!shared.has(slash(it.key))) return true;
      logger.error(`Factory ledger: ${it.id || it.key} is "rendered", but its Share was clicked before (state/shared.json): it is never posted again. Look at the profile, then set it back by hand.`);
      return false;
    })
    .filter((it) => Array.isArray(it.upload) && it.upload.length && it.upload.every((f) => fs.existsSync(f)))
    .sort((a, b) => (a.publishAttempts || 0) - (b.publishAttempts || 0) || (Date.parse(a.lastErrorAt) || 0) - (Date.parse(b.lastErrorAt) || 0) || Date.parse(a.createdAt) - Date.parse(b.createdAt))[0] || null;
}

// ---- the owner's word on an entry (node run.js --hold, --release) -------------------------------

/**
 * The entry whose key is `id`, else the newest whose id is (two stories with one slug share an id: the code passes the
 * key), in `state`; a clear error when there is none.
 */
function byId(state, id) {
  const it = find(state.items, id) || state.items.findLast((x) => x.id === id);
  if (!it) throw new Error(`the ledger has no entry "${id}" (node run.js --queue lists them)`);
  return it;
}

/** One change to one entry, saved: `change(it)` throws to refuse, or edits `it` in place. Returns the entry. */
function byHand(id, change) {
  return withLock(() => {
    const state = load();
    const it = byId(state, id);
    change(it);
    it.updatedAt = new Date().toISOString();
    save(state);
    return it;
  });
}

/**
 * Holds an entry for the owner ("rejected", heldBy "owner", with `reason`): never posted until released. Something
 * that may be live is never touched (it counts toward the cap), nor a story that was never made.
 */
const hold = (id, reason = "") => byHand(id, (it) => {
  if (LIVE.has(it.status)) throw new Error(`${id} is ${it.status}: it may be on Instagram already, so it is left as it is`);
  if (["failed", "skipped"].includes(it.status)) throw new Error(`${id} was never made (${it.status}): there is nothing to hold`);
  Object.assign(it, { status: "rejected", heldBy: "owner", reason: String(reason).trim() || "held by hand" });
});

/**
 * Releases a held entry to post ("rendered"). A trial needs `force` (the owner releases a trial on purpose); an entry
 * whose files are gone or whose Share was clicked before (state/shared.json) is refused.
 */
const release = (id, { force = false } = {}) => byHand(id, (it) => {
  if (it.status !== "rejected") throw new Error(`${id} is ${it.status}, not held`);
  if (it.approval && it.approval !== "approved") throw new Error(`${id} needs its sign-off (${it.approval}): approve it in the studio`);
  if (it.heldTrial && !force) throw new Error(`${id} is a held trial: release it with --force if it should post`);
  if (!Array.isArray(it.upload) || !it.upload.length || !it.upload.every((f) => fs.existsSync(f))) throw new Error(`${id}'s files are gone (${(it.upload || []).join(", ") || "none recorded"}): there is nothing to post`);
  if (wasShared(it.key)) throw new Error(`${id}'s Share was clicked before (state/shared.json): it may be on Instagram already`);
  Object.assign(it, { status: "rendered", heldBy: null, reason: null });
});

// The reason a reel that needs its sign-off is held (lib/campaign.js): only approve() releases it.
const APPROVAL_HOLD = "waiting for its sign-off in the studio";

/**
 * The sign-off on a reel waiting for it: `ok` approves it (released to post when nothing but the approval held
 * it); else it is sent back with `note`, held for good, the note kept as its reason. Returns
 * the entry; throws when it is not waiting.
 */
function approve(id, ok, note = "") {
  const text = String(note ?? "").trim();
  const it = byHand(id, (x) => {
    if (x.approval !== "waiting") throw new Error(`${id} is not waiting for an approval`);
    if (ok) return void (x.approval = "approved");
    Object.assign(x, { approval: "sent back", status: "rejected", heldBy: "owner", reason: `sent back in the studio${text ? `: ${text}` : ""}` });
  });
  return ok && it.status === "rejected" && it.heldBy === "owner" && it.reason === APPROVAL_HOLD ? release(id) : it;
}

/**
 * The owner posted a reel by hand (the studio's "I posted it", while posting is off): posted now, as an automatic post
 * is, its Share recorded first (state/shared.json), so it counts toward the cap and the spacing, its numbers are read,
 * and it is never posted again. `permalink`: the post's address, when the owner gives it (the stats find it by it).
 * Refused for one that may be live already, one never made, and one not signed off.
 */
const postedByHand = (id, { permalink = "" } = {}) => byHand(id, (it) => {
  if (LIVE.has(it.status)) throw new Error(`${id} is ${it.status} already`);
  if (!["rendered", "rejected", "publish_failed"].includes(it.status)) throw new Error(`${id} was never made (${it.status}): there is nothing to post`);
  if (it.approval && it.approval !== "approved") throw new Error(`${id} needs its sign-off (${it.approval}): approve it in the studio first`);
  recordShare(it.key);
  Object.assign(it, { status: "posted", postedAt: new Date().toISOString(), postedBy: "hand", heldBy: null, reason: null, ...(permalink ? { permalink } : {}) });
});

/** Everything that may be live, by the time Share was clicked (or posted). */
function postedSince(ms) {
  const since = Date.now() - ms;
  return load().items.filter((it) => LIVE.has(it.status) && Date.parse(it.postedAt || it.shareClickedAt) >= since);
}

module.exports = { load, add, update, withLock, has, key, approved, nextToPost, postedSince, publishFailed, recordShare, wasShared, hold, release, postedByHand, approve, STATE_DIR, LIVE, MAX_PUBLISH_ATTEMPTS };
