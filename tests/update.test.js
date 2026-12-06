// lib/update.js: a copy (a git clone of the public repository) fetches its origin and fast-forwards its branch, never over
// the user's own edits; npm install only when the lock changed; a failed install puts the copy back as it was. The
// "origin" is a local repository (no network, no GitHub).
require("./_env"); // isolated even when run on its own
const test = require("node:test");
const assert = require("node:assert/strict");
const fs = require("node:fs");
const path = require("node:path");
const { spawnSync } = require("node:child_process");
const { check, update } = require("../lib/update");
const { tmp } = require("./_fixtures");

const git = (cwd, ...a) => { const r = spawnSync("git", ["-c", "user.name=test", "-c", "user.email=test@example.com", ...a], { cwd, encoding: "utf8" }); assert.equal(r.status, 0, `${a.join(" ")}: ${r.stderr}`); return r.stdout.trim(); };
const write = (dir, files) => { for (const [rel, body] of Object.entries(files)) { fs.mkdirSync(path.dirname(path.join(dir, rel)), { recursive: true }); fs.writeFileSync(path.join(dir, rel), body); } };

/** A public repository, and a copy cloned from it. `commit(version, files)` makes a new version there. */
function upstream() {
  const origin = tmp("upd-origin");
  git(origin, "init", "-q", "-b", "main");
  const u = { origin, commit: (version, extra) => { write(origin, { "package.json": `{ "version": "${version}" }\n`, ...extra }); git(origin, "add", "-A"); git(origin, "commit", "-q", "-m", `v${version}`); } };
  u.clone = () => { const copy = path.join(tmp("upd-copy"), "copy"); git(path.dirname(copy), "clone", "-q", origin, copy); return copy; };
  return u;
}

test("update: a copy that is not a git clone, or has no reachable origin, gets one plain message and is left as it is", async () => {
  const plain = tmp("upd-plain");
  write(plain, { "package.json": '{ "version": "1.0.0" }\n' });
  await assert.rejects(check({ root: plain }), /not a git clone.*git clone https:\/\/github\.com\/CosLynxAI\/content-factory/);
  const u = upstream();
  u.commit("1.0.0", {});
  const copy = u.clone();
  git(copy, "remote", "set-url", "origin", path.join(copy, "nowhere"));
  await assert.rejects(update({ root: copy, busy: () => null }), /the repository cannot be reached/);
});

