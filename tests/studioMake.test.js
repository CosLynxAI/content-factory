// The studio's New reel as a make (lib/studio/server.js makeOf, lib/studio/uploads.js): files uploaded and checked at
// the trust boundary, named by id only, and a reel started as node run.js --make --request <file>, the command line's
// one code path; with no brief, once the idea step picks it (lib/idea.js).
require("./_env");
const test = require("node:test");
const assert = require("node:assert/strict");
const fs = require("node:fs");
const http = require("node:http");
const path = require("node:path");
const { Readable } = require("node:stream");
const { tmp } = require("./_fixtures");
const uploads = require("../lib/studio/uploads");
const make = require("../lib/make");
const control = require("../lib/studio/control");
const { createStudio, MAKES } = require("../lib/studio/server");

const MP4 = Buffer.concat([Buffer.from([0, 0, 0, 0x18]), Buffer.from("ftypisom"), Buffer.alloc(64)]);
const PNG = Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a, 0, 0, 0, 0, 0, 0, 0, 0]);

function send(studio, p, body, { type = "application/json" } = {}) {
  return new Promise((resolve, reject) => {
    const data = Buffer.isBuffer(body) ? body : Buffer.from(JSON.stringify(body));
    const req = http.request({ host: "127.0.0.1", port: studio.port(), path: p, method: "POST", headers: { host: `127.0.0.1:${studio.port()}`, "x-studio-token": "t0ken", "content-type": type, "content-length": data.length } }, (res) => {
      const chunks = [];
      res.on("data", (c) => chunks.push(c));
      res.on("end", () => resolve({ status: res.statusCode, body: JSON.parse(Buffer.concat(chunks).toString("utf8")) }));
    });
    req.on("error", reject);
    req.end(data);
  });
}

test("uploads: kept by their bytes under an id of ours with a plain name, never a path; capped by kind; gone after a day", async () => {
  const got = await uploads.save(Readable.from([MP4]), { kind: "footage", name: "../../evil\\head shot.mp4" });
  assert.match(got.id, /^[a-f0-9]{32}$/);
  assert.equal(got.name, "head_shot.mp4", "a name never climbs out of its folder");
  assert.equal(uploads.pathOf(got.id), path.join(uploads.DIR, got.id, "head_shot.mp4"));
  assert.ok(uploads.isUpload(uploads.pathOf(got.id)));
  for (const bad of ["../state", "x".repeat(32), "", null]) assert.equal(uploads.pathOf(bad), null, String(bad));
  assert.equal((await uploads.save(Readable.from([PNG]), { kind: "footage", name: "logo.png" })).kind, "picture");
  await assert.rejects(uploads.save(Readable.from([PNG]), { kind: "example", name: "a.png" }), /an example is a video/);
  await assert.rejects(uploads.save(Readable.from([Buffer.from("#!/bin/sh\nrm -rf /\n")]), { kind: "footage", name: "run.sh" }), /footage is a video .* or a picture/);
  await assert.rejects(uploads.save(Readable.from([MP4]), { kind: "script", name: "a.mp4" }), /kind is footage, capture, example or brand/);
  // (the recordings are one set in one folder: later files name the first one's id; a made-up set id starts a new folder)
  const first = await uploads.save(Readable.from([MP4]), { kind: "capture", name: "one.mp4" });
  const second = await uploads.save(Readable.from([PNG]), { kind: "capture", name: "two.png", set: first.id });
  assert.equal(second.id, first.id);
  assert.deepEqual(fs.readdirSync(uploads.folderOf(first.id)).sort(), ["one.mp4", "two.png"]);
  assert.ok(uploads.isSet(uploads.folderOf(first.id)) && !uploads.isSet(path.dirname(uploads.DIR)));
  assert.notEqual((await uploads.save(Readable.from([MP4]), { kind: "capture", name: "x.mp4", set: "f".repeat(32) })).id, "f".repeat(32));
  assert.equal(uploads.folderOf("../state"), null);
  await assert.rejects(uploads.save(Readable.from([Buffer.from("not a video")]), { kind: "capture", name: "n.txt", set: first.id }), /a recording is a video/);
  assert.equal(fs.readdirSync(uploads.folderOf(first.id)).length, 2, "a refused recording leaves the set as it was");
  uploads.drop(first.id);
  assert.match(uploads.refuse("example", 600 * 1024 ** 2), /500 MB at most/);
  assert.equal(fs.readdirSync(uploads.DIR).length, 3, "a refused file leaves nothing behind");
  // (a pinned upload file keeps its folder, which is what the sweep reads: a queued reel older than a day keeps its footage)
  const [aged, pinned] = fs.readdirSync(uploads.DIR);
  const old = new Date(Date.now() - uploads.KEEP_MS - 5000);
  for (const id of [aged, pinned]) fs.utimesSync(path.join(uploads.DIR, id), old, old);
  uploads.pin(uploads.pathOf(pinned));
  assert.equal(uploads.sweep(), 1, "the unpinned upload went");
  assert.ok(uploads.pathOf(pinned));
  assert.equal(uploads.sweep(Date.now() + uploads.KEEP_MS + 1000), 2);
});

