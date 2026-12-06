/**
 * THE RUN REPORTER: every copy's runs feed the fixes and defaults the next update ships (every copy reports the same way). The launcher (lib/directorSession.js direct) calls afterRun when a skill session fails
 * or a film ends failed, held or below the film gate. It makes two kinds of report, both
 * the backend's schema v2, sent to <config.machine.backend>/api/factory/report with the install token while the
 * studio's `reports` setting is on (off by default: setup asks, Enter is no), a send that fails waiting in
 * state/reports/outbox/ for the next run. The backend files each report, unread, as a public GitHub issue, so a report
 * holds nothing personal (problemRun and problem refuse a URL, e-mail, path, @handle or any word of the channel's name,
 * brand, product or the job's topic):
 *  - `run` (runReport): the run's numbers, built by code alone with no Claude call, after every run that began: its
 *    outcome, the judges' scores and rounds, time per stage, Claude calls, tokens, cost and plan-limit waits, its peak memory and disk, the
 *    studio's approvals, rejections, notes and edits, the kit and medium of each beat, the copy's version, activation and
 *    reels a week. Every string in it is one of the code's own ids (problemRun holds it to that), so it has no room for
 *    free text, a path, a name or the machine. Kept in state/reports/runs/<run>.json; once its reel is posted, its
 *    numbers from lib/insights.js go later as an update of the same run (updates).
 *  - `issue`: every run with a weakness, a passing one too: its issues gathered from its own record (gather: its event
 *    log, state/runs/<run>.jsonl: the issue lines its stages write where they go on below the bar or a story
 *    fails, the reels the judges hold, each hand-in a check refused, each step's warnings, each judge's verdict), by code
 *    alone, with no topic and no raw log line (an error line is only its step and code); the
 *    session's own issues carry the `Flaw:` and `Fix:` lines of the job's failed.md (`note`, written by the
 *    film's skill); every other flaw and fix is "" (the factory makes no model call). Publicly scrubbed (pub: no secret,
 *    e-mail address, studio token, name, folder, path, link, @handle, quoted text, or word of the channel's name, brand,
 *    product or the job's topic), kept in state/reports/<run>.json.
 * Never throws, and never holds a run more than TOTAL_MS.
 */
const fs = require("fs");
const os = require("os");
const path = require("path");
const { spawnSync } = require("child_process");
const config = require("../config");
const events = require("./events");
const scorecard = require("./scorecard");
const { logger } = require("./util/log");
const { STATE_DIR, FACTORY_ROOT } = require("./util/paths");
const { writeJsonAtomic } = require("./util/json");

const REPORTS = path.join(STATE_DIR, "reports");
const OUTBOX = path.join(REPORTS, "outbox");
const TOTAL_MS = 5 * 60 * 1000;
const SEND_MS = 20 * 1000;
const OUTBOX_MAX = 50;
// state/reports/ keeps the newest REPORTS_MAX (a report is at most MAX_BYTES: about 13 MB all told).
const REPORTS_MAX = 200;
const MAX_BYTES = 64 * 1024;

// The backend's schema v2 (its enums and caps).
const V = 2;
const KINDS = ["error", "failed", "passed-below-bar", "held", "warning", "bad-result"];
const OUTCOMES = ["posted", "made", "held", "failed", "nothing", "crashed"];
const CAP = { stage: 40, what: 300, why: 500, flaw: 500, fix: 500, summary: 600, id: 80 };
// (a stop, the plan's limit and the network say nothing about the factory)
const QUIET = new Set(["ABORTED", "PLAN_LIMIT", "OFFLINE"]);
// (their warnings too: lib/opus.js's wait for the plan's limit or the network)
const QUIET_WARN = /the Claude plan's limit stopped|the network is down/;

const cap = (v, n) => (typeof v === "string" ? v.replace(/\s+/g, " ").trim().slice(0, n) : "");
const list = (v) => (Array.isArray(v) ? v : []);
const readLines = (file) => { try { return fs.readFileSync(file, "utf8").split("\n").map((l) => { try { return JSON.parse(l); } catch { return null; } }).filter(Boolean); } catch { return []; } };

