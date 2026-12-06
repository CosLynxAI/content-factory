// What is ours to send (library/release.json, lib/store.js shippable): the backend serves only it, the release check
// fails a store file that is not, or a shipped entry without its verdict, licence file or credit; a gold reel's own media
// is never ours; and the doctor asks the backend whether it takes this copy's key. No network.
require("./_env"); // isolated even when run on its own
const test = require("node:test");
const assert = require("node:assert/strict");
const fs = require("node:fs");
const path = require("node:path");
const http = require("node:http");
const crypto = require("node:crypto");

const store = require("../lib/store");
const library = require("../lib/library");
const { check, gaps, unlicensed } = require("../scripts/release-check");
// (the owner's own material is here: the owner's factory, never a user's copy)
const OWNER = fs.existsSync(path.join(__dirname, "..", "owner", "videos"));
const { withConfig } = require("./_env");
const { tmp } = require("./_fixtures");

const sha = (b) => crypto.createHash("sha256").update(b).digest("hex");
const entry = (b) => ({ bytes: b.length, sha256: sha(b) });
/** The first run of `n` words (lower case, punctuation dropped) `text` shares with `source`; "" for none. */
function sharedRun(text, source, n) {
  const words = (t) => t.toLowerCase().replace(/[’‘]/g, "'").match(/[a-z0-9]+(?:['.][a-z0-9]+)*/g) || [];
  const s = words(source), t = words(text);
  const runs = new Set(s.slice(0, Math.max(0, s.length - n + 1)).map((_, i) => s.slice(i, i + n).join(" ")));
  for (let i = 0; i + n <= t.length; i++) if (runs.has(t.slice(i, i + n).join(" "))) return t.slice(i, i + n).join(" ");
  return "";
}
const VERDICTS = {
  "music/": { verdict: "replace", licence: "commercial" },
  "music/calm/Free - A.mp3": { verdict: "keep", licence: "CC0-1.0" },
  "sfx/ok.mp3": { verdict: "attribution", licence: "CC-BY-4.0" },
  "sfx/nc.mp3": { verdict: "replace", licence: "CC-BY-NC-4.0" },
  "videos/": { verdict: "drop", licence: "theirs" },
  "videos/ours/": { verdict: "attribution", licence: "MIT" },
};

test("release: a path's verdict is its own entry, else the longest folder it sits in; keep and attribution ship, no verdict never does", () => {
  assert.equal(store.verdictOf("music/calm/Free - A.mp3", VERDICTS).key, "music/calm/Free - A.mp3");
  assert.equal(store.verdictOf("music/calm/Hit - B.mp3", VERDICTS).key, "music/");
  assert.equal(store.verdictOf("videos/ours/video.mp4", VERDICTS).key, "videos/ours/", "the longest folder wins");
  assert.equal(store.verdictOf("models/m.onnx", VERDICTS), null);
  assert.deepEqual(["music/calm/Free - A.mp3", "sfx/ok.mp3", "sfx/nc.mp3", "videos/theirs/video.mp4", "videos/ours/video.mp4", "models/m.onnx"].map((p) => store.shippable(p, VERDICTS)), [true, true, false, false, true, false]);
});

test("release: library/release.json sends the two open films, every effect kind and every music folder, and none of the commercial music", () => {
  assert.equal(store.shippable("videos/tessel-launch/video.mp4"), true, "an MIT film ships");
  assert.equal(store.shippable("videos/hm-zooming-into-a-cpu-branch/video.mp4"), false, "a studio's film is a recipe");
  assert.equal(store.shippable("repos/anatomy.json.gz"), true);
  const sfx = JSON.parse(fs.readFileSync(path.join(store.LIB, "sfx", "catalog.json"), "utf8"));
  const kinds = new Set(Object.values(sfx).map((s) => s.kind));
  const shipped = new Set(Object.entries(sfx).filter(([f]) => store.shippable(`sfx/${f}`)).map(([, s]) => s.kind));
  assert.deepEqual([...kinds].filter((k) => !shipped.has(k)), [], "every effect kind keeps a file that ships");
  const tracks = Object.values(JSON.parse(fs.readFileSync(path.join(store.LIB, "music", "catalog.json"), "utf8")).tracks);
  for (const mood of new Set(tracks.map((t) => t.mood).filter(Boolean))) assert.ok(tracks.filter((t) => t.mood === mood && store.shippable(`music/${t.rel}`)).length >= 3, `${mood}: three tracks that ship`);
  assert.equal(store.shippable("music/educational/Glue - Bicep.mp3"), false, "a commercial recording never ships");
  // (a gold reel ships our own work in it, never the creator's video or frames)
  const gold = fs.readdirSync(path.join(store.LIB, "videos")).filter((s) => s.startsWith("gold-"));
  assert.ok(gold.length > 0);
  for (const slug of gold) {
    for (const f of ["meta.json", "motion.json", "study.md"]) assert.ok(store.shippable(`videos/${slug}/${f}`), `${slug}/${f} ships`);
    // (the study that ships is ours: it tells the reel in our own words, so it shares no run of
    // more than 15 words with prompt.md, the owner's raw notes that quote the creator, and quotes 40 words at most)
    const study = fs.readFileSync(path.join(store.LIB, "videos", slug, "study.md"), "utf8");
    const quoted = [...study.matchAll(/“([^”]*)”|"([^"\n]*)"/g)].join(" ").split(/\s+/).filter(Boolean).length;
    assert.ok(quoted <= 40, `${slug}/study.md ships with ${quoted} quoted words`);
    // (its beat sheet gives each line's gist, never the script retold line by line)
    const sheet = study.split(/^## /m).find((s) => s.startsWith("3. Beat sheet")).split("\n").filter((l) => l.trim().startsWith("|")).map((l) => l.trim().replace(/^\||\|$/g, "").split("|"));
    const said = sheet[0].findIndex((c) => c.trim().startsWith("what is said"));
    assert.ok(said >= 0, `${slug}/study.md: its beat sheet has a what is said column`);
    for (const row of sheet.slice(2)) assert.ok((row[said].match(/[\p{L}\p{N}']+/gu) || []).length <= 12, `${slug}/study.md at ${row[0].trim()}: a gist of 12 words at most`);
    // (the owner's notes are in owner/, on the owner's machine only: a user's copy has the study alone)
    const notes = path.join(__dirname, "..", "owner", "videos", slug, "prompt.md");
    if (OWNER) assert.ok(fs.existsSync(notes), `${slug}: the owner's notes in owner/`);
    // (its header repeats meta.json: the title, the address and the credit)
    if (OWNER) assert.equal(sharedRun(study.slice(study.indexOf("\n## ")), fs.readFileSync(notes, "utf8"), 16), "", `${slug}/study.md quotes its prompt.md`);
    for (const f of ["video.mp4", "contact.jpg", "sheet16.jpg", "hook.jpg", "prompt.md"]) assert.equal(store.shippable(`videos/${slug}/${f}`), false, `${slug}/${f} is withheld`);
  }
  const mistaken = { "videos/gold-x/": { verdict: "keep" }, "videos/gold-x/hook.jpg": { verdict: "attribution" } };
  assert.deepEqual(["videos/gold-x/hook.jpg", "videos/gold-x/video.mp4", "videos/gold-x/prompt.md", "videos/gold-x/study.md"].map((p) => store.shippable(p, mistaken)), [false, false, false, true], "no verdict ships a gold reel's own media or the owner's notes");
  assert.equal(sharedRun("one two three four five", "x one two three four y", 4), "one two three four");
  assert.equal(sharedRun("one two three four five", "x one two three y", 4), "");
});

test("release check: a stored file with no verdict, a shipped entry with no licence, licence file or credit, a licence inside a withheld repository, or a sound under any licence but CC0 or ours fails", () => {
  const root = tmp("release-check");
  fs.mkdirSync(path.join(root, "library", "licences"), { recursive: true });
  fs.writeFileSync(path.join(root, "library", "licences", "CC0.txt"), "CC0");
  fs.mkdirSync(path.join(root, "library", "repos", "nc"), { recursive: true });
  fs.writeFileSync(path.join(root, "library", "repos", "nc", "LICENSE"), "NC");
  const ok = { verdict: "keep", licence: "CC0-1.0", licenceFile: "library/licences/CC0.txt", credit: "a.mp3" };
  const verdicts = { "sfx/a.mp3": ok, "sfx/nc.mp3": { verdict: "drop", licence: "NC" }, "repos/nc.json.gz": { verdict: "drop", licence: "NC" } };
  const files = { "sfx/a.mp3": entry(Buffer.from("a")) };
  const clean = check({ root, files, verdicts, thirdParty: "| a.mp3 | by someone | CC0 |" });
  assert.deepEqual([clean.problems, clean.shipped], [[], ["sfx/a.mp3"]]);
  const bad = check({
    root,
    files: { ...files, "sfx/new.mp3": entry(Buffer.from("c")), "sfx/nc.mp3": entry(Buffer.from("b")) },
    verdicts: { ...verdicts, "sfx/b.mp3": { ...ok, credit: "b.mp3", licenceFile: "" }, "sfx/c.mp3": { ...ok, credit: "", licence: "" }, "sfx/d.mp3": { ...ok, licenceFile: "library/repos/nc/LICENSE", credit: "d.mp3" }, "sfx/e.mp3": { ...ok, licenceFile: "library/licences/gone.txt", credit: "a.mp3" }, "sfx/f.mp3": { verdict: "maybe" }, "sfx/g.mp3": { ...ok, verdict: "attribution", licence: "CC-BY-4.0" } },
    thirdParty: "| a.mp3 |",
  });
  assert.deepEqual(bad.problems, [
    "sfx/b.mp3: ships with no licence file",
    'sfx/b.mp3: THIRD_PARTY.md does not credit it ("b.mp3")',
    "sfx/c.mp3: ships with no licence named",
    "sfx/c.mp3: ships with no credit",
    "sfx/d.mp3: its licence file library/repos/nc/LICENSE is in repos/nc, which does not ship",
    'sfx/d.mp3: THIRD_PARTY.md does not credit it ("d.mp3")',
    "sfx/e.mp3: its licence file library/licences/gone.txt is not on disk",
    'sfx/f.mp3: verdict "maybe" is not one of keep, attribution, replace, drop',
    "sfx/g.mp3: a sound ships only under CC0 or as our own, not CC-BY-4.0",
    "sfx/new.mp3: in library/store.json with no verdict in library/release.json",
    "sfx/nc.mp3: in library/store.json, but release.json withholds it: a third-party item is a recipe (library/recipes.json), never a file the backend serves",
  ]);
});

// (its repositories' licence files are on disk once the library is synced: a fresh clone has none yet)
test("gaps: nothing a run or the film agent reads names a library file a copy cannot have, and the library holds none (the owner's factory and a user's are one system)", () => {
  assert.deepEqual(gaps(), []);
  // a throwaway factory: a card sending the agent to a film's prompt that never ships, a need line to a repository with
  // neither a bundle nor a recipe, a track no recipe makes, and the owner's notes left in the library
  const root = tmp("gaps");
  const put = (rel, body) => { fs.mkdirSync(path.dirname(path.join(root, rel)), { recursive: true }); fs.writeFileSync(path.join(root, rel), typeof body === "string" ? body : JSON.stringify(body)); };
  put("library/craft/menu.json", [{ id: "a", source: ["library/videos/theirs/prompt.md#cut", "library/videos/theirs/", "library/videos/gold-x/sheet16.jpg", "engine/x.ts"] }]);
  put("library/craft/devices.json", []);
  put("library/music/catalog.json", { tracks: { a: { rel: "calm/ok.mp3" }, b: { rel: "calm/gone.mp3" } } });
  put("library/sfx/catalog.json", {});
  put("library/shelf.json", { films: [{ slug: "gold-x" }], negative: [{ slug: "nope" }] });
  put("library/videos/theirs/meta.json", {});
  put("library/videos/theirs/prompt.md", "the owner's notes\n");
  put("engine/x.ts", "");
  const verdicts = { "videos/": { verdict: "drop" }, "videos/theirs/meta.json": { verdict: "keep" }, "videos/gold-x/meta.json": { verdict: "keep" }, "music/calm/ok.mp3": { verdict: "keep" } };
  const items = { "videos/gold-x/": { get: "view", files: { "sheet16.jpg": {} } } };
  const lib = { NEEDS: [["x", [["repos/nc/SKILL.md"], ["videos/theirs/meta.json"]]]], HYPERFRAMES: [], REPO_NOTES: { ok: {} } };
  assert.deepEqual(gaps({ root, verdicts, items: { ...items, "repos/ok/": {} }, library: lib }), [
    "library/craft/menu.json (a) names library/videos/theirs/prompt.md#cut",
    "LIBRARY.md names library/repos/nc/SKILL.md",
    "library/shelf.json names library/videos/nope/",
    "library/music/catalog.json names library/music/calm/gone.mp3",
    "library/videos/theirs/prompt.md is a file a copy cannot have, in the library a run reads: move it to owner/",
  ]);
});

test("licence-clean: no recipe downloads another's media, no commercial recording is in the library or the store", () => {
  const recipes = require("../lib/recipes");
  assert.deepEqual(unlicensed(), [], "this factory is clean");
  assert.deepEqual(recipes.offending({
    "videos/ok/": { source: "https://www.instagram.com/p/x/", get: "view", seconds: 9, files: { "contact.jpg": {} } },
    "videos/dl/": { source: "https://www.instagram.com/p/y/", get: "yt-dlp", files: { "video.mp4": {} } },
    "videos/down/": { source: "https://www.instagram.com/p/z/", get: "view", files: {}, download: { source: "https://www.instagram.com/p/z/", get: "yt-dlp" } },
    "videos/badown/": { source: "https://www.instagram.com/p/w/", get: "view", files: {}, download: { source: "file:///c/x.mp4", get: "curl" } },
    "videos/file/": { source: "file:///c/x.mp4", get: "view", files: {} },
    "sources/a/1.jpg": { from: "videos/ok/", get: "view", at: 1, size: "10x10" },
    "sources/a/2.jpg": { from: "videos/none/", get: "view", at: 1, size: "10x10" },
    "sources/a/3.jpg": { from: "https://x.com/v.mp4", get: "http", at: 1, size: "10x10" },
    "music/calm/Hit - Them.mp3": { source: "https://www.youtube.com/watch?v=x", at: 0 },
    "music/calm/Nowhere.mp3": { source: "", at: 0 },
    "sfx/boom.mp3": { source: "https://example.com/boom.mp3" },
    "repos/r/": { source: "https://github.com/o/r", commit: "abcdef1", keep: ["src/a.js", "data/song.mp3"] },
  }), [
    'videos/dl/: made by "yt-dlp", not "view": every film and still can be watched on its page',
    "videos/dl/: lists video.mp4 among its frames: a film's video is its download's",
    "videos/badown/: its download is not yt-dlp or http from a public https address",
    "videos/file/: its source is not a public https address",
    "sources/a/2.jpg: its film videos/none/ has no recipe",
    'sources/a/3.jpg: made by "http", not "view": every film and still can be watched on its page',
    "music/calm/Nowhere.mp3: its source is not a public https address",
    "sfx/boom.mp3: no recipe makes a file of this kind",
    "repos/r/: keeps data/song.mp3, a media file",
  ]);
  const lines = unlicensed({ items: {}, music: { commercialInLibrary: () => ["library/music/calm/Hit - Them.mp3: a commercial recording (an Instagram track) in the library"] } });
  assert.deepEqual(lines, ["library/music/calm/Hit - Them.mp3: a commercial recording (an Instagram track) in the library"]);
});

test("film recipes open the film's public page wherever its catalog names one that is up; its maker's video file only where the gallery page is gone", () => {
  const { items } = JSON.parse(fs.readFileSync(path.join(store.LIB, "recipes.json"), "utf8"));
  const raw = /\.(mp4|m4v|mov|webm)(\?|$)/i, gone = /^https:\/\/(www\.)?motionpromptgallery\.com\//i;
  const files = Object.entries(items).filter(([k, r]) => k.startsWith("videos/") && raw.test(String(r.source)));
  for (const [k] of files) {
    const meta = JSON.parse(fs.readFileSync(path.join(store.LIB, k, "meta.json"), "utf8"));
    assert.ok(!/^https:\/\//.test(meta.url || "") || raw.test(meta.url) || gone.test(meta.url), `${k}: its page ${meta.url} is up, but its recipe opens ${items[k].source}`);
  }
  assert.ok(files.length <= 8, `${files.length} films open a video file`);
});

test("release check: the repository's own release.json passes", { skip: !fs.existsSync(path.join(store.LIB, "repos", "anatomy", "LICENSE")) }, () => {
  const r = check();
  assert.deepEqual(r.problems, []);
  assert.ok(r.shipped.length > 100);
});

test("every package lib/ and scripts/ load is declared in package.json, never had only through another package's dependencies", () => {
  const root = path.join(__dirname, "..");
  const pkg = JSON.parse(fs.readFileSync(path.join(root, "package.json"), "utf8"));
  const declared = new Set(Object.keys({ ...pkg.dependencies, ...pkg.devDependencies }));
  const builtin = new Set(require("node:module").builtinModules);
  const files = (d) => fs.readdirSync(path.join(root, d), { recursive: true }).filter((f) => /\.js$/.test(f) && !/public[\/]/.test(f)).map((f) => path.join(root, d, f));
  const missing = new Set();
  for (const f of [...files("lib"), ...files("scripts")]) {
    for (const [, name] of fs.readFileSync(f, "utf8").matchAll(/(?:require|import)\("([^./"][^"]*)"\)/g)) {
      const base = name.startsWith("@") ? name.split("/").slice(0, 2).join("/") : name.split("/")[0];
      if (!builtin.has(base) && !base.startsWith("node:") && !declared.has(base)) missing.add(`${base} (${path.relative(root, f)})`);
    }
  }
  assert.deepEqual([...missing], []);
});
