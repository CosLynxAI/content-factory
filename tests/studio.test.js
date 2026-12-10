require("./_env"); // isolated even when run on its own
// The studio (lib/studio/) and the event log it reads (lib/events.js): a log write that fails never reaches the run;
// the app answers only its own page with this session's token, serves files only from inside a job folder, streams a
// log live, plays a video by ranges, replays a recorded job, and queues a New reel while another run holds the factory.
// No run is ever started here: the app's spawn is a stub.
const test = require("node:test");
const assert = require("node:assert/strict");
const fs = require("node:fs");
const http = require("node:http");
const path = require("node:path");
const { tmp, hasChrome, answering } = require("./_fixtures");
const events = require("../lib/events");
const control = require("../lib/studio/control");
const { runList, readJsonl, activeSpans, measure, estimate } = require("../lib/studio/runs");
const { createStudio } = require("../lib/studio/server");
const { withFactoryLock } = require("../lib/lock");

const DEMO = path.join(__dirname, "..", "fixtures", "studio-demo", "demo-reel");

/** A jobs folder holding a copy of the demo job, as `name`. */
function jobsWithDemo(name = "2026-10-18-reel-demo-000000") {
  const jobs = tmp("jobs");
  fs.cpSync(DEMO, path.join(jobs, name), { recursive: true });
  return { jobs, name, dir: path.join(jobs, name) };
}

async function openStudio(opts = {}) {
  const spawned = [];
  const studio = createStudio({ token: "t0ken", spawnRun: () => { spawned.push(1); return 999999; }, ...opts });
  await studio.listen(0);
  return Object.assign(studio, { spawned });
}

/** A copy with a channel, for a test of a plain New reel: with none, the studio asks for a brief, a page or footage first. */
function asChannel(t) {
  const config = require("../config");
  const noted = Object.getOwnPropertyDescriptor(config, "channelFile");
  Object.defineProperty(config, "channelFile", { value: { data: { channel: {} }, file: null, stamp: null }, configurable: true, writable: true });
  t.after(() => (noted ? Object.defineProperty(config, "channelFile", noted) : delete config.channelFile));
}

/** One request to the studio: { status, headers, body }. */
function call(studio, p, { method = "GET", headers = {}, token = "t0ken" } = {}) {
  return new Promise((resolve, reject) => {
    const req = http.request({ host: "127.0.0.1", port: studio.port(), path: p, method, headers: { host: `127.0.0.1:${studio.port()}`, ...(token ? { "x-studio-token": token } : {}), ...headers } }, (res) => {
      const chunks = [];
      res.on("data", (c) => chunks.push(c));
      res.on("end", () => resolve({ status: res.statusCode, headers: res.headers, body: Buffer.concat(chunks) }));
    });
    req.on("error", reject);
    req.end();
  });
}
const jsonOf = (r) => JSON.parse(r.body.toString("utf8"));

test("a missing voice sample leaves the studio serving later samples", async (t) => {
  const studio = await openStudio();
  t.after(() => studio.close());
  const sample = path.join(tmp("voice-sample"), "sample.wav");
  t.mock.method(require("../lib/voice"), "sample", async () => sample);
  const missing = await call(studio, "/api/voice/sample?name=test");
  assert.equal(missing.status, 404);

  const audio = Buffer.from("RIFF");
  fs.writeFileSync(sample, audio);
  const found = await call(studio, "/api/voice/sample?name=test");
  assert.equal(found.status, 200);
  assert.equal(found.headers["content-type"], "audio/wav");
  assert.equal(found.headers["cache-control"], "private, max-age=86400");
  assert.deepEqual(found.body, audio);
});

/** The first `n` events a stream sends (after `then()` runs, once it is open). */
function sse(studio, p, n, then = () => {}) {
  return new Promise((resolve, reject) => {
    const got = [];
    const req = http.get({ host: "127.0.0.1", port: studio.port(), path: p, headers: { host: `127.0.0.1:${studio.port()}`, "x-studio-token": "t0ken" } }, (res) => {
      assert.equal(res.headers["content-type"], "text/event-stream; charset=utf-8");
      let buf = "";
      let opened = false;
      res.on("data", (c) => {
        buf += c;
        if (!opened) { opened = true; then(); }
        for (const m of buf.matchAll(/^data: (.*)$/gm)) if (!got.includes(m[1])) got.push(m[1]);
        if (got.length >= n) { req.destroy(); resolve(got.map((x) => JSON.parse(x))); }
      });
    });
    req.on("error", (e) => { if (got.length < n) reject(e); });
    setTimeout(() => { req.destroy(); reject(new Error(`only ${got.length} of ${n} events`)); }, 10000).unref();
  });
}

test("events: a run's lines go to its run file and, from its job on, to the job's events.jsonl (with the lines before it), each file the step wrote named once", () => {
  const dir = tmp("job");
  const run = events.begin({ who: "cli" });
  events.start("research", { title: "How does it work?" });
  events.done("research");
  events.job(dir);
  fs.writeFileSync(path.join(dir, "brief.json"), "{}");
  events.start("capture");
  fs.mkdirSync(path.join(dir, "assets"));
  fs.writeFileSync(path.join(dir, "assets", "page1-card.jpg"), "x");
  fs.mkdirSync(path.join(dir, "agent-x"));
  fs.writeFileSync(path.join(dir, "agent-x", "ignored.png"), "x");
  events.done("capture");
  events.end({ made: ["r1"] });
  const job = readJsonl(path.join(dir, "events.jsonl"));
  assert.deepEqual(job.map((l) => `${l.step}:${l.kind}${l.path ? `:${l.path}` : ""}`), ["run:start", "research:start", "research:done", "research:file:brief.json", "capture:start", "capture:file:assets/page1-card.jpg", "capture:done", "run:done"]);
  assert.ok(job.every((l) => l.job === path.basename(dir)));
  assert.equal(readJsonl(path.join(events.RUN_DIR, `${run}.jsonl`)).length, job.length);
  const listed = runList().find((r) => r.run === run);
  assert.equal(listed.who, "cli");
  assert.deepEqual(listed.jobs, [path.basename(dir)]);
  assert.ok(listed.endedAt);
  assert.equal(listed.live, false);
});

test("events: a write that fails (a folder where a log should be, a job folder gone) never throws and never stops the next line", async () => {
  const dir = tmp("job");
  fs.mkdirSync(path.join(dir, "events.jsonl"));
  fs.rmSync(events.RUNS, { recursive: true, force: true });
  fs.mkdirSync(events.RUNS);
  try {
    assert.doesNotThrow(() => {
      events.begin({ who: "app" });
      events.job(dir);
      events.start("film");
      events.note("film", { judge: "first" });
      events.wait("post", { why: "outside the posting hours" });
      events.error("film", new Error("boom"));
      events.fail(new Error("again"));
      events.job(path.join(dir, "gone"));
      events.note("film", { x: 1 });
      events.end();
    });
    assert.equal(fs.existsSync(path.join(dir, "gone")), false, "a job folder that is gone is never made again");
  } finally {
    fs.rmSync(events.RUNS, { recursive: true, force: true });
  }
});

test("events: each story's job log starts with the run's own lines and its own session, never an earlier story's", () => {
  const [one, two] = [tmp("job"), tmp("job")];
  events.begin({ who: "cli" });
  events.start("preflight");
  events.done("preflight");
  for (const [dir, title] of [[one, "STORY ONE"], [two, "STORY TWO"]]) {
    events.job(null);
    events.start("director", { title });
    events.done("director");
    events.job(dir);
  }
  events.end();
  const log = readJsonl(path.join(two, "events.jsonl"));
  assert.deepEqual(log.map((l) => `${l.step}:${l.kind}${l.title ? `:${l.title}` : ""}`), ["run:start", "preflight:start", "preflight:done", "director:start:STORY TWO", "director:done", "run:done"]);
});

// (a reel's log over three runs: the owner's checkpoint, a plan limit's wait, a stop by the window, a run killed with no end, a resume)
const at = (min) => new Date(Date.UTC(2026, 10, 13, 9, 0) + min * 60000).toISOString();
const reelLog = () => [
  { t: at(0), step: "run", kind: "start" }, { t: at(0), step: "director", kind: "start" }, { t: at(0), step: "director", kind: "note", phase: "story" },
  { t: at(10), step: "C1", kind: "wait", checkpoint: "concepts" }, { t: at(40), step: "C1", kind: "note", checkpoint: "concepts", decided: "go", by: "owner" },
  { t: at(45), step: "director", kind: "note", phase: "voice" },
  { t: at(60), step: "director", kind: "wait", why: "waiting for the plan limit", until: at(90) }, { t: at(90), step: "director", kind: "wait", over: true },
  { t: at(100), step: "director", kind: "error", code: "ABORTED", message: "the 5-hour plan window is 95% used" }, { t: at(100), step: "run", kind: "done" },
  // (killed: no end; its time stops at its last line)
  { t: at(200), step: "run", kind: "start" }, { t: at(200), step: "director", kind: "start" }, { t: at(220), step: "director", kind: "note", phase: "voice" },
  { t: at(300), step: "run", kind: "start" }, { t: at(300), step: "director", kind: "start" }, { t: at(300), step: "director", kind: "note", phase: "film" }, { t: at(330), step: "director", kind: "done", ms: 1800000 }, { t: at(330), step: "run", kind: "done" },
];
const writeLog = (dir, lines) => { fs.mkdirSync(dir, { recursive: true }); fs.writeFileSync(path.join(dir, "events.jsonl"), lines.map((l) => `${JSON.stringify(l)}\n`).join("")); };

test("studio: a reel's work is its director's time over every run, less the waits for the owner and the plan, never one run's clock", () => {
  const dir = path.join(tmp("jobs"), "2026-11-13-reel-three-runs-111111");
  writeLog(dir, reelLog());
  const m = measure(dir);
  // (run one: 100 min less 30 at the checkpoint and 30 for the plan; run two: 20 to its last line; run three: 30)
  assert.equal(m.activeMs / 60000, 40 + 20 + 30);
  assert.deepEqual(Object.fromEntries(Object.entries(m.phases).map(([k, v]) => [k, v / 60000])), { story: 15, voice: 25 + 20, film: 30 });
  assert.deepEqual([m.open, m.waiting, m.now, m.usage], [false, false, "film", null]);
});

test("studio: a live reel's work counts to now while it works, and stands still while it waits for the owner", () => {
  const lines = reelLog().slice(0, 4);
  const now = Date.parse(at(25));
  const waiting = activeSpans(lines, { now, live: true });
  assert.deepEqual([waiting.open, waiting.waiting, waiting.spans.map(([a, b]) => (b - a) / 60000)], [false, true, [10]]);
  const working = activeSpans(reelLog().slice(0, 5), { now: Date.parse(at(50)), live: true });
  assert.deepEqual([working.open, working.waiting, working.spans.map(([a, b]) => (b - a) / 60000)], [true, false, [10, 10]]);
});

test("studio: the estimate is the middle and the range of the finished reels only, else the stated figure with its window share", () => {
  const jobs = tmp("jobs");
  const reel = (name, scale, end, window) => {
    const dir = path.join(jobs, name);
    writeLog(dir, reelLog().map((l) => ({ ...l, t: at(Date.parse(l.t) / 60000 * scale - Date.UTC(2026, 10, 13, 9, 0) / 60000 * scale) })));
    if (end) fs.writeFileSync(path.join(dir, end), "x");
    if (window) fs.writeFileSync(path.join(dir, "calls.json"), JSON.stringify({ calls: [], totals: { costUsd: 50 * scale }, window }));
  };
  const none = estimate(jobs);
  assert.deepEqual([none.n, none.from, none.window.lo, none.window.hi, none.minutes.lo, none.minutes.hi], [0, "stated", 2, 2.1, 540, 570]);
  reel("2026-11-01-reel-a-aaaaaa", 1, "reel.mp4", 1.5);
  reel("2026-11-02-reel-b-bbbbbb", 2, "reel.mp4", 2.5);
  reel("2026-11-03-reel-c-cccccc", 3, "reel.mp4", 2);
  // (stopped and failed reels pull no estimate down)
  reel("2026-11-04-reel-stopped-dddddd", 0.1, null, 0.1);
  const e = estimate(jobs);
  assert.deepEqual([e.n, e.from, e.minutes.mid, e.minutes.lo, e.minutes.hi], [3, "your reels", 180, 90, 270]);
  assert.deepEqual([e.window.mid, e.window.lo, e.window.hi, e.usd.mid], [2, 1.5, 2.5, 100]);
  assert.deepEqual([e.phases.story.mid, e.phases.film.hi], [30, 90]);
  const said = require("../lib/opus").planEstimate({ jobs }).text;
  assert.match(said, /^about 1\.5 to 4\.5 hours of work, about 1\.5 to 2\.5 five-hour plan windows \(account-wide\), about \$50 to \$150 at API prices \(the range of your last 3 finished reels\)$/);
});

test("studio: a run with no end goes on only while its process holds the factory lock, and the app's own start only until its process exits (Windows hands a pid on)", async (t) => {
  asChannel(t);
  // (a run killed hard: a start line and no end, its pid now another process's: this one's)
  const index = path.join(tmp("runs"), "runs.jsonl");
  fs.writeFileSync(index, `${JSON.stringify({ t: new Date().toISOString(), kind: "start", run: "killed", who: "app", pid: process.pid })}\n`);
  assert.equal(runList(index)[0].live, false);
  await withFactoryLock("cycle", async () => assert.equal(runList(index)[0].live, true, "a run under the lock"));
  let exited = null;
  const studio = await openStudio({ spawnRun: (onExit) => { exited = onExit; return process.pid; } });
  try {
    assert.equal((await post(studio, "/api/reel", { brief: "a launch film" })).body.started, true);
    assert.equal(jsonOf(await call(studio, "/api/state")).current.starting, true, "its process is alive");
    exited();
    const state = jsonOf(await call(studio, "/api/state"));
    assert.deepEqual([state.current, state.busy], [null, ""], "its pid says nothing once it exited");
  } finally {
    await studio.close();
  }
});

