require("./_env"); // isolated even when run on its own
// The banding read (lib/smooth.js): a plain undithered gradient over the frame is banded, the same gradient with
// noise on it is not, and a flat ground is no ramp at all.
const test = require("node:test");
const assert = require("node:assert/strict");
const path = require("node:path");
const { spawnSync } = require("node:child_process");
const { bandingOf, bandingNotes, frameRead } = require("../lib/smooth");
const { tmp, hasFfmpeg } = require("./_fixtures");

const skip = !hasFfmpeg && "needs ffmpeg";
/** A 2 s clip of 540 x 960: `src` is a geq expression of the level, `noise` ffmpeg noise filter args or "". */
function clip(name, lum, noise = "", size = "540x960", crf = "1") {
  const out = path.join(tmp(name), "g.mp4");
  const vf = `format=gray,geq=lum='${lum}'${noise ? `,${noise}` : ""},format=yuv420p`;
  const r = spawnSync("ffmpeg", ["-y", "-loglevel", "error", "-f", "lavfi", "-i", `color=c=black:s=${size}:r=5:d=2`, "-vf", vf, "-c:v", "libx264", "-crf", crf, out], { windowsHide: true });
  assert.equal(r.status, 0, String(r.stderr));
  return out;
}

test("smooth: an undithered gradient over the frame is banded, with its seconds and box", { skip, timeout: 120000 }, () => {
  const hits = bandingOf(clip("band-plain", "24+30*X/W"));
  assert.equal(hits.length, 1, JSON.stringify(hits));
  assert.ok(hits[0].share > 0.5 && hits[0].from === 0 && hits[0].to === 2, JSON.stringify(hits));
  assert.match(bandingNotes(hits)[0], /^0-2 s: \d+(\.\d)?% of the frame is a gradient the encoder turned into contour steps/);
});

test("smooth: a radial undithered fall-off over a whole 1080 x 1920 frame, as delivered (crf 18), is banded; with grain it is not", { skip, timeout: 240000 }, () => {
  const lum = "10+28*hypot(X-W/2,Y-H/3)/H";
  const hits = bandingOf(clip("band-radial", lum, "", "1080x1920", "18"));
  assert.equal(hits.length, 1, JSON.stringify(hits));
  assert.ok(hits[0].share > 0.3, JSON.stringify(hits));
  assert.deepEqual(bandingOf(clip("band-radial-grain", lum, "noise=alls=10:allf=t+u", "1080x1920", "18")), []);
});

test("smooth: the same gradient dithered, and a flat ground, are not banded", { skip, timeout: 120000 }, () => {
  assert.deepEqual(bandingOf(clip("band-noise", "24+30*X/W", "noise=alls=14:allf=t+u")), []);
  assert.deepEqual(bandingOf(clip("band-flat", "80")), []);
});

test("smooth: a window is read along its ramp only", () => {
  const w = 128, h = 64, g = new Uint8Array(w * h);
  for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) g[y * w + x] = 20 + Math.floor((x * 8) / w);
  const r = frameRead(g, w, h);
  assert.ok(r.share > 0 && r.box, "the ramp's windows are banded");
});
