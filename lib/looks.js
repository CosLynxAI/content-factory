/**
 * A film's looks, counted from its own pixels: how many times its picture changes what it is made of (its
 * ground's colour and polarity, its palette, its rendering: flat fill, line work, photo, paper, 3D), whatever
 * its code or its timeline's labels say. A reel whose entries name four mediums can still be one cream page
 * from end to end (lookprint reads the look from the code, motionPrint the motion in grey: neither sees it).
 *
 * Frames are read at FPS in colour, the long side LONG px. Each one gets a signature:
 *  - its tones: the share of its pixels in each lightness band (TONES), which says its polarity;
 *  - its ground: the Oklab colour of its commonest tone (RGB in 8 levels a channel) and that tone's share of
 *    the frame (a flat ground owns most of it, a photo little);
 *  - its palette: the chroma in each of HUES hue bins (Oklab hue, so saturation-weighted);
 *  - its rendering: the share of flat steps (no change in lightness to the next pixel) and of edges (a sharp
 *    one: type, line work, a cut-out's edge), which set flat fill, line work, a photo and a 3D render apart.
 * A frame unlike both the frame before and the one after (half a look away from each: a dissolve's middle, a
 * flash, a whip) is in a transition and joins no look. The others are clustered greedily in time order: each
 * joins the nearest look within THRESHOLD of its signature (the mean of its members), else starts one. A look
 * counts when it holds MIN_HOLD_S in one run; the frames of one that never does join no look, and counted looks
 * that end up within THRESHOLD of each other are one.
 *
 * Calibrated on the shelf's 11 hand-made films and our last three reels, against the looks counted
 * by eye on their sheets: the films that change their look measure 4-7 (five flat-vector science films 4, 4, 5, 5
 * and 7; two hardware cutaway films 4 and 5), the hand-made films that keep one look 1-2 (a mechanical cutaway 1;
 * a hardware explainer, a flat 2D code reel and a systems diagram film 2: an end card or one other shot), the security reel
 * the judge called one look throughout 2 (its cream page, and a dark desk for 6 s), the battery reel 2, the
 * optogenetics reel (a photo, a dark screenshot, line drawings on paper, a dark diagram) 4. Every one-look film
 * stays at 1-2 and every other at 3 or more with THRESHOLD anywhere from 1 to 1.1 (under 0.95 the scroll wheel
 * splits in three; over 1.1 Dust and the GPU film fall to 2).
 * looksOf measures a file; sameLooks says how much of one film's time looks like another's.
 */
const path = require("path");
const { ffmpegBytes, probe } = require("./util/media");

// A result's version: a record of any other version was measured another way.
const V = 1;
const FPS = 4;
const LONG = 192;
const HUES = 12;
// the lightness bands a frame's pixels are counted in (Oklab L): dark, dim, mid, bright, light
const TONES = [0.35, 0.55, 0.7, 0.85];
// a pixel under this Oklab chroma is grey: its hue is noise
const GREY = 0.02;
// a step in Oklab lightness to the next pixel under FLAT_STEP is flat, over EDGE_STEP an edge
const FLAT_STEP = 0.012, EDGE_STEP = 0.1;
// colourfulness: a frame's chroma c as c / (c + COLOURFUL), so grey to muted counts as much as muted to vivid
const COLOURFUL = 0.03;
// how far two signatures are apart, each part's weight (THRESHOLD apart: two looks): a polarity flip (tones
// 1.8 apart) alone is one; grey to vivid about 0.9; a flat fill to a photo (flat 0.45 apart) one
const W = { tones: 0.55, colour: 1.2, hue: 0.14, ground: 1.65, flat: 2.2, edge: 3.3, spread: 1.5 };
const THRESHOLD = 1;
// Two looks of one brand world (renderDistance: rendering alone) are one under this. Calibrated on the 9 shelf films
// on disk and the owner's refs Pulse It and Pluto, each cut in half: of the 290 look pairs with one ground (Oklab
// within 0.06), 0.5 still tells apart 99% of the pairs the full measure calls two looks, and each ref's second half sits under
// film.sameLooks in its first half's looks (Pulse It 0.22, Pluto 0.55; the full measure: 0.88 and 0.59). At 0.7 Pulse It is 0.88 again.
const RENDER_THRESHOLD = 0.5;
const MIN_HOLD_S = 1;
const r2 = (x) => Math.round(x * 100) / 100;
const r3 = (x) => Math.round(x * 1000) / 1000;
const sum = (xs) => xs.reduce((a, x) => a + x, 0);
const l1 = (xs, ys) => xs.reduce((a, x, k) => a + Math.abs(x - (ys[k] || 0)), 0);

