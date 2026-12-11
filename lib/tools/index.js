/**
 * The toolbox: the factory's stages as commands a director session calls when it wants them,
 * `node run.js <verb> ...`. A verb wraps today's function or command (lib/tools/verbs.js), never a copy of it, and:
 *  - prints at most OUT_BYTES of its output; a longer one is written whole to tools/<verb>-<n>.txt, which it names for
 *    the session to Read (a list is never cut silently);
 *  - writes only into the workspace (FACTORY_WORKSPACE, else the current folder);
 *  - appends one row to the workspace's calls.jsonl (one JSON line a call: parallel calls never lose a row): its
 *    verb, arguments, seconds and its own units, the files it made (a verb makes no model call: the agent that runs it does);
 *    a verb run by hand outside any workspace logs no row, and its long output goes to STATE_DIR/tools, never the current folder;
 *  - is metered by config.js budgets.tools (calls, or a paid tool's units: voice characters): past it, refused (exit 2);
 *  - has one line in TOOLS.md with the skills that may run it (generated: node run.js help --write), and its whole doc in
 *    `node run.js help <verb>`; in a skill session (FACTORY_SKILL) `node run.js help` lists only that skill's verbs.
 * Truth and licence gates stay inside the tools (the span check in facts, the licence gate in grab). Posting is no
 * verb, and a skill session runs only the verbs whose `skills` name its skill (lib/directorSession.js verbsOf).
 */
const fs = require("fs");
const path = require("path");
const crypto = require("crypto");
const disk = require("../util/disk");
const config = require("../../config");
const { FACTORY_ROOT, STATE_DIR } = require("../util/paths");

// (a whole list of kits, cards or tracks fits; past it the named file holds the rest)
const OUT_BYTES = 12 * 1024;
const TOOLS_MD = path.join(FACTORY_ROOT, "TOOLS.md");
// (the verbs, loaded on use: a test passes its own)
let table = null;
const verbs = () => (table ||= require("./verbs").VERBS);
const skillsOf = (v) => require("./verbs").skillsOf(v);

const slash = (f) => path.resolve(f).split(path.sep).join("/");
const workspace = () => path.resolve(process.env.FACTORY_WORKSPACE || process.cwd());
/** Whether `p` lies inside a folder of state/jobs or state/tasks. */
const underState = (p) => ["jobs", "tasks"].some((d) => { const r = path.relative(path.join(STATE_DIR, d), p); return Boolean(r) && !r.startsWith("..") && !path.isAbsolute(r); });
const ledgerOf = (ws) => path.join(ws, "calls.jsonl");
/**
 * `args` with each path named from the factory folder (a chat's cwd: `state/jobs/<job>/agent-pdoom/out/x.png`)
 * that lands inside the job made absolute: every verb resolves a relative path against the workspace, which doubled it.
 */
const asMeant = (args, ws) => {
  if (!underState(ws)) return args;
  const job = path.basename(ws) === "agent-pdoom" ? path.dirname(ws) : ws;
  return args.map((a) => {
    if (typeof a !== "string" || !a || a.startsWith("-") || path.isAbsolute(a) || /^[a-z][\w+.-]*:/i.test(a)) return a;
    const f = path.resolve(FACTORY_ROOT, a), r = path.relative(job, f);
    return r === "" || (!r.startsWith("..") && !path.isAbsolute(r)) ? f : a;
  });
};
/** Every tool call this workspace made, oldest first (a line that does not read is passed over). */
function calls(ws = workspace()) {
  try { return fs.readFileSync(ledgerOf(ws), "utf8").split("\n").filter(Boolean).flatMap((l) => { try { return [JSON.parse(l)]; } catch { return []; } }); } catch { return []; }
}
/** A ledger whose non-final rows do not read: edited or corrupted, never a torn tail (only the last line may be cut off). */
function ledgerTampered(ws = workspace()) {
  let rows = [];
  try { rows = fs.readFileSync(ledgerOf(ws), "utf8").split("\n").filter(Boolean); } catch { return false; }
  return rows.slice(0, -1).some((l) => { try { JSON.parse(l); return false; } catch { return true; } });
}
/** What `name` has used of its budget in this workspace: its calls (a failed one spent too), or its units. */
const used = (name, v, ws) => calls(ws).filter((c) => c.verb === name).reduce((a, c) => a + (v.meter === "calls" ? 1 : Number(c.units) || 0), 0);
// Units other running processes hold but have not logged yet: {holds: [{name, pid, at, units}]}, under the workspace lock.
// A hold dies with its process (or after 30 minutes, for a machine that rebooted mid-call).
const reserveFile = (ws) => path.join(ws, "tools", ".reserve.json");
const liveReserve = (ws, name) => {
  try {
    const r = JSON.parse(fs.readFileSync(reserveFile(ws), "utf8"));
    return (r.holds || []).filter((h) => h.name === name && (disk.alive(h.pid) || Date.now() - h.at < 30 * 60 * 1000)).reduce((a, h) => a + (Number(h.units) || 0), 0);
  } catch { return 0; }
};
const dropHold = (ws, hold) => { try { disk.withLock(`${reserveFile(ws)}.lock`, () => { const r = JSON.parse(fs.readFileSync(reserveFile(ws), "utf8")); fs.writeFileSync(reserveFile(ws), JSON.stringify({ holds: (r.holds || []).filter((h) => h.pid !== hold.pid || h.at !== hold.at) })); }); } catch { /* the hold expires on its own */ } };
/** `text` cut to OUT_BYTES, the whole of it in `file` when it was cut, named for the session to Read. */
function capped(text, file) {
  const s = String(text || "").trimEnd();
  if (Buffer.byteLength(s) <= OUT_BYTES) return s;
  fs.mkdirSync(path.dirname(file), { recursive: true });
  fs.writeFileSync(file, `${s}\n`);
  return `${Buffer.from(s).subarray(0, OUT_BYTES).toString("utf8").replace(/\uFFFD$/, "")}\n... CUT at ${OUT_BYTES / 1024} KB of ${Math.ceil(Buffer.byteLength(s) / 1024)} KB: Read the rest (the whole output: ${slash(file)})`;
}

