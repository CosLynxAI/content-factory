require("./_env"); // isolated even when run on its own
const test = require("node:test");
const assert = require("node:assert/strict");
const fs = require("node:fs");
const path = require("node:path");
const { spawnSync } = require("node:child_process");
const { tmp, hasFfmpeg } = require("./_fixtures");
const mix = require("../lib/mix");
const { frameOf } = require("../lib/frame");

const F = frameOf();
const ff = (cwd, ...args) => { const r = spawnSync("ffmpeg", ["-hide_banner", "-loglevel", "error", "-y", ...args], { cwd, encoding: "utf8" }); assert.equal(r.status, 0, r.stderr); };
const TAGS = "format=yuv444p,scale=out_color_matrix=bt709:out_range=tv,setparams=range=tv:colorspace=bt709:color_primaries=bt709:color_trc=bt709";

test("the picture graph: the engine's film held on its last frame, tagged BT.709 limited at the end, the keywords in between", () => {
  const plain = mix.pictureGraph({});
  assert.deepEqual(plain.inputs, []);
  assert.match(plain.graph, /^\[0:v\]scale=/);
  assert.doesNotMatch(plain.graph, /tpad/);
  assert.match(plain.graph, /setparams=range=tv:colorspace=bt709:color_primaries=bt709:color_trc=bt709\[v\d+\]$/, "the chain ends tagged: the -color_* output flags do not reach the stream");
  const held = mix.pictureGraph({ hold: 1.5, keywords: "split=2[a][b];[a][b]overlay=0:0" });
  assert.match(held.graph, /^\[0:v\]tpad=stop_mode=clone:stop_duration=1\.500,scale=/, "the hold is at the head of the chain, no extra encode");
  assert.ok(held.graph.indexOf("overlay=0:0") < held.graph.indexOf("scale=out_color_matrix"), "keywords, then the tags");
});

test("the picture graph: caption layers laid over the film, and the subject's own film pixels over the words behind it", { skip: !hasFfmpeg, timeout: 120000 }, () => {
  const dir = tmp("picturegraph-");
  const [w, h] = [F.w, F.h];
  // the film: a flat blue-grey ground, as the engine writes it (4:4:4, tagged)
  ff(dir, "-f", "lavfi", "-i", `color=c=0x2A5A9A:s=${w}x${h}:r=30:d=1`, "-vf", TAGS, "-c:v", "libx264", "-crf", "10", "-pix_fmt", "yuv444p", "-profile:v", "high444", "film.mp4");
  // the "under" layer: opaque red over the whole frame (a word set behind the subject), ProRes 4444 at 120 fps as HyperFrames writes it
  fs.mkdirSync(path.join(dir, "layers"), { recursive: true });
  const prores = ["-c:v", "prores_ks", "-profile:v", "4444", "-pix_fmt", "yuva444p10le"];
  ff(dir, "-f", "lavfi", "-i", `color=c=red@1.0:s=${w}x${h}:r=120:d=1,format=rgba`, ...prores, "layers/under.mov");
  // the front layer: a white block in the top-left quarter, half transparent
  ff(dir, "-f", "lavfi", "-i", `color=c=white@0.5:s=${w / 2}x${h / 2}:r=120:d=1,format=rgba,pad=${w}:${h}:0:0:color=black@0.0`, ...prores, "layers/front.mov");
  // the subject's matte: opaque in the bottom half, clear above
  ff(dir, "-f", "lavfi", "-i", `color=c=white@1.0:s=${w}x${h / 2}:r=30:d=1,format=yuva420p,pad=${w}:${h}:0:${h / 2}:color=black@0.0,format=yuva420p`, "-c:v", "libvpx-vp9", "-pix_fmt", "yuva420p", "-auto-alt-ref", "0", "person.webm");
  const set = { dir: path.join(dir, "layers"), layers: ["front", "under"], persons: [{ file: path.join(dir, "person.webm"), from: 0, to: 1 }], fps: 120, shutter: 2 };
  const g = mix.pictureGraph({ set });
  ff(dir, "-i", "film.mp4", ...g.inputs, "-filter_complex", g.graph, "-map", `[${g.out}]`, "-c:v", "libx264", "-crf", "10", "-pix_fmt", "yuv444p", "-frames:v", "20", "out.mp4");
  const px = (x, y) => [...spawnSync("ffmpeg", ["-v", "error", "-ss", "0.3", "-i", path.join(dir, "out.mp4"), "-frames:v", "1", "-vf", `scale=in_color_matrix=bt709:in_range=tv:out_range=full,crop=2:2:${x}:${y},format=rgb24`, "-f", "rawvideo", "-"]).stdout.subarray(0, 3)];
  const near = (a, b, d = 4) => a.every((v, i) => Math.abs(v - b[i]) <= d);
  assert.ok(near(px(w - 20, 40), [255, 0, 0]), "the words behind the subject cover the film where the subject is not");
  assert.ok(near(px(w - 20, h - 40), [0x2A, 0x5A, 0x9A]), "and the subject's own pixels from the film are over them where it is");
  assert.ok(near(px(20, 20), [255, 128, 128], 6), "the front layer is over all of it, half transparent: white at 50% over red");
  fs.rmSync(dir, { recursive: true, force: true });
});
