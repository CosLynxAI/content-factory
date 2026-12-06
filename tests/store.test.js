// The library store (lib/store.js): the files that are ours downloaded on first need from the library release, by
// sha256 with no key, and kept only when they match library/store.json; repositories as bundles; the owner's upload
// (through a stand-in for the GitHub CLI), which never sends a third-party file; and what reads them (the music
// catalog, the library guard). A local server stands in for the release; no network.
require("./_env"); // isolated even when run on its own
const test = require("node:test");
const assert = require("node:assert/strict");
const fs = require("node:fs");
const path = require("node:path");
const http = require("node:http");
const crypto = require("node:crypto");

const store = require("../lib/store");
const music = require("../lib/music");
const { tmp, hasFfmpeg } = require("./_fixtures");

const sha = (b) => crypto.createHash("sha256").update(b).digest("hex");
const entry = (b) => ({ bytes: b.length, sha256: sha(b) });

/**
 * The release for `bodies` ({name: Buffer}) on a free port: GET <at>/<sha256> answers the body whose bytes have that
 * sha256 (or a body named "!<sha256>": bytes served for a sha256 they do not have). `hits` counts each sha256 asked for,
 * `auth` each Authorization.
 */
async function serve(bodies) {
  const hits = {}, auth = [];
  const server = http.createServer((req, res) => {
    const p = decodeURIComponent(req.url).split("/").pop();
    hits[p] = (hits[p] || 0) + 1;
    auth.push(req.headers.authorization || null);
    const body = bodies[`!${p}`] || Object.values(bodies).find((b) => sha(b) === p);
    if (!body) { res.statusCode = 404; return res.end(); }
    setTimeout(() => res.end(body), 20);
  });
  await new Promise((ok) => server.listen(0, "127.0.0.1", ok));
  return { at: `http://127.0.0.1:${server.address().port}`, hits, auth, close: () => new Promise((ok) => server.close(ok)) };
}

test("store: a file downloads once from <store>/<sha256> with no key, checked against the list; a mismatch, a 404 or no address gives null", async () => {
  const good = Buffer.from("a film's bytes");
  const original = Buffer.from("original"), missing = Buffer.from("missing");
  const s = await serve({ "videos/a b/video.mp4": good, [`!${sha(original)}`]: Buffer.from("tampered") });
  try {
    const lib = tmp("store-lib");
    const files = { "videos/a b/video.mp4": entry(good), "sfx/bad.mp3": entry(original), "sfx/gone.mp3": entry(missing) };
    const o = { lib, files, items: {}, none: {}, at: s.at };
    const [one, two] = await Promise.all([store.ensure("videos/a b/video.mp4", o), store.ensure("videos/a b/video.mp4", o)]);
    assert.equal(one, path.join(lib, "videos", "a b", "video.mp4"));
    assert.equal(two, one, "callers at the same time share one download");
    assert.deepEqual(fs.readFileSync(one), good);
    assert.equal(s.hits[sha(good)], 1, "asked for once, by its sha256");
    assert.ok(s.auth.every((a) => a === null), "no Authorization header");
    assert.equal(await store.ensure("videos/a b/video.mp4", o), one, "recorded: used as it is");
    assert.equal(s.hits[sha(good)], 1);
    assert.equal(await store.ensure("sfx/bad.mp3", o), null, "bytes that do not match the list are never kept");
    assert.equal(s.hits[sha(original)], 2, "tried twice");
    assert.equal(await store.ensure("sfx/gone.mp3", o), null, "the backend answers 404");
    assert.equal(s.hits[sha(missing)], 1, "a 404 is not asked again");
    assert.ok(!fs.existsSync(path.join(lib, "sfx")), "nothing half-written is left");
    assert.equal(await store.ensure("sfx/unlisted.mp3", o), null, "a file the list does not hold is never asked for");
    assert.equal(await store.ensure("sfx/gone.mp3", { ...o, at: "" }), null, "no address: left out");
    assert.throws(() => store.has("../outside.mp3", o), /outside the library/);
    assert.equal(store.has("videos/a b/video.mp4", o), true);
    assert.equal(store.has("sfx/gone.mp3", { ...o, lib: tmp("empty") }), true, "listed counts as had");
    assert.equal(store.has("sfx/unlisted.mp3", o), false);
  } finally {
    await s.close();
  }
});

