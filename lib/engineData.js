/**
 * The film engine's data for one reel (factory/engine, built on P(doom)'s engine): what it reads
 * from public/data/ where P(doom) read its song's analysis.
 *  - lyrics.json: the narration as lines (sentences, never across script lines) of word-timed words,
 *    from voice.json, so a scene finds its words by content (ly.get("sold out")) and types them
 *    exactly as they are said.
 *  - audio.json: P(doom)'s shape: the music section's beat grid, bars and drop; every script line
 *    as a section s1..sN (sectionsOf: a silent line too); 100 fps envelopes (rms, low, mid, high
 *    of the music; vocal = the narration) and onsets (kick, snare, hat from the music's bands;
 *    vocal = every spoken word), so scenes pulse on the kick and react to the voice.
 */
const { decodePcm, percentile } = require("./util/media");

const ENV_FPS = 100;
const SR = 24000;
const HOP = SR / ENV_FPS;
const r3 = (x) => Math.round(x * 1000) / 1000;

/**
 * P(doom)'s envelope: RMS over a 46 ms window every 10 ms, one-pole smoothed (10 ms attack, 90 ms
 * release), divided by its own 99th percentile and clipped to 0..1. `frames` long (zeros past the end).
 */
function envelope(x, frames) {
  const sq = new Float64Array(x.length + 1);
  for (let i = 0; i < x.length; i++) sq[i + 1] = sq[i] + x[i] * x[i];
  const half = Math.round(0.023 * SR);
  const out = new Float32Array(frames);
  const att = Math.exp(-1 / (ENV_FPS * 0.01));
  const rel = Math.exp(-1 / (ENV_FPS * 0.09));
  let y = 0;
  for (let i = 0; i < frames; i++) {
    const c = Math.round(i * HOP);
    const a = Math.max(0, c - half), b = Math.min(x.length, c + half);
    const v = b > a ? Math.sqrt((sq[b] - sq[a]) / (b - a)) : 0;
    const k = v > y ? att : rel;
    y = k * y + (1 - k) * v;
    out[i] = y;
  }
  const p = percentile(out, 0.99) || 1;
  for (let i = 0; i < frames; i++) out[i] = Math.min(1, out[i] / p);
  return out;
}

/** Onsets [time, strength 0..1] where an envelope rises sharply, at least `gap` s apart. */
function onsetsOf(env, gap) {
  const rise = new Float32Array(env.length);
  for (let i = 2; i < env.length; i++) rise[i] = Math.max(0, env[i] - env[i - 2]);
  const mean = rise.reduce((a, v) => a + v, 0) / (rise.length || 1);
  const sd = Math.sqrt(rise.reduce((a, v) => a + (v - mean) ** 2, 0) / (rise.length || 1));
  const thr = mean + 1.5 * sd;
  const top = percentile(rise, 0.995) || 1;
  const out = [];
  const w = Math.max(1, Math.round(gap * ENV_FPS / 2));
  for (let i = 1; i < rise.length - 1; i++) {
    if (rise[i] < thr) continue;
    let peak = true;
    for (let j = Math.max(0, i - w); j <= Math.min(rise.length - 1, i + w); j++) if (rise[j] > rise[i] || (rise[j] === rise[i] && j < i)) { peak = false; break; }
    if (!peak) continue;
    if (out.length && i / ENV_FPS - out[out.length - 1][0] < gap) continue;
    out.push([r3(i / ENV_FPS), Math.round(Math.min(1, rise[i] / top) * 100) / 100]);
  }
  return out;
}

const round3 = (a) => Array.from(a, (v) => Math.round(v * 1000) / 1000);

