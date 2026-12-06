/**
 * The lift gate on a clip: a folder of frames directly in the workspace's public/media/ (as the ffmpeg gate cuts a
 * clip, a HyperFrames beat renders, or the engine's own render is cut into frames: any moving picture), given to
 * lib/util/liftguard.js in place of a photo:
 *   node <factory>/lib/util/liftguard.js public/media/<clip>/ [--box x,y,w,h | --point x,y | --part x,y,w,h] [--at <s>] [--as <name>]
 *   node <factory>/lib/util/liftguard.js public/media/<clip>/ --track "x,y x,y x,y x,y" [--at <s>] [--as <name>]
 *   node <factory>/lib/util/liftguard.js public/media/<clip>/ --follow x,y,w,h [--at <s>] [--as <name>]
 *   node <factory>/lib/util/liftguard.js public/media/<clip>/ --camera [--at <s>] [--as <name>]
 *   node <factory>/lib/util/liftguard.js public/media/<clip>/ --flow [--at <s>] [--as <name>]
 * What it keeps is any subject: the main one, found by BiRefNet-lite (a person, a product, an animal, a car, a
 * machine), or the one inside --box, or the thing under --point or the component in --part (Segment Anything), read on
 * the frame at --at seconds and followed from there both ways. Beside the clip (<base> is <clip>, or <clip>.<name>):
 *   <base>.matte/       one PNG per frame, named as the clip's frames: its alpha the matte, its colour the subject's own
 *                       at its soft edge (the old ground's spill taken out); drawMedia's `clip: { matte }` through the
 *                       engine's Matte (media.ts), the picture drawn with its own View and its edge in that colour
 *   <base>.matte.json   per frame the subject's box, centre, share, outline (source px) and the frame edges it runs
 *                       off (touches: a rim or a ring is not drawn along them), the keyframes, how and
 *                       what it cost; `key` (the frames' bytes and the prompt) makes a second ask for the same cut free
 *   <base>.plate.png    the clip's background with the subject gone (each pixel from the frames where the subject is
 *                       not on it, the rest filled), at the frames' size
 * and out/lift/<base>.jpg to look at: eight frames' cut over magenta. With --track, <base>.track.json instead: a flat
 * surface's four corners (a screen, a sign, a page, a wall, a box's side) in every frame, source px, from the corners
 * given on the frame at --at, with the frames where no confident pose was found `held` on the last good one; and
 * out/lift/<base>.track.jpg, eight frames with the surface outlined. With --follow, <base>.follow.json: a point (the box's
 * centre) followed in every frame by the features inside the box (klt.js trackBox: a label riding a UI element as the
 * recording scrolls, a tag on a product as a hand turns it), with its scale and turn from that frame (a similarity: a
 * sticker turns and grows with the thing it rides), `held` frames and its drift (forward-backward error a
 * step, and how far it comes back after the clip's far end and back), and out/lift/<base>.follow.jpg. With --camera,
 * <base>.camera.json: the camera's turn and zoom per frame from the frame at --at (klt.js nodalSolve: a tripod or
 * handheld pan), its focal length, and the ground under it from the depth of that frame (the horizon and the camera's
 * pitch to the ground), so 3D type and objects stand in the footage; out/lift/<base>.camera.jpg shows a grid laid on
 * that ground through the solved camera. With --flow, <base>.flow.json: the picture's own motion, a grid on the frame
 * at --at carried through every frame by the frames' dense flow (klt.js flowField: a subject walking, the ground under
 * a pan, each part its own way), which the engine's drawLook rides (the tracker's boxes, the datamosh's runs) through
 * loadFlow and flowMove; out/lift/<base>.flow.jpg shows the grid bent by it on eight frames.
 *
 * The model is too slow to run on every frame (BiRefNet-lite about 10-30 s a frame on a laptop's CPU), so it runs on
 * keyframes, every KEY_EVERY to KEY_MAX frames, and the matte is carried between them by the frames' own motion
 * (klt.js denseFlow) from the keyframe either side, blended, snapped to the frame's edges by a guided filter and
 * smoothed over time where the picture does not move (no flicker, no boiling edge). It is held to BUDGET_S: a clip
 * too long for it is matted from --at for as long as the budget allows (the frames past it hold the last matte) and
 * says so; one that would get under a second falls back to a still cut-out of the frame at --at, and says so.
 */
const fs = require("fs");
const path = require("path");
const crypto = require("crypto");
const lift = require("./liftguard");
const klt = require("./klt");

// (bumped when a change makes an earlier cut wrong: the cache key carries it)
const VERSION = 3;
const FRAME = /\.(jpe?g|png|webp)$/i;
/** The matte's long side (px): the engine samples it at the picture's own uv, so it rides any View at any size. */
const SIDE = 960;
/** The flow's long side and the tracker's (px). */
const FLOW_SIDE = 480;
const TRACK_SIDE = 640;
/** Frames between keyframes: KEY_EVERY at best, KEY_MAX (half a second at 30 fps) at the most the budget allows. */
const KEY_EVERY = 5;
const KEY_MAX = 15;
/** A clip's matte, keyframes and carrying both, at most (s): a few minutes of the agent's box per cut-out clip. */
const BUDGET_S = 180;
/** Frames matted or tracked per second of clip at most: a 120 fps beat gets every 4th frame, the rest take the nearest. */
const RATE = 30;
/** The guided filter's radius (matte px) and its edge threshold. */
const GUIDE_R = 3;
const GUIDE_EPS = 2e-3;

const { fail } = lift;
const r1 = (v) => Math.round(v * 10) / 10;

/** The clip's frames, in order, and its rate (its fps.txt, else 30). */
function frameList(dir) {
  const files = fs.readdirSync(dir).filter((f) => FRAME.test(f)).sort();
  let fps = 30;
  try { const v = Number(fs.readFileSync(path.join(dir, "fps.txt"), "utf8")); if (v > 0) fps = v; } catch { /* 30 */ }
  return { files, fps };
}

/** The cache key: what was asked and every frame's bytes (a render cut again unchanged is the same clip). */
function keyOf(ask, dir, files, models = [], fps = null) {
  const h = crypto.createHash("sha1").update(JSON.stringify({ VERSION, box: ask.box, point: ask.point, part: ask.part, at: ask.at, track: ask.track, follow: ask.follow, camera: ask.camera, flow: ask.flow, fps }));
  for (const f of files) h.update(f).update(fs.readFileSync(path.join(dir, f)));
  // (the weights are part of the cut: an updated model re-cuts, never serves the old matte)
  for (const m of models) { try { const s = fs.statSync(m); h.update(`${path.resolve(m)}|${s.size}|${s.mtimeMs}`); } catch { /* a model that is gone fails later */ } }
  return h.digest("hex");
}

/** Box mean over a (2r+1) square, edge-clamped (an integral image: the same cost at any r). */
function boxMean(a, w, h, r) {
  const S = new Float64Array((w + 1) * (h + 1));
  for (let y = 0; y < h; y++) { let row = 0; for (let x = 0; x < w; x++) { row += a[y * w + x]; S[(y + 1) * (w + 1) + x + 1] = S[y * (w + 1) + x + 1] + row; } }
  const out = new Float32Array(w * h);
  for (let y = 0; y < h; y++) {
    const y0 = Math.max(0, y - r), y1 = Math.min(h, y + r + 1);
    for (let x = 0; x < w; x++) {
      const x0 = Math.max(0, x - r), x1 = Math.min(w, x + r + 1);
      out[y * w + x] = (S[y1 * (w + 1) + x1] - S[y0 * (w + 1) + x1] - S[y1 * (w + 1) + x0] + S[y0 * (w + 1) + x0]) / ((y1 - y0) * (x1 - x0));
    }
  }
  return out;
}

