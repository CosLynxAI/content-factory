/**
 * The recent pieces the ledger holds, newest first: what a new film's look, captions and music are kept apart from.
 */
const config = require("../config");
const queue = require("./queue");

// Ledger statuses that are no piece: a production failure, a story skipped as too thin to teach anything.
const UNMADE = ["failed", "skipped"];

/** Recent produced pieces, newest first (rendered or posted, held or not). */
function recent(n = config.film.noveltyWindow) {
  return queue.load().items.filter((it) => it.status && !UNMADE.includes(it.status))
    .sort((a, b) => Date.parse(b.createdAt) - Date.parse(a.createdAt)).slice(0, n);
}

module.exports = { recent };
