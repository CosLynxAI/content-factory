// Short stable hashes: seeds, stable picks, folder names and cache keys.
const crypto = require("crypto");
const fs = require("fs");

/** 32-bit FNV-1a over the first UTF-16 unit of each of a string's characters: the same text always gives the same number. */
function fnv1a(s) {
  let h = 2166136261;
  for (const c of String(s)) h = Math.imul(h ^ c.charCodeAt(0), 16777619);
  return h >>> 0;
}

/** The first `length` hex digits of the text's SHA-1. */
const shortHash = (text, length) => crypto.createHash("sha1").update(text).digest("hex").slice(0, length);

/** A file's SHA-1 and bytes ({ sha1, bytes }), or null when it cannot be read: the identity of a delivered reel. */
function fileHash(f) {
  try { const b = fs.readFileSync(f); return { sha1: crypto.createHash("sha1").update(b).digest("hex"), bytes: b.length }; } catch { return null; }
}

module.exports = { fnv1a, shortHash, fileHash };
