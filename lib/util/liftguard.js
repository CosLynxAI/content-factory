#!/usr/bin/env node
/**
 * The lift gate: a real photo taken apart for the film agent, once, while it builds (it may run only this file,
 * from its real place in the factory):
 *   node <factory>/lib/util/liftguard.js public/media/<photo> [--box x,y,w,h]             the subject found by a model
 *   node <factory>/lib/util/liftguard.js public/media/<photo> --poly "x,y x,y ..." [...]  the subject traced by hand
 *   node <factory>/lib/util/liftguard.js public/media/<photo> --part x,y,w,h             one component, its box given
 * Beside the photo, each file at the photo's EXACT size and frame, so drawMedia with the photo's own View lines
 * every one up with it to the pixel (no placement maths of their own):
 *   <name>.cut.png    the subject in the photo's own pixels, alpha = the matte shrunk 1 px (a dilated matte would
 *                     carry a rim of the old background round the subject wherever it lands)
 *   <name>.plate.png  the photo with the subject's hole filled from the background's own colours (a push-pull fill:
 *                     smooth, so the hole is cut a few px wider than the subject and no edge of it bleeds in)
 *   <name>.depth.png  near = white, stretched over the full 8 bits (a parallax read off a dim 16-bit map stops)
 *   <name>.lift.json  the subject's box, centre, share of the picture, the edges it touches, its and the
 *                     background's mean depth, and how each file was made
 * and out/lift/<name>.jpg to look at: the cut over magenta (a rim shows), the plate, the depth.
 *
 * The subject's matte is BiRefNet-lite (MIT), on the whole photo or inside --box (with a 15 % margin of context);
 * a part's (--part: one component of a machine, a desk or a scene, attached to the rest or not) is Segment Anything's
 * mask decoder prompted by its box, on MobileSAM's image encoder (both Apache-2.0), run on the box with 25 % of context;
 * by hand it is the polygons given in source px, feathered by sharp, with no model at all. A picture that came cut
 * out (a PNG whose own alpha leaves 2-98 % of it clear) keeps that alpha as its matte, with no model, unless --box,
 * --poly or --part asks for a cut afresh. The depth is
 * Depth-Anything-V2-small (Apache-2.0, the only variant that is); without it, a ground-plane guess (lower = nearer)
 * with the subject nearest. Both run on the CPU through onnxruntime-node, from library/models/, which the factory
 * downloads from its library store before a reel's build (lib/store.js): the gate never downloads, and never loads
 * config.js (the factory's .env stays out of every gate). Missing either and the gate says so in one line.
 * Deterministic: the models run once here and renders only read the files; lift.json holds no timings.
 *
 * The photo must be a picture directly in the workspace's public/media/ (a clip's frame: freeze it there first
 * with the ffmpeg gate), and every file written stays beside it or in out/lift/: anything else is refused, and
 * the refusal says why. The workspace is FACTORY_WORKSPACE (set by the factory for the agent), else the current
 * folder.
 */
const fs = require("fs");
const path = require("path");

// (as lib/util/paths.js LIBRARY_DIR, without loading config.js in a guard)
const LIBRARY = path.resolve(process.env.FACTORY_LIBRARY_DIR || path.join(__dirname, "../../library"));
/** The two models, by their library path (library/store.json lists their bytes and sha256). */
const MODELS = {
  subject: { rel: "models/birefnet-lite.onnx", name: "BiRefNet-lite (MIT; onnx-community/BiRefNet_lite-ONNX)", side: 1024 },
  depth: { rel: "models/depth-anything-v2-small.onnx", name: "Depth-Anything-V2-small (Apache-2.0; onnx-community/depth-anything-v2-small)", side: 518 },
  partEncoder: { rel: "models/mobile-sam-encoder.onnx", name: "MobileSAM's image encoder (Apache-2.0; ChaoningZhang/MobileSAM, ONNX by Acly/MobileSAM)", side: 1024 },
  partDecoder: { rel: "models/sam-mask-decoder.onnx", name: "Segment Anything's mask decoder, box-prompted (Apache-2.0; facebookresearch/segment-anything, ONNX by Acly/MobileSAM)" },
};
// A part's matte lies in its box: at least this share of it inside the box grown by PART_PAD of its longer side.
const PART_INSIDE = 0.8;
const PART_PAD = 0.1;
// The context a part's box is cut with for the encoder (a share of its longer side round it).
const PART_CONTEXT = 0.25;
// A picture whose own alpha leaves this share or more clear, and as much opaque, came cut out: that alpha is its matte.
const OWN_ALPHA = 0.02;
const OWN_HOW = "the picture's own transparency: it came cut out";
const IMAGE = /\.(jpe?g|png|webp)$/i;
const VIDEO = /\.(mp4|mov|webm)$/i;
// The longest stretch of a video file cut into frames and matted at once (s): the clip gate's budget holds a few seconds.
const WINDOW_S = 8;
const MAX_PIXELS = 40e6;
const MAX_POLYS = 8;
const MAX_POINTS = 2000;
// The hand matte's edge: about a pixel and a half of softness, as a real edge has at 1080 px.
const FEATHER = 1.5;
// What the cut keeps: a component under 5 % of the largest is a stray island that would get its own rim.
const ISLAND = 0.05;
// ImageNet's mean and spread: what both models were trained on.
const MEAN = [0.485, 0.456, 0.406];
const STD = [0.229, 0.224, 0.225];
// (the arena keeps ~7 GB for BiRefNet at 1024 px and gives no speed back: measured)
const SESSION = { executionProviders: ["cpu"], graphOptimizationLevel: "all", enableCpuMemArena: false, enableMemPattern: false };
// (its arguments, as the toolbox's lift verb prints them: lib/tools/verbs.js reads this, never a copy)
const USAGE = 'public/media/<photo> [--box x,y,w,h | --point x,y | --part x,y,w,h | --poly "x,y x,y x,y ..." [--poly ...]] | public/media/<clip>/ [--box x,y,w,h | --point x,y | --part x,y,w,h] [--at <second>] [--as <name>] | public/media/<clip>/ --track "x,y x,y x,y x,y" | --follow x,y,w,h | --camera | --flow [--at <second>] [--as <name>] | public/media/<clip>.mp4 --at <second> --seconds <n> [--box x,y,w,h | --point x,y | --part x,y,w,h] [--as <name>]';

const fail = (msg) => { const e = new Error(msg); e.refused = true; throw e; };
const low = (p) => (process.platform === "win32" ? p.toLowerCase() : p);
const inside = (p, root) => { const r = path.relative(low(root), low(p)); return r === "" || (!!r && !r.startsWith("..") && !path.isAbsolute(r)); };
const realOr = (p) => { try { return fs.realpathSync.native(p); } catch { return null; } };
// (loaded, not just resolved: onnxruntime-node installs on an Intel Mac but ships no binding for it)
const loads = (m) => { try { require(m); return true; } catch { return false; } };

/** What this machine can run: the CPU runtime, and each model's file on disk (or null). */
function available(library = LIBRARY) {
  const file = (k) => { const f = path.join(library, MODELS[k].rel); return fs.existsSync(f) ? f : null; };
  return { runtime: loads("onnxruntime-node"), subject: file("subject"), depth: file("depth"), part: file("partEncoder") && file("partDecoder") ? [file("partEncoder"), file("partDecoder")] : null };
}

// ---------------------------------------------------------------- what is asked

/** Numbers from "a,b,c": finite, never huge (they go into an SVG). */
function numbers(s, what) {
  const v = String(s).split(",").map((x) => x.trim());
  if (!v.every((x) => /^-?\d+(\.\d+)?$/.test(x))) fail(`${what} "${String(s).slice(0, 60)}" is not numbers in source px`);
  const n = v.map(Number);
  if (n.some((x) => Math.abs(x) > 100000)) fail(`${what}: a coordinate is far outside any photo`);
  return n;
}

