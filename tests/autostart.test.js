require("./_env"); // isolated even when run on its own
// Start at login (lib/autostart.js): each system's files and commands as pure functions of the paths, and the runner
// that carries them out, here with a fake exec in a throwaway home. Nothing is installed on this machine.
const test = require("node:test");
const assert = require("node:assert/strict");
const fs = require("node:fs");
const path = require("node:path");
const { tmp } = require("./_fixtures");
const autostart = require("../lib/autostart");

const mac = { platform: "darwin", home: "/Users/owner", root: "/Users/owner/factory", stateDir: "/Users/owner/factory/state", node: "/opt/homebrew/bin/node", uid: 501, user: "owner", systemRoot: "", envPath: "/opt/homebrew/bin:/usr/bin:/bin" };
const win = { platform: "win32", home: "C:\\Users\\owner", root: "C:\\Users\\owner\\factory", stateDir: "C:\\Users\\owner\\factory\\state", node: "C:\\Program Files\\nodejs\\node.exe", uid: null, user: "PC\\owner", systemRoot: "C:\\Windows", envPath: "C:\\Windows" };
const nix = { platform: "linux", home: "/home/owner", root: "/home/owner/my factory", stateDir: "/home/owner/my factory/state", node: "/usr/bin/node", uid: 1000, user: "owner", systemRoot: "", envPath: "/usr/local/bin:/usr/bin" };
const cmds = (plan) => plan.filter((s) => s.cmd).map((s) => [s.cmd.join(" "), s.or ? s.or.join(" ") : null, s.unless ? s.unless.join(" ") : null, !!s.optional]);
const written = (plan) => Object.fromEntries(plan.filter((s) => s.write).map((s) => [s.write, s.text]));

test("autostart, macOS: a LaunchAgent that starts the studio in the background at login and again after a crash, loaded once", () => {
  const plan = autostart.installPlan(mac);
  const plist = "/Users/owner/Library/LaunchAgents/content-factory.studio.plist";
  const text = written(plan)[plist];
  assert.ok(text, "the plist, in the user's LaunchAgents");
  assert.match(text, /<key>ProgramArguments<\/key>\s*<array>\s*<string>\/opt\/homebrew\/bin\/node<\/string>\s*<string>\/Users\/owner\/factory\/run\.js<\/string>\s*<string>--studio<\/string>\s*<string>--background<\/string>/);
  assert.match(text, /<key>WorkingDirectory<\/key><string>\/Users\/owner\/factory<\/string>/);
  assert.match(text, /<key>RunAtLoad<\/key><true\/>/);
  assert.match(text, /<key>KeepAlive<\/key>\s*<dict>\s*<key>SuccessfulExit<\/key><false\/>/, "restarted on a crash only");
  assert.match(text, /<key>PATH<\/key><string>\/opt\/homebrew\/bin:\/usr\/bin:\/bin<\/string>/, "the installer's PATH: launchd's own has no Homebrew, bun or claude");
  assert.match(text, /<key>StandardOutPath<\/key><string>\/Users\/owner\/factory\/state\/logs\/studio\.log<\/string>/);
  assert.match(text, /<key>AbandonProcessGroup<\/key><true\/>/, "a reel it started outlives it");
  assert.ok(plan.some((s) => s.mkdir === "/Users/owner/factory/state/logs"), "launchd opens the log but never makes its folder");
  assert.deepEqual(cmds(plan), [["launchctl bootstrap gui/501 " + plist, "launchctl load -w " + plist, "launchctl print gui/501/content-factory.studio", false]]);
  assert.deepEqual(cmds(autostart.removePlan(mac)), [["launchctl bootout gui/501/content-factory.studio", "launchctl unload " + plist, null, true]]);
  assert.ok(autostart.removePlan(mac).some((s) => s.rm === plist));
  assert.deepEqual(cmds(autostart.removePlan(mac, { keepRunning: true })), [], "the studio's own switch leaves the studio it is on running");
  assert.equal(autostart.itemOf(mac), plist);
});

