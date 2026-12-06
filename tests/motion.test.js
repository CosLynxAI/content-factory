// The motion print (lib/motionPrint.js) and what reads it: the shelf's prints and the review's motion notes. (The sound cues put on the motion and the renderer's disk-full line are
// in tests/motionSound.test.js.)
require("./_env"); // isolated even when run on its own
const test = require("node:test");
const assert = require("node:assert/strict");
const fs = require("node:fs");
const path = require("node:path");
const { spawnSync } = require("node:child_process");

const mp = require("../lib/motionPrint");
const { motionNotes } = require("../lib/filmMeasure");
const shelf = require("../lib/shelf");

const hasFfmpeg = spawnSync("ffmpeg", ["-version"], { windowsHide: true }).status === 0;
const TMP = require("./_fixtures").tmp("motion");
const W = 108, H = 192;

// A textured sheet (value noise: a hash of a 3 px grid and a seed, smoothly interpolated, like a photo's
// texture at this scale, with no flat plateau a shifted block could match) and frames cut from it.
const SHEET_W = 400, SHEET_H = 400;
const sheet = (seed) => {
  const hash = (gx, gy) => { let h = (gx * 73856093) ^ (gy * 19349663) ^ (seed * 83492791); h = Math.imul(h ^ (h >>> 13), 1274126177); return ((h >>> 0) % 1000) / 1000; };
  const px = new Uint8Array(SHEET_W * SHEET_H);
  for (let y = 0; y < SHEET_H; y++) for (let x = 0; x < SHEET_W; x++) {
    const gx = Math.floor(x / 3), gy = Math.floor(y / 3), fx = (x % 3) / 3, fy = (y % 3) / 3;
    const v = (hash(gx, gy) * (1 - fx) + hash(gx + 1, gy) * fx) * (1 - fy) + (hash(gx, gy + 1) * (1 - fx) + hash(gx + 1, gy + 1) * fx) * fy;
    px[y * SHEET_W + x] = Math.round(40 + 180 * v);
  }
  return px;
};
const view = (src, ox, oy) => {
  const f = new Uint8Array(W * H);
  const x0 = Math.floor(ox), fx = ox - x0;
  for (let y = 0; y < H; y++) for (let x = 0; x < W; x++) {
    const i = (y + oy) * SHEET_W + x + x0;
    f[y * W + x] = Math.round(src[i] * (1 - fx) + src[i + 1] * fx);
  }
  return f;
};
const withBox = (f, on) => {
  const g = Uint8Array.from(f);
  if (on) for (let y = 60; y < 120; y++) for (let x = 20; x < 88; x++) g[y * W + x] = 250;
  return g;
};

/**
 * 6 s at 10 fps: a still frame (0-1 s), a cut to another sheet, a pan across it (1-2 s), a still where a
 * box appears at 2.5 s and the frame then sits to 4 s, then a slow push in nothing measures as a hold.
 */
function film() {
  const a = sheet(1), b = sheet(2);
  const frames = [];
  for (let i = 0; i < 10; i++) frames.push(view(a, 100, 100));
  for (let i = 0; i < 10; i++) frames.push(view(b, 40 + i * 4, 100));
  for (let i = 0; i < 20; i++) frames.push(withBox(view(b, 76, 100), i >= 5));
  for (let i = 0; i < 20; i++) frames.push(withBox(view(b, 76 - (i % 2), 100), true));
  return frames;
}

test("motion print: a cut, a pan, and a build that sits are told apart from drawn frames", () => {
  const p = mp.printFrames(film(), W, H);
  assert.equal(p.v, 2);
  assert.equal(p.seconds, 6);
  const cut = p.transitions.find((x) => x.kind === "cut");
  assert.ok(cut && Math.abs(cut.t - 0.95) < 0.11, `a cut near 1 s: ${JSON.stringify(p.transitions)}`);
  // the pan: 4 px a step at 10 fps over 108 px is 0.37 frame widths a second: the camera travels
  const panSteps = p.camera.slice(10, 19);
  assert.ok(panSteps.filter((c) => c === 2).length >= 7, `the camera travels through the pan: ${p.camera.join("")}`);
  assert.ok(p.camera.slice(1, 9).every((c) => c === 0), "and stands on the still frame");
  // the box lands at 2.5 s and nothing moves until 4 s: a build that sits
  const sit = p.sits.find((x) => x.from >= 2.4 && x.from <= 2.7);
  assert.ok(sit && sit.to >= 3.9, `a sit after the box lands: ${JSON.stringify(p.sits)} / landings ${JSON.stringify(p.landings)}`);
  assert.ok(p.landings.some((l) => Math.abs(l.t - 2.5) <= 0.2), "the box is a landing");
  assert.ok(p.stats.sits >= 1 && p.stats.cameraMove > 0.1 && p.stats.holdShare > 0.2);
  assert.match(mp.summary(p), /landings a second/);
});