/** The analysis size of a w x h film: the long side LONG, both even. */
function sizeOf(w, h) {
  if (!(w > 0 && h > 0)) return { w: 108, h: 192 };
  const even = (x) => Math.max(8, 2 * Math.round(x / 2));
  return h >= w ? { w: even((LONG * w) / h), h: LONG } : { w: LONG, h: even((LONG * h) / w) };
}

// sRGB to linear light, a table for the 256 levels
const LIN = Float64Array.from({ length: 256 }, (_, i) => { const c = i / 255; return c <= 0.04045 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4; });

/** An sRGB pixel in Oklab: [L 0..1, a, b] (Björn Ottosson's matrices). */
function oklab(r, g, b) {
  const R = LIN[r], G = LIN[g], B = LIN[b];
  const l = Math.cbrt(0.4122214708 * R + 0.5363325363 * G + 0.0514459929 * B);
  const m = Math.cbrt(0.2119034982 * R + 0.6806995451 * G + 0.1073969566 * B);
  const s = Math.cbrt(0.0883024619 * R + 0.2817188376 * G + 0.6299787005 * B);
  return [0.2104542553 * l + 0.793617785 * m - 0.0040720468 * s, 1.9779984951 * l - 2.428592205 * m + 0.4505937099 * s, 0.0259040371 * l + 0.7827717662 * m - 0.808675766 * s];
}

/** One rgb24 frame's signature: {L, a, b} its ground and `share` the ground's, `tones`, `hue` (the palette), `flat` and `edge`. */
function sigOf(rgb, w, h) {
  const n = w * h, Lpx = new Float32Array(n), hue = new Array(HUES).fill(0), tones = new Array(TONES.length + 1).fill(0);
  const count = new Uint32Array(512), at = new Float64Array(512 * 3);
  for (let i = 0, j = 0; i < n; i++, j += 3) {
    const [L, a, b] = oklab(rgb[j], rgb[j + 1], rgb[j + 2]);
    Lpx[i] = L;
    let t = 0;
    while (t < TONES.length && L >= TONES[t]) t++;
    tones[t]++;
    const bin = ((rgb[j] >> 5) << 6) | ((rgb[j + 1] >> 5) << 3) | (rgb[j + 2] >> 5);
    count[bin]++; at[bin * 3] += L; at[bin * 3 + 1] += a; at[bin * 3 + 2] += b;
    const c = Math.hypot(a, b);
    if (c > GREY) hue[Math.floor(((Math.atan2(b, a) / (2 * Math.PI) + 1) % 1) * HUES) % HUES] += c;
  }
  let mode = 0;
  for (let k = 1; k < 512; k++) if (count[k] > count[mode]) mode = k;
  let flat = 0, edge = 0, steps = 0;
  for (let y = 0; y < h - 1; y++) {
    for (let x = 0, i = y * w; x < w - 1; x++, i++) {
      const g = Math.abs(Lpx[i + 1] - Lpx[i]) + Math.abs(Lpx[i + w] - Lpx[i]);
      if (g < FLAT_STEP) flat++;
      else if (g > EDGE_STEP) edge++;
      steps++;
    }
  }
  // (spread over the bins either side: a hue on a bin's edge is not two palettes)
  const spread = hue.map((v, k) => (0.5 * v + 0.25 * hue[(k + HUES - 1) % HUES] + 0.25 * hue[(k + 1) % HUES]) / n);
  const c = count[mode];
  return { L: at[mode * 3] / c, a: at[mode * 3 + 1] / c, b: at[mode * 3 + 2] / c, share: c / n, tones: tones.map((v) => v / n), hue: spread, flat: flat / steps, edge: edge / steps };
}

const colourOf = (s) => { const c = sum(s.hue); return c / (c + COLOURFUL); };

