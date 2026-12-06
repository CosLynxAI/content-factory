/**
 * The files the owner adds in the studio (POST /api/upload): to a New reel their own footage (videos and pictures), their
 * recordings of the product (a set in one folder: the product's captures) and example videos, and to the brand kit (POST /api/brand/upload) any file of the brand's own (lib/brandKit.js upload
 * says by its bytes what it is and refuses the rest; the file is removed once the kit has it). A trust boundary: each is written under state/uploads/<id>/ (an id of 32 hex characters this module
 * makes, never a path the page names), under a name of plain characters, at most MAX_BYTES for its kind, and kept only
 * when its first bytes say it is a video (MP4, MOV, WebM, MKV) or, for footage, a picture (PNG, JPEG): a file is never
 * run, opened by its name, or served back. A New reel names its files by id (pathOf). Footage a make used moves into
 * its job (keep) and stays until you delete the job; the rest go once the make has made its reel (lib/make.js), or
 * after KEEP_MS (sweep), whichever comes first.
 */
const fs = require("fs");
const path = require("path");
const crypto = require("crypto");
const config = require("../../config");
const { STATE_DIR } = require("../util/paths");
const { freeBytes, GB } = require("../util/disk");
const { removeTree } = require("../cleanup");
const { kindOf } = require("../inputs");

const DIR = path.join(STATE_DIR, "uploads");
const MAX_BYTES = { footage: 2 * 1024 ** 3, capture: 2 * 1024 ** 3, example: 500 * 1024 ** 2, brand: 200 * 1024 ** 2 };
const LABEL = { footage: "a clip", capture: "a recording", example: "an example", brand: "a brand file" };
const KEEP_MS = 24 * 3600 * 1000;
const ID = /^[a-f0-9]{32}$/;

/** A file name as plain characters (letters, digits, dot, dash, underscore), its extension kept, never a path. */
const safeName = (name) => (String(name || "").split(/[\\/]/).pop().replace(/[^\w.-]+/g, "_").replace(/^\.+/, "").slice(-80) || "file");

/** Reserves a sanitized upload name without ever truncating an existing file; collisions get a numbered suffix. */
function reserveFile(dir, name) {
  const safe = safeName(name), parsed = path.parse(safe);
  for (let n = 0; ; n++) {
    const fileName = n ? `${parsed.name}-${n}${parsed.ext}` : safe;
    const file = path.join(dir, fileName);
    try { return { file, fd: fs.openSync(file, "wx") }; }
    catch (e) { if (e.code !== "EEXIST") throw e; }
  }
}

/** The problem with an upload about to start (`kind`, `bytes` from its content-length, 0 when not said), or "". */
function refuse(kind, bytes) {
  if (!MAX_BYTES[kind]) return "kind is footage, capture, example or brand";
  if (bytes > MAX_BYTES[kind]) return `${LABEL[kind]} is ${MAX_BYTES[kind] / 1024 ** 2} MB at most`;
  const free = freeBytes(STATE_DIR);
  if (free !== null && free - bytes < config.machine.minFreeGB * GB) return `not enough free disk: the factory keeps ${config.machine.minFreeGB} GB free for its renders`;
  return "";
}

/**
 * Writes the request `stream` (an upload of `kind`, named `name`) into a new folder: { id, name, kind (video|picture),
 * bytes }, or throws a plain reason (the folder is removed). Stops reading past MAX_BYTES.
 */
async function save(stream, { kind, name, set = "" }) {
  const why = refuse(kind, 0);
  if (why) throw new Error(why);
  // (the New reel's recordings are one set in one folder, the product's captures: later files name the first one's id)
  const into = kind === "capture" && ID.test(String(set)) && fs.existsSync(path.join(DIR, set)) ? set : "";
  const id = into || crypto.randomBytes(16).toString("hex");
  const dir = path.join(DIR, id);
  if (into && fs.readdirSync(dir).length >= require("../inputs").MAX_FILES) throw new Error(`at most ${require("../inputs").MAX_FILES} recordings a reel`);
  fs.mkdirSync(dir, { recursive: true });
  let file = "", fd = null;
  try {
    ({ file, fd } = reserveFile(dir, name));
    let bytes = 0;
    const out = fs.createWriteStream(file, { fd });
    fd = null; // The stream now owns and closes the reserved descriptor.
    await new Promise((resolve, reject) => {
      stream.on("data", (c) => {
        bytes += c.length;
        if (bytes > MAX_BYTES[kind]) { stream.destroy(); out.destroy(); reject(new Error(refuse(kind, bytes))); }
      });
      stream.on("error", reject);
      out.on("error", reject);
      stream.pipe(out);
      out.on("finish", resolve);
    });
    if (kind === "brand") return { id, name: path.basename(file), kind, bytes };
    const head = Buffer.alloc(16);
    const rd = fs.openSync(file, "r");
    try { fs.readSync(rd, head, 0, 16, 0); } finally { fs.closeSync(rd); }
    const is = kindOf(head);
    if (!is || (kind === "example" && is !== "video")) throw new Error(kind === "example" ? "an example is a video (MP4, MOV, WebM, MKV)" : `${kind === "capture" ? "a recording" : "footage"} is a video (MP4, MOV, WebM, MKV) or a picture (PNG, JPEG)`);
    return { id, name: path.basename(file), kind: is, bytes };
  } catch (e) {
    if (fd !== null) try { fs.closeSync(fd); } catch { /* preserve the upload error */ }
    if (into) { if (file) fs.rmSync(file, { force: true }); } else removeTree(dir);
    throw e;
  }
}

