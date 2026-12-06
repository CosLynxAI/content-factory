// How a film builds and lands (lib/perception.js, ported from ReelMimic): cuts against the beat and the hits, the
// tension curve's floors, a peak's build, breath and landing, DTW, the distance's findings, and the crop of a letterboxed film.
require("./_env"); // isolated even when run on its own
const test = require("node:test");
const assert = require("node:assert/strict");
const path = require("node:path");
const { spawnSync } = require("node:child_process");

const P = require("../lib/perception");
const TMP = require("./_fixtures").tmp("perception");

test("cuts on the beat, two frames late, and on the 'and' read as such; hits are held to chance", () => {
  const beats = Array.from({ length: 20 }, (_, i) => i * 0.5);
  const on = P.rhythmOf([1, 2, 3.5, 5], beats, 30);
  assert.equal(on.on_beat, 1);
  assert.equal(on.phase_R, 1);
  assert.ok(on.phase_mean < 0.01 || on.phase_mean > 0.99);
  assert.equal(on.cuts_per_beat, +(4 / 19).toFixed(3));
  const late = P.rhythmOf([1 + 2 / 30, 2 + 2 / 30], beats, 30);
  assert.equal(late.on_beat, 0);
  assert.equal(late.mean_offset_f, 2);
  assert.equal(P.rhythmOf([1.25, 2.25, 3.75], beats, 30).phase_mean, 0.5);
  const hit = P.rhythmOf([1, 4], [], 30, [1, 2, 3, 4]);
  assert.equal(hit.beats, "none");
  assert.equal(hit.on_hit, 1);
  assert.ok(hit.hit_chance > 0 && hit.hit_chance < 0.2);
  assert.equal(P.rhythmOf([1], [], 30).on_beat, undefined, "no beat map: no guessed grid");
});

test("a 1 px jitter in a still film moves the curve under 0.02; a whip moves it past 0.08", () => {
  const n = 120, fps = 30, zero = () => new Float64Array(n);
  const still = { camera: zero(), local: zero(), diff: zero(), cuts: zero(), flash: zero() };
  const jitter = { ...still, camera: Float64Array.from({ length: n }, (_, i) => (i % 2 ? 0.028 : 0)) };
  const whip = { ...still, camera: Float64Array.from({ length: n }, (_, i) => (i >= 60 && i < 66 ? 1.5 : 0)) };
  const max = (a, b) => Math.max(...a.map((v, i) => Math.abs(v - b[i])));
  const base = P.curveOf(still, fps);
  assert.ok(max(P.curveOf(jitter, fps), base) < 0.02);
  assert.ok(max(P.curveOf(whip, fps), base) > 0.08);
});

test("a peak is read as its build, its held breath, the frames its hit takes to land, its hold", () => {
  const fps = 30, T = [];
  for (let i = 0; i < 90; i++) T.push((0.6 * i) / 90); // a 3 s build
  for (let i = 0; i < 15; i++) T.push(0.2); // a 0.5 s held breath
  for (let i = 0; i < 2; i++) T.push(0.6); // the hit lands over two frames
  for (let i = 0; i < 15; i++) T.push(1); // and holds half a second
  for (let i = 0; i < 60; i++) T.push(0.1);
  const [p] = P.peaksOf(T, fps).filter((x) => x.height === 1);
  assert.ok(p, "the hit is a peak");
  assert.ok(p.breath_depth >= 0.35 && p.breath_s >= 0.5 && p.breath_s <= 0.6, JSON.stringify(p));
  assert.ok(p.rise_f <= 3, `lands in ${p.rise_f} f`);
  assert.ok(p.build_s >= 2.5, `build ${p.build_s} s`);
  assert.ok(Math.abs(p.hold_s - 0.57) < 0.1, `holds ${p.hold_s} s`);
  assert.match(P.peakWords(p, fps), /held breath .* the hit lands in \d f/);
});

