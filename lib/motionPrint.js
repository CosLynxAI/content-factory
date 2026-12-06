/**
 * A film's motion print: how its picture moves over time, measured from its own pixels, so a reference's
 * rhythm and a reel's render can be set side by side, and a film that builds a thing and then just sits on
 * it (a slide deck with an animated bullet) shows as what it is. It needs no code and no log: the same
 * measure reads a shelf film and a reel's render.
 *
 * Frames are read at FPS in grey, the long side LONG px (a 9:16 film at 108x192). For each step (one
 * frame to the next):
 *  - change: the largest change of any 6x6 tile (as filmCheck measures it), and moving: the share of
 *    tiles that change at all, which is how much of the picture moves;
 *  - the camera: a similarity fit (pan, zoom, roll) to block matches over the frame, robust to the parts
 *    that move on their own; "move" when it carries the frame somewhere (three steps or more), "drift"
 *    for a creep or a slow push, "still" (and every step where nothing changes past a frozen frame's
 *    flicker), or unknown when the picture is too flat to say or only a part of it moves (camera[i] 2,
 *    1, 0 or -1): on a flat ground, an element sliding is not a camera.
 * From those:
 *  - transitions: where the whole picture is replaced: a cut (one step), a blend (a dissolve, a wipe or
 *    a push, over 0.2-1.5 s) or a move (the camera carries the frame to a new place: a whip, a push
 *    through, the next station on one sheet); the steps of one transition are one transition, timed
 *    where the new picture is whole; and a cut inside part of the frame (a window that stays on screen
 *    while its picture cuts), with its region;
 *  - landings: where something new arrives: every transition, a sharp change that the camera does not
 *    explain (measured with the camera's drift taken out), and a camera move's arrival where it stands;
 *  - holds: stretches of 0.5 s or more where nothing moves; a sit is a hold of SIT_S or more that comes
 *    within SIT_LEAD of a landing (the build-then-sit of a deck);
 *  - stats: the rhythm (landings a second, the spread of the gaps between them), the cuts, the camera's
 *    shares of the film, and the holds and sits.
 * printOf measures a file; strip draws a print as an image the judge and the agent can look at; summary is the one line a brief or a note quotes.
 */
const fs = require("fs");
const path = require("path");
const zlib = require("zlib");
const { ffmpegBytes, probe, rotationOf } = require("./util/media");

// A print's version: a print of any other version is measured again.
const V = 2;
const FPS = 10;
const LONG = 192;
const TILE = 6;
// a tile "moves" past this change (grain and paper tooth average out below it at this size)
const MOVE_TILE = 6;
// a tile is replaced past this change: a cut changes nearly every tile this much
const WHOLE_TILE = 16;
const WHOLE = 0.6;
// a step is still under this largest tile change (a frozen frame measures about 1, a 3% creep 2-6)
const HOLD_CHANGE = 2.5;
const HOLD_S = 0.5;
const SIT_S = 0.8;
// a hold is a sit when something landed this long before it starts (an eased build peaks early)
const SIT_LEAD = 1.5;
// something lands where a tile changes this much over 0.3 s (filmCheck's EVENT over 0.25 s)
const LAND = 30;
const LAND_GAP = 0.4;
// block matching: 12 px blocks searched 6 px either way, sampled every 2nd px
const BLOCK = 12;
const RADIUS = 6;
// camera thresholds, per second: pan in frame widths, zoom and roll in log scale and radians
const MOVE_PAN = 0.06, MOVE_ZOOM = 0.08, MOVE_ROT = 0.05;
const DRIFT_PAN = 0.012, DRIFT_ZOOM = 0.015, DRIFT_ROT = 0.012;
// a camera is seen only when the blocks that agree with it span this share of the frame both ways
const SPAN = 0.5;
// a camera move is this many steps or more (a step or two is the fit's noise, or a push at the threshold)
const MOVE_STEPS = 3;
// a transition's steps: a broad change (this share of the tiles replaced, or MOVING moving), at most
// BLEND_STEPS of them, and steps of one transition at most one step apart
const BAND = 0.1, MOVING = 0.35, BLEND_STEPS = 15;
// a camera move of at most this many steps can be part of a transition (a whip); a longer one is a shot
const WHIP_STEPS = 5;
// a cut inside a part of the frame (a window that stays on screen while its picture cuts): one connected group of
// tiles replaced in a step, at least REGION of the frame and REGION_FILL of its box, little moving outside the box
// (REGION_REST), the box's picture not flat before or after (FLAT_SD: a card dropped on a flat ground is a landing),
// and the steps either side replace under REGION / 2 of the frame (a wipe's strips are not cuts)
const REGION = 0.12, REGION_FILL = 0.6, REGION_REST = 0.1, FLAT_SD = 10;
const STILL = { state: 0, pan: 0, zoom: 0, rot: 0 };
const r2 = (x) => Math.round(x * 100) / 100;
const r3 = (x) => Math.round(x * 1000) / 1000;

/** The analysis size of a w x h film: the long side LONG, both even. */
function sizeOf(w, h) {
  if (!(w > 0 && h > 0)) return { w: 108, h: 192 };
  const even = (x) => Math.max(8, 2 * Math.round(x / 2));
  return h >= w ? { w: even((LONG * w) / h), h: LONG } : { w: LONG, h: even((LONG * h) / w) };
}

