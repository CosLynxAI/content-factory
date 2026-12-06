#!/usr/bin/env node
/**
 * The release's own suite: makes the release tree from HEAD (scripts/make-release.js) in a temporary
 * folder, links this copy's packages into it (node_modules, engine/node_modules) and runs npm test there, then removes
 * the folder (a run killed first leaves it, and the next npm test removes it: tests/_env.js). The suite there is the
 * release's own (tests/smoke.test.js: the tree has no bench and no other tests): every module of lib/, run.js and the
 * studio load and answer from what ships. Exits with the suite's code (1 when the tree is not clean).
 *
 *   node scripts/release-test.js
 *
 * shortcut: the tree has no library downloads (no sync: no repositories, films, music or sound effects), so the smoke
 * suite checks loading, not a reel. The whole check is a fresh install:
 * the tree into a folder of its own, npm install, npm run engine:install, keys in .env, node run.js --sync-library, npm test.
 */
const fs = require("fs");
const os = require("os");
const path = require("path");
const { spawnSync } = require("child_process");
const { makeRelease } = require("./make-release");
const { removeTree } = require("../lib/cleanup");

const ROOT = path.resolve(__dirname, "..");
const dir = fs.mkdtempSync(path.join(os.tmpdir(), `factory-release-test-${process.pid}-`));
const out = path.join(dir, "tree");
(async () => {
  let code = 1;
  try {
    // (test: a tree only, no identity file needed)
    const r = await makeRelease({ out, test: true });
    for (const p of r.problems) console.log(`FAIL      ${p}`);
    if (!r.problems.length) {
      for (const d of ["node_modules", "engine/node_modules"]) if (fs.existsSync(path.join(ROOT, d))) fs.symlinkSync(path.join(ROOT, d), path.join(out, d), "junction");
      console.log(`The release tree (${r.files} files) is in ${out}: its suite runs there.
`);
      code = spawnSync("npm", ["test"], { cwd: out, stdio: "inherit", shell: true }).status ?? 1;
    }
  } catch (e) {
    console.error(`release-test: ${e.message}`);
  } finally {
    // (removeTree unlinks a link, never what it points to: this copy's packages stay)
    removeTree(dir);
  }
  process.exitCode = code;
})();
