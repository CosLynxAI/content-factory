/**
 * npm run setup: a clean machine to its first reel, one guided step at a time (docs/SETUP.md, steps 1 to 9). Each step
 * runs the doctor's own checks (lib/doctor.js) again until they pass or you skip it: the tools (with this system's
 * install command, run only when you say yes), the packages, the free install token (from coslynx.com) and the library, the Claude sign-in (on the plan or an Anthropic API key), the keys in .env (never
 * shown back), the channel, Claude in Chrome on your normal Chrome and the brand's Instagram login there, the reel-quality
 * switches and the Instagram account's type, the whole doctor, whether the runs' reports are sent, then whether the studio starts at login. It writes nothing but .env,
 * what the install commands install, the Claude and reports' settings and that login item; posting stays off until you turn it on
 * in the studio.
 */
const fs = require("fs");
const path = require("path");
const readline = require("readline");
const { spawnSync } = require("child_process");
const { FACTORY_ROOT } = require("./util/paths");

// The install command for each tool on each system: run only when the owner says yes here, or presses Install in the
// studio. null: say where it comes from instead. (winget's agreements are accepted in the command: the studio runs it
// with no terminal to answer them)
const winget = (id) => `winget install --id ${id} -e --accept-source-agreements --accept-package-agreements`;
const CLAUDE = "npm i -g @anthropic-ai/claude-code";
// (macOS and Linux: each one's own installer into the home folder, never npm -g, whose folder is root's with Node.js
// from nodejs.org or a distribution, where it fails with EACCES; util/paths.js puts ~/.local/bin and ~/.bun/bin on PATH.
// bun's installer unpacks with unzip, which a minimal Linux lacks)
const CLAUDE_SH = "curl -fsSL https://claude.ai/install.sh | bash";
const BUN_SH = (unzip) => `${unzip} && curl -fsSL https://bun.sh/install | bash`;
// (Homebrew's, Debian's, Ubuntu's and Arch's Python refuse a pip install outside a venv (PEP 668): a --user one is the
// user's own and breaks no system package, so the guard is lifted for it (a pip older than 23 ignores the variable).
// Debian, Ubuntu and Arch ship python3 without pip)
const PIP = (what) => `PIP_BREAK_SYSTEM_PACKAGES=1 python3 -m pip install --user ${what}`;
// (yt-dlp downloads the library's films, the trending tracks and web pages' video clips: Python's module, on macOS its own program, lib/util/ytdlp.js)
const YTDLP = PIP('-U "yt-dlp[default]"');
// (Demucs splits a film's sound into stems for the sound study and the sound judge: Python with PyTorch, about 2 GB)
const DEMUCS = PIP("demucs");
const INSTALL = {
  win32: { bun: winget("Oven-sh.Bun"), ffmpeg: winget("Gyan.FFmpeg"), chrome: winget("Google.Chrome"), claude: CLAUDE, node: winget("OpenJS.NodeJS.LTS"), git: winget("Git.Git"), vcredist: winget(`Microsoft.VCRedist.2015+.${process.arch === "arm64" ? "arm64" : "x64"}`), ytdlp: 'python -m pip install -U "yt-dlp[default]"', demucs: "python -m pip install demucs" },
  // (macOS: Homebrew's plain ffmpeg formula has no libsoxr (its formula, 2026-10); ffmpeg-full has it, keg-only:
  // util/paths.js puts it on PATH. Git comes with the Xcode Command Line Tools, which Homebrew's installer brings.
  // Claude Code's cask puts claude in Homebrew's bin, on every terminal's PATH)
  darwin: { bun: "brew install oven-sh/bun/bun", ffmpeg: "brew install ffmpeg-full", chrome: "brew install --cask google-chrome", claude: "brew install --cask claude-code", node: "brew install node", ytdlp: "brew install yt-dlp", demucs: DEMUCS },
  // Linux, by its package manager: Debian and Ubuntu's ffmpeg and Arch's are full builds (libx264, libsoxr);
  // Fedora's own ffmpeg-free has no libx264, so RPM Fusion's ffmpeg replaces it. Chrome is Google's own package (the
  // renderer drives Google Chrome, not Chromium; Arch has it only in the AUR), x86-64 only (installCommand).
  apt: { ytdlp: `sudo apt-get install -y python3-pip && ${YTDLP}`, demucs: `sudo apt-get install -y python3-pip && ${DEMUCS}`, bun: BUN_SH("sudo apt-get install -y unzip"), ffmpeg: "sudo apt-get install -y ffmpeg", chrome: "curl -fsSLo /tmp/google-chrome.deb https://dl.google.com/linux/direct/google-chrome-stable_current_amd64.deb && sudo apt-get install -y /tmp/google-chrome.deb", claude: CLAUDE_SH, git: "sudo apt-get install -y git" },
  dnf: { ytdlp: YTDLP, demucs: DEMUCS, bun: BUN_SH("sudo dnf install -y unzip"), ffmpeg: "sudo dnf install -y https://mirrors.rpmfusion.org/free/fedora/rpmfusion-free-release-$(rpm -E %fedora).noarch.rpm && sudo dnf install -y --allowerasing ffmpeg", chrome: "sudo dnf install -y https://dl.google.com/linux/direct/google-chrome-stable_current_x86_64.rpm", claude: CLAUDE_SH, git: "sudo dnf install -y git" },
  pacman: { ytdlp: `sudo pacman -S --needed --noconfirm python-pip && ${YTDLP}`, demucs: `sudo pacman -S --needed --noconfirm python-pip && ${DEMUCS}`, bun: BUN_SH("sudo pacman -S --needed --noconfirm unzip"), ffmpeg: "sudo pacman -S --noconfirm ffmpeg", claude: CLAUDE_SH, git: "sudo pacman -S --noconfirm git" },
};
const PAGE = { bun: "https://bun.sh", ffmpeg: "your distribution's ffmpeg package (a full build: libx264, libsoxr)", chrome: "https://www.google.com/chrome/ (Google Chrome, not Chromium)", claude: "https://claude.com/claude-code", node: "https://nodejs.org", git: "https://git-scm.com (on macOS: xcode-select --install)", ytdlp: "https://github.com/yt-dlp/yt-dlp#installation (as the python3 -m yt_dlp module)", vcredist: "https://learn.microsoft.com/cpp/windows/latest-supported-vc-redist", demucs: "https://github.com/adefossez/demucs (python -m pip install demucs, after Python 3 from python.org)" };
const NAMED = { bun: "bun", ffmpeg: "ffmpeg", chrome: "Google Chrome", claude: "Claude Code", node: "Node.js", git: "Git", ytdlp: "yt-dlp", demucs: "Demucs (about 2 GB with PyTorch)", vcredist: "the Visual C++ runtime (on Windows)" };
// Which tool a failing doctor line asks for.
const TOOL_OF = { "Node.js": "node", ffmpeg: "ffmpeg", ffprobe: "ffmpeg", "ffmpeg build": "ffmpeg", bun: "bun", "Google Chrome": "chrome", "claude CLI": "claude", git: "git", "Git Bash": "git", "yt-dlp": "ytdlp", "local hearing": "demucs", "Visual C++ runtime": "vcredist" };
// The doctor's other lines one command fixes, when their fix names it (the library store warns for other reasons too).
const RUNS = { "engine/node_modules": ["Install the engine's packages", "npm run engine:install"], "library store": ["Download the library's core pack", "node run.js --sync-library"], "engine fonts": ["Restore the engine's fonts", "git checkout -- engine/fonts"], "PowerShell scripts": ["Let PowerShell run npm and claude (your user only)", require("./doctor").SCRIPTS_FIX] };
/** The doctor's lines the studio's install step shows: each tool's, and those RUNS fixes. */
const FIXABLE = new Set([...Object.keys(TOOL_OF), ...Object.keys(RUNS)]);

