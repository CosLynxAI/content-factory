// A film's moment breakdown (lib/breakdown.js) and the watch tool (lib/watch.js): the eases a move is matched to, the
// moves, cuts and carried spins measured from drawn frames, on twos, the sound onsets to the ms, and the watch gate's
// refusals.
require("./_env"); // isolated even when run on its own
const test = require("node:test");
const assert = require("node:assert/strict");
const fs = require("node:fs");
const path = require("node:path");

const bd = require("../lib/breakdown");
const gn = require("../scripts/gold-naming");
const { watch } = require("../lib/watch");
const TMP = require("./_fixtures").tmp("breakdown");

// A textured picture (value noise on a 4 px grid), so a tracker has corners everywhere.
const W = 180, H = 320;
const noise = (seed, w = 600, h = 600) => {
  const hash = (gx, gy) => { let v = (gx * 73856093) ^ (gy * 19349663) ^ (seed * 83492791); v = Math.imul(v ^ (v >>> 13), 1274126177); return ((v >>> 0) % 1000) / 1000; };
  const px = new Float32Array(w * h);
  for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) {
    const gx = Math.floor(x / 4), gy = Math.floor(y / 4), fx = (x % 4) / 4, fy = (y % 4) / 4;
    px[y * w + x] = 40 + 180 * ((bdHash(hash, gx, gy, fx, fy)));
  }
  return { px, w, h };
};
const bdHash = (hash, gx, gy, fx, fy) => (hash(gx, gy) * (1 - fx) + hash(gx + 1, gy) * fx) * (1 - fy) + (hash(gx, gy + 1) * (1 - fx) + hash(gx + 1, gy + 1) * fx) * fy;
const sample = (src, x, y) => {
  const x0 = Math.max(0, Math.min(src.w - 2, Math.floor(x))), y0 = Math.max(0, Math.min(src.h - 2, Math.floor(y))), fx = x - x0, fy = y - y0;
  const i = y0 * src.w + x0;
  return (src.px[i] * (1 - fx) + src.px[i + 1] * fx) * (1 - fy) + (src.px[i + src.w] * (1 - fx) + src.px[i + src.w + 1] * fx) * fy;
};
/** A frame of `src` seen through a camera turned `rot` rad about the frame's centre (the picture's own centre at 300, 300). */
const rolled = (src, rot) => {
  const f = new Uint8Array(W * H), c = Math.cos(rot), s = Math.sin(rot);
  for (let y = 0; y < H; y++) for (let x = 0; x < W; x++) {
    const X = x - W / 2, Y = y - H / 2;
    f[y * W + x] = Math.round(sample(src, 300 + c * X + s * Y, 300 - s * X + c * Y));
  }
  return f;
};
/** A frame: flat grey ground with a textured 50 px card whose top-left is at (cx, cy). */
const card = (src, cx, cy) => {
  const f = new Uint8Array(W * H).fill(128);
  for (let y = 0; y < 50; y++) for (let x = 0; x < 50; x++) {
    const X = Math.round(cx) + x, Y = Math.round(cy) + y;
    if (X >= 0 && Y >= 0 && X < W && Y < H) f[Y * W + X] = Math.round(src.px[(y + 100) * src.w + x + 100]);
  }
  return f;
};
const film = (frames) => ({ frames, w: W, h: H, fps: 30, first: 0, src: [W, H], seconds: frames.length / 30 });
const momentsOf = (frames) => { const fr = film(frames); const st = bd.stepsOf(fr); return bd.momentsOf(fr, st, bd.eventsOf(fr, st), null); };

test("a move's per-frame amounts are matched to the ease they were drawn with", () => {
  const n = 12;
  for (const name of ["linear", "out-cubic", "in-cubic", "in-out-quart", "out-expo"]) {
    const f = bd.EASES[name], per = [];
    for (let k = 1; k <= n; k++) per.push(f(k / n) - f((k - 1) / n));
    const fit = bd.fitEase(per);
    assert.equal(fit.ease, name, `${name} read as ${fit.ease}`);
    assert.ok(fit.fit < 0.01);
  }
  // a move that passes its end and comes back
  const back = [];
  for (let k = 1; k <= 14; k++) back.push(bd.EASES["out-back"](k / 14) - bd.EASES["out-back"]((k - 1) / 14));
  const fb = bd.fitEase(back);
  assert.equal(fb.ease, "out-back");
  assert.ok(fb.overshoot >= 5 && fb.overshoot <= 15, `overshoot ${fb.overshoot}`);
  // an exponential ease-in's speed grows by a fixed factor a frame
  const c = bd.curveOf([1, 1.45, 2.1, 3.05, 4.4, 6.4]);
  assert.ok(Math.abs(c.accel - 1.45) < 0.02, `factor ${c.accel}`);
  assert.equal(c.peak, 5);
});

test("frames a drawing: on twos and on threes, and every frame", () => {
  assert.equal(bd.cadenceOf([9, 0, 9, 0, 9, 0, 9, 0, 9]), 1.8);
  assert.equal(bd.cadenceOf([9, 0, 0, 9, 0, 0, 9, 0, 0, 9, 0, 0]), 2.5);
  assert.equal(bd.cadenceOf([9, 8, 9, 7, 9, 8]), 1);
});

test("a camera rolling faster each frame into a cut, the next shot still turning: one moment, its curve and the carried spin", () => {
  const a = noise(1), b = noise(2);
  const frames = [];
  let rot = 0;
  for (let k = 0; k < 4; k++) frames.push(rolled(a, 0));
  // an ease-in roll: each frame turns 1.5x the last
  for (const d of [0.5, 0.75, 1.125, 1.69, 2.53, 3.8]) { rot += (d * Math.PI) / 180; frames.push(rolled(a, rot)); }
  // the cut, and the new shot carrying the turn on, slowing to rest
  let r2 = 0;
  for (const d of [3, 2, 1.2, 0.6, 0]) { r2 += (d * Math.PI) / 180; frames.push(rolled(b, r2)); }
  for (let k = 0; k < 3; k++) frames.push(rolled(b, r2));
  const ms = momentsOf(frames);
  const whip = ms.find((m) => m.motion.some((x) => x.kind === "roll"));
  assert.ok(whip, `no roll in ${JSON.stringify(ms.map((m) => m.kind))}`);
  const roll = whip.motion.find((x) => x.kind === "roll");
  assert.equal(roll.part, "frame");
  // (a camera turning to the right reads as a negative roll of the picture's content: the sign follows the picture)
  const per = roll.per_frame.map(Math.abs).filter((x) => x > 0.2);
  assert.equal(per.length, 6, `per frame ${roll.per_frame}`);
  per.forEach((x, i) => assert.ok(Math.abs(x - [0.5, 0.75, 1.125, 1.69, 2.53, 3.8][i]) < 0.15, `frame ${i}: ${x}`));
  assert.ok(roll.factor > 1.35 && roll.factor < 1.65, `factor ${roll.factor}`);
  assert.match(roll.ease, /^in-/);
  assert.ok(roll.carried, "the turn carried across the cut");
  // (the new shot's first frame has no frame of its own before it: its turn shows from the step after the cut, 2 deg)
  assert.ok(Math.abs(Math.abs(roll.carried.per_frame[0]) - 2) < 0.4, `carried ${roll.carried.per_frame}`);
  assert.ok(Math.abs(roll.carried.across_cut - 10 / 30) < 0.05, `cut at ${roll.carried.across_cut}`);
});

