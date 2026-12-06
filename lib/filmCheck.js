/**
 * Measurements of a rendered film for the notes ledger and the judges. They are hints, never a verdict: a dark
 * frame is fine when one strong thing owns it (P(doom)'s plates measure 0-79% flat black), a lit or textured one
 * never counts as dead.
 *  - dead: a band at any edge of the frame (its foot, its top past the app's header, either side; as a share of its height
 *    or width, per second) where every tile is flat (low local
 *    variance), has no luminance gradient and is unchanged across 3 or more sampled frames, pinned chrome
 *    (lib/pinned.js) counting as no picture; one-sided, since a margin balanced on both sides is negative space
 *    round one hero, which every reference uses;
 *  - blown: share of the frame clipped to white (an over-lit surface or a blown source: only accents
 *    should bloom);
 *  - detail: share of the read zone that carries detail (auditFilm's records): a second with almost
 *    nothing on screen outside the caption band is sparse, the caption the only thing to look at.
 * And the sound cues: an effect that lands where nothing on screen changes (cueNotes); dead air:
 * stretches where nothing new lands, or the picture does not move at all (stillAudit, stillNotes); the
 * hook: a frame 0 that stands still, nothing happening by 3 s, the voice's first word and claim off their
 * times (hookNotes); the loop: a last frame far from frame 0, where the app starts the reel again (loopNote); single-frame
 * pops, where the picture jumps away for one frame and back; and flashing a seizure could follow (scanFrames, popNotes, flashNotes).
 * And from the renderer's sidecar: an entrance that lands just before its cut (settleNotes), and more key words up at
 * once than the type may carry (crowdNotes); real material taken apart that never reads whole in its line, or is left
 * in pieces at the line's end, or opens the hook half built (realNotes, hookRealNotes); characters a scene set in a
 * face that neither it nor any of the library's script fallbacks has a glyph for, drawn in the browser's default face
 * (glyphNotes). And from a call's stills, a page's or the engine's: words cut by the frame, empty ground, a sheet resting at
 * a slant (stillTells).
 */
const fs = require("fs");
const path = require("path");
const { ffmpegBytes } = require("./util/media");
const { HOOK } = require("./forms");
const { wordKey } = require("./voiceAlign");
const { frameOf } = require("./frame");

// Frames are measured at a tenth of the reel's frame (108x192 on 9:16): grain and hairlines average out, a
// tile is 6x6 px here (60x60 px of the film).
const F = frameOf();
const AW = Math.round(F.w / 10);
const AH = Math.round(F.h / 10);
// A whole film is decoded within this (a 3-minute film at 1080x1920 on a slow machine): a measure cut off
// on the way would come back empty and point nothing out.
const DECODE_MS = 10 * 60 * 1000;
const TILE = 6;
/**
 * A tile is flat below this standard deviation of its 0-255 luma (grain and paper tooth average out at this scale).
 */
const FLAT = 5;
/**
 * The dead-area measure. A tile is dead when it is flat, carries no gradient (no neighbour's mean luma GRAD
 * or more away: a glow or a lit ground is a gradient, a post vignette's gentle fall-off at the edges, 1-3 levels a
 * tile, is not) and is unchanged (within STEADY of the median of the five samples round it, DEAD_FPS a second, and
 * so of 3 or more sampled frames). A row is dead when DEAD_ROW of its tiles are; a second's top and foot are the
 * dead rows running in from each edge, as shares of the frame's height (the middle value of the second's samples:
 * one stray frame, a flash, does not break a second), and count only when an adjacent second holds them too (a
 * one-second fade through black is a transition).
 */
const DEAD_FPS = 4;
const GRAD = 4;
const STEADY = 2;
const DEAD_ROW = 0.85;
const EDGES = ["top", "foot", "left", "right"];
/** Luma at or above this is clipped white. */
const CLIPPED = 250;
/**
 * The film's read zone at the audit's scale: the frame's safe area above the caption band (lib/frame.js: x 90..930
 * and y 250..1340 on 9:16; the burned-in captions are never counted as something to look at).
 */
const READ_ZONE = { x0: Math.round(F.safe.left / 10), x1: Math.round(F.safe.right / 10), y0: Math.round(F.safe.top / 10), y1: Math.round(Math.min(F.safe.bottom, F.captions.top) / 10) };
/**
 * A tile of the read zone carries detail at or above this standard deviation of its luma, and a second
 * is sparse when under SPARSE of the read zone's tiles do. Measured through auditFilm's own
 * frames, at these values:
 *  - a finished 48 s reel with a subject in every second: 21-86% of the zone carries detail, its
 *    line-drawn seconds the lowest (21-23%; at a deviation of 14 they measured 13-17%, too close to
 *    the empty frames below);
 *  - the engine's 19 plates: 29-92% (the board and letters plates lowest);
 *  - ruled paper, film grain, a gradient, a dot field and a line grid drawn at 1080x1920: 0% (they
 *    average out at this scale);
 *  - another reel's 32-frame sheet: its five ruled-paper frames (a label, a badge and the caption
 *    pill) 0-12%, its gauge and switchboard frames 40-71%. A sheet's 216x384 tiles measure within one
 *    point of the real frames (checked on the 48 s reel's), so the sheet stands in for its film;
 *  - flat paper with nothing on it but the caption pill: 0%, and 95% of that frame is flat;
 *  - one big key word (260 px type) on flat paper: 25%.
 */
const DETAIL_SD = 10;
const SPARSE = 0.15;
/**
 * A second is pointed out when almost nothing in the read zone carries detail (sparse), when a one-sided band of a
 * quarter of the frame (its height at the foot or top, its width at a side) is dead, or when a fifth of the frame is clipped
 * white. The dead limit is a quarter, not the spec's third: a held reel's dead lower frame measures 22-28% of the height (a third would miss it), the gold's widest one-sided band
 * 22%; their lit, textured darks and their margins balanced round one hero measure under it.
 */
const LIMITS = { dead: 0.25, sparse: SPARSE, blown: 0.2 };

/** A grey frame's tiles: their mean luma and whether each is still (flat and gradient-free). */
function tileStats(gray, w = AW, h = AH, tile = TILE) {
  const tx = Math.floor(w / tile), ty = Math.floor(h / tile), mean = new Float32Array(tx * ty), flat = new Uint8Array(tx * ty);
  for (let j = 0; j < ty; j++) {
    for (let i = 0; i < tx; i++) {
      let sum = 0, sq = 0;
      for (let y = j * tile; y < (j + 1) * tile; y++) for (let x = i * tile; x < (i + 1) * tile; x++) { const v = gray[y * w + x]; sum += v; sq += v * v; }
      const px = tile * tile, m = sum / px;
      mean[j * tx + i] = m;
      flat[j * tx + i] = Math.sqrt(Math.max(0, sq / px - m * m)) < FLAT ? 1 : 0;
    }
  }
  const still = new Uint8Array(tx * ty);
  for (let j = 0; j < ty; j++) {
    for (let i = 0; i < tx; i++) {
      const k = j * tx + i;
      let steep = false;
      for (const [dx, dy] of [[1, 0], [-1, 0], [0, 1], [0, -1]]) {
        const x = i + dx, y = j + dy;
        if (x >= 0 && x < tx && y >= 0 && y < ty && Math.abs(mean[k] - mean[y * tx + x]) >= GRAD) steep = true;
      }
      still[k] = flat[k] && !steep ? 1 : 0;
    }
  }
  return { tx, ty, mean, still };
}

/**
 * The dead tiles of sample i of `frames` (tileStats of each, DEAD_FPS a second): still in sample i, within STEADY of the
 * median of the (up to) five samples round it, and still and within STEADY of it in at least 3 of them. `chrome` (a
 * pinned mask's tiles) counts as dead whatever it holds: it is no picture.
 */
function deadTiles(frames, i, chrome = null) {
  const cur = frames[i], win = frames.slice(Math.max(0, i - 2), i + 3), dead = new Uint8Array(cur.mean.length);
  for (let k = 0; k < dead.length; k++) {
    if (chrome?.[k]) { dead[k] = 1; continue; }
    if (!cur.still[k] || win.length < 3) continue;
    const sorted = win.map((f) => f.mean[k]).sort((a, b) => a - b), mid = sorted[Math.floor(sorted.length / 2)];
    if (Math.abs(cur.mean[k] - mid) >= STEADY) continue;
    if (win.filter((f) => f.still[k] && Math.abs(f.mean[k] - mid) < STEADY).length >= 3) dead[k] = 1;
  }
  return dead;
}

/**
 * The dead rows running in from the frame's top and from its foot, each as a share of the frame's height, and the dead columns running
 * in from its left and right sides, as shares of its width: {top, foot, left, right}.
 */
function deadEdges(dead, tx, ty) {
  const rows = Array.from({ length: ty }, (_, j) => dead.subarray(j * tx, (j + 1) * tx).reduce((a, b) => a + b, 0) / tx);
  const cols = Array.from({ length: tx }, (_, i) => { let n = 0; for (let j = 0; j < ty; j++) n += dead[j * tx + i]; return n / ty; });
  const run = (xs, from) => { let k = 0; while (k < xs.length && xs[from ? xs.length - 1 - k : k] >= DEAD_ROW) k++; return k / xs.length; };
  return { top: run(rows, false), foot: run(rows, true), left: run(cols, false), right: run(cols, true) };
}

/** {blown} of one grey frame (see the top of the file). */
function measure(gray, w = AW, h = AH) {
  let clipped = 0;
  for (let i = 0; i < w * h; i++) if (gray[i] >= CLIPPED) clipped++;
  return { blown: w * h ? clipped / (w * h) : 0 };
}

/**
 * The share of the read zone's whole tiles (laid from its top-left corner) whose luma varies by at least
 * DETAIL_SD: type, a drawing's lines, a photo's edges. 0 for a frame too small to hold the zone.
 */
function detailShare(gray, w = AW, h = AH, tile = TILE, sd = DETAIL_SD) {
  const z = READ_ZONE;
  if (w < z.x1 || h < z.y1) return 0;
  let tiles = 0;
  let detailed = 0;
  for (let ty = z.y0; ty + tile <= z.y1; ty += tile) {
    for (let tx = z.x0; tx + tile <= z.x1; tx += tile) {
      let sum = 0;
      let sq = 0;
      for (let y = ty; y < ty + tile; y++) {
        for (let x = tx; x < tx + tile; x++) {
          const v = gray[y * w + x];
          sum += v;
          sq += v * v;
        }
      }
      const px = tile * tile;
      const mean = sum / px;
      tiles++;
      if (Math.sqrt(Math.max(0, sq / px - mean * mean)) >= sd) detailed++;
    }
  }
  return tiles ? detailed / tiles : 0;
}

/**
 * The film's top and foot dead shares a second (deadTiles, deadEdges over its DEAD_FPS samples; the middle value of the
 * second's samples): [{top, foot}], or [] when the film cannot be read. `chrome` is a pinned mask's tiles (lib/pinned.js).
 */
function deadFilm(file, chrome = null) {
  let px;
  try { px = ffmpegBytes(["-i", file, "-vf", `fps=${DEAD_FPS},scale=${AW}:${AH}:flags=area,format=gray`, "-f", "rawvideo", "-"], { timeoutMs: DECODE_MS, maxBuffer: 256 * 1024 * 1024 }); } catch (e) { throw new Error(`dead-area scan cannot decode ${path.basename(file)} (${String(e?.message || e).split("\n")[0].slice(0, 120)})`); }
  return deadOf(px, chrome);
}
/** deadFilm's seconds from grey frames `px` (AW x AH each, DEAD_FPS a second). */
function deadOf(px, chrome = null) {
  const size = AW * AH, n = Math.floor(px.length / size);
  if (!n) return [];
  const frames = Array.from({ length: n }, (_, i) => tileStats(px.subarray(i * size, (i + 1) * size)));
  const edges = frames.map((_, i) => deadEdges(deadTiles(frames, i, chrome), frames[0].tx, frames[0].ty));
  const mid = (xs) => xs.sort((a, b) => a - b)[Math.min(1, xs.length - 1)];
  const secs = Array.from({ length: Math.ceil(n / DEAD_FPS) }, (_, t) => {
    const w = edges.slice(t * DEAD_FPS, (t + 1) * DEAD_FPS);
    return Object.fromEntries(EDGES.map((k) => [k, mid(w.map((e) => e[k]))]));
  });
  const held = (key, t) => Math.min(secs[t][key], Math.max(secs[t - 1]?.[key] ?? 0, secs[t + 1]?.[key] ?? 0));
  return secs.map((_, t) => Object.fromEntries(EDGES.map((k) => [k, held(k, t)])));
}

/** One measurement a second: [{t, deadTop, deadFoot, blown, detail}] (deadTop the dead rows from the top, the app's header in them), or [] when the film cannot be read. */
function auditFilm(file, { chrome = null } = {}) {
  let frames;
  try { frames = ffmpegBytes(["-i", file, "-vf", `fps=1,scale=${AW}:${AH}:flags=area,format=gray`, "-f", "rawvideo", "-"], { timeoutMs: DECODE_MS, maxBuffer: 64 * 1024 * 1024 }); } catch (e) { throw new Error(`frame audit cannot decode ${path.basename(file)} (${String(e?.message || e).split("\n")[0].slice(0, 120)})`); }
  const size = AW * AH;
  const dead = deadFilm(file, chrome);
  const out = [];
  for (let i = 0; (i + 1) * size <= frames.length; i++) {
    const gray = frames.subarray(i * size, (i + 1) * size);
    out.push({ t: i, deadTop: dead[i]?.top ?? 0, deadFoot: dead[i]?.foot ?? 0, deadLeft: dead[i]?.left ?? 0, deadRight: dead[i]?.right ?? 0, ...measure(gray), detail: detailShare(gray) });
  }
  return out;
}

