/**
 * The studio's checkpoints: a run the studio started (FACTORY_RUN_BY=app) in Co-pilot (the default) or Director
 * (state/studio-settings.json, set in the app, with the posting switch) stops at the concepts for the owner's word. The run
 * writes a "wait" line (lib/events.js) with the wait's own id (`wait`: its checkpoint and a random tag) and waits for
 * <job>/decisions/<wait>.json: written by the app when the owner chooses, or by the run itself when the time is up
 * (Co-pilot: the system's pick at the concepts, a hold at the post; Director waits until the owner chooses, for
 * DIRECTOR_WAIT_MS at most, then stops the run). The file is created once (O_EXCL): the first decision for a wait
 * wins, and a checkpoint asked again (C1's "again", a resumed run) is a new wait with a new id, which no answer to an
 * earlier one reaches. A new attempt at the job starts with none. A stop
 * (index.stop) or Director's time out ends the run at its wait, recorded as "stopped" or "timeout" on that wait with no
 * choice: never an approval. Every other run, a host pipeline's above all, is Autopilot: no checkpoint ever waits. A wait
 * longer than one command (the ask verb's, held to the agent's shell time-out) is left pending with its id and gone on
 * with by waitFor. The time waited is read from the job's log (waitedIn) so no budget clock counts it.
 */
const fs = require("fs");
const path = require("path");
const crypto = require("crypto");
const opus = require("./opus");
const events = require("./events");
const { STATE_DIR } = require("./util/paths");
const { writeJsonAtomic } = require("./util/json");

const SETTINGS = path.join(STATE_DIR, "studio-settings.json");
const MODES = ["copilot", "autopilot", "director"];
const CLAUDE = ["plan", "apiKey"];
// The reel-quality switches, each on unless the owner turned it off (setup, the studio's Machine page), with what it does
// (what material and music a film may take is no switch: it is whether the film is an ad, lib/campaign.js ad):
//  downloadFilms  a run downloads the reference films it picks, so the agents study their whole motion and sound, and
//                 deletes them when it ends (lib/store.js cleanRun); off:
//                 still frames read from each film's public page in the browser (lib/recipes.js)
//  viewPlatforms  the browser reads the social video platforms (lib/filmView.js PLATFORMS): reference films there and the
//                 research's look at their search
//  aiLabel        the reel carries a generated-content mark in its file and gets Instagram's label for it when posted;
//                 a reel with a generated voice gets the label whatever it says (aiLabelFor)
//  autoResearch   the market research refreshes by itself once a month; off: Home offers it as one click
const QUALITY = ["downloadFilms", "viewPlatforms", "aiLabel", "autoResearch"];
// The schedule beside them, off (0) unless the owner sets it: every this many days a reel is picked from scratch by the
// idea step and made (lib/idea.js due; the studio's tick); its posting stays behind `post`.
const days = (v) => Number.isInteger(v) && v >= 0 && v <= 60;
// An Instagram account's type: a business account gets only the platform's own commercial music library.
const IG_ACCOUNTS = ["business", "creator", "personal"];
const usd = (v) => typeof v === "number" && Number.isFinite(v) && v >= 0 && v <= 10000;
// The most a film's project export may hold, MB (lib/project.js; 0 = none is kept).
const PROJECT_MB = 300;
const mb = (v) => typeof v === "number" && Number.isFinite(v) && v >= 0 && v <= 20000;
// How long a Co-pilot checkpoint waits for the owner.
const WAIT_MS = { concepts: 20 * 60 * 1000, treatment: 20 * 60 * 1000, film: 20 * 60 * 1000 };
const POLL_MS = 1000;
// Who answers a checkpoint in Autopilot, where no one waits: the director (its own pick at C1 and C2) or the judge (C4).
const AUTOPILOT = ["director", "judge"];
// Director waits for the owner, but not for good: the run holds the factory lock, so past this it stops (a scheduled
// reel or an update can start) rather than take a pick the owner never made.
const DIRECTOR_WAIT_MS = 6 * 60 * 60 * 1000;

const read = (file) => { try { return JSON.parse(fs.readFileSync(file, "utf8")); } catch { return null; } };

