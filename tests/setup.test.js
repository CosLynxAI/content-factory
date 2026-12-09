require("./_env"); // isolated even when run on its own
// npm run setup (lib/setup.js): .env lines set without touching the rest, the .env the factory reads, each system's
// install command, and a step that checks again until it passes or the owner skips it. Nothing is installed here.
const test = require("node:test");
const assert = require("node:assert/strict");
const fs = require("node:fs");
const path = require("node:path");
const { tmp } = require("./_fixtures");
const { setEnv, writeEnv, envFile, installCommand, fixFor, refreshPath, runFix, step, signIn, missingPackages } = require("../lib/setup");

test("setup: installed packages count as installed, also those whose exports hide package.json (sharp, kokoro-js)", () => {
  assert.deepEqual(missingPackages(), [], "every dependency of an installed copy");
  assert.deepEqual(missingPackages(["sharp", "no-such-package-xyz"]), ["no-such-package-xyz"]);
});

test("setup: a key is set on its own line, kept literally; every other line, comment and blank stays as it was", () => {
  const text = "# Keys\nOPENROUTER_API_KEY=\nOTHER_KEY=old\n\n# Instagram\nFACTORY_IG_USERNAME=your_account";
  const out = setEnv(text, { OPENROUTER_API_KEY: "sk-or-v1-a$1\\b", FACTORY_IG_USERNAME: "example", NEW_KEY: "x" });
  assert.equal(out, "# Keys\nOPENROUTER_API_KEY=sk-or-v1-a$1\\b\nOTHER_KEY=old\n\n# Instagram\nFACTORY_IG_USERNAME=example\nNEW_KEY=x\n");
  assert.equal(setEnv("", { A: "1" }), "A=1\n");
});

test("setup: a key written twice is set on every line (dotenv reads the last), and a value dotenv would cut is quoted", () => {
  const out = setEnv("A=old\nB=1\nA=older\n", { A: "new", C: "ab#cd" });
  assert.equal(out, "A=new\nB=1\nA=new\nC='ab#cd'\n");
  assert.deepEqual(require("dotenv").parse(out), { A: "new", B: "1", C: "ab#cd" });
});

test("setup: a key typed in setup reaches this process and its config at once", () => {
  const { saveKeys } = require("../lib/setup");
  const file = path.join(tmp("save-keys"), ".env");
  fs.writeFileSync(file, "FACTORY_STORE_KEY=refused\nOTHER=1\n");
  const cfg = { keys: { store: "refused", openrouter: "" } }, env = { FACTORY_STORE_KEY: "refused" };
  saveKeys(file, { FACTORY_STORE_KEY: "good", OPENROUTER_API_KEY: "sk-or-v1-x" }, { config: cfg, env });
  assert.deepEqual(require("dotenv").parse(fs.readFileSync(file, "utf8")), { FACTORY_STORE_KEY: "good", OTHER: "1", OPENROUTER_API_KEY: "sk-or-v1-x" });
  assert.deepEqual([cfg.keys, env], [{ store: "good", openrouter: "sk-or-v1-x" }, { FACTORY_STORE_KEY: "good", OPENROUTER_API_KEY: "sk-or-v1-x" }], "the downloads, the doctor and the commands setup runs use the new key");
});

test("setup: the .env is the factory's own, else the host's above it, else a new one of its own", () => {
  const host = tmp("host");
  const root = path.join(host, "factory");
  fs.mkdirSync(root);
  assert.equal(envFile(root), path.join(root, ".env"), "neither: a new one of its own");
  fs.writeFileSync(path.join(host, ".env"), "A=1\n");
  assert.equal(envFile(root), path.join(root, ".env"), "an unrelated .env above (~/.env, say) is never read or written");
  fs.writeFileSync(path.join(host, ".env"), "A=1\nFACTORY_ENABLED=true\n");
  assert.equal(envFile(root), path.join(host, ".env"), "inside a host pipeline");
  fs.writeFileSync(path.join(host, ".env"), "FACTORY_HOST_DIR=/srv/pipeline\n");
  assert.equal(envFile(root), path.join(host, ".env"), "a host that names its folder");
  fs.writeFileSync(path.join(root, ".env"), "A=2\n");
  assert.equal(envFile(root), path.join(root, ".env"), "its own wins");
});

