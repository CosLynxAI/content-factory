// The library's recipes (lib/recipes.js, through lib/store.js). Another creator's film is downloaded while the
// downloadFilms switch is on and its recipe names a download: its video kept and its frames made from it; else, and
// where a site walls the download off, it is watched: a run queues what it has not watched yet and never waits, and the
// background viewer (lib/filmView.js) makes each frame file from the frames at its moments. Each made file is checked
// against what the recipe measures (seconds, frames, size, a perceptual print; never a byte hash), recorded, made again
// only when its recipe changes; a source that is gone, or that now shows something else, marks the recipe unavailable
// (never a failed run), a passing failure does not. A trending track is downloaded for a film that is no ad. The
// watching and the downloads are stand-ins working on local test files with ffmpeg; no browser, no network, no yt-dlp.
require("./_env"); // isolated even when run on its own
const test = require("node:test");
const assert = require("node:assert/strict");
const fs = require("node:fs");
const path = require("node:path");
const { spawnSync } = require("node:child_process");

const recipes = require("../lib/recipes");
const store = require("../lib/store");
const filmView = require("../lib/filmView");
const { tmp, hasFfmpeg } = require("./_fixtures");
const { probe } = require("../lib/util/media");

const ff = (...a) => assert.equal(spawnSync("ffmpeg", ["-v", "error", "-y", ...a]).status, 0, a.join(" "));
const SRC = "https://prompt-motion.com/test-123";

/** A 4 s 9:16 test film at `file` (`pattern`: what ffmpeg's lavfi draws). */
function film(file, pattern = "testsrc2=s=180x320:r=25:d=4") {
  ff("-f", "lavfi", "-i", pattern, "-t", "4", "-c:v", "libx264", "-pix_fmt", "yuv420p", file);
  return file;
}

/** A film recipe measured from `video`, as scripts/make-recipes.js measures the owner's copy (its frames made by ffmpeg). */
async function recipeFor(video, work, { strip = null } = {}) {
  const p = probe(video);
  const r = { source: SRC, get: "view", seconds: Number(p.seconds.toFixed(2)), size: `${p.width}x${p.height}`, files: {} };
  const made = { "contact.jpg": recipes.makeContact(video, path.join(work, "c.jpg"), "opening", p.seconds), "sheet16.jpg": recipes.makeSheet(video, path.join(work, "s.jpg"), p.seconds), "hook.jpg": recipes.makeHook(video, path.join(work, "h.jpg"), true) };
  for (const [n, f] of Object.entries(made)) r.files[n] = { ...(n === "contact.jpg" ? { how: "opening" } : {}), size: recipes.sizeOf(f), print: await recipes.imagePrint(f) };
  if (strip) {
    const name = recipes.stripName(...strip);
    const t = recipes.tilesOf(name, { ...r, files: {} });
    const out = path.join(work, name);
    ff(...t.at.flatMap((s) => ["-ss", s.toFixed(3), "-i", video]), "-filter_complex", `${t.at.map((_, k) => `[${k}:v]scale=${t.w}:${t.h},setsar=1[f${k}]`).join(";")};[f0][f1][f2][f3]xstack=inputs=4:layout=0_0|w0_0|0_h0|w0_h0`, "-frames:v", "1", out);
    r.files[name] = { size: recipes.sizeOf(out), print: await recipes.imagePrint(out) };
  }
  return r;
}

/** recipes.io.frames standing in for the watching: each moment's frame of `video`, as the browser would show it. */
function fakeWatch(video, { fail = null } = {}) {
  const calls = [];
  const was = recipes.io.frames;
  recipes.io.frames = async (source, moments, aspect) => {
    calls.push({ source, n: moments.length, aspect });
    if (fail) throw fail;
    const out = new Map();
    for (const m of moments) {
      const t = Math.max(0, Math.round(m.t * 1000) / 1000);
      if (!out.has(t)) out.set(t, spawnSync("ffmpeg", ["-v", "error", "-ss", String(t), "-i", video, "-frames:v", "1", "-f", "image2pipe", "-vcodec", "mjpeg", "-q:v", "3", "pipe:1"], { maxBuffer: 1e8 }).stdout);
    }
    return out;
  };
  return { calls, restore: () => { recipes.io.frames = was; } };
}

test("recipes: a frame file a lock holds for a moment (an antivirus on a new file, EBUSY) is written when it lets go, never 'unable to open for write'", async (t) => {
  const out = path.join(tmp("recipe-busy"), "contact.jpg");
  const real = fs.writeFileSync;
  let locked = 2;
  t.mock.method(fs, "writeFileSync", (p, ...rest) => { if (p === out && locked-- > 0) throw Object.assign(new Error("EBUSY: resource busy or locked"), { code: "EBUSY" }); return real(p, ...rest); });
  const px = await require("sharp")({ create: { width: 4, height: 4, channels: 3, background: "#808080" } }).jpeg().toBuffer();
  await recipes.compose([px, px, px, px], { cols: 2, rows: 2, w: 4, h: 4 }, out);
  assert.equal(locked, -1, "it was refused twice, then written");
  assert.equal((await require("sharp")(out).metadata()).width, 8);
});

