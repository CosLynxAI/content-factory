require("./_env"); // isolated even when run on its own
// What differs between Windows, macOS (Apple Silicon and Intel) and Linux, each with the platform given as a
// parameter, so every system's branch runs on any machine: where Chrome is, how a program is found, how a process
// tree is killed, the shared install's link and its removal, the encoder, and the install commands.
const test = require("node:test");
const assert = require("node:assert/strict");
const fs = require("node:fs");
const path = require("node:path");
const { tmp } = require("./_fixtures");
const { googleChrome } = require("../lib/util/chrome");
const { resolveBin } = require("../lib/opus");
const { installDirs } = require("../lib/util/paths");
const { killTree } = require("../lib/util/proc");
const { linkType } = require("../lib/filmEngine");
const { removeTree } = require("../lib/cleanup");
const { installCommand, prerequisite } = require("../lib/setup");

test("platform: Google Chrome is looked for where each system's installer puts it", () => {
  const only = (want) => (p) => p === want;
  const mac = "/Applications/Google Chrome.app/Contents/MacOS/Google Chrome";
  assert.equal(googleChrome({ platform: "darwin", exists: only(mac) }), mac);
  assert.equal(googleChrome({ platform: "darwin", exists: () => false }), null);
  const win = path.win32.join("C:/Program Files", "Google", "Chrome", "Application", "chrome.exe");
  assert.equal(googleChrome({ platform: "win32", env: {}, exists: only(win) }), win);
  const perUser = path.win32.join("C:/Users/u/AppData/Local", "Google", "Chrome", "Application", "chrome.exe");
  assert.equal(googleChrome({ platform: "win32", env: { LOCALAPPDATA: "C:/Users/u/AppData/Local" }, exists: only(perUser) }), perUser, "a per-user install");
  assert.equal(googleChrome({ platform: "linux", exists: only("/usr/bin/google-chrome") }), "/usr/bin/google-chrome");
});

test("platform: a program is found by name on macOS (no .exe or .cmd shims), and a ~ path is the home folder", () => {
  assert.equal(resolveBin("claude", { platform: "darwin", pathEnv: "/opt/homebrew/bin" }), "claude");
  assert.equal(resolveBin("bun", { platform: "darwin" }), "bun");
  assert.equal(resolveBin('"/Users/u/.local/bin/claude"', { platform: "darwin" }), "/Users/u/.local/bin/claude", "quoted");
  assert.equal(resolveBin("~/.local/bin/claude", { platform: "darwin", home: "/Users/u" }), "/Users/u/.local/bin/claude");
  assert.equal(resolveBin("~claude", { platform: "darwin", home: "/Users/u" }), "~claude", "only ~ as a folder");
});

test("platform: on macOS ffmpeg-full's keg goes before PATH and Homebrew's bin after it, for Apple Silicon and Intel; the installers' home folders after PATH", () => {
  const has = (dirs) => (d) => dirs.includes(d);
  assert.deepEqual(installDirs("darwin", has(["/opt/homebrew/opt/ffmpeg-full/bin", "/opt/homebrew/bin"]), "/Users/u"), [["/opt/homebrew/opt/ffmpeg-full/bin"], ["/opt/homebrew/bin"]], "Apple Silicon");
  assert.deepEqual(installDirs("darwin", has(["/usr/local/opt/ffmpeg-full/bin", "/usr/local/bin"]), "/Users/u"), [["/usr/local/opt/ffmpeg-full/bin"], ["/usr/local/bin"]], "Intel");
  assert.deepEqual(installDirs("darwin", has([]), "/Users/u"), [[], []], "no Homebrew");
  // (bun's installer's ~/.bun/bin, and Claude Code's ~/.local/bin, which a terminal opened before it or the login item lacks)
  assert.deepEqual(installDirs("darwin", () => true, "/Users/u")[1], ["/opt/homebrew/bin", "/usr/local/bin", "/Users/u/.bun/bin", "/Users/u/.local/bin"]);
  assert.deepEqual(installDirs("linux", () => true, "/home/u"), [[], ["/home/u/.bun/bin", "/home/u/.local/bin"]]);
  assert.deepEqual(installDirs("win32", () => true, "C:\\Users\\u"), [[], ["C:\\Users\\u\\.bun\\bin"]]);
});

