// The lift gate on a clip (lib/util/clipMatte.js): the smoothing that keeps a matte from flickering where the picture
// holds still and from lagging where it moves, the blend that trusts the carried matte whose picture still matches,
// the outline, and the gate end to end on a synthetic clip with a stand-in model (the real one takes seconds a frame):
// keyframes, carried frames, the files, the cache, the tracker's files; and its refusals.
require("./_env");
const test = require("node:test");
const assert = require("node:assert/strict");
const fs = require("node:fs");
const path = require("node:path");
const sharp = require("sharp");
const cm = require("../lib/util/clipMatte");
const lift = require("../lib/util/liftguard");
const { tmp } = require("./_fixtures");

const W = 64, H = 48;
const mean = (a) => a.reduce((s, v) => s + v, 0) / a.length;

test("smoothMattes: where the picture holds still a flickering edge settles; where it moves the matte follows with no lag", () => {
  const n = 12, grey = new Uint8Array(W * H).fill(90);
  // a still picture whose matte's edge column toggles between 0 and 255 every frame (a boiling edge)
  const mattes = Array.from({ length: n }, (_, k) => { const m = new Uint8Array(W * H); for (let y = 0; y < H; y++) for (let x = 0; x < W; x++) m[y * W + x] = x < 30 ? 255 : x === 30 ? (k % 2 ? 255 : 0) : 0; return m; });
  const out = cm.smoothMattes(mattes, Array.from({ length: n }, () => grey));
  const col = (ms) => ms.map((m) => m[20 * W + 30]);
  const swing = (v) => Math.max(...v.slice(2, -2)) - Math.min(...v.slice(2, -2));
  assert.ok(swing(col(out)) < 0.4 * swing(col(mattes)), `edge swing ${swing(col(mattes))} -> ${swing(col(out))}`);
  assert.equal(out[5][20 * W + 10], 255, "the inside stays whole");
  // a moving picture: the subject (and its matte) one column further each frame; the picture moves with it
  const mv = Array.from({ length: n }, (_, k) => Uint8Array.from({ length: W * H }, (_, p) => (p % W < 20 + k ? 255 : 0)));
  const gr = mv.map((m) => Uint8Array.from(m, (v) => (v ? 200 : 40)));
  const o2 = cm.smoothMattes(mv, gr);
  for (const k of [3, 6, 9]) assert.deepEqual([o2[k][10 * W + 19 + k], o2[k][10 * W + 20 + k]], [255, 0], `frame ${k}: the edge where it is`);
});

test("blend: of the two mattes carried to a frame, the one whose carried picture still matches the frame wins", () => {
  const grey = new Uint8Array(W * H).fill(100), good = { matte: new Uint8Array(W * H).fill(255), grey: new Uint8Array(W * H).fill(100) };
  const bad = { matte: new Uint8Array(W * H).fill(0), grey: new Uint8Array(W * H).fill(30) };
  assert.ok(mean([...cm.blend(good, bad, grey, 0.5, W, H)]) > 230);
  assert.ok(mean([...cm.blend(bad, good, grey, 0.5, W, H)]) > 230);
  const same = { matte: new Uint8Array(W * H).fill(0), grey: new Uint8Array(W * H).fill(100) };
  assert.ok(Math.abs(mean([...cm.blend(good, same, grey, 0.25, W, H)]) - 0.75 * 255) < 2, "both match: by nearness");
});

test("outline: a matte's largest piece traced clockwise, simplified, in source px", () => {
  const m = new Uint8Array(W * H);
  for (let y = 10; y < 30; y++) for (let x = 20; x < 50; x++) m[y * W + x] = 255;
  for (let y = 40; y < 42; y++) for (let x = 2; x < 4; x++) m[y * W + x] = 255; // (a speck: not the subject)
  const o = cm.outline(m, W, H, 2);
  assert.ok(o.length >= 4 && o.length <= 8, `${o.length} points`);
  const xs = o.map((p) => p[0]), ys = o.map((p) => p[1]);
  assert.ok(Math.abs(Math.min(...xs) - 40) <= 3 && Math.abs(Math.max(...xs) - 100) <= 3 && Math.abs(Math.min(...ys) - 20) <= 3 && Math.abs(Math.max(...ys) - 60) <= 3, JSON.stringify(o));
  assert.deepEqual(cm.outline(new Uint8Array(W * H), W, H), []);
});

