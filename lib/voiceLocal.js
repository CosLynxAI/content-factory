/**
 * The local voice: Kokoro-82M v1.0 (Apache-2.0) on this machine's CPU, through kokoro-js (transformers.js on
 * onnxruntime-node). It narrates when no key is set (lib/voice.js voiceTier). Its weights (config.voice.local.model, the
 * timestamped export, about 90 MB at q8) come from the model hub on first need into the state folder's models/, with a
 * progress line.
 *
 * It is tested once per machine (test): the model loads and speaks one sentence within TEST_MS, with MIN_FREE_MB of
 * memory free. The verdict is kept in the state folder (voice-local.json); a failed one is tried again after
 * RETRY_MS, since a download can fail on a bad line. A narration that fails later records a failed verdict too
 * (fail), so the next run makes its reels unnarrated instead of failing again.
 *
 * Word timings come from the model itself: the timestamped export gives each input token's duration, and the
 * tokens between spaces are a word's sounds. A sentence whose sounds do not split into its words one for one (a
 * number read as several words) has its words spread over its spoken span by syllables, and the take says it is
 * approximate.
 *
 * Kokoro reads words only: CAPS, a mid-line "!" and an ellipsis barely move it. So each line's `perform` (feel, intensity,
 * stress) and its own marks are played here in code (perform; the narration is natural, with no audio tags: the
 * say arrives with none): each line becomes pieces (plan), a sentence or the words between two marks, each with its own
 * speed, register and stressed words; one model call a piece, the style row pinned to at least MIN_ROW sounds (kokoro-js
 * picks it by the call's length, and a short line's row reads flatter and faster); the stressed words lifted in pitch and
 * level (stressed); the pieces joined over room tone at the pause each mark asks (join). The pieces are the take's clip
 * table. The narrator is a Kokoro voice or a two-voice blend (a recipe, lib/voice.js localVoiceOf).
 */
const fs = require("fs");
const os = require("os");
const path = require("path");
const config = require("../config");
const { logger } = require("./util/log");
const { spawnSync } = require("child_process");
const { ffmpeg, decodePcm, hasRubberband, percentile } = require("./util/media");
const { writeJsonAtomic, retryBusy } = require("./util/json");
const { splitWords } = require("./util/text");
const { STATE_DIR } = require("./util/paths");
const { wordKey } = require("./voiceAlign");
const { pitchTrack, SR: TRACK_SR } = require("./voiceRead");

const MODELS = path.join(STATE_DIR, "models");
const VERDICT = path.join(STATE_DIR, "voice-local.json");
// Kokoro's own rate
const SR = 24000;
const TEST_LINE = "Your phone keeps a shared list of the world's clock rules.";
const TEST_VOICE = "am_michael";
// (a sentence slower than this would hold a reel's narration past its stage: config.budgets.voiceMinutes)
const TEST_MS = 90000;
const RETRY_MS = 24 * 3600 * 1000;
const MIN_FREE_MB = 1000;

/** The kept verdict on this machine for the configured model ({ok, why, at, ...}); null when there is none to trust. */
function verdict() {
  try {
    const v = JSON.parse(fs.readFileSync(VERDICT, "utf8"));
    if (v.model !== config.voice.local.model || (!v.ok && Date.now() - v.at > RETRY_MS)) return null;
    return v;
  } catch {
    return null;
  }
}

/** Records that the local voice cannot run here, and why. */
function fail(why) {
  try { writeJsonAtomic(VERDICT, { ok: false, why: String(why).slice(0, 300), model: config.voice.local.model, at: Date.now() }); } catch { /* not kept: the next run tests again */ }
}

/** A progress line every few seconds while the weights download (the small files say nothing). */
function progress() {
  let last = 0;
  return (p) => {
    if (p.status !== "progress" || !(p.total > 5e6) || Date.now() - last < 3000) return;
    last = Date.now();
    logger.info(`Factory voice: downloading the local voice (${path.basename(String(p.file))}): ${(p.loaded / 1e6).toFixed(0)} of ${(p.total / 1e6).toFixed(0)} MB.`);
  };
}