test("recipes: a library path finds the recipe that makes it; an edit to a recipe is a new id; library/recipes.json watches every film and names its download", () => {
  const items = { "videos/a/": { source: SRC, get: "view", seconds: 4, files: { "contact.jpg": {}, "hook.jpg": {} } }, "repos/r/": { source: "https://github.com/o/r", commit: "abc1234" }, "sources/r/01.jpg": { from: "videos/a/", get: "view", at: 1 } };
  assert.deepEqual(recipes.recipeOf("videos/a/hook.jpg", items)?.[0], "videos/a/");
  assert.equal(recipes.recipeOf("videos/a/sheet16.jpg", items), null, "a film's recipe makes only the files it lists");
  assert.equal(recipes.recipeOf("videos/a/video.mp4", items), null, "no video without a download");
  const dl = { ...items["videos/a/"], download: { source: SRC, get: "yt-dlp" } };
  assert.deepEqual(recipes.recipeOf("videos/a/video.mp4", { "videos/a/": dl })?.[0], "videos/a/", "a downloaded film's video is its recipe's");
  assert.deepEqual(recipes.outputs("videos/a/", dl), ["videos/a/contact.jpg", "videos/a/hook.jpg", "videos/a/video.mp4"]);
  require("./_env").withConfig({ "switches.downloadFilms": false }, () => assert.deepEqual(recipes.outputs("videos/a/", dl), ["videos/a/contact.jpg", "videos/a/hook.jpg"], "switched off: frames only"));
  assert.equal(recipes.idOf(dl), recipes.idOf(items["videos/a/"]), "how a film is had changes none of its files");
  assert.equal(recipes.recipeOf("videos/a/meta.json", items), null, "our own notes are never a recipe's");
  assert.deepEqual(recipes.recipeOf("repos/r/skills/SKILL.md", items)?.[0], "repos/r/", "a repository's recipe makes its whole folder");
  assert.deepEqual(recipes.recipeOf("sources/r/01.jpg", items)?.[0], "sources/r/01.jpg");
  assert.deepEqual(recipes.outputs("videos/a/", items["videos/a/"]), ["videos/a/contact.jpg", "videos/a/hook.jpg"]);
  assert.deepEqual(["videos/a/", "repos/r/", "music/x.mp3", "sfx/x.mp3", "sources/r/01.jpg", "models/m.onnx"].map(recipes.kindOf), ["film", "repo", "music", null, "still", null]);
  assert.notEqual(recipes.idOf(items["videos/a/"]), recipes.idOf({ ...items["videos/a/"], cut: [1, 2] }));
  assert.equal(recipes.idOf(items["videos/a/"]), recipes.idOf(JSON.parse(JSON.stringify(items["videos/a/"]))));
  // (the repository's own recipes.json: every key a kind, every film watchable and with its download, the trending tracks)
  const { items: real } = recipes.list();
  assert.ok(Object.keys(real).every((k) => recipes.kindOf(k)), "every recipe in library/recipes.json is of a kind");
  assert.deepEqual(recipes.offending(real), []);
  assert.ok(Object.entries(real).filter(([k]) => recipes.kindOf(k) === "film").every(([, r]) => r.download?.source), "every film names its download");
  // (the trending tracks are the owner's: owner/recipes.json, which a copy of the public repo does not have)
  if (fs.existsSync(recipes.OWNER_FILE)) assert.ok(Object.keys(real).filter((k) => recipes.kindOf(k) === "music").length >= 80, "the trending tracks");
});

test("recipes: list() reads the public file, merges the owner's when it exists, and a copy without it just has fewer", () => {
  const dir = tmp("recipe-list");
  const pub = path.join(dir, "recipes.json"), own = path.join(dir, "owner.json"), none = path.join(dir, "missing.json");
  fs.writeFileSync(pub, JSON.stringify({ items: { "repos/r/": { source: "https://github.com/a/r" } }, none: {} }));
  assert.deepEqual(Object.keys(recipes.list(pub, none).items), ["repos/r/"]);
  fs.writeFileSync(own, JSON.stringify({ items: { "videos/gold-t/": { source: SRC } }, none: { "music/x.mp3": "no source" } }));
  const both = recipes.list(pub, own);
  assert.deepEqual(Object.keys(both.items).sort(), ["repos/r/", "videos/gold-t/"]);
  assert.deepEqual(Object.keys(both.none), ["music/x.mp3"]);
  assert.equal(recipes.recipeOf("videos/gold-t/contact.jpg", both.items), null, "a film file its recipe does not list is no recipe's");
  assert.equal(recipes.recipeOf("videos/gold-gone/contact.jpg", recipes.list(pub, none).items), null, "a missing item is unavailable, not an error");
});

test("recipes: the moments each file shows are ffmpeg's own (the fps filter's), so a watched sheet is the sheet the film gives", { skip: !hasFfmpeg }, async () => {
  const work = tmp("recipe-moments");
  const ref = film(path.join(work, "ref.mp4"));
  const r = await recipeFor(ref, work, { strip: [1, 2.5] });
  const w = fakeWatch(ref);
  try {
    const how = recipes.viewOf("videos/gold-t/", r);
    assert.deepEqual([how.source, how.aspect], [SRC, 180 / 320]);
    const got = await recipes.io.frames(how.source, how.moments, how.aspect);
    for (const name of Object.keys(r.files)) {
      const out = path.join(work, `w-${name}`);
      await recipes.compose(how.moments.filter((m) => m.name === name).map((m) => got.get(Math.round(m.t * 1000) / 1000)), recipes.tilesOf(name, r), out);
      assert.equal(await recipes.check(out, r.files[name]), "", name);
      assert.ok(recipes.printDistance(await recipes.imagePrint(out), r.files[name].print) < 0.08, `${name}: ${recipes.printDistance(await recipes.imagePrint(out), r.files[name].print)}`);
    }
    assert.deepEqual(recipes.tilesOf("hook.jpg", r).at.length, 24);
    assert.deepEqual(recipes.tilesOf("contact.jpg", r).at, [0.23, 0.73, 1.23, 1.73, 2.23, 2.73, 3.23, 3.73], "the opening's 2 a second, as far as the film goes");
    assert.equal(recipes.tilesOf("strip-1-2.5.jpg", r).at.length, 4);
    assert.equal(recipes.tilesOf("video.mp4", r), null);
    // (a film cut from a longer source is watched from its cut)
    assert.equal(recipes.viewOf("videos/x/", { ...r, cut: [10, 4] }).moments[0].t, 10 + recipes.tilesOf("contact.jpg", r).at[0]);
  } finally {
    w.restore();
  }
});