/**
 * How far apart two signatures are (THRESHOLD and over: two looks): their tones, how colourful each is, their hues
 * (as much as the greyer of the two has colour), their grounds (as much as the smaller ground owns its frame) and
 * their rendering.
 */
function distance(x, y) {
  const cx = colourOf(x), cy = colourOf(y);
  const hx = sum(x.hue) || 1, hy = sum(y.hue) || 1;
  const hues = l1(x.hue.map((v) => v / hx), y.hue.map((v) => v / hy));
  return W.tones * l1(x.tones, y.tones) + W.colour * Math.abs(cx - cy) + W.hue * Math.min(cx, cy) * hues
    + W.ground * Math.min(x.share, y.share) * Math.hypot(x.L - y.L, x.a - y.a, x.b - y.b) + W.flat * Math.abs(x.flat - y.flat) + W.edge * Math.abs(x.edge - y.edge);
}

// A frame's layout: GRID cells (9 x 16 upright, 16 x 9 wide), each cell's share of edge steps and of flat steps (Oklab L,
// as sigOf counts them): where its marks and its empty ground sit, free of colour and polarity.
const GRID = [9, 16];
// Two layouts are one (a reskin of a plate, a repeat of a reel's look) at r >= LAYOUT_SAME (layoutSame). Calibrated on take 5's
// kit clips (owner 5, "slop"), each at 1 fps against its own plate and strip: the two uispace-lit clips that kept the recipe's
// stack layout and tour 0.74-0.80 (6 of 7 frames at 0.75), annotate's proof-bet (the source and its marks redrawn) 0.52-0.55,
// matte and type-photo on real footage 0.11-0.14; and on 53ca9a's 18 stills (no kit clip) against all 183 plates and 264 strip
// frames: at most 0.74 (0.73 the 90th). 0.75 flags 0 of them; 0.70 flags 3. Edge or flat maps alone overlap (0.83, 0.84).
// Owner-good gold (2026-12-02, 18 films rated 6.5-8.5, 1 fps, a landscape film's centre 9:16) against the same plates and
// strips: 120 of 927 frames (12.9%) reach 0.75, in 12 of 18 films (framed-proof 28 of 96, insult-into-proof 23 of 51), most
// against capability-mograph-cards (38) and capability-particles-burst (36). So a layout alone is near gold as often as
// near a demo: hfguard.js reskinNotes says RESKIN only beside a kept recipe, move or demo words of that kit.
const LAYOUT_SAME = 0.75;

/** An rgb24 frame's layout: [edge share of each cell, row by row; then flat share of each] (2 x 144 values). */
function layoutOf(rgb, w, h) {
  const [cols, rows] = w > h ? [GRID[1], GRID[0]] : GRID, cells = cols * rows;
  const L = new Float32Array(w * h);
  for (let i = 0, j = 0; i < w * h; i++, j += 3) L[i] = oklab(rgb[j], rgb[j + 1], rgb[j + 2])[0];
  const edge = new Array(cells).fill(0), flat = new Array(cells).fill(0), n = new Array(cells).fill(0);
  for (let y = 0; y < h - 1; y++) {
    for (let x = 0, i = y * w; x < w - 1; x++, i++) {
      const g = Math.abs(L[i + 1] - L[i]) + Math.abs(L[i + w] - L[i]), c = Math.floor((y * rows) / h) * cols + Math.floor((x * cols) / w);
      n[c]++;
      if (g < FLAT_STEP) flat[c]++;
      else if (g > EDGE_STEP) edge[c]++;
    }
  }
  return [...edge.map((v, c) => r3(v / (n[c] || 1))), ...flat.map((v, c) => r3(v / (n[c] || 1)))];
}

/** Pearson's r of two lists (0 when either is flat). */
function pearson(xs, ys) {
  const k = Math.min(xs.length, ys.length), mx = sum(xs.slice(0, k)) / k, my = sum(ys.slice(0, k)) / k;
  let sxy = 0, sxx = 0, syy = 0;
  for (let i = 0; i < k; i++) { const dx = xs[i] - mx, dy = ys[i] - my; sxy += dx * dy; sxx += dx * dx; syy += dy * dy; }
  return sxx > 0 && syy > 0 ? sxy / Math.sqrt(sxx * syy) : 0;
}

