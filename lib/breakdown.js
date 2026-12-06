/**
 * A film's moment breakdown: every notable moment of a reel (each transition, each entrance, exit or move of a
 * main element, each camera move, each type reveal, each sound hit or music edit), each measured from the film's
 * own frames and sound at its own frame rate, so a moment can be rebuilt: how it moved (per-frame values, the
 * ease, duration, stagger, overshoot, blur), the style traits the pixels show (on twos, boil, smear, flash, strobe,
 * parallax, spring) and the sound on it to the millisecond. The owner's naming (scripts/gold-naming.js name) then names, per measured moment, what numbers
 * cannot: the technique and how it is built (layers, masks, drawn or captured, how a transition is made), the styles,
 * and what each sound is: the sound heard on this machine (lib/hearing.js: Demucs stems, every onset to the ms, CLAP's
 * word on each hit) and Claude reading each moment's frames and sound strip. Every number and every time is measured
 * here; every name is pinned to a measured moment by its id, and a sound named with no measured onset near is dropped.
 *
 * The file is `breakdown.json` beside a gold reel's motion.json (our own measurement and words: it ships like
 * motion.json). motion.json stays the reel's rhythm print (lib/motionPrint.js); this is its moments.
 *
 *   { v: 3, fps, seconds, size: [w, h] (the source's), measured (the date), heard (who named it: "claude+clap"; "" before name),
 *     moments: [{
 *       id ("m1", "m2"... in time order), at: [from, to] (s), frames: [first, last] (the source's frame numbers;
 *       frame n shows the time n / fps, and a value per frame is the change from frame n - 1 to frame n, so a cut
 *       "at" t lands on frame round(t * fps + 0.5): the first frame of the new shot),
 *       kind (what the measure saw: "cut" | "swap" (part of the frame cut, a word card's word) | "camera" | "move" |
 *             "appear" | "flash" | "sound"),
 *       box: [x0, y0, x1, y1] (where on the frame, shares of it; the whole frame for a cut or a camera),
 *       family (named: the technique family, "camera whip-spin through a hard cut"),
 *       technique: [ids of library/craft/techniques.json, or "new: <name>"] (named),
 *       construction: { layers: [front to back], masks, drawn: [...], captured: [...], transition } (named),
 *       filmed: true (a person on camera fills a share of its frames: footage, a talking head; absent otherwise),
 *       motion: [{ part: "frame" (the camera: the whole picture) | "element" | "subject" (a person on camera moving on
 *                  their own, never a designed move: a gesture, a lean, a head turn, the camera's read of them; found
 *                  by lib/util/person.js, which finds people only: a hand alone in shot, an animal or a car stays
 *                  "element"),
 *                  kind: "pan" | "roll" | "zoom" | "travel" | "scale" | "turn" | "reveal",
 *                  per_frame: [...] (what it moves each frame), unit ("px/frame" at the source's size, "deg/frame",
 *                  "%/frame" of its size, "share/frame" of a reveal's whole change; signs: a roll or a turn above 0
 *                  is clockwise on screen, a zoom or a scale above 0 grows the picture (a push in), below 0 shrinks it
 *                  (a pull back); a pan or a travel is a speed, its heading in dir), dir (a pan's or a travel's
 *                  heading, deg: 0 right, 90 down), total,
 *                  ease (a key of EASES: the named curve that fits best), fit (its RMS error, 0 = exact),
 *                  factor (the mean ratio of each frame's speed to the last while it speeds up: 1.45 is a steep
 *                  ease-in), decel (the same while it slows), frames, peak_frame (the source frame where it is
 *                  fastest), overshoot (% past where it comes to rest), stops (the unplanned stops in it: its speed falls under a tenth
 *                  of its mean part-way and it goes on the same way; 0 for a move that passes its keys at speed), settle_frames (from the peak to rest),
 *                  blur (how much sharpness it loses at its fastest, 0..1),
 *                  carried: { across_cut (t), first_frame (the source frame its first value lands on: the new
 *                  shot's first frame or two can hold still), per_frame, settle_frames } (still moving on the far side
 *                  of a cut) }],
 *       stagger: [s, ...] (the gaps between the starts of its element moves, or of its cuts and swaps in a strobe:
 *                 [0.167, 0.125] is a word on screen 4 frames, the next 3 at 24 fps), null for one,
 *       traits: { cadence (frames a drawing: 2 = on twos, 3 = on threes), boil, smear, flash ("white" | "black"),
 *                 strobe (cuts or swaps a second, when three or more land within 6 frames of each other: a word
 *                 strobe's rate), parallax, spring, ... } (measured), and styles (named: kinetic type, mask reveal, morph,
 *                 collage, liquid, glitch, chromatic, secondary motion, texture... in plain words),
 *       sound: [{ t (s, to the ms), kind, character (named: "sub hit, synthetic, no tail"), measured ("peak 60 Hz,
 *                 120 ms, -8 dB, tonal"), offset_ms (to the moment's key frame `to`; negative = before it),
 *                 to ("start" | "peak" | "cut" | "end") }],
 *       strip (the watch strip's name: lib/watch.js makes it on the machine, never in git) }],
 *     music: { drops: [[from, to]] (the low end out), entries: [t], stops: [t], named (genre, instruments, edits) },
 *     onsets: [[t, band, hz, db, tonal]] (every sound onset, for the watch tool),
 *     ease: { [ease]: count } (the measured eases of every designed move, a subject's left out: F2's ease-variety
 *           check and the judges read it),
 *     rhythm: { cuts, beats ("music": the caller's beat map | "none"), on_hit (share of cuts within 1 f of a low-end
 *               onset), hit_chance (that share by chance alone), hit_offsets_f, and with a beat map: bpm, on_beat,
 *               mean_offset_f, mean_abs_offset_f, phase_mean (0 on the beat, 0.5 on the "and"), phase_R (0..1: how
 *               consistently), cuts_per_beat, offsets_f } (lib/perception.js rhythmOf),
 *     tension: { hz (8), sound (whether the sound is in it), curve: [0..1 at hz], peaks: [{ t, height, prominence,
 *                build_s, build_slope, breath_s, breath_depth, rise_f (frames the hit takes to land), hold_s, decay_s,
 *                beat_offset_f }], picture, picture_peaks (the same from the picture alone: what a muted render is held
 *                to), flashes: [{ t, tone }], music_peaks: [{ t, kind ("drop" | "lift"), rise }] } (perception.tensionOf),
 *     look: { hz (4), at: [the look id each sample is in, or null in a transition], sigs: { [id]: lib/looks.js signature } }
 *           (a whole film's: perception.lookOf),
 *     unnamed: [ids] (named breakdowns: the moments no name reached yet, named on their own once on a later round),
 *     missed: [{ at, what }] (named: moments its namer saw that the measure did not list) }
 * A name belongs to its moment's time, not its id: a measure fix measures the film again and carryNames (scripts/gold-naming.js) moves each
 * name to the fresh moment covering most of its [t0, t1].
 *
 * measure() makes everything but the named fields (free, Node, any copy, any film: a gold reel or our own render);
 * scripts/gold-naming.js adds the names (the maintainer's tool only: a copy gets them in the craft pack); compare() scores a
 * rebuild of a moment against the original's; cueSheet() is our own film's moments, its code's log and its sound
 * cues for its judges; and lib/watch.js shows any window of any film, frame by frame with its curves, to the film
 * agent (`node <factory>/lib/watch.js <slug|file> --at a-b`).
 */
const fs = require("fs");
const path = require("path");
const klt = require("./util/klt");
const { ffmpegBytes, probe, decodePcm } = require("./util/media");
const { tileChange } = require("./motionPrint");
const person = require("./util/person");
const perception = require("./perception");

const V = 3;
// the analysis size: the long side LONG px (a 9:16 film at 180x320)
const LONG = 320;
// KLT: corners a step, the window's half size, pyramid levels (4: about 60 px a frame of travel at LONG)
const POINTS = 160, HALF = 4, LEVELS = 4;
// a point is kept when tracking it back lands within this of where it started (analysis px)
const FB = 0.8;
// a model's points agree with it within this (analysis px)
const TOL = 1.0;
// the tight tolerance (px) a still overlay is told from a slowly zooming ground with
const TIGHT = 0.35;
const r1 = (x) => Math.round(x * 10) / 10;
const r2 = (x) => Math.round(x * 100) / 100;
const r3 = (x) => Math.round(x * 1000) / 1000;

/** The analysis size of a w x h film (both even), its long side `long` px. */
function sizeOf(w, h, long = LONG) {
  if (!(w > 0 && h > 0)) return { w: 180, h: 320 };
  const even = (x) => Math.max(16, 2 * Math.round(x / 2));
  return h >= w ? { w: even((long * w) / h), h: long } : { w: long, h: even((long * h) / w) };
}

/** A film's frame rate (r_frame_rate), or 30. */
function fpsOf(file) {
  const r = require("child_process").spawnSync("ffprobe", ["-v", "error", "-select_streams", "v:0", "-show_entries", "stream=r_frame_rate", "-of", "csv=p=0", file], { encoding: "utf8", timeout: 30000, windowsHide: true });
  const [a, b] = String(r.stdout || "").trim().split("/").map(Number);
  const f = b ? a / b : a;
  return Number.isFinite(f) && f > 1 && f < 121 ? f : 30;
}

/**
 * Grey frames of `file` at its own frame rate and the analysis size, from `from` for `seconds` (0: to the end):
 * { frames: [Uint8Array], w, h, fps, first (the source frame number of frames[0]), src: [W, H], seconds }.
 */
function framesOf(file, { from = 0, seconds = 0, long = LONG } = {}) {
  const info = probe(file);
  const fps = fpsOf(file);
  const { w, h } = sizeOf(info.width, info.height, long);
  const span = seconds > 0 ? seconds : Math.max(0, info.seconds - from);
  const first = Math.round(from * fps);
  const px = ffmpegBytes([...(from > 0 ? ["-ss", (first / fps).toFixed(4)] : []), "-i", file, "-t", span.toFixed(3), "-vf", `scale=${w}:${h}:flags=area,format=gray`, "-f", "rawvideo", "-"], { timeoutMs: 20 * 60 * 1000, maxBuffer: Math.ceil(span * fps + 60) * w * h + 1024 });
  const frames = [];
  for (let i = 0; (i + 1) * w * h <= px.length; i++) frames.push(px.subarray(i * w * h, (i + 1) * w * h));
  return { frames, w, h, fps, first, src: [info.width, info.height], seconds: info.seconds };
}

const pyr = (g, w, h) => {
  const d = new Float32Array(w * h);
  for (let i = 0; i < d.length; i++) d[i] = g[i] / 255;
  return klt.pyramid({ w, h, d }, LEVELS);
};

/** The similarity (u = tx + s x - q y, v = ty + q x + s y; x, y from the frame's centre) through two point pairs. */
function simOf2(p, q) {
  const dx = q.x - p.x, dy = q.y - p.y, du = q.u - p.u, dv = q.v - p.v, n = dx * dx + dy * dy;
  if (n < 4) return null;
  const s = (du * dx + dv * dy) / n, k = (dv * dx - du * dy) / n;
  return { tx: p.u - s * p.x + k * p.y, ty: p.v - k * p.x - s * p.y, s, q: k };
}

/** The least-squares similarity through the vectors `vs` (x, y, u, v: u, v the move), or null. */
function simFit(vs) {
  if (vs.length < 2) return null;
  let sx = 0, sy = 0, su = 0, sv = 0;
  for (const p of vs) { sx += p.x; sy += p.y; su += p.u; sv += p.v; }
  const n = vs.length, mx = sx / n, my = sy / n, mu = su / n, mv = sv / n;
  let a = 0, b = 0, c = 0;
  for (const p of vs) { const x = p.x - mx, y = p.y - my, u = p.u - mu, v = p.v - mv; a += x * u + y * v; b += x * v - y * u; c += x * x + y * y; }
  const s = c > 1e-9 ? a / c : 0, q = c > 1e-9 ? b / c : 0;
  return { tx: mu - s * mx + q * my, ty: mv - q * mx - s * my, s, q };
}

const errOf = (f, p) => Math.hypot(p.u - (f.tx + f.s * p.x - f.q * p.y), p.v - (f.ty + f.q * p.x + f.s * p.y));

/** RANSAC over 2-point similarities: { fit, inliers (indices) } with at least `min` points, or null. Seeded: the same film measures the same. */
function ransacSim(vs, { min = 6, iters = 120, seed = 11, tol = TOL } = {}) {
  if (vs.length < min) return null;
  let r = seed >>> 0;
  const rand = () => ((r = (r * 1664525 + 1013904223) >>> 0) / 4294967296);
  let best = [];
  for (let k = 0; k < iters; k++) {
    const a = vs[Math.floor(rand() * vs.length)], b = vs[Math.floor(rand() * vs.length)];
    const f = a === b ? null : simOf2(a, b);
    if (!f) continue;
    const inl = [];
    for (let i = 0; i < vs.length; i++) if (errOf(f, vs[i]) < tol) inl.push(i);
    if (inl.length > best.length) best = inl;
    if (best.length > 0.9 * vs.length) break;
  }
  if (best.length < min) return null;
  // refit on the inliers, then take the inliers of the refit
  let fit = simFit(best.map((i) => vs[i]));
  const inliers = [];
  for (let i = 0; i < vs.length; i++) if (errOf(fit, vs[i]) < tol * 1.5) inliers.push(i);
  fit = simFit(inliers.map((i) => vs[i])) || fit;
  return { fit, inliers };
}

/** Mean gradient size of a pyramid's finest level inside box [x0, y0, x1, y1] (px): how sharp it is. */
function sharpness(P, box = null) {
  const { w, h, gx, gy } = P[0];
  const [x0, y0, x1, y1] = box || [0, 0, w, h];
  let s = 0, n = 0;
  for (let y = Math.max(1, y0 | 0); y < Math.min(h - 1, y1); y += 2) for (let x = Math.max(1, x0 | 0); x < Math.min(w - 1, x1); x += 2) { s += Math.abs(gx[y * w + x]) + Math.abs(gy[y * w + x]); n++; }
  return n ? s / n : 0;
}

/**
 * One step's measure, frame A to frame B (grey bytes and their pyramids, w x h): the camera (the similarity most of the
 * frame agrees with, when its points span half the frame both ways), up to three parts moving on their own, the tile
 * change (motionPrint's), the mean light and the sharpness, and the share of corners that tracked both ways (a cut
 * tracks none).
 */
function stepOf(ga, gb, PA, PB, w, h) {
  const tc = tileChange(ga, gb, w, h);
  let luma = 0;
  for (let i = 0; i < gb.length; i += 4) luma += gb[i];
  luma /= gb.length / 4;
  const out = { change: r1(tc.most), moving: r2(tc.moving), whole: r2(tc.whole), hist: r2(histJump(ga, gb)), luma: r1(luma), sharp: r3(sharpness(PB)), tracked: 0, cam: null, parts: [] };
  const pts = spread(klt.corners(PA, null, { max: 4 * POINTS, gap: 8 }), w, h);
  // (six corners hold a part's similarity: a small badge alone on a dark ground has hardly more)
  if (pts.length < 6) return out;
  const track = (half) => {
    const fw = klt.lk(PA, PB, pts, { half, iters: 10 });
    const back = klt.lk(PB, PA, fw.map((t) => t.p), { half, iters: 10 });
    return pts.map(([x, y], i) => (fw[i].ok && back[i].ok && Math.hypot(back[i].p[0] - x, back[i].p[1] - y) <= FB ? { x: x - w / 2, y: y - h / 2, u: fw[i].p[0] - x, v: fw[i].p[1] - y } : null));
  };
  let got = track(HALF);
  // a fast entrance outruns the small window at the coarse levels: the points it lost are tried again with a wider one
  // (shortcut: an element jumping half its own size in one frame is still lost for that frame; its reveal measures it)
  if (got.filter(Boolean).length < 0.6 * pts.length) { const wide = track(2 * HALF); got = got.map((v, i) => v || wide[i]); }
  const vs = got.filter(Boolean);
  out.tracked = r2(vs.length / pts.length);
  const spans = (set) => {
    const xs = set.map((p) => p.x), ys = set.map((p) => p.y);
    return [(Math.max(...xs) - Math.min(...xs)) / w, (Math.max(...ys) - Math.min(...ys)) / h].sort((a, b) => a - b);
  };
  // the camera: a set this wide both ways; or, when it zooms or turns, one this wide one way and this the other (guide
  // lines across a card of type, a horizon: the picture scaling about the frame owns the frame's zoom, never a part's)
  const frameWide = (set, fit) => {
    const [lo, hi] = spans(set);
    return lo >= 0.45 || (hi >= 0.6 && lo >= 0.3 && (Math.abs(fit.s) > MOVE_ZOOM || Math.abs(fit.q) > (MOVE_DEG * Math.PI) / 180));
  };
  const boxOf = (set) => [r2((Math.min(...set.map((p) => p.x)) + w / 2) / w), r2((Math.min(...set.map((p) => p.y)) + h / 2) / h), r2((Math.max(...set.map((p) => p.x)) + w / 2) / w), r2((Math.max(...set.map((p) => p.y)) + h / 2) / h)];
  let rest = vs;
  // (with where its points are: a "camera" that only a person on camera carries is the person moving)
  const camOf = (fit, set) => ({ tx: r2(fit.tx), ty: r2(fit.ty), zoom: r3(fit.s), rot: r2((fit.q * 180) / Math.PI), n: set.length, ...(set.length ? { box: boxOf(set) } : {}) });
  const first = ransacSim(rest, { min: 8 });
  if (first) {
    const set = first.inliers.map((i) => rest[i]);
    if (set.length >= 0.4 * vs.length && frameWide(set, first.fit)) {
      out.cam = camOf(first.fit, set);
      const keep = new Set(first.inliers);
      rest = rest.filter((_, i) => !keep.has(i));
      // the ground zooming or turning under type that holds still: the largest set is the fixed overlay, and a set that
      // spans the frame as widely and zooms or turns is the camera (a sliding card, a pure travel, stays a part)
      // (shortcut: a card filling half the frame both ways that scales up reads as the camera; a depth map would tell them apart)
      // (a slow zoom moves the ground by under the fit's tolerance a frame: the set is split again at a tight one, and a
      // still part of it is the overlay when the rest of it zooms or turns)
      if (Math.abs(first.fit.s) < 0.02 && Math.abs(first.fit.q) < 0.02) {
        const tight = ransacSim(set, { min: 8, seed: 19, tol: TIGHT });
        if (tight && !camMoving(camOf(tight.fit, []))) {
          const still = new Set(tight.inliers), others = set.filter((_, i) => !still.has(i));
          const moved = ransacSim(others, { min: 6, seed: 29, tol: TIGHT });
          const mset = moved ? moved.inliers.map((i) => others[i]) : [];
          if (moved && mset.length >= Math.max(6, 0.04 * vs.length) && frameWide(mset, moved.fit) && (Math.abs(moved.fit.s) > MOVE_ZOOM || Math.abs(moved.fit.q) > (MOVE_DEG * Math.PI) / 180)) out.cam = camOf(moved.fit, mset);
        }
      }
      if (!camMoving(out.cam)) {
        const ground = ransacSim(rest, { min: 6, seed: 17 });
        const gset = ground ? ground.inliers.map((i) => rest[i]) : [];
        const turns = ground && (Math.abs(ground.fit.s) > MOVE_ZOOM || Math.abs(ground.fit.q) > (MOVE_DEG * Math.PI) / 180);
        if (turns && gset.length >= Math.max(6, 0.04 * vs.length) && frameWide(gset, ground.fit)) {
          out.cam = camOf(ground.fit, gset);
          const keepG = new Set(ground.inliers);
          rest = rest.filter((_, i) => !keepG.has(i));
        }
      }
    }
  }
  // parts: what moves on its own (past half a px a step), the largest first
  for (let k = 0; k < 3; k++) {
    const moving = rest.filter((p) => !out.cam || errOf({ tx: out.cam.tx, ty: out.cam.ty, s: out.cam.zoom, q: (out.cam.rot * Math.PI) / 180 }, p) > TOL);
    const m = ransacSim(moving, { min: 6, seed: 23 + k });
    if (!m) break;
    const set = m.inliers.map((i) => moving[i]);
    const f = m.fit;
    if (Math.hypot(f.tx, f.ty) < 0.5 && Math.abs(f.s) < 0.004 && Math.abs(f.q) < 0.003) break;
    const cx = set.reduce((a, p) => a + p.x, 0) / set.length, cy = set.reduce((a, p) => a + p.y, 0) / set.length;
    // (its own move at its centre: the similarity's travel there)
    out.parts.push({ tx: r2(f.tx + f.s * cx - f.q * cy), ty: r2(f.ty + f.q * cx + f.s * cy), zoom: r3(f.s), rot: r2((f.q * 180) / Math.PI), n: set.length, box: boxOf(set) });
    const used = new Set(m.inliers);
    rest = moving.filter((_, i) => !used.has(i));
  }
  return out;
}

