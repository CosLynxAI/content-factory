/**
 * The run audit: <job>/audit.md, written at the end of every reel (made, held or failed) from the
 * job's own files only, so it says what really ran: each step with its outcome, every judge's verdict (or that it gave
 * none), the gold the sessions were handed and opened, each session's self-review checks (the check verb, read from director.jsonl), the vault
 * and archive searches with what was fetched, the captures, the voice, the music and every sound with its tags, the
 * final judge and the final fix. Then every degraded path (lib/events.js degraded), every issue and every warning
 * logged while the job was open, with its stage and reason: a skipped stage or a silent fallback is visible here.
 * Beside it, <job>/usage.json (lib/usage.js) and the rollup's never-used lists, which close the audit. Never throws.
 */
const fs = require("fs");
const path = require("path");
const { logger } = require("./util/log");

const FILE = "audit.md";
const readJson = (f) => { try { return JSON.parse(fs.readFileSync(f, "utf8")); } catch { return null; } };
const readLines = (f) => { try { return fs.readFileSync(f, "utf8").split("\n").filter(Boolean).map((l) => { try { return JSON.parse(l); } catch { return null; } }).filter(Boolean); } catch { return []; } };
const clip = (s, n = 200) => String(s ?? "").replace(/\s+/g, " ").trim().slice(0, n);
const mins = (ms) => (Number.isFinite(ms) ? `${(ms / 60000).toFixed(1)} min` : "");
const verdict = (e) => (e.verdict ? `${e.verdict}${e.score !== null && e.score !== undefined ? ` ${e.score}/10` : ""}${e.level ? ` (${e.level})` : ""}` : "NO VERDICT");

// The director's stream (lib/directorSession.js STREAM): its own calls, and its subagents' (parent_tool_use_id) as their own sessions.
const STREAM = "director.jsonl";

/** A stream-json log's tool calls, each once: { name, input, id, parent (the Agent call's id, for a subagent's) }. */
function toolCalls(file) {
  const out = [], seen = new Set();
  for (const l of readLines(file)) {
    for (const c of l?.message?.content || []) {
      if (c?.type !== "tool_use" || (c.id && seen.has(c.id))) continue;
      if (c.id) seen.add(c.id);
      out.push({ name: c.name, input: c.input || {}, id: c.id || null, parent: l.parent_tool_use_id || null });
    }
  }
  return out;
}

/**
 * The job's sessions from its director.jsonl: "director" (the session itself), then each subagent under its Agent call's
 * description ("b2: build"), each with what it did.
 */
function sessions(dir) {
  const calls = toolCalls(path.join(dir, STREAM)), named = new Map(), by = new Map();
  for (const c of calls) if (!c.parent && /^(Agent|Task)$/.test(c.name)) named.set(c.id, String(c.input.description || c.input.subagent_type || c.id));
  for (const c of calls) {
    const name = c.parent ? named.get(c.parent) || `agent ${c.parent}` : "director";
    by.set(name, [...(by.get(name) || []), c]);
  }
  return [...by].map(([name, mine]) => {
    const bash = mine.filter((c) => c.name === "Bash").map((c) => String(c.input.command || ""));
    const verb = (v) => bash.filter((b) => new RegExp(`\\brun\\.js\\s+${v}\\b`).test(b));
    return {
      name,
      calls: mine,
      checks: verb("check").length,
      watches: verb("watch").length,
      grabs: verb("grab").map((b) => clip(b.replace(/^.*\brun\.js\s+grab\s*/, ""), 160)),
      vault: verb("vault").map((b) => clip(b.replace(/^.*\brun\.js\s+vault\s*/, ""), 160)),
      reads: mine.filter((c) => c.name === "Read" && /[\/](refs|videos[\/]gold-[^\/]+)[\/]/.test(String(c.input.file_path || ""))).length,
    };
  });
}

/**
 * The audit's markdown for job folder `dir` (`item`: its ledger entry, when there is one; `rollup`: the reach rollup
 * lib/usage.js wrote, whose never-used lists close it).
 */