// Loading the model, its first download included (about 90 MB).
const LOAD_MS = 10 * 60 * 1000;
let loading = null;
/** The model, loaded once a process: {tts, last(), pin(vector)}: last() is the latest call's input ids and token durations. */
function load() {
  if (!loading) {
    // (a download that stalls never holds the run: past LOAD_MS the voice goes on without it, and a later call tries again)
    loading = within((async () => {
      const tf = await import("@huggingface/transformers");
      tf.env.cacheDir = MODELS;
      const { KokoroTTS } = await import("kokoro-js");
      const tts = await KokoroTTS.from_pretrained(config.voice.local.model, { dtype: "q8", device: "cpu", progress_callback: progress() });
      // (kokoro-js hands back the waveform alone: the durations the timestamped export also gives are kept here)
      const model = tts.model;
      let seen = null, style = null;
      // (a pinned style vector replaces kokoro-js's own row: the recipe's blend, at row MIN_ROW or the call's length)
      tts.model = async (inputs) => {
        if (style) {
          const row = Math.min(509, Math.max(MIN_ROW, inputs.input_ids.dims.at(-1) - 2));
          inputs = { ...inputs, style: new tf.Tensor("float32", style.slice(256 * row, 256 * row + 256), [1, 256]) };
        }
        const out = await model(inputs);
        seen = { ids: inputs.input_ids, durations: out.durations };
        return out;
      };
      return { tts, last: () => seen, pin: (v) => { style = v; } };
    })(), LOAD_MS, "loading the local voice");
    loading.catch(() => { loading = null; });
  }
  return loading;
}

/**
 * The memory free for the model, in bytes. macOS keeps its free pages full of file cache, which it hands back at once,
 * and os.freemem() counts only the empty ones (a few hundred MB on a Mac with gigabytes to spare): there the free,
 * inactive and speculative pages vm_stat lists count too.
 */
function freeBytes(platform = process.platform, vmStat = () => spawnSync("vm_stat", { encoding: "utf8", timeout: 5000 }).stdout) {
  if (platform !== "darwin") return os.freemem();
  try {
    const out = String(vmStat() || "");
    const page = Number(/page size of (\d+) bytes/.exec(out)?.[1]) || 0;
    const pages = [...out.matchAll(/^Pages (?:free|inactive|speculative):\s+(\d+)/gm)].reduce((a, m) => a + Number(m[1]), 0);
    return Math.max(os.freemem(), page * pages);
  } catch {
    return os.freemem();
  }
}

const within = (p, ms, what) => Promise.race([p, new Promise((_, no) => setTimeout(() => no(new Error(`${what} took over ${Math.round(ms / 1000)} s`)), ms).unref())]);

/**
 * Tests the local voice on this machine once and keeps the verdict: {ok, why, loadMs, synthMs, rssMB}. Never throws.
 */
async function test() {
  const free = Math.round(module.exports.freeBytes() / 1e6);
  if (free < MIN_FREE_MB) { fail(`only ${free} MB of memory free, under ${MIN_FREE_MB}`); return verdict(); }
  try {
    const t0 = Date.now();
    const { tts } = await load();
    const t1 = Date.now();
    await within(tts.generate(TEST_LINE, { voice: TEST_VOICE }), TEST_MS, "one sentence");
    const v = { ok: true, model: config.voice.local.model, at: Date.now(), loadMs: t1 - t0, synthMs: Date.now() - t1, rssMB: Math.round(process.memoryUsage().rss / 1e6) };
    writeJsonAtomic(VERDICT, v);
    logger.info(`Factory voice: the local voice runs here (loaded in ${(v.loadMs / 1000).toFixed(1)} s, a sentence in ${(v.synthMs / 1000).toFixed(1)} s).`);
    return v;
  } catch (e) {
    fail(e.message);
    logger.warn(`Factory voice: the local voice cannot run here (${e.message}); reels are made unnarrated until it is tested again.`);
    return verdict();
  }
}

/** A word's syllables, near enough to share a sentence's time: its vowel groups, a figure's digits. */
const syllables = (w) => Math.max(1, (String(w).match(/[aeiouy]+/gi) || []).length + (String(w).match(/\d/g) || []).length);