/** Runs of consecutive seconds where `hit` holds, as {from, to, items}. */
function runsOf(audit, hit) {
  const runs = [];
  for (const m of audit) {
    if (!hit(m)) continue;
    const last = runs[runs.length - 1];
    if (last && m.t === last.to + 1) { last.to = m.t; last.items.push(m); } else runs.push({ from: m.t, to: m.t, items: [m] });
  }
  return runs;
}

/**
 * Which side of a measured second is one-sided dead, over the whole frame: "FOOT" when the foot's dead band is the limit or more
 * and the top's is under half of it; "TOP" when the top's band past the app's header (which covers the frame's top 250 px on 9:16)
 * is the limit or more and the foot's under half of it; "LEFT" or "RIGHT" when a side's dead columns are the limit of the
 * frame's width or more and the other side's under half of them; null for margins balanced on both sides (a hero's negative
 * space, which every reference uses).
 */
function deadSide(m, limits = LIMITS) {
  const lim = limits.dead ?? 2, top = m.deadTop ?? 0, foot = m.deadFoot ?? 0, left = m.deadLeft ?? 0, right = m.deadRight ?? 0;
  const header = F.reel ? F.safe.top / F.h : 0;
  if (foot >= lim && top < foot / 2) return "FOOT";
  if (top - header >= lim && foot < top / 2) return "TOP";
  if (left >= lim && right < left / 2) return "LEFT";
  if (right >= lim && left < right / 2) return "RIGHT";
  return null;
}

/**
 * Which class a measured second falls in, if any: one class a second, the worst first. Sparse (only for a record that
 * measured its detail) comes before dead: a frame whose only content is the caption pill is mostly flat too, and the
 * empty read zone is what is wrong with it.
 */
function classOf(m, limits = LIMITS) {
  if (Number.isFinite(m.detail) && m.detail < (limits.sparse ?? 0)) return "sparse";
  if (deadSide(m, limits)) return "dead";
  return null;
}
const isBlown = (m, limits = LIMITS) => (m.blown ?? 0) >= (limits.blown ?? 1);

/** How many seconds of a film fall in each class: {dead, sparse, blown}. */
function auditClasses(audit, limits = LIMITS) {
  const out = { dead: 0, sparse: 0, blown: 0 };
  for (const m of audit) {
    const c = classOf(m, limits);
    if (c) out[c]++;
    if (isBlown(m, limits)) out.blown++;
  }
  return out;
}

/**
 * The seconds worth a second look, grouped into runs: ["16-21 s: a dead foot, F1-F4+CAP+FOOT (31% ...", "30 s: 34% of the frame is
 * clipped white ..."]. `only` keeps the notes of those classes (dead, sparse, blown); a second keeps its one class
 * whichever are kept. A dead foot is named by its cells (lib/grid.js: the rows it reaches, CAP, FOOT).
 */
function auditNotes(audit, limits = LIMITS, { only = null } = {}) {
  const span = (r) => (r.from === r.to ? `${r.from} s` : `${r.from}-${r.to} s`);
  const pct = (xs) => {
    const lo = Math.round(Math.min(...xs) * 100), hi = Math.round(Math.max(...xs) * 100);
    return lo === hi ? `${lo}` : `${lo}-${hi}`;
  };
  // (the run's side, from its first second, and its widest band named by its cells)
  const band = (r) => {
    const side = deadSide(r.items[0], limits), key = { FOOT: "deadFoot", TOP: "deadTop", LEFT: "deadLeft", RIGHT: "deadRight" }[side];
    const most = Math.max(...r.items.map((m) => m[key] ?? 0));
    const box = { FOOT: [0, F.h * (1 - most), F.w, F.h], TOP: [0, 0, F.w, F.h * most], LEFT: [0, 0, F.w * most, F.h], RIGHT: [F.w * (1 - most), 0, F.w, F.h] }[side];
    return `a dead ${{ FOOT: "foot", TOP: "top", LEFT: "left side", RIGHT: "right side" }[side]}, ${require("./grid").cellsOf(box)} (${Math.round(most * 100)}% of the frame's ${side === "LEFT" || side === "RIGHT" ? "width" : "height"})`;
  };
  const NOTE = {
    dead: (r) => `${span(r)}: ${band(r)}: flat, no gradient and unchanged, nothing drawn in it; design it (picture, light, texture or motif)`,
    sparse: (r) => `${span(r)}: almost nothing on screen outside the caption band (${pct(r.items.map((m) => m.detail))}% of the read zone carries detail): the caption would be the only thing to look at; put the subject or its key word on screen`,
  };
  const wanted = (c) => !only || only.includes(c);
  const notes = Object.keys(NOTE).filter(wanted).flatMap((c) => runsOf(audit, (m) => classOf(m, limits) === c).map((r) => ({ from: r.from, note: NOTE[c](r) })));
  const blown = !wanted("blown") ? [] : runsOf(audit, (m) => isBlown(m, limits))
    .map((r) => ({ from: r.from, note: `${span(r)}: ${pct(r.items.map((m) => m.blown))}% of the frame is clipped white (an over-lit surface or a blown source: only the accent and screens should bloom)` }));
  return [...notes, ...blown].sort((a, b) => a.from - b.from).map((n) => n.note);
}

/**
 * The audit with big key-word type spared: a second the renderer says big key-word type owns (`typeOwned`) is not
 * dead however flat the ground behind the type: big type is the picture there, and a type-led film may carry many such
 * seconds (a measure, never a cap). Second 0 is never spared: it is the first thing a scrolling viewer sees,
 * the subject already moving (lib/forms.js HOOK), and big type on a flat ground there is the defect itself. Clipped white
 * is measured as ever.
 */
function spareOwned(audit, typeOwned) {
  const spared = new Set((Array.isArray(typeOwned) ? typeOwned : []).map(Number).filter((t) => Number.isInteger(t) && t > 0));
  return audit.map((m) => (spared.has(m.t) ? { ...m, deadTop: 0, deadFoot: 0, detail: 1 } : m));
}

// An action changes some tile by this much (mean 0-255 luma) between the frames either side of its cue.
// Measured on a finished reel: 46-167 at the agent's cues (a stamp, a cut, a reveal); a hold's
// creep and drifting texture 7-34 away from them; a still frame about 1.
const CUE_CHANGE = 15;
const CUE_GAP = 0.1;

/** The largest change of any tile between two grey frames (0-255 luma); `skip` (a tile mask, index ty * tiles across + tx) leaves tiles out. */
function largestChange(a, b, w = AW, h = AH, tile = TILE, skip = null) {
  let most = 0;
  const across = Math.floor(w / tile);
  for (let ty = 0; ty + tile <= h; ty += tile) {
    for (let tx = 0; tx + tile <= w; tx += tile) {
      if (skip?.[(ty / tile) * across + tx / tile]) continue;
      let d = 0;
      for (let y = ty; y < ty + tile; y++) for (let x = tx; x < tx + tile; x++) d += Math.abs(a[y * w + x] - b[y * w + x]);
      most = Math.max(most, d / (tile * tile));
    }
  }
  return most;
}

/**
 * Sound effects that land on nothing: for each cue in the agent's cues ("sfx": [{t, kind}]), the frames
 * 0.1 s either side are compared tile by tile; a cue where no part of the picture changes plays over a
 * still frame. Returns one note per such cue ([] when the film cannot be read).
 */
function cueNotes(film, cues, { frameAt = grabFrame } = {}) {
  const eligible = (Array.isArray(cues) ? cues : []).filter((e) => Number.isFinite(Number(e?.t)) && Number(e.t) >= CUE_GAP);
  const list = eligible.slice(0, 12);
  const out = [];
  let skipped = 0;
  for (const e of list) {
    const t = Number(e.t);
    const a = frameAt(film, t - CUE_GAP), b = frameAt(film, t + CUE_GAP);
    if (!a || !b) { skipped++; continue; }
    if (largestChange(a, b) < CUE_CHANGE) out.push(`${t.toFixed(2)} s: the "${String(e.kind || "sfx").slice(0, 12)}" sound lands where nothing happens on screen (put it on the frame its action lands, or drop it)`);
  }
  if (eligible.length > list.length) out.push(`${Number(eligible[list.length].t).toFixed(2)} s: ${eligible.length - list.length} later sound cue(s) were not checked against the picture (only the first 12 are verified; at ${eligible.slice(list.length).map((e) => Number(e.t).toFixed(1)).join(", ")} s)`);
  if (skipped) out.push(`${skipped} checked sound cue(s) could not be verified: their comparison frames did not decode, so those cues are unmeasured, not passed`);
  return out;
}

// Dead air, from the change between frames a quarter second apart. Measured on the
// 48 s reel above and 30 gallery films: a cut, a reveal or an element landing changes some tile by
// 30-210; a hold's creep 8-28; a frame that does not move at all under 3. Gallery explainers never go
// 4 s without a change of 30; the reel's only such stretch was its last 5.5 s, a frozen CTA. The pace
// is the references' (THE TARGET's), and 3 s with nothing new outside a hold the plan names is dead air:
// a stretch of over 3 s is pointed out. A frame held dead
// still for 2 s reads as a stalled video.
const STILL_FPS = 4;
const EVENT = 30;
const FROZEN = 3;
const NO_EVENT_S = 3;
const FROZEN_S = 2;

/** The change from each frame to the next, a quarter second apart: [{t, change}] (t: the later frame), or [] when the film cannot be read. */
function stillAudit(file) {
  let px;
  try { px = ffmpegBytes(["-i", file, "-vf", `fps=${STILL_FPS},scale=${AW}:${AH}:flags=area,format=gray`, "-f", "rawvideo", "-"], { timeoutMs: DECODE_MS, maxBuffer: 256 * 1024 * 1024 }); } catch (e) { throw new Error(`still audit cannot decode ${path.basename(file)} (${String(e?.message || e).split("\n")[0].slice(0, 120)})`); }
  const size = AW * AH;
  const out = [];
  for (let i = 1; (i + 1) * size <= px.length; i++) out.push({ t: i / STILL_FPS, change: largestChange(px.subarray((i - 1) * size, i * size), px.subarray(i * size, (i + 1) * size)) });
  return out;
}

/**
 * The still audit with the film's freezes spared: a step whose two frames both fall in a freeze's hold (the
 * sidecar's `freeze` motion events, motion.ts freezeTime: the picture stopped dead on its word on purpose, 0.6-1.5 s)
 * counts as moving, as spareOwned spares big type, so a freeze is never pointed out as a stalled picture; never
 * as something new landing, so a freeze inside dead air leaves it dead air.
 */
function spareHolds(steps, sidecar) {
  const holds = (Array.isArray(sidecar?.motionEvents) ? sidecar.motionEvents : []).filter((e) => e?.k === "freeze" && Number.isFinite(e.t0) && e.hold > 0).map((e) => [e.t0, e.t0 + e.hold]);
  if (!holds.length) return steps;
  // (a frame's own slack: the frames are sampled at STILL_FPS off a 30 fps film)
  const step = 1 / STILL_FPS, slack = 1 / 30;
  return steps.map((m) => (holds.some(([a, b]) => m.t - step >= a - slack && m.t <= b + slack) ? { ...m, change: Math.max(m.change, FROZEN) } : m));
}

/**
 * The stretches a viewer swipes away in: where nothing new lands (no change of EVENT) for over 3 s, or
 * where the picture does not move at all for 2 s or more. Returns {seconds, notes}: how many seconds
 * of the film are dead air, and one note per stretch ("42-48 s: ..."). The film's length is the last
 * step's time unless `duration` is given.
 */
function stillNotes(steps, duration) {
  if (!steps.length) return { seconds: 0, notes: [] };
  const step = steps.length > 1 ? steps[1].t - steps[0].t : 1 / STILL_FPS;
  const end = Number.isFinite(duration) ? duration : steps[steps.length - 1].t;
  // Frozen runs: from the frame before the first step that does not move to the frame of the last one.
  const frozen = [];
  for (const s of steps) {
    if (s.change >= FROZEN) continue;
    const last = frozen[frozen.length - 1];
    if (last && Math.abs(s.t - step - last.to) < step / 2) last.to = s.t;
    else frozen.push({ from: s.t - step, to: s.t });
  }
  const gaps = [];
  let at = 0;
  for (const s of steps) {
    if (s.change < EVENT) continue;
    if (s.t - at > NO_EVENT_S) gaps.push({ from: at, to: s.t });
    at = s.t;
  }
  if (end - at > NO_EVENT_S) gaps.push({ from: at, to: end });
  const longFrozen = frozen.map((r) => ({ ...r, to: Math.min(r.to, end) })).filter((r) => r.to - r.from >= FROZEN_S);
  const span = (r) => `${Math.floor(r.from)}-${Math.max(Math.floor(r.from) + 1, Math.ceil(r.to))} s`;
  const inside = (r, g) => r.from >= g.from - step && r.to <= g.to + step;
  const notes = [];
  let seconds = 0;
  for (const g of gaps) {
    const len = g.to - g.from;
    const still = longFrozen.filter((r) => inside(r, g)).reduce((a, r) => a + r.to - r.from, 0);
    seconds += len;
    notes.push({ from: g.from, note: `${span(g)}: nothing new lands for ${len.toFixed(1)} s${still ? `, and the picture does not move at all for ${still.toFixed(1)} s of it` : ""} (a viewer swipes in dead air: something new lands at the references' pace, or the plan names the hold: a sub-cut, a reframe or a new element; a hold creeps, a still pushes in, the last line keeps moving and flows back into frame 0)` });
  }
  for (const r of longFrozen.filter((r) => !gaps.some((g) => inside(r, g)))) {
    seconds += r.to - r.from;
    notes.push({ from: r.from, note: `${span(r)}: the picture does not move at all for ${(r.to - r.from).toFixed(1)} s (it reads as a stalled video: a hold creeps, a still pushes in, footage plays)` });
  }
  return { seconds: Math.round(seconds), notes: notes.sort((a, b) => a.from - b.from).map((n) => n.note) };
}

