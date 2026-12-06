/**
 * Another creator's film watched in the browser, when it is not downloaded (the downloadFilms switch off, or a download
 * a site walled off: lib/recipes.js): the frames this machine's agents and judges study (a film's contact.jpg,
 * sheet16.jpg, hook.jpg, its technique strips, a still) are screenshots of its public page, taken in the user's own
 * Chrome through Claude in Chrome, kept only in the local library for private study and never uploaded.
 *
 * One read-only session a film on the gold-study skill's Watch a film's page (lib/directorSession.js browserSession, at
 * config.models.filmView, a cheap model: it only follows the steps): it opens the page,
 * runs the one script it is given (pageScript: it pauses the page's video, seeks it to each moment and paints that
 * frame into a grid of canvases laid over the page, a page of the grid at a time, each page carrying its number as a
 * row of black and white squares), and takes a screenshot of each page of the grid. The screenshots come out of the
 * session's own transcript (stream-json carries each tool result's image), each read for its page number and checked to
 * be of the film's own page; the frames are cut from them by the same layout the script drew. A session that ran any
 * other script, or went to another address, gives nothing. The session never logs in, types, reads cookies, the page's
 * network or its storage; the script reads no pixel back (a page cannot hand a cross-origin video's pixels to a script:
 * only the screenshot sees them, as the user would).
 *
 * The runs never wait for it: a film whose frames are not here yet is queued (state/film-view-queue.json) and one
 * background process (`node lib/filmView.js`) watches the queue's films one after another, started by whichever run,
 * sync or setup needed one. Until a film is watched its readers use its study. With no browser connected the queue
 * waits for the next run.
 */
const fs = require("fs");
const os = require("os");
const path = require("path");
const crypto = require("crypto");
const { spawn } = require("child_process");
const { STATE_DIR } = require("./util/paths");
const { writeJsonAtomic } = require("./util/json");
const { logger } = require("./util/log");

const CHROME = "mcp__claude-in-chrome__";
const MINUTES = 15;
// The top band of each grid page (a share of the viewport's height) carrying its number: a white, a black, then the page's
// number in 6 squares (white 1, black 0), each square the band's height.
const BAND = 0.04;
const MAX_PAGES = 63;
// A frame's cell is at least this share of the width it is needed at (the screenshot is scaled to fit the window), on a
// window of about NOMINAL px: a few px short is lost in the tile's resize, a cell half the size never is.
const NOMINAL = { width: 1400, height: 760 };
const QUEUE = path.join(STATE_DIR, "film-view-queue.json");
const LOCK = path.join(STATE_DIR, "film-view.lock");
const NO_BROWSER = path.join(STATE_DIR, "film-view-nobrowser.json");
const LOG = path.join(STATE_DIR, "film-view.log");
// No browser connected: the queue is not tried again for this long.
const WAIT_MS = 30 * 60 * 1000;
// Instagram, X and YouTube: a film there is watched while the Research and viewing on Instagram, X and YouTube switch is
// on (lib/checkpoints.js viewPlatforms, on by default); off, a run reads its study.
const PLATFORMS = /(^|\.)(instagram\.com|x\.com|twitter\.com|youtube\.com|youtu\.be)$/i;
/**
 * Whether the factory's Claude in Chrome sessions read Instagram, X and YouTube (the viewPlatforms switch, on unless the
 * owner turned it off): the film viewer's films there, and the material scout's look at X and YouTube.
 */
const platformsAllowed = () => require("./checkpoints").settings().viewPlatforms;
/** Whether the background viewer may open `source`: any page but a platform's, and a platform's only when the user allows it. */
function viewable(source, allowed = platformsAllowed()) {
  try { return allowed || !PLATFORMS.test(new URL(source).hostname); } catch { return false; }
}

// ------------------------------------------------------------------------------------------- the grid

/**
 * Where cell `j` of a page of `cols` x `rows` cells of a picture `aspect` (width / height) wide sits on a viewport
 * `vw` x `vh`: [x, y, w, h]. Below the page's number band, centred, each cell as large as the grid lets it be. The page
 * script runs this same function (it is passed to it as its text), so the screenshot is cut where it drew.
 */
function layout(vw, vh, cols, rows, aspect, band) {
  const top = vh * band;
  const w = Math.min(vw / cols, ((vh - top) / rows) * aspect);
  const h = w / aspect;
  const x0 = (vw - cols * w) / 2, y0 = top + (vh - top - rows * h) / 2;
  return (j) => [x0 + (j % cols) * w, y0 + Math.floor(j / cols) * h, w, h];
}