const hasProgram = (c) => spawnSync(c, ["--version"], { stdio: "ignore", timeout: 15000, windowsHide: true }).status === 0;
/** This Linux's package manager, "apt", "dnf" or "pacman", or null. */
const linuxManager = (has = hasProgram) => (has("apt-get") ? "apt" : has("dnf") ? "dnf" : has("pacman") ? "pacman" : null);

/** The command that installs `tool` here, or null (on Linux by its package manager, `manager`). */
function installCommand(tool, platform = process.platform, manager = () => linuxManager(), arch = process.arch) {
  // (Google's Linux packages are x86-64 only: an ARM Linux is told the page)
  if (platform === "linux" && tool === "chrome" && arch !== "x64") return null;
  const table = platform === "linux" ? INSTALL[typeof manager === "function" ? manager() : manager] : INSTALL[platform];
  return (table || { claude: platform === "win32" ? CLAUDE : CLAUDE_SH })[tool] || null;
}

/**
 * What fixes a doctor's line here: { label, cmd } to run, { how } when nothing can run it here, or null when no command
 * fixes it. `studio`: run with no terminal, so on Linux a sudo asks for the password through pkexec (the desktop's own
 * password dialog), and with no pkexec it says to run the command in a terminal.
 */
function fixFor(line, { platform = process.platform, has = hasProgram, studio = false } = {}) {
  if (line?.level !== "FAIL" && line?.level !== "WARN") return null;
  const tool = TOOL_OF[line.name];
  if (!tool) {
    const [label, cmd] = RUNS[line.name] || [];
    return cmd && String(line.fix || "").includes(cmd) ? { label, cmd } : null;
  }
  const cmd = installCommand(tool, platform, () => linuxManager(has));
  if (!cmd) return { how: `Install ${NAMED[tool]}: ${PAGE[tool]}` };
  const first = prerequisite(cmd, { has });
  if (first) return { how: `Install ${NAMED[tool]} with ${cmd}, after ${first}.` };
  const root = /(^|&& )sudo /.test(cmd);
  if (studio && root) return has("pkexec") ? { label: `Install ${NAMED[tool]}`, cmd: cmd.replace(/(^|&& )sudo /g, "$1pkexec ") } : { how: `Installing ${NAMED[tool]} needs your password: run this in a terminal: ${cmd}` };
  return { label: `Install ${NAMED[tool]}`, cmd };
}

