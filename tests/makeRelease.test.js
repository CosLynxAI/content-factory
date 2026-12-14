// scripts/make-release.js, the one-time exporter of the open-source release: the tree is HEAD's tracked files (never the
// working tree), less the internal (owner/ among it), nothing rewritten; a file the library withholds, a gap, a file whose
// path or content matches an identity or local-path pattern fails it. A throwaway git repo stands in for this one.
require("./_env"); // isolated even when run on its own
const test = require("node:test");
const assert = require("node:assert/strict");
const fs = require("node:fs");
const path = require("node:path");
const { spawnSync } = require("node:child_process");
const release = require("../scripts/make-release");
const { tmp } = require("./_fixtures");
const makeRelease = release.makeRelease;
// (the identity patterns: the owner's file, never in git, is owner/scan-patterns.txt; the tests' stand in for it)
const PATTERNS = "# a comment\ntext:\\bzork\nquuxlabs\nblorf\n";
// (a source the release withholds, assembled here: no shipped file may name it)
const NC = "lemo" + "-wake";

function repo(files) {
  const dir = tmp("release-src");
  for (const [rel, body] of Object.entries(files)) {
    fs.mkdirSync(path.dirname(path.join(dir, rel)), { recursive: true });
    fs.writeFileSync(path.join(dir, rel), typeof body === "string" ? body : JSON.stringify(body));
  }
  const git = (...a) => assert.equal(spawnSync("git", a, { cwd: dir, encoding: "utf8" }).status, 0, a.join(" "));
  git("init", "-q");
  git("add", "-A");
  git("-c", "user.name=test", "-c", "user.email=test@example.com", "commit", "-q", "-m", "x");
  fs.mkdirSync(path.join(dir, "owner"), { recursive: true });
  fs.writeFileSync(path.join(dir, "owner", "scan-patterns.txt"), PATTERNS);
  return dir;
}

const FILES = {
  ".gitignore": "node_modules/\n.env\n/state/\n/library/videos/*/video.mp4\n",
  "README.md": "# The factory\n",
  "package.json": '{ "name": "x", "version": "1.0.0" }\n',
  "owner/docs/NOTES.md": "internal\n",
  "LICENSE": "MIT\n",
  "docs/SETUP.md": "setup\n",
  "state/codex/notes.md": "internal\n",
  "notes/LEAKS.md": "internal\n",
  "owner/videos/theirs/prompt.md": "the owner's notes on a film that may not ship\n",
  "owner/bench-sources.json": [{ id: "theirs", refs: ["library/sources/nc/1.jpg"] }],
  "bench/history.json": [],
  "lib/bench/stage.js": "// the bench\n",
  "tests/smoke.test.js": "// the release's own suite\n",
  "tests/other.test.js": "// a test\n",
  "fixtures/a.json": {},
  "scripts/make-guide.js": "// owner tooling\n",
  ".github/workflows/test.yml": "on: workflow_dispatch\n",
  "docs/PIPELINE.md": "internal\n",
  "docs/guide/chapters/a.html": "the guide's source\n",
  "docs/guide/Content-Factory-Guide.pdf": "%PDF\n",
  "docs/assets/a.jpg": "jpg",
  ".env.example": "FACTORY_STORE_KEY=\n",
  "config.js": 'module.exports = { machine: { libraryStore: "https://github.com/CosLynxAI/content-factory/releases/download/library", // where\n } };\n',
  "THIRD_PARTY.md": "ours\n",
  "library/licences/MIT.txt": "MIT\n",
  "library/release.json": { verdicts: {
    "videos/": { verdict: "drop" },
    "videos/theirs/meta.json": { verdict: "keep" },
    "videos/gold-x/": { verdict: "keep" },
    "videos/ours/": { verdict: "attribution", licence: "MIT", licenceFile: "library/licences/MIT.txt", credit: "ours" },
    "music/": { verdict: "replace" },
    "music/calm/ok.mp3": { verdict: "keep", licence: "CC0", licenceFile: "library/licences/gone.txt", credit: "ours" },
    "sfx/ok.mp3": { verdict: "keep" },
    "repos/ok.json.gz": { verdict: "keep" },
  } },
  "library/videos/ours/meta.json": {},
  "library/videos/ours/prompt.md": "how our film was made\n",
  "library/videos/theirs/meta.json": {},
  "library/videos/gold-x/meta.json": {},
  "library/videos/gold-x/study.md": "our study\n",
  "library/music/catalog.json": { note: "n", tracks: { a: { rel: "calm/ok.mp3" }, b: { rel: "calm/theirs.mp3" } } },
  "library/sfx/catalog.json": { "ok.mp3": {} },
  "library/shelf.json": { films: [{ slug: "ours" }, { slug: "gold-x" }], negative: [{ slug: "theirs" }] },
  "library/craft/menu.json": [{ id: "a", source: ["engine/x.ts", "library/videos/theirs/", "library/videos/ours/prompt.md#made", "library/repos/ok/a.md#x"] }],
  "library/store.json": { files: { "videos/ours/video.mp4": { bytes: 1 } } },
  "library/recipes.json": { items: { "music/calm/theirs.mp3": { source: "https://www.youtube.com/watch?v=x" }, "videos/gold-x/": { source: "https://www.instagram.com/p/x/", files: { "video.mp4": {}, "sheet16.jpg": {} } } }, none: {} },
};
const clean = () => ({ problems: [], shipped: ["videos/ours/video.mp4"] });
const noGaps = () => [];
const files = (d, sub = "") => fs.readdirSync(path.join(d, sub), { withFileTypes: true }).filter((e) => e.name !== ".git").flatMap((e) => (e.isDirectory() ? files(d, `${sub}${e.name}/`) : [`${sub}${e.name}`])).sort();

