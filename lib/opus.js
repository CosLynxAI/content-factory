/**
 * Opus for the content factory: the local Claude Code CLI (`claude -p`) on the machine that runs the
 * factory, signed in with the Claude plan, or on an Anthropic API key when the studio says so (auth(), below).
 * The model and the effort of each stage are config.models (stage(name)); a call that names no stage
 * runs config.models.model at config.models.effort, within the time-out its caller gives.
 * Every run leaves a receipt (callMark, callsSince, writeCalls): its stage, the model and effort its
 * arguments carried, how many images it was given to look at, how long it took, what it cost and whether it
 * answered, with its prompt's size and when its first and last output, its answer and its exit came.
 */
const fs = require("fs");
const os = require("os");
const path = require("path");
const { spawn } = require("child_process");
const config = require("../config");
const proc = require("./util/proc");
const { killTree, killAll, childEnv } = proc;
const disk = require("./util/disk");
const { writeJsonAtomic } = require("./util/json");
const { eachLine } = require("./util/text");
const { logger } = require("./util/log");
const { STATE_DIR } = require("./util/paths");
const events = require("./events");

// The receipts of the claude runs, oldest first and at most RECEIPTS_MAX (past it the oldest are dropped);
// `runs` counts every run ever made, so a mark taken before some were dropped still holds.
const RECEIPTS_MAX = 2000;
const receipts = [];
let runs = 0;

/** A mark to read the calls made after it with callsSince(): the number of claude runs so far. */
const callMark = () => runs;

/** The receipts of the runs made since `mark` (those the cap still holds), oldest first. */
function callsSince(mark) {
  const n = Math.min(receipts.length, runs - (Number(mark) || 0));
  return n > 0 ? receipts.slice(-n) : [];
}

// The API's list prices, USD per million tokens, for one case only: a session killed before
// its result event (a time box, a stop) has no total_cost_usd, so it is priced from its own messages' usage. A cache
// write is 1.25x the input price for 5 minutes, 2x for an hour. A model not listed is priced at nothing, its tokens kept.
const PRICES = { "claude-opus-5-5": { in: 4, out: 20, read: 0.2 }, "claude-sonnet-5-5": { in: 2, out: 10, read: 0.2 }, "claude-haiku-4-5": { in: 1, out: 5, read: 0.1 } };
/**
 * What a session spent by its stream's messages (message id -> { model, usage }, each message's last usage), as a result
 * event would say it: { usage, total_cost_usd, num_turns, estimated }; null with none.
 */
function spentByMessages(messages) {
  if (!messages.size) return null;
  const usage = { input_tokens: 0, cache_read_input_tokens: 0, cache_creation_input_tokens: 0, output_tokens: 0 };
  let usd = 0;
  for (const { model, usage: u } of messages.values()) {
    const n = (k) => Number(u?.[k]) || 0;
    const write = n("cache_creation_input_tokens");
    const hour = Math.min(write, Number(u?.cache_creation?.ephemeral_1h_input_tokens) || 0);
    for (const k of Object.keys(usage)) usage[k] += n(k);
    const p = Object.entries(PRICES).find(([id]) => String(model || "").startsWith(id))?.[1];
    if (p) usd += (n("input_tokens") * p.in + n("output_tokens") * p.out + n("cache_read_input_tokens") * p.read + (write - hour) * p.in * 1.25 + hour * p.in * 2) / 1e6;
  }
  return { usage, total_cost_usd: Math.round(usd * 1e6) / 1e6, num_turns: messages.size, estimated: true };
}

/**
 * What one session has used of the 5-hour plan window, from the rate_limit_events of its stream (the window's utilization,
 * 0-1, account-wide): `win` is { used, last, resetsAt }, the utilization gained since the first event, kept across a window
 * that rolls over (its resetsAt changes: the new window's first value is only a new baseline). Returns the new state.
 */
function windowSeen(win, w) {
  const u = Number(w?.utilization);
  if (!Number.isFinite(u)) return win;
  if (!win || win.resetsAt !== w.resetsAt) return { used: win?.used || 0, last: u, resetsAt: w.resetsAt };
  return { used: win.used + Math.max(0, u - win.last), last: u, resetsAt: w.resetsAt };
}
/** The 5-hour plan window as the session the work runs in has seen it ({ used: its share so far, 0-1, resetsAt: epoch s }), or null with no event read yet. */
const planWindow = () => proc.session()?.window || null;

// (a system prompt passed as a file counts by its size: bytes, near enough its characters)
const fileChars = (f) => { try { return f ? fs.statSync(f).size : 0; } catch { return 0; } };

// A resumed session's result event says what the whole session has cost so far (summing the rows counted $100.09
// against $31.92 spent): the receipt and the key's spend take the
// difference from the last total this process read of the same session. An estimate (spentByMessages: a session
// killed before its result) is priced from this run's own messages, so it is added to the session's total as it is.
// shortcut: a session first seen resumed (one this process never ran) keeps its whole total; only a restart mid-chain does that.
const lastTotal = new Map();
/** The session totals a previous process left in today's spend file (a restart loses the in-memory map, not the totals). */
const sessionTotals = () => { try { const s = JSON.parse(fs.readFileSync(SPEND, "utf8")); return s.day === today() && s.sessions && typeof s.sessions === "object" ? s.sessions : {}; } catch { return {}; } };
function spent(session, parsed) {
  const total = Number(parsed?.total_cost_usd) || 0;
  if (!session) return total;
  let before = lastTotal.get(session);
  if (before === undefined) before = Number(sessionTotals()[session]) || 0;
  const next = parsed?.estimated ? before + total : Math.max(before, total);
  lastTotal.delete(session);
  lastTotal.set(session, next);
  if (lastTotal.size > RECEIPTS_MAX) lastTotal.delete(lastTotal.keys().next().value);
  try {
    disk.withLock(`${RESERVED}.lock`, () => {
      let s = {};
      try { s = JSON.parse(fs.readFileSync(SPEND, "utf8")); } catch { /* none yet */ }
      if (s.day !== today()) s = { day: today(), usd: 0 };
      const kept = Object.entries({ ...(s.sessions || {}), [session]: next });
      s.sessions = Object.fromEntries(kept.slice(-200));
      writeJsonAtomic(SPEND, s);
    });
  } catch { /* the in-memory total still guards this process */ }
  return parsed?.estimated ? total : Math.round(Math.max(0, total - before) * 1e6) / 1e6;
}

/**
 * One receipt: what reached the child (the values after --model and --effort, "" when absent; `modelUsed`, the exact model id
 * the answer says it ran on; how many images it
 * was given; the prompt's characters, stdin's and the system prompt's) and how it ended: ms from the start to its
 * first and last output, to its answer (the result event) and to its exit, each null when it never came (an exit
 * after the receipt is added to it then: a session killed once its answer was in hand). With them, what the call did:
 * `act`, the studio step it ran in (lib/events.js; "" outside a run); `log`, its transcript's file name (an agent session's
 * turn: agent.build.kits.exit.log), so each turn's minutes are measured run over run; `session` and `resumed` (it went on with a session's
 * earlier turns: --resume); `writes`, the files its own tools wrote (Write, Edit, MultiEdit, NotebookEdit; relative to its
 * folder when inside it); and from a streamed session's messages `contextMax`, the most context one turn held (its input,
 * cache reads and cache writes), and `compactions`, how often Claude Code compacted it (`compactAt`: the message the first
 * came after). The orchestration table reads them (lib/debugReport.js orchestration). Returns the receipt.
 */
