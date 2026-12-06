// The edit pass: THE EDIT READ, the voice's clips and the take fitted to its length.
require("./_env");
const fs = require("fs");
const path = require("path");
const { test } = require("node:test");
const assert = require("node:assert/strict");
const fx = require("./_fixtures");
const er = require("../lib/editRead");
const voice = require("../lib/voice");
const { ffmpeg, probe } = require("../lib/util/media");

// A 30 s print: cuts every 3 s (a metronome of shots), landings every 0.6 s (a metronome of beats) in the first two
// thirds and every 1.5 s in the last.
const print = () => {
  const landings = [];
  for (let t = 0.3; t < 20; t += 0.6) landings.push({ t: Math.round(t * 100) / 100, kind: "change" });
  for (let t = 21; t < 30; t += 1.5) landings.push({ t, kind: "change" });
  return { seconds: 30, fps: 10, transitions: [3, 6, 9, 12, 15, 18, 21, 24, 27].map((t) => ({ t, kind: "cut" })), landings, holds: [{ from: 27.5, to: 29 }], stats: { holdShare: 0.05 }, camera: [] };
};

test("the edit read of a print: shot lengths, rates per sixth, holds, flurries, the peak, the spread, the last third and the beats in a row", () => {
  const r = er.readPrint(print());
  assert.deepEqual(r.shots, [3, 3, 3, 3, 3, 3, 3, 3, 3, 3]);
  assert.equal(r.cutRate.length, 6);
  assert.equal(r.firstChange, 0.3);
  assert.equal(r.spread.cv, 0);
  assert.ok(r.thirds < 0.6, `the last third's changes fall (${r.thirds})`);
  assert.ok(r.neighbours.length >= 1, "beats of 0.6 s side by side");
  assert.equal(r.holds.length, 1);
  assert.deepEqual(er.flurriesOf([1, 1.3, 1.6, 4, 4.2]), [{ from: 1, to: 1.6, cuts: 3 }]);
  assert.deepEqual(er.neighboursOf([0, 1, 2, 3.5, 4.4, 5.3, 6.2, 9]), [{ from: 3.5, to: 6.2, lens: [0.9, 0.9, 0.9] }], "the first and last spans are the hook's and the close's");
  assert.equal(er.readPrint(null), null);
});

