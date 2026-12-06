/**
 * The run's event log, read by the studio (lib/studio/): each step of a reel appends one JSON line as it starts,
 * ends, says something worth showing, waits or fails, { t, step, kind: "start"|"done"|"file"|"note"|"wait"|"error",
 * ... }, and a "file" line for each file it wrote in the job folder (its path from the job, found by a look at the
 * folder at each line: no write site has to say so). A run's lines go to state/runs/<run>.jsonl, which the studio
 * tails live; once the reel has its job folder they go to <job>/events.jsonl too, after the run's lines from before
 * it, so the job keeps its own record. state/runs.jsonl lists the runs: started (who started it, its pid), the job
 * each made, ended.
 *
 * Every write is best-effort: an error is logged once and never reaches the run, and a line costs one small append.
 * Outside a run and a job (a test) nothing is written.
 */
const fs = require("fs");
const path = require("path");
const crypto = require("crypto");
const { STATE_DIR } = require("./util/paths");
const { logger } = require("./util/log");

const RUNS = path.join(STATE_DIR, "runs.jsonl");
const RUN_DIR = path.join(STATE_DIR, "runs");
const EVENTS = "events.jsonl";

/**
 * The steps of a reel in order, as a make logs them: the preflight (lib/make.js: a make its pre-checks stop), the director
 * session (lib/directorSession.js direct), the owner's checkpoints it asks at (lib/checkpoints.js through the ask verb: C1 the
 * direction, C2 the script, C4 the film) and the post (lib/index.js publishNow). The ids every line's `step` is
 * one of, but "run".
 */
const STEPS = [
  ["preflight", "Preflight"], ["director", "Director"], ["C1", "Your pick"], ["C2", "Your script"], ["C4", "Your film"],
  ["post", "Post"],
].map(([id, title]) => ({ id, title }));

// This process's run ({ id, file }), its job folder, the steps open (step -> started ms, innermost last), the lines
// written while there was no job (copied into the next job's log), and the job's files as last seen (rel -> mtime).
let run = null;
let job = null;
const open = new Map();
let early = [];
let seen = new Map();
let warned = false;

// (a process killed mid-append leaves a tail with no newline; the next record would fuse with it and the reader
// would drop both. The prefix ends the tail first, quarantining the torn record to its own unreadable line.)
function endTail(file) {
  try {
    if (fs.statSync(file).size > 0) {
      const fd = fs.openSync(file, "r");
      try {
        const b = Buffer.alloc(1);
        fs.readSync(fd, b, 0, 1, fs.fstatSync(fd).size - 1);
        if (b[0] !== 10) return "\n";
      } finally { fs.closeSync(fd); }
    }
  } catch { /* a new file needs no repair */ }
  return "";
}

// (a job's log is written only while its folder is there: a folder removed meanwhile is never made again)
function append(file, lines, { inJob = false } = {}) {
  try {
    if (!inJob) fs.mkdirSync(path.dirname(file), { recursive: true });
    fs.appendFileSync(file, endTail(file) + lines.map((l) => `${JSON.stringify(l)}\n`).join(""));
  } catch (e) {
    if (warned) return;
    warned = true;
    try { logger.warn(`Factory: the studio's event log is not written (${e.message}); the run goes on without it.`); } catch { /* never the run's */ }
  }
}

/** The job folder's files (its agent workspaces, dot folders and this log left out), as rel -> mtime. */
function filesOf(dir) {
  const out = new Map();
  const walk = (sub, depth) => {
    let entries = [];
    try { entries = fs.readdirSync(path.join(dir, sub), { withFileTypes: true }); } catch { return; }
    for (const e of entries) {
      const rel = sub ? `${sub}/${e.name}` : e.name;
      if (e.name.startsWith(".") || (!sub && (e.name.startsWith("agent-") || e.name === EVENTS))) continue;
      if (e.isDirectory()) { if (depth < 2) walk(rel, depth + 1); continue; }
      try { out.set(rel, fs.statSync(path.join(dir, rel)).mtimeMs); } catch { /* gone meanwhile */ }
    }
  };
  walk("", 0);
  return out;
}

/** The step a file written now belongs to: the innermost open one, else the one the last line named. */
let lastStep = "run";
function write(line) {
  if (!run && !job) return;
  const lines = [];
  if (job) {
    try {
      for (const [rel, m] of filesOf(job)) {
        if (seen.get(rel) === m) continue;
        seen.set(rel, m);
        lines.push({ t: line.t, step: [...open.keys()].pop() || lastStep, kind: "file", path: rel });
      }
    } catch { /* the files are a nicety */ }
  }
  lines.push(line);
  lastStep = line.step === "run" ? lastStep : line.step;
  const named = job ? lines.map((l) => ({ ...l, job: path.basename(job) })) : lines;
  if (run) append(run.file, named);
  if (job) append(path.join(job, EVENTS), named, { inJob: true });
  else early.push(...lines);
}

/** One line of `kind` for `step`, with `data`. */
const event = (step, kind, data = {}) => {
  try { write({ t: new Date().toISOString(), step, kind, ...data }); } catch { /* never the run's */ }
};

/** A run begins (under the factory lock): `who` started it, "app", "main pipeline" or "cli"; `director`: a director session's (lib/directorSession.js). */
function begin({ who, make = false, director = false }) {
  const id = `${new Date().toISOString().replace(/[:.]/g, "-")}-${crypto.randomBytes(3).toString("hex")}`;
  run = { id, file: path.join(RUN_DIR, `${id}.jsonl`) };
  job = null;
  open.clear();
  early = [];
  lastStep = "run";
  append(RUNS, [{ t: new Date().toISOString(), kind: "start", run: id, who, pid: process.pid }]);
  // (a make, the studio's New reel, never posts: the studio's estimate leaves its posting step out)
  event("run", "start", { run: id, who, pid: process.pid, ...(make ? { make: true } : {}), ...(director ? { director: true } : {}) });
  return id;
}

