#!/usr/bin/env node
/**
 * The narration's captions: planned with the film, set word by word over it, laid over the reel's picture by the mix.
 *
 * The film agent plans them in out/look.json "captions" (ENGINE.md section 8): the reel's caption look and `beats` that
 * change any of it from a second on. No look here is the house's: a field the plan leaves out is read from the situation
 * (the film's cast, the ink the picture under the words needs, the room its subject leaves), and the brand may
 * lock any field (config.js channel.captions), which then holds on every reel.
 *
 *   planOf(raw)              the plan checked: { plan, problems } (doctor reads it for channel.captions)
 *   pagesOf(words, style)    the narration grouped into pages by phrase (2-6 words, the subtitler's break rules)
 *   setCaptions(o)           each page's style, place, ink and legibility, read off the film's own frames (lumaOf,
 *                            person masks), and the checks (notes): a face covered, contrast, a look the last reels
 *                            wore, italic as the default emphasis, words a page and reading speed
 *   burn(o)                  the captions as transparent layers (HyperFrames renders them alone; the mix lays them over the
 *                            engine's film in its one lossy encode, so the film never passes through a browser: blend pages are
 *                            the film's negative under the letters, words behind the subject sit under its own pixels), rendered
 *   notesFor(workDir)        the checks on an agent's workspace, without rendering (the review and the self-check), and
 *                            the face ledger: a face the channel's last reels cast too (faceNotes)
 *
 * In an agent's workspace: node <factory>/lib/captions.js still --at 2.4,7.9 renders stills of the planned captions over
 * out/hero.muted.mp4 into out/captions/ and prints the checks; node <factory>/lib/captions.js notes prints the checks;
 * both print the pages beside the script (readout).
 */
const fs = require("fs");
const os = require("os");
const path = require("path");
const { spawnSync } = require("child_process");
const { frameOf } = require("./frame");
const hf = require("./util/hfguard");
const { pageTexts: hfTexts } = require("./util/hf-tweens");
const person = require("./util/person");
const { removeTree } = require("./cleanup");
const { hashOf } = require("./util/inputHash");
const { logger } = require("./util/log");
const config = require("../config");
const { channelLanguage } = require("./channel");
const brand = require("./brand");

const FONTS_DIR = path.join(__dirname, "../engine/fonts");
const LIB = JSON.parse(fs.readFileSync(path.join(FONTS_DIR, "fonts.json"), "utf8"));
const KIT = path.join(__dirname, "util/captionKit.js");
const GSAP = path.join(__dirname, "../node_modules/gsap/dist/gsap.min.js");
const HF_BIN = path.join(__dirname, "../node_modules/hyperframes/bin/hyperframes.mjs");

// ---- the type library: every family a caption may be set in --------------------------------------------------------

const squash = (s) => String(s).toLowerCase().replace(/[\s_-]/g, "");
const BANNED = new Set(LIB.banned.families.map(squash));
/** family key -> { tier, axes: {wght, wdth} | null, italic } for every static and variable family of the library. */
const FACES = new Map(LIB.faces.flatMap((f) => [
  ...f.files.map((x) => [x.family, { tier: f.tier, axes: null, file: x.file }]),
  ...(f.variable || []).map((v) => [v.family, { tier: f.tier, axes: v.axes, file: v.file }]),
]).filter(([k]) => !BANNED.has(squash(k))).map(([k, v]) => [k, { ...v, italic: /italic/i.test(k) }]));
const FALLBACK = LIB.fallback.faces;
/** A face's entry: the library's, else one of the brand kit's own (its file is in brand/, `abs`; a brand's faces are its voice, never refused). */
function faceOf(name) {
  if (FACES.has(name)) return FACES.get(name);
  // (a variable font's instance key, HankenGrotesk-500 or MonaSans-1100-700, is its family's: read as the page reads it)
  const v = FACES.get(hf.instanceOf(name)?.v.family);
  if (v) return v;
  const own = brand.faces().find((f) => f.family === name && f.key !== "mono");
  return own ? { tier: "text", axes: null, file: own.file, abs: true, italic: false } : undefined;
}
/** A family's vertical metrics in em ({asc, desc, cap, x}, lib/util/sfnt.js), read once from its file. */
const METRICS = new Map();
function metricsOf(face) {
  if (!METRICS.has(face)) {
    let m = { asc: 0.95, desc: 0.25, cap: 0.7, x: 0.5 };
    try { const e = faceOf(face); if (e?.file) m = require("./util/sfnt").fontInfo(e.abs ? e.file : path.join(FONTS_DIR, e.file)).metrics; } catch { /* a face the library cannot read keeps the common proportions */ }
    METRICS.set(face, m);
  }
  return METRICS.get(face);
}

// ---- the plan ---------------------------------------------------------------------------------------------------------

const CASES = ["sentence", "lower", "upper"];
// How a caption reads on any picture, in the order a designer reaches for them: the ink alone with a soft shadow, a
// stroke and shadow, a local scrim, the plate dimmed under the words, a blend with the picture; a box last.
const LEGIBILITY = ["auto", "shadow", "stroke", "scrim", "dim", "blend", "box"];
const PLACES = ["auto", "band", "beside", "top", "middle", "box"];
const ALIGN = ["auto", "left", "center", "right"];
// The kit's own moves (lib/util/captionKit.js); the plan's js may add any other (cap.entry.<name> = ...).
const ENTRIES = ["fade", "blur", "reveal", "rise", "wipe", "cut", "scramble", "caret", "roulette"];
const ACTIVE = ["none", "colour", "weight"];
const MARKS = ["weight", "size", "colour", "opacity", "face", "bar", "underline", "plate", "strike", "behind", "lockup"];
// What the glyphs are made of (captionKit.js): flat ink; a light gradient of the ink and the accent sliding through the
// still letters as the word is said; a grain in the ink; none (hollow). And their contour, drawn over the fill: none,
// solid, or dashed like a selection on a design canvas.
const FILLS = ["flat", "gradient", "texture", "none"];
const OUTLINES = ["none", "solid", "dash"];
const CODE_MAX = 6000;
// A reel's captions this many words long with no word lifted read pale (a note).
const PALE_WORDS = 12;
const HEX = /^#[0-9a-f]{6}$/i;

const num = (lo, hi) => (v) => (typeof v === "number" && Number.isFinite(v) && v >= lo && v <= hi ? "" : `a number ${lo}..${hi}`);
const int = (lo, hi) => (v) => (Number.isInteger(v) && v >= lo && v <= hi ? "" : `a whole number ${lo}..${hi}`);
const one = (list, extra = () => false) => (v, plan) => (list.includes(v) || extra(v, plan) ? "" : `one of ${list.join(", ")}${list === ENTRIES || list === ACTIVE ? " (or a name its js defines)" : ""}`);
const colour = (v) => (v === "auto" || HEX.test(String(v)) ? "" : '"auto" or a #RRGGBB colour');
const face = (v) => (faceOf(v) ? "" : BANNED.has(squash(v)) ? "a banned face" : "a family key of the type library (engine/fonts/fonts.json) or one of the brand's own faces");
const code = (v) => (typeof v !== "string" ? "a string" : v.length > CODE_MAX ? `at most ${CODE_MAX} characters` : hf.bannedIn(v) ? `never ${hf.bannedIn(v).what}` : "");
/** True when the plan's js defines `name` in the kit's `kind` registry (cap.entry.drift = ...). */
const defines = (kind) => (v, plan) => typeof v === "string" && /^[a-z][\w-]{0,30}$/i.test(v) && new RegExp(`\\bcap\\.${kind}(?:\\.${v}\\b|\\[["']${v}["']\\])\\s*=`).test(String(plan?.js || ""));

const FIELDS = {
  face: face, weight: num(100, 1000), width: num(50, 150), size: num(24, 240), case: one(CASES), tracking: num(-0.1, 0.3), leading: num(0.75, 1.6),
  colour, accent: colour, legibility: one(LEGIBILITY), place: one(PLACES),
  box: (v) => (Array.isArray(v) && v.length === 3 && v.every((x) => typeof x === "number" && x >= 0) ? "" : "[x, y, width] in the frame's px"),
  align: one(ALIGN), words: int(1, 6), lines: int(1, 2), trim: num(0.6, 1), entry: one(ENTRIES, defines("entry")), active: one(ACTIVE, defines("active")),
  emphasis: (v, plan) => {
    if (!v || typeof v !== "object" || Array.isArray(v)) return "an object { words, by, face?, weight?, width?, scale? }";
    if (!Array.isArray(v.words) || !v.words.every((w) => typeof w === "string" && w.trim())) return "words: the words or phrases it lifts, as said";
    const by = Array.isArray(v.by) ? v.by : [v.by];
    const bad = by.find((b) => !MARKS.includes(b) && !defines("mark")(b, plan));
    if (bad !== undefined) return `by: any of ${MARKS.join(", ")} (or a name its js defines), not ${JSON.stringify(bad)}`;
    if (v.face !== undefined && face(v.face)) return `face: ${face(v.face)}`;
    if (v.weight !== undefined && num(100, 1000)(v.weight)) return "weight: a number 100..1000";
    if (v.width !== undefined && num(50, 150)(v.width)) return "width: a number 50..150";
    if (v.scale !== undefined && num(1, 3.5)(v.scale)) return "scale: a number 1..3.5";
    return "";
  },
  // (one face flashed for 4 frames, or a list worn 2 frames each before the word settles: a line that says many people)
  roulette: (v) => (Array.isArray(v) ? (v.length >= 2 && v.length <= 6 && v.every((f) => !face(f)) ? "" : "a list of 2-6 family keys of the type library") : face(v)),
  // (the little words' ink against the rest: the content words read first, the connectives dim)
  quiet: num(0.2, 0.9),
  fill: one(FILLS), outline: one(OUTLINES), layers: int(0, 4), behind: (v) => (typeof v === "boolean" ? "" : "true or false"),
  // (a lifted word changing as it is said: from the page's state to this one over its spoken time)
  change: (v) => {
    if (!v || typeof v !== "object" || Array.isArray(v) || !Object.keys(v).length) return "an object { weight?, tracking?, fill?, outline? }: the state a lifted word moves to as it is said";
    const CHANGE = { weight: num(100, 1000), tracking: num(-0.1, 0.3), fill: one(FILLS), outline: one(OUTLINES) };
    const [k, why] = Object.entries(v).map(([k, x]) => [k, CHANGE[k] ? CHANGE[k](x) : "not a change field (weight, tracking, fill, outline)"]).find(([, w]) => w) || [];
    return why ? `${k}: ${why}` : "";
  },
};
// (the plan's code: CSS for its own classes and JS that adds entries, marks and active moves to the kit)
const CODE = { css: code, js: code };

/**
 * The plan checked against FIELDS: { plan, problems } with every valid field kept (a beat's too) and each problem
 * named by its path. Unknown keys are problems; a plan that is not an object is {} with one problem.
 */
function planOf(raw, at = "captions") {
  const problems = [];
  if (raw === undefined || raw === null) return { plan: {}, problems };
  if (typeof raw !== "object" || Array.isArray(raw)) return { plan: {}, problems: [`${at}: an object (the caption plan)`] };
  const fields = (o, where, outer) => {
    const out = {};
    for (const [k, v] of Object.entries(o)) {
      const check = FIELDS[k] || (where === at && CODE[k]);
      if (!check) { if (!(where === at && k === "beats")) problems.push(`${where}.${k}: not a caption field (${Object.keys(FIELDS).join(", ")})`); continue; }
      const why = check(v, outer);
      if (why) problems.push(`${where}.${k}: ${why}`);
      else out[k] = k === "emphasis" ? { ...v, by: Array.isArray(v.by) ? v.by : [v.by ?? "weight"] } : v;
    }
    return out;
  };
  const plan = fields(raw, at, raw);
  if (raw.beats !== undefined) {
    if (!Array.isArray(raw.beats)) problems.push(`${at}.beats: a list of { from, to, ...fields }`);
    else plan.beats = raw.beats.map((b, i) => {
      const where = `${at}.beats[${i}]`;
      if (!b || typeof b !== "object" || !(Number(b.from) >= 0) || !(Number(b.to) > Number(b.from))) { problems.push(`${where}: { from, to } seconds, to after from`); return null; }
      const { from, to, ...rest } = b;
      return { from: Number(from), to: Number(to), ...fields(rest, where, raw) };
    }).filter(Boolean);
    if (!plan.beats.length) delete plan.beats;
  }
  return { plan, problems };
}

// ---- pages ------------------------------------------------------------------------------------------------------------

