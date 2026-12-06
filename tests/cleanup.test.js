require("./_env"); // isolated even when run on its own
const test = require("node:test");
const assert = require("node:assert");
const fs = require("fs");
const path = require("path");
const { removeTree, treeSize, trimWorkspace, lightenJob, isHeavy, keepPosted } = require("../lib/cleanup");

const tmp = () => require("./_fixtures").tmp("cleanup");
const put = (p, bytes = 10) => { fs.mkdirSync(path.dirname(p), { recursive: true }); fs.writeFileSync(p, Buffer.alloc(bytes)); };
const junction = (target, p) => fs.symlinkSync(target, p, process.platform === "win32" ? "junction" : "dir");
// A job folder as indexProduce.js names it: <date>-reel-<slug>-<hash6>.
const JOB = "2026-10-14-reel-bank-b001-r1-0a1b2c";

test("cleanup: a tree is removed without ever reaching through a junction into the shared install", () => {
  const dir = tmp();
  try {
    const shared = path.join(dir, "shared-node_modules");
    put(path.join(shared, "three", "index.js"), 100);
    const ws = path.join(dir, "job", "agent-pdoom");
    put(path.join(ws, "src", "scenes", "hook.ts"), 50);
    junction(shared, path.join(ws, "node_modules"));
    junction(shared, path.join(ws, "src", "deep-link"));
    assert.equal(treeSize(ws), 50, "links are not counted");
    removeTree(path.join(dir, "job"));
    assert.ok(!fs.existsSync(path.join(dir, "job")));
    assert.ok(fs.existsSync(path.join(shared, "three", "index.js")), "the shared install is untouched");
  } finally {
    fs.rmSync(dir, { recursive: true, force: true });
  }
});

test("cleanup: a made reel's workspace keeps its code, notes, the beats' briefs and notes, review sheets, concept stills, fonts and node_modules link (a later render runs); the media and renders go", () => {
  const dir = tmp();
  try {
    const shared = path.join(dir, "shared");
    put(path.join(shared, "x.js"));
    const ws = path.join(dir, "jobs", JOB, "agent-pdoom");
    const kept = ["src/scenes/hook.ts", "src/timeline.ts", "src/look.ts", "out/treatment.md", "out/cues.json", "out/look.json",
      "out/sheet16.png", "out/sheet16-2.png", "out/cuts.png", "out/concept/f0.png", "out/concept/f12.png", "SHELF.md", "LIBRARY.md", "ENGINE.md",
      "public/fonts/Anybody.ttf", "public/data/lyrics.json", "out/beats/b1-hook/brief.md", "out/beats/b1-hook/notes.md"];
    const gone = ["public/media/s1/0001.jpg", "footage/scout-2.mp4", "out/hero.muted.mp4", "out/draft.mp4",
      "out/check/f_0001.png", "out/.before-pass-1/hero.muted.mp4", "refs/pm-first-10-yellow-line-sheet16.jpg", ".vite/deps/three.js"];
    for (const f of kept) put(path.join(ws, f));
    for (const f of gone) put(path.join(ws, f), 1000);
    junction(shared, path.join(ws, "node_modules"));
    // the job's material is hard-linked in: removing the link frees nothing, and the job's copy stays
    put(path.join(dir, "material.jpg"), 1000);
    fs.linkSync(path.join(dir, "material.jpg"), path.join(ws, "public/media/page1-desktop.jpg"));
    assert.equal(trimWorkspace(ws), gone.length * 1000, "hard-linked or linked files are not counted as freed");
    for (const f of kept) assert.ok(fs.existsSync(path.join(ws, f)), `${f} stays`);
    for (const f of [...gone, "footage", ".vite", "out/check"]) assert.ok(!fs.existsSync(path.join(ws, f)), `${f} goes`);
    assert.ok(fs.lstatSync(path.join(ws, "node_modules")).isSymbolicLink() && fs.existsSync(path.join(ws, "node_modules", "x.js")), "the shared install's link stays, never followed");
    assert.ok(fs.existsSync(path.join(shared, "x.js")), "the shared install is untouched");
    assert.ok(fs.existsSync(path.join(dir, "material.jpg")), "the job's material is untouched");
    assert.equal(trimWorkspace(path.join(dir, "missing")), 0);
  } finally {
    fs.rmSync(dir, { recursive: true, force: true });
  }
});

