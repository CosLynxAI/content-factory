// The channel, config.js section 1: what the reels are about, who they are for (the audiences and their shares),
// the brand brief and the caption's site line. No Claude, no network.
require("./_env"); // isolated even when run on its own
const test = require("node:test");
const assert = require("node:assert/strict");
const childProcess = require("node:child_process");
const { withConfig } = require("./_env");
const fx = require("./_fixtures");
const config = require("../config");
const channel = require("../lib/channel");
const doctor = require("../lib/doctor");

// A fork's own channel: two audiences that share nothing with what config.js ships, so every test below holds
// whatever section 1 says.
const READERS = {
  key: "readers", share: 0.75, who: "nurses on the night shift who read on their breaks", insider: false, subreddits: [], feeds: [],
};
const MAKERS = {
  key: "makers", share: 0.25, who: "hardware tinkerers who solder on weekends", insider: true, subreddits: ["arduino"], feeds: ["https://feeds.example.org/makers.xml"],
};
const FORK = { "channel.audiences": [READERS, MAKERS] };

// ---- config.js section 1 ----------------------------------------------------------------------------------

test("config.js section 1, whatever a fork puts there, is a channel the doctor accepts: a topic, audiences whose shares add up, a brief within its cap", () => {
  const ch = config.channel;
  assert.deepEqual(doctor.configProblems(config), [], "section 1 passes the doctor");
  withConfig(FORK, () => assert.deepEqual(doctor.configProblems(config).filter((p) => p.level === "FAIL"), [], "audiences with no panel pass: nothing reads one"));
  assert.ok(ch.topic.trim(), "a topic");
  assert.ok(ch.audiences.length >= 1, "at least one audience");
  assert.equal(new Set(ch.audiences.map((a) => a.key)).size, ch.audiences.length, "unique keys");
  assert.ok(Math.abs(ch.audiences.reduce((t, a) => t + a.share, 0) - 1) <= 0.01, "the shares add up to 1");
  assert.ok(ch.brief.length <= 4000, String(ch.brief.length));
});

// ---- the audience of a run --------------------------------------------------------------------------------

test("ALL is every audience at once: one who, each profile field by audience, the least aware stage, their sources together, and the doctor fails an audience keyed all", () => {
  const CRAFTERS = { ...READERS, key: "crafters", share: 0.2, who: "quilters who post their work online", profile: { life: "They quilt at night.", problem: "Nobody sees the stitches" }, awarenessStage: "solution-aware" };
  withConfig({ ...FORK, "channel.audiences": [{ ...READERS, share: 0.5, profile: { life: "Twelve-hour shifts." }, awarenessStage: "problem-aware" }, { ...MAKERS, share: 0.3 }, CRAFTERS] }, () => {
    const all = channel.audience(channel.ALL);
    assert.deepEqual([all.key, all.share, all.insider, all.form], ["all", 1, false, undefined], "insider only when every one is (readers are not); no form of its own");
    assert.equal(all.who, `${READERS.who}; ${MAKERS.who}; ${CRAFTERS.who} (all of the channel's audiences at once)`);
    assert.deepEqual(all.profile, { life: "readers: Twelve-hour shifts | crafters: They quilt at night", problem: "crafters: Nobody sees the stitches" });
    assert.equal(all.awarenessStage, "problem-aware", "the least aware of them");
    assert.deepEqual([all.subreddits, all.feeds], [["arduino"], ["https://feeds.example.org/makers.xml"]]);
    assert.ok(channel.isAudience("all"));
    assert.equal(channel.audienceOf({ audience: "all" }).who, all.who);
  });
  withConfig(FORK, () => assert.equal(channel.audience("all").panel, undefined, "no panel: nothing in a film reads one"));
  const c = structuredClone(config);
  c.channel.audiences = [{ ...READERS, key: "all", share: 1 }];
  assert.ok(doctor.configProblems(c).some((p) => p.level === "FAIL" && p.path === "channel.audiences[0].key" && /every audience at once/.test(p.problem)));
});

// ---- one system for everyone ------------------------------------------------------------------------------

test("guard: no code names the channel: its people, its audiences' words and its sites live in config.js alone", { skip: !fx.inGitCheckout && "not a git checkout: the guard searches with git grep" }, () => {
  const ch = config.channel;
  const hosts = [ch.site.line].join(" ").match(/\b(?:[a-z0-9-]+\.)+[a-z]{2,}\b/gi) || [];
  // (the bench's recordings are what the web and Claude gave, never code: an encyclopedia page may name a Mark; and a
  // plate photo's credit names its photographer, as its licence asks)
  const grep = (flags, words) => childProcess.spawnSync("git", ["grep", "-n", "-F", "-w", "--untracked", ...flags, ...words.flatMap((w) => ["-e", w]), "--", "lib", "engine/src", "bench", "run.js", "trial.js", "bench.js", ":(exclude)bench/tasks", ":(exclude)bench/pools", ":(exclude)bench/plates/plates.json"], { cwd: fx.ROOT, encoding: "utf8", windowsHide: true });
  // each audience's who, word for word
  const people = grep([], ch.audiences.map((a) => a.who));
  assert.equal(people.status, 1, `git grep found (status ${people.status}):\n${people.stdout}${people.stderr}`);
  // the channel's sites, in any case
  if (hosts.length) {
    const sites = grep(["-i"], [...new Set(hosts.map((h) => h.toLowerCase()))]);
    assert.equal(sites.status, 1, `git grep found (status ${sites.status}):\n${sites.stdout}${sites.stderr}`);
  }
});