/** Windows' PATH as a new terminal gets it (the machine's, then the user's): an installer writes it there, never into this process. */
function systemPath() {
  const r = spawnSync("powershell", ["-NoProfile", "-NonInteractive", "-Command", "[Environment]::GetEnvironmentVariable('Path','Machine') + ';' + [Environment]::GetEnvironmentVariable('Path','User')"], { encoding: "utf8", timeout: 15000, windowsHide: true });
  return String(r.stdout || "").split(";").map((d) => d.trim().replace(/%([^%]+)%/g, (m, k) => process.env[k] ?? m)).filter(Boolean);
}
/**
 * Puts what an install just added on this process's PATH, so its checks and the runs it starts find the tool with no new
 * terminal: Windows' own PATH, then util/paths.js installDirs (Homebrew's folders on macOS, ffmpeg-full's first; bun's
 * ~/.bun/bin; ~/.local/bin on macOS and Linux). Returns what it added.
 */
function refreshPath({ platform = process.platform, env = process.env, exists = fs.existsSync, home = require("os").homedir(), read = systemPath } = {}) {
  const [first, last] = require("./util/paths").installDirs(platform, exists, home);
  const have = String(env.PATH || "").split(path.delimiter).filter(Boolean);
  const front = first.filter((d) => !have.includes(d));
  const back = [...(platform === "win32" ? read() : []), ...last].filter((d, i, a) => exists(d) && !have.includes(d) && a.indexOf(d) === i);
  if (front.length || back.length) env.PATH = [...front, ...have, ...back].join(path.delimiter);
  return [...front, ...back];
}

/**
 * Runs a fix's command from the factory folder with no terminal (the studio's Install): `onOut` hears the last 4000
 * characters of its output as it comes; past `timeoutMs` (a Chrome download on a slow line) its whole tree is stopped.
 * Resolves { ok, out }, with this process's PATH refreshed.
 */
function runFix(cmd, { onOut = () => {}, timeoutMs = 20 * 60 * 1000, spawnFn = require("child_process").spawn, refresh = refreshPath } = {}) {
  return new Promise((resolve) => {
    let out = "";
    const add = (b) => { out = (out + b).slice(-4000); onOut(out); };
    let child;
    try { child = spawnFn(cmd, { cwd: FACTORY_ROOT, shell: true, windowsHide: true, stdio: ["ignore", "pipe", "pipe"] }); } catch (e) { resolve({ ok: false, out: e.message }); return; }
    const timer = setTimeout(() => { add(`\nStopped after ${timeoutMs / 60000} minutes.`); require("./util/proc").killTree(child); }, timeoutMs);
    child.stdout?.on("data", add);
    child.stderr?.on("data", add);
    child.on("error", (e) => add(`\n${e.message}`));
    child.on("close", (code) => { clearTimeout(timer); refresh(); resolve({ ok: code === 0, out }); });
  });
}

/**
 * What `cmd` (an install command) needs first that this machine lacks, as an instruction, or null: on macOS every
 * brew command needs Homebrew, whose installer also installs the Xcode Command Line Tools (git, the compilers).
 */
function prerequisite(cmd, { has = hasProgram } = {}) {
  // (Windows: winget is App Installer's, and a Windows without it, or a new account before the Store has registered it, has none)
  if (/^winget /.test(String(cmd || "")) && !has("winget")) return "winget first: update App Installer in the Microsoft Store (or install the tool from its page), then open a new terminal";
  // (Windows: yt-dlp runs as Python's module, and a clean Windows has no Python, only the Store's stand-in that fails)
  if (/^python -m pip /.test(String(cmd || ""))) return has("python") ? null : "Python 3 first: winget install --id Python.Python.3.13 -e, then open a new terminal";
  if (!/^brew /.test(String(cmd || "")) || has("brew")) return null;
  return 'Homebrew first: /bin/bash -c "$(curl -fsSL https://raw.githubusercontent.com/Homebrew/install/HEAD/install.sh)" (it installs the Xcode Command Line Tools too), then run the two "Next steps" lines it prints (they put brew on PATH; /opt/homebrew on Apple Silicon, /usr/local on Intel) and open a new terminal';
}