test("store: a listed file already on disk with the listed bytes is recorded as it is (no request); with other bytes it is downloaded again", async () => {
  const v = Buffer.from("the model");
  const s = await serve({ "models/m.onnx": v });
  try {
    const lib = tmp("store-lib");
    fs.mkdirSync(path.join(lib, "models"), { recursive: true });
    fs.writeFileSync(path.join(lib, "models", "m.onnx"), v);
    const o = { lib, files: { "models/m.onnx": entry(v) }, items: {}, none: {}, at: s.at };
    assert.equal(store.ready("models/m.onnx", o), true);
    assert.equal(await store.ensure("models/m.onnx", o), path.join(lib, "models", "m.onnx"));
    assert.equal(s.hits[sha(v)], undefined, "the same bytes as the release's: not asked for");
    const other = tmp("store-lib");
    fs.mkdirSync(path.join(other, "models"), { recursive: true });
    fs.writeFileSync(path.join(other, "models", "m.onnx"), "someone's own edit");
    const p = { ...o, lib: other };
    assert.equal(store.ready("models/m.onnx", p), false, "bytes that are not the listed ones are never used");
    assert.equal(await store.ensure("models/m.onnx", p), path.join(other, "models", "m.onnx"));
    assert.deepEqual([fs.readFileSync(path.join(other, "models", "m.onnx")), s.hits[sha(v)]], [v, 1]);
  } finally {
    await s.close();
  }
});

test("store: a download the disk holds a moment (an antivirus's EPERM) is saved by a retried rename; one it refuses is never downloaded again; no .part is left", async () => {
  const bytes = Buffer.from("a model's bytes");
  const s = await serve({ "models/m.onnx": bytes });
  const rename = fs.renameSync;
  let refusals = 0;
  fs.renameSync = (a, b) => { if (String(a).endsWith(".part") && refusals-- > 0) throw Object.assign(new Error("EPERM: operation not permitted"), { code: "EPERM" }); return rename(a, b); };
  try {
    const files = { "models/m.onnx": entry(bytes) };
    refusals = 2;
    const lib = tmp("store-lib");
    assert.equal(await store.ensure("models/m.onnx", { lib, files, items: {}, at: s.at }), path.join(lib, "models", "m.onnx"));
    assert.deepEqual(fs.readdirSync(path.join(lib, "models")), ["m.onnx"]);
    refusals = Infinity;
    const held = tmp("store-lib");
    assert.equal(await store.ensure("models/m.onnx", { lib: held, files, items: {}, at: s.at }), null);
    assert.deepEqual([s.hits[sha(bytes)], fs.readdirSync(path.join(held, "models"))], [2, []], "one download each");
  } finally {
    fs.renameSync = rename;
    await s.close();
  }
});