/** Per tile, the mean absolute change between two grey frames: [largest, share past MOVE_TILE, share past WHOLE_TILE]. */
function tileChange(a, b, w, h) {
  let most = 0, moving = 0, whole = 0, n = 0;
  for (let ty = 0; ty + TILE <= h; ty += TILE) {
    for (let tx = 0; tx + TILE <= w; tx += TILE) {
      let d = 0;
      for (let y = ty; y < ty + TILE; y++) for (let x = tx, i = y * w + tx; x < tx + TILE; x++, i++) d += Math.abs(a[i] - b[i]);
      d /= TILE * TILE;
      if (d > most) most = d;
      if (d > MOVE_TILE) moving++;
      if (d > WHOLE_TILE) whole++;
      n++;
    }
  }
  return { most, moving: n ? moving / n : 0, whole: n ? whole / n : 0 };
}

/**
 * The box of a cut inside part of the frame between grey frames a and b ([x0, y0, x1, y1] in frame shares), or
 * null: the largest connected group of tiles past WHOLE_TILE, held to REGION, REGION_FILL, REGION_REST and FLAT_SD.
 * shortcut: a textured card dropped over a photo also passes; tell it from a window if a gold reel shows one.
 */
function regionCut(a, b, w, h) {
  const cols = Math.floor(w / TILE), rows = Math.floor(h / TILE), n = cols * rows;
  const d = new Float32Array(n);
  for (let r = 0; r < rows; r++) for (let c = 0; c < cols; c++) {
    let s = 0;
    for (let y = r * TILE; y < (r + 1) * TILE; y++) for (let x = c * TILE, i = y * w + x; x < (c + 1) * TILE; x++, i++) s += Math.abs(a[i] - b[i]);
    d[r * cols + c] = s / (TILE * TILE);
  }
  const seen = new Uint8Array(n);
  let best = null;
  for (let k = 0; k < n; k++) {
    if (seen[k] || d[k] <= WHOLE_TILE) continue;
    const g = { size: 0, c0: cols, r0: rows, c1: 0, r1: 0 }, stack = [k];
    seen[k] = 1;
    while (stack.length) {
      const j = stack.pop(), r = Math.floor(j / cols), c = j % cols;
      g.size++; g.c0 = Math.min(g.c0, c); g.c1 = Math.max(g.c1, c); g.r0 = Math.min(g.r0, r); g.r1 = Math.max(g.r1, r);
      for (const [nr, nc] of [[r - 1, c], [r + 1, c], [r, c - 1], [r, c + 1]]) {
        const q = nr * cols + nc;
        if (nr >= 0 && nr < rows && nc >= 0 && nc < cols && !seen[q] && d[q] > WHOLE_TILE) { seen[q] = 1; stack.push(q); }
      }
    }
    if (!best || g.size > best.size) best = g;
  }
  if (!best || best.size < REGION * n) return null;
  const { c0, r0, c1, r1 } = best;
  if (best.size < REGION_FILL * (c1 - c0 + 1) * (r1 - r0 + 1)) return null;
  let rest = 0, restN = 0;
  for (let k = 0; k < n; k++) {
    const r = Math.floor(k / cols), c = k % cols;
    if (r >= r0 && r <= r1 && c >= c0 && c <= c1) continue;
    restN++;
    if (d[k] > MOVE_TILE) rest++;
  }
  if (restN && rest > REGION_REST * restN) return null;
  const sd = (f) => {
    let sum = 0, sq = 0, k = 0;
    for (let y = r0 * TILE; y < (r1 + 1) * TILE; y++) for (let x = c0 * TILE; x < (c1 + 1) * TILE; x++) { const p = f[y * w + x]; sum += p; sq += p * p; k++; }
    return Math.sqrt(Math.max(0, sq / k - (sum / k) ** 2));
  };
  if (sd(a) < FLAT_SD || sd(b) < FLAT_SD) return null;
  return [r2((c0 * TILE) / w), r2((r0 * TILE) / h), r2(((c1 + 1) * TILE) / w), r2(((r1 + 1) * TILE) / h)];
}

/** Solves the 4x4 system m x = v (Gaussian elimination with pivoting); null when it is singular. */
function solve4(m, v) {
  const a = m.map((row, i) => [...row, v[i]]);
  for (let c = 0; c < 4; c++) {
    let p = c;
    for (let r = c + 1; r < 4; r++) if (Math.abs(a[r][c]) > Math.abs(a[p][c])) p = r;
    if (Math.abs(a[p][c]) < 1e-9) return null;
    [a[c], a[p]] = [a[p], a[c]];
    for (let r = 0; r < 4; r++) {
      if (r === c) continue;
      const k = a[r][c] / a[c][c];
      for (let j = c; j < 5; j++) a[r][j] -= k * a[c][j];
    }
  }
  return a.map((row, i) => row[4] / a[i][i]);
}

/** The least-squares similarity (u = tx + s x - q y, v = ty + q x + s y) through the vectors `vs` that `use` keeps. */
function fitSimilarity(vs, use) {
  const m = [[0, 0, 0, 0], [0, 0, 0, 0], [0, 0, 0, 0], [0, 0, 0, 0]], v = [0, 0, 0, 0];
  let n = 0;
  for (const p of vs) {
    if (!use(p)) continue;
    n++;
    for (const [row, rhs] of [[[1, 0, p.x, -p.y], p.u], [[0, 1, p.y, p.x], p.v]]) {
      for (let i = 0; i < 4; i++) {
        v[i] += row[i] * rhs;
        for (let j = 0; j < 4; j++) m[i][j] += row[i] * row[j];
      }
    }
  }
  if (n < 4) return null;
  const x = solve4(m, v);
  return x ? { tx: x[0], ty: x[1], s: x[2], q: x[3] } : null;
}

