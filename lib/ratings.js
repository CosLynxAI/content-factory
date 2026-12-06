/**
 * The owner's ratings as data: the studio's finished-reel page asks for two scores 0-10 in half points, the story and the
 * picture, a line on each and a tap on any class of THE BAR the reel failed, kept in state/ratings.jsonl, one row a
 * rating. Every rated reel is an anchor of the film judge by its picture score (lib/filmJudge.js ratedAnchors), and the
 * judge's error against the owner is measured from them (ownerError), so the calibration grows with every reel rated; the
 * idea step's lessons and the autopost rule (lib/directorSession.js autoposts) read them too. An old row's one number
 * reads as both parts. The debug report never carries a rating.
 */
const fs = require("fs");
const path = require("path");
const { STATE_DIR } = require("./util/paths");
const { IDS } = require("./filmBar");
const FILE = path.join(STATE_DIR, "ratings.jsonl");
const LINE_CHARS = 300;
const PARTS = ["story", "picture"];
const score = (x) => typeof x === "number" && x >= 0 && x <= 10 && Number.isInteger(x * 2);
const lineOf = (s) => String(s ?? "").replace(/\s+/g, " ").trim().slice(0, LINE_CHARS);
// (an old row, one rating and one line: both parts')
const both = ({ rating, line = "", ...rest }) => ({ ...rest, story: rating, picture: rating, storyLine: line, pictureLine: line });

/**
 * Every rating, oldest first, the newest of a job last (a rating given again replaces nothing: the file is a log), as
 * { at, job, story, picture, storyLine, pictureLine, classes }; an old row's rating and line read as both parts'.
 */
function read(file = FILE) {
  try {
    return fs.readFileSync(file, "utf8").split("\n").map((l) => { try { return JSON.parse(l); } catch { return null; } })
      .map((r) => (r && typeof r === "object" && "rating" in r && !("story" in r) ? both(r) : r))
      .filter((r) => r && typeof r.job === "string" && PARTS.every((p) => score(r[p])));
  } catch { return []; }
}

/** The newest rating of `job`, or null. */
const forJob = (job, file = FILE) => read(file).filter((r) => r.job === job).at(-1) || null;

/**
 * Saves one rating: { job, story, picture (each 0-10, half points), storyLine, pictureLine, classes (ids of THE BAR) }.
 * Returns the row. Throws a plain sentence on a rating that is none, so the studio can say it.
 */
function add({ job, story, picture, storyLine = "", pictureLine = "", classes = [] }, { file = FILE } = {}) {
  if (!/^[\w.-]{1,160}$/.test(String(job || ""))) throw new Error("a rating names the reel's job");
  if (![story, picture].every(score)) throw new Error("a rating is a story score and a picture score, each 0 to 10 in half points");
  const row = {
    at: new Date().toISOString(), job, story, picture, storyLine: lineOf(storyLine), pictureLine: lineOf(pictureLine),
    classes: [...new Set((Array.isArray(classes) ? classes : []).map((c) => String(c)).filter((c) => IDS.includes(c)))],
  };
  fs.mkdirSync(path.dirname(file), { recursive: true });
  // (a kill mid-append must not fuse with the next rating: the torn tail is ended first, like the event log's)
  fs.appendFileSync(file, `${require("./events").endTail(file)}${JSON.stringify(row)}\n`);
  return row;
}

module.exports = { FILE, read, forJob, add };
