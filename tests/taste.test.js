// Taste memory (lib/taste.js): the file is the brand's (its channel id), moved once from the topic-hash name; its
// suggestions are kept or dropped on the Taste page.
require("./_env");
const test = require("node:test");
const assert = require("node:assert/strict");
const crypto = require("node:crypto");
const fs = require("node:fs");
const path = require("node:path");

const config = require("../config");
const taste = require("../lib/taste");
const { STATE_DIR } = require("../lib/util/paths");

const dir = path.join(STATE_DIR, "taste");
const clean = () => fs.rmSync(dir, { recursive: true, force: true });

test("the taste file is the brand's: named by its channel id, and the old file the topic's hash named is moved to it once", () => {
  clean();
  const old = path.join(dir, `${crypto.createHash("sha1").update(String(config.channel.topic || "")).digest("hex").slice(0, 12)}.json`);
  fs.mkdirSync(dir, { recursive: true });
  fs.writeFileSync(old, JSON.stringify({ version: 1, rules: [{ id: "a", rule: "Never a flat grey frame", on: true, job: "j", card: 1, at: new Date().toISOString() }] }));
  const file = taste.fileOf();
  assert.equal(path.basename(file), `${require("../lib/channels").currentId()}.json`);
  assert.ok(fs.existsSync(file) && !fs.existsSync(old), "moved, not copied");
  assert.deepEqual(taste.rules().map((r) => r.rule), ["Never a flat grey frame"], "its rules came with it");
  assert.equal(taste.fileOf(), file, "asked again: the same file, nothing moved");
  clean();
});

test("a suggestion kept is a rule: switched on, it leaves the suggestions; removed, it is gone", () => {
  clean();
  const file = taste.fileOf();
  fs.mkdirSync(path.dirname(file), { recursive: true });
  fs.writeFileSync(file, JSON.stringify({ version: 1, rules: [{ id: "s1", rule: "Fill the whole frame, edge to edge; words stay in the read zone.", on: false, suggested: true, principle: true, job: "job-1", card: 1, at: new Date().toISOString() }] }));
  assert.equal(taste.change("nope", { on: true }), false, "no such rule");
  assert.ok(taste.change("s1", { on: true }));
  assert.deepEqual(taste.rules().map((r) => [r.on, r.suggested, r.job]), [[true, false, "job-1"]]);
  assert.ok(taste.change("s1", { remove: true }));
  assert.deepEqual(taste.rules(), []);
  clean();
});

test("a taste file that cannot be read is said, and never rewritten from the empty list it reads as; a brand with no file has no problem", () => {
  clean();
  assert.equal(taste.problem(), "", "no file yet: no rules kept");
  const file = taste.fileOf();
  fs.mkdirSync(path.dirname(file), { recursive: true });
  fs.writeFileSync(file, "{ not json");
  const { logger } = require("../lib/util/log");
  const warn = logger.warn, said = [];
  logger.warn = (m) => said.push(String(m));
  try {
    assert.deepEqual(taste.rules(), []);
    assert.match(said.join("\n"), /is not valid JSON: no taste rules apply/);
  } finally { logger.warn = warn; }
  assert.match(taste.problem(), /not valid JSON/);
  assert.throws(() => taste.change("a", { on: true }), /fix or remove/);
  assert.equal(fs.readFileSync(file, "utf8"), "{ not json", "the damaged file is left for the owner");
  fs.writeFileSync(file, JSON.stringify({ version: 2, rules: [] }));
  assert.match(taste.problem(), /not a version 1 taste file/);
  clean();
});