/**
 * Runs verb `name` with `args`: its capped text printed (`print`), its row in calls.jsonl. Returns the exit code: 0, 1
 * for a failure, 2 for a refusal (an unknown verb, its budget spent, or the tool's own refusal).
 */
async function run(name, args, { print = (s) => process.stdout.write(`${s}\n`), ws } = {}) {
  // (a workspace the environment names is a job's or a task's under the state folder, never anywhere a command aims it)
  const named = process.env.FACTORY_WORKSPACE;
  if (!ws && named !== undefined && !underState(path.resolve(named || "."))) { print(`${name} refused: FACTORY_WORKSPACE (${named || "empty"}) is no job's workspace or task's folder under ${path.join(STATE_DIR, "jobs")} or ${path.join(STATE_DIR, "tasks")}`); return 2; }
  const own = Boolean(ws || named);
  ws ||= workspace();
  // (a job's workspace: the verb's events and scorecard lines go to the job, as the run's do)
  if (own && path.basename(ws) === "agent-pdoom" && underState(ws)) require("../events").job(path.dirname(ws));
  const v = Object.hasOwn(verbs(), name) ? verbs()[name] : undefined;
  if (!v) { print(`no verb "${name}": node run.js help lists them`); return 2; }
  args = asMeant(args, ws);
  const budget = config.budgets.tools?.[name];
  let ask = 0;
  try { ask = v.units ? await v.units(args, { ws }) : 0; } catch (e) { print(`${name} failed: ${e?.message || e}`); return e?.refused ? 2 : 1; }
  if (Number.isFinite(budget) && v.meter) {
    // (two processes read the same balance: the estimate is held atomically before provider work starts)
    const need = v.meter === "calls" ? 1 : ask;
    const held = disk.withLock(`${reserveFile(ws)}.lock`, () => {
      if (used(name, v, ws) + liveReserve(ws, name) + need > budget) return false;
      let holds = [];
      try { holds = JSON.parse(fs.readFileSync(reserveFile(ws), "utf8")).holds || []; } catch { /* none yet */ }
      holds = holds.filter((h) => disk.alive(h.pid) || Date.now() - h.at < 30 * 60 * 1000);
      const hold = { name, pid: process.pid, at: Date.now(), units: need };
      fs.mkdirSync(path.dirname(reserveFile(ws)), { recursive: true });
      fs.writeFileSync(reserveFile(ws), JSON.stringify({ holds: [...holds.filter((h) => h.pid !== process.pid || h.name !== name), hold] }));
      return hold;
    });
    if (!held) {
      print(`${name} refused: its budget for this make is spent (config.js budgets.tools.${name}: ${budget} ${v.meter}; used ${used(name, v, ws)}${ask ? `, this one needs ${ask}` : ""})`);
      return 2;
    }
    try {
      return await budgeted(held);
    } finally {
      dropHold(ws, held);
    }
  }
  return budgeted(null);
  async function budgeted(held) {
  // (a ledger with rewritten rows is not a clean slate: refuse instead of budgeting from zero)
  if (ledgerTampered(ws)) {
    print(`${name} refused: this workspace's calls.jsonl holds rows that do not read (it was edited or corrupted): its budget cannot be trusted; restore the workspace from its job or start the spent verbs over in a fresh one`);
    return 2;
  }
  const at = new Date();
  let r;
  try { r = await v.run(args, { ws }); } catch (e) { if (e?.code === "ABORTED") throw e; r = { text: `${name} failed: ${e?.message || e}`, code: e?.refused ? 2 : 1 }; }
  // (a verb that makes the workspace, job new, logs its call into it)
  if (r.ws) ws = r.ws;
  const logged = own || Boolean(r.ws);
  const n = calls(ws).length + 1;
  const files = (r.files || []).map((f) => path.relative(ws, path.resolve(ws, f)).split(path.sep).join("/"));
  const code = r.code || 0;
  // (parallel calls read the same row count: the long-output file is reserved atomically, so two long answers
  // never share one path; the loser's unique name goes in its own ledger row)
  const outDir = path.join(logged ? ws : STATE_DIR, "tools"), outBase = `${name}-${logged ? n : Date.now()}`;
  let out = path.join(outDir, `${outBase}.txt`);
  const long = Buffer.byteLength(String(r.text || "").trimEnd()) > OUT_BYTES;
  if (long) {
    try { fs.mkdirSync(outDir, { recursive: true }); fs.writeFileSync(out, "", { flag: "wx" }); }
    catch { out = path.join(outDir, `${outBase}-${process.pid}-${crypto.randomBytes(2).toString("hex")}.txt`); }
  }
  if (logged) try { fs.appendFileSync(ledgerOf(ws), `${JSON.stringify({ n, verb: name, args, at: at.toISOString(), seconds: Math.round((Date.now() - at) / 100) / 10, ok: code === 0, units: r.units ?? 0, files, ...(long ? { full: path.relative(ws, out).split(path.sep).join("/") } : {}) })}\n`); } catch { /* the ledger's, never the call's */ }
  print([capped(r.text, out), ...files.map((f) => `file: ${slash(path.resolve(ws, f))}`)].filter(Boolean).join("\n"));
  return code;
  }
}