// A near-empty still hold: the read zone carries almost no strong detail (type and lines at full contrast, a tile's luma
// deviating by inkSd or more: thin grey type and a pale ground do not count) and nothing in it moves (its mean change a
// 1/fps s step under `change`, 0-255) for `seconds` or more. Calibrated on a held reel the judges called empty at its turn:
// that turn measured ink 2-7% and change 0.2-1.5 for 1.2 s; its other still spans carried a headline or more (its hook's
// big type on a flat field, 1.2 s at ink 11-12%; its close at 48-51%), and its sparse seconds moved (change 3-80).
const HOLD = { fps: 10, change: 2, inkSd: 30, ink: 0.08, seconds: 0.8 };

/** The mean luma change (0-255) between two grey frames inside the read zone. */
function zoneChange(a, b, w = AW) {
  const z = READ_ZONE;
  let d = 0, n = 0;
  for (let y = z.y0; y < z.y1; y++) for (let x = z.x0; x < z.x1; x++) { d += Math.abs(a[y * w + x] - b[y * w + x]); n++; }
  return n ? d / n : 0;
}

/** [{t, ink, change}] of `n` grey frames (`frame(i)`, the audit's size) 1/fps s apart: `change` to the frame before (none for the first). */
function holdSteps(frame, n, fps = HOLD.fps) {
  const out = [];
  let prev = null;
  for (let i = 0; i < n; i++) {
    const g = frame(i);
    out.push({ t: i / fps, ink: detailShare(g, AW, AH, TILE, HOLD.inkSd), change: prev ? zoneChange(prev, g) : Infinity });
    prev = g;
  }
  return out;
}

/** The near-empty still holds of `steps` (holdSteps'): [{from, to, ink}] (s, from the first frame; ink the most the span shows). */
function emptyHolds(steps) {
  const step = steps.length > 1 ? steps[1].t - steps[0].t : 1 / HOLD.fps, runs = [];
  let cur = null;
  for (const s of steps) {
    if (!(s.change < HOLD.change && s.ink < HOLD.ink)) { cur = null; continue; }
    if (cur) { cur.to = s.t; cur.ink = Math.max(cur.ink, s.ink); } else runs.push((cur = { from: Math.max(0, s.t - step), to: s.t, ink: s.ink }));
  }
  const r2 = (v) => Math.round(v * 100) / 100;
  return runs.filter((r) => r.to - r.from >= HOLD.seconds - 1e-6).map((r) => ({ from: r2(r.from), to: r2(r.to), ink: r2(r.ink) }));
}

const grays = (input, filter, what) => {
  try { return ffmpegBytes([...input, "-vf", `${filter}scale=${AW}:${AH}:flags=area,format=gray`, "-f", "rawvideo", "-"], { timeoutMs: DECODE_MS, maxBuffer: 512 * 1024 * 1024 }); } catch (e) { throw new Error(`hold scan cannot decode ${what} (${String(e?.message || e).split("\n")[0].slice(0, 120)})`); }
};
const stepsOf = (px) => { const size = AW * AH; return holdSteps((i) => px.subarray(i * size, (i + 1) * size), Math.floor(px.length / size)); };

/** A film's near-empty still holds (emptyHolds), measured HOLD.fps a second. */
const filmHolds = (file) => emptyHolds(stepsOf(grays(["-i", file], `fps=${HOLD.fps},`, path.basename(file))));

/**
 * A HyperFrames beat's near-empty still holds, from its rendered frames (`dir`: frame_*.png at the rate its fps.txt says),
 * HOLD.fps of them a second: only those are decoded. A beat whose first frame is not opaque over the read zone is not read
 * ([]): its transparent ground decodes as flat black, and the film it plays over is measured at judge film.
 */
function framesHolds(dir) {
  const rate = Number(fs.readFileSync(path.join(dir, "fps.txt"), "utf8")) || 30, every = Math.max(1, Math.round(rate / HOLD.fps));
  const pngs = fs.readdirSync(dir).filter((f) => /^frame_\d+\.png$/.test(f)).sort().filter((_, i) => i % every === 0);
  if (pngs.length < 2) return [];
  let alpha = null;
  try { alpha = grays(["-i", path.join(dir, pngs[0])], "alphaextract,", pngs[0]); } catch { /* no alpha plane: opaque */ }
  const z = READ_ZONE;
  for (let y = z.y0; alpha && alpha.length >= AW * AH && y < z.y1; y++) for (let x = z.x0; x < z.x1; x++) if (alpha[y * AW + x] < 250) return [];
  const list = path.join(require("os").tmpdir(), `factory-holds-${process.pid}-${Date.now()}.txt`);
  fs.writeFileSync(list, ["ffconcat version 1.0", ...pngs.map((f) => `file '${path.join(dir, f).split(path.sep).join("/").replace(/'/g, "'\\''")}'\nduration ${1 / HOLD.fps}`)].join("\n"));
  try { return emptyHolds(stepsOf(grays(["-f", "concat", "-safe", "0", "-i", list, "-fps_mode", "passthrough"], "", path.basename(dir)))); } finally { fs.rmSync(list, { force: true }); }
}

/**
 * A page beat's dead foot, read from its rendered frames (`dir`: frame_NNNNNN.png at fps.txt, or film render's mp4) as the
 * film's check reads the film (deadOf, DEAD_FPS a second): one DEAD-FOOT line a run of seconds whose foot band is dead over
 * the limit, else []. A page with a transparent read zone (a layer over another beat) is not read.
 */
function pageDeadNotes(dir, beat = "") {
  if (/\.mp4$/i.test(dir)) { const secs = deadFilm(dir); return deadFootLines(secs, secs.length, beat); }
  const rate = Number(fs.readFileSync(path.join(dir, "fps.txt"), "utf8")) || 30, every = Math.max(1, Math.round(rate / DEAD_FPS));
  const pngs = fs.readdirSync(dir).filter((f) => /^frame_\d+\.png$/.test(f)).sort().filter((_, i) => i % every === 0);
  if (pngs.length < 3) return [];
  let alpha = null;
  try { alpha = grays(["-i", path.join(dir, pngs[0])], "alphaextract,", pngs[0]); } catch { /* no alpha plane: opaque */ }
  const z = READ_ZONE;
  for (let y = z.y0; alpha && alpha.length >= AW * AH && y < z.y1; y++) for (let x = z.x0; x < z.x1; x++) if (alpha[y * AW + x] < 250) return [];
  const list = path.join(require("os").tmpdir(), `factory-dead-${process.pid}-${Date.now()}.txt`);
  fs.writeFileSync(list, ["ffconcat version 1.0", ...pngs.map((f) => `file '${path.join(dir, f).split(path.sep).join("/").replace(/'/g, "'\\''")}'\nduration ${1 / DEAD_FPS}`)].join("\n"));
  let secs;
  try { secs = deadOf(grays(["-f", "concat", "-safe", "0", "-i", list, "-fps_mode", "passthrough"], "", path.basename(dir))); } finally { fs.rmSync(list, { force: true }); }
  return deadFootLines(secs, pngs.length / DEAD_FPS, beat);
}
/** DEAD-FOOT lines of deadOf's seconds `secs`, the page `seconds` long. */
function deadFootLines(secs, seconds, beat) {
  const runs = [];
  secs.forEach((x, t) => { if (x.foot < LIMITS.dead) return; const r = runs.at(-1); if (r && r.to === t) { r.to = t + 1; r.foot = Math.max(r.foot, x.foot); } else runs.push({ from: t, to: t + 1, foot: x.foot }); });
  return runs.map((r) => `DEAD-FOOT ${r.from}-${+Math.min(r.to, seconds).toFixed(2)} s: the frame's foot (${Math.round(r.foot * 100)}% of its height, limit ${Math.round(LIMITS.dead * 100)}%) is flat, unchanged and empty, under the captions too: the film's check flags it; run the picture, its ground or light down to the edge${beat ? `, or say why in out/beats/${beat}/notes.md` : ""}`);
}

/**
 * The holds left once a deliberate still is spared, as spareHolds and closeNote have it: one starting in the close a form that
 * ends holds still to its last frame (`closeFrom`, film seconds: its end less CLOSE.window), or centred in a freeze the engine
 * logged (`sidecar`'s motionEvents). `at` puts a beat's own seconds on the film's.
 */
function unspared(holds, { at = 0, closeFrom = Infinity, sidecar = null } = {}) {
  const freezes = (Array.isArray(sidecar?.motionEvents) ? sidecar.motionEvents : []).filter((e) => e?.k === "freeze" && Number.isFinite(e.t0) && e.hold > 0).map((e) => [e.t0, e.t0 + e.hold]);
  return holds.filter((h) => { const mid = at + (h.from + h.to) / 2; return at + h.from < closeFrom && !freezes.some(([a, b]) => mid >= a && mid <= b); });
}

const readJsonOr = (f) => { try { return JSON.parse(fs.readFileSync(f, "utf8")); } catch { return null; } };
/** Where the close of a film of `job` that ends begins, `end` its length (unspared): Infinity for a form that loops. */
function closeFrom(job, end) {
  const form = readJsonOr(path.join(job, "storyboard.json"))?.form || readJsonOr(path.join(job, "brief.json"))?.form;
  return require("./forms").FORMS[form]?.ends && end > 0 ? end - CLOSE.window : Infinity;
}
/** The film seconds its HyperFrames page beats play: [[start, end]] of the sidecar's timeline entries of a hyperframes scene. */
const pageSpans = (sidecar) => (Array.isArray(sidecar?.timeline) ? sidecar.timeline : [])
  .filter((e) => !e?.layer && Number.isFinite(e?.start) && Number.isFinite(e?.end) && /^(example-)?hyperframes(-|\.|$)/i.test(String(e.scene || "").trim()))
  .map((e) => [e.start, e.end]);

// A reason quotes this much of the owner's ask or of the plan, so a word or two cannot excuse a hold.
const QUOTE_MIN = 20;
const plain = (s) => String(s || "").toLowerCase().replace(/[*_`>#]/g, "").replace(/\s+/g, " ").trim();

/**
 * The accepted reason for a near-empty still hold in a beat's notes (`notes`, its notes.md): its first line
 * `held on purpose: "<quote>": <why>` whose quote, QUOTE_MIN characters or more, stands in a clause of the owner's ask
 * (`clauses`, ask.md's as the judge numbers them) or in one line of the film's chosen.md as it stood before the build
 * (`chosen`; "" when none was kept). { reason, cites } or null: a reason written after the fact cites nothing that was there.
 * `head` names what the line keeps: a still tell's is `kept <CODE>` (stillTells).
 */
function holdReason(notes, { clauses = [], chosen = "" } = {}, head = "held on purpose") {
  const lines = String(chosen || "").split("\n").map(plain).filter(Boolean), asked = clauses.map(plain);
  for (const m of String(notes || "").matchAll(new RegExp(`^\\s*(?:[-*]\\s*)?${head}:\\s*(.+)$`, "gim"))) {
    for (const q of m[1].matchAll(/["“]([^"“”]+)["”]/g)) {
      const want = plain(q[1]);
      if (want.length < QUOTE_MIN) continue;
      const i = asked.findIndex((c) => c.includes(want));
      if (i >= 0) return { reason: m[1].trim(), cites: `the owner's ask, clause ${i + 1}` };
      if (lines.some((l) => l.includes(want))) return { reason: m[1].trim(), cites: "out/chosen.md as it stood before the build" };
    }
  }
  return null;
}
/** What a hold's or a still tell's reason may cite (holdReason's context): job folder `job`'s ask.md clauses and out/chosen.md as it stood before the build. */
function holdContext(job) {
  const read = (f) => { try { return fs.readFileSync(path.join(job, f), "utf8"); } catch { return ""; } };
  return { clauses: require("./filmJudge").clausesOf(read(require("./directorSession").ASK)), chosen: read(require("./ownerNotes").CHOSEN_BEFORE) };
}

