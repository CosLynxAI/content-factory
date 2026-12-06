// A `known` fact backed by a saved research page holds; one naming no page does not (LAUNCH #127).
require("./_env");
const fs = require("fs");
const path = require("path");
const { test } = require("node:test");
const assert = require("node:assert/strict");
const { tmp } = require("./_fixtures");
const { VERBS } = require("../lib/tools/verbs");

test("facts: a known-tier fact backed by a saved research page holds", () => {
  const ws = tmp("facts-known");
  fs.mkdirSync(path.join(ws, "research"), { recursive: true });
  fs.writeFileSync(path.join(ws, "source.md"), "# T\nStory words here.\n");
  fs.writeFileSync(path.join(ws, "research", "prices.md"), "# Prices\nSignups rose 5 percent after the relaunch.\n");
  fs.writeFileSync(path.join(ws, "facts.json"), JSON.stringify([
    { say: "Signups rose 5 percent.", tier: "known", source: "Signups rose 5 percent after the relaunch.", ref: "prices" },
    { say: "Signups doubled.", tier: "known", source: "Signups rose 5 percent after the relaunch.", ref: "no-such-page" },
  ]));
  const r = VERBS.facts.run([], { ws });
  assert.match(r.text, /1 of 2 facts hold/, r.text);
  assert.match(r.text, /no-such-page.*is not one of its reference pages|dropped: Signups doubled/, r.text);
  const kept = JSON.parse(fs.readFileSync(path.join(ws, "facts.checked.json"), "utf8"));
  assert.equal(kept.length, 1);
  assert.equal(kept[0].ref, "prices");
});
