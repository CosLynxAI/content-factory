require("./_env"); // isolated even when run on its own
// Review packs (lib/review.js: STD-12a), more than one brand in a studio (lib/channels.js: STD-12b) and the studio's
// endpoints for them: nothing leaves the machine.
const test = require("node:test");
const assert = require("node:assert/strict");
const fs = require("fs");
const http = require("http");
const path = require("path");
const { tmp } = require("./_fixtures");
const config = require("../config");
const zip = require("../lib/util/zip");
const review = require("../lib/review");
const { ffmpeg } = require("../lib/util/media");
const { createStudio } = require("../lib/studio/server");

const JOB = "2026-10-30-reel-demo-0a1b2c";
/** One entry of a pack's zip, read by extracting it alone. */
const entry = (file, name) => { const d = tmp("unzip"); zip.read(file, d, { keep: (n) => n === name }); return fs.readFileSync(path.join(d, name)); };
/** A job with a real (tiny) film, its cover and caption, as a finished reel has them. */
function job(root = tmp("review")) {
  const dir = path.join(root, JOB);
  fs.mkdirSync(dir, { recursive: true });
  const film = path.join(dir, "reel.mp4");
  ffmpeg(["-y", "-f", "lavfi", "-i", "testsrc=size=160x284:rate=10:duration=1", "-f", "lavfi", "-i", "sine=duration=1", "-shortest", "-pix_fmt", "yuv420p", film], { timeoutMs: 60000 });
  for (const f of ["cover.jpg"]) ffmpeg(["-y", "-f", "lavfi", "-i", "testsrc=size=160x284:rate=1:duration=1", "-frames:v", "1", path.join(dir, f)], { timeoutMs: 30000 });
  fs.writeFileSync(path.join(dir, "caption.txt"), "a caption");
  return { root, dir };
}
const people = [{ name: "Ana", role: "founder", required: true }, { name: "Ben", role: "legal", required: true }, { name: "Cy", role: "design", required: false }];