// The hook (lib/forms.js HOOK) on the frames a flop review reads, measured on the subject's layers only: the type
// up at the time and the pinned chrome are no picture, so letters typing on or a held label never count as the hook
// moving. Measured as largestChange on the library's 346 films and the factory's three posted reels: frame 0
// against the frame at 0.25 s changes under FROZEN only in films that open on a still (the library's 10th percentile 2,
// its quartile 15, its median 46; the reels 112-182), and the frame at 0.5 s against the one at 3 s under EVENT in under
// one library film in twenty (the least 6, the 5th percentile 41, the median 149; the reels 176-226). The speed over
// frames 0-3 (SPEED_AT, 0.1 s) is the same test on the first three frames: a film that eases from rest on frame 0
// changes under FROZEN there. Calibrated on the shelf's 93 gold films: 14 (15%) change under FROZEN
// over 0-0.1 s (10 under 1: a still held before the first hit), the median 75; the factory's five held reels 6-188 (none
// under), the library's 8 negatives 2 under. It does not part gold from known-bad, so it stays a note the judge weighs
// beside THE TARGET's own opening (openingOf), never a send-back.
const SPEED_AT = 0.1;
const SCAN_STEP = 0.25;
// A frame as black as a fade's first frame (mean luma 0-255), and how far it has risen by HOOK.rise s.
const BLACK = 12;
const FADED = 25;

/** The tiles (the audit grid's, as pinned.js numbers them) the type table's boxes cover in the seconds [from, to]; null with none. */
function typeTiles(rows, from, to) {
  const across = Math.floor(AW / TILE), down = Math.floor(AH / TILE), mask = new Uint8Array(across * down);
  let any = false;
  for (const r of Array.isArray(rows) ? rows : []) {
    if (!Array.isArray(r?.box) || !(r.from <= to && r.to >= from)) continue;
    const [x0, y0, x1, y1] = r.box.map((v) => Math.round(Number(v) / 10));
    for (let j = Math.max(0, Math.floor(y0 / TILE)); j <= Math.min(down - 1, Math.floor((y1 - 1) / TILE)); j++) {
      for (let i = Math.max(0, Math.floor(x0 / TILE)); i <= Math.min(across - 1, Math.floor((x1 - 1) / TILE)); i++) { mask[j * across + i] = 1; any = true; }
    }
  }
  return any ? mask : null;
}

/**
 * How a reference opens (the target's motion print, lib/motionPrint.js): `firstChange`, when its first picture change
 * lands (s; null for none), and `moves`, whether its first 0.3 s already move. null without a print.
 */
const openingOf = (print) => (print && Array.isArray(print.moving)
  ? { firstChange: Number.isFinite(print.landings?.[0]?.t) ? print.landings[0].t : null, moves: print.moving.slice(0, 3).reduce((a, v) => a + v, 0) / Math.max(1, Math.min(3, print.moving.length)) >= 5 }
  : null);

/**
 * What the film's hook measures beside what THE TARGET's opening measures (`opening`: openingOf its print, null when
 * there is no target): a list of measurements the next pass and the judge weigh, never a send-back on its own (the agent's
 * hook is its own device), all on the subject's layers (the type in the sidecar's table and `chrome`, the pinned mask,
 * are left out): a frame 0 that is black and rises, a subject whose speed over frames 0-3 is 0 (it eases from rest on
 * frame 0; not said when the target opens as still), a frame at HOOK.event s that looks like the one at HOOK.rise s
 * (nothing has happened to the subject), the first picture change later than the target's by over a second (a sparse
 * opening is fine when the target's is), line 1's first spoken word (`words`: [{w, start, end}], [] with no voice) after
 * HOOK.firstWord, and the last word of its claim (`claim`: line 1's key words, found in order among the words said)
 * after HOOK.claim (nothing on the claim when its last word is not among them: a figure the voice says in words); with
 * them, hookRealNotes' on real material taken apart in the hook (`sidecar`: the film's own `<film>.json`). A dark or
 * sparse frame 0 is auditNotes' second 0.
 */
function hookNotes(film, { words = [], claim = "", frameAt = grabFrame, sidecar = sidecarAt(film), chrome = null, opening = null, cover = null } = {}) {
  const rows = Array.isArray(sidecar?.typeCells) ? sidecar.typeCells : [];
  const grabbed = new Map();
  const at = (t) => { if (!grabbed.has(t)) grabbed.set(t, frameAt(film, t)); return grabbed.get(t); };
  // (the change between two seconds on the subject: a tile under the type up between them or under the chrome is left out)
  const change = (s, t) => {
    const [a, b] = [at(s), at(t)];
    if (!a || !b) return null;
    const type = typeTiles(rows, Math.min(s, t), Math.max(s, t));
    const skip = type && chrome ? Uint8Array.from(type, (v, k) => v | chrome[k]) : type || chrome;
    return largestChange(a, b, AW, AH, TILE, skip);
  };
  const mean = (g) => g.reduce((a, v) => a + v, 0) / g.length;
  const warnings = [];
  const [zero, rise] = [at(0), at(HOOK.rise)];
  const speed = change(0, SPEED_AT);
  if (zero && rise && mean(zero) < BLACK && mean(rise) > mean(zero) + FADED) warnings.push(`0 s: frame 0 is black and fades up (the frame at ${HOOK.rise} s is lit): a scrolling viewer sees black first, where the hand-made hooks open on the subject`);
  else if (speed !== null && speed < FROZEN && opening?.moves !== false) warnings.push("0 s: the subject's speed over frames 0-3 is 0 (it holds, or eases from rest on frame 0): a scrolling viewer sees a still first, where 85% of the shelf's gold hooks already move by frame 3 (a held still is theirs only when a hit lands right after it)");
  const held = change(HOOK.rise, HOOK.event);
  if (held !== null && held < EVENT) warnings.push(`0-${HOOK.event} s: the subject at ${HOOK.event} s looks like the one at ${HOOK.rise} s: nothing happens to it by ${HOOK.event} s, where the hand-made hooks land their event`);
  if (opening?.firstChange != null && zero) {
    let first = null;
    for (let t = SCAN_STEP; t <= HOOK.event + 1e-6 && first === null; t += SCAN_STEP) {
      const c = change(0, Math.round(t * 100) / 100);
      if (c !== null && c >= EVENT) first = Math.round(t * 100) / 100;
    }
    if (first !== null && first > opening.firstChange + 1) warnings.push(`0-${HOOK.event} s: the subject's first change comes at ${first} s, where THE TARGET's opening changes by ${opening.firstChange} s`);
  }
  const said = (Array.isArray(words) ? words : []).filter((w) => Number.isFinite(w?.start) && Number.isFinite(w?.end));
  if (said.length && said[0].start > HOOK.firstWord) warnings.push(`0 s: the voice's first word starts at ${said[0].start.toFixed(2)} s, after ${HOOK.firstWord} s: the recorded voice stays, so frame 0's picture alone holds the viewer until then`);
  let from = 0;
  let end = null;
  // (judged by its last word only: with that one not found among the words said, nothing is warned of)
  for (const k of String(claim).split(/\s+/).map(wordKey).filter(Boolean)) {
    const i = said.findIndex((w, j) => j >= from && wordKey(w.w) === k);
    end = i >= 0 ? said[i].end : null;
    if (i >= 0) from = i + 1;
  }
  if (end !== null && end > HOOK.claim) warnings.push(`${Math.floor(end)} s: the claim's last word is said at ${end.toFixed(2)} s, after ${HOOK.claim} s: the recorded voice stays, so the picture's own event lands the hook by ${HOOK.event} s`);
  warnings.push(...cropNotes(rows, { zero, rise, event: at(HOOK.event), upto: cover ?? HOOK.claim, skip: chrome }));
  return [...warnings, ...hookRealNotes(sidecar)];
}

// The profile grid shows a reel's cover as a 3:4 centre crop (y 240..1680 of a 1920 tall frame; lib/platforms.js), and the
// feed may crop a 9:16 reel to 4:5 (y 285..1635; unverified, so only the grid's crop is held). The hook's key words, up to the cover
// moment, and its subject (where the picture changes in the hook's first seconds) sit inside it, so the cover reads on the grid.
function cropNotes(rows, { zero, rise, event, upto, skip = null } = {}) {
  if (!(F.h / F.w > 1.5)) return [];
  const { grid } = require("./platforms").PLATFORMS.instagram;
  const [top, bottom] = [(grid.top * F.h) / 1920, (grid.bottom * F.h) / 1920];
  const out = [];
  for (const r of rows.filter((r) => r.from < upto)) {
    if (r.box[1] < top - 1 || r.box[3] > bottom + 1) out.push(`${Math.floor(r.from)} s: "${r.text}" sits at y ${Math.round(r.box[1])}-${Math.round(r.box[3])}, outside the profile grid's 3:4 crop (y ${Math.round(top)}-${Math.round(bottom)}): the grid cuts it from the cover`);
  }
  // (the subject: the tiles that change between frame 0 and the hook's event, outside the type and the pinned chrome)
  if (zero && event) {
    const across = Math.floor(AW / TILE), ys = [];
    const type = typeTiles(rows, 0, HOOK.event);
    for (let ty = 0; ty + TILE <= AH; ty += TILE) for (let tx = 0; tx + TILE <= AW; tx += TILE) {
      const k = (ty / TILE) * across + tx / TILE;
      if (type?.[k] || skip?.[k]) continue;
      let d = 0;
      for (let y = ty; y < ty + TILE; y++) for (let x = tx; x < tx + TILE; x++) d += Math.abs(zero[y * AW + x] - event[y * AW + x]);
      if (d / (TILE * TILE) >= EVENT) ys.push(ty + TILE / 2);
    }
    if (ys.length >= 3) {
      const mid = ((ys.reduce((a, v) => a + v, 0) / ys.length) * F.h) / AH;
      if (mid < top || mid > bottom) out.push(`0-${Math.ceil(HOOK.event)} s: the hook's subject (where the picture changes) sits at y ${Math.round(mid)}, outside the profile grid's 3:4 crop (y ${Math.round(top)}-${Math.round(bottom)}): the grid cuts it from the cover`);
    }
  }
  return out;
}

/** The renderer's sidecar beside a film (`<film>.json`), {} with none. */
function sidecarAt(film) {
  try { return JSON.parse(fs.readFileSync(`${film}.json`, "utf8")) || {}; } catch { return {}; }
}

// The loop: the apps play a reel again from frame 0 the moment it ends, so the last frame should lead
// back into the first. Measured as the mean luma change (0-255) between frame 0 and the
// last frame at the audit's size: films made to loop 0.5-2; the library's 355 films 15 at the median;
// three finished reels, each ending on its CTA far from its hook, 60-138. A form that ends (lib/forms.js ends) loops too: its
// close holds clear (closeNote), then leaves in its last half second to the ground frame 0 follows (closeLockup's seam), so its
// picture is held to the seam; its sound ends on the music's last hit and the close's button, so its level is not.
const LOOP_GAP = 40;
// The seam across the replay: the picture's flow over the last 3 frames against the first 3 (direction within
// 30 degrees, speed within 1.5x) so the replay reads as one move, and the sound over the last half second against the first
// (within 6 dB), so it does not jump.
const SEAM = { frames: 3, degrees: 30, speed: 1.5, db: 6, seconds: 0.5, rest: 0.4 };

/**
 * The notes for a film whose replay does not read as one piece ([] when it does or when the film cannot be read; a form that
 * ends has its picture read, not its sound): the last frame far from frame 0, the flow across the seam broken, the sound across it jumping.
 * `first` and `last` give the two grey frames at the audit's size, `flow` the two ends' motion ({ tail, head }: [dx, dy] px
 * over the 3 frames, null when still or unreadable), `level` the two ends' sound ({ tail, head }: dB RMS, null when silent).
 */
function loopNote(film, { form = null, first = (f) => grabFrame(f, 0), last = lastFrame, flow = seamFlow, level = seamLevel } = {}) {
  const notes = [];
  const a = first(film), b = last(film);
  if (a && b && a.length === b.length && a.length && meanAbsDiff(a, b) > LOOP_GAP) notes.push("the last frame does not lead back into frame 0 (the apps loop the reel): end on the payoff picture moving toward frame 0's framing");
  const f = flow(film);
  if (f?.tail && f?.head) {
    const [mu, mv] = [Math.hypot(...f.tail) / SEAM.frames, Math.hypot(...f.head) / SEAM.frames];
    if (mu < SEAM.rest && mv < SEAM.rest) { /* both ends at rest: one still held across the seam */ }
    else if (mu < SEAM.rest || mv < SEAM.rest) notes.push(`the replay's motion breaks at the seam: the picture ${mu < SEAM.rest ? "rests" : "moves"} over the last ${SEAM.frames} frames and ${mv < SEAM.rest ? "rests" : "moves"} over the first ${SEAM.frames}: let the end move as the start does, so the replay reads as one move`);
    else {
      const ang = (Math.acos(Math.max(-1, Math.min(1, (f.tail[0] * f.head[0] + f.tail[1] * f.head[1]) / (Math.hypot(...f.tail) * Math.hypot(...f.head))))) * 180) / Math.PI;
      const ratio = mv / mu;
      if (ang > SEAM.degrees || ratio > SEAM.speed || ratio < 1 / SEAM.speed) notes.push(`the replay's motion breaks at the seam: the last ${SEAM.frames} frames move ${mu.toFixed(1)} px a frame and the first ${SEAM.frames} ${mv.toFixed(1)}, ${Math.round(ang)} degrees apart: the direction within ${SEAM.degrees} degrees and the speed within ${SEAM.speed}x, so the replay reads as one move`);
    }
  }
  const l = form?.ends ? null : level(film);
  if (l && Number.isFinite(l.tail) && Number.isFinite(l.head) && Math.abs(l.tail - l.head) > SEAM.db) notes.push(`the replay's sound jumps ${Math.round(Math.abs(l.tail - l.head))} dB at the seam (the last half second ${Math.round(l.tail)} dB, the first ${Math.round(l.head)} dB): the bed's last bar leads into the first, within ${SEAM.db} dB (no sound that ends the film)`);
  return notes;
}

