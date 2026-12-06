/**
 * The stand-in detector: a blank box where a picture or a glyph should be. A region that is neutral grey,
 * smooth and cut by hard rectangular edges, held for HOLD_S or more, is a placeholder the film drew instead of its real
 * material (the hook's drum slot that read as a missing glyph, a grey square in a picture's place). Read from the film's
 * pixels at 10 fps, no model: a film exit criterion (exitNotes).
 *   standInsOf(film)            -> [{ from, to, box: [x, y, w, h] (shares of the frame), share }]
 *   standInNotes(hits, { max })  -> the ledger notes ("1-2 s: ..."), the biggest first
 * A box held in one place for HOLD_S, or a small slot seen twice within a second a sideways move apart (a drum that travels along its line).
 */
const { ffmpegBytes, probe } = require("./util/media");

const FPS = 10;
const WIDTH = 360; // a third of a 1080-wide reel (a small slot keeps its edges thin beside its inside)
const HOLD_S = 0.3;
const CHUNK_S = 15;
// A pixel is "calm" when it is neutral (its channels within NEUTRAL of one another), not black (MIN_LIGHT) and smooth (its
// step to the next pixel under STEP levels at WIDTH).
const NEUTRAL = 26, MIN_LIGHT = 45, STEP = 22;
// A region: at least MIN_SHARE and at most MAX_SHARE of the frame, filling FILL of its bounding box, sides of MIN_PX or more,
// its inside no more active than MAX_ACT (the mean step between neighbours: a shaded plate, never content), and a hard edge on
// all four sides, all inside the frame: the light RING pixels out differs from its own by SIDE levels on each.
const MIN_SHARE = 0.0025, MAX_SHARE = 0.25, FILL = 0.8, MIN_PX = 8, MAX_ACT = 14, SIDE = 60, RING = 4;
// Two kinds: a glyph's slot (up to SLOT of the frame, as wide as tall within 1:1.5 to 1.5:1) and a picture's (bigger, and entirely
// blank: its mean step under FLAT, filling 95% of its box). A bar or a panel with something in it is neither.
const SLOT = 0.02, FLAT = 4, BLANK_FILL = 0.95;
// A grey, not a page's white or a panel's black: its light between these.
const GREY = [80, 215];
// The same region in two frames: boxes overlapping this much.
const SAME = 0.6;
// A stand-in stands: its box moves or grows no more than this many pixels (at WIDTH) over the hold, where a card on a camera drifts.
const STILL = 3;
// A drum that rolls shows its box on most frames, not all: a box missing from this many frames running ends its run.
const MISS = 5;
// ...and a drum that travels: the same slot seen twice within TRAVEL_S seconds, its size and line within TRAVEL_PX.
const TRAVEL_S = 1, TRAVEL_PX = 3;