/** One line a verb, as TOOLS.md lists them with the skills that may run each; with `skill`, only that skill's verbs, unmarked (`run`: how the command starts). */
const index = (run = "node run.js", skill = "") => Object.entries(verbs()).filter(([, v]) => !skill || skillsOf(v).includes(skill))
  .map(([k, v]) => `- \`${run} ${k}\`${v.usage ? ` ${v.usage}` : ""}: ${v.line}${skill ? "" : ` (skills: ${skillsOf(v).join(", ")})`}`).join("\n");
/** TOOLS.md as `node run.js help --write` writes it. */
const toolsMd = (run = "node run.js") => `# Tools\n\nThe factory's tools, one command each, run from the workspace. Each prints its answer (past ${OUT_BYTES / 1024} KB it says so and writes the whole of it to the tools/ file it names: Read it) and the paths of the files it wrote, logs one row to calls.jsonl with its cost, and stops at its budget (config.js budgets.tools). \`${run} help <verb>\` gives a verb's whole doc. A skill's session runs only the verbs marked with its skill, and its \`${run} help\` lists only those. Generated by \`node run.js help --write\`: edit lib/tools/verbs.js, never this file.\n\n${index(run)}\n`;

/** node run.js <verb> ... (and `help [<verb>] [--write]`): the exit code. */
async function cli(args) {
  // (the caller reads stdout: the factory's log lines go to stderr)
  require("../util/log").toStderr();
  const [name, ...rest] = args;
  if (name !== "help") return run(name, rest);
  // (a session may run help, never write the factory's own file)
  if (rest.includes("--write") && (process.env.FACTORY_WORKSPACE !== undefined || process.env.FACTORY_SKILL)) { console.log("help --write is the owner's: a session reads node run.js help"); return 2; }
  if (rest.includes("--write")) { fs.writeFileSync(TOOLS_MD, toolsMd()); console.log(`TOOLS.md written: ${Object.keys(verbs()).length} verbs.`); return 0; }
  const v = rest[0] && Object.hasOwn(verbs(), rest[0]) ? verbs()[rest[0]] : undefined;
  if (rest[0] && !v) { console.log(`no verb "${rest[0]}"`); return 2; }
  console.log(v ? `node run.js ${rest[0]}${v.usage ? ` ${v.usage}` : ""}\n${v.line}${v.doc ? `\n\n${v.doc}` : ""}${v.meter ? `\n\nMetered: config.js budgets.tools.${rest[0]} (${v.meter}).` : ""}` : `${index("node run.js", process.env.FACTORY_SKILL || "")}\n\nnode run.js help <verb> for one verb's whole doc.`);
  return 0;
}

module.exports = { cli, run, calls, capped, toolsMd, index, OUT_BYTES, TOOLS_MD, _set: (t) => { table = t; } };