/**
 * The arguments: the photo or clip, the hand polygons (or none), the box (or none), the part's box (or none), a point on
 * the thing (or none); for a clip, the second the prompt is given at, the name its files take and a surface to track.
 */
function parse(argv) {
  const out = { src: null, polys: [], box: null, part: null, point: null, at: 0, as: null, track: null, follow: null, camera: false, flow: false, seconds: 0 };
  for (let i = 0; i < argv.length; i++) {
    const a = String(argv[i]);
    if (a === "--camera") { out.camera = true; continue; }
    if (a === "--flow") { out.flow = true; continue; }
    if (["--poly", "--box", "--part", "--point", "--at", "--as", "--track", "--follow", "--seconds"].includes(a)) {
      if (i + 1 >= argv.length) fail(`${a} needs a value`);
      const v = String(argv[++i]);
      if (a === "--point") {
        if (out.point) fail("one --point");
        out.point = numbers(v, a);
        if (out.point.length !== 2) fail("--point is x,y in source px: a point on the thing to keep");
      } else if (a === "--at") {
        if (!/^\d+(\.\d+)?$/.test(v)) fail("--at is the second of the clip the box or point is read on");
        out.at = Number(v);
      } else if (a === "--seconds") {
        if (!/^\d+(\.\d+)?$/.test(v) || !(Number(v) > 0 && Number(v) <= WINDOW_S)) fail(`--seconds is the stretch of the video file to cut out, over 0 and at most ${WINDOW_S}`);
        out.seconds = Number(v);
      } else if (a === "--as") {
        if (!/^[a-z0-9][a-z0-9-]{0,39}$/.test(v)) fail("--as is a short name (lower-case letters, digits, dashes): the files take it, <clip>.<name>.matte/");
        out.as = v;
      } else if (a === "--track") {
        const pts = v.trim().split(/\s+/).map((p) => numbers(p, "--track corner"));
        if (pts.length !== 4 || pts.some((p) => p.length !== 2)) fail('--track is the four corners of the surface, "x,y x,y x,y x,y" in source px, its top-left first and clockwise');
        out.track = pts;
      } else if (a === "--follow") {
        const b = numbers(v, a);
        if (b.length !== 4 || b[2] < 8 || b[3] < 8) fail("--follow is x,y,w,h in source px: a box at least 8 px a side round the mark to follow (a UI element, a part of the product)");
        out.follow = b;
      } else if (a === "--box" || a === "--part") {
        const k = a.slice(2);
        if (out[k]) fail(`one ${a}`);
        const b = numbers(v, a);
        if (b.length !== 4 || b[2] <= 0 || b[3] <= 0) fail(`${a} is x,y,w,h in source px, with a width and a height`);
        out[k] = b;
      } else {
        const pts = v.trim().split(/\s+/).map((p) => numbers(p, "--poly point"));
        if (pts.some((p) => p.length !== 2)) fail('--poly is "x,y x,y x,y ...": points of two numbers, spaces between them');
        if (pts.length < 3) fail("--poly needs at least 3 points (the subject's outline, about 20-40 of them)");
        out.polys.push(pts);
      }
      continue;
    }
    if (a.startsWith("-")) fail(`${a} is not an option of the lift gate (usage: node liftguard.js ${USAGE})`);
    if (out.src) fail(`one photo at a time (usage: node liftguard.js ${USAGE})`);
    out.src = a;
  }
  if (!out.src) fail(`usage: node liftguard.js ${USAGE}`);
  if (out.polys.length > MAX_POLYS) fail(`at most ${MAX_POLYS} --poly`);
  if (out.polys.flat().length > MAX_POINTS) fail(`at most ${MAX_POINTS} points in all`);
  if (out.box && out.polys.length) fail("--box narrows the model's search; --poly is the outline itself: one or the other");
  if (out.part && (out.box || out.polys.length)) fail("--part cuts the one component in its box; --box and --poly cut the subject: one of them");
  if ([out.part, out.box, out.point, out.polys.length].filter(Boolean).length > 1) fail("--box, --part, --point and --poly each say what to cut: one of them");
  if (out.track && (out.part || out.box || out.point || out.polys.length)) fail("--track follows a surface; it cuts nothing: no --box, --part, --point or --poly with it");
  if ([out.track, out.follow, out.camera, out.flow].filter(Boolean).length > 1) fail("--track, --follow, --camera and --flow each read the clip's motion one way: one of them");
  if ((out.follow || out.camera || out.flow) && (out.part || out.box || out.point || out.polys.length)) fail("--follow, --camera and --flow read motion; they cut nothing: no --box, --part, --point or --poly with them");
  return out;
}

/** The photo (a picture file) or the clip (a folder of its frames) directly in the workspace's public/media/ (through links, never out of it). */
function sourceOf(raw, ws) {
  const p = String(raw);
  if (/\0/.test(p) || p.includes("|")) fail("bad photo path");
  if (/^[a-z][a-z0-9+.-]*:/i.test(p) && !/^[a-z]:[\\/]/i.test(p)) fail(`"${p.slice(0, 80)}" is a URL or a protocol: the gate takes a photo in public/media/`);
  if (/^[\\/]{2}/.test(p)) fail(`"${p.slice(0, 80)}" is a network path`);
  if (p.slice(2).includes(":")) fail(`"${p.slice(0, 80)}" has a ":" (alternate stream)`);
  const abs = path.resolve(process.cwd(), p);
  const base = path.basename(abs);
  if (/^(con|prn|aux|nul|com[0-9]|lpt[0-9])(\..*)?$/i.test(base)) fail(`"${base}" is a device name`);
  const real = realOr(abs);
  if (!real) fail(`${p.slice(0, 80)} does not exist`);
  // (a clip is a folder of its frames, as the ffmpeg gate cuts one into public/media/<clip>/)
  const clip = fs.statSync(real).isDirectory();
  if (!clip && !IMAGE.test(base) && !VIDEO.test(base)) fail(`${base} is not a photo (jpg, png or webp), a video (mp4, mov or webm) nor a clip's folder of frames`);
  if (!clip && !fs.statSync(real).isFile()) fail(`${p.slice(0, 80)} does not exist`);
  if (!inside(real, ws)) fail(`${p.slice(0, 80)} is outside the workspace`);
  const media = realOr(path.join(ws, "public", "media"));
  if (!media || !inside(media, ws) || low(path.dirname(real)) !== low(media)) fail(`${p.slice(0, 80)} is not directly in public/media/ (a clip's frame, a HyperFrames beat's frame or an engine still: copy or freeze it there first, node lib/util/ffguard.js ffmpeg -ss <s> -i footage/<clip> -frames:v 1 public/media/<name>.jpg, or node lib/util/ffguard.js ffmpeg -i public/media/hf-<beat>/0040.png -frames:v 1 public/media/<name>.png)`);
  return real;
}

/** A file the gate writes: inside the workspace, and never through a link that leaves it. */
function target(file, ws) {
  const dir = realOr(path.dirname(file));
  if (!dir || !inside(dir, ws)) fail(`${path.basename(file)} would be written outside the workspace`);
  let st = null;
  try { st = fs.lstatSync(file); } catch { /* not there yet */ }
  if (st && (st.isSymbolicLink() || !st.isFile() || !inside(realOr(file) || "", ws))) fail(`${path.basename(file)} is a link or a folder: delete it, then lift again`);
  return file;
}

// ---------------------------------------------------------------- pictures as buffers (w x h, 1 or 3 channels)