/** He's guided filter: matte `p` (0..1) snapped to the edges of grey `I` (0..1). */
function guided(I, p, w, h, r = GUIDE_R, eps = GUIDE_EPS) {
  const n = w * h, II = new Float32Array(n), Ip = new Float32Array(n);
  for (let i = 0; i < n; i++) { II[i] = I[i] * I[i]; Ip[i] = I[i] * p[i]; }
  const mI = boxMean(I, w, h, r), mp = boxMean(p, w, h, r), mII = boxMean(II, w, h, r), mIp = boxMean(Ip, w, h, r);
  const a = new Float32Array(n), b = new Float32Array(n);
  for (let i = 0; i < n; i++) { const v = mII[i] - mI[i] * mI[i]; a[i] = (mIp[i] - mI[i] * mp[i]) / (v + eps); b[i] = mp[i] - a[i] * mI[i]; }
  const ma = boxMean(a, w, h, r), mb = boxMean(b, w, h, r), out = new Float32Array(n);
  for (let i = 0; i < n; i++) out[i] = Math.min(1, Math.max(0, ma[i] * I[i] + mb[i]));
  return out;
}

/**
 * The subject's own colour (RGB bytes) where its matte `m` (Uint8) is soft: an edge pixel is part subject, part the
 * old ground (a blue studio's spill on a sleeve, a green screen's on hair), and drawn as it is it carries that ground
 * onto any new one. Blur-fusion foreground estimation (Forte & Pitie 2021, "Approximate Fast Foreground Colour
 * Estimation"): the subject's and the ground's local colours from matte-weighted box means, the pixel solved as
 * F a + B (1 - a) for F, twice (wide, then fine). Box means clamp at the frame's edge, so a subject the frame cuts
 * gets its colour from inside the frame.
 */
function foreground(rgb, m, w, h) {
  const n = w * h, a = Float32Array.from(m, (v) => v / 255), na = Float32Array.from(a, (v) => 1 - v);
  const I = [0, 1, 2].map((c) => Float32Array.from({ length: n }, (_, p) => rgb[p * 3 + c] / 255));
  let F = I, B = I;
  const R = Math.max(4, Math.round(Math.max(w, h) / 44));
  for (const r of [R, Math.max(2, Math.round(R / 15))]) {
    const ba = boxMean(a, w, h, r), bna = boxMean(na, w, h, r), nF = [], nB = [];
    for (let c = 0; c < 3; c++) {
      const fa = new Float32Array(n), bb = new Float32Array(n);
      for (let p = 0; p < n; p++) { fa[p] = F[c][p] * a[p]; bb[p] = B[c][p] * na[p]; }
      const bF = boxMean(fa, w, h, r), bB = boxMean(bb, w, h, r), f = new Float32Array(n);
      for (let p = 0; p < n; p++) {
        bF[p] /= ba[p] + 1e-5; bB[p] /= bna[p] + 1e-5;
        f[p] = Math.min(1, Math.max(0, bF[p] + a[p] * (I[c][p] - a[p] * bF[p] - (1 - a[p]) * bB[p])));
      }
      nF.push(f); nB.push(bB);
    }
    F = nF; B = nB;
  }
  const out = new Uint8Array(n * 3);
  for (let p = 0; p < n; p++) for (let c = 0; c < 3; c++) out[p * 3 + c] = Math.round(F[c][p] * 255);
  return out;
}

/**
 * A matte frame as the engine reads it (RGBA bytes): alpha the matte; colour the subject's own (foreground()) in a
 * band round its soft edge (EDGE_BAND px into it), black elsewhere, so the file stays small.
 */
const EDGE_BAND = 3;
function matteRGBA(rgb, m, w, h) {
  const soft = Uint8Array.from(m, (v) => (v > 0 && v < 255 ? 255 : 0)), band = lift.morph(soft, w, h, EDGE_BAND, true);
  const f = foreground(rgb, m, w, h), out = new Uint8Array(w * h * 4);
  for (let p = 0; p < w * h; p++) {
    if (band[p] && m[p]) for (let c = 0; c < 3; c++) out[p * 4 + c] = f[p * 3 + c];
    out[p * 4 + 3] = m[p];
  }
  return out;
}

/**
 * Mattes (Uint8, one per frame) smoothed over time where the picture holds still: a forward and a backward running
 * mean averaged (no lag either way), each pixel taking the new frame's matte in full where its grey moved (by
 * MOVE grey levels or more) and only BASE of it where it did not, so a still edge stops boiling and a moving hand is
 * not smeared. `greys` are the frames' grey (Uint8) at the mattes' size.
 */
const BASE = 0.35, MOVE = 18;
function smoothMattes(mattes, greys) {
  const n = mattes.length, len = mattes[0].length;
  if (n < 3) return mattes.map((m) => Uint8Array.from(m));
  const run = (order) => {
    const out = new Array(n);
    let prev = Float32Array.from(mattes[order[0]]);
    out[order[0]] = prev;
    for (let k = 1; k < n; k++) {
      const i = order[k], j = order[k - 1], m = mattes[i], g = greys[i], gp = greys[j], cur = new Float32Array(len);
      for (let p = 0; p < len; p++) {
        const a = Math.min(1, BASE + ((1 - BASE) * Math.abs(g[p] - gp[p])) / MOVE);
        cur[p] = a * m[p] + (1 - a) * prev[p];
      }
      out[i] = prev = cur;
    }
    return out;
  };
  const idx = [...Array(n).keys()], f = run(idx), b = run([...idx].reverse());
  return f.map((v, i) => Uint8Array.from(v, (x, p) => Math.round((x + b[i][p]) / 2)));
}

/**
 * Pictures (Uint8, w x h: a matte and the grey it was cut on) carried by a flow (target px -> source px, at flow res `s`
 * times smaller): each pixel read where it came from.
 */
function warp(maps, w, h, flow, s) {
  const outs = maps.map(() => new Uint8Array(w * h));
  for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) {
    const [fx, fy] = klt.flowAt(flow, x / s, y / s);
    const sx = Math.min(w - 1.001, Math.max(0, x + fx * s)), sy = Math.min(h - 1.001, Math.max(0, y + fy * s));
    const x0 = sx | 0, y0 = sy | 0, ax = sx - x0, ay = sy - y0, i = y0 * w + x0;
    maps.forEach((m, k) => { outs[k][y * w + x] = Math.round((m[i] * (1 - ax) + m[i + 1] * ax) * (1 - ay) + (m[i + w] * (1 - ax) + m[i + w + 1] * ax) * ay); });
  }
  return outs;
}

/**
 * The two mattes carried to a frame from the keyframes either side, blended: by nearness (`u`: 0 at the earlier key),
 * and where the picture each carried along disagrees with the frame's own (a hand that moved faster than the flow
 * read, a part that came out from behind), the one that still matches wins.
 */
function blend(f, g, grey, u, w, h) {
  const ef = new Float32Array(w * h), eg = new Float32Array(w * h);
  for (let p = 0; p < w * h; p++) { ef[p] = Math.abs(f.grey[p] - grey[p]); eg[p] = Math.abs(g.grey[p] - grey[p]); }
  const bf = boxMean(ef, w, h, 2), bg = boxMean(eg, w, h, 2), out = new Uint8Array(w * h);
  for (let p = 0; p < w * h; p++) {
    const a = (1 - u) / (4 + bf[p]), b = u / (4 + bg[p]);
    out[p] = Math.round((a * f.matte[p] + b * g.matte[p]) / (a + b));
  }
  return out;
}

/**
 * The outer outline of a matte's largest piece (alpha >= 128), traced at half size, simplified to about a pixel and a
 * half and scaled by `k` to source px: [[x, y]] clockwise, [] for an empty matte.
 */