test("update: origin's newer commits are fast-forwarded; the user's edits are laid on them, or the copy stays as it was when they clash; their files stay", async () => {
  const u = upstream();
  u.commit("1.0.0", { "package-lock.json": "{}\n", "a.txt": "a\n", "b.txt": "b\n", "c.txt": "1\n2\n3\n4\n5\n6\n", ".gitignore": "/channel.json\n" });
  const copy = u.clone();
  const start = git(copy, "rev-parse", "HEAD");
  assert.deepEqual(await check({ root: copy }), { current: "1.0.0", latest: "1.0.0", available: false });
  u.commit("1.1.0", { "package-lock.json": '{ "x": 1 }\n', "a.txt": "a2\n", "c.txt": "one\n2\n3\n4\n5\n6\n", "new.txt": "n\n", "engine/bun.lock": "{}\n" });
  assert.deepEqual(await check({ root: copy }), { current: "1.0.0", latest: "1.1.0", available: true });

  const calls = [];
  const steps = { install: async (cmd) => (calls.push(cmd), { code: 0, out: "" }), sync: async () => (calls.push("sync"), { code: 1, out: "no channel yet" }), busy: () => null };
  await assert.rejects(update({ root: copy, ...steps, busy: () => ({ label: "cycle", pid: 42 }) }), /a run is in progress \(cycle, pid 42\)/);
  write(copy, { "a.txt": "mine\n", "b.txt": "my edit\n" });
  await assert.rejects(update({ root: copy, ...steps }), /your own edits to a\.txt clash with the new version's, so nothing was changed/);
  assert.deepEqual([fs.readFileSync(path.join(copy, "a.txt"), "utf8"), fs.readFileSync(path.join(copy, "b.txt"), "utf8"), git(copy, "stash", "list")], ["mine\n", "my edit\n", ""], "every edit back as it was, no stash left");
  git(copy, "checkout", "--", "a.txt");
  write(copy, { "new.txt": "mine\n" });
  await assert.rejects(update({ root: copy, ...steps }), /new\.txt/);
  fs.rmSync(path.join(copy, "new.txt"));
  assert.equal(git(copy, "rev-parse", "HEAD"), start, "a refusal leaves the copy as it was");
  assert.deepEqual(calls, []);

  write(copy, { "c.txt": "1\n2\n3\n4\n5\nsix\n", "channel.json": "{}\n" });
  // an install that fails after the merge: the copy goes back to v1.0.0, its edits and its packages as they were
  const failing = { ...steps, install: async (cmd) => (calls.push(cmd), cmd === "npm run engine:install" ? { code: 1, out: "bun: network down" } : { code: 0, out: "" }) };
  await assert.rejects(update({ root: copy, ...failing }), /^Error: the film engine's install failed \(bun: network down\), so this copy is back on v1\.0\.0 as it was, but its own packages did not install again either: run npm run engine:install \(bun: network down\); update again/);
  assert.equal(git(copy, "rev-parse", "HEAD"), start);
  assert.deepEqual([fs.readFileSync(path.join(copy, "a.txt"), "utf8"), fs.readFileSync(path.join(copy, "b.txt"), "utf8"), fs.readFileSync(path.join(copy, "c.txt"), "utf8"), fs.existsSync(path.join(copy, "new.txt")), git(copy, "stash", "list")],
    ["a\n", "my edit\n", "1\n2\n3\n4\n5\nsix\n", false, ""], "the old files, every edit back, no stash left");
  assert.deepEqual(calls.splice(0), ["npm install --no-audit --no-fund", "npm run engine:install", "npm install --no-audit --no-fund", "npm run engine:install"], "the old packages put back, the failed install's too");
  const r = await update({ root: copy, ...steps });
  assert.deepEqual(r, { from: "1.0.0", to: "1.1.0", updated: true, installed: true, synced: "no channel yet" });
  assert.deepEqual(calls, ["npm install --no-audit --no-fund", "npm run engine:install", "sync"], "the engine's packages changed too");
  assert.equal(fs.readFileSync(path.join(copy, "a.txt"), "utf8"), "a2\n");
  assert.equal(fs.readFileSync(path.join(copy, "b.txt"), "utf8"), "my edit\n", "an edit the update does not touch stays");
  assert.equal(fs.readFileSync(path.join(copy, "c.txt"), "utf8"), "one\n2\n3\n4\n5\nsix\n", "an edit to a file the update changes, laid on the new version");
  assert.equal(git(copy, "stash", "list"), "");
  assert.ok(fs.existsSync(path.join(copy, "channel.json")));
  assert.equal(git(copy, "rev-parse", "HEAD"), git(u.origin, "rev-parse", "HEAD"));
  assert.deepEqual(await update({ root: copy, ...steps }), { from: "1.1.0", to: "1.1.0", updated: false, installed: false, synced: "" });
});

test("update: a copy with commits of its own is told to clone again, and nothing changes", async () => {
  const u = upstream();
  u.commit("1.0.0", { "a.txt": "a\n" });
  const copy = u.clone();
  write(copy, { "mine.txt": "m\n" });
  git(copy, "add", "-A");
  git(copy, "commit", "-q", "-m", "mine");
  u.commit("1.1.0", { "b.txt": "b\n" });
  const head = git(copy, "rev-parse", "HEAD");
  await assert.rejects(update({ root: copy, busy: () => null }), /commits of its own.*git clone/);
  assert.equal(git(copy, "rev-parse", "HEAD"), head);
});

test("an install past its time-out is stopped with every process it started, before the copy is rolled back", async () => {
  const dir = tmp("update-timeout");
  const pidFile = path.join(dir, "grandchild.pid");
  // (the install: it starts a process of its own, as npm does, and never ends)
  const script = [
    "const { spawn } = require('child_process');",
    "const g = spawn(process.execPath, ['-e', 'setInterval(() => {}, 1000)'], { stdio: 'ignore' });",
    `require('fs').writeFileSync(${JSON.stringify(pidFile)}, String(g.pid));`,
    "setInterval(() => {}, 1000);",
  ].join("\n");
  fs.writeFileSync(path.join(dir, "install.js"), script);
  const t0 = Date.now();
  const r = await require("../lib/update").run(process.execPath, ["install.js"], { cwd: dir, timeoutMs: 1500 });
  assert.notEqual(r.code, 0);
  assert.match(r.out, /timed out/);
  assert.ok(Date.now() - t0 < 12000);
  const pid = Number(fs.readFileSync(pidFile, "utf8"));
  const alive = () => { try { process.kill(pid, 0); return true; } catch { return false; } };
  for (let i = 0; i < 50 && alive(); i++) await new Promise((ok) => setTimeout(ok, 100));
  assert.equal(alive(), false, "the install's own process is gone too");
});

test("update: the owner's installed content-factory skill is rewritten as the new version's, naming this factory's folder; none installed, nothing is written", () => {
  const { refreshSkill } = require("../lib/update");
  const root = tmp("skill-root"), home = tmp("skill-home");
  fs.mkdirSync(path.join(root, "skills", "content-factory"), { recursive: true });
  fs.writeFileSync(path.join(root, "skills", "content-factory", "SKILL.md"), "# new skill\n\nResume, never start over.\n");
  assert.equal(refreshSkill(root, home), false);
  assert.equal(fs.existsSync(path.join(home, ".claude")), false, "no skill installed: none is made");
  const at = path.join(home, ".claude", "skills", "content-factory", "SKILL.md");
  fs.mkdirSync(path.dirname(at), { recursive: true });
  fs.writeFileSync(at, "# old skill\n\nThe factory on this computer: /old/place\n");
  assert.equal(refreshSkill(root, home), true);
  assert.equal(fs.readFileSync(at, "utf8"), `# new skill\n\nResume, never start over.\n\nThe factory on this computer: ${root}\n`);
});
