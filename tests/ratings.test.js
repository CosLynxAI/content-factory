// The owner's ratings (lib/ratings.js): a story score and a picture score 0-10 in half points a reel, a line on each, the classes it failed.
require("./_env"); // isolated even when run on its own
const test = require("node:test");
const assert = require("node:assert/strict");
const fs = require("node:fs");
const os = require("node:os");
const path = require("node:path");
const ratings = require("../lib/ratings");

const tmp = (name) => fs.mkdtempSync(path.join(os.tmpdir(), `factory-${name}-`));

test("ratings: a story and a picture score 0-10 in half points, a line each and the classes the reel failed; the newest rating of a reel stands; an old one number reads as both", () => {
  const dir = tmp("ratings");
  const file = path.join(dir, "ratings.jsonl");
  assert.throws(() => ratings.add({ job: "j1", story: 11, picture: 5 }, { file }), /each 0 to 10 in half points/);
  assert.throws(() => ratings.add({ job: "j1", story: 6.25, picture: 5 }, { file }), /half points/);
  assert.throws(() => ratings.add({ job: "j1", story: 6 }, { file }), /a story score and a picture score/);
  assert.throws(() => ratings.add({ job: "../x", story: 5, picture: 5 }, { file }), /names the reel's job/);
  const row = ratings.add({ job: "j1", story: 6.5, picture: 4, storyLine: "  the turn   lands \n late ", pictureLine: "flat voice", classes: ["voice", "nonsense", "voice"] }, { file });
  assert.deepEqual([row.story, row.picture, row.storyLine, row.pictureLine, row.classes], [6.5, 4, "the turn lands late", "flat voice", ["voice"]]);
  ratings.add({ job: "j1", story: 7, picture: 6.5 }, { file });
  assert.deepEqual([ratings.forJob("j1", file).story, ratings.forJob("j1", file).picture], [7, 6.5], "the newest rating of a reel stands");
  fs.appendFileSync(file, `${JSON.stringify({ at: "2026-11-30T10:00:00.000Z", job: "old", rating: 6, classes: ["hook"], line: "no context" })}\n`);
  const old = ratings.forJob("old", file);
  assert.deepEqual([old.story, old.picture, old.storyLine, old.pictureLine, old.classes, "rating" in old], [6, 6, "no context", "no context", ["hook"], false]);
});
