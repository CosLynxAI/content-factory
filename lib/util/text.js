// Text helpers shared by the sources, the storyboard gates and the voice.
const fs = require("fs");

/** A string as a literal inside a RegExp. */
const escapeRe = (s) => String(s).replace(/[.*+?^${}()|[\]\\]/g, "\\$&");

/** The whitespace-separated words of a text. */
const splitWords = (t) => String(t || "").split(/\s+/).filter(Boolean);
// Scripts written without spaces between words: a run of them is many words.
const SPACELESS = /[\p{Script=Han}\p{Script=Hiragana}\p{Script=Katakana}\p{Script=Thai}\p{Script=Lao}\p{Script=Khmer}\p{Script=Myanmar}]/u;

/** A token's words: a spaceless script's run cut by Intl.Segmenter in `lang` (punctuation kept with the word before it), any other token whole. */
function spacelessWords(token, lang = "und") {
  const t = String(token || "");
  if (!SPACELESS.test(t)) return t ? [t] : [];
  let seg;
  try { seg = new Intl.Segmenter(lang, { granularity: "word" }); } catch { return [t]; }
  const out = [];
  for (const s of seg.segment(t)) {
    if (s.isWordLike || !out.length) out.push(s.segment);
    else out[out.length - 1] += s.segment;
  }
  return out;
}

// Slugs are ledger keys and job folder names: changing these rules would make every story new again.
const LEADING_EMOJI = /^[\u{1F300}-\u{1F9FF}\u{2600}-\u{26FF}\u{2700}-\u{27BF}\u{1F100}-\u{1F1FF}\u{1F600}-\u{1F64F}\u{1F680}-\u{1F6FF}\u{1FA00}-\u{1FAFF}\s]+/u;

/**
 * A title as a slug (lowercase words joined by hyphens, at most 60 characters), without a leading "#" or emoji;
 * "breakdown" for no title, "article" when nothing is left.
 */
function slugify(title) {
  const raw = String(title || "");
  const clean = raw.replace(/^#+\s*/, "").replace(LEADING_EMOJI, "").trim() || raw || "breakdown";
  const slug = clean.toLowerCase().replace(/['"]/g, "").replace(/[^a-z0-9]+/g, "-").replace(/^-+|-+$/g, "").slice(0, 60).replace(/-+$/, "");
  return slug || "article";
}

/**
 * Calls `each` with every line of `file` from byte `from` on, read in chunks and split at the newline in bytes (a film's
 * stream is 300 MB and more: never one string); a file that is not there has none. Whether any line came: true or false.
 */
function eachLine(file, each, from = 0) {
  let fd;
  try { fd = fs.openSync(file, "r"); } catch { return false; }
  let any = false;
  try {
    const buf = Buffer.alloc(1 << 20);
    let parts = [], pos = from;
    // (each line with the byte offset just past it, and whether a newline ended it: a reader can go on from there later)
    const line = (b, end, whole) => { any = true; each(b.toString("utf8"), end, whole); };
    for (let n; (n = fs.readSync(fd, buf, 0, buf.length, pos)) > 0; pos += n) {
      const chunk = buf.subarray(0, n);
      let at = 0;
      for (let nl; (nl = chunk.indexOf(10, at)) >= 0; at = nl + 1) { line(Buffer.concat([...parts, chunk.subarray(at, nl)]), pos + nl + 1, true); parts = []; }
      parts.push(Buffer.from(chunk.subarray(at)));
    }
    if (parts.some((b) => b.length)) line(Buffer.concat(parts), pos, false);
  } finally { fs.closeSync(fd); }
  return any;
}

module.exports = { escapeRe, splitWords, slugify, spacelessWords, SPACELESS, eachLine };