function outline(m, w, h, k = 1) {
  const W = w >> 1, H = h >> 1, b = new Uint8Array(W * H);
  for (let y = 0; y < H; y++) for (let x = 0; x < W; x++) b[y * W + x] = m[2 * y * w + 2 * x] >= 128 ? 1 : 0;
  const lab = new Int32Array(W * H).fill(-1);
  let best = -1, bestN = 0, start = -1;
  for (let i = 0, L = 0; i < W * H; i++) {
    if (!b[i] || lab[i] >= 0) continue;
    const stack = [i];
    lab[i] = L;
    let n = 0;
    while (stack.length) {
      const p = stack.pop(), x = p % W, y = (p / W) | 0;
      n++;
      for (const q of [x > 0 ? p - 1 : -1, x < W - 1 ? p + 1 : -1, y > 0 ? p - W : -1, y < H - 1 ? p + W : -1]) if (q >= 0 && b[q] && lab[q] < 0) { lab[q] = L; stack.push(q); }
    }
    if (n > bestN) { bestN = n; best = L; start = i; }
    L++;
  }
  if (best < 0) return [];
  // Moore-neighbour tracing, clockwise (y down), from the piece's first pixel in raster order
  const D = [[1, 0], [1, 1], [0, 1], [-1, 1], [-1, 0], [-1, -1], [0, -1], [1, -1]];
  const inP = (x, y) => x >= 0 && y >= 0 && x < W && y < H && lab[y * W + x] === best;
  const sx = start % W, sy = (start / W) | 0, pts = [[sx, sy]];
  let x = sx, y = sy, d = 0, first = -1;
  for (let guard = 0; guard < 8 * (W + H) * 4; guard++) {
    let found = -1;
    for (let i = 0; i < 8; i++) { const nd = (d + 6 + i) % 8; if (inP(x + D[nd][0], y + D[nd][1])) { found = nd; break; } }
    if (found < 0) break; // (a single pixel)
    if (x === sx && y === sy && first >= 0 && found === first) break;
    if (first < 0) first = found;
    x += D[found][0]; y += D[found][1]; d = found;
    pts.push([x, y]);
  }
  // Ramer-Douglas-Peucker, 0.75 half-size px (1.5 matte px)
  const keep = new Uint8Array(pts.length);
  keep[0] = keep[pts.length - 1] = 1;
  const stack = [[0, pts.length - 1]];
  while (stack.length) {
    const [a, c] = stack.pop();
    let far = -1, dmax = 0.75;
    const [ax, ay] = pts[a], [cx, cy] = pts[c], L = Math.hypot(cx - ax, cy - ay);
    for (let i = a + 1; i < c; i++) {
      const [px, py] = pts[i], dd = L ? Math.abs((cx - ax) * (ay - py) - (ax - px) * (cy - ay)) / L : Math.hypot(px - ax, py - ay);
      if (dd > dmax) { dmax = dd; far = i; }
    }
    if (far >= 0) { keep[far] = 1; stack.push([a, far], [far, c]); }
  }
  return pts.filter((_, i) => keep[i]).slice(0, -1).map(([px, py]) => [Math.round((2 * px + 1) * k), Math.round((2 * py + 1) * k)]);
}

/** A folder the gate writes: inside the workspace, never through a link out of it. */
function targetDir(dir, ws) {
  if (fs.existsSync(dir)) {
    const st = fs.lstatSync(dir);
    if (st.isSymbolicLink() || !st.isDirectory() || !lift.inside(lift.realOr(dir) || "", ws)) fail(`${path.basename(dir)} is a link or a file: delete it, then cut the clip again`);
  }
  lift.target(path.join(path.dirname(dir), "x"), ws);
  fs.mkdirSync(dir, { recursive: true });
  return dir;
}

/** The frames at `w` x `h`: RGB bytes, and grey bytes. */
async function readFrames(sharp, dir, files, w, h) {
  return Promise.all(files.map(async (f) => {
    const rgb = new Uint8Array(await sharp(path.join(dir, f)).removeAlpha().resize(w, h, { fit: "fill" }).raw().toBuffer());
    const grey = new Uint8Array(w * h);
    for (let i = 0; i < w * h; i++) grey[i] = Math.round(0.299 * rgb[i * 3] + 0.587 * rgb[i * 3 + 1] + 0.114 * rgb[i * 3 + 2]);
    return { rgb, grey };
  }));
}

/** A sheet of up to 8 frames, 4 a row, each `th` px tall, made of raw RGB buffers at `w` x `h`. */
async function sheet(sharp, tiles, w, h, file, th = 360) {
  const tw = Math.max(1, Math.round((w * th) / h)), cols = Math.min(4, tiles.length), rows = Math.ceil(tiles.length / cols);
  const parts = await Promise.all(tiles.map((t) => sharp(Buffer.from(t), { raw: { width: w, height: h, channels: 3 } }).resize(tw, th, { fit: "fill" }).png().toBuffer()));
  fs.writeFileSync(file, await sharp({ create: { width: tw * cols, height: th * rows, channels: 3, background: "#000" } }).composite(parts.map((input, k) => ({ input, left: (k % cols) * tw, top: Math.floor(k / cols) * th }))).jpeg({ quality: 82 }).toBuffer());
}

/** Eight indices spread over [lo, hi]. */
const spread = (lo, hi, n = 8) => [...new Set(Array.from({ length: n }, (_, i) => Math.round(lo + ((hi - lo) * i) / Math.max(1, n - 1))))];

