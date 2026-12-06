/**
 * Speech heard as timed words, in whatever language it is spoken: the owner's own footage (the `transcribe` verb: a
 * talking head is cut on its words) and the example videos they give. The tier is picked once, as the voice's is (lib/voice.js
 * voiceTier), and no paid key is assumed:
 *  - "scribe": with an OpenRouter key, ElevenLabs Scribe through it (config.voice.alignModel, under a cent a short clip);
 *    a Scribe call that fails is heard locally instead;
 *  - "local": with none, Whisper (config.voice.local.hear: the local Whisper small model, MIT, as the ONNX export that keeps
 *    its alignment heads) on this machine's CPU through transformers.js, free. Its weights (about 240 MB at q8) come
 *    from the model hub on first need into the state folder's models/, as the local voice's do. It hears the language
 *    first (the decoder's first token on the first 30 s), then the words. Whisper times a word from its attention, which
 *    runs 100-200 ms off the sound at a pause (measured against Scribe on a talking head), so each word boundary beside
 *    a pause in the audio is set on that pause (refine): a cut on a line's words lands in its silence;
 *  - "none": config.voice.local.hear is "": nothing is heard, so a talking head cannot be cut on its words.
 * A local Whisper that cannot run here (no network on its first need, too little memory) fails the call, and the
 * caller says so.
 */
const path = require("path");
const config = require("../config");
const { logger } = require("./util/log");
const fs = require("fs");
const os = require("os");
const { decodePcm, ffmpeg, probe } = require("./util/media");
const { STATE_DIR } = require("./util/paths");

const MODELS = path.join(STATE_DIR, "models");
// Whisper hears 16 kHz mono, 30 s a window, each window overlapping the last by 5 s
const SR = 16000;
const CHUNK_S = 30, STRIDE_S = 5;
// the audio's pauses: 10 ms frames, quiet below the floor plus this share of the range, a pause at least PAUSE_S long
const QUIET = 0.3;
const PAUSE_S = 0.08;
// a word boundary looks for a pause this far before it and after it (s): Whisper's times trail the sound
const BEFORE_S = 0.3, AFTER_S = 0.15;

/** The tier this machine hears speech with: { tier: "scribe" | "local" | "none", why } (the doctor and the make's preflight say it). */
function tier(keys = config.keys) {
  if (keys.openrouter) return { tier: "scribe", why: "OPENROUTER_API_KEY is set: ElevenLabs Scribe through OpenRouter" };
  if (config.voice.local.hear) return { tier: "local", why: `no OpenRouter key: Whisper on this machine (${config.voice.local.hear}), free; downloaded once, about 240 MB` };
  return { tier: "none", why: "no OpenRouter key, and config.voice.local.hear is empty: no speech is transcribed, so a talking head cannot be cut on its words" };
}

/**
 * What `file` (any audio or video ffmpeg reads) says: { text, words: [{ w, start, end }], language, tier }. `language`
 * is the one to hear ("en"), or null to hear which. Throws NO_TRANSCRIPTION when the tier is "none".
 */
async function transcribe(file, { language = null, timeoutMs = 10 * 60 * 1000, keys = config.keys, scribe = require("./voiceProviders").transcribe, local = hearLocal } = {}) {
  const t = tier(keys);
  if (t.tier === "none") throw Object.assign(new Error(t.why), { code: "NO_TRANSCRIPTION" });
  if (t.tier === "scribe") {
    // (Scribe takes the speech, never a whole video: a two-minute 720p film is past its upload limit, a 413)
    const audio = /\.(mp3|m4a|wav|ogg|flac)$/i.test(file) ? null : path.join(os.tmpdir(), `scribe-${process.pid}-${Date.now()}.mp3`);
    try {
      if (audio) ffmpeg(["-i", file, "-vn", "-ac", "1", "-ar", "16000", "-b:a", "32k", audio], { timeoutMs: 5 * 60 * 1000 });
      return { ...(await scribe(audio || file, { model: config.voice.alignModel, apiKey: keys.openrouter, baseUrl: String(config.advanced.openrouterBaseUrl).replace(/\/+$/, ""), language }, timeoutMs)), tier: "scribe" };
    } catch (e) {
      if (e?.code === "ABORTED" || !config.voice.local.hear) throw e;
      logger.warn(`Factory: Scribe did not transcribe ${path.basename(file)} (${String(e.message).slice(0, 160)}); hearing it on this machine instead.`);
    } finally {
      if (audio) fs.rmSync(audio, { force: true });
    }
  }
  // (the model load is shared process-wide: a timeout bounds this caller, never the work. A retry attaches to the
  // same in-flight load instead of starting a second pipeline, and a loaded model stays loaded after an inference
  // timeout; only a failed load clears the shared promise, via load() itself)
  return { ...(await limit(local(file, { language }), timeoutMs)), tier: "local" };
}