test("a card sliding in on an ease-out and settling: an element travel with its curve, duration and heading", () => {
  const src = noise(3), frames = [];
  // (90 px over 14 frames: its first frame moves 18 px, a third of the card; a card that jumps half its size in one
  // frame loses that frame to the tracker, and its reveal holds it instead)
  const n = 14, from = -20, to = 70, ease = bd.EASES["out-cubic"];
  for (let k = 0; k < 4; k++) frames.push(card(src, 65, from + 150));
  for (let k = 1; k <= n; k++) frames.push(card(src, 65, from + 150 + (to - from) * ease(k / n)));
  for (let k = 0; k < 5; k++) frames.push(card(src, 65, to + 150));
  const ms = momentsOf(frames);
  const mv = ms.flatMap((m) => m.motion).find((x) => x.kind === "travel");
  assert.ok(mv, `no travel in ${JSON.stringify(ms.map((m) => m.motion.map((x) => x.kind)))}`);
  assert.equal(mv.part, "element");
  assert.ok(Math.abs(mv.dir - 90) < 10, `heading ${mv.dir}`);
  assert.match(mv.ease, /^out-/);
  assert.ok(mv.frames >= 10 && mv.frames <= 15, `frames ${mv.frames}`);
  assert.ok(Math.abs(mv.total - (to - from)) < 15, `total ${mv.total}`);
});

test("sound onsets to the ms: a sub hit and a pure tone, and the low end dropping out", () => {
  const SR = 16000, x = new Float32Array(SR * 4);
  // a bass bed under everything but 2.40-2.55 s, a 60 Hz hit at 1.000 s and a 2 kHz tone at 3.000 s
  for (let i = 0; i < x.length; i++) {
    const t = i / SR;
    if (t < 2.4 || t > 2.55) x[i] += 0.05 * Math.sin(2 * Math.PI * 90 * t);
    if (t >= 1 && t < 1.15) x[i] += 0.6 * Math.sin(2 * Math.PI * 60 * t) * Math.exp(-(t - 1) * 20);
    if (t >= 3 && t < 3.3) x[i] += 0.3 * Math.sin(2 * Math.PI * 2000 * t);
  }
  const s = bd.soundOf(x);
  const hit = s.onsets.find((o) => Math.abs(o[0] - 1) < 0.03);
  assert.ok(hit, `onsets ${JSON.stringify(s.onsets)}`);
  assert.equal(hit[1], "low");
  const tone = s.onsets.find((o) => Math.abs(o[0] - 3) < 0.03);
  assert.ok(tone && tone[4] === true && Math.abs(tone[2] - 2000) < 40, `tone ${JSON.stringify(tone)}`);
  assert.ok(s.drops.some(([a, b]) => Math.abs(a - 2.4) < 0.04 && b > 2.5), `drops ${JSON.stringify(s.drops)}`);
});

test("the watch gate refuses URLs, files outside the workspace and the library, and a window too long", async () => {
  const ws = path.join(TMP, "ws");
  fs.mkdirSync(ws, { recursive: true });
  const prev = process.env.FACTORY_WORKSPACE;
  process.env.FACTORY_WORKSPACE = ws;
  try {
    await assert.rejects(watch("https://example.com/a.mp4", 0, 1), /URL/);
    const outside = path.join(TMP, "outside.mp4");
    fs.writeFileSync(outside, "x");
    await assert.rejects(watch(outside, 0, 1), /outside the workspace/);
    await assert.rejects(watch("x.mp4", 0, 20), /8 s at most/);
    await assert.rejects(watch("x.mp4", 2, 1), /from before to/);
    await assert.rejects(watch("x.mp4", 0, 1, path.join(TMP, "elsewhere")), /no such video|inside the workspace/);
  } finally {
    if (prev === undefined) delete process.env.FACTORY_WORKSPACE; else process.env.FACTORY_WORKSPACE = prev;
  }
});

const hasFfmpeg = require("node:child_process").spawnSync("ffmpeg", ["-version"], { windowsHide: true }).status === 0;

test("a move's steps at the frame's edge are the element coming on, not a scale; the same growth inside the frame is a scale", () => {
  const frames = Array.from({ length: 30 }, () => new Uint8Array(W * H).fill(128)), fr = film(frames), st = bd.stepsOf(fr);
  // (a card tracked 10 steps: its seen size grows 30% a step for 5 steps, then holds; its box [x0, y0, x1, y1] in shares of the frame)
  const chain = (x0) => Array.from({ length: 10 }, (_, k) => ({ i: 5 + k, box: [k < 5 ? x0 : 0.2 + 0.05 * k, 0.4, 0.3 + 0.05 * k, 0.5], p: { tx: 8, ty: 0, zoom: k < 5 ? 0.3 : 0, rot: 0, n: 0 } }));
  const kinds = (c) => bd.momentsOf(fr, st, [{ kind: "move", from: 5, to: 14, box: [0, 0.4, 0.8, 0.5], chain: c }], null).flatMap((m) => m.motion.map((x) => x.kind));
  assert.deepEqual(kinds(chain(0)), ["travel"], "its box meets the left edge while it grows: it slides on");
  assert.deepEqual(kinds(chain(0.1)), ["travel", "scale"], "the same growth clear of the edges");
});

test("watch --against: a line's move at its own seconds and frame size is held to the gold's at the gold's seconds and size", { skip: !hasFfmpeg }, async () => {
  const lib = path.join(TMP, "against-lib"), ws = path.join(TMP, "against-ws");
  fs.mkdirSync(path.join(lib, "videos", "gold-t"), { recursive: true });
  fs.mkdirSync(ws, { recursive: true });
  // (the same eased slide across five ninths of the frame: the gold's at 1 s in 540 px, ours at 5 s in 1080 px)
  const film = (file, w, at) => require("../lib/util/media").ffmpeg(["-f", "lavfi", "-i", `color=c=0x202020:s=${w}x${(w * 16) / 9}:d=8:r=30`, "-f", "lavfi", "-i", `testsrc=s=${w / 4.5}x${w / 4.5}:d=8:r=30`, "-filter_complex", `[0][1]overlay=x='if(lt(t,${at}),${w / 13.5},if(lt(t,${at + 1}),${w / 13.5}+${(w * 5) / 9}*(1-pow(1-(t-${at}),3)),${w / 13.5 + (w * 5) / 9}))':y=${w * 0.75}`, "-c:v", "libx264", "-pix_fmt", "yuv420p", file]);
  film(path.join(lib, "videos", "gold-t", "video.mp4"), 540, 1);
  fs.writeFileSync(path.join(lib, "videos", "gold-t", "breakdown.json"), JSON.stringify(bd.measure(path.join(lib, "videos", "gold-t", "video.mp4"), { from: 0.8, to: 2.2 })));
  film(path.join(ws, "ours.mp4"), 1080, 5);
  const prev = [process.env.FACTORY_WORKSPACE, process.env.FACTORY_LIBRARY];
  [process.env.FACTORY_WORKSPACE, process.env.FACTORY_LIBRARY] = [ws, lib];
  try {
    const r = await watch("ours.mp4", 5, 6, undefined, { against: { slug: "gold-t", from: 1, to: 2 } });
    const check = (what) => r.against.checks.find((c) => c.what.endsWith(what))?.ok;
    // (a move that is there has no "present" check, only one that is missing)
    assert.deepEqual([check("travel: present"), check("travel: total")], [undefined, true], r.against.text);
  } finally {
    for (const [k, v] of [["FACTORY_WORKSPACE", prev[0]], ["FACTORY_LIBRARY", prev[1]]]) if (v === undefined) delete process.env[k]; else process.env[k] = v;
  }
});

