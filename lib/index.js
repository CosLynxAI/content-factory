/**
 * The factory's upkeep and its posting: the finished jobs' upkeep (pruneState), a stop, and the Instagram post of a reel
 * that waits (publishNow, through Claude in Chrome on the owner's own Chrome). A film is made by its director session
 * (lib/make.js, lib/directorSession.js).
 *
 * The host pipeline (FACTORY_ENABLED=true in the parent repo) calls runCycle() inside try/catch: nothing here is fatal
 * to it. Setup and operation: README.md
 */
const fs = require("fs");
const os = require("os");
const path = require("path");
const config = require("../config");
const { logger } = require("./util/log");
const cleanup = require("./cleanup");
const queue = require("./queue");
const opus = require("./opus");
const { withFactoryLock } = require("./lock");
const { retryBusy } = require("./util/json");
const { canPostNow } = require("./instagram");
const { ChromePublisher } = require("./instagramChrome");
const filmEngine = require("./filmEngine");
const disk = require("./util/disk");
const events = require("./events");
const checkpoints = require("./checkpoints");

const JOBS = path.join(queue.STATE_DIR, "jobs");
const DAY = 24 * 3600 * 1000;

/**
 * The host pipeline's pass, at the end of its run: the next reel that waits is posted when posting is on in the studio
 * (publishDue), and with it off nothing is. Films are made from a brief only (node run.js --make, the studio's New reel),
 * so the pass makes none. `extraSources`, the host's stories, are not read.
 */
async function runCycle() {
  if (!checkpoints.settings().post) return [];
  const res = await publishDue({ dryRun: false });
  return res?.shared ? [res] : [];
}

/** A posted piece lives on Instagram: its job keeps the record (storyboard, caption, timings, cover), not the media; its film goes to state/posted/. */
function lighten(item) {
  cleanup.keepPosted(item.dir, path.join(queue.STATE_DIR, "posted"));
  // (the next film learns from this one's critique: keep it and a copy of the latest film verdict (its form, its scores),
  // bound to the posted reel's bytes, before the job folder is lightened)
  try {
    const v = require("./filmJudge").latest(path.join(item.dir, "out", "c4"));
    if (v) {
      let reel = null;
      try { reel = require("./util/hash").fileHash(path.join(queue.STATE_DIR, "posted", `${path.basename(item.dir)}.mp4`)) || require("./util/hash").fileHash(path.join(item.dir, "reel.mp4")); } catch { /* the verdict stands without bytes */ }
      fs.writeFileSync(path.join(item.dir, "c4.json"), JSON.stringify({ ...v, reel }));
    }
  } catch { /* the critique keeps what it can */ }
  // (the workspace is the only re-render path: keep its project before the folder is lightened away)
  try { require("./project").save(item.dir, require("./agentWorkspace").workspaceOf(item.dir)); } catch { /* the post stands either way */ }
  try {
    const freed = cleanup.lightenJob(item.dir, { root: JOBS });
    if (freed > 1e6) logger.info(`Factory: ${item.id} is posted; freed ${Math.round(freed / 1e6)} MB of its job folder.`);
  } catch (e) { logger.warn(`Factory: could not free ${item.id}'s job folder (${e.message}).`); }
}

/**
 * Keeps disk use bounded: posted jobs keep only their record; jobs that never became a post lose their media after
 * config.advanced.keepDays.unpostedMedia days, but a reel still held (a trial, the send judge's, yours, a degraded mix)
 * keeps the files it posts with, so it can still be released; agent workspaces and logs, the studio's run logs among
 * them, after .workspaces; quarantined library files and Instagram debug shots after .quarantine / .debugShots; the
 * factory's temp folders left behind after a day; and the spool and partial film of a render killed hard go at
 * once. Runs under the factory lock (each make starts with it, lib/make.js). `tight` (the disk under machine.minFreeGB): a job's media and workspace go after a
 * day, but a reel that may still go out keeps its media and workspace. A film being made or paused never loses its workspace.
 */