/** A separable min (grow false) or max (grow true) over a (2r+1) square: the matte shrunk or grown by r px. */
function morph(src, w, h, r, grow) {
  const tmp = new Uint8Array(w * h), out = new Uint8Array(w * h);
  const pass = (from, to, n, m, step, stride) => {
    for (let j = 0; j < m; j++) {
      for (let i = 0; i < n; i++) {
        let v = from[j * stride + i * step];
        for (let k = Math.max(0, i - r); k <= Math.min(n - 1, i + r); k++) {
          const u = from[j * stride + k * step];
          if (grow ? u > v : u < v) v = u;
        }
        to[j * stride + i * step] = v;
      }
    }
  };
  pass(src, tmp, w, h, 1, w);
  pass(tmp, out, h, w, w, 1);
  return out;
}

/** The matte's pieces (alpha >= 128, 4-connected) kept when at least ISLAND of the largest; their count and the largest's share. */
function keepMain(matte, w, h) {
  const lab = new Int32Array(w * h).fill(-1);
  const parent = [];
  const find = (a) => { while (parent[a] !== a) a = parent[a] = parent[parent[a]]; return a; };
  for (let i = 0; i < w * h; i++) {
    if (matte[i] < 128) continue;
    const l = i % w ? lab[i - 1] : -1, u = i >= w ? lab[i - w] : -1;
    if (l < 0 && u < 0) { lab[i] = parent.length; parent.push(parent.length); continue; }
    if (l >= 0 && u >= 0) { const a = find(l), b = find(u); lab[i] = Math.min(a, b); parent[Math.max(a, b)] = Math.min(a, b); continue; }
    lab[i] = l >= 0 ? l : u;
  }
  const area = new Map();
  for (let i = 0; i < w * h; i++) if (lab[i] >= 0) { lab[i] = find(lab[i]); area.set(lab[i], (area.get(lab[i]) || 0) + 1); }
  let top = 0;
  for (const a of area.values()) if (a > top) top = a; // (a noisy matte has too many pieces to spread into Math.max)
  const kept = new Set([...area].filter(([, a]) => a >= ISLAND * top).map(([k]) => k));
  const total = [...kept].reduce((s, k) => s + area.get(k), 0);
  // (a kept piece keeps its soft edge: the keep mask grown 3 px; a dropped one goes with its own)
  const keep = morph(Uint8Array.from(lab, (k) => (kept.has(k) ? 255 : 0)), w, h, 3, true);
  return { matte: Uint8Array.from(matte, (v, i) => (keep[i] ? v : 0)), parts: kept.size, main: total ? top / total : 0 };
}

/**
 * The hole filled from what surrounds it (push-pull): the known pixels averaged down a pyramid with the hole
 * weighted out, then filled back up from coarse to fine, bilinear, so walls, skies and tables come out smooth.
 * `wt` 1 is known, 0 hole; a known pixel keeps its exact value. The fill is smooth: grainFill puts the photo's own noise back.
 */
function pushPull(rgb, wt, w, h) {
  const levels = [{ c: Float32Array.from(rgb), a: Float32Array.from(wt), w, h }];
  while (levels.at(-1).w > 1 || levels.at(-1).h > 1) {
    const f = levels.at(-1), W = Math.ceil(f.w / 2), H = Math.ceil(f.h / 2);
    const c = new Float32Array(W * H * 3), a = new Float32Array(W * H);
    for (let y = 0; y < f.h; y++) for (let x = 0; x < f.w; x++) {
      const i = y * f.w + x, j = (y >> 1) * W + (x >> 1), k = f.a[i];
      a[j] += k;
      for (let ch = 0; ch < 3; ch++) c[j * 3 + ch] += k * f.c[i * 3 + ch];
    }
    for (let j = 0; j < W * H; j++) { if (a[j] > 0) for (let ch = 0; ch < 3; ch++) c[j * 3 + ch] /= a[j]; a[j] = Math.min(1, a[j]); }
    levels.push({ c, a, w: W, h: H });
  }
  for (let l = levels.length - 2; l >= 0; l--) {
    const f = levels[l], g = levels[l + 1];
    for (let y = 0; y < f.h; y++) for (let x = 0; x < f.w; x++) {
      const i = y * f.w + x, k = f.a[i];
      if (k >= 1) continue;
      const gx = Math.min(g.w - 1, Math.max(0, (x + 0.5) / 2 - 0.5)), gy = Math.min(g.h - 1, Math.max(0, (y + 0.5) / 2 - 0.5));
      const x0 = Math.floor(gx), y0 = Math.floor(gy), x1 = Math.min(g.w - 1, x0 + 1), y1 = Math.min(g.h - 1, y0 + 1), fx = gx - x0, fy = gy - y0;
      for (let ch = 0; ch < 3; ch++) {
        const at = (xx, yy) => g.c[(yy * g.w + xx) * 3 + ch];
        const v = (at(x0, y0) * (1 - fx) + at(x1, y0) * fx) * (1 - fy) + (at(x0, y1) * (1 - fx) + at(x1, y1) * fx) * fy;
        f.c[i * 3 + ch] = k * f.c[i * 3 + ch] + (1 - k) * v;
      }
      f.a[i] = 1;
    }
  }
  return levels[0].c;
}

/** The grain a fill is given: blocks (px) read for the photo's noise, and the least noise (0..255 sigma) worth matching. */
const GRAIN_BLOCK = 24, GRAIN_MIN = 0.8;
/** The share of a pixel's grain that is the same in all three channels, and the rest (so the two squares sum to 1). */
const GRAIN_LUMA = 0.85, GRAIN_CHROMA = Math.sqrt(1 - 0.85 * 0.85);

/**
 * The noise sigma (0..255 values) of each channel of a photo, read where it is known: Immerkaer's estimate (the mean
 * absolute response to the Laplacian-difference mask [1 -2 1; -2 4 -2; 1 -2 1], scaled to a Gaussian sigma) on every
 * block of GRAIN_BLOCK px whose pixels are all known (`wt` 1), then the median of the blocks, so fine texture, text and
 * edges in some blocks are outvoted by the plain ones. null when fewer than 4 blocks are whole (a photo nearly all hole).
 * @returns {number[] | null}
 */
function grainOf(rgb, wt, w, h) {
  const B = GRAIN_BLOCK, per = [[], [], []], k = Math.sqrt(Math.PI / 2) / (6 * (B - 2) * (B - 2));
  for (let y0 = 0; y0 + B <= h; y0 += B) for (let x0 = 0; x0 + B <= w; x0 += B) {
    let whole = true;
    for (let y = y0; y < y0 + B && whole; y++) for (let x = x0; x < x0 + B; x++) if (wt[y * w + x] < 1) { whole = false; break; }
    if (!whole) continue;
    for (let c = 0; c < 3; c++) {
      let s = 0;
      for (let y = y0 + 1; y < y0 + B - 1; y++) for (let x = x0 + 1; x < x0 + B - 1; x++) {
        const at = (dx, dy) => rgb[((y + dy) * w + x + dx) * 3 + c];
        s += Math.abs(at(-1, -1) - 2 * at(0, -1) + at(1, -1) - 2 * at(-1, 0) + 4 * at(0, 0) - 2 * at(1, 0) + at(-1, 1) - 2 * at(0, 1) + at(1, 1));
      }
      per[c].push(k * s);
    }
  }
  if (per[0].length < 4) return null;
  return per.map((v) => { v.sort((a, b) => a - b); return (v[(v.length - 1) >> 1] + v[v.length >> 1]) / 2; });
}

