// The guide PDF's source (scripts/make-guide.js, docs/guide/): nothing unfinished in its text, every picture it
// names on disk, every chapter titled for the contents page, and none of the system's own names in it.
require("./_env");
const test = require("node:test");
const assert = require("node:assert/strict");
const fs = require("node:fs");
const path = require("node:path");
const { assemble, units, imagesOf, UNFINISHED, DIR } = require("../scripts/make-guide");

const html = assemble();

test("the guide holds no TODO or placeholder text", () => {
  const hit = html.replace(/<[^>]*>/g, " ").match(UNFINISHED);
  assert.equal(hit, null, `unfinished text: ${hit && hit[0]}`);
});

test("every image the guide references exists", () => {
  const srcs = imagesOf(html);
  assert.ok(srcs.length > 0);
  const missing = srcs.filter((s) => !fs.existsSync(path.resolve(DIR, s)));
  assert.deepEqual(missing, []);
});

test("every chapter has a title for the contents page", () => {
  const list = units(html);
  assert.ok(list.filter((u) => u.kind === "chapter").length >= 18);
  for (const u of list) if (u.kind !== "front") assert.ok(u.title, `untitled unit ${u.id}`);
});

// The guide teaches the craft with public tools; Content Factory's internals (its kits, plates, bench, vault, stages and
// files) stay out of it. A press kit is not ours.
test("the guide names none of the system's internals", () => {
  const hit = html.replace(/<[^>]*>/g, " ").match(/\b((?<!press )kits?|plates|bench|vault|treatment|storyboard|gold gate|config\.js|fixes\.md|calls\.json)\b|engine\/plates|lib\//i);
  assert.equal(hit, null, `internal name: ${hit && hit[0]}`);
});