test("motion print: an unchanged frame is still; a lone element on a flat ground is no camera; a pan too fast for the fine search is still seen", () => {
  const flat = Array.from({ length: 5 }, () => new Uint8Array(W * H).fill(30));
  const p = mp.printFrames(flat, W, H);
  assert.ok(p.camera.every((c) => c === 0), "nothing changes: still, with no camera to fit");
  // a textured card sliding 3 px a step across a flat ground: every textured block agrees, but they do not span the frame
  const card = sheet(4);
  const slide = Array.from({ length: 12 }, (_, i) => {
    const f = new Uint8Array(W * H).fill(235);
    for (let y = 80; y < 120; y++) for (let x = 0; x < 30; x++) f[y * W + x + 10 + 3 * i] = card[y * SHEET_W + x];
    return f;
  });
  const q0 = mp.printFrames(slide, W, H);
  assert.ok(q0.camera.every((c) => c !== 2 && c !== 1), `the card moves, not the camera: ${q0.camera.join(",")}`);
  const s = sheet(3);
  const fast = Array.from({ length: 8 }, (_, i) => view(s, 20 + i * 10, 100));
  const q = mp.printFrames(fast, W, H);
  assert.ok(q.camera.filter((c) => c === 2).length >= 5, `10 px a step is past the fine search: ${q.camera.join(",")}`);
});

test("motion print: a deck on a flat ground (bars that ease in, then sit) reads as sits, never as a camera, and goes back", () => {
  const ease = (x) => 1 - (1 - Math.max(0, Math.min(1, x))) ** 3;
  const frames = Array.from({ length: 110 }, (_, i) => {
    const t = i / 10, f = new Uint8Array(W * H).fill(235);
    for (let k = 0; k < 4; k++) {
      if (t < 0.5 + 2.5 * k) continue;
      const len = Math.round(80 * ease((t - 0.5 - 2.5 * k) / 0.6));
      for (let y = 30 + 35 * k; y < 50 + 35 * k; y++) for (let x = 10; x < 10 + len; x++) f[y * W + x] = 40;
    }
    return f;
  });
  const p = mp.printFrames(frames, W, H);
  assert.equal(p.stats.cameraMove, 0, `no camera: ${p.camera.join("")}`);
  assert.ok(p.sits.length >= 3, `a sit after each bar: ${JSON.stringify(p.sits)}`);
  assert.equal(motionNotes(p).deck, true);
});

test("motion print: a dissolve and a wipe are one transition each, timed where the new picture is whole", () => {
  const a = view(sheet(5), 0, 0), b = view(sheet(6), 0, 0), c = view(sheet(7), 0, 0);
  const mix = (x, y, k) => Uint8Array.from(x, (v, i) => Math.round(v * (1 - k) + y[i] * k));
  const wipe = (x, y, k) => Uint8Array.from(x, (v, i) => (Math.floor(i / W) < k * H ? y[i] : v));
  const frames = [];
  for (let i = 0; i < 10; i++) frames.push(a);
  for (let j = 1; j <= 5; j++) frames.push(mix(a, b, j / 6)); // a dissolve over 0.6 s: whole at 1.5 s (frame 15)
  for (let i = 0; i < 10; i++) frames.push(b);
  for (let j = 1; j <= 3; j++) frames.push(wipe(b, c, j / 4)); // a wipe over 0.4 s: whole at 2.8 s (frame 28)
  for (let i = 0; i < 10; i++) frames.push(c);
  const p = mp.printFrames(frames, W, H);
  assert.deepEqual(p.transitions.map((x) => x.kind), ["blend", "blend"], JSON.stringify(p.transitions));
  assert.deepEqual(p.transitions.map((x) => x.t), [1.5, 2.8]);
  assert.equal(p.stats.cuts, 2);
});

