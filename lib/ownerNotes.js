/**
 * The owner's live notes to a film's director and its builders while they work (the studio's POST /api/director-note):
 * one a line in <job>/owner-notes.jsonl, { id, at, text, beat? }. The hook the film session's settings file runs
 * (lib/directorSession.js sessionArgs) hands each over once to each who should read it, at their next step:
 *  - the director: after each of its own tool calls as context, and at its stop as the reason it goes on;
 *  - a beat-builder subagent (its calls carry agent_id): a note on its own beat that the director had not read when the
 *    builder started (one it had read is in the builder's brief), after the builder's next tool call; a note on the
 *    whole film is the director's to brief, never every builder's extra round.
 * A builder's beats are learned from what it writes (out/beats/<beat>/, hf/<beat>/, hfguard.js still|render|motion <beat>),
 * kept in owner-notes.agents/<agent>.json. Each delivery is a file of its own in owner-notes.delivered/ (<note> the
 * director's, <note>@<agent> a builder's), made exclusively, so two hooks at once never deliver it twice, across resumes
 * and nudges. The hook loads nothing but fs and path (after a compaction, lib/directorSession.js for the orientation), and
 * on any error prints nothing: a note never breaks a tool call.
 * A note is marked read as it is handed over (at most once: a hook killed after its mark loses that note's delivery).
 */
const fs = require("fs");
const path = require("path");