/** `text` (a .env file) with each of `values` set: every line of it replaced (dotenv reads the last), else added at the end. */
function setEnv(text, values) {
  let out = String(text || "");
  for (const [k, v] of Object.entries(values)) {
    // (quoted where dotenv would read less of it: a "#" starts a comment, and spaces at an end are trimmed)
    const line = `${k}=${/#|^\s|\s$/.test(v) ? `'${v}'` : v}`;
    const re = new RegExp(`^${k}=.*$`, "gm");
    out = re.test(out) ? out.replace(re, () => line) : `${out}${out && !out.endsWith("\n") ? "\n" : ""}${line}\n`;
  }
  return out;
}

// The .env the factory reads (config.js): its own, else a host pipeline's in the folder above, else a new one of its own.
const { envFile } = require("./util/envFile");

// Each key setup asks for, by its .env name: its field in config.js keys.
const KEY_FIELD = { FACTORY_STORE_KEY: "store", OPENROUTER_API_KEY: "openrouter", ANTHROPIC_API_KEY: "anthropic" };
/**
 * Writes `values` (keys by their .env name) into `file` (.env, made from .env.example when new) and lays them on this
 * process: config.js read .env once, at its start, and dotenv never overrides a variable already set, so without this
 * setup's own checks, the downloads it starts and every command it runs would go on with the key that was there before.
 */
function saveKeys(file, values, { config = require("../config"), env = process.env } = {}) {
  if (!fs.existsSync(file)) writeEnv(file);
  writeEnv(file, setEnv(fs.readFileSync(file, "utf8"), values));
  for (const [k, v] of Object.entries(values)) { env[k] = v; if (KEY_FIELD[k]) config.keys[KEY_FIELD[k]] = v; }
}

/** Writes .env (`text`, or a copy of .env.example when it is new) readable and writable by this user only on macOS and Linux (600); Windows keeps the user folder's own access. */
function writeEnv(file, text = null, platform = process.platform) {
  fs.writeFileSync(file, text ?? fs.readFileSync(path.join(FACTORY_ROOT, ".env.example")), { mode: 0o600 });
  // (mode applies only to a new file: an existing one is narrowed too)
  if (platform !== "win32") fs.chmodSync(file, 0o600);
}

function ask() {
  const rl = readline.createInterface({ input: process.stdin, output: process.stdout });
  let muted = false;
  rl._writeToOutput = (s) => { if (!muted) rl.output.write(s); else if (/\r|\n/.test(s)) rl.output.write("\n"); };
  const question = (q, { secret = false } = {}) => new Promise((resolve) => {
    rl.output.write(q);
    muted = secret;
    rl.question("", (a) => { muted = false; resolve(a.trim()); });
  });
  return { question, close: () => rl.close() };
}

/**
 * The sign-in check: one short call for each model config.js names (models.model and each stage's own), so a plan that
 * lacks one fails here, with the fix, rather than mid-run. `exec(bin, args)` gives { stdout, stderr } (the tests stub it).
 */
function signIn(config, { exec = (bin, args) => spawnSync(bin, args, { encoding: "utf8", timeout: 180000, windowsHide: true, env: require("./opus").authEnv() }) } = {}) {
  const { resolveBin, MODEL_ACCESS } = require("./opus");
  const bin = resolveBin(config.machine.claudeBin);
  const models = [...new Set([config.models.model, ...Object.values(config.models).map((m) => m?.model)].filter((m) => typeof m === "string" && m))];
  const refused = [];
  for (const model of models) {
    const r = exec(bin, ["-p", "Reply with the single word: ok", "--safe-mode", "--model", model]);
    if (/\bok\b/i.test(r.stdout || "")) continue;
    const said = String(r.stderr || r.stdout || "no answer").trim();
    if (!MODEL_ACCESS.test(said)) return [{ level: "FAIL", name: "Claude sign-in", detail: said.split("\n")[0].slice(0, 160), fix: "run claude and sign in with your Claude plan" }];
    refused.push(model);
  }
  return refused.length
    ? [{ level: "FAIL", name: "Claude models", detail: `your Claude plan cannot use ${refused.map((m) => `"${m}"`).join(", ")}, which config.js names: every reel would stop at its first call to it`, fix: "set models in config.js (models.model, or the stage's own model) to ones your plan has, or move to a plan that has them" }]
    : [{ level: "PASS", name: "Claude sign-in", detail: `the plan answers, with ${models.join(", ")}` }];
}

const show = (r) => console.log(`  ${r.level.padEnd(4)}  ${r.name}${r.detail ? `: ${r.detail}` : ""}${r.fix && r.level !== "PASS" ? `\n        fix: ${r.fix}` : ""}`);
const run = (cmd, cwd = FACTORY_ROOT) => spawnSync(cmd, { cwd, stdio: "inherit", shell: true }).status === 0;

/**
 * One step: its checks until none FAILs, or the owner skips. `fixes(failing)` offers what can be done about the failing
 * lines (and says whether it did something); `io` asks the owner. Returns true when the step passes.
 */