test("make-release: HEAD's files less the internal (owner/ among it), nothing rewritten, a summary", async () => {
  const root = repo(FILES);
  fs.writeFileSync(path.join(root, "docs/SETUP.md"), "a working-tree edit\n");
  fs.writeFileSync(path.join(root, "untracked.md"), "not committed\n");
  const out = path.join(tmp("release-out"), "tree");
  let asked, gapsAt;
  const r = await makeRelease({ root, out, check: (o) => ((asked = o), clean()), gaps: (o) => ((gapsAt = o), []) });
  assert.deepEqual(files(out), [".env.example", ".github/workflows/test.yml", ".gitignore", "LICENSE", "README.md", "THIRD_PARTY.md", "bench/history.json", "config.js", "docs/PIPELINE.md", "docs/SETUP.md", "docs/assets/a.jpg", "docs/guide/Content-Factory-Guide.pdf", "docs/guide/chapters/a.html", "fixtures/a.json", "lib/bench/stage.js", "library/craft/menu.json", "library/licences/MIT.txt", "library/music/catalog.json", "library/recipes.json", "library/release.json", "library/sfx/catalog.json", "library/shelf.json", "library/store.json", "library/videos/gold-x/meta.json", "library/videos/gold-x/study.md", "library/videos/ours/meta.json", "library/videos/ours/prompt.md", "library/videos/theirs/meta.json", "package.json", "requirements.json", "scripts/make-guide.js", "tests/other.test.js", "tests/smoke.test.js"]);
  const read = (rel) => fs.readFileSync(path.join(out, rel), "utf8");
  assert.equal(read("docs/SETUP.md"), "setup\n", "HEAD's, not the working tree's");
  assert.deepEqual(JSON.parse(read("requirements.json")), require("../lib/requirements").data(), "what a computer and a person need: the release's one record");
  assert.equal(read(".env.example"), FILES[".env.example"], "the repo's own, as it is");
  assert.equal(read("config.js"), FILES["config.js"], "the backend's address as it is");
  assert.equal(read("LICENSE"), "MIT\n", "the repo's own licence ships as it is");
  for (const f of ["library/music/catalog.json", "library/store.json"]) assert.equal(read(f), JSON.stringify(FILES[f]), `${f} as the repo has it: the owner's content is the copy's`);
  assert.deepEqual(Object.keys(asked.files), ["videos/ours/video.mp4"], "the release check sees what ships");
  assert.equal(gapsAt.root, out, "the gaps are the tree's");
  assert.deepEqual(r.problems, ["music/calm/ok.mp3: its licence file library/licences/gone.txt is not in the tree"]);
  assert.equal(r.dropped[release.leftOut("owner/x")], 3);
  assert.ok(r.warnings.includes("not committed, so not in this release: docs/SETUP.md (commit, then make the release again)"), r.warnings.join("; "));
  assert.equal(r.files, 33);
  assert.equal(r.dropped["internal notes"], 1);
  assert.ok(r.bytes > 0);
  assert.equal(r.committed, false, "a problem commits nothing");
  assert.notEqual(spawnSync("git", ["rev-parse", "HEAD"], { cwd: out }).status, 0);
  const full = tmp("release-out");
  fs.writeFileSync(path.join(full, "x.txt"), "x");
  await assert.rejects(() => makeRelease({ root, out: full, check: clean, gaps: noGaps }), /is not empty/);
  await assert.rejects(() => makeRelease({ root, out: path.join(root, "release"), check: clean, gaps: noGaps }), /inside the repo/);
  await assert.rejects(() => makeRelease({ root, out: path.dirname(root), check: clean, gaps: noGaps }), /holds it/);
  await assert.rejects(() => makeRelease({ root, out: path.join(tmp("release-out"), "t3"), version: "2", check: clean, gaps: noGaps }), /not x\.y\.z/);
});

