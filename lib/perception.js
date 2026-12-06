/**
 * How a film builds and lands, measured: where its cuts fall against the beat, one tension curve with the shape of each
 * peak as an editor would say it, the music's own builds, a screen recording's picture band, and how far our film sits
 * from the gold moments it takes, in words tied to a time.
 *
 * Ported to Node from ReelMimic (https://github.com/edenfunf/reelmimic, MIT, Copyright (c) 2026 ReelMimic contributors):
 * perception/rhythm.py (cut_phase), perception/tension.py (curve, robust01, the JND floors and dead zones,
 * describe_peaks), perception/distance.py (dtw, the peak and rhythm findings) and analyze.py (peak_candidates,
 * detect_crop). Their own validation (docs/COMPILER.md, split-half retrieval on 7 references) found
 * tension and peaks at chance as a film's *style*: they describe one stretch's content. So here they are only ever
 * held to the gold moment a line takes, never one film's whole curve to another's; their weak frame descriptors are
 * not ported at all. Their optimizer, IR and orchestration are not ported either. Our changes: the flux floor is set on
 * our own soundOf, a hit's frames to land are read at one frame (their 0.15 s smoothing alone spreads a hard step over
 * 11 frames), cuts are held to the film's own hits where no beat map is known (no guessed tempo), the crop is every
 * sampled frame's picture together (never the most common one; no UI-band crop), and the look is lib/looks.js's
 * (Oklab, calibrated on our films), not ported.
 *
 * Fed by what lib/breakdown.js measure() already computed (its frames, steps, cuts and sound): no second decode.
 *   rhythmOf(cuts, beats, fps, hits) -> breakdown.json `rhythm`
 *   tensionOf(fr, st, ev, sound, ...) -> breakdown.json `tension`
 *   distance(ours, gold, pairs)       -> findings for the self-check and the judges (lib/filmMeasure.js)
 *   cropOf(file)                      -> the picture inside a letterboxed reel or clip
 */
const { probe } = require("./util/media");
const looks = require("./looks");

const r1 = (x) => Math.round(x * 10) / 10;
const r2 = (x) => Math.round(x * 100) / 100;
const r3 = (x) => Math.round(x * 1000) / 1000;

// ---------------------------------------------------------------- rhythm: cuts against the beat

// a cut within this many frames of a beat is on it
const ON_BEAT_FRAMES = 1;

/**
 * Where cuts (`cuts`, s) land, at `fps`: against `beats` (s: a beat map we know, our film's music), each cut's signed
 * offset to the nearest beat in frames (below 0: before it) and its phase inside its beat (0 on the beat, 0.5 on the
 * "and"), summed up with circular statistics: the phase's mean direction says where in the beat this editor cuts, R
 * (0..1) how consistently. And against `hits` (s: the low-end onsets the film's own sound has: kicks, booms, impacts),
 * the share of cuts within ON_BEAT_FRAMES of one beside the share chance alone would give at that many hits: a tempo
 * guessed from a reel's mix was wrong on 3 of 4 past reels whose beat maps we have (a voice over a ducked bed), so a
 * film with no known beat map is read against its hits only, never a guessed grid.
 */
function rhythmOf(cuts, beats, fps, hits = null) {
  const b = (beats || []).filter(Number.isFinite).sort((x, y) => x - y);
  const c = (cuts || []).filter(Number.isFinite);
  const out = { cuts: c.length, beats: b.length >= 2 ? "music" : "none" };
  if (hits && hits.length && c.length) {
    const h = hits.filter(Number.isFinite), span = Math.max(1e-6, Math.max(...h, ...c) - Math.min(...h, ...c));
    const off = c.map((t) => (h.reduce((x, y) => (Math.abs(y - t) < Math.abs(x - t) ? y : x), h[0]) - t) * -fps);
    out.on_hit = r2(off.filter((o) => Math.abs(o) <= ON_BEAT_FRAMES).length / off.length);
    out.hit_chance = r2(Math.min(1, (h.length * (2 * ON_BEAT_FRAMES + 1)) / fps / span));
    out.hit_offsets_f = off.map(r1);
  }
  if (b.length < 2 || !c.length) return out;
  const offsets = [], phases = [];
  for (const t of c) {
    const near = b.reduce((best, x) => (Math.abs(x - t) < Math.abs(best - t) ? x : best), b[0]);
    offsets.push((t - near) * fps);
    let k = 0;
    while (k < b.length - 2 && b[k + 1] <= t) k++;
    phases.push((((t - b[k]) / (b[k + 1] - b[k])) % 1 + 1) % 1);
  }
  const re = phases.reduce((s2, p) => s2 + Math.cos(2 * Math.PI * p), 0) / phases.length;
  const im = phases.reduce((s2, p) => s2 + Math.sin(2 * Math.PI * p), 0) / phases.length;
  const gaps = b.slice(1).map((x, i) => x - b[i]).sort((x, y) => x - y);
  const beat = gaps[gaps.length >> 1];
  return {
    ...out, bpm: r1(60 / beat),
    on_beat: r2(offsets.filter((o) => Math.abs(o) <= ON_BEAT_FRAMES).length / offsets.length),
    mean_offset_f: r2(offsets.reduce((s2, o) => s2 + o, 0) / offsets.length),
    mean_abs_offset_f: r2(offsets.reduce((s2, o) => s2 + Math.abs(o), 0) / offsets.length),
    phase_mean: r3((((Math.atan2(im, re) / (2 * Math.PI)) % 1) + 1) % 1),
    phase_R: r3(Math.hypot(re, im)),
    cuts_per_beat: r3(c.length / ((b[b.length - 1] - b[0]) / beat || 1)),
    offsets_f: offsets.map(r1),
  };
}