function pruneState(now = Date.now(), { tight = false } = {}) {
  const { keepDays: normal } = config.advanced;
  const keepDays = tight ? { ...normal, unpostedMedia: Math.min(1, normal.unpostedMedia), workspaces: Math.min(1, normal.workspaces) } : normal;
  const old = (p, days) => { try { return now - fs.statSync(p).mtimeMs > days * DAY; } catch { return false; } };
  // Posted pieces still holding media (e.g. a job only partly freed after its post): free them.
  const items = queue.load().items;
  for (const it of items) if (it.status === "posted" && cleanup.isHeavy(it.dir)) lighten(it);
  // Jobs that never became a post (failed, rejected, given up, replaced, or with no ledger entry) lose
  // their media after keepDays.unpostedMedia days. A piece that may still go out (rendered, sharing, unconfirmed, making,
  // paused, or waiting for the send judge's look) keeps it.
  const mayGoOut = (it) => ["rendered", "sharing", "unconfirmed", "making", "paused"].includes(it.status) || it.heldBy === "send-judge-pending";
  const folded = (list) => new Set(list.filter((it) => it.dir).map((it) => path.resolve(it.dir).toLowerCase()));
  const keep = folded(items.filter(mayGoOut));
  // (a film being made or paused resumes from its workspace: it never goes, however old)
  const resumable = folded(items.filter((it) => ["making", "paused"].includes(it.status)));
  const held = folded(items.filter((it) => it.status === "rejected"));
  if (fs.existsSync(JOBS)) {
    for (const job of fs.readdirSync(JOBS)) {
      const dir = path.join(JOBS, job);
      // (a stray file such as desktop.ini is not a job, and one job that cannot be pruned never stops the rest)
      try {
        if (!fs.statSync(dir).isDirectory()) continue;
        // A render killed hard (a closed window, a killed process) leaves its frame spool (up to 20 GB)
        // and its partial film in the workspace. This runs under the factory lock, so no render of
        // this factory is live: they go whatever their age, after any render orphaned by the kill.
        for (const sub of fs.readdirSync(dir)) {
          if (!/^agent-/.test(sub)) continue;
          const ws = path.join(dir, sub);
          try {
            if (cleanup.renderLeftovers(ws).length) {
              filmEngine.stopEngineServers(ws, { all: true });
              cleanup.removeRenderLeftovers(ws, { all: true });
            }
          } catch { /* next time */ }
        }
        const keepPosting = held.has(path.resolve(dir).toLowerCase());
        if (!keep.has(path.resolve(dir).toLowerCase()) && old(dir, keepDays.unpostedMedia) && cleanup.isHeavy(dir, { keepPosting })) {
          try { cleanup.lightenJob(dir, { root: JOBS, keepPosting }); } catch { /* next time */ }
        }
        if (!old(dir, keepDays.workspaces) || (tight && keep.has(path.resolve(dir).toLowerCase())) || resumable.has(path.resolve(dir).toLowerCase())) continue;
        for (const sub of fs.readdirSync(dir)) {
          const p = path.join(dir, sub);
          if (/^agent-/.test(sub)) {
            // (the film's project is kept beside the reel before its workspace goes)
            require("./project").save(dir, p);
            // every junction inside is unlinked first, never followed (cleanup.removeTree)
            try { cleanup.removeTree(p); } catch { /* next time */ }
          } else if (/^(agent(\.stills|\.fix)?\.log|agent-prompt(\.stills|\.fix)?\.md|soundtrack\.wav|sfx\.wav|reel\.video\.mp4)$/.test(sub)) {
            fs.rmSync(p, { force: true });
          }
        }
      } catch (e) {
        logger.warn(`Factory: could not prune ${job} (${e.message}).`);
      }
    }
  }
  // (a disk still under its floor: the oldest reels waiting for sign-off are parked, then the oldest films' projects go one at a
  // time until it is not; a posted film is then re-rendered from nothing, and a parked reel keeps its project, its only re-render path)
  if (tight && fs.existsSync(JOBS)) {
    parkPending();
    const parked = new Set(parkedReels().map((it) => path.basename(it.dir)));
    const n = require("./project").pruneOldest(JOBS, () => disk.tooFull(queue.STATE_DIR, config.machine.minFreeGB), (job) => parked.has(job));
    if (n) logger.warn(`Factory: the disk is still under machine.minFreeGB; ${n} film project${n === 1 ? "" : "s"} (project.zip, oldest first) deleted.`);
  }
  const quarantine = path.join(queue.STATE_DIR, "library-quarantine");
  if (fs.existsSync(quarantine)) for (const d of fs.readdirSync(quarantine)) if (old(path.join(quarantine, d), keepDays.quarantine)) cleanup.removeTree(path.join(quarantine, d));
  const debug = path.join(queue.STATE_DIR, "ig-debug");
  if (fs.existsSync(debug)) for (const f of fs.readdirSync(debug)) if (old(path.join(debug, f), keepDays.debugShots)) fs.rmSync(path.join(debug, f), { force: true });
  // The studio's run logs (lib/events.js) after .workspaces, and their runs' lines in the run index the studio reads
  // whole (a reel's job keeps its own log).
  const gone = new Set();
  if (fs.existsSync(events.RUN_DIR)) for (const f of fs.readdirSync(events.RUN_DIR)) if (old(path.join(events.RUN_DIR, f), normal.workspaces)) { fs.rmSync(path.join(events.RUN_DIR, f), { force: true }); gone.add(f.replace(/\.jsonl$/, "")); }
  if (gone.size && fs.existsSync(events.RUNS)) {
    const kept = fs.readFileSync(events.RUNS, "utf8").split("\n").filter((l) => { try { return !gone.has(JSON.parse(l).run); } catch { return false; } });
    const tmp = `${events.RUNS}.${process.pid}.tmp`;
    try {
      fs.writeFileSync(tmp, kept.map((l) => `${l}\n`).join(""));
      retryBusy(() => fs.renameSync(tmp, events.RUNS));
    } finally {
      fs.rmSync(tmp, { force: true });
    }
  }
  // The temp folders a run makes (Chrome profiles, the judge's frames, a Claude call's folder) that Windows kept from
  // their delete, a Chrome helper or a virus scan still holding a file: a day old, their run is over.
  // (by the clock, never `now`: a later `now` would take the folders of every run and test going on beside this one)
  let temp = [];
  try { temp = fs.readdirSync(os.tmpdir()).filter((d) => d.startsWith("factory-")).map((x) => path.join(os.tmpdir(), x)); } catch { /* no temp folder to read */ }
  // (and HyperFrames' extracted-frame cache, at its default place, which it never empties itself: each video's entry a day old goes the same way, and a later render extracts it again)
  const hfCache = path.join(os.tmpdir(), `hyperframes-extract-cache-${process.getuid?.() ?? "u"}`);
  try { temp.push(...fs.readdirSync(hfCache).map((x) => path.join(hfCache, x))); } catch { /* no cache yet */ }
  for (const d of temp) {
    try { if (Date.now() - fs.statSync(d).mtimeMs > DAY) cleanup.removeTree(d); } catch { /* still held: next time */ }
  }
}