test("DTW finds a stretched copy close and a different shape far", () => {
  const a = Array.from({ length: 40 }, (_, i) => Math.sin(i / 6));
  const b = Array.from({ length: 60 }, (_, i) => Math.sin(i / 9));
  assert.ok(P.dtw(a, b).cost < 0.06);
  assert.ok(P.dtw(a, b.map((v) => -v)).cost > 0.3);
});

test("distance says, with a time and both numbers, where a line has no hit or lands slower than its gold", () => {
  const curve = (xs) => ({ hz: 8, sound: false, curve: xs, peaks: [], picture: xs, picture_peaks: [] });
  const gold = { slug: "gold-x", bd: { fps: 30, tension: { ...curve(Array(80).fill(0.3)), picture_peaks: [{ t: 3, height: 0.9, prominence: 0.5, breath_s: 0.4, breath_depth: 0.3, rise_f: 2, hold_s: 0.4 }] } } };
  const flat = { fps: 30, tension: curve(Array(80).fill(0.3)) };
  const pair = [{ line: 2, from: 4, to: 7, gfrom: 2, gto: 4 }];
  const [none] = P.distance(flat, gold, pair);
  assert.equal(none.severity, "major");
  assert.match(none.text, /^4-7 s: line 2 .*gold-x 2-4 s.*no hit/);
  const slow = { fps: 30, tension: { ...curve(Array(80).fill(0.3)), picture_peaks: [{ t: 5, height: 0.9, prominence: 0.5, breath_s: 0.4, breath_depth: 0.3, rise_f: 9, hold_s: 0.4 }] } };
  const [late] = P.distance(slow, gold, pair);
  assert.match(late.text, /lands 9 f after the build bottoms out; the gold lands it in 2 f/);
  assert.equal(P.pacingLine({ fps: 30, moments: [] }), "", "a breakdown measured before these blocks says nothing");
});

test("a stretch of silence is no sound, and one sample matched to many is one moment, not many seconds", () => {
  // (a decoded but silent track: no loudness or flux, so the film's curve is its picture alone and sound is false)
  const fr = { w: 4, fps: 10, frames: Array.from({ length: 20 }, () => new Uint8Array(16)) };
  const levels = (e) => ({ t0: 0, hop: 0.1, energy: new Float32Array(20).fill(e), flux: new Float32Array(20) });
  const quiet = P.featuresOf(fr, [], [], levels(0)), loud = P.featuresOf(fr, [], [], levels(1e5));
  assert.deepEqual([quiet.loudness, quiet.flux, Boolean(loud.loudness)], [undefined, undefined, true]);
  // (the gold's 16-sample hit window maps onto 3 of ours: 2 s of path cells, a sixth of a second of the line)
  const curve = (xs) => ({ hz: 8, sound: false, curve: xs, peaks: [], picture: xs, picture_peaks: [] });
  const ours = { fps: 30, tension: curve([0, 0, 0, ...Array(9).fill(0.8)]) };
  const gold = { slug: "gold-x", bd: { fps: 30, tension: curve([...Array(16).fill(0.8), ...Array(32).fill(0)]) } };
  const found = P.distance(ours, gold, [{ line: 1, from: 0, to: 1.5, gfrom: 0, gto: 6 }]);
  assert.deepEqual(found.filter((f) => f.component === "tension"), []);
});