test("recipes: a gold reel a run needs is queued and watched in the background, never waited for; the viewer makes and records its frames; a copy kept from before that fits counts as made; a file it did not make is never used", { skip: !hasFfmpeg }, async () => {
  const work = tmp("recipe-ref");
  const ref = film(path.join(work, "ref.mp4"));
  const items = { "videos/gold-t/": await recipeFor(ref, work) };
  const lib = tmp("recipe-lib");
  // (someone's own file at the path, never made here: not used until the recipe makes it)
  fs.mkdirSync(path.join(lib, "videos", "gold-t"), { recursive: true });
  fs.writeFileSync(path.join(lib, "videos", "gold-t", "hook.jpg"), "someone's own file");
  const o = { lib, files: {}, items, none: {} };
  assert.equal(store.ready("videos/gold-t/hook.jpg", o), false, "on disk, but not made from its recipe here");
  assert.equal(store.has("videos/gold-t/hook.jpg", o), true, "its recipe can make it");
  const w = fakeWatch(ref);
  const queue = filmView.QUEUE;
  fs.rmSync(queue, { force: true });
  try {
    // a run: nothing watched, the film queued
    assert.equal(await store.ensure("videos/gold-t/hook.jpg", o), null, "a run never waits for the watching");
    assert.deepEqual([w.calls.length, filmView.queued()], [0, ["videos/gold-t/"]]);
    // the background viewer: one session for all three files
    assert.equal(await store.view("videos/gold-t/", o), true);
    assert.deepEqual([w.calls.length, w.calls[0].source, w.calls[0].n], [1, SRC, 8 + 16 + 24]);
    for (const f of ["contact.jpg", "sheet16.jpg", "hook.jpg"]) assert.equal(store.ready(`videos/gold-t/${f}`, o), true, `${f} made and recorded`);
    assert.ok(!fs.existsSync(path.join(lib, "videos", "gold-t", "video.mp4")), "never a video");
    assert.notEqual(fs.readFileSync(path.join(lib, "videos", "gold-t", "hook.jpg"), "utf8").slice(0, 10), "someone's ");
    // an edit to the recipe checks its files again: the ones here still fit its prints, so nothing is watched
    const edited = { ...o, items: { "videos/gold-t/": { ...items["videos/gold-t/"], note: "v2" } } };
    assert.equal(store.ready("videos/gold-t/sheet16.jpg", edited), false);
    assert.equal(await store.view("videos/gold-t/", edited), true);
    assert.deepEqual([w.calls.length, store.ready("videos/gold-t/sheet16.jpg", edited)], [1, true]);
    // a lost sheet is watched again, alone
    fs.rmSync(path.join(lib, "videos", "gold-t", "contact.jpg"));
    assert.equal(await store.view("videos/gold-t/", edited), true);
    assert.deepEqual([w.calls.length, w.calls[1].n], [2, 8]);
  } finally {
    w.restore();
    fs.rmSync(queue, { force: true });
  }
});

/** recipes.io.ytDlp standing in for yt-dlp: writes `file` (or nothing, with `out` its answer) where -o asks. */
function fakeYtDlp({ file = null, status = 0, out = "" } = {}) {
  const calls = [];
  const was = recipes.io.ytDlp;
  recipes.io.ytDlp = async (args) => {
    calls.push(args);
    const o = args[args.indexOf("-o") + 1];
    if (file) fs.copyFileSync(file, o.replace("%(ext)s", path.extname(file).slice(1)));
    return { status: file ? 0 : status || 1, out };
  };
  return { calls, restore: () => { recipes.io.ytDlp = was; } };
}

/** A film recipe with a download, measured from `video` as scripts/make-recipes.js measures the owner's copy. */
async function downloadRecipe(video, work, download = { source: SRC, get: "yt-dlp" }) {
  const r = await recipeFor(video, work, { strip: [0.5, 3] });
  const p = probe(video);
  return { ...r, download: { ...download, video: { seconds: Number(p.seconds.toFixed(2)), frames: recipes.frameCount(video), print: await recipes.videoPrint(video, p.seconds, work) } } };
}