test("store: every file under a prefix, and repositories as bundles unpacked whole into library/repos/", async () => {
  const src = tmp("repo-src");
  fs.mkdirSync(path.join(src, "skills", "x"), { recursive: true });
  fs.writeFileSync(path.join(src, "README.md"), "# r\n");
  fs.writeFileSync(path.join(src, "skills", "x", "clip.mp4"), Buffer.from([0, 1, 2, 255]));
  const bundle = store.pack(src);
  assert.deepEqual(store.pack(src), bundle, "the same folder packs to the same bytes (its sha256 stays put)");
  const a = Buffer.from("a"), b = Buffer.from("b");
  const s = await serve({ "repos/r.json.gz": bundle, "sfx/a.mp3": a, "sfx/b.mp3": b });
  try {
    const lib = tmp("store-lib");
    fs.mkdirSync(path.join(lib, "repos", "kept", "skills", "x"), { recursive: true });
    fs.writeFileSync(path.join(lib, "repos", "kept", "README.md"), "# r\n");
    fs.writeFileSync(path.join(lib, "repos", "kept", "skills", "x", "clip.mp4"), Buffer.from([0, 1, 2, 255]));
    const files = { "repos/r.json.gz": entry(bundle), "repos/kept.json.gz": entry(bundle), "sfx/a.mp3": entry(a), "sfx/b.mp3": entry(b), "music/x.mp3": entry(a) };
    await store.ensureRepos({ lib, files, items: {}, at: s.at });
    assert.equal(fs.readFileSync(path.join(lib, "repos", "r", "README.md"), "utf8"), "# r\n");
    assert.deepEqual(fs.readFileSync(path.join(lib, "repos", "r", "skills", "x", "clip.mp4")), Buffer.from([0, 1, 2, 255]));
    assert.equal(s.hits[sha(bundle)], 1, "r is asked for once; a repository on disk that packs to the listed bundle (kept) is not");
    await store.ensureAll("sfx/", { lib, files, items: {}, at: s.at });
    assert.deepEqual(fs.readdirSync(path.join(lib, "sfx")).sort(), ["a.mp3", "b.mp3"]);
    assert.ok(!fs.existsSync(path.join(lib, "music")), "only the prefix");
  } finally {
    await s.close();
  }
  // a bundle whose path leaves its folder is refused, and nothing of it stays
  const zlib = require("node:zlib");
  const evil = zlib.gzipSync(JSON.stringify({ files: { "ok.md": "eA==", "../escaped.md": "eA==" } }));
  const into = path.join(tmp("unpack"), "r");
  assert.throws(() => store.unpack(evil, into), /leaves the bundle/);
  assert.deepEqual(fs.readdirSync(path.dirname(into)), []);
});

test("store: an update that changes a file or a repository in store.json downloads it again", async () => {
  const v1 = Buffer.from("effect v1"), v2 = Buffer.from("effect v2");
  const src = tmp("repo-v2");
  fs.writeFileSync(path.join(src, "SKILL.md"), "v2\n");
  const bundle2 = store.pack(src);
  const bodies = { "sfx/a.mp3": v1, "repos/r.json.gz": store.pack(tmp("repo-v1")) };
  const s = await serve(bodies);
  try {
    const lib = tmp("store-lib");
    const o = { lib, at: s.at, items: {}, files: { "sfx/a.mp3": entry(v1), "repos/r.json.gz": entry(bodies["repos/r.json.gz"]) } };
    await store.ensure("sfx/a.mp3", o);
    await store.ensureRepos(o);
    assert.ok(fs.existsSync(path.join(lib, "repos", "r")) && !fs.existsSync(path.join(lib, "repos", "r", "SKILL.md")));
    bodies["sfx/a.mp3"] = v2;
    bodies["repos/r.json.gz"] = bundle2;
    const updated = { ...o, files: { "sfx/a.mp3": entry(v2), "repos/r.json.gz": entry(bundle2) } };
    await store.ensure("sfx/a.mp3", updated);
    assert.deepEqual(fs.readFileSync(path.join(lib, "sfx", "a.mp3")), v2);
    await store.ensure("sfx/a.mp3", updated);
    assert.deepEqual([s.hits[sha(v1)], s.hits[sha(v2)]], [1, 1], "once per version");
    fs.mkdirSync(path.join(lib, "repos", "r.999.part"));
    fs.utimesSync(path.join(lib, "repos", "r.999.part"), new Date(Date.now() - 7200e3), new Date(Date.now() - 7200e3));
    await store.ensureRepos(updated);
    assert.equal(fs.readFileSync(path.join(lib, "repos", "r", "SKILL.md"), "utf8"), "v2\n", "the repository's folder replaced whole");
    assert.deepEqual(fs.readdirSync(path.join(lib, "repos")), ["r"], "a killed unpack's leftover is swept");
  } finally {
    await s.close();
  }
});