/**
 * The camera between grey frames a and b (w x h) searched `radius` px either way: {tx, ty} px a step,
 * {s} the zoom (1 + s), {q} the roll (radians), {share} of the textured blocks that agree with it and the
 * {span} they cover (the smaller of their width and height shares of the frame), or null when under 6
 * blocks carry texture (a flat or empty frame tells nothing about a camera).
 */
function cameraFit(a, b, w, h, radius = RADIUS) {
  const vs = [];
  const B = BLOCK, R = radius, side = 2 * R + 1;
  const surf = new Float64Array(side * side);
  for (let by = R; by + B + R <= h; by += B) {
    for (let bx = R; bx + B + R <= w; bx += B) {
      let sum = 0, sq = 0, k = 0;
      for (let y = by; y < by + B; y += 2) for (let x = bx; x < bx + B; x += 2) { const p = a[y * w + x]; sum += p; sq += p * p; k++; }
      const sd = Math.sqrt(Math.max(0, sq / k - (sum / k) ** 2));
      if (sd < 5) continue;
      let best = Infinity, bi = 0, total = 0;
      for (let dy = -R; dy <= R; dy++) {
        for (let dx = -R; dx <= R; dx++) {
          let sad = 0;
          for (let y = by; y < by + B; y += 2) {
            const ra = y * w, rb = (y + dy) * w + dx;
            for (let x = bx; x < bx + B; x += 2) sad += Math.abs(a[ra + x] - b[rb + x]);
          }
          const i = (dy + R) * side + (dx + R);
          surf[i] = sad;
          total += sad;
          if (sad < best) { best = sad; bi = i; }
        }
      }
      // a match is kept when it is good and stands out of its surface (an edge alone slides along itself)
      if (best / k > 14 || (total / surf.length - best) / k < 3) continue;
      const iy = Math.floor(bi / side), ix = bi % side;
      const sub = (l, c, r) => { const d = l - 2 * c + r; return d > 0 ? Math.max(-0.5, Math.min(0.5, (l - r) / (2 * d))) : 0; };
      // (an exact match takes no sub-pixel step: the flat surface around an edge would only add a bias)
      const u = ix - R + (best > 0 && ix > 0 && ix < side - 1 ? sub(surf[bi - 1], best, surf[bi + 1]) : 0);
      const v = iy - R + (best > 0 && iy > 0 && iy < side - 1 ? sub(surf[bi - side], best, surf[bi + side]) : 0);
      // (a match at the edge of the search may be a larger motion cut off: never trusted)
      if (Math.abs(ix - R) === R || Math.abs(iy - R) === R) continue;
      vs.push({ x: bx + B / 2 - w / 2, y: by + B / 2 - h / 2, u, v });
    }
  }
  if (vs.length < 6) return null;
  let fit = fitSimilarity(vs, () => true);
  for (let pass = 0; pass < 2 && fit; pass++) {
    const f = fit;
    const err = (p) => Math.hypot(p.u - (f.tx + f.s * p.x - f.q * p.y), p.v - (f.ty + f.q * p.x + f.s * p.y));
    fit = fitSimilarity(vs, (p) => err(p) < 1.25) || null;
  }
  if (!fit) return { tx: 0, ty: 0, s: 0, q: 0, share: 0, span: 0 };
  const f = fit;
  const agree = vs.filter((p) => Math.hypot(p.u - (f.tx + f.s * p.x - f.q * p.y), p.v - (f.ty + f.q * p.x + f.s * p.y)) < 1.25);
  const extent = (k, size) => (Math.max(...agree.map((p) => p[k])) - Math.min(...agree.map((p) => p[k])) + B) / size;
  return { ...f, share: agree.length / vs.length, span: agree.length ? Math.min(extent("x", w), extent("y", h)) : 0 };
}

/** Grey frame `a` sampled at (x, y) between its pixels; null outside it. */
function sample(a, w, h, x, y) {
  if (!(x >= 0 && y >= 0 && x < w - 1 && y < h - 1)) return null;
  const x0 = Math.floor(x), y0 = Math.floor(y), fx = x - x0, fy = y - y0, i = y0 * w + x0;
  return (a[i] * (1 - fx) + a[i + 1] * fx) * (1 - fy) + (a[i + w] * (1 - fx) + a[i + w + 1] * fx) * fy;
}

/**
 * The largest tile change between grey frames a and b with the camera `fit` (a to b) taken out: what moved
 * on its own. Tiles whose source falls outside a (the edge the camera brings in) are left out.
 */
function residualChange(a, b, w, h, fit) {
  let most = 0;
  for (let ty = 0; ty + TILE <= h; ty += TILE) {
    for (let tx = 0; tx + TILE <= w; tx += TILE) {
      let d = 0, out = false;
      for (let y = ty; y < ty + TILE && !out; y++) {
        for (let x = tx; x < tx + TILE; x++) {
          const X = x - w / 2, Y = y - h / 2;
          const p = sample(a, w, h, x - (fit.tx + fit.s * X - fit.q * Y), y - (fit.ty + fit.q * X + fit.s * Y));
          if (p === null) { out = true; break; }
          d += Math.abs(p - b[y * w + x]);
        }
      }
      if (!out) most = Math.max(most, d / (TILE * TILE));
    }
  }
  return most;
}

/** A grey frame at half size (for a camera too fast for the full-size search). */
function half(a, w, h) {
  const W = w >> 1, H = h >> 1, out = new Uint8Array(W * H);
  for (let y = 0; y < H; y++) for (let x = 0; x < W; x++) {
    const i = 2 * y * w + 2 * x;
    out[y * W + x] = (a[i] + a[i + 1] + a[i + w] + a[i + w + 1]) >> 2;
  }
  return { px: out, w: W, h: H };
}