function record({ at, act = "", log = "", stage, args, images, started, parsed, ok, error, key, input = "", times = {}, did = {} }) {
  const after = (flag) => { const i = args.indexOf(flag); return i >= 0 && i + 1 < args.length ? String(args[i + 1]) : ""; };
  const turns = Number(parsed?.num_turns) || 0;
  const since = (t) => (t && started ? t - started : null);
  const resumed = args.includes("--resume");
  const session = (typeof parsed?.session_id === "string" && parsed.session_id) || did.session || (resumed ? after("--resume") : "") || null;
  const costUsd = spent(session, parsed);
  const receipt = {
    at, act, ...(log ? { log } : {}), stage, model: after("--model"), modelUsed: Object.keys(parsed?.modelUsage || {})[0] || "", effort: after("--effort"), images, ms: started ? Date.now() - started : 0,
    promptChars: String(input ?? "").length + after("--system-prompt").length + after("--append-system-prompt").length + fileChars(after("--append-system-prompt-file")),
    firstOutMs: since(times.firstOut), lastOutMs: since(times.lastOut), answerMs: since(times.answer), exitMs: since(times.exit),
    // (input_tokens is only the uncached part: an agent session's real input is its cache reads and writes)
    inputTokens: parsed?.usage?.input_tokens || 0, cacheReadTokens: parsed?.usage?.cache_read_input_tokens || 0, cacheWriteTokens: parsed?.usage?.cache_creation_input_tokens || 0,
    outputTokens: parsed?.usage?.output_tokens || 0, costUsd,
    // (priced from the session's own messages: it was killed before its result event, spentByMessages)
    ...(parsed?.estimated ? { costEstimated: true } : {}),
    turns, ok, error, auth: key ? "apiKey" : "plan",
    session, resumed, writes: [...(did.writes || [])].slice(0, 200), contextMax: did.contextMax ?? null, compactions: did.compactions || 0,
    ...(did.compactions ? { compactAt: did.compactAt } : {}),
  };
  receipts.push(receipt);
  if (key && costUsd > 0) addKeySpend(costUsd);
  // (a call that opens an image takes a turn for the Read: one turn means it answered without looking)
  if (ok && images > 0 && turns === 1) logger.warn(`Factory: the ${stage} call was given ${images} image(s) to look at and answered without opening any.`);
  runs++;
  if (receipts.length > RECEIPTS_MAX) receipts.splice(0, receipts.length - RECEIPTS_MAX);
  return receipt;
}

/**
 * On Windows an npm install puts `claude.cmd` on PATH, and spawn() cannot run a .cmd without a
 * shell (which would mangle long multi-line args). Resolve to the claude.exe the shim launches, or to the node script an
 * npm shim of one runs (`"%dp0%\...\cli.js"`: launchOf starts it with node; the shim's own node.exe is never the program).
 * Accepts a bare name ("claude"), or an absolute path with or without extension, quoted or not.
 */
function resolveBin(bin, { platform = process.platform, pathEnv = process.env.PATH, home = os.homedir() } = {}) {
  // ("~" too, as config.js paths take it: spawn() never expands it, and the claude installer's ~/.local/bin is one)
  bin = String(bin || "claude").trim().replace(/^"(.*)"$/, "$1").replace(/^~(?=$|[\\/])/, () => home);
  if (platform !== "win32") return bin;
  const fromShim = (cmd) => {
    if (!fs.existsSync(cmd)) return null;
    // (the shim's own path is Windows', separated by backslashes: split on either, so any host can read one)
    const named = [...fs.readFileSync(cmd, "utf8").matchAll(/"%dp0%\\?([^"]+\.(?:exe|[cm]?js))"/gi)].map((m) => m[1]).filter((f) => !/^node\.exe$/i.test(f));
    return named.map((f) => path.join(path.dirname(cmd), ...f.split(/[\\/]/))).find((f) => fs.existsSync(f)) || null;
  };
  const ext = path.extname(bin).toLowerCase();
  if (ext === ".exe") return bin;
  if (ext === ".cmd") return fromShim(bin) || bin;
  if (path.isAbsolute(bin)) return (fs.existsSync(`${bin}.exe`) && `${bin}.exe`) || fromShim(`${bin}.cmd`) || bin;
  for (const raw of String(pathEnv || "").split(path.win32.delimiter)) {
    const dir = raw.trim().replace(/^"(.*)"$/, "$1");
    if (!dir) continue;
    const exe = path.join(dir, `${bin}.exe`);
    if (fs.existsSync(exe)) return exe;
    const viaShim = fromShim(path.join(dir, `${bin}.cmd`));
    if (viaShim) return viaShim;
  }
  // (Claude Code's own installer puts claude.exe in ~/.local/bin and may leave that folder off PATH)
  const own = path.join(home, ".local", "bin", `${bin}.exe`);
  return fs.existsSync(own) ? own : bin;
}
/** A resolved program (resolveBin) as spawn() starts it with `args`: [file, args]; a node script runs under this node. */
const launchOf = (bin, args = []) => (/\.[cm]?js$/i.test(bin) ? [process.execPath, [bin, ...args]] : [bin, args]);
let resolvedBin = null;
// (a name not found yet is looked up again: Claude Code installed from the studio's Machine page is found with no restart)
const claudeBin = () => (resolvedBin && path.isAbsolute(resolvedBin) ? resolvedBin : (resolvedBin = resolveBin(config.machine.claudeBin)));
// A program's own name, without its folder, quotes or Windows extension ("C:/npm/claude.cmd" -> "claude").
const programName = (bin) => String(bin).trim().replace(/^"(.*)"$/, "$1").split(/[\\/]/).pop().replace(/\.(exe|cmd|bat|ps1)$/i, "").toLowerCase();

// The tools that write a file, and a path as a receipt keeps it: relative to the call's folder when inside it, with forward slashes.
const WRITE_TOOLS = ["Write", "Edit", "MultiEdit", "NotebookEdit"];
const relTo = (root, p) => { const r = root ? path.relative(path.resolve(root), path.resolve(root, p)) : p; return (r && !r.startsWith("..") && !path.isAbsolute(r) ? r : p).split("\\").join("/"); };

const RESULT_GRACE_MS = 30000;
// Node fires a timer set past 2^31-1 ms after 1 ms: no call's time-out goes past six hours.
const MAX_TIMEOUT_MS = 6 * 60 * 60 * 1000;
const minutes = (m) => Math.max(1, Number(m) || 0) * 60 * 1000;

/** A stage's {model, effort} from config.models (each "" = the defaults claudeArgs applies), and its name for the receipt. */
const stage = (name) => ({ model: config.models[name]?.model || "", effort: config.models[name]?.effort || "", stage: name });

let aborted = false;
let abortWhy = "";
/**
 * Stops everything: running claude processes and renders die, and new claude runs are refused until resetAbort().
 * `why` is what every call refused or killed says (the story's failure on the run's page): the owner's Stop says so,
 * never "the factory is shutting down". A real run stop: the owner's Stop, a shutdown, Director's time out, a benchmark's.
 */
function abortAll(why = "") {
  aborted = true;
  abortWhy = String(why || abortWhy || "");
  killAll();
}
const resetAbort = () => { aborted = false; abortWhy = ""; };
/** The innermost session (session()) the current work runs in that was stopped, or null. */
const stoppedSession = () => { for (let s = proc.session(); s; s = s.parent) if (s.aborted) return s; return null; };
/** Whether the work asking is stopped: the whole run, or the session it runs in. */
const isAborted = () => aborted || !!stoppedSession();