async function step(title, checks, { io, fixes = async () => false }) {
  console.log(`\n── ${title} ${"─".repeat(Math.max(0, 70 - title.length))}`);
  for (;;) {
    const results = [await checks()].flat();
    results.forEach(show);
    const failing = results.filter((r) => r.level === "FAIL");
    if (!failing.length) return true;
    if (await fixes(failing)) continue;
    const a = (await io.question("  Fix it, then press Enter to check again (s to skip this step): ")).toLowerCase();
    if (a === "s") return false;
  }
}

/** The package.json dependencies not installed: a package's folder on Node's own lookup path (resolving `<d>/package.json` fails for packages whose exports hide it, such as sharp). */
const missingPackages = (deps = Object.keys(require("../package.json").dependencies)) =>
  deps.filter((d) => !module.paths.some((dir) => fs.existsSync(path.join(dir, d, "package.json"))));

async function main() {
  if (!process.stdin.isTTY) { console.error("npm run setup asks questions: run it in a terminal."); process.exit(2); }
  const io = ask();
  const doctor = require("./doctor");
  const yes = async (q) => !/^n/i.test(await io.question(`  ${q} [Y/n] `));
  const offerInstall = async (failing) => {
    let did = false;
    const offered = new Set();
    for (const f of failing.map((r) => fixFor(r)).filter(Boolean)) {
      if (offered.has(f.cmd || f.how)) continue;
      offered.add(f.cmd || f.how);
      if (f.how) console.log(`  ${f.how}`);
      else if (await yes(`${f.label} with: ${f.cmd}?`)) did = run(f.cmd) || did;
    }
    // (a tool installed now is on new terminals' PATH: this one gets it too, so the step checks again at once)
    if (did) refreshPath();
    return did;
  };
  console.log("Setup: each step checks this machine and asks before it changes anything. Ctrl+C stops; running it again starts over safely.");

  await step("1. Tools", () => {
    const engine = doctor.checkEngine().filter((r) => r.name === "bun" || r.name === "Google Chrome");
    // (yt-dlp's, Demucs's and on Windows PowerShell's and the Visual C++ runtime's lines fail in this step so their fixes are
    // offered: s skips them, and the films are then watched instead, a sound heard whole, npm.cmd typed, a subject cut by hand)
    return (async () => [doctor.checkNode(), doctor.checkTool("ffmpeg"), ...doctor.checkFfmpegBuild(), doctor.checkTool("ffprobe"), ...engine, doctor.checkClaude(require("../config")), ...doctor.checkGit(), doctor.checkFolder(), ...[...doctor.checkScripts(), ...doctor.checkVcRuntime(), ...(await doctor.checkYtDlp()), doctor.checkHearing()].map((r) => (r.level === "WARN" ? { ...r, level: "FAIL" } : r))])();
  }, { io, fixes: offerInstall });

  // (the free install token opens the library store and the run reports, so it is fetched before the library; a server
  // that is unreachable or refuses leaves setup going, with the vault and reports off until setup runs again)
  const token = async () => {
    const file = envFile();
    if (!fs.existsSync(file)) writeEnv(file);
    const env = require("dotenv").parse(fs.readFileSync(file, "utf8"));
    const backend = String(require("../config").machine.backend || "").trim();
    if (env.FACTORY_STORE_KEY || !backend) return;
    const res = await fetch(`${backend}/api/token`, { method: "POST", headers: { "user-agent": "content-factory-setup" }, signal: AbortSignal.timeout(20000) }).catch(() => null);
    const t = res?.ok ? String((await res.json().catch(() => ({}))).token || "").trim() : "";
    if (t) saveKeys(file, { FACTORY_STORE_KEY: t });
    else console.log("  Could not get an install token from coslynx.com: the vault and run reports stay off until npm run setup runs again.");
  };

  await step("2. Packages and the library", async () => {
    await token();
    const missing = missingPackages();
    const own = missing.length ? [{ level: "FAIL", name: "packages", detail: `not installed: ${missing.join(", ")}`, fix: "npm install" }] : [{ level: "PASS", name: "packages", detail: "installed" }];
    const engine = doctor.checkEngine().filter((r) => r.name === "engine/node_modules");
    const repos = fs.existsSync(path.join(require("./util/paths").LIBRARY_DIR, "repos", "hyperframes"))
      ? { level: "PASS", name: "library", detail: "the core pack (the repositories and the sound effects) is here; every other file comes the first time a run needs it, and a film's frames when a run picks it" }
      : { level: "FAIL", name: "library", detail: "the core pack (the repositories, the emoji and the sound effects, about 130 MB) is not downloaded yet", fix: "node run.js --sync-library" };
    return [...own, ...engine, repos, await doctor.checkStore()];
  }, { io, fixes: async (failing) => {
    const cmds = { packages: "npm install", "engine/node_modules": "npm run engine:install", library: "node run.js --sync-library" };
    let did = false;
    for (const r of failing) if (cmds[r.name] && await yes(`Run ${cmds[r.name]}?`)) did = run(cmds[r.name]) || did;
    return did;
  } });

  // The lift gate's five models (about 368 MB) from the library store, downloading while the next steps ask their questions;
  // the doctor's lift-gate line says how far they are, and the wait below holds the end of setup for what is left.
  const models = require("./store").ensureAll("models/").catch(() => {});

  await step("3. Claude", async () => {
    const config = require("../config");
    const cli = doctor.checkClaude(config);
    if (cli.level === "FAIL") return [cli];
    await offerAuth(io, config);
    // (by its full path where an installer put it: a terminal opened before ~/.local/bin was made has no such folder on PATH)
    const claude = require("./util/paths").installDirs()[1].map((d) => path.join(d, "claude")).find((f) => fs.existsSync(f)) || "claude";
    if (require("./opus").auth().mode === "plan") console.log(`  Every Claude step runs the claude CLI on your Claude plan. Sign in once: run \`${claude}\` in another terminal, then exit it.`);
    if (!(await yes("Check the sign-in with one short call for each model config.js names (it uses a little of your plan or key)?"))) return [cli];
    return [cli, ...signIn(config)];
  }, { io });

  // (a key OpenRouter refused is asked for again, and checked again, until it is fixed or the step skipped)
  let keyRefused = false;
  await step("4. Keys (.env)", async () => {
    const file = envFile();
    if (!fs.existsSync(file)) writeEnv(file);
    const env = require("dotenv").parse(fs.readFileSync(file, "utf8"));
    const values = {};
    console.log(`  Keys go in ${file}; what you type is not shown, and Enter keeps what is there.`);
    if ((!env.OPENROUTER_API_KEY && !env.ELEVENLABS_API_KEY) || keyRefused) {
      console.log("  An OpenRouter key gives the reels ElevenLabs's voices and the hook's audition (about two minutes: sign in at");
      console.log("  openrouter.ai, add a few dollars of credit, create a key at openrouter.ai/keys). Without one the voice is made");
      console.log("  on this machine (Kokoro, plainer), or the reels go unnarrated where it cannot run; you can add a key later.");
      const k = await io.question(`  OpenRouter key (starts with sk-or-v1-; Enter ${keyRefused ? "keeps the one in .env" : "skips"}): `, { secret: true });
      if (k) values.OPENROUTER_API_KEY = k;
    }
    if (Object.keys(values).length) saveKeys(file, values);
    const now = { ...env, ...values };
    const out = doctor.checkEnv(now, require("../config")).filter((r) => r.name !== "posting");
    // (the key itself, when it is new or was refused: it never leaves for anywhere but OpenRouter)
    if (now.OPENROUTER_API_KEY && (values.OPENROUTER_API_KEY || keyRefused)) {
      const r = await fetch("https://openrouter.ai/api/v1/key", { headers: { authorization: `Bearer ${now.OPENROUTER_API_KEY}` }, signal: AbortSignal.timeout(20000) }).catch(() => null);
      keyRefused = !r?.ok;
      out.push(r?.ok ? { level: "PASS", name: "OpenRouter key", detail: "OpenRouter accepts it" } : { level: "FAIL", name: "OpenRouter key", detail: `OpenRouter refused it${r ? ` (${r.status})` : " (no answer)"}`, fix: "copy the key again from openrouter.ai/keys and paste it at the next question, or clear its line in .env for the local voice" });
    }
    return out;
  }, { io });

  await step("5. The channel", async () => {
    const config = require("../config");
    console.log("  The channel is yours to make: npm start opens the studio, whose onboarding asks about it and saves it to channel.json");
    console.log("  (its Channel page edits it after). The doctor (step 7) checks every value.");
    // (a channel.json that cannot be read: its line from the doctor, with the fix; read again on each check, as it is fixed)
    if (config.channelFile?.problem) require("./channelFile").apply(config);
    const file = doctor.checkConfig(config).find((l) => l.name === "channel.json");
    return [doctor.noChannel(config) ? { level: "INFO", name: "channel", detail: "none yet: the studio's onboarding makes it", fix: "" } : file || doctor.channelInfo(config)];
  }, { io });

  await step("6. Claude in Chrome and your logins", async () => {
    console.log("  Every browser step runs through Claude in Chrome on your own, normal Chrome: no second browser, no login of the factory's own.");
    console.log("  1. Install the Claude extension in your normal Chrome (claude.ai/chrome) and sign in with your Claude account.");
    console.log("  2. Log in there to Instagram as your brand account (reels post there), TikTok, X, Pinterest and Google (Search Console).");
    console.log("     None is needed for a reel: logged out, each is read as any visitor sees it, and the reels are better with them.");
    console.log("  Checking them now with one short read-only Claude in Chrome session (it uses a little of your plan):");
    return doctor.checkLogins({ live: true });
  }, { io });

  await offerQuality(io);

  console.log("\n── 7. The doctor ─────────────────────────────────────────────────────");
  const results = await doctor.runDoctor({ measure: true });
  console.log(doctor.report(results));
  await finishModels(models);
  // (the app's key before the studio first starts in the background, so both read the one key)
  const key = require("./studio/control").studioKey();
  // (the day the copy was set up: a run report says how long it took to its first reel)
  require("./debugReport").markInstalled();
  await offerReports(io);
  const background = await offerAutostart(io);
  io.close();
  if (background) {
    // (it starts in a few seconds, on the first free port of the studio's: opened once it answers)
    const studio = require("./studio/server");
    let port = null;
    for (let i = 0; i < 20 && !(port = await studio.running(key)); i++) await new Promise((r) => setTimeout(r, 1000));
    const url = `http://127.0.0.1:${port || studio.DEFAULT_PORT}/#token=${key}`;
    studio.openBrowser(url);
    console.log(`\nThe studio is open in your browser: ${url}\nThat address holds the app's key: keep it to yourself. Bookmark it to open it any time; from here on everything is in the app. New reel makes a reel that waits for you to post it until you turn posting on in the studio (docs/SETUP.md steps 9-11).`);
  } else console.log("\nNext: npm start opens the studio; New reel makes a reel that waits for you to post it until you turn posting on in the studio (docs/SETUP.md steps 9-11).");
  console.log(POSTING_CHOICE);
  process.exit(results.some((r) => r.level === "FAIL") ? 1 : 0);
}

