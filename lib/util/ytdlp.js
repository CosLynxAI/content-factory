/**
 * yt-dlp, the one way the factory downloads a video or a sound from a video site: the library's reference films and
 * trending tracks (lib/recipes.js: a film with downloadFilms on, a track for a film that is no ad) and the web material's
 * clips (lib/grab.js, lib/webMaterial.js, for a film that is no ad). It runs as Python's module (on macOS its own program:
 * Homebrew's Python refuses a pip install, and Apple's own python3 is old), never through a shell and never with the
 * user's yt-dlp config, as a child the shutdown kills, in the factory's clean environment (util/proc.js runTree).
 */
const proc = require("./proc");

const BIN = process.platform === "darwin" ? ["yt-dlp", []] : [process.platform === "win32" ? "python" : "python3", ["-m", "yt_dlp"]];
const SAID = BIN.flat().join(" ");
/** The command that installs or updates it here. */
const INSTALL = { darwin: "brew install yt-dlp", win32: 'python -m pip install -U "yt-dlp[default]"' }[process.platform] || 'PIP_BREAK_SYSTEM_PACKAGES=1 python3 -m pip install --user -U "yt-dlp[default]"';
// The video site's player needs a JavaScript runtime for its full formats, and yt-dlp looks only for deno by itself:
// this Node is always here (and [default] brings the challenge solver it runs).
const JS = ["--js-runtimes", `node:${process.execPath}`];
// A site that asks this machine to sign in or to slow down ("Sign in to confirm you're not a bot", a 429).
const WALL = /confirm you.?re not a bot|sign in to confirm|login required|\b429\b|rate.?limit|too many requests/i;

const io = {
  /** yt-dlp with `args`: { status, out } (its output's tail). */
  run: (args, timeoutMs = 60000) => proc.runTree(BIN[0], [...BIN[1], "--ignore-config", ...JS, "--no-warnings", "--no-progress", ...args], { timeoutMs }),
};

let ready = null;
/** Whether yt-dlp runs here (asked once a process). */
async function runs() {
  if (ready === null) {
    const r = await io.run(["--version"], 20000).catch(() => ({ status: 1, out: "" }));
    ready = r.status === 0 && /\d/.test(r.out);
  }
  return ready;
}
/** (for the tests: ask again) */
const forget = () => { ready = null; };

module.exports = { io, runs, forget, SAID, INSTALL, WALL };
