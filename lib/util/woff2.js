/**
 * A WOFF2 font file (what a brand's site serves) as the TrueType or OpenType file inside it: the engine's outline code
 * (opentype.js), the factory's font reader (util/sfnt.js) and ffmpeg read sfnt, never WOFF2 (opentype.js asks for an
 * external decompressor). Written from the W3C spec: the table directory, one Brotli stream (node's zlib), the
 * transformed glyf and loca (triplet coordinates, bounding boxes, instructions) rebuilt into plain tables, and the
 * transformed hmtx (left side bearings left out) rebuilt. Every other table passes through. A font collection, or a
 * file that is not WOFF2, throws.
 *
 *   toSfnt(buffer)  the font as a Buffer (tables in tag order, 4-byte aligned, checksums and head's adjustment set); WOFF
 *                   (version 1: zlib per table) is read too
 *   isWoff2(buffer) whether the bytes start as WOFF2
 */
const zlib = require("zlib");

// The directory's tag numbers 0-62 (spec 5.1); 63 names its tag in four bytes.
const KNOWN = ["cmap", "head", "hhea", "hmtx", "maxp", "name", "OS/2", "post", "cvt ", "fpgm", "glyf", "loca", "prep", "CFF ", "VORG", "EBDT", "EBLC", "gasp", "hdmx", "kern", "LTSH", "PCLT", "VDMX", "vhea", "vmtx", "BASE", "GDEF", "GPOS", "GSUB", "EBSC", "JSTF", "MATH", "CBDT", "CBLC", "COLR", "CPAL", "SVG ", "sbix", "acnt", "avar", "bdat", "bloc", "bsln", "cvar", "fdsc", "feat", "fmtx", "fvar", "gvar", "hsty", "just", "lcar", "mort", "morx", "opbd", "prop", "trak", "Zapf", "Silf", "Glat", "Gloc", "Feat", "Sill"];
const MAX_SFNT = 64 * 1024 * 1024;

const isWoff2 = (buf) => Buffer.isBuffer(buf) && buf.length > 48 && buf.toString("latin1", 0, 4) === "wOF2";

/** A reader over `buf`: the spec's UInt8, UInt16, Int16, UInt32, UIntBase128 and 255UInt16, bytes and a position. */
function reader(buf) {
  const need = (n) => { if (r.at + n > buf.length) throw new Error("WOFF2: a stream ends early"); };
  const r = {
    src: buf,
    at: 0,
    u8: () => { need(1); return buf[r.at++]; },
    u16: () => { need(2); const v = buf.readUInt16BE(r.at); r.at += 2; return v; },
    i16: () => { need(2); const v = buf.readInt16BE(r.at); r.at += 2; return v; },
    u32: () => { need(4); const v = buf.readUInt32BE(r.at); r.at += 4; return v; },
    bytes: (n) => { need(n); const v = buf.subarray(r.at, r.at + n); r.at += n; return v; },
    base128: () => {
      let v = 0;
      for (let i = 0; i < 5; i++) {
        const b = r.u8();
        if (i === 0 && b === 0x80) throw new Error("WOFF2: a UIntBase128 with a leading zero");
        v = v * 128 + (b & 0x7f);
        if (!(b & 0x80)) return v;
      }
      throw new Error("WOFF2: a UIntBase128 over five bytes");
    },
    u255: () => {
      const c = r.u8();
      return c === 253 ? r.u16() : c === 255 ? r.u8() + 253 : c === 254 ? r.u8() + 506 : c;
    },
  };
  return r;
}

/** The sum of `buf`'s big-endian 32-bit words (zero padded): the sfnt table checksum. */
function checksum(buf) {
  let sum = 0;
  const n = buf.length & ~3;
  for (let i = 0; i < n; i += 4) sum = (sum + buf.readUInt32BE(i)) >>> 0;
  if (buf.length > n) { const tail = Buffer.alloc(4); buf.copy(tail, 0, n); sum = (sum + tail.readUInt32BE(0)) >>> 0; }
  return sum;
}

/** A coordinate's value with the sign the triplet flag's bit gives it (set: positive). */
const signed = (bit, v) => (bit & 1 ? v : -v);