/** The most cells of `aspect` a page holds with each at least `width` px wide on the nominal window: [cols, rows]. */
function gridFor(width, aspect) {
  const w = Math.max(40, width * 0.85), h = w / aspect;
  return [Math.max(1, Math.floor(NOMINAL.width / w)), Math.max(1, Math.floor((NOMINAL.height * (1 - BAND)) / h))];
}

/**
 * The grid pages for `moments` ([{t, width}]: a source second and the widest tile it is needed at), widest first:
 * {times: [t...] (each once), pages: [{cols, rows, cells: [index into times]}]}.
 */
function pagesFor(moments, aspect) {
  const need = new Map();
  for (const m of moments) {
    const t = Math.max(0, Math.round(Number(m.t) * 1000) / 1000);
    if (Number.isFinite(t)) need.set(t, Math.max(need.get(t) || 0, Number(m.width) || 0));
  }
  const times = [...need.keys()].sort((a, b) => need.get(b) - need.get(a) || a - b);
  const pages = [];
  for (let i = 0; i < times.length;) {
    const [cols, rows] = gridFor(need.get(times[i]), aspect);
    const cells = [];
    for (; i < times.length && cells.length < cols * rows; i++) cells.push(i);
    pages.push({ cols, rows, cells });
  }
  if (pages.length > MAX_PAGES) throw new Error(`${times.length} frames need ${pages.length} pages, over ${MAX_PAGES}`);
  return { times, pages };
}

// ------------------------------------------------------------------------------------------- the page's script

/* eslint-disable no-undef */
/** The script the session runs on the film's page (as text: `scriptOf`). It reads no pixel back: it only paints. */
function pageScript(P, layout) {
  const W = window;
  if (W.__cfView && W.__cfView.key === P.key) return JSON.stringify(W.__cfView.status());
  const S = { key: P.key, state: "working", done: 0, total: P.times.length, error: "" };
  S.status = () => ({ state: S.state, done: S.done, total: S.total, error: S.error });
  W.__cfView = S;
  const biggest = () => [...document.querySelectorAll("video")].sort((a, b) => b.clientWidth * b.clientHeight - a.clientWidth * a.clientHeight)[0];
  let v = null;
  const vw = innerWidth, vh = innerHeight, dpr = devicePixelRatio || 1, band = vh * P.band;
  const o = document.createElement("div");
  o.style.cssText = "position:fixed;left:0;top:0;width:100vw;height:100vh;margin:0;padding:0;z-index:2147483647;background:#000;display:none";
  document.documentElement.appendChild(o);
  const cells = [];
  const pages = P.pages.map((pg, k) => {
    const el = document.createElement("div");
    el.style.cssText = "position:absolute;left:0;top:0;width:100%;height:100%;display:none";
    [1, 0, ...[5, 4, 3, 2, 1, 0].map((b) => ((k + 1) >> b) & 1)].forEach((on, i) => {
      const d = document.createElement("div");
      d.style.cssText = `position:absolute;left:${i * band}px;top:0;width:${band}px;height:${band}px;background:${on ? "#fff" : "#000"}`;
      el.appendChild(d);
    });
    const at = layout(vw, vh, pg.cols, pg.rows, P.aspect, P.band);
    pg.cells.forEach((ti, j) => {
      const [x, y, w, h] = at(j);
      const c = document.createElement("canvas");
      c.style.cssText = `position:absolute;left:${x}px;top:${y}px;width:${w}px;height:${h}px`;
      c.width = Math.round(w * dpr);
      c.height = Math.round(h * dpr);
      el.appendChild(c);
      cells[ti] = c;
    });
    o.appendChild(el);
    return el;
  });
  // (no scrollbar over the grid's edge)
  S.show = (k) => { document.documentElement.style.overflow = "hidden"; if (document.body) document.body.style.overflow = "hidden"; o.style.display = "block"; pages.forEach((el, i) => { el.style.display = i === k - 1 ? "block" : "none"; }); return `page ${k} of ${pages.length}${S.state === "ready" ? "" : ` (${S.state})`}`; };
  const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
  const seek = (t) => new Promise((r) => { const done = () => r(); v.addEventListener("seeked", done, { once: true }); setTimeout(done, 10000); v.currentTime = t; });
  (async () => {
    try {
      // (a page that builds its player late: up to 30 s for its video to show)
      for (const t0 = Date.now(); !(v = biggest()) && Date.now() - t0 < 30000;) await sleep(500);
      if (!v) throw new Error("no video on this page");
      v.muted = true;
      // (an ad first, as the video site plays one: waited out, never clicked)
      for (const t0 = Date.now(); document.querySelector(".ad-showing") && Date.now() - t0 < 120000;) await sleep(1000);
      if (v.readyState < 1) await v.play().catch(() => {});
      for (let i = 0; i < 150 && !(v.duration > 0); i++) await sleep(200);
      v.pause();
      if (!(v.duration > 0)) throw new Error("the video gives no length");
      for (let i = 0; i < P.times.length; i++) {
        await seek(Math.max(0, Math.min(P.times[i], v.duration - 0.04)));
        for (let n = 0; n < 50 && v.readyState < 2; n++) await sleep(100);
        await new Promise((r) => { if (v.requestVideoFrameCallback) v.requestVideoFrameCallback(() => r()); setTimeout(r, 300); });
        const c = cells[i], g = c.getContext("2d");
        g.fillStyle = "#000";
        g.fillRect(0, 0, c.width, c.height);
        const s = Math.min(c.width / v.videoWidth, c.height / v.videoHeight);
        g.drawImage(v, (c.width - v.videoWidth * s) / 2, (c.height - v.videoHeight * s) / 2, v.videoWidth * s, v.videoHeight * s);
        S.done = i + 1;
      }
      S.state = "ready";
    } catch (e) {
      S.state = "error";
      S.error = String((e && e.message) || e).slice(0, 160);
    }
  })();
  return JSON.stringify(S.status());
}
/* eslint-enable no-undef */