/** The folder of upload `id` is removed (a brand file once the kit has it). */
const drop = (id) => { if (ID.test(String(id || ""))) removeTree(path.join(DIR, id)); };

/** The file upload `id` holds, or null (an id this module did not make, or one gone). */
function pathOf(id) {
  if (!ID.test(String(id || ""))) return null;
  const dir = path.join(DIR, id);
  const f = fs.existsSync(dir) ? fs.readdirSync(dir).find((n) => fs.statSync(path.join(dir, n)).isFile()) : null;
  return f ? path.join(dir, f) : null;
}

/** The folder of recordings upload set `id` holds (the product's captures), or null (an id this module did not make, or one gone or empty). */
function folderOf(id) {
  if (!ID.test(String(id || ""))) return null;
  const dir = path.join(DIR, id);
  return fs.existsSync(dir) && fs.readdirSync(dir).length ? dir : null;
}

/** Whether `dir` is a set of recordings (a folder of the uploads: a make removes it once its reel is made). */
const isSet = (dir) => path.dirname(path.resolve(dir)) === DIR && ID.test(path.basename(path.resolve(dir)));

/** Whether `file` is one of the uploads (a make removes those it used once its reel is made). */
const isUpload = (file) => path.dirname(path.dirname(path.resolve(file))) === DIR && ID.test(path.basename(path.dirname(path.resolve(file))));

/**
 * The footage upload `file` (never an example) moved into job folder `dir`/footage/, where it stays until you delete the
 * job (a held reel is revised with it); its upload folder goes. The path it has now, or null for a file that is no upload.
 */
function keep(file, dir) {
  if (!isUpload(file)) return null;
  const id = path.basename(path.dirname(path.resolve(file)));
  const to = path.join(dir, "footage", fs.existsSync(path.join(dir, "footage", path.basename(file))) ? `${id.slice(0, 8)}-${path.basename(file)}` : path.basename(file));
  fs.mkdirSync(path.dirname(to), { recursive: true });
  try { fs.renameSync(file, to); } catch { fs.copyFileSync(file, to); }
  removeTree(path.dirname(file));
  return to;
}

/** Removes the uploads (or what else `dir` holds: the New reels' request files) older than KEEP_MS, but `keep`; returns how many went. */
function sweep(now = Date.now(), dir = DIR, keep = "") {
  let n = 0;
  for (const name of fs.existsSync(dir) ? fs.readdirSync(dir) : []) {
    const f = path.join(dir, name);
    try { if (f !== keep && now - fs.statSync(f).mtimeMs > KEEP_MS) { removeTree(f); n++; } } catch { /* the next sweep */ }
  }
  return n;
}

/** Pins upload files and folders (a queued or running make's footage, examples and captures) against the sweep:
 * their modification time is set to now, so the day starts over. Never throws. */
function pin(paths) {
  const now = new Date();
  for (const p of [].concat(paths || []).filter(Boolean)) {
    try { if (fs.existsSync(p)) fs.utimesSync(p, now, now); } catch { /* gone already: the intake says so */ }
    // (the sweep reads the upload's folder, not its file: a pinned footage or example file keeps its folder too)
    try { if (isUpload(p)) fs.utimesSync(path.dirname(path.resolve(p)), now, now); } catch { /* gone already */ }
  }
}

module.exports = { save, pathOf, folderOf, isSet, drop, isUpload, keep, sweep, pin, refuse, safeName, DIR, MAX_BYTES, KEEP_MS };