test("recipes: with downloadFilms on, a film is downloaded (yt-dlp for its page, https for its file) and every frame file made from it with ffmpeg, each checked, no browser; its video is kept only when a stage picks the film, and deleted when the run ends", { skip: !hasFfmpeg }, async () => {
  const work = tmp("recipe-dl");
  const ref = film(path.join(work, "ref.mp4"));
  const items = { "videos/dl-t/": await downloadRecipe(ref, work) };
  const o = { lib: tmp("recipe-dl-lib"), files: {}, items, none: {} };
  const y = fakeYtDlp({ file: ref });
  const w = fakeWatch(ref);
  const { logger } = require("../lib/util/log");
  const info = logger.info, said = [];
  logger.info = (m) => said.push(m);
  try {
    assert.ok(await store.ensure("videos/dl-t/sheet16.jpg", o), "a run has it at once");
    logger.info = info;
    assert.ok(said.some((m) => /videos\/dl-t\/ downloaded from/.test(m)) && !said.some((m) => /watched on/.test(m)), "its frames are said to be downloaded, never watched");
    assert.equal(y.calls.length, 1);
    assert.ok(y.calls[0].includes(SRC) && y.calls[0].includes("bv*+ba/b"), "the page, video and sound");
    assert.equal(w.calls.length, 0, "never watched");
    for (const f of ["contact.jpg", "sheet16.jpg", "hook.jpg", "strip-0.5-3.jpg"]) assert.equal(store.ready(`videos/dl-t/${f}`, o), true, `${f} made and recorded`);
    const video = path.join(o.lib, "videos", "dl-t", "video.mp4");
    assert.ok(!fs.existsSync(video), "browsing its frames never keeps a video");
    // picked: its video is had for the run, then deleted when the run ends (its frames stay; another live run's entry stays)
    assert.equal(await store.ensure("videos/dl-t/video.mp4", o), video);
    assert.equal(y.calls.length, 2);
    // an edit to the recipe's frames (a new id) keeps the video it has: checked against its download, never fetched again
    const before = items["videos/dl-t/"];
    items["videos/dl-t/"] = { ...before, files: { ...before.files, "contact.jpg": { ...before.files["contact.jpg"], how: "middle" } } };
    try {
      assert.equal(store.ready("videos/dl-t/video.mp4", o), false, "the edit is a new id");
      assert.equal(await store.ensure("videos/dl-t/video.mp4", o), video);
      assert.equal(y.calls.length, 2, "the video on disk is kept");
      assert.equal(store.ready("videos/dl-t/video.mp4", o), true, "and recorded under the new id");
    } finally { items["videos/dl-t/"] = before; }
    const runFile = path.join(o.lib, ".run-downloads.json");
    const theirs = { rel: "videos/other/video.mp4", pid: process.ppid, at: Date.now() };
    fs.writeFileSync(runFile, JSON.stringify([...JSON.parse(fs.readFileSync(runFile, "utf8")), theirs]));
    assert.deepEqual(store.cleanRun(o), ["videos/dl-t/video.mp4"]);
    assert.deepEqual([fs.existsSync(video), store.ready("videos/dl-t/video.mp4", o)], [false, false]);
    for (const f of ["contact.jpg", "sheet16.jpg", "hook.jpg", "strip-0.5-3.jpg"]) assert.equal(store.ready(`videos/dl-t/${f}`, o), true, `${f} kept`);
    assert.deepEqual(fs.readdirSync(path.join(o.lib, ".work")), [], "its download's work folder too");
    assert.deepEqual(JSON.parse(fs.readFileSync(runFile, "utf8")), [theirs], "another live run's download stays");
    // a run that died: its download goes at the next run's clean (its process gone, or a day old)
    fs.writeFileSync(runFile, JSON.stringify([{ ...theirs, at: Date.now() - 25 * 3600 * 1000 }]));
    store.cleanRun(o);
    assert.deepEqual(JSON.parse(fs.readFileSync(runFile, "utf8")), []);
    // (a file source: a plain download)
    const was = recipes.io.download;
    const got = [];
    recipes.io.download = async (url, file) => { got.push(url); fs.copyFileSync(ref, file); return { saved: true }; };
    try {
      const fileItems = { "videos/dl-f/": await downloadRecipe(ref, work, { source: "https://media.example.com/v.mp4", get: "http" }) };
      assert.ok(await store.ensure("videos/dl-f/hook.jpg", { lib: tmp("recipe-dl-lib"), files: {}, items: fileItems, none: {} }));
      assert.deepEqual(got, ["https://media.example.com/v.mp4"]);
    } finally { recipes.io.download = was; }
    // (another film where the source was: its video does not match, and the recipe is unavailable)
    const other = film(path.join(work, "other.mp4"), "mandelbrot=s=180x320:r=25");
    y.restore();
    const y2 = fakeYtDlp({ file: other });
    const o2 = { lib: tmp("recipe-dl-lib"), files: {}, items, none: {} };
    try {
      assert.equal(await store.ensure("videos/dl-t/hook.jpg", o2), null);
      assert.match(recipes.deadList(path.join(o2.lib, ".unavailable.json"))["videos/dl-t/"].why, /video\.mp4 does not match its recipe/);
    } finally { y2.restore(); }
  } finally {
    logger.info = info;
    y.restore();
    w.restore();
  }
});