// ---------------------------------------------------------------- tension: one curve, and its peaks

const WEIGHTS = { loudness: 0.28, flux: 0.2, camera: 0.14, local: 0.1, diff: 0.1, cuts: 0.1, flash: 0.08 };
// What a viewer can notice: a feature that varies less than this over the whole film is not stretched to fill 0..1
// (without it, a 1 px wobble in a still film reads as its strongest motion: ReelMimic's optimizer found exactly that).
// Units: dB; soundOf's flux summed over a frame (librosa's JND of 1.0 is about a tenth of a film's 5-95% spread of its
// onset strength; ours spreads 110-150 on three gold reels and a past reel, hence 12); frame widths a second; mean grey
// change 0..1; cuts a second; light 0..1.
const JND = { loudness: 6, flux: 12, camera: 0.08, local: 0.03, diff: 0.02, cuts: 0.5, flash: 0.05 };
// Motion under these is not seen at all (taken off before normalising): a 1 px jitter is about 0.025 frame widths a second.
const DEADZONE = { camera: 0.04, local: 0.015, diff: 0.005, flash: 0.02 };
const SMOOTH_S = 0.15;
// the curve as breakdown.json keeps it, samples a second
const CURVE_HZ = 8;
// a peak stands this far above what is around it; peaks closer than PEAK_GAP_S are one
const PROMINENCE = 0.12, PEAK_GAP_S = 1;

function percentile(xs, q) {
  const s = Float64Array.from(xs).sort();
  if (!s.length) return 0;
  const x = (s.length - 1) * q, i = Math.floor(x), f = x - i;
  return s[i] * (1 - f) + (s[Math.min(s.length - 1, i + 1)] ?? s[i]) * f;
}

/** The 5th-95th percentile of `x` to 0..1, never stretching a range under `jnd`. */
function robust01(x, jnd = 0) {
  const lo = percentile(x, 0.05), hi = percentile(x, 0.95), span = Math.max(hi - lo, jnd);
  return Float64Array.from(x, (v) => (span > 1e-9 ? Math.min(1, Math.max(0, (v - lo) / span)) : 0));
}

function gauss(x, sigma) {
  if (!(sigma > 0.3)) return Float64Array.from(x);
  const r = Math.ceil(3 * sigma), k = [];
  for (let i = -r; i <= r; i++) k.push(Math.exp((-i * i) / (2 * sigma * sigma)));
  const out = new Float64Array(x.length);
  for (let i = 0; i < x.length; i++) {
    let s = 0, w = 0;
    for (let j = -r; j <= r; j++) { const y = i + j; if (y >= 0 && y < x.length) { s += k[j + r] * x[y]; w += k[j + r]; } }
    out[i] = s / w;
  }
  return out;
}

function median(xs) { const s = [...xs].sort((a, b) => a - b); return s.length ? s[s.length >> 1] : 0; }

/**
 * Per frame (n at `fps`), each feature's raw value: the camera's and the parts' speed (frame widths a second), the
 * mean grey change, cut density, light jumping over its running median, and the sound's loudness (dB) and flux.
 * `fr` and `st` are breakdown.framesOf/stepsOf, `cutFrames` the frames a cut lands on, `levels` soundOf's (or null).
 */