/** One point's x and y offsets, from its triplet flag (0-127) and the glyph stream (spec 5.2). */
function triplet(flag, g) {
  if (flag < 10) return [0, signed(flag, ((flag & 14) << 7) + g.u8())];
  if (flag < 20) return [signed(flag, (((flag - 10) & 14) << 7) + g.u8()), 0];
  if (flag < 84) {
    const b0 = flag - 20, b1 = g.u8();
    return [signed(flag, 1 + (b0 & 0x30) + (b1 >> 4)), signed(flag >> 1, 1 + ((b0 & 0x0c) << 2) + (b1 & 0x0f))];
  }
  if (flag < 120) {
    const b0 = flag - 84, b1 = g.u8(), b2 = g.u8();
    return [signed(flag, 1 + (Math.floor(b0 / 12) << 8) + b1), signed(flag >> 1, 1 + (((b0 % 12) >> 2) << 8) + b2)];
  }
  if (flag < 124) {
    const b1 = g.u8(), b2 = g.u8(), b3 = g.u8();
    return [signed(flag, (b1 << 4) + (b2 >> 4)), signed(flag >> 1, ((b2 & 0x0f) << 8) + b3)];
  }
  const b1 = g.u8(), b2 = g.u8(), b3 = g.u8(), b4 = g.u8();
  return [signed(flag, (b1 << 8) + b2), signed(flag >> 1, (b3 << 8) + b4)];
}

/** A simple glyph as the glyf table stores it: header, contour ends, instructions, then the flag and coordinate arrays. */
function simpleGlyph({ ends, pts, box, instr, overlap }) {
  const flags = [], xs = [], ys = [];
  let px = 0, py = 0;
  pts.forEach((p, i) => {
    let f = p.on ? 1 : 0;
    const dx = p.x - px, dy = p.y - py;
    if (i === 0 && overlap) f |= 0x40;
    if (dx === 0) f |= 0x10;
    else if (Math.abs(dx) < 256) { f |= 0x02 | (dx > 0 ? 0x10 : 0); xs.push(Buffer.from([Math.abs(dx)])); }
    else { const b = Buffer.alloc(2); b.writeInt16BE(dx); xs.push(b); }
    if (dy === 0) f |= 0x20;
    else if (Math.abs(dy) < 256) { f |= 0x04 | (dy > 0 ? 0x20 : 0); ys.push(Buffer.from([Math.abs(dy)])); }
    else { const b = Buffer.alloc(2); b.writeInt16BE(dy); ys.push(b); }
    flags.push(f);
    px = p.x; py = p.y;
  });
  const head = Buffer.alloc(12 + 2 * ends.length);
  head.writeInt16BE(ends.length, 0);
  box.forEach((v, i) => head.writeInt16BE(v, 2 + 2 * i));
  ends.forEach((e, i) => head.writeUInt16BE(e, 10 + 2 * i));
  head.writeUInt16BE(instr.length, 10 + 2 * ends.length);
  return Buffer.concat([head, instr, Buffer.from(flags), ...xs, ...ys]);
}

/** Reads one composite glyph's component records off `c`: { bytes (as stored), instructions (whether it has any) }. */
function components(c) {
  const from = c.at;
  let flags;
  do {
    flags = c.u16();
    c.u16();
    c.bytes(flags & 0x0001 ? 4 : 2);
    if (flags & 0x0008) c.bytes(2);
    else if (flags & 0x0040) c.bytes(4);
    else if (flags & 0x0080) c.bytes(8);
  } while (flags & 0x0020);
  return { bytes: c.src.subarray(from, c.at), instructions: Boolean(flags & 0x0100) };
}