/** Runs the clip gate on `src` (a folder of frames) as `ask` says; returns {status, out} as the photo gate does. */
async function runClip(ask, src, ws, { library, ort = null, budget = BUDGET_S } = {}) {
  if (ask.polys.length) fail("--poly traces one photo: a clip's subject is found by the model (--box, --point or --part say which)");
  const sharp = require("sharp");
  const { files, fps } = frameList(src);
  if (files.length < 2) fail(`${path.basename(src)}/ holds ${files.length} frame${files.length === 1 ? "" : "s"}: cut the clip into it first (the ffmpeg gate, %04d.jpg)`);
  const meta = await sharp(path.join(src, files[0])).metadata();
  const [W0, H0] = [meta.width, meta.height];
  if (!W0 || !H0 || W0 * H0 > 40e6) fail(`${files[0]} is not a frame sharp can read at a sane size`);
  const media = path.dirname(src), name = path.basename(src) + (ask.as ? `.${ask.as}` : ""), base = path.join(media, name);
  const rel = (f) => path.relative(ws, f).split(path.sep).join("/");
  const have = lift.available(library);
  const mods = [have.subject, have.depth, ...(have.part || [])].filter(Boolean);
  // (the rate maps frames to seconds: a re-declared rate re-cuts, never replays the old timing)
  const key = keyOf(ask, src, files, mods, fps);
  const step = Math.max(1, Math.round(fps / RATE));
  const idx = []; // the frames matted or tracked: every `step`-th, and the last
  for (let j = 0; j < files.length; j += step) idx.push(j);
  if (idx.at(-1) !== files.length - 1) idx.push(files.length - 1);
  const atI = Math.min(idx.length - 1, Math.max(0, Math.round((ask.at * fps) / step)));
  // (each file's matted frame: the one at or before it, or after it when nearer)
  const below = files.map((_, j) => { let i = 0; while (i + 1 < idx.length && idx[i + 1] <= j) i++; return i; });
  const near = (j) => { const i = below[j]; return i + 1 < idx.length && idx[i + 1] - j < j - idx[i] ? i + 1 : i; };
  if (ask.track) return runTrack({ ask, src, ws, sharp, files, fps, W0, H0, base, name, rel, key, idx, atI, below });
  if (ask.follow) return runFollow({ ask, src, ws, sharp, files, fps, W0, H0, base, name, rel, key, idx, atI, below });
  if (ask.camera) return runCamera({ ask, src, ws, sharp, files, fps, W0, H0, base, name, rel, key, idx, atI, below, library });
  if (ask.flow) return runFlow({ src, ws, sharp, files, fps, W0, H0, base, name, rel, key, idx, atI, below, at: ask.at });

  const json = lift.target(`${base}.matte.json`, ws), plateFile = lift.target(`${base}.plate.png`, ws), sheetFile = lift.target(path.join(ws, "out", "lift", `${name}.jpg`), ws);
  const dir = `${base}.matte`;
  // (a cached cut is current only with its plate and its sheet to look at: either gone means cut again)
  const done = (j) => j.key === key && fs.existsSync(dir) && files.every((f) => fs.existsSync(path.join(dir, f.replace(FRAME, ".png")))) && fs.existsSync(plateFile) && fs.existsSync(sheetFile);
  try { if (done(JSON.parse(fs.readFileSync(json, "utf8")))) return { status: 0, out: `liftguard: ${rel(dir)}/ is this clip's cut already (the same frames and the same ask): nothing to do; LOOK at ${rel(sheetFile)}` }; } catch { /* none yet */ }
  // the same frames cut under another name (a render cut again): its matte copied, not made again
  for (const other of fs.readdirSync(media).filter((f) => f.endsWith(".matte.json") && path.join(media, f) !== json)) {
    let j;
    try { j = JSON.parse(fs.readFileSync(path.join(media, other), "utf8")); } catch { continue; }
    const from = path.join(media, other.replace(/\.json$/, ""));
    if (j.key !== key || !fs.existsSync(from)) continue;
    // (a reused cut needs its whole matte sequence and its plate: a picked-over cache is skipped, not copied)
    const want = files.map((f) => f.replace(FRAME, ".png"));
    const plateFrom = path.join(media, other.replace(/\.matte\.json$/, ".plate.png"));
    const sheetFrom = path.join(ws, "out", "lift", `${other.replace(/\.matte\.json$/, ".jpg")}`);
    if (!want.every((f) => fs.existsSync(path.join(from, f))) || !fs.existsSync(plateFrom) || !fs.existsSync(sheetFrom)) continue;
    targetDir(dir, ws);
    for (const f of fs.readdirSync(from)) fs.copyFileSync(path.join(from, f), path.join(dir, f));
    fs.copyFileSync(plateFrom, plateFile);
    fs.writeFileSync(json, `${JSON.stringify({ ...j, source: path.basename(src) }, null, 1)}\n`);
    return { status: 0, out: `liftguard: ${rel(dir)}/ copied from ${other.replace(/\.json$/, "")}/ (the same frames and the same ask: not cut again); LOOK at out/lift/${other.replace(/\.matte\.json$/, ".jpg")}` };
  }

  const mode = ask.point ? "point" : ask.part ? "part" : ask.box ? "box" : "auto";
  const sam = mode === "point" || mode === "part";
  if (!have.runtime || !(sam ? have.part : have.subject)) {
    return { status: 1, out: `liftguard: no ${sam ? "part" : "subject"} model on this machine (${have.runtime ? `${sam ? `${lift.MODELS.partEncoder.rel} and ${lift.MODELS.partDecoder.rel}` : lift.MODELS.subject.rel} not in the library` : "onnxruntime-node does not load here"}): a clip cannot be cut here; freeze a frame (the ffmpeg gate) and trace it by hand with --poly` };
  }
  ort = ort || require("onnxruntime-node");
  const k = Math.min(1, SIDE / Math.max(W0, H0)), w = Math.round(W0 * k), h = Math.round(H0 * k);
  const fk = Math.min(1, FLOW_SIDE / Math.max(w, h)), fw = Math.max(16, Math.round(w * fk)), fh = Math.max(16, Math.round(h * fk));
  const t0 = Date.now();
  const frames = await readFrames(sharp, src, idx.map((j) => files[j]), w, h);
  const pyr = new Map();
  const P = (i) => {
    if (!pyr.has(i)) {
      const g = frames[i].grey, d = new Float32Array(fw * fh);
      // (nearest sampling is enough for a flow read at half size and smoothed)
      for (let y = 0; y < fh; y++) for (let x = 0; x < fw; x++) d[y * fw + x] = g[Math.min(h - 1, Math.round(((y + 0.5) * h) / fh - 0.5)) * w + Math.min(w - 1, Math.round(((x + 0.5) * w) / fw - 0.5))] / 255;
      pyr.set(i, klt.pyramid({ w: fw, h: fh, d }));
      if (pyr.size > 6) pyr.delete(pyr.keys().next().value);
    }
    return pyr.get(i);
  };
  const s = w / fw;
  const keep = new Map(), ms = { key: [], carry: [] };
  const grow = (b, g) => { const m = g * Math.max(b[2], b[3]); return [Math.max(0, b[0] - m), Math.max(0, b[1] - m), Math.min(w, b[0] + b[2] + m) - Math.max(0, b[0] - m), Math.min(h, b[1] + b[3] + m) - Math.max(0, b[1] - m)]; };
  const scaled = (v) => v && v.map((x) => x * k);
  let lastPrompt = null;
  /** The model's matte on matted frame i: prompted by the ask (the first) or by the box the matte carried to it has. */
  const keyMatte = async (i, carried) => {
    const t = Date.now();
    let prompt;
    if (!carried) prompt = { box: scaled(ask.box || ask.part), point: scaled(ask.point) };
    else { const b = lift.measure(carried, w, h).box; prompt = b ? { box: grow(b, mode === "box" ? 0.15 : 0.05) } : lastPrompt; }
    lastPrompt = prompt;
    const raw = mode === "auto" || mode === "box" ? await lift.modelMatte(sharp, ort, have.subject, frames[i].rgb, w, h, mode === "box" ? prompt.box : null, keep)
      : await lift.partMatte(sharp, ort, have.part, frames[i].rgb, w, h, prompt.point ? null : prompt.box, keep, prompt.point || null);
    ms.key.push(Date.now() - t);
    return lift.keepMain(raw, w, h).matte;
  };
  /** The matte of matted frame `a` carried frame by frame to `b`, with the grey it was cut on: Map(frame -> {matte, grey}), b included. */
  const carry = (a, m, b) => {
    const out = new Map(), dir = Math.sign(b - a);
    let g = frames[a].grey;
    for (let i = a + dir; dir > 0 ? i <= b : i >= b; i += dir) {
      const t = Date.now();
      [m, g] = warp([m, g], w, h, klt.denseFlow(P(i), P(i - dir)), s);
      out.set(i, { matte: m, grey: g });
      ms.carry.push(Date.now() - t);
    }
    return out;
  };

  try {
    // the first keyframe and one carried frame are timed, and the budget sets how far apart the keyframes go
    const first = await keyMatte(atI, null);
    const probe = idx.length > 1 ? carry(atI, first, atI + (atI < idx.length - 1 ? 1 : -1)) : null;
    // (a frame between keys: carried from both sides, then blended, snapped, smoothed, measured and written, about
    // three guided filters' worth, measured here on the frame)
    const tg = Date.now();
    guided(Float32Array.from(frames[atI].grey, (v) => v / 255), Float32Array.from(first, (v) => v / 255), w, h);
    const tKey = ms.key[0] / 1000, tCarry = probe ? (2 * ms.carry[0] + 3 * (Date.now() - tg)) / 1000 : 0, left = budget - (Date.now() - t0) / 1000;
    const keys = (K, n) => Math.ceil((n - 1) / K);
    let K = KEY_EVERY, lo = 0, hi = idx.length - 1;
    while (K < KEY_MAX && keys(K, idx.length) * tKey + idx.length * tCarry > left) K++;
    const notes = [];
    if (keys(K, idx.length) * tKey + idx.length * tCarry > left) {
      const n = Math.max(1, Math.floor(left / (tKey / KEY_MAX + tCarry)));
      lo = atI; hi = Math.min(idx.length - 1, atI + n - 1); lo = Math.max(0, hi - n + 1);
      if (((hi - lo + 1) * step) / fps < 1) {
        // (under a second of clip in the budget: a still cut-out of the frame the ask is on)
        const still = lift.target(path.join(media, `${name}.frame${path.extname(files[idx[atI]])}`), ws);
        fs.copyFileSync(path.join(src, files[idx[atI]]), still);
        const r = await lift.run([still, ...(ask.box ? ["--box", ask.box.join(",")] : ask.part ? ["--part", ask.part.join(",")] : ask.point ? ["--point", ask.point.join(",")] : [])], { workspace: ws, library, ort });
        return { status: r.status, out: `liftguard: warning: one keyframe of this clip takes ${r1(tKey)} s here, so not a second of it can be cut inside the ${budget} s budget: a still cut-out of its frame at ${r1((idx[atI]) / fps)} s instead (freeze the shot there, or cut a shorter, smaller clip)\n${r.out}` };
      }
      K = KEY_MAX;
      notes.push(`warning: the budget (${budget} s) cuts only ${r1((idx[lo]) / fps)}-${r1((idx[hi] + step) / fps)} s of the ${r1(files.length / fps)} s clip; the frames outside it hold its edge's matte: cut the shot to that stretch`);
    }
    const ks = [...new Set([lo, hi, ...Array.from({ length: idx.length }, (_, i) => i).filter((i) => i >= lo && i <= hi && (i - atI) % K === 0)])].sort((a, b) => a - b);
    const km = new Map([[atI, first]]);
    if (!ks.includes(atI)) ks.push(atI), ks.sort((a, b) => a - b);
    const at = ks.indexOf(atI), fwd = new Map(), bwd = new Map();
    for (let t = at; t < ks.length - 1; t++) { const c = carry(ks[t], km.get(ks[t]), ks[t + 1]); fwd.set(t, c); km.set(ks[t + 1], await keyMatte(ks[t + 1], c.get(ks[t + 1]).matte)); }
    for (let t = at; t > 0; t--) { const c = carry(ks[t], km.get(ks[t]), ks[t - 1]); bwd.set(t - 1, c); km.set(ks[t - 1], await keyMatte(ks[t - 1], c.get(ks[t - 1]).matte)); }

    // each frame: its keyframe's matte, or the two carried to it blended by nearness; snapped to its own edges
    const final = new Map();
    const snap = (i, m) => { const I = Float32Array.from(frames[i].grey, (v) => v / 255); return Uint8Array.from(guided(I, Float32Array.from(m, (v) => v / 255), w, h), (v) => Math.round(v * 255)); };
    for (const i of ks) final.set(i, snap(i, km.get(i)));
    for (let t = 0; t < ks.length - 1; t++) {
      const a = ks[t], b = ks[t + 1];
      if (b - a < 2) continue;
      const f = fwd.get(t) || carry(a, km.get(a), b), g = bwd.get(t) || carry(b, km.get(b), a);
      for (let i = a + 1; i < b; i++) {
        final.set(i, snap(i, blend(f.get(i), g.get(i), frames[i].grey, (i - a) / (b - a), w, h)));
      }
    }
    const span = Array.from({ length: hi - lo + 1 }, (_, n) => lo + n);
    const smooth = smoothMattes(span.map((i) => final.get(i)), span.map((i) => frames[i].grey));
    const matteOf = (i) => smooth[Math.min(hi, Math.max(lo, i)) - lo];
    // (each matted frame's file: the matte, and the subject's own colour at its soft edge)
    const rgbaOf = new Map(), rgba = (i) => { if (!rgbaOf.has(i)) rgbaOf.set(i, matteRGBA(frames[i].rgb, matteOf(i), w, h)); return rgbaOf.get(i); };

    // the files: one PNG per matted frame, the frames between copies of their nearest
    targetDir(dir, ws);
    for (const f of fs.readdirSync(dir)) fs.rmSync(path.join(dir, f), { force: true });
    const pngOf = new Map();
    for (let j = 0; j < files.length; j++) {
      const i = near(j), to = path.join(dir, files[j].replace(FRAME, ".png"));
      if (pngOf.has(i)) { fs.copyFileSync(pngOf.get(i), to); continue; }
      await sharp(Buffer.from(rgba(i)), { raw: { width: w, height: h, channels: 4 } }).png({ compressionLevel: 6 }).toFile(to);
      pngOf.set(i, to);
    }
    if (fs.existsSync(path.join(src, "fps.txt"))) fs.copyFileSync(path.join(src, "fps.txt"), path.join(dir, "fps.txt"));

    // the plate: each pixel from the frames where the subject (grown 3 px) is off it, the rest filled
    const sum = new Float32Array(w * h * 3), wt = new Float32Array(w * h);
    for (const i of span) {
      const m = lift.morph(matteOf(i), w, h, 3, true), rgb = frames[i].rgb;
      for (let p = 0; p < w * h; p++) { const v = Math.max(0, 1 - m[p] / 48); if (!v) continue; wt[p] += v; for (let c = 0; c < 3; c++) sum[p * 3 + c] += v * rgb[p * 3 + c]; }
    }
    const need = 0.5;
    for (let p = 0; p < w * h; p++) if (wt[p] > 0) for (let c = 0; c < 3; c++) sum[p * 3 + c] /= wt[p];
    const filled = lift.pushPull(sum, Float32Array.from(wt, (v) => Math.min(1, v / need)), w, h);
    await sharp(Buffer.from(Uint8Array.from(filled, (v) => Math.round(Math.min(255, Math.max(0, v))))), { raw: { width: w, height: h, channels: 3 } }).resize(W0, H0, { fit: "fill" }).png().toFile(plateFile);
    // the plate's depth and the ground fitted on it (<base>.plate.ground.json): what the engine's integrate lays the subject's shadow on
    await lift.depthBeside(plateFile, { library, ort });

    // what it holds, per frame in source px
    const back = 1 / k;
    const per = idx.map((_, i) => {
      const m = matteOf(i), where = lift.measure(m, w, h);
      return { box: where.box && where.box.map((v) => Math.round(v * back)), centre: where.centre && where.centre.map((v) => Math.round(v * back)), area: where.area, touches: where.touches, outline: outline(m, w, h, back) };
    });
    const empty = per.filter((p) => !p.box).length;
    if (empty) notes.push(`${empty} of ${per.length} frames have no subject in their matte: look at the sheet; ${mode === "auto" ? "give --box round the subject" : "a tighter --box, or --point on the thing"}`);
    const total = (Date.now() - t0) / 1000, perFrame = (1000 * total) / (hi - lo + 1);
    const how = sam ? lift.MODELS.partDecoder.name : lift.MODELS.subject.name;
    fs.writeFileSync(json, `${JSON.stringify({
      source: path.basename(src), key, width: W0, height: H0, fps, frames: files.length, ...(ask.from !== undefined ? { from: ask.from } : {}), matte: [w, h], ask: { mode, ...(ask.box ? { box: ask.box } : {}), ...(ask.point ? { point: ask.point } : {}), ...(ask.part ? { part: ask.part } : {}), at: ask.at },
      how: `${how} on keyframes ${ks.map((i) => idx[i]).join(", ")} (every ${K} matted frame${K > 1 ? "s" : ""}), carried between by the frames' own motion, snapped to each frame's edges and smoothed where the picture holds still; the subject's own colour at its soft edge by blur-fusion foreground estimation`,
      cut: [idx[lo], Math.min(files.length - 1, idx[hi] + step - 1)], plate: "each pixel from the frames where the subject is off it, the rest filled (push-pull)",
      // (indexed by matted frame; a file j is matted frame round(j / step))
      step, per,
    })}\n`);
    // (drawn as the engine draws it: the frame's colour, the subject's own at its soft edge)
    const MAGENTA = [212, 32, 156];
    const tiles = spread(lo, hi).map((i) => { const q = rgba(i), rgb = frames[i].rgb, out = new Uint8Array(w * h * 3); for (let p = 0; p < w * h; p++) { const a = q[p * 4 + 3] / 255, fg = a < 1; for (let c = 0; c < 3; c++) out[p * 3 + c] = Math.round((fg ? q[p * 4 + c] : rgb[p * 3 + c]) * a + MAGENTA[c] * (1 - a)); } return out; });
    await sheet(sharp, tiles, w, h, sheetFile);
    const said = [
      `liftguard: ${rel(dir)}/ (${files.length} mattes, alpha keeps, the subject's own colour at its edge, at ${w}x${h}: drawMedia's clip: { matte } with the clip's own View, through Matte.load('${rel(base).replace(/^public\//, "")}')), ${rel(plateFile)} (${W0}x${H0}) and ${rel(json)}; LOOK at ${rel(sheetFile)}`,
      `  subject (${mode === "auto" ? "the main subject" : mode}, ${how.split(" (")[0]}): keyframes ${ks.length}, ${(ms.key.reduce((a, b) => a + b, 0) / ms.key.length / 1000).toFixed(1)} s each; carried ${(ms.carry.reduce((a, b) => a + b, 0) / Math.max(1, ms.carry.length)).toFixed(0)} ms a frame; ${total.toFixed(0)} s in all, ${(perFrame / 1000).toFixed(2)} s a frame`,
      ...notes.map((x) => `  ${x.startsWith("warning") ? "" : "note: "}${x}`),
    ];
    return { status: empty > per.length / 4 ? 1 : 0, out: said.join("\n") };
  } finally {
    for (const v of keep.values()) await v.release();
  }
}