/**
 * The fill with the photo's own grain put back in the hole (pushPull averages the noise away, and a plate shown large and
 * held still would read as an airbrushed patch): Gaussian noise of the sigma grainOf reads from the known pixels, per
 * channel (mostly shared between them), laid on each pixel by how far it is hole (`wt` 0), from a fixed seed so a lift is the same bytes every time.
 * A clean photo (every channel under GRAIN_MIN) and a known pixel are left exactly as they were. Edits `fill` in place;
 * returns the sigmas laid on, or null when none were.
 */
function grainFill(rgb, wt, fill, w, h) {
  const sigma = grainOf(rgb, wt, w, h);
  if (!sigma || sigma.every((v) => v < GRAIN_MIN)) return null;
  let a = 0x9e3779b9;
  const rand = () => { a = (a + 0x6d2b79f5) | 0; let t = Math.imul(a ^ (a >>> 15), 1 | a); t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t; return ((t ^ (t >>> 14)) >>> 0) / 4294967296; };
  const gauss = () => Math.sqrt(-2 * Math.log(1 - rand())) * Math.cos(2 * Math.PI * rand());
  for (let i = 0; i < w * h; i++) {
    const k = 1 - Math.min(1, wt[i]);
    if (k <= 0) continue;
    // (mostly one grain over all three channels, as a sensor's and a film's is mostly luma, a little of each its own: the variance per channel stays its sigma's)
    const shared = gauss();
    for (let c = 0; c < 3; c++) fill[i * 3 + c] = Math.min(255, Math.max(0, fill[i * 3 + c] + k * sigma[c] * (GRAIN_LUMA * shared + GRAIN_CHROMA * gauss())));
  }
  return sigma;
}

/** The hand matte: each polygon filled white on black (one path each, so overlaps add up whatever their winding), feathered. */
async function polyMatte(sharp, w, h, polys) {
  const paths = polys.map((p) => `<path fill="#fff" d="M${p.map(([x, y]) => `${x} ${y}`).join("L")}Z"/>`).join("");
  const svg = `<svg xmlns="http://www.w3.org/2000/svg" width="${w}" height="${h}" viewBox="0 0 ${w} ${h}"><rect width="${w}" height="${h}" fill="#000"/>${paths}</svg>`;
  return new Uint8Array(await sharp(Buffer.from(svg)).extractChannel(0).blur(FEATHER).raw().toBuffer());
}

/**
 * A model's session: kept in `keep` (a Map, a clip's frames reuse it: loading BiRefNet takes seconds) or, without
 * one, released once `fn` has run.
 */
async function withSession(ort, file, keep, fn) {
  const s = keep?.get(file) || await ort.InferenceSession.create(file, SESSION);
  if (keep) keep.set(file, s);
  try { return await fn(s); } finally { if (!keep) await s.release(); }
}

/** One model run on an RGB picture (w x h), ImageNet-normalised: the first output tensor. */
async function infer(ort, file, rgb, w, h, keep = null) {
  const n = w * h, x = new Float32Array(3 * n);
  for (let i = 0; i < n; i++) for (let c = 0; c < 3; c++) x[c * n + i] = (rgb[i * 3 + c] / 255 - MEAN[c]) / STD[c];
  return withSession(ort, file, keep, async (s) => (await s.run({ [s.inputNames[0]]: new ort.Tensor("float32", x, [1, 3, h, w]) }))[s.outputNames[0]]);
}

/** A 1-channel buffer resized (linear: a matte or a depth map must not ring; sharp hands back 3 channels unless told). */
const resize1 = async (sharp, buf, w, h, W, H) => new Uint8Array(await sharp(Buffer.from(buf), { raw: { width: w, height: h, channels: 1 } }).resize(W, H, { fit: "fill", kernel: "linear" }).extractChannel(0).raw().toBuffer());

/** The model's matte: the region (the whole photo, or the box with 15 % of context round it) at 1024 px, back at its size. */
async function modelMatte(sharp, ort, file, rgb, w, h, box, keep = null) {
  let [x, y, bw, bh] = [0, 0, w, h];
  if (box) {
    const m = 0.15 * Math.max(box[2], box[3]);
    x = Math.max(0, Math.floor(box[0] - m)); y = Math.max(0, Math.floor(box[1] - m));
    bw = Math.min(w, Math.ceil(box[0] + box[2] + m)) - x; bh = Math.min(h, Math.ceil(box[1] + box[3] + m)) - y;
    if (bw < 16 || bh < 16) fail(`--box ${box.join(",")} is not on the photo (${w}x${h})`);
  }
  const S = MODELS.subject.side;
  const input = await sharp(Buffer.from(rgb), { raw: { width: w, height: h, channels: 3 } }).extract({ left: x, top: y, width: bw, height: bh }).resize(S, S, { fit: "fill" }).raw().toBuffer();
  const out = await infer(ort, file, input, S, S, keep);
  const m8 = Uint8Array.from(out.data, (v) => Math.round(255 / (1 + Math.exp(-v)))); // (logits)
  const back = await resize1(sharp, m8, S, S, bw, bh);
  const matte = new Uint8Array(w * h);
  for (let r = 0; r < bh; r++) matte.set(back.subarray(r * bw, (r + 1) * bw), (y + r) * w + x);
  return matte;
}

/**
 * A part's matte: its box with PART_CONTEXT of context round it, the longer side at 1024 px, through MobileSAM's encoder,
 * then SAM's decoder prompted by the box (its corners, labels 2 and 3), or by `point` [x, y] on the thing (label 1) over
 * the whole picture; the mask's logits as alpha, at the photo's size.
 */
async function partMatte(sharp, ort, [encFile, decFile], rgb, w, h, box, keep = null, point = null) {
  if (point) box = [0, 0, w, h];
  const m = point ? 0 : PART_CONTEXT * Math.max(box[2], box[3]);
  const x = Math.max(0, Math.floor(box[0] - m)), y = Math.max(0, Math.floor(box[1] - m));
  const bw = Math.min(w, Math.ceil(box[0] + box[2] + m)) - x, bh = Math.min(h, Math.ceil(box[1] + box[3] + m)) - y;
  if (bw < 16 || bh < 16 || box[0] >= w || box[1] >= h) fail(`--part ${box.join(",")} is not on the photo (${w}x${h})`);
  const s = MODELS.partEncoder.side / Math.max(bw, bh), sw = Math.round(bw * s), sh = Math.round(bh * s);
  const input = await sharp(Buffer.from(rgb), { raw: { width: w, height: h, channels: 3 } }).extract({ left: x, top: y, width: bw, height: bh }).resize(sw, sh, { fit: "fill" }).raw().toBuffer();
  const T = (data, dims) => new ort.Tensor("float32", data, dims);
  // (the encoder takes 0-255 pixels, height x width x 3, and normalises and pads them itself)
  const emb = await withSession(ort, encFile, keep, async (enc) => (await enc.run({ [enc.inputNames[0]]: T(Float32Array.from(input), [sh, sw, 3]) }))[enc.outputNames[0]]);
  // (a point is label 1, with SAM's padding point (label -1) where no box is given)
  const prompt = point ? [[point[0] - x, point[1] - y, 0, 0].map((v) => v * s), [1, -1]]
    : [[Math.max(0, box[0] - x), Math.max(0, box[1] - y), Math.min(bw, box[0] + box[2] - x), Math.min(bh, box[1] + box[3] - y)].map((v) => v * s), [2, 3]];
  const out = await withSession(ort, decFile, keep, async (dec) => (await dec.run({ image_embeddings: emb, point_coords: T(Float32Array.from(prompt[0]), [1, 2, 2]), point_labels: T(Float32Array.from(prompt[1]), [1, 2]), mask_input: T(new Float32Array(256 * 256), [1, 1, 256, 256]), has_mask_input: T(Float32Array.from([0]), [1]), orig_im_size: T(Float32Array.from([bh, bw]), [2]) })).masks);
  // (logits at the region's own size: a steep sigmoid keeps the edge about a pixel soft)
  const matte = new Uint8Array(w * h);
  for (let r = 0; r < bh; r++) for (let c = 0; c < bw; c++) matte[(y + r) * w + x + c] = Math.round(255 / (1 + Math.exp(-2 * out.data[r * bw + c])));
  return matte;
}

