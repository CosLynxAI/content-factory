// The payoff's sound: where it lands (music.payoffOf, from the voice or an unnarrated film's bars). No network, no Claude.
require("./_env");
const test = require("node:test");
const assert = require("node:assert/strict");
const fs = require("node:fs");
const path = require("node:path");

const music = require("../lib/music");
const mix = require("../lib/mix");
const config = require("../config");
const { ffmpeg } = require("../lib/util/media");
const { hasFfmpeg, hasFfprobe } = require("./_fixtures");

const media = () => hasFfmpeg && hasFfprobe;
const lavfi = (file, src, seconds) => ffmpeg(["-f", "lavfi", "-i", src, "-t", String(seconds), "-ar", "48000", file]);

const SCENES = () => [1, 2, 3, 4, 5].map((n) => ({ voiceover: `line ${n}`, beats: 8 }));
const SPOKEN = { scenes: [{ scene: 1, start: 0.2, end: 2.5 }, { scene: 2, start: 2.8, end: 5 }, { scene: 3, start: 5.3, end: 8 }, { scene: 5, start: 9, end: 12 }] };

test("payoff: a narrated film's is the line of its last reveal step, else its close, spoken; its hit lands just before the first word", () => {
  const sb = { scenes: SCENES(), treatment: { shows: [{ line: 2 }, { line: 3 }, { line: 9 }] } };
  assert.deepEqual(music.payoffOf(sb, SPOKEN), { line: 3, hit: 5.15, start: 5.3, end: 8 }, "the last step inside the script");
  assert.deepEqual(music.payoffOf({ scenes: SCENES(), treatment: {} }, SPOKEN), { line: 5, hit: 8.85, start: 9, end: 12 }, "no steps: the close");
  assert.equal(music.payoffOf({ scenes: SCENES(), treatment: { shows: [{ line: 4 }] } }, SPOKEN).line, 5, "a line with no words takes the next spoken one's");
  assert.equal(music.payoffOf(sb, null), null, "no take, no payoff: nothing planned on a guess");
  assert.equal(music.payoffOf({ scenes: [] }, SPOKEN), null);
  // Settled on its line's scene, it is read back without the voice (the mix, the judges).
  const marked = music.markPayoff(sb, SPOKEN);
  assert.deepEqual(marked.scenes[2].payoff, { hit: 5.15, start: 5.3, end: 8 });
  assert.equal(marked.scenes.filter((s) => s.payoff).length, 1);
  assert.deepEqual(music.payoffOf({ scenes: marked.scenes }), { line: 3, hit: 5.15, start: 5.3, end: 8 });
  assert.equal(music.markPayoff(sb, null), sb, "nothing to settle: the storyboard as it was");
});

test("payoff: an unnarrated film's is the line marked rewind, else its last, on the downbeat its bars reach", () => {
  const script = [{}, {}, { mark: "rewind" }, { mark: "hold" }];
  const sb = { narrated: false, bpm: 120, scenes: [8, 8, 8, 4].map((beats) => ({ beats })), treatment: { script } };
  assert.deepEqual(music.payoffOf(sb), { line: 3, hit: 8, start: 8, end: 11.5 });
  assert.deepEqual(music.payoffOf({ ...sb, treatment: { script: [] } }), { line: 4, hit: 12, start: 12, end: 13.5 });
});