/**
 * A sentence's word timings from the model's tokens: `ids` and `durations` per token (the first and last are the
 * model's padding), `space` the space token, `marks` the punctuation tokens; `seconds` the sentence's audio. One
 * group of sounds a word when they split one for one, {words, exact: true}; else (the phonemizer ran "in the" together,
 * or read a figure as several words) each word goes to the group its letters' midpoint falls in, by the share of the
 * sounds, and a group's words share its time by syllables, {words, exact: false}.
 */
function timeWords(words, { ids, durations, space, marks, seconds }) {
  const total = durations.reduce((a, d) => a + d, 0);
  const scale = total > 0 ? seconds / total : 0;
  const groups = [];
  let at = 0;
  let open = null;
  ids.forEach((id, i) => {
    const d = durations[i] * scale;
    if (i > 0 && i < ids.length - 1) {
      if (id === space) open = null;
      else if (!marks.has(id)) {
        if (!open) groups.push((open = { start: at, end: at + d, n: 1 }));
        else { open.end = at + d; open.n++; }
      }
    }
    at += d;
  });
  if (groups.length === words.length) return { words: words.map((w, i) => ({ w, start: groups[i].start, end: groups[i].end })), exact: true };
  const spans = groups.length ? groups : [{ start: 0, end: seconds, n: 1 }];
  const letters = words.map((w) => Math.max(1, String(w).replace(/[^\p{L}\p{N}]/gu, "").length));
  const sounds = spans.reduce((a, g) => a + g.n, 0), all = letters.reduce((a, b) => a + b, 0);
  const owner = [];
  let seen = 0;
  for (const l of letters) {
    const mid = (seen + l / 2) / all;
    seen += l;
    let g = 0, upTo = spans[0].n / sounds;
    while (g < spans.length - 1 && mid > upTo) upTo += spans[++g].n / sounds;
    owner.push(g);
  }
  const out = [];
  for (const [g, span] of spans.entries()) {
    const mine = words.flatMap((w, i) => (owner[i] === g ? [w] : []));
    const syl = mine.reduce((a, w) => a + syllables(w), 0);
    let t = span.start;
    for (const w of mine) { const d = ((span.end - span.start) * syllables(w)) / syl; out.push({ w, start: t, end: t + d }); t += d; }
  }
  return { words: out, exact: false };
}


// ---------------------------------------------------------------- the performance

// The pause each mark makes, a word's end to the next one's start: a dash; an ellipsis; the beat before the payoff (the
// last line); a line ending on a comma runs on; a sentence's end.
const GAP = { short: 0.25, pause: 0.45, long: 0.9, runOn: 0.06, sentence: 0.3 };
// A line's speed by its intensity (perform.intensity 1-5). (At 0.95-1.07 every narrator's phrases varied 0.41-0.55
// words/s, under the gold narrators' 25th percentile, 0.66.)
const SPEED = [0.88, 0.94, 1, 1.08, 1.14];
const speedOf = (intensity) => (intensity >= 1 && intensity <= 5 ? SPEED[Math.round(intensity) - 1] : 1);
// and its register: a narrator speaks up as the beat rises and settles as it falls, 1.5 st a step from 3 (a Kokoro read
// alone holds one register, 7-8 st p10-p90 for a film against the eleven-v4 takes' 10-14)
const registerOf = (intensity) => (intensity >= 1 && intensity <= 5 ? (Math.round(intensity) - 3) * 1.5 : 0);
const STRESS_ST = 1.5, STRESS_DB = 2, RAMP = 0.015, MAX_ST = 6, MAX_DB = 6, QUESTION_ST = 2.5, QUESTION_S = 0.5;
const MIN_ROW = 40;
const TONE_DB = -66; // the room tone under the whole take: a pause is never digital zero
// A piece's own sound kept before its first word and after its last (never past half the pause), and the fade at its cut.
const EDGE_IN = 0.03, EDGE_OUT = 0.06, FADE = 0.008;
// The model reads at most 510 sounds a call (about 80 words) and drops the rest unsaid: a longer piece is cut.
const PIECE_WORDS = 40;
const CLOSER = `["'’”)\\]]*`;
const SENTENCE_END = new RegExp(`[.!?]${CLOSER}$`);
const QUESTION = new RegExp(`[?]${CLOSER}$`);
const spoken = (w) => /[\p{L}\p{N}]/u.test(w);
const r3 = (x) => Math.round(x * 1000) / 1000;