/** The share of the matte (alpha >= 128) inside `box` grown by PART_PAD of its longer side. */
function insideShare(matte, w, h, box) {
  const p = PART_PAD * Math.max(box[2], box[3]);
  const x0 = box[0] - p, y0 = box[1] - p, x1 = box[0] + box[2] + p, y1 = box[1] + box[3] + p;
  let n = 0, inside = 0;
  for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) {
    if (matte[y * w + x] < 128) continue;
    n++;
    if (x >= x0 && x < x1 && y >= y0 && y < y1) inside++;
  }
  return n ? inside / n : 0;
}

/**
 * The model's depth: short side 518 px and long side at most twice that (its time grows with the square of its patches:
 * a panorama at 518 px tall took minutes), in multiples of 14 (its patch), stretched to 0..255 near-white, back at the
 * photo's size.
 */
async function modelDepth(sharp, ort, file, rgb, w, h) {
  const k = Math.min(MODELS.depth.side / Math.min(w, h), (2 * MODELS.depth.side) / Math.max(w, h));
  const dw = Math.max(14, Math.round((w * k) / 14) * 14), dh = Math.max(14, Math.round((h * k) / 14) * 14);
  const input = await sharp(Buffer.from(rgb), { raw: { width: w, height: h, channels: 3 } }).resize(dw, dh, { fit: "fill" }).raw().toBuffer();
  const out = await infer(ort, file, input, dw, dh);
  const [oh, ow] = out.dims.slice(-2);
  let lo = Infinity, hi = -Infinity;
  for (const v of out.data) { if (v < lo) lo = v; if (v > hi) hi = v; }
  const g = Uint8Array.from(out.data, (v) => Math.round((255 * (v - lo)) / (hi - lo || 1)));
  return resize1(sharp, g, ow, oh, w, h);
}

/** No depth model: the ground nearer as it comes down the frame (0.15 at the top to 0.6 at the foot), the subject nearest. */
function priorDepth(matte, w, h) {
  const g = new Uint8Array(w * h);
  for (let y = 0; y < h; y++) {
    const base = Math.round(255 * (0.15 + (0.45 * y) / Math.max(1, h - 1)));
    for (let x = 0; x < w; x++) g[y * w + x] = Math.max(base, matte[y * w + x]);
  }
  return g;
}

/** Where the subject is (alpha >= 128): its box, weighted centre, share of the picture, and the edges it touches. */
function measure(matte, w, h) {
  let n = 0, sx = 0, sy = 0, sum = 0, x0 = w, y0 = h, x1 = -1, y1 = -1;
  for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) {
    const v = matte[y * w + x];
    sum += v;
    if (v < 128) continue;
    n++; sx += x; sy += y;
    if (x < x0) x0 = x; if (x > x1) x1 = x; if (y < y0) y0 = y; if (y > y1) y1 = y;
  }
  const touches = n ? [["top", y0 === 0], ["bottom", y1 === h - 1], ["left", x0 === 0], ["right", x1 === w - 1]].filter(([, t]) => t).map(([e]) => e) : [];
  const r3 = (v) => Math.round(v * 1000) / 1000;
  return { area: r3(sum / 255 / (w * h)), box: n ? [x0, y0, x1 - x0 + 1, y1 - y0 + 1] : null, centre: n ? [Math.round(sx / n), Math.round(sy / n)] : null, touches };
}

/**
 * The ground a picture stands on, fitted from its depth map (near white, 0..255, w x h): on a level ground the model's
 * relative inverse depth falls linearly with the screen row to the horizon, so the median background depth of each row
 * of the lower 60 % (rows where the subject, matte >= 8, leaves a fifth of the row free) is fitted by least squares,
 * d = a y + b, and the horizon is the row where d reaches the map's far end (0). { horizon (source px), slope (depth over
 * the picture's height), fit (r squared) }, or null when the rows do not fall toward the camera (a wall, a sky, a top-down shot).
 */
function fitGround(depth, w, h, matte = null) {
  const step = Math.max(1, Math.floor(h / 240)), xs = Math.max(1, Math.floor(w / 240)), cols = Math.ceil(w / xs), ys = [], ds = [];
  for (let y = Math.floor(0.4 * h); y < h; y += step) {
    const row = [];
    for (let x = 0; x < w; x += xs) if (!matte || matte[y * w + x] < 8) row.push(depth[y * w + x] / 255);
    if (row.length < 0.2 * cols) continue;
    row.sort((a, b) => a - b);
    ys.push(y); ds.push(row[row.length >> 1]);
  }
  if (ys.length < 8) return null;
  const n = ys.length, my = ys.reduce((a, v) => a + v, 0) / n, md = ds.reduce((a, v) => a + v, 0) / n;
  let sxy = 0, sxx = 0, syy = 0;
  for (let i = 0; i < n; i++) { sxy += (ys[i] - my) * (ds[i] - md); sxx += (ys[i] - my) ** 2; syy += (ds[i] - md) ** 2; }
  const a = sxy / sxx, b = md - a * my, fit = syy ? (sxy * sxy) / (sxx * syy) : 0;
  if (!(a > 0) || fit < 0.5) return null;
  return { horizon: Math.round(-b / a), slope: Math.round(a * h * 1000) / 1000, fit: Math.round(fit * 1000) / 1000 };
}

/** <name>.ground.json beside a depth map (the engine's loadGround reads it), or the stale one removed when no ground fits. */
function writeGround(file, ground, depthFile) {
  if (!ground) { fs.rmSync(file, { force: true }); return; }
  const how = "the median background depth of each row of the lower 60 %, fitted linear in the row (inverse depth on a level ground); the horizon where it reaches the far end";
  fs.writeFileSync(file, `${JSON.stringify({ ...ground, depth: path.basename(depthFile), how }, null, 1)}\n`);
}

/** The depth map's mean under the subject and under the background (0..1), and its spread. */
function depthStats(depth, matte) {
  let s = 0, ns = 0, b = 0, nb = 0, all = 0, sq = 0;
  for (let i = 0; i < depth.length; i++) {
    const d = depth[i] / 255;
    all += d; sq += d * d;
    if (matte[i] >= 128) { s += d; ns++; } else if (matte[i] < 8) { b += d; nb++; }
  }
  const mean = all / depth.length, r3 = (v) => Math.round(v * 1000) / 1000;
  return { subject: ns ? r3(s / ns) : null, background: nb ? r3(b / nb) : null, std: r3(Math.sqrt(Math.max(0, sq / depth.length - mean * mean))) };
}

// ---------------------------------------------------------------- the run

/**
 * Lifts the photo `argv` names in the workspace `workspace`, with the models in `library`; returns {status, out}
 * (0 written, 1 written but a check failed or nothing could be cut; refusals throw with .refused).
 */
