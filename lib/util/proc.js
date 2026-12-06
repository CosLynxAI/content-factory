// Child processes the factory starts (claude runs, renders, Chrome): their environment, how they are
// killed, and the set of those still running.
const { spawn, spawnSync } = require("child_process");
const { AsyncLocalStorage } = require("async_hooks");

/**
 * Kills a process (a child, or a pid) and everything it started: Windows has no process groups for
 * spawn(), so taskkill /T. On macOS and Linux a child spawned detached leads its own group, and the group
 * goes (also after the leader exited: a backgrounded grandchild holding its pipes is what a grace timer
 * ends); a pid that leads no group (a render the agent's shell started, a Chrome spawned attached) goes with
 * every descendant `ps` lists under it, Chrome started detached by playwright among them.
 */
function killTree(target, { platform = process.platform, run = spawnSync, kill = process.kill.bind(process) } = {}) {
  const pid = typeof target === "number" ? target : target?.pid;
  if (!pid) return;
  if (platform === "win32") return void run("taskkill", ["/pid", String(pid), "/T", "/F"], { stdio: "ignore", timeout: 15000, windowsHide: true });
  // (the same ps flags on macOS and Linux)
  const table = String(run("ps", ["-A", "-o", "pid=", "-o", "ppid="], { encoding: "utf8", timeout: 15000 }).stdout || "");
  const children = new Map();
  for (const [c, p] of table.split("\n").map((l) => l.trim().split(/\s+/).map(Number)).filter((r) => r.length === 2 && r[0] > 0)) children.set(p, [...(children.get(p) || []), c]);
  const tree = [pid];
  for (let i = 0; i < tree.length; i++) for (const c of children.get(tree[i]) || []) if (!tree.includes(c)) tree.push(c);
  try { kill(-pid, "SIGKILL"); } catch { /* leads no group */ }
  for (const p of tree) try { kill(p, "SIGKILL"); } catch { /* gone */ }
}

/**
 * Every child the factory started (claude runs and renders) that is still running. Windows does not
 * deliver Ctrl+C to a hidden child, and a child outlives a killed parent, so shutdown (and any exit)
 * kills them here: an orphaned agent would keep rendering into a job dir for up to an hour.
 */
const live = new Set();
const killAll = () => { for (const c of live) killTree(c); };
process.on("exit", killAll);

/**
 * The session a piece of work runs in (opus.session): { parent, live (the children started in it), aborted, why }, or null
 * outside one. It follows the work through its awaits (AsyncLocalStorage).
 */
const sessions = new AsyncLocalStorage();
const session = () => sessions.getStore() || null;
/** Runs `fn` in session `s` (opus.session makes it). */
const inSession = (s, fn) => sessions.run(s, fn);
/** Counts `child` among the running ones: the factory's, and each session it was started in. Returns what forgets it. */
function track(child) {
  const sets = [live];
  for (let s = session(); s; s = s.parent) sets.push(s.live);
  for (const l of sets) l.add(child);
  return () => { for (const l of sets) l.delete(child); };
}

/**
 * The environment a child gets (claude runs, renders, and through the agent its tools): an ALLOW-list of
 * what a process needs to start, find its programs and its home, and the factory's own non-secret
 * settings for the agent. Everything else stays out, whatever its name: the agent reads untrusted web
 * text and runs code it writes, it needs none of the posting, API or repo keys, and an Anthropic key
 * would bill a plan-signed-in claude run to the API instead. (A proxy URL is passed on as it is: the
 * claude run needs it to reach the plan behind a proxy.)
 */
const ENV_ALLOW = new Set([
  "PATH", "PATHEXT", "SYSTEMROOT", "WINDIR", "SYSTEMDRIVE", "COMSPEC", "OS", "TEMP", "TMP", "TMPDIR",
  "HOME", "USERPROFILE", "HOMEDRIVE", "HOMEPATH", "APPDATA", "LOCALAPPDATA", "PROGRAMDATA", "ALLUSERSPROFILE", "PUBLIC",
  "PROGRAMFILES", "PROGRAMFILES(X86)", "PROGRAMW6432", "COMMONPROGRAMFILES", "COMMONPROGRAMFILES(X86)", "COMMONPROGRAMW6432",
  "NUMBER_OF_PROCESSORS", "USERNAME", "USERDOMAIN", "COMPUTERNAME", "USER", "LOGNAME", "LANG", "LANGUAGE", "TERM", "TZ", "SHELL",
  "DISPLAY", "WAYLAND_DISPLAY", "XDG_RUNTIME_DIR", "XDG_CONFIG_HOME", "XDG_CACHE_HOME", "XDG_DATA_HOME",
  "HTTP_PROXY", "HTTPS_PROXY", "NO_PROXY", "NODE_EXTRA_CA_CERTS", "SSL_CERT_FILE", "SSL_CERT_DIR",
  // Claude Code's own (where it keeps its sign-in, and the bash it uses on Windows), the renderer's
  "CLAUDE_CONFIG_DIR", "CLAUDE_CODE_GIT_BASH_PATH", "CLAUDE_CODE_MAX_OUTPUT_TOKENS", "BUN_INSTALL", "PLAYWRIGHT_BROWSERS_PATH",
  // the factory's, for the agent and its tools
  // (and the channel file a run was started on, node run.js --make: the media gate reads its product's app from it; who
  // started the run, which the ask verb's checkpoints wait by: lib/checkpoints.js; and the make's campaign, its verbs' brief)
  // (and the session a render was started in, which its pid file names: lib/filmEngine.js stopEngineServers; the make whose
  // downloads they are: lib/store.js cleanRun)
  "FACTORY_WORKSPACE", "FACTORY_SESSION", "FACTORY_CHANNEL_FILE", "FACTORY_RUN_BY", "FACTORY_CAMPAIGN", "FACTORY_RUN_PID", "BASH_DEFAULT_TIMEOUT_MS", "BASH_MAX_TIMEOUT_MS", "FACTORY_ENGINE_WORKERS", "FACTORY_ENGINE_ANGLE", "ENGINE_NO_HMR",
]);
const ENV_ALLOW_PREFIX = /^(PROCESSOR_|LC_)/;
const envAllowed = (k) => ENV_ALLOW.has(k.toUpperCase()) || ENV_ALLOW_PREFIX.test(k.toUpperCase());
function childEnv(extra = {}) {
  const env = {};
  for (const [k, v] of Object.entries(process.env)) if (envAllowed(k)) env[k] = v;
  return { ...env, ...extra };
}