/**
 * The camera's state from a fit at frame width w: 2 move, 1 drift, 0 still, -1 unknown; and its rates a
 * second. A move or a drift that only part of the frame agrees with is unknown: a lone element moving.
 */
function cameraState(fit, w) {
  if (!fit || fit.share < 0.5) return { state: -1, pan: 0, zoom: 0, rot: 0 };
  const pan = (Math.hypot(fit.tx, fit.ty) / w) * FPS, zoom = Math.abs(fit.s) * FPS, rot = Math.abs(fit.q) * FPS;
  const state = pan >= MOVE_PAN || zoom >= MOVE_ZOOM || rot >= MOVE_ROT ? 2
    : pan >= DRIFT_PAN || zoom >= DRIFT_ZOOM || rot >= DRIFT_ROT ? 1 : 0;
  return { state: state > 0 && fit.span < SPAN ? -1 : state, pan, zoom, rot };
}

/** Runs of consecutive indices where `pick(i)` holds: [{from, to}] (inclusive). */
function runsWhere(n, pick) {
  const out = [];
  for (let i = 0; i < n; i++) {
    if (!pick(i)) continue;
    const last = out[out.length - 1];
    if (last && last.to === i - 1) last.to = i;
    else out.push({ from: i, to: i });
  }
  return out;
}

const mean = (xs) => (xs.length ? xs.reduce((a, x) => a + x, 0) / xs.length : 0);
const median = (xs) => { const s = [...xs].sort((a, b) => a - b); return s.length ? (s.length % 2 ? s[(s.length - 1) / 2] : (s[s.length / 2 - 1] + s[s.length / 2]) / 2) : 0; };
const cv = (xs) => { const m = mean(xs); return m > 0 && xs.length > 1 ? Math.sqrt(mean(xs.map((x) => (x - m) ** 2))) / m : 0; };

/**
 * The print of grey frames (`frames`: one Uint8Array of w*h each, FPS apart). Pure: the measure printOf
 * runs on a decoded film, and the tests run on drawn frames.
 */
