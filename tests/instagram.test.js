require("./_env"); // isolated even when run on its own
const test = require("node:test");
const assert = require("node:assert/strict");
const fs = require("fs");
const path = require("path");

// The posting rules lib/instagram.js keeps (hours, caption); the posting itself is tested in instagramChrome.test.js.
const config = require("../config");
const queue = require("../lib/queue");
const ig = require("../lib/instagram");

// ---------------------------------------------------------------- when, and what the caption says

test("posting hours: outside config.instagram.postHours (local time, end hour excluded, wrapping past midnight) nothing posts", (t) => {
  const keep = config.instagram.postHours;
  t.after(() => { config.instagram.postHours = keep; });
  fs.writeFileSync(path.join(queue.STATE_DIR, "queue.json"), JSON.stringify({ items: [] }));
  const at = (hour) => new Date(2026, 9, 12, hour, 30).getTime();
  config.instagram.postHours = "";
  assert.deepEqual(ig.canPostNow(at(4)), { ok: true }, "unset: any time");
  config.instagram.postHours = "17-23";
  assert.deepEqual([16, 17, 22, 23].map((hr) => ig.canPostNow(at(hr)).ok), [false, true, true, false]);
  assert.deepEqual(ig.canPostNow(at(23)), { ok: false, reason: "outside the posting hours (17-23)" });
  config.instagram.postHours = "22-2";
  assert.deepEqual([21, 22, 0, 1, 2].map((hr) => ig.canPostNow(at(hr)).ok), [false, true, true, true, false]);
});

test("posting hours: config.instagram.postHours is read as a window, and one that is not a window means any time (never 'never')", () => {
  const warned = [];
  const read = (hours) => ig.postWindow(hours, (m) => warned.push(m));
  assert.deepEqual(read("17-23"), { start: 17, end: 23, label: "17-23" });
  assert.deepEqual(read(" 22 - 2 "), { start: 22, end: 2, label: "22-2" });
  assert.deepEqual(read("0-24"), { start: 0, end: 24, label: "0-24" });
  assert.equal(read(""), null);
  assert.equal(warned.length, 0);
  for (const bad of ["17", "17-17", "25-3", "evenings"]) assert.equal(read(bad), null, bad);
  assert.equal(warned.length, 4);
  // the account is the channel's (channel.accounts.instagram), its "@" dropped
  const keep = config.channel.accounts;
  try {
    config.channel.accounts = { instagram: " @example_channel" };
    assert.equal(require("../lib/channel").account("instagram"), "example_channel");
  } finally {
    config.channel.accounts = keep;
  }
});

// ---------------------------------------------------------------- the reel's material

test("material: a title's topic words are its stems; short acronyms are topic words", () => require("./_env").withConfig({ "channel.subject.commonWords": ["AI"] }, () => {
  // (AI is a common word of this story's subject: two stories that share only it are not one)
  const { topicWords } = require("../lib/assets");
  assert.deepEqual([...topicWords("Google's TPU v7 beats Nvidia GPUs on LLM inference, says AI lab")].sort(), ["beat", "googl", "gpu", "inferenc", "llm", "nvidia", "tpu"]);
  // a word and its plural are one stem: a page on phones is on a story about a phone
  assert.deepEqual([...topicWords("Why phones update their time automatically | The Verge")].sort(), ["automatically", "phone", "verg"]);
  assert.ok(topicWords("How your phone knows the clocks changed").has("phone"));
  // and two words never meet: an "e" after one consonant tells them apart, one after two goes with every ending
  for (const [a, b] of [["Why planes fly lower in winter", "Your pension plan is changing"], ["Rate cuts this spring", "Rats in the kitchen"], ["The site went down", "Sits still for the scan"]]) {
    const one = topicWords(a);
    assert.ok(![...topicWords(b)].some((w) => one.has(w)), `${a} | ${b}`);
  }
  assert.deepEqual([...topicWords("Changes changed changing change")], ["chang"]);
  assert.deepEqual([...topicWords("Boxes, watches and batteries")].sort(), ["battery", "box", "watch"]);
  assert.deepEqual([...topicWords("BREAKING: NEW TPU CHIP")].sort(), ["break", "chip"], "a title all in capitals has no acronyms to tell");
}));