/** The narration as lines of timed words: a line ends at a sentence's end or where a script line changes. */
function lyricsJson(voice) {
  const lines = [];
  let cur = null;
  for (const w of voice.words || []) {
    if (!cur || cur.scene !== w.scene) { cur = { scene: w.scene, words: [] }; lines.push(cur); }
    cur.words.push({ w: w.w, start: r3(w.start), end: r3(Math.max(w.end, w.start + 0.02)) });
    if (/[.!?…]["”’)\]]*$/.test(w.w)) cur = null;
  }
  return { lines: lines.filter((l) => l.words.length).map((l) => ({ text: l.words.map((x) => x.w).join(" "), start: l.words[0].start, end: l.words[l.words.length - 1].end, scene: l.scene, words: l.words })) };
}

/**
 * Every script line as a section s1..sN, contiguous from 0 to the film's end, so the edit's
 * sceneCut(n) finds each one. A voiced line starts at its first spoken word (s1 at 0); a silent line
 * (no voiceover: the voice manifest has no window for it) starts where the speech before it ends, and
 * a run of silent lines shares the gap up to the next voiced start (or the film's end) evenly.
 * `voiceScenes` are the manifest's [{scene, start, end}] (line numbers 1-based, in script order);
 * `count` the number of script lines (lines past the last voiced one are known only from it).
 * Without any line: one section "all".
 */
function sectionsOf(voiceScenes, count, seconds) {
  const end = Math.max(0, Number(seconds) || 0);
  const at = (x) => Math.min(end, Math.max(0, x));
  const voiced = new Map();
  for (const s of voiceScenes || []) {
    if (Number.isInteger(s?.scene) && s.scene >= 1 && Number.isFinite(s.start) && !voiced.has(s.scene)) voiced.set(s.scene, s);
  }
  const n = Math.max(Number.isInteger(count) && count > 0 ? count : 0, ...voiced.keys(), 0);
  if (!n) return [{ name: "all", start: 0, end: r3(end) }];
  const starts = new Array(n + 1);
  for (const [i, v] of voiced) if (i <= n) starts[i] = i === 1 ? 0 : at(v.start);
  for (let i = 1; i <= n;) {
    if (starts[i] !== undefined) { i++; continue; }
    let j = i;
    while (j <= n && starts[j] === undefined) j++;
    // silent lines i..j-1: from the end of the speech before them (line 1 from 0) to the next voiced start
    const to = j <= n ? starts[j] : end;
    const prev = voiced.get(i - 1);
    const from = i === 1 ? 0 : Math.min(to, Math.max(starts[i - 1], prev && Number.isFinite(prev.end) ? at(prev.end) : starts[i - 1]));
    for (let k = i; k < j; k++) starts[k] = from + ((to - from) * (k - i)) / (j - i);
    i = j;
  }
  for (let i = 2; i <= n; i++) starts[i] = Math.max(starts[i], starts[i - 1]);
  return Array.from({ length: n }, (_, k) => ({ name: `s${k + 1}`, start: r3(starts[k + 1]), end: r3(k + 1 < n ? starts[k + 2] : end) }));
}

/**
 * An unnarrated film's lines as sections s1..sN (`lineBeats`: each line's whole beats, 4 a bar): s1 from 0, each
 * later line from the downbeat its bars reach (its beats' time at `bpm` when the music has no bar there), the last
 * to the film's end.
 */
function barSections(lineBeats, downbeats, bpm, seconds) {
  let beats = 0;
  const starts = lineBeats.map((b) => {
    const at = beats === 0 ? 0 : beats % 4 === 0 && Number.isFinite(downbeats[beats / 4]) ? downbeats[beats / 4] : (beats * 60) / bpm;
    beats += Number(b) || 0;
    return Math.min(seconds, at);
  });
  return starts.map((s, k) => ({ name: `s${k + 1}`, start: r3(s), end: r3(k + 1 < starts.length ? starts[k + 1] : seconds) }));
}

/**
 * audio.json for a reel of `seconds`: `music` is {track: {file}, plan} (music.planWindow) or null,
 * `voice` the voice manifest (file, words, scenes), `sceneCount` the number of script lines (every one
 * gets a section, the silent ones too: sectionsOf; an unnarrated film's `lineBeats` put each on its bars: barSections).
 */
function audioJson({ seconds, music = null, voice = null, sceneCount = 0, lineBeats = null }) {
  const frames = Math.ceil(seconds * ENV_FPS) + 1;
  const plan = music?.plan || null;
  const bpm = plan?.bpm > 0 ? plan.bpm : 120;
  const beats = plan?.beats?.length ? plan.beats : Array.from({ length: Math.ceil((seconds * bpm) / 60) }, (_, i) => r3((i * 60) / bpm));
  const downbeats = plan?.bars?.length ? plan.bars : beats.filter((_, i) => i % 4 === 0);
  const zero = () => new Float32Array(frames);
  let rms = zero(), low = zero(), mid = zero(), high = zero(), snareBand = zero();
  // (a file that will not decode gives flat envelopes, but says so: analyzed silence stays zeros with no flag,
  // unavailable analysis is named in decodeFailures so audio-reactive scenes and checks can tell them apart)
  const failed = [];
  const env = (file, o, band) => { try { return envelope(decodePcm(file, { ...o, sr: SR }), frames); } catch (e) { failed.push(`${band}: ${String(e?.message || e).slice(0, 120)}`); return zero(); } };
  if (music?.track?.file && plan) {
    const at = { start: plan.start, seconds };
    rms = env(music.track.file, at, "music rms");
    low = env(music.track.file, { ...at, filter: "lowpass=f=150,lowpass=f=150" }, "music low");
    mid = env(music.track.file, { ...at, filter: "highpass=f=150,lowpass=f=2000" }, "music mid");
    high = env(music.track.file, { ...at, filter: "highpass=f=4000,highpass=f=4000" }, "music high");
    snareBand = env(music.track.file, { ...at, filter: "highpass=f=1500,lowpass=f=5000" }, "music snare");
  }
  const vocal = voice?.file ? env(voice.file, { seconds }, "voice") : zero();
  const sections = !voice && lineBeats?.length ? barSections(lineBeats, downbeats, bpm, seconds) : sectionsOf(voice?.scenes, sceneCount, seconds);
  return {
    duration: r3(seconds),
    bpm,
    beat_period: r3(60 / bpm),
    time_signature: 4,
    beats,
    downbeats,
    // (a track with no clear pulse: no cut is snapped to these beats)
    grid: plan?.loose ? "loose" : "tight",
    sections,
    drop: plan?.dropAt ?? null,
    fps: ENV_FPS,
    rms: round3(rms), low: round3(low), mid: round3(mid), high: round3(high),
    vocal: round3(vocal), drums: round3(low.map((v, i) => Math.max(v, high[i]))), bass: round3(low), other: round3(mid),
    ...(failed.length ? { decodeFailures: failed } : {}),
    onsets: {
      kick: onsetsOf(low, 0.12),
      snare: onsetsOf(snareBand, 0.12),
      hat: onsetsOf(high, 0.06),
      vocal: (voice?.words || []).map((w) => [r3(w.start), 1]),
    },
    notes: "Built by lib/engineData.js for one reel: beats, bars and the drop from the chosen music section (film seconds); sections s1..sN are every script line, contiguous: a voiced line from its first spoken word (s1 from 0), a silent one from where the speech before it ends (a run of silent lines shares that gap), an unnarrated film's lines on the downbeats their bars reach; envelopes 100 fps, 46 ms RMS, 10/90 ms smoothing, each divided by its 99th percentile (low < 150 Hz, mid 150-2000 Hz, high > 4 kHz of the music; vocal = the narration); onsets from band envelope rises (kick < 150 Hz, snare 1.5-5 kHz, hat > 4 kHz), vocal = every spoken word's start.",
  };
}

module.exports = { lyricsJson, audioJson, sectionsOf };
