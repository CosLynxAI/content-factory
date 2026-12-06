require("./_env"); // isolated even when run on its own
const test = require("node:test");
const assert = require("node:assert/strict");
const fs = require("node:fs");
const os = require("node:os");
const path = require("node:path");
const { spawnSync } = require("node:child_process");

const filmEngine = require("../lib/filmEngine");
const { resolveBin } = require("../lib/opus");
const { tmp, hasBun, hasEngine } = require("./_fixtures");

// The film agent may run the engine's render with any arguments: what the script itself accepts is the
// boundary. Each refused call must stop before anything is written (exit 2, no pid file, no output).
test("the film engine's render refuses what a render does not need: writes outside its folder, other servers, other files, encoder options that touch files", { skip: !(hasBun && hasEngine) && "needs bun and the engine's install (npm run engine:install)", timeout: 120000 }, () => {
  const ws = path.join(tmp("render-args"), "agent-pdoom");
  filmEngine.prepareEngine(ws);
  assert.ok(fs.lstatSync(path.join(ws, "node_modules")).isSymbolicLink(), "the workspace's node_modules is a link to the shared install");
  const outside = path.join(os.tmpdir(), `render-escape-${process.pid}`);
  const run = (...args) => spawnSync(resolveBin("bun"), ["scripts/render.ts", ...args], { cwd: ws, encoding: "utf8", windowsHide: true, timeout: 60000 });
  const refused = [
    ["video", "--out", "../escape.mp4"],
    ["video", "--out", path.join(outside, "x.mp4")],
    ["video", "--out", "node_modules/x.mp4"],
    // a draft or a part never replaces the film
    ["video", "--out", "out/hero.muted.mp4"],
    ["video", "--samples", "auto", "--from", "2", "--out", "out/hero.muted.mp4"],
    ["video", "--samples", "auto", "--only", "a", "--out", "out/hero.muted.mp4"],
    ["stills", "--out", outside],
    ["sheet", "--out", "../../sheet.png"],
    ["video", "--audio", "http://169.254.169.254/latest/meta-data"],
    ["video", "--audio", path.join(os.homedir(), ".ssh", "id_rsa")],
    ["stills", "--url", "http://169.254.169.254"],
    ["stills", "--url", "https://example.com"],
    ["video", "--x264", "stats=C:/x.stats:pass=1"],
    ["video", "--x264", "qpfile=/etc/passwd"],
    ["video", "--preset", "medium -i secret"],
    // a still is named by its second: every time is a number of seconds from 0
    ["stills", "--t", "0,six", "--out", "out/check"],
    ["stills", "--t", "-1", "--out", "out/check"],
    ["stills", "--t", "--out", "out/check"],
    ["sheet", "--times", "1,NaN", "--out", "out/sheet.png"],
    // a still's prefix is a file name's start, never a path
    ["stills", "--t", "1", "--prefix", "../x", "--out", "out/check"],
  ];
  for (const args of refused) {
    const r = run(...args);
    assert.equal(r.status, 2, `refused: ${args.join(" ")}\n${r.stderr}`);
    assert.match(r.stderr, /^render\.ts: /m);
  }
  assert.ok(!fs.existsSync(outside) && !fs.existsSync(path.join(path.dirname(ws), "escape.mp4")), "nothing was written outside");
  assert.deepEqual(fs.readdirSync(path.join(ws, "out")).filter((f) => /^\.render-\d+\.pid$/.test(f)), [], "a refused render leaves no pid file");
  assert.ok(!fs.existsSync(path.join(filmEngine.ENGINE_DIR, "node_modules", "x.mp4")), "nothing was written through the link");
  // what a render does need still passes (--check stops before rendering anything)
  fs.writeFileSync(path.join(ws, "out", "voice.wav"), "");
  const needed = [
    ["stills", "--t", "0,1.5", "--out", "out/check"],
    // the stills session's command (agentPrompt's STILLS_COMMAND)
    ["stills", "--t", "0,6.5,12.25,18,22.4,27", "--out", "out/concept"],
    ["sheet", "--times", "0, 2.5,", "--out", "out/sheet.png"],
    // a render taken as material for another kit (ENGINE.md 7.2)
    ["stills", "--t", "1.5", "--raw", "--prefix", "drum-top", "--out", "public/media"],
    ["video", "--samples", "auto", "--out", "out/hero.muted.mp4"],
    ["video", "--x264", "aq-mode=3:psy-rd=1.0,0.15", "--preset", "slow", "--url", "http://localhost:5301", "--audio", "out/voice.wav", "--out", "out/draft.mp4"],
  ];
  for (const args of needed) {
    const r = run(...args, "--check");
    assert.equal(r.status, 0, `accepted: ${args.join(" ")}\n${r.stderr}`);
  }
});

// The film agent's only clock: its brief says the time its run is stopped at, and every render tells it the time.
test("every run of the render, refused or not, ends with this machine's clock (UTC)", { skip: !(hasBun && hasEngine) && "needs bun and the engine's install (npm run engine:install)", timeout: 120000 }, () => {
  const ws = path.join(tmp("render-clock"), "agent-pdoom");
  filmEngine.prepareEngine(ws);
  // seconds into the UTC day
  const day = (t) => Math.floor(t / 1000) % 86400;
  for (const args of [["stills", "--t", "0", "--out", "out/check", "--check"], ["video", "--out", "../escape.mp4"]]) {
    const before = Date.now();
    const r = spawnSync(resolveBin("bun"), ["scripts/render.ts", ...args], { cwd: ws, encoding: "utf8", windowsHide: true, timeout: 60000 });
    const after = Date.now();
    const m = /\nclock: (\d\d):(\d\d):(\d\d) UTC\n$/.exec(r.stdout);
    assert.ok(m, `the last line is the clock (${args.join(" ")}): ${JSON.stringify(r.stdout)}`);
    const [h, min, s] = m.slice(1).map(Number);
    const late = (h * 3600 + min * 60 + s - day(before) + 86400) % 86400;
    assert.ok(late <= Math.ceil((after - before) / 1000) + 1, `the time it ended: ${m[0].trim()}`);
  }
});
