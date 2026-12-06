// The reel's own look at itself while it is made: each line held to the gold move out/steal.md says it takes
// (filmMeasure.lineNotes), and the finished mix as its judge sees it (lib/hearing.js filmStrip), free.
require("./_env"); // isolated even when run on its own
const test = require("node:test");
const assert = require("node:assert/strict");
const fs = require("node:fs");
const path = require("node:path");

const { lineNotes, stealMoments } = require("../lib/filmMeasure");
const TMP = require("./_fixtures").tmp("selfcheck");

test("out/steal.md's gold moment per line: the strip it watched, else the slug and its seconds", () => {
  const m = stealMoments("# Steal\n1. gold-camera-never-stops 4.37-4.73 s | take: the roll\n2. out/watch/gold-scatter-2-1.5-2.25.jpg | take: x\n3. refs/line-3-tessel.jpg | no gold\n2. gold-other 1-2 s");
  assert.deepEqual(m.get(1), { slug: "gold-camera-never-stops", from: 4.37, to: 4.73 });
  assert.deepEqual(m.get(2), { slug: "gold-scatter-2", from: 1.5, to: 2.25 }, "a slug ending in a digit, and the line's first citation");
  assert.equal(m.has(3), false);
});

test("a line whose chosen gold move is not in its seconds gets a note; a short gold move, a present one, an uncited line do not", () => {
  const lib = path.join(TMP, "lib");
  const gold = (slug, motion) => {
    fs.mkdirSync(path.join(lib, "videos", slug), { recursive: true });
    fs.writeFileSync(path.join(lib, "videos", slug, "breakdown.json"), JSON.stringify({ size: [1080, 1920], moments: [{ at: [4.3, 4.8], motion }] }));
  };
  const roll = { part: "frame", kind: "roll", ease: "in-expo", frames: 7, factor: 1.45, per_frame: [-1, -2, -4, -6, -9, -13, -19], unit: "deg/frame", carried: { per_frame: [-7, -5] } };
  gold("gold-whip", [roll]);
  gold("gold-tick", [{ part: "element", kind: "travel", ease: "out-cubic", frames: 3, per_frame: [9, 4, 1], unit: "px/frame" }]);
  const lines = [{ start: 0, end: 3.8 }, { start: 4, end: 7.5 }, { start: 8, end: 11 }, { start: 11.5, end: 14 }];
  const pan = { part: "frame", kind: "pan", ease: "linear", frames: 12, per_frame: Array(12).fill(5), unit: "px/frame" };
  const drawn = { seconds: 15, size: [1080, 1920], moments: [
    { at: [5, 5.4], motion: [pan] },
    { at: [9, 9.3], motion: [{ ...roll, carried: null }] },
    { at: [12, 12.3], motion: [{ ...roll }] },
  ] };
  const steal = "1. gold-tick 4.3-4.8 s\n2. out/watch/gold-whip-4.3-4.8.jpg\n3. gold-whip 4.3-4.8 s\n4. gold-whip 4.3-4.8 s\n5. gold-whip 4.3-4.8 s";
  const notes = lineNotes(drawn, steal, lines, lib);
  assert.equal(notes.length, 2, notes.join("\n"));
  assert.match(notes[0], /^4-8 s: line 2 takes gold-whip 4\.3-4\.8 s .*frame roll in-expo over 7 f \(x1\.45\/f\), carried across its cut; measured in these seconds: no frame roll at all \(the moves here: frame pan linear over 12 f\).*--against gold-whip@4\.3-4\.8/);
  assert.match(notes[1], /^8-12 s: line 3 .*its roll stops at the cut/);
  assert.deepEqual(lineNotes(null, steal, lines, lib), []);
  // (a filmed person's own movement in the gold is nothing the line is told to build)
  gold("gold-talk", [{ part: "subject", kind: "travel", ease: "linear", frames: 12, per_frame: Array(12).fill(30), unit: "px/frame" }]);
  assert.deepEqual(lineNotes(drawn, "2. gold-talk 4.3-4.8 s", lines, lib), []);
  // (a line longer than the watch tool's window is offered its first 8 s to watch, a window the tool takes)
  assert.match(lineNotes({ ...drawn, seconds: 30, moments: [] }, "1. gold-whip 4.3-4.8 s", [{ start: 2 }, { start: 20 }], lib)[0], /--at 2\.0-10\.0 --against/);
});