function printFrames(frames, w, h) {
  const n = frames.length;
  const steps = [];
  for (let i = 1; i < n; i++) {
    const a = frames[i - 1], b = frames[i];
    const tc = tileChange(a, b, w, h);
    // nothing changes past a frozen frame's flicker: still, with no fit (one finds a sub-pixel "drift" on
    // the flat surfaces around an edge)
    let cam = tc.most < HOLD_CHANGE ? STILL : cameraState(cameraFit(a, b, w, h), w);
    // too fast for the full-size search (a whip, a push through): the half-size one sees twice as far
    if (cam.state === -1 && tc.moving > 0.3 && w >= 32) {
      const A = half(a, w, h), Bh = half(b, w, h);
      const coarse = cameraState(cameraFit(A.px, Bh.px, A.w, A.h), A.w);
      if (coarse.state === 2) cam = coarse;
    }
    const back = frames[Math.max(0, i - 3)];
    steps.push({ t: i / FPS, change: tc.most, moving: tc.moving, whole: tc.whole, land: i >= 3 ? tileChange(back, b, w, h).most : tc.most, cam });
  }
  const m = steps.length;
  const seconds = n / FPS;
  // A move is MOVE_STEPS or more: a lone drift step inside one does not break it, and a shorter run is a drift.
  const state = steps.map((s) => s.cam.state);
  for (let i = 1; i < m - 1; i++) if (state[i] === 1 && state[i - 1] === 2 && state[i + 1] === 2) state[i] = 2;
  for (const run of runsWhere(m, (i) => state[i] === 2)) if (run.to - run.from + 1 < MOVE_STEPS) for (let i = run.from; i <= run.to; i++) state[i] = 1;
  steps.forEach((s, i) => { if (s.cam.state !== state[i]) s.cam = { ...s.cam, state: state[i] }; });
  const swapped = (from, to) => tileChange(frames[from], frames[to + 1], w, h).whole >= WHOLE;
  // The parts of transitions, as step spans: a camera move that ends on a new place, and a run of broad
  // change (BLEND_STEPS at most; inside a longer one, only its runs of whole-frame steps) that does.
  const parts = [];
  for (const run of runsWhere(m, (i) => state[i] === 2)) if (swapped(run.from, run.to)) parts.push({ ...run, move: run.to - run.from + 1 });
  const broad = (i) => state[i] !== 2 && (steps[i].whole >= BAND || steps[i].moving >= MOVING);
  for (const run of runsWhere(m, broad)) {
    const subs = run.to - run.from + 1 <= BLEND_STEPS ? [run] : runsWhere(m, (i) => i >= run.from && i <= run.to && steps[i].whole >= WHOLE);
    for (const r of subs) if (swapped(r.from, r.to)) parts.push({ ...r, move: 0 });
  }
  // One transition from parts at most one step apart: a move when the camera carries most of it, a cut in
  // one step (at its middle), else a blend; timed where the new picture is whole.
  parts.sort((a, b) => a.from - b.from);
  const spans = [];
  for (const p of parts) {
    const last = spans[spans.length - 1];
    // (a travelling shot, a camera move of over WHIP_STEPS, stands alone: a cut into one is a cut, then a move)
    const alone = (x) => x.move > WHIP_STEPS;
    if (last && p.from <= last.to + 2 && !alone(p) && !alone(last) && Math.max(last.to, p.to) - last.from + 1 <= BLEND_STEPS) { last.to = Math.max(last.to, p.to); last.move += p.move; } else spans.push({ ...p });
  }
  const transitions = spans.map((sp) => {
    const len = sp.to - sp.from + 1;
    if (len === 1 && !sp.move) return { t: r3(steps[sp.from].t - 0.5 / FPS), kind: "cut" };
    return { t: r3(steps[sp.to].t), kind: sp.move * 2 >= len ? "move" : "blend", from: r3(steps[sp.from].t - 1 / FPS) };
  });
  const taken = new Set();
  for (const sp of spans) for (let i = sp.from; i <= sp.to; i++) taken.add(i);
  // cuts inside a fixed window: the whole-frame measures above dilute them
  for (let i = 0; i < m; i++) {
    if (taken.has(i) || state[i] === 2 || steps[i].whole < REGION) continue;
    if ((i > 0 && steps[i - 1].whole >= REGION / 2) || (i < m - 1 && steps[i + 1].whole >= REGION / 2)) continue;
    const region = regionCut(frames[i], frames[i + 1], w, h);
    if (!region) continue;
    transitions.push({ t: r3(steps[i].t - 0.5 / FPS), kind: "cut", region });
    taken.add(i);
  }
  transitions.sort((a, b) => a.t - b.t);
  // landings: the transitions, a camera move's arrival where it then stands (through a drift of 0.5 s at
  // most), and sharp changes the camera does not explain (with a drifting camera taken out)
  const cand = transitions.map((x) => ({ t: x.t, kind: x.kind }));
  for (const run of runsWhere(m, (i) => state[i] === 2)) {
    if (taken.has(run.to)) continue;
    let j = run.to + 1;
    while (j < m && j - run.to <= 5 && state[j] === 1) j++;
    if (j < m && state[j] < 1) cand.push({ t: r3(steps[j - 1].t), kind: "arrive" });
  }
  const landOf = (i) => {
    const s = steps[i];
    if (state[i] !== 1 || s.land < LAND) return s.land;
    const back = frames[Math.max(0, i - 2)], b = frames[i + 1];
    const fit = cameraFit(back, b, w, h);
    return fit && fit.share >= 0.5 ? residualChange(back, b, w, h, fit) : s.land;
  };
  for (let i = 1; i < m - 1; i++) {
    const s = steps[i];
    if (taken.has(i) || state[i] === 2 || s.land < LAND) continue;
    if (!(s.land >= steps[i - 1].land && s.land >= steps[i + 1].land)) continue;
    const land = landOf(i);
    if (land >= LAND) cand.push({ t: r3(s.t), kind: "change", strength: Math.round(land) });
  }
  cand.sort((a, b) => a.t - b.t);
  const landings = [];
  for (const c of cand) {
    const last = landings[landings.length - 1];
    if (last && c.t - last.t < LAND_GAP) {
      // a transition outranks a change landing at the same moment
      if (c.kind !== "change" && last.kind === "change") landings[landings.length - 1] = c;
      continue;
    }
    landings.push(c);
  }
  // holds: nothing moves (a frozen frame's flicker at most)
  const holds = runsWhere(m, (i) => steps[i].change < HOLD_CHANGE)
    .map((r) => ({ from: r3(steps[r.from].t - 1 / FPS), to: r3(steps[r.to].t) }))
    .filter((r) => r.to - r.from >= HOLD_S - 1e-6);
  const sits = holds.filter((hd) => hd.to - hd.from >= SIT_S - 1e-6 && landings.some((l) => l.t <= hd.from + 1e-6 && hd.from - l.t <= SIT_LEAD + 1e-6))
    .map((hd) => ({ ...hd, after: landings.filter((l) => l.t <= hd.from + 1e-6).pop().kind }));
  const gaps = landings.slice(1).map((l, i) => l.t - landings[i].t);
  const cuts = transitions.filter((x) => x.kind !== "move");
  const shots = [0, ...cuts.map((x) => x.t), seconds].slice(1).map((t, i, arr) => t - (i ? arr[i - 1] : 0)).filter((x) => x > 0.05);
  const share = (k) => (m ? state.filter((x) => x === k).length / m : 0);
  const held = holds.reduce((a, x) => a + x.to - x.from, 0);
  return {
    v: V,
    seconds: r2(seconds),
    fps: FPS,
    size: [w, h],
    transitions,
    landings,
    holds,
    sits,
    stats: {
      landings: landings.length,
      perSecond: r2(seconds > 0 ? landings.length / seconds : 0),
      gapMedian: r2(median(gaps)),
      gapCV: r2(cv(gaps)),
      cuts: cuts.length,
      moves: transitions.filter((x) => x.kind === "move").length,
      shotMedian: r2(median(shots)),
      cameraMove: r2(share(2)),
      cameraDrift: r2(share(1)),
      cameraStill: r2(share(0)),
      holdShare: r2(seconds > 0 ? held / seconds : 0),
      sits: sits.length,
      sitSeconds: r2(sits.reduce((a, x) => a + x.to - x.from, 0)),
      moving: r2(mean(steps.map((s) => s.moving))),
    },
    // per step, for the strip: how much of the picture moves (0-100) and the camera's state
    moving: steps.map((s) => Math.round(s.moving * 100)),
    camera: state,
  };
}

/**
 * The motion print of a video file ({seconds} from ffprobe when not given), or null when it cannot be
 * read. About 2-4 s a minute of film.
 */