/** --track: the surface's corners through the clip (see the top of the file). */
async function runTrack({ ask, src, ws, sharp, files, fps, W0, H0, base, name, rel, key, idx, atI, below }) {
  const json = lift.target(`${base}.track.json`, ws), sheetFile = lift.target(path.join(ws, "out", "lift", `${name}.track.jpg`), ws);
  try { if (JSON.parse(fs.readFileSync(json, "utf8")).key === key) return { status: 0, out: `liftguard: ${rel(json)} is this clip's track already (the same frames and corners): nothing to do; LOOK at ${rel(sheetFile)}` }; } catch { /* none yet */ }
  if (ask.track.some(([x, y]) => x < 0 || y < 0 || x > W0 || y > H0)) fail(`a --track corner is off the frame (${W0}x${H0})`);
  if (!klt.quadShape(ask.track).convex || klt.quadShape(ask.track).area < 64) fail("--track's corners are not a surface: four corners of a convex quad, its top-left first and clockwise");
  const t0 = Date.now(), k = Math.min(1, TRACK_SIDE / Math.max(W0, H0)), w = Math.round(W0 * k), h = Math.round(H0 * k);
  const frames = await readFrames(sharp, src, idx.map((j) => files[j]), w, h);
  const greys = frames.map((f) => ({ w, h, d: Float32Array.from(f.grey, (v) => v / 255) }));
  const tt = Date.now();
  const got = klt.planeTrack(greys, ask.track.map(([x, y]) => [x * k, y * k]), atI);
  const trackMs = (Date.now() - tt) / Math.max(1, idx.length - 1);
  const r = (v) => Math.round(v * 10) / 10;
  // every file's corners: its matted frame's, or between the two either side of it
  const per = files.map((_, j) => {
    const a = below[j], b = Math.min(idx.length - 1, a + 1), u = idx[b] === idx[a] ? 0 : (j - idx[a]) / (idx[b] - idx[a]);
    const qa = got[a].quad, qb = got[b].quad;
    return { quad: qa.map((p, c) => [r((p[0] + u * (qb[c][0] - p[0])) / k), r((p[1] + u * (qb[c][1] - p[1])) / k)]), held: got[a].held || (u > 0 && got[b].held) };
  });
  const held = got.filter((g) => g.held).length;
  fs.writeFileSync(json, `${JSON.stringify({ source: path.basename(src), key, width: W0, height: H0, fps, at: ask.at, corners: ask.track, how: "Shi-Tomasi corners on the surface tracked by pyramidal Lucas-Kanade (checked back), a RANSAC homography from the last frame it held in; a frame with no confident pose holds the last good one (held)", frames: per })}\n`);
  const tiles = spread(0, idx.length - 1).map((i) => {
    const q = got[i].quad.map(([x, y]) => `${r(x)},${r(y)}`).join(" ");
    return { i, svg: `<svg xmlns="http://www.w3.org/2000/svg" width="${w}" height="${h}"><polygon points="${q}" fill="none" stroke="${got[i].held ? "#ff3030" : "#30ff60"}" stroke-width="3"/></svg>` };
  });
  const drawn = await Promise.all(tiles.map(async ({ i, svg }) => new Uint8Array(await sharp(Buffer.from(frames[i].rgb), { raw: { width: w, height: h, channels: 3 } }).composite([{ input: Buffer.from(svg) }]).removeAlpha().raw().toBuffer())));
  await sheet(sharp, drawn, w, h, sheetFile);
  const notes = held > 0.2 * idx.length ? [`  note: no confident pose in ${held} of ${idx.length} frames (held on the last good one, red on the sheet): a surface with texture on it (a lit screen, print, a label) tracks; a blank or glossy one, or one leaving the frame, does not; track a shorter stretch or a textured part of it`] : [];
  return {
    status: held > 0.5 * idx.length ? 1 : 0,
    out: [`liftguard: ${rel(json)} (the four corners in each of ${files.length} frames, source px: loadTrack, then drawOnPlane with each corner through toScreen); LOOK at ${rel(sheetFile)} (green tracked, red held)`,
      `  ${idx.length - held} of ${idx.length} frames tracked, ${held} held; ${trackMs.toFixed(0)} ms a frame, ${((Date.now() - t0) / 1000).toFixed(1)} s in all`, ...notes].join("\n"),
  };
}

