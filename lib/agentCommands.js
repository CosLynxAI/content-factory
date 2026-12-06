const path = require("path");
const library = require("./library");
const filmEngine = require("./filmEngine");
const policy = require("./util/agentPolicy");
const { HOST_ROOT, FACTORY_ROOT: FACTORY_DIR } = require("./util/paths");

// What a licence must be for a file a posted reel carries (a commercial use, changed and credited in the post): public
// domain, CC0 or CC BY, in the words the sources use ("CC BY 4.0", "CC Attribution", "Public domain", "PDM", "PD-USGov").
// Never ShareAlike (CC BY-SA): it would bind the reel's own licence. Never NC or ND.
const FREE_LICENCE = /^(cc0|pdm|public domain|pd\b|(cc[- ]?)?(by|attribution)\b(?![- ]?(sa\b|share-?alike|nc\b|nd\b|non-?commercial|no-?derivs|no-?derivatives)))/i;
// The same as a licence's address (archive.org's licenseurl): the public domain mark, the old public domain dedication,
// CC0 and CC BY; never BY-SA, NC or ND.
const FREE_LICENCE_URL = /creativecommons\.org\/(publicdomain\/(zero|mark)\/|licenses\/(by|publicdomain)\/)/i;
// A public-domain archive's item credited to someone else (a wire agency, a company, a university): theirs, never taken.
const THIRD_PARTY_CREDIT = /©|copyright|courtesy of/i;

// A headless run ends with its reply: tools that wait for a later turn would leave a render half done.
const DISALLOWED_TOOLS = ["ScheduleWakeup", "Monitor", "CronCreate", "CronDelete", "CronList", "TaskStop", "RemoteTrigger", "PushNotification"];
/**
 * Everything the agent is refused on top of what is not allowed: WebFetch (it cannot be held to public addresses: the
 * factory's page reader reads the web), secrets anywhere (the host's
 * and the factory's .env, all of ~/.claude, the logged-in Chrome profile, keys), writes to the library
 * (an --add-dir, so otherwise writable; the library a frozen view links into, too) and to every file of the workspace that a runner executes or
 * loads as config, and the installed packages (the engine's shared install behind the workspace's
 * node_modules junction, and the factory's own).
 */
function agentDenied(workDir) {
  return [
    ...DISALLOWED_TOOLS, "WebFetch",
    ...policy.secretRules({ roots: [HOST_ROOT, FACTORY_DIR, workDir] }),
    // (the paid-voice budget ledger: the session never writes it, so deleting or rewriting it cannot reset the cap)
    `Edit(${policy.rulePath(path.join(workDir, "calls.jsonl"))})`,
    `Write(${policy.rulePath(path.join(workDir, "calls.jsonl"))})`,
    // (the session's command files and Claude Code's project files in its folder: a write there would run as node run.js or load as the project's settings)
    ...["run.js", "lib/**", ".claude/**", ".mcp.json"].map((g) => `Write(${policy.rulePath(workDir)}/${g})`),
    // (a run's frozen view links the library's media and vendored folders whole: the library itself is refused too)
    ...[...new Set([library.LIB, library.HOME, ...factoryDirs()])].flatMap(policy.libraryRules),
    // (the owner's staged inputs are read-only: an in-place overwrite would destroy the original upload)
    ...["footage", "examples"].flatMap((d) => [`Edit(${policy.rulePath(path.join(workDir, d))}/**)`, `Write(${policy.rulePath(path.join(workDir, d))}/**)`]),
    ...policy.surfaceRules(workDir, filmEngine.ENGINE_DIR),
    `Edit(${policy.rulePath(path.join(FACTORY_DIR, "node_modules"))}/**)`, `Edit(${policy.rulePath(path.join(filmEngine.ENGINE_DIR, "node_modules"))}/**)`,
  ];
}
/**
 * The tools that exist at all in an agent run (--tools): files, the shell (held to agentTools by the
 * permission rules) and web search (no task list: its bookkeeping turns each re-read the whole context); a skill session adds Agent and Skill (lib/directorSession.js
 * sessionArgs: a sub-agent keeps the session's allow and deny rules). Everything else (WebFetch, workflows, messages,
 * schedules, worktrees) is not even offered, and no MCP server is loaded (--strict-mcp-config: a headless run otherwise
 * gets the account's claude.ai connectors) but where a skill reads in the owner's Chrome (--chrome: every other tool refused;
 * its settings' disableClaudeAiConnectors keeps the connectors out).
 */
const agentToolSet = () => ["Read", "Write", "Edit", "Glob", "Grep", "Bash", "WebSearch"];
/**
 * The factory's own folders a segment is handed files in, outside the library (read-only: agentDenied): the kit boards
 * (state/kit-boards, made before the story segment), the kit sheets and full cards
 * (engine/plates, engine/plates-wide, engine/kits) and the film judge's anchor stores (the owner's rated films a judge pack points into).
 */
// (a store inside the library is read with it)
const factoryDirs = () => [...new Set([require("./kits").BOARDS, require("./kits").PLATES, require("./kits").PLATES_WIDE, path.join(FACTORY_DIR, "engine", "kits"), ...require("./filmJudge").STORES])].filter((d) => require("fs").existsSync(d)).filter((d) => { const r = path.relative(library.HOME, d); return r.startsWith("..") || path.isAbsolute(r); });
module.exports = { FREE_LICENCE, FREE_LICENCE_URL, THIRD_PARTY_CREDIT, DISALLOWED_TOOLS, agentDenied, agentToolSet };