async function run(argv, { workspace = process.env.FACTORY_WORKSPACE || process.cwd(), library = LIBRARY, ort = null, budget, person = true } = {}) {
  const ws = realOr(workspace);
  if (!ws) fail("no workspace");
  const ask = parse(argv);
  const src = sourceOf(ask.src, ws);
  const name = path.basename(src).replace(/\.[^.]+$/, "");
  const dir = path.dirname(src);
  for (const d of [path.join(ws, "out"), path.join(ws, "out", "lift")]) { const r = realOr(d); if (r && !inside(r, ws)) fail(`${path.relative(ws, d)} leaves the workspace`); }
  fs.mkdirSync(path.join(ws, "out", "lift"), { recursive: true });
  if (VIDEO.test(src) !== Boolean(ask.seconds)) fail("--seconds goes with a video file (public/media/<clip>.mp4 --at <s> --seconds <n>), and a video file needs it");
  if (VIDEO.test(src)) {
    if (ask.track || ask.follow || ask.camera || ask.flow) fail("a video file is cut out (--box, --point or --part); to track one, cut its frames into public/media/<clip>/ first");
    // (its stretch as frames, public/media/<clip>-<first frame>/, on the 30 fps grid every page plays it on; the subject read on its first)
    const at = Math.round(ask.at * 30) / 30, frames = path.join(dir, `${name}-${Math.round(at * 30)}`);
    if (fs.existsSync(frames) && (fs.lstatSync(frames).isSymbolicLink() || !fs.lstatSync(frames).isDirectory())) fail(`${path.basename(frames)} is a link or a file: delete it, then lift again`);
    require("../cleanup").removeTree(frames);
    fs.mkdirSync(frames);
    require("./media").ffmpeg(["-ss", at.toFixed(4), "-i", src, "-t", ask.seconds.toFixed(4), "-an", "-vf", "fps=30", "-q:v", "2", path.join(frames, "%04d.jpg")], { timeoutMs: 5 * 60 * 1000 });
    fs.writeFileSync(path.join(frames, "fps.txt"), "30");
    return require("./clipMatte").runClip({ ...ask, at: 0, from: at }, frames, ws, { library, ort, ...(budget ? { budget } : {}) });
  }
  if (fs.statSync(src).isDirectory()) return require("./clipMatte").runClip(ask, src, ws, { library, ort, ...(budget ? { budget } : {}) });
  if (ask.track || ask.follow || ask.camera || ask.flow || ask.as || ask.at) fail("--track, --follow, --camera, --flow, --as and --at are for a clip (a folder of its frames in public/media/), not a photo");
  const files = {
    cut: target(path.join(dir, `${name}.cut.png`), ws), plate: target(path.join(dir, `${name}.plate.png`), ws),
    depth: target(path.join(dir, `${name}.depth.png`), ws), json: target(path.join(dir, `${name}.lift.json`), ws), ground: target(path.join(dir, `${name}.ground.json`), ws),
    sheet: target(path.join(ws, "out", "lift", `${name}.jpg`), ws),
  };
  const have = available(library);
  if ((ask.part || ask.point) && !(have.runtime && have.part)) {
    return { status: 1, out: `liftguard: no part model on this machine (${have.runtime ? `${MODELS.partEncoder.rel} and ${MODELS.partDecoder.rel} are not both in the library` : "onnxruntime-node does not load here"}): trace the part by hand, --poly "x,y x,y ..." in source px (look at the photo first)` };
  }
  const sharp = require("sharp");
  // (read as bytes: sharp handed a path keeps the file open on Windows, so the next photo downloaded under its name
  // could not be written, ffmpeg's "Could not open file")
  const bytes = fs.readFileSync(src);
  let meta;
  try { meta = await sharp(bytes).metadata(); } catch (e) { fail(`${path.basename(src)} is not a picture sharp can read (${String(e.message).slice(0, 80)})`); }
  if (!meta.width || !meta.height || meta.width * meta.height > MAX_PIXELS) fail(`${path.basename(src)} is ${meta.width}x${meta.height}: at most ${MAX_PIXELS / 1e6} MP`);
  // (upright as Chrome shows it: the engine decodes the photo with its EXIF orientation applied)
  const { data: rgba, info } = await sharp(bytes).rotate().ensureAlpha().raw().toBuffer({ resolveWithObject: true });
  const { width: w, height: h } = info;
  if (w < 32 || h < 32) fail(`${path.basename(src)} is ${w}x${h}: too small to lift`);
  const n = w * h;
  const rgb = new Uint8Array(n * 3), srcAlpha = new Uint8Array(n);
  for (let i = 0; i < n; i++) { rgb[i * 3] = rgba[i * 4]; rgb[i * 3 + 1] = rgba[i * 4 + 1]; rgb[i * 3 + 2] = rgba[i * 4 + 2]; srcAlpha[i] = rgba[i * 4 + 3]; }
  // (a picture that came cut out, a transparent PNG off a cut-out site: its own alpha is the matte, never re-cut;
  // --box, --poly or --part still cut it afresh)
  let clear = 0;
  for (let i = 0; i < n; i++) clear += srcAlpha[i] < 128;
  const own = !ask.polys.length && !ask.part && !ask.point && !ask.box && clear / n >= OWN_ALPHA && clear / n <= 1 - OWN_ALPHA;
  if (!own && !ask.polys.length && !ask.part && !ask.point && !(have.runtime && have.subject)) {
    return { status: 1, out: `liftguard: no subject model on this machine (${have.runtime ? `${MODELS.subject.rel} is not in the library` : "onnxruntime-node does not load here"}): trace the subject by hand, --poly "x,y x,y ..." in source px (look at the photo first)` };
  }
  const ms = {};
  const timed = async (k, fn) => { const t = Date.now(); const v = await fn(); ms[k] = Date.now() - t; return v; };
  ort = ort || (have.runtime && (have.subject || have.depth || have.part) ? require("onnxruntime-node") : null);

  // the matte: by hand, or the model's, cleared of stray islands
  let matte, parts = ask.polys.length, main = 1;
  if (ask.polys.length) matte = await timed("cut", () => polyMatte(sharp, w, h, ask.polys));
  else if (own) { matte = srcAlpha; parts = 1; }
  else if (ask.part || ask.point) ({ matte, parts, main } = keepMain(await timed("cut", () => partMatte(sharp, ort, have.part, rgb, w, h, ask.part, null, ask.point)), w, h));
  else ({ matte, parts, main } = keepMain(await timed("cut", () => modelMatte(sharp, ort, have.subject, rgb, w, h, ask.box)), w, h));
  // a box that holds a person keeps only the person: the model's matte ANDed with the person mask (a talking head's cut took the
  // cereal boxes behind them), the mask grown PERSON_GROW cells so hair and a raised hand keep their edge
  // (`person` false: a drawn character or mascot (lib/house.js), whose figure the selfie model reads as a narrow person)
  if (person && !own && !ask.polys.length && !ask.part && !ask.point) matte = await timed("person", async () => andPerson(matte, w, h, src));
  // (its own alpha is the edge its maker drew: kept as it is, never shrunk)
  const cutAlpha = own ? new Uint8Array(n).fill(255) : morph(matte, w, h, 1, false);
  // the hole: the matte grown by ~0.4 % of the diagonal, so none of the subject's edge is averaged into the fill
  const grow = Math.max(4, Math.round(0.004 * Math.hypot(w, h)));
  const hole = morph(matte, w, h, grow, true);
  const known = Float32Array.from(hole, (v) => (v < 4 ? 1 : 1 - v / 255));
  let grain = null;
  const fill = await timed("plate", () => { const f = pushPull(rgb, known, w, h); grain = grainFill(rgb, known, f, w, h); return f; });
  const depth = have.runtime && have.depth ? await timed("depth", () => modelDepth(sharp, ort, have.depth, rgb, w, h)) : priorDepth(matte, w, h);

  const pc = meta.hasAlpha ? 4 : 3;
  const cut = Buffer.alloc(n * 4), plate = Buffer.alloc(n * pc);
  // the cut's soft edge in the subject's own colour, the old ground's spill taken out (the clip gate's blur-fusion
  // foreground estimate): drawn on any new plate it carries no rim of the old one
  const cutA = Uint8Array.from(cutAlpha, (v, i) => Math.round((v * srcAlpha[i]) / 255)), fg = require("./clipMatte").foreground(rgb, cutA, w, h);
  for (let i = 0; i < n; i++) {
    for (let c = 0; c < 3; c++) plate[i * pc + c] = Math.round(fill[i * 3 + c]);
    if (meta.hasAlpha) plate[i * 4 + 3] = srcAlpha[i];
    const a = cutA[i];
    if (!a) continue; // (no colour under nothing: the cut compresses to the subject alone)
    for (let c = 0; c < 3; c++) cut[i * 4 + c] = a < 255 ? fg[i * 3 + c] : rgb[i * 3 + c];
    cut[i * 4 + 3] = a;
  }
  const raw = (buf, channels) => sharp(buf, { raw: { width: w, height: h, channels } });
  const png = { compressionLevel: 9, adaptiveFiltering: false };
  fs.writeFileSync(files.cut, await raw(cut, 4).png(png).toBuffer());
  fs.writeFileSync(files.plate, await raw(plate, meta.hasAlpha ? 4 : 3).png(png).toBuffer());
  fs.writeFileSync(files.depth, await raw(Buffer.from(depth), 1).toColourspace("b-w").png(png).toBuffer());
  // (the ground integrate lays shadows on; only from the model's depth: the guess's ground is its own assumption)
  const ground = have.runtime && have.depth ? fitGround(depth, w, h, matte) : null;
  writeGround(files.ground, ground, files.depth);

  const where = measure(matte, w, h);
  const deep = depthStats(depth, matte);
  const lift = {
    source: path.basename(src), width: w, height: h,
    cut: { how: ask.polys.length ? "hand polygons" : own ? OWN_HOW : ask.part || ask.point ? MODELS.partDecoder.name : MODELS.subject.name, ...(ask.box ? { within: ask.box } : {}), ...(ask.point ? { point: ask.point } : {}), ...(ask.part ? { part: ask.part, inside: Math.round(insideShare(matte, w, h, ask.part) * 1000) / 1000 } : {}), ...where, parts, main: Math.round(main * 1000) / 1000 },
    plate: { how: "push-pull fill", hole: measure(hole, w, h).area, ...(grain ? { grain: grain.map((v) => Math.round(v * 100) / 100) } : {}) },
    depth: { how: have.runtime && have.depth ? MODELS.depth.name : "ground-plane guess (no depth model): lower is nearer, the subject nearest", near: "white", ...deep },
    ground: ground || "none fitted (no depth model, or the picture's lower rows do not fall toward the camera)",
  };
  fs.writeFileSync(files.json, `${JSON.stringify(lift, null, 1)}\n`);

  // the sheet to look at: the cut over magenta (a rim of old background shows on it), the plate, the depth
  const ph = 640, pw = Math.max(1, Math.round((w * ph) / h));
  const small = (img) => img.resize(pw, ph, { fit: "fill" }).png().toBuffer();
  const panels = [await small(raw(cut, 4).flatten({ background: "#d4209c" })), await small(raw(plate, pc)), await small(raw(Buffer.from(depth), 1))];
  fs.writeFileSync(files.sheet, await sharp({ create: { width: pw * 3, height: ph, channels: 3, background: "#000" } }).composite(panels.map((input, k) => ({ input, left: k * pw, top: 0 }))).jpeg({ quality: 85 }).toBuffer());

  // the checks: a matte that is not one subject, a subject cut off by the frame, a flat depth map
  const problems = [], notes = [];
  if (!where.box) problems.push("the matte is empty: nothing was cut");
  else if (ask.part) {
    // (a part is measured against its own box, not the photo: a gauge is 1 % of a machine's photo and still whole)
    const boxArea = ask.part[2] * ask.part[3], fills = (where.area * w * h) / boxArea;
    if (fills < 0.05) problems.push(`the part's matte fills ${Math.round(fills * 100)} % of its box: nothing of the part was found there; give its box again, tighter, or trace it with --poly`);
    else if (lift.cut.inside < PART_INSIDE) problems.push(`only ${Math.round(lift.cut.inside * 100)} % of the part's matte is in its box: it took what the part is attached to or stands on; give a tighter box, or trace it with --poly`);
  } else if (!ask.polys.length && !own && where.area < 0.02) problems.push(`the matte covers ${Math.round(where.area * 100)} % of the photo (a subject is 2 % or more): narrow it with --box round the subject, or trace it with --poly`);
  // (a product or a logo shot tight fills most of its photo and is still one subject: LOOK at the sheet)
  else if (!ask.polys.length && !own && where.area > 0.85) notes.push(`the matte covers ${Math.round(where.area * 100)} % of the photo: a subject shot tight, or the background taken with it; if the sheet shows background in the cut, narrow it with --box or trace it with --poly`);
  if (!ask.polys.length && !own && where.box && main < 0.85) notes.push(`the matte is in ${parts} pieces (the largest is ${Math.round(main * 100)} % of it): several subjects, or one cut in two; ${ask.part ? "a tighter --part box" : "--box the one you want"}`);
  if (where.touches.length >= 3) notes.push(`the subject runs off ${where.touches.join(", ")}: it is cut off by the frame, so it cannot fly whole`);
  if (deep.std < 0.05) notes.push(`the depth map is nearly flat (spread ${deep.std}): a parallax read from it moves the photo as one sheet`);
  const rel = (f) => path.relative(ws, f).split(path.sep).join("/");
  const said = [
    `liftguard: ${rel(files.cut)}, ${rel(files.plate)}, ${rel(files.depth)} (${w}x${h}, the photo's own size: draw each with the photo's View) and ${rel(files.json)}; LOOK at ${rel(files.sheet)}`,
    `  subject (${lift.cut.how}): ${Math.round(where.area * 100)} % of the photo, box ${where.box ? where.box.join(",") : "none"}, centre ${where.centre ? where.centre.join(",") : "none"}; depth (${have.runtime && have.depth ? "model" : "guess"}): subject ${deep.subject}, background ${deep.background}; ${Object.entries(ms).map(([k, v]) => `${k} ${(v / 1000).toFixed(1)} s`).join(", ")}`,
    ...notes.map((x) => `  note: ${x}`), ...problems.map((x) => `  check failed: ${x}`),
  ];
  return { status: problems.length ? 1 : 0, out: said.join("\n") };
}