test("setup: each system's install command, and none where only the tool's page can say how", () => {
  assert.match(installCommand("ffmpeg", "win32"), /^winget install --id Gyan\.FFmpeg/);
  assert.match(installCommand("chrome", "darwin"), /brew install --cask google-chrome/);
  assert.equal(installCommand("bun", "linux", null), null, "a Linux with no apt, dnf or pacman is told the page");
  assert.equal(installCommand("claude", "linux", null), "curl -fsSL https://claude.ai/install.sh | bash", "into ~/.local/bin: npm -g fails on a distribution's root-owned folder");
});

test("setup: Linux installs by its package manager, with Fedora's ffmpeg from RPM Fusion and Google's own Chrome", () => {
  assert.equal(installCommand("ffmpeg", "linux", "apt"), "sudo apt-get install -y ffmpeg");
  assert.match(installCommand("chrome", "linux", "apt"), /google-chrome-stable_current_amd64\.deb && sudo apt-get install -y \/tmp\/google-chrome\.deb$/);
  assert.match(installCommand("ffmpeg", "linux", "dnf"), /rpmfusion-free-release.*&& sudo dnf install -y --allowerasing ffmpeg$/, "ffmpeg-free has no libx264");
  assert.match(installCommand("chrome", "linux", "dnf"), /^sudo dnf install -y https:\/\/dl\.google\.com\/.*x86_64\.rpm$/);
  assert.equal(installCommand("ffmpeg", "linux", "pacman"), "sudo pacman -S --noconfirm ffmpeg");
  assert.equal(installCommand("chrome", "linux", "pacman"), null, "Arch has Google Chrome only in the AUR");
  assert.equal(installCommand("bun", "linux", "apt"), "sudo apt-get install -y unzip && curl -fsSL https://bun.sh/install | bash", "bun's installer unzips");
  for (const m of ["apt", "dnf", "pacman"]) assert.ok(/^sudo .*unzip && /.test(installCommand("bun", "linux", m)) && installCommand("bun", "linux", m).endsWith("https://bun.sh/install | bash"), m);
  for (const m of ["apt", "dnf", "pacman"]) assert.ok(installCommand("ytdlp", "linux", m).endsWith('PIP_BREAK_SYSTEM_PACKAGES=1 python3 -m pip install --user -U "yt-dlp[default]"'), `${m}: Debian's, Ubuntu's and Arch's Python refuse a plain pip install (PEP 668)`);
  assert.match(installCommand("demucs", "linux", "apt"), /^sudo apt-get install -y python3-pip && /, "Ubuntu ships python3 without pip");
  assert.equal(installCommand("chrome", "linux", "apt", "arm64"), null, "Google's Linux packages are x86-64 only: an ARM Linux is told the page");
  assert.match(fixFor({ level: "FAIL", name: "bun" }, { platform: "linux", has: (c) => ["apt-get", "pkexec"].includes(c), studio: true }).cmd, /^pkexec apt-get install -y unzip && curl /, "only the package, never the download, runs as root");
  assert.match(installCommand("git", "win32"), /^winget install --id Git\.Git -e --accept-source-agreements --accept-package-agreements$/, "the studio runs winget with no terminal to agree in");
});