const FILE = "owner-notes.jsonl";
const DELIVERED = "owner-notes.delivered";
const AGENTS = "owner-notes.agents";
const MAX_CHARS = 2000;
const MAX_NOTES = 200;
const BEAT = /^[\w-]{1,64}$/;
const ID = /^n-[a-z0-9]+-[0-9a-f]{6}$/;
const AGENT = /^[\w-]{1,64}$/;
const BUILDER = "beat-builder";
// (a cd in a command: Claude Code lets a cd into any of the session's folders (the factory, the job, the library) pass as
// read-only, so no rule can hold it to the workspace, and dontAsk refused the rest with no reason: 23 of 72 denials. A cd into
// the workspace itself goes on, as a plain session's habit; any other is refused here with the reason, so a relative
// node run.js never runs from another folder and the agent never retries it)
const CD = /(?:^|[;&|(\n]|\$\()\s*(?:cd|pushd)(?=\s|$)(?:\s+(?:"([^"]*)"|'([^']*)'|([^\s;&|)]+)))?/g;
/** Whether every cd in `command` goes into the workspace `ws` (true for a command with none). */
function cdsStay(command, ws) {
  const key = (p) => { const r = path.resolve(ws, p).replace(/[\\/]+$/, ""); return process.platform === "win32" ? r.toLowerCase().replace(/\\/g, "/") : r; };
  return [...String(command).matchAll(CD)].every((m) => { const to = m[1] ?? m[2] ?? m[3]; return to !== undefined && key(to.replace(/^\/([a-z])\//i, "$1:/")) === key(ws); });
}
// (one delivery's text: the rest wait for the next tool call)
const BATCH_CHARS = 6000;
// (the director's stream, lib/directorSession.js STREAM: its size at a delivery places the note among its lines on the page)
const STREAM = "director.jsonl";
const readJson = (f) => { try { return JSON.parse(fs.readFileSync(f, "utf8")); } catch { return null; } };
const listDir = (d) => { try { return fs.readdirSync(d); } catch { return []; } };
// (a delivery mark holds its record: a folder or an empty file made by hand never stands for one)
const marksIn = (job) => new Map(listDir(path.join(job, DELIVERED)).map((m) => [m, readJson(path.join(job, DELIVERED, m))]).filter(([, d]) => typeof d?.at === "string"));

/**
 * The job's notes, oldest first: { id, at, text, beat?, delivered (the director read it), deliveredAt, streamAt (the
 * director's stream size then), readBy: ["director", "<beat> builder", ...] }.
 */
function list(job) {
  let text = "";
  try { text = fs.readFileSync(path.join(job, FILE), "utf8"); } catch { return []; }
  const marks = marksIn(job), agents = new Map();
  const builder = (a) => {
    if (!agents.has(a)) agents.set(a, readJson(path.join(job, AGENTS, `${a}.json`)));
    const beats = agents.get(a)?.beats || [];
    return beats.length ? `${beats.join(", ")} builder` : "a builder";
  };
  const seen = new Set();
  return text.split(/\r?\n/).flatMap((l) => {
    let n;
    try { n = JSON.parse(l); } catch { return []; }
    if (!ID.test(n?.id || "") || typeof n.text !== "string" || seen.has(n.id)) return [];
    seen.add(n.id);
    const d = marks.get(n.id) || null;
    const by = [...marks.keys()].filter((m) => m.startsWith(`${n.id}@`)).map((m) => builder(m.slice(n.id.length + 1)));
    return [{ id: n.id, at: n.at, text: n.text, ...(n.beat ? { beat: n.beat } : {}), delivered: Boolean(d), ...(d ? { deliveredAt: d.at, streamAt: d.streamAt ?? 0 } : {}), readBy: [...(d ? ["director"] : []), ...by] }];
  });
}

/** The notes the director has not read. */
const undelivered = (job) => list(job).filter((n) => !n.delivered);

/** Adds the owner's note `text` (trimmed, 1-2000 characters) about `beat` (optional, a beat id like b3-hook) to `job`. The note; throws for one that does not hold. */
function add(job, { text, beat } = {}, now = new Date()) {
  const t = typeof text === "string" ? text.trim() : "";
  if (!t || t.length > MAX_CHARS) throw new Error(`a note is 1-${MAX_CHARS} characters`);
  if (beat != null && beat !== "" && !(typeof beat === "string" && beat.length <= 64 && BEAT.test(beat))) throw new Error("beat is a beat id like b3-hook");
  if (list(job).length >= MAX_NOTES) throw new Error(`this reel holds ${MAX_NOTES} notes already`);
  const note = { id: `n-${now.getTime().toString(36)}-${require("crypto").randomBytes(3).toString("hex")}`, at: now.toISOString(), text: t, ...(beat ? { beat } : {}) };
  fs.appendFileSync(path.join(job, FILE), `${JSON.stringify(note)}\n`);
  return note;
}

/** Records note `id` read by the director (`agent` ""), or by that builder, unless it was: true when this call recorded it. */
function markDelivered(job, id, now = new Date(), agent = "") {
  if (!ID.test(id) || (agent && !AGENT.test(agent))) return false;
  const dir = path.join(job, DELIVERED);
  fs.mkdirSync(dir, { recursive: true });
  let streamAt = 0;
  if (!agent) try { streamAt = fs.statSync(path.join(job, STREAM)).size; } catch { /* no stream yet */ }
  try {
    fs.writeFileSync(path.join(dir, agent ? `${id}@${agent}` : id), JSON.stringify({ at: now.toISOString(), ...(agent ? {} : { streamAt }) }), { flag: "wx" });
    return true;
  } catch (e) {
    if (e.code === "EEXIST") return false;
    throw e;
  }
}

/** The beats a builder's tool call works on: the paths it writes (a scene of the beat's own, src/scenes/<beat>.ts, too) and the beat it renders. */
function beatsOf(e) {
  if (!["Write", "Edit", "MultiEdit", "NotebookEdit", "Bash"].includes(e.tool_name)) return [];
  const i = e.tool_input || {};
  const s = String(e.tool_name === "Bash" ? i.command || "" : i.file_path || i.notebook_path || "").replace(/\\+/g, "/");
  const found = e.tool_name === "Bash" ? [...s.matchAll(/hfguard\.js\s+(?:still|render|motion)\s+([\w-]{1,64})/g)] : [...s.matchAll(/(?:^|\/)(?:out\/beats|hf)\/([\w-]{1,64})\/|(?:^|\/)src\/scenes\/([\w-]{1,64})\.ts$/g)];
  return [...new Set(found.map((m) => m[1] || m[2]))];
}

/** The builder `agent` as the job knows it ({ since, beats }), its sighting and new beats recorded. */
function sighted(job, agent, e) {
  const file = path.join(job, AGENTS, `${agent}.json`);
  const was = readJson(file), beats = beatsOf(e);
  const now = { since: was?.since || new Date().toISOString(), beats: [...new Set([...(was?.beats || []), ...beats])] };
  if (!was || now.beats.length > was.beats.length) {
    // (each builder writes its own file: no two builders race on one)
    fs.mkdirSync(path.dirname(file), { recursive: true });
    const tmp = `${file}.${process.pid}.tmp`;
    fs.writeFileSync(tmp, JSON.stringify(now));
    fs.renameSync(tmp, file);
  }
  return now;
}

/** Claims each of `notes` for its reader (`agent` "" the director), up to a delivery's length: the ones claimed. */
function claim(job, notes, agent = "") {
  const got = [];
  let size = 0;
  for (const n of notes) {
    if (got.length && size + n.text.length > BATCH_CHARS) break;
    // (a delivery that cannot be recorded stops here: the notes already claimed are still said)
    try { if (markDelivered(job, n.id, new Date(), agent)) { got.push(n); size += n.text.length; } } catch { break; }
  }
  return got;
}

const lines = (notes) => notes.map((n) => `- ${n.beat ? `(beat ${n.beat}) ` : ""}${n.text}`).join("\n");
/** What the director is told of `notes`. */
const message = (notes) => `The owner says (live, while you work; it wins like ask.md):\n${lines(notes)}`;
/** What a builder is told of `notes`. */
const builderMessage = (notes) => `The owner says (live, while you build; it wins over your brief, and your reply says what you changed for it):\n${lines(notes)}`;

/** The film's beat ids (the workspace's out/beats.json). */
function beatIds(job) {
  const b = readJson(path.join(job, "agent-pdoom", "out", "beats.json"));
  return (Array.isArray(b) ? b : Array.isArray(b?.beats) ? b.beats : []).map((x) => x?.id).filter((id) => typeof id === "string" && AGENT.test(id));
}

// out/chosen.md as it stood before any builder (job-relative; out/c4 is closed to the director's edits): what a near-empty
// hold's reason may cite, never a line written after the build to excuse it.
const CHOSEN_BEFORE = path.join("out", "c4", "chosen-before-build.md");
/** Whether a builder built a beat of `job` already: its stills (out/hf/<beat>/) or frames (public/media/hf-<beat>/); a page alone, as `hf add` writes one before any builder, is no build. */
const beatBuilt = (job) => {
  const ws = path.join(job, "agent-pdoom");
  return beatIds(job).some((b) => [path.join(ws, "out", "hf", b), path.join(ws, "public", "media", `hf-${b}`)].some((d) => listDir(d).some((f) => /\.(png|jpe?g)$/i.test(f))));
};
/**
 * Keeps the workspace's out/chosen.md as it stands now (empty without one, so a later one never counts) as CHOSEN_BEFORE.
 * With a beat built already (a job started before launches were recorded) a snapshot stands as it is, and none is empty.
 */
function snapshotChosen(job) {
  const built = beatBuilt(job);
  if (built && fs.existsSync(path.join(job, CHOSEN_BEFORE))) return;
  let text = "";
  if (!built) try { text = fs.readFileSync(path.join(job, "agent-pdoom", "out", "chosen.md"), "utf8"); } catch { /* none yet */ }
  fs.mkdirSync(path.join(job, path.dirname(CHOSEN_BEFORE)), { recursive: true });
  fs.writeFileSync(path.join(job, CHOSEN_BEFORE), text);
}

/**
 * The hook's answer to Claude Code's hook input `input` (its stdin JSON) in `job`: the notes its reader has not read,
 * claimed, as the next step's context (PostToolUse) or as the reason the director's stop is blocked (Stop); "" for
 * nothing new, for a subagent that is no beat-builder and for any other event; a Bash command with a cd, the director's or
 * a subagent's, is refused before it runs (CD). After the director's compaction
 * (SessionStart, source compact) it hands over the job's orientation (directorSession.orientation).
 */
function hook(job, input) {
  const e = JSON.parse(input);
  const agent = typeof e.agent_id === "string" ? e.agent_id : "";
  // (a compaction keeps only what is in a file: the director gets where the film stands at once, never turns re-reading skills)
  if (e.hook_event_name === "SessionStart") return e.source === "compact" && !agent && !e.agent_type ? JSON.stringify({ hookSpecificOutput: { hookEventName: "SessionStart", additionalContext: `Your context was compacted. Where the film stands (job status's head; the job's files are the truth, never your memory):\n\n${require("./directorSession").orientation(job, { state: true })}` } }) : "";
  if (e.hook_event_name === "PreToolUse") {
    if (e.tool_name === "Bash" && !cdsStay(e.tool_input?.command || "", path.join(job, "agent-pdoom"))) return JSON.stringify({ hookSpecificOutput: { hookEventName: "PreToolUse", permissionDecision: "deny", permissionDecisionReason: `no cd out of the workspace: you are already in it (${path.join(job, "agent-pdoom")}). Run the command there, its paths relative to it.` } });
    return "";
  }
  if (!["PostToolUse", "Stop"].includes(e.hook_event_name)) return "";
  if (agent || e.agent_type) {
    // (a judge stays blind, a scout has no beat: only a builder reads the owner's notes)
    if (e.agent_type !== BUILDER || !AGENT.test(agent) || e.hook_event_name !== "PostToolUse") return "";
    const me = sighted(job, agent, e);
    if (!fs.existsSync(path.join(job, FILE))) return "";
    const since = Date.parse(me.since), done = marksIn(job);
    const mine = list(job).filter((n) => !done.has(`${n.id}@${agent}`) && n.beat && me.beats.includes(n.beat) && !(n.delivered && Date.parse(n.deliveredAt) <= since));
    const got = claim(job, mine, agent);
    return got.length ? JSON.stringify({ hookSpecificOutput: { hookEventName: "PostToolUse", additionalContext: builderMessage(got) } }) : "";
  }
  if (!fs.existsSync(path.join(job, FILE))) return "";
  const got = claim(job, undelivered(job));
  if (!got.length) return "";
  return JSON.stringify(e.hook_event_name === "Stop" ? { decision: "block", reason: message(got) } : { hookSpecificOutput: { hookEventName: "PostToolUse", additionalContext: message(got) } });
}

/** The hook's command line for job `job`: this Node and this file, by quoted forward-slash paths (they may hold spaces). */
const fwd = (p) => path.resolve(p).split(path.sep).join("/");
const hookCommand = (job) => `"${fwd(process.execPath)}" "${fwd(__filename)}" hook "${fwd(job)}"`;

/** The hooks a film session's settings file holds for `job`: a cd refused with its reason, the owner's notes and the compaction's orientation. */
const hooks = (job) => {
  const h = [{ type: "command", command: hookCommand(job), timeout: 10 }];
  return { PreToolUse: [{ matcher: "Bash", hooks: h }], PostToolUse: [{ matcher: "*", hooks: h }], Stop: [{ hooks: h }], SessionStart: [{ matcher: "compact", hooks: h }] };
};

module.exports = { FILE, DELIVERED, AGENTS, MAX_CHARS, BEAT, list, undelivered, add, markDelivered, beatsOf, claim, message, builderMessage, hook, hookCommand, hooks, snapshotChosen, CHOSEN_BEFORE };

// (after the exports: the orientation's modules require this one back)
if (require.main === module) {
  // (any error, a missing job or an unreadable input: no output and exit 0, so the step goes on as it was)
  try {
    const [cmd, job] = process.argv.slice(2);
    if (cmd === "hook" && job && fs.existsSync(job)) {
      const out = hook(job, fs.readFileSync(0, "utf8"));
      if (out) process.stdout.write(out);
    }
  } catch { /* nothing to say */ }
  process.exitCode = 0;
}
