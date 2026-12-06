/**
 * This copy brought to the newest version of the public repository: the studio's Update button and npm run update. A copy
 * is a git clone, so an update is a git fetch of its own origin and a fast-forward of the branch it is on (never a merge:
 * a copy with commits of its own is told to clone again). The user's own edits to tracked files are laid on the new version
 * as git stash would (refused, the copy as it was, when they clash with the new version's), npm install runs when
 * package-lock.json changed and bun install in engine/ when the engine's packages did, and the library is synced. An
 * install that fails puts the copy back on the version it had, its edits and its packages as they were: never new code with
 * old packages. It refuses while a run holds the factory lock: a run that loaded half its code before the update would
 * load the other half after it. The user's own files (.env, channel.json, state/ with every reel) are git-ignored, so an
 * update never touches them. No key, account or sign-in is involved.
 *
 *   npm run update
 */
const fs = require("fs");
const path = require("path");
const { spawn } = require("child_process");
const { FACTORY_ROOT } = require("./util/paths");
const { killTree } = require("./util/proc");

/** Runs `cmd` in `cwd` with no terminal prompt; resolves to {code, out}. */
function run(cmd, args, { cwd = FACTORY_ROOT, shell = false, timeoutMs = 30 * 60 * 1000 } = {}) {
  return new Promise((resolve) => {
    // (its own process group on macOS and Linux: a time-out ends the whole tree, npm and every process it started, never
    // only the shell, so no install goes on writing node_modules under the roll-back)
    const child = spawn(cmd, args, { cwd, shell, windowsHide: true, detached: process.platform !== "win32", env: { ...process.env, GIT_TERMINAL_PROMPT: "0" } });
    let out = "";
    let done = false, late = false, fallback = null;
    const end = (r) => { if (done) return; done = true; clearTimeout(timer); clearTimeout(fallback); resolve(r); };
    const timer = setTimeout(() => {
      late = true;
      killTree(child);
      // (a descendant that survived holding the pipes would keep "close" from ever firing)
      fallback = setTimeout(() => end({ code: 1, out: `${out.trim()}\n${said}` }), 10000);
    }, timeoutMs);
    const said = `timed out after ${Math.round(timeoutMs / 60000)} min`;
    child.stdout.on("data", (d) => (out += d));
    child.stderr.on("data", (d) => (out += d));
    child.on("close", (code) => end(late ? { code: code || 1, out: `${out.trim()}\n${said}` } : { code, out: out.trim() }));
    child.on("error", (e) => end({ code: 1, out: e.message }));
  });
}
const lastLine = (out) => String(out).split("\n").filter(Boolean).at(-1) || "no output";

async function git(root, ...args) {
  // (paths as they are, not quoted with octal escapes: a clash is checked on disk by its name)
  const r = await run("git", ["-c", "core.quotePath=false", ...args], { cwd: root, timeoutMs: 2 * 60 * 1000 });
  if (r.code !== 0) throw new Error(`git ${args[0]} failed: ${lastLine(r.out)}`);
  return r.out;
}
const lines = (out) => out.split("\n").map((l) => l.trim()).filter(Boolean);

/** package.json's version, read from disk (an update changes it under a running studio). */
const versionOf = (root) => { try { return String(JSON.parse(fs.readFileSync(path.join(root, "package.json"), "utf8")).version || ""); } catch { return ""; } };

const NOT_A_CLONE = "this copy is not a git clone, so it cannot update: install again with git clone https://github.com/CosLynxAI/content-factory in a new folder, then copy your .env, channel.json and state/ folder over";

/** The branch this copy is on and the ref of its newest commit on origin, fetched now. Throws a plain message. */
async function fetchOrigin(root) {
  let branch;
  try { branch = (await git(root, "rev-parse", "--abbrev-ref", "HEAD")).trim(); } catch { throw new Error(NOT_A_CLONE); }
  if (branch === "HEAD") throw new Error("this copy is not on a branch (a detached checkout), so it cannot update: git checkout main, then update again");
  try {
    await git(root, "fetch", "--quiet", "origin", `+refs/heads/${branch}:refs/remotes/origin/${branch}`);
  } catch (e) {
    throw new Error(`the repository cannot be reached (${e.message}): check the network and that origin is the public repository`);
  }
  return { branch, target: `origin/${branch}` };
}

/** {current, latest, available}: this copy's version and the one on origin's branch; available when origin is ahead. Throws a plain message. */
async function check({ root = FACTORY_ROOT } = {}) {
  const { target } = await fetchOrigin(root);
  let latest = "";
  try { latest = String(JSON.parse(await git(root, "show", `${target}:package.json`)).version || ""); } catch { /* a package.json that does not read says no version */ }
  const current = versionOf(root);
  return { current, latest, available: Number(await git(root, "rev-list", "--count", `HEAD..${target}`)) > 0 };
}

/**
 * Updates this copy when origin\'s branch is ahead: {from, to, updated, installed, synced}, where `synced` is "" or what the
 * library sync said when it failed (the update itself stands). Throws a plain message when it cannot update, leaving the
 * copy as it was. `install(command)`, `sync` and `busy` (the run holding the factory lock, or null) stand in for the
 * installs, the library sync and the lock, and `home` for the user\'s home folder, where their installed skill is brought
 * to this version (tests).
 */
