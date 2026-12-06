// The channel's story strategy: the story platform and the goal (channel.story, channel.goal: the previous
// release's channel.json still passes the doctor), and the setup run's proposal of both.
require("./_env");
const test = require("node:test");
const assert = require("node:assert/strict");
const fs = require("node:fs");
const path = require("node:path");
const fixtures = require("./_fixtures");
const config = require("../config");
const channelFile = require("../lib/channelFile");
const doctor = require("../lib/doctor");
const research = require("../lib/research");


test("channel.json of the previous release (version 2, no story and no goal) migrates, passes the doctor and reads the defaults", () => {
  const file = path.join(fixtures.tmp("story-migrate"), "channel.json");
  const old = { version: 2, channel: { name: "Acme" } };
  fs.writeFileSync(file, JSON.stringify(old));
  const got = channelFile.read(file);
  assert.equal(got.problem, undefined);
  const next = structuredClone(config);
  channelFile.apply(next, file);
  assert.equal(next.channelFile.problem, null);
  assert.deepEqual([next.channel.goal, next.channel.story], ["both", {}], "config.js's own defaults stand");
  assert.deepEqual(doctor.configProblems(next).filter((p) => /^channel\.(story|goal)/.test(p.path)), []);
});

test("the setup run proposes the story platform and the goal: each field capped, lists unique, an unknown goal dropped, laid on the draft only while the doctor passes it", () => {
  const raw = { story: { customer: "c".repeat(500), proposition: "Bread worth queueing for", proofs: ["a", "a", "b", "c", "d", "e", "f"], mascot: "x" }, goal: "trust", persona: { purpose: "p" } };
  const setup = research.setupOf(raw);
  assert.equal(setup.story.customer.length, doctor.STORY_MAX.customer);
  assert.deepEqual(setup.story.proofs, ["a", "b", "c", "d", "e"]);
  assert.ok(!("mascot" in setup.story));
  assert.equal(setup.goal, "trust");
  assert.equal(research.setupOf({ ...raw, goal: "viral" }).goal, "");
  assert.ok(research.SETUP_JSON.includes('"goal": "trust | reach | both"'));
  const base = { channel: { ...structuredClone(config.channel), topic: "bread" }, topics: structuredClone(config.topics) };
  const out = research.fill(base.channel, base.topics, { setup });
  assert.deepEqual([out.channel.goal, out.channel.story.proposition, Object.keys(out.filled).filter((k) => ["story", "goal"].includes(k))], ["trust", "Bread worth queueing for", ["story", "goal"]]);
  assert.deepEqual(doctor.configProblems({ ...structuredClone(config), channel: out.channel, topics: out.topics }).filter((p) => /^channel\.(story|goal)/.test(p.path)), []);
});