/** How alike two layouts are: the mean of the r of their edge maps and of their flat maps, each taken alone (-1..1). */
function layoutSame(a, b) {
  if (!Array.isArray(a) || !Array.isArray(b) || a.length !== b.length || !a.length) return 0;
  const half = a.length / 2;
  return r3((pearson(a.slice(0, half), b.slice(0, half)) + pearson(a.slice(half), b.slice(half))) / 2);
}

/** The mean of signatures, each weighted by `n` (a look's centre). */
function meanSig(parts) {
  const total = sum(parts.map((p) => p.n));
  const avg = (f) => sum(parts.map((p) => f(p.sig) * p.n)) / total;
  const s0 = parts[0].sig;
  return { L: avg((s) => s.L), a: avg((s) => s.a), b: avg((s) => s.b), share: avg((s) => s.share), tones: s0.tones.map((_, k) => avg((s) => s.tones[k])), hue: s0.hue.map((_, k) => avg((s) => s.hue[k])), flat: avg((s) => s.flat), edge: avg((s) => s.edge) };
}

/** A signature as a record keeps it: rounded. */
const keptSig = (s) => ({ L: r3(s.L), a: r3(s.a), b: r3(s.b), share: r2(s.share), tones: s.tones.map(r2), hue: s.hue.map(r3), flat: r2(s.flat), edge: r2(s.edge) });

/** A ground's polarity from its Oklab lightness. */
const polarity = (L) => (L < 0.45 ? "dark" : L > 0.8 ? "light" : "mid-tone");

/** A look's signature in words, for a note: its ground's polarity, its colour and its rendering. */
function describe(sig) {
  const ground = `a ${polarity(sig.L)} ground`;
  const c = colourOf(sig);
  const colour = c < 0.25 ? "almost no colour" : c < 0.6 ? "muted colour" : "vivid colour";
  const drawn = sig.flat >= 0.75 ? "flat fill" : sig.flat < 0.4 ? "photo or rendered texture" : sig.edge >= 0.15 ? "line work or type" : "shaded";
  return `${ground}, ${colour}, ${drawn}`;
}

/**
 * The looks of rgb24 frames (`frames`: one buffer of w*h*3 each, FPS apart: a film as looksOf decodes it).
 */
function looksOfFrames(frames, w, h) {
  const n = frames.length, dt = 1 / FPS;
  const sigs = frames.map((f) => sigOf(f, w, h));
  const moving = (i) => i > 0 && i + 1 < n && distance(sigs[i - 1], sigs[i]) > THRESHOLD / 2 && distance(sigs[i], sigs[i + 1]) > THRESHOLD / 2;
  // greedy, in time order: each frame out of a transition joins the nearest look within THRESHOLD, else starts one
  const looks = [];
  const of = new Array(n).fill(-1);
  for (let i = 0; i < n; i++) {
    if (moving(i)) continue;
    let best = -1, bd = THRESHOLD;
    looks.forEach((lk, k) => { const d = distance(sigs[i], lk.sig); if (d < bd) { bd = d; best = k; } });
    if (best < 0) { looks.push({ sig: sigs[i], n: 1 }); best = looks.length - 1; }
    else { const lk = looks[best]; lk.sig = meanSig([lk, { sig: sigs[i], n: 1 }]); lk.n++; }
    of[i] = best;
  }
  // a look counts when it holds MIN_HOLD_S in one run (a transition's frames inside the run do not break it)
  const held = new Set();
  for (let i = 0; i < n;) {
    if (of[i] < 0) { i++; continue; }
    let j = i, last = i;
    while (j + 1 < n && (of[j + 1] === of[i] || of[j + 1] < 0)) { j++; if (of[j] === of[i]) last = j; }
    if ((last - i + 1) * dt >= MIN_HOLD_S - 1e-6) held.add(of[i]);
    i = last + 1;
  }
  // counted looks that end up within THRESHOLD of each other are one
  const kept = [...held].sort((x, y) => x - y).map((k) => ({ ids: [k], sig: looks[k].sig, n: looks[k].n }));
  for (let merged = true; merged;) {
    merged = false;
    for (let x = 0; x < kept.length && !merged; x++) {
      for (let y = x + 1; y < kept.length && !merged; y++) {
        if (distance(kept[x].sig, kept[y].sig) >= THRESHOLD) continue;
        kept[x] = { ids: [...kept[x].ids, ...kept[y].ids], sig: meanSig([kept[x], kept[y]]), n: kept[x].n + kept[y].n };
        kept.splice(y, 1);
        merged = true;
      }
    }
  }
  const idOf = new Map();
  kept.forEach((lk, id) => lk.ids.forEach((k) => idOf.set(k, id)));
  const samples = of.map((k, i) => ({ t: r2(i * dt), look: idOf.has(k) ? idOf.get(k) : null }));
  const seconds = n * dt;
  const out = kept.map((lk, id) => {
    const mine = samples.map((s, i) => (s.look === id ? i : -1)).filter((i) => i >= 0), secs = mine.length * dt;
    // (its frames' mean layout: a later reel's still is held to it, REPEAT-LAYOUT)
    const lays = mine.map((i) => layoutOf(frames[i], w, h)), layout = lays.length ? lays[0].map((_, k) => r3(sum(lays.map((l) => l[k])) / lays.length)) : null;
    return { id, seconds: r2(secs), share: r2(seconds > 0 ? secs / seconds : 0), sig: keptSig(lk.sig), ground: polarity(lk.sig.L), layout };
  });
  return { v: V, seconds: r2(seconds), samples, looks: out, count: out.length };
}