const hit =(t, label, kind, extra = {}) => ({ t, stem: "other", band: "mid", hz: 900, db: -20, tonal: false, label, kind, score: 0.8, ...extra });

test("the naming pass: each moment's frames and sound strip go to Claude beside its measured line; an effect the mix hid joins its moment; a sound named with nothing measured near is dropped, an unknown technique id too", { skip: !hasFfmpeg }, async () => {
  const file = path.join(TMP, "clip.mp4");
  require("../lib/util/media").ffmpeg(["-f", "lavfi", "-i", "testsrc2=size=320x180:rate=30:duration=3", "-f", "lavfi", "-i", "sine=frequency=60:duration=3", "-shortest", "-c:v", "libx264", "-pix_fmt", "yuv420p", "-c:a", "aac", file]);
  const m = { id: "m1", at: [1, 1.4], frames: [30, 42], kind: "move", box: [0, 0, 1, 1], family: "", technique: [], construction: null, motion: [], stagger: null, traits: { cadence: 2 }, sound: [{ t: 1.2, kind: "", character: "", measured: "low band", offset_ms: 0, to: "start" }], strip: "" };
  const filmed = { ...m, id: "m2", at: [2, 2.4], frames: [60, 72], kind: "camera", filmed: true, traits: {}, motion: [{ part: "subject", kind: "travel", per_frame: [2, 2], unit: "px/frame", frames: 2 }], sound: [] };
  const given = { v: 1, fps: 30, seconds: 3, size: [320, 180], measured: "2026-10-26", heard: "", moments: [m, filmed], music: { drops: [], entries: [], stops: [] }, onsets: [], ease: {} };
  // (the hits as lib/hearing.js gives them: the measured onset's own, an effect the mix hid, the voice, music)
  const hits = [hit(1.205, "a deep sub bass boom", "boom", { stem: "bass", band: "low", hz: 60 }), hit(1.33, "a soft bubble pop", "pop"), hit(1.36, null, null, { stem: "vocals" }), hit(2.1, "music", null)];
  const asked = [];
  const ask = async ({ prompt, imageFiles }) => {
    asked.push({ prompt, imageFiles: imageFiles.map((f) => [path.basename(f), fs.existsSync(f)]) });
    return JSON.stringify({ moments: [
      { id: "m1", family: "card slide", technique: ["whip-pan", "made-up", "new: card burst"], construction: { layers: ["card (UI capture)"], masks: "", drawn: [], captured: ["card"], transition: "" }, styles: ["spring overshoot"], sound: [{ t: 1.21, kind: "sub boom", character: "synthetic, falling" }, { t: 1.33, kind: "pop", character: "recorded foley" }, { t: 2.5, kind: "pop", character: "foley" }] },
      { id: "m2", family: "a runner crosses the frame", technique: [], construction: { layers: ["runner (footage)"] }, styles: ["motion blur or smear"], sound: [] },
      { id: "m9", family: "not measured" },
    ], missed: [{ at: [2, 2.2], what: "a flash" }], music: { genre: "lo-fi", instruments: ["bass"], tempo: 90, edits: [{ t: 1.1, kind: "drop-out" }] } });
  };
  const out = await gn.name(file, given, { techniques: [{ id: "whip-pan", name: "Whip pan" }], hits, ask, tmp: TMP });
  const n = out.moments[0];
  assert.equal(n.family, "card slide");
  assert.deepEqual(n.technique, ["whip-pan", "new: card burst"]);
  assert.deepEqual(n.construction.captured, ["card"]);
  assert.deepEqual(n.traits, { cadence: 2, styles: ["spring overshoot"] });
  assert.deepEqual(n.sound.map((s) => [s.t, s.kind, s.character]), [[1.2, "sub boom", "synthetic, falling"], [1.33, "pop", "recorded foley"]], "the pop the mix hid joins m1, the voice does not");
  assert.match(n.sound[0].measured, /^bass stem, CLAP: a deep sub bass boom 0\.8; low band$/);
  assert.match(n.sound[1].measured, /^other stem, mid band/);
  assert.equal(out.moments[1].family, "a runner crosses the frame");
  assert.equal(out.moments[1].traits.styles, undefined, "a filmed subject's motion is never an animation style");
  assert.equal(out.unpinned, 1, "the pop at 2.5 s had nothing measured near it");
  assert.deepEqual(out.missed, [{ at: [2, 2.2], what: "a flash" }]);
  assert.equal(out.heard, "claude+clap");
  assert.equal(out.music.named.tempo, 90);
  assert.equal(given.moments[0].family, "", "the measured breakdown itself is left as it was");
  // one call: each moment's frames and its sound strip, made, in order, beside its line
  assert.equal(asked.length, 1);
  assert.deepEqual(asked[0].imageFiles, [["m1-frames.jpg", true], ["m1-sound.jpg", true], ["m2-frames.jpg", true], ["m2-sound.jpg", true]]);
  assert.match(asked[0].prompt, /images 1 and 2: m1 1-1\.4 s, move/);
  assert.match(asked[0].prompt, /images 3 and 4: m2 2-2\.4 s, camera, filmed.*subject travel 2f/);
});

test("the naming pass asks once more on a broken JSON answer, and a second broken one leaves the batch unnamed, never the film lost", { skip: !hasFfmpeg }, async () => {
  const file = path.join(TMP, "clip-broken.mp4");
  require("../lib/util/media").ffmpeg(["-f", "lavfi", "-i", "testsrc2=size=320x180:rate=30:duration=2", "-f", "lavfi", "-i", "sine=frequency=60:duration=2", "-shortest", "-c:v", "libx264", "-pix_fmt", "yuv420p", "-c:a", "aac", file]);
  const m = { id: "m1", at: [0.5, 0.9], frames: [15, 27], kind: "move", box: [0, 0, 1, 1], family: "", technique: [], construction: null, motion: [], stagger: null, traits: {}, sound: [], strip: "" };
  const given = { v: 1, fps: 30, seconds: 2, size: [320, 180], measured: "2026-10-27", heard: "", moments: [m], music: { drops: [], entries: [], stops: [] }, onsets: [], ease: {} };
  const answers = ['{"moments":[{"id":"m1" "family":"x"}]}', JSON.stringify({ moments: [{ id: "m1", family: "card slide" }] })];
  let calls = 0;
  const fixed = await gn.name(file, given, { hits: [], ask: async () => answers[calls++], tmp: TMP });
  assert.equal(calls, 2);
  assert.equal(fixed.moments[0].family, "card slide");
  calls = 0;
  const lost = await gn.name(file, given, { hits: [], ask: async () => { calls++; return answers[0]; }, tmp: TMP });
  assert.equal(calls, 2);
  assert.deepEqual(lost.unnamed, ["m1"], "the batch is left for a later round");
});