test("studio page: its key comes once in the address's #fragment, is kept in localStorage and leaves the address (a route beside it stays); an old key shows the gate", { skip: !hasChrome && "needs Google Chrome", timeout: 90000 }, async () => {
  const { jobs, name } = jobsWithDemo();
  const studio = await openStudio({ jobs });
  const browser = await require("puppeteer-core").launch({ executablePath: require("../lib/util/chrome").googleChrome(), headless: true, userDataDir: tmp("chrome"), args: ["--no-first-run", "--no-default-browser-check"] });
  try {
    const page = await browser.newPage();
    const base = `http://127.0.0.1:${studio.port()}/`;
    const status = () => page.$eval(".status-text", (s) => s.textContent);
    await page.goto(`${base}#/job/${name}/steps&token=t0ken`);
    await page.waitForSelector("#tab-steps");
    assert.deepEqual(await page.evaluate(() => [location.hash, localStorage.getItem("studio-token")]), [`#/job/${name}/steps`, "t0ken"]);
    // (a bookmark opens on "/": the key kept signs it in; with no channel.json, Home is the setup until Not now: it
    // starts on the choice of the agent's path or every question by hand)
    await page.goto(base);
    await page.waitForSelector(".paths");
    assert.equal(await page.evaluate(() => location.hash), "#/setup");
    assert.deepEqual(await page.$$eval(".paths h2", (hs) => hs.map((x) => x.textContent)), ["Let the agent set it up", "Answer every question myself"]);
    await page.evaluate(() => [...document.querySelectorAll("button")].find((b) => b.textContent === "Answer them myself").click());
    await page.waitForSelector(".setup .preview");
    // (the preview of the channel's name is folded, and asked for once it is opened)
    await page.click(".setup .preview > summary");
    await page.waitForFunction(() => /The factory calls it/.test(document.querySelector(".setup .preview")?.textContent || ""));
    const button = (text) => page.evaluate((t) => [...document.querySelectorAll("button")].find((b) => b.textContent === t).click(), text);
    await button("Next");
    await page.waitForFunction(() => [...(document.querySelector(".setup-body .eyebrow")?.children || [])].some((s) => /^2 of \d+$/.test(s.textContent)));
    await button("Not now");
    await page.waitForSelector(".now");
    assert.notEqual(await status(), "Not signed in");
    // (a key from an earlier session)
    await page.evaluate(() => localStorage.setItem("studio-token", "old"));
    await page.reload();
    await page.waitForSelector(".gate");
    assert.equal(await status(), "Not signed in");
  } finally {
    await browser.close();
    await studio.close();
  }
});

test("studio: every API call needs this session's token (401), another site's origin or another host name is refused (403)", async () => {
  const studio = await openStudio();
  try {
    assert.equal((await call(studio, "/api/state", { token: null })).status, 401);
    assert.equal((await call(studio, "/api/state", { token: "wrong" })).status, 401);
    assert.equal((await call(studio, "/api/state", { headers: { origin: "http://evil.example" } })).status, 403);
    assert.equal((await call(studio, "/api/state", { headers: { host: "evil.example:80" } })).status, 403, "a rebound DNS name");
    assert.equal((await call(studio, "/api/reel", { method: "POST", token: null, headers: { origin: `http://127.0.0.1:${studio.port()}` } })).status, 401);
    const ok = await call(studio, "/api/state", { headers: { origin: `http://localhost:${studio.port()}` } });
    assert.equal(ok.status, 200);
    assert.equal(jsonOf(ok).mode, "live");
    // (the page itself needs no token: it holds no data, and it forbids inline script)
    const page = await call(studio, "/", { token: null });
    assert.equal(page.status, 200);
    assert.match(page.headers["content-security-policy"], /script-src 'self'/);
  } finally {
    await studio.close();
  }
});

test("studio: an update on disk since it started refuses every call (503, how to restart) until it starts again; the login item's studio restarts itself, never while its own update installs", async () => {
  const pkg = path.join(tmp("studio-pkg"), "package.json");
  fs.writeFileSync(pkg, JSON.stringify({ version: "1.0.0" }));
  let restarts = 0;
  const own = await openStudio({ pkg, tickMs: 60000 });
  const background = await openStudio({ pkg, tickMs: 60000, restart: () => { restarts++; } });
  try {
    assert.equal((await call(own, "/api/state")).status, 200);
    background.tick();
    assert.equal(restarts, 0, "nothing new on disk");
    fs.writeFileSync(pkg, "");
    assert.equal((await call(own, "/api/state")).status, 200, "a package.json half-written is no update");
    // (Update in the studio: the new version lands while this process installs its packages)
    const updateLib = require("../lib/update");
    const real = updateLib.update;
    updateLib.update = async () => {
      fs.writeFileSync(pkg, JSON.stringify({ version: "1.1.0" }));
      background.tick();
      return { from: "1.0.0", to: "1.1.0", updated: true, installed: true, synced: "" };
    };
    try {
      const done = await call(background, "/api/update", { method: "POST" });
      assert.deepEqual([done.status, jsonOf(done).restart], [200, "the studio starts again on it by itself in about 30 seconds: reload this page then"]);
    } finally {
      updateLib.update = real;
    }
    assert.equal(restarts, 0, "never while its own update installs");
    const r = await call(own, "/api/state");
    assert.deepEqual([r.status, jsonOf(r).error], [503, "the factory was updated to v1.1.0: close the studio (Ctrl+C in its terminal) and run npm start again"]);
    assert.match(jsonOf(await call(background, "/api/reel", { method: "POST" })).error, /^the factory was updated to v1\.1\.0: the studio starts again on it by itself/);
    assert.equal(background.spawned.length, 0, "no reel started on the old code");
    background.tick();
    assert.equal(restarts, 1, "the login item's studio exits, to start again on the new code");
  } finally {
    await own.close();
    await background.close();
  }
});

test("studio: a config.js with its channel section deleted still answers Home (200, blocked names config.js), and the icon stays the product's", async () => {
  const config = require("../config");
  const channel = config.channel;
  const studio = await openStudio();
  try {
    config.channel = undefined;
    const r = await call(studio, "/api/state");
    assert.equal(r.status, 200);
    assert.equal(jsonOf(r).blocked[0].name, "config.js");
    assert.deepEqual(jsonOf(r).steps, [], "a list of steps, which the page draws (none)");
    config.channel = { ...channel, brand: { ...channel.brand, palette: [{ hex: "red;}</svg><script>", role: "accent" }] } };
    const icon = (await call(studio, "/icon.svg", { token: null })).body.toString("utf8");
    assert.ok(icon.includes("#6D28D9") && !icon.includes("<script>"), "the product's mark, never the channel's value");
  } finally {
    config.channel = channel;
    await studio.close();
  }
});

test("studio: the page wears the channel's name (config.js), never its accent, in its own UI type; a reel says whether its folder and cover are kept; only holds wait", async () => {
  const config = require("../config");
  const queue = require("../lib/queue");
  const { jobs, name, dir } = jobsWithDemo();
  queue.add({ key: "test:kept:reel", id: "kept", title: "Kept", format: "reel", status: "rejected", heldBy: "send-judge", reason: "7/10", dir });
  queue.add({ key: "test:gone:reel", id: "gone", format: "reel", status: "rejected", reason: "below the floor", dir: path.join(jobs, "2026-10-01-reel-gone-000000") });
  const studio = await openStudio({ jobs });
  try {
    const state = jsonOf(await call(studio, "/api/state"));
    assert.deepEqual(state.brand, { name: config.channel.name });
    const kept = state.reels.find((r) => r.id === "kept");
    const gone = state.reels.find((r) => r.id === "gone");
    assert.deepEqual([kept.job, kept.kept, kept.cover, gone.kept, gone.cover], [name, true, true, false, false]);
    assert.deepEqual(state.waiting.map((w) => w.id), ["kept"], "a plain rejection waits for nothing");
    const page = await call(studio, "/", { token: null });
    assert.match(page.headers["content-security-policy"], /font-src 'self'/);
    for (const p of ["/fonts/inter.woff2", "/fonts/geist-mono.woff2", "/tokens.css"]) {
      const file = await call(studio, p, { token: null });
      assert.deepEqual([file.status, file.headers["content-type"]], [200, p.endsWith(".css") ? "text/css; charset=utf-8" : "font/woff2"]);
    }
    assert.ok(!(await call(studio, "/icon.svg", { token: null })).body.toString().includes(config.channel.brand.palette[0].hex), "the icon is the product's");
    // (no web manifest: the studio is a page in the browser, never an installed app)
    assert.doesNotMatch(page.headers["content-security-policy"], /manifest-src/);
    assert.equal((await call(studio, "/manifest.webmanifest", { token: null })).status, 404);
  } finally {
    await studio.close();
  }
});