function featuresOf(fr, st, cutFrames, levels) {
  const { frames, w, fps } = fr, n = frames.length;
  const camera = new Float64Array(n), local = new Float64Array(n), diff = new Float64Array(n), luma = new Float64Array(n), cuts = new Float64Array(n);
  for (let k = 0; k < n; k++) {
    const g = frames[k];
    let L = 0, d = 0;
    // (every 4th pixel: the mean holds, at a quarter of the work)
    for (let i = 0; i < g.length; i += 4) { L += g[i]; if (k) d += Math.abs(g[i] - frames[k - 1][i]); }
    luma[k] = L / (g.length / 4) / 255;
    diff[k] = k ? d / (g.length / 4) / 255 : 0;
    const s = st[k - 1];
    if (!s) continue;
    if (s.cam) camera[k] = Math.hypot(s.cam.tx / w, s.cam.ty / w, s.cam.zoom, (s.cam.rot * Math.PI) / 180) * fps;
    for (const p of s.parts || []) local[k] = Math.max(local[k], Math.hypot(p.tx / w, p.ty / w, p.zoom) * fps);
  }
  for (const k of cutFrames) if (k >= 0 && k < n) { cuts[k] = 1; camera[k] = 0; local[k] = 0; diff[k] = 0; }
  // (a cut is counted as a cut, never also as the strongest motion of the film)
  const half = Math.max(1, Math.round(fps / 2)), flash = new Float64Array(n);
  for (let k = 0; k < n; k++) flash[k] = Math.max(0, luma[k] - median(luma.slice(Math.max(0, k - half), k + half + 1)));
  const out = { camera, local, diff, cuts: gauss(cuts, 0.75 * fps).map((v) => v * fps), flash };
  // (a decoded track of silence is no sound: its flat curves would shrink the picture's weights and mark the film as having sound)
  if (levels && levels.energy.some((e) => e / (512 * 512 / 8) > 1e-6)) {
    const loud = new Float64Array(n), flux = new Float64Array(n);
    for (let k = 0; k < n; k++) {
      const a = Math.max(0, Math.floor((k / fps - levels.t0) / levels.hop)), b = Math.min(levels.energy.length, Math.max(a + 1, Math.floor(((k + 1) / fps - levels.t0) / levels.hop)));
      let e = 0, f = 0;
      for (let i = a; i < b; i++) { e += levels.energy[i]; f += levels.flux[i]; }
      loud[k] = 10 * Math.log10(e / Math.max(1, b - a) / (512 * 512 / 8) + 1e-9);
      flux[k] = f;
    }
    out.loudness = loud; out.flux = flux;
  }
  return out;
}

/** The tension curve (0..1 a frame) of `features` (featuresOf), only the features named in `use` (all by default). */
function curveOf(features, fps, use = Object.keys(WEIGHTS), smoothS = SMOOTH_S) {
  const used = use.filter((k) => features[k]);
  const n = used.length ? features[used[0]].length : 0;
  const mix = new Float64Array(n);
  const total = used.reduce((s, k) => s + WEIGHTS[k], 0);
  for (const k of used) {
    const seen = k in DEADZONE ? features[k].map((v) => Math.max(0, v - DEADZONE[k])) : features[k];
    const x = robust01(seen, JND[k]);
    for (let i = 0; i < n; i++) mix[i] += (WEIGHTS[k] * x[i]) / total;
  }
  return gauss(mix, smoothS * fps);
}

/** Peaks of `T` standing PROMINENCE over their surroundings, at least `gap` frames apart (the higher one kept). */
function findPeaks(T, gap) {
  const cand = [];
  for (let i = 1; i < T.length - 1; i++) {
    if (!(T[i] > T[i - 1])) continue;
    let j = i;
    while (j + 1 < T.length && T[j + 1] === T[i]) j++;
    if (j + 1 < T.length && T[j + 1] < T[i]) cand.push(i);
    i = j;
  }
  const prom = (i) => {
    let l = T[i], r = T[i];
    for (let k = i - 1; k >= 0 && T[k] <= T[i]; k--) l = Math.min(l, T[k]);
    for (let k = i + 1; k < T.length && T[k] <= T[i]; k++) r = Math.min(r, T[k]);
    return T[i] - Math.max(l, r);
  };
  const kept = [];
  for (const i of cand.map((i) => ({ i, p: prom(i) })).filter((x) => x.p >= PROMINENCE).sort((a, b) => T[b.i] - T[a.i])) if (kept.every((k) => Math.abs(k.i - i.i) >= gap)) kept.push(i);
  return kept.sort((a, b) => a.i - b.i);
}

/**
 * Each peak of curve `T` described as an editor would (frames at `fps`, `t0` the curve's first second): the build
 * before it (how long, how steep), the held breath (the dip right before the hit, how deep and long), how many frames
 * the hit takes to land, how long it holds (over 90%) and decays (to half), and how far it is off the nearest beat.
 * The frames to land are read on `raw` (the same mix smoothed by one frame, not SMOOTH_S, which alone spreads a hard
 * step over 11 frames): from the last frame under 10% of the climb to the first over 90% of it.
 */