/**
 * Runs `fn` as a session of its own (a parallel builder, one director's beat): the claude runs and renders started in it are
 * its own, and its own failure (abortSession: a skipped duty, a refused read, a degraded path) ends it alone, its runs
 * killed and its new ones refused, the ABORTED error thrown to its caller, which decides whether the run goes on. A run
 * stop (abortAll) still ends every session.
 */
const session = (fn) => proc.inSession({ parent: proc.session(), live: new Set(), aborted: false, why: "" }, fn);
/**
 * A session's own failure: the session the work runs in stops (its claude runs and renders die); outside a session the
 * work is the run's, and the run stops (abortAll).
 */
function abortSession(why = "") {
  const s = proc.session();
  if (!s) return abortAll(why);
  s.aborted = true;
  s.why = String(why || s.why || "");
  for (const c of s.live) killTree(c);
}

/**
 * Failures that say nothing about the story (Claude down, plan limit, shutting down, the film engine unable
 * to run here, disk, every voice provider refusing): they never use up a story's attempts. Known by their
 * code only: a story's own failure can quote anything in its message ("quota", "429", a slug). A tampered
 * workspace is never one.
 */
const INFRA_CODES = ["ABORTED", "OPUS_UNAVAILABLE", "MODEL_ACCESS", "PLAN_LIMIT", "OFFLINE", "ENGINE_MISSING", "NO_BROWSER", "VOICE_FAILED", "ENOSPC", "EBUSY"];
const isInfraFailure = (e) => e?.code !== "WORKSPACE_TAMPERED" && (INFRA_CODES.includes(e?.code) || Number(e?.apiErrorStatus) === 429);