test("a pack: a zip with light copies, a manifest and a page that plays them; a notes file brings a reviewer's notes and decision back, attributed, once", async () => {
  const { dir } = job();
  const st = review.share(dir, { checkpoint: "film", title: "The film", reviewers: people });
  assert.deepEqual(st.missing, ["Ana (founder)", "Ben (legal)"], "the required reviewers are awaited");
  assert.deepEqual(review.awaited(dir, "film"), ["Ana (founder)", "Ben (legal)"]);
  assert.deepEqual(review.awaited(dir, "treatment"), [], "a pack holds its own checkpoint only");
  const names = zip.list(path.join(dir, st.zip)).entries.map((e) => e.name).sort();
  assert.deepEqual(names, ["caption.txt", "cover.jpg", "film.mp4", "index.html", "manifest.json"]);
  const manifest = JSON.parse(entry(path.join(dir, st.zip), "manifest.json"));
  assert.deepEqual(manifest.items.map((i) => [i.kind, i.file]), [["film", "film.mp4"], ["frame", "cover.jpg"], ["text", "caption.txt"]]);
  assert.match(entry(path.join(dir, st.zip), "index.html").toString(), /<video controls[^>]*src="film\.mp4"/);
  assert.ok(!/\\|:\//.test(JSON.stringify(manifest.items.map((i) => i.file))), "no path in a pack");
  const file = { name: "ana", pack: st.pack, decision: "approve", notes: [{ at: 0.5, text: "tighten the start" }, { text: "" }] };
  assert.equal(review.importNotes(dir, file), 1);
  assert.equal(review.importNotes(dir, file), 0, "the same file twice adds nothing");
  assert.deepEqual(review.state(dir).notes, [{ by: "Ana", role: "founder", at: 0.5, text: "tighten the start" }], "kept in review.json, attributed");
  assert.equal(review.state(dir).ok, false, "Ben has not approved");
  assert.throws(() => review.importNotes(dir, { name: "Zed", pack: st.pack, notes: [] }), /not one of the pack's reviewers/);
  assert.throws(() => review.importNotes(dir, { name: "Ana", pack: "deadbeefdeadbeef", decision: "approve", notes: [] }), /another share/, "notes from an older pack never approve this one");
  assert.throws(() => review.importNotes(dir, { name: "Ben", decision: "approve", notes: [] }), /another share/, "a notes file with no pack is refused too");
  review.importNotes(dir, { name: "Ben", pack: st.pack, decision: "approve", notes: [] });
  assert.equal(review.state(dir).ok, true);
  assert.deepEqual(review.awaited(dir, "film"), []);
  review.withdraw(dir);
  assert.equal(review.state(dir), null);
  assert.ok(!fs.existsSync(path.join(dir, "review")), "its copies go with it");
  assert.throws(() => review.share(dir, { checkpoint: "film", title: "x", reviewers: [] }), /name at least one reviewer/);
  assert.throws(() => review.share(dir, { checkpoint: "film", title: "x", reviewers: [{ name: "A" }, { name: "a" }] }), /a name of their own/);
});

// ---- the studio's endpoints ----------------------------------------------------------------------------------------
async function openStudio(jobs) {
  const studio = createStudio({ token: "t0ken", jobs, spawnRun: () => 999999 });
  await studio.listen(0);
  return studio;
}
const call = (studio, p, body = null) => new Promise((resolve, reject) => {
  const data = body ? JSON.stringify(body) : null;
  const req = http.request({ host: "127.0.0.1", port: studio.port(), path: p, method: data ? "POST" : "GET", headers: { host: `127.0.0.1:${studio.port()}`, "x-studio-token": "t0ken", ...(data ? { "content-type": "application/json", "content-length": Buffer.byteLength(data) } : {}) } }, (res) => {
    const chunks = [];
    res.on("data", (c) => chunks.push(c));
    res.on("end", () => resolve({ status: res.statusCode, body: JSON.parse(Buffer.concat(chunks).toString("utf8") || "{}") }));
  });
  req.on("error", reject);
  req.end(data);
});

test("the studio: a pack is shared at the open wait and read back; an approval waits for the required reviewers unless the owner goes on; their approvals answer that wait only", async () => {
  const { root, dir } = job();
  const studio = await openStudio(root);
  const checkpoints = require("../lib/checkpoints");
  const wait = "film-0123456789ab";
  const waitLine = (id) => `${JSON.stringify({ kind: "wait", step: "C4", checkpoint: "film", choices: ["done", "fix"], t: new Date().toISOString(), wait: id })}\n`;
  const approveAll = async (pack) => { for (const name of ["Ana", "Ben"]) await call(studio, "/api/review", { job: JOB, action: "import", file: { name, pack, decision: "approve", notes: [] } }); };
  try {
    assert.equal((await call(studio, `/api/review?job=${JOB}`)).body.state, null);
    assert.equal((await call(studio, "/api/review", { job: JOB, action: "share", checkpoint: "oops", reviewers: people })).status, 400);
    fs.writeFileSync(path.join(dir, "events.jsonl"), waitLine(wait));
    const shared = await call(studio, "/api/review", { job: JOB, action: "share", checkpoint: "film", title: "The film", reviewers: people });
    assert.equal(shared.status, 200, JSON.stringify(shared.body));
    const pack = shared.body.state.pack;
    assert.deepEqual(shared.body.state.missing, ["Ana (founder)", "Ben (legal)"]);
    assert.equal(shared.body.state.wait, wait, "bound to the wait open at the film");
    const held = await call(studio, "/api/decide", { job: JOB, wait, choice: "done" });
    assert.equal(held.status, 409);
    assert.deepEqual(held.body.awaiting, ["Ana (founder)", "Ben (legal)"]);
    assert.equal(fs.existsSync(checkpoints.fileOf(dir, wait)), false, "nothing is decided");
    const bad = await call(studio, "/api/review", { job: JOB, action: "import", file: { name: "Nobody" } });
    assert.equal(bad.status, 400);
    await call(studio, "/api/review", { job: JOB, action: "import", file: { name: "Ana", pack, decision: "approve", notes: [{ at: 1, text: "ok" }] } });
    assert.equal(fs.existsSync(checkpoints.fileOf(dir, wait)), false, "one of two is not all");
    const done = await call(studio, "/api/review", { job: JOB, action: "import", file: { name: "Ben", pack, decision: "approve", notes: [] } });
    assert.equal(done.body.state.ok, true);
    const decided = JSON.parse(fs.readFileSync(checkpoints.fileOf(dir, wait), "utf8"));
    assert.deepEqual([decided.choice, decided.by], ["done", "stakeholders"], "the run goes on by itself");
    // (the owner may go on without them: another pack, the same wait)
    fs.rmSync(path.join(dir, "decisions"), { recursive: true });
    await call(studio, "/api/review", { job: JOB, action: "share", checkpoint: "film", title: "The film", reviewers: people });
    assert.equal((await call(studio, "/api/decide", { job: JOB, wait, choice: "done" })).status, 409);
    const over = await call(studio, "/api/decide", { job: JOB, wait, choice: "done", override: true });
    assert.equal(over.status, 200);
    assert.equal(over.body.by, "owner");
    // (the film asked again: the earlier wait's pack, all its approvals in, never answers the new round)
    const next = "film-ba9876543210";
    fs.appendFileSync(path.join(dir, "events.jsonl"), waitLine(next));
    await approveAll(pack);
    assert.equal(fs.existsSync(checkpoints.fileOf(dir, next)), false, "a pack shared at an earlier wait approves nothing now");
    assert.equal((await call(studio, "/api/decide", { job: JOB, wait, choice: "done", override: true })).status, 409, "a tab on the earlier wait is turned away");
    assert.equal((await call(studio, "/api/review", { job: JOB, action: "withdraw" })).body.state, null);
  } finally { await studio.close(); }
});

test("the studio: what a kept reel hands over, its project, the job's deletion; the brands a studio holds, switched and added only while idle", async () => {
  const { root, dir } = job();
  fs.writeFileSync(path.join(dir, "captions.srt"), "1\n00:00:00,000 --> 00:00:01,000\nhi\n");
  const studio = await openStudio(root);
  try {
    const got = (await call(studio, `/api/downloads?job=${JOB}`)).body;
    assert.deepEqual(got.files.map((f) => f.file), ["reel.mp4", "cover.jpg", "caption.txt", "captions.srt"]);
    assert.equal(got.project, false, "no workspace, no project to make");
    assert.equal((await call(studio, "/api/project", { job: JOB })).status, 409);
    assert.equal((await call(studio, "/api/job/delete", { job: "no-such-job" })).status, 404);
    assert.equal((await call(studio, "/api/job/delete", { job: JOB })).body.deleted, true);
    assert.equal(fs.existsSync(dir), false);
    // (no channel file in the tests: nothing to park, and nothing is changed)
    assert.equal((await call(studio, "/api/channels", { action: "add" })).status, 400);
    assert.equal((await call(studio, "/api/channels", { action: "switch", id: "nope" })).status, 400);
    assert.deepEqual((await call(studio, "/api/channels")).body.brands, []);
  } finally { await studio.close(); }
});

test("brands: two parked brands with byte-identical files never swap ids: the switch is the second's once it is done", () => {
  const channelFile = require("../lib/channelFile");
  const channels = require("../lib/channels");
  const root = tmp("brands-twin");
  const file = path.join(root, "channel.json");
  const wasEnv = process.env.FACTORY_CHANNEL_FILE, wasChannel = structuredClone(config.channel), wasTopics = structuredClone(config.topics);
  process.env.FACTORY_CHANNEL_FILE = file;
  try {
    channelFile.write({ channel: { ...wasChannel, name: "Acme Co" }, topics: wasTopics }, file);
    channelFile.apply(config, file);
    fs.mkdirSync(path.join(root, "channels"), { recursive: true });
    fs.copyFileSync(file, path.join(root, "channels", "twin-co.json"));
    assert.equal(channels.currentId(), "acme-co");
    channels.switchTo("twin-co");
    assert.equal(channels.currentId(), "twin-co");
    assert.deepEqual(channels.list().map((b) => [b.id, b.current]), [["twin-co", true], ["acme-co", false]]);
  } finally {
    process.env.FACTORY_CHANNEL_FILE = wasEnv;
    config.channel = wasChannel;
    config.topics = wasTopics;
    channelFile.apply(config, channelFile.fileOf());
  }
});

test("brands: switching parks the current channel and brings the other, each keeping its own reels; a new brand leaves none to be set up", () => {
  const channelFile = require("../lib/channelFile");
  const channels = require("../lib/channels");
  const queue = require("../lib/queue");
  const root = tmp("brands");
  const file = path.join(root, "channel.json");
  const wasEnv = process.env.FACTORY_CHANNEL_FILE, wasChannel = structuredClone(config.channel), wasTopics = structuredClone(config.topics);
  process.env.FACTORY_CHANNEL_FILE = file;
  try {
    channelFile.write({ channel: { ...wasChannel, name: "Acme Co" }, topics: wasTopics }, file);
    channelFile.write({ channel: { ...wasChannel, name: "Beta Labs" }, topics: wasTopics }, path.join(root, "beta.json"));
    channelFile.apply(config, file);
    assert.deepEqual(channels.list(), [{ id: "acme-co", name: "Acme Co", current: true }]);
    queue.add({ key: "t:acme:reel", id: "acme", format: "reel", status: "rendered", upload: [], dir: root });
    assert.equal(queue.load().items.find((i) => i.id === "acme").brand, "acme-co", "a reel is made for the brand the studio is");
    fs.mkdirSync(path.join(root, "channels"), { recursive: true });
    fs.copyFileSync(path.join(root, "beta.json"), path.join(root, "channels", "beta-labs.json"));
    assert.deepEqual(channels.list().map((b) => [b.id, b.name, b.current]), [["acme-co", "Acme Co", true], ["beta-labs", "Beta Labs", false]]);
    channels.switchTo("beta-labs");
    assert.equal(config.channel.name, "Beta Labs");
    assert.deepEqual(channels.list().map((b) => [b.id, b.current]), [["beta-labs", true], ["acme-co", false]], "Acme is parked, not lost");
    assert.equal(channels.currentId(), "beta-labs");
    // (a rename never moves a brand's reels)
    channelFile.write({ channel: { ...config.channel, name: "Beta Labs Renamed" }, topics: wasTopics }, file);
    channelFile.refresh(config);
    assert.equal(channels.currentId(), "beta-labs");
    channels.switchTo("acme-co");
    assert.equal(config.channel.name, "Acme Co");
    channels.add();
    assert.equal(fs.existsSync(file), false, "a new brand starts with no channel");
    assert.deepEqual(channels.list().map((b) => b.id).sort(), ["acme-co", "beta-labs"].sort());
    assert.throws(() => channels.switchTo("../x"), /no such brand/);
  } finally {
    process.env.FACTORY_CHANNEL_FILE = wasEnv;
    config.channel = wasChannel;
    config.topics = wasTopics;
    channelFile.apply(config, channelFile.fileOf());
  }
});
