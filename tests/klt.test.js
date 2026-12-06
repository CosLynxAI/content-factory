// Motion off a clip's own frames (lib/util/klt.js): a flat surface tracked through synthetic frames whose true
// corners are known, the last good pose held over a frame with nothing to track, and a dense flow's shift.
require("./_env");
const test = require("node:test");
const assert = require("node:assert/strict");
const klt = require("../lib/util/klt");

const W = 320, H = 240;
/** A seeded texture, smoothed: blobs of light and dark, as a printed or lit surface is. */
function texture(seed, w = 400, h = 300) {
  let s = seed;
  const r = () => ((s = (s * 1664525 + 1013904223) >>> 0) / 4294967296);
  const d = new Float32Array(w * h).map(() => r());
  for (let pass = 0; pass < 2; pass++) for (let y = 1; y < h - 1; y++) for (let x = 1; x < w - 1; x++) {
    const i = y * w + x;
    d[i] = (d[i] * 4 + d[i - 1] + d[i + 1] + d[i - w] + d[i + w]) / 8;
  }
  return { w, h, d };
}
const sample = (t, x, y) => { const xi = Math.max(0, Math.min(t.w - 2, Math.floor(x))), yi = Math.max(0, Math.min(t.h - 2, Math.floor(y))), fx = x - xi, fy = y - yi; return (t.d[yi * t.w + xi] * (1 - fx) + t.d[yi * t.w + xi + 1] * fx) * (1 - fy) + (t.d[(yi + 1) * t.w + xi] * (1 - fx) + t.d[(yi + 1) * t.w + xi + 1] * fx) * fy; };

/** A frame: a flat grey ground with the textured card (its own 200x140) carried onto the screen by homography `Hs` (card px to screen). */
function frame(card, Hs) {
  const inv = invert(Hs), d = new Float32Array(W * H).fill(0.5);
  for (let y = 0; y < H; y++) for (let x = 0; x < W; x++) {
    const [u, v] = klt.apply(inv, [x, y]);
    if (u >= 0 && v >= 0 && u < 200 && v < 140) d[y * W + x] = sample(card, u, v);
  }
  return { w: W, h: H, d };
}
function invert(m) {
  const [a, b, c, d, e, f, g, h, i] = m, A = e * i - f * h, B = -(d * i - f * g), C = d * h - e * g, det = a * A + b * B + c * C;
  return [A, -(b * i - c * h), b * f - c * e, B, a * i - c * g, -(a * f - c * d), C, -(a * h - b * g), a * e - b * d].map((v) => v / det);
}
const CARD = [[0, 0], [200, 0], [200, 140], [0, 140]];
/** The card at frame k: drifting right and down, turning a little and tipping back in perspective. */
function poseOf(k) {
  const tx = 50 + 3 * k, ty = 40 + 1.5 * k, ang = 0.01 * k, p = 0.00012 * k;
  const c = Math.cos(ang), s = Math.sin(ang);
  return [c, -s, tx, s, c, ty, p, 0, 1];
}

test("planeTrack: a textured card's corners followed through perspective within a pixel and a half", () => {
  const card = texture(11);
  const frames = Array.from({ length: 12 }, (_, k) => frame(card, poseOf(k)));
  const truth = (k) => CARD.map((p) => klt.apply(poseOf(k), p));
  const out = klt.planeTrack(frames, truth(0), 0);
  for (let k = 0; k < frames.length; k++) {
    assert.equal(out[k].held, false, `frame ${k} held`);
    const err = Math.max(...out[k].quad.map((q, i) => Math.hypot(q[0] - truth(k)[i][0], q[1] - truth(k)[i][1])));
    assert.ok(err < 1.5, `frame ${k}: corner off by ${err.toFixed(2)} px`);
  }
});

test("planeTrack: from a middle frame, both ways", () => {
  const card = texture(5);
  const frames = Array.from({ length: 9 }, (_, k) => frame(card, poseOf(k)));
  const truth = (k) => CARD.map((p) => klt.apply(poseOf(k), p));
  const out = klt.planeTrack(frames, truth(4), 4);
  for (const k of [0, 8]) assert.ok(Math.max(...out[k].quad.map((q, i) => Math.hypot(q[0] - truth(k)[i][0], q[1] - truth(k)[i][1]))) < 2, `frame ${k}`);
});