/** Between the tracked frames either side of file j (the tracker sees every `step`-th): its value read by `pick`, eased linearly. */
const between = (got, idx, below, j, pick) => {
  const a = below[j], b = Math.min(idx.length - 1, a + 1), u = idx[b] === idx[a] ? 0 : (j - idx[a]) / (idx[b] - idx[a]), va = pick(got[a]), vb = pick(got[b]);
  return { v: va.map((x, i) => x + u * (vb[i] - x)), u, a, b };
};

/** --follow: a point followed through the clip (see the top of the file). */
async function runFollow({ ask, src, ws, sharp, files, fps, W0, H0, base, name, rel, key, idx, atI, below }) {
  const json = lift.target(`${base}.follow.json`, ws), sheetFile = lift.target(path.join(ws, "out", "lift", `${name}.follow.jpg`), ws);
  try { if (JSON.parse(fs.readFileSync(json, "utf8")).key === key) return { status: 0, out: `liftguard: ${rel(json)} is this clip's follow already (the same frames and box): nothing to do; LOOK at ${rel(sheetFile)}` }; } catch { /* none yet */ }
  const [bx, by, bw, bh] = ask.follow;
  if (bx < 0 || by < 0 || bx + bw > W0 || by + bh > H0) fail(`the --follow box is off the frame (${W0}x${H0})`);
  const t0 = Date.now(), k = Math.min(1, TRACK_SIDE / Math.max(W0, H0)), w = Math.round(W0 * k), h = Math.round(H0 * k);
  const frames = await readFrames(sharp, src, idx.map((j) => files[j]), w, h);
  const greys = frames.map((f) => ({ w, h, d: Float32Array.from(f.grey, (v) => v / 255) }));
  const got = klt.trackBox(greys, ask.follow.map((v) => v * k), atI);
  const r = (v) => Math.round(v * 10) / 10;
  const per = files.map((_, j) => {
    const { v, u, a, b } = between(got.frames, idx, below, j, (g) => [...g.p, ...g.box, g.turn]);
    return { at: [r(v[0] / k), r(v[1] / k)], box: v.slice(2, 6).map((x) => r(x / k)), scale: Math.round((v[4] / (bw * k)) * 1e4) / 1e4, turn: Math.round(v[6] * 1e4) / 1e4, held: got.frames[a].held || (u > 0 && got.frames[b].held) };
  });
  const r2 = (v) => Math.round(v * 100) / 100, held = got.frames.filter((g) => g.held).length, drift = { fb: got.drift.fb === null ? null : r2(got.drift.fb / k), loop: r2(got.drift.loop / k) };
  fs.writeFileSync(json, `${JSON.stringify({ source: path.basename(src), key, width: W0, height: H0, fps, at: ask.at, box: ask.follow, drift, how: "Shi-Tomasi corners inside the box tracked frame to frame by pyramidal Lucas-Kanade, checked back (forward-backward under 1 px), the box carried by their homography (their median motion and spread with too few for one); scale: the box's size over the given box's, turn: the features' least-squares rotation since the frame at --at (radians, y down), together a similarity a mark rides; a frame with too few holds the last good place (held). drift: the mean forward-backward error a step and the error out to the clip's far end and back, source px", frames: per })}\n`);
  const tiles = spread(0, idx.length - 1).map((i) => {
    const [x, y, bw2, bh2] = got.frames[i].box, [cx, cy] = got.frames[i].p, c = got.frames[i].held ? "#ff3030" : "#30ff60", tn = got.frames[i].turn;
    // (the box, and a hand from its centre turned and grown as the point is: what a riding mark does)
    return { i, svg: `<svg xmlns="http://www.w3.org/2000/svg" width="${w}" height="${h}"><rect x="${r(x)}" y="${r(y)}" width="${r(bw2)}" height="${r(bh2)}" fill="none" stroke="${c}" stroke-width="2"/><line x1="${r(cx)}" y1="${r(cy)}" x2="${r(cx + Math.cos(tn) * bw2)}" y2="${r(cy + Math.sin(tn) * bw2)}" stroke="${c}" stroke-width="2"/><circle cx="${r(cx)}" cy="${r(cy)}" r="4" fill="${c}"/></svg>` };
  });
  const drawn = await Promise.all(tiles.map(async ({ i, svg }) => new Uint8Array(await sharp(Buffer.from(frames[i].rgb), { raw: { width: w, height: h, channels: 3 } }).composite([{ input: Buffer.from(svg) }]).removeAlpha().raw().toBuffer())));
  await sheet(sharp, drawn, w, h, sheetFile);
  const notes = [];
  if (held > 0.2 * idx.length) notes.push(`  note: the mark was lost in ${held} of ${idx.length} frames (held on its last place, red on the sheet): a box on a textured part (text, an edge, a logo) follows; a blank one, or one leaving the frame, does not`);
  if (drift.loop > 0.01 * Math.max(W0, H0)) notes.push(`  note: the point drifts ${drift.loop} px out to the clip's end and back: follow a shorter stretch, or a box with more detail in it`);
  return {
    status: held > 0.5 * idx.length ? 1 : 0,
    out: [`liftguard: ${rel(json)} (the point, its scale and its turn in each of ${files.length} frames, source px: loadFollow, then a mark's, a label's, a sticker's or type's track: option, or ride()); LOOK at ${rel(sheetFile)} (green followed, red held)`,
      `  ${idx.length - held} of ${idx.length} frames followed, ${held} held; drift ${drift.fb ?? "-"} px a step, ${drift.loop} px out and back; ${((Date.now() - t0) / 1000).toFixed(1)} s`, ...notes].join("\n"),
  };
}

