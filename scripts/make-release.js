#!/usr/bin/env node
/**
 * The one-time exporter of the open-source release: HEAD's tracked files (never the working tree), less what is internal,
 * written to a folder outside this repo and committed there as one commit, tagged v<version>. RUN ONCE, to create the
 * public repo's first commit (CosLynxAI/content-factory); never again: that repo is then the only one, and updates are git pull.
 *
 *   node scripts/make-release.js <empty folder, or an empty clone of the public repo (no commits)> [--version <x.y.z>]
 *   node scripts/make-release.js <empty folder> --test [--version <x.y.z>]   (a test tree only)
 *
 * The tree carries requirements.json (lib/requirements.js: what a computer and a person need, built from what the doctor
 * tests). Nothing is rewritten and the repo's own LICENSE (MIT) ships as it is. What only the owner may have lives in
 * owner/ (the third-party films' prompts, kits benched against frames that never ship, the launch notes, the licence
 * audit), which no run reads. The public repo is then the only repo, so the tests, fixtures, scripts, bench, CI, the docs
 * and the agent settings ship too. Left out (INTERNAL): owner/, state/, break and leak notes, the gold inbox, and the
 * owner's look-panel calibration (and its test). The factory's git history stays here: the tree is checked out of HEAD alone.
 * Checked: scripts/release-check.js (every file the store serves has its verdict, licence file and credit; nothing a run
 * or the film agent reads names a library file the copy cannot have: gaps), every tracked library film file ships, every
 * shipped licence file that git carries is in the tree, no doc links to and no shipped file requires what does not
 * ship, no file is a user's own (.env, channel.json, brand/), and no shipped file path or content matches an identity
 * pattern (owner/scan-patterns.txt, git-ignored, one regex a line, a "text:" prefix for text files only; missing: the run
 * fails, unless --test) or a local path (a drive letter, Users and a name, as on Windows or macOS), nor names a source withheld in every form
 * (WITHHELD). The version is package.json's, or --version (written into the tree's package.json). Exits 1 on any
 * problem, leaving the tree uncommitted to inspect: fix it here, commit, and run it again into the same folder.
 */
const fs = require("fs");
const os = require("os");
const path = require("path");
const { spawnSync } = require("child_process");
const { loadPatterns, scan } = require("./privacy-scan");

const ROOT = path.resolve(__dirname, "..");
// The release repo's commits name the product, never the owner's git identity.
const COMMITTER = { GIT_AUTHOR_NAME: "Content Factory", GIT_AUTHOR_EMAIL: "release@content-factory.invalid", GIT_COMMITTER_NAME: "Content Factory", GIT_COMMITTER_EMAIL: "release@content-factory.invalid" };
// A user's own files, git-ignored in every copy: the release carries none. brand/ holds the brand's own fonts and logos
// (lib/brandKit.js): the brand's licence, never ours to redistribute.
const USER_OWN = /^\.env(\.(?!example$)[^/]+)?$|^channel\.json(\.[^/]+)?$|^brand\//;

// Internal paths (a folder ends in "/"), each with why: the first that matches says it. Everything else ships: the public
// repo is the only repo, so the tests, fixtures, scripts, bench, CI and the agents' settings are the project's own.
const INTERNAL = {
  "owner/": "the owner's own material: the private recipes (download addresses of others' films and tracks), the third-party films' prompts, the kits benched against frames that never ship, the launch notes and the licence audit",
  "state/": "runtime state and the Codex notes (state/codex)",
  "scripts/look-panel.js": "the owner's calibration of the look reviewer against the owner's own ratings (owner/ films)",
  "tests/lookPanel.test.js": "the owner's calibration of the look reviewer against the owner's own ratings (owner/ films)",
};
// Internal by name wherever they appear: break and leak notes, the gold inbox.
const INTERNAL_NAME = /(^|\/)(BREAKS|LEAKS)(\.[a-z]+)?$|(^|\/)gold-inbox\//i;

// Sources the owner keeps for the bench but may not ship in any form (a non-commercial licence): no shipped file names them.
const WITHHELD = [/lemo-?wake/i];

/** Why a tracked path stays out of the release, or "" when it ships. */
function leftOut(rel) {
  for (const [p, why] of Object.entries(INTERNAL)) if (p.endsWith("/") ? rel.startsWith(p) : rel === p) return why;
  return INTERNAL_NAME.test(rel) ? "internal notes" : "";
}

