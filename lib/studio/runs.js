/**
 * What the studio reads of the runs (never writes): the run index (state/runs.jsonl, lib/events.js), the run going on
 * now (one started and not ended, whose process holds the factory lock), the ledger's recent reels, what a reel took
 * (measure: its active time over all its runs and its plan usage) and what the next one takes (estimate: the finished
 * reels' middle and range).
 */
const fs = require("fs");
const path = require("path");
const events = require("../events");
const { liveOwner } = require("../lock");

/** A JSON-lines file's records (a line that is not JSON is passed over; a missing file is none). */
function readJsonl(file) {
  let text = "";
  try { text = fs.readFileSync(file, "utf8"); } catch { return []; }
  const out = [];
  for (const line of text.split("\n")) {
    if (!line.trim()) continue;
    try { out.push(JSON.parse(line)); } catch { /* a torn line */ }
  }
  return out;
}

/** Every run in the index, newest first: { run, who, pid, startedAt, jobs, endedAt, made, live }. */
function runList(file = events.RUNS) {
  const runs = new Map();
  for (const r of readJsonl(file)) {
    if (!r.run) continue;
    const it = runs.get(r.run) || { run: r.run, jobs: [] };
    if (r.kind === "start") Object.assign(it, { who: r.who, pid: r.pid, startedAt: r.t });
    else if (r.kind === "job" && !it.jobs.includes(r.job)) it.jobs.push(r.job);
    else if (r.kind === "end") Object.assign(it, { endedAt: r.t, made: r.made || [] });
    runs.set(r.run, it);
  }
  // (a run begins and ends under the factory lock: one with no end whose process holds no lock was killed, and its
  // pid, which Windows hands on to other processes, says nothing)
  const owner = Number(liveOwner()?.pid);
  return [...runs.values()].map((r) => ({ ...r, live: !r.endedAt && Number(r.pid) > 0 && Number(r.pid) === owner })).reverse();
}

/** The run going on now, or null. */
const currentRun = (file) => runList(file).find((r) => r.live) || null;

/** The ledger's newest reels, for the home screen. */
function recentReels(items, n = 12) {
  return items.filter((it) => it.format === "reel" && it.dir)
    .sort((a, b) => String(b.createdAt || "").localeCompare(String(a.createdAt || "")))
    .slice(0, n)
    .map((it) => ({ id: it.id || it.key, title: it.title || "", status: it.status, heldBy: it.heldBy || null, reason: clip(it.reason || it.error), job: path.basename(it.dir), createdAt: it.createdAt || "", postedAt: it.postedAt || "", score: it.scores?.film?.overall ?? it.send?.final?.score ?? null, seconds: it.seconds ?? null, audience: it.audience || "", parked: it.parked?.note || "", pausedBy: it.pausedBy || null, resumeAt: it.resumeAt || null }));
}

const clip = (s, n = 240) => (String(s || "").length > n ? `${String(s).slice(0, n).replace(/\s+\S*$/, "")}...` : String(s || ""));

/** What waits on the ledger: reels held (a hold names who held it; a plain rejection waits for nothing), and reels made and not yet posted. */
const waitingReels = (items) => items.filter((it) => it.format === "reel" && (it.status === "rendered" || it.status === "unconfirmed" || (it.status === "rejected" && it.heldBy)))
  .map((it) => ({ id: it.id || it.key, title: it.title || "", job: it.dir ? path.basename(it.dir) : null, status: it.status, heldBy: it.heldBy || null, reason: clip(it.reason), approval: it.approval || null, goal: clip(it.campaign?.goal), parked: it.parked?.note || "" }));

/**
 * The director's active time in a job's log (events.jsonl), over every run of it (a pause and its resume, a stop, a plan
 * limit): each run's director step from its start to its done or error (a run killed with no end: to its last line),
 * less every wait inside it (the owner's checkpoint until its decision, a plan limit or the network until its `over`).
 * `live`: the run going on now, its open step counted to `now`. { spans: [[from, to] ms], open (counted to now), waiting,
 * phases: [{ phase (the film's step id: directorSession.js step; null once handed off), at }] }.
 */
function activeSpans(lines, { now = Date.now(), live = false } = {}) {
  const spans = [], phases = [];
  let from = null, paused = false, last = null;
  const stop = (t) => { if (from !== null && t > from) spans.push([from, t]); from = null; };
  for (const e of lines) {
    const t = Date.parse(e.t);
    if (!Number.isFinite(t)) continue;
    const run = e.step === "run" && (e.kind === "start" || e.kind === "done");
    const dirStart = e.step === "director" && e.kind === "start";
    // (a step left open by a run killed with no end stops at that run's last line)
    if (dirStart || (run && e.kind === "start")) { stop(last ?? t); paused = false; }
    if (dirStart) from = t;
    else if ((e.step === "director" && (e.kind === "done" || e.kind === "error")) || (run && e.kind === "done")) { stop(t); paused = false; }
    else if (e.kind === "wait" && !e.over) { if (from !== null) { stop(t); paused = true; } }
    else if (paused && ((e.kind === "wait" && e.over) || (e.kind === "note" && e.checkpoint && (e.decided || e.by === "note")))) { from = t; paused = false; }
    if (e.kind === "note" && e.step === "director" && "phase" in e) phases.push({ phase: e.phase, at: t });
    last = t;
  }
  const open = live && from !== null;
  if (from !== null) stop(open ? Math.max(now, from) : last);
  return { spans, open, waiting: live && paused, phases };
}
/** The active time in `spans` up to `t`. */
const activeTo = (spans, t) => spans.reduce((n, [a, b]) => n + Math.max(0, Math.min(b, t) - a), 0);

