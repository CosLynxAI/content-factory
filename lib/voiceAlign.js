/**
 * A take against its script: word timings from an ElevenLabs alignment or a transcript (estimated where
 * neither has them), and how faithfully the take reads the script (one LCS of their words).
 */
// A take whose transcript matches the script less than this is a bad read (a skipped or invented line).
const READ_MATCH = 0.85;
const { SPACELESS } = require("./util/text");
// A writer's bracketed performance tag ("[curious]"): sent to ElevenLabs as written, never a word of the read.
const TAG = /\[[^\]\n]{1,60}\]/g;

/**
 * Word timings from an ElevenLabs character alignment of the line as sent: its tags (TAG) are no words, a break as
 * in voice.js stripTags. Returns null when the words do not line up.
 */
function wordsFromAlignment(alignment, expected) {
  const chars = alignment?.characters || [];
  const starts = alignment?.character_start_times_seconds || [];
  const ends = alignment?.character_end_times_seconds || [];
  // (each character's offset in the joined text, so a tag's span maps back onto the characters it covers)
  const at = [];
  let text = "";
  for (const c of chars) { at.push(text.length); text += String(c); }
  const tagged = new Uint8Array(text.length);
  for (const m of text.matchAll(TAG)) tagged.fill(1, m.index, m.index + m[0].length);
  const words = [];
  let cur = null;
  const flush = () => { if (cur) { words.push(cur); cur = null; } };
  for (let i = 0; i < chars.length; i++) {
    const c = chars[i];
    if (/\s/.test(c) || tagged[at[i]]) { flush(); continue; }
    if (!cur) cur = { w: "", start: Number(starts[i]) || 0, end: Number(ends[i]) || 0 };
    cur.w += c;
    cur.end = Number(ends[i]) || cur.end;
  }
  flush();
  if (words.length !== expected.length) return null;
  return words.map((x, i) => ({ w: expected[i], start: x.start, end: Math.max(x.end, x.start) }));
}

/**
 * Estimated word timings across [lead, end]: each word weighted by its length, with extra room
 * after punctuation (where a speaker pauses). Punctuation-only tokens ("—", "...") take little.
 */
function estimateWords(expected, lead, end) {
  const weight = (w) => {
    const letters = w.replace(/[^\p{L}\p{N}]/gu, "").length;
    if (!letters) return 0.5;
    return letters + 2 + (/[.!?…]$/.test(w) ? 6 : /[,;:—–-]$/.test(w) ? 3 : 0);
  };
  const total = expected.reduce((a, w) => a + weight(w), 0) || 1;
  const span = Math.max(0.1, end - lead);
  let t = lead;
  return expected.map((w) => {
    const d = (weight(w) / total) * span;
    const out = { w, start: t, end: t + d * 0.85 };
    t += d;
    return out;
  });
}

// Words a narrator says for figures, units and abbreviations ("$2B" -> "two billion dollars", "3rd" ->
// "third", "e.g." -> "for example", "vs." -> "versus", "4o" -> "four oh"): left out of the comparison
// on both sides, so a faithful read of a number-heavy line is never taken for a bad one.
const NUMBER_WORDS = new Set(("zero one two three four five six seven eight nine ten eleven twelve thirteen fourteen fifteen sixteen seventeen eighteen nineteen twenty thirty forty fifty sixty seventy eighty ninety hundred thousand million billion trillion point percent " +
  "first second third fourth fifth sixth seventh eighth ninth tenth eleventh twelfth twentieth thirtieth hundredth thousandth millionth " +
  "dollar dollars cent cents euro euros pound pounds times versus vs eg ie per oh hundreds thousands millions billions").split(" "));

/**
 * Text as words are compared: lower case, accents and other marks dropped, in one Unicode form ("Gödel" in a
 * script and "Godel", or "Go\u0308del" with a separate accent mark, in a transcript are one word).
 */
const fold = (t) => String(t || "").normalize("NFKD").replace(/\p{M}+/gu, "").toLowerCase();