// two words this close are one stretch of speech (a breath, a comma), however the transcriber timed them
const SPEECH_GAP_S = 0.3;

/** The share (0-1) of `seconds` the `words` cover, words less than SPEECH_GAP_S apart counted as one run. */
function speechShare(words, seconds) {
  let spoken = 0, from = null, to = null;
  for (const x of [...words].sort((a, b) => a.start - b.start)) {
    if (to !== null && x.start - to <= SPEECH_GAP_S) { to = Math.max(to, x.end); continue; }
    if (to !== null) spoken += to - from;
    from = x.start;
    to = x.end;
  }
  if (to !== null) spoken += to - from;
  return seconds > 0 ? Number(Math.min(1, spoken / seconds).toFixed(3)) : 0;
}

/**
 * What the clip `file` (a video or a sound) says, for the `transcribe` verb: { seconds, language, tier, speech_share,
 * words: [{ w, start, end }] (seconds from the clip's start), why }. A clip with no sound, no speech in it, or no
 * transcriber on this machine (tier "none") comes back with no words and the `why`, never as an error; a transcriber
 * that fails (no network for its model, a timeout) throws, so no empty answer passes for "no speech". A file ffmpeg
 * cannot read throws NOT_MEDIA.
 */
async function clipWords(file, { hear = transcribe, language = null } = {}) {
  const seconds = Number(probe(file).seconds.toFixed(3));
  if (!seconds) throw Object.assign(new Error(`${path.basename(file)} is no video or sound ffmpeg reads`), { code: "NOT_MEDIA" });
  const none = (why, tier = null) => ({ seconds, language: null, tier, speech_share: 0, words: [], why });
  // (a video with no audio stream cannot be decoded to sound: it has none to hear)
  let sound = 0;
  try { sound = decodePcm(file, { sr: SR }).length / SR; } catch { /* no audio stream */ }
  if (sound < 0.5) return none("the clip has no sound");
  let heard;
  try { heard = await hear(file, { language }); } catch (e) {
    if (e?.code === "NO_TRANSCRIPTION") return none(e.message, "none");
    if (e?.code === "NO_SPEECH") return none("no speech was heard in the clip", "local");
    throw e;
  }
  const words = (heard.words || []).map((x) => ({ w: String(x.w || "").trim(), start: Number(Number(x.start).toFixed(3)), end: Number(Number(x.end).toFixed(3)) })).filter((x) => x.w && Number.isFinite(x.start) && Number.isFinite(x.end));
  if (!words.length) return none("no speech was heard in the clip", heard.tier);
  return { seconds, language: heard.language || language || null, tier: heard.tier, speech_share: speechShare(words, seconds), words };
}

/**
 * `p`, or a TIMEOUT error once `ms` pass: the local transcriber's first need downloads its model, and a download whose
 * connection died never settles, so without this a run waited on it for good.
 */
function limit(p, ms) {
  return new Promise((resolve, reject) => {
    const timer = setTimeout(() => reject(Object.assign(new Error(`the local transcriber gave no answer in ${Math.round(ms / 60000)} min`), { code: "TIMEOUT" })), ms);
    p.then((v) => { clearTimeout(timer); resolve(v); }, (e) => { clearTimeout(timer); reject(e); });
  });
}

let loading = null;
/** Whisper, loaded once a process: { tf, asr }. */
function load() {
  if (!loading) {
    loading = (async () => {
      const tf = require("@huggingface/transformers");
      tf.env.cacheDir = MODELS;
      let last = 0;
      const progress = (p) => {
        if (p.status !== "progress" || !(p.total > 5e6) || Date.now() - last < 3000) return;
        last = Date.now();
        logger.info(`Factory: downloading the local transcriber (${path.basename(String(p.file))}): ${(p.loaded / 1e6).toFixed(0)} of ${(p.total / 1e6).toFixed(0)} MB.`);
      };
      const asr = await tf.pipeline("automatic-speech-recognition", config.voice.local.hear, { dtype: "q8", device: "cpu", progress_callback: progress });
      return { tf, asr };
    })();
    loading.catch(() => { loading = null; });
  }
  return loading;
}