test("motion print: a slow pan lands nothing; a camera move lands where it then stands", () => {
  const s = sheet(8);
  const slow = Array.from({ length: 60 }, (_, i) => view(s, 20 + 0.3 * i, 100));
  const p = mp.printFrames(slow, W, H);
  assert.equal(p.landings.length, 0, `a creep is no arrival: ${JSON.stringify(p.landings)}`);
  assert.ok(p.stats.cameraDrift > 0.8);
  const move = [...Array.from({ length: 5 }, () => view(s, 20, 100)), ...Array.from({ length: 6 }, (_, i) => view(s, 25 + 5 * i, 100)), ...Array.from({ length: 10 }, () => view(s, 50, 100))];
  const q = mp.printFrames(move, W, H);
  assert.ok(q.landings.some((l) => Math.abs(l.t - 1.0) <= 0.15), `the move lands where it stops (1.0 s): ${JSON.stringify(q.landings)}`);
});

test("motion strip: a PNG of the print's size", () => {
  const p = mp.printFrames(film(), W, H);
  const out = mp.strip(p, path.join(TMP, "strip.png"), { width: 600, height: 80, beats: [0.5, 1, 1.5] });
  const png = fs.readFileSync(out);
  assert.deepEqual([...png.subarray(0, 8)], [137, 80, 78, 71, 13, 10, 26, 10]);
  assert.equal(png.readUInt32BE(16), 600);
  assert.equal(png.readUInt32BE(20), 80);
  if (hasFfmpeg) assert.equal(spawnSync("ffprobe", ["-v", "error", out], { windowsHide: true }).status, 0, "a PNG ffprobe reads");
});

test("motion print of a video file: frames read through ffmpeg, a cut found, written and read back whole", { skip: !hasFfmpeg, timeout: 60000 }, () => {
  const file = path.join(TMP, "cut.mp4");
  const r = spawnSync("ffmpeg", ["-hide_banner", "-loglevel", "error", "-y", "-f", "lavfi", "-i", "testsrc2=size=270x480:rate=30:duration=2", "-f", "lavfi", "-i", "mandelbrot=size=270x480:rate=30", "-filter_complex", "[1]trim=duration=2,setpts=PTS-STARTPTS[b];[0][b]concat=n=2:v=1[v]", "-map", "[v]", "-pix_fmt", "yuv420p", file], { windowsHide: true });
  assert.equal(r.status, 0, String(r.stderr));
  const p = mp.printOf(file);
  assert.ok(p && p.seconds >= 3.9 && p.size[1] === 192, JSON.stringify(p && p.size));
  assert.ok(p.transitions.some((x) => x.kind === "cut" && Math.abs(x.t - 2) < 0.2), JSON.stringify(p.transitions));
  const f = mp.writePrint(path.join(TMP, "deep", "motion.json"), p);
  assert.deepEqual(mp.readPrint(f), p);
  assert.equal(mp.readPrint(path.join(TMP, "none.json")), null);
  fs.writeFileSync(path.join(TMP, "bad.json"), "{\"v\":2}");
  assert.equal(mp.readPrint(path.join(TMP, "bad.json")), null, "not a print");
  fs.writeFileSync(path.join(TMP, "old.json"), JSON.stringify({ ...p, v: 1 }));
  assert.equal(mp.readPrint(path.join(TMP, "old.json")), null, "a print older code measured is measured again");
  assert.equal(mp.printOf(path.join(TMP, "missing.mp4")), null);
});

test("motion print of a rotated phone clip: coded landscape and turned 90 degrees, it is read as the portrait film ffmpeg's frames are", { skip: !hasFfmpeg, timeout: 60000 }, () => {
  const coded = path.join(TMP, "coded.mp4"), turned = path.join(TMP, "turned.mp4");
  const run = (args) => assert.equal(spawnSync("ffmpeg", ["-hide_banner", "-loglevel", "error", "-y", ...args], { windowsHide: true, encoding: "utf8" }).status, 0);
  run(["-f", "lavfi", "-i", "testsrc2=size=480x270:rate=30:duration=2", "-pix_fmt", "yuv420p", coded]);
  run(["-display_rotation", "90", "-i", coded, "-c", "copy", turned]);
  assert.deepEqual([require("../lib/util/media").rotationOf(turned), require("../lib/util/media").rotationOf(coded)], [90, 0]);
  assert.deepEqual(mp.printOf(turned).size, [108, 192], "portrait, not the coded landscape stretched");
  assert.deepEqual(mp.printOf(coded).size, [192, 108]);
});