/** Every step of frames `fr` (framesOf): steps[i] is frame i to frame i + 1. */
function stepsOf(fr) {
  const { frames, w, h } = fr;
  const steps = [];
  let PA = frames.length ? pyr(frames[0], w, h) : null;
  for (let i = 1; i < frames.length; i++) {
    const PB = pyr(frames[i], w, h);
    steps.push(stepOf(frames[i - 1], frames[i], PA, PB, w, h));
    PA = PB;
  }
  return steps;
}

// the fine read: frames this long on their long side, a corner moving past FINE_PX from the first frame (analysis px), a
// part whose swing and creep together pass FINE_CAP (its scale in %, its roll in deg, its travel a share of the frame's long
// side) a move, the move list's; at most FINE_PARTS parts
const FINE_LONG = 640, FINE_PX = 0.3, FINE_PARTS = 2, FINE_CAP = { scale: 4, roll: 3, travel: 0.03 };

/** A series' straight line (its drift a second) and, about it, half its swing and its period (s; null when it swings under once). */
function swingOf(ts, vs) {
  const n = ts.length, mt = ts.reduce((a, x) => a + x, 0) / n, mv = vs.reduce((a, x) => a + x, 0) / n;
  let sxy = 0, sxx = 0;
  for (let i = 0; i < n; i++) { sxy += (ts[i] - mt) * (vs[i] - mv); sxx += (ts[i] - mt) ** 2; }
  const drift = sxx > 0 ? sxy / sxx : 0, r = vs.map((v, i) => v - mv - drift * (ts[i] - mt));
  const amp = (Math.max(...r) - Math.min(...r)) / 2;
  // (its peaks and troughs, half a period apart whatever the window's mean: each the middle of the frames within a tenth of
  // the swing of the extreme of a run past a third of it on its side, so noise never makes one and a flat top is timed at
  // its middle; one touching the window's first or last frame may lie past it: left out)
  const runs = [];
  for (let i = 0; i < n; i++) {
    const s = r[i] > amp / 3 ? 1 : r[i] < -amp / 3 ? -1 : 0;
    if (!s) continue;
    if (runs.at(-1)?.s === s) runs.at(-1).ids.push(i);
    else runs.push({ s, ids: [i] });
  }
  const peaks = [];
  for (const { s, ids } of runs) {
    const top = Math.max(...ids.map((i) => s * r[i])), near = ids.filter((i) => s * r[i] >= top - amp / 10);
    if (near[0] > 0 && near.at(-1) < n - 1) peaks.push(near.reduce((a, i) => a + ts[i], 0) / near.length);
  }
  return { drift, amp, range: Math.max(...vs) - Math.min(...vs), period: peaks.length >= 2 ? (2 * (peaks.at(-1) - peaks[0])) / (peaks.length - 1) : null };
}

/**
 * The fine motion of a window (`fr`: framesOf's, best at FINE_LONG), every frame read against the window's first rather
 * than the one before: what moves too little a frame for the move list (a breath of 1-2% of a part's size, a sway of a
 * degree, a creep of a few px a second), which it misreads as jitter or a hold, read as the numbers a moving hold is built
 * on (rossark-motion-skill's lesson, MIT: what keeps a reference alive is often too small to see; its tool follows a
 * subject's colour edges, this follows corners). Up to FINE_PARTS parts, the largest first, each a set of corners moving
 * together, a similarity about its centre fitted each frame: { box (shares of the frame), n, scale (% of its size), roll
 * (deg), x, y (px at the source's size), each { amp (half its swing), period (s, or null: no swing back inside the window),
 * drift (a second), range (its whole change) } }. Returns
 * { parts, until (s into the window the corners held to: a cut ends the read), still (no corner moved past FINE_PX), big (a
 * part moved past FINE_CAP: a move, for the move list) }, or null with too few corners to read.
 */
function fineOf(fr) {
  const { frames, w, h, fps, src } = fr;
  if (frames.length < 4) return null;
  const P0 = pyr(frames[0], w, h);
  const pts = spread(klt.corners(P0, null, { max: 4 * POINTS, gap: 8 }), w, h);
  if (pts.length < 6) return null;
  const tracks = [], ts = [];
  // (a cut loses most of the corners the first step kept: grain or a flicker loses its own from the start)
  let base = 0;
  for (let k = 1; k < frames.length; k++) {
    const PK = pyr(frames[k], w, h);
    const fw = klt.lk(P0, PK, pts, { half: HALF, iters: 10 }), back = klt.lk(PK, P0, fw.map((t) => t.p), { half: HALF, iters: 10 });
    const got = pts.map(([x, y], i) => (fw[i].ok && back[i].ok && Math.hypot(back[i].p[0] - x, back[i].p[1] - y) <= FB ? [fw[i].p[0] - x, fw[i].p[1] - y] : null));
    const kept = got.filter(Boolean).length;
    base ||= kept;
    if (kept < 6 || kept < 0.5 * base) break;
    tracks.push(got);
    ts.push(k / fps);
  }
  const until = r2(ts.at(-1) || 0);
  if (tracks.length < 3) return { parts: [], until, still: false, big: false };
  const most = pts.map((_, i) => Math.max(0, ...tracks.map((g) => (g[i] ? Math.hypot(g[i][0], g[i][1]) : 0))));
  // (a corner alone is never a move: grain mistracks; a part is corners agreeing on one similarity)
  let big = false;
  let moving = pts.map((_, i) => i).filter((i) => most[i] > FINE_PX);
  const parts = [];
  const kx = src[0] / w;
  for (let tries = 0; parts.length < FINE_PARTS && tries < FINE_PARTS + 2 && moving.length >= 6; tries++) {
    // (who moves together is read on the frame they are furthest from the first, then held for every frame)
    const peak = tracks.reduce((b, g, k) => (moving.reduce((a, i) => a + (g[i] ? Math.hypot(g[i][0], g[i][1]) : 0), 0) > moving.reduce((a, i) => a + (tracks[b][i] ? Math.hypot(tracks[b][i][0], tracks[b][i][1]) : 0), 0) ? k : b), 0);
    const at = moving.filter((i) => tracks[peak][i]);
    const cx = at.reduce((a, i) => a + pts[i][0], 0) / Math.max(1, at.length), cy = at.reduce((a, i) => a + pts[i][1], 0) / Math.max(1, at.length);
    const vec = (g, ids) => ids.filter((i) => g[i]).map((i) => ({ x: pts[i][0] - cx, y: pts[i][1] - cy, u: g[i][0], v: g[i][1] }));
    const m = ransacSim(vec(tracks[peak], at), { min: 6, seed: 31 + parts.length });
    if (!m) break;
    const set = m.inliers.map((j) => at[j]);
    const fits = tracks.map((g) => simFit(vec(g, set)) || { tx: 0, ty: 0, s: 0, q: 0 });
    const read = (vs) => { const s = swingOf(ts, vs); return { amp: r2(s.amp), period: s.period === null ? null : r2(s.period), drift: r2(s.drift), range: r2(s.range) }; };
    const xs = set.map((i) => pts[i][0]), ys = set.map((i) => pts[i][1]);
    const part = {
      box: [r2(Math.min(...xs) / w), r2(Math.min(...ys) / h), r2(Math.max(...xs) / w), r2(Math.max(...ys) / h)], n: set.length,
      scale: read(fits.map((f) => 100 * f.s)), roll: read(fits.map((f) => (f.q * 180) / Math.PI)), x: read(fits.map((f) => f.tx * kx)), y: read(fits.map((f) => f.ty * kx)),
    };
    const reach = (v) => 2 * v.amp + Math.abs(v.drift) * until, long = Math.max(...src);
    if (reach(part.scale) > FINE_CAP.scale || reach(part.roll) > FINE_CAP.roll || Math.max(reach(part.x), reach(part.y)) > FINE_CAP.travel * long) big = true;
    else parts.push(part);
    const used = new Set(set);
    moving = moving.filter((i) => !used.has(i));
  }
  return { parts, until, still: !most.some((d) => d > FINE_PX), big };
}

// ---------------------------------------------------------------- curves

const pw = (k) => [(t) => t ** k, (t) => 1 - (1 - t) ** k, (t) => (t < 0.5 ? 2 ** (k - 1) * t ** k : 1 - (-2 * t + 2) ** k / 2)];
const [inQuad, outQuad, inOutQuad] = pw(2), [inCubic, outCubic, inOutCubic] = pw(3), [inQuart, outQuart, inOutQuart] = pw(4), [inQuint, outQuint, inOutQuint] = pw(5);
/**
 * The named eases a measured move is matched to (the names GSAP, CSS and the engine's util.ease share: quad =
 * power1, cubic = power2, quart = power3, quint = power4). "out-back" and "spring" pass their end and come back.
 */
const EASES = {
  linear: (t) => t,
  "in-quad": inQuad, "out-quad": outQuad, "in-out-quad": inOutQuad,
  "in-cubic": inCubic, "out-cubic": outCubic, "in-out-cubic": inOutCubic,
  "in-quart": inQuart, "out-quart": outQuart, "in-out-quart": inOutQuart,
  "in-quint": inQuint, "out-quint": outQuint, "in-out-quint": inOutQuint,
  "in-expo": (t) => (t <= 0 ? 0 : 2 ** (10 * t - 10)), "out-expo": (t) => (t >= 1 ? 1 : 1 - 2 ** (-10 * t)),
  "in-out-sine": (t) => -(Math.cos(Math.PI * t) - 1) / 2,
  "out-back": (t) => 1 + 2.70158 * (t - 1) ** 3 + 1.70158 * (t - 1) ** 2,
  spring: (t) => 1 - Math.exp(-6 * t) * Math.cos(2 * Math.PI * 1.1 * t),
};

/**
 * The named ease that best fits per-frame amounts `v` (each frame's share of the move, any sign: a move that comes
 * back past its end has negative frames): { ease, fit (RMS error of the travelled share, 0 best), overshoot (% past
 * the end) }. `cut`: the move is cut off at its last frame (a whip into a cut), so only its first part is fitted, to
 * the eases' first `cut` share of their time.
 */
function fitEase(v, { cut = 0 } = {}) {
  const total = v.reduce((a, x) => a + x, 0);
  if (!(Math.abs(total) > 1e-9) || v.length < 2) return { ease: "", fit: 1, overshoot: 0 };
  const c = [];
  let acc = 0;
  for (const x of v) { acc += x / total; c.push(acc); }
  const overshoot = Math.max(0, Math.max(...c) - 1);
  const n = v.length;
  let best = { ease: "", fit: Infinity };
  for (const [name, f] of Object.entries(EASES)) {
    // (a move cut off at its fastest is fitted on the ease's own front part, rescaled to end at 1)
    const span = cut > 0 ? cut : 1, end = f(span) || 1;
    let e = 0;
    for (let k = 0; k < n; k++) e += (c[k] - f(((k + 1) / n) * span) / end) ** 2;
    e = Math.sqrt(e / n);
    if (e < best.fit) best = { ease: name, fit: e };
  }
  return { ease: best.ease, fit: r3(best.fit), overshoot: Math.round(overshoot * 100) };
}

/** The mean ratio of each frame's speed to the frame before, over the frames where it rises (dir 1) or falls (dir -1): 1.45 is an exponential ease-in. */
function ratioOf(sp, dir) {
  const rs = [], floor = 0.08 * Math.max(0, ...sp);
  // (frames under a tenth of the peak are the move's noise floor, not its curve)
  for (let k = 1; k < sp.length; k++) if (Math.min(sp[k - 1], sp[k]) > Math.max(1e-3, floor) && Math.sign(sp[k] - sp[k - 1]) === dir) rs.push(sp[k] / sp[k - 1]);
  return rs.length ? r2(Math.exp(rs.reduce((a, x) => a + Math.log(x), 0) / rs.length)) : null;
}

// A move stops where its speed (the track's, smoothed over 3 frames: a drawing on twos moves every other frame) stays under
// this share of its mean for STOP_RUN frames or more between its first and its last moving frame. Calibrated on the
// 97 gold films' 22,451 moves of 6 frames or more: 0.10 stops a move (a film's p90 0.15); a stop-go-stop path measures 2 on three
// keys at segments of 12 to 45 frames, a single in-out move 0, a track on twos 0. The way it goes either side of a stop is read
// from the nearest frame that moves: a film's whole-px steps put still frames into a stop.
const STOP_K = 0.1, STOP_RUN = 2;

/**
 * The unplanned stops of a move, from its per-frame amounts `vals` (signed): the runs of STOP_RUN frames or more, after the move has
 * started and before it ends, where its speed falls under a tenth of its mean and it goes on the same way: a path through several
 * keys that stops dead at each (stop, go, stop) has one per key. An ease's own slow ends are no stop, a move that turns back (an
 * overshoot's peak, a reversal) stops there by nature, and a move under 6 frames has none to read. A camera that passes its keys at
 * speed measures 0 (the engine: Cam2D and keys() pass through; a key stops only with `still` or `hold`).
 */
function stopsOf(vals) {
  const raw = vals.map(Math.abs), mean = raw.reduce((a, x) => a + x, 0) / (raw.length || 1), floor = STOP_K * mean;
  if (!(mean > 0) || raw.length < 6) return 0;
  const sp = raw.map((_, i) => { let t = 0, n = 0; for (let j = Math.max(0, i - 1); j <= Math.min(raw.length - 1, i + 1); j++) { t += raw[j]; n++; } return t / n; });
  let a = 0, b = sp.length - 1;
  while (a < b && sp[a] < floor) a++;
  while (b > a && sp[b] < floor) b--;
  // (the way it goes either side of a stop: the nearest frame that moves, a zero frame says none)
  const dirAt = (i, step) => { for (; i >= 0 && i < vals.length; i += step) if (vals[i]) return Math.sign(vals[i]); return 0; };
  let n = 0;
  for (let k = a + 1; k < b; k++) {
    if (sp[k] >= floor || sp[k - 1] < floor) continue;
    let j = k;
    while (j < b && sp[j] < floor) j++;
    if (j - k >= STOP_RUN && dirAt(k - 1, -1) !== 0 && dirAt(k - 1, -1) === dirAt(j, 1)) n++;
    k = j;
  }
  return n;
}

/**
 * A motion curve: per-frame values `vals` (signed: degrees, px, zoom) of one quantity → { per_frame, total, ease,
 * fit, overshoot, peak (index), accel, decel, settle (frames from the peak until under a tenth of it) }.
 */