function peaksOf(T, fps, { beats = [], t0 = 0, raw = T } = {}) {
  if (T.length < fps) return [];
  return findPeaks(T, Math.round(PEAK_GAP_S * fps)).map(({ i: k, p }) => {
    let f = k;
    while (f > 0 && T[f - 1] >= 0.97 * T[k]) f--; // the hit is where the peak starts, not the middle of its plateau
    const a = Math.max(0, f - Math.round(2 * fps));
    let dip = f;
    for (let j = f - 1; j >= a; j--) if (T[j] < T[dip]) dip = j;
    let pre = 0;
    for (let j = Math.max(0, dip - Math.round(4 * fps)); j <= dip; j++) pre = Math.max(pre, T[j]);
    const depth = pre - T[dip];
    let bs = dip;
    while (bs > 0 && T[bs - 1] <= T[dip] + 0.2 * depth) bs--;
    // the build: the slope (a second) of the 8 s before the breath, and how long the curve kept rising into it
    const b0 = Math.max(0, bs - Math.round(8 * fps));
    let slope = 0;
    if (bs - b0 >= 4) {
      const xs = [], ys = [];
      for (let j = b0; j <= bs; j++) { xs.push(j / fps); ys.push(T[j]); }
      const mx = xs.reduce((s, v) => s + v, 0) / xs.length, my = ys.reduce((s, v) => s + v, 0) / ys.length;
      slope = xs.reduce((s, v, i) => s + (v - mx) * (ys[i] - my), 0) / (xs.reduce((s, v) => s + (v - mx) ** 2, 0) || 1);
    }
    // (the build is the climb into the breath's top, or into the hit itself when it takes no breath)
    let be = f;
    if (depth >= 0.1) { be = dip; for (let j = Math.max(0, dip - Math.round(4 * fps)); j <= dip; j++) if (T[j] > T[be]) be = j; }
    let rs = be;
    while (rs > 0 && T[rs - 1] < T[rs]) rs--;
    const top = T[k], low = T[dip];
    let rtop = -Infinity, rlow = Infinity;
    for (let j = dip; j <= Math.min(raw.length - 1, f + Math.round(fps / 2)); j++) rtop = Math.max(rtop, raw[j]);
    for (let j = dip; j <= f; j++) rlow = Math.min(rlow, raw[j]);
    let t90 = dip;
    while (t90 < raw.length - 1 && raw[t90] < rlow + 0.9 * (rtop - rlow)) t90++;
    let t10 = t90;
    while (t10 > dip && raw[t10 - 1] > rlow + 0.1 * (rtop - rlow)) t10--;
    const rise = t90 - t10 + 1;
    let hold = 0;
    while (f + hold < T.length && T[f + hold] >= 0.9 * top) hold++;
    let decay = 0;
    while (f + decay < T.length && T[f + decay] >= top - 0.5 * (top - low)) decay++;
    const t = t0 + f / fps;
    const out = { t: r3(t), height: r2(top), prominence: r2(p), build_s: r2((be - rs) / fps), build_slope: r3(slope), breath_s: r2((f - bs) / fps), breath_depth: r2(depth), rise_f: rise, hold_s: r2(hold / fps), decay_s: r2(decay / fps) };
    if (beats.length) { const nb = beats.reduce((x, y) => (Math.abs(y - t) < Math.abs(x - t) ? y : x)); out.beat_offset_f = r1((t - nb) * fps); }
    return out;
  });
}

/**
 * Where the music builds and then hits (ReelMimic's peak_candidates): loudness, flux and spectral fullness in 0.25 s
 * steps, each z-scored and summed (mastered pop is loudness-flat and only gets fuller and busier at a chorus); a
 * candidate is the sharpest rise from the 2 s before to the 1 s after, scored up when a quieter stretch (the held
 * breath) sits right before it, snapped to the nearest beat, 6 s apart, the best `n`. Numbers that point; eyes confirm.
 */
