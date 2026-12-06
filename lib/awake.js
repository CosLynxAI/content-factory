/**
 * Keeps the machine from idle sleep while a run of hours works (its renders and Claude calls stall in sleep, and a
 * scheduled run has nobody to wake it; on Windows lib/autostart.js's wake task wakes the machine for one and holds it with
 * HOLD): a small child that holds the machine awake until the run's process ends, and
 * then ends itself. No admin rights. Closing a laptop's lid still sleeps it.
 *
 *   macOS: caffeinate -i -w <pid>.
 *   Windows: a hidden PowerShell that calls SetThreadExecutionState(ES_CONTINUOUS | ES_SYSTEM_REQUIRED), which holds
 *     while its thread lives, and waits for the run's pid (Wait-Process): the hold ends with it.
 *   Linux: systemd-inhibit --what=idle:sleep around a wait on the pid (tail --pid), where systemd-inhibit exists.
 */
const { spawn, spawnSync } = require("child_process");

// (ES_CONTINUOUS 0x80000000 | ES_SYSTEM_REQUIRED 0x1, written as an unsigned number: PowerShell reads 0x80000001 as a negative int)
const HOLD = [
  "$k = Add-Type -Name Awake -Namespace Factory -PassThru -MemberDefinition '[DllImport(''kernel32.dll'')] public static extern uint SetThreadExecutionState(uint flags);'",
  "[void]$k::SetThreadExecutionState([uint32]2147483649)",
];
const WINDOWS_SCRIPT = (pid) => [...HOLD, `Wait-Process -Id ${Number(pid)} -ErrorAction SilentlyContinue`].join("; ");

/** The command that holds this machine awake until process `pid` ends: [program, args], or null (none here). */
function awakeCommand(platform, pid, { inhibit = true } = {}) {
  if (!(Number.isInteger(pid) && pid > 0)) return null;
  if (platform === "darwin") return ["caffeinate", ["-i", "-w", String(pid)]];
  // (an encoded command: no quoting of the script reaches the command line)
  if (platform === "win32") return ["powershell.exe", ["-NoProfile", "-NonInteractive", "-EncodedCommand", Buffer.from(WINDOWS_SCRIPT(pid), "utf16le").toString("base64")]];
  if (platform === "linux" && inhibit) return ["systemd-inhibit", ["--what=idle:sleep", "--who=content-factory", "--why=a reel is being made", "--mode=block", "tail", `--pid=${pid}`, "-f", "/dev/null"]];
  return null;
}

/** Holds this machine awake for this process's lifetime (never fatal: it sleeps as set when this cannot). */
function keepAwake(pid = process.pid, platform = process.platform) {
  try {
    const inhibit = platform !== "linux" || spawnSync("systemd-inhibit", ["--version"], { stdio: "ignore", timeout: 5000 }).status === 0;
    const cmd = awakeCommand(platform, pid, { inhibit });
    if (!cmd) return false;
    const child = spawn(cmd[0], cmd[1], { stdio: "ignore", windowsHide: true, detached: platform !== "win32" });
    child.on("error", () => {});
    child.unref();
    return true;
  } catch {
    return false;
  }
}

module.exports = { awakeCommand, keepAwake, WINDOWS_SCRIPT, HOLD };
