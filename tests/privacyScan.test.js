"use strict";
// The privacy scan and its hooks: a temp git repo with its own patterns file (made-up identities only).
require("./_env");
const test = require("node:test");
const assert = require("node:assert/strict");
const fs = require("node:fs");
const path = require("node:path");
const { spawnSync } = require("node:child_process");
const { tmp } = require("./_fixtures");

const SCRIPT = path.resolve(__dirname, "..", "scripts", "privacy-scan.js");

/** A git repo holding a copy of the scan, with `patterns` as owner/scan-patterns.txt (none when null). */
function repo(patterns) {
  const dir = tmp("privscan-");
  fs.mkdirSync(path.join(dir, "scripts"));
  fs.copyFileSync(SCRIPT, path.join(dir, "scripts", "privacy-scan.js"));
  if (patterns !== null) {
    fs.mkdirSync(path.join(dir, "owner"));
    fs.writeFileSync(path.join(dir, "owner", "scan-patterns.txt"), patterns);
  }
  spawnSync("git", ["init", "-q"], { cwd: dir });
  return dir;
}
const put = (dir, rel, body) => { fs.mkdirSync(path.dirname(path.join(dir, rel)), { recursive: true }); fs.writeFileSync(path.join(dir, rel), body); spawnSync("git", ["add", rel], { cwd: dir }); };
const run = (dir, ...args) => spawnSync("node", [path.join(dir, "scripts", "privacy-scan.js"), ...args], { cwd: dir, encoding: "utf8" });
const staged = (dir) => run(dir, "--staged");

test("a staged file containing a pattern fails, naming the place and not the pattern", () => {
  const dir = repo("jane-doe-example\n");
  put(dir, "a.txt", "one\nby Jane-Doe-Example\n");
  const r = staged(dir);
  assert.equal(r.status, 1);
  assert.match(r.stderr, /a\.txt:2:/);
  assert.doesNotMatch(r.stderr, /jane-doe/i);
});

test("a staged path containing a pattern fails", () => {
  const dir = repo("jane-doe-example\n");
  put(dir, "notes/jane-doe-example.md", "clean\n");
  const r = staged(dir);
  assert.equal(r.status, 1);
  assert.match(r.stderr, /:path:/);
});

test("only the staged content counts, not the working copy", () => {
  const dir = repo("jane-doe-example\n");
  put(dir, "a.txt", "clean\n");
  fs.writeFileSync(path.join(dir, "a.txt"), "jane-doe-example\n");
  assert.equal(staged(dir).status, 0);
});

test("a commit message containing a pattern fails; a clean one passes", () => {
  const dir = repo("jane-doe-example\n");
  fs.writeFileSync(path.join(dir, "msg"), "fix: thanks jane-doe-example\n");
  assert.equal(run(dir, "--message", "msg").status, 1);
  fs.writeFileSync(path.join(dir, "msg"), "fix: a clean message\n");
  assert.equal(run(dir, "--message", "msg").status, 0);
});

test("a clean file passes; --all scans every tracked file", () => {
  const dir = repo("jane-doe-example\n");
  put(dir, "a.txt", "clean\n");
  assert.equal(staged(dir).status, 0);
  assert.equal(run(dir, "--all").status, 0);
  put(dir, "b.txt", "jane-doe-example");
  assert.equal(run(dir, "--all").status, 1);
});

test("a text: pattern skips binary files", () => {
  const dir = repo("text:jane-doe-example\n");
  put(dir, "a.bin", Buffer.concat([Buffer.from([0]), Buffer.from("jane-doe-example")]));
  assert.equal(staged(dir).status, 0);
  put(dir, "a.txt", "jane-doe-example");
  assert.equal(staged(dir).status, 1);
});

test("with no patterns file only local paths are checked, silently", () => {
  const dir = repo(null);
  put(dir, "a.txt", "jane-doe-example\n");
  const ok = staged(dir);
  assert.equal(ok.status, 0);
  assert.equal(ok.stderr, "");
  put(dir, "b.txt", "see C:\\Users\\someone\\x and /Users/someone/x\n");
  assert.equal(staged(dir).status, 1);
});

test("Linux home paths fail in staged files, tracked files and commit messages", () => {
  const dir = repo(null);
  const localPath = "/home/example-user/project/file.js";
  put(dir, "a.txt", `stack trace\n${localPath}\n`);
  for (const mode of ["--staged", "--all"]) {
    const result = run(dir, mode);
    assert.equal(result.status, 1, mode);
    assert.match(result.stderr, /a\.txt:2:/);
    assert.doesNotMatch(result.stderr, /example-user/);
  }
  fs.writeFileSync(path.join(dir, "msg"), `fix: stack trace\n${localPath}\n`);
  const message = run(dir, "--message", "msg");
  assert.equal(message.status, 1);
  assert.match(message.stderr, /commit message:2:/);
  assert.doesNotMatch(message.stderr, /example-user/);
});

test("a <name> placeholder in a local path passes", () => {
  const dir = repo(null);
  put(dir, "a.txt", "e.g. /home/<name>/project, /Users/<name>/project and C:\\Users\\<name>\\project\n");
  assert.equal(staged(dir).status, 0);
});

test("make-release imports this same scan", () => {
  const release = require("../scripts/make-release");
  assert.equal(release.scan, require("../scripts/privacy-scan").scan);
  assert.equal(release.loadPatterns, require("../scripts/privacy-scan").loadPatterns);
});
