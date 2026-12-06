/**
 * Where the eye goes: on every sampled frame, from the pixels, each tile's local
 * contrast (its luma's spread) weighted by its motion energy (its change from the frame a tenth of a second before), the pinned
 * chrome (lib/pinned.js) left out so a fixed label never wins. The focal box is the heaviest connected run of tiles carrying
 * REGION of the strongest tile's weight or more; its centre the weighted centroid of those tiles.
 *   focalOf(film, { chrome }) -> [{ t, box: [x0, y0, x1, y1], centre: [x, y], strength }] in the film's px, SAMPLE_FPS a second
 *                               (a frame with nothing on it past FLAT, or no region carrying DOMINANT of its weight, is left out);
 *                               [] when the film cannot be read
 *   safeNotes(focal, { safe, size }) -> the ledger notes: runs of a second or more whose focal box lies mostly outside the safe area
 * A person on camera (lib/util/person.js) puts the focal box on their head, people looking at faces first.
 * The kit's own hero box, where the render's sidecar logs one, is the better answer for its seconds; this is the eye on every
 * frame, the hand-written scenes' too.
 */
const { ffmpegBytes, probe } = require("./util/media");
const { frameOf } = require("./frame");

const READ_FPS = 10, SAMPLE_FPS = 2, TILE = 6;
// (the audit's scale: a tenth of the frame's long side over 192 px)
const LONG = 192;
// A tile under this luma spread holds nothing to look at; a frame whose strongest tile is under it has no focal point.
const FLAT = 5;
// Motion counts at most as much again as contrast: a tile changing by MOTION levels in 0.1 s weighs double (a cut or a fast marker
// never outweighs a big, contrasted subject)
const MOTION = 10;
// A run under this long is a pass through the edge, not where the shot sits.
const OUTSIDE_S = 1;
// A tile joins the focal regions at this share of the strongest tile's weight.
const REGION = 0.35;
// A frame's strongest region must carry this share of all its regions' weight to be its focus: a frame of several competing regions
// (a laptop's keyboard under the card on its screen) has no one place the eye goes, and is no verdict.
const DOMINANT = 0.6;
// The share of the focal box (or of the safe area, for a box larger than it) that must lie in the safe area. Calibrated on the
// gold: gold-collage-per-word-ideas sets its speaker on the safe area's foot, a third of the head over it.
const INSIDE = 0.25;
// A person counts when their mask covers this share of the frame; their head is the top HEAD of their height.
const PERSON = 0.02, HEAD = 0.25;

/** The focal box of one frame `g` (w x h tiles of TILE px), `prev` the frame 0.1 s before: { box, centre, strength } in px of this scale, or null. */
function focusOf(g, prev, w, h, chrome = null) {
  const tx = Math.floor(w / TILE), ty = Math.floor(h / TILE), s = new Float32Array(tx * ty);
  let top = -1;
  for (let j = 0; j < ty; j++) for (let i = 0; i < tx; i++) {
    const k = j * tx + i;
    if (chrome?.[k]) continue;
    let sum = 0, sq = 0, mv = 0;
    for (let y = j * TILE; y < (j + 1) * TILE; y++) for (let x = i * TILE; x < (i + 1) * TILE; x++) { const v = g[y * w + x]; sum += v; sq += v * v; if (prev) mv += Math.abs(v - prev[y * w + x]); }
    const n = TILE * TILE, sd = Math.sqrt(Math.max(0, sq / n - (sum / n) ** 2));
    s[k] = sd < FLAT ? 0 : sd * (1 + Math.min(1, mv / n / MOTION));
    if (top < 0 || s[k] > s[top]) top = k;
  }
  if (top < 0 || !(s[top] > 0)) return null;
  // (the runs of tiles carrying REGION of the strongest one's weight or more, 8-connected: the heaviest run wins, so a face
  // beats a small marker that flickers at the edge)
  const floor = REGION * s[top], seen = new Uint8Array(tx * ty);
  let best = null, all = 0;
  for (let start = 0; start < s.length; start++) {
    if (seen[start] || s[start] < floor || !(s[start] > 0)) continue;
    const stack = [start], r = { x0: tx, y0: ty, x1: -1, y1: -1, w: 0, cx: 0, cy: 0 };
    seen[start] = 1;
    while (stack.length) {
      const k = stack.pop(), i = k % tx, j = (k / tx) | 0;
      r.x0 = Math.min(r.x0, i); r.y0 = Math.min(r.y0, j); r.x1 = Math.max(r.x1, i); r.y1 = Math.max(r.y1, j);
      r.w += s[k]; r.cx += s[k] * (i + 0.5); r.cy += s[k] * (j + 0.5);
      for (let dj = -1; dj <= 1; dj++) for (let di = -1; di <= 1; di++) {
        const p = i + di, q = j + dj, n = q * tx + p;
        if (p >= 0 && q >= 0 && p < tx && q < ty && !seen[n] && s[n] >= floor && s[n] > 0) { seen[n] = 1; stack.push(n); }
      }
    }
    all += r.w;
    if (!best || r.w > best.w) best = r;
  }
  const { x0, y0, x1, y1, w: cw, cx, cy } = best;
  return { box: [x0 * TILE, y0 * TILE, (x1 + 1) * TILE, (y1 + 1) * TILE], centre: [(cx / cw) * TILE, (cy / cw) * TILE], strength: Math.round(s[top] * 10) / 10, share: Math.round((cw / all) * 100) / 100 };
}