/**
 * The pieces `lines` ([{scene, say, perform}]) are read in, a model call each: [{scene, words (as written, one per word
 * of the say), text (what the model reads), gap (the pause before its first word, in s), speed, register (st), stress
 * (indexes into words)}]. The say is plain words (lib/voice.js strips any tag a writer emitted): its own marks make the
 * pauses (an ellipsis, a dash, a sentence's end, a comma at a line's end), its `perform` the speed, register and stress.
 */
function plan(lines) {
  const pieces = [];
  let pending = 0;
  lines.forEach((line, li) => {
    const p = line.perform || {};
    const keys = new Set((Array.isArray(p.stress) ? p.stress : [p.stress]).map((s) => wordKey(String(s || ""))).filter(Boolean));
    const speed = speedOf(Number(p.intensity)), register = registerOf(Number(p.intensity));
    let cur = null;
    if (li && li === lines.length - 1 && lines.length > 2) pending = Math.max(pending, GAP.long);
    const close = (after) => {
      if (!cur?.words.length) { pending = Math.max(pending, after); cur = null; return; }
      for (const piece of cut({ ...cur, text: cur.words.join(" ") })) pieces.push(piece);
      cur = null;
      pending = after;
    };
    for (const w of splitWords(String(line.say || ""))) {
      if (!cur) cur = { scene: line.scene, words: [], gap: pending, speed, register, stress: [] };
      cur.words.push(w);
      const k = wordKey(w);
      if (keys.has(k)) { cur.stress.push(cur.words.length - 1); keys.delete(k); }
      if (new RegExp(`(\\.\\.\\.|…)${CLOSER}$`).test(w)) close(GAP.pause);
      else if (new RegExp(`[—–]${CLOSER}$|^-+$|--$`).test(w)) close(GAP.short);
      else if (SENTENCE_END.test(w)) close(GAP.sentence);
    }
    close(cur && /,$/.test(cur.words.at(-1) || "") ? GAP.runOn : GAP.sentence);
  });
  return pieces;
}

/** A piece over PIECE_WORDS words cut at its last comma, semicolon or colon in reach (else at PIECE_WORDS), running on. */
function cut(piece) {
  const out = [];
  let rest = piece;
  while (rest.words.length > PIECE_WORDS) {
    const at = rest.words.slice(0, PIECE_WORDS).findLastIndex((w) => /[,;:]$/.test(w)) + 1 || PIECE_WORDS;
    out.push({ ...rest, words: rest.words.slice(0, at), text: rest.words.slice(0, at).join(" "), stress: rest.stress.filter((i) => i < at) });
    rest = { ...rest, words: rest.words.slice(at), gap: GAP.runOn, text: rest.text.split(/\s+/).slice(at).join(" "), stress: rest.stress.filter((i) => i >= at).map((i) => i - at) };
  }
  return [...out, rest];
}

/** A Kokoro voice's style vectors (510 rows of 256), from kokoro-js's own voices. */
function voiceVec(name) {
  const file = path.join(path.dirname(require.resolve("kokoro-js")), "..", "voices", `${name}.bin`);
  if (!/^[a-z]{2}_[a-z]+$/.test(String(name)) || !fs.existsSync(file)) throw new Error(`Kokoro has no voice "${name}"`);
  const b = fs.readFileSync(file);
  return new Float32Array(b.buffer.slice(b.byteOffset, b.byteOffset + b.byteLength));
}
const mixVec = (a, b, mix) => a.map((v, i) => (1 - mix) * v + mix * b[i]);
/**
 * A recipe ("am_michael", or {a, b, mix, pace}: a blend, `mix` of b; `pace` scales every piece's speed, for a voice that
 * reads slower than the gold narrators) as {name (its accent and phonemes: a's), vec, pace}.
 */
function recipeOf(recipe) {
  if (typeof recipe === "string") return { name: recipe, vec: voiceVec(recipe), pace: 1 };
  const mix = Math.min(1, Math.max(0, Number(recipe?.mix) || 0));
  return { name: recipe?.a, vec: mixVec(voiceVec(recipe?.a), voiceVec(recipe?.b), mix), pace: Number(recipe?.pace) || 1 };
}