/** The two ends' flow over SEAM.frames frames ({ tail, head }: [dx, dy] px at the audit's size); null when the film cannot be read. */
function seamFlow(film) {
  const shiftOf = require("./cuts").shiftOf;
  const ends = (tail) => {
    try {
      const px = ffmpegBytes([...(tail ? ["-sseof", `-${SEAM.seconds}`, "-i", film] : ["-i", film, "-t", String(SEAM.seconds)]), "-vf", `scale=${AW}:${AH}:flags=area,format=gray`, "-f", "rawvideo", "-"], { timeoutMs: 30000, maxBuffer: 64 * 1024 * 1024 });
      const size = AW * AH, n = Math.floor(px.length / size), at = (k) => px.subarray(k * size, (k + 1) * size);
      return n > SEAM.frames ? shiftOf(tail ? at(n - 1 - SEAM.frames) : at(0), tail ? at(n - 1) : at(SEAM.frames)) : null;
    } catch (e) { throw new Error(`seam flow cannot decode ${path.basename(film)} (${String(e?.message || e).split("\n")[0].slice(0, 120)})`); }
  };
  const [tail, head] = [ends(true), ends(false)];
  return tail || head ? { tail, head } : null;
}

/** The two ends' sound ({ tail, head }: dB RMS over SEAM.seconds); null when the film has none or cannot be read. */
function seamLevel(film) {
  try {
    const { decodePcm, probe } = require("./util/media");
    const seconds = probe(film).seconds;
    if (!(seconds > 2 * SEAM.seconds)) return null;
    // (a silent film has no seam in sound: nothing to measure, not a decode failure)
    try {
      const { spawnSync } = require("node:child_process");
      const a = spawnSync("ffprobe", ["-v", "error", "-select_streams", "a", "-show_entries", "stream=index", "-of", "csv=p=0", film], { encoding: "utf8", timeout: 30000, windowsHide: true });
      if (!String(a.stdout || "").trim()) return null;
    } catch { /* the decode below says what failed */ }
    const db = (start) => { const x = decodePcm(film, { start, seconds: SEAM.seconds, sr: 11025 }); let e = 0; for (const v of x) e += v * v; return x.length && e ? 10 * Math.log10(e / x.length) : null; };
    const [tail, head] = [db(seconds - SEAM.seconds), db(0)];
    return tail === null || head === null ? null : { tail, head };
  } catch (e) { throw new Error(`seam sound cannot decode ${path.basename(film)} (${String(e?.message || e).split("\n")[0].slice(0, 120)})`); }
}

/** The film's last grey frame, at the audit's size (from its last half second); null when it cannot be read. */
function lastFrame(film) {
  try {
    const px = ffmpegBytes(["-sseof", "-0.5", "-i", film, "-vf", `scale=${AW}:${AH}:flags=area,format=gray`, "-f", "rawvideo", "-"], { timeoutMs: 30000, maxBuffer: 64 * 1024 * 1024 });
    const size = AW * AH;
    const n = Math.floor(px.length / size);
    return n ? px.subarray((n - 1) * size, n * size) : null;
  } catch (e) {
    throw new Error(`last frame cannot decode ${path.basename(film)} (${String(e?.message || e).split("\n")[0].slice(0, 120)})`);
  }
}

/** One grey frame at time t, at the audit's size; null when it cannot be read. */
function grabFrame(film, t) {
  try {
    const px = ffmpegBytes(["-ss", Math.max(0, t).toFixed(3), "-i", film, "-frames:v", "1", "-vf", `scale=${AW}:${AH}:flags=area,format=gray`, "-f", "rawvideo", "-"], { timeoutMs: 30000 });
    return px.length >= AW * AH ? px : null;
  } catch (e) {
    throw new Error(`frame cannot decode ${path.basename(film)} (${String(e?.message || e).split("\n")[0].slice(0, 120)})`);
  }
}

/** The mean luma change (0-255) between two grey frames of one size. */
function meanAbsDiff(a, b) {
  let d = 0;
  for (let i = 0; i < a.length; i++) d += Math.abs(a[i] - b[i]);
  return a.length ? d / a.length : 0;
}

// Flashes (WCAG 2.3.1, after Harding's analyser; Ofcom's broadcast rule takes a quarter of the screen): a flash is a pair
// of opposing changes; more than `perSecond` in one second over `area` of the frame can set off a seizure. General: in
// relative luminance by `change` or more, the darker under `dark`. Red: in saturated red, WCAG's (R - G - B) x 320 on
// linear RGB by more than `red`, one end saturated (R / (R + G + B) at least `saturated`). Measured per tile on three
// finished reels: at most 10% of the frame turned together, a fast push across a page of type.
const FLASH = { change: 0.1, dark: 0.8, red: 20, saturated: 0.8, perSecond: 3, area: 0.25 };
const LINEAR = Float64Array.from({ length: 256 }, (_, v) => { const c = v / 255; return c <= 0.04045 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4; });

/**
 * The seconds that flash (FLASH), from `n` RGB frames at the audit's size, `fps` a second, as [{t, frame, share, kind}]
 * (share: of the frame, the least of its turns'). Each tile follows its luminance, and its red, to its extreme and
 * changes when it turns back by the channel's step. Two ways a second flashes:
 *  - the picture turns: over FLASH.area of the frame changes one way together (a strobe, a white flash, a red flash:
 *    `general` or `red`); a fast move across a page of type flips its tiles both ways at once and turns nothing
 *    (measured: per tile it read as 55% of the frame changing). Two turns are a flash, so more than
 *    FLASH.perSecond within `fps` frames is a flashing second;
 *  - its tiles flash on their own: over FLASH.area of the frame has tiles that each flash more than FLASH.perSecond
 *    times within `fps` frames, whichever way each goes (a pattern reversing, a checkerboard inverting: `pattern`, or
 *    `red` in red), in a second no turn of the picture already flashes.
 * Seconds that overlap are one.
 */
function flashesOf(frame, n, fps, w = AW, h = AH, tile = TILE) {
  const tx = Math.floor(w / tile), tiles = tx * Math.floor(h / tile), need = 2 * (FLASH.perSecond + 1);
  const channels = [
    { kind: "general", tiles: "pattern", step: FLASH.change, ok: (a, b) => Math.min(a, b) < FLASH.dark },
    { kind: "red", tiles: "red", step: FLASH.red, ok: (a, b, satA, satB) => satA || satB },
  ].map((c) => ({ ...c, ref: new Float64Array(tiles), sat: new Uint8Array(tiles), dir: new Int8Array(tiles), blo: new Float64Array(tiles * 2).fill(NaN), bhi: new Float64Array(tiles * 2).fill(NaN), turns: [], last: new Int32Array(tiles * need), count: new Int32Array(tiles), busy: [] }));
  const val = [new Float64Array(tiles), new Float64Array(tiles)], sat = new Uint8Array(tiles), area = tile * tile;
  for (let i = 0; i < n; i++) {
    const px = frame(i);
    for (let k = 0; k < tiles; k++) {
      const x0 = (k % tx) * tile, y0 = Math.floor(k / tx) * tile;
      let r = 0, g = 0, b = 0;
      for (let y = y0; y < y0 + tile; y++) for (let x = x0; x < x0 + tile; x++) { const j = (y * w + x) * 3; r += LINEAR[px[j]]; g += LINEAR[px[j + 1]]; b += LINEAR[px[j + 2]]; }
      r /= area; g /= area; b /= area;
      val[0][k] = 0.2126 * r + 0.7152 * g + 0.0722 * b;
      val[1][k] = Math.max(0, r - g - b) * 320;
      sat[k] = r + g + b > 0 && r / (r + g + b) >= FLASH.saturated ? 1 : 0;
    }
    channels.forEach((c, ci) => {
      let up = 0, down = 0, flashing = 0, from = i;
      for (let k = 0; k < tiles; k++) {
        const l = val[ci][k];
        if (i === 0) { c.ref[k] = l; c.sat[k] = sat[k]; continue; }
        if (Math.abs(l - c.ref[k]) >= c.step && c.ok(l, c.ref[k], sat[k], c.sat[k])) {
          const d = Math.sign(l - c.ref[k]);
          if (d > 0) up++; else down++;
          // (the tile's own turn, a change against its last one, counts when its completed phase peaked inside the
          // band of that kind's recent peaks: a pattern trading states counts even when its light or dark level
          // flickers, while a move across type or texture — peaks wandering past a full step — restarts the band.
          // Recorded turns strictly alternate kind, so the just-completed phase's kind is the old direction.)
          if (d !== c.dir[k]) {
            const p = c.dir[k] > 0 ? 0 : 1;
            let lo = c.blo[2 * k + p], hi = c.bhi[2 * k + p];
            if (!Number.isFinite(lo) || c.ref[k] < lo - c.step || c.ref[k] > hi + c.step) { lo = hi = c.ref[k]; }
            else { lo = Math.min(lo, c.ref[k]); hi = Math.max(hi, c.ref[k]); }
            c.blo[2 * k + p] = lo; c.bhi[2 * k + p] = hi;
            const steady = hi - lo < c.step;
            if (!steady) { c.count[k] = 0; c.blo[2 * k + p] = c.bhi[2 * k + p] = c.ref[k]; }
            c.last[k * need + (c.count[k] % need)] = i;
            c.count[k]++;
          }
          c.dir[k] = d; c.ref[k] = l; c.sat[k] = sat[k];
        } else if ((c.dir[k] > 0 && l > c.ref[k]) || (c.dir[k] < 0 && l < c.ref[k])) { c.ref[k] = l; c.sat[k] = sat[k]; }
        // (the oldest of its last `need` turns is within the second: the tile flashes more than perSecond times in it)
        const oldest = c.last[k * need + (c.count[k] % need)];
        if (c.count[k] >= need && i - oldest < fps) { flashing++; from = Math.min(from, oldest); }
      }
      if (flashing / tiles > FLASH.area) c.busy.push({ frame: i, from, share: flashing / tiles });
      const sign = up >= down ? 1 : -1, share = Math.max(up, down) / tiles;
      if (share <= FLASH.area) return;
      const last = c.turns[c.turns.length - 1];
      // (a turn spread over two frames is one: a tile changes one way once before it turns back)
      if (last && last.sign === sign) Object.assign(last, { frame: i, share: i - last.frame <= 2 ? Math.min(1, last.share + share) : share });
      else c.turns.push({ frame: i, sign, share });
    });
  }
  const out = [];
  const round = (v) => Math.round(v * 100) / 100;
  const add = (frame0, share, kind) => {
    const last = out.filter((x) => x.kind === kind).pop();
    if (last && frame0 - last.frame < fps) last.share = Math.max(last.share, share);
    else out.push({ t: Math.round((frame0 / fps) * 1000) / 1000, frame: frame0, share, kind });
  };
  for (const c of channels) {
    for (let j = 0; j + need <= c.turns.length; j++) {
      const run = c.turns.slice(j, j + need);
      if (run[need - 1].frame - run[0].frame < fps) add(run[0].frame, round(Math.min(...run.map((x) => x.share))), c.kind);
    }
  }
  // (a busy frame ends a second whose tiles flash, told from the earliest of its tiles' turns, unless a turn of the picture there already is)
  const turned = out.slice();
  for (const c of channels) {
    for (const b of c.busy) {
      if (turned.some((x) => x.frame <= b.frame && x.frame + fps > b.from)) continue;
      add(b.from, round(b.share), c.tiles);
    }
  }
  return out.sort((a, b) => a.frame - b.frame);
}

/**
 * Every frame of the film at the audit's size and `fps`, read once for:
 *  - pops: a frame that jumps away from the picture and the next frame jumps back (a scene that draws once out
 *    of order, a flash of another beat, a frame the timeline lost): a pop at frame i when it differs from both
 *    its neighbours by at least `threshold` (mean luma, 0-255) while the neighbours differ from each other by
 *    under a third of it. A cut changes once and stays; a fast move changes each frame and never comes back.
 *    [{t, frame, d}] (d: the jump);
 *  - flashes: the seconds that flash (flashesOf).
 * Both are [] when the film cannot be read, and `unread` then says why (scanNotes: neither was checked).
 */
