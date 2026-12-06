/**
 * The studio: a local web app (node run.js --studio, npm start) that starts a reel in its own process, stops it, and
 * shows each step of it as it happens, from the run's event log (lib/events.js) and the files in its job folder.
 * It writes only what the owner sets in it: a checkpoint's decision (lib/checkpoints.js), the run mode, the posting switch and
 * the phone alerts and the login item, the channel (channel.json, through the doctor), the taste rules, a
 * rating of a reel, and the research it runs. docs/STUDIO.md.
 *
 * Security: it listens on 127.0.0.1 only. Every /api call but /api/hello (a proof that it holds a key, for npm start to
 * find it: answers()) carries the session's random token in the
 * X-Studio-Token header (the page reads it once from the address's #fragment, which no request carries, and keeps it
 * in localStorage, which every tab shares and which outlives the browser); a media file,
 * which a <video> fetches with no header, is asked for by a URL the API signed with that token, good for MEDIA_TTL_MS.
 * The key is read again on every call, so a new one (node run.js --new-studio-key) shuts out every old tab, bookmark
 * and address at once; the login item's log never holds it. A request whose Host
 * or Origin is not the app's own is refused (another site, DNS rebinding). Files are served only from inside a job
 * folder (by its resolved path, short names expanded: a link out of it, a dot file, .env, the state folder's own files
 * and the browser profiles are never reached) or a library film's sheet, and only as a type on the list (never HTML
 * or script).
 */
const fs = require("fs");
const os = require("os");
const path = require("path");
const http = require("http");
const crypto = require("crypto");
const { spawn } = require("child_process");
const { pipeline } = require("stream");
const events = require("../events");
// (loaded with config.js: one read later, after an update on disk, would hold this app's config to another schema; an
// update since refuses every call until the studio starts again: stale() below)
const doctorLib = require("../doctor");
const setupLib = require("../setup");
const control = require("./control");
const runs = require("./runs");
const queue = require("../queue");
const lock = require("../lock");
const { removeTree } = require("../cleanup");
const checkpoints = require("../checkpoints");
const campaignLib = require("../campaign");
const uploads = require("./uploads");
const make = require("../make");
const { STATE_DIR, CONFIG_STATE_DIR } = require("../util/paths");

const { MAKES } = control;
/**
 * A New reel as a make request, checked (lib/make.js requestOf) before anything is written: { make: its file }, or
 * { pick: the request so far } when it has no idea yet, for the idea step (lib/idea.js start). Files are named by their
 * upload ids (lib/studio/uploads.js); an example is an upload id or a link. Throws the request's problem in plain words.
 */