function musicPeaks(levels, beats = [], n = 3) {
  if (!levels || !levels.energy.length) return [];
  const per = Math.max(1, Math.round(0.25 / levels.hop)), m = Math.floor(levels.energy.length / per);
  if (m < 24) return [];
  const L = [], F = [], B = [];
  for (let k = 0; k < m; k++) {
    let e = 0, f = 0, b = 0;
    for (let i = k * per; i < (k + 1) * per; i++) { e += levels.energy[i]; f += levels.flux[i]; b += levels.spread[i]; }
    L.push(10 * Math.log10(e / per + 1e-12)); F.push(f / per); B.push(b / per);
  }
  const z = (v) => { const mu = v.reduce((s, x) => s + x, 0) / v.length, sd = Math.sqrt(v.reduce((s, x) => s + (x - mu) ** 2, 0) / v.length) || 1; return v.map((x) => (x - mu) / sd); };
  const [zl, zf, zb] = [z(L), z(F), z(B)];
  const cur = zl.map((v, i) => v + zf[i] + zb[i]);
  const sm = cur.map((_, i) => { let s = 0, c = 0; for (let j = i - 2; j < i + 2; j++) if (j >= 0 && j < m) { s += cur[j]; c++; } return s / c; });
  const mean = (a, b) => sm.slice(a, b).reduce((s, v) => s + v, 0) / (b - a);
  const cands = [];
  for (let i = 8; i < m - 4; i++) {
    const before = mean(i - 8, i), after = mean(i, i + 4), rise = after - before;
    if (rise < 0.8) continue;
    const dip = Math.min(...sm.slice(i - 8, i));
    cands.push({ score: rise + 0.5 * Math.max(0, before - dip) + 0.3 * after, t: levels.start + i * 0.25, rise, after });
  }
  const picked = [];
  for (const c of cands.sort((a, b) => b.score - a.score)) {
    const t = beats.length ? beats.reduce((x, y) => (Math.abs(y - c.t) < Math.abs(x - c.t) ? y : x)) : c.t;
    if (picked.some((p) => Math.abs(p.t - t) < 6)) continue;
    picked.push({ t: r2(t), kind: c.rise >= 2.5 ? "drop" : "lift", rise: r2(c.rise) });
    if (picked.length >= n) break;
  }
  return picked.sort((a, b) => a.t - b.t);
}

/** `x` (per frame at `fps`) resampled to CURVE_HZ, rounded: the curve breakdown.json keeps. */
const keep = (x, fps) => Array.from({ length: Math.max(1, Math.floor((x.length / fps) * CURVE_HZ)) }, (_, i) => r2(x[Math.min(x.length - 1, Math.round((i / CURVE_HZ) * fps))]));

/**
 * breakdown.json's `tension` block: the curve at CURVE_HZ and its peaks, both twice: with the sound and from the
 * picture alone (`picture`, `picture_peaks`: what a muted render of ours is held to), the flashes (impact frames: the
 * measure's flash moments) and the music's builds. `t0` is the window's first second, `beats` its beat times.
 */
function tensionOf(fr, st, ev, sound, { beats = [], t0 = 0 } = {}) {
  const fps = fr.fps;
  const cutFrames = ev.filter((e) => e.kind === "cut").map((e) => e.from + 1);
  const f = featuresOf(fr, st, cutFrames, sound?.levels || null);
  const pic = ["camera", "local", "diff", "cuts", "flash"];
  const all = Object.keys(WEIGHTS);
  const T = curveOf(f, fps), P = curveOf(f, fps, pic), Tr = curveOf(f, fps, all, 1 / fps), Pr = curveOf(f, fps, pic, 1 / fps);
  const local = beats.map((b) => b - t0);
  const shift = (ps) => ps.map((p) => ({ ...p, t: r3(p.t + t0) }));
  return {
    hz: CURVE_HZ, sound: Boolean(f.loudness),
    curve: keep(T, fps), peaks: shift(peaksOf(T, fps, { beats: local, raw: Tr })),
    picture: keep(P, fps), picture_peaks: shift(peaksOf(P, fps, { beats: local, raw: Pr })),
    flashes: ev.filter((e) => e.kind === "flash").map((e) => ({ t: r3(t0 + (e.from + 1) / fps), tone: e.tone })),
    music_peaks: musicPeaks(sound?.levels, beats),
  };
}

// ---------------------------------------------------------------- readable lines

/** A peak in an editor's words. */
function peakWords(p, fps = 30) {
  const build = p.build_s >= 0.5 ? `a ${p.build_s} s build` : "no build";
  const breath = p.breath_depth >= 0.1 ? `a ${p.breath_s} s held breath (dips ${p.breath_depth})` : "no held breath";
  const beat = p.beat_offset_f === undefined ? "" : Math.abs(p.beat_offset_f) <= 1 ? ", on the beat" : `, ${Math.abs(p.beat_offset_f)} f ${p.beat_offset_f < 0 ? "before" : "after"} the beat`;
  return `${p.t} s: ${build}, ${breath}, the hit lands in ${p.rise_f} f (${Math.round((1000 * p.rise_f) / fps)} ms), holds ${p.hold_s} s, decays in ${p.decay_s} s${beat}`;
}