/** --flow: the picture's own motion through the clip (see the top of the file). */
async function runFlow({ src, ws, sharp, files, fps, W0, H0, base, name, rel, key, idx, atI, below, at }) {
  const json = lift.target(`${base}.flow.json`, ws), sheetFile = lift.target(path.join(ws, "out", "lift", `${name}.flow.jpg`), ws);
  try { if (JSON.parse(fs.readFileSync(json, "utf8")).key === key) return { status: 0, out: `liftguard: ${rel(json)} is this clip's flow already (the same frames): nothing to do; LOOK at ${rel(sheetFile)}` }; } catch { /* none yet */ }
  const t0 = Date.now(), k = Math.min(1, TRACK_SIDE / Math.max(W0, H0)), w = Math.round(W0 * k), h = Math.round(H0 * k);
  const frames = await readFrames(sharp, src, idx.map((j) => files[j]), w, h);
  const greys = frames.map((f) => ({ w, h, d: Float32Array.from(f.grey, (v) => v / 255) }));
  // (a grid 24 cells along the long side: fine enough for a subject's own motion beside the ground's, a few hundred KB a clip)
  const got = klt.flowField(greys, atI, Math.max(8, Math.round(Math.max(w, h) / 24)));
  const r = (v) => Math.round(v * 10) / 10;
  const per = files.map((_, j) => between(got.frames, idx, below, j, (g) => Array.from(g)).v.map((v) => r(v / k)));
  fs.writeFileSync(json, `${JSON.stringify({ source: path.basename(src), key, width: W0, height: H0, fps, at, step: got.step / k, gw: got.gw, gh: got.gh, how: "a grid on the frame at `at` (point (i, j) at (min(width - 1, i * step), min(height - 1, j * step)), source px) carried frame to frame both ways by a coarse pyramidal Lucas-Kanade dense flow (a 3x3 median, textureless points filled from their neighbours); frames[f]: each point's offset from its grid place, x then y, row by row, source px", frames: per })}\n`);
  const tiles = spread(0, idx.length - 1).map((i) => {
    const d = got.frames[i], P = (gi, gj) => { const n = gj * got.gw + gi; return `${r(Math.min(w - 1, gi * got.step) + d[2 * n])},${r(Math.min(h - 1, gj * got.step) + d[2 * n + 1])}`; };
    const rows = Array.from({ length: got.gh }, (_, gj) => `<polyline points="${Array.from({ length: got.gw }, (_, gi) => P(gi, gj)).join(" ")}"/>`);
    const cols = Array.from({ length: got.gw }, (_, gi) => `<polyline points="${Array.from({ length: got.gh }, (_, gj) => P(gi, gj)).join(" ")}"/>`);
    return { i, svg: `<svg xmlns="http://www.w3.org/2000/svg" width="${w}" height="${h}"><g fill="none" stroke="#30ff60" stroke-width="1" opacity="0.75">${rows.join("")}${cols.join("")}</g></svg>` };
  });
  const drawn = await Promise.all(tiles.map(async ({ i, svg }) => new Uint8Array(await sharp(Buffer.from(frames[i].rgb), { raw: { width: w, height: h, channels: 3 } }).composite([{ input: Buffer.from(svg) }]).removeAlpha().raw().toBuffer())));
  await sheet(sharp, drawn, w, h, sheetFile);
  return {
    status: 0,
    out: [`liftguard: ${rel(json)} (the picture's motion in each of ${files.length} frames, a ${got.gw}x${got.gh} grid: loadFlow, then drawLook's clip: { ct, flow } or flowMove(flow, p, from, to)); LOOK at ${rel(sheetFile)} (the grid bent with the picture: it must move with what is under it)`,
      `  ${((Date.now() - t0) / 1000).toFixed(1)} s`].join("\n"),
  };
}