function curveOf(vals, { cut = false } = {}) {
  const total = vals.reduce((a, x) => a + x, 0);
  const sp = vals.map(Math.abs);
  const peak = sp.indexOf(Math.max(...sp));
  // a move cut off at its fastest: the eases are fitted on their first half (an in-ease's front)
  const e = fitEase(vals, { cut: cut && peak >= vals.length - 2 ? 0.5 : 0 });
  let settle = 0;
  for (let k = peak + 1; k < sp.length && sp[k] > 0.1 * sp[peak]; k++) settle++;
  return { per_frame: vals.map((x) => r2(x)), total: r2(total), ease: e.ease, fit: e.fit, overshoot: e.overshoot, stops: stopsOf(vals), peak, accel: ratioOf(sp.slice(0, peak + 1), 1), decel: ratioOf(sp.slice(peak), -1), settle };
}

// ---------------------------------------------------------------- events

// a step is a cut when under this share of its corners tracks both ways and this share of its tiles is replaced
const CUT_TRACKED = 0.15, CUT_WHOLE = 0.3;
// ...or this share of its grey levels moves to others (a cut between two dark shots replaces few tiles past the tile
// floor; a blur or a fast zoom on the same shot keeps its levels)
const CUT_HIST = 0.35;
// a camera or a part moves past these a step (analysis px, deg, zoom share)
const MOVE_PX = 0.35, MOVE_DEG = 0.12, MOVE_ZOOM = 0.003;
// an event is at least this many steps (a step or two is noise)
const MIN_STEPS = 3;
// a run of motion is two moves where its speed falls under this share of the peaks either side
const PHASE_LOW = 0.35;
// a tile changes on its own past this (analysis grey levels), once a camera's move is taken out
const REVEAL_TILE = 10;
// a part of the frame is swapped in one step past this change of its most changed tile (grey levels; a cut is 150-250)
const SWAP_TILE = 120;
const TILE = 8;

const camMoving = (c) => Boolean(c) && (Math.hypot(c.tx, c.ty) > MOVE_PX || Math.abs(c.rot) > MOVE_DEG || Math.abs(c.zoom) > MOVE_ZOOM);
const partMoving = (p) => Math.hypot(p.tx, p.ty) > MOVE_PX || Math.abs(p.rot) > MOVE_DEG || Math.abs(p.zoom) > MOVE_ZOOM;
const isCut = (s) => s.tracked < CUT_TRACKED && (s.whole >= CUT_WHOLE || s.hist >= CUT_HIST);

/**
 * POINTS of corners (strongest first) taken a region at a time over a 4x4 grid, so a busy block of type never takes
 * every point and the sparse ground around it (guide lines, a horizon) is tracked too: its zoom is the frame's.
 */
function spread(pts, w, h) {
  const bins = Array.from({ length: 16 }, () => []);
  for (const p of pts) bins[Math.min(3, Math.floor((p[1] / h) * 4)) * 4 + Math.min(3, Math.floor((p[0] / w) * 4))].push(p);
  const out = [];
  for (let k = 0; out.length < POINTS && bins.some((b) => k < b.length); k++) for (const b of bins) if (k < b.length && out.length < POINTS) out.push(b[k]);
  return out;
}

/** The share of grey levels that moved between two analysis frames (32-bin histograms' total variation, 0..1). */
function histJump(a, b) {
  const ha = new Float64Array(32), hb = new Float64Array(32);
  for (let i = 0; i < a.length; i += 4) { ha[a[i] >> 3]++; hb[b[i] >> 3]++; }
  const n = a.length / 4;
  let d = 0;
  for (let k = 0; k < 32; k++) d += Math.abs(ha[k] - hb[k]);
  return d / (2 * n);
}

/** Runs of steps where pick(i) holds, up to `gap` steps that fail inside one bridged: [{from, to}] (inclusive). */
function runs(n, pick, gap = 1) {
  const out = [];
  for (let i = 0; i < n; i++) {
    if (!pick(i)) continue;
    const last = out[out.length - 1];
    if (last && i - last.to <= gap + 1) last.to = i;
    else out.push({ from: i, to: i });
  }
  return out;
}

/** Per tile (TILE px), how much frame b differs from frame a with the camera `cam` (a step's) taken out: { d, cols, rows }. */
function tileMap(a, b, w, h, cam = null) {
  const cols = Math.floor(w / TILE), rows = Math.floor(h / TILE), d = new Float32Array(cols * rows);
  const f = cam ? { tx: cam.tx, ty: cam.ty, s: cam.zoom, q: (cam.rot * Math.PI) / 180 } : null;
  for (let r = 0; r < rows; r++) for (let c = 0; c < cols; c++) {
    let s = 0, n = 0;
    for (let y = r * TILE; y < (r + 1) * TILE; y += 2) for (let x = c * TILE; x < (c + 1) * TILE; x += 2) {
      let ax = x, ay = y;
      if (f) {
        const X = x - w / 2, Y = y - h / 2;
        ax = Math.round(x - (f.tx + f.s * X - f.q * Y)); ay = Math.round(y - (f.ty + f.q * X + f.s * Y));
        if (ax < 0 || ay < 0 || ax >= w || ay >= h) continue;
      }
      s += Math.abs(a[ay * w + ax] - b[y * w + x]); n++;
    }
    d[r * cols + c] = n ? s / n : 0;
  }
  return { d, cols, rows };
}

/** Groups of 8-connected tiles past `thr` in a tile map, `min` tiles at least: {n, sum, c0, r0, c1, r1}. */
function blobs({ d, cols, rows }, thr, min) {
  const seen = new Uint8Array(d.length), out = [];
  for (let k = 0; k < d.length; k++) {
    if (seen[k] || d[k] <= thr) continue;
    const g = { n: 0, c0: cols, r0: rows, c1: 0, r1: 0, sum: 0 }, stack = [k];
    seen[k] = 1;
    while (stack.length) {
      const j = stack.pop(), r = Math.floor(j / cols), c = j % cols;
      g.n++; g.sum += d[j]; g.c0 = Math.min(g.c0, c); g.c1 = Math.max(g.c1, c); g.r0 = Math.min(g.r0, r); g.r1 = Math.max(g.r1, r);
      for (let dr = -1; dr <= 1; dr++) for (let dc = -1; dc <= 1; dc++) {
        const nr = r + dr, nc = c + dc, q = nr * cols + nc;
        if (nr >= 0 && nr < rows && nc >= 0 && nc < cols && !seen[q] && d[q] > thr) { seen[q] = 1; stack.push(q); }
      }
    }
    if (g.n >= min) out.push(g);
  }
  return out;
}

const iou = (a, b) => {
  const x0 = Math.max(a[0], b[0]), y0 = Math.max(a[1], b[1]), x1 = Math.min(a[2], b[2]), y1 = Math.min(a[3], b[3]);
  const i = Math.max(0, x1 - x0) * Math.max(0, y1 - y0), u = (a[2] - a[0]) * (a[3] - a[1]) + (b[2] - b[0]) * (b[3] - b[1]) - i;
  return u > 0 ? i / u : 0;
};
const unionBox = (bs) => [Math.min(...bs.map((b) => b[0])), Math.min(...bs.map((b) => b[1])), Math.max(...bs.map((b) => b[2])), Math.max(...bs.map((b) => b[3]))].map(r2);

/**
 * Chains of items ({i (step), box}) over steps: an item joins the chain whose last box overlaps it most (past `near`),
 * `gap` steps apart at most. With `gate` (a moving part's chain) it joins only where the chain's last two steps say it
 * is next and at about its size: an icon popping beside a moving one is never the same thing.
 */
function chain(items, { gap = 1, near = 0.15, gate = false } = {}) {
  const ctr = (b) => [(b[0] + b[2]) / 2, (b[1] + b[3]) / 2], size = (b) => Math.max(b[2] - b[0], b[3] - b[1]);
  const fits = (c, it) => {
    const last = c[c.length - 1], prev = c[c.length - 2], [x, y] = ctr(last.box), [u, v] = ctr(it.box), k = it.i - last.i;
    const [vx, vy] = prev ? [(x - ctr(prev.box)[0]) / (last.i - prev.i), (y - ctr(prev.box)[1]) / (last.i - prev.i)] : [0, 0];
    const ratio = size(it.box) / Math.max(1e-3, size(last.box));
    return Math.hypot(u - x - vx * k, v - y - vy * k) <= Math.max(0.5 * size(last.box), 1.5 * Math.hypot(vx, vy) * k, 0.02) && ratio > 0.5 && ratio < 2;
  };
  const live = [], done = [];
  for (const it of [...items].sort((a, b) => a.i - b.i)) {
    for (let k = live.length - 1; k >= 0; k--) if (it.i - live[k][live[k].length - 1].i > gap + 1) done.push(...live.splice(k, 1));
    let best = null, score = near;
    for (const c of live) {
      const last = c[c.length - 1];
      if (it.i === last.i) continue;
      const s = iou(last.box, it.box);
      if (s > score && (!gate || fits(c, it))) { best = c; score = s; }
    }
    if (best) best.push(it); else live.push([it]);
  }
  return [...done, ...live];
}

/**
 * Frames a drawing in a run of per-step changes: the steps over the steps where the picture changes at all (2 = on
 * twos, 3 = on threes, 1.25 = a 24 fps film in a 30 fps file), from the first change to the last; 1 when every step moves.
 */
function cadenceOf(ch) {
  const top = Math.max(0, ...ch);
  const moving = ch.map((x, i) => (x >= Math.max(2.5, 0.12 * top) ? i : -1)).filter((i) => i >= 0);
  if (moving.length < 3) return 1;
  return r1((moving[moving.length - 1] - moving[0] + 1) / moving.length);
}

/**
 * One run of speeds split into its moves: at each inner low under PHASE_LOW of the smaller peak either side (a drift
 * that turns into a whip is two moves); [[from, to]] index pairs, the low step starting the next.
 */
function phases(sp) {
  const out = [];
  let start = 0;
  for (let i = 1; i < sp.length - 1; i++) {
    const before = Math.max(...sp.slice(start, i)), after = Math.max(...sp.slice(i + 1));
    if (sp[i] <= sp[i - 1] && sp[i] <= sp[i + 1] && sp[i] < PHASE_LOW * Math.min(before, after)) { out.push([start, i - 1]); start = i; }
  }
  out.push([start, sp.length - 1]);
  return out;
}

/**
 * The measured events of steps `st` over frames `fr`: cuts, camera moves, element moves (a part chained over steps)
 * and reveals (tiles changing on their own that no tracked part explains: a type build, a fade, a pop, a wipe, a
 * boil), and flashes; each { kind, from, to (step indices), box, ... }.
 */
function eventsOf(fr, st, fine = []) {
  const { frames, w, h } = fr;
  const n = st.length, ev = [];
  for (let i = 0; i < n; i++) if (isCut(st[i])) ev.push({ kind: "cut", from: i, to: i, box: [0, 0, 1, 1] });
  // swaps: a part of the frame replaced in one step while the rest holds (a word card's word, a window's picture)
  const fastCam = (c) => Boolean(c) && (Math.hypot(c.tx, c.ty) / w) * 100 + Math.abs(c.rot) + Math.abs(c.zoom) * 100 > 2;
  for (let i = 0; i < n; i++) {
    // (a whip's blurred fastest frame tracks little too: a swap happens with nothing moving into it)
    if (isCut(st[i]) || st[i].change < SWAP_TILE || st[i].tracked >= 0.5 || fastCam(st[i - 1]?.cam)) continue;
    const m = tileMap(frames[i], frames[i + 1], w, h);
    const big = blobs(m, SWAP_TILE / 3, 4).sort((a, b) => b.n - a.n)[0];
    if (big) ev.push({ kind: "swap", from: i, to: i, box: [big.c0 / m.cols, big.r0 / m.rows, (big.c1 + 1) / m.cols, (big.r1 + 1) / m.rows].map(r2) });
  }
  const cutAt = new Set(ev.map((e) => e.from));
  // a whip's fastest frame often tracks too little for a camera: its largest part carrying on the camera's turn or
  // travel, faster, is the camera then
  for (let i = 1; i < n; i++) {
    const c = st[i - 1].cam, p = st[i].parts[0];
    if (st[i].cam || !camMoving(c) || !p || cutAt.has(i) || st[i].tracked < 0.25) continue;
    const turn = Math.abs(c.rot) > MOVE_DEG && Math.sign(p.rot) === Math.sign(c.rot) && Math.abs(p.rot) >= Math.abs(c.rot);
    const travel = Math.hypot(c.tx, c.ty) > MOVE_PX && p.tx * c.tx + p.ty * c.ty > 0 && Math.hypot(p.tx, p.ty) >= Math.hypot(c.tx, c.ty);
    if (turn || travel) st[i].cam = { tx: p.tx, ty: p.ty, zoom: p.zoom, rot: p.rot, n: p.n, from: "part" };
  }
  // a word card swapped over a ground still zooming tracks too little for a camera that step: the ground's move goes on
  // through it (the mean of its neighbours), so a strobe of words over one push is one camera move, not pieces of it
  const hardAt = new Set(ev.filter((e) => e.kind === "cut").map((e) => e.from));
  for (let i = 1; i < n - 1; i++) {
    const a = st[i - 1].cam, b = st[i + 1].cam;
    if (st[i].cam || hardAt.has(i) || !cutAt.has(i) || !camMoving(a) || !camMoving(b)) continue;
    const mid = (k) => r3((a[k] + b[k]) / 2);
    st[i].cam = { tx: mid("tx"), ty: mid("ty"), zoom: mid("zoom"), rot: mid("rot"), n: 0, from: "swap" };
  }
  const camSpeed = (c) => (c ? (Math.hypot(c.tx, c.ty) / w) * 100 + Math.abs(c.rot) + Math.abs(c.zoom) * 100 : 0);
  for (const r of runs(n, (i) => camMoving(st[i].cam) && !hardAt.has(i))) {
    for (const [a, b] of phases(st.slice(r.from, r.to + 1).map((s) => camSpeed(s.cam)))) if (b - a + 1 >= MIN_STEPS) ev.push({ kind: "camera", from: r.from + a, to: r.from + b, box: [0, 0, 1, 1] });
  }
  const parts = [];
  st.forEach((s, i) => s.parts.forEach((p) => { if (partMoving(p) && !cutAt.has(i)) parts.push({ i, box: p.box, p }); }));
  const partSpeed = (p) => (Math.hypot(p.tx, p.ty) / w) * 100 + Math.abs(p.rot) + Math.abs(p.zoom) * 100;
  for (const c of chain(parts, { near: 0.05, gate: true })) {
    if (c.length < MIN_STEPS) continue;
    for (const [a, b] of phases(c.map((x) => partSpeed(x.p)))) {
      const sub = c.slice(a, b + 1);
      if (sub.length >= MIN_STEPS) ev.push({ kind: "move", from: sub[0].i, to: sub[sub.length - 1].i, box: unionBox(sub.map((x) => x.box)), chain: sub });
    }
  }
  // the fine pass's elements (fineMoves) stand for the coarse moves of the same thing: a coarse move half of whose
  // steps hold a fine element inside it is that element, read worse
  const fineAt = new Map();
  // (a step's sweep runs from where the element was to where it is: its first step's start is its box less that step's move)
  for (const e of fine) e.chain.forEach((x, k) => { const prev = e.chain[k - 1]?.box || [x.box[0] - x.p.tx / fr.w, x.box[1] - x.p.ty / fr.h, x.box[2] - x.p.tx / fr.w, x.box[3] - x.p.ty / fr.h]; (fineAt.get(x.i) || fineAt.set(x.i, []).get(x.i)).push(unionBox([prev, x.box])); });
  const inside = (b, o) => { const x0 = Math.max(b[0], o[0]), y0 = Math.max(b[1], o[1]), x1 = Math.min(b[2], o[2]), y1 = Math.min(b[3], o[3]); return (Math.max(0, x1 - x0) * Math.max(0, y1 - y0)) / Math.max(1e-6, (b[2] - b[0]) * (b[3] - b[1])); };
  for (let k = ev.length - 1; k >= 0; k--) {
    const e = ev[k];
    // (a part of the frame "swapped" in a step where a fine element sweeps across it is that element's fastest frame)
    if (e.kind === "swap" && (fineAt.get(e.from) || []).some((b) => inside(e.box, b) >= 0.6)) { ev.splice(k, 1); continue; }
    if (e.kind !== "move") continue;
    const held = e.chain.filter((x) => (fineAt.get(x.i) || []).some((b) => { const [cx, cy] = [(b[0] + b[2]) / 2, (b[1] + b[3]) / 2]; return cx >= x.box[0] && cx <= x.box[2] && cy >= x.box[1] && cy <= x.box[3]; })).length;
    if (held >= 0.5 * e.chain.length) ev.splice(k, 1);
  }
  ev.push(...fine);
  const items = [];
  for (let i = 0; i < n; i++) {
    if (cutAt.has(i) || st[i].change < REVEAL_TILE) continue;
    const m = tileMap(frames[i], frames[i + 1], w, h, st[i].cam);
    const partBoxes = st[i].parts.map((p) => p.box);
    // (a tile stands out of what the whole frame does: in a travelling 3D shot every tile moves a little)
    const thr = Math.max(REVEAL_TILE, 3 * [...m.d].sort((a, b) => a - b)[m.d.length >> 1]);
    for (const g of blobs(m, thr, 3)) {
      const box = [g.c0 / m.cols, g.r0 / m.rows, (g.c1 + 1) / m.cols, (g.r1 + 1) / m.rows].map(r2);
      // (tiles a tracked part or a fine element's sweep this step holds are its move, not a reveal)
      if (partBoxes.some((b) => iou(b, box) > 0.3) || (fineAt.get(i) || []).some((b) => inside(box, b) >= 0.6)) continue;
      items.push({ i, box, amount: g.sum });
    }
  }
  // one reveal per place and time: chains that overlap in both are one
  const appear = [];
  for (const c of chain(items, { gap: 2, near: 0.1 }).filter((x) => x.length >= 2).sort((a, b) => a[0].i - b[0].i)) {
    const e = { kind: "appear", from: c[0].i, to: c[c.length - 1].i, box: unionBox(c.map((x) => x.box)), chain: c };
    const same = appear.find((x) => x.from <= e.to + 1 && e.from <= x.to + 1 && iou(x.box, e.box) > 0.15);
    if (same) { same.from = Math.min(same.from, e.from); same.to = Math.max(same.to, e.to); same.box = unionBox([same.box, e.box]); same.chain.push(...c); } else appear.push(e);
  }
  for (const e of appear) e.amount = r2(e.chain.reduce((a, x) => a + x.amount, 0) / ((w / TILE) * (h / TILE)));
  ev.push(...appear);
  for (let i = 1; i < n; i++) {
    const before = st[Math.max(0, i - 2)].luma, jump = st[i].luma - before;
    if (Math.abs(jump) < 40) continue;
    for (let j = i + 1; j < Math.min(n, i + 10); j++) if (Math.abs(st[j].luma - before) < 15) { ev.push({ kind: "flash", from: i, to: j, box: [0, 0, 1, 1], tone: jump > 0 ? "white" : "black" }); i = j; break; }
  }
  return ev.sort((a, b) => a.from - b.from || a.to - b.to);
}