function printOf(file, { seconds = 0 } = {}) {
  const info = probe(file);
  const secs = seconds > 0 ? seconds : info.seconds;
  if (!(secs > 0)) return null;
  // (a phone clip coded landscape and turned 90 or 270 degrees: ffmpeg's frames are portrait)
  const { w, h } = rotationOf(file) % 180 ? sizeOf(info.height, info.width) : sizeOf(info.width, info.height);
  let px;
  try {
    px = ffmpegBytes(["-i", file, "-t", secs.toFixed(3), "-vf", `fps=${FPS},scale=${w}:${h}:flags=area,format=gray`, "-f", "rawvideo", "-"], { timeoutMs: 10 * 60 * 1000, maxBuffer: Math.max(64 * 1024 * 1024, Math.ceil(secs * FPS + 20) * w * h) });
  } catch { return null; }
  const size = w * h;
  const frames = [];
  for (let i = 0; (i + 1) * size <= px.length; i++) frames.push(px.subarray(i * size, (i + 1) * size));
  return frames.length >= 4 ? printFrames(frames, w, h) : null;
}

/** A print read from a file, or null when it is missing or not a print. */
function readPrint(file) {
  try {
    const p = JSON.parse(fs.readFileSync(file, "utf8"));
    return p && p.v === V && p.stats && Array.isArray(p.landings) ? p : null;
  } catch { return null; }
}

/** Writes a print atomically (a print is never half a file). */
function writePrint(file, print) {
  fs.mkdirSync(path.dirname(file), { recursive: true });
  const part = `${file}.part`;
  fs.writeFileSync(part, JSON.stringify(print));
  fs.renameSync(part, file);
  return file;
}

/** The one line a brief or a note quotes for a print. */
function summary(p) {
  if (!p?.stats) return "";
  const s = p.stats;
  const pct = (x) => `${Math.round(x * 100)}%`;
  return `${s.perSecond} landings a second (median gap ${s.gapMedian} s, spread ${s.gapCV}); ${s.cuts} cuts and ${s.moves} camera moves to a new place in ${p.seconds} s; the camera travels ${pct(s.cameraMove)} of the time and drifts ${pct(s.cameraDrift)}; nothing moves ${pct(s.holdShare)} of the time, with ${s.sits} build-then-sit hold(s) (${s.sitSeconds} s)`;
}

/** A print's camera shares and its cut rate: { still, drift, travel, cutsPerMin } (cutsPerMin null for a print with no length). */
const cameraOf = (p) => ({ still: p.stats.cameraStill, drift: p.stats.cameraDrift, travel: p.stats.cameraMove, cutsPerMin: p.seconds > 0 ? +(p.stats.cuts / (p.seconds / 60)).toFixed(1) : null });

/**
 * MOTION-OFF: where print `p`'s camera and cutting sit outside the matched gold's print
 * `gold`. Each of its still, drift and travel shares must sit within half the gold's (within 10 points where the gold's is
 * under 20%), its cuts a minute within half the gold's: one { key, ours, gold, note } for each that does not ([] without both).
 */
function offGold(p, gold) {
  if (!p?.stats || !gold?.stats) return [];
  const o = cameraOf(p), g = cameraOf(gold), out = [];
  for (const k of ["still", "drift", "travel", "cutsPerMin"]) {
    if (o[k] === null || g[k] === null) continue;
    const share = k !== "cutsPerMin", off = share && g[k] < 0.2 ? Math.abs(o[k] - g[k]) > 0.1 : Math.abs(o[k] - g[k]) > 0.5 * g[k];
    if (off) out.push({ key: k, ours: o[k], gold: g[k], note: share ? `${k} share ${Math.round(o[k] * 100)}% of the film, the gold's ${Math.round(g[k] * 100)}%` : `${o[k]} cuts a minute, the gold's ${g[k]}` });
  }
  return out;
}

// --- the strip: a print drawn as an image --------------------------------------------------------------

const CRC = (() => {
  const t = new Uint32Array(256);
  for (let n = 0; n < 256; n++) { let c = n; for (let k = 0; k < 8; k++) c = c & 1 ? 0xedb88320 ^ (c >>> 1) : c >>> 1; t[n] = c >>> 0; }
  return t;
})();
function crc32(buf) {
  let c = 0xffffffff;
  for (let i = 0; i < buf.length; i++) c = CRC[(c ^ buf[i]) & 0xff] ^ (c >>> 8);
  return (c ^ 0xffffffff) >>> 0;
}
/** An RGB image (w x h, 3 bytes a pixel) as PNG bytes. */
function pngOf(rgb, w, h) {
  const raw = Buffer.alloc((w * 3 + 1) * h);
  for (let y = 0; y < h; y++) rgb.copy ? rgb.copy(raw, y * (w * 3 + 1) + 1, y * w * 3, (y + 1) * w * 3) : raw.set(rgb.subarray(y * w * 3, (y + 1) * w * 3), y * (w * 3 + 1) + 1);
  const chunk = (type, data) => {
    const len = Buffer.alloc(4); len.writeUInt32BE(data.length);
    const td = Buffer.concat([Buffer.from(type, "ascii"), data]);
    const crc = Buffer.alloc(4); crc.writeUInt32BE(crc32(td));
    return Buffer.concat([len, td, crc]);
  };
  const ihdr = Buffer.alloc(13);
  ihdr.writeUInt32BE(w, 0); ihdr.writeUInt32BE(h, 4); ihdr[8] = 8; ihdr[9] = 2; ihdr[10] = 0; ihdr[11] = 0; ihdr[12] = 0;
  return Buffer.concat([Buffer.from([137, 80, 78, 71, 13, 10, 26, 10]), chunk("IHDR", ihdr), chunk("IDAT", zlib.deflateSync(raw)), chunk("IEND", Buffer.alloc(0))]);
}