/** The glyf and loca tables rebuilt from the transformed glyf table (spec 5.1): { glyf, loca, format, xMins }. */
function untransformGlyf(buf) {
  const h = reader(buf);
  h.u16();
  const option = h.u16(), numGlyphs = h.u16(), format = h.u16();
  const sizes = Array.from({ length: 7 }, () => h.u32());
  let at = h.at;
  const take = (n) => { const r = reader(buf.subarray(at, at + n)); at += n; return r; };
  const [nContours, nPoints, flagStream, glyphs, composites, bboxes, instructions] = sizes.map(take);
  const overlaps = option & 1 ? buf.subarray(at, at + Math.ceil(numGlyphs / 8)) : null;
  const bitmap = bboxes.bytes(4 * Math.ceil(numGlyphs / 32));
  const out = [], offsets = [0], xMins = [];
  let size = 0;
  for (let i = 0; i < numGlyphs; i++) {
    const n = nContours.i16();
    const hasBox = Boolean(bitmap[i >> 3] & (0x80 >> (i & 7)));
    let glyph = Buffer.alloc(0), xMin = 0;
    if (n > 0) {
      const ends = [];
      let total = 0;
      for (let c = 0; c < n; c++) { total += nPoints.u255(); ends.push(total - 1); }
      const pts = [];
      let x = 0, y = 0;
      for (const f of flagStream.bytes(total)) {
        const [dx, dy] = triplet(f & 0x7f, glyphs);
        x += dx; y += dy;
        pts.push({ x, y, on: !(f >> 7) });
      }
      const instr = instructions.bytes(glyphs.u255());
      const box = hasBox ? [bboxes.i16(), bboxes.i16(), bboxes.i16(), bboxes.i16()]
        : [Math.min(...pts.map((p) => p.x)), Math.min(...pts.map((p) => p.y)), Math.max(...pts.map((p) => p.x)), Math.max(...pts.map((p) => p.y))];
      glyph = simpleGlyph({ ends, pts, box, instr, overlap: Boolean(overlaps && overlaps[i >> 3] & (0x80 >> (i & 7))) });
      xMin = box[0];
    } else if (n < 0) {
      if (!hasBox) throw new Error("WOFF2: a composite glyph with no bounding box");
      const box = [bboxes.i16(), bboxes.i16(), bboxes.i16(), bboxes.i16()];
      const { bytes, instructions: has } = components(composites);
      const head = Buffer.alloc(10);
      head.writeInt16BE(-1, 0);
      box.forEach((v, k) => head.writeInt16BE(v, 2 + 2 * k));
      const parts = [head, bytes];
      if (has) { const instr = instructions.bytes(glyphs.u255()); const len = Buffer.alloc(2); len.writeUInt16BE(instr.length); parts.push(len, instr); }
      glyph = Buffer.concat(parts);
      xMin = box[0];
    }
    const pad = (4 - (glyph.length & 3)) & 3;
    out.push(glyph, Buffer.alloc(pad));
    size += glyph.length + pad;
    offsets.push(size);
    xMins.push(xMin);
  }
  const loca = Buffer.alloc((format ? 4 : 2) * offsets.length);
  offsets.forEach((o, i) => (format ? loca.writeUInt32BE(o, 4 * i) : loca.writeUInt16BE(o / 2, 2 * i)));
  return { glyf: Buffer.concat(out), loca, format, xMins };
}

/** The hmtx table rebuilt from its transform (spec 5.4): the left side bearings left out are each glyph's xMin. */
function untransformHmtx(buf, { numGlyphs, numHMetrics, xMins }) {
  const r = reader(buf);
  const flags = r.u8();
  const advances = Array.from({ length: numHMetrics }, () => r.u16());
  const lsb = [];
  for (let i = 0; i < numHMetrics; i++) lsb.push(flags & 1 ? xMins[i] : r.i16());
  for (let i = numHMetrics; i < numGlyphs; i++) lsb.push(flags & 2 ? xMins[i] : r.i16());
  const out = Buffer.alloc(4 * numHMetrics + 2 * (numGlyphs - numHMetrics));
  for (let i = 0; i < numHMetrics; i++) { out.writeUInt16BE(advances[i], 4 * i); out.writeInt16BE(lsb[i], 4 * i + 2); }
  for (let i = numHMetrics; i < numGlyphs; i++) out.writeInt16BE(lsb[i], 4 * numHMetrics + 2 * (i - numHMetrics));
  return out;
}