/** The run ends (`data`: what it made). */
function end(data = {}) {
  if (!run) return;
  event("run", "done", data);
  append(RUNS, [{ t: new Date().toISOString(), kind: "end", run: run.id, ...data }]);
  run = null;
  job = null;
}

/** The reel's job folder from here on (null: none, for the next story's research): its log starts with the run's lines from before it. */
function setJob(dir) {
  job = dir || null;
  if (!job) {
    early = early.filter((l) => ["run", "preflight"].includes(l.step));
    return;
  }
  seen = filesOf(job);
  append(path.join(job, EVENTS), early.map((l) => ({ ...l, job: path.basename(job) })), { inJob: true });
  if (run) append(RUNS, [{ t: new Date().toISOString(), kind: "job", run: run.id, job: path.basename(job) }]);
}

// (a step is open only after its start line, and closed before its end line: the files its line finds are the
// previous step's at its start, and its own at its end)
const start = (step, data) => { open.delete(step); event(step, "start", data); open.set(step, Date.now()); };
const done = (step, data = {}) => {
  const at = open.get(step);
  open.delete(step);
  event(step, "done", { ...(at ? { ms: Date.now() - at } : {}), ...data });
};
const note = (step, data) => event(step, "note", data);
/**
 * An issue the run's report gathers (lib/debugReport.js): a stage that went on below its bar, a story that failed, a
 * post that failed. { kind: debugReport.KINDS, what, why, code?, evidence? }, as a note the studio shows nothing of.
 */
const issue = (step, { kind, what, why = "", code = "", evidence = [] }) => note(step, { issue: { kind, what: String(what).slice(0, 600), why: String(why).slice(0, 600), ...(code ? { code: String(code) } : {}), ...(evidence.length ? { evidence: evidence.map((x) => String(x).slice(0, 300)).slice(0, 8) } : {}) } });
const wait = (step, data) => event(step, "wait", data);

/**
 * A path that loses a stage, a gate or a whole medium (the music, the sfx or the mastering lost, the voice below its keyed
 * tiers, the vault not there at a stage's start, the product's app not captured, the gold unstudied): noted for the audit
 * (lib/audit.js) and warned. On an owner's make (node run.js --make, FACTORY_OWNER_KEY set) it stops the run at once, as a
 * stop does (opus.abortSession, code ABORTED: inside a session of its own (opus.session) that session ends and its caller
 * decides; else every session and render ends and the run is kept for the same make to pick up);
 * anywhere else the run goes on. A single asset that fails and is replaced is no such path: its warning is the audit's
 * line. A measurement that fails to run is none either: unmeasured.
 */
function degraded(step, what, why = "") {
  const d = { what: String(what).slice(0, 300), why: String(why || "").slice(0, 600) };
  note(step, { degraded: d });
  const line = `${step}: ${d.what}${d.why ? ` (${d.why})` : ""}`;
  if (!strict()) return void logger.warn(`Factory: ${line}.`);
  const stop = `STOPPED: ${line}. Fix it and run the same make again: it picks up where it stopped.`;
  logger.error(stop);
  require("./opus").abortSession(stop);
  throw Object.assign(new Error(stop), { code: "ABORTED", degraded: { step, ...d } });
}
/**
 * A measurement that failed to run: a check, a measure, a perception tool or a judge's read
 * that threw or gave nothing. A note on the run's record (a degraded path marked `measure`, so the audit and the run's
 * report carry it with its error) and a warning; the run goes on, an owner's make too, and the film and its files stay.
 */
function unmeasured(step, what, why = "") {
  const d = { what: String(what).slice(0, 300), why: String(why || "").slice(0, 600), measure: true };
  note(step, { degraded: d });
  logger.warn(`Factory: ${step}: ${d.what}${d.why ? ` (${d.why})` : ""}.`);
}
/** Whether a degraded path stops this run: an owner's make. */
const strict = () => require("./campaign").get().make === true && String(require("../config").keys.owner || "").trim() !== "";

// Every warning logged while a job is open goes into its log too (kind "warn"), so its audit lists them all; a warning
// written while one is being logged never loops back.
let warning = false;
logger.on("data", (info) => {
  if (warning || info?.level !== "warn" || !job) return;
  warning = true;
  try { event(current() || "run", "warn", { message: String(info.message || "").slice(0, 600) }); } finally { warning = false; }
});
/** The step a line written now belongs to (the innermost open one, else the last named), or null outside a run and a job. */
const current = () => (run || job ? [...open.keys()].pop() || lastStep : null);
const said = (e) => ({ message: String(e?.message || e || "").slice(0, 600), ...(e?.code ? { code: String(e.code) } : {}) });
const error = (step, e) => { open.delete(step); event(step, "error", said(e)); };
/** A failure that ended the story or the run: every step still open ends with it, the innermost first. */
const fail = (e) => { for (const step of [...open.keys()].reverse()) error(step, e); };

/** The job folder this process writes to now (or null). */
const jobDir = () => job;

module.exports = { begin, end, job: setJob, jobDir, filesOf, start, done, note, issue, wait, degraded, unmeasured, strict, current, error, fail, endTail, STEPS, RUNS, RUN_DIR, EVENTS };