/** breakdown.json's rhythm and tension as one short line (a study's measured pacing, our cue sheet's head). */
function pacingLine(bd) {
  if (!bd) return "";
  const r = bd.rhythm, t = bd.tension, fps = bd.fps || 30, parts = [];
  if (r && r.on_beat !== undefined) parts.push(`${r.cuts} cuts against the music's beat (${r.bpm} bpm): ${Math.round(r.on_beat * 100)}% within 1 f of it, on average ${Math.abs(r.mean_offset_f)} f ${r.mean_offset_f < 0 ? "early" : "late"}, at ${r.phase_mean} of the beat (R ${r.phase_R}${r.phase_R >= 0.5 ? ": a consistent place" : ": scattered"}), ${r.cuts_per_beat} cuts a beat`);
  if (r && r.on_hit !== undefined) parts.push(`${r.cuts} cuts: ${Math.round(r.on_hit * 100)}% within 1 f of a low-end hit (kick, boom, impact; chance alone ${Math.round(r.hit_chance * 100)}%)`);
  const top = [...(t?.peaks || [])].sort((a, b) => b.prominence * b.height - a.prominence * a.height).slice(0, 2).sort((a, b) => a.t - b.t);
  if (top.length) parts.push(`its biggest hit${top.length > 1 ? "s" : ""}: ${top.map((p) => peakWords(p, fps)).join("; ")}`);
  if (t?.flashes?.length) parts.push(`flash frames at ${t.flashes.slice(0, 6).map((x) => `${x.t} s${x.tone === "black" ? " (to black)" : ""}`).join(", ")}`);
  if (t?.music_peaks?.length) parts.push(`the music ${t.music_peaks.map((m) => `${m.kind === "drop" ? "drops" : "lifts"} at ${m.t} s`).join(", ")}`);
  return parts.length ? `Measured pacing: ${parts.join("; ")}.` : "";
}

// ---------------------------------------------------------------- distance: our film against the gold it takes

/**
 * Dynamic time warping of series `a` and `b` (numbers) inside a Sakoe-Chiba band (`band` of the longer one around the
 * scaled diagonal): { cost (mean |a - b| along the path), path: [[i, j]] }.
 */
function dtw(a, b, band = 0.25) {
  const n = a.length, m = b.length;
  if (!n || !m) return { cost: Infinity, path: [] };
  const r = Math.max(2, Math.floor(band * Math.max(n, m)));
  const D = Array.from({ length: n }, () => new Float64Array(m).fill(Infinity));
  for (let i = 0; i < n; i++) {
    const c = (i * (m - 1)) / Math.max(1, n - 1), lo = Math.max(0, Math.floor(c - r)), hi = Math.min(m - 1, Math.floor(c + r));
    for (let j = lo; j <= hi; j++) {
      const best = i === 0 && j === 0 ? 0 : Math.min(i ? D[i - 1][j] : Infinity, j ? D[i][j - 1] : Infinity, i && j ? D[i - 1][j - 1] : Infinity);
      D[i][j] = Math.abs(a[i] - b[j]) + best;
    }
  }
  if (!Number.isFinite(D[n - 1][m - 1])) return { cost: Infinity, path: [] };
  const path = [[n - 1, m - 1]];
  for (let i = n - 1, j = m - 1; i > 0 || j > 0;) {
    const steps = [[i - 1, j - 1], [i - 1, j], [i, j - 1]].filter(([x, y]) => x >= 0 && y >= 0);
    [i, j] = steps.reduce((p, q) => (D[q[0]][q[1]] < D[p[0]][p[1]] ? q : p));
    path.push([i, j]);
  }
  path.reverse();
  return { cost: path.reduce((s, [i, j]) => s + Math.abs(a[i] - b[j]), 0) / path.length, path };
}

const slice = (t, a, b) => (t?.curve || []).slice(Math.max(0, Math.floor(a * t.hz)), Math.ceil(b * t.hz));
const strongest = (peaks, a, b) => (peaks || []).filter((p) => p.t >= a && p.t <= b).sort((x, y) => y.prominence * y.height - x.prominence * x.height)[0] || null;

/**
 * How far our film (`ours`: its breakdown, measure() of it) sits from the gold it takes (`gold`: { slug, bd: its
 * breakdown.json }), for each pair in `pairs` ({ line, from, to (our seconds), gfrom, gto (the gold moment's) }: what
 * out/steal.md maps) and for the whole film's cut rhythm. A muted render of ours is held to the gold's picture-only
 * curve. Findings: [{ component, at (our s), severity, text }], each a difference with both numbers, never an order.
 */
