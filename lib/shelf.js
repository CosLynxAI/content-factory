/**
 * The shelf (library/shelf.json): the gold reels a reel learns from (the owner's moodboard), each named by the one move it
 * teaches and grouped by what it teaches, and the negative shelf: films that show what an article or a
 * typed plan turned into a video gives. The concept writer reads its catalog lines (catalogLines) and, with
 * its judge and the treatment writer, looks at the sheets of a few of its films (conceptSheets); a reel's
 * agent is given 3-4 of its films as references (pickReferences), each with a 16-frame sheet of the whole
 * film, a hook strip (its first 3 s frame by frame, which a sheet shows one or two frames of) and its motion
 * print (motionPrint.js: its rhythm, its camera, its holds), and the whole shelf as
 * craft/shelf.md in a workspace (shelfDoc). The level a reel is held to is THE TARGET's films: the owner's examples alone,
 * else the films that fit the reel's form (each entry's `forms`).
 *
 * Never throws: a missing or broken shelf.json is an empty shelf, with one warning. Another creator's film comes from
 * its recipe (lib/store.js, library/recipes.json): downloaded, its video with its sheet and hook strip made from it (the
 * downloadFilms switch), else still frames taken by watching its public page in the user's Chrome (lib/filmView.js);
 * its motion print is ours and committed (makeSheets: node run.js --shelf-sheets). A film with a video here and no
 * sheet yet gets them in state/ when a reel first needs them (ensureSheet, ensureHook, ensureMotion); a film whose source is gone
 * is off the shelf; one not made yet is read through its study (lib/library.js pictureOf, studyOf).
 */
const fs = require("fs");
const path = require("path");
const library = require("./library");
const store = require("./store");
const media = require("./util/media");
const recipes = require("./recipes");
const motionPrint = require("./motionPrint");
const { STATE_DIR } = require("./util/paths");
const { logger } = require("./util/log");

// (read where the library is now: a run reads the view it froze, library.freeze)
const shelfFile = () => path.join(library.LIB, "shelf.json");
const videosDir = () => path.join(library.LIB, "videos");
const SHEETS_DIR = path.join(STATE_DIR, "shelf-sheets");
const MOTION_DIR = path.join(STATE_DIR, "shelf-motion");
/** The shelf's groups, in craft/shelf.md's order, each with its heading. */
const GROUPS = { awe: "awe", "how-it-works": "how it works", numbers: "numbers", character: "character", form: "form", type: "type", material: "material" };
// A film's folder name: a slug from a treatment is model output, so it never becomes a path unless it is one.
const SLUG = /^[a-z0-9][a-z0-9-]*$/i;

const warned = new Set();
const warnOnce = (msg) => { if (!warned.has(msg)) { warned.add(msg); logger.warn(msg); } };
const isText = (v) => typeof v === "string" && v.trim() !== "";
// (a film whose recipe's source is gone is passed over: another takes its place)
const inLibrary = (slug) => Boolean(library.film(slug)) && !store.dead(`videos/${slug}/contact.jpg`);
/** The shelf as the code uses it: entries that are not complete, or whose film is not in library/videos/, are dropped. */
function load() {
  let raw;
  try {
    raw = JSON.parse(fs.readFileSync(shelfFile(), "utf8"));
  } catch (e) {
    warnOnce(`Factory shelf: library/shelf.json cannot be read (${e.code || e.message}); the shelf is empty.`);
    return { films: [], negative: [] };
  }
  const list = (v) => (Array.isArray(v) ? v : []);
  const films = list(raw?.films)
    .filter((f) => f && SLUG.test(String(f.slug)) && GROUPS[f.group] && isText(f.device) && Array.isArray(f.serves) && inLibrary(f.slug))
    .map((f) => ({ slug: f.slug, group: f.group, device: f.device, serves: f.serves, vertical: f.vertical === true, forms: list(f.forms).filter((x) => typeof x === "string"), example: f.example === true }));
  const negative = list(raw?.negative)
    .filter((x) => x && SLUG.test(String(x.slug)) && isText(x.lesson) && inLibrary(x.slug))
    .map((x) => ({ slug: x.slug, lesson: x.lesson }));
  return { films, negative };
}

/** Whether a film is on the shelf (a negative is not). */
const has = (slug) => load().films.some((f) => f.slug === slug);
/** The folders a call may open more of the shelf in: the films' own and state/'s sheets (catalogLines names the files). */
/**
 * How a study's story goes, from its "Story and value" section: { story: its Structure line, else the section's first
 * line ("" without one), nested: lines are indented under that line (the digest reads the one line and drops them) }.
 */