test("store: a refused download is said once, no other download is tried for a short while, and then it is asked again", async () => {
  const b = Buffer.from("x");
  let refuse = true;
  const server = http.createServer((req, res) => { server.hits = (server.hits || 0) + 1; if (refuse) { res.statusCode = 403; return res.end(); } res.end(b); });
  await new Promise((ok) => server.listen(0, "127.0.0.1", ok));
  const { logger } = require("../lib/util/log");
  const warn = logger.warn, said = [];
  logger.warn = (m) => said.push(m);
  try {
    const o = { lib: tmp("store-lib"), items: {}, at: `http://127.0.0.1:${server.address().port}`, files: { "sfx/a.mp3": entry(b), "sfx/b.mp3": entry(b) } };
    assert.equal(await store.ensure("sfx/a.mp3", o), null);
    assert.equal(await store.ensure("sfx/b.mp3", o), null);
    assert.equal(server.hits, 1, "a refusal is not tried again at once, and the next file is not asked for");
    assert.equal(said.length, 1);
    assert.match(said[0], /refused the download \(HTTP 403\).*asked again in 30 s/);
    // (the store mends: once the short while is over, the next need downloads)
    refuse = false;
    const now = Date.now;
    Date.now = () => now() + 31000;
    try { assert.equal(await store.ensure("sfx/b.mp3", o), path.join(o.lib, "sfx", "b.mp3")); } finally { Date.now = now; }
    assert.equal(server.hits, 2);
  } finally {
    logger.warn = warn;
    await new Promise((ok) => server.close(ok));
  }
});

test("store: a backend that does not answer is said once, and the process asks it nothing more for a short while", async () => {
  const server = http.createServer(() => {});
  await new Promise((ok) => server.listen(0, "127.0.0.1", ok));
  const at = `http://127.0.0.1:${server.address().port}`;
  await new Promise((ok) => server.close(ok));
  const { logger } = require("../lib/util/log");
  const warn = logger.warn, said = [];
  logger.warn = (m) => said.push(m);
  try {
    const b = Buffer.from("x");
    const o = { lib: tmp("store-lib"), items: {}, at, files: { "sfx/a.mp3": entry(b), "sfx/b.mp3": entry(b) } };
    await store.ensureAll("sfx/", o);
    assert.equal(await store.ensure("sfx/b.mp3", o), null);
    assert.equal(said.length, 1, said.join(" | "));
    assert.match(said[0], /the library store does not answer: ECONNREFUSED\); the store is asked again in \d+ s, a run meanwhile goes on with what this machine has/);
    // a gateway in front of a backend that is down (nginx's 502): asked once more, then the same
    const down = http.createServer((req, res) => { down.hits = (down.hits || 0) + 1; res.statusCode = 502; res.end("Bad Gateway"); });
    await new Promise((ok) => down.listen(0, "127.0.0.1", ok));
    said.length = 0;
    const g = { ...o, lib: tmp("store-lib"), at: `http://127.0.0.1:${down.address().port}`, files: { ...o.files, "sfx/c.mp3": entry(b) } };
    await store.ensureAll("sfx/", g);
    assert.equal(await store.ensure("sfx/c.mp3", g), null);
    await new Promise((ok) => down.close(ok));
    assert.equal(said.length, 1, said.join(" | "));
    assert.match(said[0], /down for now: HTTP 502\); the store is asked again in \d+ s/);
    assert.ok(down.hits <= 6, `${down.hits} requests: two a file at most, none after`);
  } finally {
    logger.warn = warn;
  }
});

