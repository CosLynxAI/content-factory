require("./_env"); // isolated even when run on its own
// The release's own suite (a buyer's npm test; scripts/release-test.js runs it in a fresh release tree): every runtime
// entry point loads and answers with what ships, whether or not the bench and the tests are there. No network, no run.
const test = require("node:test");
const assert = require("node:assert/strict");
const fs = require("node:fs");
const http = require("node:http");
const path = require("node:path");
const { spawnSync } = require("node:child_process");

const ROOT = path.join(__dirname, "..");

test("smoke: every module of lib/ loads (the doctor, the setup, the studio and the run among them)", () => {
  // (the studio's page scripts, the HyperFrames kit and the caption kit (lib/captions.js stages it in its HyperFrames
  // page) run in a browser, never in Node)
  const walk = (dir) => fs.readdirSync(dir, { withFileTypes: true }).flatMap((e) => {
    const p = path.join(dir, e.name);
    return e.isDirectory() ? (["public", "hf-kit"].includes(e.name) ? [] : walk(p)) : e.name.endsWith(".js") && e.name !== "captionKit.js" ? [p] : [];
  });
  const files = walk(path.join(ROOT, "lib"));
  assert.ok(files.length > 50, `${files.length} modules`);
  for (const f of files) assert.doesNotThrow(() => require(f), path.relative(ROOT, f));
  assert.ok(Array.isArray(require("../lib/doctor").configProblems(require("../config"))));
});

test("smoke: run.js starts and reads the ledger", () => {
  const r = spawnSync(process.execPath, ["--require", path.join(__dirname, "_env.js"), "run.js", "--queue"], { cwd: ROOT, encoding: "utf8", timeout: 60000 });
  assert.equal(r.status, 0, r.stderr);
  assert.doesNotMatch(`${r.stdout}${r.stderr}`, /Cannot find module/);
});

test("smoke: the studio answers its page and its state", async () => {
  const studio = require("../lib/studio/server").createStudio({ token: "t0ken", spawnRun: () => 999999 });
  await studio.listen(0);
  const get = (p) => new Promise((resolve, reject) => {
    http.get({ host: "127.0.0.1", port: studio.port(), path: p, headers: { host: `127.0.0.1:${studio.port()}`, "x-studio-token": "t0ken" } }, (res) => {
      const chunks = [];
      res.on("data", (c) => chunks.push(c));
      res.on("end", () => resolve({ status: res.statusCode, body: Buffer.concat(chunks).toString("utf8") }));
    }).on("error", reject);
  });
  try {
    assert.equal((await get("/")).status, 200);
    const state = await get("/api/state");
    assert.equal(state.status, 200);
  } finally {
    await studio.close();
  }
});