/** Every file under `dir` (but its .git), as /-separated paths. */
function walk(dir, sub = "") {
  return fs.readdirSync(path.join(dir, sub), { withFileTypes: true }).filter((e) => sub || e.name !== ".git").flatMap((e) => {
    const rel = sub ? `${sub}/${e.name}` : e.name;
    return e.isDirectory() ? walk(dir, rel) : [rel];
  });
}

/** Each link of a doc (a Markdown file at the top or in docs/, and engine/ENGINE.md) to a path `files` lacks, as "doc: path". */
function deadLinks(dir, files) {
  const has = new Set(files), dirs = new Set(files.flatMap((f) => f.split("/").slice(0, -1).map((_, i, a) => a.slice(0, i + 1).join("/"))));
  const out = [];
  for (const rel of files.filter((f) => /^(docs\/)?[^/]+\.md$|^engine\/ENGINE\.md$/.test(f))) {
    // (a path inside code, a fenced block or a `span`, is an example, not a link)
    const text = fs.readFileSync(path.join(dir, rel), "utf8").replace(/```[\s\S]*?```|`[^`\n]*`/g, "");
    for (const [, a, b] of text.matchAll(/\]\(([^)\s]+)\)|src="([^"]+)"/g)) {
      const link = (a || b).replace(/#.*/, "");
      if (!link || /^[a-z]+:/i.test(link)) continue;
      const to = path.posix.normalize(path.posix.join(path.posix.dirname(rel), decodeURI(link))).replace(/\/$/, "");
      if (!has.has(to) && !dirs.has(to)) out.push(`${rel}: ${link}`);
    }
  }
  return out;
}

/** Each relative require() of a shipped file in lib/ or at the top that names a file `files` lacks, as "file: path". */
function deadRequires(dir, files) {
  const has = new Set(files);
  const out = [];
  for (const rel of files.filter((f) => /^(lib\/.*|[^/]+)\.js$/.test(f))) {
    for (const [, req] of fs.readFileSync(path.join(dir, rel), "utf8").matchAll(/require\(\s*["'](\.{1,2}\/[^"']+)["']\s*\)/g)) {
      const to = path.posix.normalize(path.posix.join(path.posix.dirname(rel), req));
      if (![to, `${to}.js`, `${to}.json`, `${to}/index.js`].some((f) => has.has(f))) out.push(`${rel}: ${req}`);
    }
  }
  return out;
}

const readJson = (file) => JSON.parse(fs.readFileSync(file, "utf8"));

/**
 * Writes the release tree to `out`, commits and tags it there when it is clean, and returns {out, files, bytes, dropped:
 * {why: n}, warnings, problems, shipped, version, committed}. `root` is the repo, `check` and `gaps` scripts/release-check.js's
 * (the tests pass their own), `patterns` the identity patterns (default: root's owner/scan-patterns.txt, which must exist
 * unless `test`). `test`: a test tree only, with no identity file needed (never the public repo's first commit).
 */
async function makeRelease({ root = ROOT, out, version = "", check = require("./release-check").check, gaps = require("./release-check").gaps, shippableIn = require("../lib/store").shippable, test = false, patterns } = {}) {
  if (!out) throw new Error("usage: node scripts/make-release.js <empty folder, or an empty clone of the public repo> [--version <x.y.z>]");
  out = path.resolve(out);
  const within = (a, b) => { const r = path.relative(a, b); return !r || (!r.startsWith("..") && !path.isAbsolute(r)); };
  if (within(root, out) || within(out, root)) throw new Error(`${out} is inside the repo or holds it: pick a folder outside it`);
  patterns = patterns || loadPatterns(path.join(root, "owner", "scan-patterns.txt"), test);
  // (an empty folder, or a clone of the public repo that has no commit yet: this makes its first one)
  if (fs.existsSync(out) && fs.readdirSync(out).some((n) => n !== ".git")) throw new Error(`${out} is not empty: this makes the public repo's first commit, into an empty folder or an empty clone`);
  if (fs.existsSync(path.join(out, ".git")) && spawnSync("git", ["rev-parse", "-q", "--verify", "HEAD"], { cwd: out }).status === 0) throw new Error(`${out} already has commits: this runs once, for the first one`);

  // HEAD's tracked files, through an index of their own (the repo's index and working tree are not touched)
  const index = path.join(os.tmpdir(), `make-release-${process.pid}.index`);
  const git = (...args) => {
    const r = spawnSync("git", args, { cwd: root, env: { ...process.env, GIT_INDEX_FILE: index }, encoding: "utf8", maxBuffer: 1 << 28 });
    if (r.status !== 0) throw new Error(`git ${args[0]} failed: ${String(r.stderr || r.error?.message).trim()}`);
    return r.stdout;
  };
  const outGit = (...args) => {
    const r = spawnSync("git", args, { cwd: out, env: { ...process.env, ...COMMITTER }, encoding: "utf8", maxBuffer: 1 << 28 });
    if (r.status !== 0) throw new Error(`git ${args[0]} in ${out} failed: ${String(r.stderr || r.error?.message).trim()}`);
    return r.stdout.trim();
  };
  if (!version) { try { version = JSON.parse(git("show", "HEAD:package.json")).version; } catch { /* said below */ } }
  if (!/^\d+\.\d+\.\d+$/.test(String(version || ""))) throw new Error(`the version "${version || ""}" is not x.y.z: set package.json's version, or pass --version`);

  const at = (rel) => path.join(out, rel);
  // (a folder a removed file leaves empty goes too, up to the tree's root)
  const remove = (rel) => {
    fs.rmSync(at(rel), { force: true });
    for (let d = path.dirname(at(rel)); d !== out && fs.existsSync(d) && !fs.readdirSync(d).length; d = path.dirname(d)) fs.rmdirSync(d);
  };
  fs.mkdirSync(out, { recursive: true });
  outGit("init", "-q", "-b", "main");
  outGit("symbolic-ref", "HEAD", "refs/heads/main"); // (an empty clone's unborn branch may be named otherwise)
  let tree;
  try {
    git("read-tree", "HEAD");
    tree = git("ls-files", "-z").split("\0").filter(Boolean);
    git("checkout-index", "-a", "-f", `--prefix=${out.split(path.sep).join("/")}/`);
  } finally {
    fs.rmSync(index, { force: true });
  }

  const verdicts = readJson(at("library/release.json")).verdicts || {};
  const ships = (rel) => shippableIn(rel, verdicts);
  const dropped = {}, warnings = [], problems = [];
  const files = [];
  for (const rel of tree) {
    const why = leftOut(rel);
    if (!why) { files.push(rel); continue; }
    remove(rel);
    dropped[why] = (dropped[why] || 0) + 1;
  }

  // the store's list goes as it is: the library release serves exactly its files, each of which must ship (the release check)
  const store = readJson(at("library/store.json"));
  if (!store || typeof store.files !== "object") throw new Error('library/store.json has no "files"');

  // (what a computer and a person need: one record)
  fs.writeFileSync(at("requirements.json"), `${JSON.stringify(require("../lib/requirements").data(), null, 2)}\n`);
  files.push("requirements.json");
  problems.push(...files.filter((rel) => rel.startsWith("owner/")).map((rel) => `${rel}: owner/ is the owner's private folder, git-ignored in the public repo, and never ships`));
  if (!files.includes("LICENSE")) problems.push("LICENSE is not in the tree: the repo's own MIT licence must ship");
  if (fs.existsSync(at("package.json"))) fs.writeFileSync(at("package.json"), fs.readFileSync(at("package.json"), "utf8").replace(/("version":\s*)"[^"]*"/, (_, k) => `${k}"${version}"`));
  // (the lock carries the version too: left behind, the first npm install would rewrite it)
  if (fs.existsSync(at("package-lock.json"))) {
    const lock = readJson(at("package-lock.json"));
    lock.version = version;
    if (lock.packages?.[""]) lock.packages[""].version = version;
    fs.writeFileSync(at("package-lock.json"), `${JSON.stringify(lock, null, 2)}\n`);
  }
  // (the release is HEAD's: an edit not committed is not in it)
  const edited = spawnSync("git", ["status", "--porcelain", "--untracked-files=no"], { cwd: root, encoding: "utf8" }).stdout.split("\n").filter(Boolean).map((l) => l.slice(3));
  if (edited.length) warnings.push(`not committed, so not in this release: ${edited.slice(0, 5).join(", ")}${edited.length > 5 ? ` and ${edited.length - 5} more` : ""} (commit, then make the release again)`);

  // the checks
  const r = check({ files: store.files, verdicts, thirdParty: fs.readFileSync(at("THIRD_PARTY.md"), "utf8") });
  problems.push(...r.problems.map((p) => `release check: ${p}`));
  problems.push(...gaps({ root: out, verdicts }).map((g) => `the copy lacks what this sends a run to: ${g}`));
  // (a film's file the store may not send is the owner's alone, and so belongs in owner/: never in the library a run reads)
  problems.push(...files.filter((rel) => rel.startsWith("library/videos/") && rel !== "library/videos/README.md" && !ships(rel.slice("library/".length))).map((rel) => `${rel}: library/release.json withholds it, yet git tracks it in the library: move it to owner/`));
  for (const [key, v] of Object.entries(verdicts)) {
    const file = String(v.licenceFile || "");
    // (a repository's licence travels in its store bundle; every other one is a tracked file the tree must carry)
    if (ships(key) && file && !file.startsWith("library/repos/") && !fs.existsSync(at(file))) problems.push(`${key}: its licence file ${file} is not in the tree`);
  }
  problems.push(...scan(out, patterns, files).map((h) => `matches an identity or local-path pattern: ${h}`));
  problems.push(...scan(out, { text: WITHHELD, binary: WITHHELD }, files).map((h) => `names a withheld source: ${h}`));
  problems.push(...deadLinks(out, files).map((l) => `a doc links to what does not ship: ${l}`));
  problems.push(...deadRequires(out, files).map((l) => `a shipped file loads what does not ship: ${l}`));
  problems.push(...files.filter((rel) => USER_OWN.test(rel)).map((rel) => `${rel}: a user's own file, which never ships`));

  // clean: the one commit and its tag
  let committed = false;
  if (!problems.length) {
    outGit("add", "-A");
    // (every shipped file by name, forced: the tree's .gitignore hides some that ship, the transition cards' strips
    // under /library/craft/ and our own films' frames git tracks with add -f, which add -A skips)
    const list = path.join(os.tmpdir(), `make-release-${process.pid}.files`);
    try {
      fs.writeFileSync(list, files.join("\0"));
      outGit("--literal-pathspecs", "add", "-f", `--pathspec-from-file=${list}`, "--pathspec-file-nul");
    } finally {
      fs.rmSync(list, { force: true });
    }
    outGit("commit", "-q", "-m", `v${version}`);
    outGit("tag", `v${version}`);
    committed = true;
  }
  return { out, files: files.length, bytes: files.reduce((s, rel) => s + fs.statSync(at(rel)).size, 0), dropped, warnings, problems, shipped: r.shipped.length, version, committed };
}

if (require.main === module) (async () => {
  const argv = process.argv.slice(2);
  const opt = (name) => { const i = argv.indexOf(name); return i < 0 ? "" : argv.splice(i, 2)[1] || ""; };
  try {
    const version = opt("--version");
    const test = argv.includes("--test") && !!argv.splice(argv.indexOf("--test"), 1);
    const r = await makeRelease({ out: argv[0], version, test });
    for (const [why, n] of Object.entries(r.dropped)) console.log(`left out  ${n} × ${why}`);
    for (const w of r.warnings) console.log(`WARN      ${w}`);
    for (const p of r.problems) console.log(`FAIL      ${p}`);
    console.log(`\n${r.files} files, ${(r.bytes / 1e6).toFixed(1)} MB, in ${r.out}; ${r.shipped} store files ship.`);
    console.log(r.problems.length ? `NOT CLEAN: ${r.problems.length} problem(s), nothing committed. Fix them here, commit, and run it again into a fresh folder.`
      : test ? `Clean: a test tree, committed and tagged v${r.version} there. Never use this folder as the public repo.`
      : `Clean: committed and tagged v${r.version} there, the public repo's first commit. Push it: git push origin main --tags. Never run this again.`);
    process.exitCode = r.problems.length ? 1 : 0;
  } catch (e) {
    console.error(`make-release: ${e.message}`);
    process.exitCode = 1;
  }
})();

module.exports = { makeRelease, loadPatterns, leftOut, scan, WITHHELD };