test("the edit read's notes: advice with its numbers, at most one a class; a target that closes held spares the sag; a flat tempo under the target's is named", () => {
  const read = { ...er.readPrint(print()), typeExits: [8], pushes: [12], plannedPeak: 0.8, tempo: { spread: 1.5, bursts: 0, moves: 9 } };
  const notes = er.notesOf(read).map((n) => n.change).join("\n");
  for (const re of [/the last third changes .* \(under 60%\)/, /beats \(the spans between landings\) of 0\.6, 0\.6, 0\.6, 0\.6, 0\.6, 0\.6 and \d+ more s side by side/, /the story's peak \(the payoff\) is at 80%/, /type leaves on its own at 8 s/, /a camera move into the picture cuts away at 12 s/]) assert.match(notes, re);
  assert.ok(er.notesOf(read).every((n) => n.kind === "edit"));
  const held = er.notesOf(read, { slugs: ["x"], thirds: 0.4, spread: 3 }).map((n) => n.change).join("\n");
  assert.doesNotMatch(held, /last third/, "the target closes held too: no sag note");
  assert.match(held, /tempo spread of the designed moves .* is 1\.5, under the target's lowest 3/);
  assert.deepEqual(er.notesOf(null), []);
});

test("the eye across the cuts: no focus and a big jump with nothing carrying it are facts, never notes; the table prints ours beside the target's", () => {
  const read = { ...er.readPrint(print()), trace: [{ t: 3, a: null, b: { centre: [0, 0] }, jump: null, none: true }, { t: 6, a: { centre: [100, 100] }, b: { centre: [900, 1700] }, jump: 0.8, none: false, moved: false }, { t: 9, a: { centre: [0, 0] }, b: { centre: [900, 1700] }, jump: 0.8, none: false, moved: true }] };
  const f = er.facts(read);
  assert.equal(f.length, 2);
  assert.match(f[0], /^3 s: the cut lands out of a frame with no focal point/);
  assert.match(f[1], /^6 s: the eye jumps 80% of the frame's diagonal/);
  const t = er.table(read, { slugs: ["gold-a"], cutRate: [1, 1, 1, 1, 1, 1], landRate: [2, 2, 2, 2, 2, 2], shots: [1, 2], thirds: 0.9, spread: 4 });
  assert.match(t, /against gold-a/);
  assert.match(t, /cuts a second, per sixth: .* \(target: 1 1 1 1 1 1\)/);
});

test("tempoOf: the spread of the moves' peak speeds and the bursts out of a hold, from a breakdown", () => {
  const move = (at, peak) => ({ part: "element", per_frame: [0, peak, 0], unit: "px/frame", at: [at, at + 0.1] });
  const bd = { size: [1000, 1000], moments: [{ motion: [move(1, 10), move(2, 20), move(3, 40), move(4, 80), move(5, 100)] }] };
  const t = er.tempoOf(bd, [{ from: 3, to: 5 }]);
  assert.equal(t.moves, 5);
  assert.equal(t.spread, 10, "p90 10 over p10 1 (hundredths of the width a frame)");
  assert.equal(t.bursts, 1, "the fastest quarter starting as a hold ends");
  assert.equal(er.tempoOf({ moments: [] }), null);
});

test("refRead: a reference read from its print and breakdown once, then from the cache", () => {
  const dir = fx.tmp("edit-read-cache");
  let reads = 0;
  const o = { dir, motionOf: () => { reads++; return print(); }, breakdownOf: () => null };
  assert.equal(er.refRead("gold-x", o).seconds, 30);
  assert.equal(er.refRead("gold-x", o).slug, "gold-x");
  assert.equal(reads, 1);
  assert.equal(er.targetOf([null, { slug: "a", thirds: 0.7, tempo: { spread: 3 }, cutRate: [], landRate: [], shots: [] }, { slug: "b", thirds: 0.5, tempo: { spread: 2 } }]).spread, 2);
});

// A take of three lines: words at 0.2-1.0, 1.4-3.0, 3.6-5.0 s of a 5.3 s read.
const take = () => {
  const w = (word, start, end, scene) => ({ w: word, start, end, scene });
  return { seconds: 5.3, words: [w("One", 0.2, 0.5, 1), w("two.", 0.6, 1.0, 1), w("Three", 1.4, 1.9, 2), w("four.", 2.5, 3.0, 2), w("Five", 3.6, 4.2, 3), w("six.", 4.5, 5.0, 3)],
    scenes: [{ scene: 1, start: 0.2, end: 1.0 }, { scene: 2, start: 1.4, end: 3.0 }, { scene: 3, start: 3.6, end: 5.0 }] };
};

test("the take as clips: one a line, cut at its word edges, never carrying a neighbour's breath", () => {
  assert.deepEqual(voice.clipsOf(take()), [
    { line: 1, from: 0.12, to: 1.2, first: 0.2, last: 1.0 },
    { line: 2, from: 1.32, to: 3.2, first: 1.4, last: 3.0 },
    { line: 3, from: 3.52, to: 5.2, first: 3.6, last: 5.0 },
  ]);
});

test("layClips lays the clips at their places: as long as the last one's end, the edges faded", { skip: !fx.hasFfmpeg }, () => {
  const dir = fx.tmp("voice-clips");
  const file = path.join(dir, "take.wav");
  ffmpeg(["-f", "lavfi", "-i", "sine=frequency=220:duration=5.3", "-ar", "48000", "-ac", "1", file]);
  const at = [0.12, 1.2, 4.4];
  const out = voice.layClips(voice.clipsOf(take()).map((c, i) => ({ ...c, file, at: at[i] })), path.join(dir, "laid.wav"));
  assert.ok(Math.abs(probe(out).seconds - 6.08) < 0.1, `${probe(out).seconds} s: the last clip ends at 6.08 s`);
});

test("the take's length: inside the asked band within 10% says nothing; off it, the timeline closes the pauses first, then more or fewer words", () => {
  const { lengthNote } = require("../lib/boardSound");
  const t = take();
  const at = (seconds) => ({ ...t, seconds });
  const form = { seconds: [8, 12] };
  assert.equal(lengthNote(at(8), form), "");
  const short = lengthNote(at(3), form);
  assert.match(short, /under by more than 10%/);
  assert.match(short, /node run\.js timeline closes the pauses first .*add to the lines' words in storyboard\.json \(keep the hook and the payoff\), then voice take$/);
  const long = lengthNote(at(30), form);
  assert.match(long, /over by more than 10%/);
  assert.match(long, /node run\.js timeline closes the pauses first .*cut about \d+ words from the middle lines in storyboard\.json .*then voice take$/);
});