test("our film's cue sheet: each logged move beside what was measured there, unlogged moves, and each sound the mix plays at its distance to a landing", () => {
  const dir = path.join(TMP, "cue", "out");
  fs.mkdirSync(dir, { recursive: true });
  const filmFile = path.join(dir, "hero.muted.mp4");
  fs.writeFileSync(`${filmFile}.json`, JSON.stringify({ motionEvents: [
    { k: "enter", what: "mark", how: "draw", t0: 1, t1: 1.4, t: 1.4, via: "circle", scene: "clip" },
    { k: "cam", t: 3, t0: 2.5, t1: 3, ease: "power3.inOut", peak: 2.75 },
    { k: "drawing", id: "a", i: 0, t: 1 },
  ] }));
  // (each on its moment: the pop on the mark's arrival, the whoosh on the camera's fastest point; the bare-second impact plays nothing)
  fs.writeFileSync(path.join(dir, "cues.json"), JSON.stringify({ sfx: [{ anchor: { cue: "clip:draw-circle", by: 0.4 }, kind: "pop", file: "sfx/pop.wav" }, { anchor: { cue: "film:camera" }, kind: "whoosh", pitch: -2 }, { t: 5.5, kind: "impact" }] }));
  // (a sound of the agent's own is a file in its workspace)
  fs.mkdirSync(path.join(TMP, "cue", "sfx"), { recursive: true });
  fs.writeFileSync(path.join(TMP, "cue", "sfx", "pop.wav"), "");
  const measured = { fps: 30, seconds: 6, ease: { "out-cubic": 2, linear: 1 },
    events: [
      { t0: 1.03, t1: 1.4, part: "element", kind: "scale", ease: "out-cubic", frames: 11, factor: 0, overshoot: 6, blur: 0 },
      { t0: 2.5, t1: 3, part: "frame", kind: "pan", ease: "out-cubic", frames: 15, factor: 0, overshoot: 0, blur: 0.2 },
      { t0: 3.5, t1: 3.8, part: "element", kind: "travel", ease: "linear", frames: 9, factor: 0, overshoot: 0, blur: 0 },
    ],
    landings: [{ t: 1.4 }, { t: 3 }, { t: 3.8 }] };
  const sheet = bd.cueSheet(filmFile, { measured }).split("\n");
  assert.ok(!sheet.some((l) => /^sources at their own size/.test(l)), "no ledger, no sources line");
  assert.equal(bd.cueSheet(filmFile, { measured, sources: [{ file: "/w/footage/a.mp4", width: 640, height: 480 }, { file: "/w/x.json" }, { file: "/w/p.jpg", width: 2880, height: 1920 }] }).split("\n")[1], "sources at their own size: a.mp4 640x480, p.jpg 2880x1920");
  assert.match(sheet[0], /3 moves measured; eases: out-cubic 2, linear 1 .*out-cubic, is 67%\); 1 entrances logged: draw 1 \(draw is 100%\); 3 sound cues \(1 play nothing or not as cued\); sound design: 2 sounds in 6 s .*\d tonal plays.*0 music edits that change the section/, "(the whoosh's file, tonal or not, follows the temp workspace's seed)");

  assert.ok(sheet.some((l) => /^1\.00-1\.40 enter mark .*draw.*circle.*measured element scale out-cubic 11 f overshoot 6%/.test(l)), sheet.join("\n"));
  assert.ok(sheet.some((l) => /^2\.50-3\.00 camera key \(power3\.inOut, fastest at 2\.75\): measured frame pan out-cubic 15 f blur 0\.2/.test(l)), sheet.join("\n"));
  assert.ok(sheet.some((l) => /^3\.50-3\.80 \(no code logged it\) measured element travel linear/.test(l)), sheet.join("\n"));
  assert.ok(sheet.some((l) => /^1\.40 sound pop \(pop\.wav\), 0 ms from the nearest landing \(1\.40\)/.test(l)), sheet.join("\n"));
  assert.ok(sheet.some((l) => /^2\.75 sound whoosh \(whoosh-[a-z]+\.mp3.*, -2 st\)/.test(l)), `the library file the mix will play, at its pitch: ${sheet.join("\n")}`);
  assert.ok(!sheet.some((l) => / sound impact/.test(l)), "a cue the mix drops is not on the sheet");
  // (the very plan the mix plays, agentFinish.soundPlan: its times and its files)
  const mixed = require("../lib/agentFinish").soundPlan({ film: filmFile, cues: JSON.parse(fs.readFileSync(path.join(dir, "cues.json"), "utf8")), seconds: 6 }).events;
  assert.deepEqual(sheet.slice(1).filter((l) => / sound /.test(l)).map((l) => l.split(" (")[0]), mixed.map((e) => `${e.t.toFixed(2)} sound ${e.kind}`));
  assert.ok(sheet.some((l) => l.startsWith("2.75 sound whoosh") && l.includes(mixed[1].sound)), "the same file");
  assert.ok(!sheet.some((l) => / drawing/.test(l)));
  // (film join's flat cue list: the sound verb places those, so the sheet plans none of its own and says where they are)
  fs.writeFileSync(path.join(dir, "cues.json"), JSON.stringify([{ t: 1.4, kind: "impact", beat: "b1", label: "x" }]));
  const joined = bd.cueSheet(filmFile, { measured }).split("\n");
  assert.match(joined[0], /; 1 cue\(s\) in out\/cues\.json: the sounds placed on them are sound\/check\.txt's$/);
  assert.ok(!joined.some((l) => / sound /.test(l)), joined.join("\n"));
});