function auditOf(dir, item = null, rollup = null) {
  const ev = readLines(path.join(dir, "events.jsonl"));
  const notes = ev.filter((e) => e.kind === "note");
  // (a degraded path's own warning is listed once, under Degraded paths)
  const said = notes.filter((n) => n.degraded).map((n) => `Factory: ${n.step}: ${n.degraded.what}`);
  const warnings = ev.filter((e) => e.kind === "warn" && !said.some((s) => String(e.message).startsWith(s)));
  const out = [`# Run audit: ${path.basename(dir)}`, "", `Written ${new Date().toISOString()} from this job's own files.${item ? ` The reel: ${item.status}${item.heldBy ? `, held: ${item.heldBy}` : ""}${item.reason ? ` (${clip(item.reason, 300)})` : ""}.` : ""}`, ""];
  const add = (title, lines) => out.push(`## ${title}`, "", ...(lines.length ? lines : ["- nothing recorded"]), "");

  // Steps: each with how it ended.
  const steps = [];
  for (const id of [...new Set(ev.filter((e) => e.step && e.step !== "run" && ["start", "done", "error"].includes(e.kind)).map((e) => e.step))]) {
    const mine = ev.filter((e) => e.step === id);
    const end = mine.filter((e) => e.kind === "done" || e.kind === "error").pop();
    const how = !end ? "started, never ended" : end.kind === "error" ? `FAILED: ${clip(end.message, 200)}` : end.skipped ? "skipped" : "done";
    steps.push(`- ${id}: ${how}${end?.ms ? ` (${mins(end.ms)})` : ""}`);
  }
  add("Steps", steps);

  // The idea polish, the research and the value brief.
  const brief = notes.filter((n) => n.step === "commission" && n.brief).map((n) => `- idea polish: ${clip(n.said, 300)}${n.angle ? ` (angle: ${clip(n.angle, 200)})` : ""}`);
  const research = notes.filter((n) => n.step === "intake" && n.verdict).map((n) => `- research: ${(n.pages || []).length} page(s) read, ${(n.reference || []).length} reference page(s); value brief: ${n.verdict}${n.why ? ` (${clip(n.why, 200)})` : ""}${n.kept ? "; kept from an earlier try" : ""}`);
  const treatment = notes.filter((n) => n.step === "script" && n.attempt).map((n) => `- script hand-in ${n.attempt}: ${n.failed ? `failed: ${clip(n.failed, 200)}` : `${(n.hard || []).length} hard and ${(n.loose || []).length} loose problem(s)`}`);
  add("Idea, research, treatment", [...brief, ...research, ...treatment]);

  // Every judge's verdict, in order, and every loop that stopped with its notes open.
  const judges = notes.filter((n) => n.judge || "winner" in n).map((n) => "winner" in n ? `- ${n.judge}: ${n.winner ? `the ${n.winner} film won` : "NO WINNER"}` : `- the send judge, ${n.judge}: ${verdict(n)}`);
  const gate = warnings.filter((e) => /^Factory loop \(/.test(e.message || "")).map((e) => `- ${clip(e.message, 300)}`);
  add("Judges and gates", [...judges, ...gate]);

  // The gold the film sessions were handed and opened.
  const steal = readJson(path.join(dir, "steal.json"));
  add("Gold studied", steal ? [
    `- handed ${(steal.handed || []).length}, opened ${(steal.opened || []).length}, never opened ${(steal.unopened || []).length}`,
    ...((steal.missingLines || []).length ? [`- lines with no gold moment watched: ${steal.missingLines.join(", ")}`] : []),
    ...((steal.unstudied || []).length ? [`- unstudied: ${clip((steal.unstudied || []).join("; "), 400)}`] : []),
  ] : ["- no steal.json: the gold study turn left no record"]);

  // The agent sessions: self-review checks, gold watched, grabs, vault calls.
  const ss = sessions(dir);
  add("Agent sessions", [
    ...ss.map((s) => `- ${s.name}: ${s.checks} self-review check(s) (node run.js check), ${s.watches} watch(es), ${s.reads} gold/reference file(s) read, ${s.grabs.length} grab(s), ${s.vault.length} vault call(s)`),
    ...(ss.length && !ss.some((s) => s.checks) ? ["- NO in-session self-review check ran in the session or its agents (the factory's own measure ran after each session)"] : []),
  ]);
  add("Grabs and captures", [
    ...ss.flatMap((s) => s.grabs.map((g) => `- ${s.name}: grab ${g}`)),
    ...(readJson(path.join(dir, "assets", "assets.json")) || []).filter((a) => /^(app|app-video|own)/.test(String(a.kind || a.id))).map((a) => `- capture ${a.kind}: ${clip(a.title || a.file, 160)}`),
  ]);

  // The vault and the archive: what was searched, and what was fetched.
  const calls = readLines(path.join(dir, "vault-calls.jsonl"));
  add("Vault and archive", [
    ...calls.map((c) => `- ${c.tool || "call"}: ${clip(c.q ?? c.ids ?? c.id ?? "", 120)}${c.kind ? ` [${c.kind}]` : ""}${c.answered ? ` -> ${c.answered.length ?? c.answered} row(s)` : ""}${c.fetched ? ` fetched ${[].concat(c.fetched).join(", ")}` : ""}${c.error ? ` FAILED: ${clip(c.error, 160)}` : ""}`),
    ...ss.flatMap((s) => s.vault.map((v) => `- ${s.name}: ${v}`)),
  ]);

  // Voice, music and every sound with its tags.
  const voice = readJson(path.join(dir, "voice.json"));
  const music = readJson(path.join(dir, "music.json"));
  const sound = readJson(path.join(dir, "sound.json"));
  let tagsOf = () => ({});
  try { tagsOf = require("./sfx").tagsOf; } catch { /* the names alone */ }
  add("Voice, music, sound", [
    voice ? `- voice: ${voice.provider || "?"} ${voice.model || ""}${voice.approximate ? " (word timings ESTIMATED)" : ""}${voice.audition ? "; hook auditioned" : ""}` : "- voice: none",
    music ? `- music: "${music.title}"${music.artist ? ` by ${music.artist}` : ""} (${music.mood || ""}${music.instagram ? ", Instagram track" : ""}) from ${music.start} s` : "- music: NONE",
    ...((sound?.sfx || []).map((e) => { const t = e.played ? tagsOf(e.played) : {}; return `- sfx ${Number(e.t).toFixed(2)} s ${e.kind}${e.played ? `: ${e.played}${t.label ? ` (${t.label}${t.tonal ? ", tonal" : ""})` : ""}` : " (nothing played)"}`; })),
    ...(sound?.degraded?.length ? [`- the mix gave up: ${sound.degraded.join("; ")}`] : []),
  ]);

  // The final judge and the final fix.
  const fixes = fs.existsSync(path.join(dir, "fixes.md"));
  const send = item?.send || {};
  add("Final judge and fix", [
    `- final judge: ${send.final ? verdict(send.final) : "no verdict recorded"}`,
    `- after the final fix: ${send.fixed ? verdict(send.fixed) : "no re-judge (no final fix ran, or it made no film)"}`,
    `- fixes.md: ${fixes ? "written" : "none"}`,
  ]);

  // Every degraded path, issue, error and warning: nothing quiet.
  const degraded = notes.filter((n) => n.degraded).map((n) => `- ${n.step}: ${n.degraded.what}${n.degraded.why ? ` (${clip(n.degraded.why, 300)})` : ""}`);
  add("Degraded paths", degraded);
  add("Issues, errors and warnings", [
    ...notes.filter((n) => n.issue).map((n) => `- issue (${n.step}, ${n.issue.kind}): ${clip(n.issue.what, 300)}${n.issue.why ? ` (${clip(n.issue.why, 200)})` : ""}`),
    ...ev.filter((e) => e.kind === "error").map((e) => `- error (${e.step}): ${clip(e.message, 300)}`),
    ...warnings.map((e) => `- warning (${e.step}): ${clip(e.message, 300)}`),
  ]);
  // What the factory has that no recent reel reached (usage.json across reels): where the next fixes are.
  if (rollup) add("Never used lately", require("./usage").neverLines(rollup));
  return out.join("\n");
}

/** Writes <dir>/audit.md; never throws (a reel is never lost to its audit). */
function write(dir, item = null) {
  try {
    if (!dir || !fs.existsSync(dir)) return null;
    const file = path.join(dir, FILE);
    let rollup = null;
    try {
      const usage = require("./usage");
      fs.writeFileSync(path.join(dir, usage.FILE), JSON.stringify(usage.usageOf(dir, item), null, 2));
      rollup = usage.rollup(path.dirname(dir));
    } catch (e) { logger.warn(`Factory: the reel's usage was not recorded (${e.message}).`); }
    fs.writeFileSync(file, auditOf(dir, item, rollup));
    return file;
  } catch (e) {
    logger.warn(`Factory: the run audit was not written (${e.message}).`);
    return null;
  }
}

module.exports = { write, auditOf, sessions, toolCalls, STREAM, FILE };
