/**
 * The voice read: how a take is performed, measured here, from voice.wav and its word timings, and how it is heard: each
 * word Scribe's transcript heard otherwise (voiceAlign.markMisheard, `misheard` on the word) is a line's unclear word, what
 * a listener mishears too. A small YIN pitch tracker gives each 10 ms its pitch; with the words that gives, per line, the rate, the pitch
 * range in semitones, the level, the stressed words against the rest of their line and the pitch at the line's end, and
 * for the film the pitch range (p10-p90), the spread of the line rates and the pauses. The film is held beside the gold
 * narrators' band (library/craft/voice-band.json, measured by scripts/voice-band.js on the narrated gold reels): "flat"
 * is a pitch range or a rate spread under their 25th percentile, a measure the voice stage fixes (re-direct or re-cast)
 * before the build, never a verdict.
 *
 * Each line is also scored against its `perform` ({feel, intensity 1-5, stress}: the script segment's direction): its
 * distance is how far the take is from what the line asked (a stress word not leaned on, a line as lively as its
 * neighbours when its intensity is not, a word heard otherwise), which picks each sentence's take in a comp (lib/voice.js) and the hook's take
 * in the audition. A comp's seams are checked here too (seam: the level and pitch 100 ms either side).
 */
const fs = require("fs");
const path = require("path");
const { decodePcm, percentile, ffmpeg } = require("./util/media");
const { wordKey } = require("./voiceAlign");

const SR = 16000;
const HOP = SR / 100; // 10 ms
const WIN = 400; // YIN's integration window (25 ms)
const F_MIN = 70, F_MAX = 400;
const YIN_THRESHOLD = 0.15;
const BAND = path.join(require("./util/paths").LIBRARY_DIR, "craft", "voice-band.json");

const st = (f) => 12 * Math.log2(f / 55);
const median = (a) => percentile(a, 0.5, NaN);
const r2 = (x) => (Number.isFinite(x) ? Math.round(x * 100) / 100 : null);

/**
 * Pitch and level every 10 ms of `x` (mono floats at SR): { f0: Float32Array (Hz, 0 unvoiced), db: Float32Array (RMS
 * dBFS over the window) }. YIN (de Cheveigné and Kawahara 2002): the cumulative-mean-normalised difference, the first
 * dip under the threshold, refined by a parabola.
 */
function pitchTrack(x) {
  const tauMin = Math.floor(SR / F_MAX), tauMax = Math.ceil(SR / F_MIN);
  const n = Math.max(0, Math.floor((x.length - WIN - tauMax) / HOP) + 1);
  const f0 = new Float32Array(n), db = new Float32Array(n);
  const d = new Float64Array(tauMax + 1);
  for (let k = 0; k < n; k++) {
    const s = k * HOP;
    let e = 0;
    for (let j = 0; j < WIN; j++) e += x[s + j] * x[s + j];
    db[k] = 10 * Math.log10(1e-10 + e / WIN);
    if (db[k] < -50) continue;
    let run = 0, tau = -1;
    d[0] = 1;
    for (let t = 1; t <= tauMax; t++) {
      let acc = 0;
      for (let j = 0; j < WIN; j++) { const v = x[s + j] - x[s + j + t]; acc += v * v; }
      run += acc;
      d[t] = run > 0 ? (acc * t) / run : 1;
      if (t >= tauMin + 2 && tau < 0 && d[t - 1] < YIN_THRESHOLD && d[t - 1] <= d[t]) tau = t - 1;
    }
    if (tau < 0) continue;
    const a = d[tau - 1], b = d[tau], c = d[tau + 1];
    const den = a + c - 2 * b;
    const exact = den ? tau + (a - c) / (2 * den) : tau;
    f0[k] = SR / exact;
  }
  return { f0, db };
}

/** The frames [from, to) seconds cover. */
const span = (track, from, to) => {
  const a = Math.max(0, Math.floor(from * 100)), b = Math.min(track.f0.length, Math.ceil(to * 100));
  const pitch = [], level = [];
  for (let k = a; k < b; k++) { if (track.f0[k] > 0) pitch.push(st(track.f0[k])); if (track.db[k] > -50) level.push(track.db[k]); }
  return { pitch, level };
};
// (a level of the sounding frames: their mean energy, in dB)
const energyDb = (level) => (level.length ? 10 * Math.log10(level.reduce((s, v) => s + 10 ** (v / 10), 0) / level.length) : NaN);

