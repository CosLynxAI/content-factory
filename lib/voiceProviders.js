/**
 * The voice providers: ElevenLabs direct (speech with timestamps) and ElevenLabs through OpenRouter
 * (speech, and Scribe to hear a take back), with retries inside the stage's deadline. The takes are judged here, by
 * lib/voiceRead.js, never by a hearing model. Through OpenRouter, ElevenLabs takes only the text and a premade voice name: the read is
 * the line as the writer wrote it (its audio tags too: lib/voice.js), and a speed or other setting is refused or dropped.
 *
 * Refusals are remembered by cause, with an expiry, in the state folder (voice-refusals.json: a run is
 * one process, and the next run must remember too): a bad key blocks the provider for 6 h, a model the
 * account cannot use blocks that model for 24 h, a quota or a script-specific error blocks nothing (the
 * next reel tries again).
 */
const fs = require("fs");
const path = require("path");
const { sleep } = require("./util/log");
const { writeJsonAtomic } = require("./util/json");
const { STATE_DIR } = require("./util/paths");

const REQUEST_TIMEOUT_MS = 180000;
// eleven_v4 (direct API) and elevenlabs/eleven-v4 (OpenRouter), and v3: their stability takes three steps only.
const ELEVEN_V3_V4 = /(^|\/)eleven[_-]v[34]/;
const EL_BASE = "https://api.elevenlabs.io";

// ---------------------------------------------------------------- refusals and retries

// {"elevenlabs" or "elevenlabs:eleven_v4": expiry ms}
const REFUSALS = path.join(STATE_DIR, "voice-refusals.json");
const readRefusals = () => {
  try { const j = JSON.parse(fs.readFileSync(REFUSALS, "utf8")); return j && typeof j === "object" && !Array.isArray(j) ? j : {}; } catch { return {}; }
};
const isRefused = (name, model) => { const r = readRefusals(); return [name, `${name}:${model}`].some((k) => Number(r[k]) > Date.now()); };

/** Remembers that `key` (a provider, or provider:model) is refused for `ms`; the expired entries are let go. */
function refuse(key, ms) {
  const now = Date.now();
  const live = Object.fromEntries(Object.entries(readRefusals()).filter(([, until]) => Number(until) > now));
  try { writeJsonAtomic(REFUSALS, { ...live, [key]: now + ms }); } catch { /* not remembered: the next run asks again */ }
}

const MODERATION = /moderat|flagged|content policy|safety/i;

/** A provider refusing this script's content (moderation): about the script, not the key or the model. */
const isModeration = (e) => { const s = Number(e?.status) || 0; return s >= 400 && s < 500 && MODERATION.test(String(e?.message || "")); };

/**
 * A failure that is about the script, not the provider: moderation refused it, or no take read it
 * (voice.js speak()'s badRead). Everything else (network, 401/402/429/5xx, a refused model, the
 * deadline, unreadable audio) is the provider's side.
 */
const isScriptFailure = (e) => !!e?.badRead || isModeration(e);

/** What an error says about the provider: block the provider, block the model, or nothing. */
function refusalOf(e) {
  const s = Number(e?.status) || 0;
  const msg = String(e?.message || "");
  if (isModeration(e)) return null; // about this script, not the key or the model
  if (s === 401 && /quota|credit|limit|exceed/i.test(msg)) return null; // out of credits: try again next reel
  if (s === 402) return null;
  if (s === 401 || s === 403) return { scope: "provider", ms: 6 * 3600 * 1000 };
  if ((s === 400 || s === 404 || s === 422) && /model/i.test(msg)) return { scope: "model", ms: 24 * 3600 * 1000 };
  return null; // script-specific or transient
}

const isNetworkError = (e) => (e?.name === "TypeError" && /fetch failed|terminated|network|socket/i.test(String(e?.message || ""))) || /ECONNRESET|ECONNREFUSED|ETIMEDOUT|EAI_AGAIN|ENOTFOUND|UND_ERR/i.test(String(e?.cause?.code || e?.code || ""));
const isTimeout = (e) => e?.name === "TimeoutError" || e?.name === "AbortError";

const deadlineError = () => Object.assign(new Error("voice deadline reached"), { deadline: true });

/** Retries network errors, 429 and 5xx (honouring Retry-After) and a timeout once, within the deadline. */
async function withRetry(fn, deadline) {
  let timeouts = 0;
  for (let attempt = 1; ; attempt++) {
    const left = deadline - Date.now();
    if (left < 5000) throw deadlineError();
    try {
      return await fn(Math.min(REQUEST_TIMEOUT_MS, left));
    } catch (e) {
      const retryable = e.status === 429 || e.status >= 500 || (!e.status && isNetworkError(e)) || (isTimeout(e) && ++timeouts <= 1);
      if (!retryable || attempt >= 3) throw e;
      const wait = Math.min(30000, Math.max(Number(e.retryAfter) * 1000 || 0, 4000 * attempt));
      if (Date.now() + wait > deadline - 5000) throw e;
      await sleep(wait);
    }
  }
}

/** An error a provider sent as a JSON body (with a 200, or in place of audio): its own code becomes the status, so 429/5xx are retried. */
function jsonError(buf, label, what) {
  let j = null;
  try { j = JSON.parse(buf.toString("utf8")); } catch { /* not JSON */ }
  const err = j?.error ?? j;
  const status = Number(err?.code ?? err?.status) || undefined;
  return Object.assign(new Error(`${label} ${what}: ${JSON.stringify(err ?? buf.toString("utf8", 0, 200)).slice(0, 200)}`), { status });
}