// A page never ends on these (an article, a preposition, a possessive, a conjunction: the next word belongs to it), and
// a subject pronoun or an auxiliary stays with its verb.
const FUNCTION_WORD = /^(and|or|but|nor|so|the|a|an|of|to|in|on|at|for|with|between|from|by|as|that|its|their|than|into|onto|about|over|under|through|across|after|before|within|without|your|my|our|his|her|this|these|those|every|each|i|we|you|they|he|she|is|are|was|were|will|would|can|could|should|must|has|have|had|do|does|did|not|don't|can't|won't|isn't|aren't|i'm|we're|you're|they're|it's)$/i;
// A possessive ("Factory's", "users'") is the first half of its noun: it never ends a page or a line either.
const hangs = (w) => /\p{L}['’]s$|\p{L}s['’]$/iu.test(String(w).replace(/[\]"”),.;:!?…]+$/g, ""));
const FILLER = /^(um+|uh+|erm+|hmm+)[,.]?$/i;
// A word too slight to be on screen alone: a little word, or a hedge or pointer that leans on the next word.
const WEAK = new RegExp(`${FUNCTION_WORD.source.slice(0, -2)}|just|really|very|it|then|also|even|well|like|me|him|them|us)$`, "i");
const bare = (w) => String(w).replace(/^["'“‘(]+|[\]"'”’),.;:!?…]+$/g, "");
// The little-word rules are English's: any other language breaks on its own punctuation (CJK stops included) and on pauses.
const little = (re, w) => channelLanguage().english && (re.test(bare(w)) || (re === FUNCTION_WORD && hangs(w)));
const END = /[.!?…。！？]["”’)\]」』）]*$/;
const STOP = /[.!?…,;:—。！？，；：、]["”’)\]」』）]*$/;
const COMMA = /[,;:—，；：、]$/;
// (what reads alone: a sentence, or a clause a semicolon closes; the words after a colon or a comma are a fragment)
const CLAUSE = /[.!?…;。！？；]["”’)\]」』）]*$/;
// (a quote opens on a mark that starts a word and closes on one that ends it: an apostrophe inside a word is neither)
const OPENS = /^["“‘'«「『]/;
const CLOSES = /["”’'»」』][)\]]*[.,;:!?…—]*$/;
/** For each word, the index of the word that opened the quote still open after it, else -1. */
function quotesOf(ws) {
  let at = -1;
  return ws.map((w, i) => {
    const t = String(w.w);
    if (at < 0 && OPENS.test(t)) at = t.length > 1 && CLOSES.test(t.slice(1)) ? -1 : i;
    else if (at >= 0 && CLOSES.test(t)) at = -1;
    return at;
  });
}
// (a Han, kana or Hangul character fills two of the cells a Latin one fills)
const WIDE = /[\p{Script=Han}\p{Script=Hiragana}\p{Script=Katakana}\p{Script=Hangul}]/gu;
const width = (t) => t.length + (t.match(WIDE) || []).length;
// Scripts written without spaces between words: two of their words meet with no space, and a transcript's long run of
// them is cut into words (Intl.Segmenter) so a page can break inside it.
const { SPACELESS, spacelessWords } = require("./util/text");
const spaced = (a, b) => !(SPACELESS.test(String(a).slice(-1)) && SPACELESS.test(String(b).slice(0, 1)));
/** Words' texts as they are set: a space between two, unless both sides are a spaceless script's. */
const joinWords = (ts) => ts.reduce((s, t, i) => (i && spaced(ts[i - 1], t) ? `${s} ${t}` : s + t), "");
const SPLIT_AT = 4; // graphemes: a spaceless "word" longer than this is a transcriber's whole phrase
/**
 * The narration's words with each long run of a spaceless script cut into its words (Intl.Segmenter in the channel's
 * language), each piece's time its share of the run's graphemes; punctuation stays with the word before it.
 */
function splitSpaceless(words, lang = channelLanguage().tag) {
  let seg, graphemes;
  try { seg = new Intl.Segmenter(lang, { granularity: "word" }); graphemes = new Intl.Segmenter(lang, { granularity: "grapheme" }); } catch { return words; }
  const count = (t) => [...graphemes.segment(t)].length;
  return words.flatMap((w) => {
    const t = String(w.w || "");
    if (/\s/.test(t) || !SPACELESS.test(t) || count(t) <= SPLIT_AT) return [w];
    const parts = [];
    for (const s of seg.segment(t)) {
      if (s.isWordLike || !parts.length) parts.push(s.segment);
      else parts[parts.length - 1] += s.segment;
    }
    if (parts.length < 2) return [w];
    const n = count(t), d = w.end - w.start;
    let at = 0;
    return parts.map((p) => {
      const start = w.start + (d * at) / n;
      at += count(p);
      return { ...w, w: p, start, end: w.start + (d * at) / n };
    });
  });
}
const PAUSE = 0.3;
// (a capitalised word inside a sentence, a name's part; the little-word rules are English's)
const named = (w) => channelLanguage().english && /^\p{Lu}/u.test(bare(w)) && !little(FUNCTION_WORD, w) && !END.test(w) && !COMMA.test(w);
const PAGE_MAX_S = 2.5;
const HOLD = 0.5;

/**
 * The words grouped into caption pages: at most `words` words and `chars` characters, never longer than PAGE_MAX_S,
 * broken at a sentence's end, at a pause of PAUSE s or more, after a comma, and never after a little word (it opens the
 * next page) nor inside a quote that a page holds (it moves to the next page whole); a word left alone is joined to its
 * neighbour unless a pause sets it apart. Filler words are dropped.
 */
function pagesOf(words, { words: max = 4, chars = 32, keep = new Set() } = {}) {
  const ws = (words || []).filter((w) => Number.isFinite(w.start) && Number.isFinite(w.end) && String(w.w || "").trim() && !FILLER.test(String(w.w).trim()));
  const pages = [], quotes = quotesOf(ws);
  let cur = [];
  const len = (list) => width(joinWords(list.map((x) => x.w)));
  for (const [i, w] of ws.entries()) {
    const prev = cur[cur.length - 1];
    // (where on this page the quote still open after the last word opened, -1 for none)
    const q = i ? cur.indexOf(ws[quotes[i - 1]]) : -1;
    const hard = prev && (END.test(prev.w) || w.start - prev.end >= PAUSE || (COMMA.test(prev.w) && cur.length >= 2 && q < 0));
    const full = prev && (cur.length >= max || len([...cur, w]) > chars || w.end - cur[0].start > PAGE_MAX_S);
    if (hard) { pages.push(cur); cur = []; }
    else if (full && q > 0) { pages.push(cur.slice(0, q)); cur = cur.slice(q); }
    else if (full) {
      const carry = [];
      // (a name runs on: "Instagram Reels" is one, never split across two pages; then the little words that lead it)
      while (cur.length > 1 && carry.length < 2 && named(cur[cur.length - 1].w) && named((carry[0] || w).w)) carry.unshift(cur.pop());
      while (cur.length > 1 && carry.length < 3 && little(FUNCTION_WORD, cur[cur.length - 1].w)) carry.unshift(cur.pop());
      pages.push(cur);
      cur = carry;
    }
    cur.push(w);
  }
  if (cur.length) pages.push(cur);
  // (a word alone, with no pause round it, joins the page it is said with)
  for (let i = 0; i < pages.length; i++) {
    const p = pages[i];
    if (p.length !== 1 || pages.length < 2) continue;
    const before = pages[i - 1], after = pages[i + 1];
    // (a slight word never stands alone, pause or not, unless it is a lifted word: a little word leads the phrase after
    // it; a hedge or an object pronoun stays with the phrase before it, unless a comma or a sentence closed that one; a word
    // that ends its sentence stays with it)
    if (!keep.has(p[0]) && little(WEAK, p[0].w)) {
      const back = before && (!after || END.test(p[0].w) || (!little(FUNCTION_WORD, p[0].w) && !STOP.test(before[before.length - 1].w)));
      if (back) before.push(p[0]); else after.unshift(p[0]);
      pages.splice(i--, 1);
      continue;
    }
    const apart = (!before || p[0].start - before[before.length - 1].end >= PAUSE) && (!after || after[0].start - p[0].end >= PAUSE);
    if (apart) continue;
    // (one word over the page's count at most; a little word leads the phrase after it, and no word joins across a comma)
    const intoBefore = before && !STOP.test(before[before.length - 1].w) && before.length <= max && !little(FUNCTION_WORD, p[0].w);
    const ends = END.test(p[0].w);
    if (intoBefore) { before.push(p[0]); pages.splice(i--, 1); } else if (after && after.length <= max && !ends) { after.unshift(p[0]); pages.splice(i--, 1); }
  }
  return pages.map((p, i) => ({ i, words: p, start: p[0].start, end: p[p.length - 1].end }));
}

// A caption page cleared by a cut this soon after it comes on is gone before it is read (Netflix's shortest event, 5/6 s).
const CAP_MIN_S = 5 / 6;
/**
 * CAPTION-BREAK lines for hf-kit's caption pages as a page shows them (`caps`: window.__caps, [{words: [{w, a, b}], end,
 * cut}]), a report, never a refusal (the kit pages by pagesOf; a builder moves only the cut): a page that closes no sentence
 * or clause and ends on a word that leans on the next, breaks between two words said as one phrase (under PAUSE apart), or
 * is cleared by a cut within CAP_MIN_S of coming on.
 */
function capNotes(caps) {
  const out = [], said = (ws) => joinWords(ws.map((x) => x.w));
  (caps || []).forEach((c, i) => {
    const last = c.words?.[c.words.length - 1], next = caps[i + 1]?.words?.[0];
    if (!last || !next || END.test(last.w) || COMMA.test(last.w)) return;
    const shown = c.end - c.words[0].a;
    const why = little(WEAK, last.w) ? `it ends on "${bare(last.w)}", a word that leans on the next`
      : next.a - last.b < PAUSE && !little(FUNCTION_WORD, next.w) ? `"${bare(last.w)}" and "${bare(next.w)}" are said ${Math.round((next.a - last.b) * 1000)} ms apart, one phrase (a break wants ${PAUSE} s)`
        : c.cut && shown < CAP_MIN_S ? `a cut clears it ${shown.toFixed(2)} s after it comes on (under ${CAP_MIN_S.toFixed(2)} s)` : "";
    if (why) out.push(`CAPTION-BREAK ${last.b.toFixed(2)} s: the caption breaks "${said(c.words.slice(-3))}" | "${said(caps[i + 1].words.slice(0, 3))}"${c.cut ? " at a cut" : ""}: ${why} (a report: move a cut off the phrase; the kit pages by the subtitler's rules)`);
  });
  return out;
}

// Caption contrast under this is a report: WCAG's large-text level (the ~58 px bold caption is large text).
const CAP_CONTRAST = 3;
// (a computed colour, rgb(), rgba() or color(srgb r g b / a), the first in the string: [r, g, b, alpha] 0-255, or null)
const rgbOf = (css) => {
  const m = /(rgba?|color)\(([^)]*)\)/.exec(String(css || ""));
  if (!m || (m[1] === "color" && !/^\s*srgb\s/.test(m[2]))) return null;
  const n = m[2].replace(/^\s*srgb\s+/, "").split(/[\s,/]+/).filter(Boolean).map(Number), k = m[1] === "color" ? 255 : 1;
  return n.length >= 3 && n.every(Number.isFinite) ? [n[0] * k, n[1] * k, n[2] * k, n[3] ?? 1] : null;
};
const lum = ([r, g, b]) => [r, g, b].map((v) => (v /= 255) <= 0.03928 ? v / 12.92 : ((v + 0.055) / 1.055) ** 2.4).reduce((s, v, i) => s + v * [0.2126, 0.7152, 0.0722][i], 0);
const hexOf = (c) => `#${c.slice(0, 3).map((v) => Math.round(v).toString(16).padStart(2, "0")).join("")}`;
/**
 * A caption line's contrast on its ground in frame `rgb` (rgb24, `w` x `h`): the ground is the median-luminance pixel of a
 * ring 8-24 px around the line `box` ([x, y, w, h] in the frame's px); `fg` the text's CSS colour, `shadow` its text-shadow
 * (a halo of 50% alpha or more under the glyphs: the better of the two grounds counts). { ratio, ground (hex), fg (hex) }, or
 * null for an unreadable colour or a ring off the frame.
 * shortcut: the ring leaves out the line box, not each glyph's box; measure inside the box between glyphs if a band's ground changes under the words.
 */
function capContrast(rgb, w, h, box, fg, shadow = "") {
  const f = rgbOf(fg), [x, y, bw, bh] = box.map(Math.round), px = [];
  if (!f) return null;
  for (let j = Math.max(0, y - 24); j < Math.min(h, y + bh + 24); j++) for (let i = Math.max(0, x - 24); i < Math.min(w, x + bw + 24); i++) {
    const d = Math.max(x - i, i - (x + bw - 1), y - j, j - (y + bh - 1));
    if (d >= 8) { const k = (j * w + i) * 3; px.push([rgb[k], rgb[k + 1], rgb[k + 2]]); }
  }
  if (!px.length) return null;
  const ground = px.map((c) => [lum(c), c]).sort((a, b) => a[0] - b[0])[px.length >> 1], lf = lum(f);
  const ratio = (a, b) => (Math.max(a, b) + 0.05) / (Math.min(a, b) + 0.05);
  const halo = rgbOf(shadow);
  return { ratio: Math.max(ratio(lf, ground[0]), halo?.[3] >= 0.5 ? ratio(lf, lum(halo)) : 0), ground: hexOf(ground[1]), fg: hexOf(f) };
}
/**
 * CAP-CONTRAST lines, a report, never a refusal: each caption page (`caps`, the page read's, with box, W, fg and shadow) on
 * the still showing it (`stills`: [{file, t}] beat seconds) under CAP_CONTRAST, the worst still a page.
 */
function contrastNotes(stills, caps) {
  const { ffmpegBytes, probe } = require("./util/media"), worst = new Map();
  for (const s of stills) {
    const c = (caps || []).find((p) => p.box && p.words?.length && p.words[0].a <= s.t && s.t < p.end);
    if (!c) continue;
    const { width: w, height: h } = probe(s.file), k = w / (c.W || w);
    const r = capContrast(ffmpegBytes(["-i", s.file, "-f", "rawvideo", "-pix_fmt", "rgb24", "-"]), w, h, c.box.map((v) => v * k), c.fg, c.shadow);
    if (r && r.ratio < CAP_CONTRAST && !(worst.get(c)?.ratio <= r.ratio)) worst.set(c, { ...r, t: s.t });
  }
  return [...worst.values()].map((r) => `CAP-CONTRAST ${r.t.toFixed(2)} s: ${r.ratio.toFixed(1)}:1, ${r.fg} on ground ~${r.ground} (under ${CAP_CONTRAST}:1; a report: the caption's colour, its shadow or --cap-top in look.css)`);
}

/**
 * The page's lines: one while it fits `chars` (a line's width in characters), else two cut where the second is no shorter
 * (a bottom-heavy pair, never a lone word on top), never inside a quote.
 */
function linesOf(words, lines, chars = 0) {
  const text = (ws) => joinWords(ws.map((w) => w.t ?? w.w));
  if (lines < 2 || words.length < 4 || width(text(words)) <= chars) return [words];
  const quotes = quotesOf(words.map((w) => ({ w: w.t ?? w.w })));
  let best = null;
  for (let cut = 2; cut <= words.length - 2; cut++) {
    const a = words.slice(0, cut), b = words.slice(cut);
    if (little(FUNCTION_WORD, a[a.length - 1].t ?? a[a.length - 1].w) || quotes[cut - 1] >= 0) continue;
    const d = text(b).length - text(a).length;
    const score = (d < 0 ? 3 * -d : d) + (COMMA.test(a[a.length - 1].t ?? a[a.length - 1].w) ? -4 : 0);
    if (!best || score < best.score) best = { score, a, b };
  }
  return best ? [best.a, best.b] : [words];
}

// ---- what the film shows under the words ---------------------------------------------------------------------------

const LUMA_FPS = 5;
/** The film's frames at a tenth of its size, LUMA_FPS a second: { fps, w, h, frames: [grey Uint8Array], rgb: [RGB Uint8Array] }. */
function lumaOf(film, F) {
  const w = Math.round(F.w / 10), h = Math.round(F.h / 10);
  const r = spawnSync("ffmpeg", ["-v", "error", "-i", film, "-vf", `fps=${LUMA_FPS},scale=${w}:${h}:force_original_aspect_ratio=decrease,pad=${w}:${h}:(ow-iw)/2:(oh-ih)/2,format=rgb24`, "-f", "rawvideo", "-"], { maxBuffer: 1 << 30, timeout: 10 * 60 * 1000, windowsHide: true });
  if (r.status !== 0 || !r.stdout?.length) throw new Error(`the film's frames could not be read (${String(r.stderr || r.error?.message || "").slice(0, 160)})`);
  const frames = [], rgb = [], n = w * h;
  for (let k = 0; (k + 1) * 3 * n <= r.stdout.length; k++) {
    const c = r.stdout.subarray(k * 3 * n, (k + 1) * 3 * n), g = new Uint8Array(n);
    for (let i = 0; i < n; i++) g[i] = Math.round(0.2126 * c[3 * i] + 0.7152 * c[3 * i + 1] + 0.0722 * c[3 * i + 2]);
    frames.push(g);
    rgb.push(c);
  }
  return { fps: LUMA_FPS, w, h, frames, rgb };
}

const lin = (c) => { const x = c / 255; return x <= 0.04045 ? x / 12.92 : ((x + 0.055) / 1.055) ** 2.4; };
const LIN = Array.from({ length: 256 }, (_, i) => lin(i));
const hexLum = (hex) => { const n = parseInt(hex.slice(1), 16); return 0.2126 * lin(n >> 16) + 0.7152 * lin((n >> 8) & 255) + 0.0722 * lin(n & 255); };
const chroma = (hex) => { const n = parseInt(hex.slice(1), 16), c = [n >> 16, (n >> 8) & 255, n & 255]; return Math.max(...c) - Math.min(...c); };
// A ground whose mean step between neighbouring pixels (under()) passes this is textured: letters, stripes, foliage.
const EDGE_BUSY = 0.018;
const hueOf = (r, g, b) => {
  const mx = Math.max(r, g, b), d = mx - Math.min(r, g, b);
  const h = d === 0 ? 0 : mx === r ? ((g - b) / d) % 6 : mx === g ? (b - r) / d + 2 : (r - g) / d + 4;
  return { h: (h * 60 + 360) % 360, s: mx ? d / mx : 0 };
};
/**
 * Whether colour `hex` sits on its own hue: 15% or more of the ground under it (`hues`, under()) saturated within
 * about 30 degrees of it, and those pixels under 4.5:1 from it (a dark red curtain under amber is no clash).
 */
function nearHue(hex, hues) {
  const n = parseInt(hex.slice(1), 16), a = hueOf(n >> 16, (n >> 8) & 255, n & 255);
  if (a.s < 0.25 || !hues) return false;
  const near = [11, 0, 1].map((d) => (Math.round(a.h / 30) + d) % 12);
  const count = near.reduce((s, b) => s + hues.bins[b], 0), lum = near.reduce((s, b) => s + hues.lum[b], 0) / Math.max(1, count);
  return count / Math.max(1, hues.n) >= 0.15 && contrast(hexLum(hex), lum) < 4.5;
}
const contrast = (a, b) => (Math.max(a, b) + 0.05) / (Math.min(a, b) + 0.05);

/** The picture under `rect` ({x, y, w, h} frame px) at `t`: { mean, p10, p90, busy, edge, hues }, luminance linear (p10 and p90 its 15th and 85th percentiles: a speck is not the ground). */
function under(luma, F, rect, t) {
  const f = luma.frames[Math.max(0, Math.min(luma.frames.length - 1, Math.round(t * luma.fps)))];
  if (!f) return { mean: 0, p10: 0, p90: 0, busy: 0, edge: 0, hues: null };
  const sx = luma.w / F.w, sy = luma.h / F.h, vals = [];
  const x0 = Math.max(0, Math.floor(rect.x * sx)), x1 = Math.min(luma.w - 1, Math.ceil((rect.x + rect.w) * sx));
  const y0 = Math.max(0, Math.floor(rect.y * sy)), y1 = Math.min(luma.h - 1, Math.ceil((rect.y + rect.h) * sy));
  // (edge: the mean step between neighbouring pixels, 0..1: letters, stripes and texture under the words; hues: its
  // saturated pixels by hue, in 12 bins of 30 degrees, for an accent that would sit on its own hue)
  const c = luma.rgb?.[luma.frames.indexOf(f)], bins = new Array(12).fill(0), hl = new Array(12).fill(0);
  let edge = 0, steps = 0;
  for (let y = y0; y <= y1; y++) for (let x = x0; x <= x1; x++) {
    const i = y * luma.w + x;
    vals.push(LIN[f[i]]);
    if (x < x1) { edge += Math.abs(f[i + 1] - f[i]); steps++; }
    if (y < y1) { edge += Math.abs(f[i + luma.w] - f[i]); steps++; }
    if (c) { const h = hueOf(c[3 * i], c[3 * i + 1], c[3 * i + 2]); if (h.s >= 0.25 && Math.max(c[3 * i], c[3 * i + 1], c[3 * i + 2]) > 40) { const k = Math.round(h.h / 30) % 12; bins[k]++; hl[k] += LIN[f[i]]; } }
  }
  if (!vals.length) return { mean: 0, p10: 0, p90: 0, busy: 0, edge: 0, hues: null };
  vals.sort((a, b) => a - b);
  const q = (p) => vals[Math.min(vals.length - 1, Math.floor(p * vals.length))];
  const mean = vals.reduce((a, b) => a + b, 0) / vals.length;
  return { mean, p10: q(0.15), p90: q(0.85), busy: q(0.85) - q(0.15), edge: steps ? edge / steps / 255 : 0, hues: c ? { bins, lum: hl, n: vals.length } : null };
}

/**
 * The person on camera at `t` from the masks (lib/util/person.js), in frame px: { body, head } boxes {x, y, w, h}, or
 * null. The head is the top of the body down to where it widens into the shoulders (or 1.3 head widths).
 */
function personAt(masks, F, t) {
  if (!masks?.data?.length) return null;
  const m = masks.data[Math.max(0, Math.min(masks.data.length - 1, Math.round((t * 30) / masks.every)))];
  const n = masks.size, cw = F.w / n, ch = F.h / n;
  const rows = [];
  let count = 0;
  for (let y = 0; y < n; y++) {
    let a = -1, b = -1;
    for (let x = 0; x < n; x++) if (m[y * n + x]) { if (a < 0) a = x; b = x; count++; }
    rows.push(a < 0 ? null : [a, b]);
  }
  if (count < 0.01 * n * n) return null;
  const top = rows.findIndex(Boolean), bottom = n - 1 - [...rows].reverse().findIndex(Boolean);
  const span = (r0, r1) => { let a = n, b = -1; for (let y = r0; y <= r1; y++) if (rows[y]) { a = Math.min(a, rows[y][0]); b = Math.max(b, rows[y][1]); } return [a, b]; };
  const [bx0, bx1] = span(top, bottom);
  // (the head runs from the crown down to the neck: the rows narrow under the widest one (the chin), and the head ends
  // at the narrowest once the shoulders widen again; shoulders that jump out with no neck between end it too, and so
  // does a height of 1.5 head widths)
  // (each row's run joined to the one above it from the crown down: a lamp or a hand beside the head is not the head)
  const runs = (y) => { const r = []; for (let x = 0, s = -1; x <= n; x++) { const on = x < n && m[y * n + x]; if (on && s < 0) s = x; if (!on && s >= 0) { r.push([s, x - 1]); s = -1; } } return r; };
  const head = [];
  for (let y = top, seg = null; y <= bottom; y++) {
    const r = seg ? runs(y).filter(([a, b]) => a <= seg[1] + 1 && b >= seg[0] - 1) : runs(y).sort((p, q) => q[1] - q[0] - (p[1] - p[0])).slice(0, 1);
    seg = r.length ? [Math.min(...r.map((x) => x[0])), Math.max(...r.map((x) => x[1]))] : null;
    head[y] = seg;
    if (!seg) break;
  }
  let end = bottom, widest = 0, neck = Infinity, neckAt = -1;
  for (let y = top; y <= bottom; y++) {
    if (!head[y]) { end = y - 1; break; }
    const w = head[y][1] - head[y][0] + 1;
    if (neckAt < 0 && y > top + 1 && w > 1.6 * widest) { end = y - 1; break; }
    if (neckAt >= 0 && w > 1.3 * neck) { end = neckAt; break; }
    if (w < 0.9 * widest && w < neck) { neck = w; neckAt = y; }
    if (neckAt < 0) widest = Math.max(widest, w);
    if (y - top >= 3 && (y - top + 1) * ch >= 1.5 * widest * cw) { end = y; break; }
  }
  const hx0 = Math.min(...head.slice(top, end + 1).map((s) => s[0])), hx1 = Math.max(...head.slice(top, end + 1).map((s) => s[1]));
  // (a body cut by the frame's top has no head in shot: a person's head is never the frame's edge)
  const headless = top === 0;
  const box = (x0, x1, y0, y1) => ({ x: x0 * cw, y: y0 * ch, w: (x1 - x0 + 1) * cw, h: (y1 - y0 + 1) * ch });
  // (the share of a frame rect the person covers: what a page beside them may not sit on)
  const covers = (r) => {
    const x0 = Math.max(0, Math.floor(r.x / cw)), x1 = Math.min(n - 1, Math.floor((r.x + r.w) / cw)), y0 = Math.max(0, Math.floor(r.y / ch)), y1 = Math.min(n - 1, Math.floor((r.y + r.h) / ch));
    let on = 0, all = 0;
    for (let y = y0; y <= y1; y++) for (let x = x0; x <= x1; x++) { on += m[y * n + x] ? 1 : 0; all++; }
    return all ? on / all : 0;
  };
  return { body: box(bx0, bx1, top, bottom), head: headless ? null : box(hx0, hx1, top, end), covers };
}

const overlap = (a, b, pad = 0) => a && b && a.x < b.x + b.w + pad && b.x < a.x + a.w + pad && a.y < b.y + b.h + pad && b.y < a.y + a.h + pad;

// ---- style, place, ink ------------------------------------------------------------------------------------------------

/**
 * The fields a page has when the plan and the brand name none (size in px at 1080 wide: 60 on the reel, 44 = 16 pt
 * elsewhere, one line): read from the film (its cast, its accent) and THE TARGET's measured captions. The look
 * itself is never defaulted: the words cut in as said, flat and unlifted, until the plan says how they arrive, what they
 * are made of and which they lift. `fonts`: the film's cast (hfguard castOf, the brand's faces first); none, no face.
 */
function defaultsOf({ fonts = [], accent = brand.accent(), target = {}, F = frameOf() } = {}) {
  // (the brand's text face leads: its voice, then the cast's text face, then its first)
  const textFace = brand.faces().find((f) => f.key === "text")?.family || fonts.find((f) => faceOf(f)?.tier === "text") || fonts.find(faceOf);
  return { face: textFace, weight: faceOf(textFace)?.axes?.wght ? 560 : undefined, width: 100, size: F.reel ? 60 : 44, case: "sentence", leading: 1.08, colour: "auto", accent: HEX.test(accent || "") ? accent : "auto", legibility: "auto", place: "auto", align: "auto", words: 4, lines: F.reel ? 2 : 1, trim: 0.75, entry: "cut", active: "none", emphasis: { words: [], by: [] }, fill: "flat", outline: "none", layers: 0, behind: false, ...target };
}
/**
 * The captions THE TARGET's own words are set in, as measured on it (the library entry's meta.json `captions`: words a page
 * and place, scripts/gold-intake.js; each field checked as a plan's): the defaults of the pages the plan and the brand
 * name nothing for. {} with no target or none measured.
 */
function targetCaptions() {
  try {
    const slug = require("./filmBar").target()?.slug;
    return slug ? planOf(require("./library").film(slug)?.captions).plan : {};
  } catch {
    return {};
  }
}
// Tracking by size (the rulebook: tighter as larger), when the plan sets none.
const trackFor = (px) => (px >= 120 ? -0.028 : px >= 60 ? -0.008 : 0.004);

/** The page's style: the defaults, the plan, the beat it starts in, the brand's lock over all. */
function styleAt(t, { defaults, plan, lock }) {
  const beat = (plan.beats || []).find((b) => t >= b.from && t < b.to) || {};
  const { beats, css, js, ...reel } = plan;
  const { from, to, ...over } = beat;
  return { ...defaults, ...reel, ...over, ...lock };
}

/**
 * Light and dark ink for `palette` (the film's: lightest and darkest of it), the plain pair without one. The film's grade
 * ({white, black}, src/look.ts GRADE) is what its white and black are: the captions are laid over the graded picture, so they
 * take the grade's white and black and sit in its world, never a pure #FFFFFF over a graded film.
 */
function inks(palette = [], grade = null) {
  const hexes = palette.filter((c) => HEX.test(c));
  const byLum = [...hexes].sort((a, b) => hexLum(a) - hexLum(b));
  const light = (HEX.test(grade?.white) && hexLum(grade.white) > 0.6 ? grade.white : null) || byLum.reverse().find((c) => hexLum(c) > 0.75) || "#F5F3EE";
  const dark = (HEX.test(grade?.black) && hexLum(grade.black) < 0.05 ? grade.black : null) || [...hexes].sort((a, b) => hexLum(a) - hexLum(b)).find((c) => hexLum(c) < 0.03) || "#101010";
  return { light, dark };
}

const KEY_SCALE = 1.9;
/** Rough size of a page set in `style` inside width `w`: its lines' px height and its widest line's px width. */
function sizeOf(lines, style, k) {
  const px = style.size * k, adv = 0.5 * (style.width || 100) / 100;
  const scale = (line) => (line.key ? style.emphasis?.scale || KEY_SCALE : 1);
  const gaps = gapsOf(lines, style, k);
  // (a line the kit opens, or a key line it locks to the line above, adds what its spacing differs from the plan's)
  const extra = gaps.reduce((n, g) => n + g.set - g.planned, 0);
  return { h: lines.reduce((n, l) => n + px * scale(l) * style.leading, 0) + extra, w: Math.max(...lines.map((l) => width(joinWords(l.words.map((x) => x.t))) * px * adv * scale(l))), gaps };
}

// The ink gap between two lines, as a share of the upper line's size: the kit (captionKit.js fit) sets a key line exactly
// this far under the running line and opens any other pair of lines closer than it.
const LINE_GAP = 0.2;
/** Where a line's ink reaches above and below its baseline, in em of its face (its metrics and the letters it has). */
function inkOf(text, face) {
  const m = metricsOf(face);
  return { top: /[bdfhklt]/.test(text) ? Math.max(1.04 * m.cap, m.x) : /[A-Z0-9]/.test(text) ? m.cap : m.x, bottom: /[gjpqyQ,;]/.test(text) ? 0.85 * m.desc : 0 };
}
/**
 * Each pair of lines' ink gap in px ({at: the lower line's index, planned, set, min}): planned is what the plan's leading
 * leaves (a line box `leading` x its size, the baseline where its face's ascender and descender centre it), set what the
 * kit draws (a key line locked at the minimum, any other opened to it).
 */
function gapsOf(lines, style, k) {
  const px = style.size * k, em = style.emphasis || {};
  const spec = lines.map((l) => {
    const face = l.key ? em.face || style.face : style.face, s = px * (l.key ? em.scale || KEY_SCALE : 1);
    return { face, s, L: l.key ? 0.95 : style.leading, ink: inkOf(joinWords(l.words.map((x) => x.t)), face), m: metricsOf(face) };
  });
  return spec.slice(1).map((b, i) => {
    const a = spec[i];
    const base = (a.L * a.s - (a.m.asc - a.m.desc) * a.s) / 2 + (b.L * b.s + (b.m.asc - b.m.desc) * b.s) / 2;
    const planned = base - a.ink.bottom * a.s - b.ink.top * b.s, min = LINE_GAP * a.s;
    return { at: i + 1, planned, set: lines[i + 1].key ? min : Math.max(planned, min), min };
  });
}

/**
 * Where a page goes for its place mode (frame px: {x, y, w, anchor, align}); `who` the person on camera, or null.
 * `beside`: in the side the subject leaves wider, level with the chin, aligned away from the subject.
 */
function placeOf(mode, style, who, F, size) {
  const S = F.safe, m = Math.round(0.04 * F.w);
  const band = () => ({ x: S.left, w: S.right - S.left, y: F.captions.bottom - F.caption.lift, anchor: "bottom", align: style.align === "auto" ? "center" : style.align });
  if (mode === "band") return band();
  if (mode === "top") return { x: S.left, w: S.right - S.left, y: S.top + m, anchor: "top", align: style.align === "auto" ? "center" : style.align };
  if (mode === "middle") return { x: S.left, w: S.right - S.left, y: Math.round((S.top + S.bottom) / 2 - size.h / 2), anchor: "top", align: style.align === "auto" ? "center" : style.align };
  if (mode === "box" && style.box) return { x: style.box[0], y: style.box[1], w: style.box[2], anchor: "top", align: style.align === "auto" ? "left" : style.align };
  if (mode === "beside" && who?.head) {
    // the open side of the head, level with it down to the chest, where the person covers (almost) none of the page
    const h = who.head, chin = h.y + 0.8 * h.h;
    let best = null;
    for (const side of ["right", "left"]) {
      const x = side === "right" ? h.x + h.w + m : S.left, w = side === "right" ? S.right - x : h.x - m - S.left;
      if (w < Math.max(0.3 * Math.min(F.w, F.h), 0.5 * size.w)) continue;
      for (let y = Math.max(S.top + m, h.y); y + size.h <= S.bottom - m && y <= h.y + 2 * h.h; y += Math.round(F.h / 64)) {
        const r = { x, y, w, h: size.h };
        if (who.covers(r) > 0.03) continue;
        const score = w / F.w - Math.abs(y + size.h / 2 - chin) / F.h;
        if (!best || score > best.score) best = { score, x, w, y, side };
      }
    }
    if (!best) return null;
    return { x: Math.round(best.x), w: Math.round(best.w), y: Math.round(best.y), anchor: "top", align: style.align === "auto" ? (best.side === "right" ? "left" : "right") : style.align };
  }
  return mode === "beside" ? null : band();
}

/** The page's rect as drawn (anchor resolved), from its place and its rough size. */
const rectOf = (box, size) => {
  const w = Math.min(box.w, size.w), x = box.align === "right" ? box.x + box.w - w : box.align === "center" ? box.x + (box.w - w) / 2 : box.x;
  return { x, y: box.anchor === "bottom" ? box.y - size.h : box.y, w, h: size.h };
};

/**
 * Ink and legibility for a page over the picture `bg` (under()): the plan's colour, or the light or dark ink that reads
 * best; the plan's legibility, or "auto": a soft shadow where the ink alone clears `need` (4.5:1; 7:1 on a busy ground or under a bar) on a calm picture, else a
 * local scrim as strong as it takes, a box only when no scrim will do. Returns { ink, halo, legibility, scrim, dim, boxc, ratio }.
 */
function inkFor(style, bg, { light, dark }, need = 4.5) {
  const worst = (inkL) => Math.min(contrast(inkL, bg.p10), contrast(inkL, bg.p90));
  // (a blend sets white ink in difference: it reads as the picture's own negative under it)
  const ink = style.legibility === "blend" ? "#FFFFFF" : style.colour !== "auto" ? style.colour : worst(hexLum(light)) >= worst(hexLum(dark)) ? light : dark;
  const L = hexLum(ink), isLight = L > 0.4;
  const halo = isLight ? "0,0,0" : "255,255,255";
  // what the eye reads the ink against once the treatment is under it
  const behind = (way, a) => {
    if (way === "stroke") return isLight ? 0 : 1;
    if (way === "box") return hexLum(isLight ? dark : light);
    const k = way === "scrim" ? a : way === "dim" ? 1 - a : way === "shadow" ? 0.1 : 0;
    // (a dark scrim pulls the picture down to black, a light one up to white)
    const pull = (v) => (isLight ? v * (1 - k) : v + (1 - v) * k);
    return isLight ? pull(bg.p90) : pull(bg.p10);
  };
  const ratio = (way, a = 0) => (way === "blend" ? contrast(1 - bg.mean, bg.mean) : contrast(L, behind(way, a)));
  let way = style.legibility, a = 0;
  if (way === "auto") {
    if (ratio("shadow") >= need && bg.busy < 0.35) way = "shadow";
    else {
      for (a = 0.3; a <= 0.85 && ratio("scrim", a) < need; a += 0.05);
      way = a <= 0.85 ? "scrim" : "box";
    }
  } else if (way === "scrim" || way === "dim") for (a = 0.3; a < 0.8 && ratio(way, a) < need; a += 0.05);
  return { ink, halo, legibility: way, scrim: way === "scrim" ? Number(a.toFixed(2)) : 0, dim: way === "dim" ? Number((1 - a).toFixed(2)) : 1, boxc: isLight ? dark : light, ratio: Number(ratio(way, a).toFixed(2)) };
}

const plainWord = (w) => bare(w).toLowerCase().normalize("NFKD").replace(/[̀-ͯ]/g, "").replace(/['’]/g, "");
/** Indices of `words` inside one of `phrases` (each matched whole, word by word). */
function emphasised(words, phrases) {
  const out = new Set(), said = words.map((w) => plainWord(w.w));
  for (const ph of phrases || []) {
    const p = String(ph).split(/\s+/).map(plainWord).filter(Boolean);
    for (let i = 0; p.length && i + p.length <= said.length; i++) if (p.every((x, j) => said[i + j] === x)) p.forEach((_, j) => out.add(i + j));
  }
  return out;
}
const cased = (w, c) => (c === "upper" ? w.toUpperCase() : c === "lower" ? w.replace(/\b(?![A-Z]{2,}\b|I\b)\w+/g, (x) => x.toLowerCase()) : w);

// ---- the lines the film already shows -----------------------------------------------------------------------------

// A page is left out when this share of its content words is in type the film sets over most of the page's span.
const SHOWN_SHARE = 0.8;
const NUMBERS = new Map(Object.entries({ zero: 0, one: 1, two: 2, three: 3, four: 4, five: 5, six: 6, seven: 7, eight: 8, nine: 9, ten: 10, eleven: 11, twelve: 12, thirteen: 13, fourteen: 14, fifteen: 15, sixteen: 16, seventeen: 17, eighteen: 18, nineteen: 19, twenty: 20, thirty: 30, forty: 40, fifty: 50, sixty: 60, seventy: 70, eighty: 80, ninety: 90 }).map(([w, n]) => [w, String(n)]));
const SCALES = { hundred: 100, thousand: 1e3, million: 1e6, billion: 1e9 };
/** A word's plain tokens: lower case, no accents, quotes or signs ("$270" is "270", "2,000" is "2000"), a number word its digits ("Two" is "2"), a spaceless script's run cut into its words. */
const plainTokens = (t) => String(t ?? "").toLowerCase().normalize("NFKD").replace(/[̀-ͯ]/g, "").replace(/['’‘`]/g, "").replace(/(?<=\d),(?=\d{3}(?!\d))/g, "").replace(/[^\p{L}\p{N}]+/gu, " ").trim().split(" ").filter(Boolean).flatMap((w) => spacelessWords(w)).map((w) => NUMBERS.get(w) ?? w);
/** `list` ([{t, from, to}]) with a spoken compound number as one token ("two thousand" is "2000", "twenty five" is "25"), spanning its words' times. */
function composeNumbers(list) {
  const out = [];
  for (const e of list) {
    const prev = out[out.length - 1];
    if (SCALES[e.t] && /^\d+$/.test(prev?.t || "")) out[out.length - 1] = { t: String(Number(prev.t) * SCALES[e.t]), from: prev.from, to: e.to };
    else if (SCALES[e.t]) out.push({ ...e, t: String(SCALES[e.t]) });
    else if (/^[1-9]$/.test(e.t) && /^[2-9]0$/.test(prev?.t || "")) out[out.length - 1] = { t: String(Number(prev.t) + Number(e.t)), from: prev.from, to: e.to };
    else out.push(e);
  }
  return out;
}
/** The plain words of a text (plainTokens, spoken compound numbers composed). */
const plainWords = (t) => composeNumbers(plainTokens(t).map((w) => ({ t: w }))).map((e) => e.t);
/**
 * The film's own type on its clock: its sidecar's typeCells rows and its HyperFrames page beats' texts.json (in the
 * workspace the film's out/ sits in), [{text, from, to, box?, px?}] ([] with none).
 */
function typeRowsOf(sidecar) {
  let side = {};
  try { side = JSON.parse(fs.readFileSync(sidecar, "utf8")) || {}; } catch { return []; }
  // (a page beat draws its words into its own frames and logs none in the sidecar)
  const work = path.resolve(path.dirname(sidecar), "..");
  const pages = (Array.isArray(side.timeline) ? side.timeline : [])
    .filter((e) => !e?.layer && typeof e?.id === "string" && Number.isFinite(e?.start) && Number.isFinite(e?.end) && /^(example-)?hyperframes(-|\.|$)/i.test(String(e.scene || "").trim()))
    .flatMap((e) => (hfTexts(work, e.id) || []).map((r) => ({ ...r, from: e.start + r?.from, to: Math.min(e.end, e.start + r?.to) })));
  return [...(Array.isArray(side.typeCells) ? side.typeCells.map((r) => ({ ...r, px: r?.px ?? r?.size })) : []), ...pages].filter((r) => typeof r?.text === "string" && Number.isFinite(r.from) && Number.isFinite(r.to));
}
/** The film's own type as the captions read it (typeRowsOf): [{text, words: Set of plain words, from, to}]. */
const shownRows = (sidecar) => typeRowsOf(sidecar).map((r) => ({ text: r.text, words: new Set(plainWords(r.text)), from: r.from, to: r.to }));
/** True when SHOWN_SHARE of the page's content words are in type that is up while each is spoken, or HOLD s after (a page of function words alone is never shown). */
function shownType(page, rows) {
  const words = composeNumbers(page.flatMap((w) => plainTokens(w.w).map((t) => ({ t, from: w.start, to: w.end })))).filter((e) => !FUNCTION_WORD.test(e.t));
  if (!words.length || !rows.length) return false;
  // (a page lands its word on the voice, a beat behind: type up within HOLD s after the word is said shows it)
  const up = (e) => rows.some((r) => r.words.has(e.t) && Math.min(r.to, e.to + HOLD) - Math.max(r.from, e.from) > 0.05);
  return words.filter(up).length >= SHOWN_SHARE * words.length;
}
/** The number (from 1) of the line that closes `storyboard`'s film when its form ends on a card of its own (forms.js `ends`), else 0: the captions stop where that line starts. */
const closeOf = (storyboard) => (require("./forms").FORMS[storyboard?.form]?.ends && Array.isArray(storyboard?.scenes) ? storyboard.scenes.length : 0);

// ---- the whole set ------------------------------------------------------------------------------------------------------

/** A caption look as a few words, for telling one reel's from another's: face family, case, legibility, entry, emphasis, place, fill, outline. */
function signature(style) {
  const fam = String(style.face || "").replace(/[-\d]+$/, "").replace(/Italic$/, "");
  return [fam, style.case, style.legibility, style.entry, [...(style.emphasis?.by || [])].sort().join("+"), style.place, style.fill || "flat", style.outline || "none"].join("|");
}
const RECENT = 3;
const CPS_MAX = 20;

/** Runs of three pages ([{from, to, chars}]) read faster than CPS_MAX: [{from, to, cps}], none overlapping. */
function fastRuns(pages) {
  const fast = [];
  for (let i = 0; i + 2 < pages.length; i++) {
    const run = pages.slice(i, i + 3), cps = run.reduce((n, p) => n + p.chars, 0) / Math.max(0.5, run[2].to - run[0].from);
    if (cps > CPS_MAX && !fast.some((f) => run[0].from < f.to)) fast.push({ from: run[0].from, to: run[2].to, cps });
  }
  return fast;
}

// The words a subtitler cuts first from a fast line, in order (TRIMS): the slips (a word or two said twice, "you know",
// "I mean", "kind of"), the hedges ("just", "really", "I think"), the openers that start a clause ("and", "so", "well"),
// then the words the line reads the same without (a "that" before its clause's subject, a "here" before a preposition).
// Never a lifted word, a negation, a number, nor a word that ends a sentence.
const SLIPS = [["you", "know"], ["i", "mean"], ["kind", "of"], ["sort", "of"], ["you", "see"]];
const HEDGES = [["i", "think"], ["i", "guess"], ["i", "believe"]];
const HEDGE = /^(just|really|very|actually|basically|literally|totally|pretty|quite|simply|definitely|certainly|kinda|sorta|honestly|obviously)$/i;
// Epistemic qualifiers (probably, maybe, perhaps): trimming one strengthens the claim the captions state
// ("this probably lowers cost" burned as "this lowers cost"), so they are never trim candidates.
const EPISTEMIC = /^(probably|maybe|perhaps)$/i;
const OPENER = /^(and|but|so|well|now|cause|because|like|okay|ok|yeah|oh|then)$/i;
const SUBJECT = /^(i|we|you|they|he|she|it|this|these|those|there|people)$/;
const PREPOSITION = /^(in|on|at|from|with|by|inside|outside|across|over|under)$/;
const NEVER = /^(no|not|never|nothing|none|nobody|nor|cannot|without)$|n['’]t$|\d/i;
const NUMBER = /^(zero|one|two|three|four|five|six|seven|eight|nine|ten|eleven|twelve|twenty|thirty|forty|fifty|sixty|seventy|eighty|ninety|hundred|thousand|million|billion|half|first|second|third|once|twice)$/i;
const pair = (list, w, next) => list.some((s) => s[0] === w && s[1] === next);
// Per class: how many words to cut at word i (0 none), from its plain form, the next ones and whether a clause starts there.
const TRIMS = [
  ({ w, n1, n2, n3 }) => (pair(SLIPS, w, n1) ? 2 : n1 === w ? 1 : n1 && n2 === w && n3 === n1 ? 2 : 0),
  ({ w, n1 }) => (pair(HEDGES, w, n1) ? 2 : HEDGE.test(w) ? 1 : 0),
  ({ w, opens }) => (OPENER.test(w) && opens ? 1 : 0),
  ({ w, n1 }) => ((w === "that" && SUBJECT.test(n1 || "")) || ((w === "here" || w === "there") && PREPOSITION.test(n1 || "")) ? 1 : 0),
];
/**
 * `words` with the slightest ones cut inside the fast `runs`: one class of TRIMS a call, at most `room` words; `keep`
 * (the lifted words) never cut. Returns the words kept.
 */
function trimRuns(words, runs, cls, room, keep) {
  const cut = new Set();
  const can = (i) => i < words.length && !keep.has(words[i]) && !cut.has(i) && !NEVER.test(bare(words[i].w)) && !NUMBER.test(bare(words[i].w)) && !EPISTEMIC.test(bare(words[i].w)) && !/[.!?…]["”’)\]]*$/.test(words[i].w);
  const plain = (i) => words[i] && plainWord(words[i].w);
  for (const r of runs) {
    for (let i = 0; i < words.length && room > 0; i++) {
      if (words[i].start < r.from - 0.05 || words[i].start >= r.to) continue;
      const opens = i === 0 || words[i].start - words[i - 1].end >= PAUSE || /[,;:.!?—]["”’)\]]*$/.test(words[i - 1].w);
      const k = TRIMS[cls]({ w: plain(i), n1: plain(i + 1), n2: plain(i + 2), n3: plain(i + 3), opens });
      if (k && k <= room && Array.from({ length: k }, (_, j) => can(i + j)).every(Boolean)) { for (let j = 0; j < k; j++) cut.add(i + j); room -= k; }
    }
  }
  return words.filter((_, i) => !cut.has(i));
}

/**
 * Every page of the narration set: { pages, notes (fixes the agent makes), info (what the factory resolved itself), signature }. `words` the voice's [{w, start, end, scene?}]; `plan`
 * the agent's (planOf'd); `luma` (lumaOf) and `masks` (person.masks) the film's own pixels; `look` {fonts, palette}
 * the film's; `recents` the last reels' caption plans; `lock` the brand's fields (channel.captions); `scenes`/`said`
 * skip what the film already shows; `seconds` the film's length.
 */
function setCaptions({ words: said, plan = {}, luma, masks = null, look = {}, recents = [], lock = { ...require("./seriesFormat").get().signature.captions, ...(config.channel.captions || {}) }, type = [], close = 0, seconds, F = frameOf() }) {
  const words = splitSpaceless(said);
  const defaults = defaultsOf({ fonts: look.fonts || [], target: targetCaptions(), F });
  // (the close card carries its own words: no page starts at or after the close line's first word)
  const closeAt = close ? Math.min(Infinity, ...words.filter((w) => Number(w.scene) >= close).map((w) => w.start)) : Infinity;
  // (the brand's lock holds the look's fields; beats and code are a film's own)
  const { beats: _b, css: _c, js: _j, ...held } = planOf(lock).plan;
  const ctx = { defaults, plan, lock: held };
  const ink = inks(look.palette || [], look.grade);
  const reel = styleAt(-1, { ...ctx, plan: { ...plan, beats: [] } });
  // (notes ask the agent for a fix; info says what the factory already resolved itself)
  const notes = [], info = [];
  if (!reel.face) notes.push("the captions: no face: this film's faces are not cast (src/look.ts TYPE) and the plan names none (captions.face): cast them from the film's content");
  const lifts = new Map();
  const liftOf = (phrases) => {
    const k = JSON.stringify(phrases || []);
    if (!lifts.has(k)) lifts.set(k, new Set([...emphasised(words, phrases)].map((i) => words[i])));
    return lifts.get(k);
  };
  // (a lifted word may stand alone on its page; any other little word never does)
  const keep = liftOf([reel, ...(plan.beats || [])].flatMap((b) => b.emphasis?.words || []));
  // pages are grouped with the style of the second they start in (a beat may set fewer words or one line)
  const paginate = (ws) => {
    const grouped = [];
    for (const p of pagesOf(ws, { words: reel.words, chars: reel.lines * Math.floor((0.8 * (F.safe.right - F.safe.left)) / (reel.size * F.k * 0.5)), keep })) {
      const st = styleAt(p.start, ctx);
      if (st.words < reel.words && p.words.length > st.words) grouped.push(...pagesOf(p.words, { words: st.words, chars: 99, keep }));
      else grouped.push(p);
    }
    // (a clause the film's type already shows is left out whole, never page by page: no fragment of it stands alone)
    const clauses = [];
    for (const p of grouped) {
      if (!clauses.length || CLAUSE.test(clauses[clauses.length - 1].at(-1).words.at(-1).w)) clauses.push([]);
      clauses[clauses.length - 1].push(p);
    }
    const dropped = clauses.filter((c) => shownType(c.flatMap((p) => p.words), type));
    const shown = new Set(dropped.flat());
    return { pages: grouped.filter((p) => p.start < closeAt - 1e-6 && !shown.has(p)), dropped: dropped.map((c) => c.flatMap((p) => p.words)) };
  };
  const span = (list, n) => ({ from: Math.max(0, list[n].start - 0.04), to: Math.min(list[n + 1] ? list[n + 1].start - 0.04 : Infinity, list[n].end + HOLD, seconds ?? Infinity) });
  // (a fast run sheds its slightest words, the way a subtitler edits a fast speaker (TRIMS: slips, hedges, openers, then
  // words it reads the same without),
  // never below the plan's trim of its words; the note comes only when that is not enough)
  let ws = words;
  for (let cls = 0; cls < TRIMS.length; cls++) {
    const list = paginate(ws).pages, runs = fastRuns(list.map((p, n) => ({ ...span(list, n), chars: joinWords(p.words.map((w) => w.w)).length })));
    if (!runs.length) break;
    ws = trimRuns(ws, runs, cls, Math.floor((1 - reel.trim) * words.length) - (words.length - ws.length), keep);
  }
  const left = new Set(ws), trimmed = words.filter((w) => !left.has(w));
  if (trimmed.length) info.push(`the captions: ${trimmed.length} of ${words.length} words left off the pages where the voice runs over ${CPS_MAX} characters a second (${[...new Set(trimmed.map((w) => plainWord(w.w)))].slice(0, 8).join(", ")}); captions.trim 1 keeps every word`);
  const { pages: shown, dropped } = paginate(ws);
  const out = [];
  let prev = null;
  const faced = { every: [], moved: [] }, tight = { at: [], leading: 0 };
  const staged = [];
  shown.forEach((p, n) => {
    const style = styleAt(p.start, ctx);
    style.tracking ??= trackFor(style.size * F.k);
    const { from, to } = span(shown, n);
    if (to - from < 0.05) return;
    // (a phrase is found in the whole narration, so one split over two pages is lifted on both)
    const lifted = liftOf(style.emphasis?.words);
    const lift = new Set(p.words.flatMap((w, i) => (lifted.has(w) ? [i] : [])));
    const by = style.emphasis?.by || [];
    const word = (w, i) => ({ t: cased(w.w, style.case), s: Number(w.start.toFixed(3)), e: Number(w.end.toFixed(3)), emph: lift.has(i), ...(style.quiet && !lift.has(i) && little(WEAK, w.w) ? { q: 1 } : {}) });
    const items = p.words.map(word);
    // (a page's leading little words never show alone: they arrive together with its first full word, a page of only
    // little words all at once)
    const lead = items.findIndex((x, i) => x.emph || !little(WEAK, p.words[i].w));
    for (let i = 1; i <= (lead < 0 ? items.length - 1 : lead); i++) items[i].s = items[0].s;
    // the lockup: the lifted words on a line of their own, under the running words
    const keyed = by.includes("lockup") && lift.size > 0;
    const lines = keyed
      ? [{ key: false, words: items.filter((x) => !x.emph) }, { key: true, words: items.filter((x) => x.emph) }].filter((l) => l.words.length)
      : linesOf(items, style.lines, Math.floor((0.8 * (F.safe.right - F.safe.left)) / (style.size * F.k * 0.5 * (style.width || 100) / 100))).map((ws) => ({ key: false, words: ws }));
    // (the space after each word, which the kit sets: none between two words of a spaceless script)
    for (const l of lines) l.words.forEach((x, i) => { x.sp = i < l.words.length - 1 && spaced(x.t, l.words[i + 1].t); });
    const size = sizeOf(lines, style, F.k);
    const short = Math.max(0, ...size.gaps.filter((g) => !lines[g.at].key).map((g) => (g.min - g.planned) / (style.size * F.k)));
    if (short > 0) { tight.at.push(from); tight.leading = Math.max(tight.leading, style.leading + short); }
    // the person in shot over the page's time (start, middle, end), and its place
    const times = [from, (from + to) / 2, Math.max(from, to - 0.05)];
    const who = times.map((t) => personAt(masks, F, t));
    // (a 64-row mask ends the head near the mouth: a fifth more keeps the chin clear)
    const heads = who.filter((x) => x?.head).map(({ head: h }) => ({ ...h, h: 1.2 * h.h }));
    const mode = style.place === "auto" ? (who[1]?.head ? "beside" : "band") : style.place;
    // (a place the plan names holds while it clears the face; one that covers it moves off it as an auto place does, and is told)
    const tries = [mode, ...["beside", "band", "top", "middle"].filter((m) => m !== mode)];
    const fits = (box) => box && !heads.some((h) => overlap(rectOf(box, size), h, 8 * F.k));
    // (a page keeps the last page's place while it still fits: captions hold still within a shot; a place it moved to off
    // a face is that page's alone, so one face never holds every later page there)
    let box = prev && prev.mode === mode && !prev.moved && fits(prev.box) ? prev.box : null;
    let moved = false;
    for (const m of tries) {
      if (box) break;
      const b = placeOf(m, style, who[1]?.head ? who[1] : who.find((x) => x?.head) || null, F, size);
      if (fits(b)) { box = b; moved = m !== mode; }
    }
    if (!box) { box = placeOf("band", style, null, F, size); faced.every.push(from); }
    else if (moved && mode !== "beside") faced.moved.push(from);
    prev = { mode, box, moved };
    const rect = rectOf(box, size);
    const bgs = times.map((t) => under(luma, F, rect, t));
    const bg = { mean: Math.max(...bgs.map((b) => b.mean)), p10: Math.min(...bgs.map((b) => b.p10)), p90: Math.max(...bgs.map((b) => b.p90)), busy: Math.max(...bgs.map((b) => b.busy)), edge: Math.max(...bgs.map((b) => b.edge || 0)), hues: bgs[1].hues };
    // (no ink at all: fill and contour none, no echoes, no lifted word to mark or change)
    const hidden = style.fill === "none" && style.outline === "none" && !style.layers && !items.some((x) => x.emph);
    staged.push({ from, to, box, rect, bg, style, mode, items, lines, hidden });
  });
  // (one ink for the film, never flipping page to page: light ink, over a scrim where needed, unless the pages' grounds are
  // light enough that dark ink stands off them half as well again; the legibility does the rest per page; a beat that names a colour keeps it)
  const score = (hex) => staged.reduce((n, s) => n + (s.hidden ? 0 : Math.min(7, contrast(hexLum(hex), s.bg.mean))), 0);
  const filmInk = score(ink.dark) > 1.5 * score(ink.light) ? ink.dark : ink.light;
  let flat = false;
  const onHue = { done: [], open: [] }, flipped = [], rescued = [];
  for (const { from, to, box, rect, bg, style, mode, items, lines, hidden } of staged) {
    let colour = { ...style, colour: style.colour === "auto" ? filmInk : style.colour };
    const lifted = lines.some((l) => l.words.some((w) => w.emph)), by = style.emphasis?.by || [];
    // (a busy ground (letters, stripes, texture) or a bar or plate laid under the ink asks 7:1 of the ground, not 4.5)
    const busy = bg.edge > EDGE_BUSY || bg.busy / (bg.mean + 0.05) > 0.5;
    const need = busy || (lifted && by.some((b) => b === "bar" || b === "plate")) ? 7 : 4.5;
    let read = inkFor(colour, bg, ink, need);
    // (a page with no ink gets no scrim, dim or box under it either: "none" is no rule of the kit's, so nothing is drawn)
    if (hidden) read = { ...read, legibility: "none", scrim: 0, dim: 1 };
    // (the ink follows the ground: where the film's ink would need a scrim or a box and the other ink reads on a shadow alone,
    // an auto ink flips to it (a light ground flips it dark, never a dark smudge to rescue white on cream); a named ink is told)
    const other = hexLum(HEX.test(colour.colour) ? colour.colour : filmInk) > 0.4 ? ink.dark : ink.light;
    if (!hidden && read.legibility !== "shadow" && read.legibility !== "stroke" && read.legibility !== "blend") {
      const alt = inkFor({ ...colour, colour: other, legibility: "auto" }, bg, ink, need);
      if (alt.legibility === "shadow" && alt.ratio >= need) {
        if (style.colour === "auto" && style.legibility === "auto") { read = alt; colour = { ...colour, colour: other }; flipped.push(from); }
        else if (style.colour !== "auto") rescued.push(from);
      }
    }
    if (!hidden && read.ratio < 4.5) notes.push(`the captions: at ${from.toFixed(1)} s "${joinWords(items.map((x) => x.t))}" reads ${read.ratio}:1 on the picture under it (${style.legibility === "auto" ? "even with the strongest scrim" : `with ${style.legibility}`}): at least 4.5:1, so change its ink, legibility or place`);
    // (auto: the film's first colour, not a neutral nor the ink nor the ground's own hue, that stands off the ground under
    // the page, its scrim or box laid; a named accent on its own hue gets the ground darkened under it instead)
    const own = (c) => nearHue(c, bg.hues);
    const hue = (look.palette || []).filter((c) => HEX.test(c) && chroma(c) >= 60 && c.toLowerCase() !== read.ink.toLowerCase() && !own(c));
    const accent = style.accent !== "auto" ? style.accent : hue.find((c) => inkFor({ ...style, colour: c, legibility: read.legibility }, bg, ink).ratio >= 3) || read.ink;
    if (lifted && accent !== read.ink && own(accent)) {
      read = inkFor(colour, bg, ink, 7);
      // (resolved when the words and the accent both read on the darkened ground; else the agent has to choose)
      (read.ratio >= 4.5 && inkFor({ ...style, colour: accent, legibility: read.legibility }, bg, ink).ratio >= 3 ? onHue.done : onHue.open).push(from);
    }
    flat ||= accent === read.ink && lifted && by.some((b) => ["colour", "bar", "underline", "plate"].includes(b));
    out.push({ i: out.length, from: Number(from.toFixed(3)), to: Number(to.toFixed(3)), box: { ...box, x: Math.round(box.x), y: Math.round(box.y), w: Math.round(box.w) }, rect, style: { ...style, ...read, accent, beats: undefined, box: undefined, place: mode }, lines });
  }
  if (flat) notes.push(`the captions: no colour of the film's palette stands off the picture under some lifted words, so their accent fell back to the ink: name an accent (captions.accent) or lift them another way`);
  const secs = (ts) => `${ts.slice(0, 6).map((t) => t.toFixed(1)).join(", ")} s`;
  if (onHue.done.length) info.push(`the captions: at ${secs(onHue.done)} the accent sits on a ground of its own hue; the ground under the words was darkened and both read`);
  if (onHue.open.length) notes.push(`the captions: at ${secs(onHue.open)} the accent sits on a ground of its own hue and melts into it even with the ground darkened: name another accent for those beats (captions.beats) or move them`);
  // the checks over the whole set
  // (one note a kind with its times: in a close-up every page meets the face, and fifteen notes say one thing)
  const at = (ts) => `at ${ts.slice(0, 6).map((t) => t.toFixed(1)).join(", ")} s${ts.length > 6 ? ` and ${ts.length - 6} more pages` : ""}`;
  if (rescued.length) notes.push(`the captions: ${at(rescued)} the named ink needs a scrim, a box or a dim to read on its ground, where the film's other ink reads on a shadow alone (white on a light ground, black on a dark one): set colour "auto" for those beats and the ink follows the ground`);
  if (flipped.length) info.push(`the captions: ${at(flipped)} the ink flipped to the film's other ink, where its own would have needed a scrim on that ground`);
  if (faced.every.length) notes.push(`the captions: ${at(faced.every)} every place covers the speaker's face (the band too): plan a place for those beats (captions.beats, place "box") or let the face leave the frame there`);
  if (tight.at.length) info.push(`the captions: ${at(tight.at)} a page's lines would touch at their leading (one line's descenders on the next one's ascenders): the kit opened them to a gap of ${Math.round(LINE_GAP * 100)}% of the size; set captions.leading to about ${tight.leading.toFixed(2)} for them`);
  if (faced.moved.length) info.push(`the captions: ${at(faced.moved)} a page's place would have covered the speaker's face, so it moved off it`);
  // reading speed over three pages at a time (a single short page is paced by the voice; a run of them is read)
  const fast = fastRuns(out.map((p) => ({ from: p.from, to: p.to, chars: joinWords(p.lines.flatMap((l) => l.words.map((w) => w.t))).length })));
  // (a fix note only while the agent has a lever: the trim stopped at the plan's floor, not at the last word it may cut)
  const spent = words.length - ws.length >= Math.floor((1 - reel.trim) * words.length), capped = spent && reel.trim > 0.6;
  for (const f of fast.slice(0, 3)) (capped ? notes : info).push(`the captions: ${f.from.toFixed(1)}-${f.to.toFixed(1)} s run at ${f.cps.toFixed(0)} characters a second (over ${CPS_MAX}) ${capped ? `with its slightest words left off down to captions.trim ${reel.trim}: lower the trim (0.6 at the least) or cut what the picture already says` : spent ? `with its slightest words left off down to captions.trim 0.6, the least a page shows` : `as the voice says it: every word left there carries the line (no slip, hedge or opener to drop), so the captions keep its pace`}`);
  const lifted = out.flatMap((p) => p.lines.flatMap((l) => l.words.filter((w) => w.emph).map(() => p.style)));
  const total = out.reduce((n, p) => n + p.lines.reduce((m, l) => m + l.words.length, 0), 0);
  // (a lifted word is italic when its own face is: the emphasis face of a face change or a lockup, or an italic caption face)
  const italic = lifted.filter((s) => (["face", "lockup"].some((b) => s.emphasis?.by?.includes(b)) && faceOf(s.emphasis?.face)?.italic) || faceOf(s.face)?.italic).length;
  if (lifted.length >= 2 && italic / lifted.length > 0.5) notes.push(`the captions: ${italic} of the ${lifted.length} lifted words are set in italic: italic is one way to stress a word, not the default (weight, size, colour, an opacity reveal, a light bar or a face change)`);
  if (total >= PALE_WORDS && !lifted.length) notes.push(`the captions: no word lifted in ${total} words: pages at one size and one ink read pale; lift the word or two each line turns on (size, colour, a face change, a light bar, a lockup, behind the subject: captions.emphasis)`);
  if (total && lifted.length / total > 0.2) notes.push(`the captions: ${lifted.length} of ${total} words are lifted (${Math.round((100 * lifted.length) / total)}%): when every few words are stressed none is; lift the one or two a line turns on`);
  const big = out.filter((p) => p.lines.reduce((n, l) => n + l.words.length, 0) > 6);
  if (big.length) notes.push(`the captions: ${big.length} page(s) hold more than 6 words (first at ${big[0].from.toFixed(1)} s): 2-6 words a page`);
  const sig = signature({ ...reel, legibility: plan.legibility || "auto", place: plan.place || "auto" });
  const locked = Object.keys(ctx.lock).length > 0;
  const same = recents.map((r) => r && typeof r === "object" ? signature({ ...defaults, ...planOf(r).plan, legibility: r.legibility || "auto", place: r.place || "auto" }) : null).slice(0, RECENT).filter((s) => s === sig);
  if (!locked && same.length) notes.push(`the captions: the same caption look as ${same.length} of the last ${Math.min(RECENT, recents.length)} reels (${sig.replace(/\|/g, ", ")}): set them for this film's footage, ground and voice (a brand that keeps one look locks it in channel.captions)`);
  return { pages: out, notes, info, signature: sig, css: plan.css || "", js: plan.js || "", read: { words, pages: shown.map((p) => p.words), dropped, type, closeAt } };
}

// A kept page repeats the film's type when all its content words are in it while it is up, or two and this share or more.
const REPEAT_SHARE = 0.5;
/**
 * The captions read beside the script, before the mix: each script line (`lines`, the storyboard's voiceover, by the
 * words' `scene`) with its pages and their seconds, marking a clause left out (its words in the film's type), a page
 * that starts or ends mid-sentence beside words no page holds (a fragment), and a page that repeats the type on screen.
 * `read` is setCaptions' read.
 */
function readout({ words, pages, dropped, type, closeAt }, lines = []) {
  const gone = new Set(dropped.flat());
  const idx = new Map(words.map((w, i) => [w, i]));
  const say = (ws) => joinWords(ws.map((w) => w.w));
  const secs = (ws) => `${ws[0].start.toFixed(1)}-${ws.at(-1).end.toFixed(1)} s`;
  const rows = [];
  for (const p of pages) {
    const first = idx.get(p[0]), last = idx.get(p.at(-1));
    const before = words[first - 1], after = words[last + 1];
    const marks = [];
    if (before && gone.has(before) && !END.test(before.w)) marks.push(`a fragment: the words before it ("${say(words.slice(Math.max(0, first - 4), first))}") are left out`);
    if (after && (gone.has(after) || after.start >= closeAt) && !END.test(p.at(-1).w)) marks.push(`a fragment: the words after it ("${say(words.slice(last + 1, last + 5))}") are left out`);
    const content = p.filter((w) => !FUNCTION_WORD.test(bare(w.w)));
    const up = type.filter((r) => content.some((w) => plainTokens(w.w).some((t) => r.words.has(t)) && Math.min(r.to, w.end + HOLD) - Math.max(r.from, w.start) > 0.05));
    const hit = content.filter((w) => plainTokens(w.w).some((t) => up.some((r) => r.words.has(t))));
    if (content.length && (hit.length === content.length || (hit.length >= 2 && hit.length >= REPEAT_SHARE * content.length))) marks.push(`repeats the type on screen: ${[...new Set(up.map((r) => `"${r.text}"`))].slice(0, 2).join(", ")}`);
    rows.push({ at: first, scene: p[0].scene, text: `  ${secs(p)} ${say(p)}${marks.map((m) => `\n    ! ${m}`).join("")}` });
  }
  for (const c of dropped) rows.push({ at: idx.get(c[0]), scene: c[0].scene, text: `  LEFT OUT ${secs(c)} "${say(c)}": the film's type shows it` });
  const tail = words.filter((w) => w.start >= closeAt && !gone.has(w));
  if (tail.length) rows.push({ at: idx.get(tail[0]), scene: tail[0].scene, text: `  LEFT OUT ${secs(tail)} "${say(tail)}": the close card carries it` });
  rows.sort((a, b) => a.at - b.at);
  const out = ["THE CAPTIONS beside the script (fix a fragment or a repeat in the script, the type or captions.beats before the mix):"];
  let scene;
  for (const r of rows) {
    if (r.scene !== scene && r.scene != null) { scene = r.scene; out.push(`line ${scene}${lines[scene - 1] ? `: "${lines[scene - 1]}"` : ""}`); }
    out.push(r.text);
  }
  return out.join("\n");
}

// ---- rendering ----------------------------------------------------------------------------------------------------------

// Words behind the subject: its matte from HyperFrames' own background removal (a person: u2net_human_seg, local), at
// most this many seconds of film a reel (about half a second a frame on a laptop's CPU).
const BEHIND_S = 8;
const HF_MS = 30 * 60 * 1000;

// (HyperFrames' environment is the gate's: hfguard.hfEnv, no key, telemetry, update check and skills refresh off)
const runHf = (args, ms = HF_MS) => spawnSync(process.execPath, [HF_BIN, ...args], { encoding: "utf8", env: hf.hfEnv(), timeout: ms, windowsHide: true, maxBuffer: 64 * 1024 * 1024 });

/** The mattes for the pages that set a word behind the subject, cut from the film into `dir`: page index -> file (alpha: the subject; the mix lays the subject's own pixels from the film over the words behind it). */
function mattesFor(film, pages, dir, notes) {
  const out = {};
  let spent = 0;
  for (const p of pages.filter((x) => x.style.behind || (x.style.emphasis?.by?.includes("behind") && x.lines.some((l) => l.words.some((w) => w.emph))))) {
    const d = p.to - p.from;
    if (spent + d > BEHIND_S) { notes.push(`the captions: the words behind the subject at ${p.from.toFixed(1)} s stay in front: the reel's ${BEHIND_S} s of mattes are spent`); continue; }
    const seg = path.join(dir, `seg-${p.i}.mp4`), matte = `matte-${p.i}.webm`;
    const cut = spawnSync("ffmpeg", ["-v", "error", "-y", "-ss", String(p.from), "-i", film, "-t", d.toFixed(3), "-an", "-c:v", "libx264", "-crf", "12", "-pix_fmt", "yuv420p", seg], { timeout: 5 * 60 * 1000, windowsHide: true });
    const r = cut.status === 0 ? runHf(["remove-background", seg, "-o", path.join(dir, matte), "--quality", "best"], 15 * 60 * 1000) : cut;
    fs.rmSync(seg, { force: true });
    if (r.status === 0 && fs.existsSync(path.join(dir, matte))) { out[p.i] = matte; spent += d; }
    else notes.push(`the captions: no matte for the words behind the subject at ${p.from.toFixed(1)} s (${String(r.stderr || r.error?.message || "").trim().slice(0, 120)}): they stay in front`);
  }
  return out;
}

/**
 * The composition's index.html: the captions' pages, the kit and the plan's own code. Over `film` (stills: the film plays
 * inside the page, so a blend shows as itself) or alone on a transparent ground, as one layer of a render (`layer`: the
 * mix lays the layers over the film in its one lossy encode. "front" the words, "under" the words set behind the subject
 * (`behind`: their pages), "blend" the pages set in the picture's own negative; each shows only its own, the others drawn
 * clear so the layout is the same in all three).
 */
function pageHtml({ set, F, seconds, film = false, layer = null, behind = new Set(), offset = 0 }) {
  const data = { w: F.w, h: F.h, k: F.k, gap: LINE_GAP, duration: seconds, offset, fallback: FALLBACK, pages: set.pages.map((p) => ({ ...p, matte: behind.has(p.i) ? "behind" : null })) };
  const json = JSON.stringify(data).replace(/</g, "\\u003c");
  const ground = film ? "#000" : "transparent";
  return `<!doctype html>
<html><head>
<style>
html,body{margin:0;background:${ground}}
#root{position:relative;width:${F.w}px;height:${F.h}px;overflow:hidden;background:${ground}}
#film{position:absolute;inset:0;width:100%;height:100%;object-fit:contain}
#under,#caps{position:absolute;inset:0}
${fs.readFileSync(path.join(__dirname, "util/captionKit.css"), "utf8")}
${film && set.pages.some((p) => p.style.legibility === "blend") ? ".leg-blend { mix-blend-mode: difference; }" : "" /* (only when used: a blend mode turns HyperFrames' fast capture off) */}
${hf.withFallback(set.css)}
</style>
</head><body>
<div id="root"${layer ? ` class="layer-${layer}"` : ""} data-composition-id="main" data-start="0" data-width="${F.w}" data-height="${F.h}" data-duration="${seconds.toFixed(3)}" data-fps="30">
${film ? `<video id="film" src="film.mp4" muted playsinline data-start="0" data-duration="${seconds.toFixed(3)}" data-track-index="0"></video>` : ""}
<div id="under"></div>
<div id="caps"></div>
</div>
<script src="vendor/gsap.min.js"></script>
<script>window.CAP = ${json};</script>
<script src="kit.js"></script>
<script>
${set.js}
</script>
<script>window.__timelines = window.__timelines || {}; cap.start();</script>
</body></html>
`;
}

/**
 * The HyperFrames project for `set` in `dir` (written fresh; each chunk of a layer adds its own page: layerPage). With a
 * `film` its page plays inside it (stills); without, the page is transparent (a layer of a render).
 */
function stageProject(dir, { film = null, set, F, seconds, layer = null, behind = new Set() }) {
  fs.mkdirSync(path.join(dir, "vendor"), { recursive: true });
  fs.mkdirSync(path.join(dir, "fonts"), { recursive: true });
  fs.copyFileSync(GSAP, path.join(dir, "vendor/gsap.min.js"));
  fs.copyFileSync(KIT, path.join(dir, "kit.js"));
  for (const f of fs.readdirSync(FONTS_DIR).filter((x) => /.(ttf|otf|woff2?)$/i.test(x))) fs.copyFileSync(path.join(FONTS_DIR, f), path.join(dir, "fonts", f));
  // (the brand's own faces beside them: hfguard declares them from fonts/brand/)
  fs.mkdirSync(path.join(dir, "fonts/brand"), { recursive: true });
  for (const f of brand.faces()) fs.copyFileSync(f.file, path.join(dir, "fonts/brand", path.basename(f.file)));
  if (film) fs.copyFileSync(film, path.join(dir, "film.mp4"));
  fs.writeFileSync(path.join(dir, "index.html"), layerPage({ film: !!film, set, F, seconds, layer, behind }));
}

/**
 * The project's page for `layer` (the gate's page: its policy blocks every request off the page, and every library face is
 * declared, with every face the set's pages name): a chunk's page shows the film's seconds from `offset` on, `seconds` of them.
 */
const layerPage = ({ film = false, set, F, seconds, layer = null, behind = new Set(), offset = 0 }) =>
  hf.pageFor(pageHtml({ set, F, seconds, film, layer, behind, offset }), [F.w, F.h], brand.staged(), facesIn(set));
/** Every face a set's pages name: their face, a lift's face and a roulette's faces (an instance key among them is declared as its instance). */
const facesIn = (set) => [...new Set(set.pages.flatMap((p) => [p.style.face, p.style.emphasis?.face, ...[p.style.roulette].flat()]).filter((f) => typeof f === "string"))];

const filmSeconds = (film) => {
  const r = spawnSync("ffprobe", ["-v", "error", "-show_entries", "format=duration", "-of", "csv=p=0", film], { encoding: "utf8", windowsHide: true });
  return Number(String(r.stdout).trim()) || 0;
};

/** The film's pixels the set reads: its grey frames and its person masks. */
const pixelsOf = (film, F) => ({ luma: lumaOf(film, F), masks: person.available() ? person.masks(film, { every: 6 }) : null });

// The layers are drawn at four times the film's rate and the mix averages two of each four (a 180 degree shutter), so a
// word that moves in leaves the blur of its move: HyperFrames' own sub-frame blur is not reachable from its CLI.
const LAYER_FPS = 120, SHUTTER_SUBS = 2;
// One HyperFrames render streams a layer at about 16 s a film second, one Chrome; the layer is cut into whole-second
// chunks rendered at once, each streamed by its own worker (a multi-worker render lands every frame on disk first),
// and joined losslessly (ProRes is intra-only). Every caption move is a pure function of the film's time (captionKit.js),
// so a chunk is the same frames as the whole.
const CHUNKS = Math.max(1, Math.min(8, Math.floor(os.cpus().length / 2)));
const RENDER_ARGS = ["--format", "mov", "--workers", "1", "--fps", String(LAYER_FPS), "--no-best-effort", "--frames-cache-dir", "off", "--quiet", "--browser-timeout", "240"];
// (--browser-timeout: HyperFrames' own page load gives up at 60 s when six chunks start at once on a busy machine, and it then renders the chunk again from frame 0, past the watchdog below)
// A chunk renders at about 30 s a film second on a 12-thread machine: one still running at twice that (6 min at least)
// is hung (two mixes stalled 12 and 25 min in one chunk), killed with its Chrome and rendered once more; a chunk that fails is rendered once more too.
const CHUNK_S = 60, CHUNK_MIN_MS = 6 * 60 * 1000;

/**
 * How long a chunk of `chunks` may run before it is called hung: twice its expected time (CHUNK_S a second, CHUNK_MIN_MS at
 * least), and with a `deadline` (ms since the epoch) at most half of what is left, so the chunk and its one rerun end with
 * the mix's own time (a minute at least), never past the session's shell cap.
 */
const watchdogMs = (chunks, deadline = 0, now = Date.now()) => {
  const ms = Math.max(CHUNK_MIN_MS, Math.max(...chunks.map((c) => c.seconds)) * CHUNK_S * 1000);
  return deadline > 0 ? Math.min(ms, Math.max(60000, (deadline - now) / 2)) : ms;
};

/** The layer's chunks of whole seconds: [{at, seconds}]. */
function chunksOf(seconds) {
  const each = Math.max(1, Math.ceil(seconds / CHUNKS)), out = [];
  for (let at = 0; at < seconds - 1e-6; at += each) out.push({ at, seconds: Math.min(each, seconds - at) });
  return out;
}

// (the chunks run in one child that waits for all of them, so burn stays synchronous for the mix; it runs as its own
// source, so it reads nothing of this file's)
function runAll() {
  const { spawn } = require("child_process");
  const fs = require("fs");
  const { killTree } = require(process.argv[2]);
  const { jobs, ms } = JSON.parse(process.argv[1]);
  let bad = 0;
  const once = (job) => new Promise((done) => {
    const t0 = Date.now();
    let err = "", hung = false, over = false, grace = null;
    const p = spawn(process.execPath, job.args, { windowsHide: true, stdio: ["ignore", "ignore", "pipe"], detached: process.platform !== "win32" });
    const end = (code) => { if (over) return; over = true; clearTimeout(timer); clearTimeout(grace); done({ ok: !code && !hung, hung, err, s: Math.round((Date.now() - t0) / 1000) }); };
    // (a descendant that survived the kill holding the pipe would keep "close" from ever firing)
    const timer = setTimeout(() => { hung = true; killTree(p); grace = setTimeout(() => end(1), 10000); }, ms);
    p.stderr.on("data", (d) => { err = (err + d).slice(-4000); });
    p.on("error", (e) => { err += e.message; end(1); });
    p.on("close", end);
  });
  Promise.all(jobs.map(async (job, i) => {
    let r = await once(job);
    const secs = [r.s];
    if (!r.ok) { fs.rmSync(job.out, { force: true }); r = await once(job); secs.push(r.s); }
    if (!r.ok) { bad = 1; process.stderr.write(`chunk ${i}${r.hung ? ` still running after ${Math.round(ms / 1000)} s, twice` : " failed twice"}: ${r.err.slice(-160).replace(/\s+/g, " ")}\n`); }
    return secs;
  })).then((secs) => { process.stdout.write(JSON.stringify(secs)); process.exit(bad); });
}

/**
 * `jobs` ([{args (node's, after its path), out}]) run at once, each killed past `ms`, or failed, and run once more: { status, error,
 * stderr, secs: [[seconds of each try] a job] }.
 */
function runChunks(jobs, ms, env = hf.hfEnv()) {
  const r = spawnSync(process.execPath, ["-e", `(${runAll})()`, JSON.stringify({ jobs, ms }), path.join(__dirname, "util/proc.js")], { encoding: "utf8", env, timeout: 2 * ms + 2 * 60 * 1000, windowsHide: true, maxBuffer: 64 * 1024 * 1024 });
  let secs = [];
  try { secs = JSON.parse(r.stdout); } catch { /* killed before it printed */ }
  return { status: r.status, error: r.error, stderr: r.stderr, secs };
}

/** `layer`'s `chunks` ([{at, seconds, html}]) rendered into `out` as one transparent ProRes, in parallel. Throws when HyperFrames fails. */
function renderLayer(project, out, { layer, chunks, deadline = 0 }) {
  const parts = chunks.map((c, i) => {
    const file = `${layer}-${i}.html`;
    fs.writeFileSync(path.join(project, file), c.html);
    return { file, mov: path.join(project, `${layer}-${i}.mov`) };
  });
  const ms = watchdogMs(chunks, deadline);
  const r = runChunks(parts.map((p) => ({ out: p.mov, args: [HF_BIN, "render", project, "-c", p.file, ...RENDER_ARGS, "-o", p.mov] })), ms);
  logger.info(`Factory captions: the ${layer} layer in ${parts.length} chunk(s), seconds each: ${r.secs.map((s) => s.join(" then ")).join(", ") || "none finished"}`);
  if (r.error || r.status !== 0 || parts.some((p) => !fs.existsSync(p.mov))) throw new Error(`HyperFrames did not render the captions: ${String(r.error?.message || "")}${String(r.stderr || "").trim().slice(0, 1000)}`);
  const list = path.join(project, `${layer}.txt`);
  // (names beside the list: concat reads them relative to it, no path to quote)
  fs.writeFileSync(list, parts.map((p) => `file '${path.basename(p.mov)}'`).join("\n"));
  const j = spawnSync("ffmpeg", ["-v", "error", "-y", "-f", "concat", "-safe", "0", "-i", list, "-c", "copy", out], { encoding: "utf8", windowsHide: true });
  for (const p of parts) fs.rmSync(p.mov, { force: true });
  if (j.status !== 0 || !fs.existsSync(out)) throw new Error(`the caption chunks did not join: ${String(j.stderr || "").trim().slice(-300)}`);
}

const KEY_FILE = "key.txt";
const bytesOf = (f) => { try { return fs.readFileSync(f); } catch { return "none"; } };
/** What a layer render reads, as one hash: each chunk's page (its pages, styles, code and faces) and the files staged beside it. */
const layersKey = (chunks) => hashOf([
  ...Object.entries(chunks).flatMap(([layer, cs]) => cs.map((c, i) => [`${layer}-${i}`, c.html])),
  ["kit", bytesOf(KIT)], ["gsap", bytesOf(GSAP)], ["hyperframes", bytesOf(path.join(path.dirname(HF_BIN), "../package.json"))], ["fonts", bytesOf(path.join(FONTS_DIR, "fonts.json"))],
  ["brand", brand.faces().map((f) => { try { const st = fs.statSync(f.file); return `${path.basename(f.file)}:${st.size}:${Math.trunc(st.mtimeMs)}`; } catch { return f.file; } }).join("\n")],
  ["render", RENDER_ARGS.join(" ")],
]);
/** True when `cache` holds every one of `layers` rendered under `key`. */
const cached = (cache, key, layers) => String(bytesOf(path.join(cache, KEY_FILE))) === key && layers.every((l) => fs.existsSync(path.join(cache, `${l}.mov`)));

/**
 * `film`'s narration as caption layers for the mix, written under `dir`: front.mov, under.mov (words behind the subject)
 * and blend.mov (pages in the picture's negative), each only when a page needs it, as transparent ProRes 4444 at LAYER_FPS
 * (HyperFrames, one render each), and the subject's matte beside them for each page set behind it (person-<page>.webm).
 * Returns { dir, layers: [name], persons: [{file, from, to}], fps, shutter, pages, spans: [{from, to, rect, text}], notes, info, signature }; the film itself
 * never goes through the page, so its colour is the engine's own until the mix's one lossy encode. `hold`: seconds of the
 * film's last frame the mix adds (the film is shorter than the voice). Throws when HyperFrames fails (the mix then leaves
 * the captions out and says so). `cache`: a folder that keeps the last layers rendered with their key (layersKey); when
 * the pages come out the same, those layers are used as they are and `dir` of the result is the cache.
 */
function burn({ film, dir, words, plan = {}, look = {}, recents = [], close = 0, F = frameOf(), hold = 0, cache = null, deadline = 0 }) {
  const took = [];
  let at = Date.now();
  const lap = (what) => { const now = Date.now(); took.push(`${what} ${Math.round((now - at) / 1000)} s`); at = now; };
  const seconds = filmSeconds(film) + hold;
  const set = setCaptions({ words, plan: planOf(plan).plan, ...pixelsOf(film, F), look, recents, type: shownRows(`${film}.json`), close, seconds, F });
  lap("pages read off the film (its frames and person masks)");
  if (set.pages.some((p) => !p.style.face)) throw new Error("the captions have no face: this film's faces are not cast (src/look.ts TYPE) and the caption plan names none");
  fs.mkdirSync(dir, { recursive: true });
  const project = fs.mkdtempSync(path.join(dir, "project-"));
  try {
    const mattes = mattesFor(film, set.pages, project, set.notes);
    const behind = new Set(Object.keys(mattes).map(Number));
    const persons = [...behind].map((i) => {
      const file = path.join(dir, `person-${i}.webm`);
      fs.copyFileSync(path.join(project, mattes[i]), file);
      return { file, from: set.pages[i].from, to: set.pages[i].to };
    });
    lap("mattes");
    const layers = ["front", ...(behind.size ? ["under"] : []), ...(set.pages.some((p) => p.style.legibility === "blend") ? ["blend"] : [])];
    const chunks = Object.fromEntries(layers.map((layer) => [layer, chunksOf(seconds).map((c) => ({ ...c, html: layerPage({ set, F, seconds: c.seconds, layer, behind, offset: c.at }) }))]));
    const key = layersKey(chunks);
    const into = cache || dir;
    if (cache && cached(cache, key, layers)) lap("layers as the last mix rendered them");
    else {
      // (the old key goes first: a mix killed mid-render never leaves layers that match one)
      if (cache) { removeTree(cache); fs.mkdirSync(cache, { recursive: true }); }
      stageProject(project, { set, F, seconds, layer: "front", behind });
      for (const layer of layers) { renderLayer(project, path.join(into, `${layer}.mov`), { layer, chunks: chunks[layer], deadline }); lap(`${layer} layer`); }
      if (cache) fs.writeFileSync(path.join(cache, KEY_FILE), key);
    }
    logger.info(`Factory captions: ${took.join(", ")}`);
    // (each page's rect and words, for the type proof: lib/typeProof.js)
    const spans = set.pages.map((p) => ({ from: p.from, to: p.to, rect: p.rect, text: joinWords(p.lines.flatMap((l) => l.words.map((w) => w.t))) }));
    return { dir: into, layers, persons, fps: LAYER_FPS, shutter: SHUTTER_SUBS, pages: set.pages.length, spans, notes: set.notes, info: set.info, signature: set.signature };
  } finally {
    removeTree(project);
  }
}

// ---- the agent's workspace -------------------------------------------------------------------------------------------

const readJson = (f) => { try { return JSON.parse(fs.readFileSync(f, "utf8")); } catch { return null; } };
/** The workspace's voice words, from public/data/lyrics.json (engineData.js): [{w, start, end}]. */
const wordsOf = (ws) => (readJson(path.join(ws, "public/data/lyrics.json"))?.lines || []).flatMap((l) => (l.words || []).map((w) => ({ ...w, scene: l.scene })));
// The ledger's last reels: their caption plans and the faces each cast (agentFinish records the cast as look.fonts).
const RECENT_LOOKS = () => { try { return require("./novelty").recent(RECENT).filter((it) => it?.look).map((it) => ({ title: it.title, captions: it.look.captions, fonts: it.look.fonts })); } catch { return []; } };
/** A family key's face in the type library ("Anybody-1125-900" -> "Anybody"), or the key itself (a brand's face). */
const faceName = (key) => LIB.faces.find((f) => [...f.files, ...(f.variable || [])].some((x) => key === x.family || key.startsWith(`${x.family}-`)))?.face || key;
/**
 * The face ledger: each face this film casts (`cast`, family keys) that two of the `recent` reels ([{title, fonts}]) cast
 * too, the brand's own aside (its faces return by design), as one note; [] when the channel's films do not converge.
 */
function faceNotes(cast, recent = RECENT_LOOKS()) {
  const mine = [...new Set(cast.filter((k) => !brand.owns({ face: k })).map(faceName))];
  const again = mine.map((f) => [f, recent.slice(0, RECENT).filter((r) => Array.isArray(r.fonts) && r.fonts.some((k) => faceName(String(k)) === f))]).filter(([, rs]) => rs.length >= 2);
  return again.length ? [`the film's faces: ${again.map(([f, rs]) => `${f} (also in ${rs.map((r) => `"${String(r.title || "a recent reel").slice(0, 40)}"`).join(", ")})`).join("; ")}: the channel's films are converging on a face by habit; cast this film's from its own content in src/look.ts TYPE (the brand's own faces may stay)`] : [];
}

/** What setCaptions needs from a workspace: its film, words, plan (with its problems), look and storyboard. */
function workspaceOf(ws, film = path.join(ws, "out/hero.muted.mp4")) {
  const look = readJson(path.join(ws, "out/look.json")) || {};
  const { plan, problems } = planOf(look.captions);
  const sb = readJson(path.join(path.dirname(ws), "storyboard.json"));
  return { film, words: wordsOf(ws), plan, problems, look: { fonts: hf.castOf(ws)?.faces || [], palette: Array.isArray(look.palette) ? look.palette : [] }, type: shownRows(`${film}.json`), close: closeOf(sb), lines: (sb?.scenes || []).map((s) => String(s?.voiceover || "")) };
}

/**
 * The checks on a workspace's planned captions over its film (no render), and the face ledger on its cast: { notes (the
 * captions' none with no voice or no film), read (readout, "" with none) }.
 */
function checksFor(ws, { film, looks = RECENT_LOOKS() } = {}) {
  const w = workspaceOf(ws, film), faces = faceNotes(w.look.fonts, looks);
  if (!w.words.length || !fs.existsSync(w.film)) return { notes: faces, read: "" };
  const F = frameOf();
  try {
    const set = setCaptions({ ...w, ...pixelsOf(w.film, F), recents: looks.map((l) => l.captions).filter(Boolean), seconds: filmSeconds(w.film), F });
    return { notes: [...faces, ...w.problems.map((p) => `the captions: out/look.json ${p}`), ...set.notes], read: readout(set.read, w.lines) };
  } catch (e) {
    return { notes: [...faces, `the captions: not checked (${String(e.message).slice(0, 160)})`], read: "" };
  }
}
const notesFor = (ws, o) => checksFor(ws, o).notes;

/** Stills of the planned captions over the workspace's film at `at` seconds, into out/captions/; prints the checks. */
function stills(ws, at) {
  const w = workspaceOf(ws);
  if (!fs.existsSync(w.film)) throw new Error("no out/hero.muted.mp4 yet: render the film first");
  const real = fs.realpathSync(w.film), root = fs.realpathSync(ws);
  if (path.relative(root, real).startsWith("..") || path.isAbsolute(path.relative(root, real))) throw new Error("out/hero.muted.mp4 is a link out of the workspace");
  if (!w.words.length) throw new Error("no voice words in public/data/lyrics.json: an unnarrated film has no captions");
  const F = frameOf(), seconds = filmSeconds(w.film);
  const set = setCaptions({ ...w, ...pixelsOf(w.film, F), recents: RECENT_LOOKS().map((l) => l.captions).filter(Boolean), seconds, F });
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), "factory-captions-"));
  const outDir = path.join(ws, "out/captions");
  try {
    stageProject(dir, { film: w.film, set, F, seconds });
    removeTree(outDir);
    const r = runHf(["snapshot", dir, "--at", at.join(","), "--no-end", "-o", outDir], 10 * 60 * 1000);
    if (r.status !== 0) throw new Error(String(r.stderr || r.stdout).trim().slice(-400));
  } finally {
    removeTree(dir);
  }
  const files = fs.existsSync(outDir) ? fs.readdirSync(outDir).filter((f) => /\.(png|jpe?g)$/i.test(f)).sort().map((f) => `out/captions/${f}`) : [];
  return { files, notes: [...w.problems.map((p) => `the captions: out/look.json ${p}`), ...set.notes], info: set.info, read: readout(set.read, w.lines) };
}

// Its command line, as the toolbox's captions verb prints it (lib/tools/verbs.js reads it).
const USAGE = "still --at <s,s,...> | notes";

if (require.main === module) {
  const [cmd, flag, list] = process.argv.slice(2);
  const ws = process.env.FACTORY_WORKSPACE || process.cwd();
  try {
    if (cmd === "notes") { const c = checksFor(ws); console.log([c.notes.join("\n") || "the captions: nothing to change", c.read].filter(Boolean).join("\n\n")); }
    else if (cmd === "still" && flag === "--at" && /^\d+(\.\d+)?(,\d+(\.\d+)?)*$/.test(list || "")) {
      const times = list.split(",");
      if (times.length > 12) { console.error(`captions: at most 12 timestamps a call (got ${times.length}); omitted ${times.slice(12).join(",")}: split the check into calls of 12 or fewer`); process.exit(2); }
      const { files, notes, info, read } = stills(ws, times);
      console.log(`captions: ${files.length ? `stills written: ${files.join(" ")}` : "no still was written"}\n${notes.join("\n") || "the captions: nothing to change"}${info.length ? `\n(done by the factory, nothing to change)\n${info.join("\n")}` : ""}\n\n${read}`);
    } else { console.error(`usage: node captions.js ${USAGE}`); process.exit(2); }
  } catch (e) {
    console.error(`captions: ${e.message}`);
    process.exit(1);
  }
}

module.exports = { USAGE, planOf, faceNotes, pagesOf, capNotes, capContrast, contrastNotes, linesOf, setCaptions, readout, burn, notesFor, checksFor, stills, signature, inkFor, personAt, placeOf, shownType, shownRows, typeRowsOf, plainWords, closeOf, FUNCTION_WORD, defaultsOf, FACES, ENTRIES, MARKS, PLACES, stageProject, runChunks, watchdogMs, lumaOf, under, gapsOf, splitSpaceless, joinWords };