test("store: the core pack (repositories, sound effects) is had at setup, every other file on first use and counted in the cache; with the store cut off mid-run, what is here is used and nothing stalls", async () => {
  const src = tmp("repo-src");
  fs.writeFileSync(path.join(src, "SKILL.md"), "# skill\n");
  const bundle = store.pack(src);
  const fx = Buffer.from("whoosh"), track = Buffer.alloc(3000, 7), model = Buffer.alloc(5000, 9);
  const s = await serve({ "repos/r.json.gz": bundle, "sfx/whoosh.mp3": fx, "music/calm/t.mp3": track, "models/m.onnx": model });
  const { logger } = require("../lib/util/log");
  const warn = logger.warn;
  logger.warn = () => {};
  try {
    const lib = tmp("store-lib");
    const files = { "repos/r.json.gz": entry(bundle), "sfx/whoosh.mp3": entry(fx), "music/calm/t.mp3": entry(track), "models/m.onnx": entry(model), "models/later.onnx": entry(model) };
    const o = { lib, files, items: {}, none: {}, at: s.at };
    await store.ensureCore(o);
    assert.deepEqual([store.ready("repos/r", o), store.ready("sfx/whoosh.mp3", o), fs.existsSync(path.join(lib, "music")), fs.existsSync(path.join(lib, "models"))], [true, true, false, false], "setup fetches the core pack only");
    assert.equal(store.cachedBytes(o), 0, "the core pack is not the cache's");
    // a run's plan names its track and its build needs the model: each downloaded once, on first need
    const [t1, t2] = await Promise.all([store.ensure("music/calm/t.mp3", o), store.ensure("music/calm/t.mp3", o)]);
    assert.equal(t1, t2);
    assert.ok(await store.ensure("models/m.onnx", o));
    assert.equal(store.cachedBytes(o), track.length + model.length);
    assert.equal(s.hits[sha(track)], 1, "never twice");
    // the store cut off mid-render: the mix reads what is here, with no request; a file never fetched gives way at once
    await s.close();
    const t0 = Date.now();
    assert.equal(await store.ensure("music/calm/t.mp3", o), t1);
    assert.equal(await store.ensure("sfx/whoosh.mp3", o), path.join(lib, "sfx", "whoosh.mp3"));
    assert.equal(await store.ensure("models/later.onnx", o), null);
    assert.equal(await store.ensure("models/later.onnx", o), null, "asked nothing more while the store is out of reach");
    assert.ok(Date.now() - t0 < 5000, `${Date.now() - t0} ms: nothing waits on the store`);
  } finally {
    logger.warn = warn;
  }
});

test("music: a track in the store but not on disk is chosen by its saved analysis, at its library path", { skip: !hasFfmpeg }, () => {
  const dir = tmp("music");
  fs.mkdirSync(path.join(dir, "calm"));
  // (a short tone: analysed like any track, then taken off disk)
  require("node:child_process").spawnSync("ffmpeg", ["-v", "error", "-f", "lavfi", "-i", "sine=f=220:d=12", "-y", path.join(dir, "calm", "Tone - Test.mp3")]);
  const file = path.join(dir, "catalog.json");
  const [t] = music.catalog({ dir, file, refresh: true, stored: () => false });
  assert.ok(t && t.duration > 10, "analysed");
  fs.rmSync(t.file);
  assert.deepEqual(music.catalog({ dir, file, refresh: true, stored: () => false }), [], "not on disk and not stored: not offered");
  const [held] = music.catalog({ dir, file, refresh: true, stored: (rel) => rel === "calm/Tone - Test.mp3" });
  assert.deepEqual([held.id, held.file, held.bpm, held.duration], [t.id, path.join(dir, "calm", "Tone - Test.mp3"), t.bpm, t.duration]);
  assert.ok(JSON.parse(fs.readFileSync(file, "utf8")).tracks[t.id], "its saved analysis stays in the catalog");
});

