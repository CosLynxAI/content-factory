// A skipped duty is refused (lib/opus.js runClaude for a handed file refused); a measurement that fails to run is a note and the run goes on (lib/events.js unmeasured); a
// judge is never skipped for time. These phrasings are the old paths that logged a skip and went on: none
// may come back into lib/.
require("./_env");
const fs = require("fs");
const path = require("path");
const { test } = require("node:test");
const assert = require("node:assert/strict");

const LIB = path.join(__dirname, "..", "lib");
const files = (d) => fs.readdirSync(d, { withFileTypes: true }).flatMap((e) => (e.isDirectory() ? files(path.join(d, e.name)) : e.name.endsWith(".js") ? [path.join(d, e.name)] : []));

const OLD = [
  [/goes on despite/i, "a segment that went on despite its failing check"],
  [/without being seen/i, "kits named without their boards opened, logged and gone on"],
  [/refused once/i, "a reply refused once, then gone on with what was open"],
  [/\brefuseOnce\b/, "the one-refusal exit"],
  [/too little time left/i, "a judge skipped for time"],
  [/skipped: \$\{Math\.max/, "a judge skipped for time"],
  [/the reference is dropped/i, "a film named unwatched, dropped with a warning"],
  [/as THE LEVEL but never opened it/, "a level film named unwatched, dropped with a warning"],
  [/even when its reply was refused/i, "open items kept as an issue after the refusal"],
  [/gold it was handed unwatched`, evidence/, "gold left unwatched, kept as an issue"],
];

test("no agent skip path comes back: every old 'goes on' phrasing is gone from lib/", () => {
  const hits = [];
  for (const f of files(LIB)) {
    const lines = fs.readFileSync(f, "utf8").split("\n");
    lines.forEach((l, i) => { for (const [re, what] of OLD) if (re.test(l)) hits.push(`${path.relative(LIB, f)}:${i + 1}: ${what}`); });
  }
  assert.deepEqual(hits, []);
});
