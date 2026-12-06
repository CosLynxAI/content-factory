// The tool-knowledge guard (CAPABILITY-REACH guard A, modelled on kitKnowledge): a tool no session can find, or one whose
// doc names flags it lacks, is a tool no reel uses. The rules, each failure a `rule:where:what` key:
//   1. every verb has a line and a real usage (never "..."), and every --flag a wrapped tool parses is in its verb's usage or doc;
//   3. every verb is one the director session may run (agentCommands.VERBS) and is in TOOLS.md (toolsMd);
//   4. every `node run.js <x>` / `node <factory>/lib/...` / `node lib/...` command written in ENGINE.md, library/craft/**/*.md
//      and lib's prompt strings is one agentTools() allows;
//   5. every exported function of the agent-facing tool modules is called from lib/, run.js or scripts/ (or its own module), or marked @internal;
//   7. every clip card (its engine build plays a clip: clipCut) names the vault kinds its clips come from (its own test).
// (Rule 2, TOOLS.md equals toolsMd(), is tests/tools.test.js's.)
require("./_env");
const test = require("node:test");
const assert = require("node:assert/strict");
const fs = require("node:fs");
const path = require("node:path");

const ROOT = path.join(__dirname, "..");
const read = (f) => fs.readFileSync(f, "utf8").replace(/\r\n/g, "\n");
const rel = (f) => path.relative(ROOT, f).split(path.sep).join("/");
const walk = (dir, ext) => fs.readdirSync(dir, { withFileTypes: true }).flatMap((e) => {
  const f = path.join(dir, e.name);
  if (e.isDirectory()) return e.name === "node_modules" || e.name === "public" ? [] : walk(f, ext);
  return e.name.endsWith(ext) ? [f] : [];
});
// The verbs that wrap a factory command, by the file they run.
const WRAPS = { vault: "vaultTool.js", media: "openMedia.js", grab: "grab.js", lift: "util/liftguard.js", models3d: "models3d.js", watch: "watch.js" };
// Flags a tool reads that are its caller's, never a session's (the verb sets the workspace and the log).
const PLUMBING = new Set(["--log", "--dir", "--to", "--help"]);
// The agent-facing tool modules whose exports must be wired (rule 5).
const MODULES = ["goldMoments", "shelf", "music", "sfx", "vault"];

function violations() {
  const out = [];
  const { VERBS } = require("../lib/tools/verbs");
  const tools = require("../lib/tools");
  // 1. usage and flags
  for (const [name, v] of Object.entries(VERBS)) {
    if (!v.line) out.push(`line:${name}`);
    if (typeof v.usage !== "string" || /^\.\.\.$|\.\.\.$/.test(v.usage.trim())) out.push(`usage:${name}`);
    if (!WRAPS[name]) continue;
    // (the flags its command line reads: its parser when it exports one, else its `require.main` block)
    const all = read(path.join(ROOT, "lib", WRAPS[name])), mod = require(path.join(ROOT, "lib", WRAPS[name]));
    const parser = mod.optionsOf || mod.parse;
    const src = parser ? parser.toString() : all.slice(all.indexOf("require.main === module"));
    const told = `${v.usage} ${v.doc || ""}`;
    for (const flag of new Set(src.match(/["'`](--[a-z][a-zA-Z]+)\b/g)?.map((s) => s.slice(1)) || [])) {
      if (!PLUMBING.has(flag) && !told.includes(flag)) out.push(`flag:${name}:${flag}`);
    }
  }
  // 3. every verb is in TOOLS.md, as a session runs it
  const md = tools.toolsMd();
  for (const name of Object.keys(VERBS)) if (!md.includes(`node run.js ${name}`)) out.push(`reach:tools.md:${name}`);
  // 4. every command written for an agent is one it may run
  const allowedVerb = new Set([...Object.keys(VERBS), "help"]);
  const gates = new Set(["util/ffguard.js", "util/hfguard.js"]);
  const docs = [path.join(ROOT, "engine", "ENGINE.md"), ...walk(path.join(ROOT, "library", "craft"), ".md"), ...walk(path.join(ROOT, "lib"), ".js")];
  for (const f of docs) {
    // (lib's comments and a tool's own usage line are the owner's, never a session's)
    const text = f.endsWith(".js") ? read(f).replace(/\/\*[\s\S]*?\*\//g, "").replace(/(^|\s)\/\/[^\n]*/g, "$1").replace(/^.*(USAGE =|usage: node).*$/gm, "") : read(f);
    // (a file's provenance, "made from it: node lib/x.js", names how the owner regenerates it, never a session's command)
    const said = text.replace(/(made from it|generated): node lib\/[\w/]+\.js/g, "");
    for (const m of said.matchAll(/node run\.js ([a-z][a-z0-9]*)/g)) if (!allowedVerb.has(m[1])) out.push(`command:${rel(f)}:run.js ${m[1]}`);
    for (const m of said.matchAll(/node (?:<factory>\/)?lib\/([\w/]+\.js)/g)) if (!gates.has(m[1])) out.push(`command:${rel(f)}:lib/${m[1]}`);
  }
  // 5. exports wired
  // (a caller is lib's, a verb's, or an owner command's: run.js and scripts/, which only the owner runs)
  const lib = [...walk(path.join(ROOT, "lib"), ".js"), path.join(ROOT, "run.js"), ...walk(path.join(ROOT, "scripts"), ".js")].map((f) => [f, read(f)]);
  for (const mod of MODULES) {
    const file = path.join(ROOT, "lib", `${mod}.js`), own = read(file), m = require(`../lib/${mod}`);
    for (const [k, fn] of Object.entries(m)) {
      if (typeof fn !== "function" || k.startsWith("_")) continue;
      if (new RegExp(`@internal[^\\n]*\\n(?:[^\\n]*\\n){0,3}\\s*(?:async\\s+)?function\\s+${k}\\b`).test(own)) continue;
      const inOwn = (own.match(new RegExp(`\\b${k}\\(`, "g")) || []).length > 1;
      // (called as a property, or taken by name from a require)
      const elsewhere = lib.some(([f, s]) => f !== file && s.includes(`${mod}")`) && new RegExp(`\\.${k}\\b|\\{[^}]*\\b${k}\\b[^}]*\\}\\s*=\\s*require\\(`).test(s));
      if (!inOwn && !elsewhere) out.push(`export:${mod}:${k}`);
    }
  }
  return [...new Set(out)].sort();
}

test("tool knowledge: every verb's doc is its tool's own, reaches every session, and every command written for an agent runs", () => {
  const fresh = violations();
  assert.equal(fresh.length, 0, `tools no session can find or run:\n${fresh.join("\n")}`);
});

test("tool knowledge: every clip card (its engine build plays a clip: clipCut) names the vault kinds its clips come from, and `cuts card` searches exactly those", async () => {
  const cuts = require("../lib/cuts");
  const clip = cuts.cards().filter((c) => /\bclipCut\(/.test(c.kit || ""));
  assert.ok(clip.length > 0, "the deck has clip cards");
  for (const c of clip) {
    assert.ok(Array.isArray(c.vault) && c.vault.length > 0, `${c.id} names no vault kind`);
    const asked = [];
    const vault = { ready: async () => ({ total: 1 }), search: async (q, o) => { asked.push(o.kind); return []; } };
    await cuts.vaultClips(c, { vault, hue: null });
    assert.deepEqual(asked, c.vault, `${c.id}: every kind it names is one the vault holds clips of, and is searched`);
  }
});