test("recipes: switched off, a film with a download is watched as before; the owner's own copy is used before any download; a site's wall, a refusal, a time-out or no yt-dlp falls back to watching, a gone source is unavailable", { skip: !hasFfmpeg }, async () => {
  const work = tmp("recipe-dl");
  const ref = film(path.join(work, "ref.mp4"));
  const items = { "videos/dl-t/": await downloadRecipe(ref, work) };
  const queue = filmView.QUEUE;
  fs.rmSync(queue, { force: true });
  let y = fakeYtDlp({ file: ref });
  const w = fakeWatch(ref);
  try {
    // off: queued for watching, no download, no video
    let o = { lib: tmp("recipe-dl-lib"), files: {}, items, none: {} };
    await require("./_env").withConfig({ "switches.downloadFilms": false }, async () => {
      assert.equal(await store.ensure("videos/dl-t/hook.jpg", o), null);
      assert.deepEqual([y.calls.length, filmView.queued()], [0, ["videos/dl-t/"]]);
      assert.equal(await store.view("videos/dl-t/", o), true);
    });
    assert.equal(w.calls.length, 1);
    assert.ok(!fs.existsSync(path.join(o.lib, "videos", "dl-t", "video.mp4")), "never a video");
    fs.rmSync(queue, { force: true });
    // the owner's own copy (owner/media/<path>): no download at all
    o = { lib: tmp("recipe-dl-lib"), files: {}, items, none: {} };
    fs.mkdirSync(path.join(o.lib, ".owner", "videos", "dl-t"), { recursive: true });
    fs.copyFileSync(ref, path.join(o.lib, ".owner", "videos", "dl-t", "video.mp4"));
    assert.ok(await store.ensure("videos/dl-t/video.mp4", o));
    assert.deepEqual([y.calls.length, store.ready("videos/dl-t/video.mp4", o)], [0, true]);
    // the run's end deletes the library's video, never the owner's copy
    assert.deepEqual(store.cleanRun(o), ["videos/dl-t/video.mp4"]);
    assert.ok(fs.existsSync(path.join(o.lib, ".owner", "videos", "dl-t", "video.mp4")), "the owner's copy stays");
    // a bot check: watched instead, never unavailable; the site is not asked again this hour
    y.restore();
    y = fakeYtDlp({ out: "ERROR: [youtube] x: Sign in to confirm you're not a bot" });
    o = { lib: tmp("recipe-dl-lib"), files: {}, items, none: {} };
    assert.equal(await store.ensure("videos/dl-t/hook.jpg", o), null);
    assert.deepEqual([store.dead("videos/dl-t/hook.jpg", o), filmView.queued()], [false, ["videos/dl-t/"]]);
    assert.equal(await store.view("videos/dl-t/", o), true, "watched");
    assert.equal(store.ready("videos/dl-t/video.mp4", o), false, "its video waits for a later run");
    recipes.walls.clear();
    fs.rmSync(queue, { force: true });
    // no yt-dlp here: watched too
    y.restore();
    y = fakeYtDlp({ out: "yt-dlp does not run here" });
    const was = recipes.io.ytDlp;
    recipes.io.ytDlp = async (a) => ({ ...(await was(a)), noYtDlp: true });
    o = { lib: tmp("recipe-dl-lib"), files: {}, items, none: {} };
    assert.equal(await store.ensure("videos/dl-t/hook.jpg", o), null);
    assert.deepEqual([store.dead("videos/dl-t/hook.jpg", o), filmView.queued()], [false, ["videos/dl-t/"]]);
    recipes.io.ytDlp = was;
    fs.rmSync(queue, { force: true });
    // a refusal that is no wall (a 403) or a time-out: watched too, never unavailable
    for (const out of ["ERROR: [youtube] x: Unable to download video data: HTTP Error 403: Forbidden", "(timed out after 1800 s)"]) {
      y.restore();
      y = fakeYtDlp({ out });
      o = { lib: tmp("recipe-dl-lib"), files: {}, items, none: {} };
      assert.equal(await store.ensure("videos/dl-t/hook.jpg", o), null);
      assert.deepEqual([store.dead("videos/dl-t/hook.jpg", o), filmView.queued()], [false, ["videos/dl-t/"]], out);
      fs.rmSync(queue, { force: true });
    }
    // gone: unavailable, as any recipe
    y.restore();
    y = fakeYtDlp({ out: "ERROR: [instagram] x: This video is unavailable" });
    o = { lib: tmp("recipe-dl-lib"), files: {}, items, none: {} };
    assert.equal(await store.ensure("videos/dl-t/hook.jpg", o), null);
    assert.equal(store.dead("videos/dl-t/hook.jpg", o), true);
  } finally {
    y.restore();
    w.restore();
    recipes.walls.clear();
    fs.rmSync(queue, { force: true });
  }
});

test("recipes: a trending track is downloaded with yt-dlp (its sound, cut from its at) and checked by seconds and loudness for a film that is no ad; the owner's copy first; for an ad, it is never had", { skip: !hasFfmpeg }, async () => {
  const work = tmp("recipe-music");
  const src = path.join(work, "src.m4a");
  ff("-f", "lavfi", "-i", "sine=frequency=440:duration=12", "-af", "volume='if(lt(t,6),0.2,0.8)':eval=frame", "-c:a", "aac", src);
  const cut = path.join(work, "cut.mp3");
  ff("-ss", "2", "-i", src, "-t", "8", "-vn", "-c:a", "libmp3lame", "-q:a", "2", cut);
  const key = "music/calm/Song - Them.mp3";
  const items = { [key]: { source: "https://www.youtube.com/watch?v=abc", at: 2, seconds: 8, print: recipes.audioPrint(cut) } };
  let y = fakeYtDlp({ file: src });
  try {
    let o = { lib: tmp("recipe-music-lib"), files: {}, items, none: {} };
    const got = await store.ensure(key, o);
    assert.ok(got && fs.existsSync(got));
    assert.ok(y.calls[0].includes("ba/b") && y.calls[0].includes("https://www.youtube.com/watch?v=abc"), "its sound only");
    assert.equal(store.ready(key, o), true);
    // an ad: never had
    o = { lib: tmp("recipe-music-lib"), files: {}, items, none: {} };
    process.env.FACTORY_CAMPAIGN = JSON.stringify({ ad: true });
    try { assert.equal(await store.ensure(key, o), null); } finally { delete process.env.FACTORY_CAMPAIGN; }
    assert.equal(y.calls.length, 1);
    // the owner's copy: no download
    o = { lib: tmp("recipe-music-lib"), files: {}, items, none: {} };
    fs.mkdirSync(path.join(o.lib, ".owner", "music", "calm"), { recursive: true });
    fs.copyFileSync(cut, path.join(o.lib, ".owner", key));
    assert.ok(await store.ensure(key, o));
    assert.equal(y.calls.length, 1);
    assert.deepEqual(store.cleanRun(o), [key], "the recording goes when the run ends");
    assert.ok(fs.existsSync(path.join(o.lib, ".owner", key)), "the owner's copy stays");
    // another recording where the source was: unavailable
    y.restore();
    const other = path.join(work, "other.m4a");
    ff("-f", "lavfi", "-i", "sine=frequency=440:duration=12", "-af", "volume='if(lt(t,6),0.8,0.05)':eval=frame", "-c:a", "aac", other);
    y = fakeYtDlp({ file: other });
    o = { lib: tmp("recipe-music-lib"), files: {}, items, none: {} };
    assert.equal(await store.ensure(key, o), null);
    assert.match(recipes.deadList(path.join(o.lib, ".unavailable.json"))[key].why, /loudness is .* dB off/);
  } finally {
    y.restore();
  }
});