test("a gold film's breakdown is made once: measured only on a buyer's copy, named on the owner's (free), its flat views left out; one the retired hearing model named is measured and named again", async () => {
  const shelf = require("../lib/shelf");
  const watchLib = require("../lib/watch");
  const config = require("../config");
  const slug = shelf.load().films.find((f) => /^gold-/.test(f.slug)).slug;
  const out = path.join(require("../lib/library").HOME, "videos", slug, "breakdown.json");
  const had = fs.existsSync(out) ? fs.readFileSync(out) : null;
  const metaFile = path.join(path.dirname(out), "meta.json"), metaHad = fs.readFileSync(metaFile);
  const soundRead = require("../lib/soundRead");
  const real = { measure: bd.measure, filmVideo: watchLib.filmVideo, keys: { ...config.keys }, measureSound: gn.measureSound, readOf: soundRead.readOf };
  // (its sound read from Demucs stems, lib/soundRead.js: stubbed, written nowhere, and the shelf's own sound.json not seen, so every round asks for it again)
  gn.measureSound = () => true;
  soundRead.readOf = () => null;
  const moments = [
    { id: "m1", at: [0, 0.3], kind: "sound", motion: [] },
    { id: "m2", at: [1, 1.4], kind: "camera", motion: [{ kind: "pan" }] },
    { id: "m3", at: [2, 2.5], kind: "cut", motion: [{ kind: "roll", carried: { per_frame: [3, 1] } }, { kind: "zoom" }] },
  ];
  let measured = 0;
  bd.measure = () => { measured++; return { v: bd.V, fps: 30, seconds: 3, moments, events: [1], landings: [2] }; };
  watchLib.filmVideo = async () => __filename;
  const name = async (video, b) => ({ ...b, heard: gn.NAMER, unnamed: [], moments: b.moments.map((m) => ({ ...m, family: "named" })) });
  Object.assign(config.keys, { owner: "" });
  try {
    if (had) fs.rmSync(out);
    assert.deepEqual(await gn.makeBreakdowns({ slugs: [slug], name }), [{ slug, ok: true, made: true, heard: false, sound: true }]);
    const b = JSON.parse(fs.readFileSync(out, "utf8"));
    assert.ok(b.moments.length === 3 && !("events" in b) && !("landings" in b) && !b.heard);
    assert.equal((await gn.makeBreakdowns({ slugs: [slug], name }))[0].skipped, "named on the owner's copy");
    config.keys.owner = "owner-test";
    const rows = await gn.makeBreakdowns({ slugs: [slug], name });
    assert.deepEqual(rows.map((r) => [r.made, r.heard]), [[true, true]], "named");
    assert.ok(!JSON.parse(fs.readFileSync(out, "utf8")).moments.some((m) => "rebuild" in m), "no rebuild check: nothing written on its moments");
    assert.equal(JSON.parse(fs.readFileSync(out, "utf8")).moments[0].family, "named");
    assert.equal((await gn.makeBreakdowns({ slugs: [slug], name }))[0].skipped, "it has its breakdown");
    // (named by the retired hearing model: measured again and named here, never kept)
    fs.writeFileSync(out, JSON.stringify({ ...b, heard: "google/gemini-4-argon" }));
    const was = measured;
    assert.equal((await gn.makeBreakdowns({ slugs: [slug], name }))[0].heard, true);
    assert.equal(measured, was + 1);
    assert.equal(JSON.parse(fs.readFileSync(out, "utf8")).heard, gn.NAMER);
    assert.equal(JSON.parse(fs.readFileSync(metaFile, "utf8")).study?.heard, JSON.parse(metaHad).study?.heard, "its moments did not move: its study stays pinned");
    // (measured again with its moments moved: its study is pinned to the old ones, so it is marked for its restudy)
    fs.writeFileSync(out, JSON.stringify({ ...b, heard: "google/gemini-4-argon", moments: b.moments.slice(1) }));
    assert.equal((await gn.makeBreakdowns({ slugs: [slug], name }))[0].restudy, true);
    assert.equal(JSON.parse(fs.readFileSync(metaFile, "utf8")).study.heard, false, "not fully heard until --gold-restudy");
  } finally {
    gn.measureSound = real.measureSound;
    soundRead.readOf = real.readOf;
    Object.assign(bd, { measure: real.measure });
    watchLib.filmVideo = real.filmVideo;
    Object.assign(config.keys, real.keys);
    if (had) fs.writeFileSync(out, had); else fs.rmSync(out, { force: true });
    fs.writeFileSync(metaFile, metaHad);
  }
});

test("a cut between two dark shots is a cut by its grey levels; the same shot turning under a fixed overlay owns the frame's zoom", () => {
  // (two dark textured shots of near the same tile means, their levels apart: few tiles change past the tile floor)
  const dim = (src, base) => Uint8Array.from(src.px.slice(0, W * H), (v) => base + Math.round((v - 40) / 30));
  const a = dim(noise(3), 12), b = dim(noise(9), 34);
  const fr = film([a, a, b, b]);
  const st = bd.stepsOf(fr);
  assert.ok(st[1].hist >= 0.35 && st[1].tracked < 0.15, JSON.stringify(st[1]));
  assert.deepEqual(bd.eventsOf(fr, st).filter((e) => e.kind === "cut").map((e) => e.from), [1]);
  // (a faint paper ground pushing in 3 % a frame under a static block of type in the middle: the type is the larger set)
  const src = noise(5), ground = { ...noise(6), px: noise(6).px.map((v) => 170 + (v - 40) / 3) };
  const zoomed = (z) => {
    const f = new Uint8Array(W * H);
    for (let y = 0; y < H; y++) for (let x = 0; x < W; x++) {
      const X = x - W / 2, Y = y - H / 2;
      const inType = Math.abs(X) < 60 && Math.abs(Y) < 100;
      f[y * W + x] = inType ? Math.round(sample(src, 400 + X, 400 + Y)) : Math.round(sample(ground, 300 + X / z, 300 + Y / z));
    }
    return f;
  };
  const zs = bd.stepsOf(film([1, 1.03, 1.06, 1.09].map(zoomed)));
  assert.ok(zs.every((s) => s.cam && s.cam.zoom > 0.02), JSON.stringify(zs.map((s) => s.cam)));
  // (a word card swapped over the same push: the step of the swap tracks too little for a camera, and the push goes on
  // through it, one camera move)
  const frames = Array.from({ length: 6 }, (_, k) => { const f = new Uint8Array(W * H).fill(128); if (k >= 3) for (let y = 120; y < 200; y++) f.fill(20, y * W + 40, y * W + 140); return f; });
  const push = { tx: 0, ty: 0, zoom: 0.02, rot: 0, n: 60 };
  const steps = frames.slice(1).map((_, i) => (i === 2 ? { change: 200, whole: 0.1, hist: 0.1, tracked: 0.2, cam: null, parts: [] } : { change: 5, whole: 0, hist: 0, tracked: 0.9, cam: { ...push }, parts: [] }));
  const ev = bd.eventsOf(film(frames), steps);
  assert.ok(ev.some((e) => e.kind === "swap" && e.from === 2), JSON.stringify(ev));
  assert.deepEqual(ev.filter((e) => e.kind === "camera").map((e) => [e.from, e.to]), [[0, 4]]);
});

test("a measure fix keeps the names: each moves by time to the fresh moment covering most of it; the rest are named alone", { skip: !hasFfmpeg }, async () => {
  const old = { fps: 30, heard: "claude+clap", music: { named: { genre: "trap" } }, missed: [{ at: [9, 9.5], what: "a flash" }], moments: [
    { id: "m1", at: [1, 1.5], family: "whip-spin through a cut", technique: ["spin-cut"], construction: { layers: ["card (UI capture)"] }, traits: { styles: ["motion blur or smear"] }, sound: [{ t: 1.2, kind: "whoosh", character: "fast synthetic whoosh" }] },
    { id: "m2", at: [3, 3.2], family: "a pop", technique: [], construction: null, traits: {}, sound: [] },
  ] };
  const fresh = { fps: 30, music: {}, moments: [
    { id: "m1", at: [0.2, 0.5], kind: "move", box: [0, 0, 1, 1], motion: [], traits: {}, sound: [] },
    { id: "m2", at: [1.05, 1.6], kind: "cut", box: [0, 0, 1, 1], motion: [], traits: { cadence: 2 }, sound: [{ t: 1.25, measured: "low band" }] },
    { id: "m3", at: [3.15, 3.6], kind: "appear", box: [0.2, 0.2, 0.6, 0.6], motion: [], traits: {}, sound: [] },
  ] };
  const b = gn.carryNames(old, fresh);
  assert.equal(b.moments[1].family, "whip-spin through a cut");
  assert.deepEqual(b.moments[1].traits, { cadence: 2, styles: ["motion blur or smear"] });
  assert.equal(b.moments[1].sound[0].character, "fast synthetic whoosh", "the sound by its time, within 80 ms");
  assert.equal(b.moments[2].family, undefined, "m2's claim is covered under half: not carried");
  assert.deepEqual(b.unnamed, ["m1", "m3"]);
  assert.equal(b.heard, old.heard);
  assert.deepEqual(b.music.named, { genre: "trap" });
  // (a naming of the orphans alone: one call over those moments, and none left to name again)
  const asked = [];
  const ask = async ({ prompt }) => { asked.push(prompt); return JSON.stringify({ moments: [{ id: "m3", family: "a box pops in", technique: [], construction: {}, styles: [], sound: [] }], missed: [], music: {} }); };
  const film = path.join(TMP, "orphans.mp4");
  require("../lib/util/media").ffmpeg(["-f", "lavfi", "-i", "testsrc2=size=320x180:rate=30:duration=4", "-f", "lavfi", "-i", "sine=frequency=60:duration=4", "-shortest", "-c:v", "libx264", "-pix_fmt", "yuv420p", "-c:a", "aac", film]);
  const h = await gn.name(film, { ...b, seconds: 4 }, { only: b.unnamed, hits: [], ask, tmp: TMP });
  assert.equal(h.moments[2].family, "a box pops in");
  assert.equal(h.moments[1].family, "whip-spin through a cut", "a carried name stays");
  assert.deepEqual(h.unnamed, []);
  assert.deepEqual(h.music.named, { genre: "trap" }, "an orphans' naming with no music keeps the music's names");
  assert.equal(asked.length, 1);
  assert.match(asked[0], /images 3 and 4: m3/);
  assert.doesNotMatch(asked[0], /: m2 /);
});

