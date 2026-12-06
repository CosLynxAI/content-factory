/**
 * The sound read: what a film's sound does, measured by code the same way on our mix and on its
 * references, so a reel's sound is held to theirs in numbers.
 *  - From the exact stems (measure: our voice, music and effects as mixed; a reference's Demucs stems, its vocals and its
 *    drums, bass and other summed as its music): prominent non-voice hits a second; their share on the music's beat grid
 *    against chance; each designed sound's level
 *    against the louder of the voice and the music at its hit; builds that end on a picture change; music edits
 *    (drop-outs) and silences; the voice's share of the film.
 *  - The delivered file (master: ebur128 with true peak): integrated loudness, true peak and LRA.
 * A gold film is read once, its sound.json beside its study (scripts/gold-naming.js); an example at intake (lib/examples.js).
 * references() finds a read's 3 closest measured references.
 */
const fs = require("fs");
const path = require("path");
const { spawnSync } = require("child_process");
const config = require("../config");
const { ffmpeg, percentile, decodePcm } = require("./util/media");

// Written beside a gold film's study and in an example's folder: its stems' read (measure) with its master's.
const FILE = "sound.json";
// The read's version: a sound.json of another is measured again.
const V = 1;
const SR = 16000, STEP = 0.01;
// a hit is prominent within this much of the non-voice sound's loud end (its 95th percentile over 10 ms steps)
const PROMINENT_DB = 12;
// a hit is on the beat within this of one (s: a frame and a half at 30 fps); the grid is read only past this confidence
const ON_BEAT_S = 0.05, BEAT_CONFIDENCE = 0.05;
// a designed sound starts with a rise of this much on the effects stem (dB)
const DESIGNED_RISE = 10;
// a designed sound this far or more under the louder of the voice and the music at its hit is buried
const BURIED_DB = -15;
// a build: the non-voice level climbing BUILD_DB or more over BUILD_S or more to its peak; on a picture change within CUT_S
const BUILD_DB = 8, BUILD_S = 0.5, CUT_S = 0.1;
// a music edit: the music falling DROP_DB or more from near its loud end within 0.25 s, its next 0.15 s that far down
const DROP_DB = 15;
// a silence: everything SILENT_DB under its loud end for SILENT_S or more, inside the film
const SILENT_DB = 30, SILENT_S = 0.2;
const r1 = (x) => Math.round(x * 10) / 10, r2 = (x) => Math.round(x * 100) / 100;

/** Level in dB every STEP s of mono samples `x` at SR. */
function envelope(x) {
  const n = Math.round(SR * STEP), out = new Float32Array(Math.floor(x.length / n));
  for (let k = 0; k < out.length; k++) {
    let a = 0;
    for (let i = k * n; i < (k + 1) * n; i++) a += x[i] * x[i];
    out[k] = 10 * Math.log10(1e-10 + a / n);
  }
  return out;
}
const sumOf = (xs) => {
  const live = xs.filter(Boolean);
  if (!live.length) return null;
  const out = new Float32Array(Math.max(...live.map((x) => x.length)));
  for (const x of live) for (let i = 0; i < x.length; i++) out[i] += x[i];
  return out;
};
/** The loudest step of `E` from `t` for `span` s (-100 past its end). */
const peakAt = (E, t, span = 0.08) => {
  if (!E) return -100;
  let m = -100;
  for (let k = Math.max(0, Math.floor(t / STEP)); k < Math.min(E.length, Math.ceil((t + span) / STEP)); k++) m = Math.max(m, E[k]);
  return m;
};

// a picture change: ffmpeg's scene score past this (a cut, and a reveal that changes most of the frame)
const SCENE = 0.12;
/** The film's picture changes (s): ffmpeg's scene score past SCENE on a small copy of its frames. */
function cutsOf(video) {
  const r = spawnSync("ffmpeg", ["-hide_banner", "-nostats", "-i", video, "-an", "-vf", `scale=160:-2,select='gt(scene,${SCENE})',showinfo`, "-f", "null", "-"], { encoding: "utf8", timeout: 5 * 60 * 1000, maxBuffer: 64 * 1024 * 1024, windowsHide: true });
  return [...String(r.stderr || "").matchAll(/pts_time:\s*([\d.]+)/g)].map((m) => Number(m[1]));
}