test("autostart, Windows: a logon task for this user (no admin), with no battery stop or time limit, running a hidden .cmd that restarts a crash", () => {
  const plan = autostart.installPlan(win);
  const files = written(plan);
  const cmdFile = "C:\\Users\\owner\\factory\\state\\autostart\\studio.cmd";
  const xmlFile = "C:\\Users\\owner\\factory\\state\\autostart\\task.xml";
  const bat = files[cmdFile];
  assert.ok(bat.includes("\r\n") && !/[^\r]\n/.test(bat), "a batch file in CRLF (cmd's labels misread LF-only files)");
  assert.match(bat, /^@echo off\r\n[^\r]*\r\nchcp 65001 >nul\r\ncd \/d/, "read as UTF-8 before the first path: a user folder with an accent");
  assert.match(bat, /cd \/d "C:\\Users\\owner\\factory"\r\n:start\r\nif exist "C:\\Users\\owner\\factory\\state\\logs\\studio\.log" for %%F in \("C:\\Users\\owner\\factory\\state\\logs\\studio\.log"\) do if %%~zF GTR 10000000 move \/y "C:\\Users\\owner\\factory\\state\\logs\\studio\.log" "C:\\Users\\owner\\factory\\state\\logs\\studio\.log\.1" >nul\r\n"C:\\Program Files\\nodejs\\node\.exe" "C:\\Users\\owner\\factory\\run\.js" --studio --background >> "C:\\Users\\owner\\factory\\state\\logs\\studio\.log" 2>&1\r\nif not errorlevel 1 exit \/b 0\r\nping -n 31 127\.0\.0\.1 >nul\r\ngoto start/);
  const xml = files[xmlFile];
  assert.equal(xml.charCodeAt(0), 0xfeff, "UTF-16 with its mark, as it declares");
  assert.equal(plan.find((s) => s.write === xmlFile).encoding, "utf16le");
  assert.match(xml, /<LogonTrigger><Enabled>true<\/Enabled><UserId>PC\\owner<\/UserId><\/LogonTrigger>/, "this user's logon only: no admin rights");
  assert.match(xml, /<LogonType>InteractiveToken<\/LogonType><RunLevel>LeastPrivilege<\/RunLevel>/);
  assert.match(xml, /<DisallowStartIfOnBatteries>false<\/DisallowStartIfOnBatteries>/);
  assert.match(xml, /<StopIfGoingOnBatteries>false<\/StopIfGoingOnBatteries>/);
  assert.match(xml, /<ExecutionTimeLimit>PT0S<\/ExecutionTimeLimit>/, "never stopped after schtasks' 72 hours");
  assert.match(xml, /<Command>C:\\Windows\\System32\\conhost\.exe<\/Command>\s*<Arguments>--headless "C:\\Windows\\System32\\cmd\.exe" \/d \/c "C:\\Users\\owner\\factory\\state\\autostart\\studio\.cmd"<\/Arguments>/, "no window at all");
  assert.deepEqual(cmds(plan), [[`schtasks /Create /TN Content Factory Studio /XML ${xmlFile} /F`, null, null, false], ["schtasks /Run /TN Content Factory Studio", null, null, true]]);
  const remove = autostart.removePlan(win);
  assert.deepEqual(cmds(remove), [["schtasks /End /TN Content Factory Studio", null, null, true], ["schtasks /Delete /TN Content Factory Studio /F", null, null, true]]);
  assert.ok(remove.some((s) => s.rm === "C:\\Users\\owner\\factory\\state\\autostart"), "its folder, both files with it");
  assert.deepEqual(cmds(autostart.removePlan(win, { keepRunning: true })).map((c) => c[0]), ["schtasks /Delete /TN Content Factory Studio /F"]);
  // (a % in a path is doubled for the batch file)
  assert.match(written(autostart.installPlan({ ...win, root: "C:\\100%\\factory" }))["C:\\Users\\owner\\factory\\state\\autostart\\studio.cmd"], /cd \/d "C:\\100%%\\factory"/);
});

test("autostart, Linux: a systemd --user unit, restarted on failure, killing only the studio, quoted for a path with a space", () => {
  const plan = autostart.installPlan(nix);
  const unit = "/home/owner/.config/systemd/user/content-factory.studio.service";
  const text = written(plan)[unit];
  assert.match(text, /^ExecStart="\/usr\/bin\/node" "\/home\/owner\/my factory\/run\.js" --studio --background$/m);
  assert.match(text, /^WorkingDirectory=\/home\/owner\/my factory$/m);
  assert.match(text, /^Environment="PATH=\/usr\/local\/bin:\/usr\/bin"$/m);
  assert.match(text, /^Restart=on-failure$/m);
  assert.match(text, /^KillMode=process$/m, "a reel the studio started goes on through its restart");
  assert.match(text, /^StandardOutput=append:\/home\/owner\/my factory\/state\/logs\/studio\.log$/m);
  assert.match(text, /^WantedBy=default\.target$/m);
  assert.deepEqual(cmds(plan).map((c) => c[0]), ["systemctl --user daemon-reload", "systemctl --user enable --now content-factory.studio.service"]);
  assert.deepEqual(cmds(autostart.removePlan(nix)).map((c) => c[0]), ["systemctl --user disable --now content-factory.studio.service", "systemctl --user daemon-reload"]);
  assert.deepEqual(cmds(autostart.removePlan(nix, { keepRunning: true })).map((c) => c[0]), ["systemctl --user disable content-factory.studio.service", "systemctl --user daemon-reload"]);
});