test("the owner's daily naming round: once a day on the owner's copy, free, never under a held lock", async () => {
  const shelf = require("../lib/shelf");
  const config = require("../config");
  const lock = require("../lib/lock");
  const keys = { ...config.keys };
  const file = path.join(require("../lib/util/paths").STATE_DIR, "shelf-naming.json");
  fs.rmSync(file, { force: true });
  const made = [];
  const make = async (o) => { made.push(o); return [{ slug: "gold-x", made: true, heard: true, ok: true }]; };
  try {
    Object.assign(config.keys, { owner: "", openrouter: "" });
    assert.equal(gn.namingDue(), false, "a buyer's copy never names");
    config.keys.owner = "owner-test";
    assert.equal(gn.namingDue(), true, "no OpenRouter key needed");
    // (a reel holding the factory: skipped, the day left open for a later tick)
    const held = await lock.withFactoryLock("a reel", () => gn.dailyNaming({ make }));
    assert.match(held.skipped, /busy/);
    assert.equal(gn.namingDue(), true);
    const r = await gn.dailyNaming({ make });
    assert.deepEqual(r.rows.map((x) => x.slug), ["gold-x"]);
    assert.equal(made.length, 1);
    assert.equal(JSON.parse(fs.readFileSync(file, "utf8")).named, 1);
    assert.equal(gn.namingDue(), false, "done for the day");
    assert.match((await gn.dailyNaming({ make })).skipped, /not due/);
    assert.equal(gn.namingDue(new Date(Date.now() + 86400000)), true, "due again tomorrow");
  } finally {
    Object.assign(config.keys, keys);
    fs.rmSync(file, { force: true });
  }
});

test("a rebuild's move is matched by its time: a larger move of the same kind elsewhere never stands in for a missing one", () => {
  const travel = (at, per_frame) => ({ part: "element", kind: "travel", at, per_frame, total: per_frame.reduce((a, x) => a + x, 0), ease: "out-quad", frames: per_frame.length, unit: "px/frame", overshoot: 0 });
  const gold = [{ id: "m1", at: [10, 10.2], motion: [travel([10, 10.1], [30, 20, 10])] }, { id: "m2", at: [10.5, 10.7], motion: [travel([10.5, 10.6], [6, 14, 14])] }];
  // (the rebuild's 0 is the original's 10 s: its only travel is m1's)
  const rebuilt = [{ id: "r1", at: [0, 0.2], motion: [travel([0, 0.1], [30, 20, 10])] }];
  const r = bd.compare(gold, rebuilt, [1080, 1920], { offset: 10, fps: 30 });
  assert.ok(r.checks.filter((c) => c.what.startsWith("m1")).every((c) => c.ok));
  assert.deepEqual(r.checks.filter((c) => !c.ok).map((c) => c.what), ["m2 element travel: present"]);
});

test("the fine pass reads a 10 px underline travel, a scale pop's whole total and a travel beside popping icons to its own px", { skip: require("node:child_process").spawnSync("ffmpeg", ["-version"], { windowsHide: true }).status !== 0 }, () => {
  // (540 x 960 grey frames at 30 fps: a bar slides +10 px out-cubic over frames 6-12, a disc pops 40 -> 240 px
  // out-expo over frames 20-34, three icons pop beside a fourth that travels 200 px over frames 45-55)
  const w = 540, h = 960, n = 70, raw = Buffer.alloc(w * h * n, 225);
  const ease = (t, e) => (t <= 0 ? 0 : t >= 1 ? 1 : e === "cubic" ? 1 - (1 - t) ** 3 : 1 - 2 ** (-10 * t));
  const rect = (f, x0, y0, x1, y1, v) => { for (let y = Math.max(0, y0); y < Math.min(h, y1); y++) raw.fill(v, f * w * h + y * w + Math.max(0, x0), f * w * h + y * w + Math.min(w, x1)); };
  const disc = (f, cx, cy, r, v) => { for (let y = Math.max(0, cy - r); y <= Math.min(h - 1, cy + r); y++) for (let x = Math.max(0, cx - r); x <= Math.min(w - 1, cx + r); x++) if ((x - cx) ** 2 + (y - cy) ** 2 <= r * r) raw[f * w * h + y * w + x] = v; };
  const icon = (f, cx, cy, r) => { rect(f, cx - r, cy - r, cx + r, cy + r, 40); disc(f, cx, cy, Math.round(r / 2), 240); };
  const truth = { bar: [], disc: [], icon: [] };
  for (let f = 0; f < n; f++) {
    const bx = Math.round(100 + 10 * ease((f - 6) / 6, "cubic")); truth.bar.push(bx); rect(f, bx, 150, bx + 120, 155, 30);
    if (f >= 20) { const r = Math.round(20 + 100 * ease((f - 20) / 14, "expo")); truth.disc.push(r); disc(f, 270, 450, r, 20); disc(f, 270, 450, Math.round(r / 3), 230); }
    for (const [f0, cx] of [[38, 100], [40, 160], [42, 220]]) if (f >= f0) icon(f, cx, 800, Math.round(15 * Math.min(1, (f - f0 + 1) / 3)));
    if (f >= 45) { const ix = Math.round(300 + 200 * ease((f - 45) / 10, "cubic")); truth.icon.push(ix); icon(f, Math.min(ix, 510), 700, 15); }
  }
  const rawFile = path.join(TMP, "fine.gray"), film = path.join(TMP, "fine.mp4");
  fs.writeFileSync(rawFile, raw);
  require("../lib/util/media").ffmpeg(["-f", "rawvideo", "-pix_fmt", "gray", "-s", `${w}x${h}`, "-r", "30", "-i", rawFile, "-c:v", "libx264", "-crf", "12", "-pix_fmt", "yuv420p", film]);
  const moves = bd.measure(film).moments.flatMap((m) => m.motion).filter((x) => x.part === "element");
  const near = (kind, t, total, tol) => moves.find((x) => x.kind === kind && Math.abs(x.at[0] - t) <= 0.15 && Math.abs(Math.abs(x.total) - total) <= tol);
  assert.ok(near("travel", 6 / 30, 10, 1), `the underline's 10 px: ${JSON.stringify(moves.map((x) => [x.kind, x.at, x.total]))}`);
  assert.ok(near("travel", 45 / 30, 200, 4), "the icon's 200 px, never a neighbour's pop");
  assert.ok(moves.some((x) => x.kind === "scale" && Math.abs(x.at[0] - 20 / 30) <= 0.15 && x.total > 150), `the pop's scale, its head too: ${JSON.stringify(moves.filter((x) => x.kind === "scale").map((x) => [x.at, x.total, x.per_frame]))}`);
});

