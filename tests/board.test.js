// THE BOARD (lib/board.js, node run.js board): the lead's shots in film order, checked against the timeline and
// reported, never held: runs of one kind, a picture twice, pages, the joins that carry nothing; out/board.jpg.
require("./_env");
const test = require("node:test");
const assert = require("node:assert/strict");
const fs = require("node:fs");
const path = require("node:path");
const fx = require("./_fixtures");
const board = require("../lib/board");

const BEATS = ["hook", "proof", "turn"];
const shot = (beat, kind, picture = `type: ${kind}`, carry = "the subject") => ({ beat, kind, picture, carry });

test("board: four page shots running are a RUN and PAGES; a varied board is neither; the joins that carry nothing are named", () => {
  const ws = fx.tmp("board-report");
  const pages = board.check({ shots: [shot("hook", "footage"), ...["page", "page", "page", "page"].map((k) => shot("proof", k)), shot("turn", "person", "type: x", "")] }, BEATS, ws);
  const said = board.report(pages, BEATS).join("\n");
  assert.match(said, /^RUN 2-5: 4 page shots running$/m);
  assert.match(said, /^PAGES 4: page or post shots \(the owner on a film of them: "Just papers many time"\)$/m);
  assert.match(said, /^kinds: footage 1, person 1, page 4$/m);
  const varied = board.report(board.check({ shots: [shot("hook", "footage"), shot("proof", "page", "type: p", "cut"), shot("proof", "drawn"), shot("turn", "person")] }, BEATS, ws), BEATS).join("\n");
  assert.doesNotMatch(varied, /^(RUN|PAGES|TWICE|NO SHOT)/m);
  assert.match(varied, /^joins that carry nothing \(cut or empty\): 2-3$/m);
  assert.doesNotMatch(varied, /^pace:/m, "no film length, no pace");
  const paced = board.report(board.check({ shots: [shot("hook", "footage"), shot("proof", "drawn"), shot("turn", "person")] }, BEATS, ws), BEATS, 30).join("\n");
  assert.ok(paced.includes(`pace: 3 shots over 30.0 s, 2.0 picture changes a 30 s planned (a picture turned into the next inside a shot counts in the band too: the TEMPO line after the join is the comparable number); ${board.PACE}`));
});

test("board: a picture shown twice is TWICE; a beat with no shot is said", () => {
  const ws = fx.tmp("board-twice");
  fs.writeFileSync(path.join(ws, "a.png"), "x");
  const said = board.report(board.check({ shots: [shot("hook", "photo", "a.png"), shot("turn", "photo", "./a.png")] }, BEATS, ws), BEATS).join("\n");
  assert.match(said, /^TWICE a\.png: shots 1, 2$/m);
  assert.match(said, /^NO SHOT: proof$/m);
});