/** Words to compare a read against: numbers, units and spelled-out figures are left out (a TTS may say "two thousand twenty-four" for "2024"; the figures are compared apart, misreadFigures), runs of single letters join ("G R P C" -> "grpc"). */
function comparable(text) {
  const raw = fold(text)
    // a figure with its glued unit or ordinal goes whole: "$2b", "3rd", "4o", "72%", "1,200ms"
    .replace(/[$€£]?\d[\d,.]*(?:st|nd|rd|th|[a-z]{1,2})?(?![a-z])/g, " ")
    .replace(/[^\p{L}\p{N}\s]/gu, " ").split(/\s+/).filter(Boolean);
  const out = [];
  for (const w of raw) {
    if (/\d/.test(w) || NUMBER_WORDS.has(w) || /^(ms|s|kb|mb|gb|tb|x|k|b|bn|m)$/.test(w)) continue;
    // (a spaceless script is compared a character at a time: the script's words and the transcriber's are cut differently)
    if (SPACELESS.test(w)) { for (const c of w) out.push({ w: c, single: false }); continue; }
    if (w.length === 1 && out.length && out[out.length - 1].single) { out[out.length - 1].w += w; continue; }
    out.push({ w, single: w.length === 1 });
  }
  return out.map((x) => x.w);
}

// The figures in a text, compared apart from its words (comparable() leaves them out): a misread number is a misread.
const UNITS = "zero one two three four five six seven eight nine".split(" ");
const TEENS = "ten eleven twelve thirteen fourteen fifteen sixteen seventeen eighteen nineteen".split(" ");
const TENS = ["", "", "twenty", "thirty", "forty", "fifty", "sixty", "seventy", "eighty", "ninety"];
const SCALES = { thousand: 1e3, million: 1e6, billion: 1e9, trillion: 1e12 };
const SUFFIX_SCALES = { k: 1e3, m: 1e6, mn: 1e6, b: 1e9, bn: 1e9, t: 1e12, tn: 1e12 };
const ORDINALS = { first: 1, second: 2, third: 3, fifth: 5, eighth: 8, ninth: 9, twelfth: 12 };
// Spoken denominators for slash fractions: quarters and thirds, never half (its own chain reads three and a half).
const DENOMS = { thirds: 3, quarter: 4, quarters: 4, fourth: 4, fourths: 4, fifths: 5, sixths: 6, sevenths: 7, eighths: 8, ninths: 9, tenths: 10 };

/** A number word as {k, v}: a unit, teen or tens (said "twenty", "twentieth" or "twenties": `end`, it ends its number), hundred, a scale ("hundredth", "millionth", the "eighteen hundreds": `end`), or null. */
function numberWord(w) {
  const plain = (x) => {
    if (UNITS.includes(x)) return { k: "unit", v: UNITS.indexOf(x) };
    if (TEENS.includes(x)) return { k: "teen", v: 10 + TEENS.indexOf(x) };
    if (TENS.includes(x) && x) return { k: "tens", v: 10 * TENS.indexOf(x) };
    return null;
  };
  const big = w.replace(/(th|s)$/, "");
  const end = big !== w ? { end: true } : {};
  if (big === "hundred") return { k: "hundred", ...end };
  if (SCALES[big]) return { k: "scale", v: SCALES[big], ...end };
  if (ORDINALS[w]) return { k: ORDINALS[w] < 10 ? "unit" : "teen", v: ORDINALS[w], end: true };
  if (DENOMS[w]) return { k: "denom", v: DENOMS[w] };
  const own = plain(w);
  if (own) return own;
  // "fourth", "thirteenth", "fortieth", "twenties"
  const stem = w.endsWith("ieth") ? `${w.slice(0, -4)}y` : w.endsWith("ies") ? `${w.slice(0, -3)}y` : w.endsWith("th") ? w.slice(0, -2) : null;
  const o = stem ? plain(stem) : null;
  return o ? { ...o, end: true } : null;
}