/** The session's three scripts, as text: the setup (the plan and the layout in it), the status, and the show of a page. */
function scriptsOf(plan) {
  return {
    setup: `(${pageScript})(${JSON.stringify(plan)}, ${layout})`,
    status: "JSON.stringify(window.__cfView ? window.__cfView.status() : { state: \"missing\" })",
    show: (k) => `window.__cfView.show(${k})`,
  };
}

// ------------------------------------------------------------------------------------------- the session

// (the gold-study skill's section the session follows: its rules and steps)
const SECTION = "Watch a film's page";
// (the reading tools and the javascript tool, its every call checked after: verifyLog)
const ALLOW = () => [...require("./chromeTools").READ_TOOLS, `${CHROME}javascript_tool`];

/** THE FILM, the session's data: the address, the three scripts and the pages to screenshot. */
function viewInput(source, scripts, pages) {
  return `THE FILM:
- Address: ${source}
- Setup script:
${scripts.setup}
- Status script:
${scripts.status}
- Page script, k the page's number (the first is exactly ${scripts.show(1)}):
${scripts.show("k")}
- Pages: ${pages}`;
}

/** The session's arguments (lib/directorSession.js browserArgs): no built-in tool, ALLOW's, at config.models.filmView. */
const sessionArgs = () => require("./directorSession").browserArgs({ allow: ALLOW(), stage: "filmView" });

/**
 * The screenshots a session took, from its stream-json log: { "ss_...": { data, url, scale } } (data: the image as
 * base64; url: the page its tab showed; scale: the image's px per the screenshot's coordinate px). A screenshot whose
 * result names no ID, no image or no page of its tab is left out.
 */