test("platform: a process tree is killed by taskkill on Windows; on macOS and Linux its group and every descendant ps lists", () => {
  const calls = [];
  const run = (cmd, args) => { calls.push([cmd, ...args]); return { stdout: "" }; };
  killTree(4242, { platform: "win32", run, kill: () => assert.fail("no signals on Windows") });
  assert.deepEqual(calls, [["taskkill", "/pid", "4242", "/T", "/F"]]);

  for (const platform of ["darwin", "linux"]) {
    const killed = [];
    // 100 leads no group (started by the agent's shell); 101 its Chrome, 102 Chrome's helper, 103 its ffmpeg; 200 is not ours
    const table = "    1     0\n  100    50\n  101   100\n  102   101\n  103   100\n  200    50\n";
    killTree({ pid: 100 }, { platform, run: (cmd, args) => { assert.deepEqual([cmd, ...args], ["ps", "-A", "-o", "pid=", "-o", "ppid="]); return { stdout: table }; }, kill: (pid, sig) => { killed.push([pid, sig]); if (pid === -100) throw Object.assign(new Error("no group"), { code: "ESRCH" }); } });
    assert.deepEqual(killed.map(([p]) => p).sort((a, b) => a - b), [-100, 100, 101, 102, 103], platform);
    assert.ok(killed.every(([, s]) => s === "SIGKILL"));
  }
  killTree(undefined, { platform: "darwin", run: () => assert.fail("no pid: nothing runs") });
});

test("platform: the shared install is a junction on Windows and a symlink elsewhere; removing a tree unlinks it, never follows it", () => {
  assert.equal(linkType("win32"), "junction");
  assert.equal(linkType("darwin"), "dir");
  assert.equal(linkType("linux"), "dir");
  const dir = tmp("platform-link");
  try {
    const shared = path.join(dir, "engine-node_modules");
    fs.mkdirSync(path.join(shared, "three"), { recursive: true });
    fs.writeFileSync(path.join(shared, "three", "index.js"), "x");
    const ws = path.join(dir, "job", "agent-pdoom");
    fs.mkdirSync(ws, { recursive: true });
    fs.symlinkSync(shared, path.join(ws, "node_modules"), linkType());
    // a link whose target moved (existsSync follows it and says false): still removed
    const moved = path.join(dir, "moved");
    fs.mkdirSync(moved);
    fs.symlinkSync(moved, path.join(ws, "dangling"), linkType());
    fs.rmSync(moved, { recursive: true });
    removeTree(path.join(dir, "job"));
    assert.ok(!fs.existsSync(path.join(dir, "job")));
    assert.ok(fs.existsSync(path.join(shared, "three", "index.js")), "the shared install is untouched");
  } finally {
    fs.rmSync(dir, { recursive: true, force: true });
  }
});