function distance(ours, gold, pairs = []) {
  const findings = [];
  const add = (component, at, severity, text) => findings.push({ component, at, severity, text });
  const ot = ours.tension, gt = gold.bd.tension;
  if (ot && gt) {
    const picture = !ot.sound || !gt.sound;
    const O = picture ? { ...ot, curve: ot.picture, peaks: ot.picture_peaks } : ot, G = picture ? { ...gt, curve: gt.picture, peaks: gt.picture_peaks } : gt;
    for (const p of pairs) {
      const where = `${Math.floor(p.from)}-${Math.ceil(p.to)} s: line ${p.line} (it takes ${gold.slug} ${p.gfrom}-${p.gto} s)`;
      // the energy across the line against the gold moment's, time stretched to fit (only for a window of a second or more)
      const a = slice(O, p.from, p.to), b = slice(G, p.gfrom, p.gto);
      if (a.length >= 8 && b.length >= 8) {
        const { path } = dtw(b, a);
        const cells = path.filter(([i, j]) => b[i] - a[j] > 0.25);
        const low = cells.map(([i, j]) => b[i] - a[j]);
        // (one of your samples matched to several of the gold's is one moment of yours, not several)
        const secs = new Set(cells.map(([, j]) => j)).size / G.hz;
        if (secs >= 1) add("tension", p.from, low.reduce((s, g) => s + g, 0) / low.length > 0.4 ? "major" : "minor", `${where}: for ${r1(secs)} s your energy runs ${r2(low.reduce((s, g) => s + g, 0) / low.length)} under the gold moment's (motion, cuts${picture ? "" : ", sound"}), its curve stretched to your line's length`);
      }
      // the look: how the line is rendered beside the gold moment (flat fill, line work, photo, shaded); its ground and
      // colour are the brand's, never the gold's, so a palette alone is never a finding
      const [ol, gl] = [lookIn(ours.look, p.from, p.to), lookIn(gold.bd.look, p.gfrom, p.gto)];
      const drawn = (sig) => looks.describe(sig).split(", ").pop();
      if (ol && gl && looks.distance(ol, gl) >= looks.THRESHOLD && drawn(ol) !== drawn(gl)) add("look", p.from, "minor", `${where}: rendered as ${drawn(ol)} where the gold moment is ${drawn(gl)} (yours ${looks.describe(ol)}; the gold's ${looks.describe(gl)})`);
      // the hit: the gold moment's strongest peak against the line's
      const gp = strongest(G.peaks, p.gfrom - 0.3, p.gto + 0.3);
      if (!gp) continue;
      const op = strongest(O.peaks, p.from - 0.3, p.to + 0.3);
      if (!op) { add("peaks", p.from, "major", `${where}: the gold moment hits at ${gp.t} s (a hit landing in ${gp.rise_f} f${gp.breath_depth >= 0.1 ? ` after a ${gp.breath_s} s held breath` : ""}); your line has no hit: its energy never peaks`); continue; }
      if (gp.breath_depth >= 0.1 && op.breath_depth < 0.5 * gp.breath_depth) add("peaks", op.t, "major", `${where}: no held breath before your hit at ${op.t} s (dips ${op.breath_depth}); the gold pulls energy down ${gp.breath_depth} for ${gp.breath_s} s before its hit`);
      if (op.rise_f > 1.8 * gp.rise_f + 2) add("peaks", op.t, "major", `${where}: your hit at ${op.t} s lands ${op.rise_f} f after the build bottoms out; the gold lands it in ${gp.rise_f} f`);
      if (op.prominence < 0.6 * gp.prominence) add("peaks", op.t, op.prominence < 0.4 * gp.prominence ? "major" : "minor", `${where}: your hit at ${op.t} s stands out less: ${op.prominence} over its surroundings, the gold's ${gp.prominence}`);
      if (gp.hold_s > 0.3 && op.hold_s < 0.5 * gp.hold_s) add("peaks", op.t, "minor", `${where}: your hit lets go after ${op.hold_s} s; the gold holds its ${gp.hold_s} s`);
      if (gp.beat_offset_f !== undefined && op.beat_offset_f !== undefined && Math.abs(gp.beat_offset_f) <= 1 && Math.abs(op.beat_offset_f) > 1) add("peaks", op.t, "major", `${where}: your hit is ${Math.abs(op.beat_offset_f)} f ${op.beat_offset_f < 0 ? "before" : "after"} the beat; the gold's lands on it`);
    }
  }
  // the whole film's cuts against the beat or the hits (a weak style signal in ReelMimic's validation: minor only)
  const or = ours.rhythm, gr = gold.bd.rhythm;
  if (or?.on_hit !== undefined && gr?.on_hit !== undefined) {
    const lift = (x) => x.on_hit - x.hit_chance;
    if (lift(gr) >= 0.25 && lift(or) < lift(gr) - 0.25) add("rhythm", 0, "minor", `the whole film: ${gold.slug} cuts on a low-end hit ${Math.round(gr.on_hit * 100)}% of the time (chance ${Math.round(gr.hit_chance * 100)}%); yours ${Math.round(or.on_hit * 100)}% (chance ${Math.round(or.hit_chance * 100)}%)`);
  }
  if (or?.on_beat !== undefined && gr?.on_beat !== undefined) {
    if (or.on_beat - gr.on_beat < -0.25) add("rhythm", 0, "minor", `the whole film: ${Math.round(or.on_beat * 100)}% of your cuts land within 1 f of the beat; ${gold.slug} cuts on it ${Math.round(gr.on_beat * 100)}% of the time`);
    const d = Math.abs((((or.phase_mean - gr.phase_mean) + 0.5) % 1 + 1) % 1 - 0.5);
    if (gr.phase_R > 0.5 && d > 0.15) add("rhythm", 0, "minor", `the whole film: ${gold.slug} cuts consistently at ${gr.phase_mean} of the beat (R ${gr.phase_R}); yours at ${or.phase_mean} (R ${or.phase_R})`);
    const dens = Math.log2(Math.max(or.cuts_per_beat, 1e-3) / Math.max(gr.cuts_per_beat, 1e-3));
    if (Math.abs(dens) > 1) add("rhythm", 0, "minor", `the whole film: ${or.cuts_per_beat} cuts a beat; ${gold.slug} ${gr.cuts_per_beat}`);
  }
  return findings.sort((a, b) => (a.severity !== "major") - (b.severity !== "major") || a.at - b.at);
}