test("setup: what fixes a doctor's line: the tool's install, a command its fix names, the page; in the studio sudo asks through pkexec", () => {
  const apt = (more = []) => (c) => ["apt-get", ...more].includes(c);
  assert.deepEqual(fixFor({ level: "FAIL", name: "ffprobe" }, { platform: "linux", has: apt() }), { label: "Install ffmpeg", cmd: "sudo apt-get install -y ffmpeg" });
  assert.deepEqual(fixFor({ level: "FAIL", name: "ffprobe" }, { platform: "linux", has: apt(["pkexec"]), studio: true }), { label: "Install ffmpeg", cmd: "pkexec apt-get install -y ffmpeg" });
  assert.match(fixFor({ level: "FAIL", name: "Google Chrome" }, { platform: "linux", has: apt(), studio: true }).how, /needs your password: run this in a terminal: curl .* && sudo apt-get/);
  assert.match(fixFor({ level: "FAIL", name: "Google Chrome" }, { platform: "linux", has: apt(["pkexec"]), studio: true }).cmd, /^curl .*\.deb && pkexec apt-get install -y \/tmp\/google-chrome\.deb$/, "only the sudo, never the download, runs as root");
  assert.deepEqual(fixFor({ level: "FAIL", name: "Google Chrome" }, { platform: "linux", has: (c) => c === "pacman" }), { how: "Install Google Chrome: https://www.google.com/chrome/ (Google Chrome, not Chromium)" });
  assert.match(fixFor({ level: "FAIL", name: "bun" }, { platform: "darwin", has: () => false }).how, /after Homebrew first/);
  assert.deepEqual(fixFor({ level: "WARN", name: "Git Bash" }, { platform: "win32" }).label, "Install Git");
  assert.deepEqual(fixFor({ level: "FAIL", name: "engine/node_modules", fix: "npm run engine:install" }), { label: "Install the engine's packages", cmd: "npm run engine:install" });
  assert.deepEqual(fixFor({ level: "WARN", name: "library store", fix: "node run.js --sync-library (npm run library)" }).cmd, "node run.js --sync-library");
  assert.equal(fixFor({ level: "WARN", name: "library store", fix: "log in to the site" }), null, "a warning no command fixes offers none");
  assert.equal(fixFor({ level: "PASS", name: "bun" }), null);
  assert.equal(fixFor({ level: "FAIL", name: "config.js" }), null);
});

test("setup: after an install, this process's PATH gains what the installer added, once, in Homebrew's order on macOS", () => {
  const env = { PATH: ["/usr/bin", "/bin"].join(path.delimiter) };
  const there = new Set(["/opt/homebrew/opt/ffmpeg-full/bin", "/opt/homebrew/bin", "/home/u/.bun/bin", "/home/u/.local/bin"]);
  const added = refreshPath({ platform: "darwin", env, exists: (d) => there.has(d), home: "/home/u" });
  assert.deepEqual(env.PATH.split(path.delimiter), ["/opt/homebrew/opt/ffmpeg-full/bin", "/usr/bin", "/bin", "/opt/homebrew/bin", "/home/u/.bun/bin", "/home/u/.local/bin"]);
  assert.equal(added.length, 4);
  assert.deepEqual(refreshPath({ platform: "darwin", env, exists: (d) => there.has(d), home: "/home/u" }), [], "nothing twice");
  const win = { PATH: "C:\\Windows" };
  refreshPath({ platform: "win32", env: win, exists: () => true, home: "C:\\Users\\u", read: () => ["C:\\Windows", "C:\\ffmpeg\\bin"] });
  assert.deepEqual(win.PATH.split(path.delimiter).slice(0, 2), ["C:\\Windows", "C:\\ffmpeg\\bin"]);
});

test("setup: a fix runs with no terminal, its output heard as it comes, and says whether it worked", async () => {
  const heard = [];
  const ok = await runFix(`node -e "console.log('step one'); console.error('step two')"`, { onOut: (o) => heard.push(o), refresh: () => [] });
  assert.equal(ok.ok, true);
  assert.match(ok.out, /step one/);
  assert.match(ok.out, /step two/);
  assert.ok(heard.length >= 1);
  const bad = await runFix(`node -e "console.log('nope'); process.exit(3)"`, { refresh: () => [] });
  assert.deepEqual([bad.ok, bad.out.trim()], [false, "nope"]);
  const slow = await runFix(`node -e "setTimeout(() => {}, 60000)"`, { timeoutMs: 300, refresh: () => [] });
  assert.equal(slow.ok, false);
  assert.match(slow.out, /Stopped after/);
});

