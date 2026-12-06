/**
 * Start at login: a per-user login item that starts the studio in the background (node run.js --studio --background:
 * no browser tab, no terminal window), its output in <state>/logs/studio.log, and starts it again after a crash, so the
 * schedule (its research, and a reel every N days when set: lib/studio/server.js) runs with no terminal open and after
 * a restart. No admin rights on any system.
 *
 *   macOS: a LaunchAgent, ~/Library/LaunchAgents/<LABEL>.plist: RunAtLoad, KeepAlive on a failed exit only, loaded
 *     with launchctl bootstrap gui/<uid> (load -w on a macOS without it).
 *   Windows: a Task Scheduler task at this user's logon, from an XML file (schtasks /Create /XML): the XML names this
 *     user in the logon trigger, which needs no admin rights (a bare /SC ONLOGON is every user's, which does), and
 *     turns off what schtasks would set (no start on battery, a stop after 72 hours). The task runs a small .cmd under
 *     conhost --headless (Windows 10 1809 and later): no window at all, and no VBScript, which Windows is retiring.
 *     Task Scheduler restarts a task that fails to start, never one whose program exits with an error, so the .cmd
 *     starts the studio again itself after a crash.
 *   Linux: a systemd --user unit, Restart=on-failure.
 *
 * Every file and command is a pure function of the paths (installPlan, removePlan: a list of steps); run() carries
 * them out. Installing twice is installing once; removing leaves no file and no registration behind.
 */
const fs = require("fs");
const os = require("os");
const path = require("path");
const { spawnSync } = require("child_process");
const { FACTORY_ROOT, STATE_DIR } = require("./util/paths");
const { removeTree } = require("./cleanup");

const LABEL = "content-factory.studio";
const TASK = "Content Factory Studio";
// A crash is started again after this long (launchd's ThrottleInterval, systemd's RestartSec, the .cmd's wait).
const RESTART_S = 30;

const xml = (s) => String(s).replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;").replace(/"/g, "&quot;");
const lib = (platform) => (platform === "win32" ? path.win32 : path.posix);

/**
 * The node to start: the first `node` on PATH that is this very program (Homebrew's /opt/homebrew/bin/node, which a
 * `brew upgrade` keeps, rather than the versioned Cellar path it points at), else this process's own.
 */
function stableNode(execPath = process.execPath, envPath = process.env.PATH || "") {
  let real;
  try { real = fs.realpathSync(execPath); } catch { return execPath; }
  for (const dir of envPath.split(path.delimiter).filter(Boolean)) {
    const candidate = path.join(dir, process.platform === "win32" ? "node.exe" : "node");
    try { if (fs.realpathSync(candidate) === real) return candidate; } catch { /* not here */ }
  }
  return execPath;
}

/** This machine's paths: everything the plans below are made from. */
function here({ root = FACTORY_ROOT, stateDir = STATE_DIR } = {}) {
  return {
    platform: process.platform, home: os.homedir(), root, stateDir, node: stableNode(), uid: process.getuid ? process.getuid() : null,
    user: process.env.USERDOMAIN && process.env.USERNAME ? `${process.env.USERDOMAIN}\\${process.env.USERNAME}` : os.userInfo().username,
    systemRoot: process.env.SystemRoot || "C:\\Windows", envPath: process.env.PATH || "",
  };
}

/** The file that is there exactly while the login item is: the plist, the .cmd, the unit. */
function itemOf(p) {
  const P = lib(p.platform);
  if (p.platform === "darwin") return P.join(p.home, "Library", "LaunchAgents", `${LABEL}.plist`);
  if (p.platform === "win32") return P.join(p.stateDir, "autostart", "studio.cmd");
  return P.join(p.home, ".config", "systemd", "user", `${LABEL}.service`);
}
const logOf = (p) => lib(p.platform).join(p.stateDir, "logs", "studio.log");
// Past this size the log is moved to studio.log.1 (the one before it goes) when the studio starts, so a crash loop
// cannot fill the disk: by the .cmd on Windows (the file is closed between its starts), by the studio itself elsewhere.
const LOG_CAP = 10000000;

/** Moves `file` to `file`.1 when it is over LOG_CAP. On macOS and Linux the running studio writes on into the moved file until its next start. */
function rotateLog(file = logOf(here()), cap = LOG_CAP) {
  try { if (fs.statSync(file).size > cap) fs.renameSync(file, `${file}.1`); } catch { /* no log yet, or held open (Windows: the .cmd rotates it) */ }
}

