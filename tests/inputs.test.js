// The owner's own footage (lib/inputs.js): files taken by their bytes, the speaker's lines found word for word in
// their clip. No network.
require("./_env");
const test = require("node:test");
const assert = require("node:assert/strict");
const fs = require("node:fs");
const path = require("node:path");

const inputs = require("../lib/inputs");
const { tmp } = require("./_fixtures");

test("footage is taken by its bytes, never its name: a folder's own files, no subfolder or link, at most MAX_FILES", () => {
  const dir = tmp("footage-files");
  fs.writeFileSync(path.join(dir, "a.png"), Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]));
  fs.writeFileSync(path.join(dir, "b.jpg"), Buffer.from([0xff, 0xd8, 0xff, 0xe0]));
  fs.writeFileSync(path.join(dir, "c.mp4"), Buffer.concat([Buffer.from([0, 0, 0, 0x18]), Buffer.from("ftypisom")]));
  fs.writeFileSync(path.join(dir, "d.webm"), Buffer.from([0x1a, 0x45, 0xdf, 0xa3, 0]));
  fs.writeFileSync(path.join(dir, "evil.mp4"), "#!/bin/sh\nrm -rf /\n");
  fs.writeFileSync(path.join(dir, "notes.txt"), "hello");
  fs.mkdirSync(path.join(dir, "sub"));
  fs.writeFileSync(path.join(dir, "sub", "x.png"), Buffer.from([0x89, 0x50, 0x4e, 0x47]));
  const { files, skipped } = inputs.filesOf([dir, path.join(dir, "missing.mp4")]);
  assert.deepEqual(files.map((f) => [path.basename(f.file), f.kind]), [["a.png", "picture"], ["b.jpg", "picture"], ["c.mp4", "video"], ["d.webm", "video"]]);
  assert.ok(skipped.some((s) => /^evil\.mp4: not a video/.test(s)), "a script named .mp4 is refused by its bytes");
  assert.ok(skipped.some((s) => /^sub: not a plain file/.test(s)), "no subfolder");
  assert.ok(skipped.some((s) => /missing\.mp4: not found$/.test(s)));
  const many = Array.from({ length: inputs.MAX_FILES + 2 }, (_, i) => { const f = path.join(dir, `p${String(i).padStart(2, "0")}.png`); fs.writeFileSync(f, Buffer.from([0x89, 0x50, 0x4e, 0x47])); return f; });
  assert.equal(inputs.filesOf(many).files.length, inputs.MAX_FILES);
});

test("the speaker's lines are theirs: each found word for word in its clip, else the line's problem", () => {
  const clip = { id: "clip1", seconds: 7, words: Array.from({ length: 20 }, (_, i) => ({ w: i === 4 ? "Don't," : `w${i}`, start: 0.5 + i * 0.3, end: 0.75 + i * 0.3 })) };
  assert.deepEqual(inputs.spanOf(clip.words, "w2 w3 don't w5"), [2, 5], "case and punctuation aside");
  assert.equal(inputs.spanOf(clip.words, "w2 w5"), null, "never joined across a gap");
  assert.equal(inputs.spanOf(clip.words, "w2 w3 really w5"), null, "never added to");
  // (a language written without spaces: the writer's one "word" is the transcriber's several)
  const ja = ["今日は", "とても", "いい", "天気", "です", "ね"].map((w, i) => ({ w, start: i * 0.4, end: i * 0.4 + 0.3 }));
  assert.deepEqual(inputs.spanOf(ja, "とてもいい天気です。"), [1, 4]);
  assert.equal(inputs.spanOf(ja, "とてもいい天"), null, "never ending inside a word");
  assert.equal(inputs.spanOf(ja, "今日はいい天気"), null, "never joined across a gap");
  const { cuts, problems } = inputs.cutsOf({ scenes: [{ voiceover: "w1 w2 w3", from: "clip1" }, { voiceover: "" }, { voiceover: "w9 w10", from: "clip9" }, { voiceover: "w12 w99", from: "clip1" }, { voiceover: "w18 w19", from: "clip1" }] }, [clip]);
  assert.deepEqual(cuts.map((x) => [x.scene, x.first, x.last]), [[1, 1, 3], [5, 18, 19]]);
  assert.ok(cuts[0].from < 0.8 && cuts[0].from > 0.62, "a breath before its first word, never into the one before");
  assert.ok(cuts[0].to > 1.65 && cuts[0].to <= 1.8, "a breath after its last");
  assert.ok(Math.abs(cuts[1].to - 6.6) < 1 / 60, "the last word's breath, inside the clip");
  for (const x of cuts) assert.ok(Math.abs((x.to - x.from) * 30 - Math.round((x.to - x.from) * 30)) < 0.05, "each part whole frames long: its picture and sound end together");
  assert.equal(problems.length, 2);
  assert.match(problems[0], /Line 3 says words, but its "from" \("clip9"\) is none/);
  assert.match(problems[1], /Line 4's say is not said word for word in clip1/);
});