test("cleanup: a folder another process removes between the stat and the listing is gone, not an ENOENT", (t) => {
  const dir = tmp();
  put(path.join(dir, "a", "f.txt"));
  const real = fs.readdirSync;
  t.mock.method(fs, "readdirSync", (p, ...rest) => { if (p === path.join(dir, "a")) { fs.rmSync(p, { recursive: true }); } return real(p, ...rest); });
  assert.doesNotThrow(() => removeTree(path.join(dir, "a")));
  assert.ok(!fs.existsSync(path.join(dir, "a")));
  removeTree(dir);
});

test("cleanup: the factory deletes a folder only through removeTree (every link unlinked, never followed), never with a recursive rm of its own", () => {
  const root = path.join(__dirname, "..");
  const lib = fs.readdirSync(path.join(root, "lib"), { recursive: true }).filter((f) => f.endsWith(".js")).map((f) => path.join("lib", f));
  const files = [...lib.filter((f) => f !== path.join("lib", "cleanup.js")), "run.js"];
  assert.ok(files.includes(path.join("lib", "opus.js")) && files.includes(path.join("lib", "util", "proc.js")), "lib/ and lib/util/ are read");
  for (const f of files) assert.doesNotMatch(fs.readFileSync(path.join(root, f), "utf8"), /\b(rm|rmdir)(Sync)?\([^;\n]*recursive/, f);
});

test("cleanup: a posted job keeps its record (Prep's story and brief, and the receipts too); only a reel job folder under the jobs root is ever stripped", () => {
  const dir = tmp();
  try {
    const jobs = path.join(dir, "jobs");
    const job = path.join(jobs, JOB);
    const record = ["ask.md", "brief.json", "brief.md", "story.md", "story-score.json", "storyboard.json", "caption.txt", "credits.txt", "voice.json", "sound.json", "music.json", "calls.json", "source.md", "cover.jpg", "events.jsonl", "stills"];
    // (the concept stills copied into the job outlive the workspace, so the record keeps its strip)
    put(path.join(jobs, JOB, "stills", "f_0001.00.png"));
    for (const f of [...record.filter((x) => x !== "stills"), "reel.mp4", "reel.video.mp4", "voice.wav", "sfx.wav", "agent.log", "agent-prompt.md", "contact.jpg", "captions.ass", "assets/scout-1.mp4", "assets/assets.json", "agent-pdoom/out/cues.json"]) put(path.join(job, f));
    assert.equal(isHeavy(job), true);
    assert.throws(() => lightenJob(job, { root: dir }), /not a job folder/, "only a job folder directly under the jobs root");
    const shared = path.join(dir, "shared");
    put(path.join(shared, "x.js"));
    assert.throws(() => lightenJob(shared, { root: dir }), /not a job folder/, "never an arbitrary folder a ledger points at");
    // only a reel job's own name: no other kind of folder, and never one without its hash
    for (const name of ["2026-10-09-photos-launch-0a1b2c", "2026-10-14-reel-bank-b001-r1", "2026-10-14-reel-bank-b001-r1-0a1b2c-copy", "reel-bank-b001-r1-0a1b2c"]) {
      put(path.join(jobs, name, "reel.mp4"));
      assert.throws(() => lightenJob(path.join(jobs, name), { root: jobs }), /not a job folder/, name);
      assert.ok(fs.existsSync(path.join(jobs, name, "reel.mp4")), `${name} is untouched`);
    }
    // a reel still held keeps the files it posts with, so the owner can still release it
    lightenJob(job, { root: jobs, keepPosting: true });
    assert.deepEqual(fs.readdirSync(job).sort(), [...record, "contact.jpg", "reel.mp4"].sort());
    assert.equal(isHeavy(job, { keepPosting: true }), false);
    assert.equal(isHeavy(job), true);
    lightenJob(job, { root: jobs });
    assert.deepEqual(fs.readdirSync(job).sort(), [...record].sort());
    assert.equal(isHeavy(job), false);
    assert.equal(lightenJob(path.join(jobs, "missing"), { root: jobs }), 0);
    put(path.join(jobs, "desktop.ini"));
    assert.equal(isHeavy(path.join(jobs, "desktop.ini")), false, "a stray file is no job");
    assert.equal(isHeavy(path.join(jobs, "missing")), false);
  } finally {
    fs.rmSync(dir, { recursive: true, force: true });
  }
});

test("cleanup: a posted reel's film moves to the posted folder before its job is lightened; past the cap the oldest go, the newest always stays", () => {
  const jobs = tmp("posted-jobs");
  const into = path.join(tmp("posted-state"), "posted");
  const job = (name, bytes) => { const d = path.join(jobs, name); fs.mkdirSync(d); fs.writeFileSync(path.join(d, "reel.mp4"), Buffer.alloc(bytes)); return d; };
  const a = job("2026-10-20-reel-a-aaaaaa", 40);
  keepPosted(a, into, 100);
  assert.deepEqual([fs.existsSync(path.join(a, "reel.mp4")), fs.readdirSync(into)], [false, ["2026-10-20-reel-a-aaaaaa.mp4"]]);
  fs.utimesSync(path.join(into, "2026-10-20-reel-a-aaaaaa.mp4"), new Date(Date.now() - 60000), new Date(Date.now() - 60000));
  keepPosted(job("2026-10-21-reel-b-bbbbbb", 50), into, 100);
  assert.deepEqual(fs.readdirSync(into).sort(), ["2026-10-20-reel-a-aaaaaa.mp4", "2026-10-21-reel-b-bbbbbb.mp4"], "under the cap: both");
  keepPosted(job("2026-10-22-reel-c-cccccc", 30), into, 100);
  assert.deepEqual(fs.readdirSync(into).sort(), ["2026-10-21-reel-b-bbbbbb.mp4", "2026-10-22-reel-c-cccccc.mp4"], "past it, the oldest goes");
  // (c stamped as late as d or later, as two posts in one millisecond are: the one just posted still stays)
  fs.utimesSync(path.join(into, "2026-10-22-reel-c-cccccc.mp4"), new Date(Date.now() + 60000), new Date(Date.now() + 60000));
  keepPosted(job("2026-10-23-reel-d-dddddd", 500), into, 100);
  assert.deepEqual(fs.readdirSync(into), ["2026-10-23-reel-d-dddddd.mp4"], "the newest stays even alone over the cap");
  const stray = path.join(tmp("not-a-job"), "reel.mp4");
  fs.writeFileSync(stray, "x");
  keepPosted(path.dirname(stray), into, 100);
  assert.ok(fs.existsSync(stray), "never a folder that is not a job's");
  keepPosted(path.join(jobs, "2026-10-24-reel-gone-eeeeee"), into, 100);
});

test("cleanup: a render that would take the disk under its floor first clears the job's superseded renders, then is refused with the space it needs; the current film, the one put aside, a running render's spool, the code, the beats, the fonts and node_modules stay", () => {
  const { makeRoom, supersededRenders } = require("../lib/cleanup");
  const dir = tmp();
  const shared = path.join(dir, "shared-node_modules");
  put(path.join(shared, "three", "index.js"));
  const ws = path.join(dir, "job", "agent-pdoom");
  const at = (rel) => path.join(ws, rel);
  fs.mkdirSync(ws, { recursive: true });
  junction(shared, at("node_modules"));
  // (a pid no process has: the render that left these was killed)
  const dead = 2 ** 22 + 7;
  const keep = ["out/film-silent.mp4", "out/film-silent.mp4.json", "out/hero.muted.mp4", "out/hero.muted.mp4.json", `out/.spool-${process.pid}/1.rgb`, `out/.hero.muted.${process.pid}.part.mp4`, "out/overlay.mov", "out/cues.json", "src/timeline.ts", "hf/a/index.html", "public/media/hf-a/frame_000001.png", "public/fonts/house.woff2"];
  const superseded = ["out/draft.mp4", "out/draft.mp4.json", "out/take-2.mp4", "out/take-2.mp4.json", `out/.spool-${dead}/1.rgb`, `out/.hero.muted.${dead}.part.mp4`];
  for (const rel of [...keep, ...superseded]) put(at(rel));
  assert.deepEqual(supersededRenders(ws).map((p) => path.relative(ws, p).split(path.sep).join("/")).sort(), ["out/.hero.muted.4194311.part.mp4", "out/.spool-4194311", "out/draft.mp4", "out/draft.mp4.json", "out/take-2.mp4", "out/take-2.mp4.json"]);
  const statfs = fs.statfsSync;
  try {
    fs.statfsSync = () => ({ bavail: 30e9, bsize: 1 });
    assert.equal(makeRoom(ws, 4e9, 25), "", "room enough: nothing is cleared");
    assert.ok(fs.existsSync(at("out/draft.mp4")));
    assert.equal(makeRoom(ws, 4e9, 0), "", "no floor");
    assert.match(makeRoom(ws, 6e9, 25), /^the render needs about 6\.0 GB and the disk that holds .* has 30\.0 GB free, of which the factory keeps 25 GB free \(machine\.minFreeGB\): free 1\.0 GB more on it, then render again$/);
  } finally { fs.statfsSync = statfs; }
  for (const rel of superseded) assert.ok(!fs.existsSync(at(rel)), `${rel}: cleared before the refusal`);
  for (const rel of keep) assert.ok(fs.existsSync(at(rel)), `${rel}: kept`);
  assert.ok(fs.existsSync(path.join(shared, "three", "index.js")), "never through the junction");
  removeTree(dir);
});

test("disk: a spool's cap is its --spool-gb or the room over the floor less its film, whichever is less, divided between the renders running now; a render that died is struck off", () => {
  const disk = require("../lib/util/disk");
  const dir = tmp();
  const renders = path.join(dir, "renders");
  const statfs = fs.statfsSync;
  try {
    fs.statfsSync = () => ({ bavail: 45e9, bsize: 1 });
    assert.equal(disk.spoolShare(dir, { asked: 20e9, minGB: 25 }), 20e9, "room for the whole cap");
    assert.equal(disk.spoolShare(dir, { asked: 20e9, minGB: 25, n: 2 }), 10e9, "two renders: half each");
    assert.equal(disk.spoolShare(dir, { asked: 20e9, minGB: 25, reserve: 8e9 }), 12e9, "the room less the film's own file");
    assert.equal(disk.spoolShare(dir, { asked: 20e9, minGB: 25, reserve: 8e9, own: 3e9 }), 15e9, "its own spool so far counts as room");
    assert.equal(disk.spoolShare(dir, { asked: 20e9, minGB: 50 }), 0, "under the floor: no spool");
  } finally { fs.statfsSync = statfs; }
  put(path.join(renders, String(2 ** 22 + 9)), 0);
  const me = disk.joinRenders(renders);
  const other = disk.joinRenders(renders, process.ppid);
  assert.equal(me.count(), 2, "this render and a running one; the dead one's file removed");
  assert.ok(!fs.existsSync(path.join(renders, String(2 ** 22 + 9))));
  other.release();
  assert.equal(me.count(), 1);
  me.release();
  assert.deepEqual(fs.readdirSync(renders), []);
  removeTree(dir);
});