test("planeTrack: a frame with nothing to track holds the last good pose, and the next frame finds the card again", () => {
  const card = texture(23);
  const frames = Array.from({ length: 6 }, (_, k) => frame(card, poseOf(k)));
  frames[3] = { w: W, h: H, d: new Float32Array(W * H).fill(0.5) }; // (a flash frame: blank)
  const truth = (k) => CARD.map((p) => klt.apply(poseOf(k), p));
  const out = klt.planeTrack(frames, truth(0), 0);
  assert.equal(out[3].held, true);
  assert.deepEqual(out[3].quad, out[2].quad);
  assert.equal(out[4].held, false);
  assert.ok(Math.max(...out[4].quad.map((q, i) => Math.hypot(q[0] - truth(4)[i][0], q[1] - truth(4)[i][1]))) < 1.5);
});

test("ransac: the homography survives a third of the pairs being wrong", () => {
  const Hs = poseOf(5), a = [], b = [];
  for (let i = 0; i < 60; i++) { const p = [(i * 37) % 200, (i * 53) % 140]; a.push(p); b.push(i % 3 === 0 ? [p[0] + 40, p[1] - 25] : klt.apply(Hs, p)); }
  const r = klt.ransac(a, b);
  assert.ok(r && r.inliers.length >= 40);
  const q = klt.apply(r.H, [100, 70]), t = klt.apply(Hs, [100, 70]);
  assert.ok(Math.hypot(q[0] - t[0], q[1] - t[1]) < 0.01);
});

test("denseFlow: a shifted texture reads as its shift", () => {
  const t = texture(3);
  const A = { w: W, h: H, d: new Float32Array(W * H) }, B = { w: W, h: H, d: new Float32Array(W * H) };
  for (let y = 0; y < H; y++) for (let x = 0; x < W; x++) { A.d[y * W + x] = sample(t, x + 20, y + 20); B.d[y * W + x] = sample(t, x + 20 - 4, y + 20 + 2); }
  const f = klt.denseFlow(klt.pyramid(B), klt.pyramid(A), 8);
  const [fx, fy] = klt.flowAt(f, 160, 120);
  assert.ok(Math.abs(fx + 4) < 0.3 && Math.abs(fy - 2) < 0.3, `flow ${fx.toFixed(2)}, ${fy.toFixed(2)}`);
});

test("trackBox: a point on the moving card followed within a pixel, its drift measured; a blank frame holds it", () => {
  const card = texture(31);
  const frames = Array.from({ length: 14 }, (_, k) => frame(card, poseOf(k)));
  frames[9] = { w: W, h: H, d: new Float32Array(W * H).fill(0.5) };
  // (a 40 px box round the card's own point (120, 60), at frame 4: followed both ways)
  const truth = (k) => klt.apply(poseOf(k), [120, 60]), [x, y] = truth(4);
  const out = klt.trackBox(frames, [x - 20, y - 20, 40, 40], 4);
  for (const k of [0, 2, 6, 8]) {
    const e = Math.hypot(out.frames[k].p[0] - truth(k)[0], out.frames[k].p[1] - truth(k)[1]);
    assert.equal(out.frames[k].held, false, `frame ${k} held`);
    assert.ok(e < 1, `frame ${k}: off by ${e.toFixed(2)} px`);
  }
  assert.equal(out.frames[9].held, true, "the blank frame holds");
  assert.ok(out.drift.fb !== null && out.drift.fb < 0.5, `forward-backward error a step ${out.drift.fb}`);
  assert.ok(out.drift.loop < 3, `out to the end and back: ${out.drift.loop} px`);
});

test("trackBox: a card turning and coming nearer: the point's turn and scale read back (a sticker riding it turns and grows with it)", () => {
  const card = texture(17);
  // (3 degrees and 4% nearer a frame, about the card's own point (100, 70))
  const pose = (k) => { const a = 0.052 * k, s = 1 + 0.04 * k, c = Math.cos(a) * s, n = Math.sin(a) * s; return [c, -n, 160 - (c * 100 - n * 70), n, c, 120 - (n * 100 + c * 70), 0, 0, 1]; };
  const frames = Array.from({ length: 10 }, (_, k) => frame(card, pose(k)));
  const out = klt.trackBox(frames, [140, 100, 40, 40], 0);
  for (const k of [3, 6, 9]) {
    const f = out.frames[k];
    assert.equal(f.held, false, `frame ${k} held`);
    assert.ok(Math.abs(f.turn - 0.052 * k) < 0.02, `frame ${k}: turned ${f.turn.toFixed(3)} rad, truly ${(0.052 * k).toFixed(3)}`);
    assert.ok(Math.abs(f.box[2] / 40 - (1 + 0.04 * k)) < 0.06, `frame ${k}: scaled ${(f.box[2] / 40).toFixed(3)}, truly ${(1 + 0.04 * k).toFixed(3)}`);
    assert.ok(Math.hypot(f.p[0] - 160, f.p[1] - 120) < 1.5, `frame ${k}: the point off by ${Math.hypot(f.p[0] - 160, f.p[1] - 120).toFixed(2)} px`);
  }
});