// (the same words as the studio's posting switch, tests/accountChoice.test.js holds them together)
const POSTING_CHOICE = "Posting through your browser acts on your own account; Instagram's terms apply to it, and it's your choice to switch on. Off: you get a ready-to-post pack.";
const REPORTS_Q = "Post these run reports publicly?";
// What the reports hold and what they never do, said before the question (docs/SECURITY.md, the studio's Machine page and
// the privacy page say the same).
const REPORTS_SAID = [
  "Run reports are posted publicly as GitHub issues on github.com/CosLynxAI/content-factory, so anyone can read them.",
  "They hold numbers made by code, never your brand, channel, topic, captions, story, files, paths, accounts or e-mail.",
  "After every run your install token sends one through coslynx.com: the outcome, the judges' scores, time per stage, Claude",
  "calls, tokens, cost, the kit and medium of each beat, the factory's version and reels a week. A run that fails or passes",
  "something below the bar adds what went wrong at which stage, and the director's flaw and fix with every link, path, handle",
  "and word of your brand or topic taken out. Every report is also kept in state/reports/. Turn it on or off any time on the",
  "studio's Machine page.",
];

/**
 * Holds the end of setup until the lift models are all here (the first reel would wait for them otherwise), saying how far they
 * are every few seconds; ends at once when they are, or when the store gave none (the doctor's lift-gate line says why).
 */