/** breakdown.json's `look` from a lib/looks.js result: which look each quarter second is in, and each look's signature. */
function lookOf(lk) {
  return { hz: 4, at: lk.samples.map((s) => s.look), sigs: Object.fromEntries(lk.looks.map((l) => [l.id, l.sig])) };
}

/** The look most of seconds a-b are in (a `look` block), or null. */
function lookIn(look, a, b) {
  if (!look?.at) return null;
  const n = {};
  for (let i = Math.floor(a * look.hz); i < Math.min(look.at.length, Math.ceil(b * look.hz)); i++) if (look.at[i] !== null && look.at[i] !== undefined) n[look.at[i]] = (n[look.at[i]] || 0) + 1;
  const top = Object.entries(n).sort((x, y) => y[1] - x[1])[0];
  return top ? look.sigs[top[0]] || null : null;
}

// ---------------------------------------------------------------- crop: the picture inside a screen recording

/**
 * The picture inside a letterboxed copy of a reel or clip (`file`): { w, h, x, y, note } in its pixels, or null when the
 * picture fills the frame: ffmpeg's cropdetect (black bars) on frames spread over the whole film, and the picture is
 * every place any of them shows something. A film boxed for part of its length only (a full-frame talking head, then a
 * framed clip on black) keeps its whole frame: the most common box alone would cut the speaker to the clip's.
 */
function cropOf(file) {
  const info = probe(file);
  if (!(info.width > 0 && info.height > 0 && info.seconds > 0)) return null;
  const { width: w, height: h } = info, span = Math.min(info.seconds, 600);
  try {
    const { spawnSync } = require("child_process");
    const r = spawnSync("ffmpeg", ["-hide_banner", "-nostdin", "-i", file, "-t", String(span), "-vf", `fps=${Math.min(2, 120 / span).toFixed(4)},cropdetect=limit=24:round=2:reset=1:skip=0`, "-f", "null", "-"], { encoding: "utf8", timeout: 5 * 60 * 1000, windowsHide: true, maxBuffer: 32 * 1024 * 1024 });
    // (an all-black frame says nothing: cropdetect gives it a negative box, which never matches)
    let x0 = w, y0 = h, x1 = 0, y1 = 0;
    for (const m of String(r.stderr || "").matchAll(/crop=(\d+):(\d+):(\d+):(\d+)/g)) {
      const [cw, ch, cx, cy] = m.slice(1).map(Number);
      x0 = Math.min(x0, cx); y0 = Math.min(y0, cy); x1 = Math.max(x1, cx + cw); y1 = Math.max(y1, cy + ch);
    }
    const cw = Math.min(w, x1) - x0, ch = Math.min(h, y1) - y0;
    if (cw * ch <= 0.85 * w * h && cw > 0.15 * w && ch > 0.15 * h) return { w: cw - (cw % 2), h: ch - (ch % 2), x: x0, y: y0, note: "the picture is a strip inside a larger frame (black bars)" };
  } catch { /* read as the whole frame */ }
  return null;
}

module.exports = { lookOf, rhythmOf, tensionOf, featuresOf, curveOf, peaksOf, dtw, distance, pacingLine, peakWords, cropOf };
