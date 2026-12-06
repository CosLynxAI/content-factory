// Static checks on the factory's own code: every lib/**/*.js, the entry points and scripts/*.js parse, and every lib module
// loads once (a bad require or a load-time ReferenceError fails here, never in a paid run). The tests stub every Claude call,
// so this is the one check that reads every file. Node only, no dependency.
require("./_env");
const test = require("node:test");
const assert = require("node:assert/strict");
const fs = require("node:fs");
const path = require("node:path");
const { spawnSync } = require("node:child_process");
const vm = require("node:vm");
const Module = require("node:module");

const ROOT = path.join(__dirname, "..");
const rel = (f) => path.relative(ROOT, f).split(path.sep).join("/");
function walk(dir, out = []) {
  for (const e of fs.readdirSync(dir, { withFileTypes: true })) {
    const f = path.join(dir, e.name);
    if (e.isDirectory()) { if (e.name !== "node_modules") walk(f, out); } else if (e.name.endsWith(".js")) out.push(f);
  }
  return out;
}
const LIB = walk(path.join(ROOT, "lib"));
const SCRIPTS = fs.readdirSync(path.join(ROOT, "scripts")).filter((f) => f.endsWith(".js")).map((f) => path.join(ROOT, "scripts", f));
const ENTRIES = ["run.js", "config.js"].map((f) => path.join(ROOT, f));
// The studio's page script, its vendored libraries, the kits' page code and the caption kit run in a browser, never under require.
const BROWSER = /^lib\/(studio\/public\/|util\/hf-kit\/|util\/captionKit\.js$)/;

test("every lib module, entry point and script parses", () => {
  const bad = [];
  // (compiled in this process as the CommonJS loader does, a shebang left out, never run; the browser's ES modules, which do not
  // compile so, go to `node --check`, one process a file)
  for (const f of [...ENTRIES, ...LIB, ...SCRIPTS]) {
    try { new vm.Script(Module.wrap(fs.readFileSync(f, "utf8").replace(/^#!.*/, "")), { filename: f }); } catch {
      const r = spawnSync(process.execPath, ["--check", f], { encoding: "utf8", windowsHide: true });
      if (r.status) bad.push(`${rel(f)}: ${String(r.stderr).trim().split("\n").slice(0, 4).join(" | ")}`);
    }
  }
  assert.deepEqual(bad.sort(), []);
  assert.ok(LIB.length > 100, `lib holds ${LIB.length} modules: the walk found the code`);
});

test("every lib module loads once: no bad require, no load-time error", { timeout: 120000 }, () => {
  // (in a child of its own, with the tests' isolated state: a module's load-time work never touches this process)
  const mods = LIB.filter((f) => !BROWSER.test(rel(f)));
  const code = `require(${JSON.stringify(path.join(__dirname, "_env.js"))});
const bad = [];
for (const f of ${JSON.stringify(mods)}) { try { require(f); } catch (e) { bad.push(f + ": " + String(e && e.message || e).split("\\n")[0]); } }
process.stdout.write(JSON.stringify(bad));
process.exit(0);`;
  const r = spawnSync(process.execPath, ["-e", code], { cwd: ROOT, encoding: "utf8", timeout: 110000, windowsHide: true });
  assert.equal(r.status, 0, String(r.stderr).slice(-2000));
  const bad = JSON.parse(String(r.stdout).trim().split("\n").pop() || "[]").map((x) => rel(x.slice(0, x.indexOf(": "))) + x.slice(x.indexOf(": ")));
  assert.deepEqual(bad, []);
});

// §colour: every kit's tones come from engine/src/engine/palette.ts (mix, shade, light, ramp, in oklch); a kit
// that mixes on its own (an sRGB lerp, a tint toward black) greys its middles and draws a role unlike every other kit's.
test("no engine kit defines a colour mix or tint of its own", () => {
  const kits = path.join(ROOT, "engine", "src", "engine", "graphics");
  const ts = (dir) => fs.readdirSync(dir, { withFileTypes: true }).flatMap((e) => (e.isDirectory() ? ts(path.join(dir, e.name)) : e.name.endsWith(".ts") ? [path.join(dir, e.name)] : []));
  const NAME = String.raw`(?:tint|mix\w*|lighten|darken)\b`;
  const own = new RegExp(String.raw`^\s*(?:export\s+)?(?:function\s+${NAME}|(?:const|let)\s+${NAME}\s*(?::[^=]*)?=\s*(?:\(|function\b|\w+\s*=>))`);
  const bad = [];
  for (const f of ts(kits)) fs.readFileSync(f, "utf8").split("\n").forEach((line, i) => { if (own.test(line)) bad.push(`${rel(f)}:${i + 1}: ${line.trim().slice(0, 100)}`); });
  assert.deepEqual(bad, [], "kits import mix/shade/light/ramp from palette.ts");
});

// §shadow: a kit's shadow is castShadow's (graphics/shadow.ts: two layers in the ground's own shade, along the
// shot's light); a black Canvas shadow is the template drop shadow, a grey smudge on a coloured ground.
test("no engine kit casts a black Canvas shadow", () => {
  const kits = path.join(ROOT, "engine", "src", "engine", "graphics");
  const ts = (dir) => fs.readdirSync(dir, { withFileTypes: true }).flatMap((e) => (e.isDirectory() ? ts(path.join(dir, e.name)) : e.name.endsWith(".ts") ? [path.join(dir, e.name)] : []));
  const black = /shadowColor\s*=\s*[`'"](?:rgba?\(\s*0\s*,\s*0\s*,\s*0\b|#000(?:000)?\b|black\b)/i;
  const bad = [];
  for (const f of ts(kits)) fs.readFileSync(f, "utf8").split("\n").forEach((line, i) => { if (black.test(line)) bad.push(`${rel(f)}:${i + 1}: ${line.trim().slice(0, 100)}`); });
  assert.deepEqual(bad, [], "kits cast shadows with castShadow (graphics/shadow.ts)");
});