/** The gold narrators' band ({pitchRange, rateSpread, longestGap: {p25, p50, p75}, n}), or null before it is measured. */
function band(file = BAND) {
  try { const b = JSON.parse(fs.readFileSync(file, "utf8")); return b?.pitchRange && b?.rateSpread ? b : null; } catch { return null; }
}

/** `say` names `word` (its stress), by word key. */
const stressIndex = (lineWords, stress) => {
  const keys = new Set((Array.isArray(stress) ? stress : [stress]).map((s) => wordKey(String(s || ""))).filter(Boolean));
  return lineWords.flatMap((w, i) => (keys.has(wordKey(w.w)) ? [i] : []));
};

/**
 * One line's read: its words' times (`words`), on the take's `track`. { rate, range, pitch, level, fall, stress: {word,
 * pitch, level, ok} | null, heard?: {words, misheard: [{w, as}]} (when `heard`: the take was heard back) }: the stressed
 * word's pitch and level against the median of the line's other words.
 */
function lineRead(track, words, stress, heard = false) {
  const first = words[0], last = words[words.length - 1];
  const all = span(track, first.start, last.end);
  const per = words.map((w) => { const s = span(track, w.start, w.end); return { pitch: median(s.pitch), level: energyDb(s.level) }; });
  const seconds = Math.max(0.2, last.end - first.start);
  // (the last voiced frames of the line, at most 6 (60 ms), from its last word: word ends are often unvoiced consonants)
  const tail = span(track, Math.max(first.start, last.start), last.end + 0.05).pitch.slice(-6);
  const out = {
    words: words.length,
    rate: words.length / seconds,
    range: all.pitch.length > 4 ? percentile(all.pitch, 0.9) - percentile(all.pitch, 0.1) : NaN,
    pitch: median(all.pitch),
    level: energyDb(all.level),
    // (the line's last voiced frames against its median: a statement falls, a question holds or rises)
    fall: tail.length ? median(tail) - median(all.pitch) : NaN,
    stress: null,
  };
  // (the listen, on a take Scribe heard back: each word it heard otherwise, with what it heard)
  if (heard) out.heard = { words: words.length, misheard: words.filter((w) => typeof w.misheard === "string").map((w) => ({ w: w.w, as: w.misheard })) };
  const at = stressIndex(words, stress);
  if (at.length) {
    const rest = per.filter((_, i) => !at.includes(i));
    const p = median(at.map((i) => per[i].pitch).filter(Number.isFinite)), l = Math.max(...at.map((i) => per[i].level).filter(Number.isFinite));
    const dPitch = p - median(rest.map((x) => x.pitch).filter(Number.isFinite));
    const dLevel = l - median(rest.map((x) => x.level).filter(Number.isFinite));
    out.stress = { word: at.map((i) => words[i].w).join(" "), pitch: r2(dPitch), level: r2(dLevel), ok: dPitch > 0.5 || dLevel > 1 };
  }
  return out;
}

/**
 * Each line's distance from its `perform` (0 is what it asked): a stress word not leaned on (up to 1), the line's
 * liveliness (its level and pitch range against the film's lines' mean, in units of 3 dB and 3 st) against its intensity's place
 * among the film's lines (up to 2), a question that falls like a statement (0.5), and a word heard otherwise (0.5 each, up to 1).
 */