test("a travel whose path turns back mid-move or spikes is no move: a jump between two things, not one moving", () => {
  assert.equal(bd.jumps([2, 6, 10, 6, 2]), false);
  assert.equal(bd.jumps([2, 6, 10, 6, 2, -1, -0.5]), false, "an overshoot settling at its end");
  assert.equal(bd.jumps([4, 8, -6, 8, 4, 1, 0]), true);
  assert.equal(bd.jumps([2, 2, 30, 2, 2]), true);
});

test("a move mostly inside a person's mask is the subject's own; a rigid fine-tracked sticker on them stays an element, and so does a move off them", () => {
  // (a 4 x 4 mask, the person in its middle four cells)
  const people = { every: 5, size: 4, frames: [0], data: [Uint8Array.from([0, 0, 0, 0, 0, 1, 1, 0, 0, 1, 1, 0, 0, 0, 0, 0])] };
  const on = [{ i: 0, box: [0.3, 0.3, 0.7, 0.7] }], off = [{ i: 0, box: [0, 0, 0.2, 0.2] }];
  const ev = [{ kind: "move", chain: on }, { kind: "move", chain: on, fine: true, hold: 0.97 }, { kind: "move", chain: off }, { kind: "camera", from: 0, to: 0 }];
  bd.subjects(ev, [{ cam: { tx: 3, ty: 0, zoom: 0, rot: 0, box: [0.3, 0.3, 0.7, 0.7] } }], people);
  assert.deepEqual(ev.map((e) => Boolean(e.subject)), [true, false, false, true]);
});

test("a fine track that does not hold its look needs only half its box on the person to be the subject's", () => {
  const people = { every: 5, size: 4, frames: [0], data: [Uint8Array.from([0, 0, 0, 0, 0, 1, 1, 0, 0, 1, 1, 0, 0, 0, 0, 0])] };
  // (a box a third on the person)
  const chain = [{ i: 0, box: [0.25, 0.25, 1, 1] }];
  const ev = [{ kind: "move", chain, fine: true, hold: 0.7 }, { kind: "move", chain, fine: true, hold: 0.9 }, { kind: "move", chain }];
  bd.subjects(ev, [], people);
  assert.deepEqual(ev.map((e) => Boolean(e.subject)), [true, false, false]);
});

test("a fast eased slide of a flat box is one travel of its whole distance at 1080 x 1920 and at 540 x 960, never a swap", { skip: require("node:child_process").spawnSync("ffmpeg", ["-version"], { windowsHide: true }).status !== 0 }, () => {
  const ease = (t) => (t <= 0 ? 0 : t >= 1 ? 1 : 1 - (1 - t) ** 3);
  for (const k of [1, 0.5]) {
    const w = 1080 * k, h = 1920 * k, n = 30, side = 240 * k, raw = Buffer.alloc(w * h * n, 200);
    for (let f = 0; f < n; f++) {
      const x0 = Math.round((60 + 700 * ease((f - 8) / 8)) * k), y0 = 800 * k;
      for (let y = y0; y < y0 + side; y++) raw.fill(40, f * w * h + y * w + x0, f * w * h + y * w + x0 + side);
    }
    const rawFile = path.join(TMP, `slide-${w}.gray`), film = path.join(TMP, `slide-${w}.mp4`);
    fs.writeFileSync(rawFile, raw);
    require("../lib/util/media").ffmpeg(["-f", "rawvideo", "-pix_fmt", "gray", "-s", `${w}x${h}`, "-r", "30", "-i", rawFile, "-c:v", "libx264", "-crf", "16", "-pix_fmt", "yuv420p", film]);
    const ms = bd.measure(film).moments;
    assert.ok(!ms.some((m) => m.kind === "swap" || m.kind === "cut"), `${w}: ${JSON.stringify(ms.map((m) => m.kind))}`);
    const tr = ms.flatMap((m) => m.motion).filter((x) => x.part === "element" && x.kind === "travel");
    assert.ok(tr.some((x) => Math.abs(x.total - 700 * k) <= 5 * k), `${w}: ${JSON.stringify(tr.map((x) => x.total))}`);
  }
});

test("an element leaving is followed from its rest: a card flicked off the side, a label sliding out the top", { skip: require("node:child_process").spawnSync("ffmpeg", ["-version"], { windowsHide: true }).status !== 0 }, () => {
  // (540 x 960 grey frames at 30 fps: a striped card rests, then leaves right in-cubic over frames 12-19 (205 px of it
  // while most of it shows); a label rests, then leaves up in-quart over frames 30-39)
  const w = 540, h = 960, n = 50, raw = Buffer.alloc(w * h * n, 225);
  const rect = (f, x0, y0, x1, y1, v) => { for (let y = Math.max(0, y0); y < Math.min(h, y1); y++) raw.fill(v, f * w * h + y * w + Math.max(0, Math.min(w, x0)), f * w * h + y * w + Math.max(0, Math.min(w, x1))); };
  for (let f = 0; f < n; f++) {
    const t = Math.min(1, Math.max(0, (f - 12) / 8)), cx = Math.round(145 + 505 * t ** 3);
    rect(f, cx, 200, cx + 250, 330, 40);
    for (let k = 0; k < 4; k++) rect(f, cx + 20 + 55 * k, 230, cx + 50 + 55 * k, 300, 235);
    const u = Math.min(1, Math.max(0, (f - 30) / 10)), ly = Math.round(700 - 760 * u ** 4);
    rect(f, 150, ly, 390, ly + 40, 30);
    rect(f, 170, ly + 12, 250, ly + 28, 240);
  }
  const rawFile = path.join(TMP, "exit.gray"), film = path.join(TMP, "exit.mp4");
  fs.writeFileSync(rawFile, raw);
  require("../lib/util/media").ffmpeg(["-f", "rawvideo", "-pix_fmt", "gray", "-s", `${w}x${h}`, "-r", "30", "-i", rawFile, "-c:v", "libx264", "-crf", "12", "-pix_fmt", "yuv420p", film]);
  const tr = bd.measure(film).moments.flatMap((m) => m.motion).filter((x) => x.part === "element" && x.kind === "travel");
  const seen = JSON.stringify(tr.map((x) => [x.at, x.total]));
  assert.ok(tr.some((x) => Math.abs(x.at[0] - 12 / 30) <= 0.1 && x.total >= 200), `the card's flick, followed while most of it shows (212 px): ${seen}`);
  assert.ok(tr.some((x) => Math.abs(x.at[0] - 30 / 30) <= 0.15 && x.total >= 400), `the label's exit, to its last frames' 200 px a frame: ${seen}`);
});