test("studio: the purple mesh's module and its vendored Paper Shaders are served as scripts, and the page's policy allows exactly the library's own style block", async () => {
  const studio = await openStudio();
  try {
    for (const p of ["/mesh.js", "/vendor/paper-shaders/shader-mount.js", "/vendor/paper-shaders/shaders/mesh-gradient.js", "/vendor/paper-shaders/get-shader-color-from-string.js"]) {
      const file = await call(studio, p, { token: null });
      assert.deepEqual([file.status, file.headers["content-type"]], [200, "text/javascript; charset=utf-8"], p);
    }
    assert.equal((await call(studio, "/vendor/paper-shaders/LICENSE", { token: null })).status, 404, "only the listed files");
    const css = /const defaultStyle = `([^`]*)`/.exec((await call(studio, "/vendor/paper-shaders/shader-mount.js", { token: null })).body.toString("utf8"))[1];
    const hash = require("node:crypto").createHash("sha256").update(css).digest("base64");
    assert.ok((await call(studio, "/", { token: null })).headers["content-security-policy"].includes(`style-src 'self' 'sha256-${hash}';`));
  } finally {
    await studio.close();
  }
});

test("control: the app's key is kept across starts (a bookmarked studio stays signed in), and a file that holds no key gets a new one", () => {
  const file = path.join(tmp("studio-key-"), "state", "studio-key");
  const key = control.studioKey(file);
  assert.equal(control.studioKey(file), key);
  fs.writeFileSync(file, "not a key");
  const fresh = control.studioKey(file);
  assert.notEqual(fresh, key);
  const rotated = control.newStudioKey(file);
  assert.ok(rotated !== fresh && control.studioKey(file) === rotated, "a new key on demand, kept from then on");
});

test("studio: a new key shuts out every old tab and media address at once; a media address is good for its hours only", async () => {
  const { jobs, name } = jobsWithDemo();
  let key = "first-key";
  const studio = await openStudio({ jobs, token: () => key });
  const old = await openStudio({ jobs, mediaTtlMs: -1 });
  try {
    const media = jsonOf(await call(studio, `/api/sign?job=${name}&path=reel.mp4`, { token: "first-key" })).url;
    assert.match(media, /&exp=\d+&sig=/);
    assert.equal((await call(studio, media, { token: null })).status, 200);
    assert.equal((await call(studio, media.replace(/exp=\d+/, `exp=${Date.now() + 9e9}`), { token: null })).status, 403, "its time is under the signature");
    key = "second-key";
    assert.equal((await call(studio, "/api/state", { token: "first-key" })).status, 401, "the old key is refused at once");
    assert.equal((await call(studio, "/api/state", { token: "second-key" })).status, 200);
    assert.equal((await call(studio, media, { token: null })).status, 403, "and every address it signed");
    assert.equal(studio.token, "second-key");
    const stale = jsonOf(await call(old, `/api/sign?job=${name}&path=reel.mp4`)).url;
    const r = await call(old, stale, { token: null });
    assert.deepEqual([r.status, jsonOf(r).error], [403, "an old address: reload the page"]);
  } finally {
    await studio.close();
    await old.close();
  }
});

test("studio start: another program on the first port moves it to the next free one, where a second start finds it open", { timeout: 60000 }, async (t) => {
  const { PORTS, running } = require("../lib/studio/server");
  const { spawn } = require("node:child_process");
  // (the first port held by a program that answers 200 to anything)
  const heard = [];
  const foreign = http.createServer((req, res) => { heard.push(`${req.url} ${req.headers["x-studio-token"] || ""}`); res.end("ok"); });
  const ours = await new Promise((resolve) => foreign.once("error", () => resolve(false)).listen(PORTS[0], "127.0.0.1", () => resolve(true)));
  if (!ours) return t.skip(`port ${PORTS[0]} is held by another program on this machine (its own studio?): the test needs it free`);
  const child = spawn(process.execPath, ["--require", path.join(__dirname, "_env.js"), path.join(__dirname, "..", "run.js"), "--studio", "--background"], { stdio: ["ignore", "pipe", "pipe"] });
  try {
    const out = await new Promise((resolve) => {
      let text = "";
      child.stdout.on("data", (c) => { text += c; if (/127\.0\.0\.1:\d+\//.test(text)) resolve(text); });
      child.on("exit", () => resolve(text));
    });
    // (the login item's output is its log, state/logs/studio.log: never the key, which is in the child's own state)
    assert.doesNotMatch(out, /token/, out);
    const [, port] = /127\.0\.0\.1:(\d+)\//.exec(out) || [];
    const { TMP_ROOT } = require("./_env");
    const keys = fs.readdirSync(TMP_ROOT).map((d) => path.join(TMP_ROOT, d, "factory-state", "studio-key")).filter((f) => fs.existsSync(f)).map((f) => fs.readFileSync(f, "utf8").trim());
    let token = null;
    for (const k of keys) if (await running(k)) token = k;
    assert.ok(Number(port) > PORTS[0] && PORTS.includes(Number(port)), `it moved past the held port: ${out}`);
    assert.equal(await running(token), Number(port), "a second start finds it by its key");
    assert.equal(await running("not-its-key"), null, "and never takes another program, or another key's studio, for it");
    assert.ok(heard.length && !heard.some((h) => h.includes(token)), "the program on the held port was asked, and never sent the key");
  } finally {
    child.kill();
    foreign.close();
  }
});

test("studio: files come only from inside a job folder, of a listed type: no traversal, dot file, .env, link out or HTML", async () => {
  const { jobs, name, dir } = jobsWithDemo();
  fs.writeFileSync(path.join(dir, ".env"), "KEY=secret");
  fs.writeFileSync(path.join(dir, "page.html"), "<script>steal()</script>");
  fs.writeFileSync(path.join(jobs, "outside.json"), "{}");
  const studio = await openStudio({ jobs });
  const file = (job, p) => call(studio, `/api/file?job=${encodeURIComponent(job)}&path=${encodeURIComponent(p)}`);
  try {
    assert.equal((await file(name, "music.json")).status, 200);
    for (const p of ["../outside.json", "..\\outside.json", "assets/../../outside.json", ".env", "page.html", path.join(jobs, "outside.json"), "films/../.env", "", "music.json\0"]) assert.equal((await file(name, p)).status, 404, p);
    for (const job of ["..", ".", "../..", "nope", `${name}/..`]) assert.equal((await file(job, "music.json")).status, 404, job);
    // a link (a junction on Windows) from inside the job to outside it is never followed out
    const outside = tmp("outside");
    fs.writeFileSync(path.join(outside, "secret.json"), "{}");
    fs.symlinkSync(outside, path.join(dir, "linked"), "junction");
    assert.equal((await file(name, "linked/secret.json")).status, 404);
    // the factory's own .env and state files are never reachable
    assert.equal((await file(name, "../../../.env")).status, 404);
    assert.equal((await call(studio, "/.env")).status, 404);
    // a media address works only with the signature the API made for that very file
    const media = jsonOf(await call(studio, `/api/sign?job=${name}&path=reel.mp4`)).url;
    assert.equal((await call(studio, media, { token: null })).status, 200);
    assert.equal((await call(studio, media.replace("reel.mp4", "music.json"), { token: null })).status, 403);
    assert.equal((await call(studio, media.replace(/&sig=.*/, ""), { token: null })).status, 401);
    assert.equal((await call(studio, `/api/sign?job=${name}&path=.env`)).status, 404);
  } finally {
    await studio.close();
  }
});

test("studio: a video plays by byte ranges (206, its range, 416 past the end)", async () => {
  const { jobs, name, dir } = jobsWithDemo();
  const size = fs.statSync(path.join(dir, "reel.mp4")).size;
  const studio = await openStudio({ jobs });
  const get = (range) => call(studio, `/api/file?job=${name}&path=reel.mp4`, { headers: range ? { range } : {} });
  try {
    const whole = await get();
    assert.equal(whole.status, 200);
    assert.equal(whole.headers["accept-ranges"], "bytes");
    assert.equal(whole.headers["content-type"], "video/mp4");
    assert.equal(whole.body.length, size);
    const part = await get("bytes=10-109");
    assert.equal(part.status, 206);
    assert.equal(part.headers["content-range"], `bytes 10-109/${size}`);
    assert.deepEqual(part.body, whole.body.subarray(10, 110));
    const last = await get("bytes=-16");
    assert.deepEqual(last.body, whole.body.subarray(size - 16));
    assert.equal((await get(`bytes=${size + 5}-`)).status, 416);
  } finally {
    await studio.close();
  }
});

test("studio: a file is let go when its viewer goes (the mix can replace it), and one that cannot be opened is an answer, never the studio's crash", async () => {
  const { jobs, name, dir } = jobsWithDemo();
  const film = path.join(dir, "reel.mp4");
  fs.writeFileSync(film, Buffer.alloc(16 * 1024 * 1024, 1));
  const studio = await openStudio({ jobs });
  try {
    // (a <video> seeking drops its request after the first bytes)
    await new Promise((resolve, reject) => {
      const req = http.get({ host: "127.0.0.1", port: studio.port(), path: `/api/file?job=${name}&path=reel.mp4`, headers: { host: `127.0.0.1:${studio.port()}`, "x-studio-token": "t0ken", range: "bytes=0-" } }, (res) => res.once("data", () => { req.destroy(); resolve(); }));
      req.on("error", reject);
    });
    fs.writeFileSync(`${film}.new`, "x");
    let replaced = false;
    for (let i = 0; i < 40 && !replaced; i++) {
      try { fs.renameSync(`${film}.new`, film); replaced = true; } catch { await new Promise((r) => setTimeout(r, 50)); }
    }
    assert.ok(replaced, "renamed over");
    const open = fs.openSync;
    fs.openSync = (f, ...rest) => { if (path.basename(String(f)) === "reel.mp4") throw Object.assign(new Error("EBUSY: resource busy or locked"), { code: "EBUSY" }); return open(f, ...rest); };
    try {
      assert.equal((await call(studio, `/api/file?job=${name}&path=reel.mp4`)).status, 500);
    } finally {
      fs.openSync = open;
    }
    assert.equal((await call(studio, `/api/file?job=${name}&path=reel.mp4`)).status, 200, "still up");
  } finally {
    await studio.close();
  }
});

test("studio: a short name (8.3) of a dot folder is judged as the name it stands for", { skip: process.platform !== "win32" }, async (t) => {
  const { jobs, name, dir } = jobsWithDemo();
  fs.mkdirSync(path.join(dir, ".claude"));
  fs.writeFileSync(path.join(dir, ".claude", "settings.json"), "{}");
  const short = path.basename(require("node:child_process").execSync(`for %I in ("${path.join(dir, ".claude")}") do @echo %~sI`, { shell: "cmd.exe", encoding: "utf8" }).trim());
  if (short === ".claude") return t.skip("this disk makes no short names");
  const studio = await openStudio({ jobs });
  try {
    const p = encodeURIComponent(`${short}/settings.json`);
    assert.equal((await call(studio, `/api/file?job=${name}&path=${p}`)).status, 404);
    assert.equal((await call(studio, `/api/sign?job=${name}&path=${p}`)).status, 404);
  } finally {
    await studio.close();
  }
});

test("studio: a job's log streams as Server-Sent Events, every line it has and then each line appended", async () => {
  const { jobs, name, dir } = jobsWithDemo();
  const n = readJsonl(path.join(dir, "events.jsonl")).length;
  const studio = await openStudio({ jobs });
  try {
    const got = await sse(studio, `/api/events?job=${name}`, n + 1, () => setTimeout(() => fs.appendFileSync(path.join(dir, "events.jsonl"), `${JSON.stringify({ t: new Date().toISOString(), step: "post", kind: "note", said: "appended" })}\n`), 200));
    assert.equal(got[0].step, "run");
    assert.equal(got.at(-1).said, "appended");
    assert.equal((await call(studio, "/api/events?job=nope")).status, 404);
    assert.equal((await call(studio, "/api/events?run=../x")).status, 404);
    assert.equal((await call(studio, "/api/events?run=no-such-run")).status, 404, "a run with no file is none");
  } finally {
    await studio.close();
  }
});

test("studio: a job made before the event log reads as its files and its concept stills, the director's", async () => {
  const jobs = tmp("jobs");
  const dir = path.join(jobs, "2026-10-10-reel-old-111111");
  fs.mkdirSync(path.join(dir, "agent-x", "out", "concept"), { recursive: true });
  for (const f of ["treatment.json", "voice.json", "reel.mp4"]) fs.writeFileSync(path.join(dir, f), "{}");
  fs.writeFileSync(path.join(dir, "agent-x", "out", "concept", "f_0001.00.png"), "x");
  const studio = await openStudio({ jobs });
  try {
    const got = await sse(studio, `/api/events?job=${path.basename(dir)}`, 4);
    assert.deepEqual(got.map((l) => `${l.step}:${l.kind}:${l.path || l.stills}`), ["director:file:reel.mp4", "director:file:treatment.json", "director:file:voice.json", "director:note:agent-x/out/concept/f_0001.00.png"]);
  } finally {
    await studio.close();
  }
});

test("studio --demo: a recorded job's lines are replayed into the demo run, with its files; it starts and stops nothing", async () => {
  const lines = readJsonl(path.join(DEMO, "events.jsonl"));
  const studio = await openStudio({ demo: DEMO, replayGapMs: 5, waitHoldMs: 0 });
  try {
    const got = await sse(studio, "/api/events?run=demo", lines.length);
    assert.deepEqual(got.map((l) => [l.step, l.kind]), lines.map((l) => [l.step, l.kind]));
    assert.ok(got.some((l) => l.step === "director" && l.judge === "first" && l.film === "films/first.mp4"));
    assert.ok(got.every((l) => l.step === "run" || events.STEPS.some((s) => s.id === l.step)), "every line on one of today's steps");
    // (its times are the recorded ones moved to end now: each step shows the time it really took, in seconds, not the replay's)
    const span = (ls) => Date.parse(ls.at(-1).t) - Date.parse(ls[0].t);
    assert.equal(span(got), span(lines));
    assert.ok(Math.abs(Date.parse(got.at(-1).t) - Date.now()) < 60000, "the run ends now");
    const state = jsonOf(await call(studio, "/api/state"));
    assert.equal(state.mode, "demo");
    assert.deepEqual(state.current.jobs, ["demo-reel"]);
    assert.ok(state.campaign.forms.some((f) => f.name === "product"), "its New reel opens with the forms, so it can be filmed");
    assert.equal(state.steps.length, events.STEPS.length);
    assert.equal((await call(studio, "/api/file?job=demo-reel&path=films/first.mp4")).status, 200);
    assert.equal((await call(studio, "/api/file?job=other&path=music.json")).status, 404, "only the demo's job is served");
    assert.equal((await call(studio, "/api/reel", { method: "POST" })).status, 409);
    assert.equal((await call(studio, "/api/stop", { method: "POST" })).status, 409);
    assert.equal(studio.spawned.length, 0);
  } finally {
    await studio.close();
  }
});

test("studio --demo: after a short rest on the finished run the replay starts again, so a page opened at any moment meets a run going on", async () => {
  const lines = readJsonl(path.join(DEMO, "events.jsonl"));
  const studio = await openStudio({ demo: DEMO, replayGapMs: 1, waitHoldMs: 0, replayRestMs: 400 });
  const live = async () => jsonOf(await call(studio, "/api/state")).current.live;
  const until = async (want) => { for (let k = 0; k < 500; k++) { if ((await live()) === want) return; await new Promise((r) => setTimeout(r, 5)); } assert.fail(`never live: ${want}`); };
  try {
    const first = await sse(studio, "/api/events?run=demo", lines.length);
    await until(false);
    await until(true);
    const again = await sse(studio, "/api/events?run=demo", lines.length);
    assert.deepEqual(again.map((l) => [l.step, l.kind]), lines.map((l) => [l.step, l.kind]), "the whole run again, from its start");
    assert.ok(Date.parse(again[0].t) > Date.parse(first[0].t), "at the new replay's times");
  } finally {
    await studio.close();
  }
});

test("a make never films this copy's own live studio (it proves the kept key); a demo, with its own key, it may", async () => {
  const { isLiveStudio } = require("../lib/studio/server");
  const make = require("../lib/make");
  const keyFile = path.join(tmp("key"), "studio-key");
  fs.writeFileSync(keyFile, "t0ken");
  const live = await openStudio();
  const demo = await openStudio({ demo: DEMO, token: "an0ther-key", replayGapMs: 5, waitHoldMs: 0 });
  try {
    assert.equal(await isLiveStudio(`http://127.0.0.1:${live.port()}/`, { keyFile }), true);
    assert.equal(await isLiveStudio(`http://localhost:${live.port()}/#/`, { keyFile }), true);
    assert.equal(await isLiveStudio(`http://127.0.0.1:${demo.port()}/`, { keyFile }), false, "a demo has a key of its own");
    assert.equal(await isLiveStudio("https://acme.example/app", { keyFile }), false);
    const deps = { fetchFn: async () => ({ status: 200 }), preflight: async () => [], hearing: async () => [], prune: async () => {}, engine: () => "", liveStudio: (a) => isLiveStudio(a, { keyFile }) };
    assert.match((await make.problemsOf({ channel: null }, { check: true, app: `http://127.0.0.1:${live.port()}/` }, deps)).join("\n"), /this factory's own studio, which runs this make: film a sandbox of it/);
    assert.doesNotMatch((await make.problemsOf({ channel: null }, { check: true, app: `http://127.0.0.1:${demo.port()}/` }, deps)).join("\n"), /own studio/);
  } finally {
    await live.close();
    await demo.close();
  }
});

test("studio: New reel starts a run at once when the factory is free, is queued while another run holds the factory lock, and starts when it is released", async (t) => {
  asChannel(t);
  const studio = await openStudio({ jobs: tmp("jobs"), tickMs: 60000 });
  try {
    await withFactoryLock("sync-library", async () => {
      const r = await post(studio, "/api/reel", { brief: "a launch film" });
      assert.equal(r.status, 202);
      assert.deepEqual(r.body, { queued: true, why: "the factory is busy (sync-library)" });
      assert.ok(jsonOf(await call(studio, "/api/state")).queued, "shown queued");
      studio.tick();
      assert.equal(studio.spawned.length, 0, "never while the lock is held");
    });
    studio.tick();
    assert.equal(studio.spawned.length, 1, "started once the lock is free");
    assert.equal(control.queued(), null);
    // (the run it started is gone at once here, pid 999999: the next New reel starts another)
    const again = await post(studio, "/api/reel", { brief: "another film" });
    assert.equal(again.body.started, true);
    assert.equal(studio.spawned.length, 2);
    assert.equal((await call(studio, "/api/stop", { method: "POST" })).status, 409, "no run to stop");
  } finally {
    control.unqueue();
    await studio.close();
  }
});