// ---------------------------------------------------------------- the fine pass: a designed element followed by its look

// the fine pass reads the film at this long side (px; a 1080 x 1920 film at 540 x 960, two source px a px), CHUNK
// frames at a time, OVERLAP of them read again so a move across a chunk's end is whole in the next
const FINE = 960, CHUNK = 240, OVERLAP = 30;
// a fine tile (px): it changes past F_CHANGE (mean grey levels a step) and holds under it after a landing
const FTILE = 8, F_CHANGE = 6;
// a followed element is itself while its zero-mean NCC to its look at rest stays past LOST; a track is an element when
// its match holds past KEEP through most of its move (a fade, a card wiping in behind it: 0.75-0.85); HOLD and up, rigid
const LOST = 0.6, KEEP = 0.75, HOLD = 0.85;
// at rest: under this travel (fine px) and scale change a frame
const REST_PX = 0.5, REST_S = 0.006;
// a search level's template is at most this many px on its long side; moving tracks a chunk, at most
const SEARCH_SIDE = 40, MAX_TRACKS = 160, TPL_PTS = 800;
// a template px is on an edge past this grey change across it (both axes, summed)
const EDGE = 24;
// a fine element's travel (source px) and scale (%) count from these: the read is good to about a px and a percent
const FINE_TRAVEL = 5, FINE_SCALE = 2;
// how far (fine px) a track's first frame away from its rest is searched when its near search misses
const FIRST_REACH = 32;
// the ground under fine tracks: patches this many px square, every GROUND_STRIDE px, textured past this grey variance
// and matched past GROUND_MATCH; a track's largest RIDE_STEPS steps are read against its GROUND_NEAR nearest
const GROUND_PX = 16, GROUND_STRIDE = 56, GROUND_VAR = 30, GROUND_MATCH = 0.8, GROUND_NEAR = 16, RIDE_STEPS = 6;

/** Grey frames `n` from source frame `start` of `file` at FINE: { frames: [{w, h, d}], w, h }. */
function fineFrames(file, fps, start, n, src) {
  const [W, H] = src, sc = FINE / Math.max(W, H);
  const w = Math.max(16, 2 * Math.round((W * sc) / 2)), h = Math.max(16, 2 * Math.round((H * sc) / 2));
  const px = ffmpegBytes([...(start > 0 ? ["-ss", (start / fps).toFixed(4)] : []), "-i", file, "-frames:v", String(n), "-vf", `scale=${w}:${h}:flags=area,format=gray`, "-f", "rawvideo", "-"], { timeoutMs: 10 * 60 * 1000, maxBuffer: (n + 2) * w * h + 1024 });
  const frames = [];
  for (let i = 0; (i + 1) * w * h <= px.length; i++) frames.push({ w, h, d: px.subarray(i * w * h, (i + 1) * w * h) });
  return { frames, w, h };
}

/** Bilinear sample of image `im` at (x, y), NaN outside it. */
function sample(im, x, y) {
  if (!(x >= 0 && y >= 0 && x <= im.w - 1.001 && y <= im.h - 1.001)) return NaN;
  const x0 = x | 0, y0 = y | 0, fx = x - x0, fy = y - y0, i = y0 * im.w + x0, a = im.d;
  return (a[i] * (1 - fx) + a[i + 1] * fx) * (1 - fy) + (a[i + im.w] * (1 - fx) + a[i + im.w + 1] * fx) * fy;
}

/**
 * Zero-mean NCC of template `t` (tplOf) with its centre at (cx, cy) of `im`, scaled by `s` and turned `q` rad, over
 * its points inside the image: -1..1, -2 when under half of it is inside or it is flat. (An element entering or
 * leaving at the frame's edge is read while most of it shows.)
 */
function nccAt(t, im, cx, cy, s, q = 0) {
  const pts = t.pts, sc = s * Math.cos(q), ss = s * Math.sin(q);
  let n = 0, sa = 0, sb = 0, saa = 0, sbb = 0, sab = 0;
  for (let k = 0; k < pts.length; k += 3) {
    const b = sample(im, cx + sc * pts[k] - ss * pts[k + 1], cy + ss * pts[k] + sc * pts[k + 1]);
    if (Number.isNaN(b)) continue;
    const a = pts[k + 2];
    n++; sa += a; sb += b; saa += a * a; sbb += b * b; sab += a * b;
  }
  if (n < pts.length / 6) return -2;
  const va = saa - (sa * sa) / n, vb = sbb - (sb * sb) / n;
  return va > 1e-6 * n && vb > 1e-6 * n ? (sab - (sa * sb) / n) / Math.sqrt(va * vb) : -2;
}

/** The crop [x0, y0, x1, y1) of `im`: { w, h, d }. */
function crop(im, [x0, y0, x1, y1]) {
  const w = x1 - x0, h = y1 - y0, d = new Float32Array(w * h);
  for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) d[y * w + x] = im.d[(y0 + y) * im.w + x0 + x];
  return { w, h, d };
}

/** A template of crop `c`: { w, h, pts: [dx, dy (from its centre), value, ...] }. */
function tplOf(c) {
  const pts = [];
  const at = (x, y) => pts.push(x - (c.w - 1) / 2, y - (c.h - 1) / 2, c.d[y * c.w + x]);
  // (a large template is read every k-th px each way: TPL_PTS points place it to a tenth of a px as well as all of them)
  const k = Math.max(1, Math.ceil(Math.sqrt((c.w * c.h) / TPL_PTS)));
  for (let y = 0; y < c.h; y += k) for (let x = 0; x < c.w; x += k) at(x, y);
  // (and its edges, up to a quarter as many: a flat card's grid of points can miss its sharp edges by a px either way,
  // which leaves it nowhere in particular)
  const edges = [];
  for (let y = 1; y < c.h - 1; y++) for (let x = 1; x < c.w - 1; x++) if ((x % k || y % k) && Math.abs(c.d[y * c.w + x + 1] - c.d[y * c.w + x - 1]) + Math.abs(c.d[(y + 1) * c.w + x] - c.d[(y - 1) * c.w + x]) > EDGE) edges.push(x, y);
  const m = Math.max(1, Math.ceil(edges.length / 2 / (TPL_PTS / 4)));
  for (let e = 0; e < edges.length; e += 2 * m) at(edges[e], edges[e + 1]);
  return { w: c.w, h: c.h, pts };
}

/**
 * The best (x, y, s) of template `t` on `im` near guess `g`: whole px within `r` at the guess's scale, then a climb in
 * position and scale (a step either way, halved down to `fine` px and a quarter of a percent) to the match's peak.
 */
function bestAt(t, im, g, r, { fine = 0.25, scale = true, rot = false } = {}) {
  const q0 = g.q || 0;
  let best = { c: -3, x: g.x, y: g.y, s: g.s, q: q0 };
  // (a wide search steps two px: a match's peak on an area-scaled frame is wider than that, and the climb finds its top)
  const st = r > 3 ? 2 : 1;
  for (let dy = -r; dy <= r; dy += st) for (let dx = -r; dx <= r; dx += st) {
    const c = nccAt(t, im, g.x + dx, g.y + dy, g.s, q0);
    if (c > best.c) best = { c, x: g.x + dx, y: g.y + dy, s: g.s, q: q0 };
  }
  if (best.c <= -2) return best;
  for (let h = 1, ds = 0.06; h >= fine; h /= 2, ds /= 2) {
    for (let k = 0; k < 24; k++) {
      const tries = [[h, 0, 1, 0], [-h, 0, 1, 0], [0, h, 1, 0], [0, -h, 1, 0], ...(scale ? [[0, 0, Math.exp(ds), 0], [0, 0, Math.exp(-ds), 0]] : []), ...(rot ? [[0, 0, 1, ds], [0, 0, 1, -ds]] : [])];
      let moved = false;
      for (const [dx, dy, m, dq] of tries) {
        const c = nccAt(t, im, best.x + dx, best.y + dy, best.s * m, best.q + dq);
        // (a size or turn change must earn its place: a travelling element read a little larger drifts off its own centre)
        if (c > best.c + (m === 1 && !dq ? 1e-4 : 2e-3)) { best = { c, x: best.x + dx, y: best.y + dy, s: best.s * m, q: best.q + dq }; moved = true; }
      }
      if (!moved) break;
    }
  }
  return best;
}

/**
 * An element followed from frame `j0` of `frames` (its look at rest: `box`, fine px) one frame at a time toward `dir`
 * (-1: back to where its move starts or it appears, +1: on to where it rests or leaves), by its look alone: searched
 * on a pyramid level where it is at most SEARCH_SIDE px around where its last two frames say it goes next, then
 * climbed to on the full level. A popping icon beside it is never it: the search is gated on its predicted place.
 * It stops where its look is lost (gone, or another thing), at a cut, after three frames at rest, or past `max`.
 * [{ j, x, y, s, q, c }] from j0 (x, y its centre, fine px; s its size to its size at j0; q its turn since j0, rad;
 * c the match), and `end`: why it stopped ("rest" | "lost" | "cut" | "edge" (the frames' end) | "max"). `away`: j0 is
 * a rest the element leaves toward `dir` (back from a landing, on from a take-off), so its first frame can be far, of
 * another size and turned.
 */
function follow(frames, pyr, j0, box, dir, { max = 45, cuts = new Set(), away = dir < 0 } = {}) {
  const t0 = crop(frames[j0], box);
  // (a thin one, an underline or a wipe's edge, is followed in travel only: its size along its short side says nothing)
  const scale = Math.min(t0.w, t0.h) > 3 * FTILE;
  const L = Math.max(0, Math.ceil(Math.log2(Math.max(t0.w, t0.h) / SEARCH_SIDE)));
  const levels = [t0];
  for (let l = 1; l <= L; l++) levels.push(klt.down(levels[l - 1]));
  const tpl = levels.map((c) => tplOf(c));
  // (a level's pixel centres sit at 2x + 0.5 of the level below's)
  const toL = (v, l) => (v + 0.5) / 2 ** l - 0.5, fromL = (v, l) => (v + 0.5) * 2 ** l - 0.5;
  const out = [{ j: j0, x: (box[0] + box[2] - 1) / 2, y: (box[1] + box[3] - 1) / 2, s: 1, q: 0, c: 1 }];
  let still = 0;
  out.end = "max";
  for (let k = 1; k <= max; k++) {
    const j = j0 + dir * k;
    if (j < 0 || j >= frames.length) { out.end = "edge"; break; }
    if (cuts.has(dir < 0 ? j : j - 1)) { out.end = "cut"; break; }
    // (where its last frames say it goes: an eased move read backward speeds up each frame, by about as much as it last did)
    const a = out[out.length - 1], b = out[out.length - 2] || a, p = out[out.length - 3] || b;
    // (toward a rest it mostly is at rest: where its look still peaks at its last place, to a px each way, it stayed,
    // and is not searched for)
    if (!away) {
      const c = nccAt(tpl[0], frames[j], a.x, a.y, a.s, a.q);
      if (c >= 0.97 && [[1, 0], [-1, 0], [0, 1], [0, -1]].every(([dx, dy]) => nccAt(tpl[0], frames[j], a.x + dx, a.y + dy, a.s, a.q) < c)) {
        out.push({ j, x: a.x, y: a.y, s: a.s, q: a.q, c });
        if (++still >= 3) { out.end = "rest"; break; }
        continue;
      }
    }
    const v = Math.hypot(a.x - b.x, a.y - b.y), u = Math.hypot(b.x - p.x, b.y - p.y);
    const grow = u > 0.5 ? Math.min(2, Math.max(1, v / u)) : 1;
    const ls = Math.log(a.s / b.s), lp = Math.log(b.s / p.s), sgrow = Math.abs(lp) > 0.005 && Math.sign(ls) === Math.sign(lp) ? Math.min(2, Math.max(1, ls / lp)) : 1;
    const g = { x: a.x + grow * (a.x - b.x), y: a.y + grow * (a.y - b.y), s: a.s * Math.exp(sgrow * ls), q: a.q + grow * (a.q - b.q) };
    // (a card flicked off turns as it goes: once it has turned, its turn is read too; until then a still element's
    // read is not loosened by it)
    const rot = scale && Math.abs(a.q) > 0.005;
    // (its first frame from a rest has no speed to go by: away from it, a landing can be a frame before its last creep
    // and a take-off a frame past its first; toward it, its tiles held still, so it moves a px or two at most)
    let reach = k === 1 ? (away ? 8 : 2) : 0.5 * v + 4;
    const r = Math.ceil(reach / 2 ** L);
    let coarse = bestAt(tpl[L], pyr(j, L), { x: toL(g.x, L), y: toL(g.y, L), s: g.s, q: g.q }, r, { fine: 0.5, scale, rot });
    // (away from a rest, a move that stopped dead from full speed, or a flick off, is farther: searched to FIRST_REACH
    // when near misses)
    if (k === 1 && away && coarse.c < HOLD) {
      reach = FIRST_REACH;
      const c2 = bestAt(tpl[L], pyr(j, L), { x: toL(g.x, L), y: toL(g.y, L), s: g.s, q: g.q }, Math.ceil(reach / 2 ** L), { fine: 0.5, scale, rot });
      if (c2.c > coarse.c) coarse = c2;
    }
    // (a pop read away from its rest can halve its size in a frame, faster than its last frames said: other sizes are
    // tried, where its look held its last frame and is lost now; toward its rest it barely changes, and a look that
    // never holds, a hand's, is no pop)
    const alt = coarse.c < HOLD && scale && away && a.c >= HOLD;
    for (const m of alt ? [0.5, 0.7, 1.4, 2] : []) {
      const c2 = bestAt(tpl[L], pyr(j, L), { x: toL(g.x, L), y: toL(g.y, L), s: g.s * m, q: coarse.q }, Math.min(r, 3), { fine: 0.5, rot });
      if (c2.c > coarse.c + 0.05) coarse = c2;
    }
    // (and a turn it has not shown yet, where no size explains it: its turn is climbed to from none and from others)
    for (const dq of alt && coarse.c < HOLD ? [0, -0.16, -0.08, 0.08, 0.16] : []) {
      const c2 = bestAt(tpl[L], pyr(j, L), { x: coarse.x, y: coarse.y, s: coarse.s, q: g.q + dq }, Math.min(r, 3), { fine: 0.5, scale, rot: true });
      if (c2.c > coarse.c + 0.02) coarse = c2;
    }
    if (coarse.c < LOST) { out.end = "lost"; break; }
    // (then level by level to the finest that still holds it: a faded or half-covered frame is read where it still matches)
    let f = { ...coarse, x: fromL(coarse.x, L), y: fromL(coarse.y, L) };
    // (a level on the way is climbed to a whole px, the last one to a quarter: the next level is the finer read)
    let at = L;
    for (let l = L - 1; l >= 0; l--) {
      const m = bestAt(tpl[l], pyr(j, l), { x: toL(f.x, l), y: toL(f.y, l), s: f.s, q: f.q }, 1, { scale, rot: scale && Math.abs(f.q) > 0.005, fine: l ? 1 : 0.25 });
      if (m.c < LOST) break;
      f = { ...m, x: fromL(m.x, l), y: fromL(m.y, l) };
      at = l;
    }
    if (at > 0) { const m = bestAt(tpl[at], pyr(j, at), { x: toL(f.x, at), y: toL(f.y, at), s: f.s, q: f.q }, 0, { scale, rot: scale && Math.abs(f.q) > 0.005 }); f = { ...m, x: fromL(m.x, at), y: fromL(m.y, at) }; }
    // (never a jump: a match off the prediction by more than half its last frame's move is another element)
    if (f.c < LOST || Math.max(t0.w, t0.h) * f.s < 6 || Math.hypot(f.x - g.x, f.y - g.y) > reach + 2 ** L) { out.end = "lost"; break; }
    out.push({ j, x: f.x, y: f.y, s: f.s, q: f.q, c: f.c });
    still = Math.hypot(f.x - a.x, f.y - a.y) < REST_PX && Math.abs(Math.log(f.s / a.s)) < REST_S && Math.abs(f.q - a.q) < REST_S ? still + 1 : 0;
    if (still >= 3) { out.end = "rest"; break; }
  }
  return out;
}

/**
 * The ground's moves from fine frame `a` to `b` (fineFrames; `a1`, `b1` a level down): GROUND_PX patches every
 * GROUND_STRIDE px, the textured ones followed (a level down within 8 px, then to half a px) and kept where they match
 * past GROUND_MATCH. [{ x, y (its centre at a), dx, dy }], fine px.
 */
