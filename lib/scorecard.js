/**
 * The run's scorecard: <job>/scorecard.json, one row per class of the bar, filled as each stage measures it, so
 * "is this film heading to 8" is seen at the stage that measured it, never only at the end. A row is
 * { cls, title, value, band, status, by, at, note }: the latest value a stage measured for the class, the band it is held to
 * ({ green: [lo, hi], amber: [lo, hi] }: green inside the first, amber inside the second, red outside both), who measured
 * it and when. Each row set is a note on the run's event log ({ scorecard: row }), so the studio's run page shows it
 * live (red first), and the run report keeps the card. A stage with a new measure calls set() with its own band; the
 * judges' verdicts fill theirs here (fromVerdict). Never throws: a card that cannot be written is logged.
 */
const fs = require("fs");
const path = require("path");
const events = require("./events");
const { logger } = require("./util/log");
const { writeJsonAtomic } = require("./util/json");

const FILE = "scorecard.json";
// The classes of the bar (lib/filmBar.js FILM_BAR, the owner's failure classes), in the card's order: the bar's own text and
// the notes ledger name the same ids.
const CLASSES = Object.fromEntries(require("./filmBar").FILM_BAR.map((c) => [c.id, c.title]));

const inside = (v, r) => Array.isArray(r) && r.length === 2 && v >= r[0] && v <= r[1];
/** A value's colour in its band: green, amber or red; "measured" with no band to hold it to. */
const statusOf = (value, band) => (!band ? "measured" : inside(value, band.green) ? "green" : inside(value, band.amber) ? "amber" : "red");

/** The card of `job` (default: the job the run writes to now): { cls: row }, {} with none. */
function read(job = events.jobDir()) {
  try { return JSON.parse(fs.readFileSync(path.join(job, FILE), "utf8")) || {}; } catch { return {}; }
}

/**
 * Sets the row of class `cls` (one of CLASSES) to `value` held to `band`, measured `by` (a stage, a judge, a check),
 * with an optional `note`. Returns the row, or null for an unknown class or outside a job.
 */
function set(cls, { value, band = null, by, note = "" }, { job = events.jobDir() } = {}) {
  if (!CLASSES[cls] || !job || !Number.isFinite(value)) return null;
  const row = { cls, title: CLASSES[cls], value: Math.round(value * 1000) / 1000, band, status: statusOf(value, band), by: String(by || ""), at: new Date().toISOString(), ...(note ? { note: String(note).slice(0, 300) } : {}) };
  try {
    writeJsonAtomic(path.join(job, FILE), { ...read(job), [cls]: row });
  } catch (e) {
    logger.warn(`Factory: the scorecard's ${cls} row was not written (${e.message}).`);
    return null;
  }
  const step = events.current();
  events.note(step && step !== "run" ? step : "film", { scorecard: row });
  if (row.status === "red") logger.info(`Factory scorecard: ${CLASSES[cls]} is red (${row.value}${note ? `: ${note}` : ""}), measured by ${row.by}.`);
  return row;
}

/** The card as lines, red first, then amber, green and measured, each "Class: status value (by)". */
function lines(card) {
  const order = { red: 0, amber: 1, green: 2, measured: 3 };
  return Object.values(card).filter((r) => CLASSES[r?.cls]).sort((a, b) => order[a.status] - order[b.status])
    .map((r) => `${CLASSES[r.cls]}: ${r.status} ${r.value}${r.band?.green ? ` (green ${r.band.green.join("-")})` : ""}, by ${r.by}${r.note ? `: ${r.note}` : ""}`);
}

module.exports = { CLASSES, FILE, statusOf, read, set, lines };