test("studio: one New reel waits in the queue at a time: another while one is queued is refused", async (t) => {
  asChannel(t);
  const studio = await openStudio({ jobs: tmp("jobs"), tickMs: 60000 });
  try {
    await withFactoryLock("sync-library", async () => {
      assert.equal((await post(studio, "/api/reel", { brief: "a launch film" })).status, 202);
      const again = await post(studio, "/api/reel", { brief: "another film" });
      assert.deepEqual([again.status, /already queued/.test(again.body.error)], [409, true]);
    });
    studio.tick();
    assert.equal(studio.spawned.length, 1, "the queued reel starts once the factory is free");
  } finally {
    control.unqueue();
    await studio.close();
  }
});

test("studio: Stop asks the run going on to stop (a file naming its pid, read at its next step)", async () => {
  const studio = await openStudio({ jobs: tmp("jobs") });
  const had = fs.existsSync(events.RUNS) ? fs.readFileSync(events.RUNS) : null;
  fs.rmSync(control.STOP, { force: true });
  try {
    fs.writeFileSync(events.RUNS, `${JSON.stringify({ t: new Date().toISOString(), kind: "start", run: "run-app", who: "app", pid: process.pid })}
`);
    await withFactoryLock("cycle", async () => {
      const cur = jsonOf(await call(studio, "/api/state")).current;
      assert.deepEqual([cur.run, cur.who, cur.live], ["run-app", "app", true]);
      const r = await call(studio, "/api/stop", { method: "POST" });
      assert.deepEqual([r.status, jsonOf(r).stopping], [200, process.pid]);
      assert.equal(JSON.parse(fs.readFileSync(control.STOP, "utf8")).pid, process.pid);
    });
  } finally {
    await studio.close();
    fs.rmSync(control.STOP, { force: true });
    if (had) fs.writeFileSync(events.RUNS, had); else fs.rmSync(events.RUNS, { force: true });
  }
});

test("studio: the Channel page reads the channel and its sources, saves to channel.json what the doctor passes, and refuses the rest", async () => {
  const config = require("../config");
  const kept = { channel: structuredClone(config.channel), topics: structuredClone(config.topics) };
  const noted = Object.getOwnPropertyDescriptor(config, "channelFile");
  const file = path.join(tmp("chan"), "channel.json");
  process.env.FACTORY_CHANNEL_FILE = file;
  const studio = await openStudio();
  try {
    const got = jsonOf(await call(studio, "/api/channel"));
    assert.equal(got.channel.name, config.channel.name);
    assert.deepEqual(Object.keys(got.topics), ["subreddits", "feeds"]);
    assert.ok(got.forms.includes("explainer"));
    const bad = await post(studio, "/api/channel", { channel: { ...got.channel, brand: { ...got.channel.brand, palette: [{ hex: "red", role: "accent" }] } }, topics: got.topics });
    assert.equal(bad.status, 400);
    assert.deepEqual(bad.body.problems.map((p) => p.path), ["channel.brand"]);
    assert.equal(fs.existsSync(file), false, "nothing written");
    const ok = await post(studio, "/api/channel", { channel: { ...got.channel, name: "Rouge" }, topics: { ...got.topics, budgets: 1 } });
    assert.equal(ok.status, 200);
    assert.deepEqual(JSON.parse(fs.readFileSync(file, "utf8")), { version: require("../lib/channelFile").VERSION, channel: { name: "Rouge" } }, "only what differs, and only the sources of topics");
    assert.equal(jsonOf(await call(studio, "/api/state")).brand.name, "Rouge");
    // the body is never trusted: each part an object, no key config.js does not know, none that reaches a prototype
    assert.equal((await post(studio, "/api/channel", { channel: got.channel, topics: null })).status, 400);
    const unknown = await post(studio, "/api/channel", { channel: { ...got.channel, anything: "x", toString: 1 }, topics: got.topics });
    assert.deepEqual([unknown.status, unknown.body.problems.map((p) => p.path).sort()], [400, ["channel.anything", "channel.toString"]]);
    const proto = await post(studio, "/api/channel", JSON.parse('{"channel":{"__proto__":{"polluted":1},"constructor":{"a":1}},"topics":{}}'));
    assert.equal(proto.status, 200);
    assert.deepEqual([config.channel.polluted, ({}).polluted, Object.hasOwn(config.channel, "constructor")], [undefined, undefined, false]);
    assert.deepEqual([proto.body.saved, fs.existsSync(file)], [false, false], "config.js's own channel again: no channel.json, and none said");
    // the persona: saved field by field, read back whole, and one the doctor fails is refused
    const persona = { ...got.channel.persona, enemy: "Hook lists copied without the why.", stances: ["Show the mechanism first."] };
    const mine = await post(studio, "/api/channel", { channel: { ...got.channel, persona }, topics: got.topics });
    assert.equal(mine.status, 200);
    assert.deepEqual(JSON.parse(fs.readFileSync(file, "utf8")), { version: require("../lib/channelFile").VERSION, channel: { persona: { enemy: persona.enemy, stances: persona.stances } } }, "only the persona's fields that differ");
    assert.deepEqual(jsonOf(await call(studio, "/api/channel")).channel.persona, persona);
    const wrong = await post(studio, "/api/channel", { channel: { ...got.channel, persona: { ...persona, mascot: "a fox" } }, topics: got.topics });
    assert.deepEqual([wrong.status, wrong.body.problems.map((p) => p.path)], [400, ["channel.persona"]]);
    assert.deepEqual(JSON.parse(fs.readFileSync(file, "utf8")).channel.persona.stances, persona.stances, "nothing written");
  } finally {
    await studio.close();
    process.env.FACTORY_CHANNEL_FILE = "none";
    Object.assign(config, kept);
    // (a save notes the file it wrote on config: the tests after this one read config.js's own channel)
    if (noted) Object.defineProperty(config, "channelFile", noted); else delete config.channelFile;
  }
});

test("studio: the Machine page gets the doctor's checks, behind the session's token", async () => {
  const studio = await openStudio({ doctor: async () => [{ level: "PASS", name: "Node.js", detail: "24" }, { level: "FAIL", name: "bun", detail: "not found", fix: "install bun" }] });
  try {
    assert.equal((await call(studio, "/api/doctor", { token: null })).status, 401);
    const got = jsonOf(await call(studio, "/api/doctor"));
    assert.deepEqual(got.results.map((r) => `${r.level} ${r.name}`), ["PASS Node.js", "FAIL bun"]);
    assert.ok(Date.parse(got.at));
  } finally {
    await studio.close();
  }
});

test("studio: the doctor runs in a child process, so its minute of probes never freezes the studio; a child that fails is an error", async () => {
  const { doctorInChild } = require("../lib/studio/server");
  const slow = doctorInChild("setTimeout(() => process.send([{ level: 'PASS', name: 'Node.js', detail: '24' }], () => process.exit(0)), 300)");
  let ticked = false;
  setImmediate(() => { ticked = true; });
  assert.deepEqual(await slow, [{ level: "PASS", name: "Node.js", detail: "24" }]);
  assert.ok(ticked, "this process went on while the child ran");
  await assert.rejects(doctorInChild("console.error('no config'); process.exit(1)"), /exit 1\): no config/);
});

test("studio: New reel's Made without answers at once; the local hearing loads in a child, is kept ten minutes and is stopped with the studio", async () => {
  let asked = 0, signal = null, done = null;
  const studio = await openStudio({ hearing: (s) => { asked++; signal = s; return new Promise((r) => { done = r; }); } });
  try {
    const t = Date.now();
    const first = jsonOf(await call(studio, "/api/tiers"));
    assert.ok(Date.now() - t < 2000, "answered while the models still load");
    assert.equal(first.pending, true);
    assert.ok(first.tiers.every((x) => !/Demucs/.test(x.what)), "the voice and the words, no hearing line yet");
    assert.equal(jsonOf(await call(studio, "/api/tiers")).pending, true);
    done(["local hearing: Demucs: Python is not installed; without it sounds are heard in the whole mix"]);
    await new Promise((r) => setImmediate(r));
    const later = jsonOf(await call(studio, "/api/tiers"));
    assert.equal(later.pending, false);
    assert.ok(later.tiers.some((x) => /^Demucs: Python is not installed/.test(x.what)), "its line comes in as the voice's and the words' do");
    assert.equal(asked, 1, "one check, kept");
  } finally {
    await studio.close();
  }
  assert.ok(signal.aborted, "the studio's end stops a check still running");
  // (the check's child: an array back, a stopped one an error, this process free meanwhile)
  const { hearingInChild } = require("../lib/studio/server");
  const stop = new AbortController();
  const slow = hearingInChild(stop.signal, "setInterval(() => {}, 1000)");
  let ticked = false;
  setImmediate(() => { ticked = true; });
  setTimeout(() => stop.abort(), 300);
  await assert.rejects(slow);
  assert.ok(ticked, "this process went on while the child ran");
  assert.deepEqual(await hearingInChild(undefined, "process.send(['local hearing: x'], () => process.exit(0))"), ["local hearing: x"]);
});

test("studio: Install runs the command that fixes a doctor's line, one at a time and never beside a run, its output read as it comes", async () => {
  const lines = [{ level: "FAIL", name: "bun", detail: "not found", fix: "install bun" }, { level: "FAIL", name: "Google Chrome", detail: "not found" }, { level: "PASS", name: "Node.js", detail: "24" }];
  const fixFor = (r) => (r?.name === "bun" && r.level !== "PASS" ? { label: "Install bun", cmd: "winget install bun" } : r?.name === "Google Chrome" ? { how: "Install Google Chrome: https://www.google.com/chrome/" } : null);
  let finish;
  const ran = [];
  const runFix = (cmd, { onOut }) => { ran.push(cmd); onOut("Downloading bun"); return new Promise((r) => { finish = r; }); };
  const studio = await openStudio({ doctor: async () => lines, fixFor, runFix });
  try {
    assert.equal((await post(studio, "/api/install", { name: "bun" })).status, 400, "nothing checked yet: Check again first");
    const got = jsonOf(await call(studio, "/api/doctor"));
    assert.deepEqual(got.results.map((r) => [r.name, r.tool || false, r.install || null]), [["bun", true, { label: "Install bun", cmd: "winget install bun" }], ["Google Chrome", true, { how: "Install Google Chrome: https://www.google.com/chrome/" }], ["Node.js", true, null]]);
    assert.equal((await post(studio, "/api/install", { name: "Google Chrome" })).status, 400, "a page to follow, nothing to run");
    assert.equal((await post(studio, "/api/install", { name: "rm -rf /" })).status, 400, "only a line the doctor gave");
    const started = await post(studio, "/api/install", { name: "bun" });
    assert.deepEqual([started.status, ran], [202, ["winget install bun"]]);
    assert.deepEqual((({ name, done, out }) => ({ name, done, out }))(jsonOf(await call(studio, "/api/install")).installing), { name: "bun", done: false, out: "Downloading bun" });
    assert.match((await post(studio, "/api/install", { name: "bun" })).body.error, /Install bun is running/, "one at a time");
    assert.match(jsonOf(await call(studio, "/api/state")).busy, /Install bun is running/, "the studio is busy: a reel waits for it");
    finish({ ok: false, out: "Downloading bun\nNo package found" });
    await new Promise((r) => setImmediate(r));
    assert.deepEqual((({ done, ok, out }) => ({ done, ok, out }))(jsonOf(await call(studio, "/api/install")).installing), { done: true, ok: false, out: "Downloading bun\nNo package found" });
  } finally {
    await studio.close();
  }
  const demo = await openStudio({ demo: path.join(__dirname, "..", "fixtures", "studio-demo", "demo-reel"), doctor: async () => lines, fixFor, runFix });
  try {
    await call(demo, "/api/doctor");
    assert.equal((await post(demo, "/api/install", { name: "bun" })).status, 409, "the demo installs nothing");
  } finally {
    await demo.close();
  }
});