async function update({ root = FACTORY_ROOT, home = require("os").homedir(), log = () => {}, install = (cmd) => run(cmd, [], { cwd: root, shell: true }), sync = () => run(process.execPath, ["run.js", "--sync-library"], { cwd: root }), busy = () => require("./lock").liveOwner() } = {}) {
  const current = versionOf(root);
  const { available } = await check({ root });
  if (!available) return { from: current, to: current, updated: false, installed: false, synced: "" };
  const owner = busy();
  if (owner) throw new Error(`a run is in progress (${owner.label || "?"}, pid ${owner.pid || "?"}): update once it has finished, or stop it in the studio`);
  const { target } = await fetchOrigin(root);
  if (Number(await git(root, "rev-list", "--count", `${target}..HEAD`)) > 0) throw new Error("this copy has commits of its own, so it cannot move to the new version: install again with git clone in a new folder, and copy your changes over");
  const incoming = lines(await git(root, "diff", "--name-only", "HEAD", target));
  const edited = lines(await git(root, "diff", "--name-only", "HEAD"));
  const added = lines(await git(root, "diff", "--name-only", "--diff-filter=A", "HEAD", target));
  const taken = added.filter((f) => !edited.includes(f) && fs.existsSync(path.join(root, f)));
  if (taken.length) throw new Error(`the new version adds ${taken.join(", ")}, where you have a file of your own: move it away, then update again`);
  log(`Updating from v${current}.`);
  // Your edits to files the new version changes (config.js, say) are laid on it as git stash would; when they do not
  // apply cleanly the copy goes back exactly as it was, and the update is refused naming them.
  const clash = edited.filter((f) => incoming.includes(f));
  const stashTop = async () => (await run("git", ["rev-parse", "-q", "--verify", "refs/stash"], { cwd: root })).out;
  const before = clash.length ? await stashTop() : "";
  if (clash.length) await git(root, "-c", "user.name=Content Factory", "-c", "user.email=update@content-factory.invalid", "stash", "push", "--quiet", "-m", "your edits before the update");
  const stashed = clash.length > 0 && (await stashTop()) !== before;
  const head = await git(root, "rev-parse", "HEAD");
  try {
    await git(root, "merge", "--ff-only", "--quiet", target);
  } catch (e) {
    if (stashed) await git(root, "stash", "pop", "--quiet");
    throw e;
  }
  if (stashed) {
    try {
      await git(root, "stash", "apply", "--quiet");
    } catch {
      await git(root, "reset", "--hard", "--quiet", head);
      await git(root, "stash", "pop", "--quiet");
      throw new Error(`your own edits to ${clash.join(", ")} clash with the new version's, so nothing was changed: copy them aside, undo them (git checkout -- <file>), update, then make them again`);
    }
  }
  // (an install that fails puts back the old code, the edits as they were and the old packages: every install that had
  // started, the failed one too (it may have stopped halfway), runs again on the old version; --keep leaves an edit the
  // update did not touch as it is)
  const installed = incoming.includes("package-lock.json");
  const ran = [];
  const step = async (what, cmd) => {
    ran.push(cmd);
    const r = await install(cmd);
    if (r.code === 0) return;
    await git(root, "reset", stashed ? "--hard" : "--keep", "--quiet", head);
    if (stashed) await git(root, "stash", "pop", "--quiet");
    const again = [];
    for (const c of ran) { const a = await install(c); if (a.code) again.push(`${c} (${lastLine(a.out)})`); }
    throw new Error(`${what} failed (${lastLine(r.out)}), so this copy is back on v${current} as it was${again.length ? `, but its own packages did not install again either: run ${again.join(", then ")}` : ""}; update again once that is fixed (the network?)`);
  };
  if (installed) {
    log("npm install (the packages changed).");
    await step("npm install", "npm install --no-audit --no-fund");
  }
  // (the library sync installs only a package the engine lacks, never a newer version of one it has)
  if (incoming.some((f) => f === "engine/package.json" || f === "engine/bun.lock")) {
    log("bun install in engine/ (the film engine's packages changed).");
    await step("the film engine's install", "npm run engine:install");
  }
  if (stashed) await git(root, "stash", "drop", "--quiet");
  log("Syncing the library.");
  const s = await sync();
  if (refreshSkill(root, home)) log("Your Claude's content-factory skill now reads as this version's.");
  return { from: current, to: versionOf(root), updated: true, installed, synced: s.code === 0 ? "" : lastLine(s.out) };
}
/**
 * The owner's installed copy of the factory's skill (~/.claude/skills/content-factory/SKILL.md, made at install:
 * SKILL.md section 1) rewritten as this version's, with its line naming this factory's folder; true when there was one.
 * Without it the owner's Claude keeps the skill of the version it was installed with. Never thrown: the update stands.
 */
function refreshSkill(root, home) {
  const at = path.join(home, ".claude", "skills", "content-factory", "SKILL.md");
  try {
    if (!fs.existsSync(at)) return false;
    fs.writeFileSync(at, `${fs.readFileSync(path.join(root, "skills", "content-factory", "SKILL.md"), "utf8").trimEnd()}\n\nThe factory on this computer: ${root}\n`);
    return true;
  } catch {
    return false;
  }
}

if (require.main === module) {
  (async () => {
    const r = await update({ log: (m) => console.log(m) });
    if (!r.updated) return console.log(`Up to date (v${r.from}).`);
    console.log(`Updated to v${r.to}.${r.synced ? ` The library sync did not finish (${r.synced}): run npm run library.` : ""} A studio started at login starts again on it by itself; one opened with npm start: close it and run npm start again.`);
  })().catch((e) => { console.error(`Not updated: ${e.message}.`); process.exitCode = 1; });
}

module.exports = { check, update, refreshSkill, run };