function plistText(p) {
  const args = [p.node, lib(p.platform).join(p.root, "run.js"), "--studio", "--background"];
  return `<?xml version="1.0" encoding="UTF-8"?>
<!DOCTYPE plist PUBLIC "-//Apple//DTD PLIST 1.0//EN" "http://www.apple.com/DTDs/PropertyList-1.0.dtd">
<plist version="1.0">
<dict>
  <key>Label</key><string>${LABEL}</string>
  <key>ProgramArguments</key>
  <array>
${args.map((a) => `    <string>${xml(a)}</string>`).join("\n")}
  </array>
  <key>WorkingDirectory</key><string>${xml(p.root)}</string>
  <key>EnvironmentVariables</key>
  <dict>
    <key>PATH</key><string>${xml(p.envPath)}</string>
  </dict>
  <key>RunAtLoad</key><true/>
  <key>KeepAlive</key>
  <dict>
    <key>SuccessfulExit</key><false/>
  </dict>
  <key>ThrottleInterval</key><integer>${RESTART_S}</integer>
  <key>AbandonProcessGroup</key><true/>
  <key>ProcessType</key><string>Standard</string>
  <key>StandardOutPath</key><string>${xml(logOf(p))}</string>
  <key>StandardErrorPath</key><string>${xml(logOf(p))}</string>
</dict>
</plist>
`;
}

// (a batch file reads % as a variable: a literal one is doubled)
const bat = (s) => String(s).replace(/%/g, "%%");
function cmdText(p) {
  return [
    "@echo off",
    "rem The content factory's studio, started at logon by its Task Scheduler task (lib/autostart.js), and again after a crash.",
    // (the file is UTF-8 and cmd reads each line in the console's code page, 437 or 850: without this a user folder with an accent is misread)
    "chcp 65001 >nul",
    `cd /d "${bat(p.root)}"`,
    ":start",
    `if exist "${bat(logOf(p))}" for %%F in ("${bat(logOf(p))}") do if %%~zF GTR ${LOG_CAP} move /y "${bat(logOf(p))}" "${bat(logOf(p))}.1" >nul`,
    `"${bat(p.node)}" "${bat(path.win32.join(p.root, "run.js"))}" --studio --background >> "${bat(logOf(p))}" 2>&1`,
    "if not errorlevel 1 exit /b 0",
    `ping -n ${RESTART_S + 1} 127.0.0.1 >nul`,
    "goto start",
    "",
  ].join("\r\n");
}

function taskXml(p) {
  const conhost = path.win32.join(p.systemRoot, "System32", "conhost.exe");
  const cmd = path.win32.join(p.systemRoot, "System32", "cmd.exe");
  return `<?xml version="1.0" encoding="UTF-16"?>
<Task version="1.2" xmlns="http://schemas.microsoft.com/windows/2004/02/mit/task">
  <RegistrationInfo><Description>Starts the content factory's studio in the background when you log on (npm run setup; the studio's schedule).</Description></RegistrationInfo>
  <Triggers><LogonTrigger><Enabled>true</Enabled><UserId>${xml(p.user)}</UserId></LogonTrigger></Triggers>
  <Principals><Principal id="Author"><UserId>${xml(p.user)}</UserId><LogonType>InteractiveToken</LogonType><RunLevel>LeastPrivilege</RunLevel></Principal></Principals>
  <Settings>
    <MultipleInstancesPolicy>IgnoreNew</MultipleInstancesPolicy>
    <DisallowStartIfOnBatteries>false</DisallowStartIfOnBatteries>
    <StopIfGoingOnBatteries>false</StopIfGoingOnBatteries>
    <ExecutionTimeLimit>PT0S</ExecutionTimeLimit>
    <StartWhenAvailable>true</StartWhenAvailable>
    <IdleSettings><StopOnIdleEnd>false</StopOnIdleEnd><RestartOnIdle>false</RestartOnIdle></IdleSettings>
    <RestartOnFailure><Interval>PT1M</Interval><Count>3</Count></RestartOnFailure>
    <Priority>5</Priority>
    <Enabled>true</Enabled>
  </Settings>
  <Actions Context="Author">
    <Exec>
      <Command>${xml(conhost)}</Command>
      <Arguments>--headless "${xml(cmd)}" /d /c "${xml(itemOf(p))}"</Arguments>
      <WorkingDirectory>${xml(p.root)}</WorkingDirectory>
    </Exec>
  </Actions>
</Task>
`;
}

// (systemd reads % as a specifier and \ as an escape: both doubled; the quotes keep a path with a space whole)
const unitArg = (s) => `"${String(s).replace(/\\/g, "\\\\").replace(/%/g, "%%").replace(/"/g, '\\"')}"`;
function unitText(p) {
  return `[Unit]
Description=Content factory studio (lib/autostart.js)

[Service]
Type=simple
WorkingDirectory=${p.root}
ExecStart=${unitArg(p.node)} ${unitArg(path.posix.join(p.root, "run.js"))} --studio --background
Environment=${unitArg(`PATH=${p.envPath}`)}
Restart=on-failure
RestartSec=${RESTART_S}
# (only the studio itself: a reel it started goes on through a restart)
KillMode=process
StandardOutput=append:${logOf(p)}
StandardError=append:${logOf(p)}

[Install]
WantedBy=default.target
`;
}