/** --camera: the camera's turn and zoom through the clip, and the ground under it (see the top of the file). */
async function runCamera({ ask, src, ws, sharp, files, fps, W0, H0, base, name, rel, key, idx, atI, below, library }) {
  const json = lift.target(`${base}.camera.json`, ws), sheetFile = lift.target(path.join(ws, "out", "lift", `${name}.camera.jpg`), ws);
  try { if (JSON.parse(fs.readFileSync(json, "utf8")).key === key) return { status: 0, out: `liftguard: ${rel(json)} is this clip's camera already (the same frames): nothing to do; LOOK at ${rel(sheetFile)}` }; } catch { /* none yet */ }
  const t0 = Date.now(), k = Math.min(1, TRACK_SIDE / Math.max(W0, H0)), w = Math.round(W0 * k), h = Math.round(H0 * k);
  const frames = await readFrames(sharp, src, idx.map((j) => files[j]), w, h);
  const greys = frames.map((f) => ({ w, h, d: Float32Array.from(f.grey, (v) => v / 255) }));
  const sol = klt.nodalSolve(greys, atI);
  const r4 = (v) => Math.round(v * 1e4) / 1e4, r1 = (v) => Math.round(v * 10) / 10;
  const per = files.map((_, j) => {
    const { v, u, a, b } = between(sol.frames, idx, below, j, (g) => [g.rx, g.ry, g.rz, g.f]);
    return { rx: r4(v[0]), ry: r4(v[1]), rz: r4(v[2]), f: r1(v[3] / k), held: sol.frames[a].held || (u > 0 && sol.frames[b].held) };
  });
  // the ground: the depth of the frame at --at (beside the clip, never in its folder of frames), its horizon read through the focal length
  const still = lift.target(`${base}.camera.jpg`, ws);
  fs.copyFileSync(path.join(src, files[idx[atI]]), still);
  const depth = await lift.depthBeside(still, { library });
  let ground = null;
  try { const g = JSON.parse(fs.readFileSync(still.replace(/\.jpg$/, ".ground.json"), "utf8")); if (Number.isFinite(g.horizon)) ground = { horizon: g.horizon, pitch: r4(Math.atan2(H0 / 2 - g.horizon, sol.f / k)), fit: g.fit }; } catch { /* no depth model, or no ground in it */ }
  const f0 = sol.f / k;
  fs.writeFileSync(json, `${JSON.stringify({ source: path.basename(src), key, width: W0, height: H0, fps, at: ask.at, f: r1(f0), fov: r1((2 * Math.atan(H0 / 2 / f0) * 180) / Math.PI), fovGuessed: sol.fovDefault, rms: sol.rms === null ? null : r1(sol.rms / k), ground, how: "a nodal camera (it turns and zooms, it does not travel): the whole frame's homography frame to frame (Shi-Tomasi corners, Lucas-Kanade checked back, RANSAC) chained from the frame at --at; the focal length that makes each chained matrix K R K^-1 a rotation, a zoom the per-frame focal that keeps it one; rx, ry, rz three's YXZ Euler turn from that frame (radians), f in source px; ground: the horizon of that frame's depth (fitGround) and the camera's pitch to it (radians, + looking down)", frames: per })}\n`);
  // the sheet: a ground grid laid through the solved camera on eight frames (it must stay put on the floor as the camera turns)
  const tiles = spread(0, idx.length - 1).map((i) => {
    const g = sol.frames[i], fk = g.f, pitch = ground ? ground.pitch : 0.2, lines = [];
    const proj = (X, Y, Z) => {
      // the world (camera at the origin of the frame at --at, y up, looking down -z, pitched down to the ground at y -1) into frame i
      const cp = Math.cos(pitch), sp = Math.sin(pitch), y1 = Y * cp - Z * sp, z1 = Y * sp + Z * cp;
      const [cx, sx, cy2, sy, cz, sz] = [Math.cos(-g.rx), Math.sin(-g.rx), Math.cos(-g.ry), Math.sin(-g.ry), Math.cos(-g.rz), Math.sin(-g.rz)];
      // (the inverse of the camera's YXZ turn: Z, then X, then Y, each undone)
      let x = X * cy2 + z1 * sy, z = -X * sy + z1 * cy2, y = y1;
      [y, z] = [y * cx - z * sx, y * sx + z * cx];
      [x, y] = [x * cz - y * sz, x * sz + y * cz];
      return z < -0.05 ? [w / 2 + (fk * x) / -z, h / 2 - (fk * y) / -z] : null;
    };
    for (let a = -6; a <= 6; a++) for (const [p, q] of [[[a, -1, -2], [a, -1, -30]], [[-6, -1, -2 - Math.abs(a) * 2.3], [6, -1, -2 - Math.abs(a) * 2.3]]]) { const P = proj(...p), Q = proj(...q); if (P && Q) lines.push(`<line x1="${r1(P[0])}" y1="${r1(P[1])}" x2="${r1(Q[0])}" y2="${r1(Q[1])}"/>`); }
    return { i, svg: `<svg xmlns="http://www.w3.org/2000/svg" width="${w}" height="${h}"><g stroke="${g.held ? "#ff3030" : "#30ff60"}" stroke-width="1.5" opacity="0.8">${lines.join("")}</g></svg>` };
  });
  const drawn = await Promise.all(tiles.map(async ({ i, svg }) => new Uint8Array(await sharp(Buffer.from(frames[i].rgb), { raw: { width: w, height: h, channels: 3 } }).composite([{ input: Buffer.from(svg) }]).removeAlpha().raw().toBuffer())));
  await sheet(sharp, drawn, w, h, sheetFile);
  const held = sol.frames.filter((g) => g.held).length, notes = [];
  if (sol.fovDefault) notes.push(`  note: the camera turns too little for its lens to be read: a ${klt.DEFAULT_FOV} degree lens (a phone's main camera) is assumed`);
  if (!ground) notes.push(`  note: no ground read (${depth ? "the frame's lower rows do not fall toward the camera" : "no depth model here"}): a level camera is assumed for the grid`);
  if (held > 0.2 * idx.length) notes.push(`  note: ${held} of ${idx.length} frames held (too few features, a cut, a blur): solve a shorter stretch`);
  return {
    status: held > 0.5 * idx.length ? 1 : 0,
    out: [`liftguard: ${rel(json)} (the camera's turn and focal length in each of ${files.length} frames, and the ground: loadCamera, then solvedCamera(stage, cam, ct, view) each frame); LOOK at ${rel(sheetFile)} (a grid on the solved ground: it must stay on the floor as the camera turns)`,
      `  lens ${r1((2 * Math.atan(H0 / 2 / f0) * 180) / Math.PI)} degrees vertical${sol.fovDefault ? " (assumed)" : ""}, ${sol.rms === null ? "-" : r1(sol.rms / k)} px reprojection, ${idx.length - held} of ${idx.length} frames solved; ${((Date.now() - t0) / 1000).toFixed(1)} s`, ...notes].join("\n"),
  };
}

module.exports = { runClip, smoothMattes, guided, warp, blend, outline, foreground, matteRGBA };