function storyIn(text) {
  const section = String(text || "").replace(/\r\n/g, "\n").split(/^## /m).find((x) => /^\d+\.\s*Story and value/i.test(x));
  const lines = section ? section.split("\n").slice(1).filter((l) => l.trim()) : [];
  const at = Math.max(0, lines.findIndex((l) => /^-\s*\**Structure\**:?\**\s*(.+)$/i.test(l.trim())));
  const structure = /^-\s*\**Structure\**:?\**\s*(.+)$/i.exec((lines[at] || "").trim());
  const indent = (l) => l.length - l.trimStart().length;
  return { story: (structure ? structure[1] : (lines[at] || "").trim().replace(/^-\s*/, "")).trim(), nested: !!lines[at + 1] && indent(lines[at + 1]) > indent(lines[at]) };
}

/** How a film's story goes (storyIn's story, from its study.md); "" without one. */
function storyOf(slug) {
  let text = "";
  try { text = fs.readFileSync(library.film(slug)?.promptFile || "", "utf8"); } catch { return ""; }
  return storyIn(text).story;
}

/**
 * THE GOLD STORIES: one line per shelf film, how its story goes (storyOf, else its device), each cut to `chars`: the
 * level the writers who pick a story hold theirs to, never a menu of shapes. "" when the shelf is empty.
 */
function goldDigest({ chars = 700 } = {}) {
  const cut = (t) => (t.length > chars ? `${t.slice(0, chars - 3).trim()}...` : t);
  return load().films.map((f) => `- ${f.slug} [${GROUPS[f.group]}]: ${cut(storyOf(f.slug) || f.device)}`).join("\n");
}

/** A film's video when this copy has it on disk (a bought copy never has a gold reel's), else null. */
const videoOf = (slug) => library.film(slug)?.video || null;
const librarySheet = (slug) => path.join(videosDir(), slug, "sheet16.jpg");
const stateSheet = (slug) => path.join(SHEETS_DIR, `${slug}.jpg`);
const libraryHook = (slug) => path.join(videosDir(), slug, "hook.jpg");
const stateHook = (slug) => path.join(SHEETS_DIR, `${slug}-hook.jpg`);

const libraryMotion = (slug) => path.join(videosDir(), slug, "motion.json");
const stateMotion = (slug) => path.join(MOTION_DIR, `${slug}.json`);

/** A film's motion print: the committed one in the library, else one made here in state/, else null. */
function motionOf(slug) {
  if (!SLUG.test(String(slug || ""))) return null;
  for (const file of [libraryMotion(slug), stateMotion(slug)]) {
    const p = motionPrint.readPrint(file);
    if (p) return p;
  }
  return null;
}

/** A film's motion print, made in state/shelf-motion/ from its video when it has none yet; null when it cannot have one. */
function ensureMotion(slug) {
  const have = motionOf(slug);
  if (have || !SLUG.test(String(slug || "")) || !videoOf(slug)) return have;
  try {
    const p = motionPrint.printOf(videoOf(slug));
    if (!p) throw new Error("its frames cannot be read");
    motionPrint.writePrint(stateMotion(slug), p);
    return p;
  } catch (e) {
    logger.warn(`Factory shelf: no motion print for ${slug} (${e.message}).`);
    return null;
  }
}

/** A film's 16-frame sheet: the committed one in the library, else one made here in state/, else null. */
function sheetPath(slug) {
  if (!SLUG.test(String(slug || ""))) return null;
  return [library.film(slug)?.sheet, stateSheet(slug)].find((p) => p && fs.existsSync(p)) || null;
}

/** Makes a film's sheet at `out` from its video (`seconds` long, as ffprobe reads it): 16 frames spread over the whole film, 4x4, each 320 px wide (lib/recipes.js, the steps its recipe names). */
const makeSheet = (slug, out, seconds) => recipes.makeSheet(videoOf(slug), out, seconds);

/** Makes a film's hook strip at `out` from its video: its first 3 s frame by frame, 8 a second (24 frames). */
const makeHook = (slug, out, vertical) => recipes.makeHook(videoOf(slug), out, vertical);

/** A film's hook strip: the committed one in the library, else one made here in state/, else null. */
function hookPath(slug) {
  if (!SLUG.test(String(slug || ""))) return null;
  return [library.film(slug)?.hook, stateHook(slug)].find((p) => p && fs.existsSync(p)) || null;
}

/**
 * Every shelf film's sheet, hook strip and motion print (node run.js --shelf-sheets, run once by the owner, who commits
 * them): into library/videos/<slug>/sheet16.jpg, hook.jpg and motion.json, or with `into: "state"` into state/. One
 * row per film; what a film already has is kept (`skipped` when it has all three), and a film with no video is
 * skipped (it is read through its code). Each video is probed: its shape is the film's `vertical` flag, and
 * a flag in shelf.json that says otherwise fails the row with the fix (pickReferences keeps a 9:16 film
 * among a reel's references by it).
 */
function makeSheets({ into = "library" } = {}) {
  return load().films.map(({ slug, vertical: flagged }) => {
    if (!videoOf(slug)) return { slug, ok: true, skipped: "no video here: its recipe downloads it or watches its page, else it is read through its study or its code" };
    const { width, height, seconds } = media.probe(videoOf(slug));
    const vertical = height > width;
    const flag = width && height && vertical !== flagged ? `library/shelf.json says "vertical": ${flagged}, but the video is ${width}x${height}: set it to ${vertical}` : "";
    const row = { slug, ok: !flag, vertical, ...(flag ? { error: flag } : {}) };
    const sheetOut = into === "state" ? stateSheet(slug) : librarySheet(slug);
    const hookOut = into === "state" ? stateHook(slug) : libraryHook(slug);
    const motionOut = into === "state" ? stateMotion(slug) : libraryMotion(slug);
    const hasSheet = fs.existsSync(sheetOut), hasHook = fs.existsSync(hookOut), hasMotion = Boolean(motionPrint.readPrint(motionOut));
    if (hasSheet && hasHook && hasMotion) return { ...row, skipped: "it has its sheet, hook strip and motion print" };
    try {
      if (!hasSheet) makeSheet(slug, sheetOut, seconds);
      if (!hasHook) makeHook(slug, hookOut, vertical);
      if (!hasMotion) {
        const p = motionPrint.printOf(videoOf(slug), { seconds });
        if (!p) throw new Error("no motion print: its frames cannot be read");
        motionPrint.writePrint(motionOut, p);
      }
      return row;
    } catch (e) {
      return { slug, ok: false, vertical, error: String(e.message).slice(0, 200) };
    }
  });
}

module.exports = { load, has, storyIn, storyOf, goldDigest, sheetPath, hookPath, motionOf, ensureMotion, makeSheets };