const httpError = async (res, label) => Object.assign(new Error(`${label} ${res.status}: ${(await res.text().catch(() => "")).slice(0, 200)}`), { status: res.status, retryAfter: res.headers.get("retry-after") });

// ---------------------------------------------------------------- ElevenLabs direct (ELEVENLABS_API_KEY)

/** v3/v4 accept only three stability steps; snap to the nearest. */
const stabilityFor = (model, s) => (ELEVEN_V3_V4.test(model) ? [0, 0.5, 1].reduce((a, b) => (Math.abs(b - s) < Math.abs(a - s) ? b : a)) : s);

// Lossless first: 128 kbit/s mp3 cuts near 16 kHz and smears the sibilants. A plan that refuses a format
// (pcm needs a Pro plan, 192 kbit/s a Creator one) goes down the list, remembered for the process.
const FORMATS = ["pcm_44100", "mp3_44100_192", "mp3_44100_128"];
let format = 0;
const refusesFormat = (e) => (e.status === 400 || e.status === 403 || e.status === 422) && /output_format|format|pcm|subscription|tier|plan/i.test(e.message);

async function elevenlabs(text, { model, voiceId, apiKey, stability }, timeoutMs) {
  for (;;) {
    const fmt = FORMATS[format];
    const res = await fetch(`${EL_BASE}/v1/text-to-speech/${encodeURIComponent(voiceId)}/with-timestamps?output_format=${fmt}`, {
      method: "POST",
      headers: { "Content-Type": "application/json", "xi-api-key": apiKey },
      body: JSON.stringify({ text, model_id: model, voice_settings: { stability: stabilityFor(model, stability), similarity_boost: 0.8, use_speaker_boost: true } }),
      signal: AbortSignal.timeout(timeoutMs),
    });
    if (!res.ok) {
      const e = await httpError(res, `ElevenLabs ${model}`);
      if (format < FORMATS.length - 1 && refusesFormat(e)) { format++; continue; }
      throw e;
    }
    const data = await res.json();
    if (!data.audio_base64) throw new Error(`ElevenLabs ${model} returned no audio`);
    // (pcm_44100 is raw 16-bit mono samples at 44.1 kHz)
    return { audio: Buffer.from(data.audio_base64, "base64"), ext: fmt.startsWith("pcm") ? "pcm" : "mp3", alignment: data.alignment || data.normalized_alignment || null };
  }
}

// ---------------------------------------------------------------- ElevenLabs through OpenRouter

/** One take of the whole script. mp3 is 44.1 kHz; OpenRouter's pcm is 24 kHz and loses the top octave. */
async function openrouterTts(text, { model, voice, apiKey, baseUrl }, timeoutMs) {
  const res = await fetch(`${baseUrl}/audio/speech`, {
    method: "POST",
    headers: { "Content-Type": "application/json", Authorization: `Bearer ${apiKey}`, "X-Title": "content-factory" },
    body: JSON.stringify({ model, input: text, voice, response_format: "mp3" }),
    signal: AbortSignal.timeout(timeoutMs),
  });
  if (!res.ok) throw await httpError(res, `OpenRouter ${model}`);
  const audio = Buffer.from(await res.arrayBuffer());
  if (/json/i.test(res.headers.get("content-type") || "") || audio.length < 1000) throw jsonError(audio, `OpenRouter ${model}`, "returned no audio");
  return { audio, ext: "mp3" };
}

/**
 * What a take says, word by word with times (ElevenLabs Scribe through OpenRouter), and the language heard. `language`
 * is the one it is told to hear ("en": our own reads are English); null lets it hear which (the owner's own footage).
 */
async function transcribe(file, { model, apiKey, baseUrl, language = "en" }, timeoutMs) {
  const res = await fetch(`${baseUrl}/audio/transcriptions`, {
    method: "POST",
    headers: { "Content-Type": "application/json", Authorization: `Bearer ${apiKey}`, "X-Title": "content-factory" },
    body: JSON.stringify({ model, input_audio: { data: fs.readFileSync(file).toString("base64"), format: path.extname(file).slice(1) || "mp3" }, response_format: "verbose_json", timestamp_granularities: ["word"], ...(language ? { language } : {}) }),
    signal: AbortSignal.timeout(timeoutMs),
  });
  if (!res.ok) throw await httpError(res, `OpenRouter ${model}`);
  const data = await res.json();
  if (data?.error) throw jsonError(Buffer.from(JSON.stringify(data)), `OpenRouter ${model}`, "transcription error");
  // (a missing time is NaN, never 0: a word with no time must not pass as said at the start)
  const time = (v) => (v === null || v === undefined || v === "" ? NaN : Number(v));
  const words = (Array.isArray(data.words) ? data.words : []).filter(Boolean).map((x) => ({ w: String(x.word ?? x.text ?? "").trim(), start: time(x.start), end: time(x.end) }));
  if (!String(data.text || "").trim() && !words.length) throw new Error(`OpenRouter ${model} returned an empty transcript`);
  return { text: String(data.text || ""), words, language: String(data.language || data.language_code || "") };
}

module.exports = {
  ELEVEN_V3_V4, REFUSALS, refuse, isRefused, isScriptFailure, refusalOf,
  withRetry, stabilityFor, elevenlabs, openrouterTts, transcribe, FORMATS,
};