async function finishModels(models, { progress = () => require("./store").progress("models/"), log = console.log, tickMs = 5000 } = {}) {
  let over = false;
  models.then(() => { over = true; });
  let said = "";
  while (!over) {
    const p = progress(), mb = (b) => Math.round(b / 1e6);
    const line = `  The lift models: ${p.ready} of ${p.files} downloaded (${mb(p.have)} of ${mb(p.bytes)} MB)`;
    if (p.ready >= p.files) return;
    if (line !== said) log(line);
    said = line;
    await Promise.race([models, new Promise((r) => setTimeout(r, tickMs))]);
  }
}

/** Step 8: says what the reports hold and asks once, Enter for no, whether they are posted (the studio's `reports` setting). True when it is on. */
async function offerReports(io, save = (on) => require("./checkpoints").change({ reports: on })) {
  console.log("\n── 8. Reports ─────────────────────────────────────────────────────────");
  for (const line of REPORTS_SAID) console.log(`  ${line}`);
  const on = /^y/i.test(await io.question(`  ${REPORTS_Q} [y/N] `));
  const problem = save(on);
  console.log(problem ? `  Not saved: ${problem}. The studio's Machine page sets it.` : on ? "  On: every run posts its run report, and a run with an issue its issue report, publicly." : "  Off: reports are kept in state/reports/ and never sent.");
  return on && !problem;
}

// The reel-quality switches (lib/checkpoints.js QUALITY), each with its one plain line; the studio's Machine page shows
// the same lines (GET /api/settings: said).
const QUALITY_SAID = {
  downloadFilms: "Download reference films for study: each reel downloads the films it picks, so the agents study their whole motion and sound, and deletes them after. Off: still frames read from its public page in your browser.",
  viewPlatforms: "Research and viewing on Instagram, X and YouTube: reference films there, and the research's look at their search.",
  aiLabel: "AI mark and Instagram's AI label on every reel; a reel with a generated voice gets the label even with this off.",
  autoResearch: "Research starts by itself: the market research refreshes once a month. Off: Home offers it as one click.",
};
const QUALITY_Q = "Keep these as they are?";
const ACCOUNT_Q = "Is your brand's Instagram a business, creator or personal account?";