test("music: a trending track is in the catalog by its facts and beat map, at the library path its recipe makes its recording to (never analysed again); a committed recording, or a stored one release.json does not let ship, is what the release check finds", () => {
  // (the library's own catalog, read through a copy: nothing here writes the real one)
  const file = path.join(tmp("music-catalog"), "catalog.json");
  fs.copyFileSync(path.join(store.LIB, "music", "catalog.json"), file);
  const ig = music.catalog({ file, refresh: true }).filter((t) => t.instagram);
  assert.ok(ig.length >= 80, "the trending tracks are in the catalog");
  assert.ok(ig.every((t) => t.rel && t.file === path.join(store.LIB, "music", t.rel) && t.beatMap?.beats?.length > 50 && t.beatMap.bars.length > 10 && t.bpm > 0), "each by its beat map, at its library path");
  // a recording of one in its mood folder is never analysed again: its saved facts stand
  const dir = tmp("music-ig");
  fs.mkdirSync(path.join(dir, ig[0].mood), { recursive: true });
  fs.writeFileSync(path.join(dir, ig[0].rel), "not audio");
  const listed = music.catalog({ dir, file, refresh: true, stored: () => false });
  assert.deepEqual(listed.filter((t) => t.file && !t.instagram).map((t) => t.id), [], "not analysed");
  assert.equal(listed.find((t) => t.id === ig[0].id).file, path.join(dir, ig[0].rel));
  assert.deepEqual(music.commercialInLibrary({ file, tracked: () => [ig[0].rel, "calm/Mine - Me.mp3"], files: { "music/a/b.mp3": {} } }), [
    `library/music/${ig[0].rel}: a trending track's recording is committed`,
    "library/store.json: music/a/b.mp3 is a recording release.json does not let ship",
  ]);
  assert.deepEqual(music.commercialInLibrary({ file, files: store.manifest() }), [], "this repository commits none and stores none");
});

const VERDICTS = { "music/": { verdict: "replace" }, "music/calm/Free - A.mp3": { verdict: "keep" }, "models/m.onnx": { verdict: "attribution" }, "repos/r.json.gz": { verdict: "attribution" }, "sfx/nc.mp3": { verdict: "replace" } };

const RELEASE = "https://github.com/Owner/repo/releases/download/library";

/** A stand-in for the GitHub CLI over one release: `assets` ({name: bytes}) or null for no release yet; `calls` records every call. */
function fakeGh({ assets = {}, failUpload = false, onCreate = () => {} } = {}) {
  const calls = [], staged = [];
  const gh = (args) => {
    calls.push(args);
    const [verb, action] = args;
    if (verb !== "release") throw new Error("not a release call");
    if (action === "view") {
      if (assets === null) throw new Error("release not found");
      return JSON.stringify({ assets: Object.entries(assets).map(([name, size]) => ({ name, size })) });
    }
    if (action === "create") { assets = {}; onCreate(assets); return ""; }
    if (failUpload) throw new Error("HTTP 500\nboom");
    for (const f of args.filter((x) => path.isAbsolute(x))) { assets[path.basename(f)] = fs.statSync(f).size; staged.push(f); }
    return "";
  };
  return { gh, calls, staged };
}

test("store: the owner's upload puts only shippable files on the library release as sha256-named assets, skips what it holds, creates it when missing, writes store.json, and removes its staging folder", async () => {
  const lib = tmp("upload-lib");
  const put = (p, s) => { fs.mkdirSync(path.dirname(path.join(lib, p)), { recursive: true }); fs.writeFileSync(path.join(lib, p), s); return Buffer.from(s); };
  const free = put("music/calm/Free - A.mp3", "free");
  put("music/calm/Hit - B.mp3", "a commercial recording");
  put("sfx/nc.mp3", "non-commercial");
  const model = put("models/m.onnx", "model");
  put("repos/r/README.md", "# r\n");
  put("videos/gold-x/video.mp4", "a creator's reel");
  // (no release yet; once created it holds the free track already)
  const f = fakeGh({ assets: null, onCreate: (assets) => { assets[sha(free)] = free.length; } });
  const r = await store.upload({ lib, at: RELEASE, gh: f.gh, bundleDir: tmp("upload-bundles"), log: () => {}, verdicts: VERDICTS });
  assert.deepEqual(r, { uploaded: 2, skipped: 1, failed: 0 });
  assert.deepEqual(f.calls.map((c) => c.slice(0, 2).join(" ")), ["release view", "release create", "release view", "release upload", "release view"]);
  assert.deepEqual(f.calls[1].slice(0, 5), ["release", "create", "library", "--repo", "Owner/repo"]);
  const up = f.calls.find((c) => c[1] === "upload");
  assert.deepEqual([up.slice(0, 3), up.slice(-3)], [["release", "upload", "library"], ["--repo", "Owner/repo", "--clobber"]]);
  const names = f.staged.map((x) => path.basename(x));
  assert.ok(names.includes(sha(model)) && names.length === 2 && !names.includes(sha(free)), "the model and the repository bundle; the free track the release holds is skipped, and nothing withheld is staged");
  assert.ok(names.every((n) => /^[0-9a-f]{64}$/.test(n)), "named by sha256");
  assert.ok(!fs.existsSync(path.dirname(f.staged[0])), "the staging folder is gone");
  assert.deepEqual(Object.keys(JSON.parse(fs.readFileSync(path.join(lib, "store.json"), "utf8")).files), ["models/m.onnx", "music/calm/Free - A.mp3", "repos/r.json.gz"]);
  await assert.rejects(store.upload({ lib, at: "https://coslynx.com/api/library", gh: f.gh, log: () => {} }), /not a GitHub release address/);
});