/**
 * The figures in `text` as [{text, readings}], each reading a run of values a narrator may say for it: "$1.2B" is 1.2
 * billion (or 1.2, a "b" that is no scale: bytes), "2024" also twenty twenty-four, "405" four oh five, "9:30" nine thirty,
 * "$1.50" one fifty, "72%" seventy-two, "3rd" third. Spelled-out figures are read as their values ("twelve hundred",
 * "three and a half", "one point two billion", "a million").
 */
function figuresOf(text) {
  const fracs = [];
  // (a slash fraction is one figure: "3/4" said "three quarters" or "three four")
  const t = fold(text).replace(/['’]/g, "").replace(/(\d+(?:\.\d+)?)\s*\/\s*(\d+(?:\.\d+)?)/g, (m, a, b) => ` frac${fracs.push([Number(a), Number(b), m])} `).replace(/[-–—]/g, " ");
  const atoms = [];
  for (const m of t.matchAll(/frac(\d+)|(\d{1,2}):(\d{2})|([$€£₹])?(\d+(?:,\d{3})*(?:\.\d+)?|\.\d+)([a-z%]*)|[a-z]+|[,.;:!?]/g)) {
    const [all, fi, h, mm, cur, num, suffix] = m;
    if (fi !== undefined) {
      const [a, b, raw] = fracs[Number(fi) - 1];
      atoms.push({ k: "num", text: raw, readings: [[a, b], [b]] });
    } else if (h) {
      const hm = [Number(h), Number(mm)];
      atoms.push({ k: "num", text: all, readings: mm === "00" ? [[hm[0]]] : [hm, ...(hm[1] < 10 ? [[hm[0], 0, hm[1]]] : [])] });
    } else if (num) {
      const v = Number(num.replace(/,/g, ""));
      const scale = SUFFIX_SCALES[suffix];
      const readings = [[scale ? v * scale : v]];
      if (scale && !cur) readings.push([v]);
      // an integer said in pairs or digit by digit (a year, a model, a code), and money in units and cents
      const digits = /^\d{3,}$/.test(num) && !(scale && cur) ? num : "";
      if (digits.length === 3 && v % 100 >= 10) readings.push([Math.floor(v / 100), v % 100]);
      if (digits.length === 4) readings.push(v % 100 >= 10 ? [Math.floor(v / 100), v % 100] : [Math.floor(v / 100), 0, v % 100]);
      const cents = cur && /\.\d\d$/.test(num) ? Math.round((v % 1) * 100) : null;
      if (cents !== null) readings.push(Math.floor(v) ? [Math.floor(v), cents] : [cents]);
      atoms.push({ k: "num", text: all, readings, ...(digits ? { digits: [...digits].map(Number) } : {}) });
    } else {
      atoms.push({ text: all, ...(numberWord(all) || { k: all === "and" || all === "point" || all === "a" || all === "half" || all === "oh" || all === "twice" ? all : "word" }) });
    }
  }
  const out = [];
  let n = null; // the spelled-out number being read: {total, group, last, from, to} (its atoms)
  const flush = () => {
    if (n) out.push({ text: atoms.slice(n.from, n.to + 1).map((a) => a.text).join(" "), readings: [[n.total + n.group]] });
    n = null;
  };
  const start = (i, group, last) => { flush(); n = { total: 0, group, last, from: i, to: i }; };
  for (let i = 0; i < atoms.length; i++) {
    const a = atoms[i];
    const next = atoms[i + 1] || {};
    const joins = n && (["hundred", "scale", "and"].includes(n.last) || (n.last === "tens" && a.k === "unit" && n.group % 10 === 0));
    if (a.k === "num") {
      flush();
      // "1.2 billion", "5 hundred"
      const by = next.k === "scale" ? next.v : next.k === "hundred" ? 100 : 0;
      out.push(by ? { text: `${a.text} ${next.text}`, readings: [[a.readings[0][0] * by]] } : { text: a.text, readings: a.readings, digits: a.digits });
      if (by) i++;
      continue;
    }
    if (a.k === "unit" || a.k === "teen" || a.k === "tens") {
      if (joins) { n.group += a.v; n.last = a.k; n.to = i; } else start(i, a.v, a.k);
    } else if (a.k === "denom") { flush(); out.push({ text: a.text, readings: [[a.v]] });
    } else if (a.k === "hundred" && n && n.group > 0 && n.group < 100 && ["unit", "teen", "tens"].includes(n.last)) {
      n.group *= 100; n.last = "hundred"; n.to = i;
    } else if (a.k === "hundred" && (atoms[i - 1]?.k === "a" || a.end)) {
      start(i, 100, "hundred");
    } else if (a.k === "scale" && n && (n.group > 0 || n.last === "dec")) {
      n.total += n.group * a.v; n.group = 0; n.last = "scale"; n.to = i;
    } else if (a.k === "scale" && (atoms[i - 1]?.k === "a" || a.end)) {
      start(i, 0, "scale"); n.total = a.v;
    } else if (a.k === "and" && n && ["hundred", "scale"].includes(n.last) && ["unit", "teen", "tens"].includes(next.k)) {
      n.last = "and";
    } else if (a.k === "and" && n && next.k === "a" && atoms[i + 2]?.k === "half") {
      n.group += 0.5; n.last = "dec"; n.to = i + 2; i += 2;
    } else if (a.k === "point" && next.k === "unit" && !next.end) {
      if (!n || !["unit", "teen", "tens", "scale", "hundred"].includes(n.last)) start(i, 0, "dec");
      let d = "";
      while (atoms[i + 1]?.k === "unit" && !atoms[i + 1].end) d += atoms[++i].v;
      n.group += Number(`0.${d}`); n.last = "dec"; n.to = i;
    } else if (a.k === "oh" && n && atoms[i + 1]?.k === "unit") {
      start(i, 0, "unit"); flush();
    } else if (a.k === "twice") {
      flush(); out.push({ text: a.text, readings: [[2]] });
    } else if (a.k !== "a" || !["hundred", "scale"].includes(next.k)) {
      flush();
    }
    // (an ordinal ends its number: "the fifth, sixth")
    if (a.end && n?.to === i) flush();
  }
  flush();
  return out;
}

// A transcript may write a spelled-out small number as the word it sounds like ("four ways" heard as "for ways").
const HOMOPHONES = { one: ["won"], two: ["to", "too"], four: ["for"], eight: ["ate"] };

/**
 * The figures of `expected` that `heard` never says (their text as written), in any reading figuresOf() knows: said
 * as written, or inside a heard figure's reading ("twenty twenty-four" in a script, "2024" in a transcript).
 * slash fractions ("3/4" said "three quarters", "three four" or "a quarter"): one figure with its numerator-denominator readings.
 */
function misreadFigures(expected, heard) {
  const same = (x, y) => Math.abs(x - y) <= 1e-9 * Math.max(1, Math.abs(x));
  const within = (seq, r) => seq.some((_, i) => r.every((v, j) => i + j < seq.length && same(seq[i + j], v)));
  const h = figuresOf(heard);
  const said = h.map((f) => f.readings[0]).flat();
  const words = new Set(fold(heard).split(/[^\p{L}]+/u));
  return figuresOf(expected)
    .filter((f) => ![...f.readings, ...(f.digits ? [f.digits] : [])].some((r) => within(said, r)) && !h.some((g) => g.readings.some((r) => within(r, f.readings[0]))))
    .filter((f) => !(HOMOPHONES[f.text] || []).some((w) => words.has(w)))
    .map((f) => f.text);
}

/**
 * The longest common subsequence of word lists `a` and `b` (`same` says when two words match): its
 * `length`, and `match[i]`, the index in `b` of the word matched to a[i] (or -1).
 */
function lcs(a, b, same = (x, y) => x === y) {
  const dp = Array.from({ length: a.length + 1 }, () => new Int32Array(b.length + 1));
  for (let i = a.length - 1; i >= 0; i--) for (let j = b.length - 1; j >= 0; j--) dp[i][j] = same(a[i], b[j]) ? dp[i + 1][j + 1] + 1 : Math.max(dp[i + 1][j], dp[i][j + 1]);
  const match = new Array(a.length).fill(-1);
  for (let i = 0, j = 0; i < a.length && j < b.length;) {
    if (same(a[i], b[j])) { match[i++] = j++; } else if (dp[i + 1][j] >= dp[i][j + 1]) i++; else j++;
  }
  return { length: dp[0][0], match };
}

/**
 * How faithfully the heard words `b` read the expected words `a` (comparable word lists, `common` the length of
 * their LCS): the LCS over the expected length, discounted when the reply is much longer than the script (an
 * answer, not a read).
 */
function scoreOf(a, b, common) {
  if (!a.length) return b.length ? 0 : 1;
  let score = common / a.length;
  const limit = a.length * 1.5 + 3;
  if (b.length > limit) score *= limit / b.length;
  return score;
}

/**
 * How a take reads the script: `score` as scoreOf() gives it, `gap` the longest run of script words the
 * transcript never says, `tailMissing` when none of the script's last words were said (a cut-off
 * take, or a skipped closing line: the CTA), `figures` the script's figures it never says (misreadFigures: "$1.2B"
 * heard as 1.3 billion). A good read has a high score, no long hole AND every figure said.
 */
// A performed non-verbal the transcript writes out ("(laughs)", "[sighs]", "haha", "hmm"): never a misread.
const NON_VERBAL = /[([][^)\]]{1,30}[)\]]|\b(?:ha(?:ha)+|heh+|hah|hm+|mm+|uh+|um+|ahh+|ooh+|phew|pff+t?)\b[.!?,]*/gi;

