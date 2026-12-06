// The sandbox studio (node run.js --studio --sandbox, lib/studio/sandbox.js): a real studio on a throwaway state, filmed
// acting on it, that never writes the owner's own state or channel.
require("./_env");
const test = require("node:test");
const assert = require("node:assert/strict");
const fs = require("node:fs");
const os = require("node:os");
const path = require("node:path");
const http = require("node:http");
const { spawn } = require("node:child_process");

const ROOT = path.join(__dirname, "..");

/** Every file under `dir` (or `dir` itself when a file) with its size and mtime ([] when it is not there). Junctions (bench folders link the shared
 *  engine/node_modules, whose .vite-temp any concurrent render touches) are listed, never walked into. */
const listing = (dir) => {
  const out = [];
  const walk = (rel) => {
    let ents;
    try { ents = fs.readdirSync(path.join(dir, rel), { withFileTypes: true }); } catch { return; }
    for (const e of ents) {
      const f = path.join(rel, e.name);
      const s = fs.lstatSync(path.join(dir, f));
      out.push(`${f} ${s.size} ${s.mtimeMs}`);
      if (e.isDirectory()) walk(f);
    }
  };
  try { const s = fs.statSync(dir); if (!s.isDirectory()) return [`${s.size} ${s.mtimeMs}`]; } catch { return []; }
  walk("");
  return out.sort();
};

function call(port, p, token, body) {
  return new Promise((resolve, reject) => {
    const data = body === undefined ? null : JSON.stringify(body);
    const req = http.request({ host: "127.0.0.1", port, path: p, method: data ? "POST" : "GET", headers: { "x-studio-token": token, host: `127.0.0.1:${port}`, ...(data ? { "content-type": "application/json" } : {}) } }, (res) => {
      let t = "";
      res.on("data", (c) => { t += c; });
      res.on("end", () => resolve({ status: res.statusCode, body: t }));
    });
    req.on("error", reject);
    req.end(data);
  });
}

test("enter: the state, channel and brand point into a temp folder of its own, the channel given copied there, the folder removed at exit", () => {
  const { enter } = require("../lib/studio/sandbox");
  const tmp = fs.mkdtempSync(path.join(os.tmpdir(), "sb-"));
  const seed = path.join(tmp, "seed.json");
  fs.writeFileSync(seed, '{"channel":{}}');
  const env = {};
  let exit = null;
  const dir = enter({ channel: seed, env, tmp, onExit: (fn) => { exit = fn; } });
  assert.equal(path.dirname(dir), tmp);
  assert.equal(env.FACTORY_STATE_DIR, path.join(dir, "state"));
  assert.equal(fs.readFileSync(env.FACTORY_CHANNEL_FILE, "utf8"), '{"channel":{}}');
  assert.equal(env.FACTORY_BRAND_DIR, path.join(dir, "brand"));
  exit();
  assert.equal(fs.existsSync(dir), false);
});

test("a sandbox studio serves and saves a channel on its own state: the owner's state folder and channel.json are never written", { timeout: 60000 }, async () => {
  const realChannel = path.join(ROOT, "channel.json");
  const channelBefore = listing(realChannel);
  const realStateBefore = listing(path.join(ROOT, "state"));
  const port = await new Promise((r) => { const s = http.createServer().listen(0, "127.0.0.1", () => { const p = s.address().port; s.close(() => r(p)); }); });
  const child = spawn(process.execPath, ["--require", path.join(__dirname, "_env.js"), path.join(ROOT, "run.js"), "--studio", "--sandbox", "--port", String(port)], { stdio: ["ignore", "pipe", "pipe"], env: { ...process.env, BROWSER: "none" } });
  try {
    const out = await new Promise((resolve) => {
      let text = "";
      child.stdout.on("data", (c) => { text += c; if (/its state in .+\)/.test(text)) resolve(text); });
      child.on("exit", () => resolve(text));
    });
    const state = /its state in (.+?)\)/.exec(out)?.[1];
    assert.ok(state && fs.existsSync(state), out);
    // (the child's own "real" state: the one tests/_env.js gave it, beside the sandbox in its temp folder)
    const childReal = path.join(path.dirname(path.dirname(state)), "factory-state");
    const childRealBefore = listing(childReal);
    const { demoKey } = require("../lib/studio/server");
    const token = demoKey(port, fs.readFileSync(path.join(state, "studio-key"), "utf8").trim());
    assert.equal((await call(port, "/api/state", token)).status, 200, "its key is its port's demoKey");
    assert.equal((await call(port, "/api/autostart", token)).body, JSON.stringify({ supported: false, on: false }), "no login item on this machine");
    const page = JSON.parse((await call(port, "/api/channel", token)).body);
    const saved = await call(port, "/api/channel", token, { channel: { ...page.channel, name: "Sandbox Demo" }, topics: page.topics || {} });
    assert.equal(saved.status, 200, saved.body);
    const sandboxChannel = path.join(path.dirname(state), "channel.json");
    assert.match(fs.readFileSync(sandboxChannel, "utf8"), /Sandbox Demo/, "the channel is saved in the sandbox");
    // (filmed by agents that press what they see: no paid run, research, post or update starts from it)
    for (const p of ["/api/reel", "/api/research", "/api/research/refresh", "/api/update", "/api/post", "/api/install"]) {
      const r = await call(port, p, token, { brief: "a reel" });
      assert.equal(r.status, 409, `${p}: ${r.body}`);
      assert.match(r.body, /sandbox studio starts no reel/);
    }
    assert.deepEqual(listing(childReal), childRealBefore, "the child's own state folder is untouched");
    assert.equal(fs.existsSync(path.join(childReal, "studio-key")), false, "no key made in it either");
    assert.deepEqual(listing(realChannel), channelBefore, "the factory's channel.json is untouched");
    assert.deepEqual(listing(path.join(ROOT, "state")), realStateBefore, "the factory's state folder is untouched");
  } finally {
    child.kill();
  }
});