test("recipes: a film on Instagram, X or YouTube is never queued or watched while the viewPlatforms switch is off; a run reads its study", { skip: !hasFfmpeg }, async () => {
  const work = tmp("recipe-platform");
  const ref = film(path.join(work, "ref.mp4"));
  const items = { "videos/gold-p/": { ...(await recipeFor(ref, work)), source: "https://www.instagram.com/p/TEST123/" } };
  const o = { lib: tmp("recipe-platform-lib"), files: {}, items, none: {} };
  const w = fakeWatch(ref);
  fs.rmSync(filmView.QUEUE, { force: true });
  try {
    assert.deepEqual([filmView.viewable("https://www.instagram.com/p/x/", false), filmView.viewable("https://x.com/a/status/1", false), filmView.viewable("https://youtu.be/x", false), filmView.viewable("https://prompt-motion.com/a-1", false), filmView.viewable("https://www.instagram.com/p/x/", true)], [false, false, false, true, true]);
    await require("./_env").withConfig({ "switches.viewPlatforms": false }, async () => {
      assert.equal(await store.ensure("videos/gold-p/hook.jpg", o), null);
      assert.equal(await store.view("videos/gold-p/", o), false);
      assert.deepEqual([w.calls.length, filmView.queued()], [0, []], "never queued, never watched");
    });
    assert.equal(await store.view("videos/gold-p/", o), true, "on (the default): watched");
    assert.equal(w.calls.length, 1);
  } finally {
    w.restore();
    fs.rmSync(filmView.QUEUE, { force: true });
  }
});

