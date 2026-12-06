/**
 * The channel's subject as config.js sets it (channel.subject), read on every call: what a reel may be about,
 * the word lists the commission screens raw items with, and the lines the prompts build from it. Everything here
 * is machinery: the subject itself lives only in config.js, so a fork edits that file and nothing else. A leaf
 * module, like channel.js: it requires only the config and a text helper.
 *
 * A word-list entry is a word or a phrase matched whole (no letter, digit or "_" right before or after it: "app"
 * never matches "apple"), read without the spaces around it, and a final "*" stands for any further letters
 * ("cyber*": cybersecurity).
 */
const config = require("../config");
const { escapeRe } = require("./util/text");

/** The subject block of config.js (channel.subject). */
const get = () => config.channel.subject;

const LETTER = "[\\p{L}\\p{N}_]";
// An apostrophe as a text may type it: straight, curly, or the modifier letter.
const APOSTROPHES = /['’‘ʼ]/g;
const APOSTROPHE = "['’‘ʼ]";
/**
 * One entry as a pattern: the word or phrase whole, a final "*" standing for any further letters; its accents in
 * their composed form (as hit() reads a text) and any apostrophe matching any other ("L’Oréal" is "L'Oréal").
 */
function entry(w) {
  const s = String(w).normalize("NFC");
  const stem = s.endsWith("*");
  return `(?<!${LETTER})${escapeRe(stem ? s.slice(0, -1) : s).replace(APOSTROPHES, APOSTROPHE)}${stem ? `${LETTER}*` : ""}(?!${LETTER})`;
}

// The patterns, made once per list content (a test or a fork that swaps a list gets new ones).
const made = new Map();
// (an entry is read trimmed: " oven" would need a space before the word and never match a line that starts with it;
// the doctor WARNs on one)
const words = (list) => (Array.isArray(list) ? list : []).filter((w) => typeof w === "string" && w.trim()).map((w) => w.trim());
/** A word list as one pattern, or null for an empty list: as written, or in any case; `whole` matches a whole text. */
function listRe(list, { anyCase = false, global = false, whole = false } = {}) {
  const ws = words(list);
  if (!ws.length) return null;
  const key = `${anyCase}${global}${whole}\u0000${ws.join("\u0000")}`;
  if (!made.has(key)) {
    const body = ws.map(entry).join("|");
    made.set(key, new RegExp(whole ? `^(?:${body})$` : body, `u${anyCase ? "i" : ""}${global ? "g" : ""}`));
  }
  return made.get(key);
}
/**
 * The text with the subject's common words taken out (subject.commonWords, any case, a phrase whole and a "*" stem
 * with its endings: "time zone", "clock*"), its accents composed: sharing one makes no two topics alike.
 */
function withoutCommon(text) {
  const t = String(text || "").normalize("NFC");
  const re = listRe(get().commonWords, { anyCase: true, global: true });
  return re ? t.replace(re, " ") : t;
}

/** The topic classes: { key: what a question of the class is about }. */
const classes = () => get().classes;
/** The topic classes' keys, in config.js order. */
const classKeys = () => Object.keys(classes());

// ---- the prompts' lines --------------------------------------------------------------------------------

/** A word list's entries as a prompt names them: a "*" stem as its word ("flour cloud*" is "flour cloud"). */
const said = (list) => words(list).map((w) => w.replace(/\*$/, ""));
/** The viewer's world, quoted: "your phone", "your voice", ... */
const viewerWorld = () => said(get().viewerWorld).map((w) => `"${w}"`).join(", ");
/** The classes as one list: key (what it is about), ... */
const classList = () => classKeys().map((c) => `${c} (${classes()[c]})`).join(", ");

module.exports = {
  get, withoutCommon, 
  classes, classKeys, viewerWorld, classList,
};
