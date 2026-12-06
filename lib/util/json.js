// JSON state files (the ledger, the lock, the inbox, the music catalog, the voice cache): written so a
// reader never sees half a file, by one writer at a time.
const fs = require("fs");
const path = require("path");

const sleepSync = (ms) => Atomics.wait(new Int32Array(new SharedArrayBuffer(4)), 0, 0, ms);

/** Retries the brief EBUSY/EPERM locks antivirus and indexers put on a just-written file (Windows). */
function retryBusy(fn) {
  for (let attempt = 1; ; attempt++) {
    try {
      return fn();
    } catch (e) {
      if (!["EBUSY", "EPERM", "EACCES"].includes(e.code) || attempt >= 6) throw e;
      sleepSync(150 * attempt);
    }
  }
}

let seq = 0;
/**
 * Writes JSON to a temp file and renames it into place. The temp name is unique per writer and per
 * call, so two processes never rename each other's file. `space` indents; `newline` ends the file with one; `mode`
 * is the new file's permissions (0o600 for one that holds a secret: macOS and Linux; Windows ignores it).
 */
function writeJsonAtomic(file, value, { space = 2, newline = false, mode = 0o666 } = {}) {
  fs.mkdirSync(path.dirname(file), { recursive: true });
  const tmp = `${file}.${process.pid}.${Date.now()}.${++seq}.tmp`;
  try {
    // On disk before the rename: after a power cut the file is the old one or the new one, never empty.
    const fd = fs.openSync(tmp, "w", mode);
    try {
      fs.writeFileSync(fd, `${JSON.stringify(value, null, space)}${newline ? "\n" : ""}`);
      fs.fsyncSync(fd);
    } finally {
      fs.closeSync(fd);
    }
    retryBusy(() => fs.renameSync(tmp, file));
  } finally {
    fs.rmSync(tmp, { force: true });
  }
}

/** Pulls the first JSON object out of an agent's answer (tolerates ```json fences and prose around it). */
function parseJson(text) {
  const t = String(text || "").replace(/```(?:json)?/gi, "");
  const start = t.indexOf("{");
  if (start < 0) throw new Error("The answer had no JSON object.");
  let depth = 0, inStr = false, esc = false;
  for (let i = start; i < t.length; i++) {
    const c = t[i];
    if (inStr) {
      if (esc) esc = false;
      else if (c === "\\") esc = true;
      else if (c === '"') inStr = false;
    } else if (c === '"') inStr = true;
    else if (c === "{") depth++;
    else if (c === "}" && --depth === 0) return JSON.parse(t.slice(start, i + 1));
  }
  throw new Error("The answer had an unterminated JSON object.");
}

module.exports = { writeJsonAtomic, retryBusy, sleepSync, parseJson };