async function main() {
  let r;
  try {
    r = await run(process.argv.slice(2));
  } catch (e) {
    console.error(e.refused ? `liftguard refused: ${e.message}` : `liftguard: ${e.message}`);
    process.exit(e.refused ? 2 : 1);
  }
  console.log(r.out);
  process.exit(r.status);
}


/**
 * The depth map beside the photo `src` (<name>.depth.png, near white, at its size), as the lift writes one, without a cut:
 * a kit shapes its lines on it. Returns its path, or null where the depth model cannot run here.
 */
async function depthBeside(src, { library = LIBRARY, ort = null } = {}) {
  const have = available(library);
  if (!have.runtime || !have.depth) return null;
  const sharp = require("sharp");
  const { data, info } = await sharp(fs.readFileSync(src)).rotate().ensureAlpha().raw().toBuffer({ resolveWithObject: true });
  const { width: w, height: h } = info, rgb = new Uint8Array(w * h * 3);
  for (let i = 0; i < w * h; i++) { rgb[i * 3] = data[i * 4]; rgb[i * 3 + 1] = data[i * 4 + 1]; rgb[i * 3 + 2] = data[i * 4 + 2]; }
  const depth = await modelDepth(sharp, ort || require("onnxruntime-node"), have.depth, rgb, w, h);
  const to = path.join(path.dirname(src), `${path.basename(src).replace(/\.[^.]+$/, "")}.depth.png`);
  fs.writeFileSync(to, await sharp(Buffer.from(depth), { raw: { width: w, height: h, channels: 1 } }).toColourspace("b-w").png().toBuffer());
  writeGround(to.replace(/\.depth\.png$/, ".ground.json"), fitGround(depth, w, h), to);
  return to;
}