/**
 * timing: what a reel's director took (its events.jsonl only); measure: that and its plan usage (its stream).
 * What a reel's director took, measured: { activeMs (every run, its waits left out), open, waiting, at (ms: when),
 * phases: { [the film's step]: ms }, now (the step it is on), usage: { window (the 5-hour window's share used while it ran,
 * account-wide; null before the stream said), last, resetsAt, tokens, costUsd } | null }.
 */
function timing(dir, { now = Date.now(), live = false } = {}) {
  const { spans, open, waiting, phases } = activeSpans(readJsonl(path.join(dir, events.EVENTS)), { now, live });
  const end = spans.length ? spans[spans.length - 1][1] : now;
  const byPhase = {};
  phases.forEach((p, i) => { if (p.phase) byPhase[p.phase] = (byPhase[p.phase] || 0) + activeTo(spans, phases[i + 1]?.at ?? end) - activeTo(spans, p.at); });
  return { activeMs: activeTo(spans, Infinity), open, waiting, at: now, phases: byPhase, now: phases.length ? phases[phases.length - 1].phase : null };
}
function measure(dir, opts = {}) {
  let usage = null;
  try {
    const s = require("../directorSession").readStream(dir);
    if (s.calls.length || s.window) usage = { window: s.window ? +s.window.used.toFixed(3) : null, last: s.window?.last ?? null, resetsAt: s.window?.resetsAt ?? null, tokens: s.tokens, costUsd: +s.calls.reduce((n, c) => n + c.costUsd, 0).toFixed(2) };
  } catch { /* no stream: no usage */ }
  return { ...timing(dir, opts), usage };
}

const readJson = (f) => { try { return JSON.parse(fs.readFileSync(f, "utf8")); } catch { return null; } };
/** A reel that came to an end: its film made (a stopped, paused or failed one would pull the estimate down). */
const finished = (dir) => fs.existsSync(path.join(dir, "reel.mp4"));
/** The middle and the ends of `xs` (those above 0), or null with none. */
const range = (xs) => {
  const s = xs.filter((x) => Number.isFinite(x) && x > 0).sort((a, b) => a - b);
  return s.length ? { mid: s[Math.floor((s.length - 1) / 2)], lo: s[0], hi: s[s.length - 1], n: s.length } : null;
};

/**
 * What a reel takes on this copy, before it starts and while it runs: the middle and the range of the newest `last` finished
 * reels' measures (active minutes, the plan window's share, the director's time on each of its steps), else the figures
 * stated for a reel (lib/requirements.js REEL, measured on our last reels). { n, minutes: {mid, lo, hi},
 * window: {mid, lo, hi, n} | null, usd (at API prices) | null, phases: { [step]: {mid, lo, hi, n} }, from: "your reels" | "stated" }.
 */
function estimate(jobs, { last = 10 } = {}) {
  let dirs = [];
  try { dirs = fs.readdirSync(jobs).filter((d) => /^\d{4}-\d{2}-\d{2}-reel-/.test(d)).sort().map((d) => path.join(jobs, d)).filter((d) => finished(d) && fs.existsSync(path.join(d, events.EVENTS))).slice(-last); } catch { /* none yet */ }
  // (a finished reel's window share and cost are its calls.json's: its stream, hundreds of MB, is read only for one written
  // before calls.json kept the window)
  const usedOf = (d) => {
    const c = readJson(path.join(d, "calls.json"));
    if (Number(c?.window) > 0) return { window: Number(c.window), usd: Number(c.totals?.costUsd) || null };
    const u = measure(d).usage;
    return { window: u?.window || null, usd: u?.costUsd || null };
  };
  const done = dirs.map((d) => ({ ...timing(d), ...usedOf(d) })).filter((m) => m.activeMs > 0);
  if (!done.length) {
    const { REEL } = require("../requirements");
    return { n: 0, minutes: { mid: (REEL.hours[0] + REEL.hours[1]) * 30, lo: REEL.hours[0] * 60, hi: REEL.hours[1] * 60 }, window: { mid: (REEL.windows[0] + REEL.windows[1]) / 2, lo: REEL.windows[0], hi: REEL.windows[1], n: 0 }, usd: { mid: (REEL.usd[0] + REEL.usd[1]) / 2, lo: REEL.usd[0], hi: REEL.usd[1] }, phases: {}, from: "stated" };
  }
  const phases = {};
  for (const p of require("../directorSession").PHASES) { const r = range(done.map((m) => (m.phases[p] || 0) / 60000)); if (r) phases[p] = r; }
  return { n: done.length, minutes: range(done.map((m) => m.activeMs / 60000)), window: range(done.map((m) => m.window)), usd: range(done.map((m) => m.usd)), phases, from: "your reels" };
}

module.exports = { readJsonl, runList, currentRun, recentReels, waitingReels, activeSpans, timing, measure, estimate };