test("foreground: a soft edge's colour is the subject's, not the old ground's spill, also where the frame cuts the subject", () => {
  // a red subject over a blue studio, its edge a 6 px ramp; the subject runs off the frame's left side
  const w = 400, h = 40, red = [220, 40, 30], blue = [40, 110, 210], rgb = new Uint8Array(w * h * 3), m = new Uint8Array(w * h);
  for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) {
    const a = Math.min(1, Math.max(0, (240 - x) / 6)), p = y * w + x;
    m[p] = Math.round(a * 255);
    for (let c = 0; c < 3; c++) rgb[p * 3 + c] = Math.round(a * red[c] + (1 - a) * blue[c]);
  }
  const fg = cm.foreground(rgb, m, w, h);
  for (const x of [235, 237, 238]) {
    const p = 20 * w + x, seen = [0, 1, 2].map((c) => rgb[p * 3 + c]), est = [0, 1, 2].map((c) => fg[p * 3 + c]);
    assert.ok(Math.abs(est[0] - red[0]) < 25 && Math.abs(est[2] - red[2]) < 25, `x ${x}: ${est} (the frame has ${seen})`);
  }
  assert.deepEqual([...fg.subarray((20 * w) * 3, (20 * w) * 3 + 3)], red, "at the frame's edge, inside the subject: its own colour");
  // the engine's file: alpha the matte; the colour only in the band round the soft edge
  const q = cm.matteRGBA(rgb, m, w, h);
  assert.equal(q[(20 * w + 237) * 4 + 3], m[20 * w + 237]);
  assert.ok(q[(20 * w + 237) * 4] > 190 && q[(20 * w + 237) * 4 + 2] < 70, "the soft edge carries the subject's colour");
  assert.deepEqual([...q.subarray((20 * w + 5) * 4, (20 * w + 5) * 4 + 4)], [0, 0, 0, 255], "deep inside: no colour stored");
  assert.deepEqual([...q.subarray((20 * w + 300) * 4, (20 * w + 300) * 4 + 4)], [0, 0, 0, 0], "outside: nothing");
});

/** A workspace with public/media/clip/: 12 frames of a red disc drifting right over a blue-violet ground with texture. */
async function clipWorkspace() {
  const ws = tmp("clipmatte"), dir = path.join(ws, "public", "media", "clip");
  fs.mkdirSync(dir, { recursive: true });
  const w = 160, h = 120;
  for (let k = 0; k < 12; k++) {
    const px = Buffer.alloc(w * h * 3);
    for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) {
      const i = (y * w + x) * 3, d = Math.hypot(x - (50 + 3 * k), y - 60);
      const tex = ((x * 7 + y * 13) % 17) * 3;
      px.set(d < 22 ? [230, 30 + (x % 5) * 6, 30] : [30 + tex, 60, 190 - tex], i);
    }
    await sharp(px, { raw: { width: w, height: h, channels: 3 } }).jpeg({ quality: 95 }).toFile(path.join(dir, `${String(k + 1).padStart(4, "0")}.jpg`));
  }
  return { ws, dir };
}

/** A library whose subject model is a stand-in: a file to find, and a runtime that calls red the subject. */
function fakeModels() {
  const lib = tmp("fake-lib");
  fs.mkdirSync(path.join(lib, "models"), { recursive: true });
  for (const m of Object.values(lift.MODELS)) fs.writeFileSync(path.join(lib, m.rel), "stand-in");
  const ort = {
    Tensor: class { constructor(type, data, dims) { Object.assign(this, { type, data, dims }); } },
    InferenceSession: { create: async () => ({
      inputNames: ["input_image"], outputNames: ["output_image"], release: async () => {},
      run: async (feeds) => {
        const x = Object.values(feeds)[0], [, , h, w] = x.dims, n = w * h, out = new Float32Array(n);
        // (red is far above the ImageNet mean in R and below it in B, as normalised)
        for (let i = 0; i < n; i++) out[i] = x.data[i] > 1 && x.data[2 * n + i] < 0 ? 12 : -12;
        return { output_image: { data: out, dims: [1, 1, h, w] } };
      },
    }) },
  };
  return { lib, ort };
}