function groundOf(a, a1, b, b1) {
  const P = GROUND_PX, out = [];
  for (let y0 = 0; y0 + P <= a.h; y0 += GROUND_STRIDE) for (let x0 = 0; x0 + P <= a.w; x0 += GROUND_STRIDE) {
    const c = crop(a, [x0, y0, x0 + P, y0 + P]);
    let s1 = 0, s2 = 0;
    for (const v of c.d) { s1 += v; s2 += v * v; }
    // (a flat patch, a plain wall, matches anywhere: it says nothing)
    if (s2 / c.d.length - (s1 / c.d.length) ** 2 < GROUND_VAR) continue;
    const cx = x0 + (P - 1) / 2, cy = y0 + (P - 1) / 2;
    const m1 = bestAt(tplOf(crop(a1, [x0 / 2, y0 / 2, (x0 + P) / 2, (y0 + P) / 2])), b1, { x: (cx + 0.5) / 2 - 0.5, y: (cy + 0.5) / 2 - 0.5, s: 1 }, 4, { scale: false, fine: 1 });
    if (m1.c < GROUND_MATCH) continue;
    const m = bestAt(tplOf(c), b, { x: (m1.x + 0.5) * 2 - 0.5, y: (m1.y + 0.5) * 2 - 0.5, s: 1 }, 1, { scale: false, fine: 0.5 });
    if (m.c >= GROUND_MATCH) out.push({ x: cx, y: cy, dx: m.x - cx, dy: m.y - cy });
  }
  return out;
}

/**
 * Whether track `t` (fineMoves) at its step `m` moves as the ground beside it does: of the GROUND_NEAR ground patches
 * (groundOf: `ground`) nearest it outside its box at least three, or a quarter of all outside it, moved as it moved.
 * Only where the ground moves (a quarter of its patches a px or more): a still ground, a designed page, carries
 * nothing. With too few matched, by the coarse camera `cam`'s move there (frame `w` x `h`, `kx` analysis px a fine px).
 */
function ridesGround(t, m, ground, cam, { kx, w, h }) {
  const g = ground(), a = t[m.k - 1], bw = (t.box[0] * a.s) / 2 + GROUND_PX / 2, bh = (t.box[1] * a.s) / 2 + GROUND_PX / 2;
  if (g.length >= 4 && g.filter((p) => Math.hypot(p.dx, p.dy) >= 1).length < 0.25 * g.length) return false;
  const out = g.filter((p) => Math.abs(p.x - a.x) > bw || Math.abs(p.y - a.y) > bh).sort((p, q) => Math.hypot(p.x - a.x, p.y - a.y) - Math.hypot(q.x - a.x, q.y - a.y));
  // (ground that moved, as the track did: a still ground under a creeping element carries nothing. Beside it, or a
  // quarter of all the ground: a track as large as the background, read beside a person, is the background)
  const with_ = (ps) => ps.filter((p) => Math.hypot(p.dx, p.dy) >= REST_PX && Math.hypot(p.dx - m.dx, p.dy - m.dy) <= 0.3 * Math.hypot(m.dx, m.dy) + 0.5).length;
  const near = out.slice(0, GROUND_NEAR);
  if (near.length >= 4) return with_(near) >= Math.max(3, near.length / 4) || with_(out) >= out.length / 4;
  if (!cam || !camMoving(cam)) return false;
  const X = m.b.x * kx - w / 2, Y = m.b.y * kx - h / 2, q = (cam.rot * Math.PI) / 180;
  const ex = cam.tx + cam.zoom * X - q * Y, ey = cam.ty + q * X + cam.zoom * Y;
  return Math.hypot(m.dx * kx - ex, m.dy * kx - ey) <= 0.3 * Math.hypot(ex, ey) + 0.5;
}

/**
 * The designed elements of film `fr` (framesOf) and its steps `st`, read at FINE: where a part of the picture comes to
 * rest (it changed and holds still for three steps after), its look there is followed back to where its move starts
 * or it appears, and on to its rest; where a part leaves its rest (it held still three steps and changes), on to where
 * it rests or goes (an exit, a flick off, turning as it goes). Each becomes a `move` event whose chain is that track (in
 * analysis px, as eventsOf's), with `fine: true` and `hold` (its lowest look match while moving: 1 is rigid). Small
 * elements too (an underline's 8 px travel, a badge's pop), a fade (the match ignores light), and never one icon for
 * its neighbour; a track that moves as the ground beside it moves (a wall behind a handheld selfie) is none.
 */
function fineMoves(file, fr, st) {
  const { fps, first, w, h, src } = fr;
  const n = fr.frames.length;
  const cuts = new Set(st.map((s, i) => (isCut(s) ? i : -1)).filter((i) => i >= 0));
  const out = [], capped = [];
  for (let c0 = 0; c0 < n - 4; c0 += CHUNK) {
    const span = Math.min(n - c0, CHUNK + OVERLAP);
    const ff = fineFrames(file, fps, first + c0, span, src);
    const F = ff.frames, fw = ff.w, fh = ff.h, kx = w / fw;
    if (F.length < 5) break;
    const pyrs = new Map();
    const pyr = (j, l) => { const key = j * 8 + l; if (!pyrs.has(key)) pyrs.set(key, l === 0 ? F[j] : klt.down(pyr(j, l - 1))); return pyrs.get(key); };
    // each step's tile change, the camera's move taken out
    const cols = Math.floor(fw / FTILE), rows = Math.floor(fh / FTILE);
    const diff = [];
    for (let j = 0; j + 1 < F.length; j++) {
      const s = st[c0 + j], cam = s && camMoving(s.cam) ? s.cam : null;
      if (s && isCut(s)) { diff.push(null); continue; }
      const f = cam ? { tx: cam.tx / kx, ty: cam.ty / kx, s: cam.zoom, q: (cam.rot * Math.PI) / 180 } : null;
      const d = new Float32Array(cols * rows), A = F[j].d, B = F[j + 1].d;
      for (let r = 0; r < rows; r++) for (let c = 0; c < cols; c++) {
        let sum = 0, cnt = 0;
        // (every other px each way: a 2 px bar still crosses a read row)
        if (!f) {
          for (let y = r * FTILE; y < (r + 1) * FTILE; y += 2) for (let i = y * fw + c * FTILE, e = i + FTILE; i < e; i += 2) sum += Math.abs(A[i] - B[i]);
          d[r * cols + c] = sum / (FTILE * FTILE / 4);
          continue;
        }
        for (let y = r * FTILE; y < (r + 1) * FTILE; y += 2) for (let x = c * FTILE; x < (c + 1) * FTILE; x += 2) {
          const X = x - fw / 2, Y = y - fh / 2, ax = Math.round(x - (f.tx + f.s * X - f.q * Y)), ay = Math.round(y - (f.ty + f.q * X + f.s * Y));
          if (ax < 0 || ay < 0 || ax >= fw || ay >= fh) continue;
          sum += Math.abs(A[ay * fw + ax] - B[y * fw + x]); cnt++;
        }
        d[r * cols + c] = cnt ? sum / cnt : 0;
      }
      diff.push(d);
    }
    // one element is the marked tiles of one region that changed over the four steps around its mark (a growing disc
    // lands on its rim: its arcs are one element); `js` is the frame it rests in, step `d` its change
    const lap = (a, b, k) => Math.max(0, Math.min(a[k + 2], b[k + 2]) - Math.max(a[k], b[k])) / Math.min(a[k + 2] - a[k], b[k + 2] - b[k]);
    const gap = (a, b, k) => Math.max(a[k], b[k]) - Math.min(a[k + 2], b[k + 2]);
    const group = (js, d, mark, u, into) => {
      const here = [];
      for (const g of blobs({ d: u, cols, rows }, F_CHANGE, 1)) {
        // (the element at rest is where its region rests: a slide's path beside it is not it)
        const at = { c0: cols, r0: rows, c1: -1, r1: -1 };
        let sum = 0;
        for (let r = g.r0; r <= g.r1; r++) for (let c = g.c0; c <= g.c1; c++) if (mark[r * cols + c] && u[r * cols + c] > F_CHANGE) { at.c0 = Math.min(at.c0, c); at.c1 = Math.max(at.c1, c); at.r0 = Math.min(at.r0, r); at.r1 = Math.max(at.r1, r); sum += d[r * cols + c]; }
        if (at.c1 < 0) continue;
        const box = [Math.max(0, (at.c0 - 1) * FTILE), Math.max(0, (at.r0 - 1) * FTILE), Math.min(fw, (at.c1 + 2) * FTILE), Math.min(fh, (at.r1 + 2) * FTILE)];
        if (into.some((x) => Math.abs(x.j - js) <= 3 && iou(x.box, box) > 0.5)) continue;
        here.push({ j: js, box, sum });
      }
      // (a flat box changes only at its edges: its leading and trailing edges mark two strips on the same rows or
      // columns, an edge apart; together they are the box, which is what moved)
      for (let p = 0; p < here.length; p++) for (let q = p + 1; q < here.length; q++) {
        const [a, b] = [here[p].box, here[q].box];
        if ([0, 1].some((k) => lap(a, b, 1 - k) >= 0.8 && gap(a, b, k) <= Math.min(a[3 - k] - a[1 - k], b[3 - k] - b[1 - k]))) into.push({ j: js, box: unionBox([a, b]).map(Math.round), sum: here[p].sum + here[q].sum });
      }
      into.push(...here);
    };
    // landings: tiles that changed at step j and hold still the three steps after
    // (read from the last landing back: of an element's landings a few frames apart, its last is where it rests)
    const seeds = [];
    for (let j = diff.length - 4; j >= 0; j--) {
      if (!diff[j] || !diff[j + 1] || !diff[j + 2] || !diff[j + 3]) continue;
      const land = new Uint8Array(cols * rows), u = new Float32Array(cols * rows);
      for (let k = 0; k < u.length; k++) {
        land[k] = diff[j][k] > F_CHANGE && diff[j + 1][k] < F_CHANGE && diff[j + 2][k] < F_CHANGE && diff[j + 3][k] < F_CHANGE ? 1 : 0;
        for (let q = Math.max(0, j - 3); q <= j; q++) if (diff[q]) u[k] = Math.max(u[k], diff[q][k]);
      }
      group(j + 1, diff[j], land, u, seeds);
    }
    // take-offs: tiles that held still the three steps before step j and change at it and the step after. An exit or
    // a flick off leaves ground behind that no landing explains, so it is followed on from its last frame at rest (the
    // first take-off first: the track from it holds the element's later ones). A tile that changes once and holds is a
    // landing, read as one
    const offs = [];
    for (let j = 3; j + 1 < diff.length; j++) {
      if (!diff[j] || !diff[j + 1] || !diff[j - 1] || !diff[j - 2] || !diff[j - 3]) continue;
      const off = new Uint8Array(cols * rows), u = new Float32Array(cols * rows);
      for (let k = 0; k < u.length; k++) {
        off[k] = diff[j][k] > F_CHANGE && diff[j + 1][k] > F_CHANGE && diff[j - 1][k] < F_CHANGE && diff[j - 2][k] < F_CHANGE && diff[j - 3][k] < F_CHANGE ? 1 : 0;
        for (let q = j; q <= Math.min(diff.length - 1, j + 3); q++) if (diff[q]) u[k] = Math.max(u[k], diff[q][k]);
      }
      group(j, diff[j], off, u, offs);
    }
    // (the latest landing first: it is where its element rests, and the track from it holds the element's earlier
    // landings, a growing disc's rims and a slide's last creeps, which are then not read again; then the take-offs
    // no landing's track holds)
    seeds.sort((a, b) => b.j - a.j || b.sum - a.sum);
    offs.sort((a, b) => a.j - b.j || b.sum - a.sum);
    for (const sd of offs) sd.off = true;
    // (a track that never moves, an element appearing in place, holds its landings but is no move: only moving tracks
    // count toward MAX_TRACKS, else a busy chunk's latest frames would use it all and its earliest go unread. A part of
    // it taking off later is its own element)
    const tracks = [], quiet = [];
    // (a track holds a seed where it sits on it and still matches its look: a large still region whose one part leaves
    // matches it less, and that part's take-off is its own)
    const holds = (t, sd) => t.some((p) => {
      if (p.j !== sd.j || p.c < HOLD) return false;
      const bw = (t.box[0] * p.s) / 2, bh = (t.box[1] * p.s) / 2;
      const ox = Math.max(0, Math.min(sd.box[2], p.x + bw) - Math.max(sd.box[0], p.x - bw)), oy = Math.max(0, Math.min(sd.box[3], p.y + bh) - Math.max(sd.box[1], p.y - bh));
      return ox * oy >= 0.6 * (sd.box[2] - sd.box[0]) * (sd.box[3] - sd.box[1]);
    });
    const near = new Set([...cuts].map((i) => i - c0));
    // (past the per-chunk track cap the rest of the chunk goes unread: said, not silent)
    const cands = [...seeds, ...offs];
    let seen = 0;
    for (const sd of cands) {
      if (tracks.length >= MAX_TRACKS) { capped.push({ from: r3((first + c0) / fps), to: r3((first + Math.min(c0 + span, n)) / fps), skipped: cands.length - seen }); break; }
      seen++;
      const tw = sd.box[2] - sd.box[0], th = sd.box[3] - sd.box[1];
      if (tw * th > 0.5 * fw * fh || tracks.some((t) => holds(t, sd)) || (!sd.off && quiet.some((t) => holds(t, sd)))) continue;
      // (a designed element's move starts at rest, where it appears, or at a cut, and ends at rest, where it leaves,
      // or at a cut: a read that never settles, a hand or a face wobbling, is no element's move. From a landing, the
      // element must rest on and its move is followed back; from a take-off, it must rest back and is followed on)
      const [rest, move] = sd.off ? [-1, 1] : [1, -1];
      const still = follow(F, pyr, sd.j, sd.box, rest, { max: 12, cuts: near, away: false });
      if (still.end !== "rest") continue;
      const went = follow(F, pyr, sd.j, sd.box, move, { cuts: near, away: true });
      if (went.end === "max") continue;
      const t = sd.off ? [...still.reverse(), ...went.slice(1)] : [...went.reverse(), ...still.slice(1)];
      t.box = [tw, th];
      (t.some((p) => Math.hypot(p.x - t[0].x, p.y - t[0].y) > 1 || Math.abs(Math.log(p.s)) > 0.03) ? tracks : quiet).push(t);
    }
    const grounds = new Map();
    const groundAt = (j) => { if (!grounds.has(j)) grounds.set(j, groundOf(pyr(j, 0), pyr(j, 1), pyr(j + 1, 0), pyr(j + 1, 1))); return grounds.get(j); };
    for (const t of tracks) {
      // the move: its steps past rest (in the chunk's frames), as analysis px and the film's step indices
      // (a lone jump in size at its first frame, where the rest of it barely scales, is a mismatch there, not a pop;
      // and a track that ends within 3% of the size it starts at does not scale: its frames' size is the search's noise)
      const ls = (k) => Math.abs(Math.log(t[k].s / t[k - 1].s));
      if (t.length > 3 && ls(1) > 0.4 && Math.abs(Math.log(t[t.length - 1].s / t[1].s)) < 0.1) t.shift();
      const flat = Math.abs(Math.log(t[t.length - 1].s / t[0].s)) < 0.03;
      const mv = [];
      for (let k = 1; k < t.length; k++) {
        const a = t[k - 1], b = t[k], dx = b.x - a.x, dy = b.y - a.y, ds = flat ? 0 : b.s / a.s - 1;
        if (Math.hypot(dx, dy) >= REST_PX || Math.abs(ds) >= REST_S) mv.push({ k, i: c0 + a.j, dx, dy, ds, c: Math.min(a.c, b.c), b });
      }
      // (a track whose look holds under KEEP through most of its move is no rigid element: a wipe, a hand)
      if (mv.length < 2 || mv.map((x) => x.c).sort((x, y) => x - y)[mv.length >> 1] < KEEP) continue;
      // (a track that moves as the ground around it moves, a wall's edge behind a handheld selfie, is the camera's, not
      // an element's. The coarse camera fit can be carried by a person in front, so where the camera moves, the ground
      // is read beside the track: the textured patches nearest it, followed a step; with too few, the coarse camera's
      // move there says. Its largest RIDE_STEPS steps are read: a drawn element moves over its ground, not with it)
      const rides = mv.slice().sort((p, q) => Math.hypot(q.dx, q.dy) - Math.hypot(p.dx, p.dy)).slice(0, RIDE_STEPS);
      let yes = 0, no = 0;
      for (const m of rides) {
        if (ridesGround(t, m, () => groundAt(t[m.k - 1].j), st[m.i]?.cam, { kx, w, h })) yes++; else no++;
        if (yes >= 0.6 * rides.length || no > 0.4 * rides.length) break;
      }
      if (yes >= 0.6 * rides.length) continue;
      const i0 = mv[0].i, i1 = mv[mv.length - 1].i;
      // (a chunk's last OVERLAP frames are the next chunk's first: a move starting there is read whole there)
      if (c0 + CHUNK < n - 4 && i0 - c0 >= CHUNK) continue;
      const boxOf = (p) => { const bw = (t.box[0] * p.s) / 2, bh = (t.box[1] * p.s) / 2; return [r2((p.x - bw) / fw), r2((p.y - bh) / fh), r2((p.x + bw) / fw), r2((p.y + bh) / fh)]; };
      const chainOf = [];
      for (let i = i0; i <= i1; i++) {
        const m = mv.find((x) => x.i === i);
        // shortcut: an element's turn is followed (a flick off) but not reported; report it when a reel needs element spins
        const p = m ? { tx: r2(m.dx * kx), ty: r2(m.dy * kx), zoom: r3(m.ds), rot: 0 } : { tx: 0, ty: 0, zoom: 0, rot: 0 };
        chainOf.push({ i, box: boxOf(m ? m.b : t[t.length - 1]), p: { ...p, n: 0, box: boxOf(m ? m.b : t[t.length - 1]) } });
      }
      out.push({ kind: "move", from: i0, to: i1, box: unionBox(chainOf.map((x) => x.box)), chain: chainOf, fine: true, hold: r2(Math.min(...mv.map((x) => x.c))) });
    }
  }
  // one element read twice (in two chunks, or by two of its landings: a disc's arcs, an underline's two ends) is one:
  // a read whose every step the larger read's move explains (its travel, and its scale about its centre) is that one
  const area = (b) => (b[2] - b[0]) * (b[3] - b[1]);
  const explains = (big, small) => {
    const steps = small.chain.filter((x) => x.i >= big.from && x.i <= big.to);
    if (steps.length < 0.8 * small.chain.length) return false;
    let err = 0, mag = 0, zerr = 0, zmag = 0;
    for (const x of steps) {
      const y = big.chain.find((z) => z.i === x.i);
      const bc = [((y.box[0] + y.box[2]) / 2) * w, ((y.box[1] + y.box[3]) / 2) * h], sc = [((x.box[0] + x.box[2]) / 2) * w, ((x.box[1] + x.box[3]) / 2) * h];
      err += Math.hypot(x.p.tx - (y.p.tx + y.p.zoom * (sc[0] - bc[0])), x.p.ty - (y.p.ty + y.p.zoom * (sc[1] - bc[1])));
      mag += Math.hypot(x.p.tx, x.p.ty);
      zerr += Math.abs(x.p.zoom - y.p.zoom); zmag += Math.abs(x.p.zoom);
    }
    return err <= 0.3 * mag + 0.5 * steps.length && zerr <= 0.2 * zmag + 0.03 * steps.length;
  };
  out.sort((a, b) => area(b.box) - area(a.box) || b.to - b.from - (a.to - a.from));
  const kept = [];
  for (const e of out) {
    const k = kept.find((x) => x.from <= e.to && e.from <= x.to && (iou(x.box, e.box) > 0.6 || explains(x, e)));
    // (of two reads of one element, the longer one's moves are kept)
    if (k && iou(k.box, e.box) > 0.6 && e.to - e.from > k.to - k.from) Object.assign(k, { from: e.from, to: e.to, chain: e.chain, hold: e.hold, box: unionBox([k.box, e.box]) });
    else if (k) k.box = unionBox([k.box, e.box]); else kept.push(e);
  }
  const moves = kept.sort((a, b) => a.from - b.from);
  // (capped chunks ride on the result: the review's cue sheet names them as unmeasured coverage)
  moves.capped = capped;
  return moves;
}

