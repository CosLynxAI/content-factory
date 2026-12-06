/**
 * The film's timeline (node run.js timeline): the job's voice take (voice.json, voice.wav) and its storyboard's lines
 * and beats made into the clock every page, the film's frames and the mix share, timeline/timeline.json, and the read
 * they play to, timeline/guide.wav, both in the workspace.
 *
 *   - each pause of MIN_CUT or more closes, cut out of its middle (the cut lands inside the silence, every kept stretch
 *     fades in and out over a few milliseconds): to LINE_GAP between lines and after a sentence's end, WORD_GAP inside a
 *     sentence; a pause is never opened. The take's longest pauses after a line, a sentence or a comma (one a 10 s of
 *     read) keep their own length up to HOLD: the narrator's breath (gold holds about one pause of 0.3 s or more a 10 s,
 *     its longest ~0.6 s; every pause at 0.25 s reads as a metronome), never counted in the pace;
 *   - the read is time-stretched (pitch kept) into its kind's pace band (config.js voice.pace), within TEMPO;
 *   - a speaker's own read (voice.json `aroll`, lib/inputs.js) is never stretched, and cut with its picture: a pause
 *     closes only where it takes JUMP or more out, on whole frames, and the A-roll is written cut the same way on the
 *     film's clock (public/media/aroll.mp4), timeline.json `aroll` naming it and the film seconds where it jumps;
 *   - beats are cut at whole frames, in the pause before each beat's first word, and the film runs `tail` past the last word.
 *
 *   plan({voice, storyboard, band, tail})  the timeline and the audio edit, no file touched; a storyboard it cannot cut is refused
 *   paceOf(words)                          words a second over the read, its pauses closed as the timeline closes them
 *   paceBand(form)                         the pace band of a film of `form` (lib/forms.js)
 *   talkOf(lines, words, tail)             how the script talks, a report never a refusal (no band is gold's bar)
 */
const fs = require("fs");
const path = require("path");
const config = require("../config");
const { ffmpeg } = require("./util/media");
const { wordKey } = require("./voiceAlign");