test("setup: a step checks again after each Enter until nothing fails, a fix that did something checks at once, s skips", async () => {
  const quiet = console.log;
  console.log = () => {};
  try {
    const answers = [];
    const io = { question: async (q) => { answers.push(q); return answers.length === 1 ? "" : "s"; } };
    let n = 0;
    const flaky = () => (++n < 3 ? [{ level: "FAIL", name: "bun", detail: "missing" }] : [{ level: "PASS", name: "bun" }]);
    let fixed = 0;
    assert.equal(await step("Tools", flaky, { io, fixes: async () => ++fixed === 1 }), true, "passes on the third check");
    assert.deepEqual([n, fixed, answers.length], [3, 2, 1], "the fix re-checked once without asking; one Enter for the next");
    assert.equal(await step("Tools", () => [{ level: "FAIL", name: "x" }], { io }), false, "s skips");
  } finally {
    console.log = quiet;
  }
});

test("setup: .env is written for this user only on macOS and Linux, an existing one narrowed too; a new one starts as .env.example", () => {
  const file = path.join(tmp("env-mode"), ".env");
  writeEnv(file, null, "linux");
  assert.equal(fs.readFileSync(file, "utf8"), fs.readFileSync(path.join(__dirname, "..", ".env.example"), "utf8"));
  fs.chmodSync(file, 0o644);
  writeEnv(file, "A=1\n", "linux");
  assert.equal(fs.readFileSync(file, "utf8"), "A=1\n");
  // (Windows has no POSIX modes: there it only writes)
  if (process.platform !== "win32") assert.equal(fs.statSync(file).mode & 0o777, 0o600);
});

test("setup: the sign-in check calls once with each model config.js names; a model the plan lacks is its own FAIL, with the fix", () => {
  const config = { machine: { claudeBin: "claude-stub" }, models: { model: "claude-opus-5-5", effort: "high", maxOutputTokens: 64000, editor: { model: "", effort: "high" }, filmView: { model: "sonnet", effort: "low" }, debugReport: { model: "sonnet", effort: "medium" } } };
  const asked = [];
  const answer = (refuse) => (bin, args) => {
    const model = args[args.indexOf("--model") + 1];
    asked.push(model);
    return refuse.includes(model) ? { stdout: "", stderr: `There's an issue with the selected model (${model}). It may not exist or you may not have access to it. Run --model to pick a different model.` } : { stdout: "ok\n", stderr: "" };
  };
  assert.deepEqual(signIn(config, { exec: answer([]) }).map((r) => [r.level, r.name, r.detail]), [["PASS", "Claude sign-in", "the plan answers, with claude-opus-5-5, sonnet"]]);
  assert.deepEqual(asked, ["claude-opus-5-5", "sonnet"], "each model once, a stage's empty one being models.model");
  const [lacking] = signIn(config, { exec: answer(["claude-opus-5-5"]) });
  assert.deepEqual([lacking.level, lacking.name], ["FAIL", "Claude models"]);
  assert.match(lacking.detail, /^your Claude plan cannot use "claude-opus-5-5"/);
  assert.match(lacking.fix, /config\.js/);
  const [out] = signIn(config, { exec: () => ({ stdout: "", stderr: "Not logged in · Please run /login" }) });
  assert.deepEqual([out.level, out.name, out.fix], ["FAIL", "Claude sign-in", "run claude and sign in with your Claude plan"]);
});

