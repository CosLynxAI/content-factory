/**
 * The hook's audition. The first seconds decide whether a reel is watched, and a synthetic narrator reads the same
 * words differently every time (and one narrator very differently from another), so the opening is recorded as a
 * few takes across the narrators the treatment cast, each is measured (lib/voiceRead.js: how far it is from what its
 * lines' `perform` asked, how lively against the gold narrators, its pace) and the nearest opens the reel: its narrator reads the whole script, and the winning take is laid over
 * that read's own opening, cut in the silence after it, at the read's loudness (a creator's punch-in). The words are
 * the script's own, the audition its read.
 *
 * This module holds the audition's decisions and its audio edit; lib/voice.js records and hears the takes.
 */
const fs = require("fs");
const config = require("../config");
const { probe, activeLevel } = require("./util/media");
const { paceOf } = require("./timeline");

// A line that closes a sentence: a take of the hook ends where a read could, never mid-thought (a take alone would
// close a mid-thought line with a falling voice, and the read after it would go on from a voice that had stopped).
const CLOSES = /[.?!…]["'’”)\]]*$/;

/**
 * How many script lines the audition reads (`said`: each line's words, tags stripped): line 1 through the first that
 * closes a sentence, at most 3, when a line is left after them for the read to go on with; 0 when none is.
 */
function hookCount(said) {
  const k = said.slice(0, 3).findIndex((t) => CLOSES.test(String(t).trim()));
  return k >= 0 && k + 1 < said.length ? k + 1 : 0;
}

/** Each of `takes` takes as {voice}: the cast in turn, so every narrator cast is heard about as often. */
const takePlan = (cast, takes) => Array.from({ length: cast.length ? takes : 0 }, (_, i) => ({ voice: cast[i % cast.length] }));

// A hook said at the film's pace (config.js voice.pace, measured as node run.js timeline measures it: lib/timeline.js
// paceOf); each word a second outside it costs as a line's whole distance. The audition casts narrators, so the band is
// faceless narration's. Takes within TIE of the best tie: the director looks at their strips and picks (voice audition --pick).
const TIE = 0.1;

/**
 * Each take's score (`takes`: [{read: lib/voiceRead.js readVoice, words: its word timings}], one per take, null for a
 * take not read; lower is nearer): its lines' mean distance from their perform, a pitch range under the gold narrators'
 * 25th percentile (half a point a semitone), and a pace outside the band. { scores, best (0-based), ties: [the takes
 * within TIE of the best, best first] }; best -1 when no take was read.
 */
function rankTakes(takes) {
  const [lo, hi] = config.voice.pace.faceless;
  const scores = takes.map((t) => {
    const r = t?.read;
    if (!r) return Infinity;
    const d = r.lines.map((l) => l.distance).filter(Number.isFinite);
    const p25 = r.band?.pitchRange?.p25;
    const rate = paceOf(t.words);
    return (d.length ? d.reduce((a, b) => a + b, 0) / d.length : 0) + (p25 ? Math.max(0, p25 - r.film.pitchRange) / 2 : 0) + (rate ? Math.max(0, lo - rate, rate - hi) : 0);
  });
  const order = scores.map((s, i) => i).filter((i) => Number.isFinite(scores[i])).sort((a, b) => scores[a] - scores[b] || a - b);
  if (!order.length) return { scores, best: -1, ties: [] };
  return { scores: scores.map((s) => (Number.isFinite(s) ? Math.round(s * 100) / 100 : null)), best: order[0], ties: order.filter((i) => scores[i] - scores[order[0]] <= TIE) };
}

/**
 * Lays the winning hook take over the read's opening: `hook` and `read` are {file, words} (measured word timings),
 * `n` the hook's word count (its words in both), `out` the spliced wav. The take starts 0.1 s before its first word
 * (no dead air, no clipped onset) and ends `tail` after its last, the read goes on from its own last hook word's end
 * plus the rest of its gap, so the pause into the next line is the read's own; the take is brought to the read's
 * loudness for those words (within 6 dB), and both edges fade over a few milliseconds (lib/voice.js layClips, the voice's clips). Returns the read's words with
 * the take's timings for the hook and the rest moved to where they now fall; null when the timings cannot place it.
 */
function spliceHook({ hook, read, n, out }) {
  const h = hook.words.slice(0, n);
  const r = read.words;
  if (h.length !== n || r.length <= n || ![...h, r[n - 1], r[n]].every((w) => Number.isFinite(w?.start) && Number.isFinite(w?.end))) return null;
  const gap = Math.max(0, r[n].start - r[n - 1].end);
  const hookSeconds = probe(hook.file).seconds;
  const tail = Math.min(gap / 2, 0.3, Math.max(0, hookSeconds - h[n - 1].end));
  const from = Math.max(0, h[0].start - 0.1);
  const to = h[n - 1].end + tail;
  const resume = r[n - 1].end + tail;
  if (!(to > from) || !(resume < probe(read.file).seconds)) return null;
  let gain = 0;
  try {
    const want = activeLevel(read.file, { seconds: r[n - 1].end });
    const have = activeLevel(hook.file, { start: from, seconds: to - from });
    if (want !== null && have !== null) gain = Math.max(-6, Math.min(6, want - have));
  } catch { /* unmatched: the take as it was recorded */ }
  // (the same clip mechanism as the edit's voice gaps, lib/voice.js layClips: each edge faded, the two laid end to end)
  require("./voice").layClips([{ file: hook.file, from, to, at: 0, gain }, { file: read.file, from: resume, to: probe(read.file).seconds, at: to - from }], out);
  const shift = to - from - resume;
  const at = (w, d) => ({ ...w, start: Number((w.start + d).toFixed(3)), end: Number((w.end + d).toFixed(3)) });
  return [...h.map((w, i) => ({ ...at(w, -from), w: r[i].w })), ...r.slice(n).map((w) => at(w, shift))];
}

module.exports = { hookCount, takePlan, rankTakes, spliceHook };
