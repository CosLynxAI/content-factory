/**
 * Taste memory (docs/STUDIO.md): the owner's rules in state/taste/<brand>.json (the brand's channel id, lib/channels.js),
 * newest first, 30 at most. The Taste page turns a rule on or off or deletes it.
 */
const fs = require("fs");
const path = require("path");
const crypto = require("crypto");
const config = require("../config");
const { STATE_DIR } = require("./util/paths");
const { writeJsonAtomic } = require("./util/json");
const { logger } = require("./util/log");
const MAX = 30;
const VERSION = 1;
const dirOf = () => path.join(STATE_DIR, "taste");
/**
 * The brand's taste file: keyed by its channel id (lib/channels.js: a rename never changes it), not by its topic. A copy
 * that has only the file the topic's hash named (the old key) has it moved here once.
 */
function fileOf(brandId = null) {
  const file = path.join(dirOf(), `${brandId || require("./channels").currentId()}.json`);
  const old = path.join(dirOf(), `${crypto.createHash("sha1").update(String(config.channel.topic || "")).digest("hex").slice(0, 12)}.json`);
  if (!fs.existsSync(file) && fs.existsSync(old)) {
    try { fs.renameSync(old, file); } catch (e) { logger.warn(`Factory: the taste file was not moved to its brand's name (${e.code || e.message}); it is read from the old one.`); return old; }
  }
  return file;
}

/** Why the brand's taste file cannot be read ("" when it reads, or is not there yet: no rules kept is no problem). */
function problem(brandId = null) {
  let text;
  try { text = fs.readFileSync(fileOf(brandId), "utf8"); } catch (e) { return e.code === "ENOENT" ? "" : `cannot be read (${e.code || e.message})`; }
  let doc;
  try { doc = JSON.parse(text); } catch { return "is not valid JSON"; }
  return doc?.version === VERSION && Array.isArray(doc.rules) ? "" : `is not a version ${VERSION} taste file`;
}

/** The rules, newest first: { id, rule, on, job, card, at, suggested?, principle? }. A file that cannot be read gives none, said (problem). */
function rules(brandId = null) {
  const why = problem(brandId);
  if (why) logger.warn(`Factory: the taste file ${path.basename(fileOf(brandId))} ${why}: no taste rules apply until it is fixed or removed.`);
  let doc = null;
  try { doc = JSON.parse(fs.readFileSync(fileOf(brandId), "utf8")); } catch { /* none yet, or unreadable: no rules */ }
  return doc?.version === VERSION && Array.isArray(doc.rules) ? doc.rules : [];
}

function save(list) {
  writeJsonAtomic(fileOf(), { version: VERSION, rules: list.slice(0, MAX) });
}

/** Turns a rule on or off, or deletes it; false when there is no such rule. */
function change(id, { on, remove = false } = {}) {
  // (never rewritten from the empty list a damaged file reads as: the rules it still holds are the owner's to recover)
  const why = problem();
  if (why) throw new Error(`the taste file ${why}: fix or remove ${path.basename(fileOf())} in state/taste first`);
  const list = rules();
  const i = list.findIndex((r) => r.id === id);
  if (i < 0) return false;
  if (remove) list.splice(i, 1);
  // (a suggestion kept is a rule: switched on, it leaves the suggestions)
  else list[i] = { ...list[i], on: !!on, ...(on ? { suggested: false } : {}) };
  save(list);
  return true;
}

module.exports = { rules, change, problem, fileOf, MAX };