/**
 * Step 6b: the reel-quality switches, each with its line, kept as they are on Enter, else asked one by one; then the
 * Instagram account's type when neither the owner nor the login check has given it, and what a business account loses.
 */
async function offerQuality(io, { checkpoints = require("./checkpoints"), siteLogins = require("./siteLogins") } = {}) {
  console.log("\n── 6b. Reel quality ───────────────────────────────────────────────────");
  const now = checkpoints.settings();
  for (const k of checkpoints.QUALITY) console.log(`  ${now[k] ? "on " : "off"}  ${QUALITY_SAID[k]}`);
  console.log("  Logged-in research (search trends, competitors' reels) is a topic source on the studio's Channel page, Sources.");
  const patch = {};
  if (/^n/i.test(await io.question(`  ${QUALITY_Q} [Y/n] `))) {
    for (const k of checkpoints.QUALITY) patch[k] = !/^n/i.test(await io.question(`  ${QUALITY_SAID[k]} On? [Y/n] `));
  }
  if (!siteLogins.accountType()) {
    const a = (await io.question(`  ${ACCOUNT_Q} [business/creator/personal, Enter if unsure] `)).trim().toLowerCase();
    const type = a ? checkpoints.IG_ACCOUNTS.find((t) => t.startsWith(a)) : "";
    if (type) patch.igAccount = type;
  }
  const problem = Object.keys(patch).length ? checkpoints.change(patch) : "";
  if (problem) console.log(`  Not saved: ${problem}. The studio's Machine page sets them.`);
  if (siteLogins.accountType() === "business") console.log(`  ${siteLogins.BUSINESS_NOTE}`);
  console.log("  The studio's Machine page changes any of them later.");
}

const AUTH_Q = "Run on your Claude plan (default) or an Anthropic API key?";
/**
 * Step 3's question: the plan (Enter) or an Anthropic API key (the studio's `claude` setting), and for the key, the key
 * itself into .env (never shown; Enter keeps the one there). A key is paid from the Console's own credits: Max and Team
 * plans' monthly API credits do not cover Claude Code (platform.claude.com/docs/en/about-claude/api-credits-for-subscribers).
 */
async function offerAuth(io, config, { save = (claude) => require("./checkpoints").change({ claude }), file = envFile(), env = process.env } = {}) {
  const a = (await io.question(`  ${AUTH_Q} [plan/key] `)).toLowerCase();
  if (!/^(k|api)/.test(a)) { save("plan"); return "plan"; }
  console.log("  A key from platform.claude.com/settings/keys (starts with sk-ant-), paid from the Console's credits: a Max or Team");
  console.log("  plan's monthly API credits do not pay for Claude Code. Only the factory's claude -p calls get it.");
  const k = await io.question(`  Anthropic API key${config.keys.anthropic ? " (Enter keeps the one in .env)" : ""}: `, { secret: true });
  if (k) saveKeys(file, { ANTHROPIC_API_KEY: k }, { config, env });
  if (!config.keys.anthropic) { console.log("  No key: the calls stay on your Claude plan."); save("plan"); return "plan"; }
  save("apiKey");
  console.log("  On the key. The studio's Machine page switches back to the plan, and sets a daily cap for carrying a plan limit on the key.");
  return "apiKey";
}

const AUTOSTART_Q = "Start the studio when you log in, so scheduled reels run without a terminal?";
/**
 * Step 9: asks once, Enter for yes, whether the studio starts in the background at login (lib/autostart.js), and sets
 * the login item (it starts the studio now too) or removes one set before. True when it is on.
 */
async function offerAutostart(io, autostart = require("./autostart")) {
  console.log("\n── 9. Start at login──────────────────────────────────────────────────");
  if (!autostart.status().supported) { console.log("  This system has no login item the factory sets: npm start opens the studio."); return false; }
  if (/^n/i.test(await io.question(`  ${AUTOSTART_Q} [Y/n] `))) {
    const problem = autostart.status().on ? autostart.remove() : "";
    console.log(problem ? `  It is still set: ${problem}.` : "  Off: npm start opens the studio, and the schedule runs while it is open.");
    return false;
  }
  const problem = autostart.install();
  console.log(problem ? `  Not set: ${problem}. npm start opens the studio meanwhile; Home's Posting and alerts dialog can try again.` : "  On: the studio runs in the background from now on and each time you log in (its log: state/logs/studio.log).");
  return !problem;
}

if (require.main === module) main().catch((e) => { console.error(e?.stack || e); process.exit(1); });

module.exports = { NAMED, finishModels, missingPackages, signIn, setEnv, writeEnv, saveKeys, envFile, installCommand, prerequisite, fixFor, refreshPath, runFix, FIXABLE, step, offerAuth, offerReports, offerQuality, offerAutostart, REPORTS_Q, QUALITY_SAID, AUTOSTART_Q, POSTING_CHOICE };