/**
 * The looks of a video file (see the top of the file), or null when it cannot be read. About 2-4 s a minute of film.
 */
function looksOf(file) {
  const info = probe(file);
  if (!(info.seconds > 0)) return null;
  const { w, h } = sizeOf(info.width, info.height);
  let px;
  try {
    px = ffmpegBytes(["-i", file, "-t", info.seconds.toFixed(3), "-vf", `fps=${FPS},scale=${w}:${h}:flags=area,format=rgb24`, "-f", "rawvideo", "-"], { timeoutMs: 10 * 60 * 1000, maxBuffer: Math.max(64 * 1024 * 1024, Math.ceil(info.seconds * FPS + 20) * w * h * 3) });
  } catch (e) { throw new Error(`looks cannot decode ${path.basename(file)} (${String(e?.message || e).split("\n")[0].slice(0, 120)})`); }
  const size = w * h * 3;
  const frames = [];
  for (let i = 0; (i + 1) * size <= px.length; i++) frames.push(px.subarray(i * size, (i + 1) * size));
  return frames.length >= 2 ? looksOfFrames(frames, w, h) : null;
}

/** A signature's tone spread: the spread of its pixels over the lightness bands (0 one band, about 1 all of them evenly). */
function toneSpread(sig) {
  const t = sig.tones || [], mean = sum(t.map((v, k) => v * k));
  return Math.sqrt(sum(t.map((v, k) => v * (k - mean) ** 2))) / 2;
}

/**
 * How far apart two signatures are in their rendering alone (flat and edge shares, tone spread): what a brand world
 * changes from film to film while its ground and hues stay its own.
 */
const renderDistance = (x, y) => W.flat * Math.abs(x.flat - y.flat) + W.edge * Math.abs(x.edge - y.edge) + W.spread * Math.abs(toneSpread(x) - toneSpread(y));

/** A signature's ground as #RRGGBB (its Oklab colour back to sRGB). */
function groundHex(sig) {
  const l = (sig.L + 0.3963377774 * sig.a + 0.2158037573 * sig.b) ** 3, m = (sig.L - 0.1055613458 * sig.a - 0.0638541728 * sig.b) ** 3, s = (sig.L - 0.0894841775 * sig.a - 1.291485548 * sig.b) ** 3;
  const lin = [4.0767416621 * l - 3.3077115913 * m + 0.2309699292 * s, -1.2684380046 * l + 2.6097574011 * m - 0.3413193965 * s, -0.0041960863 * l - 0.7034186147 * m + 1.707614701 * s];
  const enc = (c) => { const v = Math.min(1, Math.max(0, c)); return Math.round(255 * (v <= 0.0031308 ? 12.92 * v : 1.055 * v ** (1 / 2.4) - 0.055)); };
  return `#${lin.map((c) => enc(c).toString(16).padStart(2, "0")).join("").toUpperCase()}`;
}