test("flowField: a grid on the clip's frame carried by its own motion both ways: a point on the moving card goes with the card", () => {
  const card = texture(23);
  const frames = Array.from({ length: 9 }, (_, k) => frame(card, poseOf(k)));
  const f = klt.flowField(frames, 4, 20);
  const id = (x, y) => (y / 20) * f.gw + x / 20, at = (k, i) => [f.frames[k][2 * i], f.frames[k][2 * i + 1]];
  // (160, 120) lies on the card at frame 4: its place there, back in the card's own px, carried to frames 0 and 8
  const inv = invert(poseOf(4)), own = klt.apply(inv, [160, 120]);
  for (const k of [0, 8]) {
    const [tx, ty] = klt.apply(poseOf(k), own), [dx, dy] = at(k, id(160, 120));
    assert.ok(Math.hypot(160 + dx - tx, 120 + dy - ty) < 1.5, `frame ${k}: off by ${Math.hypot(160 + dx - tx, 120 + dy - ty).toFixed(2)} px`);
  }
  assert.deepEqual(Array.from(at(4, id(160, 120))), [0, 0], "the start frame is the grid itself");
  assert.equal(f.frames.length, 9);
});

test("nodalSolve: a turning, zooming camera's pan, tilt, roll and focal length read back from its frames", () => {
  // a far textured wall seen by a camera turning about its own centre: frame k = K_k R_k K_0^-1 applied to the start view
  const wall = texture(41, 900, 700), f0 = 260;
  const rot = (k) => { const a = 0.006 * k, b = -0.004 * k, c = 0.002 * k; const [ca, sa, cb, sb, cc, sc] = [Math.cos(a), Math.sin(a), Math.cos(b), Math.sin(b), Math.cos(c), Math.sin(c)];
    // (x right, y down, z ahead: a turn about y (pan), about x (tilt), about z (roll))
    const Ry = [ca, 0, sa, 0, 1, 0, -sa, 0, ca], Rx = [1, 0, 0, 0, cb, -sb, 0, sb, cb], Rz = [cc, -sc, 0, sc, cc, 0, 0, 0, 1];
    const m = (P, Q) => Array.from({ length: 9 }, (_, i) => P[(i / 3 | 0) * 3] * Q[i % 3] + P[(i / 3 | 0) * 3 + 1] * Q[3 + (i % 3)] + P[(i / 3 | 0) * 3 + 2] * Q[6 + (i % 3)]);
    return m(Ry, m(Rx, Rz)); };
  const fOf = (k) => f0 * (1 + 0.01 * Math.max(0, k - 6));
  const frames = Array.from({ length: 12 }, (_, k) => {
    // pixel (centred) in frame k back to the wall: x0 = K0 R^T K_k^-1 x
    const R = rot(k), fk = fOf(k), d = new Float32Array(W * H);
    for (let y = 0; y < H; y++) for (let x = 0; x < W; x++) {
      const u = (x - W / 2) / fk, v = (y - H / 2) / fk;
      const X = R[0] * u + R[3] * v + R[6], Y = R[1] * u + R[4] * v + R[7], Z = R[2] * u + R[5] * v + R[8];
      d[y * W + x] = sample(wall, 450 + (f0 * X) / Z, 350 + (f0 * Y) / Z);
    }
    return { w: W, h: H, d };
  });
  const s = klt.nodalSolve(frames, 0);
  assert.equal(s.fovDefault, false, "the pan's perspective tells the focal length");
  assert.ok(Math.abs(s.f / f0 - 1) < 0.12, `focal ${s.f} px against ${f0}`);
  const last = s.frames[11];
  // (frame k's rays are R^T of the start's: the camera's forward is R's third row, turned left by 0.006 x k, three's +ry)
  const deg = (r) => (r * 180) / Math.PI;
  assert.ok(Math.abs(deg(last.ry) - deg(0.066)) < 0.6, `pan ${deg(last.ry).toFixed(2)} deg`);
  assert.ok(Math.abs(Math.abs(deg(last.rx)) - deg(0.044)) < 0.6, `tilt ${deg(last.rx).toFixed(2)} deg`);
  assert.ok(Math.abs(Math.abs(deg(last.rz)) - deg(0.022)) < 0.6, `roll ${deg(last.rz).toFixed(2)} deg`);
  assert.ok(Math.abs(last.f / s.f - fOf(11) / f0) < 0.02, `zoom ${(last.f / s.f).toFixed(3)} against ${(fOf(11) / f0).toFixed(3)}`);
  assert.ok(s.rms < 0.6, `reprojection ${s.rms} px`);
});