function scanFrames(file, { fps = 30, threshold = 18 } = {}) {
  let px;
  try { px = ffmpegBytes(["-i", file, "-vf", `fps=${fps},scale=${AW}:${AH}:flags=area,format=rgb24`, "-f", "rawvideo", "-"], { timeoutMs: DECODE_MS, maxBuffer: 1024 * 1024 * 1024 }); } catch (e) {
    const why = String(e?.message || e);
    return { pops: [], flashes: [], unread: /ETIMEDOUT/.test(why) ? "the decode timed out" : /ENOBUFS/.test(why) ? "the film is too long to decode at once" : "ffmpeg could not decode it" };
  }
  const size = AW * AH;
  const n = Math.floor(px.length / (size * 3));
  if (!n) return { pops: [], flashes: [], unread: "no frame decoded" };
  const rgb = (i) => px.subarray(i * size * 3, (i + 1) * size * 3);
  // (a pop is measured on grey: Rec. 601 luma, within about a level of the decoder's own)
  const gray = Array.from({ length: n }, (_, i) => { const f = rgb(i), g = new Uint8Array(size); for (let j = 0; j < size; j++) g[j] = Math.round(0.299 * f[3 * j] + 0.587 * f[3 * j + 1] + 0.114 * f[3 * j + 2]); return g; });
  const pops = [];
  for (let i = 1; i + 1 < n; i++) {
    const before = meanAbsDiff(gray[i - 1], gray[i]);
    const after = meanAbsDiff(gray[i], gray[i + 1]);
    if (before >= threshold && after >= threshold && meanAbsDiff(gray[i - 1], gray[i + 1]) < threshold / 3) {
      pops.push({ t: Math.round((i / fps) * 1000) / 1000, frame: i, d: Math.round(Math.min(before, after) * 10) / 10 });
    }
  }
  return { pops, flashes: flashesOf(rgb, n, fps) };
}

/** A film scanFrames could not read, as a note: its flashes and pops were not checked (never taken for none). */
const scanNotes = (scan) => (scan?.unread ? [`the film: its frames could not be decoded for the flash and pop checks (${scan.unread}), so neither was checked`] : []);

const FLASHES = { general: "flashes", red: "flashes saturated red", pattern: "flickers tile by tile (a pattern reversing: light and dark trading places)" };
/** The flashing seconds as notes that force a pass: a seizure risk is never left in a reel. */
function flashNotes(flashes) {
  return (Array.isArray(flashes) ? flashes : []).map((f) => {
    const s = Math.floor(Number(f.t));
    return `${s}-${s + 1} s: ${Math.round(f.share * 100)}% of the frame ${FLASHES[f.kind] || FLASHES.general} more than ${FLASH.perSecond} times in a second (a seizure risk, WCAG 2.3.1): flip it ${FLASH.perSecond} times a second or fewer, keep what flips under a quarter of the frame, or soften its contrast`;
  });
}

// "Lands, then cut" (anything2explainer's motion_check rule 2: 30-45 frames settled before a shot's exit; ENGINE.md's
// Cam2D: a hold is a beat's last 0.3-0.8 s settle): an entrance landing under SETTLE_S before its entry's cut is gone
// before it reads.
// Measured on the three shipped reels' sidecars: the battery reel's 24 entrances landed 4 under it, 2 of
// them (the hook's flicks) on a seam's cut; the other two reels log no entrances.
const SETTLE_S = 0.3;
// Two logs give one cut's moment within this (motionlog.ts SPAN_MARGIN): an entry's end, a seam's end, a hand-off.
const SAME_CUT = 0.05;

/**
 * The entrances (the sidecar's motionEvents `enter`, each by its timeline entry, `scene`) that land under SETTLE_S
 * before their entry's cut: one "<s> s:" warning each. A cut a seam draws (its overlap reaches the cut) or a hand-off
 * carries (a verdict at the cut) is skipped: what landed goes on across it. [] with no timeline or no entrances.
 */
function settleNotes(sidecar) {
  const end = new Map((Array.isArray(sidecar?.timeline) ? sidecar.timeline : []).filter((e) => typeof e?.id === "string" && Number.isFinite(e.end)).map((e) => [e.id, e.end]));
  const events = Array.isArray(sidecar?.motionEvents) ? sidecar.motionEvents : [];
  const seams = events.filter((e) => e?.k === "seam" && Number.isFinite(e.t)).map((e) => [Number.isFinite(e.t0) ? e.t0 : e.t, Number.isFinite(e.t1) ? e.t1 : e.t]);
  const carried = (Array.isArray(sidecar?.handoffs) ? sidecar.handoffs : []).filter((v) => Number.isFinite(v?.t)).map((v) => [v.t, v.t]);
  const across = (cut) => [...seams, ...carried].some(([a, b]) => cut >= a - SAME_CUT && cut <= b + SAME_CUT);
  const out = [];
  for (const e of events) {
    if (e?.k !== "enter" || !Number.isFinite(e.t) || !end.has(e.scene)) continue;
    const cut = end.get(e.scene), gap = cut - e.t;
    if (gap >= SETTLE_S || gap < -SAME_CUT || across(cut)) continue;
    out.push(`${Math.floor(e.t)} s: ${typeof e.text === "string" && e.text ? `"${e.text}"` : e.what || "an entrance"} in [${e.scene}] lands at ${e.t.toFixed(2)} s, ${Math.max(0, gap).toFixed(2)} s before its cut: gone before it reads (land it 0.3-0.8 s before the cut, or carry it across)`);
  }
  return out;
}

// A product's screen, a page or a UI is marked as its designers would, upright (ENGINE.md section 1): the kit logs every
// tag's, lift's and mark's turn as `rot` (degrees, motionlog.ts), and a turn past the page gate's on such a beat is the generated tell.
const { TILT_DEG } = require("./util/hf-tweens");
// (what a timeline entry logs when it shows a capture, a page or a UI: real material, a page, a pointer, a lifted part, a
// typed field, a control, a scan, a product card, or uiMark itself)
const UI_WHAT = new Set(["page", "pointer", "part"]);
const UI_VIA = new Set(["typeInto", "control", "agentRun", "agentProof", "uiMark"]);

/**
 * The tags, lifts and marks turned on a capture, page or UI beat (the sidecar's motionEvents: an entry that logs `real`
 * or a UI entrance, UI_WHAT / UI_VIA, and an event in it with |rot| over TILT_DEG): one "<s> s:" note each. [] with none.
 */
function tiltNotes(sidecar) {
  const events = Array.isArray(sidecar?.motionEvents) ? sidecar.motionEvents : [];
  const ui = new Set(events.filter((e) => e?.k === "real" || (e?.k === "enter" && (UI_WHAT.has(e.what) || UI_VIA.has(e.via)))).map((e) => e.scene));
  return events.filter((e) => ui.has(e?.scene) && Number.isFinite(e.t) && Math.abs(Number(e.rot) || 0) > TILT_DEG).map((e) => {
    const what = typeof e.text === "string" && e.text ? `"${e.text}"` : e.via || e.what || "a mark";
    return `${Math.floor(e.t)} s: ${what} in [${e.scene}] is turned ${Math.abs(e.rot).toFixed(1)} degrees on a product/UI beat: a screen's marks and tags stand upright on its own geometry (uiMark); drop the turn unless the thing it sits on is tilted in the shot`;
  });
}

// Type that sits over other type, or over a pinned bar, longer than a viewer's eye forgives; in the first and last
// second (the loop's seam, where the film is screenshotted) one frame is enough. The boxes are the type table's: where
// each row stood, the union of its first and last frame's.
const COLLIDE_S = 0.1;
const COLLIDE_SHARE = 0.25;
const SEAM_S = 1;
const overlapShare = (a, b) => {
  const w = Math.min(a[2], b[2]) - Math.max(a[0], b[0]), h = Math.min(a[3], b[3]) - Math.max(a[1], b[1]);
  return w > 0 && h > 0 ? (w * h) / Math.min((a[2] - a[0]) * (a[3] - a[1]), (b[2] - b[0]) * (b[3] - b[1])) : 0;
};
/** The type table's rows that carry a box and a span (the sidecar's typeCells), [] with none. */
const typeRowsOf = (sidecar) => (Array.isArray(sidecar?.typeCells) ? sidecar.typeCells : []).filter((r) => typeof r?.text === "string" && Number.isFinite(r.from) && Number.isFinite(r.to) && r.to > r.from && Array.isArray(r.box) && r.box.length === 4);

/**
 * Type colliding with type (two rows whose boxes overlap while both are up), with a bar (`bars`: pinned.js boxes,
 * [{x0, y0, x1, y1, from, to}] in the film's px) or with an object (`objects`: [{x0, y0, x1, y1, from, to, what}], a face, the
 * logo, an app or page capture set as an inset: lib/filmMeasure.js typeObjects), as "<s> s:" notes, the worst four. A row and its
 * own word, or a figure rolling or typed on in place (one text starting with the other), is one showing, never a collision.
 * []: no table.
 */
function collisionNotes(sidecar, { bars = [], objects = [] } = {}) {
  const rows = typeRowsOf(sidecar);
  const end = Math.max(0, ...rows.map((r) => r.to), ...(Array.isArray(sidecar?.timeline) ? sidecar.timeline : []).map((e) => Number(e?.end) || 0));
  const need = (a, b) => (a < SEAM_S || b > end - SEAM_S ? 1 / 30 : COLLIDE_S);
  const cells = require("./grid").cellsOf;
  const hits = [];
  for (let i = 0; i < rows.length; i++) {
    const a = rows[i];
    for (let j = i + 1; j < rows.length; j++) {
      const b = rows[j], from = Math.max(a.from, b.from), to = Math.min(a.to, b.to);
      const [x, y] = [a.text.toLowerCase(), b.text.toLowerCase()];
      if (a.scene === b.scene && (x.startsWith(y) || y.startsWith(x) || (/\d/.test(x) && /\d/.test(y)) || x.split(/\s+/).includes(y) || y.split(/\s+/).includes(x))) continue;
      if (to - from >= need(from, to) - 1e-6 && overlapShare(a.box, b.box) >= COLLIDE_SHARE) hits.push({ from, to, what: `"${a.text}" and "${b.text}" overlap in ${cells(a.box)}`, why: "type over type" });
    }
    for (const bar of Array.isArray(bars) ? bars : []) {
      const from = Math.max(a.from, bar.from ?? 0), to = Math.min(a.to, (bar.to ?? 0) > (bar.from ?? 0) ? bar.to : Infinity);
      if (to - from >= need(from, to) - 1e-6 && overlapShare(a.box, [bar.x0, bar.y0, bar.x1, bar.y1]) >= COLLIDE_SHARE) hits.push({ from, to, what: `"${a.text}" sits over a bar that stays on the same spot (${cells([bar.x0, bar.y0, bar.x1, bar.y1])})`, why: "type over a bar" });
    }
    for (const o of Array.isArray(objects) ? objects : []) {
      const from = Math.max(a.from, o.from), to = Math.min(a.to, o.to);
      if (to - from >= need(from, to) - 1e-6 && overlapShare(a.box, [o.x0, o.y0, o.x1, o.y1]) >= COLLIDE_SHARE) hits.push({ from, to, what: `"${a.text}" covers ${o.what} (${cells([o.x0, o.y0, o.x1, o.y1])})`, why: `type over ${o.what}` });
    }
  }
  return hits.sort((p, q) => q.to - q.from - (p.to - p.from)).slice(0, 4).sort((p, q) => p.from - q.from)
    .map((h) => `${Math.floor(h.from)}${Math.ceil(h.to) - 1 > Math.floor(h.from) ? `-${Math.ceil(h.to) - 1}` : ""} s: ${h.what} for ${(h.to - h.from).toFixed(1)} s (${h.why}): keep them apart, or let one leave before the other lands`);
}

// The close of a form that ends. The rows still up at its seam are the close (the name, the tagline, the address, the
// call to action, the price; the lockup leaves in its last CLOSE.seam s, back to the ground the replay's frame 0 follows:
// closeLockup's `end`): from 2.5 s (45 frames) before the end nothing crosses them, whatever its length (a card people
// screenshot lets nothing through), and they hold, all up together, for CLOSE.hold s to the end, as the references end.
const CLOSE = { window: 2.5, hold: 1.5, share: 0.05, seam: 0.5, elements: 5 };

/**
 * The notes for the close of a film that ends ([] when it holds): another row of the type table, or an object (`objects`, as
 * collisionNotes takes them: a picture drawn over it), over a row of the close in the last CLOSE.window s, a close row over
 * another close row, and the close landing less than CLOSE.hold s before the last frame. `names`: texts that are the close
 * whatever their span (the product's name, its address, the call to action). [] with no table or no row up at the end.
 */