test("setup: the reel-quality step keeps every switch on with Enter, asks one by one after n, and asks the Instagram account's type only when it is not known; a business account hears what it loses", async () => {
  const { offerQuality, QUALITY_SAID } = require("../lib/setup");
  const checkpoints = require("../lib/checkpoints");
  const said = [];
  const log = console.log;
  const io = (answers) => ({ question: async (q) => { said.push(q); return answers.shift() ?? ""; } });
  fs.rmSync(checkpoints.SETTINGS, { force: true });
  console.log = (line) => said.push(String(line));
  try {
    assert.deepEqual(Object.keys(QUALITY_SAID), checkpoints.QUALITY, "a line for each switch");
    await offerQuality(io(["", ""]), { checkpoints, siteLogins: { accountType: () => "", BUSINESS_NOTE: "NOTE" } });
    assert.ok(checkpoints.QUALITY.every((k) => checkpoints.settings()[k]), "Enter keeps them on");
    assert.equal(checkpoints.settings().igAccount, "", "Enter leaves the type unknown");
    assert.ok(said.some((l) => /business, creator or personal/.test(l)));
    assert.ok(!said.includes("  NOTE"));
    said.length = 0;
    // (n: each asked; the platforms switch off, the rest on; the account given as business: its note is said)
    await offerQuality(io(["n", "", "n", "", "", "b"]), { checkpoints, siteLogins: { accountType: () => checkpoints.settings().igAccount, BUSINESS_NOTE: "NOTE" } });
    assert.equal(checkpoints.settings().viewPlatforms, false);
    assert.equal(checkpoints.settings().downloadFilms, true);
    assert.equal(checkpoints.settings().igAccount, "business");
    assert.ok(said.includes("  NOTE"), "a business account hears what it loses, once");
    said.length = 0;
    // (a type the login check read is never asked again)
    await offerQuality(io([""]), { checkpoints, siteLogins: { accountType: () => "creator", BUSINESS_NOTE: "NOTE" } });
    assert.ok(!said.some((l) => /business, creator or personal/.test(l)));
  } finally {
    console.log = log;
    fs.rmSync(checkpoints.SETTINGS, { force: true });
  }
});

test("setup: yt-dlp, which downloads the library's films and trending tracks, is offered on every system, Python first on a Windows without it; the doctor always names it (every film that is no ad takes web clips and trending recordings with it)", async () => {
  const { prerequisite } = require("../lib/setup");
  const doctor = require("../lib/doctor");
  assert.equal(installCommand("ytdlp", "win32"), 'python -m pip install -U "yt-dlp[default]"');
  assert.equal(installCommand("ytdlp", "darwin"), "brew install yt-dlp");
  assert.match(installCommand("ytdlp", "linux", "apt"), /^sudo apt-get install -y python3-pip && PIP_BREAK_SYSTEM_PACKAGES=1 python3 -m pip install --user -U "yt-dlp\[default\]"$/);
  assert.match(prerequisite(installCommand("ytdlp", "win32"), { has: () => false }), /^Python 3 first/);
  assert.equal(prerequisite(installCommand("ytdlp", "win32"), { has: () => true }), null);
  assert.match(prerequisite(installCommand("ffmpeg", "win32"), { has: () => false }), /^winget first/, "a Windows without winget is told so, never handed a command that cannot run");
  assert.equal(prerequisite(installCommand("ffmpeg", "win32"), { has: (c) => c === "winget" }), null);
  assert.deepEqual(fixFor({ level: "WARN", name: "yt-dlp", fix: "" }, { platform: "darwin", has: () => true }), { label: "Install yt-dlp", cmd: "brew install yt-dlp" });
  assert.equal((await doctor.checkYtDlp({ runs: async () => true }))[0].level, "PASS");
  const [missing] = await doctor.checkYtDlp({ runs: async () => false });
  assert.deepEqual([missing.level, missing.name], ["WARN", "yt-dlp"], "never a FAIL in the doctor: the films are watched instead");
  assert.match(missing.detail, /watched in your browser/);
});
