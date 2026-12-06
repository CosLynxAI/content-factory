// Posting from the user's own Chrome is off until the user turns it on, with one plain line, the same in setup, the
// studio and the terms; the logged-in research (demand) is a topic source, on by default.
require("./_env");
const test = require("node:test");
const assert = require("node:assert/strict");
const fs = require("fs");
const path = require("path");

const ROOT = path.join(__dirname, "..");

test("account choice: setup and the studio say the posting line word for word", () => {
  const { POSTING_CHOICE } = require("../lib/setup");
  assert.match(POSTING_CHOICE, /it's your choice to switch on\. Off: you get a ready-to-post pack\.$/);
  assert.ok(fs.readFileSync(path.join(ROOT, "lib/studio/public/app.js"), "utf8").includes(`const POSTING_CHOICE = ${JSON.stringify(POSTING_CHOICE)};`));
});
