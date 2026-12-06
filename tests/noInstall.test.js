require("./_env"); // isolated even when run on its own
// No test installs a package (tests/_env.js): a worktree's node_modules and engine/node_modules can be junctions to
// the shared install, and an install through one wipes it. Every child_process call refuses an install and fails the
// test file at its exit; the engine's own install (lib/filmEngine.js) refuses under FACTORY_OFFLINE before bun is asked.
const test = require("node:test");
const assert = require("node:assert/strict");
const fs = require("node:fs");
const path = require("node:path");
const { installs, INSTALL } = require("./_env");
const { tmp, hasBun } = require("./_fixtures");
const filmEngine = require("../lib/filmEngine");

test("no test installs a package: each way to spawn one is refused and fails its file; the engine's install refuses under FACTORY_OFFLINE", () => {
  const cp = require("child_process");
  const tries = [["spawnSync", "bun", ["install"]], ["spawn", "npm", ["ci"]], ["execSync", "npm install --no-audit --no-fund"], ["execFileSync", "python", ["-m", "pip", "install", "demucs"]], ["exec", "npm run engine:install"], ["execFile", "winget", ["install", "Oven-sh.Bun"]]];
  for (const [name, ...args] of tries) assert.throws(() => cp[name](...args), /a test spawned a package install/, name);
  assert.equal(installs.length, tries.length, "each recorded, so the file fails at its exit even where the code caught the throw");
  installs.length = 0; // (refused on purpose here)
  for (const fine of ["bun scripts/render.ts stills --t 0", "node install.js", "node node_modules/hyperframes/bin/hyperframes.mjs browser ensure", "bun x tsc --noEmit -p tsconfig.json", "python stems.py --check"]) assert.ok(!INSTALL.test(fine), fine);

  // the engine with its packages missing: under FACTORY_OFFLINE (every test, and every child a test starts) nothing is spawned
  const dir = tmp("engine-no-modules");
  fs.copyFileSync(path.join(filmEngine.ENGINE_DIR, "package.json"), path.join(dir, "package.json"));
  assert.ok(filmEngine.missingDeps(dir).length > 0);
  assert.equal(process.env.FACTORY_OFFLINE, "1");
  assert.equal(filmEngine.installEngine({ dir }), false);
  assert.deepEqual(installs, [], "nothing spawned");
  // without it, the install is the one the tripwire stops
  delete process.env.FACTORY_OFFLINE;
  try {
    if (hasBun) assert.throws(() => filmEngine.installEngine({ dir }), /a test spawned a package install/);
    else assert.equal(filmEngine.installEngine({ dir }), false, "no bun: nothing to run");
  } finally {
    process.env.FACTORY_OFFLINE = "1";
    installs.length = 0;
  }
  assert.ok(!fs.existsSync(path.join(dir, "node_modules")));
});
