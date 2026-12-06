require("./_env");
const test = require("node:test");
const assert = require("node:assert/strict");
const config = require("../config");

test("on a Pro plan every effort runs one step lower (xhigh -> high, high -> medium); Max and Ultra run as written", () => {
  const opus = require("../lib/opus");
  const was = config.models.plan;
  try {
    config.models.plan = "pro";
    assert.deepEqual(["xhigh", "high", "medium"].map(opus.planEffort), ["high", "medium", "low"]);
    assert.equal(opus.claudeArgs([], { effort: "xhigh" })[opus.claudeArgs([], { effort: "xhigh" }).indexOf("--effort") + 1], "high");
    for (const plan of ["max", "ultra"]) { config.models.plan = plan; assert.deepEqual(["xhigh", "high"].map(opus.planEffort), ["xhigh", "high"]); }
  } finally { config.models.plan = was; }
});