// The phone alerts' settings (lib/alerts.js): the owner's ntfy topic, and/or Telegram bot and chat. The topic and the
// bot's token are secrets (whoever has one reads, or sends, the alerts): the studio's page is only told whether each is set.
const ALERT_KEYS = ["ntfy", "telegramBot", "telegramChat"];
const SECRET = new Set(["ntfy", "telegramBot"]);

/** The phone alerts as saved, { ntfy, telegramBot, telegramChat }, each "" until the owner sets it: what lib/alerts.js sends with. */
function alertKeys() {
  const a = read(SETTINGS)?.alerts;
  return Object.fromEntries(ALERT_KEYS.map((k) => [k, typeof a?.[k] === "string" ? a[k] : ""]));
}

/**
 * The app's settings as the studio's page sees them ({ mode, post, reports, alerts, ...QUALITY, reelEvery, igAccount }): the mode one
 * of MODES (copilot when unset or unknown); `post` the posting switch, on only when the owner turned it on in the studio
 * (off, every reel waits for the owner to post it by hand); `reports` whether the runs' reports, run and issue, are sent
 * (lib/debugReport.js: off unless turned on, in setup or the studio); `alerts` the phone alerts: the chat id as saved ("" for
 * none), and for the ntfy topic and the bot's token only { set } (alertKeys() gives them); `claude` how the factory's Claude
 * calls sign in (lib/opus.js: "plan", the default, or "apiKey" with .env ANTHROPIC_API_KEY); `keyUsdDay` what the key may
 * spend a day, in USD, carrying a run past a plan limit on "plan" (0, the default: never); `projectMB` the most a film's project export may hold (lib/project.js, 300 MB by default, 0 for none). The reel-quality switches
 * (QUALITY) are each on unless turned off, in setup or on the studio's Machine page; `reelEvery` the schedule's days (0, the default: off); `igAccount` is the Instagram account's
 * type as the owner gave it (IG_ACCOUNTS, "" when not given: lib/siteLogins.js accountType reads the login check then).
 */
function settings() {
  const s = read(SETTINGS) || {};
  const a = alertKeys();
  return { mode: MODES.includes(s.mode) ? s.mode : "copilot", post: s.post === true, reports: s.reports === true, ...Object.fromEntries(QUALITY.map((k) => [k, s[k] !== false])), reelEvery: days(s.reelEvery) ? s.reelEvery : 0, igAccount: IG_ACCOUNTS.includes(s.igAccount) ? s.igAccount : "", claude: CLAUDE.includes(s.claude) ? s.claude : "plan", keyUsdDay: usd(s.keyUsdDay) ? s.keyUsdDay : 0, projectMB: mb(s.projectMB) ? s.projectMB : PROJECT_MB, alerts: Object.fromEntries(ALERT_KEYS.map((k) => [k, SECRET.has(k) ? { set: Boolean(a[k]) } : a[k]])) };
}

/**
 * Whether job `dir`'s reel carries the AI label: the aiLabel switch, or always when its narration is generated (its
 * voice.json read by neither the brand itself, lib/voice.js "own", nor the speaker on camera, lib/inputs.js "speaker"):
 * Meta names a reel narrated by a realistic AI voice as one its label is for, so no switch turns it off then.
 */
function aiLabelFor(dir) {
  if (settings().aiLabel) return true;
  const file = path.join(dir, "voice.json");
  if (!fs.existsSync(file)) return false;
  // (one that does not read cannot show a person read it: labelled)
  try { return !["own", "speaker"].includes(JSON.parse(fs.readFileSync(file, "utf8"))?.provider); } catch { return true; }
}

/**
 * Saves the owner's change of the settings ({ mode?, post?, reports?, a QUALITY switch?, reelEvery?, igAccount?, claude?, keyUsdDay?, alerts? }); the problem, else "". A secret alert setting sent
 * empty or left out keeps the one saved (the page never has it to send back); null removes it.
 */