/** Script words whose absence reverses the claim even alone (a dropped "not" passes every aggregate gate). */
const LOAD_BEARING = /^(not|never|no|none|nobody|nothing|neither|nor|without|cannot|unable|impossible|prevent|avoid|deny|refuse|reject)$/;
const NEG_STEM = /^(don|doesn|didn|isn|aren|wasn|weren|hasn|haven|won|can|couldn|shouldn|wouldn|mustn|ain)$/;
function readCheck(expected, heard) {
  const a = comparable(String(expected || "").replace(NON_VERBAL, " "));
  const b = comparable(String(heard || "").replace(NON_VERBAL, " "));
  const { length, match } = lcs(a, b);
  const score = scoreOf(a, b, length);
  const figures = misreadFigures(expected, heard);
  if (!a.length) return { score, gap: 0, tailMissing: false, figures, dropped: [] };
  const said = match.map((j) => j >= 0);
  let gap = 0;
  for (let i = 0, run = 0; i < a.length; i++) { run = said[i] ? 0 : run + 1; gap = Math.max(gap, run); }
  const tail = said.slice(-Math.min(4, a.length));
  // (an isolated hole can still reverse the sentence: unmatched load-bearing words fail the read outright.
  // comparable() strips apostrophes, so "don't" arrives as don+t: a bare t after a negation stem counts too.)
  const dropped = a.filter((w, i) => !said[i] && (LOAD_BEARING.test(w) || (w === "t" && NEG_STEM.test(a[i - 1] || ""))));
  return { score, gap, tailMissing: !tail.some(Boolean), figures, dropped };
}