/** A float32 mono wav. */
function writeWav(file, x, sr) {
  const h = Buffer.alloc(44);
  h.write("RIFF", 0); h.writeUInt32LE(36 + x.length * 4, 4); h.write("WAVEfmt ", 8); h.writeUInt32LE(16, 16);
  h.writeUInt16LE(3, 20); h.writeUInt16LE(1, 22); h.writeUInt32LE(sr, 24); h.writeUInt32LE(sr * 4, 28); h.writeUInt16LE(4, 32); h.writeUInt16LE(32, 34);
  h.write("data", 36); h.writeUInt32LE(x.length * 4, 40);
  fs.writeFileSync(file, Buffer.concat([h, Buffer.from(x.buffer, x.byteOffset, x.byteLength)]));
}

/** `x` shifted `st` semitones at the same length: ffmpeg's rubberband (formants kept) where built, else asetrate and atempo. */
function shifted(x, sr, st) {
  const r = 2 ** (st / 12);
  const tmp = path.join(os.tmpdir(), `kokoro-${process.pid}-${Date.now()}-${Math.random().toString(36).slice(2)}.wav`);
  writeWav(tmp, x, sr);
  try {
    return decodePcm(tmp, { sr, filter: hasRubberband() ? `rubberband=pitch=${r.toFixed(5)}:formant=preserved:pitchq=quality` : `asetrate=${Math.round(sr * r)},aresample=${sr},atempo=${(1 / r).toFixed(5)}` });
  } finally {
    fs.rmSync(tmp, { force: true });
  }
}

/** Each word of `words` ({start, end} s) read on `x`: its median pitch (st) and level (dB) by voiceRead's tracker. */
function wordReads(x, sr, words) {
  const n = Math.floor((x.length * TRACK_SR) / sr), y = new Float32Array(n);
  for (let i = 0; i < n; i++) { const t = (i * sr) / TRACK_SR, k = Math.floor(t), f = t - k; y[i] = (x[k] || 0) * (1 - f) + (x[k + 1] || 0) * f; }
  const { f0, db } = pitchTrack(y);
  return words.map((w) => {
    const p = [], l = [];
    for (let k = Math.floor(w.start * 100); k < Math.min(f0.length, Math.ceil(w.end * 100)); k++) { if (f0[k] > 0) p.push(12 * Math.log2(f0[k] / 55)); if (db[k] > -50) l.push(10 ** (db[k] / 10)); }
    return { pitch: percentile(p, 0.5, NaN), level: l.length ? 10 * Math.log10(l.reduce((a, v) => a + v, 0) / l.length) : NaN };
  });
}

/**
 * `x` with the words at `at` (indexes into `words`, {w, start, end} s) stressed: lifted at least STRESS_ST semitones
 * and STRESS_DB, and as far again as the word sits under the median of the piece's other words (a stressed word in a
 * sentence's closing fall still lands above its line), up to MAX_ST and MAX_DB; over RAMP ramps outside the word.
 * `lift` ({st, db}) sets the least lift: a question's last word takes QUESTION_ST and no level.
 */
function stressed(x, sr, words, at, lift = { st: STRESS_ST, db: STRESS_DB }) {
  const said = words.map((w, i) => i).filter((i) => spoken(words[i].w) && words[i].end > words[i].start);
  at = at.filter((i) => said.includes(i));
  if (!at.length) return x;
  const reads = wordReads(x, sr, words);
  const rest = said.filter((i) => !at.includes(i)).map((i) => reads[i]);
  const refPitch = percentile(rest.map((r) => r.pitch).filter(Number.isFinite), 0.5, NaN), refLevel = percentile(rest.map((r) => r.level).filter(Number.isFinite), 0.5, NaN);
  let out = x;
  for (const i of at) {
    const st = Math.min(MAX_ST, lift.st + Math.max(0, refPitch - reads[i].pitch || 0));
    out = lifted(out, sr, words[i], st, lift.db && Math.min(MAX_DB, lift.db + Math.max(0, refLevel - reads[i].level || 0)));
  }
  return out;
}