/**
 * The head of the largest person in a person mask (lib/util/person.js: `d`, `S` cells a side): the top HEAD of the person's height,
 * as [x0, y0, x1, y1] in shares of the frame, or null when no person covers PERSON of the frame. People look at faces first.
 */
function headOf(d, S) {
  let on = 0;
  for (let k = 0; k < S * S; k++) if (d[k]) on++;
  if (on < PERSON * S * S) return null;
  // (the largest connected blob is the person: a second person or a stray speck never stretches the head's box)
  const seen = new Uint8Array(S * S);
  let blob = [];
  for (let s = 0; s < S * S; s++) {
    if (!d[s] || seen[s]) continue;
    const cells = [], stack = [s];
    seen[s] = 1;
    while (stack.length) {
      const k = stack.pop(), x = k % S, y = (k / S) | 0;
      cells.push(k);
      for (const [p, q] of [[x + 1, y], [x - 1, y], [x, y + 1], [x, y - 1]]) { const n = q * S + p; if (p >= 0 && q >= 0 && p < S && q < S && d[n] && !seen[n]) { seen[n] = 1; stack.push(n); } }
    }
    if (cells.length > blob.length) blob = cells;
  }
  const rows = blob.map((k) => (k / S) | 0), y0 = Math.min(...rows), y1 = Math.max(...rows);
  const yh = y0 + Math.max(1, Math.round((y1 - y0 + 1) * HEAD));
  let x0 = S, x1 = -1;
  for (const k of blob) if (((k / S) | 0) < yh) { x0 = Math.min(x0, k % S); x1 = Math.max(x1, k % S); }
  return [x0 / S, y0 / S, (x1 + 1) / S, yh / S];
}

