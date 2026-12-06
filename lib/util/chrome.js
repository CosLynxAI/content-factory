// Google Chrome on this machine: the film engine's renderer drives it headless and page captures run in it headless
// (captureBrowser.js). Every logged-in browser step is Claude in Chrome's, on the owner's own Chrome.
const fs = require("fs");
const path = require("path");

/**
 * Google Chrome where its installer puts it, or null: the places playwright's "chrome" channel (the film engine's
 * renderer) looks, so a Chrome found here is one the renderer can start.
 */
function googleChrome({ platform = process.platform, env = process.env, exists = fs.existsSync } = {}) {
  const candidates = platform === "win32"
    ? [env.PROGRAMFILES || "C:/Program Files", env["PROGRAMFILES(X86)"] || "C:/Program Files (x86)", env.LOCALAPPDATA].filter(Boolean).map((d) => path.win32.join(d, "Google", "Chrome", "Application", "chrome.exe"))
    : platform === "darwin" ? ["/Applications/Google Chrome.app/Contents/MacOS/Google Chrome"] : ["/opt/google/chrome/chrome", "/usr/bin/google-chrome", "/usr/bin/google-chrome-stable"];
  return candidates.find((c) => exists(c)) || null;
}

/** The Chrome program: config.machine.chromeBin, else Google Chrome where it installs, else the one on PATH. */
const chromeProgram = () => String(require("../../config").machine.chromeBin || "").trim().replace(/^"(.*)"$/, "$1") || googleChrome() || "google-chrome";

module.exports = { googleChrome, chromeProgram };