function closeNote(sidecar, { objects = [], names = [] } = {}) {
  const rows = typeRowsOf(sidecar);
  if (!rows.length) return [];
  const end = Math.max(0, ...rows.map((r) => r.to), ...(Array.isArray(sidecar?.timeline) ? sidecar.timeline : []).map((e) => Number(e?.end) || 0));
  const named = names.map((n) => String(n || "").toLowerCase().trim()).filter(Boolean);
  const isClose = (r) => r.to >= end - CLOSE.seam - 1e-6 || named.some((n) => r.text.toLowerCase().includes(n));
  const close = rows.filter(isClose), rest = rows.filter((r) => !isClose(r));
  if (!close.length) return [];
  const from = end - CLOSE.window, hits = [];
  const same = (x, y) => x.scene === y.scene && (x.text.toLowerCase().startsWith(y.text.toLowerCase()) || y.text.toLowerCase().startsWith(x.text.toLowerCase()));
  for (const c of close) {
    for (const o of rest) {
      const [f, t] = [Math.max(c.from, o.from, from), Math.min(c.to, o.to)];
      if (t - f > 1e-6 && overlapShare(c.box, o.box) >= CLOSE.share) hits.push({ f, t, what: `"${o.text}" crosses the close's "${c.text}"` });
    }
    for (const o of Array.isArray(objects) ? objects : []) {
      const [f, t] = [Math.max(c.from, o.from, from), Math.min(c.to, o.to)];
      if (t - f > 1e-6 && overlapShare(c.box, [o.x0, o.y0, o.x1, o.y1]) >= CLOSE.share) hits.push({ f, t, what: `${o.what} covers the close's "${c.text}"` });
    }
  }
  for (let i = 0; i < close.length; i++) for (let j = i + 1; j < close.length; j++) {
    const [x, y] = [close[i], close[j]], f = Math.max(x.from, y.from, from), t = Math.min(x.to, y.to);
    if (t - f > 1e-6 && !same(x, y) && overlapShare(x.box, y.box) >= CLOSE.share) hits.push({ f, t, what: `the close's "${x.text}" and "${y.text}" overlap` });
  }
  const notes = hits.sort((p, q) => q.t - q.f - (p.t - p.f)).slice(0, 4).sort((p, q) => p.f - q.f)
    .map((h) => `${Math.floor(h.f)}${Math.ceil(h.t) - 1 > Math.floor(h.f) ? `-${Math.ceil(h.t) - 1}` : ""} s: ${h.what} from ${h.f.toFixed(2)} to ${h.t.toFixed(2)} s: the name, the logo, the address and the offer stand clear and still to the last frame, and nothing crosses them`);
  const landed = Math.max(...close.map((c) => c.from));
  if (end - landed < CLOSE.hold - 1e-6) notes.push(`the close lands at ${landed.toFixed(1)} s, ${(end - landed).toFixed(1)} s before the last frame: it holds, all up together, for at least ${CLOSE.hold} s, as the references end`);
  if (close.length > CLOSE.elements) notes.push(`the close holds ${close.length} lines of type: a lockup holds two to four elements (the symbol, the wordmark, the tagline, the footer; Pulse It and Pluto hold nothing else), never a card of banners, tiles and rails`);
  return notes;
}

/**
 * A 16:9 film of 25 s or more for YouTube keeps the outer fifth of its width clear of type for its last 5 s, where YouTube's
 * end screen sits (lib/platforms.js endScreenOf). Every row of type alive in that time that reaches into it is a note; none for a
 * channel that is not on YouTube, a film that is not 16:9 or one under 25 s.
 */
function endScreenNote(sidecar, { frame = F.frame, seconds = null } = {}) {
  const rows = typeRowsOf(sidecar);
  if (!rows.length) return [];
  const platforms = require("./platforms");
  const end = seconds ?? Math.max(...rows.map((r) => r.to), ...(Array.isArray(sidecar?.timeline) ? sidecar.timeline : []).map((e) => Number(e?.end) || 0));
  const room = platforms.chosen().includes("youtube") ? platforms.endScreenOf("youtube", frame, end) : null;
  if (!room) return [];
  const W = frameOf(frame).w, [lo, hi] = [W * room.clear, W * (1 - room.clear)];
  return rows.filter((r) => r.to > room.from && (r.box[0] < lo - 1 || r.box[2] > hi + 1)).slice(0, 4)
    .map((r) => `${Math.floor(Math.max(r.from, room.from))} s: "${r.text}" sits at x ${Math.round(r.box[0])}-${Math.round(r.box[2])} in the last ${(end - room.from).toFixed(0)} s, inside the outer fifth of the frame that YouTube's end screen takes: keep every line of type, the close included, between x ${Math.round(lo)} and ${Math.round(hi)} from ${room.from.toFixed(0)} s`);
}

// Real material taken apart (graphics/source.ts: its `real` motion events, the stretches some part of a picture is off
// its home): a viewer reads the source whole before it moves, for at least REAL_REST s or its reading time (READ_TIME
// in readCheck.ts: 0.3 s a word), and every part is home by its line's end (wake-dive.md, recommendation 3).
const REAL_REST = 0.8;
const REAL_PER_WORD = 0.3;

/** Each picture a timeline entry takes apart: {entry: {id, start, end}, what, read, away: [[a, b]] clipped to the entry, merged}. */
function realSpans(sidecar) {
  const entries = new Map((Array.isArray(sidecar?.timeline) ? sidecar.timeline : []).filter((e) => typeof e?.id === "string" && Number.isFinite(e.start) && Number.isFinite(e.end)).map((e) => [e.id, e]));
  const groups = new Map();
  for (const e of Array.isArray(sidecar?.motionEvents) ? sidecar.motionEvents : []) {
    const entry = e?.k === "real" && entries.get(e.scene);
    if (!entry) continue;
    // (an open span is away from the entry's start, one that stays away to its end: the log drops the infinite end)
    const a = Math.max(entry.start, e.open ? entry.start : e.t0), b = Math.min(entry.end, e.stays ? entry.end : e.t1);
    if (!(b > a)) continue;
    const key = `${e.scene}\n${e.what}`;
    if (!groups.has(key)) groups.set(key, { entry, what: String(e.what || "the picture"), read: 0, away: [] });
    const g = groups.get(key);
    g.read = Math.max(g.read, Number(e.read) || 0);
    g.away.push([a, b]);
  }
  return [...groups.values()].map((g) => {
    const away = [];
    for (const s of g.away.sort((x, y) => x[0] - y[0])) { const last = away[away.length - 1]; if (last && s[0] <= last[1]) last[1] = Math.max(last[1], s[1]); else away.push([...s]); }
    return { ...g, away };
  });
}

/** The longest stretch of [w0, w1] that no span of `away` covers, s. */
const longestRest = (away, w0, w1) => {
  let best = 0, at = w0;
  for (const [a, b] of away) { if (b <= at) continue; if (a >= w1) break; best = Math.max(best, a - at); at = Math.max(at, b); }
  return Math.max(best, w1 - at);
};
const nameOf = (what) => String(what).split("/").pop().slice(0, 60);

/**
 * The lines that take real material apart without letting it read whole, from the sidecar's `real` events: one
 * "<s> s:" note for a line (`lines`: the script's [{start, end}], linesOf; null: each entry is its own line) whose
 * picture, taken apart in it, is never whole and still for max(REAL_REST, 0.3 s a word it gives a viewer to read), and
 * one for a part still off its home at the line's end (a cut a seam draws carries it across). [] with no such events.
 */
function realNotes(sidecar, { lines = null } = {}) {
  const events = Array.isArray(sidecar?.motionEvents) ? sidecar.motionEvents : [];
  const seams = events.filter((e) => e?.k === "seam" && Number.isFinite(e.t)).map((e) => [Number.isFinite(e.t0) ? e.t0 : e.t, Number.isFinite(e.t1) ? e.t1 : e.t]);
  const out = [];
  for (const g of realSpans(sidecar)) {
    const { entry, away } = g, need = Math.max(REAL_REST, REAL_PER_WORD * g.read), name = nameOf(g.what);
    const own = (Array.isArray(lines) ? lines : []).filter((l) => Number.isFinite(l?.start) && Number.isFinite(l?.end) && l.end > entry.start && l.start < entry.end).map((l) => [Math.max(l.start, entry.start), Math.min(l.end, entry.end)]);
    for (const [w0, w1] of own.length ? own : [[entry.start, entry.end]]) {
      if (!away.some(([a, b]) => a < w1 && b > w0)) continue;
      const rest = longestRest(away, w0, w1);
      if (rest < need - 0.01) out.push(`${Math.floor(w0)} s: [${entry.id}] takes ${name} apart and never holds it whole and still for ${need.toFixed(1)} s in this line (its longest rest ${rest.toFixed(1)} s): a viewer reads the real thing first, then sees it move: show it whole for ${need.toFixed(1)} s, then take it apart on the word`);
      // (still apart at the line's end, unless the entry's cut there is a seam's, which carries it across)
      const late = away.some(([a, b]) => a < w1 - 0.01 && b >= w1 - 0.01);
      const carried = Math.abs(w1 - entry.end) < 0.06 && seams.some(([a, b]) => entry.end >= a - 0.05 && entry.end <= b + 0.05);
      if (late && !carried) out.push(`${Math.floor(Math.max(w0, w1 - 0.01))} s: [${entry.id}] leaves ${name} in pieces at the line's end (${w1.toFixed(2)} s): put every part home before the line ends, so the line closes on the real thing (or carry it across a seam)`);
    }
  }
  return out.sort((a, b) => parseInt(a, 10) - parseInt(b, 10));
}

/**
 * The hook on real material (from the sidecar), as measurements for the next pass and the judge: the first entry
 * opening with its picture already apart (frame 0 a plate, half built), and a picture never whole for 0.3 s between
 * HOOK.cover and the entry's end, where the cover is chosen (agentFinish coverAt: a hold after the claim).
 */
function hookRealNotes(sidecar) {
  const first = (Array.isArray(sidecar?.timeline) ? sidecar.timeline : []).filter((e) => Number.isFinite(e?.start) && !e.layer).sort((a, b) => a.start - b.start)[0];
  const out = [];
  if (!first) return out;
  for (const g of realSpans(sidecar).filter((x) => x.entry.id === first.id)) {
    const name = nameOf(g.what);
    if (g.away[0][0] <= first.start + 0.01) out.push(`${Math.floor(first.start)} s: [${first.id}] opens with ${name} already apart (frame 0 a plate, half built): a scroll often stops on the real thing whole`);
    const w0 = Math.max(first.start, HOOK.cover);
    if (first.end > w0 && longestRest(g.away, w0, first.end) < 0.3) out.push(`${Math.floor(w0)} s: [${first.id}] never holds ${name} whole after ${HOOK.cover} s, where the cover is chosen: the cover would be it in pieces`);
  }
  return out;
}

/**
 * The characters a scene set in a face that has no glyph for them, nor any of the script faces it falls back to (the
 * sidecar's glyphGaps: the browser draws them in its own default face): at most 6 notes, one a scene and face,
 * with the scene's seconds when the sidecar's timeline has it. [] with none.
 */
function glyphNotes(sidecar) {
  const entries = new Map((Array.isArray(sidecar?.timeline) ? sidecar.timeline : []).map((e) => [e?.id, e]));
  const gaps = (Array.isArray(sidecar?.glyphGaps) ? sidecar.glyphGaps : []).filter((g) => g && typeof g.family === "string" && typeof g.chars === "string" && g.chars);
  const notes = gaps.slice(0, 6).map((g) => {
    const e = entries.get(g.scene), chars = [...g.chars];
    const when = e && Number.isFinite(e.start) && Number.isFinite(e.end) ? `${Math.floor(e.start)}-${Math.ceil(e.end)} s: ` : "";
    return `${when}${g.scene ? `[${g.scene}]` : "a scene"} sets ${chars.map((c) => `"${c}"`).join(" ")} in ${g.family}, which has no glyph for ${chars.length > 1 ? "them" : "it"}, nor has any script face it falls back to: the browser draws ${chars.length > 1 ? "them" : "it"} in its default face; set ${chars.length > 1 ? "them" : "it"} in a face of the library that has ${chars.length > 1 ? "them" : "it"}, or write the words without ${chars.length > 1 ? "them" : "it"}`;
  });
  if (gaps.length > 6) notes.push(`${gaps.length - 6} more scene(s) set glyphs their face has not: fix the six above, then look again`);
  return notes;
}

/**
 * The clips that play under 24 fps (the sidecar's `cadence` events, media.ts Footage.load): a slide show in the film,
 * one "<s> s:" note each, unless their scene asked for that cadence. [] with none.
 */
function cadenceNotes(sidecar) {
  return (Array.isArray(sidecar?.motionEvents) ? sidecar.motionEvents : []).filter((e) => e?.k === "cadence" && Number.isFinite(e.t) && e.fps > 0).map((e) =>
    `${Math.floor(e.t)} s: the clip ${String(e.dir || "").split("/").pop() || "on screen"} in [${e.scene}] plays at ${e.fps} fps, a slide show beside the film's motion: cut it again at its own rate (ffguard keeps it, ENGINE.md 7), or load it with { cadence: true } when its steps are the look`);
}

/**
 * The lit gradients' facts (the sidecar's `field` events, engine graphics/lightField.ts), never a style verdict: more
 * than 2 hue families is a rainbow, a source on the frame's exact centre a template's, no spill a light that lands on
 * nothing, a step the dither still shows a band. One "<s> s:" note a field that has any of them. [] with none.
 */
function fieldNotes(sidecar) {
  return (Array.isArray(sidecar?.motionEvents) ? sidecar.motionEvents : []).filter((e) => e?.k === "field" && Number.isFinite(e.t)).flatMap((e) => {
    const facts = [
      ...(e.hueFamilies > 2 ? [`${e.hueFamilies} unrelated hue families (a rainbow)`] : []),
      ...(e.centred ? ["its light on the frame's exact centre"] : []),
      ...(!(e.spill > 0) ? ["no spill onto the ground under it"] : []),
      ...(e.ditheredStep > 4 ? [`an 8-bit step ${e.ditheredStep} px wide as drawn (it bands)`] : []),
    ];
    return facts.length ? [`${Math.floor(e.t)} s: the lit gradient in [${e.scene}] has ${facts.join(", ")}`] : [];
  });
}