/** The beats of the music in `file` (s), or null when it has no grid to trust (silent, or no pulse: lib/music.js). */
function beatsOf(file) {
  const music = require("./music");
  const a = music.analyzeTrack({ rel: path.basename(file) }, path.dirname(file));
  if (!(a.beatConfidence >= BEAT_CONFIDENCE)) return null;
  const { beats } = music.beatMapOf(file, { duration: a.duration, bpm: a.bpm });
  return beats.length >= 4 ? beats : null;
}

/** The peaks of `S` (each the highest within 0.3 s) that end a climb of BUILD_DB or more over BUILD_S or more (s). */
function buildsOf(S) {
  const near = Math.round(0.3 / STEP), back = Math.round(4 / STEP), out = [];
  for (let k = 1; k < S.length - 1; k++) {
    let top = true;
    for (let j = Math.max(0, k - near); j <= Math.min(S.length - 1, k + near); j++) if (S[j] > S[k] || (S[j] === S[k] && j < k)) { top = false; break; }
    if (!top) continue;
    // (back from the peak to the bottom of its climb: past a rise of 3 dB the sound was louder before, another stretch)
    let lo = k;
    for (let j = k - 1; j >= Math.max(0, k - back) && S[j] <= S[lo] + 3; j--) if (S[j] < S[lo]) lo = j;
    if (S[k] - S[lo] >= BUILD_DB && (k - lo) * STEP >= BUILD_S) out.push(k * STEP);
  }
  return out;
}

/** Stretches [from, to] (s) where `E` stays under `under` for `min` s or more, inside (`edge` s from either end). */
function under(E, threshold, min, edge) {
  const out = [];
  let run = -1;
  for (let k = 0; k <= E.length; k++) {
    const low = k < E.length && E[k] < threshold;
    if (low && run < 0) run = k;
    if (!low && run >= 0) {
      if ((k - run) * STEP >= min && run * STEP >= edge && k * STEP <= E.length * STEP - edge) out.push([r2(run * STEP), r2(k * STEP)]);
      run = -1;
    }
  }
  return out;
}

/**
 * The stems' read: `voice`, `music`, `sfx` WAV paths (any of them null; any rate, decoded mono at SR), `cuts` the film's
 * picture changes (s). Returns { v, seconds, hits,
 * hitsPerSec, gap ([from, to]: the longest stretch with no prominent hit), onBeat, beatChance, bpm (null with no grid),
 * designed ({ n, buried, levels: [{t, db}] } | null: no effects stem), builds ({ n, onCut }),
 * musicEdits ([s]), silences ([[from, to]]), voiceShare }, or null with nothing to hear.
 */