const USAGE = "";
const FPS = 30;
// (the read starts LEAD before its first word and its audio ends END after its last, as take 6's did)
const LEAD = 0.1, END = 0.12, TAIL = 1;
const MIN_CUT = 0.18, LINE_GAP = 0.25, WORD_GAP = 0.11, HOLD = 0.6;
// (a stretch past these is heard as one: a read the band needs more of is taken again, never stretched further)
const TEMPO = [0.9, 1.12];
// (a speaker's own read cuts its picture too: a pause closes only where it takes this much out, a jump cut; a shorter
// trim skips a few frames of the face, a twitch. Never stretched: a filmed face at another speed is seen)
const JUMP = 0.3;
const SENTENCE = /[.?!…]["'’”)\]]*$/;

const refuse = (msg) => Object.assign(new Error(msg), { refused: true });
const r3 = (x) => Math.round(x * 1000) / 1000;

/**
 * The stretches cut out of the read, [{a, b}] in its own seconds: the middle of each pause it closes. `held`: indices of
 * the words whose pause before them keeps its own length up to HOLD (holdsOf).
 */
function cutsOf(words, held = new Set(), jump = 0) {
  const cuts = [];
  for (let i = 1; i < words.length; i++) {
    const a = words[i - 1].end, b = words[i].start;
    const keep = held.has(i) ? Math.min(b - a, HOLD) : words[i].scene !== words[i - 1].scene || SENTENCE.test(words[i - 1].w) ? LINE_GAP : WORD_GAP;
    if (b - a < MIN_CUT || b - a <= keep || b - a - keep < jump) continue;
    cuts.push({ a: a + keep / 2, b: b - keep / 2 });
  }
  return cuts;
}

/** The words (indices) whose pause before is a line's, a sentence's or a comma's and over LINE_GAP, the take's longest, one a 10 s of read: a Set. */
function holdsOf(words) {
  const gap = (i) => words[i].start - words[i - 1].end;
  const n = Math.max(1, Math.round((words[words.length - 1].end - words[0].start) / 10));
  const ok = words.map((_, i) => i).filter((i) => i > 0 && gap(i) > LINE_GAP && (words[i].scene !== words[i - 1].scene || /[.?!…,;:—]["'’”)\]]*$/.test(words[i - 1].w)));
  return new Set(ok.sort((x, y) => gap(y) - gap(x)).slice(0, n));
}

/** The seconds the held pauses (`held`) keep past LINE_GAP. */
const heldExtra = (words, held) => [...held].reduce((s, i) => s + Math.max(0, Math.min(words[i].start - words[i - 1].end, HOLD) - LINE_GAP), 0);

/** Words a second over `words` (first word's start to last word's end), their pauses closed as cutsOf closes them, a held pause as a line's; 0 for none. */
function paceOf(words, held = new Set(), jump = 0) {
  if (!words?.length) return 0;
  const span = words[words.length - 1].end - words[0].start - cutsOf(words, held, jump).reduce((s, c) => s + c.b - c.a, 0) - heldExtra(words, held);
  return span > 0 ? words.length / span : 0;
}

/** The pace band of a film of `form`: on camera when a person in the footage speaks it (voice "speaker"), else faceless narration. */
const paceBand = (form) => config.voice.pace[form?.voice === "speaker" ? "camera" : "faceless"];

/** The stretch that brings `pace` into the middle half of `band` ([lo, hi]), held inside TEMPO. */
function tempoFor(pace, [lo, hi]) {
  const inset = (hi - lo) / 4;
  const want = Math.min(hi - inset, Math.max(lo + inset, pace));
  return r3(Math.min(TEMPO[1], Math.max(TEMPO[0], want / pace)));
}

/**
 * Where each beat starts: [{id, at}] with `at` the index of its first word in `words`, from the storyboard's voiced
 * scenes (`beat`, and `beatFrom` for a beat that starts inside its line). Refused: a voiced scene with no beat, a beat
 * that comes back after another, a beatFrom the line does not say or that starts no new beat.
 */
function beatStarts(words, scenes) {
  const starts = [], lineOf = (i) => scenes[i - 1] || {};
  const voiced = [...new Set(words.map((w) => w.scene))];
  const none = voiced.filter((n) => typeof lineOf(n).beat !== "string" || !lineOf(n).beat.trim()).map((n) => lineOf(n).id || `scene ${n}`);
  if (none.length) throw refuse(`every voiced scene in storyboard.json names its beat ("beat": "<id>"); these do not: ${none.join(", ")}`);
  // (a beat's page is hf/<its id in lower case>/, which the render gate names in a-z, 0-9 and dashes; film is the whole-film page)
  const bad = [...new Set(voiced.map((n) => lineOf(n).beat))].filter((b) => !/^[a-z0-9][a-z0-9-]{0,40}$/.test(b.toLowerCase()) || b.toLowerCase() === "film");
  if (bad.length) throw refuse(`a beat id is letters, digits and dashes, at most 41, and never film (its page is hf/<id in lower case>/): ${bad.join(", ")}`);
  for (const n of voiced) {
    const { id, beat, beatFrom } = lineOf(n), name = id || `scene ${n}`;
    const first = words.findIndex((w) => w.scene === n);
    const cur = starts[starts.length - 1]?.id;
    if (beat === cur) {
      if (beatFrom !== undefined) throw refuse(`${name}: beatFrom starts a new beat, but its beat ${beat} is already the line before's`);
      continue;
    }
    if (starts.some((s) => s.id === beat)) throw refuse(`${name}: beat ${beat} comes back after ${cur}; a beat is one run of lines`);
    let at = first;
    if (beatFrom !== undefined) {
      if (!starts.length) throw refuse(`${name}: beatFrom on the first line: there is no beat before it to keep its first words`);
      at = words.findIndex((w, i) => i > first && w.scene === n && wordKey(w.w) === wordKey(String(beatFrom)));
      if (at < 0) throw refuse(`${name}: beatFrom "${beatFrom}" is not one of its line's words after the first, as the take says them`);
    }
    starts.push({ id: beat, at });
  }
  return starts;
}

/** Marks `key` on each run of `line`'s words that says `phrase`, word by word as wordKey reads them. */
function markKey(line, phrase) {
  const k = String(phrase).split(/\s+/).map(wordKey).filter(Boolean);
  for (let i = 0; k.length && i + k.length <= line.length; i++) if (k.every((x, j) => wordKey(line[i + j].w) === x)) k.forEach((_, j) => { line[i + j].key = true; });
}

/**
 * The timeline of take `voice` (voice.json) on `storyboard` at pace `band`, the film running `tail` past the last word:
 * { timeline, keeps: [[from, to]] (the read's stretches kept, its own seconds), pace: {read, film} } (read: before the
 * stretch, film: after).
 */
function plan({ voice, storyboard, band, tail = TAIL }) {
  const W = voice?.words || [];
  if (!W.length) throw refuse("voice.json has no words: node run.js voice take first");
  if (voice.approximate) throw refuse("the take's word times are estimated (approximate: true): the cuts would clip words; take it again with the take heard back");
  const scenes = storyboard?.scenes || [];
  const starts = beatStarts(W, scenes);
  const held = holdsOf(W);
  // (a speaker's own read, lib/inputs.js: its A-roll is cut where its sound is, on whole frames, JUMP or more at a time)
  const own = Boolean(voice.aroll), jump = own ? JUMP : 0, fr = (x) => (own ? Math.round(x * FPS) / FPS : x);
  const cuts = cutsOf(W, held, jump).map((c) => ({ a: fr(c.a), b: fr(c.b) }));
  const start = fr(Math.max(0, W[0].start - LEAD)), end = fr(W[W.length - 1].end + END);
  const keeps = [];
  let t = start;
  for (const c of cuts) { keeps.push([t, c.a]); t = c.b; }
  keeps.push([t, end]);
  const read = paceOf(W, held, jump), tempo = own ? 1 : tempoFor(read, band);
  const removed = (x) => cuts.reduce((s, c) => s + (x >= c.b ? c.b - c.a : x > c.a ? x - c.a : 0), 0);
  const map = (x) => r3((x - start - removed(x)) / tempo);
  const idOf = (n) => scenes[n - 1]?.id || `scene-${n}`;
  const words = W.map((w) => ({ w: w.w, start: map(w.start), end: map(w.end), line: idOf(w.scene) }));
  // (the voice's stressed phrases, `perform.stress`, marked on their words: the caption's .hf-cw.key)
  scenes.forEach((sc, i) => { const mine = words.filter((w) => w.line === idOf(i + 1)); for (const p of sc?.perform?.stress || []) markKey(mine, p); });
  // (frames first, so every beat holds a whole number of them and they add up to the film exactly)
  const total = Math.round((words[words.length - 1].end + tail) * FPS);
  const cutsAt = [...starts.slice(1).map((s) => Math.round(((words[s.at - 1].end + words[s.at].start) / 2) * FPS)), total];
  const beats = starts.map((s, i) => {
    const f0 = i ? cutsAt[i - 1] : 0, f1 = cutsAt[i];
    if (f1 <= f0) throw refuse(`beat ${s.id} holds no frame: its words are under a frame from the beat before`);
    const upto = i + 1 < starts.length ? starts[i + 1].at : words.length;
    return { id: s.id, start: f0 / FPS, end: f1 / FPS, frames: f1 - f0, lines: [...new Set(words.slice(s.at, upto).map((w) => w.line))] };
  });
  const lines = [...new Set(W.map((w) => w.scene))].map((n) => {
    const mine = words.filter((w) => w.line === idOf(n));
    const said = (voice.scenes || []).find((s) => s.scene === n)?.text || mine.map((w) => w.w).join(" ");
    return { id: idOf(n), text: said, start: mine[0].start, end: mine[mine.length - 1].end, beat: scenes[n - 1].beat };
  });
  const film = words.length / (words[words.length - 1].end - words[0].start - heldExtra(W, held) / tempo);
  // (where the A-roll's picture jumps, film seconds: each closed pause and each join of the speaker's lines, voice.json cuts)
  const jumps = own ? [...new Set([...cuts.map((c) => c.a), ...(voice.cuts || []).slice(1).map((c) => c.at)].map((x) => Math.round(map(x) * FPS)))].sort((a, b) => a - b).filter((f, i, all) => f > 0 && f - (all[i - 1] ?? -2) > 1).map((f) => r3(f / FPS)) : null;
  return { timeline: { fps: FPS, seconds: total / FPS, narrator: voice.voice || "", tempo, beats, lines, words, ...(own ? { aroll: { file: "media/aroll.mp4", jumps } } : {}) }, keeps, removed: r3(cuts.reduce((s, c) => s + c.b - c.a, 0)), held: held.size, heldSeconds: r3(heldExtra(W, held) / tempo), pace: { read: r3(read), film: r3(film) } };
}

const NEGATION = /\b(?:not|never|no|nobody|nothing)\b|n['’]t\b/i;
const NUMBER = /\d|\b(?:zero|one|two|three|four|five|six|seven|eight|nine|ten|eleven|twelve|thirteen|fourteen|fifteen|sixteen|seventeen|eighteen|nineteen|twenty|thirty|forty|fifty|sixty|seventy|eighty|ninety|hundred|thousand|million|billion|trillion)\b/i;
/**
 * How the script talks, film seconds: { sentences (each one's word count, split at . ? ! ending a word), median, spread
 * (their standard deviation), long (sentences of 15+ words), negations (sentences holding one), onset (the first word's
 * start), firstNumber (the first word with a digit or a number word, null for none), tail }.
 */
function talkOf(lines, words, tail) {
  const said = lines.map((l) => l.text).join(" ").replace(/\[[^\]]*\]/g, " ");
  const parts = said.split(/[.?!…]+["'’”)\]]*(?=\s|$)/).map((s) => s.trim()).filter((s) => /\w/.test(s));
  const sentences = parts.map((s) => s.split(/\s+/).length), n = sentences.length || 1;
  const sorted = [...sentences].sort((a, b) => a - b), mid = Math.floor(sorted.length / 2);
  const median = !sorted.length ? 0 : sorted.length % 2 ? sorted[mid] : (sorted[mid - 1] + sorted[mid]) / 2;
  const mean = sentences.reduce((s, x) => s + x, 0) / n;
  const spread = Math.round(Math.sqrt(sentences.reduce((s, x) => s + (x - mean) ** 2, 0) / n) * 10) / 10;
  return { sentences, median, spread, long: sentences.filter((x) => x >= 15).length, negations: parts.filter((s) => NEGATION.test(s)).length, onset: words[0]?.start ?? null, firstNumber: words.find((w) => NUMBER.test(w.w))?.start ?? null, tail };
}

/** guide.wav: the kept stretches of `wav` joined (each edge faded), stretched by `tempo`, and held silent to `seconds`. */
function writeGuide(wav, keeps, tempo, seconds, out) {
  const joined = `${out}.join.wav`;
  let at = 0;
  try {
    require("./voice").layClips(keeps.map(([from, to]) => { const c = { file: wav, from, to, at }; at += to - from; return c; }), joined);
    ffmpeg(["-i", joined, "-af", `atempo=${tempo},apad=whole_dur=${seconds.toFixed(4)},atrim=end=${seconds.toFixed(4)}`, "-ar", "48000", "-ac", "1", out], { timeoutMs: 120000 });
  } finally {
    fs.rmSync(joined, { force: true });
  }
}

/** The speaker's A-roll on the film's clock, `out`: the read's kept stretches of `src` (whole frames) joined, its last frame held to `seconds`, no sound. */
function writeAroll(src, keeps, seconds, out) {
  const keep = keeps.map(([a, b]) => `gte(t,${(a - 0.001).toFixed(4)})*lt(t,${(b - 0.001).toFixed(4)})`).join("+");
  fs.mkdirSync(path.dirname(out), { recursive: true });
  ffmpeg(["-i", src, "-an", "-vf", `fps=${FPS},select='${keep}',setpts=N/${FPS}/TB,tpad=stop_mode=clone:stop_duration=${seconds.toFixed(3)}`, "-t", seconds.toFixed(4), "-r", String(FPS), "-c:v", "libx264", "-preset", "veryfast", "-crf", "16", "-pix_fmt", "yuv420p", "-movflags", "+faststart", out], { timeoutMs: 10 * 60 * 1000 });
}

/** The timeline of the job beside workspace `ws`, written into ws/timeline/; the lines it prints. */
function run(ws) {
  const job = path.basename(ws) === "agent-pdoom" ? path.dirname(ws) : ws;
  const read = (f, why) => { try { return JSON.parse(fs.readFileSync(path.join(job, f), "utf8")); } catch { throw refuse(`no ${f} beside the workspace: ${why}`); } };
  const voice = read("voice.json", "node run.js voice take first");
  const storyboard = read("storyboard.json", "the story writes it");
  const wav = path.join(job, "voice.wav");
  if (!fs.existsSync(wav)) throw refuse("no voice.wav beside the workspace: node run.js voice take first");
  const form = require("./forms").formFor({ brief: read("brief.json", "job new writes it") });
  const band = voice.aroll ? config.voice.pace.camera : paceBand(form);
  const tail = storyboard.tail === undefined ? TAIL : Number(storyboard.tail);
  if (!(tail >= 0 && tail <= 10)) throw refuse(`storyboard.json "tail" is the seconds the film runs past the last word, 0 to 10 (got ${JSON.stringify(storyboard.tail)})`);
  const p = plan({ voice, storyboard, band, tail });
  const dir = path.join(ws, "timeline");
  fs.mkdirSync(dir, { recursive: true });
  writeGuide(wav, p.keeps, p.timeline.tempo, p.timeline.seconds, path.join(dir, "guide.wav"));
  if (p.timeline.aroll) {
    if (!fs.existsSync(voice.aroll)) throw refuse(`voice.json's A-roll ${voice.aroll} is gone: node run.js voice take again`);
    writeAroll(voice.aroll, p.keeps, p.timeline.seconds, path.join(ws, "public", p.timeline.aroll.file));
  }
  const talk = talkOf(p.timeline.lines, p.timeline.words, tail);
  fs.writeFileSync(path.join(dir, "timeline.json"), JSON.stringify({ ...p.timeline, talk }, null, 1));
  const t = p.timeline, kind = t.aroll ? "on camera, the speaker's own read: never stretched" : band === config.voice.pace.camera ? "on camera" : "faceless";
  const off = !t.aroll && (p.pace.film < band[0] - 0.005 || p.pace.film > band[1] + 0.005);
  return [
    `timeline/timeline.json, timeline/guide.wav: ${t.seconds.toFixed(3)} s, ${Math.round(t.seconds * FPS)} frames at ${FPS} fps; ${p.keeps.length - 1} pauses closed (${p.removed} s out), ${p.held} held as the take breathed (+${p.heldSeconds} s); tempo ${t.tempo}: ${p.pace.read} words a second read, ${p.pace.film} in the film (the ${kind} band ${band[0]}-${band[1]})`,
    ...(off ? [`PACE: the read needs more than a ${TEMPO[0]}-${TEMPO[1]} stretch to reach the band: take it again (re-direct or re-cast, node run.js voice take)`] : []),
    ...(t.aroll ? [`public/${t.aroll.file}: the speaker's picture cut with the read, on the film's clock (in a beat: data-media-start its start); it jumps at ${t.aroll.jumps.join(", ") || "no second"} s`] : []),
    ...t.beats.map((b) => `${b.id} ${b.start.toFixed(3)}-${b.end.toFixed(3)} s, ${b.frames} frames: ${b.lines.join(", ")}`),
    `talk (a report, never a refusal): median ${talk.median} words a sentence, spread ${talk.spread}, ${talk.long} of ${talk.sentences.length} at 15+, negations ${talk.negations} of ${talk.sentences.length}, voice at ${talk.onset} s, first number ${talk.firstNumber === null ? "none" : `at ${talk.firstNumber} s`}, tail ${tail} s`,
  ];
}

module.exports = { USAGE, FPS, plan, paceOf, paceBand, tempoFor, cutsOf, talkOf, run };

if (require.main === module) {
  try { console.log(run(path.resolve(process.env.FACTORY_WORKSPACE || process.cwd())).join("\n")); }
  catch (e) { console.error(`timeline: ${e.message}`); process.exit(e.refused ? 2 : 1); }
}