test("the clip gate: keyframes by the model, the frames between carried, one matte per frame (its alpha) with the subject's colour at its edge, the plate, the measures; asked again, nothing is cut again", async () => {
  const { ws, dir } = await clipWorkspace(), { lib, ort } = fakeModels();
  const r = await lift.run([dir], { workspace: ws, library: lib, ort });
  assert.equal(r.status, 0, r.out);
  assert.match(r.out, /clip\.matte\/ \(12 mattes/);
  const media = path.join(ws, "public", "media");
  const mattes = fs.readdirSync(path.join(media, "clip.matte")).filter((f) => f.endsWith(".png"));
  assert.equal(mattes.length, 12);
  const j = JSON.parse(fs.readFileSync(path.join(media, "clip.matte.json"), "utf8"));
  assert.equal(j.per.length, 12);
  assert.match(j.how, /keyframes 0, 5, 10, 11/);
  // every frame's matte sits on its disc: inside white, outside black, the centre where the disc is
  for (const k of [0, 3, 7, 11]) {
    const { data, info } = await sharp(path.join(media, "clip.matte", mattes[k])).raw().toBuffer({ resolveWithObject: true });
    assert.equal(info.channels, 4);
    const at = (x, y, c = 3) => data[(y * info.width + x) * 4 + c];
    assert.ok(at(50 + 3 * k, 60) > 230 && at(50 + 3 * k + 30, 60) < 20 && at(5, 5) < 20, `frame ${k}`);
    // the disc's soft right edge: its colour red, the violet ground's spill taken out
    const edge = Array.from({ length: 12 }, (_, d) => 50 + 3 * k + 16 + d).find((x) => at(x, 60) > 20 && at(x, 60) < 235);
    assert.ok(edge === undefined || (at(edge, 60, 0) > 150 && at(edge, 60, 2) < 110), `frame ${k}: edge colour ${[0, 1, 2].map((c) => at(edge, 60, c))}`);
    assert.deepEqual(j.per[k].touches, []);
    assert.ok(Math.abs(j.per[k].centre[0] - (50 + 3 * k)) <= 2, `frame ${k} centre ${j.per[k].centre}`);
    assert.ok(j.per[k].outline.length >= 6);
  }
  const plate = await sharp(path.join(media, "clip.plate.png")).raw().toBuffer({ resolveWithObject: true });
  assert.deepEqual([plate.info.width, plate.info.height], [160, 120]);
  assert.ok(plate.data[(60 * 160 + 52) * 3] < 120, "the plate has no red where the disc was");
  assert.ok(fs.existsSync(path.join(ws, "out", "lift", "clip.jpg")));
  const again = await lift.run([dir], { workspace: ws, library: lib, ort });
  assert.match(again.out, /nothing to do/);
  // the same frames under another name: copied, not cut again
  fs.cpSync(dir, path.join(media, "clip2"), { recursive: true });
  const copy = await lift.run([path.join(media, "clip2")], { workspace: ws, library: lib, ort });
  assert.match(copy.out, /copied from clip\.matte/);
  assert.equal(fs.readdirSync(path.join(media, "clip2.matte")).filter((f) => f.endsWith(".png")).length, 12);
});

test("the clip gate on a video file: --at and --seconds cut its stretch into frames on the 30 fps grid and matte it, the matte.json saying the clip second it starts at", async () => {
  const { ws, dir } = await clipWorkspace(), { lib, ort } = fakeModels();
  const media = path.join(ws, "public", "media"), mp4 = path.join(media, "talk.mp4");
  require("../lib/util/media").ffmpeg(["-framerate", "30", "-i", path.join(dir, "%04d.jpg"), "-pix_fmt", "yuv420p", "-c:v", "libx264", mp4]);
  const r = await lift.run([mp4, "--at", "0.1", "--seconds", "0.2"], { workspace: ws, library: lib, ort });
  assert.equal(r.status, 0, r.out);
  assert.deepEqual(fs.readdirSync(path.join(media, "talk-3")).filter((f) => f.endsWith(".jpg")).length, 6, "frames 3-8 of the clip");
  const j = JSON.parse(fs.readFileSync(path.join(media, "talk-3.matte.json"), "utf8"));
  assert.deepEqual([j.from, j.frames, j.fps], [0.1, 6, 30]);
  assert.equal(fs.readdirSync(path.join(media, "talk-3.matte")).filter((f) => f.endsWith(".png")).length, 6);
  const refused = (argv, re) => assert.rejects(lift.run(argv, { workspace: ws, library: lib, ort }), (e) => e.refused && re.test(e.message), argv.join(" "));
  await refused([mp4, "--at", "0.1"], /needs it/);
  fs.copyFileSync(path.join(dir, "0001.jpg"), path.join(media, "still.jpg"));
  await refused([path.join(media, "still.jpg"), "--seconds", "1"], /goes with a video file/);
  await refused([mp4, "--seconds", "9"], /at most 8/);
  await refused([mp4, "--seconds", "1", "--track", "1,1 9,1 9,9 1,9"], /cut out/);
});

test("the clip gate: --track writes the surface's corners for every frame; a clip is refused --poly, a photo --track; no model says so", async () => {
  const { ws, dir } = await clipWorkspace();
  const r = await lift.run([dir, "--track", "60,40 120,40 120,90 60,90", "--as", "ground"], { workspace: ws, library: tmp("no-models") });
  assert.ok(/12 frames/.test(r.out), r.out);
  const j = JSON.parse(fs.readFileSync(path.join(ws, "public", "media", "clip.ground.track.json"), "utf8"));
  assert.equal(j.frames.length, 12);
  assert.ok(j.frames.every((f) => f.quad.length === 4));
  assert.ok(fs.existsSync(path.join(ws, "out", "lift", "clip.ground.track.jpg")));
  const refused = (argv, re) => assert.rejects(lift.run(argv, { workspace: ws, library: tmp("no-models") }), (e) => e.refused && re.test(e.message), argv.join(" "));
  await refused([dir, "--poly", "1,1 9,1 9,9"], /a clip's subject is found by the model/);
  await refused([dir, "--track", "1,1 2,2"], /four corners/);
  await refused([dir, "--track", "1,1 50,1 50,50 1,50", "--box", "1,1,5,5"], /cuts nothing/);
  await refused([dir, "--as", "Bad Name"], /short name/);
  const photo = path.join(ws, "public", "media", "clip", "0001.jpg");
  fs.copyFileSync(photo, path.join(ws, "public", "media", "still.jpg"));
  await refused([path.join(ws, "public", "media", "still.jpg"), "--track", "1,1 50,1 50,50 1,50"], /for a clip/);
  const none = await lift.run([dir], { workspace: ws, library: tmp("no-models") });
  assert.equal(none.status, 1);
  assert.match(none.out, /no subject model on this machine/);
});

/** A workspace with public/media/pan/: 12 frames of a textured wall the camera pans across, 3 px a frame. */
async function panWorkspace() {
  const ws = tmp("clippan"), dir = path.join(ws, "public", "media", "pan");
  fs.mkdirSync(dir, { recursive: true });
  const w = 160, h = 120, hash = (x, y) => { let v = Math.imul(x * 73856093 ^ y * 19349663, 1274126177); v ^= v >>> 13; return ((v >>> 0) % 1000) / 1000; };
  // (value noise on a 4 px grid, smooth between: blobs a tracker holds)
  const wall = (x, y) => { const gx = Math.floor(x / 4), gy = Math.floor(y / 4), fx = (x % 4) / 4, fy = (y % 4) / 4; return (hash(gx, gy) * (1 - fx) + hash(gx + 1, gy) * fx) * (1 - fy) + (hash(gx, gy + 1) * (1 - fx) + hash(gx + 1, gy + 1) * fx) * fy; };
  for (let k = 0; k < 12; k++) {
    const px = Buffer.alloc(w * h * 3);
    for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) { const v = Math.round(40 + 180 * wall(x + 3 * k + 40, y + 40)); px.set([v, v, v], (y * w + x) * 3); }
    await sharp(px, { raw: { width: w, height: h, channels: 3 } }).jpeg({ quality: 95 }).toFile(path.join(dir, `${String(k + 1).padStart(4, "0")}.jpg`));
  }
  return { ws, dir };
}

test("the clip gate: --follow writes the point in every frame with its drift, --camera the turn and lens; each refuses a cut beside it", async () => {
  const { ws, dir } = await panWorkspace();
  const r = await lift.run([dir, "--follow", "90,40,40,40", "--as", "spot"], { workspace: ws, library: tmp("no-models") });
  assert.match(r.out, /12 of 12 frames followed/, r.out);
  const j = JSON.parse(fs.readFileSync(path.join(ws, "public", "media", "pan.spot.follow.json"), "utf8"));
  assert.equal(j.frames.length, 12);
  // (the wall slides 3 px a frame left under the camera: the point on it with it)
  assert.ok(Math.abs(j.frames[0].at[0] - j.frames[11].at[0] - 33) < 1.5, `the point moved ${j.frames[0].at[0] - j.frames[11].at[0]} px`);
  // (a flat slide neither turns nor grows the point: its similarity stays the identity)
  assert.ok(j.frames.every((f) => Math.abs(f.turn) < 0.02 && Math.abs(f.scale - 1) < 0.03), JSON.stringify(j.frames.map((f) => [f.turn, f.scale])));
  assert.ok(j.drift && Number.isFinite(j.drift.loop), JSON.stringify(j.drift));
  assert.ok(fs.existsSync(path.join(ws, "out", "lift", "pan.spot.follow.jpg")));
  const c = await lift.run([dir, "--camera"], { workspace: ws, library: tmp("no-models") });
  const cam = JSON.parse(fs.readFileSync(path.join(ws, "public", "media", "pan.camera.json"), "utf8"));
  assert.equal(cam.frames.length, 12);
  // (the wall slides left: the camera turned right, three's -ry; a flat slide has no perspective to read a lens from, so the
  // angles' size is the lens's and is checked on a true turn in klt.test.js)
  assert.ok(cam.fov > 0 && cam.fov < 120 && cam.frames[11].ry < 0 && cam.frames.every((f) => Number.isFinite(f.rx) && !f.held), c.out + JSON.stringify(cam.frames[11]));
  const refused = (argv, re) => assert.rejects(lift.run(argv, { workspace: ws, library: tmp("no-models") }), (e) => e.refused && re.test(e.message), argv.join(" "));
  await refused([dir, "--follow", "1,1,4,4"], /at least 8 px/);
  await refused([dir, "--follow", "1,1,20,20", "--box", "1,1,5,5"], /cut nothing/);
  await refused([dir, "--camera", "--track", "1,1 50,1 50,50 1,50"], /one of them/);
  fs.copyFileSync(path.join(dir, "0001.jpg"), path.join(ws, "public", "media", "still.jpg"));
  await refused([path.join(ws, "public", "media", "still.jpg"), "--camera"], /for a clip/);
});

test("the clip gate: --flow writes the picture's motion, a grid carried through every frame (the panned wall slides with the pan); it cuts nothing", async () => {
  const { ws, dir } = await panWorkspace();
  const r = await lift.run([dir, "--flow", "--at", "0.2"], { workspace: ws, library: tmp("no-models") });
  assert.match(r.out, /pan\.flow\.json/, r.out);
  const j = JSON.parse(fs.readFileSync(path.join(ws, "public", "media", "pan.flow.json"), "utf8"));
  assert.equal(j.frames.length, 12);
  assert.equal(j.frames[0].length, 2 * j.gw * j.gh);
  // (an inner grid point: 3 px a frame left from the frame at 0.2 s, frame 6 at the clip's 30 fps)
  const n = Math.floor(j.gh / 2) * j.gw + Math.floor(j.gw / 2), at = (f) => [j.frames[f][2 * n], j.frames[f][2 * n + 1]];
  assert.deepEqual(at(6), [0, 0], "the frame at --at is the grid itself");
  assert.ok(Math.abs(at(11)[0] + 15) < 1.5 && Math.abs(at(0)[0] - 18) < 1.5 && Math.abs(at(11)[1]) < 1, `the wall's motion: ${at(0)} at frame 0, ${at(11)} at frame 11`);
  assert.ok(fs.existsSync(path.join(ws, "out", "lift", "pan.flow.jpg")));
  await assert.rejects(lift.run([dir, "--flow", "--box", "1,1,5,5"], { workspace: ws, library: tmp("no-models") }), (e) => e.refused && /cut nothing/.test(e.message));
});