test("our mix as its judge sees it, free: 10 s a row of frames over the spectrogram and the waveform, each cue a line", { skip: require("node:child_process").spawnSync("ffmpeg", ["-version"], { windowsHide: true }).status !== 0 }, () => {
  const hearing = require("../lib/hearing");
  const { probe } = require("../lib/util/media");
  const file = path.join(TMP, "reel.mp4");
  require("../lib/util/media").ffmpeg(["-f", "lavfi", "-i", "testsrc2=size=180x320:rate=30:duration=14", "-f", "lavfi", "-i", "sine=frequency=2000:duration=14", "-shortest", "-c:v", "libx264", "-pix_fmt", "yuv420p", "-c:a", "aac", file]);
  const out = hearing.filmStrip(file, path.join(TMP, "sound-strip.jpg"), { cues: [{ t: 1, role: "move" }, { t: 12.5 }], seconds: 14 });
  const { width, height } = probe(out);
  assert.equal(width, 1920);
  const row = probe(hearing.soundStrip(file, [0, 10], path.join(TMP, "row.jpg"), { fps: 2 }).file).height;
  assert.equal(height, 2 * row, "two rows: 0-10 s and 10-14 s");
  assert.deepEqual(fs.readdirSync(TMP).filter((f) => /\.row\d+\.jpg$/.test(f)), [], "the rows' files go");
  // (each cue in its role's colour, the move at 1 s is cyan, a tenth of the way across the first row)
  const px = require("node:child_process").spawnSync("ffmpeg", ["-v", "error", "-i", out, "-vf", `crop=1:1:192:${row - 30}`, "-f", "rawvideo", "-pix_fmt", "rgb24", "-"], { windowsHide: true }).stdout;
  assert.ok(px[1] > 150 && px[2] > 150 && px[0] < 120, `a cyan line at 1 s (${[...px]})`);
  // (a film of 10 s or less is one row: vstack takes two inputs or more, so that row is the strip)
  const one = hearing.filmStrip(file, path.join(TMP, "short-strip.jpg"), { cues: [{ t: 1 }], seconds: 8 });
  assert.deepEqual([probe(one).width, probe(one).height], [1920, row]);
  // (a film whose sound ends before its picture, as a downloaded one can by a second: a moment at its end gets a strip of silence, not an ffmpeg error)
  const longer = path.join(TMP, "audio-short.mp4");
  require("../lib/util/media").ffmpeg(["-f", "lavfi", "-i", "testsrc2=size=180x320:rate=30:duration=4", "-f", "lavfi", "-i", "sine=frequency=2000:duration=1", "-c:v", "libx264", "-pix_fmt", "yuv420p", "-c:a", "aac", longer]);
  assert.ok(fs.existsSync(hearing.soundStrip(longer, [3.2, 3.8], path.join(TMP, "past-audio.jpg"), { fps: 30 }).file));
});

test("a Build film (film join's log beside the silent cut) is checked without a missing-sidecar note; with no log at all the note stands", { skip: require("node:child_process").spawnSync("ffmpeg", ["-version"], { windowsHide: true }).status !== 0 }, () => {
  const out = path.join(TMP, "built", "out");
  fs.mkdirSync(out, { recursive: true });
  const reel = path.join(out, "reel.mp4");
  require("../lib/util/media").ffmpeg(["-f", "lavfi", "-i", "testsrc2=size=180x320:rate=30:duration=3", "-f", "lavfi", "-i", "sine=frequency=500:duration=3", "-shortest", "-c:v", "libx264", "-pix_fmt", "yuv420p", "-c:a", "aac", reel]);
  const { selfCheck } = require("../lib/filmMeasure");
  assert.match(selfCheck(reel), /sidecar/);
  fs.writeFileSync(path.join(out, "film-silent.mp4.json"), JSON.stringify({ fps: 30, frames: 90, beats: [], media: { loaded: [] } }));
  assert.doesNotMatch(selfCheck(reel), /sidecar/);
  assert.match(selfCheck(reel), /^LOOK WHERE FILMS BREAK, by eye at full size: the first frame, the last frame, both sides of every join, the fastest move/m);
  fs.writeFileSync(path.join(out, "beats.json"), JSON.stringify([{ id: "a", from: 0, to: 1.5 }, { id: "b", from: 1.5, to: 3 }]));
  assert.match(selfCheck(reel), /both sides of every join \(1\.50 s\)/);
});

test("cue notes read film join's cue list", () => {
  const { cueNotes } = require("../lib/filmCheck");
  const still = Buffer.alloc(4096 * 4096);
  const frameAt = () => still;
  const cue = [{ t: 1, kind: "impact" }];
  assert.match(cueNotes("x.mp4", cue, { frameAt })[0] || "", /^1\.00 s: the "impact" sound lands where nothing happens/);
});
