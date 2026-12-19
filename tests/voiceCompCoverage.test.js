// The comp must not throw a TypeError when no take has a clip for a sentence.
const test = require("node:test");
const assert = require("node:assert/strict");
const media = require("../lib/util/media");
media.activeLevel = () => 0;
media.probe = () => ({ seconds: 10 });
const voice = require("../lib/voice");

test("comp returns null when no take has timing for a sentence", () => {
  const script = [{ scene: 1, text: "First sentence." }, { scene: 2, text: "Second sentence." }];
  // Both takes have a clip for line 1 but neither has one for line 2.
  const take = {
    file: "take.wav",
    words: [
      { w: "First", start: 0, end: 0.4, scene: 1 },
      { w: "sentence", start: 0.4, end: 0.8, scene: 1 },
    ],
    scenes: [
      { scene: 1, start: 0, end: 0.8, text: "First sentence." },
      { scene: 2, start: 0, end: 0, text: "Second sentence." },
    ],
    seconds: 10,
    read: { lines: [{ scene: 1, distance: 0.1 }, { scene: 2, distance: 0.1 }] },
  };
  const takes = [{ ...take }, { ...take, file: "take2.wav" }];
  const out = require("node:path").join(require("node:os").tmpdir(), "comp-coverage-test.wav");
  assert.equal(voice.comp(takes, script, out), null);
});