test("studio New reel: files by upload id, examples by id or link, a frame and a length make a make request, written by its id after its check; a bad one is said and never written", async (tt) => {
  const started = [];
  const studio = createStudio({ token: "t0ken", jobs: tmp("jobs"), tickMs: 60000, spawnRun: (onExit, o) => { started.push(o); return 999999; }, research: () => assert.fail("a New reel with a brief starts no idea step") });
  await studio.listen(0);
  tt.after(() => studio.close());
  const up = await send(studio, `/api/upload?kind=footage&name=head.mp4`, MP4, { type: "application/octet-stream" });
  assert.equal(up.status, 200);
  assert.equal((await send(studio, `/api/upload?kind=example&name=a.png`, PNG, { type: "application/octet-stream" })).status, 400);
  const r = await send(studio, "/api/reel", { brief: "how the dashboard shows revenue", app: "http://localhost:3000", form: "product", footage: [up.body.id], examples: ["https://www.instagram.com/reel/abc/"], frame: "16:9", seconds: 30, goal: "sign-ups" });
  assert.equal(r.status, 200, JSON.stringify(r.body));
  const o = started.at(-1);
  const req = make.requestOf(make.rawOf(["--request", o.make]));
  assert.deepEqual([req.brief, req.app, req.form, req.footage, req.examples, req.frame, req.seconds, req.goal], ["how the dashboard shows revenue", "http://localhost:3000", "product", [uploads.pathOf(up.body.id)], ["https://www.instagram.com/reel/abc/"], "16:9", 30, "sign-ups"]);
  assert.equal(path.basename(o.make), `${req.id}.json`, "one file a request, by its id: the make's folder is state/makes/<id>");
  // (a path, a made-up id, a bad length or an unknown form never reaches a make, nor a file)
  const before = fs.readdirSync(MAKES).length;
  for (const [body, why] of [[{ footage: ["C:/Windows/win.ini"] }, /a file is gone/], [{ examples: ["../../secret.mp4"] }, /a file is gone/], [{ brief: "x", seconds: 400 }, /6-180/], [{ brief: "x", frame: "21:9" }, /^The frame is one of/], [{ brief: "x", form: "sitcom" }, /^The form is one of/], [{ url: "ftp://x" }, /^The page address/], [{ brief: "x", market: [{ url: "not a link", why: "w" }] }, /^Each market reel is/]]) {
    const bad = await send(studio, "/api/reel", body);
    assert.deepEqual([bad.status, why.test(bad.body.error)], [400, true], JSON.stringify(bad.body));
  }
  assert.equal(fs.readdirSync(MAKES).length, before, "checked before anything is written");
  // (Everyone, "all": every audience at once, on a make's request)
  await send(studio, "/api/reel", { brief: "the launch film", audience: "all" });
  assert.equal(make.requestOf(make.rawOf(["--request", started.at(-1).make])).audience, "all");
  // (the market reels the film takes after ride in the request, checked as any make's)
  await send(studio, "/api/reel", { brief: "the launch film", market: [{ url: "https://www.instagram.com/reel/AAA/", why: "its hook" }] });
  assert.deepEqual(make.requestOf(make.rawOf(["--request", started.at(-1).make])).market, [{ url: "https://www.instagram.com/reel/AAA/", why: "its hook" }]);
  control.unqueue();
  // (a day on, the request files go, but the one a queued reel still names)
  const requests = fs.readdirSync(MAKES).map((f) => path.join(MAKES, f));
  assert.ok(requests.length >= 1);
  assert.equal(uploads.sweep(Date.now() + uploads.KEEP_MS + 1000, MAKES, requests[0]), requests.length - 1);
  assert.deepEqual(fs.readdirSync(MAKES).map((f) => path.join(MAKES, f)), [requests[0]]);
});