function change(patch) {
  const p = patch && typeof patch === "object" ? patch : {};
  if (["mode", "post", "reports", ...QUALITY, "reelEvery", "igAccount", "claude", "keyUsdDay", "projectMB", "alerts"].every((k) => p[k] === undefined)) return `send mode, post, reports, ${QUALITY.join(", ")}, reelEvery, igAccount, claude, keyUsdDay, projectMB or alerts`;
  if (p.mode !== undefined && !MODES.includes(p.mode)) return `mode is one of ${MODES.join(", ")}`;
  if (p.post !== undefined && typeof p.post !== "boolean") return "post is true or false";
  if (p.reports !== undefined && typeof p.reports !== "boolean") return "reports is true or false";
  for (const k of QUALITY) if (p[k] !== undefined && typeof p[k] !== "boolean") return `${k} is true or false`;
  if (p.reelEvery !== undefined && !days(p.reelEvery)) return "reelEvery is a whole number of days from 0 (off) to 60";
  if (p.igAccount !== undefined && !["", ...IG_ACCOUNTS].includes(p.igAccount)) return `igAccount is one of ${IG_ACCOUNTS.join(", ")}, or "" for not known`;
  if (p.claude !== undefined && !CLAUDE.includes(p.claude)) return `claude is one of ${CLAUDE.join(", ")}`;
  if (p.keyUsdDay !== undefined && !usd(p.keyUsdDay)) return "keyUsdDay is a number of US dollars from 0 to 10000";
  if (p.projectMB !== undefined && !mb(p.projectMB)) return "projectMB is a number of megabytes from 0 (keep no project export) to 20000";
  const now = settings();
  const next = { mode: now.mode, post: now.post, reports: now.reports, ...Object.fromEntries(QUALITY.map((k) => [k, now[k]])), reelEvery: now.reelEvery, igAccount: now.igAccount, claude: now.claude, keyUsdDay: now.keyUsdDay, projectMB: now.projectMB, alerts: alertKeys() };
  if (p.alerts !== undefined) {
    const ok = (k) => p.alerts[k] === undefined || typeof p.alerts[k] === "string" || (SECRET.has(k) && p.alerts[k] === null);
    if (!p.alerts || typeof p.alerts !== "object" || !ALERT_KEYS.every(ok)) return `alerts is { ${ALERT_KEYS.join(", ")} }, each text (null removes the topic or the token)`;
    const alerts = Object.fromEntries(ALERT_KEYS.map((k) => {
      const v = p.alerts[k];
      return [k, v === null ? "" : (v ?? "").trim() || (SECRET.has(k) ? next.alerts[k] : "")];
    }));
    const problem = require("./alerts").problem(alerts);
    if (problem) return problem;
    next.alerts = alerts;
  }
  for (const k of ["mode", "post", "reports", ...QUALITY, "reelEvery", "igAccount", "claude", "keyUsdDay", "projectMB"]) if (p[k] !== undefined) next[k] = p[k];
  // (this user's only: it holds the ntfy topic and the bot's token)
  writeJsonAtomic(SETTINGS, next, { mode: 0o600 });
  return "";
}

/** This process's mode: the studio's setting for a run the studio started, else autopilot. */
const mode = () => (process.env.FACTORY_RUN_BY === "app" ? settings().mode : "autopilot");

/** The decision file of wait `id` in job `dir` (`${id}.check` its check; "approval" the sign-off of a reel held for it). */
const fileOf = (dir, id) => path.join(dir, "decisions", `${id}.json`);
// (a wait's id as ask writes it: only such an id read from the job's own log ever names a file)
const WAIT_ID = /^[a-z]+-[0-9a-f]{12}$/;

/** Job `dir`'s open wait: its newest checkpoint's wait line while no decision closes it, else null. Only it may be answered. */
function openWait(dir) {
  // (a checkpoint no longer asked, an old job's stills board, is no wait: it would block every ask after it)
  const w = require("./studio/runs").readJsonl(path.join(dir, events.EVENTS)).filter((l) => l.kind === "wait" && (l.checkpoint in WAIT_MS || l.checkpoint === "post")).at(-1);
  return WAIT_ID.test(w?.wait || "") && !fs.existsSync(fileOf(dir, w.wait)) ? { ...w, choices: Array.isArray(w.choices) ? w.choices : [] } : null;
}