/**
 * The sharpest of a folder of frames (the most fine detail: the variance of a Laplacian over its grey, 320 px wide),
 * at most 24 of them looked at, evenly through it; null for none.
 */
async function clearestFrame(folder) {
  const sharp = require("sharp");
  const files = fs.readdirSync(folder).filter((f) => /\.(jpe?g|png)$/i.test(f)).sort();
  const step = Math.max(1, Math.floor(files.length / 24));
  let best = null, bestV = -1;
  for (let i = 0; i < files.length; i += step) {
    const file = path.join(folder, files[i]);
    const { data } = await sharp(file).greyscale().resize(320).convolve({ width: 3, height: 3, kernel: [0, 1, 0, 1, -4, 1, 0, 1, 0], offset: 128 }).raw().toBuffer({ resolveWithObject: true });
    let s = 0, s2 = 0;
    for (const v of data) { s += v; s2 += v * v; }
    const v = s2 / data.length - (s / data.length) ** 2;
    if (v > bestV) { bestV = v; best = file; }
  }
  return best;
}

/**
 * A clip's still beside its folder of frames (<folder>.still.jpg: its sharpest frame) with the still's depth map, so a
 * kit that shapes its lines on depth (the engraving) draws the subject from it as from a photo, never from the moving
 * blur. Remade when a frame is newer than the still (the clip cut again). The plates and the film agent's ffmpeg gate
 * both make it here, so a bench measures what a reel does. Returns the still's path, or null for a folder with no frames.
 */
async function clipStill(folder, { library = LIBRARY, ort = null } = {}) {
  const to = `${folder}.still.jpg`, frames = fs.readdirSync(folder).filter((f) => /\.(jpe?g|png)$/i.test(f));
  if (!frames.length) return null;
  const newest = Math.max(...frames.map((f) => fs.statSync(path.join(folder, f)).mtimeMs));
  if (fs.existsSync(to) && fs.statSync(to).mtimeMs >= newest) return to;
  // (written, not copied: a copy keeps its frame's older time on Windows and would be remade on every call)
  fs.writeFileSync(to, fs.readFileSync(await clearestFrame(folder)));
  fs.rmSync(`${folder}.still.depth.png`, { force: true });
  await depthBeside(to, { library, ort });
  return to;
}

// A person mask is MASK cells a side (lib/util/person.js); the matte keeps what lies within PERSON_GROW cells of it, or under it, when
// the matte holds at least PERSON_SHARE of the person (a matte that leaked half the room still holds the person; a product cut-out
// with someone behind it does not). Measured on real photos: 2 cells clipped a hand held out sideways, 3 keep it.
const PERSON_GROW = 3, PERSON_SHARE = 0.5;

/**
 * `matte` (w x h, 0-255) kept to where a person is, when the photo `src` shows one under the matte (person.js reads it, a few ms);
 * the matte as it was for no person, no model, or a person the matte mostly leaves out.
 */
function andPerson(matte, w, h, src) {
  const person = require("./person");
  const m = person.available() ? person.masks(src, { every: 1 }) : null;
  if (!m?.data?.length) return matte;
  const S = m.size, d = m.data[0];
  let on = 0, held = 0;
  for (let y = 0; y < S; y++) for (let x = 0; x < S; x++) if (d[y * S + x]) { on++; held += matte[Math.min(h - 1, Math.floor(((y + 0.5) * h) / S)) * w + Math.min(w - 1, Math.floor(((x + 0.5) * w) / S))] >= 128; }
  if (!on || held / on < PERSON_SHARE) return matte;
  const grown = new Uint8Array(S * S);
  for (let y = 0; y < S; y++) for (let x = 0; x < S; x++) if (d[y * S + x]) for (let j = Math.max(0, y - PERSON_GROW); j <= Math.min(S - 1, y + PERSON_GROW); j++) for (let i = Math.max(0, x - PERSON_GROW); i <= Math.min(S - 1, x + PERSON_GROW); i++) grown[j * S + i] = 1;
  // (and everything under it: the selfie model reads heads and shoulders, and drops the legs of a whole figure, which hang below them;
  // a leak sits beside a person, never under them)
  for (let y = 1; y < S; y++) for (let x = 0; x < S; x++) if (grown[(y - 1) * S + x]) grown[y * S + x] = 1;
  const out = new Uint8Array(matte.length);
  for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) if (grown[Math.min(S - 1, Math.floor((y * S) / h)) * S + Math.min(S - 1, Math.floor((x * S) / w))]) out[y * w + x] = matte[y * w + x];
  return out;
}

// The leak read: a lifted subject's edge band (EDGE_PX px inside its matte's edge, at LEAK_SIDE) whose colour is the plate's own
// colour within LEAK_DIST (RGB) took its background with it.
const EDGE_PX = 3, LEAK_SIDE = 512, LEAK_DIST = 24;

/**
 * The share of the cut-out `cut` (<name>.cut.png) whose edge band is the colour of its plate (<name>.plate.png) at the same
 * place, and the band's size: { band, leak } or null when either cannot be read. No model, a few ms.
 */
function leakOf(cut, plate) {
  const { ffmpegBytes, probe } = require("./media");
  const { width, height } = probe(cut);
  if (!width || !height) return null;
  const k = Math.min(1, LEAK_SIDE / Math.max(width, height)), w = Math.max(8, Math.round(width * k)), h = Math.max(8, Math.round(height * k));
  let a, b;
  try {
    a = ffmpegBytes(["-i", cut, "-vf", `scale=${w}:${h}:flags=area`, "-pix_fmt", "rgba", "-f", "rawvideo", "-"]);
    b = ffmpegBytes(["-i", plate, "-vf", `scale=${w}:${h}:flags=area`, "-pix_fmt", "rgb24", "-f", "rawvideo", "-"]);
  } catch { return null; }
  if (a.length < w * h * 4 || b.length < w * h * 3) return null;
  const opaque = new Uint8Array(w * h);
  for (let i = 0; i < w * h; i++) opaque[i] = a[i * 4 + 3] >= 200 ? 1 : 0;
  let band = 0, leak = 0;
  for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) {
    const i = y * w + x;
    if (!opaque[i]) continue;
    let edge = false;
    for (let j = Math.max(0, y - EDGE_PX); j <= Math.min(h - 1, y + EDGE_PX) && !edge; j++) for (let q = Math.max(0, x - EDGE_PX); q <= Math.min(w - 1, x + EDGE_PX); q++) if (!opaque[j * w + q]) { edge = true; break; }
    if (!edge) continue;
    band++;
    if (Math.hypot(a[i * 4] - b[i * 3], a[i * 4 + 1] - b[i * 3 + 1], a[i * 4 + 2] - b[i * 3 + 2]) < LEAK_DIST) leak++;
  }
  return band ? { band, leak: leak / band } : null;
}

module.exports = { USAGE, run, parse, available, depthBeside, fitGround, clearestFrame, clipStill, pushPull, grainOf, grainFill, MODELS, // (and for the clip gate, lib/util/clipMatte.js)
  modelMatte, partMatte, keepMain, morph, measure, target, fail, inside, realOr, andPerson, leakOf };

// (after the exports: the clip gate, clipMatte.js, requires this file back as it runs)
if (require.main === module) main();