/** The hue bin of #RRGGBB, as a signature's palette counts it; null for a grey. */
function hueBin(hex) {
  const n = parseInt(String(hex).slice(1), 16);
  const [, a, b] = oklab((n >> 16) & 255, (n >> 8) & 255, n & 255);
  return Math.hypot(a, b) > GREY ? Math.floor(((Math.atan2(b, a) / (2 * Math.PI) + 1) % 1) * HUES) % HUES : null;
}

/** Whether a signature's colour sits in `hexes` (a palette): a near-grey look, or its strongest hue bin within one of a palette colour's. */
function huesIn(sig, hexes) {
  if (colourOf(sig) < 0.25) return true;
  const top = sig.hue.indexOf(Math.max(...sig.hue));
  return hexes.map(hueBin).some((k) => k !== null && Math.min((k - top + HUES) % HUES, (top - k + HUES) % HUES) <= 1);
}

/**
 * How much of film `a`'s time looks like film `b` (each a looksOf result, or the record a ledger keeps of one):
 * the share of the seconds of a's looks whose look is within THRESHOLD of one of b's; 0 when either has none, or when
 * the two were measured by different versions (V). `owned(sig)`: true for a look whose ground and hues the brand owns;
 * two owned looks are compared on their rendering alone (renderDistance, RENDER_THRESHOLD), so a brand world held film
 * after film is never a repeat, and a new device in it is new.
 */
function sameLooks(a, b, { owned = () => false } = {}) {
  if (a?.v !== b?.v) return 0;
  const mine = Array.isArray(a?.looks) ? a.looks : [], theirs = Array.isArray(b?.looks) ? b.looks : [];
  const total = sum(mine.map((lk) => lk.seconds || 0));
  if (!(total > 0) || !theirs.length) return 0;
  const same = (x, y) => (owned(x) && owned(y) ? renderDistance(x, y) < RENDER_THRESHOLD : distance(x, y) < THRESHOLD);
  return r2(sum(mine.filter((lk) => theirs.some((o) => same(lk.sig, o.sig))).map((lk) => lk.seconds)) / total);
}

/** A result as a record keeps it (the ledger's craft record): every measured look, longest first (a dropped short look is a missed repeat). */
function compact(r) {
  if (!r) return null;
  return { v: r.v, count: r.count, seconds: r.seconds, looks: [...r.looks].sort((x, y) => y.seconds - x.seconds) };
}

// A joined film's looks (each with its signature and mean layout), kept in its job folder for the next reels' REPEAT-LAYOUT.
const RECORD = "looks.json";
// How many of the newest other jobs' records a still is held to.
const RECENT_REELS = 10;
/** Measures `film` and writes its record to <job>/looks.json, with its cast `faces` (display first: the next reels' FACE-REPEAT): the record, or null when it cannot be read. */
function record(job, film, faces = null) {
  const r = compact(looksOf(film));
  if (r && Array.isArray(faces)) r.faces = faces;
  if (r) require("fs").writeFileSync(path.join(job, RECORD), JSON.stringify(r));
  return r;
}
/** The newest `n` other jobs' records beside `job` (newest first): [{ id, title, looks }], this version's only. */
function recent(job, n = RECENT_REELS) {
  const fs = require("fs"), jobs = path.dirname(job), self = path.basename(job);
  let names = [];
  try { names = fs.readdirSync(jobs).filter((d) => d !== self && fs.existsSync(path.join(jobs, d, RECORD))); } catch { return []; }
  return names.map((d) => ({ d, at: fs.statSync(path.join(jobs, d, RECORD)).mtimeMs })).sort((a, b) => b.at - a.at).slice(0, n).flatMap(({ d }) => {
    try { const looks = JSON.parse(fs.readFileSync(path.join(jobs, d, RECORD), "utf8")); return looks?.v === V && Array.isArray(looks.looks) ? [{ id: d, title: d, looks }] : []; } catch { return []; }
  });
}

module.exports = { V, RECORD, record, recent, oklab, sigOf, sizeOf, layoutOf, layoutSame, LAYOUT_SAME, GRID, looksOf, sameLooks, compact, describe, distance, renderDistance, groundHex, huesIn, THRESHOLD, RENDER_THRESHOLD };