// ---------------------------------------------------------------- sound

const SR = 16000, HOP = 32, WIN = 512;
// onsets at least this far apart (s), and past this many standard deviations of the flux
const ONSET_GAP = 0.05, ONSET_K = 2.2;
const BANDS = [["low", 0, 150], ["mid", 150, 2000], ["high", 2000, 8000]];

/** In-place radix-2 FFT of re/im (length a power of two). */
function fft(re, im) {
  const n = re.length;
  for (let i = 1, j = 0; i < n; i++) {
    let bit = n >> 1;
    for (; j & bit; bit >>= 1) j ^= bit;
    j ^= bit;
    if (i < j) { [re[i], re[j]] = [re[j], re[i]]; [im[i], im[j]] = [im[j], im[i]]; }
  }
  for (let len = 2; len <= n; len <<= 1) {
    const a = (-2 * Math.PI) / len, wr = Math.cos(a), wi = Math.sin(a);
    for (let i = 0; i < n; i += len) {
      let cr = 1, ci = 0;
      for (let k = 0; k < len / 2; k++) {
        const ur = re[i + k], ui = im[i + k], vr = re[i + k + len / 2] * cr - im[i + k + len / 2] * ci, vi = re[i + k + len / 2] * ci + im[i + k + len / 2] * cr;
        re[i + k] = ur + vr; im[i + k] = ui + vi; re[i + k + len / 2] = ur - vr; im[i + k + len / 2] = ui - vi;
        const t = cr * wr - ci * wi; ci = cr * wi + ci * wr; cr = t;
      }
    }
  }
}

/**
 * The sound of mono PCM `x` (SR Hz) from `start` s: onsets to 2 ms ([t, band (where its rise is), hz (its loudest
 * partial), db (its peak level), tonal (one partial holds most of it: a pure tone)]), and the music's edits: where its
 * low end drops out (40 ms or more, 20 dB under its running level) and where all sound starts or stops.
 */
function soundOf(x, start = 0) {
  const frames = Math.max(0, Math.floor((x.length - WIN) / HOP));
  const bins = WIN / 2, hz = SR / WIN, win = new Float32Array(WIN);
  for (let i = 0; i < WIN; i++) win[i] = 0.5 - 0.5 * Math.cos((2 * Math.PI * i) / WIN);
  const band = BANDS.map(([, lo, hi]) => [Math.floor(lo / hz), Math.min(bins, Math.ceil(hi / hz))]);
  const energy = BANDS.map(() => new Float32Array(frames)), flux = BANDS.map(() => new Float32Array(frames));
  const total = new Float32Array(frames), peakHz = new Float32Array(frames), tonal = new Uint8Array(frames), spread = new Float32Array(frames);
  let prev = new Float32Array(bins);
  const re = new Float32Array(WIN), im = new Float32Array(WIN);
  for (let f = 0; f < frames; f++) {
    for (let i = 0; i < WIN; i++) { re[i] = x[f * HOP + i] * win[i]; im[i] = 0; }
    fft(re, im);
    const mag = new Float32Array(bins);
    let sum = 0, top = 0, topAt = 0;
    for (let k = 1; k < bins; k++) { mag[k] = Math.hypot(re[k], im[k]); sum += mag[k] * mag[k]; if (k * hz >= 40 && mag[k] > top) { top = mag[k]; topAt = k; } }
    band.forEach(([a, b], j) => {
      let e = 0, fl = 0;
      for (let k = Math.max(1, a); k < b; k++) { e += mag[k] * mag[k]; const d = Math.log1p(mag[k]) - Math.log1p(prev[k]); if (d > 0) fl += d; }
      energy[j][f] = e; flux[j][f] = fl;
    });
    total[f] = sum; peakHz[f] = topAt * hz;
    // (how wide the spectrum is around its centre, Hz: music gets fuller at a chorus while its loudness holds)
    let m1 = 0, m0 = 0;
    for (let k = 1; k < bins; k++) { m1 += k * mag[k]; m0 += mag[k]; }
    let sp = 0;
    for (let k = 1; k < bins; k++) sp += mag[k] * Math.abs(k - m1 / (m0 || 1));
    spread[f] = m0 > 0 ? (sp / m0) * hz : 0;
    // (a pure tone: its loudest partial and the bins either side hold most of the energy)
    let near = 0;
    for (let k = Math.max(1, topAt - 2); k <= Math.min(bins - 1, topAt + 2); k++) near += mag[k] * mag[k];
    tonal[f] = sum > 0 && near / sum > 0.8 && topAt * hz > 200 ? 1 : 0;
    prev = mag;
  }
  const db = (e) => r1(10 * Math.log10(e / (WIN * WIN / 8) + 1e-12));
  const T = (f) => r3(start + (f * HOP + WIN / 2) / SR);
  // onsets, band by band (a sub boom moves 4 bins, a hi-hat 60: summed, the low end would never count): peaks of
  // each band's flux past its mean + ONSET_K sd where the band also rises 3 dB, at least ONSET_GAP apart; the bands'
  // onsets within 30 ms are one, named by the band that rose most
  const gap = Math.round((ONSET_GAP * SR) / HOP), back3 = Math.round((0.04 * SR) / HOP), found = [];
  flux.forEach((fl, j) => {
    const mean = fl.reduce((a2, v) => a2 + v, 0) / (frames || 1);
    const sd = Math.sqrt(fl.reduce((a2, v) => a2 + (v - mean) ** 2, 0) / (frames || 1)) || 1;
    for (let f = 1; f < frames - 1; f++) {
      const z = (fl[f] - mean) / sd;
      if (z < ONSET_K) continue;
      let peak = true;
      for (let g = Math.max(0, f - gap); g <= Math.min(frames - 1, f + gap); g++) if (fl[g] > fl[f] || (fl[g] === fl[f] && g < f)) { peak = false; break; }
      if (!peak) continue;
      const e = energy[j], rise = 10 * Math.log10((e[Math.min(frames - 1, f + 2)] + 1e-9) / (Math.min(...e.slice(Math.max(0, f - back3), f + 1)) + 1e-9));
      if (rise >= 3) found.push({ f, j, z });
    }
  });
  const merge = Math.round((0.03 * SR) / HOP), onsets = [];
  for (const o of found.sort((p2, q) => q.z - p2.z)) {
    if (onsets.some((x) => Math.abs(x.f - o.f) <= merge)) continue;
    onsets.push(o);
  }
  onsets.sort((p2, q) => p2.f - q.f);
  // (its level, partial and tone where it is loudest in its first 32 ms: the window at the onset itself is half silence)
  const onsetRows = onsets.map(({ f, j }) => {
    let at = f;
    for (let g = f; g < Math.min(frames, f + 16); g++) if (total[g] > total[at]) at = g;
    return [T(f), BANDS[j][0], Math.round(peakHz[at]), db(total[at]), tonal[at] === 1];
  });
  // the low end out: 60 ms or more 20 dB under its median over the 2 s before
  const low = energy[0], drops = [];
  const back = Math.round((2 * SR) / HOP), min = Math.round((0.06 * SR) / HOP);
  let run = -1;
  for (let f = back; f <= frames; f++) {
    // (against the low end's median over the 2 s before: a kick's gaps are not a drop-out, a bass line going quiet is)
    let ref = 0;
    if (f < frames) { const xs = []; for (let g = f - back; g < f; g += 4) xs.push(low[g]); ref = xs.sort((p, q) => p - q)[xs.length >> 1]; }
    const out = f < frames && low[f] < ref * 0.01 && ref > 1e-6 * WIN * WIN;
    if (out && run < 0) run = f;
    if (!out && run >= 0) { if (f - run >= min) drops.push([T(run), T(f)]); run = -1; }
  }
  // all sound starting or stopping: the level crossing -50 dB for 100 ms or more
  const loud = Array.from(total, (e) => db(e) > -50), hold = Math.round((0.1 * SR) / HOP), entries = [], stops = [];
  for (let f = 1; f < frames - hold; f++) {
    if (loud[f] === loud[f - 1]) continue;
    let steady = true;
    for (let g = f; g < f + hold; g++) if (loud[g] !== loud[f]) { steady = false; break; }
    if (steady) (loud[f] ? entries : stops).push(T(f));
  }
  // (per hop, in memory only: lib/perception.js reads the film's loudness, flux and fullness from them)
  const fluxAll = new Float32Array(frames);
  for (let f = 0; f < frames; f++) fluxAll[f] = flux[0][f] + flux[1][f] + flux[2][f];
  return { onsets: onsetRows, drops, entries, stops, levels: { start, t0: (WIN / 2) / SR, hop: HOP / SR, energy: total, flux: fluxAll, spread } };
}

/** The sound of `file` (from `from` for `seconds`, 0: to the end), or null when it has none. */
function soundOfFile(file, { from = 0, seconds = 0 } = {}) {
  try { return soundOf(decodePcm(file, { start: from, seconds, sr: SR }), from); } catch { return null; }
}

// ---------------------------------------------------------------- moments

// a moment is at most this long: a longer event (a travelling shot) is its own moment, never swallowing the ones inside it
const MOMENT_S = 1.6;
// a reveal is a moment past this much change (tile change summed over its steps, per tile of the frame)
const APPEAR_MIN = 1;
// sound is on a moment within this of one of its key frames (s)
const SYNC_S = 0.25;
// cuts this many frames apart or closer are one strobe
const STROBE_FRAMES = 6;

/** Signed per-frame amounts along their own mean heading: { per_frame, dir (deg) }. */
function along(vx, vy) {
  const sx = vx.reduce((a, x) => a + x, 0), sy = vy.reduce((a, x) => a + x, 0), n = Math.hypot(sx, sy) || 1;
  return { per_frame: vx.map((x, i) => (x * sx + vy[i] * sy) / n), dir: Math.round((Math.atan2(sy, sx) * 180) / Math.PI) };
}

/** Whether a travel's per-frame amounts `v` jump: it turns back mid-move past a fifth of its peak, or one frame is three times both neighbours. */
function jumps(v) {
  const top = Math.max(0, ...v.map(Math.abs)), sign = Math.sign(v.reduce((a, x) => a + x, 0));
  // (the last two frames may come back: an overshoot settling)
  for (let i = 0; i < v.length - 2; i++) if (Math.sign(v[i]) === -sign && Math.abs(v[i]) > 0.2 * top) return true;
  for (let i = 1; i < v.length - 1; i++) if (Math.abs(v[i]) > 3 * Math.max(Math.abs(v[i - 1]), Math.abs(v[i + 1]), 0.05 * top)) return true;
  return false;
}

/** A motion entry (the moment format) from per-frame values, or null when it moves too little to matter. */
/** Whether a box (shares of the frame, [x0, y0, x1, y1]) is wholly inside the frame, clear of its edges. */
const onFrame = (b) => !b || (b[0] > 0.005 && b[1] > 0.005 && b[2] < 0.995 && b[3] < 0.995);

function motionEntry(part, kind, vals, unit, firstFrame, { min, dir = null, cut = false, sharp = null, floor = 0.05 } = {}) {
  // (the move is its frames past a twentieth of its peak (`floor`): the drift a run starts or ends in is not the move;
  // a fine element's read is good to a hundredth of a pop's first frame, so its tail is kept to there)
  const top = Math.max(0, ...vals.map(Math.abs));
  let a = 0, b = vals.length - 1;
  while (a < b && Math.abs(vals[a]) < floor * top) a++;
  while (b > a && Math.abs(vals[b]) < floor * top) b--;
  if (a > 0 || b < vals.length - 1) {
    if (sharp) sharp = { rest: sharp.rest, at: sharp.at.slice(a, b + 1) };
    vals = vals.slice(a, b + 1);
    firstFrame += a;
  }
  if (!(vals.length >= 2) || Math.abs(vals.reduce((x, y) => x + y, 0)) < min) return null;
  const c = curveOf(vals, { cut });
  const out = { part, kind, start_frame: firstFrame, per_frame: c.per_frame, unit, ...(dir !== null ? { dir } : {}), total: c.total, ease: c.ease, fit: c.fit, factor: c.accel, decel: c.decel, frames: vals.length, peak_frame: firstFrame + c.peak, overshoot: c.overshoot, stops: c.stops, settle_frames: c.settle };
  if (sharp) {
    const rest = sharp.rest, at = sharp.at[c.peak];
    if (rest > 0 && Number.isFinite(at)) out.blur = r2(Math.max(0, 1 - at / rest));
  }
  return out;
}

/**
 * The moments of film `fr` (framesOf), its steps and events, and its sound (soundOf, or null): see the header.
 * `k` turns analysis px into the source's.
 */