const COLORS = { ground: [17, 17, 17], grid: [48, 48, 48], grid5: [90, 90, 90], moving: [200, 200, 200], cut: [255, 255, 255], blend: [80, 200, 255], move: [255, 176, 32], drift: [120, 84, 20], hold: [150, 40, 40], sit: [255, 60, 60], land: [255, 255, 255], beat: [70, 120, 70] };


/**
 * Draws print `p` as a PNG at `out`: `width` px wide (1080), `height` (120) tall; `beats` (film seconds,
 * optional) as green ticks under the camera band. Returns `out`.
 */
function strip(p, out, { width = 1080, height = 120, beats = [] } = {}) {
  const W = width, H = height, img = Buffer.alloc(W * H * 3);
  const set = (x, y, c) => { if (x < 0 || y < 0 || x >= W || y >= H) return; const i = (y * W + x) * 3; img[i] = c[0]; img[i + 1] = c[1]; img[i + 2] = c[2]; };
  const fill = (x0, x1, y0, y1, c) => { for (let y = Math.max(0, y0); y < Math.min(H, y1); y++) for (let x = Math.max(0, Math.floor(x0)); x < Math.min(W, Math.ceil(x1)); x++) set(x, y, c); };
  const secs = Math.max(0.1, p.seconds), X = (t) => (t / secs) * W;
  fill(0, W, 0, H, COLORS.ground);
  const top = 10, camY = H - 14, beatY = H - 4;
  for (let s = 1; s < secs; s++) fill(X(s), X(s) + 1, top, camY, s % 5 ? COLORS.grid : COLORS.grid5);
  // how much moves, a bar per step
  (p.moving || []).forEach((v, i) => { const x0 = X(i / p.fps), x1 = X((i + 1) / p.fps), hgt = Math.round(((camY - top - 4) * v) / 100); fill(x0, Math.max(x0 + 1, x1), camY - hgt, camY, COLORS.moving); });
  (p.camera || []).forEach((c, i) => { if (c >= 1) fill(X(i / p.fps), Math.max(X(i / p.fps) + 1, X((i + 1) / p.fps)), camY + 2, beatY - 1, c === 2 ? COLORS.move : COLORS.drift); });
  for (const hd of p.holds || []) fill(X(hd.from), X(hd.to), 0, 6, COLORS.hold);
  for (const sd of p.sits || []) fill(X(sd.from), X(sd.to), 0, 6, COLORS.sit);
  for (const l of p.landings || []) fill(X(l.t) - 1, X(l.t) + 1, 7, 16, COLORS.land);
  for (const x of p.transitions || []) fill(X(x.t) - 1, X(x.t) + 1, top, camY, COLORS[x.kind] || COLORS.cut);
  for (const b of beats) if (b >= 0 && b <= secs) fill(X(b), X(b) + 1, beatY, H, COLORS.beat);
  fs.mkdirSync(path.dirname(out), { recursive: true });
  fs.writeFileSync(out, pngOf(img, W, H));
  return out;
}

// breakdown.js's named eases as the cubic-beziers GSAP, CSS and the engine's MOTION curves (engine/src/look.ts) write them
// (easings.net; "spring" and "out-back" the one that overshoots by about 10%).
const BEZIER = {
  linear: [0, 0, 1, 1],
  "in-quad": [0.11, 0, 0.5, 0], "out-quad": [0.5, 1, 0.89, 1], "in-out-quad": [0.45, 0, 0.55, 1],
  "in-cubic": [0.32, 0, 0.67, 0], "out-cubic": [0.33, 1, 0.68, 1], "in-out-cubic": [0.65, 0, 0.35, 1],
  "in-quart": [0.5, 0, 0.75, 0], "out-quart": [0.25, 1, 0.5, 1], "in-out-quart": [0.76, 0, 0.24, 1],
  "in-quint": [0.64, 0, 0.78, 0], "out-quint": [0.22, 1, 0.36, 1], "in-out-quint": [0.83, 0, 0.17, 1],
  "in-expo": [0.7, 0, 0.84, 0], "out-expo": [0.16, 1, 0.3, 1], "in-out-sine": [0.37, 0, 0.63, 1],
  "out-back": [0.34, 1.56, 0.64, 1], spring: [0.34, 1.56, 0.64, 1],
};

/** cubic-bezier(x1, y1, x2, y2) as a curve of t in 0..1 (x solved by 40 halvings: exact to 1e-12). */
function bezierFn([x1, y1, x2, y2]) {
  const at = (a, b, s) => 3 * a * (1 - s) ** 2 * s + 3 * b * (1 - s) * s * s + s ** 3;
  return (t) => {
    const x = Math.min(1, Math.max(0, t));
    let lo = 0, hi = 1;
    for (let i = 0; i < 40; i++) { const s = (lo + hi) / 2; if (at(x1, x2, s) < x) lo = s; else hi = s; }
    return at(y1, y2, (lo + hi) / 2);
  };
}

/** The named ease (breakdown.js EASES) a cubic-bezier is nearest to: its RMS gap over 21 points. */
function nearestEase(bezier) {
  const f = bezierFn(bezier), { EASES } = require("./breakdown");
  let best = ["", Infinity];
  for (const [name, g] of Object.entries(EASES)) {
    let e = 0;
    for (let i = 0; i <= 20; i++) e += (f(i / 20) - g(i / 20)) ** 2;
    if (e < best[1]) best = [name, e];
  }
  return best[0];
}

// A brand's language is read from at least this many designed moves (filmMeasure EASE_MIN: under it no curve is a pattern),
// a curve of a role from this many of that role's own.
const BRAND_MOVES = 8, BRAND_ROLE_MIN = 3;
// The house's element move (engine DUR.move): a brand's pace is its median element move over it, kept within 0.6-1.5.
const HOUSE_MOVE_S = 0.35;
const FILM_S = 30;