function shotsIn(logFile) {
  let text = "";
  try { text = fs.readFileSync(logFile, "utf8"); } catch { return {}; }
  const asked = new Set();
  const out = {};
  for (const line of text.split("\n")) {
    if (!line.includes(`${CHROME}computer`) && !line.includes('"tool_result"')) continue;
    let m;
    try { m = JSON.parse(line); } catch { continue; }
    for (const c of Array.isArray(m?.message?.content) ? m.message.content : []) {
      if (c?.type === "tool_use" && c.name === `${CHROME}computer` && c.input?.action === "screenshot") asked.add(c.id);
      if (c?.type !== "tool_result" || c.is_error || !asked.has(c.tool_use_id) || !Array.isArray(c.content)) continue;
      const said = c.content.filter((x) => x?.type === "text").map((x) => String(x.text)).join("\n");
      const img = c.content.find((x) => x?.type === "image" && x.source?.type === "base64" && /^image\/(jpeg|png)$/.test(x.source.media_type));
      const id = /\bID: (ss_\w+)/.exec(said)?.[1];
      const tab = /Executed on tabId: (\d+)/.exec(said)?.[1];
      const url = tab && new RegExp(`tabId ${tab}: .*\\("(https?://[^"\\s]+)"\\)\\s*$`, "m").exec(said)?.[1];
      if (!id || !img || !url) continue;
      const frame = /coordinate frame: (\d+)x(\d+)/.exec(said);
      const size = /captured screenshot \((\d+)x(\d+)/.exec(said);
      out[id] = { data: img.source.data, url, tab, scale: frame && size ? Number(size[1]) / Number(frame[1]) : 1 };
    }
  }
  return out;
}

const squash = (s) => String(s).replace(/\s+/g, "");
/** Every string inside a tool call's input. */
const stringsOf = (v) => (typeof v === "string" ? [v] : v && typeof v === "object" ? Object.values(v).flatMap(stringsOf) : []);

/**
 * What a session's log shows it did outside its steps ("" when nothing): a script other than the three it was given, a
 * navigation to another address than `source`, or a script run on a tab it had not opened on `source` (another film's
 * tab would otherwise give its frames to this one).
 */
function verifyLog(logFile, source, scripts, pages) {
  let text = "";
  try { text = fs.readFileSync(logFile, "utf8"); } catch { return "no transcript"; }
  const allowed = new Set([scripts.setup, scripts.status, ...Array.from({ length: pages }, (_, k) => scripts.show(k + 1))].map(squash));
  const same = (u) => { try { const a = new URL(u), b = new URL(source); return a.host === b.host && a.pathname.replace(/\/+$/, "") === b.pathname.replace(/\/+$/, ""); } catch { return false; } };
  const opened = new Set();
  for (const line of text.split("\n")) {
    if (!line.includes("tool_use")) continue;
    let m;
    try { m = JSON.parse(line); } catch { continue; }
    for (const c of Array.isArray(m?.message?.content) ? m.message.content : []) {
      if (c?.type !== "tool_use") continue;
      if (c.name === `${CHROME}javascript_tool` && !stringsOf(c.input).some((s) => allowed.has(squash(s)))) return "it ran a script it was not given";
      if (c.name === `${CHROME}javascript_tool` && !opened.has(String(c.input?.tabId))) return "it ran a script on a tab it had not opened on the source page";
      if (c.name === `${CHROME}navigate` && c.input?.url && !same(c.input.url)) return `it went to another address (${String(c.input.url).slice(0, 80)})`;
      if (c.name === `${CHROME}navigate` && c.input?.url) opened.add(String(c.input.tabId));
    }
  }
  return "";
}

/** The tabs that received the grid's setup script: only their screenshots show its pages. */
function gridTabs(logFile, scripts) {
  const tabs = new Set(), want = squash(scripts.setup);
  let text = "";
  try { text = fs.readFileSync(logFile, "utf8"); } catch { return tabs; }
  for (const line of text.split("\n")) {
    if (!line.includes("tool_use")) continue;
    let m;
    try { m = JSON.parse(line); } catch { continue; }
    for (const c of Array.isArray(m?.message?.content) ? m.message.content : []) if (c?.type === "tool_use" && c.name === `${CHROME}javascript_tool` && stringsOf(c.input).some((x) => squash(x) === want)) tabs.add(String(c.input?.tabId));
  }
  return tabs;
}

/** A screenshot's page number (1..), read from its band; 0 when it is not one of the grid's pages. */
async function pageOf(buf) {
  const sharp = require("sharp");
  const { data, info } = await sharp(buf).removeAlpha().greyscale().raw().toBuffer({ resolveWithObject: true });
  const side = info.height * BAND;
  const at = (i) => data[Math.floor(side / 2) * info.width + Math.floor((i + 0.5) * side)];
  const bits = Array.from({ length: 8 }, (_, i) => at(i));
  if (bits.some((b) => b > 90 && b < 165)) return 0;
  const on = bits.map((b) => b >= 165);
  if (!on[0] || on[1]) return 0;
  return on.slice(2).reduce((n, b) => n * 2 + (b ? 1 : 0), 0);
}

/**
 * The frames of the grid's screenshots: Map(source second -> JPEG bytes), each cut from the page that holds it. Only
 * screenshots of the film's own page, taken on a tab in `tabs` (the ones that ran the grid's setup script), count.
 */
async function cutPages(shots, plan, source, tabs) {
  const sharp = require("sharp");
  // (the film's own page: its site and its id, a watch page's v or the last path segment, so a /p/ page that became its /reel/ is the same film and another film on the site is not)
  const host = (u) => { try { return new URL(u).host.replace(/^www\./, ""); } catch { return ""; } };
  const film = (u) => { try { return `${host(u)} ${new URL(u).searchParams.get("v") || new URL(u).pathname.split("/").filter(Boolean).pop() || ""}`; } catch { return ""; } };
  const out = new Map();
  for (const shot of Object.values(shots)) {
    if (film(shot.url) !== film(source) || !tabs.has(String(shot.tab))) continue;
    const buf = Buffer.from(shot.data, "base64");
    const k = await pageOf(buf).catch(() => 0);
    const pg = plan.pages[k - 1];
    if (!pg || pg.cells.every((ti) => out.has(plan.times[ti]))) continue;
    const { width: W, height: H } = await sharp(buf).metadata();
    const at = layout(W, H, pg.cols, pg.rows, plan.aspect, plan.band);
    for (const [j, ti] of pg.cells.entries()) {
      const [x, y, w, h] = at(j);
      // (a px inside each edge: the screenshot's scaling blends a cell's edge with what is beside it)
      const left = Math.ceil(x) + 1, top = Math.ceil(y) + 1, width = Math.floor(x + w) - left - 1, height = Math.floor(y + h) - top - 1;
      if (width < 16 || height < 16 || left + width > W || top + height > H) continue;
      out.set(plan.times[ti], await sharp(buf).extract({ left, top, width, height }).jpeg({ quality: 95 }).toBuffer());
    }
  }
  return out;
}

// One session's frames, kept for this process: a still and its film watched in one session give the next its frames.
const seen = new Map();

/**
 * Frames of the film at `source` (a public page or the address of its video file) at `moments` ([{t, width}]: source
 * seconds and the widest tile each is needed at), its picture `aspect` wide: Map(t rounded to ms -> JPEG bytes), every
 * moment asked. Watched in one session (`run`, opus.runOnce: the tests fake it). Throws with `noBrowser` when no browser
 * is connected, `blocked` when the page stops the session, and plainly when frames are missing.
 */
async function frames(source, moments, aspect, { run = null, minutes = MINUTES } = {}) {
  const key = (t) => Math.max(0, Math.round(Number(t) * 1000) / 1000);
  const cached = seen.get(source) || new Map();
  const want = moments.filter((m) => !cached.has(key(m.t)));
  if (want.length) {
    const { times, pages } = pagesFor(want, aspect);
    const plan = { key: crypto.randomBytes(6).toString("hex"), times, pages, aspect, band: BAND };
    const scripts = scriptsOf(plan);
    const work = fs.mkdtempSync(path.join(os.tmpdir(), "factory-filmview-"));
    try {
      const logFile = path.join(work, "session.jsonl");
      const { text } = await require("./directorSession").browserSession("gold-study", work, { section: SECTION, input: viewInput(source, scripts, pages.length), allow: ALLOW(), stage: "filmView", timeoutMs: minutes * 60 * 1000, stream: true, logFile, ...(run ? { run } : {}) });
      let reply;
      try { reply = require("./util/json").parseJson(text); } catch { reply = {}; }
      if (reply?.browser === "none") throw Object.assign(new Error("no browser is connected to Claude in Chrome"), { noBrowser: true });
      const off = verifyLog(logFile, source, scripts, pages.length);
      if (off) throw new Error(`the viewing session is not used: ${off}`);
      const got = await cutPages(shotsIn(logFile), plan, source, gridTabs(logFile, scripts));
      for (const [t, b] of got) cached.set(t, b);
      seen.set(source, cached);
      const missing = want.filter((m) => !cached.has(key(m.t))).length;
      if (missing) {
        const why = String(reply?.blocked || "").replace(/\s+/g, " ").trim().slice(0, 120);
        throw Object.assign(new Error(`${missing} of ${want.length} frames did not come${why ? `: ${why}` : ""}`), why ? { blocked: why } : {});
      }
    } finally {
      try { require("./cleanup").removeTree(work); } catch { /* a temp folder left behind costs nothing */ }
    }
  }
  return new Map(moments.map((m) => [key(m.t), cached.get(key(m.t))]));
}

// ------------------------------------------------------------------------------------------- the queue

const readJson = (f, d) => { try { return JSON.parse(fs.readFileSync(f, "utf8")); } catch { return d; } };
const offline = () => process.env.FACTORY_OFFLINE === "1";

/** Recipe keys waiting to be watched. */
const queued = (file = QUEUE) => (Array.isArray(readJson(file, [])) ? readJson(file, []) : []);
/** Puts recipe keys at the queue's front (each once): the films a run needs now are watched before any asked for earlier. */
function enqueue(keys, file = QUEUE) {
  const list = queued(file);
  const front = [].concat(keys).filter((k) => typeof k === "string");
  const add = front.filter((k) => !list.includes(k));
  const next = [...new Set([...front, ...list])];
  if (next.some((k, i) => k !== list[i])) try { writeJsonAtomic(file, next, { space: 0 }); } catch { /* queued again by the next run */ }
  return add.length;
}
function dequeue(key, file = QUEUE) {
  const list = queued(file);
  if (list.includes(key)) try { writeJsonAtomic(file, list.filter((k) => k !== key), { space: 0 }); } catch { /* watched again, which costs one session */ }
}

/** When the last session found no browser connected (ms), or 0. */
const noBrowserAt = (file = NO_BROWSER) => Date.parse(readJson(file, {})?.at) || 0;

let started = false;
/**
 * Starts the background viewer (`node lib/filmView.js`, detached, its log in state/film-view.log) unless one runs, the
 * last found no browser in the last WAIT_MS, this process started one, or the factory is offline (the tests).
 */
function startBackground({ spawnFn = spawn } = {}) {
  if (started || offline() || Date.now() - noBrowserAt() < WAIT_MS) return false;
  started = true;
  try {
    fs.mkdirSync(STATE_DIR, { recursive: true });
    const out = fs.openSync(LOG, "a");
    const child = spawnFn(process.execPath, [__filename], { cwd: path.resolve(__dirname, ".."), detached: true, stdio: ["ignore", out, out], windowsHide: true });
    child.unref?.();
    fs.closeSync(out);
    return true;
  } catch (e) {
    logger.warn(`Factory library: the film viewer did not start (${e.message}); the next run starts it.`);
    return false;
  }
}

/**
 * The background viewer: each queued recipe made by watching its film (store.view), one after another, the stills of
 * one film with it. Stops when the queue is empty, or when no browser is connected (the queue waits). One at a time on
 * a machine (state/film-view.lock).
 */
async function background() {
  const store = require("./store");
  const recipes = require("./recipes");
  if (!store.lock(LOCK)) return;
  const noBrowser = () => { logger.warn("Factory library: no browser is connected to Claude in Chrome: the films' frames wait for the next run; until then a run reads each film's study."); };
  try {
    for (let key; (key = queued()[0]);) {
      const t0 = Date.now();
      // (the lock is taken over once an hour old, and a queue of films takes hours: it is renewed at each film)
      try { fs.utimesSync(LOCK, new Date(t0), new Date(t0)); } catch { /* the next film's renews it */ }
      // (the stills of a film queued with it are watched in its one session)
      const { items } = recipes.list();
      const how = (k) => (items[k] ? recipes.viewOf(k, items[k], { items }) : null);
      const head = how(key);
      const group = head ? queued().map(how).filter((h) => h && h.source === head.source) : [];
      if (group.length > 1 && viewable(head.source)) {
        try { await frames(head.source, group.flatMap((h) => h.moments), head.aspect); } catch (e) { if (e.noBrowser) { markNoBrowser(); noBrowser(); break; } }
      }
      const ok = await store.view(key);
      if (!ok && Date.now() - noBrowserAt() < WAIT_MS) { noBrowser(); break; }
      dequeue(key);
      logger.info(`Factory library: ${key} ${ok ? "watched" : "not watched"} in ${Math.round((Date.now() - t0) / 1000)} s; ${queued().length} left.`);
    }
  } finally {
    fs.rmSync(LOCK, { force: true });
  }
}

/** Notes that no browser is connected now. */
function markNoBrowser(file = NO_BROWSER) {
  try { writeJsonAtomic(file, { at: new Date().toISOString() }); } catch { /* a note only */ }
}

if (require.main === module) background().catch((e) => { logger.error(`Factory library: the film viewer stopped (${e.message}).`); process.exitCode = 1; });

module.exports = { BAND, QUEUE, viewable, platformsAllowed, layout, pagesFor, pageScript, scriptsOf, viewInput, sessionArgs, verifyLog, pageOf, frames, enqueue, dequeue, queued, startBackground, background, markNoBrowser, noBrowserAt, seen };