/** The calm regions of one frame (`px`: rgb24, w x h): [{ x, y, w, h, area }] that are boxes with a hard edge. */
function boxesIn(px, w, h) {
  const n = w * h, lum = new Float32Array(n), calm = new Uint8Array(n);
  for (let i = 0; i < n; i++) lum[i] = 0.2126 * px[i * 3] + 0.7152 * px[i * 3 + 1] + 0.0722 * px[i * 3 + 2];
  for (let y = 0; y < h; y++) {
    for (let x = 0; x < w; x++) {
      const i = y * w + x, r = px[i * 3], g = px[i * 3 + 1], b = px[i * 3 + 2];
      const spread = Math.max(r, g, b) - Math.min(r, g, b);
      const step = Math.max(x + 1 < w ? Math.abs(lum[i] - lum[i + 1]) : 0, y + 1 < h ? Math.abs(lum[i] - lum[i + w]) : 0);
      calm[i] = spread <= NEUTRAL && lum[i] >= MIN_LIGHT && step <= STEP ? 1 : 0;
    }
  }
  const seen = new Uint8Array(n), out = [], stack = [];
  for (let s = 0; s < n; s++) {
    if (!calm[s] || seen[s]) continue;
    let x0 = w, y0 = h, x1 = 0, y1 = 0, area = 0;
    seen[s] = 1; stack.push(s);
    while (stack.length) {
      const i = stack.pop(), x = i % w, y = (i - x) / w;
      area++;
      if (x < x0) x0 = x; if (x > x1) x1 = x; if (y < y0) y0 = y; if (y > y1) y1 = y;
      for (const j of [x > 0 ? i - 1 : -1, x + 1 < w ? i + 1 : -1, y > 0 ? i - w : -1, y + 1 < h ? i + w : -1]) if (j >= 0 && calm[j] && !seen[j]) { seen[j] = 1; stack.push(j); }
    }
    const bw = x1 - x0 + 1, bh = y1 - y0 + 1, share = (bw * bh) / n;
    if (bw < MIN_PX || bh < MIN_PX || share < MIN_SHARE || share > MAX_SHARE || area < FILL * bw * bh) continue;
    // (its inside: no more active than a shaded plate; its edge: hard against the light RING pixels out on every side)
    let sum = 0, act = 0, cnt = 0;
    for (let y = y0; y <= y1; y++) for (let x = x0; x <= x1; x++) {
      const i = y * w + x;
      sum += lum[i]; cnt++;
      act += Math.max(x < x1 ? Math.abs(lum[i] - lum[i + 1]) : 0, y < y1 ? Math.abs(lum[i] - lum[i + w]) : 0);
    }
    if (act / cnt > MAX_ACT || x0 < RING || y0 < RING || x1 > w - 1 - RING || y1 > h - 1 - RING) continue;
    const mean = sum / cnt;
    if (mean < GREY[0] || mean > GREY[1]) continue;
    const side = (at) => { let t = 0; for (const i of at) t += lum[i]; return Math.abs(t / at.length - mean); };
    const across = Array.from({ length: bw }, (_, k) => x0 + k), down = Array.from({ length: bh }, (_, k) => y0 + k);
    if (Math.min(side(across.map((x) => (y0 - RING) * w + x)), side(across.map((x) => (y1 + RING) * w + x)), side(down.map((y) => y * w + x0 - RING)), side(down.map((y) => y * w + x1 + RING))) < SIDE) continue;
    const slot = share <= SLOT && bw / bh >= 0.3 && bw / bh <= 1.5, blank = share > SLOT && act / cnt <= FLAT && area >= BLANK_FILL * bw * bh;
    if (!slot && !blank) continue;
    out.push({ x: x0, y: y0, w: bw, h: bh, area });
  }
  return out;
}

const overlap = (a, b) => {
  const w = Math.min(a.x + a.w, b.x + b.w) - Math.max(a.x, b.x), h = Math.min(a.y + a.h, b.y + b.h) - Math.max(a.y, b.y);
  return w > 0 && h > 0 ? (w * h) / Math.min(a.w * a.h, b.w * b.h) : 0;
};

/**
 * The stand-in boxes of `film`: a box held in the same place (STILL) for HOLD_S or more, as spans { from, to, box, share } (a box's
 * place as shares of the frame; two spans of one place within a second are one).
 */