test("motion print of a video file: cuts inside a window that stays on screen are found, with the window's region", { skip: !hasFfmpeg, timeout: 60000 }, () => {
  const file = path.join(TMP, "window.mp4");
  // a still frame with a grid; a 180x240 window in it cuts from bars to a fractal at 2 s and to a test card at 4 s
  const win = "[1]trim=duration=2,setpts=PTS-STARTPTS[w1];[2]trim=duration=2,setpts=PTS-STARTPTS[w2];[3]trim=duration=2,setpts=PTS-STARTPTS[w3];[w1][w2][w3]concat=n=3:v=1,scale=180:240,setsar=1[w];[0]drawgrid=w=30:h=30:color=white@0.6[bg];[bg][w]overlay=45:120:shortest=1[v]";
  const r = spawnSync("ffmpeg", ["-hide_banner", "-loglevel", "error", "-y", "-f", "lavfi", "-i", "color=c=0x334455:size=270x480:rate=30:duration=6", "-f", "lavfi", "-i", "smptebars=size=180x240:rate=30", "-f", "lavfi", "-i", "mandelbrot=size=180x240:rate=30", "-f", "lavfi", "-i", "testsrc=size=180x240:rate=30", "-filter_complex", win, "-map", "[v]", "-pix_fmt", "yuv420p", file], { windowsHide: true });
  assert.equal(r.status, 0, String(r.stderr));
  const p = mp.printOf(file);
  const cuts = p.transitions.filter((x) => x.kind === "cut");
  assert.deepEqual(cuts.map((x) => Math.round(x.t)), [2, 4], JSON.stringify(p.transitions));
  assert.ok(cuts.every((x) => x.region && x.region[0] > 0.1 && x.region[2] < 0.9), JSON.stringify(cuts));
  assert.equal(p.stats.cuts, 2);
});

test("the shelf: every film has its committed motion print (a bought copy's too), and a film one carries its landings", () => {
  const { films } = shelf.load();
  assert.ok(films.length > 0);
  for (const f of films) assert.ok(shelf.motionOf(f.slug)?.stats, `${f.slug} has library/videos/${f.slug}/motion.json (node run.js --shelf-sheets)`);
  const print = shelf.motionOf(films.find((f) => f.serves.includes("film")).slug);
  assert.ok(print?.landings?.length > 0);
  assert.equal(shelf.motionOf("../escape"), null, "a slug that is not one never becomes a path");
});

// A film print with these stats and sits.
const filmPrint = (stats, sits = [], seconds = 45) => ({ v: 1, seconds, sits, stats: { perSecond: 1.2, gapMedian: 0.7, cameraMove: 0.2, cameraDrift: 0.3, cameraStill: 0.4, holdShare: 0.02, sits: sits.length, sitSeconds: sits.reduce((a, s) => a + s.to - s.from, 0), ...stats } });
const refPrint = (stats) => ({ stats: { perSecond: 1.4, gapMedian: 0.6, cameraMove: 0.3, cameraDrift: 0.3, cameraStill: 0.3, holdShare: 0, ...stats } });