/** `x` with `word` ({start, end} s) shifted `st` semitones and `db` louder, over RAMP ramps outside it. */
function lifted(x, sr, word, st, db) {
  const y = shifted(x, sr, st), g = 10 ** (db / 20), ramp = Math.round(RAMP * sr), out = Float32Array.from(x);
  const a = Math.round(word.start * sr) - ramp, b = Math.round(word.end * sr) + ramp;
  for (let k = Math.max(0, a); k < Math.min(x.length, b); k++) {
    const w = Math.min(1, (k - a) / ramp, (b - k) / ramp);
    out[k] = x[k] * (1 - w) + (y[k] || 0) * w * g;
  }
  return out;
}

/** `x` with the last QUESTION_S of its words lifted to at least QUESTION_ST above their median, up to MAX_ST: a question's rise. */
function rising(x, sr, words) {
  const said = words.filter((w) => spoken(w.w) && w.end > w.start);
  if (!said.length) return x;
  const end = said[said.length - 1].end, span = { start: Math.max(said[0].start, end - QUESTION_S), end };
  const [line, tail] = wordReads(x, sr, [{ start: said[0].start, end }, span]);
  return lifted(x, sr, span, Math.min(MAX_ST, QUESTION_ST + Math.max(0, line.pitch - tail.pitch || 0)), 0);
}

/** `n` samples of soft noise at `db` dB RMS, low-passed by one pole at 1500 Hz (seeded: a take made twice is the same). */
function noise(n, sr, db) {
  let s = 1, lp = 0;
  const k = Math.exp((-2 * Math.PI * 1500) / sr);
  const x = new Float32Array(n);
  for (let i = 0; i < n; i++) { s = (s * 1664525 + 1013904223) >>> 0; lp = k * lp + (1 - k) * (s / 2 ** 31 - 1); x[i] = lp; }
  const rms = Math.sqrt(x.reduce((a, v) => a + v * v, 0) / (n || 1)) || 1;
  const g = 10 ** (db / 20) / rms;
  return x.map((v) => v * g);
}

/**
 * The take from `pieces` (plan's) and their reads (`takes`: [{pcm, words: [{w, start, end}] in the pcm's seconds}], at
 * `sr`): each piece laid so its first word starts its `gap` after the last one's end, its own sound kept EDGE_IN before
 * and EDGE_OUT after (never past half a pause), over room tone. {pcm, words (with their
 * scene), clips: [{line, from, to, at}], seconds}.
 */
function join(pieces, takes, sr = SR) {
  const placed = [];
  let lastEnd = 0;
  pieces.forEach((p, i) => {
    const t = takes[i], first = t.words[0].start, last = t.words[t.words.length - 1].end;
    const before = i ? Math.min(EDGE_IN, p.gap / 2) : EDGE_IN;
    const after = i + 1 < pieces.length ? Math.min(EDGE_OUT, pieces[i + 1].gap / 2) : EDGE_OUT;
    const firstAt = i ? lastEnd + p.gap : before;
    placed.push({ p, t, from: Math.max(0, first - before), to: Math.min(t.pcm.length / sr, last + after), shift: firstAt - first });
    lastEnd = firstAt + (last - first);
  });
  const out = noise(Math.ceil((lastEnd + GAP.sentence) * sr), sr, TONE_DB);
  const words = [], clips = [];
  for (const { p, t, from, to, shift } of placed) {
    const a = Math.round(from * sr), b = Math.round(to * sr), at = Math.round((from + shift) * sr), fade = Math.round(FADE * sr);
    for (let i = a; i < b; i++) out[at + i - a] += t.pcm[i] * Math.min(1, (i - a) / fade, (b - i) / fade);
    for (const w of t.words) words.push({ w: w.w, start: r3(w.start + shift), end: r3(w.end + shift), scene: p.scene });
    clips.push({ line: p.scene, from: r3(from + shift), to: r3(to + shift), at: r3(from + shift) });
  }
  return { pcm: out, words, clips, seconds: r3(out.length / sr) };
}