function standInsOf(film) {
  const { width, height, seconds } = probe(film);
  if (!width || !height) return [];
  const w = WIDTH, h = Math.max(2, Math.round((WIDTH * height) / width / 2) * 2), size = w * h * 3, need = Math.ceil(HOLD_S * FPS), open = [], hits = [], slots = [];
  // (seen in `need` samples, not just spanning them: a box that came and went is no placeholder held)
  const close = (r) => { if (r.n >= need) hits.push({ from: r.first / FPS, to: (r.last + 1) / FPS, box: [r.box.x / w, r.box.y / h, r.box.w / w, r.box.h / h].map((v) => Math.round(v * 1000) / 1000), share: Math.round(((r.box.w * r.box.h) / (w * h)) * 10000) / 10000 }); };
  // (read CHUNK_S at a time: a film's frames at this size do not fit one buffer)
  for (let s = 0, f = 0; s < seconds; s += CHUNK_S) {
    const raw = ffmpegBytes(["-ss", String(s), "-t", String(CHUNK_S), "-i", film, "-an", "-vf", `fps=${FPS},scale=${w}:${h}:flags=area`, "-pix_fmt", "rgb24", "-f", "rawvideo", "-"], { timeoutMs: 240000 });
    for (let k = 0; k < Math.floor(raw.length / size); k++, f++) {
      const here = boxesIn(raw.subarray(k * size, (k + 1) * size), w, h);
      for (const x of here) if ((x.w * x.h) / (w * h) <= SLOT) slots.push({ f, ...x });
      for (let j = open.length - 1; j >= 0; j--) {
        const r = open[j], m = here.findIndex((x) => overlap(r.box, x) >= SAME);
        if (m < 0) { if (f - r.last > MISS) { close(r); open.splice(j, 1); } continue; }
        const x = here.splice(m, 1)[0];
        // (the same place: it jitters a pixel or two; one that has moved on is a new run)
        if (Math.max(Math.abs(x.x - r.start.x), Math.abs(x.y - r.start.y), Math.abs(x.w - r.start.w), Math.abs(x.h - r.start.h)) <= STILL) { r.last = f; r.n++; } else { close(r); open[j] = { start: x, first: f, last: f, n: 1, box: x }; continue; }
        r.box = x;
      }
      for (const x of here) open.push({ box: x, start: x, first: f, last: f, n: 1 });
    }
  }
  open.forEach(close);
  // A drum that travels (a slot sliding along a line of type as its letters arrive) is never held in one place: the same slot (its size
  // and its line within TRAVEL_PX) seen twice within TRAVEL_S, a sideways move apart, is a stand-in too.
  for (let i = 0; i < slots.length; i++) for (let j = i + 1; j < slots.length && slots[j].f - slots[i].f <= TRAVEL_S * FPS; j++) {
    const a = slots[i], b = slots[j];
    if (Math.max(Math.abs(a.y - b.y), Math.abs(a.w - b.w), Math.abs(a.h - b.h)) <= TRAVEL_PX && Math.abs(a.x - b.x) > STILL) { hits.push({ from: a.f / FPS, to: (b.f + 1) / FPS, box: [a.x / w, a.y / h, a.w / w, a.h / h].map((v) => Math.round(v * 1000) / 1000), share: Math.round(((a.w * a.h) / (w * h)) * 10000) / 10000 }); break; }
  }
  // (one box drawn again a beat later, a second or less apart, is one hit)
  const merged = [];
  for (const x of hits.sort((a, b) => a.from - b.from)) {
    const last = merged[merged.length - 1];
    if (last && x.from - last.to <= 1 && overlap({ x: last.box[0], y: last.box[1], w: last.box[2], h: last.box[3] }, { x: x.box[0], y: x.box[1], w: x.box[2], h: x.box[3] }) >= SAME) { last.to = Math.max(last.to, x.to); last.share = Math.max(last.share, x.share); } else merged.push({ ...x });
  }
  return merged;
}

const at = (x) => `${Math.round(x * 10) / 10}`;

/** The ledger notes of `hits`: "1-2 s: a blank grey box ..." (at most `max`, the biggest first), kind finish. */
function standInNotes(hits, { max = 4 } = {}) {
  const ordered = [...hits].sort((a, b) => b.share - a.share);
  const notes = ordered.slice(0, max).sort((a, b) => a.from - b.from).map((x) => `${at(x.from)}-${at(x.to)} s: a blank grey box (${Math.round(x.share * 1000) / 10}% of the frame, at ${x.box.slice(0, 2).map((v) => `${Math.round(v * 100)}%`).join(", ")} across and down) holds ${at(x.to - x.from)} s: it reads as a missing glyph or a picture that never arrived; put the real material, the real glyph or nothing there`);
  // (a fifth box is still a box: the list says how many it left out)
  if (ordered.length > max) notes.push(`${ordered.length - max} more blank box${ordered.length - max === 1 ? "" : "es"} detected and not listed: fix the ones above, then look again`);
  return notes;
}

module.exports = { standInsOf, standInNotes };