/**
 * The role a measured move plays: a camera move is `move`, an overshoot (or a spring) `pop`, and an element's by the ease it
 * fits: it decelerates into its rest (out-*: an arrival, `enter`), accelerates out of it (in-*: `exit`), or does both
 * (in-out-*: a move between rests, `move`). A linear move and a filmed person's own movement play none ("").
 */
function roleOf(x) {
  if (!x || x.part === "subject" || !x.ease || x.ease === "linear") return "";
  if (x.part === "frame") return "move";
  if (x.ease === "spring" || x.ease === "out-back" || x.overshoot >= 3) return "pop";
  return /^out-/.test(x.ease) ? "enter" : /^in-out-/.test(x.ease) ? "move" : /^in-/.test(x.ease) ? "exit" : "";
}

/**
 * A brand's motion language measured from its own published films (`files`, local videos, each read to its first
 * FILM_S seconds with breakdown.measure and printOf like any reference). { language, moves }, or { why } when the
 * films have under BRAND_MOVES designed moves between them:
 *   language: {
 *     films, seconds, moves,
 *     curves: { enter, exit, move, pop }: { ease (the most used named ease of the role's moves), bezier, n } (each role with
 *             BRAND_ROLE_MIN moves or more),
 *     pace (the median element move over the house's 0.35 s, 0.6-1.5), durations: { enter, exit, move } (median s),
 *     stagger (median gap, s, between the starts of an element's moves), entrances: { fade, slide, scale } (shares of the
 *     element moves that are an opacity-only reveal, a travel and a scale), cuts (a minute), cameraMove, cameraDrift (shares of
 *     the film), holdShare, shot (median shot, s),
 *   }
 *   moves: every designed move [{ part, kind, ease, dir, overshoot, frames, total, role }] (filmMeasure.mixOf reads them as a
 *     target's mix).
 * Type entry and a logo's move are not part of the language.
 * `measure` and `print` replace breakdown.measure and printOf (a test's).
 */
function brandFilms(files, { seconds = FILM_S, measure = null, print = printOf } = {}) {
  const breakdown = require("./breakdown");
  const moves = [], gaps = [], cuts = [], cam = { move: [], drift: [], hold: [], shot: [] };
  let films = 0, secs = 0;
  for (const file of files) {
    let bd = null;
    try { bd = (measure || breakdown.measure)(file, { to: seconds }); } catch { bd = null; }
    if (!bd?.moments?.length) continue;
    films++;
    secs += bd.seconds;
    for (const m of bd.moments) {
      for (const x of m.motion || []) {
        if (x.part !== "subject") moves.push({ part: x.part, kind: x.kind, ease: x.ease, dir: x.dir, overshoot: x.overshoot, stops: x.stops, frames: x.frames, total: x.total, s: x.frames / (bd.fps || 30), role: roleOf(x) });
      }
      if (m.stagger) gaps.push(...m.stagger.filter((g) => g > 0));
    }
    cuts.push(bd.moments.filter((m) => m.kind === "cut").length);
    let p = null;
    try { p = print(file, { seconds: Math.min(seconds, bd.seconds) }); } catch { p = null; }
    if (p?.stats) { cam.move.push(p.stats.cameraMove); cam.drift.push(p.stats.cameraDrift); cam.hold.push(p.stats.holdShare); cam.shot.push(p.stats.shotMedian); }
  }
  const designed = moves.filter((x) => x.role);
  if (designed.length < BRAND_MOVES) return { why: designed.length ? `its films have ${designed.length} designed move${designed.length === 1 ? "" : "s"}, under ${BRAND_MOVES}` : "no designed move was measured in its films" };
  const curves = {};
  for (const role of ["enter", "exit", "move", "pop"]) {
    const of = designed.filter((x) => x.role === role);
    if (of.length < BRAND_ROLE_MIN) continue;
    const count = {};
    for (const x of of) count[x.ease] = (count[x.ease] || 0) + 1;
    const [ease, n] = Object.entries(count).sort((a, b) => b[1] - a[1])[0];
    curves[role] = { ease, bezier: BEZIER[ease], n };
  }
  const element = designed.filter((x) => x.part === "element"), whole = moves.filter((x) => x.part === "element");
  const durations = {};
  for (const role of ["enter", "exit", "move"]) if (element.some((x) => x.role === role)) durations[role] = r2(median(element.filter((x) => x.role === role).map((x) => x.s)));
  const share = (kind) => (whole.length ? r2(whole.filter((x) => x.kind === kind).length / whole.length) : 0);
  const pace = element.length ? Math.min(1.5, Math.max(0.6, r2(median(element.map((x) => x.s)) / HOUSE_MOVE_S))) : 1;
  return {
    language: {
      films, seconds: r2(secs), moves: designed.length, curves, pace, durations, stagger: gaps.length ? r3(median(gaps)) : 0,
      entrances: { fade: share("reveal"), slide: share("travel"), scale: share("scale") },
      cuts: secs > 0 ? r2((cuts.reduce((a, n) => a + n, 0) / secs) * 60) : 0,
      cameraMove: r2(mean(cam.move)), cameraDrift: r2(mean(cam.drift)), holdShare: r2(mean(cam.hold)), shot: r2(mean(cam.shot)),
    },
    moves: designed.map(({ s, ...x }) => x),
  };
}

module.exports = { BEZIER, bezierFn, nearestEase, roleOf, brandFilms, tileChange, printOf, printFrames, readPrint, writePrint, summary, offGold, strip };