function momentsOf(fr, st, ev, sound) {
  const { fps, first } = fr;
  const k = fr.src[0] / fr.w;
  const T = (i) => r3((first + i + 1) / fps);
  const n = st.length;
  const kept = ev.filter((e) => e.kind !== "appear" || e.amount >= APPEAR_MIN);
  // strobes: runs of cuts STROBE_FRAMES apart or closer are one event
  // (a swap is a cut of part of the frame: a run of them is a strobe too)
  const isHard = (e) => e.kind === "cut" || e.kind === "swap";
  const cuts = kept.filter(isHard), rest = kept.filter((e) => !isHard(e));
  const merged = [];
  for (const c of cuts) {
    const last = merged[merged.length - 1];
    if (last && c.from - last.to <= STROBE_FRAMES) { last.to = c.to; last.cuts.push(c.from); last.box = unionBox([last.box, c.box]); if (c.kind === "cut") last.kind = "cut"; } else merged.push({ ...c, cuts: [c.from] });
  }
  const events = [...merged, ...rest].sort((a, b) => a.from - b.from);
  const longEv = (e) => (e.to - e.from + 1) / fps > MOMENT_S;
  // groups: events overlapping (two steps apart at most) while the group stays MOMENT_S long; a long event alone
  // groups: moves, camera moves, cuts and flashes that overlap (a cut also takes what ends or starts within two
  // steps of it: a whip into a cut, a spin carried out of one) while the group stays MOMENT_S long; a long event alone;
  // then each reveal joins the group it overlaps most (at least half of it), else groups with the reveals it overlaps
  const spanOf = (g) => [Math.min(...g.map((y) => y.from)), Math.max(...g.map((y) => y.to))];
  const fits = (g, e) => { const [a, b] = spanOf(g); return (Math.max(b, e.to) - Math.min(a, e.from) + 1) / fps <= MOMENT_S; };
  const touches = (g, e) => {
    const [a, b] = spanOf(g), slack = e.kind === "cut" || g.some((y) => y.kind === "cut") ? 2 : 0;
    return e.from <= b + slack && e.to >= a - slack;
  };
  const groups = [];
  for (const e of events.filter((x) => x.kind !== "appear")) {
    const g = longEv(e) ? null : groups.find((x) => !longEv(x[0]) && touches(x, e) && fits(x, e));
    if (g) g.push(e); else groups.push([e]);
  }
  for (const e of events.filter((x) => x.kind === "appear")) {
    const len = e.to - e.from + 1, over = (g) => { const [a, b] = spanOf(g); return Math.max(0, Math.min(b, e.to) - Math.max(a, e.from) + 1); };
    const g = longEv(e) ? null : groups.filter((x) => !longEv(x[0]) && over(x) >= len / 2 && fits(x, e)).sort((x, y) => over(y) - over(x))[0];
    if (g) g.push(e); else groups.push([e]);
  }
  groups.sort((x, y) => spanOf(x)[0] - spanOf(y)[0]);
  const sharpRest = (a, b) => {
    const around = [];
    for (let i = Math.max(0, a - 6); i < a; i++) around.push(st[i].sharp);
    for (let i = b + 1; i <= Math.min(n - 1, b + 6); i++) around.push(st[i].sharp);
    return around.length ? around.sort((x, y) => x - y)[around.length >> 1] : 0;
  };
  const moments = groups.map((g) => {
    const a = Math.min(...g.map((e) => e.from)), b = Math.max(...g.map((e) => e.to));
    const sharp = (from, to) => ({ rest: sharpRest(from, to), at: st.slice(from, to + 1).map((s) => s.sharp) });
    const motion = [];
    const keys = [];
    for (const e of g) {
      keys.push({ i: e.from, to: "start" });
      if (isHard(e)) { for (const c of e.cuts) keys.push({ i: c, to: "cut" }); continue; }
      if (e.kind === "camera") {
        const s = st.slice(e.from, e.to + 1), cams = s.map((x) => x.cam || { tx: 0, ty: 0, zoom: 0, rot: 0 });
        const cutAfter = isCut(st[e.to + 1] || {}) || isCut(st[e.to + 2] || {});
        const pan = along(cams.map((c) => c.tx * k), cams.map((c) => c.ty * k));
        // (a "camera" a person on camera carries is the person moving: the subject's travel, scale and turn)
        const sub = Boolean(e.subject), who = sub ? "subject" : "frame";
        const m = [
          motionEntry(who, sub ? "turn" : "roll", cams.map((c) => c.rot), "deg/frame", first + e.from + 1, { min: 1.5, cut: cutAfter, sharp: sharp(e.from, e.to) }),
          motionEntry(who, sub ? "travel" : "pan", pan.per_frame, "px/frame", first + e.from + 1, { min: 0.03 * fr.src[0], dir: pan.dir, cut: cutAfter, sharp: sharp(e.from, e.to) }),
          motionEntry(who, sub ? "scale" : "zoom", cams.map((c) => c.zoom * 100), "%/frame", first + e.from + 1, { min: 3, cut: cutAfter, sharp: sharp(e.from, e.to) }),
        ].filter(Boolean);
        // carried across a cut: the next shot's camera or largest part still turning or travelling the same way
        if (cutAfter && m.length) {
          const c = st.findIndex((x, i) => i > e.to && isCut(x));
          // (the first step or two past a cut often track nothing: the new shot's first frames are its blur)
          let after = st.slice(c + 1, c + 11).map((x) => x.cam || x.parts[0] || null), skip = 0;
          while (after.length && !after[0] && after.length > 8) { after = after.slice(1); skip++; }
          const main = [...m].sort((x, y) => Math.max(...y.per_frame.map(Math.abs)) / (y.unit === "px/frame" ? fr.src[0] / 100 : 1) - Math.max(...x.per_frame.map(Math.abs)) / (x.unit === "px/frame" ? fr.src[0] / 100 : 1))[0];
          const val = (x) => (!x ? 0 : main.unit === "deg/frame" ? x.rot : main.unit === "%/frame" ? x.zoom * 100 : Math.hypot(x.tx, x.ty) * k);
          const vals = [];
          for (const x of after) { const v = val(x); if (Math.abs(v) < 0.05 * Math.max(...main.per_frame.map(Math.abs))) break; vals.push(r2(v)); }
          if (vals.length >= 2 && (main.unit !== "deg/frame" || Math.sign(vals[0]) === Math.sign(main.total))) main.carried = { across_cut: r3(T(c) - 0.5 / fps), first_frame: first + c + skip + 2, per_frame: vals, settle_frames: vals.length };
        }
        motion.push(...m);
        const peak = m[0] ? m[0].peak_frame - first - 1 : e.from;
        keys.push({ i: peak, to: "peak" }, { i: e.to, to: "end" });
        continue;
      }
      if (e.kind === "move") {
        const c = e.chain, parts = c.map((x) => x.p);
        const tr = along(parts.map((p) => p.tx * k), parts.map((p) => p.ty * k));
        const who = e.subject ? "subject" : "element";
        // (a coarse travel whose path jumps, a turn back mid-move or a frame three times both its neighbours, is the
        // tracker changing what it follows, not a move: it is left out)
        const m = [
          !e.fine && jumps(tr.per_frame) ? null : motionEntry(who, "travel", tr.per_frame, "px/frame", first + e.from + 1, { min: e.fine ? FINE_TRAVEL : 0.02 * fr.src[0], dir: tr.dir, sharp: sharp(e.from, e.to), floor: e.fine ? 0.01 : 0.05 }),
          // (a step whose box meets the frame's edge is the element coming on or going off: its seen size changes, it does not scale)
          motionEntry(who, "scale", c.map((x) => (onFrame(x.box) ? x.p.zoom * 100 : 0)), "%/frame", first + e.from + 1, { min: e.fine ? FINE_SCALE : 4, floor: e.fine ? 0.01 : 0.05 }),
          motionEntry(who, "turn", parts.map((p) => p.rot), "deg/frame", first + e.from + 1, { min: 3 }),
        ].filter(Boolean);
        motion.push(...m);
        if (m[0]) keys.push({ i: m[0].peak_frame - first - 1, to: "peak" });
        keys.push({ i: e.to, to: "end" });
        continue;
      }
      if (e.kind === "appear") {
        const per = new Map();
        for (const x of e.chain) per.set(x.i, (per.get(x.i) || 0) + x.amount);
        const vals = [];
        for (let i = e.from; i <= e.to; i++) vals.push(per.get(i) || 0);
        const sum = vals.reduce((s, v) => s + v, 0) || 1;
        const m = motionEntry(e.subject ? "subject" : "element", "reveal", vals.map((v) => v / sum), "share/frame", first + e.from + 1, { min: 0.5 });
        if (m) { m.box = e.box; motion.push(m); }
        keys.push({ i: e.to, to: "end" });
        continue;
      }
      if (e.kind === "flash") keys.push({ i: e.from, to: "peak" });
    }
    // its two largest reveals only: the rest of a busy moment's tile changes are its texture, not its moves
    const size = (m) => m.frames * (m.box[2] - m.box[0]) * (m.box[3] - m.box[1]);
    for (const m of motion.filter((x) => x.kind === "reveal").sort((x, y) => size(y) - size(x)).slice(2)) motion.splice(motion.indexOf(m), 1);
    // what the moment is, by its strongest event: a cut or a strobe, a flash, a camera move, an element move, a reveal
    const order = ["cut", "swap", "flash", "camera", "move", "appear"];
    const lead = [...g].sort((x, y) => order.indexOf(x.kind) - order.indexOf(y.kind))[0];
    const hard = g.filter(isHard).flatMap((e) => e.cuts).sort((x, y) => x - y);
    const cutCount = hard.length;
    // traits the pixels show
    const traits = {};
    const ch = st.slice(a, b + 1).map((s) => s.change);
    const cad = cadenceOf(ch);
    if (cad >= 1.2) traits.cadence = cad;
    const blur = Math.max(0, ...motion.map((m) => m.blur || 0));
    if (blur >= 0.25) traits.smear = r2(blur);
    const fl = g.find((e) => e.kind === "flash");
    if (fl) traits.flash = fl.tone;
    if (cutCount >= 3) traits.strobe = r2(cutCount / ((b - a + 1) / fps));
    if (motion.some((m) => m.overshoot >= 3 || m.ease === "spring" || m.ease === "out-back")) traits.spring = true;
    // parallax: in one step the camera and a part (or two parts) travel the same way at different speeds
    const layered = [];
    for (let i = a; i <= b; i++) {
      const vs = [st[i].cam, ...st[i].parts].filter(Boolean).map((x) => [x.tx, x.ty]).filter(([x, y]) => Math.hypot(x, y) > 1);
      let best = 0;
      for (let p = 0; p < vs.length; p++) for (let q = p + 1; q < vs.length; q++) {
        const [u, v] = [vs[p], vs[q]], cos = (u[0] * v[0] + u[1] * v[1]) / (Math.hypot(...u) * Math.hypot(...v)), ratio = Math.max(Math.hypot(...u) / Math.hypot(...v), Math.hypot(...v) / Math.hypot(...u));
        if (cos > 0.8 && ratio > 1.4 && ratio < 8) best = Math.max(best, ratio);
      }
      if (best) layered.push(best);
    }
    // (layers sliding the same way at different speeds for three steps or more: depth)
    if (layered.length >= 3) traits.parallax = r2(layered.sort((x, y) => x - y)[layered.length >> 1]);
    // boil: a reveal that keeps changing without arriving anywhere (its frames differ step to step, not first to last)
    const ap = g.find((e) => e.kind === "appear" && e.to - e.from >= 8);
    if (ap) {
      const m = tileMap(fr.frames[ap.from], fr.frames[ap.to + 1], fr.w, fr.h);
      const [x0, y0, x1, y1] = ap.box.map((v, j) => Math.floor(v * (j % 2 ? m.rows : m.cols)));
      let net = 0, cnt = 0;
      for (let r = y0; r < Math.max(y0 + 1, y1); r++) for (let c = x0; c < Math.max(x0 + 1, x1); c++) { net += m.d[r * m.cols + c] || 0; cnt++; }
      const stepMean = ap.chain.reduce((s, x) => s + x.amount, 0) / ap.chain.length / Math.max(1, cnt);
      if (cnt && net / cnt < 0.5 * stepMean) traits.boil = true;
    }
    // stagger: the starts of its element moves and reveals, when there are two or more
    const starts = [...new Set(g.filter((e) => e.kind === "move" || e.kind === "appear").map((e) => e.from))].sort((x, y) => x - y);
    // (a strobe's stagger is the gaps between its cuts and swaps)
    const beats = hard.length >= 3 ? hard : starts.length >= 2 ? starts : hard;
    const stagger = beats.length >= 2 ? beats.slice(1).map((s, j) => r3((s - beats[j]) / fps)) : null;
    // the sound on it: each onset within SYNC_S of the moment, set against its nearest key frame
    const from = T(a) - 1 / fps, to = T(b);
    const keyTimes = keys.map((x) => ({ ...x, t: T(x.i) - (x.to === "start" || x.to === "cut" ? 1 / fps : 0) }));
    // (a sound is set against a cut, then a peak, then a start or an end: what it most likely marks, within 80 ms)
    const rank = { cut: 0, peak: 1, start: 2, end: 2 };
    const nearest = (t) => [...keyTimes].sort((p, q) => (Math.abs(p.t - t) <= 0.08 && Math.abs(q.t - t) <= 0.08 ? rank[p.to] - rank[q.to] : 0) || Math.abs(p.t - t) - Math.abs(q.t - t))[0];
    const soundOn = (sound?.onsets || []).filter(([t]) => Math.abs(nearest(t).t - t) <= SYNC_S).map(([t, band, hz, db, tonal]) => {
      const near = nearest(t);
      return { t, measured: `${band} band, peak ${hz} Hz, ${db} dB${tonal ? ", a pure tone" : ""}`, offset_ms: Math.round((t - near.t) * 1000), to: near.to, band, hz, db, tonal };
    });
    // the music's low end dropping out up to 0.6 s before a key frame (a pre-drop)
    for (const [d0, d1] of sound?.drops || []) {
      const near = keyTimes.filter((x) => x.t - d0 >= -0.05 && x.t - d0 <= 0.6).sort((p, q) => p.t - q.t)[0];
      if (near) soundOn.push({ t: d0, kind: "low end out", measured: `the low end drops out for ${Math.round((d1 - d0) * 1000)} ms`, offset_ms: Math.round((d0 - near.t) * 1000), to: near.to });
    }
    return {
      at: [r3(from), to], frames: [first + a, first + b + 1], kind: lead.kind,
      // (the six loudest hits and every drop-out: a busy bed would list every hat)
      box: unionBox(g.map((e) => e.box)), motion, stagger, traits, sound: [...soundOn.filter((x) => x.kind), ...soundOn.filter((x) => !x.kind).sort((p, q) => q.db - p.db).slice(0, 6)].sort((p, q) => p.t - q.t),
      salience: r2(g.reduce((s, e) => s + (e.kind === "appear" ? e.amount : isHard(e) ? 20 * e.cuts.length : 2 * (e.to - e.from + 1)), 0)),
    };
  });
  // sound with nothing on screen: a strong onset no moment holds (a hit on a held frame, a music entry)
  const loud = (sound?.onsets || []).filter(([, , , db]) => db > -30);
  for (const [t, band, hz, db, tonal] of loud) {
    if (moments.some((m) => t >= m.at[0] - SYNC_S && t <= m.at[1] + SYNC_S)) continue;
    const i = Math.round(t * fps) - first;
    moments.push({ at: [r3(t), r3(t + 0.1)], frames: [first + i, first + i + 3], kind: "sound", box: [0, 0, 1, 1], motion: [], stagger: null, traits: {}, sound: [{ t, measured: `${band} band, peak ${hz} Hz, ${db} dB${tonal ? ", a pure tone" : ""}`, offset_ms: 0, to: "start", band, hz, db, tonal }], salience: 1 });
  }
  moments.sort((p, q) => p.at[0] - q.at[0]);
  moments.forEach((m, i) => { m.id = `m${i + 1}`; });
  return moments;
}

// a person's mask is read every PERSON_EVERY frames; a move is the person's own when its box sits SUBJECT_SHARE in the
// mask over its frames, unless the fine pass followed it as one rigid thing (RIGID and up: a caption, a sticker)
const PERSON_EVERY = 5, SUBJECT_SHARE = 0.5, RIGID = 0.95;
// a moment is filmed when a person fills this share of its frames
const FILMED_SHARE = 0.03;

/** Marks each event of `ev` a person on camera makes (`people`: person.masks) `subject`: its moves, reveals and the camera its points are on. */
function subjects(ev, st, people) {
  if (!people) return;
  const mean = (v) => (v.length ? v.reduce((a, x) => a + x, 0) / v.length : 0);
  for (const e of ev) {
    let on = 0;
    // (a fine track that does not hold its look, a hand or a torso, needs only half as much of its box on the person)
    if (e.kind === "move") on = e.fine && e.hold >= RIGID ? 0 : mean(e.chain.map((x) => person.share(people, x.i + 1, x.box))) * (e.fine && e.hold < HOLD ? 2 : 1);
    else if (e.kind === "appear") on = mean(e.chain.map((x) => person.share(people, x.i + 1, x.box)));
    else if (e.kind === "camera") on = mean(st.slice(e.from, e.to + 1).map((s, k) => (s.cam?.box ? person.share(people, e.from + k + 1, s.cam.box) : 0)));
    if (on >= SUBJECT_SHARE) e.subject = true;
  }
}

/** Whether a person fills FILMED_SHARE of frames `a`..`b` (the measure's own frame numbers) on average. */
const filmed = (people, a, b) => {
  if (!people) return false;
  let s = 0, n = 0;
  for (let f = a; f <= b; f += PERSON_EVERY) { s += person.share(people, f, [0, 0, 1, 1]); n++; }
  return n > 0 && s / n >= FILMED_SHARE;
};

/**
 * The measured breakdown of video `file` from `from` to `to` s (0: its end), or null when it cannot be read: the
 * format in the header (every named field empty; `beats`: the film's beat map in its seconds when the caller knows it,
 * our own film's music: no other film gets a guessed one), plus, for a reel's own checks (F2's ease variety, the self-check):
 *   events: [{ t0, t1, moment (id), part, kind, ease, factor, decel, overshoot, stops, frames, dir (a pan's or travel's), blur }] (every measured move,
 *           in time order), and
 *   landings: [{ t, ease, moment }] (where each element move, reveal or camera move comes to rest: its t1).
 * Free and local (Node, ffmpeg): about 20-40 s a minute of film at 30 fps.
 */
function measure(file, { from = 0, to = 0, beats = [], looks = undefined } = {}) {
  const seconds = to > from ? to - from : 0;
  const fr = framesOf(file, { from, seconds });
  if (fr.frames.length < 4) return null;
  // (the people on camera are read beside the steps and the fine pass)
  const finding = person.start(file, { every: PERSON_EVERY, from: fr.first / fr.fps, seconds: fr.frames.length / fr.fps });
  const st = stepsOf(fr);
  const fine = fineMoves(file, fr, st);
  const ev = eventsOf(fr, st, fine);
  const people = finding.wait();
  subjects(ev, st, people);
  const sound = soundOfFile(file, { from, seconds: seconds || fr.frames.length / fr.fps });
  const at = (x) => [r3((x.start_frame - 1) / fr.fps), r3((x.start_frame - 1 + x.frames) / fr.fps)];
  const moments = momentsOf(fr, st, ev, sound).map((m) => ({
    id: m.id, at: m.at, frames: m.frames, kind: m.kind, box: m.box, family: "", technique: [], construction: null,
    motion: m.motion.map(({ start_frame, ...x }) => ({ ...x, at: at({ start_frame, frames: x.frames }) })),
    stagger: m.stagger, traits: m.traits, sound: m.sound.map(({ band, hz, db, tonal, ...x }) => ({ kind: "", character: "", ...x })), strip: "",
    ...(filmed(people, m.frames[0] - fr.first, m.frames[1] - fr.first) ? { filmed: true } : {}),
  }));
  const events = moments.flatMap((m) => m.motion.map((x) => ({ t0: x.at[0], t1: x.at[1], moment: m.id, part: x.part, kind: x.kind, ease: x.ease, factor: x.factor, decel: x.decel, overshoot: x.overshoot, stops: x.stops, frames: x.frames, ...(x.dir !== undefined ? { dir: x.dir } : {}), ...(x.blur !== undefined ? { blur: x.blur } : {}) }))).sort((p, q) => p.t0 - q.t0);
  // (the ease mix and the landings are the designed moves': a person's own movement has no ease to vary)
  const ease = {};
  for (const e of events) if (e.ease && e.kind !== "reveal" && e.part !== "subject") ease[e.ease] = (ease[e.ease] || 0) + 1;
  // (cuts against the beat map the caller knows (our film's music), and against the low-end hits the film's sound has)
  const t0 = fr.first / fr.fps;
  const rhythm = perception.rhythmOf(ev.filter((e) => e.kind === "cut").map((e) => r3(t0 + (e.from + 1) / fr.fps)), beats, fr.fps, sound ? sound.onsets.filter((o) => o[1] === "low").map((o) => o[0]) : null);
  const tension = perception.tensionOf(fr, st, ev, sound, { beats, t0 });
  // (a whole film's looks a second at a time, lib/looks.js: what the distance holds a line's look to; `looks`: already measured)
  let lk = looks;
  if (lk === undefined && !from && !to) try { lk = require("./looks").looksOf(file); } catch { lk = null; }
  return {
    v: V, fps: r2(fr.fps), seconds: r2(fr.seconds), size: fr.src, measured: new Date().toISOString().slice(0, 10), heard: "",
    moments, music: { drops: sound?.drops || [], entries: sound?.entries || [], stops: sound?.stops || [] },
    onsets: sound?.onsets || [], ease, events, landings: events.filter((e) => e.part !== "subject").map((e) => ({ t: e.t1, ease: e.ease, moment: e.moment })), rhythm, tension,
    ...(fine.capped?.length ? { capped: fine.capped } : {}),
    ...(lk ? { look: perception.lookOf(lk) } : {}),
  };
}