/** Records the decision of wait `id` unless one is there: the decision that stands (the first). */
function decide(dir, id, decision) {
  const file = fileOf(dir, id);
  fs.mkdirSync(path.dirname(file), { recursive: true });
  // (whole or not at all: written aside, then linked into place, which fails when a decision is there; a file torn by a
  // crash mid-write would block the checkpoint for good)
  const tmp = `${file}.${process.pid}.${Date.now()}.tmp`;
  try {
    fs.writeFileSync(tmp, JSON.stringify({ ...decision, at: new Date().toISOString() }));
    try {
      fs.linkSync(tmp, file);
    } catch (e) {
      if (e.code === "EEXIST") return read(file);
      // (a disk with no hard links: an exclusive create, which fails instead of replacing a decision that came first)
      try {
        fs.writeFileSync(file, fs.readFileSync(tmp, "utf8"), { flag: "wx" });
      } catch (e2) {
        if (e2.code === "EEXIST") return read(file);
        throw e2;
      }
    }
  } finally {
    fs.rmSync(tmp, { force: true });
  }
  return read(file);
}

/**
 * The time the owner was waited for in job `dir`: each checkpoint's wait from its wait line to its decision (now, for the
 * one still open), in ms. No time box counts it (lib/directorSession.js direct: directorMinutes).
 */
function waitedIn(dir, now = Date.now()) {
  if (!dir) return 0;
  return require("./studio/runs").readJsonl(path.join(dir, events.EVENTS)).filter((l) => l.kind === "wait" && WAIT_ID.test(l.wait || ""))
    .reduce((ms, w) => { const at = Date.parse(read(fileOf(dir, w.wait))?.at) || now; return ms + Math.max(0, at - (Date.parse(w.t) || at)); }, 0);
}

/**
 * Waits at `checkpoint` (of step `step`, by default the step of that name) of the job being made for one of `choices` (strings); `fallback` is what stands
 * when the time is up in Co-pilot; `shown` goes into the wait line for the app to show. Returns
 * { choice, by: "owner"|"stakeholders"|"timeout"|"director"|"judge", wait, note? } (`wait`: the wait's id, which the
 * film record keeps beside the decision; `note`: what the owner's decision carried). In Autopilot nothing waits:
 * the fallback is the choice of `by` (AUTOPILOT: the director's own pick, or the judge's verdict), recorded in the log
 * with wait null. A stop, and Director's time out, throw the stop (code ABORTED) with "stopped" or "timeout" recorded on this
 * wait: the run ends here with nothing chosen, never the fallback. A checkpoint that cannot be written or read otherwise
 * gives its fallback. `maxMs`: the most this call waits; past it, with no answer yet, { pending: true, wait } (waitFor goes on).
 * A live note of the owner the director has not read (lib/ownerNotes.js) closes the wait with no choice: { byNote: true, wait }.
 */
async function ask(checkpoint, { choices, fallback, by = "director", timeoutMs = WAIT_MS[checkpoint], directorMs = DIRECTOR_WAIT_MS, poll = POLL_MS, step = checkpoint, maxMs = Infinity, ...shown } = {}) {
  if (!AUTOPILOT.includes(by)) throw new Error(`checkpoints.ask: by is one of ${AUTOPILOT.join(", ")}`);
  const dir = events.jobDir();
  const m = mode();
  if (m === "autopilot" || !dir) {
    events.note(step, { checkpoint, decided: fallback, by, wait: null });
    return { choice: fallback, by, wait: null };
  }
  const limit = m === "director" ? directorMs : timeoutMs;
  // (one wait at a time: a new checkpoint never buries an unanswered one — the agent answers or outwaits the open wait first)
  const prior = dir && openWait(dir);
  if (prior) throw new Error(`there is already an open wait (${prior.checkpoint}, id ${prior.wait}): answer it (node run.js ask wait --id ${prior.wait}) before asking ${checkpoint}`);
  // (this wait's own id: its decision is this wait's only, never an earlier round's of the same checkpoint)
  const id = `${checkpoint}-${crypto.randomBytes(6).toString("hex")}`;
  const what = "pick the direction";
  const until = new Date(Date.now() + limit).toISOString();
  events.wait(step, { checkpoint, choices, fallback, until, mode: m, why: `waiting for you: ${what}`, ...shown, wait: id });
  // (a phone alert through the owner's own ntfy or Telegram, when the studio names one: what waits, nothing of the reel)
  require("./alerts").send(`The studio is waiting for you: ${what} (${Math.round(limit / 60000)} minutes to answer${m === "director" ? ", then the run stops" : ""}).`).catch(() => {});
  return waitOn(dir, { id, checkpoint, choices, fallback, until, mode: m, step, limit }, { maxMs, poll });
}

