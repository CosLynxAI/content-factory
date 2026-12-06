// A reel's campaign (lib/campaign.js): its sanitising, the audience it names (no sign-off of its own), and the goal's
// block (nothing without one).
require("./_env");
const test = require("node:test");
const assert = require("node:assert/strict");
const campaign = require("../lib/campaign");
const { audiences } = require("../lib/channel");

test("campaign: the goal is trimmed, its control characters made spaces and capped; an audience the channel does not name is none; no approval field: every finished reel waits for its sign-off", () => {
  const c = campaign.of({ goal: `  sign-ups\u0000 for the\nspring\u2028sale\u001b[31m ${"x".repeat(400)}`, audience: "nobody", approval: true });
  assert.ok(c.goal.startsWith("sign-ups for the spring sale [31m x"));
  assert.ok(c.goal.length <= campaign.GOAL_CHARS);
  assert.doesNotMatch(c.goal, /[\u0000-\u001f\u007f-\u009f\u2028\u2029]/);
  assert.equal(c.audience, null);
  assert.equal(c.approval, undefined, "a campaign never carries an approval");
  assert.equal(campaign.of({ audience: audiences()[0].key }).audience, audiences()[0].key);
  assert.equal(campaign.of({ audience: "all" }).audience, "all", "New reel's everyone: every audience at once");
  assert.deepEqual(campaign.of(null), { voice: "", music: "", form: "", seconds: null, frames: [], creative: {}, ad: false, goal: "", audience: null, brief: "", url: "", hold: false, make: false, dir: "", footage: [], examples: [] });
  process.env.FACTORY_CAMPAIGN = "{not json";
  try { assert.deepEqual(campaign.get(), { voice: "", music: "", form: "", seconds: null, frames: [], creative: {}, ad: false, goal: "", audience: null, brief: "", url: "", hold: false, make: false, dir: "", footage: [], examples: [] }); } finally { delete process.env.FACTORY_CAMPAIGN; }
});

test("campaign: the owner's ask holds only what the owner gave, in their words, ranked over everything", () => {
  const a = campaign.askOf({ brief: "A teaser that never names the system", form: "showreel", voice: "off", creative: { mustNots: ["show the product"], cta: "Comment SYSTEM" }, examples: ["x", "y"] });
  assert.match(a, /^# The owner's ask\n\n.*this wins/s);
  for (const x of ["A teaser that never names the system", "- Form: showreel", "- Narration: none", "- Must not: show the product", "- Call to action: Comment SYSTEM", "- Examples: 2"]) assert.ok(a.includes(x), x);
  assert.doesNotMatch(campaign.askOf({ brief: "Plain" }), /^- /m, "no default the factory filled in is written as the owner's");
});

test("campaign: the creative brief's overflow counts real entries, so blank rows never reject an in-limit brief", () => {
  const eight = Array.from({ length: 8 }, (_, i) => ({ kind: "text", text: `must ${i + 1}` }));
  const six = Array.from({ length: 6 }, (_, i) => `no ${i + 1}`);
  assert.deepEqual(campaign.creativeOverflow({ mandatories: [{ text: "" }, ...eight, "  ", null, { kind: "url" }], mustNots: ["", ...six, " \n ", 7] }), [], "eight real mandatories and six real exclusions fit whatever blank rows sit among them");
  assert.equal(campaign.creativeOf({ mandatories: [{ text: "" }, ...eight], mustNots: ["", ...six] }).mandatories.length, 8, "what the overflow lets through is what the film keeps");
  const over = campaign.creativeOverflow({ mandatories: [{ text: "" }, ...eight, "the ninth"], mustNots: ["", ...six, "the seventh"] });
  assert.equal(over.length, 2);
  assert.match(over[0], /^mandatory 9 past the 8 .*"the ninth"/);
  assert.match(over[1], /^exclusion 7 past the 6 .*"the seventh"/);
});