/**
 * Calls `fn` once `ms` have passed that count: the time `notCounted()` gives (ms, only growing: the owner's checkpoint
 * waits) is added back, so a time box never spends it. Returns what cancels it.
 */
function countedTimer(fn, ms, notCounted = () => 0) {
  const t0 = Date.now();
  let t = null;
  const tick = () => { const left = t0 + ms + (Number(notCounted()) || 0) - Date.now(); if (left > 0) t = setTimeout(tick, left); else { t = null; fn(); } };
  t = setTimeout(tick, ms);
  return () => clearTimeout(t);
}

/**
 * Runs a long command (a render) without blocking the event loop, so the run lock's heartbeat keeps
 * beating, and on its time-out kills the whole process tree: on Windows a plain kill of bun leaves
 * vite, Chrome and ffmpeg running. Resolves {status, out} (out: the output's last 4000 characters), with
 * `kept` too when `keep` (a RegExp) is given: the output's whole lines that match it, however early they
 * came (at most 200); never rejects. `onData(chunk, stop)` sees each chunk of output as it comes, and `stop()` kills the tree.
 * `notCounted`: countedTimer's, the time the time-out never counts.
 */
function runTree(bin, args, { cwd, timeoutMs, env = {}, keep = null, onData = null, notCounted } = {}) {
  return new Promise((resolve) => {
    let child;
    try {
      child = spawn(bin, args, { cwd, env: childEnv(env), stdio: ["ignore", "pipe", "pipe"], windowsHide: true, detached: process.platform !== "win32" });
    } catch (e) {
      return resolve({ status: -1, out: String(e.message), ...(keep ? { kept: [] } : {}) });
    }
    let out = "";
    const keepOut = (d) => { out = (out + d).slice(-4000); };
    // `keep`: whole lines (trimmed) matching it, kept whatever the tail drops (each stream read as lines of its own)
    const kept = [];
    const lines = () => {
      let part = "";
      const take = (l) => { if (keep.test(l.trim()) && kept.length < 200) kept.push(l.trim()); };
      return { on: (d) => { const ls = (part + d).split(/\r?\n/); part = ls.pop().slice(-4000); ls.forEach(take); }, flush: () => { if (part) take(part); part = ""; } };
    };
    const outLines = keep ? lines() : null, errLines = keep ? lines() : null;
    child.stdout.setEncoding("utf8");
    child.stderr.setEncoding("utf8");
    const stop = () => killTree(child);
    child.stdout.on("data", (d) => { keepOut(d); outLines?.on(d); onData?.(d, stop); });
    child.stderr.on("data", (d) => { keepOut(d); errLines?.on(d); });
    const untrack = track(child);
    let done = false;
    const end = (r) => {
      if (done) return;
      done = true; cancel(); clearTimeout(fallback); untrack();
      if (keep) { outLines.flush(); errLines.flush(); }
      resolve(keep ? { ...r, kept } : r);
    };
    let fallback = null;
    const cancel = countedTimer(() => {
      killTree(child);
      keepOut(`\n(timed out after ${Math.round(timeoutMs / 1000)} s)`);
      // a descendant that survived holding the pipes would keep "close" from ever firing
      fallback = setTimeout(() => end({ status: -1, out }), 10000);
    }, timeoutMs, notCounted);
    child.on("error", (e) => end({ status: -1, out: `${out}\n${e.message}` }));
    child.on("close", (code) => end({ status: code ?? -1, out }));
  });
}

module.exports = { killTree, killAll, live, track, session, inSession, childEnv, countedTimer, runTree };