const parkedReels = () => queue.load().items.filter((it) => it.status === "rendered" && it.parked && it.dir);
/** The finished reels waiting for sign-off or posting whose workspace still holds its heavy material, oldest first. */
const parkable = () => queue.load().items.filter((it) => it.format === "reel" && it.status === "rendered" && !it.parked && it.dir && fs.existsSync(path.join(it.dir, "reel.mp4")) && fs.existsSync(require("./agentWorkspace").workspaceOf(it.dir)))
  .sort((a, b) => String(a.createdAt).localeCompare(String(b.createdAt)));

/**
 * Parks the oldest parkable reels one at a time while `still()` says the disk is too full (by default: under machine.minFreeGB):
 * the film's project is saved first (lib/project.js), then its workspace's staged media, frame sequences and intermediate renders go
 * (cleanup.trimWorkspace). The reel, cover, caption, verdicts and the record stay, so it still posts; only a re-render needs the
 * project restored. A reel whose project could not be saved is left whole. Runs under the factory lock. Returns how many were parked.
 */
function parkPending(still = () => disk.tooFull(queue.STATE_DIR, config.machine.minFreeGB)) {
  let n = 0;
  for (const it of parkable()) {
    if (!still()) break;
    try {
      const ws = require("./agentWorkspace").workspaceOf(it.dir), project = require("./project");
      const made = project.save(it.dir, ws);
      const zip = path.join(it.dir, project.NAME);
      if (made?.error || !fs.existsSync(zip)) continue;
      const freed = cleanup.trimWorkspace(ws);
      const note = `parked to free disk: ${Math.round(freed / 1e6)} MB of staged media, frame sequences and intermediate renders were removed; re-rendering needs the project archive restored (${zip}). The reel, cover and caption are kept and it still posts.`;
      queue.update(it.key, { parked: { at: new Date().toISOString(), zip, freedBytes: freed, note } });
      logger.warn(`Factory: ${it.id} ${note}`);
      n++;
    } catch (e) { logger.warn(`Factory: could not park ${it.id} (${e.message}).`); }
  }
  return n;
}

/** What a make's disk refusal says of the reels waiting for sign-off: those the factory parks by itself (`check`: not yet), those it could not, those already parked. */
function parkNote(check = false) {
  const ids = (list) => list.map((it) => it.id || it.key).join(", ");
  const can = parkable(), done = parkedReels();
  return [
    can.length ? (check ? `the factory parks the oldest finished reels waiting for sign-off by itself when a make needs room (their project is saved first, they still post): ${ids(can)}` : `these finished reels waiting for sign-off could not be parked (no project could be saved: Machine, Project files): ${ids(can)}`) : "",
    done.length ? `already parked: ${ids(done)}` : "",
  ].filter(Boolean).join("; ");
}