/** The first and last 10 ms of `x` within 35 dB of its loudest ({first, last} s), or null for silence. */
function soundOf(x, sr) {
  const hop = Math.round(sr / 100), e = [];
  for (let i = 0; i + hop <= x.length; i += hop) { let s = 0; for (let j = i; j < i + hop; j++) s += x[j] * x[j]; e.push(s / hop); }
  const floor = Math.max(...e, 0) * 10 ** (-35 / 10);
  const a = e.findIndex((v) => v > floor), b = e.findLastIndex((v) => v > floor);
  return floor > 0 && a >= 0 ? { first: a / 100, last: (b + 1) / 100 } : null;
}

/** One piece read: {pcm, words, exact}, its register and stress played. */
async function readPiece(m, piece, voice, sr, { space, marks }) {
  m.pin(voice.vec);
  const audio = await m.tts.generate(piece.text, { voice: voice.name, speed: piece.speed });
  const { ids, durations } = m.last() || {};
  let pcm = audio.audio;
  const said = piece.words.filter(spoken);
  const timed = timeWords(said, { ids: ids ? Array.from(ids.data, Number) : [], durations: durations ? Array.from(durations.data, Number) : [], space, marks, seconds: pcm.length / sr });
  // (a dash or dots standing as a word: a mark, said in no time, where the word before it ends)
  let k = 0, at = timed.words[0]?.start ?? 0;
  const words = piece.words.map((w) => { if (!spoken(w)) return { w, start: at, end: at }; const x = timed.words[k++]; at = x.end; return { ...x, w }; });
  // (the model's lead-in and its last sound's token run into the silence around the words: they start and end where the sound does)
  const loud = soundOf(pcm, sr), first = words.find((w) => spoken(w.w)), last = words.findLast((w) => spoken(w.w));
  if (loud && first && last) {
    first.start = Math.min(Math.max(first.start, loud.first), first.end - 0.03);
    last.end = Math.max(Math.min(last.end, loud.last), last.start + 0.03);
    for (const w of words) if (!spoken(w.w)) w.start = w.end = Math.min(Math.max(w.start, first.start), last.end);
  }
  if (piece.register) pcm = shifted(pcm, sr, piece.register);
  pcm = stressed(pcm, sr, words, piece.stress);
  // (Kokoro ends a question nearly as low as a statement, a man's voice in a creak: its last QUESTION_S climb above the line)
  if (QUESTION.test(piece.text)) pcm = rising(pcm, sr, words);
  return { pcm, words, exact: timed.exact };
}

/**
 * Performs `lines` ([{scene, say, perform}]: the script's plain words and each line's direction) as
 * `recipe` (a Kokoro voice name, or {a, b, mix}: a blend) into `outWav` (48 kHz mono): {words: [{w, start, end, scene}],
 * seconds, approximate, clips: [{line, from, to, at}]}. Throws when the model cannot load or speak.
 */
async function perform(lines, recipe, outWav) {
  const m = await load();
  const { tts } = m;
  const space = tts.tokenizer.encode(" ", { add_special_tokens: false })[0];
  const marks = new Set(".,!?;:—–-…\"“”'()".split("").flatMap((c) => tts.tokenizer.encode(c, { add_special_tokens: false })).filter((id) => id !== space));
  const voice = recipeOf(recipe);
  const pieces = plan(lines).map((p) => ({ ...p, speed: r3(p.speed * voice.pace) }));
  if (!pieces.length) throw new Error("the script has no words to speak");
  const takes = [];
  try {
    for (const p of pieces) takes.push(await readPiece(m, p, voice, SR, { space, marks }));
  } finally {
    m.pin(null);
  }
  const r = join(pieces, takes, SR);
  const raw = `${outWav}.src.wav`;
  const tmp = `${outWav}.tmp.wav`;
  try {
    writeWav(raw, r.pcm, SR);
    ffmpeg(["-i", raw, "-af", "aresample=48000:resampler=soxr", "-ac", "1", "-c:a", "pcm_s16le", tmp], { timeoutMs: 120000 });
    retryBusy(() => fs.renameSync(tmp, outWav));
  } finally {
    fs.rmSync(raw, { force: true });
    fs.rmSync(tmp, { force: true });
  }
  return { words: r.words, seconds: r.seconds, approximate: takes.some((t) => !t.exact), clips: r.clips };
}

module.exports = { verdict, fail, test, perform, plan, join, stressed, rising, timeWords, freeBytes, recipeOf, GAP, VERDICT };
