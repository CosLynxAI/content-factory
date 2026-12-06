// The run's scorecard (lib/scorecard.js): each class of the bar set as a stage measures it, held to its band
// (green, amber, red), kept at its latest in <job>/scorecard.json and noted on the run's log for the studio.
require("./_env");
const test = require("node:test");
const assert = require("node:assert/strict");
const fs = require("node:fs");
const path = require("node:path");
const { tmp } = require("./_fixtures");
const scorecard = require("../lib/scorecard");

test("a row is held to its band, kept at its latest, and an unknown class or a job-less run sets nothing", () => {
  const job = tmp("scorecard");
  const band = { green: [8, 16], amber: [5, 20] };
  assert.deepEqual(["green", "amber", "red", "measured"], [scorecard.statusOf(12, band), scorecard.statusOf(18, band), scorecard.statusOf(25, band), scorecard.statusOf(25, null)]);
  const row = scorecard.set("sound", { value: 25, band, by: "mix", note: "the bed sits 25 dB under the voice" }, { job });
  assert.deepEqual([row.cls, row.title, row.status, row.by], ["sound", "Sound", "red", "mix"]);
  scorecard.set("sound", { value: 12, band, by: "mix" }, { job });
  scorecard.set("voice", { value: 153, by: "voice" }, { job });
  const card = JSON.parse(fs.readFileSync(path.join(job, scorecard.FILE), "utf8"));
  assert.deepEqual(Object.values(card).map((r) => [r.cls, r.value, r.status]), [["sound", 12, "green"], ["voice", 153, "measured"]], "the latest value of each class");
  assert.deepEqual(scorecard.read(job), card);
  scorecard.set("hook", { value: 3, band: { green: [0, 0], amber: [1, 2] }, by: "judge" }, { job });
  assert.deepEqual(scorecard.lines(scorecard.read(job)).map((l) => l.split(" ")[0]), ["Hook:", "Sound:", "Voice:"], "the card reads red first");
  assert.equal(scorecard.set("vibes", { value: 1, by: "x" }, { job }), null);
  assert.equal(scorecard.set("sound", { value: NaN, by: "x" }, { job }), null);
  assert.equal(scorecard.set("sound", { value: 1, by: "x" }, { job: null }), null);
});