// Set by stop() for the rest of the process: a post never starts after it.
let stopped = false;
/** Stops what runs in this process: its claude processes are killed (`why`: what the run's page says). */
function stop(why = "") {
  stopped = true;
  opus.abortAll(why);
}

/** True once a stop was asked for: stop() (the rest of the process) or an abort of the Claude runs. */
const stopRequested = () => stopped || opus.isAborted();

/**
 * Posts the piece with id `id` (the CLI's --id, an id or a ledger key: the owner's word, as the studio's
 * Post now gives it); without it, the next rendered piece in the queue. Only if
 * the cap and spacing allow, and never a piece whose Share was clicked before (state/shared.json).
 * What a failure costs the piece: nothing when it says nothing about it (a stop, Claude, Chrome or Instagram
 * unreachable, logged out, the create flow broken before the file was chosen, a step whose button or box is
 * not on the page: UI_CHANGED); one of its MAX_PUBLISH_ATTEMPTS once the file had reached Instagram and a
 * step found its element but failed; and after a Share click that was never
 * confirmed it is "unconfirmed" (it may be live), never posted again automatically. It posts through Claude in Chrome
 * on the owner's own Chrome (lib/instagramChrome.js); a dry run stops at its gate and discards the draft.
 */
async function publishNow({ dryRun = !checkpoints.settings().post, id = null } = {}) {
  if (stopRequested()) {
    logger.info("Instagram: the factory is stopping; not posting.");
    return null;
  }
  const gate = canPostNow();
  if (!dryRun && !gate.ok) {
    logger.info(`Instagram: not posting (${gate.reason}).`);
    events.wait("post", { why: gate.reason });
    return null;
  }
  const postable = (x) => x.status === "rendered" && queue.approved(x) && (x.upload || []).length && x.upload.every((f) => fs.existsSync(f)) && !queue.wasShared(x.key);
  const item = id ? queue.load().items.find((x) => (x.id === id || x.key === id) && postable(x)) : queue.nextToPost();
  if (item?.reelHash) {
    // (the sign-off was for exact bytes: a remix or replacement after it posts nothing until the owner looks again)
    let same = false;
    try { same = require("./util/hash").fileHash(item.upload[0])?.sha1 === item.reelHash; } catch { /* unreadable: not postable */ }
    if (!same) {
      logger.warn(`Instagram: ${item.id} changed since it was finished; it needs the owner's look again before any post.`);
      queue.update(item.key, { status: "rejected", heldBy: "owner", reason: "the reel changed since it was finished: look at this exact reel again, then release it" });
      return null;
    }
  }
  if (!item) {
    logger.info(id ? `Instagram: ${id} is not postable (not rendered, not signed off, its files are missing, or its Share was clicked before).` : "Instagram: nothing rendered and waiting.");
    return null;
  }
  const publisher = new ChromePublisher();
  let marked = false;
  // Marked BEFORE the Share click: from then on the item may be live, so a crash, a timeout or a
  // missed confirmation can never post it a second time, and it counts toward the cap. A stop asked
  // for by now ends the flow here instead: nothing is marked and Share is never clicked. So does a
  // hold the owner set during the upload (it takes minutes): the entry is read again here, and marked under the
  // same hold of the ledger's lock, so a hold saved between the read and the mark is never written over.
  const onBeforeShare = () => {
    if (stopRequested()) throw opus.abortedError();
    queue.withLock(() => {
      const now = queue.load().items.find((x) => x.key === item.key);
      if (now?.status !== "rendered") throw Object.assign(new Error(`it is ${now ? `now "${now.status}"` : "no longer in the ledger"}`), { code: "ABORTED", held: true });
      if (!queue.approved(now)) throw Object.assign(new Error(`its sign-off is "${now.approval}"`), { code: "ABORTED", held: true });
      // (state/shared.json first: whatever happens to the ledger after this, the reel is never posted twice)
      queue.recordShare(item.key);
      queue.update(item.key, { status: "sharing", shareClickedAt: new Date().toISOString() });
    });
    marked = true;
  };
  let posted = false;
  try {
    const res = await publisher.publish({ files: item.upload, caption: item.caption, cover: item.cover, music: item.music, frame: item.frame }, { dryRun, onBeforeShare, shouldStop: stopRequested });
    if (res.shared) {
      queue.update(item.key, { status: "posted", postedAt: new Date().toISOString(), lastError: null, lastErrorAt: null });
      posted = true;
    }
    else queue.update(item.key, { lastDryRun: new Date().toISOString(), dryRunShot: res.screenshot });
    return res;
  } catch (e) {
    // Marked "sharing" but the click is known not to have happened (no enabled Share button, or a stop
    // before one turned up): nothing went out, so it is postable again. A click that may have landed
    // never is, and an entry changed by hand meanwhile (a hold) keeps its status.
    if (marked && !publisher.shareClicked && queue.load().items.find((x) => x.key === item.key)?.status === "sharing") {
      try { queue.recordShare(item.key, { unclicked: true }); } catch (err) { logger.warn(`Instagram: ${item.id}'s Share that never happened was not recorded (${err.message}); it stays refused until state/shared.json is fixed.`); }
      queue.update(item.key, { status: "rendered", shareClickedAt: null });
    }
    if (publisher.shareClicked) {
      logger.error(`Instagram: Share was clicked for ${item.id} but not confirmed (${e.message}). Marked "unconfirmed": check the profile; it will not be posted again automatically.`);
      queue.update(item.key, { status: "unconfirmed", lastError: e.message });
    } else if (e?.code === "ABORTED") {
      // Stopped before Share: nothing went out and the piece did nothing wrong. A piece held meantime keeps its hold.
      if (e.held) logger.warn(`Instagram: ${item.id} was held while it uploaded (${e.message}); not shared.`);
      else logger.warn(`Instagram: stopped before sharing ${item.id}; not shared.`);
    } else if (dryRun) {
      // A rehearsal that fails (e.g. after an Instagram redesign) says nothing about the piece.
      logger.error(`Instagram dry run failed for ${item.id} (non-fatal): ${e.message}`);
      queue.update(item.key, { lastDryRunError: e.message, lastDryRun: new Date().toISOString() });
    } else if (e?.code === "UI_CHANGED") {
      // A step whose button or box is not on the page (a redesign, a UI in another language): nothing about the piece.
      logger.error(`Instagram: ${item.id} was not posted: Instagram's page has changed (${e.message}). No attempt counted and it stays rendered: read the posting session's reply in state/ig-debug/, then try node run.js --publish --dry (an update of the factory may carry steps for the new page).`);
      queue.update(item.key, { lastError: String(e.message).slice(0, 500), lastErrorAt: new Date().toISOString() });
    } else if (!publisher.uploaded || e?.code === "CAPTION_UNVERIFIED" || opus.isInfraFailure(e)) {
      // Chrome or Instagram unreachable, logged out, the create flow broken before the file was chosen,
      // the caption Instagram would post unreadable (a redesign), or Claude itself out of reach (a plan limit,
      // the network down): nothing about the piece, so no attempt is used up.
      logger.error(`Instagram publish failed ${publisher.uploaded ? `for ${item.id} at the caption check` : `before ${item.id} was uploaded`} (non-fatal; no attempt counted): ${e.message}`);
      queue.update(item.key, { lastError: String(e.message).slice(0, 500), lastErrorAt: new Date().toISOString() });
    } else {
      const it = queue.publishFailed(item.key, e.message);
      logger.error(`Instagram publish failed for ${item.id} (attempt ${it?.publishAttempts}/${queue.MAX_PUBLISH_ATTEMPTS}, non-fatal): ${e.message}`);
    }
    if (e?.code !== "ABORTED") events.issue("post", { kind: "failed", what: `${item.id} was not ${dryRun ? "rehearsed" : "posted"}${publisher.shareClicked ? " (Share was clicked, never confirmed)" : ""}`, why: e?.message || String(e), code: e?.code || "" });
    return null;
  } finally {
    // (a Share reported with no mark before it, a Claude in Chrome session that clicked against its rules: recorded
    // now, so the reel is never posted twice and counts toward the cap and the spacing)
    if (publisher.shareClicked && !marked) {
      try {
        queue.recordShare(item.key);
        queue.update(item.key, { shareClickedAt: new Date().toISOString() });
      } catch (e) {
        logger.warn(`Instagram: ${item.id}'s Share was not recorded (${e.message}); it stays "${posted ? "posted" : "unconfirmed"}" in the ledger.`);
      }
    }
    if (posted) lighten(item);
  }
}

/** A post (the CLI, the studio's Post now, the host pipeline's pass) takes the factory lock, so it never races a film being made. */
const publishDue = (opts) => withFactoryLock("publish", () => publishNow(opts), { logger });

module.exports = { runCycle, publishDue, publishNow, stop, pruneState, parkPending, parkNote };
