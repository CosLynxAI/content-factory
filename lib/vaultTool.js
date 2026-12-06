#!/usr/bin/env node
/**
 * The asset vault as a command (lib/vault.js), the way every Claude session the factory starts reaches it: Claude Code's
 * --safe-mode, on every factory call, loads no MCP server at all (it says "--mcp-config: N server(s) ignored (safe
 * mode)"), so a vault served over MCP reached no session.
 * node run.js vault runs it for a session (the vault verb).
 *   node lib/vaultTool.js [--log <the job's vault-calls.jsonl>] [--dir <folder>] search "<words>" [--kind k] [--sub s]
 *        [--pack p] [--n 20] [--alpha 1|0] [--loop 1|0] [--minDur s] [--maxDur s]
 *        [--travel <degrees the pair moves, y down> --hue <#RRGGBB: the brand's>] (transition clips by fit: their measured cover)
 *     | batch <kind,kind,...> [--q "<words>"] [--n n] [--diverse] | similar <id> [--n n] [--kind k|any]
 *     | fetch <id> [<id> ...] [--thumb] [--to <subfolder>] [--line <n>]   (into <folder>/<subfolder or vault>/; folder: the current one;
 *        --line: the plan's line the file is for, made the job's material for it: vault.fetchTo)
 * One line a row; a fetch prints each file's path (a thumbnail's to open with Read). Each call is a line of the log (in a
 * reel's workspace, <job>/agent-pdoom, the job's vault-calls.jsonl when none is named: node run.js vault runs it there).
 */
const fs = require("fs");
const path = require("path");
const vault = require("./vault");

const MAX_THUMBS = 12, MAX_FILES = 12;
const measures = (m = {}) => [m.dur !== undefined && `${m.dur}s`, m.w && m.h && `${m.w}x${m.h}`, m.fps && `${m.fps}fps`, m.alpha && "alpha", m.loop && "loop", m.bpm && `${m.bpm}bpm`, m.lufs !== undefined && `${m.lufs}LUFS`, m.colours?.length && m.colours.join(" "), m.peak !== undefined && `peak ${m.peak}s${m.dir === null || m.dir === undefined ? "" : ` dir ${m.dir}deg`}${m.hue ? ` ${m.hue}` : ""}`].filter(Boolean).join(" ");
/** One line a row: what an agent needs to shortlist, nothing more. */
const line = (r) => [r.id, `${r.kind}${r.sub ? `/${r.sub}` : ""}`, r.pack, r.caption || r.name, (r.tags || []).join(","), measures(r.m) + (r.fit ? ` (${r.fit})` : ""), r.ext].map((x) => String(x ?? "").replace(/\s*\|\s*/g, " ")).join(" | ");
const rows = (list) => (list.length ? `id | kind | pack | caption | tags | measures | type\n${list.map(line).join("\n")}` : "nothing matched: other words, or fewer filters");

/**
 * One line of `log` (the job's vault-calls.jsonl, for the run's audit) per call: the command, what was asked, the ids
 * answered or fetched, and a fallback taken or an error. Never the call's: a line that can't be written is passed over.
 */
function note(log, entry) {
  if (!log) return;
  try { fs.appendFileSync(log, `${JSON.stringify({ t: new Date().toISOString(), ...entry })}\n`); } catch { /* the audit's, never the call's */ }
}
const ASKED = ["q", "kind", "kinds", "sub", "pack", "n", "alpha", "loop", "minDur", "maxDur", "travel", "hue", "diverse", "id", "ids", "thumb", "to", "line"];
const listed = (list) => ({ text: rows(list), logged: { ids: list.map((r) => r.id), ...(list.why ? { fallback: list.why } : {}) } });