test("autostart: installing twice is installing once, removing leaves nothing behind, and a failed command is said", () => {
  // (a Windows plan writes Windows paths: run here only where they are paths)
  for (const base of [mac, win, nix].filter((b) => process.platform === "win32" || b.platform !== "win32")) {
    const home = tmp(`home-${base.platform}`);
    const P = path;
    const p = { ...base, home, root: P.join(home, "factory"), stateDir: P.join(home, "factory", "state") };
    const ran = [];
    // (as launchd answers: `print` succeeds once the agent is loaded, so a second install loads nothing)
    let loaded = false;
    const exec = (argv) => { ran.push(argv.join(" ")); if (argv[1] === "print") return loaded; if (argv[1] === "bootstrap") loaded = true; return true; };
    const snapshot = () => { const out = {}; const walk = (d) => { for (const n of fs.readdirSync(d)) { const f = P.join(d, n); if (fs.statSync(f).isDirectory()) walk(f); else out[P.relative(home, f)] = fs.readFileSync(f, "hex"); } }; walk(home); return out; };
    assert.equal(autostart.run(autostart.installPlan(p), { exec }), "");
    const once = snapshot();
    assert.equal(autostart.status(p).on, true, base.platform);
    const first = ran.length;
    assert.equal(autostart.run(autostart.installPlan(p), { exec }), "");
    assert.deepEqual(snapshot(), once, `${base.platform}: the same files`);
    if (base.platform === "darwin") assert.deepEqual(ran.slice(first), [`launchctl print gui/501/${autostart.LABEL}`], "loaded already: not loaded twice");
    assert.equal(autostart.run(autostart.removePlan(p), { exec }), "");
    assert.equal(autostart.status(p).on, false);
    assert.deepEqual(Object.keys(snapshot()).filter((f) => !f.includes("studio.log")), [], `${base.platform}: nothing left but the logs folder`);
  }
  const home = tmp("home-fail");
  const p = { ...nix, home, root: path.join(home, "f"), stateDir: path.join(home, "f", "state") };
  assert.match(autostart.run(autostart.installPlan(p), { exec: () => false }), /^systemctl --user daemon-reload did not work$/);
  assert.equal(autostart.run(autostart.removePlan(p), { exec: () => false }), "", "a removal's commands may fail: what is not there is not there");
  assert.deepEqual(autostart.status({ ...p, platform: "aix" }), { supported: false, on: false });
  assert.match(autostart.install({ ...p, platform: "aix" }), /no login item/);
});

test("autostart: the node it starts is the one on PATH that is this program (a Homebrew link outlives an upgrade), else this one", () => {
  const dir = tmp("bin");
  const exe = path.join(dir, process.platform === "win32" ? "node.exe" : "node");
  fs.writeFileSync(exe, "");
  const link = tmp("link");
  const named = path.join(link, process.platform === "win32" ? "node.exe" : "node");
  try { fs.symlinkSync(exe, named); } catch { fs.copyFileSync(exe, named); }
  const linked = fs.lstatSync(named).isSymbolicLink();
  assert.equal(autostart.stableNode(exe, [link, dir].join(path.delimiter)), linked ? named : exe);
  assert.equal(autostart.stableNode(exe, ""), exe);
});

test("autostart: studio.log past LOG_CAP moves to studio.log.1 on a start (the one before goes); under it, or none, nothing moves", () => {
  const dir = tmp("studio-log");
  const log = path.join(dir, "studio.log");
  autostart.rotateLog(log, 10);
  assert.ok(!fs.existsSync(`${log}.1`), "no log yet");
  fs.writeFileSync(log, "short");
  autostart.rotateLog(log, 10);
  assert.ok(fs.existsSync(log) && !fs.existsSync(`${log}.1`), "under the cap");
  fs.writeFileSync(`${log}.1`, "older");
  fs.writeFileSync(log, "x".repeat(11));
  autostart.rotateLog(log, 10);
  assert.ok(!fs.existsSync(log));
  assert.equal(fs.readFileSync(`${log}.1`, "utf8"), "x".repeat(11));
});

test("autostart: the .cmd's own rotation line runs in cmd and moves a log past the cap", { skip: process.platform !== "win32" && "cmd only" }, () => {
  const dir = tmp("studio-cmd");
  const p = { ...win, root: dir, stateDir: dir };
  const line = written(autostart.installPlan(p))[autostart.itemOf(p)].split("\r\n").find((l) => l.startsWith("if exist"));
  const log = path.join(dir, "logs", "studio.log");
  fs.mkdirSync(path.dirname(log), { recursive: true });
  fs.writeFileSync(log, Buffer.alloc(autostart.LOG_CAP + 1));
  const file = path.join(dir, "rotate.cmd");
  fs.writeFileSync(file, `@echo off\r\n${line}\r\n`);
  require("node:child_process").spawnSync("cmd.exe", ["/d", "/c", file], { windowsHide: true });
  assert.ok(!fs.existsSync(log) && fs.statSync(`${log}.1`).size === autostart.LOG_CAP + 1);
});