/** The language Whisper hears in `pcm`'s first window: its likeliest language token after the start of a transcript ("en", "de"...). */
async function languageOf({ tf, asr }, pcm) {
  const gc = asr.model.generation_config;
  const { input_features } = await asr.processor(pcm.subarray(0, SR * CHUNK_S));
  const { logits } = await asr.model({ input_features, decoder_input_ids: new tf.Tensor("int64", BigInt64Array.from([BigInt(gc.decoder_start_token_id)]), [1, 1]) });
  const V = logits.dims.at(-1), at = logits.data.length - V;
  let best = null;
  for (const [token, id] of Object.entries(gc.lang_to_id)) if (!best || logits.data[at + id] > best[1]) best = [token, logits.data[at + id]];
  return best ? best[0].replace(/[<|>]/g, "") : "en";
}

/** `file` heard by Whisper here: { text, words, language }, each word boundary beside a pause set on it (refine). */
async function hearLocal(file, { language = null } = {}) {
  const pcm = decodePcm(file, { sr: SR });
  if (pcm.length < SR / 2) throw new Error("under half a second of sound");
  const w = await load();
  const lang = language || (await languageOf(w, pcm));
  const got = await w.asr(pcm, { language: lang, task: "transcribe", return_timestamps: "word", chunk_length_s: CHUNK_S, stride_length_s: STRIDE_S });
  const words = (got.chunks || []).map((c) => ({ w: String(c.text || "").trim(), start: Number(c.timestamp?.[0]), end: Number(c.timestamp?.[1]) })).filter((x) => x.w && Number.isFinite(x.start) && Number.isFinite(x.end));
  if (!words.length) throw Object.assign(new Error("Whisper heard no words"), { code: "NO_SPEECH" });
  return { text: String(got.text || "").trim(), words: refine(words, pausesOf(pcm)), language: lang };
}

/** The pauses in `pcm` (SR mono): [from, to] s of every run of 10 ms frames below the quiet line, PAUSE_S or longer. */
function pausesOf(pcm, sr = SR) {
  const hop = Math.round(sr / 100), n = Math.floor(pcm.length / hop);
  if (n < 2) return [];
  const db = new Float32Array(n);
  for (let i = 0; i < n; i++) {
    let s = 0;
    for (let j = i * hop; j < (i + 1) * hop; j++) s += pcm[j] * pcm[j];
    db[i] = 10 * Math.log10(s / hop + 1e-10);
  }
  const sorted = Array.from(db).sort((a, b) => a - b);
  const lo = sorted[Math.floor(n * 0.1)], hi = sorted[Math.floor(n * 0.95)];
  if (hi - lo < 6) return [];
  const line = lo + QUIET * (hi - lo), out = [];
  for (let i = 0; i < n;) {
    if (db[i] >= line) { i++; continue; }
    let j = i;
    while (j < n && db[j] < line) j++;
    if ((j - i) / 100 >= PAUSE_S) out.push([i / 100, j / 100]);
    i = j;
  }
  return out;
}

/**
 * `words` with each boundary beside a pause set on it: the longest pause in BEFORE_S before to AFTER_S after a boundary
 * (the first word's start, a word's end and the next one's start, the last word's end) ends the word before it and
 * starts the word after it, never leaving a word shorter than 50 ms.
 */
function refine(words, pauses) {
  const w = words.map((x) => ({ ...x }));
  for (let i = 0; i <= w.length && pauses.length; i++) {
    const at = i === 0 ? w[0].start : i === w.length ? w[i - 1].end : (w[i - 1].end + w[i].start) / 2;
    const p = pauses.filter((x) => x[1] > at - BEFORE_S && x[0] < at + AFTER_S).sort((a, b) => b[1] - b[0] - (a[1] - a[0]))[0];
    if (!p) continue;
    if (i > 0 && p[0] > w[i - 1].start + 0.05) w[i - 1].end = Number(p[0].toFixed(3));
    if (i < w.length && p[1] < w[i].end - 0.05) w[i].start = Number(p[1].toFixed(3));
  }
  return w;
}

module.exports = { tier, transcribe, clipWords, speechShare, pausesOf, refine, SR };