test("the picture inside a letterboxed recording is cropped; a full frame is not", () => {
  const box = path.join(TMP, "box.mp4"), full = path.join(TMP, "full.mp4");
  const make = (vf, out) => spawnSync("ffmpeg", ["-v", "error", "-y", "-f", "lavfi", "-i", "testsrc2=size=360x640:rate=10:duration=3", "-vf", vf, "-pix_fmt", "yuv420p", out], { windowsHide: true });
  make("scale=360:200,pad=360:640:0:220:black", box);
  make("null", full);
  const c = P.cropOf(box);
  assert.ok(c && c.h <= 210 && c.h >= 190 && Math.abs(c.y - 220) <= 4, JSON.stringify(c));
  assert.equal(P.cropOf(full), null);
  // a full-frame talking head, then a framed clip on black for longer: the whole frame is the picture
  const part = path.join(TMP, "part.mp4");
  spawnSync("ffmpeg", ["-v", "error", "-y", "-f", "lavfi", "-i", "testsrc2=size=360x640:rate=10:duration=1", "-f", "lavfi", "-i", "testsrc2=size=360x640:rate=10:duration=3", "-filter_complex", "[0]setsar=1[a];[1]scale=300:300,pad=360:640:30:170:black,setsar=1[b];[a][b]concat=n=2:v=1", "-pix_fmt", "yuv420p", part], { windowsHide: true });
  assert.ok(require("node:fs").existsSync(part));
  assert.equal(P.cropOf(part), null, "a film boxed for part of its length keeps its frame");
});

test("the self-check holds each line to the gold moment out/steal.md says it takes, and says so in one cue-sheet line", () => {
  const fs = require("node:fs");
  const { goldDistance } = require("../lib/filmMeasure");
  const lib = path.join(TMP, "lib");
  const curve = (peaks) => ({ hz: 8, sound: false, curve: Array(80).fill(0.3), peaks: [], picture: Array(80).fill(0.3), picture_peaks: peaks });
  fs.mkdirSync(path.join(lib, "videos", "gold-x"), { recursive: true });
  fs.writeFileSync(path.join(lib, "videos", "gold-x", "breakdown.json"), JSON.stringify({ fps: 30, tension: curve([{ t: 3, height: 0.9, prominence: 0.5, breath_s: 0.4, breath_depth: 0.3, rise_f: 2, hold_s: 0.4 }]) }));
  const drawn = { fps: 30, seconds: 10, tension: curve([]) };
  const lines = [{ start: 0 }, { start: 4 }, { start: 7 }];
  const r = goldDistance(drawn, "1. nothing cited\n2. gold-x 2-4 s: the hit\n", lines, lib);
  assert.equal(r.notes.length, 1);
  assert.match(r.notes[0], /^4-7 s: line 2 .*no hit/);
  assert.match(r.line, /^Against its gold \(gold-x\): 1 difference in/);
  assert.deepEqual(goldDistance(drawn, "2. gold-y 2-4 s: no breakdown here\n", lines, lib), { notes: [], line: "" });
});

test("a line drawn unlike the gold moment it takes is said, in looks.js's words, as a minor difference", () => {
  const sig = (L, flat) => ({ L, a: 0, b: 0, share: 0.8, tones: L < 0.5 ? [0.9, 0.1, 0, 0, 0] : [0, 0, 0, 0.1, 0.9], hue: Array(12).fill(0), flat, edge: 0.05 });
  const curve = { hz: 8, sound: false, curve: [], peaks: [], picture: [], picture_peaks: [] };
  const look = (s) => ({ hz: 4, at: Array(40).fill(0), sigs: { 0: s } });
  const ours = { fps: 30, tension: curve, look: look(sig(0.1, 0.9)) };
  const gold = { slug: "gold-x", bd: { fps: 30, tension: curve, look: look(sig(0.95, 0.2)) } };
  const [f] = P.distance(ours, gold, [{ line: 1, from: 0, to: 3, gfrom: 1, gto: 4 }]);
  assert.equal(f.component, "look");
  assert.equal(f.severity, "minor");
  assert.match(f.text, /rendered as flat fill where the gold moment is photo or rendered texture/);
  const lightFlat = { slug: "gold-x", bd: { fps: 30, tension: curve, look: look(sig(0.95, 0.9)) } };
  assert.equal(P.distance(ours, lightFlat, [{ line: 1, from: 0, to: 3, gfrom: 1, gto: 4 }]).length, 0, "a palette alone is the brand's");
  assert.equal(P.distance(ours, { slug: "gold-x", bd: { fps: 30, tension: curve, look: look(sig(0.1, 0.9)) } }, [{ line: 1, from: 0, to: 3, gfrom: 1, gto: 4 }]).length, 0);
});