test("store: a file the upload could not put on the release is not listed; one listed before that the release still holds stays", async () => {
  const lib = tmp("upload-held");
  fs.mkdirSync(path.join(lib, "models"), { recursive: true });
  fs.writeFileSync(path.join(lib, "models/m.onnx"), "a new model");
  const old = entry(Buffer.from("the old model"));
  fs.writeFileSync(path.join(lib, "store.json"), JSON.stringify({ files: { "models/m.onnx": old } }));
  const f = fakeGh({ assets: { [old.sha256]: old.bytes }, failUpload: true });
  const r = await store.upload({ lib, at: RELEASE, gh: f.gh, bundleDir: tmp("upload-held-b"), log: () => {}, verdicts: VERDICTS });
  assert.equal(r.failed, 1);
  assert.deepEqual(JSON.parse(fs.readFileSync(path.join(lib, "store.json"), "utf8")).files, { "models/m.onnx": old }, "a buyer's download is checked against the bytes the release serves");
});

test("store: a listed file this machine never downloaded stays listed while the release holds the same bytes; one the release lost goes", async () => {
  const lib = tmp("upload-missing");
  fs.mkdirSync(path.join(lib, "models"), { recursive: true });
  const kept = entry(Buffer.from("frame kept")), lost = entry(Buffer.from("frame lost"));
  fs.writeFileSync(path.join(lib, "store.json"), JSON.stringify({ files: { "models/m.onnx": kept, "repos/r.json.gz": lost } }));
  const f = fakeGh({ assets: { [kept.sha256]: kept.bytes } });
  await store.upload({ lib, at: RELEASE, gh: f.gh, bundleDir: tmp("upload-missing-b"), log: () => {}, verdicts: VERDICTS });
  assert.deepEqual(JSON.parse(fs.readFileSync(path.join(lib, "store.json"), "utf8")).files, { "models/m.onnx": kept });
});

test("store: a run's end deletes its own downloads, never one another live run noted too (it picked the same film, or downloads into the same work folder)", async () => {
  const lib = tmp("store-run");
  const items = { "videos/b/": { source: "https://example.com/b", get: "view", files: {}, download: { source: "https://example.com/b.mp4", get: "http" } } };
  for (const s of ["a", "b"]) { fs.mkdirSync(path.join(lib, "videos", s), { recursive: true }); fs.writeFileSync(path.join(lib, "videos", s, "video.mp4"), "v"); }
  const work = path.join(lib, ".work", "w1");
  fs.mkdirSync(work, { recursive: true });
  const o = { lib, files: {}, items, none: {} };
  // (b downloaded by another run before: this run picks it, so it is noted for this run too)
  fs.writeFileSync(path.join(lib, ".downloaded.json"), JSON.stringify({ "videos/b/video.mp4": require("../lib/recipes").idOf(items["videos/b/"]) }));
  const runFile = path.join(lib, ".run-downloads.json");
  const other = process.ppid;
  fs.writeFileSync(runFile, JSON.stringify([{ rel: "videos/a/video.mp4", pid: process.pid, at: Date.now() }, { rel: "videos/b/video.mp4", pid: other, at: Date.now() }, { work, pid: process.pid, at: Date.now() }, { work, pid: other, at: Date.now() }]));
  assert.equal(await store.ensure("videos/b/video.mp4", o), path.join(lib, "videos", "b", "video.mp4"));
  assert.deepEqual(store.cleanRun(o), ["videos/a/video.mp4"]);
  assert.deepEqual([fs.existsSync(path.join(lib, "videos", "b", "video.mp4")), fs.existsSync(work)], [true, true], "the other run's film and work folder stay");
  assert.deepEqual(JSON.parse(fs.readFileSync(runFile, "utf8")).map((e) => e.pid), [other, other]);
});