test("a fine track riding the ground beside it is the camera's: the ground moving as it moves, near it or a quarter of all of it; a still ground carries nothing", () => {
  const t = [{ j: 0, x: 100, y: 100, s: 1 }, { j: 1, x: 104, y: 100, s: 1 }];
  t.box = [24, 24];
  const m = { k: 1, dx: 4, dy: 0, b: t[1] };
  const grid = (f) => { const g = []; for (let y = 20; y < 400; y += 56) for (let x = 20; x < 300; x += 56) g.push({ x, y, ...f(x, y) }); return g; };
  const opts = { kx: 1 / 3, w: 180, h: 320 };
  assert.equal(bd.ridesGround(t, m, () => grid(() => ({ dx: 4, dy: 0.2 })), null, opts), true, "the wall shakes as the track moves");
  assert.equal(bd.ridesGround(t, m, () => grid(() => ({ dx: 0, dy: 0 })), null, opts), false, "a still page under a sliding card");
  assert.equal(bd.ridesGround(t, m, () => grid(() => ({ dx: -3, dy: 2 })), null, opts), false, "the ground moves its own way");
  // (a large track beside a person: its near ground is the person, moving its own way; the rest of the wall moves as it does)
  assert.equal(bd.ridesGround(t, m, () => grid((x, y) => (Math.hypot(x - 100, y - 100) < 130 ? { dx: -6, dy: 3 } : { dx: 4, dy: 0 })), null, opts), true);
});

// A moment of one whip (the frame panning 60 px a frame at its fastest) with a creeping zoom and a small UI card's slide under it,
// the moves a rebuild was never held to the totals of: the gold's own, and a rebuild with `over` of them changed.
const planted = (over = {}, at = [10, 10.4]) => {
  const move = (part, kind, per_frame, unit) => ({ part, kind, per_frame, unit, total: per_frame.reduce((a, x) => a + x, 0), ease: "out-quad", frames: per_frame.length, overshoot: 0 });
  const zoom = over.zoom || Array(12).fill(0.5), card = over.card || [2, 3, 4, 4, 3, 2, 1, 1];
  return [{ id: "m1", at, motion: [move("frame", "pan", [20, 40, 60, 40, 20], "px/frame"), move("frame", "zoom", zoom, "%/frame"), move("element", "travel", card, "px/frame")] }];
};
// (the rebuild's 0 is the original's 10 s)
const held = (over) => bd.compare(planted(), planted(over, [0, 0.4]), [1080, 1920], { offset: 10, fps: 30 });
const off = (r) => r.checks.filter((c) => !c.ok).map((c) => c.what);

test("the rebuild check holds a creeping zoom to its total and a small travel to its distance, however far under the main move", () => {
  assert.equal(held().pass, true, "a rebuild of the same moves passes every check");
  const shallow = held({ zoom: Array(12).fill(0.125) });
  assert.deepEqual(off(shallow), ["m1 frame zoom: total over its 12 frames"], "a push-in a quarter as deep: its curve alone matched before");
  const far = held({ card: [6, 9, 12, 12, 9, 6, 3, 3] });
  assert.deepEqual(off(far), ["m1 element travel: total over its 8 frames"], "a card sliding three times as far: the same shape, so its curve alone matched before");
  // (a few px of a small travel is under what the measure resolves: not a fault)
  assert.equal(held({ card: [2.2, 3.2, 4.2, 4.2, 3.2, 2.2, 1.2, 1.2] }).pass, true);
});

test("the rebuild check names a rebuilt travel that jitters, and credits the rebuild's own move that matches over a bigger one beside it", () => {
  const jitter = held({ card: [8, -4, 8, -4, 8, -4, 4, 4] });
  assert.ok(off(jitter).includes("m1 element travel: smooth (the share of its path that doubles back)"), "a travel that doubles back on noise");
  const rebuilt = planted({}, [0, 0.4]);
  rebuilt[0].motion.push({ ...rebuilt[0].motion[2], per_frame: [30, 50, 70, 50, 30], total: 230, frames: 5 });
  assert.equal(bd.compare(planted(), rebuilt, [1080, 1920], { offset: 10, fps: 30 }).pass, true, "a bigger travel at the same time is not the one the original's is held to");
});

test("the gold stays quiet: every gold moment measured against itself meets the new totals and smoothness checks", () => {
  const dir = path.join(__dirname, "..", "library", "videos");
  let films = 0, checks = 0;
  for (const slug of fs.readdirSync(dir)) {
    const file = path.join(dir, slug, "breakdown.json");
    if (!fs.existsSync(file)) continue;
    const b = JSON.parse(fs.readFileSync(file, "utf8"));
    films++;
    for (const m of (b.moments || []).filter((x) => x.kind !== "sound" && x.motion?.length)) {
      for (const c of bd.compare([m], [m], b.size, { fps: b.fps || 30 }).checks.filter((x) => /: smooth \(|: total over its/.test(x.what))) {
        checks++;
        assert.ok(c.ok, `${slug} ${m.id} ${c.what}: gold ${c.gold}, itself ${c.rebuilt}`);
      }
    }
  }
  assert.ok(films >= 50 && checks > 10000, `the gold's own breakdowns were read (${films} films, ${checks} checks)`);
});

test("the fine read finds a hold's breath, sway and creep against the window's first frame, as amplitude and period", () => {
  const src = noise(7), w = 360, h = 640;
  // (a textured 200 px patch on a flat ground, scaled by s and turned by rot about its centre, moved dx px)
  const patch = (s, rot, dx) => {
    const f = new Uint8Array(w * h).fill(30), c = Math.cos(-rot), n = Math.sin(-rot);
    for (let y = 180; y < 460; y++) for (let x = 40; x < 320; x++) {
      const X = (x - 180 - dx) / s, Y = (y - 320) / s, u = c * X - n * Y, v = n * X + c * Y;
      if (Math.abs(u) < 100 && Math.abs(v) < 100) f[y * w + x] = Math.round(sample(src, 300 + u, 300 + v));
    }
    return f;
  };
  const read = (at) => bd.fineOf({ frames: Array.from({ length: 135 }, (_, k) => at(k / 30)), w, h, fps: 30, first: 0, src: [w, h], seconds: 4.5 });
  const breath = read((t) => patch(1 + 0.01 * Math.sin((2 * Math.PI * t) / 2), 0, 0)).parts[0];
  assert.ok(Math.abs(breath.scale.amp - 1) < 0.15 && Math.abs(breath.scale.period - 2) < 0.15, `breathes ±1% every 2 s: ${JSON.stringify(breath.scale)}`);
  assert.ok(breath.roll.amp < 0.1 && Math.abs(breath.x.drift) < 0.5, "and nothing else");
  const sway = read((t) => patch(1, (Math.PI / 180) * Math.sin((2 * Math.PI * t) / 3), 3 * t)).parts[0];
  assert.ok(Math.abs(sway.roll.amp - 1) < 0.15 && Math.abs(sway.roll.period - 3) < 0.3, `sways ±1 deg every 3 s: ${JSON.stringify(sway.roll)}`);
  assert.ok(Math.abs(sway.x.drift - 3) < 0.5, `creeps 3 px/s: ${JSON.stringify(sway.x)}`);
  const still = read(() => patch(1, 0, 0));
  assert.ok(still.still && !still.parts.length, "a true hold reads still");
  const slide = read((t) => patch(1, 0, 20 * t));
  assert.ok(slide.big && !slide.parts.length, "a slide of 90 px is a move, left to the move list");
});