function distances(lines, performs, says) {
  const ints = performs.map((p) => Number(p?.intensity)).filter((i) => i >= 1 && i <= 5);
  const meanInt = ints.length ? ints.reduce((a, b) => a + b, 0) / ints.length : 3;
  const mean = (v) => (v.length ? v.reduce((x, y) => x + y, 0) / v.length : NaN);
  const lv = mean(lines.map((l) => l.level).filter(Number.isFinite)), rg = mean(lines.map((l) => l.range).filter(Number.isFinite));
  return lines.map((l, i) => {
    const p = performs[i] || {};
    let d = 0;
    if (l.stress && !l.stress.ok) d += Math.min(1, Math.max(0, 0.5 - (l.stress.pitch ?? 0)) / 2 + Math.max(0, 1 - (l.stress.level ?? 0)) / 2);
    const int = Number(p.intensity);
    if (int >= 1 && int <= 5 && Number.isFinite(l.level) && Number.isFinite(l.range)) {
      const lively = ((l.level - lv) / 3 + (l.range - rg) / 3) / 2;
      d += Math.min(2, Math.abs(lively - (int - meanInt) / 2));
    }
    if (/\?["'’”)\]]*\s*$/.test(String(says[i] || "")) && l.fall < -1.5) d += 0.5;
    if (l.heard?.misheard.length) d += Math.min(1, l.heard.misheard.length / 2);
    return r2(d);
  });
}

/**
 * The read of a take: `file` (its wav) and `words` ([{w, start, end, scene}]: the manifest's), `lines` ([{scene, say,
 * perform}], the script). { film: {pitchRange, rate, rateSpread, longestGap, gaps, flat, why}, lines: [{scene, rate,
 * range, level, fall, stress, distance, gapBefore, heard?}], band } — the numbers rounded for the table and voice.json.
 * `heard`: the words were heard back by Scribe (their `misheard` marks are the listen; unheard, a line has no `heard`).
 */
function readVoice(file, words, lines = [], { from = 0, seconds = 0, gold = band(), heard = false } = {}) {
  const x = decodePcm(file, { start: from, seconds, sr: SR });
  return readPcm(x, words.map((w) => ({ ...w, start: w.start - from, end: w.end - from })), lines, gold, heard);
}

const PHRASE_GAP = 0.35;
/** `words` cut into phrases at a pause of PHRASE_GAP or a word that ends a sentence. */
function phrases(words) {
  const out = [];
  let cur = [];
  words.forEach((w, i) => {
    cur.push(w);
    const next = words[i + 1];
    if (!next || next.start - w.end >= PHRASE_GAP || /[.?!…]["'’”)\]]*$/.test(w.w)) { out.push(cur); cur = []; }
  });
  return out;
}

function readPcm(x, words, lines, gold, heard = false) {
  const track = pitchTrack(x);
  const timed = words.filter((w) => Number.isFinite(w.start) && Number.isFinite(w.end) && w.end > w.start);
  const scenes = lines.length ? lines : [...new Set(timed.map((w) => w.scene))].map((scene) => ({ scene }));
  const read = scenes.map((l) => {
    const mine = timed.filter((w) => w.scene === l.scene);
    return mine.length ? { scene: l.scene, ...lineRead(track, mine, l.perform?.stress, heard), first: mine[0].start, last: mine[mine.length - 1].end } : null;
  });
  const kept = read.map((r, i) => [r, scenes[i]]).filter(([r]) => r);
  const dist = distances(kept.map(([r]) => r), kept.map(([, l]) => l.perform), kept.map(([, l]) => l.say));
  const gaps = [];
  for (let i = 1; i < timed.length; i++) gaps.push(timed[i].start - timed[i - 1].end);
  const voiced = [];
  for (const f of track.f0) if (f > 0) voiced.push(st(f));
  // (the film's pace is read per phrase, a run of words between pauses of PHRASE_GAP or a sentence's end: the same unit on
  // our takes and on the gold narrators, whose lines no script names)
  const rates = phrases(timed).filter((p) => p.length >= 3).map((p) => p.length / Math.max(0.2, p[p.length - 1].end - p[0].start));
  const mean = rates.length ? rates.reduce((a, b) => a + b, 0) / rates.length : 0;
  const rateSpread = rates.length > 1 ? Math.sqrt(rates.reduce((a, r) => a + (r - mean) ** 2, 0) / rates.length) : 0;
  const pitchRange = voiced.length > 10 ? percentile(voiced, 0.9) - percentile(voiced, 0.1) : 0;
  const film = { pitchRange: r2(pitchRange), rate: r2(mean), rateSpread: r2(rateSpread), longestGap: r2(Math.max(0, ...gaps)), pauses: gaps.filter((g) => g >= 0.25).length };
  const why = [];
  if (gold && pitchRange < gold.pitchRange.p25) why.push(`pitch range ${film.pitchRange} st, under the gold narrators' 25th percentile (${gold.pitchRange.p25} st)`);
  if (gold && rates.length > 1 && rateSpread < gold.rateSpread.p25) why.push(`rate spread ${film.rateSpread} words/s between phrases, under the gold narrators' 25th percentile (${gold.rateSpread.p25})`);
  return {
    film: { ...film, flat: why.length > 0, why },
    lines: kept.map(([r], i) => ({ scene: r.scene, rate: r2(r.rate), range: r2(r.range), level: r2(r.level), fall: r2(r.fall), stress: r.stress, distance: dist[i], gapBefore: i ? r2(r.first - kept[i - 1][0].last) : null, ...(r.heard ? { heard: r.heard } : {}) })),
    band: gold ? { pitchRange: gold.pitchRange, rateSpread: gold.rateSpread, longestGap: gold.longestGap, n: gold.n } : null,
  };
}

/**
 * A comp's seam (lib/voice.js comp): where take `b` starts a sentence at `tb` against where take `a`, the take it cuts
 * away from, would have started it at `ta`: the level (dB, `gain` dB added to b's) and median pitch (st) of the 100 ms
 * from each onset. { level, pitch, ok } with the jumps absolute (NaN where a side is unvoiced); ok under 1.5 dB and 2 st.
 */
function seam(a, ta, b, tb, gain = 0) {
  const side = (file, t) => {
    const x = decodePcm(file, { start: Math.max(0, t), seconds: 0.1 + (WIN + SR / F_MIN) / SR, sr: SR });
    const s = span(pitchTrack(x), 0, 0.1);
    return { level: energyDb(s.level), pitch: median(s.pitch) };
  };
  const p = side(a, ta), q = side(b, tb);
  const level = Math.abs(p.level - (q.level + gain)), pitch = Math.abs(p.pitch - q.pitch);
  return { level: r2(level), pitch: r2(pitch), ok: !(level >= 1.5) && !(pitch >= 2) };
}

/** A take's spectrogram strip (`out`, a png) for the director to look at where the measure cannot choose: an audition's tied takes. */
function strip(file, out) {
  ffmpeg(["-i", file, "-lavfi", "showspectrumpic=s=1200x320:legend=0:fscale=log:color=intensity", out], { timeoutMs: 60000 });
  return out;
}

/** The read as one table a judge or the audition reads: the film against the band, then a row a line. */
function table(r) {
  if (!r) return "";
  const b = r.band;
  const head = `VOICE READ (measured: pitch in semitones, rate in words a second${b ? `; the gold narrators' p25-p75 beside it, ${b.n} reels` : ""})`;
  const f = r.film;
  const row = (k, v, bb) => `- ${k}: ${v}${bb ? ` (gold ${bb.p25}-${bb.p75})` : ""}`;
  const heard = (l) => (!l.heard ? "" : l.heard.misheard.length ? `; HEARD OTHERWISE: ${l.heard.misheard.map((m) => `"${m.w}" as "${m.as}"`).join(", ")}` : `; heard clear`);
  const unclear = r.lines.filter((l) => l.heard?.misheard.length).map((l) => l.scene);
  return [
    head,
    row("pitch range p10-p90", f.pitchRange, b?.pitchRange),
    row("rate spread between phrases", f.rateSpread, b?.rateSpread),
    row("longest pause", `${f.longestGap} s`, b?.longestGap),
    `- rate ${f.rate}, pauses of 0.25 s or more: ${f.pauses}${f.flat ? `; FLAT: ${f.why.join("; ")}` : ""}`,
    ...r.lines.map((l) => `- line ${l.scene}: ${l.rate} w/s, range ${l.range} st, level ${l.level} dB, end ${l.fall} st${l.stress ? `, stress "${l.stress.word}" ${l.stress.pitch >= 0 ? "+" : ""}${l.stress.pitch} st ${l.stress.level >= 0 ? "+" : ""}${l.stress.level} dB${l.stress.ok ? "" : " (not leaned on)"}` : ""}, distance ${l.distance}${heard(l)}`),
    ...(unclear.length ? [`UNCLEAR line${unclear.length > 1 ? "s" : ""} ${unclear.join(", ")}: Scribe heard words otherwise, as a listener may. A name heard in another spelling is fine; else rewrite the line for the ear (words a person says aloud, no written-only phrasing) and take again`] : []),
  ].join("\n");
}

module.exports = { readVoice, readPcm, pitchTrack, seam, strip, table, band, distances, SR, BAND };