// A plan limit in Claude Code's own words, read only from its own error output, never from an agent's transcript:
// "Claude usage limit reached|<reset>" (the older line), "You've hit your limit · resets 3pm", "You've hit your session limit · ...",
// "5-hour limit reached ∙ resets 3pm", and the API's rate_limit_error. Nothing that merely mentions a limit, a quota,
// a reset or a 429 matches: a false match would wait for hours (tests/apiKey.test.js holds the near misses).
const PLAN_LIMIT = /\bclaude (?:ai )?usage limit reached|\byou(?:'|\u2019)?ve hit your (?:[\w-]+ )?limit\b|\blimit reached\s*[\u2219\u00b7\u2022|]\s*resets\b|"type"\s*:\s*"rate_limit_error"/i;
// Signed out ("Not logged in · Please run /login", an expired or invalid key): Claude is unavailable, never the work's
// own failure, so a run stops to be resumed once the CLI is signed in again.
const SIGNED_OUT = /not logged in|please run \/login|invalid api key|authentication[_ ]error|oauth token (has )?expired/i;
// No network ("API Error: Can't reach the API server — check your internet or DNS (ENOTFOUND)"):
// Claude is out of reach, never the work's own failure, so the call waits for the network and goes on.
const OFFLINE = /can.t reach the api server|connection error|ENOTFOUND|EAI_AGAIN|ECONNREFUSED|ECONNRESET|ETIMEDOUT|getaddrinfo|fetch failed|socket hang up/i;
// The model asked for is not on this plan, or no model at all ("There's an issue with the selected model (x). It may not
// exist or you may not have access to it", the API's not_found_error): asking again never helps, so the run stops at once
// with the fix, and no story spends an attempt on it. (The model itself is what is not found: "too long for the model's
// context, not supported" is some other failure, and a run stopped on it would be told the wrong fix.)
const MODEL_ACCESS = /issue with the selected model|may not exist or you may not have access|not_found_error[^\n]{0,80}model|\bmodel\b[^\n,;]{0,60}\b(is|was) (not found|not available|not supported)|invalid model|(not|n't) (available|included) (on|with|in) (your|this) plan|do(es)? not have access to (this|the) model/i;
/** What to do when the plan refuses `model`. */
const modelFix = (model) => `your Claude plan cannot use the model "${model || config.models.model}": set one it has in config.js (models.model, or the stage's own model), or move to a plan that has it; npm run setup's Claude step checks each model config.js names`;
const modelOf = (args) => (args.includes("--model") ? args[args.indexOf("--model") + 1] : "");
const claudeError = (message, own, extra = {}, model = "") => (MODEL_ACCESS.test(own)
  ? Object.assign(new Error(`${modelFix(model)} (${message})`), { code: "MODEL_ACCESS" }, extra)
  : Object.assign(new Error(message), PLAN_LIMIT.test(own) ? { code: "PLAN_LIMIT" } : SIGNED_OUT.test(own) ? { code: "OPUS_UNAVAILABLE" } : OFFLINE.test(own) ? { code: "OFFLINE" } : {}, KEY_REFUSED.test(own) ? { keyRefused: true } : {}, extra));

const abortedError = () => Object.assign(new Error((aborted ? abortWhy : stoppedSession()?.why) || "the factory is shutting down"), { code: "ABORTED" });
const unavailable = (e) => Object.assign(new Error(`Could not start Claude Code ("${claudeBin()}"): ${e.message}. Install it (${require("./setup").installCommand("claude")}), then run claude once and sign in`), { code: "OPUS_UNAVAILABLE" });
const TAIL = 20000;

/*
 * How the calls sign in: the studio's `claude` setting (lib/checkpoints.js; npm run setup asks). "plan", the default,
 * gives the child no key, so Claude Code uses its own login. "apiKey" gives it config.keys.anthropic (.env
 * ANTHROPIC_API_KEY) as ANTHROPIC_API_KEY, which `claude -p` always uses when it is set (code.claude.com/docs/en/
 * authentication, "Authentication precedence"); no other child ever gets it (lib/util/proc.js childEnv). On "plan" with a
 * key and a daily cap (keyUsdDay), a plan limit is carried on the key until the plan resets, up to the cap, counted from
 * the calls' own total_cost_usd: each such call holds a share of what is left of the cap as its --max-budget-usd (reserveKey:
 * calls running at once share what is left, never more between them), so a long call stops at its share rather than past
 * the cap, and goes on (a session resumed on a new share), or waits, on the plan. A key missing or refused never stops a run:
 * the calls go on, or wait, on the plan. (Read only from Claude Code's own error text, like PLAN_LIMIT: an agent's
 * answer that mentions an invalid API key is not a refusal.)
 */
const KEY_REFUSED = /invalid api key|invalid x-api-key|authentication_error|credit balance (?:is )?too low/i;
const SPEND = path.join(STATE_DIR, "api-spend.json");
let keyRefused = false; // (this process's: once refused, the key is not tried again until the next run)
let keyUntil = 0; // (on "plan": the plan's limit is carried on the key until then)
let toldNoKey = false;
const today = () => new Date().toLocaleDateString("en-CA");
/** What the key spent today (this machine's local day), in USD. */
function keySpentToday() {
  try { const s = JSON.parse(fs.readFileSync(SPEND, "utf8")); return s.day === today() ? Number(s.usd) || 0 : 0; } catch { return 0; }
}
function addKeySpend(usd) {
  // (the file also holds the session totals spent() reads after a restart: a day's spend is added to it, never written over it)
  try { disk.withLock(`${RESERVED}.lock`, () => writeJsonAtomic(SPEND, { sessions: sessionTotals(), day: today(), usd: Math.round((keySpentToday() + usd) * 10000) / 10000 })); } catch (e) { logger.warn(`Factory: the API key's spend was not recorded (${e.message}).`); }
}

// What the calls on the key hold of the day's cap while they run: { day, holds: [{ id, pid, usd }] } (reserveKey), in a
// file every process shares, under one lock with the spend.
const RESERVED = path.join(STATE_DIR, "api-reserve.json");
// An agent's session holds this share of what is left of the cap at most (a builder batch is 4 sessions): at its end it
// resumes on a new share, losing nothing.
const KEY_SHARES = 4;
let holdSeq = 0;
const readHolds = (file) => { try { const r = JSON.parse(fs.readFileSync(file, "utf8")); return r.day === today() ? r.holds.filter((h) => h.pid === process.pid || disk.alive(h.pid)) : []; } catch { return []; } };
/**
 * Holds a share of what is left of the day's cap (`capUsd` less what the key spent today) for one call on the key, its
 * --max-budget-usd: what no other running call holds, and for an agent's session (`session`) at most a KEY_SHARES-th of
 * what is left, so calls running at once share it and never hold more between them (rounded down to the cent; with no
 * other hold, up, a cent at least, as a lone call always had it). Holds of a dead process or another day are dropped.
 * Returns { id, usd }, or null when nothing is free.
 */
function reserveKey(capUsd, { session = false, file = RESERVED } = {}) {
  return disk.withLock(`${file}.lock`, () => {
    const holds = readHolds(file);
    const left = capUsd - keySpentToday();
    const free = left - holds.reduce((n, h) => n + h.usd, 0);
    const want = session ? Math.min(free, left / KEY_SHARES) : free;
    const usd = holds.length ? Math.floor(want * 100) / 100 : free > 0 ? Math.max(0.01, Math.ceil(want * 100) / 100) : 0;
    const hold = usd >= 0.01 ? { id: `${process.pid}-${++holdSeq}`, pid: process.pid, usd } : null;
    writeJsonAtomic(file, { day: today(), holds: hold ? [...holds, hold] : holds }, { space: 0 });
    return hold;
  });
}
/** Gives back what a call held (reserveKey) once it ends. */
function releaseKey(hold, { file = RESERVED } = {}) {
  if (hold) try { disk.withLock(`${file}.lock`, () => writeJsonAtomic(file, { day: today(), holds: readHolds(file).filter((h) => h.id !== hold.id) }, { space: 0 })); } catch (e) { logger.warn(`Factory: a call's share of the API key's cap was not given back (${e.message}); it goes with its process.`); }
}
/** How the calls sign in now: { mode: "plan" | "apiKey", key ("" when .env has none), capUsd (keyUsdDay), spentUsd (today) }. */
function auth() {
  const s = require("./checkpoints").settings();
  return { mode: s.claude, key: String(config.keys.anthropic || "").trim(), capUsd: s.keyUsdDay, spentUsd: keySpentToday() };
}
/** The key the next call runs on, or "" for the plan. */
function callKey() {
  const a = auth();
  if (a.mode === "apiKey" && !a.key && !toldNoKey) {
    toldNoKey = true;
    logger.warn("Factory: the studio says to run on an Anthropic API key, but ANTHROPIC_API_KEY is not set in .env: the calls run on the Claude plan.");
  }
  if (!a.key || keyRefused) return "";
  if (a.mode === "apiKey") return a.key;
  return Date.now() < keyUntil && a.spentUsd < a.capUsd ? a.key : "";
}
/** The environment that makes a claude run outside runOnce (setup's sign-in check) sign in as the calls do. */
const authEnv = () => { const key = callKey(); return childEnv(key ? { ANTHROPIC_API_KEY: key } : {}); };

/**
 * Runs `claude -p` with the prompt on stdin. Resolves with the final text result.
 * Output is parsed as it streams: only the last "result" event and a short tail are kept in
 * memory (the full transcript goes to logFile, added to its end with `append`). On timeout the whole process tree is killed.
 * `stage` labels the run's receipt (opus.stage(name) gives it with the model and effort), and `images` says on it
 * how many images the prompt gives the run to look at.
 */
function runOnce(args, { input, cwd, timeoutMs, logFile = null, append = false, stream = false, env = {}, bin = null, stage = "call", images = 0, key = callKey(), notCounted }) {
  if (stream) {
    // Live transcript: one JSON event per line; the last "result" event carries the answer.
    const i = args.indexOf("--output-format");
    if (i >= 0) args = [...args.slice(0, i), "--output-format", "stream-json", "--verbose", ...args.slice(i + 2)];
  }
  const at = new Date().toISOString();
  const act = events.current() || "";
  const sess = proc.session();
  return new Promise((resolve, reject) => {
    let settled = false;
    let log = null;
    let started = 0;
    let answered = null; // the result event once one is read: its usage and cost go on the receipt
    const messages = new Map(); // (a streamed session's messages' usage: its cost when no result event comes)
    // (what a streamed session did, for its receipt: the files its tools wrote, its compactions)
    const did = { writes: new Set(), compactions: 0, compactAt: null };
    // (a streamed session's id and the plan's last reset time: a plan limit is waited out and the session resumed)
    let sessionId = null;
    let resetsAt = 0;
    // (when the first and last output, the answer and the exit came, for the receipt)
    const times = { firstOut: 0, lastOut: 0, answer: 0, exit: 0 };
    let receipt = null;
    // Every way a run ends comes through here, once, and leaves one receipt. `why` names the receipt's error
    // where the rejection's own code or message would not (a time-out).
    const finish = (fn, v, why = "") => {
      if (settled) return;
      settled = true;
      // (the log closes here too: a child whose pipes a grandchild holds never fires "close"; the call ends once it is
      // on disk, so what reads the stream next, the job page or its calls.json, reads it whole)
      const closing = log;
      log = null;
      const ok = fn === resolve;
      const contextMax = messages.size ? Math.max(...[...messages.values()].map(({ usage: u }) => (Number(u?.input_tokens) || 0) + (Number(u?.cache_read_input_tokens) || 0) + (Number(u?.cache_creation_input_tokens) || 0))) : null;
      receipt = record({ at, act, log: logFile ? path.basename(logFile) : "", stage, args, images, started, parsed: answered || spentByMessages(messages), ok, error: ok ? "" : why || v?.code || String(v?.message ?? v).slice(0, 120), key, input, times, did: { ...did, session: sessionId, contextMax } });
      if (!ok && v instanceof Error) Object.assign(v, { sessionId: sessionId || answered?.session_id || null, resetsAt, costUsd: receipt.costUsd });
      if (!ok && key && v?.keyRefused) {
        keyRefused = true;
        logger.warn(`Factory: Anthropic refused the API key on the ${stage} run; this run goes on on the Claude plan (npm run doctor checks the key).`);
      }
      if (closing) closing.end(() => fn(v)); else fn(v);
    };
    if (isAborted()) return finish(reject, abortedError());
    // A test never starts the real Claude Code, named bare or by its full path: a step it forgot to stub
    // fails here (claude.test.js points config.machine.claudeBin at a fake one).
    if (process.env.NODE_TEST_CONTEXT && !bin && programName(config.machine.claudeBin) === "claude") {
      return finish(reject, Object.assign(new Error("a test reached the real Claude Code: stub opus.ask/opus.runClaude, or point config.machine.claudeBin at a fake"), { code: "OPUS_UNAVAILABLE" }));
    }
    let child;
    try {
      // Claude Code caps one response at 15k output tokens by default; a treatment at high effort
      // (thinking counts), or an agent writing a whole scene file, goes past it and the call fails
      // outright. config.models.maxOutputTokens is a floor: a lower cap inherited from a parent
      // shell (e.g. a Claude Code terminal) must not break the factory.
      const cap = { CLAUDE_CODE_MAX_OUTPUT_TOKENS: String(Math.max(Number(config.models.maxOutputTokens) || 64000, Number(process.env.CLAUDE_CODE_MAX_OUTPUT_TOKENS) || 0)) };
      // (a headless session ends with its turn, and Claude Code kills what still runs in the background 10 minutes on:
      // its subagents and shells run in the foreground, so a director's builders always finish and hand back)
      const envOut = childEnv({ ...cap, CLAUDE_CODE_DISABLE_BACKGROUND_TASKS: "1", ...env, ...(key ? { ANTHROPIC_API_KEY: key } : {}) });
      // Started from a Claude Code terminal, these would make the child a nested session and override --effort.
      for (const k of ["CLAUDECODE", "CLAUDE_CODE_ENTRYPOINT", "MAX_THINKING_TOKENS"]) delete envOut[k];
      started = Date.now();
      child = spawn(...launchOf(bin || claudeBin(), args), { cwd, env: envOut, stdio: ["pipe", "pipe", "pipe"], windowsHide: true, detached: process.platform !== "win32" });
    } catch (e) {
      return finish(reject, unavailable(e));
    }
    const untrack = proc.track(child);
    child.once("exit", () => {
      untrack();
      times.exit = Date.now();
      if (receipt) receipt.exitMs = times.exit - started;
    });
    if (logFile) {
      // (a resumed session's transcript goes on after the one it resumes: what it opened before the stop still counts)
      log = fs.createWriteStream(logFile, { flags: append ? "a" : "w" });
      log.on("error", () => { log = null; });
    }
    let line = "";
    let result = null;
    // (Claude Code's background agents: a turn that ends while they run is not the session's end; their notices wake it
    // again. `live` is how many run, `idle` whether the last thing the session did was end a turn.)
    let live = 0, idle = false;
    let tail = "";
    // Non-stream replies are one JSON envelope: keep all of it (a long brief easily passes 20k chars).
    let full = "";
    const FULL_CAP = 16 * 1024 * 1024;
    let err = "";
    const keep = (s, add) => (s + add).slice(-TAIL);
    child.stdout.setEncoding("utf8");
    child.stderr.setEncoding("utf8");
    child.stdout.on("data", (d) => {
      times.lastOut = Date.now();
      times.firstOut ||= times.lastOut;
      if (log) log.write(d);
      tail = keep(tail, d);
      if (!stream && full.length < FULL_CAP) full += d;
      if (!stream) {
        // (the whole envelope is the answer in hand, as a stream's result event is: a claude that then never closes its
        // pipe, held by a child of its own, is ended after the grace instead of timing out with the answer read)
        if (!result && /}\s*$/.test(d)) try { const ev = JSON.parse(full); if (ev?.type === "result") { result = ev; armGrace(); } } catch { /* not whole yet */ }
        return;
      }
      line += d;
      let nl;
      while ((nl = line.indexOf("\n")) >= 0) {
        const one = line.slice(0, nl).trim();
        line = line.slice(nl + 1);
        if (one.startsWith("{") && one.includes('"background_tasks_changed"')) try {
          const ev = JSON.parse(one);
          if (ev.subtype === "background_tasks_changed") { live = Array.isArray(ev.tasks) ? ev.tasks.length : 0; if (!live && idle) armGrace(); }
        } catch { /* not an event line */ }
        // (the session went on after a result: its answer is not in hand yet)
        if (idle && one.startsWith("{") && /"type":"(assistant|user)"|"subtype":"init"/.test(one)) { idle = false; clearTimeout(grace); grace = null; }
        if (one.startsWith("{") && one.includes('"type":"assistant"')) try {
          const m = JSON.parse(one).message;
          if (m?.id && m.usage) messages.set(m.id, { model: m.model, usage: m.usage });
          for (const c of Array.isArray(m?.content) ? m.content : []) {
            const file = c?.type === "tool_use" && WRITE_TOOLS.includes(c.name) && (c.input?.file_path || c.input?.notebook_path);
            if (typeof file === "string") did.writes.add(relTo(cwd, file));
          }
        } catch { /* not a message line */ }
        if (one.startsWith("{") && one.includes('"compact_boundary"')) try {
          const ev = JSON.parse(one);
          if (ev.type === "system" && ev.subtype === "compact_boundary") { did.compactions++; did.compactAt ??= messages.size; }
        } catch { /* not an event line */ }
        // (newer Claude Code versions put other keys before "type": match the key anywhere, then check it)
        if (one.startsWith("{") && one.includes('"type":"result"')) try { const ev = JSON.parse(one); if (ev.type === "result") { result = ev; idle = true; if (!live) armGrace(); } } catch { /* not a result line */ }
        else if (one.startsWith("{") && (one.includes('"rate_limit_event"') || (!sessionId && one.includes('"session_id"')))) try {
          const ev = JSON.parse(one);
          sessionId ||= typeof ev.session_id === "string" ? ev.session_id : null;
          // (only a refusal's reset: every turn reports its window's, allowed, and that may not be the one that refused)
          const w = ev.rate_limit_info?.unifiedWindows?.five_hour;
          if (sess && w) sess.window = windowSeen(sess.window, w);
          if (ev.type === "rate_limit_event" && ev.rate_limit_info?.status !== "allowed") resetsAt = Number(ev.rate_limit_info?.resetsAt) * 1000 || resetsAt;
        } catch { /* not an event line */ }
      }
    });
    child.stderr.on("data", (d) => { if (log) log.write(d); err = keep(err, d); });
    // A claude that exits before reading the prompt must reject the promise, not crash the process.
    child.stdin.on("error", () => {});
    // (`timer()` cancels it; the owner's checkpoint waits, `notCounted`, never count: proc.countedTimer)
    const timer = proc.countedTimer(() => {
      clearTimeout(grace);
      killTree(child);
      // an answer already in hand is an answer, not a time-out
      if (result) return settle(result, 0);
      finish(reject, new Error(`claude -p timed out after ${Math.round(timeoutMs / 1000)}s`), "timeout");
    }, Math.min(Math.max(1, Number(timeoutMs) || 0), MAX_TIMEOUT_MS), notCounted);
    // The answer is in hand once the result event arrives: a session that then hangs (a shell left
    // running, stdout held open) is ended after a grace period instead of turning a finished piece
    // into a time-out.
    let grace = null;
    function armGrace() {
      times.answer ||= Date.now();
      if (grace) return;
      grace = setTimeout(() => {
        timer();
        killTree(child);
        settle(result, 0);
      }, RESULT_GRACE_MS);
    }
    function settle(parsed, code) {
      answered = parsed;
      times.answer ||= Date.now();
      // (an error result is Claude Code's own text; any other result is the agent's answer)
      if (parsed.is_error || code !== 0) return finish(reject, claudeError(`claude -p failed: ${String(parsed.result || err).slice(0, 400)}`, `${parsed.is_error ? String(parsed.result || "") : ""}\n${err}`, { ...(parsed.api_error_status ? { apiErrorStatus: Number(parsed.api_error_status) } : {}), ...(parsed.subtype === "error_max_budget_usd" ? { budgetSpent: true } : {}) }, modelOf(args)));
      return finish(resolve, { text: String(parsed.result || ""), raw: parsed, stderr: err });
    }
    child.on("error", (e) => { timer(); clearTimeout(grace); untrack(); finish(reject, unavailable(e)); });
    child.on("close", (code) => {
      timer();
      clearTimeout(grace);
      let parsed = result;
      if (stream && !parsed && line.trim().startsWith("{")) try { const ev = JSON.parse(line.trim()); if (ev.type === "result") parsed = ev; } catch { /* partial */ }
      if (!stream) try { parsed = JSON.parse(full); } catch { /* non-json output */ }
      if (parsed) return settle(parsed, code);
      if (isAborted()) return finish(reject, abortedError());
      // (a streamed stdout is the agent's transcript: only stderr speaks for Claude Code there)
      if (code !== 0) return finish(reject, claudeError(`claude -p exited ${code}: ${(err || tail).slice(-400)}`, stream ? err : `${err}\n${tail}`, {}, modelOf(args)));
      finish(resolve, { text: stream ? tail : full, raw: null, stderr: err });
    });
    child.stdin.end(input);
  });
}

// A plan limit is waited out: the call runs again once the limit resets (a minute past the reset time a streamed
// session read, else tried every pollMs: a refused call costs nothing). A limit that outlasts maxMs (a weekly one)
// fails the call as before, and a stop ends the wait. A network that is down (OFFLINE) is waited for the same way,
// tried every offlinePollMs for offlineMaxMs. A call on the key whose cap the calls beside it hold whole looks again every
// keyPollMs. (the export's: a test waits less)
const LIMIT_WAIT = { pollMs: 15 * 60 * 1000, maxMs: 6 * 60 * 60 * 1000, marginMs: 60 * 1000, offlinePollMs: 2 * 60 * 1000, offlineMaxMs: 30 * 60 * 1000, keyPollMs: 30 * 1000 };
const RESUME_PROMPT = "The Claude plan's usage limit (or a network outage) stopped you, and it has passed. Go on with the work exactly where you stopped: everything you made is still in the workspace.";
/** What a resumed session is told: RESUME_PROMPT, and its time box moved past the wait (the stop time its brief gave is past). */
function resumePrompt(leftMs) {
  const m = Math.floor(leftMs / 60000);
  return `${RESUME_PROMPT} The wait is not counted: you have ${m} minute${m === 1 ? "" : "s"} left, and the run is now stopped at ${new Date(Date.now() + leftMs).toISOString().slice(11, 16)} UTC.`;
}
// The time waited out so far: no budget clock counts it (checkpoints.waitedIn is the owner's). Calls waiting at once
// (the comparison's two) count their wait once: the time while any call waits.
let limitWaited = 0;
let waiting = 0;
let waitFrom = 0;
const limitWaitedMs = () => limitWaited + (waiting ? Date.now() - waitFrom : 0);
/** The budget clock: the time now less the plan limits waited out, so a time box never spends a wait. */
const clock = () => Date.now() - limitWaitedMs();

/** Waits out `ms` of a limit, counted toward no clock (limitWaitedMs); resolves false on a stop. */
async function waitOut(ms) {
  if (waiting++ === 0) waitFrom = Date.now();
  try { return await pause(ms); } finally { if (--waiting === 0) limitWaited += Date.now() - waitFrom; }
}

/** Waits `ms`, or less when the factory stops; resolves false on a stop. */
async function pause(ms) {
  for (const end = Date.now() + ms; Date.now() < end && !isAborted();) await new Promise((r) => setTimeout(r, Math.min(1000, end - Date.now())));
  return !isAborted();
}

/**
 * Runs `claude -p` (runOnce) and waits out a plan limit, then runs it again: a text call asks again, an agent session
 * (stream) is resumed (--resume, its session kept on disk for this) with RESUME_PROMPT and the time it had left, its
 * transcript added to the same log, `resumeNote` after it (what the session re-reads first).
 * The time waited counts toward no clock (limitWaitedMs), nor does `notCounted()` (the owner's checkpoint waits).
 */
// ---------------------------------------------------------------- files a session is handed but may not read
// (a handed file no session could ever open (ten kit boards outside its folders: every Read refused, no kit named) is the
// factory's fault: the run STOPS before the session. One its log shows refused is a skipped duty: that session alone is sent back once with the list, and refused them again, the run STOPS.)

const slash = (p) => String(p).split("\\").join("/").replace(/\/+$/, "");
const fold = (p) => slash(p).toLowerCase();
const under = (p, d) => p === d || p.startsWith(`${d}/`);
/** Every value after each `flag` in `args`, up to the next flag. */
function flagValues(args, flag) {
  const out = [];
  args.forEach((a, i) => { if (a === flag) for (let j = i + 1; j < args.length && !String(args[j]).startsWith("--"); j++) out.push(args[j]); });
  return out;
}
/** What a session is told: its message, and its system part (inline or in its file). */
function handedText(args, input) {
  let file = "";
  for (const f of flagValues(args, "--append-system-prompt-file")) try { file += `\n${fs.readFileSync(f, "utf8")}`; } catch { /* none */ }
  return `${input || ""}\n${flagValues(args, "--append-system-prompt").join("\n")}${file}`;
}
/**
 * The files under the factory's data (state/, the library) a session's prompt hands it that it may not Read: not in its
 * folder (`cwd`), not under an --add-dir, nor named by a rule of its own args (a command it runs). Only a session with Read.
 */
function unreachable(args, { input, cwd }) {
  if (!flagValues(args, "--tools").includes("Read")) return [];
  const roots = [STATE_DIR, require("./util/paths").LIBRARY_DIR].map(fold);
  const dirs = [cwd, ...flagValues(args, "--add-dir")].filter(Boolean).map((d) => fold(path.resolve(d)));
  const rules = args.map(fold);
  const out = new Set();
  const text = slash(handedText(args, input));
  for (const hit of text.matchAll(/(?:[A-Za-z]:\/|\/)[^\s"'`,;()<>|*?]+/g)) {
    // (a command flag's value, as the vault's --log, is the tool's to write, never a file the session reads)
    if (/--[\w-]+\s+["']?$/.test(text.slice(Math.max(0, hit.index - 40), hit.index))) continue;
    const p = hit[0].replace(/[.:]+$/, "");
    const f = fold(p);
    if (!roots.some((r) => under(f, r)) || dirs.some((d) => under(f, d)) || rules.some((r) => r.includes(f)) || !fs.existsSync(p)) continue;
    out.add(p);
  }
  return [...out];
}
/**
 * The paths a session's Read, Glob or Grep was refused for lying outside its folders: its log's permission_denied records
 * (from byte `from` on: a resumed turn's own), else the result's permission_denials.
 */
function deniedReads(logFile, raw, from = 0) {
  const out = new Set();
  const logged = Boolean(logFile) && eachLine(logFile, (line) => {
    if (!line.includes('"permission_denied"')) return;
    let r = null;
    try { r = JSON.parse(line); } catch { return; }
    if (r?.subtype !== "permission_denied" || !["Read", "Glob", "Grep"].includes(r.tool_name) || r.decision_reason_type !== "workingDir") return;
    const m = /read from (.+?), but you/.exec(String(r.message || ""));
    if (m) out.add(m[1]);
  }, from);
  if (!logged) for (const d of Array.isArray(raw?.permission_denials) ? raw.permission_denials : []) if (["Read", "Glob", "Grep"].includes(d?.tool_name)) out.add(d.tool_input?.file_path || d.tool_input?.path || "");
  return [...out].filter(Boolean);
}
/**
 * Stops on files a session was handed and could not read (a STOPPED line naming them, the audit's skip): the session's own
 * failure, so it ends that session (abortSession: the run, when it runs in none).
 */
function readStop(stage, paths, why) {
  const list = `${paths.slice(0, 12).join(", ")}${paths.length > 12 ? ` and ${paths.length - 12} more` : ""}`;
  const stop = `STOPPED: the ${stage || "call"} session ${why}: ${list}. Every file a session is told to read must sit in its workspace or an --add-dir: fix that at the factory, then run again.`;
  const step = events.current();
  if (step) events.note(step, { degraded: { what: `the ${stage || "call"} session ${why}`, why: list.slice(0, 600), skip: true } });
  logger.error(stop);
  abortSession(stop);
  throw Object.assign(new Error(stop), { code: "ABORTED", denied: paths });
}

/** The files a session was told to read whose Read its log (from byte `from`) shows refused; a refused path it was never handed is warned. */
function refusedHanded(args, opts, r, from = 0) {
  const denied = deniedReads(opts.logFile, r?.raw, from);
  const told = fold(handedText(args, opts.input));
  // (named whole: a folder that only starts a handed file's path, as the job folder does, was never handed itself)
  const named = (p) => { const f = fold(p).replace(/\/+$/, ""); for (let i = told.indexOf(f); i >= 0; i = told.indexOf(f, i + 1)) if (told[i + f.length] !== "/") return true; return false; };
  const handed = denied.filter(named);
  const guessed = denied.filter((p) => !handed.includes(p));
  if (guessed.length) logger.warn(`Factory: the ${opts.stage || "call"} session tried to read outside its folders (refused, not handed to it): ${guessed.slice(0, 6).join(", ")}.`);
  return handed;
}
/** What a session refused files it was handed is told when it is sent back. */
const sentBack = (paths) => `YOUR READ OF FILES YOU WERE HANDED WAS REFUSED (they lie outside your folders): ${paths.slice(0, 12).join(", ")}. Open each by the route your brief gives for it inside your folders (its copy in your workspace, or the command that shows it) and redo what rests on it, then reply again. This is the one send-back: refused again, the run STOPS.`;

async function runClaude(args, opts) {
  // (a handed file the session could never open stops the run before it is paid for)
  const outside = unreachable(args, opts);
  if (outside.length) readStop(opts.stage, outside, "was handed files outside its folders");
  let r = await runClaudeOnce(args, opts);
  let handed = refusedHanded(args, opts, r);
  if (!handed.length) return r;
  // (a skipped duty: this session alone is sent back once, resumed when its session was kept, else asked again; every
  // other session runs on. Noted as handIn notes a refusal, so the run's report reads it and whether the redo fixed it.)
  const step = events.current();
  const what = `the ${opts.stage || "call"} session was refused files it was told to read: ${handed.slice(0, 12).join(", ")}`;
  if (step) events.note(step, { attempt: 1, problems: [what] });
  const id = opts.stream && opts.keepSession !== false ? r?.raw?.session_id : null;
  logger.warn(`Factory: ${what}; it is sent back once (${id ? "resumed" : "asked again"}).`);
  let from = 0;
  if (id && opts.logFile) try { from = fs.statSync(opts.logFile).size; } catch { /* no log yet */ }
  r = await runClaudeOnce(id ? [...args, "--resume", id] : args, { ...opts, input: id ? sentBack(handed) : `${opts.input || ""}\n\n${sentBack(handed)}`, append: !!id });
  handed = refusedHanded(args, opts, r, from);
  if (handed.length) readStop(opts.stage, handed, "was refused files it was told to read, again after it was sent back");
  if (step) events.note(step, { attempt: 2, problems: [] });
  return r;
}

async function runClaudeOnce(args, opts) {
  // (a streamed run is an agent's session: kept, so a plan limit resumes it rather than starting again; a text call
  // streamed only for its transcript says keepSession: false)
  const resumable = opts.stream && opts.keepSession !== false;
  if (resumable) args = args.filter((a) => a !== "--no-session-persistence");
  let waited = 0;
  let left = Number(opts.timeoutMs) || 0;
  let run = { args, input: opts.input, append: opts.append };
  // (the step the studio was told waits, once a call: told it goes on when the call does, or ends)
  let told = null;
  try {
    for (;;) {
      const from = Date.now(), unc = Number(opts.notCounted?.()) || 0;
      const key = callKey();
      const a0 = auth();
      // (carrying a plan limit: the call holds a share of what is left of the day's cap; with none free, the calls beside it
      // hold it all, and it waits for one to end)
      const hold = key && a0.mode === "plan" ? reserveKey(a0.capUsd, { session: resumable }) : null;
      if (key && a0.mode === "plan" && !hold) {
        if (!(await waitOut(module.exports.LIMIT_WAIT.keyPollMs))) throw abortedError();
        continue;
      }
      const budget = hold ? ["--max-budget-usd", String(hold.usd)] : [];
      try {
        try {
          return await runOnce([...run.args, ...budget], { ...opts, input: run.input, append: run.append, timeoutMs: left, key });
        } finally {
          releaseKey(hold);
        }
      } catch (e) {
        left -= Date.now() - from - ((Number(opts.notCounted?.()) || 0) - unc);
        const { pollMs, maxMs, marginMs, offlinePollMs, offlineMaxMs } = module.exports.LIMIT_WAIT;
        // (a refused key failed at its first request: the same run again, on the plan)
        if (key && e.keyRefused && !isAborted()) continue;
        const a = auth();
        // (its share is spent mid-call: a session goes on on a new share, or on the plan, or waits for it; a stop a cent short
        // of its share counts as the share, so no call is started on the key with nothing left)
        if (key && e.budgetSpent && !isAborted()) {
          const short = (hold?.usd || 0) - (Number(e.costUsd) || 0);
          if (short > 0 && a.spentUsd < a.capUsd) addKeySpend(Math.min(short, a.capUsd - a.spentUsd));
          if (resumable && e.sessionId) run = { args: [...args, "--resume", e.sessionId], input: `${resumePrompt(left)}${opts.resumeNote ? ` ${opts.resumeNote}` : ""}`, append: true };
          continue;
        }
        if (e.code === "PLAN_LIMIT" && !key && a.mode === "plan" && a.key && !keyRefused && a.spentUsd < a.capUsd && !isAborted()) {
          keyUntil = e.resetsAt > Date.now() ? e.resetsAt : Date.now() + pollMs;
          logger.warn(`Factory: the Claude plan's limit stopped the ${opts.stage || "call"} run; it goes on with your Anthropic API key until ${new Date(keyUntil).toLocaleTimeString()} ($${a.spentUsd.toFixed(2)} of the $${a.capUsd} a day spent so far), then back on the plan.`);
          if (resumable && e.sessionId) run = { args: [...args, "--resume", e.sessionId], input: `${resumePrompt(left)}${opts.resumeNote ? ` ${opts.resumeNote}` : ""}`, append: true };
          continue;
        }
        const offline = e.code === "OFFLINE";
        const wait = offline ? offlinePollMs : e.resetsAt > Date.now() ? e.resetsAt - Date.now() + marginMs : pollMs;
        if (!(offline || e.code === "PLAN_LIMIT") || isAborted() || waited + wait > (offline ? offlineMaxMs : maxMs) || left < 60 * 1000) throw e;
        const capSpent = !offline && a.mode === "plan" && a.key && a.capUsd > 0 && a.spentUsd >= a.capUsd ? ` (the API key's $${a.capUsd} for today is spent)` : "";
        logger.warn(`Factory: ${offline ? "the network is down (Claude cannot be reached)" : "the Claude plan's limit stopped"} the ${opts.stage || "call"} run${capSpent}; waiting until ${new Date(Date.now() + wait).toLocaleTimeString()} to go on (a stop ends the wait).`);
        // (the studio and the owner's phone hear of the wait once, with the latest time it lasts to: a call that waits
        // beside another, the comparison's second, says nothing more)
        if (!waited && !waiting) told = waitStarts(offline, Date.now() + (offline ? offlineMaxMs : wait));
        const at = Date.now();
        const going = await waitOut(wait);
        waited += Date.now() - at;
        if (!going) throw abortedError();
        if (resumable && e.sessionId) run = { args: [...args, "--resume", e.sessionId], input: `${resumePrompt(left)}${opts.resumeNote ? ` ${opts.resumeNote}` : ""}`, append: true };
      }
    }
  } finally {
    if (told) require("./events").wait(told, { over: true });
  }
}

/**
 * A wait for the plan limit (or the network) as the studio and the owner's phone hear of it: a "wait" line on the
 * run's open step ("waiting for the plan limit until 15:42"), and one alert (lib/alerts.js) when the studio sets one.
 * The step, or null outside a run (a benchmark, the studio's own calls: nothing to show).
 */
function waitStarts(offline, until) {
  const events = require("./events");
  const step = events.current();
  if (!step) return null;
  const at = new Date(until).toLocaleTimeString([], { hour: "2-digit", minute: "2-digit" });
  const why = offline ? `waiting for the network (Claude cannot be reached) until ${at} at most` : `waiting for the plan limit until ${at}`;
  events.wait(step, { why, until: new Date(until).toISOString() });
  // (fire and forget: an alert never holds the run, and alerts.send never throws)
  require("./alerts").send(`The reel being made is ${why}; it goes on by itself.`);
  return step;
}

/**
 * Every tool a text-only call must not have (a story, a page or a gallery prompt in the prompt could ask
 * for any of them): file access, search, sub-agents, skills, the web, the shell, edits.
 */
const TEXT_ONLY_DENY = ["Read", "Glob", "Grep", "Task", "Agent", "Skill", "WebFetch", "WebSearch", "Bash", "Edit", "Write", "NotebookEdit"];
/** A path as an agent's bash takes it: forward slashes, quoted when it has a space. */
const cmdPath = (p) => { const s = p.split(path.sep).join("/"); return /\s/.test(s) ? `"${s}"` : s; };
// The factory's page reader (lib/fetch.js), the one way an agent opens a page: Claude Code's own WebFetch could be held
// to public addresses only by a hook, and a hook that fails to run lets the fetch through, so it stays denied.
const FETCH_TOOL = path.resolve(__dirname, "fetch.js");
const FETCH = `node ${cmdPath(FETCH_TOOL)}`;
const FETCH_RULE = `Bash(${FETCH}:*)`;
/** The Claude plan: config.models.plan, else the one Claude Code signed in with (its credentials file; macOS keeps it in the
 * keychain, so there it reads "" and runs as written). */
function claudePlan() {
  if (config.models.plan) return config.models.plan;
  try { return JSON.parse(fs.readFileSync(path.join(os.homedir(), ".claude", ".credentials.json"), "utf8")).claudeAiOauth?.subscriptionType || ""; } catch { return ""; }
}
/** On Pro every effort runs one step lower (xhigh -> high, high -> medium), so a reel fits the plan's limits. */
const PRO_EFFORT = { max: "xhigh", xhigh: "high", high: "medium", medium: "low", low: "low" };
const planEffort = (effort) => (claudePlan() === "pro" ? PRO_EFFORT[effort] || effort : effort);

/**
 * Common flags: model and effort (config.models' defaults unless the call names its own), JSON envelope, and
 * --safe-mode: the machine's own Claude Code setup (its CLAUDE.md, plugins and their hooks, skills, output
 * styles) never reaches a factory call. The owner's plugins once told the film agent to build "the smallest
 * version". Auth, the model, the built-in tools and the permission flags work as before.
 */
// (--setting-sources "": no settings file of the machine's, the user's, the project's or one the agent writes into its
// workspace, reaches any call. --safe-mode keeps their permissions: a machine whose ~/.claude/settings.json allows a
// bare "Bash" let the agent run any command, a node one-liner reading .env included.)
// (`project`: the factory's own .claude/ (its subagents, and its skills linked from .agents/skills) and none of the machine's settings: the
// director session, lib/directorSession.js; every other call keeps --safe-mode)
function claudeArgs(extra = [], { effort = null, model = null, project = false } = {}) {
  return ["-p", "--no-session-persistence", ...(project ? ["--setting-sources", "project"] : ["--safe-mode", "--setting-sources", ""]), "--model", model || config.models.model, "--effort", planEffort(effort || config.models.effort), "--output-format", "json", ...extra];
}

// ------------------------------------------------------------------------------------------------------- plan

/**
 * What one reel takes of this copy's Claude plan, said before it starts (the New reel form, the make's plan line): the
 * middle and the range of its own finished reels (lib/studio/runs.js estimate: their active hours over every session, the
 * share of a 5-hour plan window they used, their cost at API prices), else the figures stated for a reel, measured on our
 * last reels (lib/requirements.js REEL). The estimate with `text`, its sentence. Never changes a setting: the plan is the owner's, and
 * no effort is lowered for it.
 */
function planEstimate({ jobs = path.join(STATE_DIR, "jobs"), last = 10 } = {}) {
  const e = require("./studio/runs").estimate(jobs, { last });
  const span = ({ lo, hi }, f) => (f(lo) === f(hi) ? `about ${f(lo)}` : `about ${f(lo)} to ${f(hi)}`);
  const hours = (m) => String(Math.round(m / 30) / 2);
  const time = `${span(e.minutes, hours)} hours of work`;
  const windows = e.window ? `, ${span(e.window, (x) => x.toFixed(1))} five-hour plan windows (account-wide)` : "";
  const usd = e.usd ? `, ${span(e.usd, (x) => `$${Math.round(x)}`)} at API prices` : "";
  return { ...e, text: `${time}${windows}${usd} (${!e.n ? "measured on our last reels: yours says once you have made one" : e.n === 1 ? "by your one finished reel" : `the range of your last ${e.n} finished reels`})` };
}

module.exports = {
  planEstimate, planEffort, spentByMessages, MODEL_ACCESS, PLAN_LIMIT, auth, authEnv, unreachable, deniedReads, stage, minutes, runClaude, runOnce, limitWaitedMs, clock, pause, LIMIT_WAIT, RESUME_PROMPT, claudeArgs, resolveBin, callMark, callsSince, abortAll, abortSession, windowSeen, planWindow, session, resetAbort, launchOf, isAborted, abortedError, reserveKey, releaseKey, isInfraFailure, childEnv, TEXT_ONLY_DENY, FETCH_RULE, cmdPath };