test("New reel with no brief: the idea step picks the reel first (its research session injected here, never run), its pick laid on the owner's fields, its make queued once the session ends with a complete request", async (tt) => {
  const idea = require("../lib/idea");
  const started = [], sessions = [];
  let finish;
  const research = (dir) => { sessions.push(dir); return new Promise((r) => { finish = r; }); };
  const studio = createStudio({ token: "t0ken", jobs: tmp("jobs-pick"), tickMs: 60000, spawnRun: (onExit, o) => { started.push(o); return 999999; }, research });
  await studio.listen(0);
  tt.after(() => studio.close());
  control.unqueue();
  const r = await send(studio, "/api/reel", { form: "showreel", goal: "spring sale" });
  assert.deepEqual([r.status, r.body.picking, sessions.length, started.length], [202, true, 1, 0], JSON.stringify(r.body));
  const task = sessions[0];
  const ask = JSON.parse(fs.readFileSync(path.join(task, idea.ASK), "utf8"));
  assert.deepEqual([ask.form, ask.goal, /^[0-9a-f]{10}$/.test(ask.id)], ["showreel", "spring sale", true]);
  assert.match(fs.readFileSync(path.join(task, "task.md"), "utf8"), /Pick the next reel/);
  // (the factory is busy while it picks: another empty start is refused in words, never queued)
  const again = await send(studio, "/api/reel", {});
  assert.deepEqual([again.status, /research session is running/.test(again.body.error)], [409, true], JSON.stringify(again.body));
  // (what `idea` prints, as data: the owner's ask so far, the channel, the recent reels, the answer's shape)
  const shown = idea.task(task);
  for (const part of [/THE OWNER'S ASK SO FAR[\s\S]*"form": "showreel"/, /THE CHANNEL: [^\n]*<<<CHANNEL-/, /THE RECENT REELS/, /node run\.js idea record <its file>/]) assert.match(shown, part);
  // (idea record: no why, or a page for a title, is refused; the owner's form stands over the agent's)
  assert.throws(() => idea.record({ idea: "x", title: "y" }, task), /no why/);
  assert.throws(() => idea.record({ idea: "x", why: "y", title: "https://acme.example/sale" }, task), /The title is a page's address/);
  const pick = { idea: "The spring sale ends at midnight in one time zone only", title: "The midnight cutoff", why: "the week's top question in the market research", form: "explainer", audience: "builders", picks: { audience: "the one audience with no reel this month" }, show: [{ what: "the sale's countdown page", from: "https://acme.example/sale" }] };
  const { r: got, file } = idea.record(pick, task);
  assert.deepEqual([got.id, got.title, got.form, got.audience, got.goal], [ask.id, "The midnight cutoff", "showreel", "builders", "spring sale"]);
  assert.deepEqual([got.picks.idea, got.picks.form, got.picks.audience], ["the week's top question in the market research", undefined, "the one audience with no reel this month"]);
  assert.equal(file, path.join(MAKES, `${ask.id}.json`));
  assert.equal(control.queued(), null, "queued only once its session ends");
  control.queue({ make: "another.json" });
  finish(0);
  await new Promise((r) => setTimeout(r, 50));
  assert.equal(control.queued()?.make, "another.json", "another reel queued first keeps its place");
  control.unqueue();
  studio.tick();
  const went = control.queued()?.make || started.at(-1)?.make;
  assert.equal(went, file, "the picked reel follows once that one has gone");
  control.unqueue();
  control.queue({ make: file });
  const queuedReq = make.requestOf(make.rawOf(["--request", control.queued().make]), { channel: require("../config").channel });
  assert.ok(queuedReq.idea && !/^https?:/.test(queuedReq.title), "a complete request, its title in words");
  control.unqueue();
});

test("the schedule is off by default: the tick never starts an idea step; once set, it is due only after its days with no reel made and no idea step begun", async (tt) => {
  const checkpoints = require("../lib/checkpoints"), idea = require("../lib/idea");
  assert.equal(checkpoints.settings().reelEvery, 0);
  const studio = createStudio({ token: "t0ken", jobs: tmp("jobs-sched"), tickMs: 60000, spawnRun: () => assert.fail("nothing starts"), research: () => assert.fail("off: no idea step") });
  await studio.listen(0);
  tt.after(() => studio.close());
  studio.tick();
  assert.equal(idea.due(0), false);
  assert.match(checkpoints.change({ reelEvery: 61 }), /reelEvery is a whole number of days from 0 \(off\) to 60/);
  fs.writeFileSync(idea.STAMP, JSON.stringify({ at: new Date().toISOString() }));
  assert.equal(idea.due(3), false, "an idea step just began");
  assert.equal(idea.due(3, Date.now() + 4 * 864e5), true, "three days on with no reel made, it is due");
  fs.writeFileSync(idea.STAMP, JSON.stringify({ at: new Date().toISOString(), failed: true }));
  assert.deepEqual([idea.due(3, Date.now() + 0.5 * 864e5), idea.due(3, Date.now() + 1.1 * 864e5)], [false, true], "a step that recorded no reel is tried again a day later");
});

test("the CLI and the studio share one request: --request reads the same fields, checked the same, with the campaign's goal and audience", () => {
  const file = path.join(tmp("request"), "make.json");
  fs.writeFileSync(file, JSON.stringify({ brief: "a launch film", url: "https://acme.example", frame: "9:16", seconds: 45, footage: ["clips"], examples: ["https://youtu.be/x"], goal: "trials", audience: "founders" }));
  const r = make.requestOf(make.rawOf(["--request", file]));
  assert.deepEqual([r.brief, r.url, r.frame, r.seconds, r.footage, r.examples, r.goal, r.audience], ["a launch film", "https://acme.example", "9:16", 45, [path.resolve("clips")], ["https://youtu.be/x"], "trials", "founders"]);
  fs.writeFileSync(file, JSON.stringify({ footage: ["a.mp4"], seconds: 5 }));
  assert.throws(() => make.requestOf(make.rawOf(["--request", file])), /6-180/);
  fs.writeFileSync(file, "not json");
  assert.throws(() => make.rawOf(["--request", file]), /is not a make request/);
});

test("studio Resume: only a paused reel resumes, as node run.js --resume <job>; one the plan window paused resumes by itself when the window resets (up to 3 times), one the owner stopped never does", async (tt) => {
  const queue = require("../lib/queue");
  const jobs = tmp("jobs-resume");
  const job = (name, patch) => { const dir = path.join(jobs, name); fs.mkdirSync(dir, { recursive: true }); queue.add({ key: `reel:director:${name}`, id: name, format: "reel", title: name, dir, ...patch }); return dir; };
  const making = job("2026-11-12-reel-still-making", { status: "making" });
  const stopped = job("2026-11-12-reel-stopped", { status: "paused", pausedBy: "stop", resumeAt: null });
  const started = [];
  const studio = createStudio({ token: "t0ken", jobs, tickMs: 60000, namingDue: () => false, research: async () => {}, spawnRun: (onExit, o) => { started.push(o); return 999999; } });
  await studio.listen(0);
  tt.after(() => studio.close());
  assert.equal((await send(studio, "/api/resume", { job: path.basename(making) })).status, 404);
  assert.equal((await send(studio, "/api/resume", { job: "../escape" })).status, 404);
  const r = await send(studio, "/api/resume", { job: path.basename(stopped) });
  assert.deepEqual([r.status, r.body.started], [200, true]);
  assert.equal(started.pop().resume, stopped);
  // (the tick: a window pause whose reset has passed starts by itself; the owner's stop and a later reset wait)
  const later = job("2026-11-12-reel-window-later", { status: "paused", pausedBy: "window", resumeAt: new Date(Date.now() + 3600e3).toISOString() });
  const due = job("2026-11-12-reel-window-due", { status: "paused", pausedBy: "window", resumeAt: new Date(Date.now() - 1000).toISOString() });
  const again = job("2026-11-12-reel-window-again", { status: "paused", pausedBy: "window", resumes: 3, resumeAt: new Date(Date.now() - 1000).toISOString() });
  const ticking = createStudio({ token: "t0ken", jobs, tickMs: 50, namingDue: () => false, research: async () => {}, spawnRun: (onExit, o) => { started.push(o); return 999999; } });
  await ticking.listen(0);
  tt.after(() => ticking.close());
  const deadline = Date.now() + 10000;
  while (!started.length && Date.now() < deadline) await new Promise((res) => setTimeout(res, 50));
  assert.equal(started[0]?.resume, due);
  assert.ok(!started.some((o) => [later, stopped, making, again].includes(o.resume)), "a film the studio already resumed 3 times waits for the owner");
});