async function answer(name, a, dir) {
  if (name === "search") return listed(await vault.search(String(a.q || ""), a));
  if (name === "batch") return listed(await vault.batch(Array.isArray(a.kinds) ? a.kinds : [a.kinds], { ...a, q: a.q }));
  if (name === "similar") return listed(await vault.similar(String(a.id || ""), a));
  if (name === "fetch") {
    const ids = (Array.isArray(a.ids) ? a.ids : [a.ids]).filter(Boolean).map(String);
    const max = a.thumb ? MAX_THUMBS : MAX_FILES;
    if (!ids.length || ids.length > max) throw new Error(`name 1 to ${max} ids`);
    const out = [], got = [], failed = [];
    for (const id of ids) {
      try {
        out.push(`${id}: ${await vault.fetchTo(id, dir, { thumb: Boolean(a.thumb), to: a.to, ledger: true, line: a.line })}${a.line && !a.thumb ? ` (line ${a.line}'s material)` : ""}`);
        got.push(id);
      } catch (e) {
        failed.push(`${id}: ${String(e.message).slice(0, 160)}`);
        out.push(`${id}: not fetched (${e.message})`);
      }
    }
    if (a.thumb && got.length) out.push("(open each thumbnail with Read before you choose)");
    return { text: out.join("\n"), logged: { [a.thumb ? "looked" : "fetched"]: got, ...(failed.length ? { failed } : {}) } };
  }
  throw new Error(`no command ${name}`);
}

/** One call (search, batch, similar, fetch) with its arguments `a`, files into `dir`, logged in `log`: its text. */
async function call(name, a = {}, dir = process.cwd(), log = "") {
  const asked = Object.fromEntries(ASKED.filter((k) => a[k] !== undefined).map((k) => [k, a[k]]));
  try {
    const out = await answer(name, a, dir);
    note(log, { tool: `vault_${name}`, asked, ...out.logged });
    return out.text;
  } catch (e) {
    note(log, { tool: `vault_${name}`, asked, error: String(e.message).slice(0, 300) });
    throw e;
  }
}

const USAGE = `node lib/vaultTool.js [--log <file>] [--dir <folder>] search "<words>" [--kind k] [--sub s] [--pack p] [--n 20] [--alpha 1|0] [--loop 1|0] [--minDur s] [--maxDur s] [--travel deg] [--hue #RRGGBB]
  | batch <kind,kind,...> [--q "<words>"] [--n n] [--diverse] | similar <id> [--n n] [--kind k|any]
  | fetch <id> [<id> ...] [--thumb] [--to <subfolder>] [--line <n>]   (into <folder>/<subfolder or vault>/; folder: the current one; --line: the plan's line it is for)`;
/** The command line `argv` (after the program): {name, a: the call's arguments, dir, log}, or null when it names no call. */
function parse(argv) {
  const o = {}, pos = [];
  for (let i = 0; i < argv.length; i++) {
    const m = /^--(\w+)$/.exec(argv[i]);
    if (!m) { pos.push(argv[i]); continue; }
    const v = argv[i + 1] !== undefined && !argv[i + 1].startsWith("--") ? argv[++i] : "1";
    o[m[1]] = ["n", "minDur", "maxDur", "travel", "line"].includes(m[1]) ? Number(v) : ["alpha", "loop", "diverse", "thumb"].includes(m[1]) ? v === "1" || v === "true" : v;
  }
  const { dir = process.cwd(), log: named = "", ...a } = o;
  // (a reel's workspace logs to its job's vault-calls.jsonl: the run's audit)
  const log = named || (path.basename(path.resolve(dir)) === "agent-pdoom" ? path.join(path.dirname(path.resolve(dir)), "vault-calls.jsonl") : "");
  const [name, ...words] = pos;
  if (name === "search" && words.length) return { name, a: { ...a, q: words.join(" ") }, dir, log };
  if (name === "batch" && words.length) return { name, a: { ...a, kinds: words.join(",").split(",").filter(Boolean) }, dir, log };
  if (name === "similar" && words.length === 1) return { name, a: { ...a, id: words[0] }, dir, log };
  if (name === "fetch" && words.length) return { name, a: { ...a, ids: words }, dir, log };
  return null;
}
/** Runs the command line `argv`, printing the answer (node run.js vault ... and this file run as a program). */
async function cli(argv) {
  const c = parse(argv);
  if (!c) { console.error(USAGE); process.exitCode = 1; return; }
  // (the CLIP text model starts loading now: a search waits for it, never ranked by words alone)
  vault.loadClip()?.catch(() => {});
  try { console.log(await call(c.name, c.a, path.resolve(c.dir), c.log && path.resolve(c.log))); } catch (e) { console.error(`the vault: ${e.message}`); process.exitCode = 1; }
}

if (require.main === module) cli(process.argv.slice(2)).then(() => process.exit());

module.exports = { call, cli, parse, line, USAGE };