function measure({ voice = null, music = null, sfx = null, cuts = [], seconds = 0 }) {
  const dec = (f) => (f && fs.existsSync(f) ? decodePcm(f, { sr: SR, seconds }) : null);
  const Vx = dec(voice), Mx = dec(music), Xx = dec(sfx);
  const other = sumOf([Mx, Xx]);
  const all = sumOf([Vx, other]);
  if (!all) return null;
  const secs = seconds || all.length / SR;
  const eV = Vx && envelope(Vx), eM = Mx && envelope(Mx), eX = Xx && envelope(Xx), eO = other && envelope(other), eAll = envelope(all);
  const { soundOf } = require("./breakdown");
  const onsets = other ? soundOf(other, 0).onsets.map((o) => o[0]) : [];
  const loud = eO ? percentile(eO, 0.95, -100) : -100;
  const hits = onsets.filter((t) => peakAt(eO, t) >= Math.max(-60, loud - PROMINENT_DB));
  const marks = [0, ...hits, secs];
  const gapAt = marks.slice(1).reduce((best, t, i) => (t - marks[i] > best[1] - best[0] ? [marks[i], t] : best), [0, 0]);
  // (the beat grid from the music alone: a voice over a ducked bed fooled a mix-wide tempo on 3 of 4 reels, perception.js)
  let onBeat = null, beatChance = null, bpm = null;
  const beats = Mx && percentile(eM, 0.9, -100) > -60 ? beatsOf(music) : null;
  if (beats && hits.length) {
    const period = percentile(beats.slice(1).map((b, i) => b - beats[i]), 0.5, 0.5);
    onBeat = r2(hits.filter((t) => beats.some((b) => Math.abs(b - t) <= ON_BEAT_S)).length / hits.length);
    beatChance = r2(Math.min(1, (2 * ON_BEAT_S) / period));
    bpm = r1(60 / period);
  }
  let designed = null;
  if (Xx) {
    // (a sound starts where the effects come up DESIGNED_RISE dB from the 0.15 s before; its onsets within 0.3 s are its own
    // layers and tail)
    const ts = [];
    const topX = percentile(eX, 0.99, -100);
    const rise = (o) => peakAt(eX, o) - Math.min(...Array.from(eX.subarray(Math.max(0, Math.floor((o - 0.15) / STEP)), Math.max(1, Math.floor(o / STEP) + 1))));
    for (const o of soundOf(Xx, 0).onsets.map((x) => x[0])) if (peakAt(eX, o) > -60 && peakAt(eX, o) >= topX - 25 && rise(o) >= DESIGNED_RISE && !(ts.length && o - ts[ts.length - 1] < 0.3)) ts.push(o);
    const levels = ts.map((t) => ({ t: r2(t), db: r1(Math.min(40, peakAt(eX, t) - Math.max(peakAt(eV, t), peakAt(eM, t)))) }));
    designed = { n: levels.length, buried: levels.filter((l) => l.db <= BURIED_DB).length, levels };
  }
  const smooth = eO ? Float32Array.from(eO, (_, k) => { let a = 0, c = 0; for (let j = Math.max(0, k - 12); j <= Math.min(eO.length - 1, k + 12); j++) { a += 10 ** (eO[j] / 10); c++; } return 10 * Math.log10(a / c + 1e-10); }) : null;
  const builds = smooth ? buildsOf(smooth) : [];
  const musicEdits = [];
  if (eM) {
    // (against the music's median over the 0.5 s before: a hit decaying in a sparse stem is not a drop-out, the bed going is)
    const top = percentile(eM, 0.9, -100), back = Math.round(0.5 / STEP), hold = Math.round(0.3 / STEP);
    for (let k = back; k < eM.length - hold && k * STEP < secs - 0.5; k++) {
      const before = percentile(eM.subarray(k - back, k), 0.5);
      if (before < top - 10 || eM[k] > before - DROP_DB) continue;
      if (percentile(eM.subarray(k, k + hold), 0.5) <= before - DROP_DB) { musicEdits.push(r2(k * STEP)); k += 50; }
    }
  }
  const silences = under(eAll, percentile(eAll, 0.95, -100) - SILENT_DB, SILENT_S, 0.3);
  let voiceShare = 0;
  if (eV) {
    const on = Math.max(-55, percentile(eV, 0.95, -100) - 30), hang = Math.round(0.2 / STEP);
    let last = -Infinity, n = 0;
    eV.forEach((x, k) => { if (x > on) last = k; if (k - last <= hang) n++; });
    voiceShare = r2(Math.min(1, n / (secs / STEP)));
  }
  return {
    v: V, seconds: r2(secs), hits: hits.length, hitsPerSec: r2(hits.length / secs), gap: gapAt.map(r2), onBeat, beatChance, bpm, designed,
    builds: { n: builds.length, onCut: builds.filter((t) => cuts.some((c) => Math.abs(c - t) <= CUT_S)).length },
    musicEdits, silences, voiceShare,
  };
}

/**
 * The delivered file's loudness (ebur128, peak=true): { I (LUFS), TP (dBTP), LRA (LU) }, or null when it has no sound to
 * read.
 */
