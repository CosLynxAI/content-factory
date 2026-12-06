/**
 * A small ZIP writer and reader (deflate, no zip64) for a film's project export and a review pack: no dependency, and
 * a name never leaves its folder (an entry with a dot segment or an absolute path is refused on read).
 */
const fs = require("fs");
const path = require("path");
const zlib = require("zlib");

// A file this big is refused: the writer holds one file at a time and the format here has no zip64.
const MAX_ENTRY = 1024 ** 3;

const dosTime = (d) => ({ time: (d.getHours() << 11) | (d.getMinutes() << 5) | (d.getSeconds() >> 1), date: ((d.getFullYear() - 1980) << 9) | ((d.getMonth() + 1) << 5) | d.getDate() });

/** The entry name as a zip holds it: forward slashes, no leading slash, no dot segment. */
function safeName(name) {
  const n = String(name).replace(/\\/g, "/").replace(/^\/+/, "");
  if (!n || n.split("/").some((p) => p === ".." || p === "." || p === "") || /^[A-Za-z]:/.test(n) || n.includes("\0")) throw new Error(`not a safe zip name: ${name}`);
  return n;
}

/**
 * Writes `entries` ([{ name, file } | { name, data }]) to `file` (whole or not at all: written aside, then renamed).
 * Returns { bytes, names }.
 */
function write(file, entries) {
  const tmp = `${file}.${process.pid}.tmp`;
  const fd = fs.openSync(tmp, "w");
  const central = [];
  let offset = 0;
  const put = (buf) => { fs.writeSync(fd, buf); offset += buf.length; };
  try {
    const stamp = dosTime(new Date());
    for (const e of entries) {
      const name = Buffer.from(safeName(e.name), "utf8");
      const raw = e.data !== undefined ? Buffer.from(e.data) : fs.readFileSync(e.file);
      if (raw.length > MAX_ENTRY) throw new Error(`${e.name} is over ${MAX_ENTRY / 1024 ** 3} GB`);
      const packed = zlib.deflateRawSync(raw, { level: 6 });
      const stored = packed.length >= raw.length;
      const body = stored ? raw : packed, method = stored ? 0 : 8, crc = zlib.crc32(raw);
      const head = Buffer.alloc(30);
      head.writeUInt32LE(0x04034b50, 0);
      head.writeUInt16LE(20, 4);
      head.writeUInt16LE(0x0800, 6); // (names are UTF-8)
      head.writeUInt16LE(method, 8);
      head.writeUInt16LE(stamp.time, 10);
      head.writeUInt16LE(stamp.date, 12);
      head.writeUInt32LE(crc, 14);
      head.writeUInt32LE(body.length, 18);
      head.writeUInt32LE(raw.length, 22);
      head.writeUInt16LE(name.length, 26);
      central.push({ name, method, crc, csize: body.length, size: raw.length, at: offset, stamp });
      put(head);
      put(name);
      put(body);
    }
    const start = offset;
    for (const c of central) {
      const h = Buffer.alloc(46);
      h.writeUInt32LE(0x02014b50, 0);
      h.writeUInt16LE(20, 4);
      h.writeUInt16LE(20, 6);
      h.writeUInt16LE(0x0800, 8);
      h.writeUInt16LE(c.method, 10);
      h.writeUInt16LE(c.stamp.time, 12);
      h.writeUInt16LE(c.stamp.date, 14);
      h.writeUInt32LE(c.crc, 16);
      h.writeUInt32LE(c.csize, 20);
      h.writeUInt32LE(c.size, 24);
      h.writeUInt16LE(c.name.length, 28);
      h.writeUInt32LE(c.at, 42);
      put(h);
      put(c.name);
    }
    const end = Buffer.alloc(22);
    end.writeUInt32LE(0x06054b50, 0);
    end.writeUInt16LE(central.length, 8);
    end.writeUInt16LE(central.length, 10);
    end.writeUInt32LE(offset - start, 12);
    end.writeUInt32LE(start, 16);
    put(end);
    fs.closeSync(fd);
    fs.renameSync(tmp, file);
    return { bytes: offset, names: central.map((c) => c.name.toString("utf8")) };
  } catch (e) {
    try { fs.closeSync(fd); } catch { /* closed */ }
    fs.rmSync(tmp, { force: true });
    throw e;
  }
}

/** The entries of zip `file`: [{ name, method, csize, size, at }] (from its central directory). */
function list(file) {
  const buf = fs.readFileSync(file);
  const eocd = buf.lastIndexOf(Buffer.from([0x50, 0x4b, 0x05, 0x06]));
  if (eocd < 0) throw new Error("not a zip file");
  const count = buf.readUInt16LE(eocd + 10);
  let p = buf.readUInt32LE(eocd + 16);
  const out = [];
  for (let i = 0; i < count; i++) {
    if (buf.readUInt32LE(p) !== 0x02014b50) throw new Error("the zip's directory is damaged");
    const n = buf.readUInt16LE(p + 28), x = buf.readUInt16LE(p + 30), c = buf.readUInt16LE(p + 32);
    out.push({ name: buf.toString("utf8", p + 46, p + 46 + n), method: buf.readUInt16LE(p + 10), crc: buf.readUInt32LE(p + 16), csize: buf.readUInt32LE(p + 20), size: buf.readUInt32LE(p + 24), at: buf.readUInt32LE(p + 42) });
    p += 46 + n + x + c;
  }
  return { entries: out, buf };
}

/**
 * Extracts zip `file` into `dir`: every entry (or those `keep(name)` accepts) as a file, with the folder `strip` taken off
 * its name, none over an existing one when `over` is false. Returns the names written. A damaged entry (its CRC) throws.
 */
function read(file, dir, { keep = () => true, over = true, strip = "" } = {}) {
  const { entries, buf } = list(file);
  const done = [];
  for (const e of entries) {
    if (e.name.endsWith("/") || !keep(e.name)) continue;
    const dest = path.join(dir, ...safeName(strip && e.name.startsWith(strip) ? e.name.slice(strip.length) : e.name).split("/"));
    if (!over && fs.existsSync(dest)) continue;
    const n = buf.readUInt16LE(e.at + 26), x = buf.readUInt16LE(e.at + 28);
    const body = buf.subarray(e.at + 30 + n + x, e.at + 30 + n + x + e.csize);
    const raw = e.method === 8 ? zlib.inflateRawSync(body) : body;
    if (raw.length !== e.size || zlib.crc32(raw) !== e.crc) throw new Error(`${e.name} is damaged in the zip`);
    fs.mkdirSync(path.dirname(dest), { recursive: true });
    fs.writeFileSync(dest, raw);
    done.push(e.name);
  }
  return done;
}

module.exports = { write, read, list, safeName };