test("store: a download cut off mid-file goes on from where it stopped with a Range, and is checked by its sha256", async () => {
  const bytes = crypto.randomBytes(200000);
  const ranges = [];
  let cut = true;
  const server = http.createServer((req, res) => {
    ranges.push(req.headers.range || null);
    const m = /^bytes=(\d+)-$/.exec(req.headers.range || "");
    const from = m ? Number(m[1]) : 0;
    if (from) { res.writeHead(206, { "Content-Range": `bytes ${from}-${bytes.length - 1}/${bytes.length}`, "Content-Length": bytes.length - from }); return res.end(bytes.subarray(from)); }
    res.writeHead(200, { "Content-Length": bytes.length });
    // (the first answer dies half way: a deploy of the backend mid-sync)
    if (cut) { cut = false; res.write(bytes.subarray(0, 80000)); return setTimeout(() => res.destroy(), 50); }
    res.end(bytes);
  });
  await new Promise((ok) => server.listen(0, "127.0.0.1", ok));
  const { logger } = require("../lib/util/log");
  const warn = logger.warn;
  logger.warn = () => {};
  try {
    const lib = tmp("store-lib");
    const o = { lib, files: { "models/m.onnx": entry(bytes) }, items: {}, none: {}, at: `http://127.0.0.1:${server.address().port}` };
    const got = await store.ensure("models/m.onnx", o);
    assert.equal(got, path.join(lib, "models", "m.onnx"));
    assert.ok(fs.readFileSync(got).equals(bytes));
    assert.equal(ranges[0], null);
    assert.match(String(ranges[1]), /^bytes=\d+-$/, "the second try asks only for the rest");
    assert.ok(Number(/\d+/.exec(ranges[1])[0]) > 0);
    assert.deepEqual(fs.readdirSync(path.join(lib, "models")), ["m.onnx"], "no part file is left");
  } finally {
    logger.warn = warn;
    await new Promise((ok) => server.close(ok));
  }
});

test("store: inside a run the core pack is waited for while the backend is down, never gone on without; a stop or a refusal ends the wait", async () => {
  const fx = Buffer.from("whoosh");
  let up = false, refuse = false;
  const server = http.createServer((req, res) => { if (refuse) { res.statusCode = 401; return res.end(); } if (!up) { res.statusCode = 502; return res.end(); } res.end(fx); });
  await new Promise((ok) => server.listen(0, "127.0.0.1", ok));
  const at = `http://127.0.0.1:${server.address().port}`;
  const { logger } = require("../lib/util/log");
  const warn = logger.warn;
  logger.warn = () => {};
  try {
    const o = () => ({ lib: tmp("store-lib"), files: { "sfx/whoosh.mp3": entry(fx) }, items: {}, none: {}, at: `${at}/${Math.random()}` });
    const a = o();
    setTimeout(() => { up = true; }, 150);
    await store.ensureCore(a, { wait: true, retryMs: 100 });
    assert.deepEqual(store.coreMissing(a), [], "had once the backend came back");
    up = false;
    await store.ensureCore(o(), { wait: false });
    let stop = false;
    setTimeout(() => { stop = true; }, 150);
    await assert.rejects(store.ensureCore(o(), { wait: true, retryMs: 100, stopped: () => stop }), /core pack.*stopped/);
    await assert.rejects(store.ensureCore(o(), { wait: true, retryMs: 100, maxMs: 0 }), /did not answer/);
    refuse = true;
    await assert.rejects(store.ensureCore(o(), { wait: true, retryMs: 100 }), /refused/);
  } finally {
    logger.warn = warn;
    await new Promise((ok) => server.close(ok));
  }
});