// The drawn line's wobble: the engine logs each ink drawing's RMS px off its planned geometry and whether the film chose it.
const WOBBLE_PX = 1.5;
/**
 * A drawn film whose lines wander off their geometry by more than WOBBLE_PX on average without a wobbly pen chosen for
 * them (a hand over 0, or a pen that wanders by design) reads as a whiteboard template: one note, [] for none.
 */
function penNotes(sidecar) {
  const pens = (Array.isArray(sidecar?.motionEvents) ? sidecar.motionEvents : []).filter((e) => e?.k === "pen" && e.chosen === false && Number.isFinite(e.wobble));
  const mean = pens.reduce((a, e) => a + e.wobble, 0) / (pens.length || 1);
  return mean > WOBBLE_PX ? [`${Math.floor(pens[0].t)} s: ${pens.length} drawn shapes wander ${mean.toFixed(1)} px off their lines on average with no wobbly pen chosen (the whiteboard-template wobble): draw them with the exact hand (hand 0, the default) or choose the pen on purpose (pencil, charcoal, fineliner, rough) and say why in the plan`] : [];
}

/**
 * Icons by where they came from (the motion log's `icon` events, graphics/icons.ts). On a film whose brand kit holds its own icons, an
 * icon drawn from a stock set is slop (the brand drew that glyph, or the film draws it in the kit); and a set's icon whose stroke is not
 * 0.8 to 1.25 of the film's type stem sits beside type of another weight. At most 2 notes, [] for none.
 */
const STEM_RATIO = [0.8, 1.25];
function iconNotes(sidecar) {
  const ev = (Array.isArray(sidecar?.motionEvents) ? sidecar.motionEvents : []).filter((e) => e?.k === "icon" && typeof e.name === "string" && Number.isFinite(e.t));
  const names = (list) => [...new Set(list.map((e) => e.name))].slice(0, 6).join(", ");
  const stock = ev.filter((e) => e.held === true && e.from !== "brand");
  const off = ev.filter((e) => e.from !== "brand" && Number.isFinite(e.ratio) && (e.ratio < STEM_RATIO[0] || e.ratio > STEM_RATIO[1]));
  return [
    ...(stock.length ? [`${Math.floor(stock[0].t)} s: ${new Set(stock.map((e) => e.name)).size} icons (${names(stock)}) are drawn from a stock set where the brand kit holds its own icons: ask for the brand's glyph by its name (the kit's icons file lists them), or draw the shape in the kit`] : []),
    ...(off.length ? [`${Math.floor(off[0].t)} s: ${new Set(off.map((e) => e.name)).size} icons (${names(off)}) are stroked at ${off[0].ratio.toFixed(2)} of the type stem beside them (0.8 to 1.25 reads as one hand): call useIcons({ weight }) with the UI type's weight`] : []),
  ];
}

// ------------------------------------------------------------------- what a still shows (every still call reads its stills)

// Read at half the frame (a 1-degree turn across a sheet is ~9 px there, a 40-px word's strokes 2-3 px). A step: luma between
// neighbouring pixels, a glyph's stroke on its ground or a sheet's edge (CROSS: along the frame's outer columns).
// Calibrated on a held film's stills (2026-11-29 887237): its cut lines ("change t", "Generativ") read, its margins and
// sheet borders at the frame's edge do not.
const STEP = 40, CROSS = 30, STRIP = 14, LINE = [5, 60];
// A straight edge this share of the frame's width long is a sheet's, a card's or a panel's (its own text lines are shorter).
const EDGE_LONG = 0.5;
// A band from an edge this share of the frame (LIMITS.dead) with nothing placed in it: no 60-px tile carries sharp detail
// (PLACE.px or more of its pixels at half the frame step PLACE.grad or more to their right and lower neighbours), so flat
// ground, a gradient, a glow and a blurred backdrop are all empty, and so is the caption band (captions are no picture).
// The blur-blind measure (flat, gradient-free tiles) read the owner's "bottom half empty" stills of 2026-12-01
// (new-releases 0, 1.6, 4.2 s; cfo-call 0 s) at 0.00-0.19; this one reads their foot 0.31-0.44, and the blurred document
// wall behind cfo-call's 2 s still empty at both sides; that beat's sharp transcript at 3.2 s reads 0.09.
const PLACE = { grad: 24, px: 9 };
const placedEdges = (g, w, h) => {
  const T = TILE * 5, tx = Math.floor(w / T), ty = Math.floor(h / T), plain = new Uint8Array(tx * ty);
  // (the caption band's tile rows, on a still of the channel's own frame)
  const band = w === F.w >> 1 && h === F.h >> 1 ? [Math.floor(F.captions.top / 2 / T), Math.ceil(F.captions.bottom / 2 / T)] : [0, 0];
  for (let j = 0; j < ty; j++) for (let i = 0; i < tx; i++) {
    let n = 0;
    for (let y = j * T; y < (j + 1) * T && y < h - 1; y++) for (let x = i * T; x < (i + 1) * T && x < w - 1; x++) { const v = g[y * w + x]; if (Math.abs(v - g[y * w + x + 1]) + Math.abs(v - g[(y + 1) * w + x]) >= PLACE.grad) n++; }
    plain[j * tx + i] = (j >= band[0] && j < band[1]) || n < PLACE.px ? 1 : 0;
  }
  return deadEdges(plain, tx, ty);
};

/** Lines of text-like strokes in a grey frame `g` (w x h) that cross its left or right edge: [{side, y0, y1}] (rows of g). */
function edgeWords(g, w, h) {
  const out = [];
  for (const side of ["left", "right"]) {
    const X = (i) => (side === "left" ? i : w - 1 - i), strokes = (y) => { let n = 0; for (let i = 0; i < STRIP; i++) if (Math.abs(g[y * w + X(i)] - g[y * w + X(i + 1)]) >= STEP) n++; return n; };
    for (let y = 0, s = -1; y <= h; y++) {
      const on = y < h && strokes(y) >= 2;
      if (on && s < 0) s = y;
      if (on || s < 0) continue;
      // (ink crossing the edge changes along the outer columns inside the line; a margin or a sheet's border is even there)
      let cross = 0;
      for (let i = 0; i < 3; i++) { let k = 0; for (let r = Math.max(0, s - 1); r < Math.min(h - 1, y); r++) if (Math.abs(g[r * w + X(i)] - g[(r + 1) * w + X(i)]) >= CROSS) k++; cross = Math.max(cross, k); }
      if (y - s >= LINE[0] && y - s <= LINE[1] && cross >= 2) out.push({ side, y0: s, y1: y });
      s = -1;
    }
  }
  return out;
}

/** The longest near-horizontal straight edge of a grey frame `g` (w x h), within 8 degrees: { deg (clockwise +), y (its row at the centre), len (px) }, or null. */
function longEdge(g, w, h) {
  const pts = [];
  for (let y = 1; y < h - 1; y++) for (let x = 1; x < w - 1; x++) {
    const gx = g[y * w + x + 1] - g[y * w + x - 1], gy = g[(y + 1) * w + x] - g[(y - 1) * w + x];
    if (Math.abs(gy) >= STEP && Math.abs(gy) > 3 * Math.abs(gx)) pts.push(x - w / 2, y, gy > 0 ? 1 : 0);
  }
  let best = null;
  const votes = new Int32Array((h + w) * 2);
  for (let a = -80; a <= 80; a++) {
    const t = (a / 10) * (Math.PI / 180), s = Math.sin(t), c = Math.cos(t);
    votes.fill(0);
    // (a light-to-dark edge and a dark-to-light one on the same line are two edges)
    for (let i = 0; i < pts.length; i += 3) votes[(Math.round(pts[i + 1] * c - pts[i] * s) + w) * 2 + pts[i + 2]]++;
    for (let k = 0; k < votes.length; k++) if (votes[k] > (best?.len ?? 0)) best = { deg: a / 10, y: (k >> 1) - w, len: votes[k] };
  }
  return best;
}

/**
 * What a call's stills show that reads as made by a machine, as warnings that say what and where (never a stop): `stills`
 * [{ file, t }] (PNGs at the frame's size, t its second), read at half the frame:
 * EDGE-WORDS text-like strokes crossing a side of the frame (a word cut by the frame: no OCR here, so the line is named by
 * its place, never its words); EMPTY-PLACE a band from an edge with nothing placed in it (placedEdges, LIMITS.dead or more); TILTED
 * a long straight edge (a sheet, a card, a panel) resting turned over TILT_DEG in two stills running. `excuse(code)` is
 * the accepted reason ({ reason, cites }, holdReason's) a beat's notes.md keeps for a code: said as kept, never dropped.
 */
function stillTells(stills, { excuse = () => null, beat = "<beat>" } = {}) {
  const read = ({ file }, sw, sh) => ffmpegBytes(["-i", file, "-vf", `scale=${sw}:${sh}:flags=area,format=gray`, "-f", "rawvideo", "-"], { timeoutMs: DECODE_MS });
  // (each still at its own size: a 16:9 master's or a scaled render's is never squashed into the channel's frame)
  const seen = [...stills].sort((a, b) => a.t - b.t).map((s) => {
    const { width, height } = require("./util/media").probe(s.file), w = width >> 1, h = height >> 1, half = read(s, w, h);
    return { ...s, w, cut: edgeWords(half, w, h), empty: placedEdges(half, w, h), edge: longEdge(half, w, h) };
  });
  const at = (list) => list.map((s) => `${+s.t.toFixed(2)}`).join(", ") + " s";
  const out = [];
  const cut = seen.filter((s) => s.cut.length);
  if (cut.length) out.push(["EDGE-WORDS", `EDGE-WORDS ${at(cut)}: text-like strokes cross the frame's edge, a line of words cut by the frame (${cut.map((s) => `${path.basename(s.file)}: ${["left", "right"].map((side) => { const l = s.cut.filter((c) => c.side === side); return l.length ? `${side} edge y ${l[0].y0 * 2}-${l.at(-1).y1 * 2} (${l.length} line${l.length > 1 ? "s" : ""})` : ""; }).filter(Boolean).join(", ")}`).join("; ")}): open the still to read which words; frame the line whole inside the frame, or push in until its words leave`]);
  for (const side of EDGES) {
    const hit = seen.filter((s) => s.empty[side] >= LIMITS.dead);
    if (hit.length) out.push(["EMPTY-PLACE", `EMPTY-PLACE ${at(hit)}: the ${side === "foot" ? "bottom" : side} ${Math.round(Math.max(...hit.map((s) => s.empty[side])) * 100)}% of the frame has nothing placed in it (limit ${Math.round(LIMITS.dead * 100)}%; flat ground, a gradient, a glow or a blurred backdrop is no picture, nor the caption band): put the subject or its material there, or reframe so the picture reaches the edge`]);
  }
  // (at rest: a turn the next still holds within 0.2 degrees; a toss or a settle turns between them)
  const rest = seen.filter((s, i) => s.edge && s.edge.len >= EDGE_LONG * s.w && Math.abs(s.edge.deg) > TILT_DEG && [seen[i - 1], seen[i + 1]].some((o) => o?.edge && Math.abs(o.edge.deg - s.edge.deg) <= 0.2));
  if (rest.length) out.push(["TILTED", `TILTED ${at(rest)}: a long straight edge (a sheet, card or panel, ${Math.max(...rest.map((s) => s.edge.len)) * 2} px) rests turned ${rest.map((s) => s.edge.deg).join(", ")} degrees near y ${rest.map((s) => s.edge.y * 2).join(", ")}: a picture or sheet laid at a slant on a desk is the generated look; rest it square to the frame, turning only while it moves`]);
  return out.map(([code, line]) => tellLine(code, line, { excuse, beat }));
}
/** A tell's line (`code` its first word), or its accepted reason said as kept (`excuse`, stillTells'). */
function tellLine(code, line, { excuse = () => null, beat = "<beat>" } = {}) {
  const k = excuse(code);
  return k ? `kept ${code} (the judges see it, ${k.cites}): ${k.reason}` : `${line} (or keep it: in out/beats/${beat}/notes.md, kept ${code}: "<${QUOTE_MIN}+ characters quoted from ask.md or out/chosen.md>": why)`;
}

/** The pops as warnings for the judges: at most 6, each with its second and frame. */
function popNotes(pops) {
  const list = Array.isArray(pops) ? pops : [];
  const notes = list.slice(0, 6).map((p) => `${Number(p.t).toFixed(1)} s (f${p.frame}): a single-frame pop (the picture jumps for one frame and back)`);
  if (list.length > 6) notes.push(`${list.length - 6} more single-frame pop(s) after the six listed`);
  return notes;
}

module.exports = {
  pageDeadNotes, deadOf,
  measure, auditFilm, tileStats, deadTiles, deadEdges, auditNotes, auditClasses, spareOwned, cueNotes, stillAudit, spareHolds, stillNotes, hookNotes, openingOf, loopNote, closeNote, endScreenNote, CLOSE, SEAM, scanFrames, scanNotes, popNotes, flashNotes, glyphNotes,
  settleNotes, tiltNotes, collisionNotes, cadenceNotes, fieldNotes, penNotes, iconNotes, WOBBLE_PX, realNotes, hookRealNotes, SPARSE, LOOP_GAP,
  HOLD, holdSteps, emptyHolds, filmHolds, framesHolds, holdReason, holdContext, pageSpans, unspared, closeFrom,
  stillTells, tellLine, edgeWords, longEdge,
};
