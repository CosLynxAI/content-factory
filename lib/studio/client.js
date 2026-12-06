/**
 * The owner's own Claude Code talks to the running studio through this (skills/content-factory): the same calls the page
 * makes, with the studio's key read here and never printed, so an answer given in chat lands exactly as the click on the
 * page does (POST /api/decide writes the same decision file), and a checkpoint is opened on the page itself.
 *
 *   node run.js --studio-call <path> [<json body>] [--port <n>]   GET, or POST with a body; prints the studio's JSON reply
 *   node run.js --studio-open [<route>] [--port <n>]             opens the studio in the owner's browser, at "#/job/<job>"
 */
const control = require("./control");
const { running, openBrowser } = require("./server");

/** The port this copy's studio answers on (the given one when it answers there), or an error saying how to start it. */
async function portOf(port = null, key = control.studioKey()) {
  const p = await running(key, port ? [Number(port)] : undefined);
  if (!p) throw new Error(`the studio is not running${port ? ` on port ${port}` : ""}: start it (npm start, or turn on "Start the studio when I log in")`);
  return p;
}

/** One call to the running studio: { status, body } (body: its JSON reply). `body` given: a POST of it. */
async function call(asked, body = undefined, { port = null } = {}) {
  // (Git Bash on Windows, Claude Code's shell there, rewrites "/api/state" into "C:/Program Files/Git/api/state")
  const at = String(asked).indexOf("api/");
  const pathname = at >= 0 ? `/${String(asked).slice(at)}` : String(asked);
  if (!/^\/api\/[\w/-]+(\?[\w=&%.:-]*)?$/.test(pathname)) throw new Error(`not a studio call: ${pathname} (one like /api/state)`);
  const key = control.studioKey();
  const p = await portOf(port, key);
  const res = await fetch(`http://127.0.0.1:${p}${pathname}`, {
    method: body === undefined ? "GET" : "POST",
    headers: { "x-studio-token": key, ...(body === undefined ? {} : { "content-type": "application/json" }) },
    ...(body === undefined ? {} : { body: JSON.stringify(body) }),
    signal: AbortSignal.timeout(120000),
  });
  let out;
  try { out = await res.json(); } catch { out = { error: `HTTP ${res.status}` }; }
  return { status: res.status, body: out };
}

/** Opens the studio at `route` ("#/job/<job>", "#/setup"; Home when none) in the owner's browser; returns the address without its key. */
async function open(route = "", { port = null, opener = openBrowser } = {}) {
  const key = control.studioKey();
  const p = await portOf(port, key);
  // (Git Bash rewrites "#/job/x" into "#C:/Program Files/Git/job/x": the page is what follows its folder)
  const r = String(route || "").replace(/^#?(?:[A-Za-z]:\/(?:[^#]*?\/)?Git\/)?\/?/, "");
  if (r && !/^[\w/%.-]+$/.test(r)) throw new Error(`not a studio page: ${route}`);
  const at = `http://127.0.0.1:${p}/#${r ? `/${r}&` : ""}`;
  opener(`${at}token=${key}`);
  return at.replace(/[#&]$/, "");
}

module.exports = { call, open };