test("board: refused, the row named: a beat not the timeline's, one out of order, a kind not in the list, a file not there or outside", () => {
  const ws = fx.tmp("board-refused");
  const refused = (shots, re) => assert.throws(() => board.check({ shots }, BEATS, ws), (e) => e.refused && re.test(e.message));
  refused([shot("intro", "type")], /shot 1: beat "intro" is not one of the timeline's \(hook, proof, turn\)/);
  refused([shot("proof", "type"), shot("hook", "type")], /shot 2: beat hook comes after proof/);
  refused([shot("hook", "slide")], /shot 1: kind "slide" is none of footage/);
  refused([shot("hook", "photo", "missing.png")], /shot 1: no file missing\.png in the workspace/);
  refused([shot("hook", "photo", "../outside.png")], /shot 1: no file/);
  refused([], /needs "shots"/);
});

test("board verb: reads out/board.json on the timeline, prints the report and draws out/board.jpg", { skip: !fx.hasFfmpeg, timeout: 120000 }, async () => {
  const ws = fx.tmp("board-verb");
  fs.mkdirSync(path.join(ws, "timeline"), { recursive: true });
  fs.mkdirSync(path.join(ws, "out"), { recursive: true });
  fs.writeFileSync(path.join(ws, "timeline/timeline.json"), JSON.stringify({ beats: BEATS.map((id, i) => ({ id, start: i * 4, end: i * 4 + 4 })) }));
  require("../lib/util/media").ffmpeg(["-f", "lavfi", "-i", "color=c=red:s=108x192", "-frames:v", "1", path.join(ws, "p.png")]);
  fs.writeFileSync(path.join(ws, "out/board.json"), JSON.stringify({ shots: [shot("hook", "photo", "p.png"), shot("proof", "type", "type: 45% alone"), shot("turn", "drawn", "drawn: a playlist")] }));
  const r = await require("../lib/tools").run("board", [], { ws, print: () => {} });
  assert.equal(r, 0);
  assert.ok(fs.statSync(path.join(ws, "out/board.jpg")).size > 0);
  assert.match(board.make(ws).text, /^THE BOARD: 3 shots over 3 beats; Read out\/board\.jpg/);
});

test("board: a beat's frames are shared by its shots in order, the first ones a frame longer", () => {
  const tl = { fps: 30, beats: [{ id: "hook", frames: 100 }, { id: "proof", start: 0, end: 2 }] };
  assert.deepEqual(board.shotFrames([shot("hook", "type"), shot("hook", "drawn"), shot("hook", "type"), shot("proof", "type")], tl), [34, 33, 33, 60]);
});

test("board --workprint: the shots cut to the timeline at 540x960 with the read under it; refused while a beat has no shot", { skip: !fx.hasFfmpeg, timeout: 180000 }, () => {
  const ws = fx.tmp("board-workprint");
  fs.mkdirSync(path.join(ws, "timeline"), { recursive: true });
  fs.mkdirSync(path.join(ws, "out"), { recursive: true });
  const media = require("../lib/util/media");
  fs.writeFileSync(path.join(ws, "timeline/timeline.json"), JSON.stringify({ fps: 30, beats: BEATS.map((id, i) => ({ id, start: i, end: i + 1, frames: 30 })) }));
  media.ffmpeg(["-f", "lavfi", "-i", "color=c=red:s=192x108", "-frames:v", "1", path.join(ws, "p.png")]);
  media.ffmpeg(["-f", "lavfi", "-i", "testsrc=s=320x240:r=30:d=0.5", path.join(ws, "c.mp4")]);
  media.ffmpeg(["-f", "lavfi", "-i", "sine=f=440:d=3", path.join(ws, "timeline/guide.wav")]);
  fs.writeFileSync(path.join(ws, "out/board.json"), JSON.stringify({ shots: [shot("hook", "photo", "p.png")] }));
  assert.throws(() => board.make(ws, { cut: true }), (e) => e.refused && /none in proof, turn/.test(e.message));
  fs.writeFileSync(path.join(ws, "out/board.json"), JSON.stringify({ shots: [shot("hook", "photo", "p.png"), shot("proof", "footage", "c.mp4"), shot("turn", "type", "type: 45%")] }));
  assert.match(board.make(ws, { cut: true }).text, /^WORKPRINT out\/workprint\.mp4: 3 shots, 3\.0 s at 540x960, the read under it/m);
  const probe = require("node:child_process").spawnSync("ffprobe", ["-v", "error", "-count_frames", "-show_entries", "stream=codec_type,width,height,nb_read_frames", "-of", "csv=p=0", path.join(ws, "out/workprint.mp4")], { encoding: "utf8" }).stdout;
  assert.match(probe, /^video,540,960,90$/m);
  assert.match(probe, /^audio/m);
});

test("board --doodle: out/doodle.json's direction and layouts checked against the board; a direction card and a laid-out panel a shot, 6 a sheet", { skip: !fx.hasFfmpeg, timeout: 240000 }, async () => {
  const ws = fx.tmp("board-doodle");
  fs.mkdirSync(path.join(ws, "timeline"), { recursive: true });
  fs.mkdirSync(path.join(ws, "out"), { recursive: true });
  const words = [["Someone", 0.1], ["overwrote", 0.5], ["logo.png", 1.2], ["Restore", 2.2], ["now", 3.4]].map(([w, start]) => ({ w, start, end: start + 0.3 }));
  fs.writeFileSync(path.join(ws, "timeline/timeline.json"), JSON.stringify({ fps: 30, seconds: 4, words, beats: [{ id: "hook", start: 0, end: 2, frames: 60 }, { id: "proof", start: 2, end: 3, frames: 30 }, { id: "turn", start: 3, end: 4, frames: 30 }] }));
  const media = require("../lib/util/media");
  media.ffmpeg(["-f", "lavfi", "-i", "testsrc=s=320x240:r=30:d=0.5", path.join(ws, "c.mp4")]);
  media.ffmpeg(["-f", "lavfi", "-i", "color=c=red@0.5:s=64x64,format=rgba", "-frames:v", "1", path.join(ws, "cut.png")]);
  const shots = [shot("hook", "footage", "c.mp4", "the cursor"), { ...shot("hook", "drawn", "drawn: an old card cracks"), kit: "dissolve", technique: "none", sound: "thump" }, shot("proof", "type"), shot("turn", "type")];
  fs.writeFileSync(path.join(ws, "out/board.json"), JSON.stringify({ shots }));
  const r = board.make(ws);
  assert.deepEqual(r.shots[1].plan, { kit: "dissolve", sound: "thump" });
  assert.deepEqual(board.shotSpans(r.shots, r.tl), [[0, 1], [1, 2], [2, 3], [3, 4]]);
  const doodle = require("../lib/doodle");
  const direction = Object.fromEntries(doodle.DIRECTION.map((k) => [k, `the ${k}`]));
  const refused = (spec, re) => assert.throws(() => doodle.check({ direction, ...spec }, r.shots, ws), (e) => e.refused && re.test(e.message));
  const ok = { items: [{ note: "x", at: [1, 2] }] };
  refused({ direction: { ...direction, eye: " " }, shots: [ok, ok, ok, ok] }, /needs "direction": \{gold, frame, look, moment, eye, motion, grounds, avoid\}.*\(no eye\)/);
  refused({ shots: [] }, /one \{items: \[\.\.\.\]\} for each of out\/board\.json's 4 shots/);
  refused({ shots: [{ items: [{ pic: "missing.png", box: [0, 0, 10, 10] }] }, ok, ok, ok] }, /shot 1 item 1: no file missing\.png/);
  refused({ shots: [ok, { items: [{ frame: [0, 0, 10] }] }, ok, ok] }, /shot 2 item 1: "frame" is \[x, y, w, h\]/);
  refused({ shots: [ok, { items: [{ shape: "star", box: [0, 0, 1, 1] }] }, ok, ok] }, /shot 2 item 1: shape is one of rect, ellipse, line/);
  refused({ shots: [ok, ok, { items: [{ path: "M0 0 L1 1\"/><script>" }] }, ok] }, /shot 3 item 1: "path" is an SVG path/);
  refused({ shots: [ok, ok, ok, { items: [{ circle: 1 }] }] }, /shot 4 item 1: an item is one of pic, frame, shape, type, path, move or note/);
  fs.writeFileSync(path.join(ws, "out/doodle.json"), JSON.stringify({ direction, shots: [{ items: [{ pic: "c.mp4", box: [0, 200, 540, 560] }, { pic: "cut.png", box: [20, 20, 100, 100], fit: "contain" }, { move: [20, 700, 300, 400] }, { note: "push in", at: [40, 110], to: [280, 380] }] }, { items: [{ frame: [0, 0, 540, 960], fill: "dark" }, { shape: "ellipse", box: [100, 100, 200, 200], fill: "hatch" }, { path: "M270 400 L330 535 L210 535 Z" }] }, { items: [{ type: "45%", at: [60, 360], size: 120, look: "bold" }] }, { items: [{ type: "<b>now's</b>", at: [60, 360], look: "hand" }] }] }));
  const d = await doodle.draw(ws, r.shots, r.tl);
  assert.match(d.text, /^DOODLE out\/doodle-1\.png: the direction card and 4 panels/);
  assert.match(d.text, /\nBARE [\d, ]+: one picture alone/, "a frame of one picture, or none, is named");
  assert.match(d.text, /\nSTACKED 1: pictures side by side in bands/, "a clip over a strip with nothing layered is a layout");
  assert.doesNotMatch(d.text, /REPEAT/, "4 shots, no picture in more than 3");
  assert.equal(d.files.length, 1);
  const [w, h] = require("node:child_process").spawnSync("ffprobe", ["-v", "error", "-show_entries", "stream=width,height", "-of", "csv=p=0", d.files[0]], { encoding: "utf8" }).stdout.trim().split(",").map(Number);
  assert.equal(w, 1692);
  assert.ok(h > 2 * 960, "two rows of panels, each a full frame and its plan under it");
});
