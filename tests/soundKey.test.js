// The sound's pitch: the music's key and an effect's note read in Node (lib/key.js), a recording tuned to the key, a pitch
// shift that keeps its length where ffmpeg has rubberband, the made kinds on the key's notes (lib/sfx.js). No network.
require("./_env");
const test = require("node:test");
const assert = require("node:assert/strict");
const path = require("node:path");

const key = require("../lib/key");
const sfx = require("../lib/sfx");
const { writeWav } = require("../lib/util/wav");
const { tmp, hasFfmpeg } = require("./_fixtures");

const SR = 48000;
/** Mono samples at `sr`: the sum of `partials` ([hz, amplitude]) for `seconds`, dying away as exp(-decay t). */
const tone = (partials, seconds, decay = 0, sr = SR) => Float32Array.from({ length: Math.round(seconds * sr) }, (_, i) => partials.reduce((a, [hz, amp]) => a + amp * Math.sin((2 * Math.PI * hz * i) / sr), 0) * Math.exp((-decay * i) / sr));
const NAMES = key.NAMES;
const hz = (name) => 440 * 2 ** ((key.parseNote(name) - 69) / 12);

test("key: the notes a track plays and its bass root are read from its spectrum", () => {
  // an A minor pentatonic over an A1 sub, as the reference reel's score reads: A1 (55 Hz), then A C D E G above it
  const partials = [[55, 1], ...["A2", "C3", "D3", "E3", "G3", "A3", "C4", "E4"].map((n) => [hz(n), 0.4])];
  const k = key.keyOfPcm(tone(partials, 6, 0, 11025), 11025);
  assert.equal(NAMES[k.tonic], "A", "the bass root");
  assert.deepEqual(k.notes.map((pc) => NAMES[pc]).sort(), ["A", "C", "D", "E", "G"]);
  assert.equal(key.keyOfPcm(new Float32Array(11025), 11025), null, "silence has no key");
  const file = path.join(tmp("key"), "track.wav");
  const wide = tone(partials, 6);
  writeWav(file, wide, wide, { sampleRate: SR });
  if (hasFfmpeg) assert.deepEqual([...key.keyOf(file, { start: 1, seconds: 4 }).notes].sort(), [...k.notes].sort(), "from a file, as the mix reads a track's window");
  assert.equal(key.keyOf(path.join(tmp("key"), "none.wav")), null, "an unreadable file has none");
});

test("note: a bell's pitch is read to the cent; a noise has none; the catalogue's notes parse", () => {
  const n = key.noteOf(tone([[hz("B6") * 2 ** (30 / 1200), 1]], 0.8, 4), SR, 0);
  assert.equal(n.note, "B6");
  assert.ok(Math.abs(n.cents - 30) <= 3, `${n.cents} cents`);
  let r = 5;
  const noise = Float32Array.from({ length: SR }, () => ((r = (r * 1103515245 + 12345) >>> 0) / 2 ** 32 - 0.5));
  assert.equal(key.noteOf(noise, SR, 0), null);
  assert.equal(key.parseNote("F#7"), 102);
  assert.ok(Number.isNaN(key.parseNote("nope")));
  const rows = Object.entries(sfx.CATALOG).filter(([, s]) => s.note);
  assert.ok(rows.length >= 5, "the library's pitched files carry their note");
  for (const [f, s] of rows) assert.ok(Number.isFinite(key.parseNote(s.note)) && Math.abs(s.cents) <= 50, `${f}: ${s.note} ${s.cents}`);
});

test("made kinds: a cue's note is kept when it parses, on a made kind only; a thump is a hit", () => {
  const ev = sfx.normalizeEvents({ sfx: [{ t: 1, kind: "body", note: "E5" }, { t: 3, kind: "thump", note: "zz" }, { t: 5, kind: "tick", note: "E5" }] }, 8);
  assert.deepEqual(ev.map((e) => [e.kind, e.synth, e.note]), [["body", "body", "E5"], ["thump", "thump", undefined], ["tick", undefined, undefined]], "a note that does not parse is dropped, a recording keeps its own");
  assert.equal(sfx.roleOf({ kind: "thump" }), "hit");
});