function makeOf(body) {
  const b = body && typeof body === "object" ? body : {};
  const ids = (v) => (Array.isArray(v) ? v.map(String) : []);
  // (a file is only ever an upload's, by its id: the page never names a path on this computer)
  const upload = (id) => { const f = uploads.pathOf(id); if (!f) throw new Error("a file is gone (an upload is kept a day): add it again"); return f; };
  // (a link is an http(s) address, @ in its path included (tiktok.com/@creator/...); credentials are not links)
  const isLink = (x) => { try { const u = new URL(String(x)); return (u.protocol === "https:" || u.protocol === "http:") && !u.username && !u.password; } catch { return false; } };
  const files = ids(b.footage).map(upload);
  const examples = ids(b.examples).map((x) => (isLink(x) ? x : upload(x)));
  if (files.length > require("../inputs").MAX_FILES) throw new Error(`at most ${require("../inputs").MAX_FILES} files a reel`);
  // (the recordings are one upload set: its folder is the product's captures)
  const captures = typeof b.captures === "string" && b.captures ? uploads.folderOf(b.captures) : "";
  if (b.captures && !captures) throw new Error("the recordings are gone (an upload is kept a day): add them again");
  const request = { id: make.newId(), brief: b.brief, url: b.url, app: b.app, captures, voice: b.voice, music: b.music, form: b.form, frame: b.frame, frames: b.frames, creative: b.creative, ad: b.ad === true, ...(b.until === "board" ? { until: "board" } : {}), seconds: b.seconds, footage: files, examples, goal: b.goal, audience: b.audience, market: b.market };
  let checked = null;
  try { checked = make.requestOf(request); } catch (e) { if (!e.missing) throw e; }
  // (a queued request keeps its attachments: pin every referenced upload against the day-long sweep)
  uploads.pin([...files, ...examples.filter((x) => !/^https?:\/\//i.test(x)), captures]);
  if (!checked) return { pick: request };
  fs.mkdirSync(MAKES, { recursive: true });
  const file = path.join(MAKES, `${checked.id}.json`);
  fs.writeFileSync(file, JSON.stringify(checked));
  return { make: file };
}
const { audiences } = require("../channel");
const { writeJsonAtomic } = require("../util/json");
const taste = require("../taste");
const { FACTORY_ROOT, ownerScript } = require("../util/paths");
const { googleChrome } = require("../util/chrome");
const config = require("../../config");
const channelFile = require("../channelFile");
const researchLib = require("../research");
// The topic settings the Channel page edits: the channel's sources (config.js 4b).
const SOURCES = ["subreddits", "feeds"];

const JOBS = path.join(queue.STATE_DIR, "jobs");
const SHEETS = path.join(require("../util/paths").LIBRARY_DIR, "videos");
const AUDIO = { music: path.join(require("../util/paths").LIBRARY_DIR, "music"), sfx: path.join(require("../util/paths").LIBRARY_DIR, "sfx") };
const PUBLIC = path.join(__dirname, "public");
const DEFAULT_PORT = 4848;
// What a sandbox studio refuses (POST): a reel, the research (the owner's Chrome), a revision, an install, a post, a sign-in window, an update.
const SANDBOX_REFUSES = /^\/api\/(?:reel|resume|research(?:\/[a-z]+)?|install|post|posted|app-login|logins|update)$/;
// The page and its files; the app's own UI type, Inter and Geist Mono (OFL, public/fonts), never a reel's; the purple
// mesh (mesh.js on Paper Shaders, Apache-2.0, public/vendor/paper-shaders) and the grain under its CSS fallback.
const STATIC = {
  "/mesh.js": [path.join(PUBLIC, "mesh.js"), "text/javascript; charset=utf-8"], "/grain.svg": [path.join(PUBLIC, "grain.svg"), "image/svg+xml"],
  ...Object.fromEntries(["shader-mount.js", "vertex-shader.js", "shader-sizing.js", "shader-utils.js", "get-shader-color-from-string.js", "shaders/mesh-gradient.js"].map((f) => [`/vendor/paper-shaders/${f}`, [path.join(PUBLIC, "vendor", "paper-shaders", ...f.split("/")), "text/javascript; charset=utf-8"]])),
  "/": [path.join(PUBLIC, "index.html"), "text/html; charset=utf-8"], "/app.js": [path.join(PUBLIC, "app.js"), "text/javascript; charset=utf-8"],
  "/tokens.css": [path.join(PUBLIC, "tokens.css"), "text/css; charset=utf-8"], "/app.css": [path.join(PUBLIC, "app.css"), "text/css; charset=utf-8"], "/icon.svg": [path.join(PUBLIC, "icon.svg"), "image/svg+xml"],
  "/fonts/inter.woff2": [path.join(PUBLIC, "fonts", "inter.woff2"), "font/woff2"], "/fonts/geist-mono.woff2": [path.join(PUBLIC, "fonts", "geist-mono.woff2"), "font/woff2"],
};
const TYPES = { ".json": "application/json", ".jsonl": "text/plain; charset=utf-8", ".txt": "text/plain; charset=utf-8", ".md": "text/plain; charset=utf-8", ".log": "text/plain; charset=utf-8", ".ass": "text/plain; charset=utf-8", ".srt": "text/plain; charset=utf-8", ".vtt": "text/vtt; charset=utf-8", ".zip": "application/zip", ".mp4": "video/mp4", ".webm": "video/webm", ".wav": "audio/wav", ".mp3": "audio/mpeg", ".m4a": "audio/mp4", ".jpg": "image/jpeg", ".svg": "image/svg+xml", ".ttf": "font/ttf", ".otf": "font/otf", ".jpeg": "image/jpeg", ".png": "image/png", ".webp": "image/webp", ".gif": "image/gif" };
const BASE_HEADERS = { "x-content-type-options": "nosniff", "referrer-policy": "no-referrer", "x-frame-options": "DENY", "cross-origin-resource-policy": "same-origin" };
// (the one inline style allowed: the block Paper Shaders adds for its canvas, by the hash of the vendored copy's text)
const MESH_STYLE = /const defaultStyle = `([^`]*)`/.exec(fs.readFileSync(path.join(PUBLIC, "vendor", "paper-shaders", "shader-mount.js"), "utf8"))[1];
const PAGE_CSP = `default-src 'none'; script-src 'self'; style-src 'self' 'sha256-${crypto.createHash("sha256").update(MESH_STYLE).digest("base64")}'; font-src 'self'; img-src 'self'; media-src 'self'; connect-src 'self'; frame-ancestors 'none'; base-uri 'none'; form-action 'none'`;
const NAME = /^[A-Za-z0-9][\w.-]*$/;
// What a media address names, all of it under its signature, and until when it is good.
const SIGNED = ["job", "lib", "audio", "brand", "path", "exp"];
// (long enough for a page left open through a working day; the page asks for its addresses again each hour)
const MEDIA_TTL_MS = 12 * 60 * 60 * 1000;
// The studio's answer to "do you hold this key?" for nonce `n` (GET /api/hello, answers()): made with a key derived from
// it, so the key is never sent to whatever holds the port, and the answer can never stand in for a media signature.
const proofOf = (key, n) => crypto.createHmac("sha256", crypto.createHmac("sha256", key).update("studio hello").digest()).update(String(n)).digest("base64url");
// (no dot segment: ".." and every dot file or folder, .env among them; and a type on the list)
const refused = (parts, ext) => parts.some((p) => !p || p.startsWith(".")) || !TYPES[ext.toLowerCase()];

/** `rel` inside `root` by its resolved path (links followed, short names expanded), as a file of a listed type; else null. */
function resolveIn(root, rel) {
  if (typeof rel !== "string" || !rel || rel.length > 400 || rel.includes("\0")) return null;
  const parts = rel.split(/[\\/]/);
  if (refused(parts, path.extname(rel))) return null;
  try {
    // (judged again as resolved: Windows reads a short name such as CLAUDE~1 as the .claude it stands for)
    const base = fs.realpathSync.native(root);
    const real = fs.realpathSync.native(path.join(base, ...parts));
    const inside = path.relative(base, real);
    if (!inside || path.isAbsolute(inside) || refused(inside.split(path.sep), path.extname(real)) || !fs.statSync(real).isFile()) return null;
    return real;
  } catch {
    return null;
  }
}

/** A file, whole or the one byte range asked for (a video seeks with them). */
function sendFile(req, res, file) {
  // (opened before any header: a file deleted or locked meanwhile is an answer, never the studio's crash)
  let fd;
  try { fd = fs.openSync(file, "r"); } catch (e) { return json(res, e.code === "ENOENT" ? 404 : 500, { error: e.code === "ENOENT" ? "no such file" : `the file cannot be read (${e.code})` }); }
  const size = fs.fstatSync(fd).size;
  const head = { ...BASE_HEADERS, "content-type": TYPES[path.extname(file).toLowerCase()], "accept-ranges": "bytes", "cache-control": "no-store", "content-security-policy": "sandbox" };
  // (the stream closes the file when the response ends or the viewer goes: a <video> seeking drops its requests, and
  // a file held open is one the mix cannot replace on Windows)
  const send = (status, headers, range = {}) => {
    res.writeHead(status, { ...head, ...headers });
    if (req.method === "HEAD" || status === 416) { fs.closeSync(fd); return res.end(); }
    return pipeline(fs.createReadStream(file, { fd, ...range }), res, () => {});
  };
  const m = /^bytes=(\d*)-(\d*)$/.exec(String(req.headers.range || "").trim());
  if (req.headers.range && m && (m[1] || m[2])) {
    let start = m[1] ? Number(m[1]) : Math.max(0, size - Number(m[2]));
    let end = m[1] && m[2] ? Math.min(Number(m[2]), size - 1) : size - 1;
    if (!(start <= end) || start >= size) return send(416, { "content-range": `bytes */${size}` });
    return send(206, { "content-range": `bytes ${start}-${end}/${size}`, "content-length": end - start + 1 }, { start, end });
  }
  return send(200, { "content-length": size });
}

/** A request's JSON body (at most 1 MB: a whole channel, tens of kilobytes, with the research's proposals), or null. */
function bodyOf(req) {
  return new Promise((resolve) => {
    let size = 0;
    const chunks = [];
    req.on("data", (c) => { size += c.length; if (size > 1048576) { req.destroy(); resolve(null); } else chunks.push(c); });
    req.on("end", () => { try { resolve(JSON.parse(Buffer.concat(chunks).toString("utf8") || "null")); } catch { resolve(null); } });
    req.on("error", () => resolve(null));
  });
}

// The most a timed film note holds.
const NOTE_CHARS = 500;

const json = (res, status, body) => {
  res.writeHead(status, { ...BASE_HEADERS, "content-type": "application/json; charset=utf-8", "cache-control": "no-store" });
  res.end(JSON.stringify(body));
};

/** A job made before the event log, as the lines a run would have written of it: its files and its concept stills, the director's (lib/events.js STEPS). */
function pastLines(dir) {
  const t = new Date(fs.statSync(dir).mtimeMs).toISOString();
  const lines = [...events.filesOf(dir).keys()].sort().map((rel) => ({ t, step: "director", kind: "file", path: rel }));
  for (const ws of fs.readdirSync(dir).filter((d) => d.startsWith("agent-"))) {
    let stills = [];
    try { stills = fs.readdirSync(path.join(dir, ws, "out", "concept")).filter((f) => /\.(png|jpe?g|webp)$/i.test(f)).sort(); } catch { continue; }
    if (stills.length) lines.push({ t, step: "director", kind: "note", stills: stills.map((f) => `${ws}/out/concept/${f}`) });
  }
  return lines.map((l) => ({ ...l, job: path.basename(dir) }));
}

/**
 * Streams a JSON-lines file as Server-Sent Events: `first` (lines of its own), every line the file has, then each
 * line appended to it, read from where the last read ended (a line still being written waits for its newline).
 */
function tail(req, res, file, { everyMs = 400, first = [] } = {}) {
  res.writeHead(200, { ...BASE_HEADERS, "content-type": "text/event-stream; charset=utf-8", "cache-control": "no-store" });
  res.write(": open\n\n");
  let offset = 0;
  let n = 0;
  for (const line of first) res.write(`id: ${++n}\ndata: ${JSON.stringify(line)}\n\n`);
  const pump = () => {
    let size;
    try { size = fs.statSync(file).size; } catch { return; }
    if (size < offset) offset = 0;
    if (size === offset) return;
    const buf = Buffer.alloc(size - offset);
    try {
      const fd = fs.openSync(file, "r");
      try { fs.readSync(fd, buf, 0, buf.length, offset); } finally { fs.closeSync(fd); }
    } catch { return; }
    const end = buf.lastIndexOf(10);
    if (end < 0) return;
    offset += end + 1;
    for (const line of buf.subarray(0, end).toString("utf8").split("\n")) if (line.trim()) res.write(`id: ${++n}\ndata: ${line.trim()}\n\n`);
  };
  pump();
  const timer = setInterval(pump, everyMs);
  const beat = setInterval(() => res.write(": beat\n\n"), 15000);
  req.on("close", () => { clearInterval(timer); clearInterval(beat); });
}

/**
 * The app: { server, token, listen(port), port(), tick(), close() }. `demo`: a recorded job folder, replayed (its
 * events.jsonl, at most `replayGapMs` between lines) instead of the live runs, again and again (`replayRestMs` on the
 * finished run between replays). `spawnRun` starts a run (control.js:
 * node run.js --make, detached) and gives its pid, calling back when it exits; `spawnPost` posts one reel the same way (Post now); `jobs` is the jobs folder; `doctor`
 * gives the doctor's checks (the logins as last checked); `logins` checks the logins now (Check my logins). `restart`
 * starts the studio again on the code on disk (the login item's: it exits, and the login item starts it), else null;
 * `pkg` is the package.json whose version says an update came. `token`: the key, or a function that reads it as it is now.
 */

/**
 * The array `code` sends from a child process (a failed child, or one `signal` stops, is an error): a probe that loads a
 * model or runs Python blocks for up to a minute, which in this process would freeze every page of the studio, its status
 * and a run's checkpoints meanwhile.
 */
function childReply(code, who, signal) {
  return new Promise((resolve, reject) => {
    const child = spawn(process.execPath, ["-e", code], { cwd: FACTORY_ROOT, stdio: ["ignore", "ignore", "pipe", "ipc"], windowsHide: true, signal });
    let got = null, err = "";
    child.on("message", (r) => { got = r; });
    child.stderr.on("data", (d) => { err = (err + d).slice(-400); });
    child.on("error", reject);
    child.on("exit", (code) => (Array.isArray(got) ? resolve(got) : reject(new Error(`${who} stopped (exit ${code}): ${err.trim() || "no output"}`))));
  });
}
const sentBack = (call) => `${call}.then((r) => process.send(r, () => process.exit(0)), (e) => { console.error(e && e.message); process.exit(1); })`;
// (each child requires by absolute path: a relative "./lib/..." in a string reads to the release check as lib/studio/lib/...)
/** The doctor's checks: its probes (ffmpeg, the engine's GPU render, Demucs) are one such minute. */
/** The studio's research: one research-skill session (lib/directorSession.js) in its task folder `dir`, on what RESEARCH_FILE asks. Its exit code. */
const researchSession = (dir) => require("../directorSession").direct(dir, { skill: "research", who: "app" });
const doctorInChild = (code = sentBack(`require(${JSON.stringify(path.join(FACTORY_ROOT, "lib", "doctor"))}).runDoctor()`)) => childReply(code, "the doctor");
/** The local hearing's missing pieces (lib/preflight.js hearing): Demucs under Python and the CLAP model, loaded for the check. */
const hearingInChild = (signal, code = sentBack(`require(${JSON.stringify(path.join(FACTORY_ROOT, "lib", "preflight"))}).hearing()`)) => childReply(code, "the hearing check", signal);

const AUTO_RESUMES = 3;

function createStudio({ token = crypto.randomBytes(24).toString("base64url"), demo = null, jobs = JOBS, spawnRun = control.spawnRun, spawnPost = control.spawnPost, spawnNaming = (onExit) => ownerScript("gold-naming").spawnNaming(onExit), namingDue = () => Boolean(ownerScript("gold-naming")?.namingDue()), appLogin = control.spawnAppLogin, replayGapMs = 1200, replayRestMs = 4000, tickMs = 5000, doctor = doctorInChild, hearing = hearingInChild, logins = (account) => doctorLib.checkLogins({ live: true, check: () => doctorLib.loginsNow({ instagram: account }) }), research = researchSession, autostart = require("../autostart"), restart = null, pkg = path.join(FACTORY_ROOT, "package.json"), mediaTtlMs = MEDIA_TTL_MS, fixFor = (line) => setupLib.fixFor(line, { studio: true }), runFix = setupLib.runFix, waitHoldMs = 10 * 60 * 1000 } = {}) {
  const key = typeof token === "function" ? token : () => token;
  let port = 0;
  let onlyJob = null;
  let checkingLogins = null;
  // (the Machine page's Install: the doctor's lines as last checked, and the one install at a time, its output as it comes)
  let lastDoctor = [];
  let installing = null;
  let replay = null;
  if (demo) {
    const dir = fs.realpathSync(path.resolve(demo));
    if (!fs.existsSync(path.join(dir, events.EVENTS))) throw new Error(`--demo: ${dir} has no ${events.EVENTS} to replay`);
    jobs = path.dirname(dir);
    onlyJob = path.basename(dir);
    const tmp = fs.mkdtempSync(path.join(os.tmpdir(), "factory-studio-demo-"));
    replay = { dir: tmp, file: path.join(tmp, "demo.jsonl"), done: false, timer: null, readers: new Set() };
    fs.writeFileSync(replay.file, "");
  }
  // The version this app's code was loaded at: an update on disk since (Update, npm run update) would mix this app's
  // modules with the new files a request loads, so every call is refused until the studio starts again.
  const versionNow = () => { try { return String(JSON.parse(fs.readFileSync(pkg, "utf8")).version || ""); } catch { return ""; } };
  const loadedAt = versionNow();
  // (a file half-written by git reads as none: never taken for an update)
  const stale = () => { const v = versionNow(); return v && v !== loadedAt ? v : ""; };
  const restartHow = restart ? "the studio starts again on it by itself in about 30 seconds: reload this page then" : "close the studio (Ctrl+C in its terminal) and run npm start again";
  // the run this app started last ({ pid, at }), until its process exits (its pid, which Windows hands on, is then no one's)
  let spawned = null;
  // the post Post now or autopilot started ({ pid, at }), the same way
  let posting = null;
  const postOne = (key) => { const run = { at: Date.now() }; run.pid = spawnPost(key, () => { if (posting === run) posting = null; }); posting = run; return run; };
  // the daily gold naming round ({ pid }), the same way
  let naming = null, picked = "";
  // (the local hearing's check, { at, lines }: lines are null while its child runs; the studio closing stops the child)
  let hearingMemo = null;
  const stopHearing = new AbortController();
  // (what a reel takes on this plan, from the copy's last reels: read at most once a minute)
  let plan = { at: 0, est: null };
  const planNow = () => { if (Date.now() - plan.at > 60000) plan = { at: Date.now(), est: { ...require("../opus").planEstimate({ jobs }), stop: config.budgets.windowStop } }; return plan.est; };
  // A reel's measure, for its page and Home: its director's active time over all its runs, the step it is on, its plan usage
  // (lib/studio/runs.js measure), with the estimate it runs against; `live` while its run goes on.
  const progressOf = (dir) => {
    const cur = live();
    // (`step`: the step its files say it is on, for a run that noted none: lib/directorSession.js step)
    return { ...runs.measure(dir, { live: !!cur && (cur.jobs || []).includes(path.basename(dir)) }), step: require("../directorSession").step(dir), estimate: planNow() };
  };

  const jobDir = (name) => {
    if (typeof name !== "string" || !NAME.test(name) || (onlyJob && name !== onlyJob)) return null;
    const dir = path.join(jobs, name);
    try { return fs.statSync(dir).isDirectory() ? dir : null; } catch { return null; }
  };
  const fileOf = (q) => {
    // (a track or a sound effect of the library, for the Library page: read only)
    if (q.get("audio")) return AUDIO[q.get("audio")] && /\.(mp3|wav|m4a)$/i.test(q.get("path") || "") ? resolveIn(AUDIO[q.get("audio")], q.get("path")) : null;
    if (q.get("lib")) {
      const slug = q.get("lib");
      return /^[a-z0-9][a-z0-9-]*$/i.test(slug) && /^sheet[\w-]*\.(jpe?g|png)$/i.test(q.get("path") || "") ? resolveIn(path.join(SHEETS, slug), q.get("path")) : null;
    }
    // (a picture or font of the brand kit, for its card on the Channel page: read only)
    if (q.get("brand")) return /\.(png|jpe?g|svg|ttf|otf)$/i.test(q.get("path") || "") ? require("../brand").fileOf(q.get("path")) : null;
    const dir = jobDir(q.get("job"));
    return dir ? resolveIn(dir, q.get("path")) : null;
  };
  // (why the owner's live note cannot go to the job's director now, or null: the note's POST and the director page say the same)
  const noteRefused = (dir) => (demo ? "the demo takes no notes" : require("../directorSession").noteRefusal(dir));
  const sign = (q) => crypto.createHmac("sha256", key()).update(SIGNED.map((k) => q.get(k) || "").join("\n")).digest("base64url");
  const same = (a, b) => { const x = Buffer.from(String(a)), y = Buffer.from(String(b)); return x.length === y.length && crypto.timingSafeEqual(x, y); };

  const live = () => {
    const cur = runs.currentRun();
    if (cur) return cur;
    return spawned && lock.alive(spawned.pid) ? { run: null, who: "app", pid: spawned.pid, startedAt: new Date(spawned.at).toISOString(), jobs: [], live: true, starting: true } : null;
  };
  // (the update, lib/update.js: what origin last had, asked once an hour at most, and one going on)
  let updateSeen = null, updating = false;
  const busy = () => {
    if (updating) return "the factory is updating";
    if (installing && !installing.done) return `${installing.label} is running`;
    if (live()) return "a reel is being made";
    if (posting && lock.alive(posting.pid)) return "a reel is being posted";
    // (it drives Claude in Chrome on the owner's Chrome for up to an hour, as a run's browser steps do)
    if (researching) return "a research session is running";
    const owner = lock.liveOwner();
    if (owner) return `the factory is busy (${owner.label})`;
    return "";
  };
  // (`q`: the queued reel it starts, its make's request file: control.spawnRun)
  const launch = (q = null) => {
    control.unqueue();
    const run = { at: Date.now() };
    run.pid = spawnRun(() => { if (spawned === run) spawned = null; }, { make: q?.make || null, resume: q?.resume || null, ...(Number(q?.tries) > 0 ? { tries: Number(q.tries) } : {}) });
    spawned = run;
    return run.pid;
  };
  // The pack's state once its approvals are in: when every required reviewer has approved and the wait it was shared at is still open, the run goes on.
  async function settleReview(dir) {
    const review = require("../review");
    const st = review.state(dir);
    if (st?.ok && st.reviewers.some((x) => x.required)) {
      const w = checkpoints.openWait(dir);
      if (w && w.wait === st.wait) checkpoints.decide(dir, w.wait, { choice: "done", by: "stakeholders" });
    }
    return st;
  }
  const tick = () => {
    try {
      if (demo) return;
      // (never while this process's update installs the packages, nor in a research session, which runs in this process:
      // npm run update does not wait for one)
      if (restart && !updating && !researching && stale()) return void restart();
      // (a sandbox, filmed, starts nothing by itself: no research refreshed)
      const filmed = process.env.FACTORY_SANDBOX === "1";
      // (a queued request's attachments stay pinned while it waits: the sweep below never eats a queued reel's media)
      try {
        const qm = control.queued()?.make;
        if (qm && fs.existsSync(qm)) {
          const r = JSON.parse(fs.readFileSync(qm, "utf8"));
          uploads.pin([...(r.footage || []), ...((r.examples || []).filter((x) => typeof x === "string" && !/^https?:\/\//i.test(x))), r.captures]);
        }
      } catch { /* pinned at queue time already */ }
      // (a New reel's files are kept a day for a make that stops and is resumed: lib/studio/uploads.js)
      uploads.sweep();
      // (a New reel's request file is read once, as its make starts: one a day old goes, but the reel still queued)
      uploads.sweep(Date.now(), MAKES, control.queued()?.make || "");
      // (an idea step's reel that finished while another reel was queued is queued once that one has started)
      // shortcut: held in memory, a studio restart leaves its request file for --make --request; persist it if that bites
      if (picked && !control.queued()) { control.queue({ make: picked }); picked = ""; }
      if (!busy()) require("../directorSession").settleDead();
      const q = control.queued();
      const why = q ? busy() : "";
      // (a film paused by a plan window near its end goes on by itself once that window has reset, up to AUTO_RESUMES times:
      // the window is account-wide, so the owner's own work can fill the next one too; one the owner stopped waits for their Resume)
      const due = !q && !filmed && !busy() && !blocked().length ? queue.load().items.find((it) => it.status === "paused" && it.pausedBy === "window" && (it.resumes || 0) < AUTO_RESUMES && Date.parse(it.resumeAt) <= Date.now() && it.dir && fs.existsSync(it.dir)) : null;
      if (q && !why) launch(q);
      else if (due) launch({ resume: due.dir });
      // (Research starts by itself, the reel-quality switch: a month-old research runs again in the background, never
      // beside a reel, a post or an update: they share the owner's Chrome and Claude plan)
      const again = !filmed && checkpoints.settings().autoResearch && !control.queued() && !busy() ? refreshInputs() : null;
      // (autopilot's own post: a reel of this brand settle marked autopost, the owner having rated a reel of its channel 7 or
      // more; posting on and nothing holding a post. One try: the flag goes as it starts, a failed post waits for Post now)
      const brand = require("../channels").currentId();
      const auto = filmed || control.queued() ? null : queue.load().items.find((it) => it.autopost && (it.brand || brand) === brand && it.status === "rendered" && queue.approved(it) && !queue.wasShared(it.key) && (it.upload || []).length && it.upload.every((f) => fs.existsSync(f)));
      if (auto && !postBlock()) { queue.update(auto.key, { autopost: false }); postOne(auto.key); }
      else if (again) startResearch(again);
      // (the schedule, off unless the owner sets it: every N days a reel picked from scratch, then made; posting stays its own switch)
      else if (!filmed && require("../idea").due(checkpoints.settings().reelEvery) && !control.queued() && !busy() && !blocked().length) startIdea({});
      // (the gold films' breakdowns heard a little each day on the owner's copy, never beside a reel: the round
      // takes the factory lock, so a reel queued meanwhile waits for it)
      else if (!naming && !control.queued() && !busy() && namingDue()) naming = { pid: spawnNaming(() => { naming = null; }) };
    } catch { /* the next tick */ }
  };

  const signed = (params) => { const q = new URLSearchParams(params); q.set("exp", String(Date.now() + mediaTtlMs)); q.set("sig", sign(q)); return `/media?${q}`; };
  const read = (file) => { try { return JSON.parse(fs.readFileSync(file, "utf8")); } catch { return null; } };
  // The Library page: the shelf the film agent studies (each film's first sheet), the music by mood and the sound
  // effects, each playable once it is on this machine (a track the store has not downloaded yet has no address).
  const libraryPage = () => {
    // (a film's sheet only where this copy has it: a bought copy has a gold reel's study and its original's address)
    const library = require("../library");
    const { films, negative } = require("../shelf").load();
    const tracks = Object.values(read(path.join(AUDIO.music, "catalog.json"))?.tracks || {});
    let sfx = [];
    try { sfx = fs.readdirSync(AUDIO.sfx).filter((n) => /\.(mp3|wav)$/i.test(n)).sort(); } catch { /* none */ }
    return {
      shelf: films.map((f) => { const v = library.film(f.slug) || {}; return { slug: f.slug, title: v.title || f.slug, author: v.author || null, group: f.group, device: f.device, sheet: v.sheet ? signed({ lib: f.slug, path: "sheet16.jpg" }) : null, url: v.url || null }; }),
      avoid: negative.length,
      music: tracks.map((t) => ({ title: t.title, artist: t.artist, mood: t.mood, bpm: Math.round(t.bpm) || null, seconds: Math.round(t.duration) || null, off: Boolean(t.exclude), vocals: Boolean(t.vocals),
        play: t.rel && fs.existsSync(path.join(AUDIO.music, t.rel)) ? signed({ audio: "music", path: t.rel }) : null })),
      sfx: sfx.map((n) => ({ name: n.replace(/\.\w+$/, ""), play: signed({ audio: "sfx", path: n }) })),
      // (what the last reels never reached, lib/usage.js's rollup: null before the first reel's audit)
      unused: demo ? null : require("../usage").lastRollup(),
    };
  };
  const channelPage = () => ({ channel: config.channel, topics: Object.fromEntries(SOURCES.map((k) => [k, config.topics[k]])), forms: Object.keys(require("../forms").FORMS), frames: require("../frame").FRAMES,
    // (the House rules' kit pickers: each kit by its id, grouped by its medium)
    kits: require("../kits").catalog().map((k) => ({ id: k.id, medium: k.medium })),
    formsAbout: Object.fromEntries(Object.entries(require("../forms").FORMS).map(([k, f]) => [k, f.is])), stages: doctorLib.STAGES,
    file: config.channelFile?.file ? path.relative(FACTORY_ROOT, config.channelFile.file) : null, saved: !!config.channelFile?.data, problem: config.channelFile?.problem || null,
    // (sent back with a save: a file changed since the page read it is never saved over)
    stamp: config.channelFile?.stamp ?? null });
  const plainObj = (v) => v !== null && typeof v === "object" && !Array.isArray(v);
  /** The draft a body sends ({ channel, topics }, each an object of settings), or null. */
  const draftOf = (body) => (plainObj(body?.channel) && plainObj(body?.topics) ? { channel: body.channel, topics: body.topics } : null);
  /**
   * The onboarding's live preview: how the factory names the draft's channel (lib/channel.js channelIs), by its own code
   * with config.js's channel swapped for the draft's for this synchronous call only; null when the draft cannot make it yet.
   */
  const previewOf = (draft) => {
    const saved = config.channel;
    config.channel = { ...saved, ...draft.channel };
    try { return { channel: require("../channel").channelIs() }; } catch { return { channel: null }; } finally { config.channel = saved; }
  };
  // The onboarding's research (lib/research.js): one research-skill session at a time, started from this process; its
  // market evidence goes straight to the writers (state/market.json), and the last one's inputs and what it found are
  // kept in state/research.json until the next, its proposed changes to the channel applied only as the owner accepts them.
  const RESEARCH_FILE = researchLib.FILE();
  let researching = null, researchDir = null;
  const readResearch = () => { try { return JSON.parse(fs.readFileSync(RESEARCH_FILE, "utf8")); } catch { return null; } };
  const researchPage = () => {
    const last = readResearch();
    // (a session this app was closed during never finished)
    if (last?.status === "running" && !researching) last.status = "stopped";
    // (what the running session does, its stream's last lines as the Director tab shows a film's)
    const ds = require("../directorSession");
    const lines = researching && researchDir ? ds.streamLines(path.join(researchDir, ds.STREAM), 12) : [];
    // (the box holds the owner's own list; the last research's finds ride beside it, shown, never written back as theirs)
    return { running: !!researching, last, lines, updated: researchLib.evidence().updated || null, carried: researchLib.carriedOf(carriedOf(last)) };
  };
  /** What the last research leaves the next to read again: its found competitors, else (skipped, stopped) what it carried. */
  const carriedOf = (last) => last?.found?.competitors || last?.inputs?.carried || [];
  /** Starts a research of `inputs`: asked in RESEARCH_FILE (the session's market verb reads it), its answer recorded there; one that records none is skipped, with why. */
  const startResearch = (inputs) => {
    const at = new Date().toISOString();
    writeJsonAtomic(RESEARCH_FILE, { status: "running", at, inputs });
    researchDir = require("../directorSession").newTask("research", "The research the studio asked (state/research.json): node run.js market prints it.");
    researching = Promise.resolve().then(() => research(researchDir))
      .then((code) => (code ? `the session ended with exit code ${code}` : "the session recorded no answer"), (e) => `the session failed: ${String(e?.message || e).slice(0, 160)}`)
      .then((why) => { const r = readResearch(); if (r?.status === "running" && r.at === at) try { writeJsonAtomic(RESEARCH_FILE, { status: "skipped", why, at, inputs }); } catch { /* the next research writes it */ } })
      .finally(() => { researching = null; });
  };
  /**
   * The idea step on `ask` (the request so far: an empty New reel's, or {} for the schedule), lib/idea.js start, in this
   * process like the research; the request its session records is queued, so its make starts once the factory is free.
   * Its task folder.
   */
  const startIdea = (ask = {}) => {
    const s = require("../idea").start(ask, { run: research });
    researchDir = s.dir;
    researching = s.done.then((file) => {
      if (!file) return;
      if (control.queued()) picked = file;
      else control.queue({ make: file });
    }).catch(() => {}).finally(() => { researching = null; });
    return s.dir;
  };
  /**
   * The research's refresh, once the last one is REFRESH_DAYS old: the same inputs with the channel's topic, audiences and
   * accounts as they are now; null when none is due. The tick starts it while the Research starts by itself switch is on
   * (lib/checkpoints.js autoResearch); off, Home offers it as one click (POST /api/research/refresh).
   */
  const refreshInputs = () => {
    const last = readResearch();
    // (a "running" one with no session in this process was cut short by a restart: it is as old as it began)
    if (researching || !last?.inputs || !(Date.now() - Date.parse(last.at) > researchLib.REFRESH_DAYS * 864e5)) return null;
    const inputs = researchLib.inputsOf({ ...last.inputs, carried: carriedOf(last), setup: false, topic: config.channel.topic, platforms: config.channel.platforms, audiences: audiences().map((a) => ({ key: a.key, who: a.who })), accounts: config.channel.accounts });
    return researchLib.skipWhy(inputs) ? null : inputs;
  };
  /** The last research's findings, checked again as read (the file is on disk): { date, found } or null. */
  const lastFound = () => {
    const last = readResearch();
    if (last?.status !== "done") return null;
    const date = /^\d{4}-\d{2}-\d{2}$/.test(last.date) ? last.date : researchLib.today();
    const found = researchLib.foundOf(last.found, { keys: researchLib.inputsOf(last.inputs).audiences.map((a) => a.key), date });
    return found ? { date, found } : null;
  };

  /**
   * What stops a run before it starts, by the doctor's own checks that read only the settings (config.js, channel.json
   * and .env): its FAILs, each { name, detail, fix }. The checks of the machine (its tools, disk and Chrome) are the
   * Machine page's.
   */
  const blocked = () => {
    try { return [...doctorLib.checkConfig(config), ...doctorLib.checkEnv(process.env, config)].filter((l) => l.level === "FAIL").map(({ name, detail, fix }) => ({ name, detail, fix })); } catch { return []; }
  };

  // The reel of a job folder in the ledger, or null.
  const reelOf = (dir, items = null) => {
    try { return (items || queue.load().items).find((it) => it.format === "reel" && it.dir && path.basename(it.dir) === path.basename(dir)) || null; } catch { return null; }
  };
  // Post now: why the reel `it` cannot be posted now ("" when it can). The reel: rendered, not sent back, no
  // stakeholder's approval still awaited, its files kept, its Share never clicked; the press is the owner's tap (its
  // sign-off), and a judge's score never holds it. Then what holds every post (postBlock): the posting switch, the
  // account, the cap, the spacing and the hours, the factory busy. publishNow checks it again under the factory's lock:
  // this only says why the button is off.
  const notReady = (it) => {
    if (!it) return "it is not in the ledger";
    if (queue.LIVE.has(it.status) || queue.wasShared(it.key)) return "it may already be live (its Share was pressed)";
    if (it.status === "rejected") return `it is held${it.reason ? `: ${it.reason}` : ""}`;
    if (it.status !== "rendered") return `it is ${it.status}`;
    if (it.approval === "sent back") return "it was sent back";
    const awaiting = it.approval === "waiting" && it.dir ? require("../review").awaited(it.dir, "film") : [];
    if (awaiting.length) return `waiting for ${awaiting.join(", ")} to approve`;
    if (!(it.upload || []).length || !it.upload.every((f) => fs.existsSync(f))) return "its files are gone";
    return "";
  };
  const postBlock = () => {
    if (!checkpoints.settings().post) return "posting is off (Home, Posting)";
    try { require("../instagramChrome").igAccount(); } catch (e) { return `posting is not set up: ${e.message}`; }
    const gate = require("../instagram").canPostNow();
    if (!gate.ok) return gate.reason;
    return busy();
  };

  function state() {
    const steps = events.STEPS, estimate = planNow();
    // (the channel's name, which the page wears: config.js channel; the page's colours are the product's)
    const brand = { name: config.channel.name };
    // (what New reel offers: the channel's audiences, whether a reel needs its sign-off by default, and the forms)
    // (`picks`: what an empty field of New reel is filled with, and why, shown before Start: lib/make.js pickOf)
    const filled = (() => { try { const f = make.pickOf({ form: "", audience: null, frame: "", frames: [], seconds: 0, voice: "", music: "", creative: {}, picks: {} }, config.channel); return { form: f.form, audience: f.audience, frame: f.frame, why: f.picks }; } catch { return null; } })();
    const campaign = { audiences: audiences().map((a) => ({ key: a.key, who: a.who })), forms: require("../forms").allowed().map((n) => require("../forms").FORMS[n]).map((f) => ({ name: f.name, is: f.is, seconds: f.seconds, frames: f.frames })), picks: filled, frame: config.channel.frame, render: renderRates(), plan: estimate.text, limits: { files: require("../inputs").MAX_FILES, examples: require("../examples").MAX, footageMB: uploads.MAX_BYTES.footage / 1024 ** 2, captureMB: uploads.MAX_BYTES.capture / 1024 ** 2, exampleMB: uploads.MAX_BYTES.example / 1024 ** 2 } };
    // (the demo's New reel opens, so it can be filmed; its Start is refused: POST /api/reel)
    if (demo) return { mode: "demo", brand, steps, estimate, current: { run: "demo", who: "demo", jobs: [onlyJob], live: !replay.done, startedAt: null }, runs: [], reels: [], waiting: [], queued: null, busy: "", campaign };
    let items = [];
    try { items = queue.load().items; } catch { /* an unreadable ledger shows no reels */ }
    // (more than one brand in this studio: the current brand's reels)
    const brands = require("../channels").list();
    if (brands.length > 1) { const mine = require("../channels").currentId(); items = items.filter((it) => !it.brand || it.brand === mine); }
    // (a reel whose job folder is gone, or one with no cover, shows as such: the page never asks for what is not there)
    // (`postNow`: why Post now is off for it, "" when it can post now)
    const block = postBlock();
    const kept = (r) => { const dir = r.job && jobDir(r.job); return { ...r, kept: !!dir, cover: !!dir && fs.existsSync(path.join(dir, "cover.jpg")), postNow: dir ? notReady(reelOf(dir, items)) || block : "its job folder is gone" }; };
    // (setup: no channel.json yet, so the page offers the onboarding)
    return { mode: "live", brand, brands, frame: (({ w, h }) => [w, h])(require("../frame").frameOf()), setup: !config.channelFile?.data && !config.channelFile?.problem, blocked: blocked(), steps, estimate, doctor: doctorLib.lastRun(), post: checkpoints.settings().post, aiLabel: checkpoints.settings().aiLabel, account: require("../channel").account("instagram"), current: live(), runs: runs.runList().slice(0, 8), reels: runs.recentReels(items).map(kept), waiting: runs.waitingReels(items).map(kept), queued: control.queued(), claude: checkpoints.settings().claude, busy: busy(),
      campaign,
      // (the date of a research REFRESH_DAYS old, for Home's one-click refresh; null when none is due)
      researchDue: !checkpoints.settings().autoResearch && refreshInputs() ? readResearch().at : null,
      // (an idea step whose session crashed or recorded no reel, with why, until a reel is made: lib/idea.js failed)
      ideaFailed: researching ? null : (() => { try { return require("../idea").failed(); } catch { return null; } })() };
  }

  // What this computer renders (state/machine.json, lib/machine.js perSecond), for New reel's estimate: the file read at most every
  // ten minutes, since saying whether it is stale asks the system about the GPU.
  let renderMemo = { at: 0, value: null };
  function renderRates() {
    if (Date.now() - renderMemo.at > 10 * 60 * 1000) renderMemo = { at: Date.now(), value: (() => { try { return require("../machine").perSecond(); } catch { return null; } })() };
    return renderMemo.value;
  }


  /**
   * The settings as the page shows them: checkpoints.settings(), with each reel-quality switch's line (setup's own words)
   * and the Instagram account's type as the factory knows it (the owner's word, else the login check's: lib/siteLogins.js).
   */
  const settingsPage = () => {
    const siteLogins = require("../siteLogins");
    const type = siteLogins.accountType();
    return { ...checkpoints.settings(), quality: { said: require("../setup").QUALITY_SAID, account: type, ...(type === "business" ? { businessNote: siteLogins.BUSINESS_NOTE } : {}) } };
  };

  async function handle(req, res) {
    const url = new URL(req.url, "http://studio.invalid");
    // (on port 80 a browser names the host without its port)
    const hosts = [`127.0.0.1:${port}`, `localhost:${port}`, ...(port === 80 ? ["127.0.0.1", "localhost"] : [])];
    if (!hosts.includes(String(req.headers.host || "").toLowerCase())) return json(res, 403, { error: "not this app's address" });
    if (req.headers.origin && !hosts.map((h) => `http://${h}`).includes(String(req.headers.origin).toLowerCase())) return json(res, 403, { error: "another site's request" });
    const p = url.pathname;
    if (STATIC[p] && (req.method === "GET" || req.method === "HEAD")) {
      const [file, type] = STATIC[p];
      res.writeHead(200, { ...BASE_HEADERS, "content-type": type, "cache-control": "no-store", "content-security-policy": PAGE_CSP });
      return res.end(req.method === "HEAD" ? undefined : fs.readFileSync(file));
    }
    if (p === "/media") {
      if (!url.searchParams.get("sig")) return json(res, 401, { error: "no signature" });
      if (!same(url.searchParams.get("sig"), sign(url.searchParams))) return json(res, 403, { error: "a bad signature" });
      if (!(Number(url.searchParams.get("exp")) > Date.now())) return json(res, 403, { error: "an old address: reload the page" });
      const file = fileOf(url.searchParams);
      return file ? sendFile(req, res, file) : json(res, 404, { error: "no such file" });
    }
    if (!p.startsWith("/api/")) return json(res, 404, { error: "no such page" });
    // (a sandbox studio, lib/studio/sandbox.js, is filmed by agents that press what they see: nothing there starts a paid run,
    // the owner's browser, an install, a post or an update of this very copy)
    if (process.env.FACTORY_SANDBOX === "1" && req.method === "POST" && SANDBOX_REFUSES.test(p)) return json(res, 409, { error: "the sandbox studio starts no reel, research, revision, install, post or update: it is for filming" });
    if (req.method === "GET" && p === "/api/hello") return json(res, 200, { proof: proofOf(key(), (url.searchParams.get("n") || "").slice(0, 64)) });
    if (!same(req.headers["x-studio-token"] || "", key())) return json(res, 401, { error: "no token, or not this session's" });
    const updated = !demo && stale();
    if (updated) return json(res, 503, { error: `the factory was updated to v${updated}: ${restartHow}`, restart: restartHow });
    // (channel.json edited by hand, or saved by another process, since it was read: every call sees it as it is now)
    if (!demo) channelFile.refresh(config);
    const q = url.searchParams;
    if (req.method === "GET" && p === "/api/state") {
      // (a config.js with a section deleted cannot build the page's state: Home still renders and names the fix)
      try { return json(res, 200, state()); } catch (e) {
        return json(res, 200, { mode: "live", brand: { name: "" }, setup: false, blocked: [{ name: "config.js", detail: String(e?.message || e), fix: "undo your last edit to config.js (git checkout -- config.js), then reload; the Machine page names the check" }], steps: [], runs: [], reels: [], waiting: [], queued: null, busy: "" });
      }
    }
    if (req.method === "GET" && p === "/api/events") {
      if (q.get("job")) {
        const dir = jobDir(q.get("job"));
        if (!dir) return json(res, 404, { error: "no such job" });
        const file = path.join(dir, events.EVENTS);
        return tail(req, res, file, { first: fs.existsSync(file) ? [] : pastLines(dir) });
      }
      const run = q.get("run") || "";
      if (demo) {
        if (run !== "demo") return json(res, 404, { error: "no such run" });
        replay.readers.add(res);
        req.on("close", () => replay.readers.delete(res));
        return tail(req, res, replay.file);
      }
      // (a run writes its file with its first line: one with none is no run, or one pruned)
      const file = path.join(events.RUN_DIR, `${run}.jsonl`);
      return /^[\w-]+$/.test(run) && fs.existsSync(file) ? tail(req, res, file) : json(res, 404, { error: "no such run" });
    }
    if (req.method === "GET" && p === "/api/library") return json(res, 200, libraryPage());
    if (req.method === "GET" && p === "/api/file") {
      const file = fileOf(q);
      return file ? sendFile(req, res, file) : json(res, 404, { error: "no such file" });
    }
    if (req.method === "GET" && p === "/api/sign") {
      if (!fileOf(q)) return json(res, 404, { error: "no such file" });
      return json(res, 200, { url: signed([...q].filter(([k]) => SIGNED.includes(k) && k !== "exp")) });
    }
    if (req.method === "POST" && p === "/api/reel") {
      if (demo) return json(res, 409, { error: "the demo starts no reel" });
      // (what the dialog already shows: a run the settings stop is never started or queued)
      const stops = blocked();
      if (stops.length) return json(res, 409, { error: `not started: ${stops.map((b) => `${b.name}: ${b.detail}`).join("; ")} (Home lists each with its fix)`, blocked: stops });
      // (the New reel, a make: its request checked here and again by the make, lib/make.js; a copy with no channel
      // yet makes its first reel on a channel set up from its brief or page)
      const body = await bodyOf(req);
      let reel;
      try { reel = makeOf(body); } catch (e) { return json(res, 400, { error: e.message }); }
      if (control.queued()) return json(res, 409, { error: "a reel is already queued: it starts once the factory is free (Stop cancels it)" });
      const why = busy();
      // (no idea yet: the idea step picks it first, a research session, then its make is queued)
      if (reel.pick) {
        if (why) return json(res, 409, { error: `${why}: with no brief the idea step picks the reel first, once the factory is free; start it again then, or give a brief to queue it now` });
        try { return json(res, 202, { picking: true, task: path.basename(startIdea(reel.pick)) }); } catch (e) { return json(res, 409, { error: e.message }); }
      }
      if (why) {
        control.queue(reel);
        return json(res, 202, { queued: true, why });
      }
      return json(res, 200, { started: true, pid: launch(reel) });
    }
    if (req.method === "POST" && p === "/api/resume") {
      if (demo) return json(res, 409, { error: "the demo starts no reel" });
      const stops = blocked();
      if (stops.length) return json(res, 409, { error: `not resumed: ${stops.map((b) => `${b.name}: ${b.detail}`).join("; ")} (Home lists each with its fix)`, blocked: stops });
      const body = await bodyOf(req);
      const dir = jobDir(body?.job);
      if (!dir || reelOf(dir)?.status !== "paused") return json(res, 404, { error: "no paused reel by that name" });
      if (control.queued()) return json(res, 409, { error: "a reel is already queued: it starts once the factory is free (Stop cancels it)" });
      const why = busy();
      if (why) { control.queue({ resume: dir }); return json(res, 202, { queued: true, why }); }
      return json(res, 200, { started: true, pid: launch({ resume: dir }) });
    }
    if (req.method === "GET" && p === "/api/downloads") {
      // what a kept reel hands over (lib/project.js deliverables: the film, the film without burned captions, the cover, the
      // caption, the captions as .srt and .vtt, the stems as mixed, the project), whether its project can be made now, and
      // who holds the reel and at what score: a held reel is a draft you own
      const dir = jobDir(q.get("job"));
      if (demo || !dir) return json(res, 404, { error: "no such job" });
      const files = require("../project").deliverables(dir);
      const item = reelOf(dir);
      return json(res, 200, { files, project: !files.some((f) => f.file === require("../project").NAME) && fs.existsSync(path.join(require("../agentWorkspace").workspaceOf(dir), "src")), held: item?.status === "rejected" && item.heldBy ? { by: item.heldBy, score: item.send?.fixed?.score ?? item.send?.final?.score ?? null } : null });
    }
    if (req.method === "POST" && p === "/api/project") {
      const body = await bodyOf(req);
      const dir = jobDir(body?.job);
      if (demo || !dir) return json(res, 404, { error: "no such job" });
      const made = require("../project").save(dir, undefined, { force: true });
      if (!made) return json(res, 409, { error: "the film's workspace is gone and no project was kept, or the project export is off (Machine, Project files)" });
      if (made.error) return json(res, 409, { error: made.error });
      return json(res, 200, { bytes: made.bytes, left: made.left });
    }
    if (req.method === "POST" && p === "/api/job/delete") {
      // your own footage stays until the job is deleted: this removes the whole job folder, never one a run is writing to,
      // never a reel that may be live; its ledger entry stays as a skipped record (the topic stays tried)
      const body = await bodyOf(req);
      const dir = jobDir(body?.job);
      if (demo || !dir) return json(res, 404, { error: "no such job" });
      if ((live()?.jobs || []).includes(path.basename(dir))) return json(res, 409, { error: "a run is writing to this reel: stop it first" });
      const item = reelOf(dir);
      if (item && (queue.LIVE.has(item.status) || queue.wasShared(item.key))) return json(res, 409, { error: "this reel may be live: its record stays" });
      try { require("../cleanup").deleteJob(dir, { root: jobs }); } catch (e) { return json(res, 500, { error: `not all of it was deleted: ${e.code || e.message}` }); }
      if (item) queue.update(item.key, { status: "skipped", reason: "deleted in the studio", heldBy: null, dir: null, upload: [], cover: null });
      return json(res, 200, { deleted: true });
    }
    // (more than one brand: the others are parked in channels/, one switch makes another the studio's own; nothing switches mid-run)
    if (p === "/api/channels") {
      const channels = require("../channels");
      if (req.method === "GET") return json(res, 200, { brands: channels.list() });
      const body = await bodyOf(req);
      if (demo) return json(res, 409, { error: "the demo has one brand" });
      const why = busy();
      if (why) return json(res, 409, { error: `not now: ${why}` });
      try {
        if (body?.action === "add") channels.add();
        else if (body?.action === "switch") channels.switchTo(String(body.id || ""));
        else return json(res, 400, { error: "switch or add" });
      } catch (e) { return json(res, 400, { error: String(e.message).slice(0, 300) }); }
      return json(res, 200, { brands: channels.list() });
    }
    // (the review pack of a film, shared as a zip; the reviewers' notes and approvals come back into
    // the job, and the checkpoint goes on by itself when the required reviewers have all approved)
    if (p === "/api/review") {
      const body = req.method === "POST" ? await bodyOf(req) : null;
      const dir = jobDir(body ? body.job : q.get("job"));
      if (demo || !dir) return json(res, 404, { error: "no such job" });
      const review = require("../review");
      if (req.method === "GET") return json(res, 200, { state: review.state(dir) });
      try {
        if (body.action === "share") {
          if (!review.CHECKPOINTS.includes(body.checkpoint)) return json(res, 400, { error: `a pack is of the ${review.CHECKPOINTS.join(" or ")}` });
          // (bound to the wait open at that checkpoint now: its approvals never answer a later round)
          const w = checkpoints.openWait(dir);
          return json(res, 200, { state: review.share(dir, { checkpoint: body.checkpoint, wait: w?.checkpoint === body.checkpoint ? w.wait : null, title: body.title, note: body.note, reviewers: body.reviewers }) });
        }
        if (body.action === "withdraw") { review.withdraw(dir); return json(res, 200, { state: null }); }
        if (body.action === "import") review.importNotes(dir, body.file);
        else return json(res, 400, { error: "share, import or withdraw" });
        return json(res, 200, { state: await settleReview(dir) });
      } catch (e) { return json(res, 400, { error: String(e.message).slice(0, 400) }); }
    }
    if (req.method === "POST" && p === "/api/upload") {
      if (demo) return json(res, 409, { error: "the demo takes no files" });
      const why = uploads.refuse(q.get("kind"), Number(req.headers["content-length"]) || 0);
      if (why) { req.resume(); return json(res, 400, { error: why }); }
      try { return json(res, 200, await uploads.save(req, { kind: q.get("kind"), name: q.get("name"), set: q.get("set") || "" })); } catch (e) { return json(res, 400, { error: e.message }); }
    }
    // (the brand kit's own files and capture: the Channel page's Brand kit card; the kit it returns is the page's draft until saved)
    if (req.method === "POST" && p === "/api/brand/upload") {
      if (demo) return json(res, 409, { error: "the demo takes no files" });
      const why = uploads.refuse("brand", Number(req.headers["content-length"]) || 0);
      if (why) { req.resume(); return json(res, 400, { error: why }); }
      let up;
      try {
        up = await uploads.save(req, { kind: "brand", name: q.get("name") });
        // (the page's draft kit rides in a header: what it holds unsaved is not lost to the file)
        let draft = null;
        try { draft = JSON.parse(decodeURIComponent(String(req.headers["x-brand-kit"] || ""))); } catch { /* the saved kit */ }
        return json(res, 200, require("../brandKit").upload(uploads.pathOf(up.id), { name: up.name, key: q.get("key") || "", kit: draft ? require("../brand").kit(draft) : require("../brand").kit() }));
      } catch (e) { return json(res, 400, { error: e.message }); } finally { if (up) uploads.drop(up.id); }
    }
    // (the brand's sound: a narrator's sample line for the Brand kit's picker; the founder's own read of a job's script)
    if (req.method === "GET" && p === "/api/voices") return json(res, 200, { voices: require("../voice").VOICES });
    // (the board's track picker: the library's tracks as they can play here, by id)
    if (req.method === "GET" && p === "/api/tracks") {
      const mode = require("../music").trendingMode();
      return json(res, 200, { tracks: require("../music").catalog().filter((t) => mode !== "none" || !t.instagram).map((t) => ({ id: t.id, title: t.title, artist: t.artist || "", mood: t.mood || "", bpm: Math.round(t.bpm) || null })) });
    }
    // (what a reel made on this computer is made without, from the make's own preflight. The voice and the words are known
    // at once; the local hearing's probes load models for up to a minute, so they run in a child, once in ten minutes, and the
    // answer says `pending` until they are in: the form shows what it has and asks again)
    if (req.method === "GET" && p === "/api/tiers") {
      if (demo) return json(res, 200, { tiers: [], pending: false });
      if (!hearingMemo || (hearingMemo.lines && Date.now() - hearingMemo.at > 10 * 60 * 1000)) {
        const memo = hearingMemo = { at: Date.now(), lines: null };
        hearing(stopHearing.signal).then((lines) => { memo.lines = lines; }, () => { memo.lines = []; });
      }
      const lines = hearingMemo.lines;
      return json(res, 200, { tiers: await require("../preflight").tiers({ hear: () => lines || [] }).catch(() => []), pending: !lines });
    }
    if (req.method === "GET" && p === "/api/voice/sample") {
      if (demo) return json(res, 409, { error: "the demo speaks no samples" });
      try {
        const file = await require("../voice").sample(String(q.get("name") || ""));
        res.writeHead(200, { "content-type": "audio/wav", "cache-control": "private, max-age=86400" });
        return fs.createReadStream(file).pipe(res);
      } catch (e) { return json(res, 400, { error: String(e.message).slice(0, 300) }); }
    }
    if (req.method === "POST" && p === "/api/voice-own") {
      const dir = jobDir(q.get("job"));
      const ext = (/\.(wav|mp3|m4a|webm|ogg)$/i.exec(String(q.get("name") || "")) || [])[1];
      if (demo || !dir) { req.resume(); return json(res, demo ? 409 : 404, { error: demo ? "the demo takes no files" : "no such job" }); }
      if (!ext) { req.resume(); return json(res, 400, { error: "send a WAV, MP3, M4A, WebM or OGG recording" }); }
      const why = uploads.refuse("brand", Number(req.headers["content-length"]) || 0);
      if (why) { req.resume(); return json(res, 400, { error: why }); }
      let up;
      try {
        up = await uploads.save(req, { kind: "brand", name: `voice-own.${ext.toLowerCase()}` });
        for (const f of fs.readdirSync(dir)) if (require("../voice").OWN_READ.test(f)) fs.rmSync(path.join(dir, f), { force: true });
        fs.copyFileSync(uploads.pathOf(up.id), path.join(dir, `voice-own.${ext.toLowerCase()}`));
        return json(res, 200, { saved: true, note: "your read is kept with this reel: the next voice take uses it (it must read the script as written)" });
      } catch (e) { return json(res, 400, { error: e.message }); } finally { if (up) uploads.drop(up.id); }
    }
    // (THE HOUSE RULES' characters: a picture is kept in brand/house/<name>/ and cut out once, in the background)
    if (req.method === "POST" && p === "/api/house/upload") {
      if (demo) return json(res, 409, { error: "the demo takes no files" });
      const name = String(q.get("character") || "").trim().slice(0, 40);
      if (!name) { req.resume(); return json(res, 400, { error: "name the character first" }); }
      const why = uploads.refuse("brand", Number(req.headers["content-length"]) || 0);
      if (why) { req.resume(); return json(res, 400, { error: why }); }
      let up;
      try {
        up = await uploads.save(req, { kind: "brand", name: q.get("name") });
        const file = uploads.pathOf(up.id);
        const head = fs.readFileSync(file).subarray(0, 16);
        if (require("../inputs").kindOf(head) !== "picture") return json(res, 400, { error: "send a PNG or JPEG picture of the character" });
        const slug = require("../channel").houseSlug(name);
        const rel = `brand/house/${slug}/${up.name}`;
        const dest = require("../brand").fileOf(rel);
        fs.mkdirSync(path.dirname(dest), { recursive: true });
        fs.copyFileSync(file, dest);
        const house = require("../house");
        house.cutAll({ house: { characters: [{ name, slug, images: [rel] }] } }).then((r) => r.filter((x) => x.problem).forEach((x) => console.warn(`House character ${name}: ${x.problem}`))).catch((e) => console.warn(`House character ${name}: not cut out (${e.message})`));
        return json(res, 200, { image: rel, note: "kept; it is being cut out from its background (a minute or two)" });
      } catch (e) { return json(res, 400, { error: e.message }); } finally { if (up) uploads.drop(up.id); }
    }
    if (req.method === "GET" && p === "/api/house") {
      const slug = require("../channel").houseSlug(q.get("character"));
      return json(res, 200, { cuts: require("../house").assetsOf({ slug }).map((f) => `brand/house/${slug}/${path.basename(f)}`) });
    }
    if (req.method === "POST" && p === "/api/brand/read") {
      const body = await bodyOf(req);
      if (demo) return json(res, 409, { error: "the demo reads no site" });
      const address = String(body?.url || "").trim();
      // (a Figma link is read through Figma's API with your own FIGMA_TOKEN, into the draft kit the page sends: lib/brandKit.js fromFigma)
      if (/^https?:\/\/([\w-]+\.)?figma\.com\//i.test(address)) {
        try { return json(res, 200, { ...(await require("../brandKit").fromFigma(address, { kit: require("../brand").kit(body?.kit) })), figma: true }); } catch (e) { return json(res, 400, { error: String(e.message).slice(0, 400) }); }
      }
      if (!/^https:\/\/[^\s@]+$/i.test(address)) return json(res, 400, { error: "send the brand's https address" });
      try { return json(res, 200, await require("../brandKit").read(address)); } catch (e) { return json(res, 400, { error: String(e.message).slice(0, 300) }); }
    }
    if (req.method === "GET" && p === "/api/settings") return json(res, 200, settingsPage());
    if (req.method === "POST" && p === "/api/settings") {
      const body = await bodyOf(req);
      // (posting turned on needs the account it posts as: never a switch that would stop every scheduled reel)
      const noAccount = body?.post === true && !checkpoints.settings().post && !require("../channel").account("instagram");
      const problem = demo ? "the demo has no settings" : noAccount ? "posting needs the brand's Instagram handle: set it on the Channel page (Your accounts) first" : checkpoints.change(body);
      return problem ? json(res, 400, { error: problem }) : json(res, 200, settingsPage());
    }
    // (the channel, as config.js and channel.json give it, and the topic sources: the studio's Channel page)
    if (req.method === "GET" && p === "/api/channel") return json(res, 200, channelPage());
    if (req.method === "POST" && p === "/api/channel") {
      const body = await bodyOf(req);
      if (demo) return json(res, 400, { error: "the demo has no channel to edit" });
      const draft = draftOf(body);
      if (!draft) return json(res, 400, { error: "send { channel, topics }, each an object of settings" });
      if (body.stamp !== undefined && body.stamp !== (config.channelFile?.stamp ?? null)) return json(res, 409, { error: "not saved: channel.json changed since this page read it (another tab saved it, or it was edited by hand). Open the Channel page again to see it as it is now, then make your change there" });
      const topics = Object.fromEntries(SOURCES.filter((k) => Object.hasOwn(draft.topics, k)).map((k) => [k, draft.topics[k]]));
      const { problems } = channelFile.save(config, { channel: draft.channel, topics }, doctorLib.configProblems);
      return problems.length ? json(res, 400, { error: "not saved", problems }) : json(res, 200, channelPage());
    }
    if (req.method === "POST" && p === "/api/channel/preview") {
      const draft = draftOf(await bodyOf(req));
      return draft ? json(res, 200, previewOf(draft)) : json(res, 400, { error: "send { channel, topics }, each an object of settings" });
    }
    // (the onboarding's research: started here, run in this process, its result shown as proposed changes)
    if (req.method === "GET" && p === "/api/research") return json(res, 200, researchPage());
    if (req.method === "POST" && p === "/api/research") {
      const body = await bodyOf(req);
      if (demo) return json(res, 409, { error: "the demo researches nothing" });
      if (researching) return json(res, 409, { error: "a research session is already running" });
      // (never beside a reel, a post or an update: they share the owner's Chrome and the Claude plan)
      const busyNow = busy();
      if (busyNow) return json(res, 409, { error: `${busyNow}: research once it is free` });
      const inputs = researchLib.inputsOf({ ...(body || {}), carried: carriedOf(readResearch()) });
      const why = researchLib.skipWhy(inputs);
      if (why) return json(res, 400, { error: why });
      startResearch(inputs);
      return json(res, 202, researchPage());
    }
    // (Home's one click: the last research again, with the channel as it is now)
    if (req.method === "POST" && p === "/api/research/refresh") {
      if (demo) return json(res, 409, { error: "the demo researches nothing" });
      const inputs = refreshInputs();
      if (!inputs) return json(res, 409, { error: researching ? "a research session is already running" : "no research is due for a refresh" });
      const busyNow = busy();
      if (busyNow) return json(res, 409, { error: `${busyNow}: refresh the research once it is free` });
      startResearch(inputs);
      return json(res, 202, researchPage());
    }
    if (req.method === "POST" && (p === "/api/research/proposal" || p === "/api/research/apply")) {
      const body = await bodyOf(req);
      const draft = draftOf(body);
      if (!draft) return json(res, 400, { error: "send { channel, topics }, each an object of settings" });
      const last = lastFound();
      if (!last) return json(res, 404, { error: "no research to apply: run one first" });
      if (p === "/api/research/proposal") return json(res, 200, { date: last.date, proposal: researchLib.propose(draft.channel, draft.topics, last.found) });
      // (laid on the draft only: the owner's Save writes it, through the doctor's rules)
      return json(res, 200, researchLib.apply(draft.channel, draft.topics, last.found, plainObj(body.accept) ? body.accept : {}));
    }
    // (the setup's fill: the last research's answers laid on the draft by the doctor's rules, or with no research the
    // starting answers alone; never saved here)
    if (req.method === "POST" && p === "/api/research/fill") {
      const body = await bodyOf(req);
      const draft = draftOf(body);
      if (!draft) return json(res, 400, { error: "send { channel, topics }, each an object of settings" });
      const last = body.research === true ? lastFound() : null;
      if (body.research === true && !last) return json(res, 404, { error: "no research to fill from: run one first" });
      return json(res, 200, researchLib.fill(draft.channel, draft.topics, last?.found || null, last?.date));
    }
    // (the doctor's checks, read only: the studio's Machine page)
    if (req.method === "GET" && p === "/api/doctor") {
      lastDoctor = await doctor();
      if (!demo) doctorLib.saveRun(lastDoctor);
      // (each line a command fixes carries it, or how to do it by hand, and the install step's lines say they are its)
      const results = lastDoctor.map((r) => { const f = fixFor(r); return { ...r, ...(setupLib.FIXABLE.has(r.name) ? { tool: true } : {}), ...(f ? { install: f } : {}) }; });
      return json(res, 200, { results, at: new Date().toISOString(), installing });
    }
    // (Install: the command that fixes a doctor's line as last checked, one at a time, never beside a run; its output is read with GET)
    if (req.method === "GET" && p === "/api/install") return json(res, 200, { installing });
    if (req.method === "POST" && p === "/api/install") {
      const body = await bodyOf(req);
      if (demo) return json(res, 409, { error: "the demo installs nothing" });
      const why = busy();
      if (why) return json(res, 409, { error: `${why}: install once it is free` });
      const f = fixFor(lastDoctor.find((r) => r.name === body?.name));
      if (!f?.cmd) return json(res, 400, { error: "nothing for the studio to run for that line: check again" });
      const now = installing = { name: body.name, label: f.label, cmd: f.cmd, out: "", done: false, ok: null, at: new Date().toISOString() };
      runFix(f.cmd, { onOut: (out) => { now.out = out; } }).then(({ ok, out }) => Object.assign(now, { ok, out, done: true }));
      return json(res, 202, { installing });
    }
    // (Check my logins: one read-only Claude in Chrome session, a few minutes; a second press joins the one running. The
    // setup's draft names its Instagram handle before channel.json is saved, so the account's type is read from the first check)
    if (req.method === "POST" && p === "/api/app-login") {
      if (demo) return json(res, 400, { error: "the demo signs in to no app" });
      const body = await bodyOf(req);
      // (the address as the Channel page shows it, saved or not: http(s) only, no credentials in it)
      const url = typeof body?.url === "string" && /^https?:\/\/[^\s/@]+(\/\S*)?$/i.test(body.url.trim()) ? body.url.trim() : "";
      if (!url) return json(res, 400, { error: "give the app's address first, http or https" });
      return json(res, 200, { started: true, pid: appLogin(url) });
    }
    if (req.method === "POST" && p === "/api/logins") {
      const body = await bodyOf(req);
      if (demo) return json(res, 400, { error: "the demo checks no logins" });
      const handle = typeof body?.instagram === "string" && /^[\w.]{1,30}$/.test(body.instagram) ? body.instagram : undefined;
      checkingLogins = checkingLogins || logins(handle).finally(() => { checkingLogins = null; });
      const results = await checkingLogins;
      return json(res, 200, { results, at: new Date().toISOString() });
    }
    // (start at login, lib/autostart.js: { supported, on }; turned off here, the studio this page is on goes on)
    if (req.method === "GET" && p === "/api/autostart") return json(res, 200, demo ? { supported: false, on: false } : autostart.status());
    if (req.method === "POST" && p === "/api/autostart") {
      const body = await bodyOf(req);
      if (demo || typeof body?.on !== "boolean") return json(res, 400, { error: demo ? "the demo has no login item" : "on is true or false" });
      const problem = body.on ? autostart.install() : autostart.remove(undefined, { keepRunning: true });
      return problem ? json(res, 500, { error: problem }) : json(res, 200, autostart.status());
    }
    // (Update: a git pull of the public repository; lib/update.js)
    if (req.method === "GET" && p === "/api/update") {
      if (demo) return json(res, 200, {});
      if (!updateSeen || Date.now() - updateSeen.at > 60 * 60 * 1000) updateSeen = { at: Date.now(), ...(await require("../update").check().catch((e) => ({ problem: e.message }))) };
      return json(res, 200, { ...updateSeen, updating });
    }
    if (req.method === "POST" && p === "/api/update") {
      if (demo) return json(res, 409, { error: "the demo does not update" });
      const why = busy();
      if (why) return json(res, 409, { error: `${why}: update once it is free` });
      updating = true;
      try {
        const r = await require("../update").update();
        updateSeen = null;
        return json(res, 200, { ...r, restart: r.updated ? restartHow : "" });
      } catch (e) {
        return json(res, 400, { error: String(e?.message || e) });
      } finally {
        updating = false;
      }
    }
    if (req.method === "GET" && p === "/api/taste") return json(res, 200, { rules: demo ? [] : taste.rules() });
    if (req.method === "POST" && p === "/api/taste") {
      const body = await bodyOf(req);
      let changed = false;
      try { changed = !demo && typeof body?.id === "string" && taste.change(body.id, { on: body.on === true, remove: body.remove === true }); } catch (e) { return json(res, 409, { error: e.message }); }
      if (!changed) return json(res, 404, { error: "no such rule" });
      return json(res, 200, { rules: taste.rules() });
    }
    if (req.method === "GET" && p === "/api/waits") {
      // the wait the current run is at, undecided, with its id, its choices and the page that answers it: what the
      // owner's own Claude (skills/content-factory) asks about in chat before it opens that page or answers through /api/decide
      const cur = demo ? null : live();
      const waits = (cur?.jobs || []).map(jobDir).filter(Boolean).flatMap((dir) => {
        const job = path.basename(dir);
        const l = checkpoints.openWait(dir);
        return l ? [{ job, wait: l.wait, checkpoint: l.checkpoint, choices: l.choices, fallback: l.fallback ?? null, until: l.until || null, why: l.why || "", page: `#/job/${encodeURIComponent(job)}` }] : [];
      });
      return json(res, 200, { waits });
    }
    // (a reel's measure and the estimate it runs against: its page and Home ask it every half minute at most)
    if (req.method === "GET" && p === "/api/progress") {
      const dir = jobDir(q.get("job"));
      return dir ? json(res, 200, progressOf(dir)) : json(res, 404, { error: "no such job" });
    }
    if (req.method === "GET" && p === "/api/director") {
      // the job's director session as its page shows it (lib/directorSession.js view): its stream a line each, the beats' stills, the film, its verdict
      const dir = jobDir(q.get("job"));
      if (demo || !dir) return json(res, 404, { error: "no such job" });
      return json(res, 200, { ...require("../directorSession").view(dir), noteRefused: noteRefused(dir) });
    }
    if (req.method === "POST" && p === "/api/director-note") {
      // the owner's live note to the film's director (lib/ownerNotes.js): its hooks hand it over at the director's next step, a paused film's at its resume's first
      const body = await bodyOf(req);
      const dir = jobDir(body?.job);
      if (!dir && !demo) return json(res, 404, { error: "no such job" });
      const why = noteRefused(dir);
      if (why) return json(res, 409, { error: why });
      try { return json(res, 200, { note: require("../ownerNotes").add(dir, { text: body.text, beat: body.beat }) }); } catch (e) { return json(res, 400, { error: e.message }); }
    }
    if (req.method === "POST" && p === "/api/decide") {
      // (only the wait the run is at now, by its id, with one of the choices it offered; the first decision stands)
      const body = await bodyOf(req);
      const dir = jobDir(body?.job);
      // (the demo's replay, held at a checkpoint's wait, goes on: nothing is recorded)
      if (demo && replay.holding && replay.holding === body?.checkpoint) { replay.release(); return json(res, 200, { choice: body.choice, by: "owner" }); }
      if (demo || !dir) return json(res, 404, { error: "no such job" });
      if (typeof body.wait !== "string") return json(res, 400, { error: "send the wait's id (wait), as /api/waits gives it" });
      // (a tab left on an earlier round, or on a checkpoint since asked again, is turned away: it asks /api/waits again)
      const asked = checkpoints.openWait(dir);
      if (asked?.wait !== body.wait) return json(res, 409, { error: "not the wait the run is at now: it was answered, or asked again (GET /api/waits)" });
      if (!asked.choices.includes(body.choice)) return json(res, 400, { error: "not a choice this checkpoint offers" });
      // (a choice after the wait's displayed deadline is too late: the run went on with the fallback, so the owner asks again)
      if (asked.until && Date.parse(asked.until) <= Date.now()) return json(res, 409, { error: "this wait timed out: the run went on with its fallback; ask again for a new wait" });
      // (a note at the concepts carries the owner's words to the stages after it)
      // (an approval waits for the stakeholders a review pack names as required, unless the owner goes on without them)
      if (["approve", "pass", "done"].includes(body.choice) && body.override !== true) {
        const awaiting = require("../review").awaited(dir, asked.checkpoint, asked.wait);
        if (awaiting.length) return json(res, 409, { error: `waiting for ${awaiting.join(", ")} to approve`, awaiting });
      }
      const withNote = typeof body.note === "string" && body.note.trim() ? { note: body.note.trim().slice(0, 1200) } : {};
      const standing = checkpoints.decide(dir, asked.wait, { choice: body.choice, by: "owner", ...withNote });
      return standing?.by === "owner" && standing.choice === body.choice ? json(res, 200, standing) : json(res, 409, { error: "already decided", decided: standing });
    }
    if (req.method === "POST" && p === "/api/approval") {
      // the sign-off on a reel held for it (queue.approve), kept as the job's approval decision: the first stands
      const body = await bodyOf(req);
      const dir = jobDir(body?.job);
      if (demo || !dir) return json(res, 404, { error: "no such job" });
      if (!["approve", "send back"].includes(body.choice)) return json(res, 400, { error: "the choice is approve or send back" });
      const note = campaignLib.plain(body.note, NOTE_CHARS);
      const item = reelOf(dir);
      if (item?.approval !== "waiting") return json(res, 409, { error: "this reel is not waiting for an approval" });
      if (body.choice === "approve" && body.override !== true) {
        const awaiting = require("../review").awaited(dir, "film");
        if (awaiting.length) return json(res, 409, { error: `waiting for ${awaiting.join(", ")} to approve`, awaiting });
      }
      const standing = checkpoints.decide(dir, "approval", { choice: body.choice, by: "owner", ...(note ? { note } : {}) });
      if (standing?.choice !== body.choice) return json(res, 409, { error: "already decided", decided: standing });
      try { queue.approve(item.key, body.choice === "approve", note); } catch (e) { return json(res, 409, { error: e.message }); }
      return json(res, 200, standing);
    }
    if (req.method === "POST" && p === "/api/posted") {
      // the owner posted the reel by hand (posting off): posted in the ledger as an automatic post is (queue.postedByHand)
      const body = await bodyOf(req);
      const dir = jobDir(body?.job);
      if (demo || !dir) return json(res, 404, { error: "no such job" });
      const link = String(body.link ?? "").trim();
      const code = (/^https:\/\/(?:www\.)?instagram\.com\/(?:reels?|p)\/([\w-]{5,40})\/?(?:[?#].*)?$/i.exec(link) || [])[1];
      if (link && !code) return json(res, 400, { error: "the link is the post's address on instagram.com, like https://www.instagram.com/reel/ABC123/" });
      const item = reelOf(dir);
      if (!item) return json(res, 404, { error: "this reel is not in the ledger" });
      try { queue.postedByHand(item.key, { permalink: code ? `https://www.instagram.com/reel/${code}/` : "" }); } catch (e) { return json(res, 409, { error: e.message }); }
      // (a run waiting at this reel's post checkpoint goes on: there is nothing left to approve)
      const w = checkpoints.openWait(dir);
      if (w?.checkpoint === "post") checkpoints.decide(dir, w.wait, { choice: "approve", by: "owner" });
      return json(res, 200, { posted: true });
    }
    if (req.method === "POST" && p === "/api/post") {
      // Post now: one ready reel posted now, through publishNow (node run.js --publish --id <key>) and every gate it keeps
      const body = await bodyOf(req);
      const dir = jobDir(body?.job);
      if (demo || !dir) return json(res, 404, { error: "no such job" });
      const item = reelOf(dir);
      const why = notReady(item) || postBlock();
      if (why) return json(res, 409, { error: `not posted: ${why}` });
      // (the press is the owner's tap: it signs off a reel still waiting for it)
      if (item.approval === "waiting") {
        checkpoints.decide(dir, "approval", { choice: "approve", by: "owner" });
        try { queue.approve(item.key, true); } catch (e) { return json(res, 409, { error: e.message }); }
      }
      return json(res, 200, { posting: true, pid: postOne(item.key).pid });
    }
    if (req.method === "GET" && p === "/api/rating") {
      // the reel's last rating (state/ratings.jsonl, lib/ratings.js) and the classes of THE BAR to tap
      const dir = jobDir(url.searchParams.get("job"));
      if (demo || !dir) return json(res, 404, { error: "no such job" });
      return json(res, 200, { rating: require("../ratings").forJob(path.basename(dir)), classes: require("../filmBar").FILM_BAR.filter((c) => !c.gateOnly).map(({ id, title }) => ({ id, title })) });
    }
    if (req.method === "POST" && p === "/api/rating") {
      // the owner's rating of a finished reel: the story and the picture 0-10 in half points, a line on each, the classes
      // it failed: kept as data for the calibration and the autopost rule
      const body = await bodyOf(req);
      const dir = jobDir(body?.job);
      if (demo || !dir) return json(res, 404, { error: "no such job" });
      // (a score is of a finished reel: one still being made has nothing to rate)
      if (!fs.existsSync(path.join(dir, "reel.mp4"))) return json(res, 400, { error: "this reel is not finished: there is nothing to rate yet" });
      try { return json(res, 200, { rating: require("../ratings").add({ job: path.basename(dir), story: body.story, picture: body.picture, storyLine: body.storyLine, pictureLine: body.pictureLine, classes: body.classes }) }); } catch (e) { return json(res, 400, { error: e.message }); }
    }
    if (req.method === "POST" && p === "/api/stop") {
      if (demo) return json(res, 409, { error: "the demo has no run to stop" });
      const cur = live();
      if (!cur && control.queued()) { control.unqueue(); return json(res, 200, { unqueued: true }); }
      // (a research or a logins check runs its session in this process: the stop ends that session, nothing else here)
      if (!cur && (researching || checkingLogins)) { control.requestStop(process.pid); return json(res, 200, { stopping: process.pid }); }
      if (!cur) return json(res, 409, { error: "no reel is being made" });
      if (cur.who === "main pipeline") return json(res, 409, { error: "the host pipeline's run: stop it where it runs" });
      control.requestStop(cur.pid);
      return json(res, 200, { stopping: cur.pid });
    }
    return json(res, 404, { error: "no such call" });
  }

  const server = http.createServer((req, res) => {
    handle(req, res).catch((e) => { try { json(res, 500, { error: String(e?.message || e).slice(0, 200) }); } catch { /* the response is gone */ } });
  });
  let ticker = null;

  /**
   * Replays the demo job's lines into the demo run's file, gaps shortened to `replayGapMs`, each at its recorded time
   * moved to end now: each step shows the time it really took. Once done it rests `replayRestMs` on the finished run and
   * starts again, its readers' streams ended so each page reads the new replay from its start: "Your app" filmed at any
   * moment meets a run going on, never an idle home or a finished run's score (a replay that ran once, in
   * about 20 s, left every later capture on the idle home).
   */
  function startReplay() {
    const lines = runs.readJsonl(path.join(jobs, onlyJob, events.EVENTS));
    const last = Date.parse(lines.at(-1)?.t);
    let shift = 0, i = 0;
    const begin = () => {
      shift = Number.isFinite(last) ? Date.now() - last : 0;
      i = 0;
      replay.done = false;
      try { fs.writeFileSync(replay.file, ""); } catch { /* the folder went */ }
      for (const res of replay.readers) { try { res.end(); } catch { /* gone */ } }
      replay.readers.clear();
      next();
    };
    const next = () => {
      replay.holding = null;
      if (i >= lines.length) {
        replay.done = true;
        if (replayRestMs > 0) replay.timer = setTimeout(begin, replayRestMs);
        return;
      }
      const line = lines[i++];
      // (a wait's end moves with its line: the recorded one has long passed)
      const now = Date.now();
      const until = line.until ? Date.parse(line.until) - Date.parse(line.t) + now : NaN;
      const at = Date.parse(line.t) + shift;
      try { fs.appendFileSync(replay.file, `${JSON.stringify({ ...line, t: new Date(Number.isFinite(at) ? at : now).toISOString(), ...(until ? { until: new Date(until).toISOString() } : {}) })}\n`); } catch { /* the folder went */ }
      const gap = i < lines.length ? Math.max(0, Date.parse(lines[i].t) - Date.parse(line.t)) || 0 : 0;
      // (a checkpoint's wait holds the replay until the owner's choice, or waitHoldMs: its page can be looked at)
      replay.holding = line.kind === "wait" && line.checkpoint && waitHoldMs > 0 ? line.checkpoint : null;
      replay.timer = setTimeout(next, replay.holding ? waitHoldMs : Math.min(replayGapMs, gap / 60));
    };
    replay.release = () => { clearTimeout(replay.timer); next(); };
    begin();
  }

  return {
    server,
    get token() { return key(); },
    // (for the tests: the research session going on, or null)
    researching: () => researching,
    port: () => port,
    tick,
    listen: (want = 0) => new Promise((resolve, reject) => {
      server.once("error", reject);
      server.listen(want, "127.0.0.1", () => {
        port = server.address().port;
        if (replay) startReplay();
        else {
          ticker = setInterval(tick, tickMs);
          ticker.unref();
          // (the day this copy first opened its studio is the day its first reel is counted from, with or without the setup: the run report's days to the first reel)
          try { require("../debugReport").markInstalled(); } catch { /* the first run stands in for it */ }
        }
        resolve(port);
      });
    }),
    close: () => new Promise((resolve) => {
      clearInterval(ticker);
      stopHearing.abort();
      if (replay) { clearTimeout(replay.timer); try { removeTree(replay.dir); } catch { /* temp, pruned after a day (index.pruneState) */ } }
      server.closeAllConnections?.();
      server.close(() => resolve());
    }),
  };
}

/** The program and arguments that open `url`: a tab in the user's Google Chrome (where Claude in Chrome works), else the default browser. */
function browserCommand(url, { platform = process.platform, chrome = googleChrome({ platform }) } = {}) {
  if (chrome) return platform === "darwin" ? ["open", ["-a", "Google Chrome", url]] : [chrome, [url]];
  return platform === "win32" ? ["cmd", ["/c", "start", "", url]] : platform === "darwin" ? ["open", [url]] : ["xdg-open", [url]];
}

/** Opens the address in the user's Chrome, else the default browser (never fatal: the address is printed). */
function openBrowser(url) {
  const [cmd, args] = browserCommand(url);
  try { const child = spawn(cmd, args, { stdio: "ignore", detached: true, windowsHide: true }); child.on("error", () => {}); child.unref(); } catch { /* printed */ }
}

/** True when this machine's studio, with this key, answers on `port` (one already open, in the background or a terminal). */
async function answers(port, token) {
  // (by a proof only the key makes, the key itself never sent: another program, another user's, may hold the port)
  const n = crypto.randomBytes(16).toString("hex");
  try { return (await (await fetch(`http://127.0.0.1:${port}/api/hello?n=${n}`, { signal: AbortSignal.timeout(3000) })).json())?.proof === proofOf(token, n); } catch { return false; }
}

// The ports the studio tries when none is asked for, in order: another program on the first never stops it.
const PORTS = Array.from({ length: 10 }, (_, i) => DEFAULT_PORT + i);

/** The port this machine's studio, with this key, answers on (of `ports`), or null. */
async function running(token, ports = PORTS) {
  for (const p of ports) if (await answers(p, token)) return p;
  return null;
}

/**
 * True when `app` (a make's --app) is this copy's own live studio: it proves the kept key (a demo has a key of its own).
 * A film recording it would press Stop or New reel on the very run that films it.
 */
async function isLiveStudio(app, { keyFile = control.KEY } = {}) {
  let u, key;
  try { u = new URL(app); key = fs.readFileSync(keyFile, "utf8").trim(); } catch { return false; }
  return ["127.0.0.1", "localhost"].includes(u.hostname) && u.protocol === "http:" && answers(Number(u.port) || 80, key);
}

/** A demo studio's key on `port`: made from the kept key, so a capture of the demo signs in with no key in any saved address. */
const demoKey = (port, kept = control.studioKey()) => crypto.createHmac("sha256", kept).update(`demo:${port}`).digest("base64url");

/**
 * The key a capture of `app` (a page of the product's app) signs in with: a demo studio's on this machine, when one
 * answers on that port with it; else null (any other app, and this copy's live studio, which a film never records).
 */
async function captureKey(app) {
  let u;
  try { u = new URL(app); } catch { return null; }
  if (!["127.0.0.1", "localhost"].includes(u.hostname) || u.protocol !== "http:") return null;
  const port = Number(u.port) || 80, key = demoKey(port);
  return (await answers(port, key)) ? key : null;
}

/**
 * node run.js --studio: serves the app until Ctrl+C (which closes the app, never a running reel). `background` (the
 * login item, lib/autostart.js): no browser tab. With no --port it takes the first of PORTS that is free; a studio
 * already open on one of them is opened in the browser instead (in the background: left as it is), and this one ends
 * with no error, so a login item never restarts it.
 */
async function serve({ port = null, host = null, demo = null, sandbox = false, background = false } = {}) {
  if (sandbox && (demo || background || port === null)) throw new Error("--sandbox takes its own --port <n>, and no --demo or --background");
  if (host && !["127.0.0.1", "localhost"].includes(host)) throw new Error(`--host: the studio listens on 127.0.0.1 only (got "${host}")`);
  const wants = port === null ? PORTS : [Number(port)];
  if (!Number.isInteger(wants[0]) || wants[0] < 0 || wants[0] > 65535) throw new Error(`--port takes a port number (got "${port}")`);
  if (background) require("../autostart").rotateLog();
  // (the login item's output goes to state/logs/studio.log: never the key)
  const hide = (u) => (background ? u.replace(/#token=.*$/, "") : u);
  // (the login item starts a studio that exits with an error again 30 s later: lib/autostart.js)
  // (a demo has a key of its own, never the kept one: its address, given to a film as --app, opens only the demo; and a
  // demo on 4848 is never taken by npm start for the live studio. Its key is its port's demoKey, which a capture adds)
  // (a sandbox, lib/studio/sandbox.js: the owner's kept key, read only (none: its own), makes its demoKey, so a capture signs in as it
  // does to a demo; it sets no login item or install on this machine)
  const kept = sandbox ? (() => { try { return fs.readFileSync(path.join(CONFIG_STATE_DIR, "studio-key"), "utf8").trim(); } catch { return control.studioKey(); } })() : null;
  const studio = sandbox
    // (and never the owner's daily gold naming: it writes the factory's own library/videos)
    ? createStudio({ token: () => demoKey(studio.port(), kept), namingDue: () => false, autostart: { status: () => ({ supported: false, on: false }), install: () => "a sandbox studio sets no login item", remove: () => "a sandbox studio sets no login item" }, runFix: async () => ({ ok: false, out: "a sandbox studio installs nothing" }) })
    : createStudio({ demo, token: demo ? () => demoKey(studio.port()) : () => control.studioKey(), restart: background ? () => process.exit(75) : null });
  for (const want of wants) {
    try {
      await studio.listen(want);
      break;
    } catch (e) {
      // (EACCES: Windows reserves port ranges for Hyper-V, WSL and Docker (netsh int ipv4 show excludedportrange): taken too)
      if (e.code !== "EADDRINUSE" && e.code !== "EACCES") throw e;
      if (!demo && await answers(want, studio.token)) {
        const open = `http://127.0.0.1:${want}/#token=${studio.token}`;
        console.log(`The studio is already open: ${hide(open)}`);
        if (!background) openBrowser(open);
        return;
      }
      if (want === wants.at(-1)) throw new Error(port === null ? `ports ${PORTS[0]}-${PORTS.at(-1)} are all in use by other programs: npm start -- --port <n> takes another` : `port ${want} is in use by another program: pass another --port <n>`);
    }
  }
  const url = `http://127.0.0.1:${studio.port()}/#token=${studio.token}`;
  console.log(`${new Date().toISOString()} The studio${demo ? " (demo)" : sandbox ? ` (sandbox, its state in ${STATE_DIR})` : ""}${background ? " (in the background)" : ""}: ${hide(url)}\n${background ? "npm start opens it with its key" : "The address holds the app's key: keep it to yourself"}. ${background ? "It runs until you log out" : "Ctrl+C closes the app"}; a reel being made goes on.`);
  if (!background && !sandbox) openBrowser(url);
  return new Promise(() => {});
}

module.exports = { MAKES, createStudio, doctorInChild, hearingInChild, serve, running, isLiveStudio, captureKey, demoKey, openBrowser, browserCommand, DEFAULT_PORT, PORTS };