// ---------------------------------------------------------------- the move compare (lib/watch.js: our film's moves against the gold's)

// a rebuilt move passes when its frames are within FRAMES_OK of the original's, its speed curve matches within CURVE_OK
// (1 - the RMS gap of the two speed curves, each over its own peak), its ease is of the same family, its travel within
// TOTAL_OK of the original's, its speed-up factor within FACTOR_OK, its overshoot within OVERSHOOT_OK points
const FRAMES_OK = 2, CURVE_OK = 0.8, TOTAL_OK = 0.2, FACTOR_OK = 0.2, OVERSHOOT_OK = 5;
// a move under half its moment's main one is still held to its total when it is a zoom (a creeping push-in is the depth a viewer
// reads) or a travel (a small UI card's slide), over the original's frames and within TOTAL_OK, or within a few px (SLACK_PX of the
// frame's width) or a point of zoom where TOTAL_OK of a small total is below what the measure resolves
const SLACK_PX = 0.004, SLACK_ZOOM = 1;
// a rebuilt travel or pan may double back (the share of its path against its heading) this much more than the original's: a rebuild that
// jitters travels farther than it should on noise alone, which its total would hide
const NOISE_OK = 0.15;

/** The share of a move's path that goes against its own heading, the last two frames left out (an overshoot settles back). */
function doubling(v) {
  const sign = Math.sign(v.reduce((a, x) => a + x, 0)), w = v.slice(0, Math.max(1, v.length - 2));
  const path = w.reduce((a, x) => a + Math.abs(x), 0);
  return path ? w.reduce((a, x) => a + (Math.sign(x) === -sign ? Math.abs(x) : 0), 0) / path : 0;
}
const family = (e) => (e === "linear" ? "linear" : e === "out-back" || e === "spring" ? "overshoot" : /^in-out/.test(e) ? "in-out" : /^in-/.test(e) ? "in" : /^out-/.test(e) ? "out" : "");

/** Speeds `v` resampled to `n` frames, over their own peak. */
function shape(v, n) {
  const a = v.map(Math.abs), top = Math.max(1e-9, ...a);
  return Array.from({ length: n }, (_, i) => {
    const x = n === 1 ? 0 : (i * (a.length - 1)) / (n - 1), j = Math.floor(x), f = x - j;
    return ((a[j] ?? 0) * (1 - f) + (a[Math.min(a.length - 1, j + 1)] ?? 0) * f) / top;
  });
}

/**
 * How a rebuild of moments `gold` (the original's, breakdown format) matches the moments measured from the rebuild
 * (`rebuilt`; `size` the original's, px): for each of the original's moves (reveals only when it has nothing else), the rebuild's move of the same
 * part and kind that travels closest to the original's among those at its time (`offset`: the original's second at the rebuild's 0, within
 * FRAMES_OK frames at `fps`), held to the checks above, then the original's carried spin, cadence, strobe and
 * stagger. { pass, score (0..1, the share of checks met), checks: [{ what, gold, rebuilt, ok }] }.
 */
function compare(gold, rebuilt, size = [1920, 1080], { offset = 0, fps = 30 } = {}) {
  const checks = [];
  // (a person's own movement on camera is nothing a rebuild is held to)
  gold = gold.map((m) => ({ ...m, motion: m.motion.filter((x) => x.part !== "subject") }));
  const add = (what, g, r, ok) => checks.push({ what, gold: g, rebuilt: r, ok: Boolean(ok) });
  // (a move is matched only by one at its own time: never by a larger move of the same kind elsewhere in the rebuild)
  const slack = FRAMES_OK / fps;
  const theirs = rebuilt.flatMap((m) => m.motion.map((x) => ({ ...x, at: x.at || m.at })));
  const near = (x, at) => x.at[0] + offset <= at[1] + slack && x.at[1] + offset >= at[0] - slack;
  for (const m of gold) {
    // (a reveal is the measure's loosest read: held to only where a moment has nothing else and lasts 5 frames or more)
    const moves = m.motion.filter((x) => x.kind !== "reveal").length ? m.motion.filter((x) => x.kind !== "reveal") : m.motion.filter((x) => x.frames >= 5);
    // (a move under half the moment's main one, by its fastest frame in shares of the frame, is held to its curve only:
    // a creeping zoom under a whip starts wherever the clip does)
    const peakOf = (x) => Math.max(...x.per_frame.map(Math.abs)) / (x.unit === "px/frame" ? size[0] / 100 : 1);
    const mainPeak = Math.max(0, ...moves.map(peakOf));
    for (const g of moves) {
      const what = `${m.id} ${g.part} ${g.kind}`;
      // (the closest: a rebuild is credited by the move of its own that matches, never charged for a bigger or noisier one beside it)
      const gap = (x) => Math.abs(Math.abs(x.total) - Math.abs(g.total)), apart = (x) => (x.frames === g.frames ? x.per_frame.reduce((a, v, i) => a + Math.abs(v - g.per_frame[i]), 0) : 1e9);
      const r = theirs.filter((x) => x.part === g.part && x.kind === g.kind && near(x, g.at || m.at)).sort((x, y) => gap(x) - gap(y) || Math.abs(x.frames - g.frames) - Math.abs(y.frames - g.frames) || apart(x) - apart(y))[0];
      if (!r) { add(`${what}: present`, g.frames, null, false); continue; }
      const a = shape(g.per_frame, g.frames), b = shape(r.per_frame, g.frames);
      const curve = r2(1 - Math.sqrt(a.reduce((s2, v, i) => s2 + (v - b[i]) ** 2, 0) / a.length));
      add(`${what}: speed curve (1 = the same)`, 1, curve, curve >= CURVE_OK);
      if (g.kind === "travel" || g.kind === "pan") add(`${what}: smooth (the share of its path that doubles back)`, r2(doubling(g.per_frame)), r2(doubling(r.per_frame)), doubling(r.per_frame) <= doubling(g.per_frame) + NOISE_OK);
      if (peakOf(g) < 0.5 * mainPeak) {
        if (g.kind === "zoom" || g.kind === "scale" || g.kind === "travel") {
          const over = r2((r.total / r.frames) * g.frames), slack = Math.max(TOTAL_OK * Math.abs(g.total), g.unit === "px/frame" ? SLACK_PX * size[0] : SLACK_ZOOM);
          add(`${what}: total over its ${g.frames} frames`, g.total, over, Math.abs(Math.abs(over) - Math.abs(g.total)) <= slack);
        }
        continue;
      }
      add(`${what}: frames`, g.frames, r.frames, Math.abs(r.frames - g.frames) <= FRAMES_OK);
      add(`${what}: ease family`, `${g.ease} (${family(g.ease)})`, `${r.ease} (${family(r.ease)})`, family(g.ease) === family(r.ease));
      if (g.kind !== "reveal") add(`${what}: total`, g.total, r.total, Math.abs(Math.abs(r.total) - Math.abs(g.total)) <= TOTAL_OK * Math.abs(g.total));
      if (g.factor) add(`${what}: speed-up factor`, g.factor, r.factor, r.factor && Math.abs(r.factor - g.factor) <= FACTOR_OK * g.factor);
      if (g.overshoot || r.overshoot) add(`${what}: overshoot %`, g.overshoot, r.overshoot, Math.abs((r.overshoot || 0) - (g.overshoot || 0)) <= OVERSHOOT_OK);
      if (g.carried) {
        const c = theirs.map((x) => x.carried).find(Boolean);
        add(`${what}: carried across the cut`, g.carried.per_frame, c ? c.per_frame : null, c && Math.abs(Math.abs(c.per_frame[0]) - Math.abs(g.carried.per_frame[0])) <= 0.3 * Math.abs(g.carried.per_frame[0]));
      }
    }
    const rt = Object.assign({}, ...rebuilt.map((x) => x.traits || {}));
    if (m.traits?.cadence) add(`${m.id} frames a drawing`, m.traits.cadence, rt.cadence || 1, Math.abs((rt.cadence || 1) - m.traits.cadence) <= 0.3);
    if (m.traits?.strobe) add(`${m.id} strobe, cuts a second`, m.traits.strobe, rt.strobe || 0, rt.strobe && Math.abs(rt.strobe - m.traits.strobe) <= 0.2 * m.traits.strobe);
    if (m.stagger && m.traits?.strobe) {
      const rs = rebuilt.map((x) => x.stagger).find((x) => x && x.length === m.stagger.length);
      add(`${m.id} stagger (s)`, m.stagger, rs || null, rs && rs.every((v, i) => Math.abs(v - m.stagger[i]) <= 2.5 / 30));
    }
  }
  const met = checks.filter((c) => c.ok).length;
  return { pass: checks.length > 0 && checks.every((c) => c.ok), score: checks.length ? r2(met / checks.length) : 0, checks };
}

// ---------------------------------------------------------------- our own film's cue sheet

// the cue sheet's lines, at most (a judge reads it whole)
const CUE_LINES = 70;

/**
 * Our own film's cue sheet, for its judges: every move the engine logged (`<film>.json`'s motionEvents: each kit
 * entrance with its kit call and how it draws, each camera key with its ease, each seam and carried cut), each beside
 * the move measured on screen there (its ease, frames, speed-up, overshoot: what the viewer sees, a HyperFrames beat
 * and footage too), the measured moves no code logged, and every sound the mix will play (cues.json beside the film,
 * as the mix plans it: "<t> sound <kind> (<file>: <label>, tonal, <pitch> st), <ms> from the nearest
 * landing") with how far it lands from the nearest measured landing; headed by the measured ease mix and the sound's
 * design read (sfx.readLine of sfx.designRead: sounds, a 10 s, the hits on the beat, the heroes
 * built, tonal plays, the most repeats of one sound, the longest bare stretch, silences and music edits). `measured` is breakdown.measure(film) when the caller has
 * it, `sound` the mix's own plan of the film's sounds (agentFinish.soundPlan: the cues on their anchors, thinned and
 * given their files), planned here when the caller has none. `sources` (the workspace's grabbed ledger: lib/grab.js
 * grabbed) adds one line with each picture's or clip's own size, so a small source under a full-frame move is seen.
 * Plain text, "" when the film cannot be read.
 */
function cueSheet(film, { measured = null, sound = null, sources = [] } = {}) {
  const read = (f) => { try { return JSON.parse(fs.readFileSync(f, "utf8")); } catch { return null; } };
  const m = measured || (() => { try { return measure(film); } catch { return null; } })();
  if (!m) return "";
  const side = read(`${film}.json`) || {};
  const cues = read(path.join(path.dirname(film), "cues.json")) || {};
  const ev = m.events.filter((e) => e.kind !== "reveal" || e.frames >= 4);
  const f2 = 2 / (m.fps || 30);
  const near = (t0, t1) => ev.filter((e) => e.t0 <= t1 + f2 && e.t1 >= t0 - f2).sort((a, b) => b.frames - a.frames)[0] || null;
  const moveText = (e) => `${e.part} ${e.kind} ${e.ease} ${e.frames} f${e.factor ? ` x${e.factor}/f` : ""}${e.overshoot ? ` overshoot ${e.overshoot}%` : ""}${e.blur ? ` blur ${e.blur}` : ""}`;
  const used = new Set();
  const lines = [];
  // (a cel's every drawing is logged too: its cadence is measured, not listed)
  for (const e of (Array.isArray(side.motionEvents) ? side.motionEvents : []).filter((x) => x && Number.isFinite(x.t) && x.k !== "drawing")) {
    const t0 = Number.isFinite(e.t0) ? e.t0 : e.t, t1 = Number.isFinite(e.t1) ? e.t1 : e.t;
    const what = e.k === "enter" ? `enter ${e.what || ""} (${e.how || ""}${e.via ? `, ${e.via}` : ""})`
      : e.k === "cam" ? `camera key (${e.ease || ""}${e.peak !== undefined ? `, fastest at ${e.peak}` : ""})`
        : `${e.k} ${[e.kind, e.what, e.id, e.side, e.how, e.pattern, e.via].filter((x) => typeof x === "string" && x).join(" ")}`.trim();
    const hit = near(t0, t1);
    if (hit) used.add(hit);
    lines.push({ t: t0, text: `${t0.toFixed(2)}-${t1.toFixed(2)} ${what}${e.scene ? ` [${e.scene}]` : ""}: ${hit ? `measured ${moveText(hit)}` : "nothing measured moves there"}` });
  }
  for (const e of ev) if (!used.has(e)) lines.push({ t: e.t0, text: `${e.t0.toFixed(2)}-${e.t1.toFixed(2)} (no code logged it) measured ${moveText(e)}` });
  const lands = m.landings.map((l) => l.t);
  // (the sounds the mix will play: its own plan, the cues on the motion, thinned and given their files)
  const sfx = require("./sfx");
  // (film join's cue list is a flat list the sound verb places by its own rules: its sound/check.txt lists every sound, never this plan)
  const joined = Array.isArray(cues);
  const plan = joined ? null : sound || require("./agentFinish").soundPlan({ film, cues, seconds: m.seconds });
  const played = plan ? plan.events : [];
  for (const c of played) {
    const t = c.t, l = lands.sort((a, b) => Math.abs(a - t) - Math.abs(b - t))[0];
    const tags = sfx.tagsOf(c.sound);
    const what = c.file ? path.basename(c.file) : c.sound ? `${c.sound}${tags.label ? `: ${tags.label}` : ""}${tags.tonal ? ", tonal" : ""}` : "";
    lines.push({ t, text: `${t.toFixed(2)} sound ${c.kind}${what ? ` (${what}${c.pitch ? `, ${c.pitch > 0 ? "+" : ""}${c.pitch} st` : ""})` : ""}${Number.isFinite(l) ? `, ${Math.round((t - l) * 1000)} ms from the nearest landing (${l.toFixed(2)})` : ""}` });
  }
  lines.sort((a, b) => a.t - b.t);
  const total = Object.values(m.ease).reduce((a, b) => a + b, 0);
  const top = Object.entries(m.ease).sort((a, b) => b[1] - a[1]);
  // (how the code brings each thing on: the ease mix leaves reveals out, and one reveal on every line is the tell)
  const how = {};
  for (const e of (Array.isArray(side.motionEvents) ? side.motionEvents : [])) if (e?.k === "enter" && e.how) how[e.how] = (how[e.how] || 0) + 1;
  const ways = Object.entries(how).sort((a, b) => b[1] - a[1]), entered = ways.reduce((n, [, k]) => n + k, 0);
  const paced = perception.pacingLine(m);
  const head = `${paced ? `${paced}\n` : ""}${total} moves measured; eases: ${top.map(([k, v]) => `${k} ${v}`).join(", ") || "none"}${top.length ? ` (the most used, ${top[0][0]}, is ${Math.round((100 * top[0][1]) / total)}%)` : ""}${entered ? `; ${entered} entrances logged: ${ways.map(([k, v]) => `${k} ${v}`).join(", ")} (${ways[0][0]} is ${Math.round((100 * ways[0][1]) / entered)}%)` : ""}; ${joined ? `${cues.length} cue(s) in out/cues.json: the sounds placed on them are sound/check.txt's` : `${(cues.sfx || []).length} sound cues${plan.unplayed.length ? ` (${plan.unplayed.length} play nothing or not as cued)` : ""}; ${sfx.readLine(sfx.designRead(played, m.seconds, sfx.editsOf(cues, plan.musicEdits), { beats: plan.spotting?.beats }))}`}`;
  const body = lines.slice(0, CUE_LINES).map((x) => x.text);
  const sized = sources.filter((s) => s?.width > 0 && s?.height > 0);
  const own = sized.slice(0, 12).map((s) => `${path.basename(s.file)} ${s.width}x${s.height}`);
  const leftOut = sized.length - own.length;
  return [head, ...(own.length ? [`sources at their own size: ${own.join(", ")}${leftOut ? ` (${leftOut} more left out)` : ""}`] : []), ...body, ...(lines.length > CUE_LINES ? [`(${lines.length - CUE_LINES} more lines left out)`] : [])].join("\n");
}

module.exports = { stopsOf, ridesGround, jumps, subjects, compare, cueSheet, fft, V, EASES, sizeOf, fpsOf, framesOf, stepsOf, stepOf, fineOf, FINE_LONG, fitEase, curveOf, eventsOf, cadenceOf, soundOf, momentsOf, measure };
