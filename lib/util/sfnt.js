/**
 * What a TrueType/OpenType font file says about itself, read from its own tables: the family name the
 * browser matches it by (name ID 1, Windows Unicode), the code points it has glyphs for (its Unicode cmap, format 4
 * or 12), its vertical metrics (OS/2, hhea) and the licence it states (name IDs 13, 14).
 */
const fs = require("fs");

/** {family, weight (OS/2 usWeightClass, 400 without it), licence, metrics, has(codePoint)} of font file `file` (licence: the text and address its name table states, "" for none); throws on a file that is not a font. */
function fontInfo(file) {
  const b = fs.readFileSync(file);
  const tables = {};
  for (let i = 0, n = b.readUInt16BE(4); i < n; i++) tables[b.toString("latin1", 12 + 16 * i, 16 + 16 * i)] = b.readUInt32BE(20 + 16 * i);
  if (tables.cmap === undefined || tables.name === undefined) throw new Error(`${file}: no cmap or name table`);
  // a name record's text: Windows Unicode (UTF-16BE) first, else Mac Roman (Latin-1 reads its ASCII)
  const nt = tables.name, strings = nt + b.readUInt16BE(nt + 4);
  const nameOf = (id) => {
    let mac = "";
    for (let i = 0, n = b.readUInt16BE(nt + 2); i < n; i++) {
      const r = nt + 6 + 12 * i;
      if (b.readUInt16BE(r + 6) !== id) continue;
      const raw = Buffer.from(b.subarray(strings + b.readUInt16BE(r + 10), strings + b.readUInt16BE(r + 10) + b.readUInt16BE(r + 8)));
      if (b.readUInt16BE(r) === 3) return raw.swap16().toString("utf16le");
      if (!mac && b.readUInt16BE(r) === 1) mac = raw.toString("latin1");
    }
    return mac;
  };
  // the family: name ID 1; the licence the file states: ID 13 (its text) and 14 (its address)
  const family = nameOf(1);
  const licence = [nameOf(13), nameOf(14)].filter(Boolean).join(" ").replace(/\s+/g, " ").trim();
  // the cmap: the full-repertoire subtable (3,10 format 12) when there is one, else the BMP one (3,1 or 0,x format 4)
  const ct = tables.cmap, subs = [];
  for (let i = 0, n = b.readUInt16BE(ct + 2); i < n; i++) {
    const r = ct + 4 + 8 * i, at = ct + b.readUInt32BE(r + 4);
    subs.push({ platform: b.readUInt16BE(r), encoding: b.readUInt16BE(r + 2), format: b.readUInt16BE(at), at });
  }
  const sub = subs.find((s) => s.format === 12 && (s.platform === 3 || s.platform === 0))
    || subs.find((s) => s.format === 4 && ((s.platform === 3 && s.encoding === 1) || s.platform === 0));
  const ranges = [];
  if (sub?.format === 12) {
    for (let i = 0, n = b.readUInt32BE(sub.at + 12); i < n; i++) {
      const g = sub.at + 16 + 12 * i;
      if (b.readUInt32BE(g + 8) || b.readUInt32BE(g) !== b.readUInt32BE(g + 4)) ranges.push([b.readUInt32BE(g), b.readUInt32BE(g + 4)]);
    }
  } else if (sub?.format === 4) {
    const seg = b.readUInt16BE(sub.at + 6) / 2, ends = sub.at + 14, starts = ends + 2 * seg + 2, deltas = starts + 2 * seg, offs = deltas + 2 * seg;
    for (let i = 0; i < seg; i++) {
      const lo = b.readUInt16BE(starts + 2 * i), hi = b.readUInt16BE(ends + 2 * i), off = b.readUInt16BE(offs + 2 * i), delta = b.readUInt16BE(deltas + 2 * i);
      if (lo === 0xffff) continue;
      // (a segment through glyphIdArray may map some of its codes to glyph 0: each is looked up)
      if (!off) { if ((lo + delta) & 0xffff || lo !== hi) ranges.push([lo, hi]); continue; }
      for (let c = lo; c <= hi; c++) {
        const g = b.readUInt16BE(offs + 2 * i + off + 2 * (c - lo));
        if (g && (g + delta) & 0xffff) ranges.push([c, c]);
      }
    }
  }
  // the vertical metrics, in em: OS/2's typo ascender and descender, cap and x height (version 2 on), else hhea's
  const upm = tables.head === undefined ? 1000 : b.readUInt16BE(tables.head + 18), os2 = tables['OS/2'], hh = tables.hhea;
  const em = (v) => Number((v / upm).toFixed(3));
  const asc = os2 !== undefined ? b.readInt16BE(os2 + 68) : hh !== undefined ? b.readInt16BE(hh + 4) : 0.8 * upm;
  const desc = os2 !== undefined ? b.readInt16BE(os2 + 70) : hh !== undefined ? b.readInt16BE(hh + 6) : -0.2 * upm;
  const v2 = os2 !== undefined && b.readUInt16BE(os2) >= 2;
  const metrics = { asc: em(asc), desc: em(-desc), cap: em(v2 ? b.readInt16BE(os2 + 88) : 0.7 * upm), x: em(v2 ? b.readInt16BE(os2 + 86) : 0.5 * upm) };
  return { family, weight: os2 === undefined ? 400 : b.readUInt16BE(os2 + 4), licence, metrics, has: (cp) => ranges.some(([lo, hi]) => cp >= lo && cp <= hi) };
}

module.exports = { fontInfo };