test("motion notes: a sit is pointed out at its seconds; pace, camera and stillness against the references; a deck goes back once", () => {
  const sit = { from: 22.4, to: 23.5 };
  const { notes, deck } = motionNotes(filmPrint({ perSecond: 0.85, cameraMove: 0.05, cameraDrift: 0.18, cameraStill: 0.76 }, [sit]), [refPrint({}), refPrint({ perSecond: 1.2 })]);
  assert.match(notes[0], /^22-24 s: a build lands, then nothing moves for 1\.1 s/);
  assert.ok(notes.some((n) => /^the film: something new lands 0\.85 times a second/.test(n)));
  assert.ok(notes.some((n) => /^the film: MOTION-OFF still share 76% of the film, the references' 30%/.test(n)), notes.join("\n"));
  assert.ok(notes.some((n) => /^the film: MOTION-OFF travel share 5% of the film, the references' 30%/.test(n)), "travel 25 points off a share over 20%");
  assert.ok(!notes.some((n) => /MOTION-OFF drift/.test(n)), "drift 12 points off 30% is inside half of it");
  assert.equal(deck, false, "0.85 a second is over 0.6 of the references' 1.3");
  assert.equal(motionNotes(filmPrint({ perSecond: 0.7, cameraStill: 0.8, cameraMove: 0, cameraDrift: 0.1 }), [refPrint({}), refPrint({})]).deck, true, "slow, with the camera standing");
  const sits = [{ from: 3, to: 4.5 }, { from: 10, to: 11.4 }, { from: 20, to: 21.2 }];
  assert.equal(motionNotes(filmPrint({}, sits, 40), []).deck, true, "three sits filling 10% of the film");
  assert.equal(motionNotes(filmPrint({}, sits, 200), []).deck, false, "the same three in a long film are pauses");
  const closing = [{ from: 3, to: 4.5 }, { from: 10, to: 11.4 }, { from: 38.6, to: 40 }];
  assert.equal(motionNotes(filmPrint({}, closing, 40), []).deck, false, "a closing hold is the payoff's, not a slide's");
  const fine = motionNotes(filmPrint({}), [refPrint({})]);
  assert.deepEqual(fine, { notes: [], deck: false, standing: false });
  assert.deepEqual(motionNotes(null, []), { notes: [], deck: false, standing: false });
  // with no reference print: the shelf's medians
  assert.ok(motionNotes(filmPrint({ perSecond: 0.5 }), []).notes.some((n) => /references land 1\.21/.test(n)));
});

test("MOTION-OFF: each camera share within half the gold's (10 points under 20%) and the cut rate within half; one line for each outside", () => {
  const print = (stats, seconds = 60) => ({ seconds, stats: { cameraStill: 0.4, cameraDrift: 0.3, cameraMove: 0.3, cuts: 10, ...stats } });
  assert.deepEqual(mp.offGold(print({}), print({})), [], "the gold itself");
  const off = mp.offGold(print({ cameraStill: 0.11, cameraDrift: 0.45, cameraMove: 0.31, cuts: 4.5 }, 60), print({ cameraStill: 0.66, cameraDrift: 0.25, cameraMove: 0.05, cuts: 11.5 }, 60));
  // (a pilot film against gold-real-app-capture-proof: all four off)
  assert.deepEqual(off.map((x) => x.note), ["still share 11% of the film, the gold's 66%", "drift share 45% of the film, the gold's 25%", "travel share 31% of the film, the gold's 5%", "4.5 cuts a minute, the gold's 11.5"]);
  assert.deepEqual(mp.offGold(print({ cameraMove: 0.14 }), print({ cameraMove: 0.05 })), [], "9 points over a 5% share is inside the 10-point band");
  assert.deepEqual(mp.offGold(print({ cuts: 14 }), print({ cuts: 10 })), [], "14 cuts a minute against 10 is inside half");
  assert.deepEqual(mp.offGold(print({}, 0), print({})).map((x) => x.key), [], "a print with no length has no cut rate to compare, and its shares match");
  assert.deepEqual(mp.offGold(null, print({})), []);
});

test("motion notes: a camera that travels under half the target's rate while standing well over its camera sends the film back once; the target is the bar, not every reference", () => {
  const target = (cameraStill, moves) => ({ seconds: 40, stats: { ...refPrint({}).stats, cameraStill, moves } });
  // (the target: 2 camera moves every 20 s, standing 31%)
  const bar = target(0.31, 4);
  const film = filmPrint({ cameraStill: 0.52, cameraMove: 0, cameraDrift: 0.4, moves: 0 }, [], 39.7);
  const m = motionNotes(film, [bar]);
  assert.equal(m.standing, true);
  assert.equal(m.notes[0].startsWith("the film: in 39.7 s its camera makes 0 moves to a new place every 20 s and stands 52% of the time, while the target's makes 2 (standing 31%): give each medium a camera that travels"), true, m.notes[0]);
  assert.ok(!m.notes.some((n) => /^the film: the camera stands/.test(n)), "the camera is told once");
  assert.equal(motionNotes({ ...film, stats: { ...film.stats, moves: 1 } }, [bar]).standing, true, "one move in 40 s is under half the target's rate: a film with a move is held too");
  assert.equal(motionNotes({ ...film, stats: { ...film.stats, moves: 2 } }, [bar]).standing, false, "half the target's rate");
  assert.equal(motionNotes(filmPrint({ cameraStill: 0.45, moves: 0 }, [], 39.7), [bar]).standing, false, "within 15 points of the target's standing");
  assert.equal(motionNotes(film, [target(0.3, 0)]).standing, false, "a target that never travels is no bar");
  assert.equal(motionNotes(filmPrint({ cameraStill: 0.9, moves: 0 }, [], 15), [bar]).standing, false, "a film under 20 s");
  assert.equal(motionNotes(film, []).standing, false, "no target print: no bar");
});