/**
 * The steps that install the login item and start the studio now, in order: { write, text, encoding } writes a file,
 * { mkdir } makes a folder, { cmd } runs a program (its `or` when it fails; none when `unless` succeeds; `optional`
 * when its failure does not matter).
 */
function installPlan(p) {
  const logs = { mkdir: lib(p.platform).dirname(logOf(p)) };
  if (p.platform === "darwin") {
    const plist = itemOf(p);
    const job = `gui/${p.uid}/${LABEL}`;
    return [logs, { write: plist, text: plistText(p) },
      { cmd: ["launchctl", "bootstrap", `gui/${p.uid}`, plist], or: ["launchctl", "load", "-w", plist], unless: ["launchctl", "print", job] }];
  }
  if (p.platform === "win32") {
    const taskFile = path.win32.join(p.stateDir, "autostart", "task.xml");
    // (schtasks reads the XML in the encoding it declares: UTF-16 with its byte-order mark)
    return [logs, { write: itemOf(p), text: cmdText(p) }, { write: taskFile, text: `\ufeff${taskXml(p)}`, encoding: "utf16le" },
      { cmd: ["schtasks", "/Create", "/TN", TASK, "/XML", taskFile, "/F"] },
      { cmd: ["schtasks", "/Run", "/TN", TASK], optional: true }];
  }
  return [logs, { write: itemOf(p), text: unitText(p) },
    { cmd: ["systemctl", "--user", "daemon-reload"] },
    { cmd: ["systemctl", "--user", "enable", "--now", `${LABEL}.service`] }];
}

/**
 * The steps that remove it: every file and registration. `keepRunning`: the studio running now goes on (until the
 * owner logs out, or it is closed): the studio's own switch removes the item without stopping the page it is on.
 */
function removePlan(p, { keepRunning = false } = {}) {
  if (p.platform === "darwin") {
    const plist = itemOf(p);
    return [...(keepRunning ? [] : [{ cmd: ["launchctl", "bootout", `gui/${p.uid}/${LABEL}`], or: ["launchctl", "unload", plist], optional: true }]), { rm: plist }];
  }
  if (p.platform === "win32") {
    return [...(keepRunning ? [] : [{ cmd: ["schtasks", "/End", "/TN", TASK], optional: true }]),
      { cmd: ["schtasks", "/Delete", "/TN", TASK, "/F"], optional: true },
      { rm: path.win32.join(p.stateDir, "autostart") }];
  }
  return [{ cmd: ["systemctl", "--user", "disable", ...(keepRunning ? [] : ["--now"]), `${LABEL}.service`], optional: true },
    { rm: itemOf(p) }, { cmd: ["systemctl", "--user", "daemon-reload"], optional: true }];
}

const execStep = (argv) => {
  try { return spawnSync(argv[0], argv.slice(1), { stdio: "ignore", windowsHide: true, timeout: 30000 }).status === 0; } catch { return false; }
};

/** Carries out a plan's steps in order; returns what failed, or "". `exec` runs one command and says whether it worked. */
function run(plan, { exec = execStep } = {}) {
  try {
    for (const s of plan) {
      if (s.mkdir) fs.mkdirSync(s.mkdir, { recursive: true });
      else if (s.write) { fs.mkdirSync(path.dirname(s.write), { recursive: true }); fs.writeFileSync(s.write, s.text, s.encoding || "utf8"); }
      else if (s.rm) removeTree(s.rm);
      else if (!(s.unless && exec(s.unless)) && !exec(s.cmd) && !(s.or && exec(s.or)) && !s.optional) return `${s.cmd.join(" ")} did not work`;
    }
  } catch (e) {
    return e.message;
  }
  return "";
}

const SUPPORTED = ["darwin", "win32", "linux"];
/** { supported, on }: whether this system has a login item the factory sets, and whether it is set. */
// shortcut: "on" is its file being there; a task or agent deleted by hand outside the factory still reads as on.
const status = (p = here()) => ({ supported: SUPPORTED.includes(p.platform), on: SUPPORTED.includes(p.platform) && fs.existsSync(itemOf(p)) });
/** Installs the login item and starts the studio in the background; returns the problem, or "". */
const install = (p = here(), opts) => (SUPPORTED.includes(p.platform) ? run(installPlan(p), opts) : `this system (${p.platform}) has no login item the factory sets`);
/** Removes it; returns the problem, or "". */
const remove = (p = here(), { keepRunning = false, ...opts } = {}) => (SUPPORTED.includes(p.platform) ? run(removePlan(p, { keepRunning }), opts) : "");

module.exports = { install, remove, status, here, installPlan, removePlan, run, itemOf, stableNode, rotateLog, LABEL, LOG_CAP };