/** The font inside WOFF2 (or WOFF) bytes `buf`, as sfnt bytes. */
function toSfnt(buf) {
  if (buf.length > 44 && buf.toString("latin1", 0, 4) === "wOFF") return fromWoff(buf);
  if (!isWoff2(buf)) throw new Error("not a WOFF or WOFF2 file");
  const h = reader(buf);
  h.at = 4;
  const flavor = h.u32();
  h.u32();
  const count = h.u16();
  h.u16();
  const total = h.u32(), packed = h.u32();
  h.at = 48;
  if (flavor === 0x74746366) throw new Error("WOFF2: a font collection is not one face: send a single font file");
  if (total > MAX_SFNT) throw new Error("WOFF2: the font would be over 64 MB");
  const tables = [];
  for (let i = 0; i < count; i++) {
    const flags = h.u8();
    const idx = flags & 0x3f, version = flags >> 6;
    const tag = idx === 63 ? h.bytes(4).toString("latin1") : KNOWN[idx];
    const orig = h.base128();
    // (glyf and loca are transformed at version 0, every other table at a version above 0)
    const transformed = tag === "glyf" || tag === "loca" ? version === 0 : version !== 0;
    tables.push({ tag, orig, length: transformed ? h.base128() : orig, transformed });
  }
  const stream = zlib.brotliDecompressSync(buf.subarray(h.at, h.at + packed), { maxOutputLength: MAX_SFNT });
  let at = 0;
  for (const t of tables) { t.data = stream.subarray(at, at + t.length); at += t.length; }
  const by = Object.fromEntries(tables.map((t) => [t.tag, t]));
  // (head is changed below: a copy, so the decompressed stream is left as it was)
  if (by.head) by.head.data = Buffer.from(by.head.data);
  let xMins = null;
  if (by.glyf?.transformed) {
    const g = untransformGlyf(by.glyf.data);
    by.glyf.data = g.glyf;
    by.loca.data = g.loca;
    xMins = g.xMins;
    if (by.head) by.head.data.writeInt16BE(g.format, 50);
  }
  if (by.hmtx?.transformed) {
    if (!xMins || !by.hhea || !by.maxp) throw new Error("WOFF2: a transformed hmtx with no glyf, hhea and maxp to read it by");
    by.hmtx.data = untransformHmtx(by.hmtx.data, { numGlyphs: by.maxp.data.readUInt16BE(4), numHMetrics: by.hhea.data.readUInt16BE(34), xMins });
  }
  return assemble(flavor, tables);
}

/** The sfnt a table list makes: tables in tag order, each 4-byte aligned, the checksums and head's whole-file adjustment set. */
function assemble(flavor, tables) {
  const head = tables.find((t) => t.tag === "head");
  if (head) { head.data = Buffer.from(head.data); head.data.writeUInt32BE(0, 8); }
  const sorted = [...tables].sort((a, b) => (a.tag < b.tag ? -1 : 1));
  const n = sorted.length, pow = 2 ** Math.floor(Math.log2(n));
  const dir = Buffer.alloc(12 + 16 * n);
  dir.writeUInt32BE(flavor, 0);
  dir.writeUInt16BE(n, 4);
  dir.writeUInt16BE(pow * 16, 6);
  dir.writeUInt16BE(Math.log2(pow), 8);
  dir.writeUInt16BE(n * 16 - pow * 16, 10);
  const body = [];
  let offset = dir.length;
  sorted.forEach((t, i) => {
    const e = 12 + 16 * i;
    dir.write(t.tag, e, "latin1");
    dir.writeUInt32BE(checksum(t.data), e + 4);
    dir.writeUInt32BE(offset, e + 8);
    dir.writeUInt32BE(t.data.length, e + 12);
    const pad = (4 - (t.data.length & 3)) & 3;
    body.push(t.data, Buffer.alloc(pad));
    offset += t.data.length + pad;
  });
  const font = Buffer.concat([dir, ...body]);
  if (head) {
    // (the whole file's checksum is made with head's adjustment zero; the adjustment brings it to 0xB1B0AFBA)
    const i = sorted.indexOf(head);
    font.writeUInt32BE((0xb1b0afba - checksum(font)) >>> 0, font.readUInt32BE(12 + 16 * i + 8) + 8);
  }
  return font;
}

/** The font inside WOFF (version 1) bytes `buf`: each table is stored as it is, or deflated when that is smaller. */
function fromWoff(buf) {
  const h = reader(buf);
  h.at = 4;
  const flavor = h.u32();
  h.u32();
  const count = h.u16();
  h.at = 44;
  const tables = [];
  for (let i = 0; i < count; i++) {
    const tag = h.bytes(4).toString("latin1"), offset = h.u32(), comp = h.u32(), orig = h.u32();
    h.u32();
    if (offset + comp > buf.length || orig > MAX_SFNT) throw new Error("WOFF: a table runs past the file");
    tables.push({ tag, data: comp < orig ? zlib.inflateSync(buf.subarray(offset, offset + comp), { maxOutputLength: MAX_SFNT }) : buf.subarray(offset, offset + orig) });
  }
  return assemble(flavor, tables);
}

module.exports = { toSfnt, isWoff2, checksum };