/** A read is good when it says the script: a score of at least `min`, no hole of 5+ words, the ending said, no figure misread, and no dropped load-bearing word. */
const goodRead = (r, min = READ_MATCH) => r.score >= min && r.gap < 5 && !r.tailMissing && !r.figures?.length && !(r.dropped?.length);

const wordKey = (w) => fold(w).replace(/[^\p{L}\p{N}]/gu, "");

/** The transcript's words that carry a time and something to match: none, and it times nothing. */
const timedWords = (heard) => (heard || []).filter((x) => x && Number.isFinite(x.start) && Number.isFinite(x.end) && wordKey(x.w));

/**
 * Word timings for the script from a transcript of the take. Words the transcript heard as
 * written take its times; the rest (numbers it spelled out, a name it misheard) share the time
 * between their matched neighbours, weighted like estimateWords. `heard` is [{w, start, end}].
 */
function wordsFromTranscript(expected, heard, seconds) {
  const h = timedWords(heard);
  if (!expected.length) return [];
  if (!h.length) return estimateWords(expected, 0.05, Math.max(0.5, seconds - 0.2));
  const a = expected.map(wordKey);
  const b = h.map((x) => wordKey(x.w));
  const { match } = lcs(a, b, (x, y) => !!x && x === y);
  const out = new Array(a.length);
  for (let i = 0; i < a.length;) {
    if (match[i] >= 0) { const x = h[match[i]]; out[i] = { w: expected[i], start: x.start, end: Math.max(x.start, x.end) }; i++; continue; }
    let k = i;
    while (k < a.length && match[k] < 0) k++;
    // The unmatched run i..k-1 sits between heard word p (matched to i-1) and n (matched to k).
    const p = i > 0 ? match[i - 1] : -1;
    const n = k < a.length ? match[k] : h.length;
    const between = h.slice(p + 1, n);
    const from = between.length ? between[0].start : p >= 0 ? h[p].end : Math.min(0.05, h[0].start);
    const to = between.length ? between[between.length - 1].end : n < h.length ? h[n].start : Math.max(from + 0.1, seconds - 0.1);
    estimateWords(expected.slice(i, k), from, Math.max(from + 0.02 * (k - i), to)).forEach((x, d) => { out[i + d] = x; });
    i = k;
  }
  // Times never run backwards and never leave the take (a transcript can be out of order, and a
  // squeezed run can overshoot its neighbour).
  let t = 0;
  for (const x of out) {
    x.start = Math.min(Math.max(x.start, t), seconds);
    x.end = Math.min(Math.max(x.end, x.start), seconds);
    t = x.start;
  }
  return out;
}