test("studio: the Library page lists the shelf with its sheets, the music and the sound effects, each sound by a signed address of the library's own", async () => {
  const studio = await openStudio();
  try {
    assert.equal((await call(studio, "/api/library", { token: null })).status, 401);
    const got = jsonOf(await call(studio, "/api/library"));
    const catalog = JSON.parse(fs.readFileSync(path.join(__dirname, "..", "library", "music", "catalog.json"), "utf8"));
    assert.equal(got.music.length, Object.keys(catalog.tracks).length);
    assert.ok(got.shelf.length > 0 && got.shelf.every((f) => f.title && f.group));
    // (a bought copy has no film's frames: each film then gives its original's address)
    const pictured = got.shelf.find((f) => f.sheet);
    if (pictured) assert.equal((await call(studio, pictured.sheet, { token: null })).status, 200);
    else assert.ok(got.shelf.every((f) => /^https:\/\//.test(f.url)), "no sheet: the original's address");
    // (a sound is playable once the store has downloaded it: a fresh clone may have none yet)
    const sound = [...got.music, ...got.sfx].find((x) => x.play);
    if (sound) {
      const res = await call(studio, sound.play, { token: null });
      assert.deepEqual([res.status, res.headers["content-type"].startsWith("audio/")], [200, true]);
      assert.equal((await call(studio, sound.play.replace(/sig=[\w-]+/, "sig=forged"), { token: null })).status, 403);
    }
    // nothing outside the library's music and sound folders, and only sound files
    for (const q of ["audio=music&path=..%2F..%2F.env", "audio=sfx&path=README.md", "audio=engine&path=x.mp3"]) assert.equal((await call(studio, `/api/sign?${q}`)).status, 404, q);
  } finally {
    await studio.close();
  }
});

test("control: a Stop is read once by the run whose pid it names, and an old one never", () => {
  control.requestStop(process.pid + 1);
  assert.equal(control.stopAsked(), false, "another run's");
  control.requestStop(process.pid);
  assert.equal(control.stopAsked(), true);
  assert.equal(control.stopAsked(), false, "read once");
  fs.writeFileSync(control.STOP, JSON.stringify({ pid: process.pid, at: Date.now() - 60 * 60 * 1000 }));
  assert.equal(control.stopAsked(), false, "an hour old");
  fs.rmSync(control.STOP, { force: true });
});

// ---- phase 2: checkpoints, the run mode, timed film notes ---------------------------------------------------
const checkpoints = require("../lib/checkpoints");
const opus = require("../lib/opus");
const queue = require("../lib/queue");

/** Runs fn as a run the studio started (FACTORY_RUN_BY=app), in job folder `dir`, under the studio's mode `mode`. */
async function asApp(dir, mode, fn, settings = {}) {
  const before = process.env.FACTORY_RUN_BY;
  process.env.FACTORY_RUN_BY = "app";
  fs.writeFileSync(checkpoints.SETTINGS, JSON.stringify({ mode, ...settings }));
  events.begin({ who: "app" });
  events.job(dir);
  try { return await fn(); } finally {
    events.end();
    if (before === undefined) delete process.env.FACTORY_RUN_BY; else process.env.FACTORY_RUN_BY = before;
    fs.rmSync(checkpoints.SETTINGS, { force: true });
  }
}
const post = (studio, p, body) => new Promise((resolve, reject) => {
  const data = JSON.stringify(body);
  const req = http.request({ host: "127.0.0.1", port: studio.port(), path: p, method: "POST", headers: { host: `127.0.0.1:${studio.port()}`, "x-studio-token": "t0ken", "content-type": "application/json", "content-length": Buffer.byteLength(data) } }, (res) => {
    const chunks = [];
    res.on("data", (c) => chunks.push(c));
    res.on("end", () => resolve({ status: res.statusCode, body: JSON.parse(Buffer.concat(chunks).toString("utf8")) }));
  });
  req.on("error", reject);
  req.end(data);
});

test("checkpoints: a studio run in Co-pilot waits at the concepts for the owner's pick, made in the app, by the wait's id; the first decision stands", async () => {
  const jobs = tmp("jobs");
  const dir = path.join(jobs, "2026-10-18-reel-ask-222222");
  fs.mkdirSync(dir);
  const studio = await openStudio({ jobs });
  try {
    const got = await asApp(dir, "copilot", async () => {
      const waiting = checkpoints.ask("concepts", { choices: ["A", "B", "C"], fallback: "A", timeoutMs: 10000, poll: 20 });
      await new Promise((r) => setTimeout(r, 100));
      const { wait } = checkpoints.openWait(dir);
      assert.match(wait, /^concepts-[0-9a-f]{12}$/);
      const job = path.basename(dir);
      assert.equal((await post(studio, "/api/decide", { job, wait, choice: "Z" })).status, 400, "only a choice it offered");
      assert.equal((await post(studio, "/api/decide", { job, checkpoint: "concepts", choice: "B" })).status, 400, "only with the wait's id");
      assert.equal((await post(studio, "/api/decide", { job, wait: "post-000000000000", choice: "approve" })).status, 409, "only the wait the run is at");
      assert.equal((await post(studio, "/api/decide", { job, wait, choice: "B" })).status, 200);
      assert.equal((await post(studio, "/api/decide", { job, wait, choice: "C" })).status, 409, "answered: it waits no more");
      assert.equal(checkpoints.decide(dir, wait, { choice: "C", by: "owner" }).choice, "B", "the first decision stands");
      return waiting;
    });
    const lines = readJsonl(path.join(dir, "events.jsonl"));
    const wait = lines.find((l) => l.kind === "wait" && l.checkpoint === "concepts");
    assert.deepEqual(got, { choice: "B", by: "owner", wait: wait.wait }, "the wait's id comes back with the decision");
    assert.deepEqual(wait.choices, ["A", "B", "C"]);
    assert.ok(Date.parse(wait.until) > Date.parse(wait.t));
    assert.ok(lines.some((l) => l.checkpoint === "concepts" && l.decided === "B" && l.by === "owner" && l.wait === wait.wait), "the decision is in the log, bound to its wait");
  } finally {
    await studio.close();
  }
});

test("checkpoints: a checkpoint asked again (C1's again) is a new wait: a tab left on the earlier one is turned away (409), and the new wait takes only its own answer", async () => {
  const jobs = tmp("jobs");
  const dir = path.join(jobs, "2026-11-03-reel-again-555555");
  fs.mkdirSync(dir);
  const job = path.basename(dir);
  const studio = await openStudio({ jobs });
  const until = async (fn) => { for (let i = 0; i < 200 && !fn(); i++) await new Promise((r) => setTimeout(r, 10)); return fn(); };
  try {
    const [first, second, old, now] = await asApp(dir, "copilot", async () => {
      const ask = () => checkpoints.ask("concepts", { choices: ["A", "B", "again"], fallback: "A", timeoutMs: 10000, poll: 10 });
      const one = ask();
      const old = (await until(() => checkpoints.openWait(dir))).wait;
      assert.equal((await post(studio, "/api/decide", { job, wait: old, choice: "again", note: "darker" })).status, 200);
      const got1 = await one;
      const two = ask();
      const now = (await until(() => checkpoints.openWait(dir))).wait;
      assert.notEqual(now, old, "its own id");
      const stale = await post(studio, "/api/decide", { job, wait: old, checkpoint: "concepts", choice: "B" });
      assert.equal(stale.status, 409, "the stale tab's click is not the new round's decision");
      assert.equal(fs.existsSync(checkpoints.fileOf(dir, now)), false, "nothing decided for the new wait");
      assert.equal((await post(studio, "/api/decide", { job, wait: now, choice: "A" })).status, 200);
      return [got1, await two, old, now];
    });
    assert.deepEqual(first, { choice: "again", by: "owner", note: "darker", wait: old });
    assert.deepEqual(second, { choice: "A", by: "owner", wait: now }, "the new wait took its own decision");
  } finally {
    await studio.close();
  }
});

test("checkpoints: the time running out gives the fallback (and writes it first: a later click loses), a stop is never an approval, Autopilot and any other run never wait", async () => {
  const dir = tmp("job");
  const timedOut = await asApp(dir, "copilot", () => checkpoints.ask("concepts", { choices: ["A", "B"], fallback: "A", timeoutMs: 50, poll: 10 }));
  const waitOf = (d) => readJsonl(path.join(d, "events.jsonl")).find((l) => l.kind === "wait").wait;
  assert.deepEqual(timedOut, { choice: "A", by: "timeout", wait: waitOf(dir) });
  assert.equal(checkpoints.decide(dir, waitOf(dir), { choice: "B", by: "owner" }).choice, "A", "the first decision stands");
  // (a stop at a checkpoint whose only choice and fallback is approve: the run stops there, recorded as stopped on that wait, approving nothing)
  const dir2 = tmp("job");
  const stopped = await asApp(dir2, "copilot", async () => {
    const waiting = checkpoints.ask("film", { choices: ["approve"], fallback: "approve", poll: 10 });
    setTimeout(() => opus.abortAll(), 50);
    return waiting.then(() => null, (e) => e);
  });
  opus.resetAbort();
  assert.equal(stopped?.code, "ABORTED", "a stop throws the stop: the caller never goes on as approved");
  assert.deepEqual(Object.keys(JSON.parse(fs.readFileSync(checkpoints.fileOf(dir2, waitOf(dir2)), "utf8"))).sort(), ["at", "by"], "stopped, with no choice");
  assert.equal(JSON.parse(fs.readFileSync(checkpoints.fileOf(dir2, waitOf(dir2)), "utf8")).by, "stopped");
  assert.equal(checkpoints.openWait(dir2), null, "the stopped wait takes no answer");
  const log2 = readJsonl(path.join(dir2, "events.jsonl"));
  assert.ok(log2.some((l) => l.checkpoint === "film" && l.by === "stopped" && !l.decided), "the log says stopped, never approved");
  // (Director waits for the owner, but not for good: its time out stops the run, so the factory lock is let go)
  const dirD = tmp("job");
  const gaveUp = await asApp(dirD, "director", () => checkpoints.ask("concepts", { choices: ["A", "B"], fallback: "A", directorMs: 50, poll: 10 }).then(() => null, (e) => e));
  assert.equal(opus.isAborted(), true, "the run stops");
  opus.resetAbort();
  assert.equal(gaveUp?.code, "ABORTED", "never the fallback");
  assert.deepEqual(JSON.parse(fs.readFileSync(checkpoints.fileOf(dirD, waitOf(dirD)), "utf8")).choice, undefined, "timed out on that wait, with no choice: a resumed run asks again");
  const said = readJsonl(path.join(dirD, "events.jsonl")).find((l) => l.checkpoint === "concepts" && l.by === "timeout");
  assert.match(said.why, /^Director mode: no answer in 0 hours \(pick the direction\), so the run stopped and the factory is free/);
  const dir3 = tmp("job");
  // (Autopilot: nothing waits, and the decision is recorded as the director's or the judge's, with no wait)
  assert.deepEqual(await asApp(dir3, "autopilot", () => checkpoints.ask("concepts", { step: "C1", choices: ["A", "B"], fallback: "A" })), { choice: "A", by: "director", wait: null });
  assert.deepEqual(await asApp(dir3, "autopilot", () => checkpoints.ask("film", { step: "C4", choices: ["fix", "done"], fallback: "done", by: "judge" })), { choice: "done", by: "judge", wait: null });
  const auto = readJsonl(path.join(dir3, "events.jsonl")).filter((l) => l.checkpoint);
  assert.deepEqual(auto.map((l) => [l.step, l.kind, l.checkpoint, l.decided, l.by, l.wait]), [["C1", "note", "concepts", "A", "director", null], ["C4", "note", "film", "done", "judge", null]], "recorded, and nothing waited");
  assert.equal(fs.existsSync(path.join(dir3, "decisions")), false, "no decision file: no wait to bind it to");
  await assert.rejects(asApp(dir3, "autopilot", () => checkpoints.ask("concepts", { choices: ["A"], fallback: "A", by: "owner" })), /by is one of director, judge/, "Autopilot never answers as the owner");
  assert.equal(checkpoints.mode(), "autopilot", "a run not started by the studio (the CLI's)");
  assert.ok(checkpoints.waitedIn(dir) >= 50 && checkpoints.waitedIn(dir3) === 0, "the time the owner was waited for is kept in the job, for the clocks to leave out");
  // (a wait longer than one command: ask returns its wait id once maxMs is up, and waitFor goes on with it, as often as needed)
  const dir4 = tmp("job");
  const got = await asApp(dir4, "copilot", async () => {
    const first = await checkpoints.ask("film", { step: "C4", choices: ["approve", "change"], fallback: "approve", timeoutMs: 10000, poll: 10, maxMs: 30 });
    const again = await checkpoints.waitFor(first.wait, { maxMs: 30, poll: 10 });
    checkpoints.decide(dir4, first.wait, { choice: "change", by: "owner", note: "slower hook" });
    return [first, again, await checkpoints.waitFor(first.wait, { maxMs: 1000, poll: 10 })];
  });
  assert.deepEqual(got.map((g) => g.pending || g.choice), [true, true, "change"]);
  assert.deepEqual([got[1].wait, got[2].by, got[2].note], [got[0].wait, "owner", "slower hook"]);
  await assert.rejects(asApp(dir4, "copilot", () => checkpoints.waitFor("film-000000000000")), /no wait "film-000000000000" in this job/);
});

test("studio: posting off, I posted it marks a reel posted as an automatic post does (its Share recorded, the cap counting it, a run waiting at its post released); a bad link, a live reel and one not signed off are refused", async () => {
  const jobs = tmp("jobs");
  const film = path.join(tmp("film"), "reel.mp4");
  fs.writeFileSync(film, "x");
  const reel = (name, extra = {}) => {
    const dir = path.join(jobs, name);
    fs.mkdirSync(dir, { recursive: true });
    return queue.add({ key: `test:${name}:reel`, id: name, format: "reel", status: "rendered", upload: [film], dir, ...extra });
  };
  const entry = (it) => queue.load().items.find((x) => x.key === it.key);
  const mine = reel("posted-by-hand");
  const held = reel("held-then-posted", { status: "rejected", heldBy: "owner", reason: "held in the studio" });
  reel("waiting-approval", { status: "rejected", heldBy: "owner", approval: "waiting" });
  const postWait = "post-0123456789ab";
  fs.writeFileSync(path.join(held.dir, events.EVENTS), `${JSON.stringify({ t: new Date().toISOString(), step: "post", kind: "wait", checkpoint: "post", choices: ["approve", "hold"], wait: postWait })}\n`);
  const studio = await openStudio({ jobs });
  try {
    assert.equal((await post(studio, "/api/posted", { job: "posted-by-hand", link: "https://example.com/reel/ABC123/" })).status, 400, "a link is a post's address on instagram.com");
    assert.equal(entry(mine).status, "rendered", "nothing written on a refusal");
    assert.equal((await post(studio, "/api/posted", { job: "posted-by-hand", link: " https://instagram.com/reels/ABC123xyz/?igsh=1 " })).status, 200);
    const got = entry(mine);
    assert.deepEqual([got.status, got.postedBy, got.permalink], ["posted", "hand", "https://www.instagram.com/reel/ABC123xyz/"]);
    assert.ok(queue.wasShared(mine.key), "its Share is recorded: never posted again");
    assert.ok(queue.postedSince(60000).some((x) => x.key === mine.key), "the cap and the spacing count it");
    assert.equal((await post(studio, "/api/posted", { job: "posted-by-hand" })).status, 409, "once");
    assert.equal((await post(studio, "/api/posted", { job: "held-then-posted" })).status, 200, "a held reel too: the owner's word");
    assert.deepEqual([entry(held).status, entry(held).heldBy], ["posted", null]);
    assert.equal(checkpoints.decide(held.dir, postWait, { choice: "hold" }).choice, "approve", "the run waiting at its post goes on");
    assert.equal((await post(studio, "/api/posted", { job: "waiting-approval" })).status, 409, "never before its sign-off");
    assert.equal((await post(studio, "/api/posted", { job: "no-such-job" })).status, 404);
  } finally {
    await studio.close();
  }
});

test("studio: Post now posts a finished reel on the owner's tap alone, whatever the judges scored (rendered, not sent back or held, never shared, posting set up), as publishNow's --publish --id <key>; a reel waiting for its sign-off is signed off by the press; it says why it cannot otherwise: posting off, no account, the cap, the spacing, a post going on", async () => {
  const config = require("../config");
  const jobs = tmp("jobs");
  const film = path.join(tmp("film"), "reel.mp4");
  fs.writeFileSync(film, "x");
  const reel = (name, extra = {}) => {
    const dir = path.join(jobs, name);
    fs.mkdirSync(dir, { recursive: true });
    return queue.add({ key: `test:${name}:reel`, id: name, format: "reel", status: "rendered", upload: [film], dir, createdAt: new Date().toISOString(), ...extra });
  };
  const ready = reel("pn-ready", { scores: { film: { overall: 9, ai_look: 8, round: 1 } } });
  const low = reel("pn-low", { scores: { film: { overall: 4.5, ai_look: 4, round: 2 } } });
  reel("pn-unjudged");
  reel("pn-held", { status: "rejected", heldBy: "owner", reason: "held by hand" });
  const signoff = reel("pn-signoff", { approval: "waiting" });
  reel("pn-live", { status: "unconfirmed" });
  const posts = [];
  let exit = null;
  const studio = await openStudio({ jobs, spawnPost: (key, onExit) => { posts.push(key); exit = onExit; return process.pid; } });
  const whyNot = async (job) => { const s = jsonOf(await call(studio, "/api/state")); return [...s.reels, ...s.waiting].find((r) => r.job === job).postNow; };
  try {
    await require("./_env").withConfig({ "channel.accounts.instagram": "the_channel", "instagram.postHours": "", "instagram.dailyCap": 50, "instagram.minGapMinutes": 0 }, async () => {
      fs.rmSync(checkpoints.SETTINGS, { force: true });
      assert.equal(await whyNot("pn-ready"), "posting is off (Home, Posting)");
      assert.equal((await post(studio, "/api/post", { job: "pn-signoff" })).status, 409);
      assert.equal(queue.load().items.find((x) => x.key === signoff.key).approval, "waiting", "a refused press signs nothing off");
      fs.writeFileSync(checkpoints.SETTINGS, JSON.stringify({ post: true }));
      for (const job of ["pn-ready", "pn-low", "pn-unjudged", "pn-signoff"]) assert.equal(await whyNot(job), "", `${job}: a judge's score never holds a post`);
      assert.match(await whyNot("pn-held"), /^it is held: held by hand/);
      assert.match(await whyNot("pn-live"), /may already be live/);
      for (const job of ["pn-held", "pn-live"]) assert.equal((await post(studio, "/api/post", { job })).status, 409, job);
      assert.deepEqual(posts, [], "nothing posted that is not ready");
      studio.tick();
      assert.deepEqual(posts, [], "a ready reel never posts by itself: it waits for the tap");
      config.channel.accounts.instagram = "";
      assert.match(await whyNot("pn-ready"), /^posting is not set up: channel\.accounts\.instagram is not set/);
      config.channel.accounts.instagram = "the_channel";
      const r = await post(studio, "/api/post", { job: "pn-signoff" });
      assert.deepEqual([r.status, r.body.posting, posts], [200, true, [signoff.key]], "by its ledger key, never an id two reels may share");
      assert.equal(queue.load().items.find((x) => x.key === signoff.key).approval, "approved", "the press is the owner's sign-off");
      assert.equal(await whyNot("pn-low"), "a reel is being posted");
      assert.equal((await post(studio, "/api/post", { job: "pn-low" })).status, 409, "one post at a time");
      exit();
      queue.update(signoff.key, { status: "posted", postedAt: new Date().toISOString() });
      config.instagram.dailyCap = queue.postedSince(86400e3).length;
      assert.match(await whyNot("pn-low"), /^daily cap \d+ reached$/);
      Object.assign(config.instagram, { dailyCap: 50, minGapMinutes: 180 });
      assert.equal(await whyNot("pn-low"), "last post was under 180 min ago");
      assert.equal((await post(studio, "/api/post", { job: "pn-low" })).status, 409);
      assert.equal((await post(studio, "/api/post", { job: "no-such-job" })).status, 404);
      assert.deepEqual(posts, [signoff.key]);
      assert.deepEqual([low, ready].map((x) => queue.load().items.find((y) => y.key === x.key).status), ["rendered", "rendered"]);
      // (autopilot's own post: a reel settle marked autopost goes out on the tick once nothing holds a post)
      queue.update(low.key, { autopost: true });
      studio.tick();
      assert.deepEqual(posts, [signoff.key], "the spacing holds an autopost too");
      config.instagram.minGapMinutes = 0;
      studio.tick();
      assert.deepEqual(posts, [signoff.key, low.key]);
      exit();
      studio.tick();
      assert.deepEqual(posts, [signoff.key, low.key], "one automatic try: a post that did not go out waits for Post now");
      queue.update(ready.key, { autopost: true, brand: "another-brand" });
      studio.tick();
      assert.deepEqual(posts, [signoff.key, low.key], "never another brand's reel on this brand's account");
    });
  } finally {
    fs.rmSync(checkpoints.SETTINGS, { force: true });
    await studio.close();
  }
});

test("studio: the run mode and the posting switch are settings of the app; the taste page turns the brand's rules on or off; a rating is kept", async (t) => {
  asChannel(t);
  const { jobs, name, dir } = jobsWithDemo();
  const studio = await openStudio({ jobs });
  try {
    assert.equal(jsonOf(await call(studio, "/api/settings")).mode, "copilot", "Co-pilot by default");
    assert.equal((await post(studio, "/api/settings", { mode: "director" })).body.mode, "director");
    assert.equal((await post(studio, "/api/settings", { mode: "yolo" })).status, 400);
    // (posting is off until the owner turns it on, and only true turns it on; a change keeps the other settings)
    assert.equal(jsonOf(await call(studio, "/api/settings")).post, false, "posting off by default");
    // (never on without the account it posts as: every scheduled reel would stop at the doctor)
    assert.match((await post(studio, "/api/settings", { post: true })).body.error, /Instagram handle/);
    assert.equal(jsonOf(await call(studio, "/api/settings")).post, false);
    const undoAccount = require("./_env").setConfig({ "channel.accounts": { instagram: "example_channel" } });
    try {
      const { quality, ...saved } = (await post(studio, "/api/settings", { post: true })).body;
      assert.deepEqual(saved, { mode: "director", post: true, reports: false, downloadFilms: true, viewPlatforms: true, aiLabel: true, autoResearch: true, reelEvery: 0, igAccount: "", claude: "plan", keyUsdDay: 0, projectMB: 300, alerts: { ntfy: { set: false }, telegramBot: { set: false }, telegramChat: "" } });
      // (each switch's own line for the page, and the account's type as the factory knows it: a business account's note with it)
      assert.deepEqual(Object.keys(quality.said), checkpoints.QUALITY);
      assert.deepEqual([quality.account, quality.businessNote], ["", undefined]);
      const business = (await post(studio, "/api/settings", { igAccount: "business" })).body.quality;
      assert.equal(business.account, "business");
      assert.match(business.businessNote, /business account.*commercial music library.*Switch to creator account/);
      assert.equal((await post(studio, "/api/settings", { igAccount: "" })).body.quality.businessNote, undefined);
    } finally { undoAccount(); }
    for (const bad of ["true", 1, null, {}]) assert.equal((await post(studio, "/api/settings", { post: bad })).status, 400, JSON.stringify(bad));
    // (the debug reports' switch: off unless turned on, and only a boolean turns it)
    assert.equal((await post(studio, "/api/settings", { reports: true })).body.reports, true);
    assert.equal((await post(studio, "/api/settings", { reports: "no" })).status, 400);
    assert.equal(jsonOf(await call(studio, "/api/settings")).post, true, "a change keeps the other settings");
    fs.writeFileSync(checkpoints.SETTINGS, JSON.stringify({ post: "true" }));
    assert.equal(checkpoints.settings().post, false, "a hand-edited value that is not exactly true posts nothing");
    fs.rmSync(checkpoints.SETTINGS, { force: true });
    // (the taste page: a rule turned on, off, then deleted; an unknown rule is refused)
    const taste = require("../lib/taste");
    const rule = (id, line, on) => ({ id, rule: line, on, job: "job-1", card: 1, at: new Date().toISOString() });
    fs.mkdirSync(path.dirname(taste.fileOf()), { recursive: true });
    fs.writeFileSync(taste.fileOf(), JSON.stringify({ version: 1, rules: [rule("chart", "On chart: bigger numbers", false), rule("type", "On type: the type, larger", false)] }));
    assert.deepEqual(jsonOf(await call(studio, "/api/taste")).rules.map((r) => [r.id, r.on]), [["chart", false], ["type", false]]);
    assert.equal((await post(studio, "/api/taste", { id: "chart", on: true })).body.rules.find((r) => r.id === "chart").on, true);
    assert.equal((await post(studio, "/api/taste", { id: "type", on: false })).body.rules.find((r) => r.id === "type").on, false);
    assert.equal((await post(studio, "/api/taste", { id: "type", remove: true })).body.rules.length, 1);
    assert.equal((await post(studio, "/api/taste", { id: "nope", on: true })).status, 404);
    // (Update asks origin once an hour: stubbed, the studio's own repository is never fetched)
    const updateLib = require("../lib/update"), realCheck = updateLib.check;
    updateLib.check = async () => ({ current: "1.0.0", latest: "1.0.0", available: false });
    try { assert.deepEqual(jsonOf(await call(studio, "/api/update")), { current: "1.0.0", latest: "1.0.0", available: false, at: jsonOf(await call(studio, "/api/update")).at, updating: false }); } finally { updateLib.check = realCheck; }
    // (taste is the brand's: a topic the Channel page changes in place keeps it, another brand has its own)
    assert.equal(require("./_env").withConfig({ "channel.topic": "another topic" }, () => taste.rules()).length, 1);
    assert.deepEqual(require("./_env").withConfig({ "channel.name": "Another brand" }, () => taste.rules()), []);
    fs.rmSync(taste.fileOf(), { force: true });
    // (your rating of the reel is data: the story and the picture 0-10 in half points, a line each, and the classes of THE BAR it failed, in state/ratings.jsonl)
    assert.equal((await post(studio, "/api/rating", { job: "nope", story: 5, picture: 5 })).status, 404);
    assert.equal((await post(studio, "/api/rating", { job: name, story: 11, picture: 5 })).status, 400);
    assert.equal((await post(studio, "/api/rating", { job: name, story: 5 })).status, 400, "both parts");
    fs.renameSync(path.join(dir, "reel.mp4"), path.join(dir, "reel.part"));
    assert.equal((await post(studio, "/api/rating", { job: name, story: 5, picture: 5 })).status, 400, "a reel still being made has nothing to rate");
    fs.renameSync(path.join(dir, "reel.part"), path.join(dir, "reel.mp4"));
    const rated = await post(studio, "/api/rating", { job: name, story: 6.5, picture: 4, storyLine: "late turn", pictureLine: "flat", classes: ["voice", "bogus"] });
    assert.deepEqual([rated.status, rated.body.rating.story, rated.body.rating.picture, rated.body.rating.pictureLine, rated.body.rating.classes], [200, 6.5, 4, "flat", ["voice"]]);
    const gotRating = jsonOf(await call(studio, `/api/rating?job=${name}`));
    assert.deepEqual([gotRating.rating.story, gotRating.rating.storyLine, gotRating.classes.some((c) => c.id === "voice")], [6.5, "late turn", true]);
  } finally {
    await studio.close();
  }
});

test("checkpoints: C4 in Co-pilot is answered in the studio by the wait's id: the note reaches the decision, a stale tab gets 409", async () => {
  const jobs = tmp("jobs");
  const name = "2026-11-03-reel-c4ask-000000";
  const dir = path.join(jobs, name);
  fs.mkdirSync(dir);
  const studio = await openStudio({ jobs });
  const until = async (fn) => { for (let i = 0; i < 200 && !fn(); i++) await new Promise((r) => setTimeout(r, 10)); return fn(); };
  try {
    const [first, second, old, now] = await asApp(dir, "copilot", async () => {
      const ask = () => checkpoints.ask("film", { step: "C4", choices: ["done", "fix"], fallback: "done", timeoutMs: 10000, poll: 10 });
      const one = ask();
      const old = (await until(() => checkpoints.openWait(dir))).wait;
      assert.match(old, /^film-[0-9a-f]{12}$/);
      const line = readJsonl(path.join(dir, "events.jsonl")).find((l) => l.kind === "wait" && l.wait === old);
      assert.deepEqual([line.step, line.choices, line.fallback], ["C4", ["done", "fix"], "done"], "the page is told what it answers");
      assert.equal((await post(studio, "/api/decide", { job: name, wait: old, choice: "fix", note: " the real dashboard at 3 s " })).status, 200);
      const got1 = await one;
      // (asked again: a new wait, which the tab left on the first one cannot answer)
      const two = ask();
      const now = (await until(() => checkpoints.openWait(dir))).wait;
      assert.notEqual(now, old);
      const stale = await post(studio, "/api/decide", { job: name, wait: old, checkpoint: "film", choice: "done" });
      assert.equal(stale.status, 409, "the stale tab's click is not the new round's decision");
      assert.equal(fs.existsSync(checkpoints.fileOf(dir, now)), false);
      assert.equal((await post(studio, "/api/decide", { job: name, wait: now, choice: "done" })).status, 200);
      return [got1, await two, old, now];
    });
    assert.deepEqual(first, { choice: "fix", by: "owner", note: "the real dashboard at 3 s", wait: old }, "the run is handed the note with the decision, bound to the wait");
    assert.deepEqual(second, { choice: "done", by: "owner", wait: now }, "a choice with no note carries none");
    assert.deepEqual(Object.keys(JSON.parse(fs.readFileSync(checkpoints.fileOf(dir, now), "utf8"))).sort(), ["at", "by", "choice"]);
  } finally {
    await studio.close();
  }
});

test("studio: the setup's preview, research, proposal and apply; a run of the research is the owner's, its market evidence the writers' at once, its channel changes applied only on the draft", async () => {
  const config = require("../config");
  const queue = require("../lib/queue");
  const kept = { channel: structuredClone(config.channel), topics: structuredClone(config.topics) };
  const noted = Object.getOwnPropertyDescriptor(config, "channelFile");
  const file = path.join(tmp("chan"), "channel.json");
  const researchFile = path.join(queue.STATE_DIR, "research.json");
  process.env.FACTORY_CHANNEL_FILE = file;
  const asked = [];
  const found = { competitors: [{ name: "Fourth", url: "https://www.youtube.com/@fourth", what: "explainers", hooks: ["Stop doing this"], formats: ["screen recording"] }],
    marketSources: [], findings: [{ what: "they think posting time matters most", source: "https://www.reddit.com/r/NewTubers/comments/1/x/" }], audiences: [], feeds: [], subreddits: ["NewTubers"],
    outliers: [{ url: "https://www.instagram.com/reel/AbC1/", views: "1.2M", baseline: Array.from({ length: 10 }, (_, i) => ({ url: `https://www.instagram.com/reel/BASE${i}/`, views: "34K" })), format: "talking head", firstFrame: "a burnt tray", onScreen: "Stop doing this", captionHook: "Nobody tells you this", slideHook: "", trigger: ["curiosity gap"], why: "names a mistake the viewer makes" }] };
  let release;
  const gate = new Promise((r) => { release = r; });
  const researchLib = require("../lib/research");
  // (the session reads what research.json asks and records its answer: the market verb's record)
  const studio = await openStudio({ research: async () => { asked.push(researchLib.asked().inputs); await gate; researchLib.record(found, { now: new Date("2026-10-20T12:00:00Z") }); return 0; } });
  try {
    assert.equal(jsonOf(await call(studio, "/api/state")).setup, true, "no channel.json: the page offers the setup");
    const got = jsonOf(await call(studio, "/api/channel"));
    assert.ok(got.formsAbout.explainer && got.stages.includes("problem-aware"));
    const draft = { channel: structuredClone(got.channel), topics: got.topics };
    const pv = await post(studio, "/api/channel/preview", { ...draft, channel: { ...draft.channel, topic: "a preview topic" } });
    assert.equal(pv.status, 200);
    assert.match(pv.body.channel, /^a channel on .* about a preview topic/, "how the factory names the channel the draft makes");
    assert.notEqual(config.channel.topic, "a preview topic", "the preview swaps the channel for its call only");
    assert.equal((await post(studio, "/api/channel/preview", { channel: 1, topics: {} })).status, 400);
    // the research: refused with no topic, started once, never twice at a time
    assert.equal((await post(studio, "/api/research", { topic: "" })).status, 400);
    assert.equal((await post(studio, "/api/research/proposal", draft)).status, 404, "no research yet");
    const started = await post(studio, "/api/research", { topic: got.channel.topic, audiences: [{ key: got.channel.audiences[0].key, who: "x" }], own: ["https://www.instagram.com/some-account/?igsh=1"], competitors: [{ name: "Fourth", url: "" }], communities: ["r/NewTubers"] });
    assert.equal(started.status, 202);
    assert.equal(started.body.running, true);
    assert.equal((await post(studio, "/api/research", { topic: "x" })).status, 409);
    assert.deepEqual(asked[0].own, ["https://www.instagram.com/some-account/"]);
    // (Stop with no reel running ends the research session this studio runs, by its own pid: lib/directorSession.js direct)
    assert.deepEqual((await post(studio, "/api/stop", {})).body, { stopping: process.pid });
    assert.equal(require("../lib/studio/control").stopAsked(), true, "the session's poll reads the stop as its own");
    release();
    await studio.researching();
    const page = jsonOf(await call(studio, "/api/research"));
    assert.deepEqual([page.running, page.last.status, page.last.date], [false, "done", "2026-10-20"]);
    assert.equal(page.updated, "2026-10-20", "the writers' evidence, dated");
    assert.deepEqual(researchLib.evidence().outliers.map((o) => [o.url, o.ratio]), [["https://www.instagram.com/reel/AbC1/", 35.3]], "no click: the writers read it");
    const pr = await post(studio, "/api/research/proposal", draft);
    assert.deepEqual(pr.body.proposal.subreddits, ["NewTubers"]);
    assert.equal(pr.body.proposal.competitors, undefined, "the market's evidence is never a proposal");
    // apply: on the draft only, nothing saved until the owner's save, which the doctor checks
    const applied = await post(studio, "/api/research/apply", { ...draft, accept: { subreddits: ["NewTubers"] } });
    assert.equal(applied.status, 200);
    assert.equal(fs.existsSync(file), false, "apply writes nothing");
    assert.ok(applied.body.topics.subreddits.includes("NewTubers"));
    assert.equal(applied.body.channel.research, undefined);
    const saved = await post(studio, "/api/channel", applied.body);
    assert.equal(saved.status, 200);
    assert.ok(JSON.parse(fs.readFileSync(file, "utf8")).topics.subreddits.includes("NewTubers"));
    assert.equal(jsonOf(await call(studio, "/api/state")).setup, false);
    const again = await post(studio, "/api/research/proposal", { channel: saved.body.channel, topics: saved.body.topics });
    assert.deepEqual(again.body.proposal.subreddits, [], "nothing new since it was saved");
  } finally {
    release();
    await studio.close();
    fs.rmSync(researchFile, { force: true });
    fs.rmSync(researchLib.MARKET_FILE(), { force: true });
    process.env.FACTORY_CHANNEL_FILE = "none";
    Object.assign(config, kept);
    if (noted) Object.defineProperty(config, "channelFile", noted); else delete config.channelFile;
  }
});

test("studio: research a month old runs again by itself while Research starts by itself is on (the default), the channel as it is now, never beside a reel", async () => {
  const queue = require("../lib/queue");
  const researchLib = require("../lib/research");
  const researchFile = path.join(queue.STATE_DIR, "research.json");
  const asked = [];
  const studio = await openStudio({ tickMs: 60000, research: async () => { asked.push(researchLib.asked().inputs); return 0; } });
  try {
    fs.mkdirSync(path.dirname(researchFile), { recursive: true });
    fs.writeFileSync(researchFile, JSON.stringify({ status: "done", at: new Date().toISOString(), inputs: { topic: "bread", own: ["https://www.instagram.com/a/"] } }));
    studio.tick();
    assert.deepEqual(asked, [], "a fresh research is not due");
    fs.writeFileSync(researchFile, JSON.stringify({ status: "done", at: new Date(Date.now() - (researchLib.REFRESH_DAYS + 1) * 864e5).toISOString(), inputs: { topic: "bread", own: ["https://www.instagram.com/a/"] } }));
    await withFactoryLock("cycle", async () => studio.tick());
    assert.deepEqual(asked, [], "never beside a reel");
    studio.tick();
    await studio.researching();
    assert.deepEqual([asked.length, asked[0].own], [1, ["https://www.instagram.com/a/"]], "the last inputs, started by the tick");
    assert.equal(jsonOf(await call(studio, "/api/state")).researchDue, null, "Home offers nothing: it runs by itself");
  } finally {
    await studio.close();
    fs.rmSync(researchFile, { force: true });
  }
});

test("studio: the owner's daily gold naming starts from the tick when it is due, never beside a reel, one at a time", async () => {
  const started = [];
  let due = true, exit = null;
  const studio = await openStudio({ tickMs: 60000, namingDue: () => due, spawnNaming: (onExit) => { started.push(1); exit = onExit; return 999998; } });
  try {
    await withFactoryLock("cycle", async () => studio.tick());
    assert.equal(started.length, 0, "never beside a reel");
    studio.tick();
    studio.tick();
    assert.equal(started.length, 1, "one round at a time");
    exit();
    due = false;
    studio.tick();
    assert.equal(started.length, 1, "done for the day");
  } finally {
    await studio.close();
  }
});

test("studio: with Research starts by itself off, research a month old is never started by the studio: Home offers it, and one click (POST /api/research/refresh) runs it with the channel as it is now", async () => {
  const undoSwitch = require("./_env").setConfig({ "switches.autoResearch": false });
  const config = require("../config");
  const queue = require("../lib/queue");
  const researchLib = require("../lib/research");
  const researchFile = path.join(queue.STATE_DIR, "research.json");
  const old = new Date(Date.now() - (researchLib.REFRESH_DAYS + 1) * 864e5).toISOString();
  const asked = [];
  let release;
  const gate = new Promise((r) => { release = r; });
  const studio = await openStudio({ research: async () => { asked.push(researchLib.asked().inputs); await gate; return 0; } });
  try {
    fs.mkdirSync(path.dirname(researchFile), { recursive: true });
    fs.writeFileSync(researchFile, JSON.stringify({ status: "done", at: new Date().toISOString(), inputs: { topic: "bread", own: ["https://www.instagram.com/a/"] } }));
    assert.equal(jsonOf(await call(studio, "/api/state")).researchDue, null, "a fresh research is not due");
    assert.equal((await post(studio, "/api/research/refresh", {})).status, 409);
    fs.writeFileSync(researchFile, JSON.stringify({ status: "done", at: old, inputs: { topic: "bread", own: ["https://www.instagram.com/a/"] } }));
    studio.tick();
    assert.deepEqual(asked, [], "the studio's tick never starts a research");
    assert.equal(studio.researching(), null);
    assert.equal(jsonOf(await call(studio, "/api/state")).researchDue, old, "Home offers the refresh");
    await withFactoryLock("cycle", async () => {
      const held = await post(studio, "/api/research/refresh", {});
      assert.deepEqual([held.status, held.body.error], [409, "the factory is busy (cycle): refresh the research once it is free"], "never beside a reel");
    });
    assert.deepEqual(asked, []);
    const started = await post(studio, "/api/research/refresh", {});
    assert.equal(started.status, 202);
    assert.equal(started.body.running, true);
    assert.deepEqual([asked.length, asked[0].topic, asked[0].own], [1, config.channel.topic || "bread", ["https://www.instagram.com/a/"]], "the last inputs, with the channel's topic as it is now");
    assert.equal((await post(studio, "/api/research/refresh", {})).status, 409, "never twice at a time");
    control.queue({});
    studio.tick();
    assert.deepEqual([studio.spawned.length, jsonOf(await call(studio, "/api/state")).busy], [0, "a research session is running"], "a reel waits for the research");
    control.unqueue();
    release();
    await studio.researching();
  } finally {
    release();
    await studio.close();
    fs.rmSync(researchFile, { force: true });
    undoSwitch();
  }
});

test("studio: the setup's agent path: the research told it is a setup, its session's last lines shown while it runs, its answers filled on the draft with each part's why (or starting answers with none), saved only by Save", async () => {
  const config = require("../config");
  const queue = require("../lib/queue");
  const researchLib = require("../lib/research");
  const kept = { channel: structuredClone(config.channel), topics: structuredClone(config.topics) };
  const noted = Object.getOwnPropertyDescriptor(config, "channelFile");
  const file = path.join(tmp("chan"), "channel.json");
  const researchFile = path.join(queue.STATE_DIR, "research.json");
  fs.rmSync(researchFile, { force: true });
  process.env.FACTORY_CHANNEL_FILE = file;
  const asked = [];
  let release, told;
  const gate = new Promise((r) => { release = r; });
  const progressed = new Promise((r) => { told = r; });
  const raw = { subreddits: ["Sourdough"], setup: { audiences: [{ key: "home-bakers", share: 1, who: "home bakers" }],
    subject: { scope: "sourdough at home", stakes: "a loaf to be proud of", viewerWorld: ["your oven"], classes: { "why-it-failed": "why a loaf failed" } }, why: { audiences: "r/Sourdough asks it most" } } };
  const studio = await openStudio({ research: async (dir) => { asked.push(researchLib.asked().inputs); fs.writeFileSync(path.join(dir, "director.jsonl"), `${JSON.stringify({ type: "assistant", message: { content: [{ type: "text", text: "Reading the competitors" }] } })}\n`); told(); await gate; researchLib.record(raw, { now: new Date("2026-10-22T12:00:00Z") }); return 0; } });
  try {
    const got = jsonOf(await call(studio, "/api/channel"));
    const draft = { channel: { ...structuredClone(got.channel), topic: "sourdough baking", audiences: [], persona: {}, subject: { ...structuredClone(got.channel.subject), scope: "", stakes: "", viewerWorld: [], classes: {} } }, topics: got.topics };
    // no research yet: the agent's parts filled with starting answers from the topic (no Chrome, no Claude); research: true needs one
    assert.equal((await post(studio, "/api/research/fill", { ...draft, research: true })).status, 404);
    const start = await post(studio, "/api/research/fill", draft);
    assert.deepEqual([start.status, Object.keys(start.body.filled).sort()], [200, ["audiences", "subject"]]);
    assert.equal(fs.existsSync(file), false, "a fill saves nothing");
    // the research as a setup, its session's lines on the page while it runs
    assert.equal((await post(studio, "/api/research", { setup: true, topic: "sourdough baking", product: { name: "A course", url: "https://crumb.example/c" } })).status, 202);
    await progressed;
    const running = jsonOf(await call(studio, "/api/research"));
    assert.deepEqual([running.running, running.last.status, running.lines], [true, "running", [{ kind: "say", text: "Reading the competitors", off: 0 }]], "the session's last lines while it runs");
    assert.deepEqual([asked[0].setup, asked[0].product.name], [true, "A course"]);
    release();
    await studio.researching();
    const filled = await post(studio, "/api/research/fill", { ...draft, research: true });
    assert.equal(filled.status, 200);
    assert.deepEqual(filled.body.filled, { audiences: "r/Sourdough asks it most", subject: "From the market research of 2026-10-22", sources: "Found where your audience talks (r/Sourdough)" });
    assert.deepEqual([filled.body.channel.audiences[0].key, filled.body.topics.subreddits], ["home-bakers", ["Sourdough"]]);
    // the owner's Save writes it, through the doctor's rules
    const saved = await post(studio, "/api/channel", { channel: filled.body.channel, topics: filled.body.topics });
    assert.equal(saved.status, 200);
    assert.equal(JSON.parse(fs.readFileSync(file, "utf8")).channel.audiences[0].key, "home-bakers");
  } finally {
    release();
    await studio.close();
    fs.rmSync(researchFile, { force: true });
    process.env.FACTORY_CHANNEL_FILE = "none";
    Object.assign(config, kept);
    if (noted) Object.defineProperty(config, "channelFile", noted); else delete config.channelFile;
  }
});

test("studio setup: every subject field the doctor requires filled has a question in the setup, so a channel started from the empty template can be saved there", () => {
  const config = require("../config");
  const doctor = require("../lib/doctor");
  // (each subject value emptied by its kind, as the shipped template has them)
  const empty = (v) => (Array.isArray(v) ? [] : v && typeof v === "object" ? Object.fromEntries(Object.entries(v).map(([k, x]) => [k, empty(x)])) : typeof v === "string" ? "" : v);
  const channel = { ...config.channel, subject: empty(config.channel.subject) };
  const required = [...new Set(doctor.configProblems({ ...config, channel }).filter((p) => p.path.startsWith("channel.subject.")).map((p) => p.path.split(".")[2]))];
  assert.ok(required.includes("scope") && required.includes("classes"), `the doctor requires some subject fields (${required})`);
  const page = fs.readFileSync(path.join(__dirname, "..", "lib", "studio", "public", "app.js"), "utf8");
  const setup = page.slice(page.indexOf("function setupSteps("), page.indexOf("function stepFor("));
  assert.deepEqual(required.filter((k) => !setup.includes(`c.subject.${k}`)), [], "a required subject field the setup never asks");
});

test("studio: Check my logins checks the handle the setup's draft names (channel.json not saved yet), and only a handle", async () => {
  const asked = [];
  const studio = await openStudio({ logins: async (handle) => { asked.push(handle); return []; } });
  try {
    for (const instagram of ["draft_brand", "not a handle; or prompt", undefined]) assert.equal((await post(studio, "/api/logins", { instagram })).status, 200);
    assert.deepEqual(asked, ["draft_brand", undefined, undefined], "the draft's handle, else the channel's own");
  } finally {
    await studio.close();
  }
});

test("studio page: Check my logins is on the setup's Claude in Chrome step and the Machine page, calls the studio's logins check, and no text sends the owner to a doctor flag that is gone", () => {
  const page = fs.readFileSync(path.join(__dirname, "..", "lib", "studio", "public", "app.js"), "utf8");
  assert.match(page, /getJson\("\/api\/logins", \{ method: "POST", .*instagram: handle\(\)/, "the button posts to /api/logins, with the setup's draft handle");
  const chrome = page.slice(page.indexOf('{ key: "chrome"'), page.indexOf('{ key: "save"'));
  assert.ok(chrome.includes("loginsCard(() => c.accounts?.instagram)"), "the setup's Claude in Chrome step has the logins card, checking the draft's handle");
  const machine = page.slice(page.indexOf("async function machinePage("), page.indexOf("function rows("));
  assert.ok(machine.includes("loginsCard()"), "the Machine page has the logins card");
  assert.ok(!/--instagram/.test(page), "no npm run doctor -- --instagram");
});

test("studio state: the settings that stop a run before it starts are listed with their fix (a bad value; never a missing narration key), and none once they pass", async () => {
  const config = require("../config");
  const studio = await openStudio();
  const names = async () => jsonOf(await call(studio, "/api/state")).blocked.map((b) => b.name);
  const was = process.env.OPENROUTER_API_KEY;
  const kit = config.channel.brand;
  try {
    process.env.OPENROUTER_API_KEY = "";
    assert.ok(!(await names()).includes("voice"), "no narration key never blocks: the doctor warns, and the reels are made");
    process.env.OPENROUTER_API_KEY = "sk-or-test-key";
    config.channel.brand = { ...kit, palette: [{ hex: "red", role: "accent" }] };
    assert.ok((await names()).some((n) => /channel\.brand$/.test(n)), "a bad channel value is named");
    config.channel.brand = kit;
    assert.deepEqual(await names(), [], "every setting passes: nothing stops a run");
  } finally {
    process.env.OPENROUTER_API_KEY = was;
    config.channel.brand = kit;
    await studio.close();
  }
});

test("studio: channel.json edited by hand while the studio is open is what it shows and checks, and a save from a page that read it before is refused, never saved over it", async () => {
  const config = require("../config");
  const kept = { channel: structuredClone(config.channel), topics: structuredClone(config.topics) };
  const noted = Object.getOwnPropertyDescriptor(config, "channelFile");
  const file = path.join(tmp("chan"), "channel.json");
  process.env.FACTORY_CHANNEL_FILE = file;
  const studio = await openStudio();
  try {
    const got = jsonOf(await call(studio, "/api/channel"));
    assert.equal(got.stamp, null, "no file yet");
    const saved = await post(studio, "/api/channel", { channel: { ...got.channel, name: "Rouge" }, topics: got.topics, stamp: got.stamp });
    assert.equal(saved.status, 200);
    fs.writeFileSync(file, JSON.stringify({ channel: { name: "By hand" } }));
    fs.utimesSync(file, new Date(), new Date(Date.now() + 5000));
    assert.equal(jsonOf(await call(studio, "/api/state")).brand.name, "By hand", "read again as it is now");
    const stale = await post(studio, "/api/channel", { channel: { ...saved.body.channel, name: "Over it" }, topics: saved.body.topics, stamp: saved.body.stamp });
    assert.equal(stale.status, 409);
    assert.match(stale.body.error, /changed since this page read it/);
    assert.deepEqual(JSON.parse(fs.readFileSync(file, "utf8")), { channel: { name: "By hand" } }, "the hand edit stands");
    const fresh = jsonOf(await call(studio, "/api/channel"));
    assert.equal((await post(studio, "/api/channel", { channel: { ...fresh.channel, name: "Rouge" }, topics: fresh.topics, stamp: fresh.stamp })).status, 200, "a page that read it as it is saves");
  } finally {
    await studio.close();
    process.env.FACTORY_CHANNEL_FILE = "none";
    Object.assign(config, kept);
    if (noted) Object.defineProperty(config, "channelFile", noted); else delete config.channelFile;
  }
});

test("studio: a research the studio was closed during is offered for a refresh like any other once it is old (Research starts by itself off), never left running for good", async () => {
  const undoSwitch = require("./_env").setConfig({ "switches.autoResearch": false });
  const queue = require("../lib/queue");
  const file = path.join(queue.STATE_DIR, "research.json");
  const researchLib = require("../lib/research");
  const asked = [];
  fs.writeFileSync(file, JSON.stringify({ status: "running", at: new Date(Date.now() - 40 * 864e5).toISOString(), inputs: { topic: "x", own: [], competitors: [], communities: [] } }));
  const studio = await openStudio({ tickMs: 60000, research: async () => { asked.push(researchLib.asked().inputs); return 0; } });
  try {
    assert.equal(jsonOf(await call(studio, "/api/research")).last.status, "stopped");
    studio.tick();
    assert.equal(asked.length, 0, "never by itself");
    assert.ok(jsonOf(await call(studio, "/api/state")).researchDue, "Home offers it");
    assert.equal((await post(studio, "/api/research/refresh", {})).status, 202);
    await studio.researching();
    assert.equal(asked.length, 1, "researched again on the click");
  } finally {
    await studio.close();
    fs.rmSync(file, { force: true });
    undoSwitch();
  }
});

test("studio: New reel is refused (409, with each reason) while a setting stops a run before it starts: nothing started or queued", async (t) => {
  asChannel(t);
  const config = require("../config");
  const studio = await openStudio({ jobs: tmp("jobs") });
  const kit = config.channel.brand;
  try {
    config.channel.brand = { ...kit, palette: [{ hex: "red", role: "accent" }] };
    const r = await post(studio, "/api/reel", { brief: "a launch film" });
    assert.equal(r.status, 409);
    assert.ok(r.body.blocked.some((b) => /channel\.brand$/.test(b.name)) && /not started: .*brand/.test(r.body.error));
    assert.deepEqual([studio.spawned.length, control.queued()], [0, null]);
    config.channel.brand = kit;
    assert.equal((await post(studio, "/api/reel", { brief: "a launch film" })).body.started, true, "once it passes");
  } finally {
    config.channel.brand = kit;
    control.unqueue();
    await studio.close();
  }
});

test("the studio opens in the user's Google Chrome where it is installed, else the default browser", () => {
  const { browserCommand } = require("../lib/studio/server");
  const url = "http://127.0.0.1:4848/#token=k";
  const exe = "C:/Program Files/Google/Chrome/Application/chrome.exe";
  assert.deepEqual(browserCommand(url, { platform: "win32", chrome: exe }), [exe, [url]]);
  assert.deepEqual(browserCommand(url, { platform: "darwin", chrome: "/Applications/Google Chrome.app/Contents/MacOS/Google Chrome" }), ["open", ["-a", "Google Chrome", url]]);
  assert.deepEqual(browserCommand(url, { platform: "linux", chrome: "/usr/bin/google-chrome" }), ["/usr/bin/google-chrome", [url]]);
  assert.deepEqual(browserCommand(url, { platform: "win32", chrome: null }), ["cmd", ["/c", "start", "", url]]);
  assert.deepEqual(browserCommand(url, { platform: "linux", chrome: null }), ["xdg-open", [url]]);
});

test("studio: a director session's job page reads its folder: the stream a line each, each beat's stills, the film and its verdict", async () => {
  const jobs = tmp("jobs");
  const name = "2026-11-03-reel-director-000000";
  const dir = path.join(jobs, name), ws = path.join(dir, "agent-pdoom");
  fs.mkdirSync(path.join(ws, "out", "hf", "hook"), { recursive: true });
  fs.writeFileSync(path.join(ws, "out", "beats.json"), JSON.stringify([{ id: "hook", from: 0, to: 2 }, { id: "proof", from: 2, to: 6 }]));
  fs.writeFileSync(path.join(ws, "out", "hf", "hook", "k1.jpg"), "jpg");
  fs.writeFileSync(path.join(dir, "director.jsonl"), [{ type: "system", subtype: "init", model: "claude-opus-5-5" }, { type: "assistant", message: { content: [{ type: "tool_use", name: "Bash", input: { command: "node run.js judge film" } }] } }].map((l) => JSON.stringify(l)).join("\n"));
  fs.mkdirSync(path.join(dir, "out", "c4"), { recursive: true });
  fs.writeFileSync(path.join(dir, "out", "c4", "verdict-1.json"), JSON.stringify({ overall: 8.7, ai_look: 7.5, pass: true }));
  fs.writeFileSync(path.join(dir, "reel.mp4"), "mp4");
  fs.writeFileSync(path.join(dir, "story-score.json"), JSON.stringify({ overall: 7.5, hook: 8 }));
  fs.writeFileSync(path.join(dir, "calls.json"), JSON.stringify({ totals: { costUsd: 4.25 } }));
  fs.mkdirSync(path.join(ws, "out", "beats", "shared"), { recursive: true });
  fs.writeFileSync(path.join(ws, "out", "beats", "shared", "review-1.md"), "Overall: 5\n");
  fs.writeFileSync(path.join(ws, "out", "beats", "shared", "review-2.md"), "**Overall score:** 6.5 / 10\n");
  const studio = await openStudio({ jobs });
  try {
    const d = jsonOf(await call(studio, `/api/director?job=${name}`));
    assert.deepEqual([d.storyScore, d.look, d.cost, d.rating], [{ overall: 7.5, hook: 8 }, { round: 2, overall: 6.5, panel: "(no panel for this version)" }, 4.25, null], "the scores the page shows");
    assert.deepEqual(d.step.steps.map((x) => x.id), ["idea", "story", "material", "voice", "look", "film", "sound", "done"], "one list of steps, Prep then Build, whatever files the job holds");
    assert.deepEqual(d.lines.map((l) => l.text), ["Started on claude-opus-5-5", "Bash: node run.js judge film"]);
    assert.deepEqual(d.beats, [{ id: "hook", stills: ["agent-pdoom/out/hf/hook/k1.jpg"] }, { id: "proof", stills: [] }]);
    assert.deepEqual([d.film.path, d.verdict.overall], ["reel.mp4", 8.7]);
    assert.equal((await call(studio, "/api/director?job=nope")).status, 404);
  } finally {
    await studio.close();
  }
});

test("studio page: a duration reads whole (never \"1 h 60 min\") and nothing left reads 0 s, never an invented second", () => {
  const page = fs.readFileSync(path.join(__dirname, "..", "lib", "studio", "public", "app.js"), "utf8");
  const src = /  function mins\(ms\) \{[^]*?\n  \}/.exec(page)[0];
  const mins = new Function(`${src}; return mins;`)();
  assert.deepEqual([0, -5000, 45000, 330000, 3599000, 7190000, 7200000, 33720000].map(mins), ["0 s", "0 s", "45 s", "5.5 min", "1 h", "2 h", "2 h", "9 h 22 min"]);
});

test("doctor: its last check's counts are kept for the studio's header chip", () => {
  const doctor = require("../lib/doctor");
  doctor.saveRun([{ level: "PASS" }, { level: "PASS" }, { level: "WARN" }, { level: "FAIL" }], "2026-11-15T01:00:00.000Z");
  assert.deepEqual(doctor.lastRun(), { at: "2026-11-15T01:00:00.000Z", pass: 2, warn: 1, fail: 1 });
});