/** The focal boxes of `film`, SAMPLE_FPS a second (see the header); `chrome` a pinned mask at the audit's tiles ({ mask, tx }) or null. */
function focalOf(film, { chrome = null } = {}) {
  const { width, height } = probe(film);
  if (!width || !height) return [];
  const k = LONG / Math.max(width, height), w = Math.round((width * k) / 2) * 2, h = Math.round((height * k) / 2) * 2;
  let px;
  try { px = ffmpegBytes(["-i", film, "-an", "-vf", `fps=${READ_FPS},scale=${w}:${h}:flags=area,format=gray`, "-f", "rawvideo", "-"], { timeoutMs: 10 * 60 * 1000, maxBuffer: 512 * 1024 * 1024 }); } catch { return []; }
  const size = w * h, n = Math.floor(px.length / size), every = READ_FPS / SAMPLE_FPS, back = 1 / k;
  // (a pinned mask read at another tile grid is not this one's: it is used only when its grid is this read's)
  const mask = chrome?.mask && chrome.tx === Math.floor(w / TILE) ? chrome.mask : null;
  // (a person on camera: their head is the focal box, the face being what the eye goes to)
  const person = require("./util/person"), fps = require("./breakdown").fpsOf(film), step = Math.max(1, Math.round(fps / SAMPLE_FPS));
  const people = person.available() ? person.masks(film, { every: step }) : null;
  const out = [];
  for (let i = 0; i < n; i += every) {
    const d = people?.data?.length ? people.data[Math.min(people.data.length - 1, Math.round((i / READ_FPS) * fps / step))] : null, head = d && headOf(d, people.size);
    const f = focusOf(px.subarray(i * size, (i + 1) * size), i ? px.subarray((i - 1) * size, i * size) : null, w, h, mask);
    const t = Math.round((i / READ_FPS) * 100) / 100, salient = f && { box: f.box.map((v) => Math.round(v * back)), centre: f.centre.map((v) => Math.round(v * back)) };
    if (head) out.push({ t, box: head.map((v, q) => Math.round(v * (q % 2 ? height : width))), centre: [Math.round(((head[0] + head[2]) / 2) * width), Math.round(((head[1] + head[3]) / 2) * height)], person: true, ...(salient ? { also: salient.box } : {}) });
    else if (f && f.share >= DOMINANT) out.push({ t, ...salient, strength: f.strength, share: f.share });
  }
  return out;
}

/**
 * The runs of OUTSIDE_S or more whose focal boxes (the person's head and the strongest region) lie mostly outside the safe area (`safe` { left, right, top, bottom } in the frame's px,
 * `size` [w, h] the frame the safe area is for; the film's own px are scaled to it): one note a run.
 */
function safeNotes(focal, { safe = frameOf().safe, size = [frameOf().w, frameOf().h], film = size } = {}) {
  const sx = size[0] / film[0], sy = size[1] / film[1], runs = [];
  for (const f of focal) {
    const [x, y] = [f.centre[0] * sx, f.centre[1] * sy];
    // (outside: under INSIDE of each focal box lies in the safe area, the person's head and the frame's strongest region alike: a
    // small speaker under a big poster is not the frame's focus)
    const outside = (box) => {
      const [b0, b1, b2, b3] = [box[0] * sx, box[1] * sy, box[2] * sx, box[3] * sy];
      const over = Math.max(0, Math.min(b2, safe.right) - Math.max(b0, safe.left)) * Math.max(0, Math.min(b3, safe.bottom) - Math.max(b1, safe.top));
      return over < INSIDE * Math.max(1, Math.min((b2 - b0) * (b3 - b1), (safe.right - safe.left) * (safe.bottom - safe.top)));
    };
    const out = outside(f.box) && (!f.also || outside(f.also));
    const last = runs[runs.length - 1];
    if (out && last && f.t - last.to <= 1 / SAMPLE_FPS + 1e-6) { last.to = f.t; last.at.push([x, y]); } else if (out) runs.push({ from: f.t, to: f.t, at: [[x, y]] });
  }
  return runs.filter((r) => r.to + 1 / SAMPLE_FPS - r.from >= OUTSIDE_S).map((r) => {
    const [x, y] = r.at[r.at.length >> 1].map(Math.round), side = y > safe.bottom ? "under the safe area (the app's caption and buttons cover it)" : y < safe.top ? "over the safe area (the app's header covers it)" : x < safe.left || x > safe.right ? "beside the safe area" : "its box mostly outside the safe area";
    return `${r.from}-${Math.round((r.to + 1 / SAMPLE_FPS) * 10) / 10} s: the eye's focal point sits at ${x}, ${y}, ${side}: put the hero's focal part (the face, the product, the thing that changes) inside the safe area, its world may run to every edge`;
  });
}

module.exports = { focalOf, focusOf, safeNotes, headOf };