/**
 * The per-line listen: `words` (one per script word in `expected`, as timed) with `misheard` on each word the transcript
 * `heard` ([{w}]) never says: what it heard in that word's place ("" for nothing), an unclear delivery or a word that
 * reads but does not say. Figures and their words are left to readCheck's figures; a run heard as the same letters split
 * otherwise ("AI-generated" heard "AI generated") is said.
 */
function markMisheard(words, expected, heard) {
  const h = (heard || []).filter((x) => x && wordKey(x.w));
  const a = expected.map(wordKey), b = h.map((x) => wordKey(x.w));
  const { match } = lcs(a, b, (x, y) => !!x && x === y);
  const out = words.map((w) => ({ ...w }));
  for (let i = 0; i < a.length;) {
    if (match[i] >= 0) { i++; continue; }
    let k = i;
    while (k < a.length && match[k] < 0) k++;
    const from = i > 0 ? match[i - 1] + 1 : 0, to = k < a.length ? match[k] : h.length;
    // (in the run's slot, a script word heard as up to 3 pieces in order is said; the rest are what was heard instead)
    const keys = b.slice(from, to), used = new Set(), miss = [];
    let q = 0;
    for (let j = i; j < k; j++) {
      let n = 1;
      while (n <= 3 && q + n <= keys.length && keys.slice(q, q + n).join("") !== a[j]) n++;
      if (n <= 3 && q + n <= keys.length) { for (let x = q; x < q + n; x++) used.add(x); q += n; } else miss.push(j);
    }
    const as = keys.map((_, x) => (used.has(x) ? "" : h[from + x].w)).filter(Boolean).join(" ");
    for (const j of miss) if (out[j] && a[j] && !/\d/.test(a[j]) && !NUMBER_WORDS.has(a[j])) out[j].misheard = as;
    i = k;
  }
  return out;
}

/** Timings worth trusting: they spread over the take instead of piling up at one instant, and every word
 * keeps a usable duration (tail words clamped to the take's last instant are not timings). */
function plausibleTimings(words, seconds) {
  if (!words.length) return false;
  const span = words[words.length - 1].start - words[0].start;
  const distinct = new Set(words.map((w) => w.start.toFixed(2))).size;
  return span >= Math.min(1, seconds * 0.3) && distinct >= Math.min(words.length, 3) * 0.5 && words.every((w) => w.end > w.start);
}

module.exports = { TAG, wordsFromAlignment, estimateWords, readCheck, goodRead, wordsFromTranscript, markMisheard, timedWords, plausibleTimings, wordKey };