test("recipes: a film that shows another picture is unavailable for a week; a page that stops the watching stays on the shelf, read through its study, and is watched again within hours; no browser or a passing failure only waits", { skip: !hasFfmpeg }, async () => {
  const work = tmp("recipe-ref");
  const ref = film(path.join(work, "ref.mp4"));
  const other = film(path.join(work, "other.mp4"), "mandelbrot=s=180x320:r=25");
  const items = { "videos/gold-t/": await recipeFor(ref, work) };
  const said = [];
  const { logger } = require("../lib/util/log");
  const [info, warn] = [logger.info, logger.warn];
  logger.info = logger.warn = (m) => said.push(m);
  try {
    // another film where the source was: it does not match its recipe, and nothing reaches the library
    let o = { lib: tmp("recipe-lib"), files: {}, items, none: {} };
    let w = fakeWatch(other);
    assert.equal(await store.view("videos/gold-t/", o), false);
    assert.equal(store.dead("videos/gold-t/contact.jpg", o), true);
    assert.equal(store.has("videos/gold-t/hook.jpg", o), false, "passed over");
    assert.match(recipes.deadList(path.join(o.lib, ".unavailable.json"))["videos/gold-t/"].why, /does not match its recipe \(it is \d+% off/);
    assert.ok(!fs.existsSync(path.join(o.lib, "videos", "gold-t", "contact.jpg")), "nothing that failed its check reaches the library");
    await store.view("videos/gold-t/", o);
    assert.equal(w.calls.length, 1, "an unavailable recipe is not watched again this week");
    w.restore();
    // a sign-in wall (a Chrome logged out of the site): never off the shelf, not watched again for BLOCKED_HOURS, said with its fix
    o = { lib: tmp("recipe-lib"), files: {}, items, none: {} };
    w = fakeWatch(ref, { fail: Object.assign(new Error("49 of 49 frames did not come: a login wall"), { blocked: "a login wall" }) });
    assert.equal(await store.view("videos/gold-t/", o), false);
    assert.equal(store.dead("videos/gold-t/contact.jpg", o), false, "a walled film stays on the shelf");
    assert.equal(store.has("videos/gold-t/hook.jpg", o), true);
    const deadFile = path.join(o.lib, ".unavailable.json");
    assert.deepEqual([recipes.isDead("videos/gold-t/", deadFile), recipes.isDead("videos/gold-t/", deadFile, Date.now() + (recipes.BLOCKED_HOURS + 1) * 3600e3)], [true, false]);
    assert.ok(said.some((m) => /page stopped the watching .*log in to .* in your Chrome.*runs read its study/.test(m)), said.join(" | "));
    await store.view("videos/gold-t/", o);
    assert.equal(w.calls.length, 1, "not watched again within the hours");
    w.restore();
    // no browser connected, or a session that failed: not dead, tried again
    for (const fail of [Object.assign(new Error("no browser is connected to Claude in Chrome"), { noBrowser: true }), new Error("the viewing session is not used: it ran a script it was not given")]) {
      o = { lib: tmp("recipe-lib"), files: {}, items, none: {} };
      w = fakeWatch(ref, { fail });
      assert.equal(await store.view("videos/gold-t/", o), false);
      assert.equal(store.dead("videos/gold-t/contact.jpg", o), false, fail.message);
      w.restore();
    }
    assert.ok(Date.now() - filmView.noBrowserAt() < 60000, "no browser is noted for the doctor and the next start");
    assert.ok(said.some((m) => /was not made this time .*tries again/.test(m)));
    // a mark is a week old: tried again
    assert.equal(recipes.isDead("videos/gold-t/", path.join(tmp("x"), "none.json"), Date.now() + 8 * 86400e3), false);
  } finally {
    Object.assign(logger, { info, warn });
    fs.rmSync(path.join(require("../lib/util/paths").STATE_DIR, "film-view-nobrowser.json"), { force: true });
  }
});

test("recipes: a recipe another live run is making is passed over; a lock left by a dead run, an empty one or one over an hour old is taken", { skip: !hasFfmpeg }, async () => {
  const work = tmp("recipe-ref");
  const ref = film(path.join(work, "ref.mp4"));
  const items = { "videos/gold-l/": await recipeFor(ref, work) };
  const name = `${require("node:crypto").createHash("sha1").update("videos/gold-l/").digest("hex").slice(0, 16)}.lock`;
  const { logger } = require("../lib/util/log");
  const [info, warn] = [logger.info, logger.warn];
  const said = [];
  logger.info = logger.warn = (m) => said.push(m);
  const w = fakeWatch(ref, { fail: new Error("a passing failure") });
  try {
    // (the test runner is a live process that is not this one)
    for (const [held, hoursOld, taken] of [[String(process.ppid), 0, false], ["", 0, true], ["2147483646", 0, true], [String(process.ppid), 2, true]]) {
      const o = { lib: tmp("recipe-lock"), files: {}, items, none: {} };
      const lockFile = path.join(o.lib, ".work", name);
      fs.mkdirSync(path.dirname(lockFile), { recursive: true });
      fs.writeFileSync(lockFile, held);
      if (hoursOld) fs.utimesSync(lockFile, new Date(Date.now() - hoursOld * 3600e3), new Date(Date.now() - hoursOld * 3600e3));
      w.calls.length = 0;
      said.length = 0;
      assert.equal(await store.view("videos/gold-l/", o), false);
      assert.equal(w.calls.length, taken ? 1 : 0, `a lock holding "${held}", ${hoursOld} h old`);
      assert.equal(fs.existsSync(lockFile), !taken, taken ? "the lock taken is released after" : "another run's lock is left alone");
      if (!taken) assert.ok(said.some((m) => /being made by another run now/.test(m)), said.join(" | "));
    }
  } finally {
    w.restore();
    Object.assign(logger, { info, warn });
  }
});

test("recipes: the check tolerates a screenshot's re-encode and refuses another picture or another size", { skip: !hasFfmpeg }, async () => {
  const w = tmp("tolerance");
  const ref = film(path.join(w, "ref.mp4"));
  const a = recipes.makeSheet(ref, path.join(w, "a.jpg"), 4);
  ff("-i", a, "-q:v", "12", path.join(w, "b.jpg"));
  ff("-i", a, "-vf", "scale=iw*0.75:-2", path.join(w, "c.jpg"));
  const other = recipes.makeSheet(film(path.join(w, "o.mp4"), "mandelbrot=s=180x320:r=25"), path.join(w, "o.jpg"), 4);
  const [pa, pb, pc, po] = await Promise.all([a, path.join(w, "b.jpg"), path.join(w, "c.jpg"), other].map(recipes.imagePrint));
  assert.ok(recipes.printDistance(pa, pb) < 0.1, `a lower JPEG quality: ${recipes.printDistance(pa, pb)}`);
  assert.ok(recipes.printDistance(pa, pc) < 0.1, `smaller: ${recipes.printDistance(pa, pc)}`);
  assert.ok(recipes.printDistance(pa, po) > 0.25, `another film: ${recipes.printDistance(pa, po)}`);
  assert.equal(recipes.printDistance(pa, "zz"), 1);
  const want = { size: recipes.sizeOf(a), print: pa };
  assert.equal(await recipes.check(path.join(w, "b.jpg"), want), "");
  assert.match(await recipes.check(path.join(w, "c.jpg"), want), /^\d+x\d+, not \d+x\d+$/, "a size 25% off is not the recipe's");
  assert.match(await recipes.check(other, { print: pa }), /% off the recipe's print/);
  assert.equal(await recipes.check(other, {}), "", "a recipe written before its first view names no measures: nothing to hold it to");
});

test("recipes: a still is its film's frame at its second, cropped in the film's picture and scaled, watched with the film", { skip: !hasFfmpeg }, async () => {
  const work = tmp("still-ref");
  const ref = film(path.join(work, "ref.mp4"));
  const r = await recipeFor(ref, work);
  ff("-ss", "2", "-i", ref, "-frames:v", "1", "-vf", "crop=90:160:45:80,scale=90:160", path.join(work, "still.jpg"));
  const still = { from: "videos/gold-t/", get: "view", at: 2, crop: "90:160:45:80", size: "90x160", print: await recipes.imagePrint(path.join(work, "still.jpg")) };
  const o = { lib: tmp("still-lib"), files: {}, items: { "videos/gold-t/": r, "sources/t/01.jpg": still }, none: {} };
  const w = fakeWatch(ref);
  try {
    assert.equal(await store.ensure("sources/t/01.jpg", o), null, "a run queues it");
    assert.equal(await store.view("sources/t/01.jpg", o), true);
    assert.deepEqual([w.calls[0].source, w.calls[0].n], [SRC, 1]);
    const file = path.join(o.lib, "sources", "t", "01.jpg");
    assert.equal(recipes.sizeOf(file), "90x160");
    assert.equal(await recipes.check(file, still), "", "the crop of the frame the film shows");
  } finally {
    w.restore();
    fs.rmSync(filmView.QUEUE, { force: true });
  }
});

test("recipes: a repository's GitHub archive keeps only its listed paths, held to their print, never a media file; a tar's long names read", async () => {
  const header = (name, size, type = "0") => {
    const h = Buffer.alloc(512);
    h.write(name.slice(0, 100), 0);
    h.write(size.toString(8).padStart(11, "0"), 124);
    h.write(type, 156);
    h.write("ustar\u000000", 257);
    return h;
  };
  const entry = (name, body, type) => { const b = Buffer.from(body); return [header(name, b.length, type), b, Buffer.alloc((512 - (b.length % 512)) % 512)]; };
  const long = `r-abc/${"deep/".repeat(25)}x.md`;
  const pax = `${long.length + 7 + String(long.length + 7).length} path=${long}\n`;
  const tar = Buffer.concat([...entry("pax_global_header", "52 comment=abc\n", "g"), ...entry("r-abc/README.md", "# r\r\n"), ...entry("r-abc/skills/SKILL.md", "a skill\n"), ...entry("r-abc/drop.bin", "x"), ...entry("PaxHeader", pax, "x"), ...entry("ignored", "long\n"), Buffer.alloc(1024)]);
  const files = recipes.untar(tar);
  assert.deepEqual([...files.keys()], ["README.md", "skills/SKILL.md", "drop.bin", long.slice("r-abc/".length)]);
  const keep = new Map([["README.md", Buffer.from("# r\n")], ["skills/SKILL.md", Buffer.from("a skill\n")]]);
  const r = { source: "https://github.com/o/r", commit: "abc1234", keep: [...keep.keys()], ...recipes.treePrint(keep) };
  const was = recipes.io.download;
  const asked = [];
  recipes.io.download = async (url, file) => { asked.push(url); fs.writeFileSync(file, require("node:zlib").gzipSync(tar)); return { saved: true }; };
  try {
    const o = { lib: tmp("repo-lib"), files: {}, items: { "repos/r/": r }, none: {} };
    await store.ensureRepos(o);
    assert.deepEqual(asked, ["https://codeload.github.com/o/r/tar.gz/abc1234"]);
    assert.deepEqual(fs.readdirSync(path.join(o.lib, "repos", "r")).sort(), ["README.md", "skills"], "only the kept paths");
    assert.equal(store.ready("repos/r/skills/SKILL.md", o), true);
    const bad = { lib: tmp("repo-lib"), files: {}, items: { "repos/r/": { ...r, print: "0".repeat(64) } }, none: {} };
    await store.ensureRepos(bad);
    assert.equal(store.dead("repos/r/README.md", bad), true, "other files than the recipe's: unavailable");
    const song = { lib: tmp("repo-lib"), files: {}, items: { "repos/r/": { ...r, keep: [...r.keep, "data/song.mp3"] } }, none: {} };
    asked.length = 0;
    await store.ensureRepos(song);
    assert.deepEqual([asked.length, store.dead("repos/r/README.md", song)], [0, true], "a media file is never fetched");
  } finally {
    recipes.io.download = was;
  }
});

test("recipes: a repository's archive that does not read is deleted, so the next try downloads it afresh", async () => {
  const keep = new Map([["README.md", Buffer.from("# r")]]);
  const r = { source: "https://github.com/o/r", commit: "abc1234", keep: [...keep.keys()], ...recipes.treePrint(keep) };
  const work = tmp("repo-work");
  fs.writeFileSync(path.join(work, "got.tar.gz"), "a download cut short");
  await assert.rejects(recipes.build("repos/r/", r, { lib: tmp("repo-lib"), work, items: { "repos/r/": r } }));
  assert.equal(fs.existsSync(path.join(work, "got.tar.gz")), false);
});

test("recipes: the shelf passes over a film whose recipe is unavailable", () => {
  const shelf = require("../lib/shelf");
  const slug = shelf.load().films[0]?.slug;
  if (!slug) return;
  const dead = store.dead;
  store.dead = (rel) => rel === `videos/${slug}/contact.jpg`;
  try {
    assert.ok(!shelf.load().films.some((f) => f.slug === slug));
  } finally {
    store.dead = dead;
  }
});

test("store: a file's address is the release's asset named by its sha256", () => {
  assert.equal(store.urlOf("a".repeat(64), "https://github.com/CosLynxAI/content-factory/releases/download/library/"), `https://github.com/CosLynxAI/content-factory/releases/download/library/${"a".repeat(64)}`);
});