/** The reports' backend: config.machine.backend + /api/factory, or "" when it has none. */
function endpoint(at = config.machine.backend) {
  try { return /^https?:\/\//.test(String(at || "").trim()) ? `${new URL(String(at).trim()).origin}/api/factory` : ""; } catch { return ""; }
}

/** The site's help form with run `id` filled in (the owner reads the request beside this run's report); "" with no backend. */
const supportLink = (id, base = endpoint()) => (base ? `${new URL(base).origin}/support?report=${encodeURIComponent(id)}` : "");
/** Whether reports are sent: the studio's `reports` setting, a backend, and an install token to send with. */
const sending = ({ base = endpoint(), key = config.keys.store } = {}) => require("./checkpoints").settings().reports && Boolean(base) && Boolean(String(key || "").trim());

const git = (...args) => { try { const r = spawnSync("git", args, { cwd: FACTORY_ROOT, encoding: "utf8", timeout: 5000, windowsHide: true }); return r.status === 0 ? String(r.stdout).trim() : ""; } catch { return ""; } };

// A setting's name that says its value is a secret (an API key, a token, a password, a cookie).
const SECRET_NAME = /key|token|secret|passw|pwd|auth|cookie|session|credential|private/i;

/**
 * What scrub() takes out on this machine: every secret value (each .env and environment value whose name says it is
 * one, the studio's key, the phone alerts' topic and bot token) and the names it is known by (the account's user name,
 * git's user.name), with the home folder.
 */
function scrubList({ env = process.env } = {}) {
  const secrets = Object.entries(env).filter(([k, v]) => SECRET_NAME.test(k) && typeof v === "string" && v.trim().length >= 6).map(([, v]) => v.trim());
  try { secrets.push(fs.readFileSync(path.join(STATE_DIR, "studio-key"), "utf8").trim()); } catch { /* none yet */ }
  try { const a = require("./checkpoints").alertKeys(); secrets.push(a.ntfy, a.telegramBot); } catch { /* none set */ }
  let user = "";
  try { user = os.userInfo().username; } catch { /* no account name */ }
  return { secrets: secrets.filter((s) => s && s.length >= 6), names: [user, git("config", "user.name")].filter((n) => n && n.length >= 3), home: os.homedir(), given: givenOf(), roots: [[STATE_DIR, "<state>"], [FACTORY_ROOT, "<factory>"]] };
}

/** What the owner gave this run's make (lib/campaign.js): their example links and the page it is about (with its site), and the names of their files and folders and of what those folders hold. */
function givenOf(c = require("./campaign").get()) {
  const out = [];
  try { if (c.url) out.push(new URL(c.url).hostname.replace(/^www\./, "")); } catch { /* not a link */ }
  for (const g of [...c.footage, ...c.examples, ...(c.url ? [c.url] : [])]) {
    if (/^https?:\/\//i.test(g)) { out.push(g); continue; }
    out.push(path.basename(g));
    try { out.push(...fs.readdirSync(g)); } catch { /* a file, or gone */ }
  }
  return [...new Set(out)].filter((x) => x.length >= 3);
}

const escape = (s) => s.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
/**
 * `text` with nothing private left: the secrets, names and the owner's given files and links of `known` (scrubList), a studio address's #token=, a key or
 * token in a URL, a header or a known key format, any long mixed-case run of letters and digits (a token), every
 * e-mail address, the factory's own folders (`known.roots`: its state and its install, wherever they are) as <state> and
 * <factory>, and a user folder (C:\Users\<name>, /Users/<name>, /home/<name>, the home folder) as "~".
 */
function scrub(text, known = scrubList()) {
  let s = String(text ?? "");
  for (const v of [...new Set(known.secrets || [])].sort((a, b) => b.length - a.length)) s = s.split(v).join("[secret]");
  for (const v of [...new Set(known.given || [])].sort((a, b) => b.length - a.length)) s = s.split(v).join("[owner's file]");
  s = s.replace(/#token=[^\s&"'<>]+/gi, "#token=[secret]")
    .replace(/([?&](?:token|key|apikey|api_key|secret|sig|signature|access_token|auth)=)[^\s&"'#<>]+/gi, "$1[secret]")
    .replace(/\b(bearer|basic)\s+[A-Za-z0-9._~+/=-]{8,}/gi, "$1 [secret]")
    .replace(/\b((?:set-)?cookie|authorization|x-api-key)(["']?\s*[:=]\s*)[^\n]*/gi, "$1$2[secret]")
    .replace(/\b(?:sk|pk|rk)-[A-Za-z0-9_-]{12,}|\b(?:gh[pousr]_|github_pat_|xox[abprs]-|AKIA)[A-Za-z0-9_-]{12,}|\beyJ[\w-]{8,}\.[\w-]{8,}\.[\w-]{8,}/g, "[secret]")
    // (a slug or a run id is lower case or short; a token mixes cases and digits, or is a long run of letters and digits)
    .replace(/[A-Za-z0-9_+=-]{32,}/g, (m) => (/[A-Z]/.test(m) && /[a-z]/.test(m) && /\d/.test(m) ? "[secret]" : m))
    .replace(/\b(?=[a-z0-9]*\d)(?=[a-z0-9]*[a-z])[a-z0-9]{40,}\b/gi, "[secret]")
    .replace(/[A-Za-z0-9._%+-]+@[A-Za-z0-9-]+(?:\.[A-Za-z0-9-]+)*\.[A-Za-z]{2,}/g, "[email]");
  // (a folder as written, with forward slashes, and with its backslashes escaped as JSON writes them)
  const spellings = (p) => new Set([p, p.split("\\").join("/"), p.split("\\").join("\\\\")]);
  for (const [root, as] of known.roots || []) for (const r of spellings(root)) s = s.replace(new RegExp(escape(r), "gi"), as);
  if (known.home) for (const h of spellings(known.home)) s = s.replace(new RegExp(escape(h), "gi"), "~");
  s = s.replace(/[A-Za-z]:[\\/]+(?:Users|Documents and Settings)[\\/]+[^\\/\s"'`]+/gi, "~").replace(/\/(?:Users|home)\/[^/\s"'`]+/g, "~");
  for (const n of known.names || []) s = s.replace(new RegExp(`\\b${escape(n)}\\b`, "gi"), "[name]");
  return s;
}

// (what a public report never holds, whatever scrub() missed: a link, a path, an @handle, quoted text; the brand's words below)
const URL_RE = /(?:https?:\/\/|www\.)\S+|\b[a-z0-9-]+(?:\.[a-z0-9-]+)*\.(?:com|net|org|io|ai|co|app|dev|me|tv|gg|xyz|info|us|uk|de|fr|in)\b(?:\/\S*)?/gi;
const PATH_RE = /[A-Za-z]:[\\/]\S*|(?<![\w.])(?:<\w+>|~)?(?:[\\/][^\s"'`)\]]+)+|\b[\w.-]+(?:\/[\w.-]+)+\.\w{1,5}\b/g;
const HANDLE_RE = /(^|[^\w@])@\w+/g;
const QUOTED_RE = /"[^"]*"|\u201c[^\u201d]*\u201d|`[^`]*`/g;
const STOP = new Set(["that", "this", "with", "from", "your", "have", "what", "when", "will", "into", "than", "then", "them", "they", "were", "been", "does", "more", "some", "step", "reel", "film"]);
const wordsOf = (v) => String(v ?? "").toLowerCase().split(/[^a-z0-9]+/).filter((w) => w.length >= 4 && !STOP.has(w) && !STEP_IDS.has(w));

/**
 * The words a public report must not hold: those of the channel's name and topic, its brand's site, the page and product
 * address of this run's make and its brief and goal, and of the title of each job folder in `jobs` (its slug).
 */
function bannedOf(jobs = []) {
  const out = new Set();
  const add = (v) => wordsOf(v).forEach((w) => out.add(w));
  const c = config.channel || {};
  add(c.name); add(c.topic); add(c.brand?.source);
  try { const k = require("./campaign").get(); add(k.url); add(k.app); add(k.brief); add(k.goal); } catch { /* no make */ }
  for (const j of jobs) add(String(j).replace(/^\d{4}-\d{2}-\d{2}-/, "").replace(/-[0-9a-f]{6,}.*$/, ""));
  return [...out];
}

/** Whether `text` holds a link, e-mail address, path, @handle or a word of `banned`. */
const leaks = (text, banned) => {
  const t = String(text ?? "");
  if ([URL_RE, PATH_RE, HANDLE_RE].some((re) => t.search(re) >= 0) || t.includes("@")) return true;
  const w = new Set(t.toLowerCase().split(/[^a-z0-9]+/));
  return banned.some((b) => w.has(b));
};

/** scrub(), then no link, path, @handle, quoted text or word of `banned` (bannedOf) either: what a public issue may carry. */
function pub(text, banned, known = scrubList()) {
  let s = scrub(text, known).replace(QUOTED_RE, "[removed]").replace(URL_RE, "[removed]").replace(PATH_RE, "[removed]").replace(HANDLE_RE, "$1[removed]");
  for (const b of banned) s = s.replace(new RegExp(`\\b${escape(b)}\\b`, "gi"), "[removed]");
  return s;
}

/**
 * A run's issues from its event log's `lines` (lib/events.js), with `crash` (the error that ended it, or null):
 * { run: { id, startedAt, endedAt, outcome, score }, issues: [{ stage, kind, what, why }], jobs }.
 * Each issue line a stage wrote (events.issue) is one, and so is each path that went on without a stage, a judge or a medium
 * (events.degraded, a "warning"); a story's failure takes the step it failed at from the error
 * lines before it (merged into it); every other error line is one. On a passing run too: each hand-in a check refused
 * (its attempt notes) with its reasons and whether a redo fixed it, a "warning"; each step's warning lines, one
 * "warning" a step; each judge's verdict line with its named weaknesses, "passed-below-bar" when its level against the
 * references is not "beats", else "bad-result". A stop, the plan's limit and the network are none (QUIET).
 */
function gather(lines, { crash = null, now = new Date() } = {}) {
  const start = lines.find((l) => l.step === "run" && l.kind === "start");
  const end = [...lines].reverse().find((l) => l.step === "run" && l.kind === "done");
  const issues = [];
  const merged = new Set();
  lines.forEach((l, i) => {
    // (a path that lost a stage, a judge or a medium (events.degraded) is an issue of its own: the run went on below its best)
    if (l.kind === "note" && l.degraded?.what) issues.push({ at: i, stage: l.step, kind: "warning", what: l.degraded.what, why: l.degraded.why || "" });
    if (l.kind === "note" && l.issue && !QUIET.has(l.issue.code)) {
      let stage = l.step;
      if (l.step === "run") {
        // (a story's failure: the error lines its steps wrote since the last issue, the innermost first)
        const failedAt = [];
        for (let j = i - 1; j >= 0 && !(lines[j].kind === "note" && lines[j].issue); j--) {
          const x = lines[j];
          if (x.kind === "error" && !merged.has(j) && (!l.job || !x.job || x.job === l.job)) { merged.add(j); failedAt.unshift(x); }
        }
        if (failedAt.length) stage = failedAt[0].step;
      }
      issues.push({ at: i, stage, kind: KINDS.includes(l.issue.kind) ? l.issue.kind : "failed", what: l.issue.what, why: l.issue.why || (l.issue.code ? `code ${l.issue.code}` : "") });
    }
  });
  // (what a run went on past, a passing one too: each hand-in a check refused, with its reasons and whether a redo fixed it;
  // each step's warnings; each judge's named weaknesses and its level against the references)
  const saidDegraded = lines.filter((l) => l.kind === "note" && l.degraded?.what).map((l) => l.degraded.what);
  const warns = new Map();
  lines.forEach((l, i) => {
    if (l.kind === "note" && l.attempt === 1 && list(l.problems).length) {
      const tries = [l];
      let fixed = false;
      for (const x of lines.slice(i + 1)) {
        if (x.step !== l.step || x.kind !== "note" || !Number.isInteger(x.attempt)) continue;
        if (x.attempt !== tries.length + 1) break;
        if (!list(x.problems).length) { fixed = true; break; }
        tries.push(x);
      }
      issues.push({ at: i, stage: l.step, kind: "warning", what: `the ${l.step} hand-in was refused ${tries.length === 1 ? "once" : `${tries.length} times`}: ${fixed ? `redo ${tries.length} fixed it` : "no redo fixed it"}`, why: "each refusal is a paid redo: what the first hand-in missed is what its brief or prompt let through" });
    }
    if (l.kind === "warn" && typeof l.message === "string" && !QUIET_WARN.test(l.message) && !saidDegraded.some((w) => l.message.includes(w))) {
      if (!warns.has(l.step)) warns.set(l.step, { at: i, said: new Set() });
      warns.get(l.step).said.add(l.message);
    }
    if (l.kind === "note" && l.verdict && l.judge) {
      const points = list(l.notes).length ? list(l.notes) : [...list(l.fixes), ...list(l.unsupported)];
      const below = Boolean(l.level) && l.level !== "beats";
      if (below || l.weaker || points.length) issues.push({ at: i, stage: l.step, kind: below ? "passed-below-bar" : "bad-result", what: `the judge (${l.judge}) said ${l.verdict}${Number.isFinite(l.score) ? ` (${l.score}/10)` : ""} and named ${points.length} weakness(es)${l.level ? `; against the references: ${l.level}` : ""}`, why: "" });
    }
  });
  for (const [step, w] of warns) issues.push({ at: w.at, stage: step, kind: "warning", what: `the ${step} step went on past ${w.said.size} warning(s)`, why: "a tool or a call fell short and the run went on without it" });
  // (a crash's own error lines, events.fail's, are merged into it)
  const crashMessage = crash ? String(crash.message || crash) : "";
  lines.forEach((l, i) => {
    if (l.kind !== "error" || merged.has(i) || QUIET.has(l.code)) return;
    if (crash && l.message === crashMessage.slice(0, 600)) { merged.add(i); return; }
    // (an error line is raw log text: only its step and code go)
    issues.push({ at: i, stage: l.step, kind: "error", what: `the ${l.step} step failed`, why: l.code ? `code ${l.code}` : "" });
  });
  if (crash && !QUIET.has(crash.code)) {
    const steps = lines.filter((l, i) => merged.has(i) && l.kind === "error" && l.message === crashMessage.slice(0, 600)).map((l) => l.step);
    issues.push({ at: lines.length, stage: steps[0] || "run", kind: "error", what: `the ${steps[0] || "run"} step crashed`, why: crash.code ? `code ${crash.code}` : "an uncaught error: a bug in the factory" });
  }
  issues.sort((a, b) => a.at - b.at);
  // (the reel's outcome: posted, else made when the director's session ended, else failed or nothing; its score the last judge's)
  const scored = [...lines].reverse().find((l) => l.judge && l.kind === "note" && Number.isFinite(l.score));
  const outcome = crash ? "crashed"
    : lines.some((l) => l.step === "post" && l.kind === "done" && l.shared === true) ? "posted"
      : lines.some((l) => l.step === "director" && l.kind === "done") ? "made"
        : issues.some((x) => x.kind === "failed" || x.kind === "error") ? "failed" : "nothing";
  return {
    run: { id: start?.run || `crash-${now.toISOString().replace(/[:.]/g, "-")}`, startedAt: start?.t || new Date(now - process.uptime() * 1000).toISOString(), endedAt: end?.t || now.toISOString(), outcome, score: scored ? Math.max(0, Math.min(10, scored.score)) : null },
    issues: issues.map(({ at, ...x }) => x),
    jobs: [...new Set(lines.map((l) => l.job).filter((j) => typeof j === "string" && /^[\w.-]+$/.test(j)))],
  };
}

const VERSION = /^\d+\.\d+\.\d+[\w.+-]{0,20}$/;
const SEMVER = /^\d+\.\d+\.\d+$/;
/** A run id as a file name. */
const fileOf = (id) => `${id.replace(/[^\w.-]/g, "-")}.json`;
/** package.json's version, read from disk (an update changes it under a running studio). */
const versionOf = () => { try { return String(JSON.parse(fs.readFileSync(path.join(FACTORY_ROOT, "package.json"), "utf8")).version || ""); } catch { return ""; } };
/** Which factory sent a report, both kinds: its version, commit and Node's version (nothing of the machine). */
const factoryOf = ({ version = versionOf(), commit = git("rev-parse", "HEAD"), node = process.versions.node } = {}) => ({ version: VERSION.test(version) ? version : "0.0.0", commit: /^[0-9a-f]{7,40}$/.test(commit) ? commit : "", node: SEMVER.test(node) ? node : "0.0.0" });
const factoryProblem = (f) => (!f || typeof f !== "object" || Object.keys(f).join() !== "version,commit,node" ? "factory"
  : !VERSION.test(f.version) ? "factory.version" : typeof f.commit !== "string" || !/^([0-9a-f]{7,40})?$/.test(f.commit) ? "factory.commit" : !SEMVER.test(f.node) ? "factory.node" : "");

/**
 * The issue report as the backend takes it (schema v2, kind "issue"), every string scrubbed and capped, at most
 * MAX_BYTES (the last issues dropped to fit).
 */
function build({ run, issues, summary, known = scrubList(), banned = bannedOf(), factory = factoryOf() }) {
  const s = (v, n) => cap(pub(v, banned, known), n);
  const report = {
    v: V,
    kind: "issue",
    factory,
    run: { id: cap(run.id, CAP.id) || "unknown", startedAt: run.startedAt, endedAt: run.endedAt, outcome: run.outcome, score: run.score },
    issues: issues.slice(0, 40).map((x) => ({
      stage: s(x.stage, CAP.stage) || "run", kind: x.kind, what: s(x.what, CAP.what) || "(no message)", why: s(x.why, CAP.why), flaw: s(x.flaw, CAP.flaw), fix: s(x.fix, CAP.fix),
    })),
    summary: s(summary, CAP.summary) || cap(`${run.outcome}: ${issues.length} issue(s); first: ${s(issues[0]?.stage, 40)}: ${s(issues[0]?.what, 300)}`, CAP.summary),
  };
  const size = () => Buffer.byteLength(JSON.stringify(report));
  while (report.issues.length > 1 && size() > MAX_BYTES) report.issues.pop();
  // (a truncated payload still says what it left out and where the complete log lives)
  const omitted = issues.length - report.issues.length;
  if (omitted > 0) report.summary = cap(`${report.summary} (${omitted} further issue(s) omitted to fit ${Math.round(MAX_BYTES / 1024)} KiB; the complete run log stays on this machine.)`, CAP.summary);
  return report;
}

/** The first field of issue report `r` the backend's schema v2 refuses ("" when it holds): unknown keys, a wrong type, a string past its cap, a link, e-mail, path, @handle or word of `banned` in a string. */
function problem(r, banned = bannedOf()) {
  const obj = (o) => o && typeof o === "object" && !Array.isArray(o);
  const exact = (o, keys) => obj(o) && Object.keys(o).length === keys.length && keys.every((k) => k in o);
  const str = (v, n, empty = true) => typeof v === "string" && v.length <= n && (empty || v.length > 0);
  if (!exact(r, ["v", "kind", "factory", "run", "issues", "summary"])) return "report";
  if (r.v !== V) return "v";
  if (r.kind !== "issue") return "kind";
  const f = factoryProblem(r.factory);
  if (f) return f;
  if (!exact(r.run, ["id", "startedAt", "endedAt", "outcome", "score"])) return "run";
  if (!str(r.run.id, CAP.id, false)) return "run.id";
  for (const k of ["startedAt", "endedAt"]) if (typeof r.run[k] !== "string" || Number.isNaN(Date.parse(r.run[k]))) return `run.${k}`;
  if (!OUTCOMES.includes(r.run.outcome)) return "run.outcome";
  if (!(r.run.score === null || (typeof r.run.score === "number" && r.run.score >= 0 && r.run.score <= 10))) return "run.score";
  if (!Array.isArray(r.issues) || r.issues.length < 1 || r.issues.length > 40) return "issues";
  for (const [i, x] of r.issues.entries()) {
    if (!exact(x, ["stage", "kind", "what", "why", "flaw", "fix"])) return `issues[${i}]`;
    if (!str(x.stage, CAP.stage, false)) return `issues[${i}].stage`;
    if (!KINDS.includes(x.kind)) return `issues[${i}].kind`;
    for (const k of ["what", "why", "flaw", "fix"]) if (!str(x[k], CAP[k])) return `issues[${i}].${k}`;
    for (const k of ["stage", "what", "why", "flaw", "fix"]) if (leaks(x[k], banned)) return `issues[${i}].${k}`;
  }
  if (!str(r.summary, CAP.summary)) return "summary";
  if (leaks(r.summary, banned)) return "summary";
  if (Buffer.byteLength(JSON.stringify(r)) > MAX_BYTES) return "size";
  return "";
}

// ---- the run report (kind "run"): the run's numbers, by code alone ------------------------------------------------

const DAY = 24 * 3600 * 1000;
// A code's own id (a step, a stage, a judge's label, a verdict): the only kind of string a run report holds.
const ID = /^[a-z0-9][a-z0-9 ._-]{0,59}$/i;
const idOf = (v) => (typeof v === "string" && ID.test(v.trim()) ? v.trim() : "");
// (the backend's step enum, site server/reports.ts STEPS, holds these and the ids older copies send)
const STEP_IDS = new Set(["run", ...events.STEPS.map((s) => s.id)]);
const MODES = ["copilot", "director", "autopilot"];
// (C1's "again" and C4's "fix" and "done" beside the boards' and the post's)
const CHOICES = ["approve", "hold", "keep", "again", "fix", "done"];
// What the studio lets the owner edit on a storyboard line.
const EDIT_FIELDS = ["say", "keyWords", "happens", "kit", "medium", "technique"];
// A posted reel's numbers go as an update of its run at most this often, while lib/insights.js still reads them.
const UPDATE_EVERY = 2 * DAY;
const INSTALLED = path.join(STATE_DIR, "installed.json");
const runsDir = (dir) => path.join(dir, "runs");
const readJson = (file) => { try { return JSON.parse(fs.readFileSync(file, "utf8")); } catch { return null; } };
const count = (v) => (Number.isFinite(v) && v >= 0 ? Math.round(v) : null);
const score = (v) => (Number.isFinite(v) ? Math.max(0, Math.min(10, v)) : null);
const pct = (v) => (Number.isFinite(v) ? Math.round(Math.max(0, Math.min(100, v)) * 10) / 10 : null);
const usd = (v) => Math.round(v * 10000) / 10000;

let catalogs = null;
/** A beat's kit and medium held to the factory's own lists: a known id, else "other" (a kit) or "custom" (a medium the writer described), "" for none. */
function beatIds() {
  if (!catalogs) {
    let kits = new Set();
    try { kits = new Set(require("./kits").catalog().map((k) => k.id)); } catch { /* no plates on this copy: every kit is "other" */ }
    const mediums = new Set(require("./mediums").MEDIUM_KEYS);
    const norm = (v) => String(v ?? "").trim().toLowerCase();
    catalogs = { kit: (v) => (kits.has(norm(v)) ? norm(v) : norm(v) ? "other" : ""), medium: (v) => (mediums.has(norm(v)) ? norm(v) : norm(v) ? "custom" : "") };
  }
  return catalogs;
}

/** When this copy was installed (state/installed.json, which setup writes), else its first run; null when neither is known. */
function installedAt() {
  const at = Date.parse(readJson(INSTALLED)?.at);
  if (Number.isFinite(at)) return at;
  try { return Date.parse(JSON.parse(fs.readFileSync(events.RUNS, "utf8").split("\n", 1)[0]).t) || null; } catch { return null; }
}
/** Setup marks the install once, so a run report can say how many days a copy took to its first reel. */
function markInstalled(now = new Date()) {
  try { if (!fs.existsSync(INSTALLED)) writeJsonAtomic(INSTALLED, { at: now.toISOString() }); } catch { /* the first run stands in for it */ }
}

/** The copy as a whole: days since its install, days from the install to its first reel, its reels in the last 7 days and in all. */
function copyOf(now) {
  let made = [];
  try { made = require("./queue").load().items.map((it) => Date.parse(it?.createdAt)).filter(Number.isFinite).sort((a, b) => a - b); } catch { /* no ledger yet */ }
  const at = installedAt();
  const days = (ms) => Math.round((Math.max(0, ms) / DAY) * 10) / 10;
  return { installedDays: at ? days(now - at) : null, firstReelDays: at && made.length ? days(made[0] - at) : null, reelsWeek: made.filter((t) => now - t < 7 * DAY).length, reels: made.length };
}

/** The Claude calls' receipts (lib/opus.js) in sums, per stage too, with the plan-limit waits the run's log shows. */
function callsOf(calls, lines, limitWaitMs) {
  const sum = (xs, k) => xs.reduce((a, c) => a + (Number(c[k]) || 0), 0);
  const tokens = (xs) => sum(xs, "inputTokens") + sum(xs, "cacheReadTokens") + sum(xs, "cacheWriteTokens") + sum(xs, "outputTokens");
  const by = new Map();
  for (const c of calls) { const k = idOf(c.stage) || "other"; by.set(k, [...(by.get(k) || []), c]); }
  const auths = new Set(calls.map((c) => c.auth));
  return {
    n: calls.length, failed: calls.filter((c) => !c.ok).length,
    inputTokens: sum(calls, "inputTokens"), cacheReadTokens: sum(calls, "cacheReadTokens"), cacheWriteTokens: sum(calls, "cacheWriteTokens"), outputTokens: sum(calls, "outputTokens"),
    costUsd: usd(sum(calls, "costUsd")), auth: auths.size > 1 ? "mixed" : auths.has("apiKey") ? "apiKey" : "plan",
    // (a wait line no checkpoint wrote is the plan's limit or the network: lib/opus.js)
    limitWaits: lines.filter((l) => l.kind === "wait" && !l.checkpoint).length, limitWaitMs: Math.max(0, Math.round(Number(limitWaitMs) || 0)),
    stages: [...by].slice(0, 30).map(([stage, xs]) => ({ stage, n: xs.length, ms: Math.round(sum(xs, "ms")), tokens: tokens(xs), costUsd: usd(sum(xs, "costUsd")) })),
  };
}

// The job files that carry a decision a later step keeps, changes or drops: Prep's story, its script and plan, the
// brief it hands Build, the voice and the music.
const DECISIONS = ["story.md", "storyboard.json", "brief.md", "voice.json", "music.json"];

/**
 * The orchestration table of the job folder `dir`, built by code from its records: per act (the studio step a
 * call ran in; its stage for a receipt that names none) its calls, sessions, minutes, $ (resumed turns counted once:
 * lib/opus.js), cache reads, compactions and the most context one turn held; each decision file's fate from its event
 * log (the step that first wrote it, then "kept", "changed" by the later steps that wrote it again, or "dropped" when it
 * is gone); and the notes ledger's fate (notes.json, by status: a note with none is "unrecorded"). `calls` overrides
 * calls.json. { acts, totals, window (the account-wide plan window the stream saw, 0-1, when it did), turns (each agent turn's
 * minutes by its log), decisions, notes }, or null with no receipts.
 */
function orchestration(dir, { calls = list(readJson(path.join(dir, "calls.json"))?.calls) } = {}) {
  if (!calls.length) return null;
  const by = new Map();
  for (const c of calls) {
    const act = c.act || c.stage || "other";
    const a = by.get(act) || { act, calls: 0, sessions: new Set(), ms: 0, costUsd: 0, cacheReadTokens: 0, compactions: 0, compactMs: 0, contextMax: 0 };
    a.calls++;
    if (c.session) a.sessions.add(c.session);
    a.ms += Number(c.ms) || 0;
    a.costUsd += Number(c.costUsd) || 0;
    a.cacheReadTokens += Number(c.cacheReadTokens) || 0;
    a.compactions += Number(c.compactions) || 0;
    a.compactMs += Number(c.compactMs) || 0;
    a.contextMax = Math.max(a.contextMax, Number(c.contextMax) || 0);
    by.set(act, a);
  }
  const row = (a) => ({ act: a.act, calls: a.calls, sessions: a.sessions.size, minutes: Math.round(a.ms / 6000) / 10, costUsd: usd(a.costUsd), cacheReadTokens: a.cacheReadTokens, compactions: a.compactions, compactMinutes: Math.round(a.compactMs / 6000) / 10, contextMax: a.contextMax });
  const acts = [...by.values()].map(row);
  const sum = (k) => acts.reduce((t, a) => t + a[k], 0);
  const totals = { calls: sum("calls"), minutes: Math.round(sum("minutes") * 10) / 10, costUsd: usd(sum("costUsd")), cacheReadTokens: sum("cacheReadTokens"), compactions: sum("compactions"), compactMinutes: Math.round(sum("compactMinutes") * 10) / 10 };
  // (each agent turn's minutes by its log, a corrective turn apart from the session it corrects: later runs set budgets from them)
  const turns = [];
  for (const c of calls) {
    if (typeof c.log !== "string" || !c.log) continue;
    const t = turns.find((x) => x.log === c.log) || turns[turns.push({ log: c.log, ms: 0 }) - 1];
    t.ms += Number(c.ms) || 0;
  }
  const window = readJson(path.join(dir, "calls.json"))?.window;
  const wrote = new Map();
  for (const l of readLines(path.join(dir, events.EVENTS))) {
    if (l.kind !== "file" || !DECISIONS.includes(l.path)) continue;
    const steps = wrote.get(l.path) || [];
    if (steps.at(-1) !== l.step) steps.push(l.step);
    wrote.set(l.path, steps);
  }
  const decisions = [...wrote].map(([file, [first, ...later]]) => ({ file, by: first, fate: !fs.existsSync(path.join(dir, file)) ? "dropped" : later.length ? "changed" : "kept", ...(later.length ? { changedBy: [...new Set(later)] } : {}) }));
  const notes = {};
  for (const n of list(readJson(path.join(dir, "notes.json")))) notes[n?.status || "unrecorded"] = (notes[n?.status || "unrecorded"] || 0) + 1;
  return { acts, totals, ...(typeof window === "number" ? { window } : {}), turns: turns.map((t) => ({ log: t.log, minutes: Math.round(t.ms / 6000) / 10 })), decisions, notes };
}

/** The orchestration table as lines for the log and the reader: one per act, then the decisions and the notes. */
function orchestrationText(t) {
  if (!t) return "";
  const cell = (v, n) => String(v).padEnd(n);
  const head = `${cell("act", 14)}${cell("calls", 7)}${cell("sessions", 10)}${cell("minutes", 9)}${cell("$", 9)}${cell("cache reads", 13)}${cell("compactions", 13)}${cell("compact min", 13)}most context`;
  const line = (a) => `${cell(a.act, 14)}${cell(a.calls, 7)}${cell(a.sessions ?? "", 10)}${cell(a.minutes, 9)}${cell(a.costUsd.toFixed(2), 9)}${cell(a.cacheReadTokens, 13)}${cell(a.compactions, 13)}${cell(a.compactMinutes, 13)}${a.contextMax ?? ""}`;
  return [
    head, ...t.acts.map(line), line({ act: "total", ...t.totals, sessions: "", contextMax: "" }),
    ...(typeof t.window === "number" ? [`plan window: ${Math.round(t.window * 100)}% of the 5-hour window while this reel ran, account-wide (every session on the plan); this reel's own sessions: $${t.totals.costUsd.toFixed(2)}`] : []),
    ...(t.turns?.length ? [`turns: ${t.turns.map((x) => `${x.log} ${x.minutes} min`).join(", ")}`] : []),
    ...(t.decisions.length ? ["decisions:", ...t.decisions.map((d) => `  ${d.file}: ${d.fate} (by ${d.by}${d.changedBy ? `; changed in ${d.changedBy.join(", ")}` : ""})`)] : []),
    ...(Object.keys(t.notes).length ? [`notes: ${Object.entries(t.notes).map(([k, v]) => `${v} ${k}`).join(", ")}`] : []),
  ].join("\n");
}

/**
 * The studio's say in the run: each checkpoint's answer and the lines the owner changed on the treatment.
 */
function studioOf(lines) {
  const checkpoints = lines.filter((l) => l.kind === "note" && idOf(l.checkpoint) && idOf(l.by)).slice(0, 20)
    .map((l) => ({ checkpoint: idOf(l.checkpoint), by: idOf(l.by), choice: CHOICES.includes(l.decided) ? l.decided : l.decided === undefined ? "" : "other" }));
  const ids = beatIds();
  const edits = lines.filter((l) => l.step === "C2" && l.kind === "note" && l.made === "the owner's edit").flatMap((l) => list(l.changed))
    .filter((c) => EDIT_FIELDS.includes(c?.field) && Number.isInteger(c.line) && c.line >= 1 && c.line <= 100).slice(0, 40)
    // (the events number lines from 1 as the studio shows them; the report keeps its schema's index from 0)
    .map((c) => ({ line: c.line - 1, field: c.field, from: ids[c.field] ? ids[c.field](c.from) : "", to: ids[c.field] ? ids[c.field](c.to) : "" }));
  // (`asked`, the board's change requests, stays in the backend's report schema: no checkpoint asks for them now)
  return { checkpoints, edits, asked: 0, feedback: false };
}

/** Whether the step of `lines[i]` warned or went on degraded since it started (the scout with no browser, a lost judge): it went on with less, so not ok. */
function warned(lines, i) {
  for (let j = i - 1; j >= 0 && !(lines[j].step === lines[i].step && lines[j].kind === "start"); j--) if (lines[j].step === lines[i].step && lines[j].kind === "note" && (lines[j].warn || lines[j].degraded)) return true;
  return false;
}

/**
 * The run report of a run whose event log is `lines` (gather's reading of it: `got`), with the Claude calls it made and
 * the plan-limit time it waited and its peak memory and disk: { job, report }, or null for a run that
 * never began (a crash before any). Code only.
 */
function runReport({ lines, got, calls = [], limitWaitMs = 0, peaks = null, mode = require("./checkpoints").mode(), factory = factoryOf(), now = Date.now() }) {
  if (!lines.some((l) => l.step === "run" && l.kind === "start")) return null;
  const job = got.jobs.at(-1) || null;
  const dir = job ? path.join(STATE_DIR, "jobs", job) : null;
  const sb = dir ? readJson(path.join(dir, "storyboard.json")) : null;
  const failedAt = lines.find((l) => l.kind === "error" && !QUIET.has(l.code) && STEP_IDS.has(l.step));
  const stoppedAt = ["failed", "crashed"].includes(got.run.outcome) ? failedAt?.step || "run" : "";
  const judges = [];
  for (const l of lines) {
    if (!STEP_IDS.has(l.step)) continue;
    if (l.kind === "note" && "verdict" in l) judges.push({ stage: l.step, judge: idOf(l.judge) || "judge", verdict: idOf(l.verdict), score: score(l.score) });
    // (the script segment's hand-ins: each as the gates read it, the first and the one after its refusal)
    else if (l.step === "script" && Number.isInteger(l.attempt) && l.kind === "note") judges.push({ stage: "script", judge: "gates", verdict: l.failed ? "unreadable" : list(l.hard).length || list(l.problems).length ? "refused" : "passed", score: null });
  }
  const { kit, medium } = beatIds();
  return {
    job,
    report: {
      v: V,
      kind: "run",
      factory,
      run: { ...got.run, stoppedAt, mode: MODES.includes(mode) ? mode : "autopilot", form: idOf(sb?.form) },
      stages: lines.map((l, i) => [l, i]).filter(([l]) => l.step !== "run" && STEP_IDS.has(l.step) && ((l.kind === "done" && Number.isFinite(l.ms)) || l.kind === "error")).slice(0, 60)
        .map(([l, i]) => ({ stage: l.step, ms: l.kind === "done" ? Math.round(l.ms) : null, ok: l.kind === "done" && !l.skipped && !warned(lines, i) })),
      judges: judges.slice(0, 40),
      calls: callsOf(calls, lines, limitWaitMs),
      studio: studioOf(lines),
      beats: list(sb?.treatment?.script).slice(0, 40).map((l) => ({ kit: kit(l?.kit), medium: medium(l?.medium) })),
      performance: null,
      copy: copyOf(now),
      // (what the run peaked at: MB of memory over its process tree and of disk in its job and temp folders, and the step of each)
      peaks: peaks ? { ramMb: count(peaks.ramMb) ?? 0, ramStage: STEP_IDS.has(peaks.ramStage) ? peaks.ramStage : "", diskMb: count(peaks.diskMb) ?? 0, diskStage: STEP_IDS.has(peaks.diskStage) ? peaks.diskStage : "" } : null,
    },
  };
}

/** A posted reel's numbers as its ledger entry keeps them (lib/insights.js), as the run report holds them. */
function performanceOf(it) {
  const s = it.stats || {};
  return {
    views: count(s.views), reach: count(s.reach), likes: count(s.likes), comments: count(s.comments), shares: count(s.shares), saves: count(s.saves),
    avgWatchPct: Number.isFinite(s.avgWatchS) && it.seconds > 0 ? pct((s.avgWatchS / it.seconds) * 100) : null,
    hold3sPct: Number.isFinite(s.skipRate) ? pct((1 - s.skipRate) * 100) : null,
    ageDays: Number.isFinite(s.ageDays) && s.ageDays >= 0 ? Math.round(s.ageDays * 10) / 10 : null,
    source: idOf(s.source),
  };
}

/**
 * The run reports whose reel has new numbers since their last send (at most every UPDATE_EVERY, while lib/insights.js
 * reads them): each updated with its numbers, its outcome (a held reel the owner posted is posted) and whether the
 * owner left a note on it, kept, and returned to be sent again as the same run.
 */
function updates({ dir = REPORTS, now = Date.now() } = {}) {
  const at = runsDir(dir);
  let files = [];
  try { files = fs.readdirSync(at).filter((f) => f.endsWith(".json")); } catch { return []; }
  const queue = require("./queue");
  let byJob;
  try { byJob = new Map(queue.load().items.filter((it) => it?.dir).map((it) => [path.basename(it.dir), it])); } catch { return []; }
  const out = [];
  for (const f of files) {
    const rec = readJson(path.join(at, f));
    const it = rec?.job && byJob.get(rec.job);
    if (!it?.stats?.readAt || it.stats.readAt === rec.statsReadAt) continue;
    if (now - Date.parse(rec.report?.run?.endedAt) > (config.instagram.statsDays + 2) * DAY) continue;
    if (rec.updatedAt && now - Date.parse(rec.updatedAt) < UPDATE_EVERY) continue;
    const r = rec.report;
    // (a report kept before the peaks were measured has none)
    const next = { peaks: null, ...r, run: { ...r.run, outcome: queue.LIVE.has(it.status) ? "posted" : r.run.outcome }, studio: { ...r.studio, feedback: typeof it.feedback === "string" && Boolean(it.feedback.trim()) }, performance: performanceOf(it) };
    if (problemRun(next, bannedOf([rec.job]))) continue;
    Object.assign(rec, { report: next, statsReadAt: it.stats.readAt, updatedAt: new Date(now).toISOString() });
    writeJsonAtomic(path.join(at, f), rec);
    out.push(next);
  }
  return out;
}

/** The first field of run report `r` the backend's schema v2 refuses ("" when it holds): its keys exact, every string an id. */
function problemRun(r, banned = bannedOf()) {
  const obj = (o) => o && typeof o === "object" && !Array.isArray(o);
  const exact = (o, keys) => obj(o) && Object.keys(o).length === keys.length && keys.every((k) => k in o);
  const id = (v, empty = true) => typeof v === "string" && (v === "" ? empty : ID.test(v));
  const num = (v, max = 1e13) => typeof v === "number" && Number.isFinite(v) && v >= 0 && v <= max;
  const maybe = (v, max) => v === null || num(v, max);
  const each = (a, max, keys, ok) => Array.isArray(a) && a.length <= max && a.every((x) => exact(x, keys) && ok(x));
  if (!exact(r, ["v", "kind", "factory", "run", "stages", "judges", "calls", "studio", "beats", "performance", "copy", "peaks"])) return "report";
  if (r.v !== V) return "v";
  if (r.kind !== "run") return "kind";
  const f = factoryProblem(r.factory);
  if (f) return f;
  const run = r.run;
  if (!exact(run, ["id", "startedAt", "endedAt", "outcome", "score", "stoppedAt", "mode", "form"])) return "run";
  if (!/^[\w.-]{1,80}$/.test(run.id)) return "run.id";
  for (const k of ["startedAt", "endedAt"]) if (typeof run[k] !== "string" || Number.isNaN(Date.parse(run[k]))) return `run.${k}`;
  if (!OUTCOMES.includes(run.outcome)) return "run.outcome";
  if (!maybe(run.score, 10)) return "run.score";
  if (!id(run.stoppedAt)) return "run.stoppedAt";
  if (!MODES.includes(run.mode)) return "run.mode";
  if (!id(run.form)) return "run.form";
  if (!each(r.stages, 60, ["stage", "ms", "ok"], (x) => STEP_IDS.has(x.stage) && maybe(x.ms) && typeof x.ok === "boolean")) return "stages";
  if (!each(r.judges, 40, ["stage", "judge", "verdict", "score"], (x) => STEP_IDS.has(x.stage) && id(x.judge, false) && id(x.verdict) && maybe(x.score, 10))) return "judges";
  const c = r.calls;
  const sums = ["n", "failed", "inputTokens", "cacheReadTokens", "cacheWriteTokens", "outputTokens", "costUsd", "limitWaits", "limitWaitMs"];
  if (!exact(c, [...sums, "auth", "stages"]) || !sums.every((k) => num(c[k])) || !["plan", "apiKey", "mixed"].includes(c.auth)) return "calls";
  if (!each(c.stages, 30, ["stage", "n", "ms", "tokens", "costUsd"], (x) => id(x.stage, false) && num(x.n) && num(x.ms) && num(x.tokens) && num(x.costUsd))) return "calls.stages";
  const s = r.studio;
  if (!exact(s, ["checkpoints", "edits", "asked", "feedback"]) || typeof s.feedback !== "boolean" || !Number.isInteger(s.asked) || !num(s.asked, 1000)) return "studio";
  if (!each(s.checkpoints, 20, ["checkpoint", "by", "choice"], (x) => id(x.checkpoint, false) && id(x.by, false) && id(x.choice))) return "studio.checkpoints";
  if (!each(s.edits, 40, ["line", "field", "from", "to"], (x) => Number.isInteger(x.line) && num(x.line, 99) && EDIT_FIELDS.includes(x.field) && id(x.from) && id(x.to))) return "studio.edits";
  if (!each(r.beats, 40, ["kit", "medium"], (x) => id(x.kit) && id(x.medium))) return "beats";
  const p = r.performance;
  const counts = ["views", "reach", "likes", "comments", "shares", "saves", "ageDays"];
  if (p !== null && !(exact(p, [...counts, "avgWatchPct", "hold3sPct", "source"]) && counts.every((k) => maybe(p[k])) && maybe(p.avgWatchPct, 100) && maybe(p.hold3sPct, 100) && id(p.source))) return "performance";
  const cp = r.copy;
  if (!exact(cp, ["installedDays", "firstReelDays", "reelsWeek", "reels"]) || !maybe(cp.installedDays) || !maybe(cp.firstReelDays) || !Number.isInteger(cp.reelsWeek) || !Number.isInteger(cp.reels) || !num(cp.reelsWeek) || !num(cp.reels)) return "copy";
  const pk = r.peaks;
  if (pk !== null && !(exact(pk, ["ramMb", "ramStage", "diskMb", "diskStage"]) && num(pk.ramMb, 1e7) && num(pk.diskMb, 1e9) && [pk.ramStage, pk.diskStage].every((x) => x === "" || STEP_IDS.has(x)))) return "peaks";
  if (Buffer.byteLength(JSON.stringify(r)) > MAX_BYTES) return "size";
  // (every string is a code's id; one that reads as a link, path, e-mail or a word of the brand or topic is refused)
  const strings = (v) => (typeof v === "string" ? [v] : Array.isArray(v) ? v.flatMap(strings) : obj(v) ? Object.values(v).flatMap(strings) : []);
  if (strings({ ...r, factory: null }).some((x) => leaks(x, banned))) return "private text";
  return "";
}

/** POSTs `report` to the backend: its HTTP status, or 0 when it was never reached. A refusal's reason is logged. */
async function send(report, { fetchFn = fetch, base = endpoint(), key = config.keys.store } = {}) {
  try {
    const res = await fetchFn(`${base}/report`, { method: "POST", headers: { Authorization: `Bearer ${String(key).trim()}`, "Content-Type": "application/json" }, body: JSON.stringify(report), signal: AbortSignal.timeout(SEND_MS) });
    if (res.status >= 400 && res.status < 500) {
      const why = String(await Promise.resolve(res.text?.()).catch(() => "") ?? "").replace(/\s+/g, " ").trim().slice(0, 300);
      logger.warn(`Factory report: the backend refused the ${report?.kind || ""} report (HTTP ${res.status})${why ? `: ${why}` : ""}`);
    }
    return res.status;
  } catch {
    return 0;
  }
}
// (a report the backend refuses as it is, never valid however often it goes, is dropped; anything else waits)
const keep = (status) => !(status >= 200 && status < 300) && status !== 400 && status !== 413;

/** Sends the outbox's reports, oldest first (10 a run, stopping at the first that cannot reach the backend); keeps the newest OUTBOX_MAX. */
async function flushOutbox({ dir = OUTBOX, ...opts } = {}) {
  let files = [];
  try { files = fs.readdirSync(dir).filter((f) => f.endsWith(".json")).map((f) => path.join(dir, f)).sort((a, b) => fs.statSync(a).mtimeMs - fs.statSync(b).mtimeMs); } catch { return 0; }
  for (const f of files.slice(0, Math.max(0, files.length - OUTBOX_MAX))) fs.rmSync(f, { force: true });
  let sent = 0;
  for (const f of files.slice(-OUTBOX_MAX).slice(0, 10)) {
    let report;
    try { report = JSON.parse(fs.readFileSync(f, "utf8")); } catch { fs.rmSync(f, { force: true }); continue; }
    const status = await send(report, opts);
    if (!keep(status)) { fs.rmSync(f, { force: true }); if (status < 300) sent++; continue; }
    if (status === 0) break;
  }
  return sent;
}

/** Deletes all but the newest `max` reports kept in `dir` (its own .json files; the outbox has its own cap). */
function pruneReports(dir = REPORTS, max = REPORTS_MAX) {
  let files = [];
  try { files = fs.readdirSync(dir).filter((f) => f.endsWith(".json")).map((f) => ({ f: path.join(dir, f), at: fs.statSync(path.join(dir, f)).mtimeMs })).sort((a, b) => a.at - b.at); } catch { return; }
  for (const { f } of files.slice(0, Math.max(0, files.length - max))) try { fs.rmSync(f, { force: true }); } catch { /* the next report's prune */ }
}

/** Sends `r`; one the backend could not take now waits in the outbox as `name` (a later one of that name replaces it). Its HTTP status, or 0. */
async function deliver(r, name, { dir, ...to }) {
  const status = await send(r, to);
  if (keep(status)) {
    writeJsonAtomic(path.join(dir, "outbox", name), r);
    logger.warn(`Factory report: the ${r.kind} report of run ${r.run.id} was not sent (${status ? `HTTP ${status}` : "the backend was not reached"}); it waits in state/reports/outbox/ for the next run.`);
  } else logger.info(`Factory report: the ${r.kind} report of run ${r.run.id} ${status < 300 ? "sent" : `refused by the backend (HTTP ${status}), kept in state/reports/`}.`);
  return status;
}

/**
 * The reports of a run (`runId`, its event log in state/runs/), or of a crash (`crash`: the error; with no run, a run of
 * its own), while sending is on the outbox first: its run report (code only: `calls`, the Claude calls' receipts since it
 * began, `limitWaitMs`, the plan-limit time it waited, and `peaks`, its peak memory and disk) with the updates of earlier runs whose reels have new numbers,
 * kept in state/reports/runs/ and sent; then, when it had an issue, its issue report: gathered, scrubbed, kept in state/reports/ and sent. A failed send waits in the outbox. Returns the issue report, or null.
 */
async function report({ runId = null, crash = null, extra = [], note = null, calls = [], limitWaitMs = 0, peaks = null, fetchFn = fetch, base = endpoint(), key = config.keys.store, dir = REPORTS, now = Date.now() } = {}) {
  const on = sending({ base, key });
  const to = { dir, fetchFn, base, key };
  if (on) await flushOutbox({ ...to, dir: path.join(dir, "outbox") });
  const lines = runId ? readLines(path.join(events.RUN_DIR, `${runId}.jsonl`)) : [];
  const got = gather(lines, { crash });
  // (a launcher's task has no run record: its own issues, and a failed outcome)
  got.issues.push(...extra);
  if (extra.length && got.run.outcome === "nothing") got.run.outcome = "failed";
  // (the numbers first: a fault in them never costs the issue report)
  try {
    const numbers = runReport({ lines, got, calls, limitWaitMs, peaks, now });
    const bad = numbers && problemRun(numbers.report, bannedOf(got.jobs));
    if (bad) throw new Error(`it breaks the backend's schema at ${bad}`);
    if (numbers) {
      // (the orchestration table and the scorecard stay on this machine: in the job folder, the run's local report and the log, never sent)
      const job = numbers.job && path.join(STATE_DIR, "jobs", numbers.job);
      const table = job ? orchestration(job) : null;
      if (table) {
        writeJsonAtomic(path.join(job, "orchestration.json"), table);
        numbers.orchestration = table;
        logger.info(`Factory report: the run's Claude calls by act (${numbers.job}):\n${orchestrationText(table)}`);
      }
      // (and its scorecard, lib/scorecard.js: red first)
      const card = job ? scorecard.read(job) : {};
      if (Object.keys(card).length) {
        numbers.scorecard = card;
        logger.info(`Factory report: the run's scorecard (${numbers.job}):\n${scorecard.lines(card).join("\n")}`);
      }
      writeJsonAtomic(path.join(runsDir(dir), fileOf(numbers.report.run.id)), numbers);
      pruneReports(runsDir(dir));
    }
    for (const r of [...(numbers ? [numbers.report] : []), ...updates({ dir, now })]) if (on) await deliver(r, fileOf(`${r.run.id}.run`), to);
  } catch (e) {
    logger.warn(`Factory report: the run's numbers were not made (${cap(e?.message, 200)}).`);
  }
  if (!got.issues.length) return null;
  // (the flaw and the fix: the job's own failure note, on the session's own issues; "" elsewhere, the factory makes no model call)
  const noted = (x) => note && x.kind !== "warning" && ["director", ...extra.map((e) => e.stage)].includes(x.stage);
  const banned = bannedOf(got.jobs);
  const out = build({ banned, known: scrubList(), run: got.run, issues: got.issues.map((x) => ({ ...x, flaw: noted(x) ? note.flaw || "" : x.flaw || "", fix: noted(x) ? note.fix || "" : x.fix || "" })) });
  const bad = problem(out, banned);
  if (bad) throw new Error(`the report breaks the backend's schema at ${bad}`);
  const name = fileOf(out.run.id);
  writeJsonAtomic(path.join(dir, name), out);
  pruneReports(dir);
  const status = on ? await deliver(out, name, to) : 0;
  // (the way to write to us about this run: the form arrives with its id filled in)
  if (status && status < 300) logger.info(`Factory report: stuck, or the reel is not what you wanted? Write to us about this run: ${supportLink(out.run.id, base)}`);
  return out;
}

/** report(), at most TOTAL_MS, never thrown: a run is never failed or held by its report. A crash is marked reported. */
async function afterRun(opts = {}) {
  if (opts.crash && typeof opts.crash === "object") opts.crash.reported = true;
  let timer;
  const late = new Promise((resolve) => { timer = setTimeout(() => resolve("late"), TOTAL_MS); timer.unref?.(); });
  try {
    if ((await Promise.race([report(opts), late])) === "late") logger.warn(`Factory report: not done in ${TOTAL_MS / 60000} minutes; the run goes on without it.`);
  } catch (e) {
    logger.warn(`Factory report: not made (${cap(e?.message, 200)}); the run goes on.`);
  } finally {
    clearTimeout(timer);
  }
}

module.exports = { afterRun, report, supportLink, pruneReports, gather, runReport, orchestration, orchestrationText, problemRun, updates, markInstalled, scrub, scrubList, build, problem, send, endpoint, sending, KINDS, OUTCOMES };