/**
 * Goes on waiting for the open wait `id` of the job being made (a wait ask left pending), for `maxMs` at most: its answer
 * as ask returns it, or { pending: true, wait } again. Throws for an id that is no open wait of this job.
 */
async function waitFor(id, { maxMs = Infinity, poll = POLL_MS } = {}) {
  const dir = events.jobDir();
  const w = dir && WAIT_ID.test(String(id)) ? require("./studio/runs").readJsonl(path.join(dir, events.EVENTS)).find((l) => l.kind === "wait" && l.wait === id) : null;
  if (!w) throw new Error(`no wait "${id}" in this job: ask names its wait id`);
  const choices = Array.isArray(w.choices) ? w.choices : [];
  return waitOn(dir, { id, checkpoint: w.checkpoint, choices, fallback: w.fallback, until: w.until, mode: w.mode, step: w.step, limit: Date.parse(w.until) - Date.parse(w.t) }, { maxMs, poll });
}

/** The wait `c` until its decision, a stop, its own time out or `maxMs` (then { pending: true, wait }). */
async function waitOn(dir, c, { maxMs, poll }) {
  const t0 = Date.now(), end = Date.parse(c.until);
  const what = "pick the direction";
  let got = null;
  try {
    for (;;) {
      const file = read(fileOf(dir, c.id));
      if (file && (c.choices.includes(file.choice) || file.by === "stopped" || file.by === "timeout")) { got = file; break; }
      // (a stop and Director's time out close this wait with no choice: the run stops, and a resumed one asks again)
      if (opus.isAborted()) { got = decide(dir, c.id, { by: "stopped" }); break; }
      // (the owner's live note the director has not read ends the wait with no choice, so its hook hands it over now: lib/ownerNotes.js)
      if (file?.by === "note" || (!file && require("./ownerNotes").undelivered(dir).length && decide(dir, c.id, { by: "note" })?.by === "note")) {
        events.note(c.step, { checkpoint: c.checkpoint, by: "note" });
        return { byNote: true, wait: c.id };
      }
      if (!(Date.now() < end)) { got = decide(dir, c.id, c.mode === "director" ? { by: "timeout" } : { choice: c.fallback, by: "timeout" }); break; }
      if (Date.now() - t0 >= maxMs) return { pending: true, wait: c.id };
      await new Promise((r) => setTimeout(r, poll));
    }
  } catch {
    got = { choice: c.fallback, by: "timeout" };
  }
  if (opus.isAborted() || got?.by === "stopped") {
    events.note(c.step, { checkpoint: c.checkpoint, by: "stopped" });
    throw opus.abortedError();
  }
  const out = { choice: c.choices.includes(got?.choice) ? got.choice : c.fallback, by: got?.by || "owner", ...(typeof got?.note === "string" && got.note.trim() ? { note: got.note } : {}) };
  if (c.mode === "director" && out.by === "timeout") {
    const why = `Director mode: no answer in ${Math.round(c.limit / 3600000)} hours (${what}), so the run stopped and the factory is free; start the reel again when you can answer, or switch to Co-pilot, which goes on with the system's pick`;
    events.note(c.step, { checkpoint: c.checkpoint, by: "timeout", why });
    require("./alerts").send(`The studio stopped a reel: ${why}.`).catch(() => {});
    opus.abortAll(why);
    throw opus.abortedError();
  }
  events.note(c.step, { checkpoint: c.checkpoint, decided: out.choice, by: out.by, wait: c.id });
  return { ...out, wait: c.id };
}

module.exports = { ask, decide, openWait, settings, aiLabelFor, alertKeys, change, mode, waitFor, waitedIn, fileOf, SETTINGS, WAIT_MS, QUALITY, IG_ACCOUNTS };