function master(file) {
  const r = spawnSync("ffmpeg", ["-hide_banner", "-nostats", "-i", file, "-map", "0:a:0", "-af", "ebur128=peak=true", "-f", "null", "-"], { encoding: "utf8", timeout: 5 * 60 * 1000, maxBuffer: 64 * 1024 * 1024, windowsHide: true });
  const s = String(r.stderr || "");
  const sum = s.slice(s.lastIndexOf("Summary:"));
  const num = (re) => { const x = Number((re.exec(sum) || [])[1]); return Number.isFinite(x) ? x : null; };
  const I = num(/I:\s+(-?[\d.]+) LUFS/), LRA = num(/LRA:\s+(-?[\d.]+) LU\b/), TP = num(/True peak:\s*\n\s*Peak:\s+(-?[\d.]+) dBFS/);
  return I === null ? null : { I, TP, LRA };
}

/**
 * A film's read from its Demucs stems (hearing.stemsOf's: drums, bass and other summed as its music, written beside them
 * once) and its picture: measure's, with its `master`. null when the stems are missing.
 */
function ofFilm(video, stems) {
  if (!stems || stems.missing || !fs.existsSync(stems.vocals)) return null;
  const music = path.join(path.dirname(stems.vocals), "music.wav");
  if (!fs.existsSync(music)) ffmpeg(["-i", stems.drums, "-i", stems.bass, "-i", stems.other, "-filter_complex", "amix=inputs=3:normalize=0", music]);
  const m = measure({ voice: stems.vocals, music, cuts: cutsOf(video) });
  return m && { ...m, master: master(video) };
}

/** A film's read written beside it (FILE in `dir`), or null: none, unreadable or of another version. */
function readOf(dir) {
  try { const j = JSON.parse(fs.readFileSync(path.join(dir, FILE), "utf8")); return j?.v === V ? j : null; } catch { return null; }
}

// ---- held to the references ---------------------------------------------------------------------------------

// The references a read is held to: this many, the closest.
const CLOSEST = 3;

/**
 * The CLOSEST measured references to `read` (library films with a sound.json: the gold shelf and the run's examples),
 * THE TARGET first (filmBar.target), then by lead (the voice's share) and length: [{ slug, ...read }].
 */
function references(read, { target = require("./filmBar").target()?.slug || null } = {}) {
  const pool = require("./library").videos().map((f) => ({ slug: f.slug, r: readOf(f.dir) })).filter((x) => x.r);
  const far = (r) => Math.abs(Math.log((r.seconds || 1) / (read.seconds || 1))) + 2 * Math.abs((r.voiceShare || 0) - (read.voiceShare || 0));
  return pool.sort((a, b) => (b.slug === target) - (a.slug === target) || far(a.r) - far(b.r)).slice(0, CLOSEST).map((x) => ({ slug: x.slug, ...x.r }));
}

/** One read's cells for the table, in its rows' order. */
function cells(r) {
  const pct = (x) => (x === null || x === undefined ? "not measured" : `${Math.round(x * 100)}%`);
  return [
    `${r.hitsPerSec}`,
    r.onBeat === null ? "no beat grid" : `${pct(r.onBeat)} (chance ${pct(r.beatChance)}, ${r.bpm} bpm)`,
    r.designed ? `${r.designed.buried} of ${r.designed.n}` : "not separable",
    `${r.builds.onCut} of ${r.builds.n}`,
    r.musicEdits.length ? r.musicEdits.join(", ") : "none",
    r.silences.length ? r.silences.map((s) => s.join("-")).join(", ") : "none",
    pct(r.voiceShare),
    r.master ? `${r.master.I} / ${r.master.TP} / ${r.master.LRA}` : "not measured",
  ];
}

/** A film's read in one line for its study (library.studyOf); "sound not measured" without one. */
function line(r) {
  if (!r) return "SOUND MEASURED: sound not measured (no sound.json: scripts/gold-naming.js reads it from its stems).";
  const [hits, beat, , builds, edits, silences, voice, loud] = cells(r);
  return `SOUND MEASURED (lib/soundRead.js, from its stems): ${hits} prominent hits a second; on the beat ${beat}; builds ending on a picture change ${builds}; music edits at ${edits}; silences ${silences}; voice share ${voice}; I/TP/LRA ${loud}.`;
}

module.exports = { measure, master, ofFilm, readOf, cutsOf, references, line, FILE, V };