test("platform: every encode is libx264 (or a stream copy) on every system: no GPU encoder that exists on one only", () => {
  const root = path.join(__dirname, "..");
  const files = [...fs.readdirSync(path.join(root, "lib")).filter((f) => f.endsWith(".js")).map((f) => path.join(root, "lib", f)), path.join(root, "engine", "scripts", "render.ts")];
  const codecs = new Set();
  for (const f of files) {
    const src = fs.readFileSync(f, "utf8");
    assert.doesNotMatch(src, /h264_(nvenc|qsv|amf|videotoolbox|vaapi|mf)|hevc_|-hwaccel/, path.basename(f));
    // (a -c:v before an -i names a decoder, not an encode: libvpx-vp9 there keeps a VP9 matte's alpha, on the CPU everywhere)
    for (const m of src.matchAll(/["']-c:v["'],\s*["']([^"']+)["'](?!,\s*["']-i["'])/g)) codecs.add(m[1]);
  }
  assert.ok(codecs.has("libx264"), "the mix and the renderer encode with libx264");
  // (the transparent exports and the keyed matte: ProRes 4444, VP9 with alpha and lossless FFV1, CPU encoders in every ffmpeg build)
  assert.deepEqual([...codecs].filter((c) => !["libx264", "copy", "prores_ks", "libvpx-vp9", "ffv1"].includes(c)), []);
});

test("platform: the renderer's Chrome tries Metal then the system's own on macOS, and draws in software where there is no GPU at all", () => {
  const src = fs.readFileSync(path.join(__dirname, "..", "engine", "scripts", "render.ts"), "utf8");
  assert.match(src, /process\.platform === 'darwin' \? \['metal', 'default'\]/, "a Mac whose Metal gives no real GPU is not left without WebGL");
  // (Chrome 137+ gives no WebGL on SwiftShader unless allowed: a Linux server or a VM would have none)
  assert.match(src, /args: \[`--use-angle=\$\{ANGLES\[0\]\}`, [^\n]*'--enable-unsafe-swiftshader'/);
});

test("platform: each system's install commands; on macOS the ffmpeg with libsoxr, and Homebrew first when it is missing", () => {
  assert.equal(installCommand("ffmpeg", "darwin"), "brew install ffmpeg-full", "Homebrew's plain ffmpeg has no libsoxr");
  assert.equal(installCommand("bun", "darwin"), "brew install oven-sh/bun/bun");
  assert.equal(installCommand("chrome", "darwin"), "brew install --cask google-chrome");
  assert.equal(installCommand("node", "darwin"), "brew install node");
  assert.equal(installCommand("claude", "darwin"), "brew install --cask claude-code", "on Homebrew's PATH; npm -g fails on a nodejs.org Node's root-owned folder");
  assert.equal(installCommand("claude", "win32"), "npm i -g @anthropic-ai/claude-code");
  assert.equal(installCommand("demucs", "darwin"), "PIP_BREAK_SYSTEM_PACKAGES=1 python3 -m pip install --user demucs", "Homebrew's Python refuses a plain pip install (PEP 668)");
  assert.equal(installCommand("ytdlp", "darwin"), "brew install yt-dlp", "the films' and trending tracks' downloader, offered while a download switch is on");
  assert.match(installCommand("bun", "win32"), /^winget install --id Oven-sh\.Bun/);
  assert.equal(installCommand("ffmpeg", "linux", null), null, "a Linux with no package manager it knows is told the page");
  assert.equal(installCommand("ffmpeg", "freebsd"), null, "an unknown system is told the page");
  assert.match(prerequisite("brew install ffmpeg-full", { has: () => false }), /Homebrew first: .*install\.sh.*Xcode Command Line Tools/);
  assert.equal(prerequisite("brew install ffmpeg-full", { has: (c) => c === "brew" }), null);
  assert.match(prerequisite("winget install --id Gyan.FFmpeg -e", { has: () => false }), /^winget first:/, "a PC with no winget is told to get it first");
  assert.equal(prerequisite("npm i -g @anthropic-ai/claude-code", { has: () => false }), null);
  assert.match(prerequisite("brew install --cask claude-code", { has: () => false }), /Homebrew first/);
});

test("platform: the agent is denied the browser profiles of Windows and macOS (Claude in Chrome's own included)", () => {
  const { secretRules, rulePath } = require("../lib/util/agentPolicy");
  const home = rulePath("/Users/u"); // (//Users/u on macOS)
  const rules = secretRules({ home: "/Users/u", claudeDir: "/Users/u/.claude" });
  for (const rel of ["Library/Application Support/Google/Chrome/**", "Library/Keychains/**", "AppData/Local/Google/Chrome/User Data/**", "chrome-debug/**"]) assert.ok(rules.includes(`Read(${home}/${rel})`), rel);
});