test("make-release: a file the library withholds, a gap, a file or path matching an identity or local-path pattern, a withheld source, a doc's link or a require to what does not ship, or a release check problem, fails it", async () => {
  const root = repo({ ...FILES, "channel.json": "{}\n", "brand/fonts/x.ttf": "font", "lib/a.js": '// by Zork10\nrequire("./owner/stage");\n', "lib/b.js": "// C:\\Users\\x\\y\n", "lib/blorf.js": "x\n", "docs/STUDIO.md": "write to someone@quuxlabs.com\n", "docs/SECURITY.md": "rebuilt from what " + NC + " showed\n", "owner/notes.md": NC + ", Zork10\n", "lib/feed.xml": "Jimi Hendrix\n",
    "lib/local.js": "// /home/example-user/project/file.js\n",
    "README.md": '[Setup](docs/SETUP.md), [the launch notes](owner/docs/NOTES.md#steps), [a site](https://example.com), `[code](x.md)`, <img src="docs/assets/a.jpg"> <img src="docs/assets/gone.jpg">\n', "library/videos/gold-x/hook.jpg": "jpg", "library/videos/theirs/prompt.md": "theirs\n" });
  const out = path.join(tmp("release-out"), "tree");
  const r = await makeRelease({ root, out, check: () => ({ problems: ["sfx/x.mp3: ships with no credit"], shipped: [] }), gaps: () => ["library/craft/menu.json (a) names library/videos/nc/prompt.md"] });
  assert.deepEqual(JSON.parse(fs.readFileSync(path.join(out, "library/store.json"), "utf8")), FILES["library/store.json"], "the store's list as it is");
  const named = r.problems.filter((p) => p.startsWith("matches an identity"));
  assert.deepEqual(named.map((p) => p.split(": ")[1]), ["docs/STUDIO.md:1", "lib/a.js:1", "lib/b.js:1", "lib/blorf.js:path", "lib/local.js:1"], "a path is scanned as well as contents; Hendrix is not a hit, and owner/ is not scanned");
  assert.deepEqual(r.problems.filter((p) => /withheld source/.test(p)), ["names a withheld source: docs/SECURITY.md:1: lemo-?wake"]);
  assert.deepEqual(r.problems.filter((p) => /does not ship/.test(p)), ["a doc links to what does not ship: README.md: owner/docs/NOTES.md", "a doc links to what does not ship: README.md: docs/assets/gone.jpg", "a shipped file loads what does not ship: lib/a.js: ./owner/stage"], "a link outside, in code or to what ships is none");
  assert.ok(r.problems.includes("release check: sfx/x.mp3: ships with no credit"));
  assert.ok(r.problems.includes("the copy lacks what this sends a run to: library/craft/menu.json (a) names library/videos/nc/prompt.md"));
  assert.deepEqual(r.problems.filter((p) => /move it to owner/.test(p)), ["library/videos/gold-x/hook.jpg: library/release.json withholds it, yet git tracks it in the library: move it to owner/", "library/videos/theirs/prompt.md: library/release.json withholds it, yet git tracks it in the library: move it to owner/"], "a gold reel's hook strip never ships, whatever its verdict");
  assert.deepEqual(r.problems.filter((p) => /user's own/.test(p)), ["brand/fonts/x.ttf: a user's own file, which never ships", "channel.json: a user's own file, which never ships"]);
  assert.equal(require("../lib/store").shippable("brand/fonts/x.ttf", []), false, "the brand's own files are never the library's to send");
});

test("make-release: the first release commits and tags one commit in an empty folder or an empty clone; a folder with anything in it, or commits, is refused", async () => {
  const lockOf = (v) => `${JSON.stringify({ name: "x", version: v, lockfileVersion: 3, packages: { "": { name: "x", version: v } } }, null, 2)}\n`;
  // (two shipped files the release tree's .gitignore hides: a card strip under the craft pack's /library/craft/, and our
  // own film's frame, which the repo tracks with add -f)
  const root = repo({ ...FILES, ".gitignore": `${FILES[".gitignore"]}/library/videos/*/contact.jpg\n`, "library/licences/gone.txt": "CC0\n", "package-lock.json": lockOf("1.0.0"), "library/craft/cuts/dolly.jpg": "jpg" });
  fs.writeFileSync(path.join(root, "library/videos/ours/contact.jpg"), "jpg");
  for (const a of [["add", "-f", "library/videos/ours/contact.jpg"], ["-c", "user.name=test", "-c", "user.email=test@example.com", "commit", "-q", "-m", "frame"]]) assert.equal(spawnSync("git", a, { cwd: root }).status, 0, a.join(" "));
  // an empty clone of the public repo: a git repo with no commit, its branch named master here
  const out = tmp("release-out");
  assert.equal(spawnSync("git", ["init", "-q", "-b", "master", out]).status, 0);
  const at = (...a) => spawnSync("git", a, { cwd: out, encoding: "utf8" }).stdout.trim();
  const first = await makeRelease({ root, out, check: clean, gaps: noGaps, version: "1.2.3" });
  assert.deepEqual(first.problems, []);
  assert.ok(first.committed);
  const committedFiles = at("ls-tree", "-r", "--name-only", "HEAD").split("\n");
  for (const rel of ["library/craft/cuts/dolly.jpg", "library/videos/ours/contact.jpg", "LICENSE"]) assert.ok(committedFiles.includes(rel), `${rel} ships, though the tree's .gitignore hides it`);
  assert.equal(at("tag", "-l"), "v1.2.3");
  assert.equal(at("symbolic-ref", "--short", "HEAD"), "main");
  assert.equal(at("rev-list", "--count", "HEAD"), "1");
  assert.equal(at("log", "-1", "--format=%an <%ae> %s"), "Content Factory <release@content-factory.invalid> v1.2.3", "never the owner's git identity");
  assert.equal(at("status", "--porcelain"), "");
  assert.match(fs.readFileSync(path.join(out, "package.json"), "utf8"), /"version": "1\.2\.3"/);
  assert.equal(fs.readFileSync(path.join(out, "package-lock.json"), "utf8"), lockOf("1.2.3"), "the lock's version too");
  // it runs once: the same folder now holds files and a commit
  await assert.rejects(() => makeRelease({ root, out, check: clean, gaps: noGaps }), /not empty/);
  const committed = tmp("release-out");
  spawnSync("git", ["init", "-q", "-b", "main", committed]);
  for (const a of [["-c", "user.name=t", "-c", "user.email=t@example.com", "commit", "-q", "--allow-empty", "-m", "z"]]) spawnSync("git", a, { cwd: committed });
  await assert.rejects(() => makeRelease({ root, out: committed, check: clean, gaps: noGaps }), /already has commits/);
});

test("make-release: the identity patterns come from owner/scan-patterns.txt: a missing file fails loudly, except for --test", async () => {
  const root = repo({ ...FILES, "library/licences/gone.txt": "CC0\n", "lib/a.js": "// by Zork10\n" });
  fs.rmSync(path.join(root, "owner"), { recursive: true });
  await assert.rejects(() => makeRelease({ root, out: path.join(tmp("release-out"), "t"), check: clean, gaps: noGaps }), /scan-patterns\.txt is missing/);
  const r = await makeRelease({ root, out: path.join(tmp("release-out"), "t2"), check: clean, gaps: noGaps, test: true });
  assert.deepEqual([r.problems, r.committed], [[], true], "a test tree needs no identity file");
  const loaded = release.loadPatterns(path.join(repo(FILES), "owner", "scan-patterns.txt"));
  assert.deepEqual([loaded.text.length, loaded.binary.length], [6, 5], "text: patterns skip binary files; the local paths are always in");
});

test("the release names no withheld source: every tracked file that ships, the store, the recipes and the verdicts; owner/ never ships", () => {
  const { leftOut, WITHHELD } = require("../scripts/make-release");
  const ROOT = path.join(__dirname, "..");
  const named = (text) => WITHHELD.some((re) => re.test(text));
  const tracked = spawnSync("git", ["ls-files", "-z"], { cwd: ROOT, encoding: "utf8", maxBuffer: 1 << 28 }).stdout.split("\0").filter(Boolean);
  const hits = [];
  for (const rel of tracked) {
    if (leftOut(rel) || !fs.existsSync(path.join(ROOT, rel))) continue;
    if (named(rel) || named(fs.readFileSync(path.join(ROOT, rel), "latin1"))) hits.push(rel);
  }
  assert.deepEqual(hits, [], "a shipped file names a withheld source");
  assert.ok(leftOut("owner/recipes.json") && tracked.filter((rel) => rel.startsWith("owner/")).every((rel) => leftOut(rel)), "owner/ is the owner's alone: the export leaves it out");
  // (a user's own agent is sent to the prep and build skills by them, never left to hand-build a video; the gold intake is the owner's)
  assert.deepEqual(["AGENTS.md", "CLAUDE.md", ".agents/skills/prep/SKILL.md", ".agents/skills/build/SKILL.md", ".agents/skills/film-judge/SKILL.md", ".agents/skills/research/SKILL.md", ".agents/skills/onboard/SKILL.md", ".agents/skills/post/SKILL.md", ".agents/skills/gold-study/watch-page.md", ".claude/agents/beat-builder.md"].map(leftOut), ["", "", "", "", "", "", "", "", "", ""]);
  for (const f of ["library/store.json", "library/recipes.json", "library/release.json"]) assert.equal(named(fs.readFileSync(path.join(ROOT, f), "utf8")), false, f);
});

test("no film judge frame pack ships: library/judge is text (its anchors and prompts), the store holds none of it, and no pack image or video is in the release", () => {
  const { leftOut } = require("../scripts/make-release");
  const ROOT = path.join(__dirname, "..");
  const tracked = spawnSync("git", ["ls-files", "-z"], { cwd: ROOT, encoding: "utf8", maxBuffer: 1 << 28 }).stdout.split("\0").filter(Boolean);
  const ships = tracked.filter((rel) => !leftOut(rel));
  const PACK_FILE = /(^|\/)packs\/[^/]+\/|(^|\/)(sheet-\d+|hook|strip-\d+|sound)\.jpg$/;
  assert.deepEqual(ships.filter((rel) => rel.startsWith("library/judge/") && !/\.(json|md)$/.test(rel)), [], "only text ships from the judge");
  assert.deepEqual(ships.filter((rel) => rel.startsWith("library/judge/") && PACK_FILE.test(rel)), []);
  assert.deepEqual(ships.filter((rel) => /(^|\/)packs\/pack-\d+\//.test(rel)), [], "a perception pack anywhere in the release");
  assert.deepEqual(Object.keys(JSON.parse(fs.readFileSync(path.join(ROOT, "library", "store.json"), "utf8")).files || {}).filter((rel) => rel.startsWith("judge/")), [], "the backend serves no judge file");
  const anchors = JSON.parse(fs.readFileSync(path.join(ROOT, "library", "judge", "anchors.json"), "utf8")).anchors;
  assert.ok(anchors.length >= 12 && anchors.every((a) => !a.pack && !a.src && a.role === "anchor"), "the shipped anchors name no pack and no film file");
});

test("no file that ships points a user at a doc the release leaves out (the launch notes, the licence audit)", () => {
  const { leftOut } = require("../scripts/make-release");
  const ROOT = path.join(__dirname, "..");
  const tracked = spawnSync("git", ["ls-files", "-z"], { cwd: ROOT, encoding: "utf8", maxBuffer: 1 << 28 }).stdout.split("\0").filter(Boolean);
  const docs = tracked.filter((p) => /^owner\/docs\/[^/]+\.md$/.test(p)).map((p) => p.slice("owner/".length));
  const hits = [];
  for (const rel of tracked) {
    if (leftOut(rel) || /\.(jpe?g|png|webp|gif|pdf|ttf|otf|woff2?|mp3|mp4|wav|glb|onnx|gz)$/i.test(rel) || !fs.existsSync(path.join(ROOT, rel))) continue;
    const text = fs.readFileSync(path.join(ROOT, rel), "utf8");
    for (const d of docs) if (text.includes(d)) hits.push(`${rel}: ${d}`);
  }
  assert.deepEqual(hits, [], "each reference says what it meant in place");
});

test("make-release: a <placeholder> after Users is not a local path, a real-looking one is", () => {
  const hit = (s) => release.loadPatterns("missing", true).text.some((re) => re.test(s));
  assert.equal(hit("C:\\Users\\<name>\\x and /Users/<name>/x"), false);
  assert.equal(hit("C:\\Users\\alice\\x"), true);
  assert.equal(hit("/Users/alice/x"), true);
});
