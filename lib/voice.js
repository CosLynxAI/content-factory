/**
 * Voiceover for reels.
 *
 * The script is written with the storyboard (a `voiceover` line per scene, and a `perform` per line: its feel, intensity
 * 1-5 and the 1-2 words it leans on, which the takes are measured against) and passes the same fact gate as on-screen
 * text. It is spoken BEFORE the film is built, so the director and the agent can land every reveal on its spoken word.
 *
 * The writer directs the read in the line itself: a bracketed performance tag ("[dry amusement]", "[pause]"), a CAPS
 * word, an ellipsis. ElevenLabs reads them as direction (eleven v3 and v4), so they reach its voice calls as written; code
 * adds none. The words, their times and the local voice use the line without its tags (stripTags).
 *
 * The voice is picked once from the keys (voiceTier): ElevenLabs whenever a key is set, config.voice.takes takes of the
 * whole script (one take a request: a read stitched from per-line requests resets its pitch and energy at every seam),
 * comped a sentence at a time (comp: each sentence from the take lib/voiceRead.js finds nearest its lines' perform, every
 * seam checked); with no key, Kokoro-82M on this machine (lib/voiceLocal.js); where
 * that cannot run, no voice, and the cycle tells narrated stories without one (lib/forms.js formFor). A keyed machine
 * whose every provider fails falls back to Kokoro too, when it runs here.
 *  - ElevenLabs direct (ELEVENLABS_API_KEY, optional): /v1/text-to-speech/{voice}/with-timestamps;
 *    character alignment gives exact word timings.
 *  - ElevenLabs through OpenRouter (OPENROUTER_API_KEY, the usual route): /audio/speech with an
 *    ElevenLabs model (config.voice.orModels, default eleven-v4 then eleven-v3) and a premade voice name. It
 *    returns audio only, so the word times are matched back to the script from Scribe's transcript.
 * With an OpenRouter key, ElevenLabs Scribe (config.voice.alignModel, through OpenRouter) hears every take
 * back, the direct route's too (a transcription that fails is asked once more). A take whose transcript does
 * not match the script (a skipped or invented line) is taken again, then the next model or provider goes.
 *
 * The narrator is the series' own (channel.brand.voice: its narrator, chosen once for the channel, or a consented clone
 * with an ElevenLabs key; the founder's own read of the script goes first), unless the treatment casts another the ask
 * names (castOf); with none, the treatment's cast (`voice`: up to 3 names from VOICES, best first), else
 * config.voice.cast, chosen by the hook's audition (lib/voiceAudition.js): config.voice.hookTakes takes of the opening across the cast, each
 * measured and heard by lib/voiceRead.js; the nearest take's narrator reads the script and that take is laid over the
 * read's own opening. With no OpenRouter key no take is heard back: the first narrator cast reads it. Each word Scribe
 * heard otherwise is marked `misheard` on the take's words (voiceAlign.markMisheard): the read's per-line listen.
 *
 * Output: voice.wav (48 kHz mono) + voice.json {provider, model, voice, seconds, approximate,
 * scenes: [{scene, start, end, text}], words: [{w, start, end, scene, misheard?}], script, audition?: [{take, voice, won, note}] (hookKept: a `voice audition` run's),
 * comp?: [{lines, take}], read?: lib/voiceRead.js's read of the final take}.
 * `approximate` is true only when word times had to be estimated (no usable alignment or transcript). Cached by
 * script, cast and audition; estimated timings are never cached.
 *
 * When no take is made, why matters (a narrated reel is never made without its voice, index.js):
 *  - a provider failed on its own side (network, 401/402/429/5xx, a refused model or key): the local voice reads
 *    it when it runs here; else synthesizeVoice returns null, and the story is tried again later at no cost to it
 *    (that provider may read it then);
 *  - every provider that ran failed on the script itself (moderation refused it, or no take read it; one
 *    the deadline left untried does not count): it throws a VOICE_SCRIPT_FAILED error, a failure of the
 *    story that uses up one of its attempts.
 */
const fs = require("fs");
const path = require("path");
const config = require("../config");
const { logger } = require("./util/log");
const { ffmpeg, probe, activeLevel } = require("./util/media");
const { writeJsonAtomic, retryBusy } = require("./util/json");
const { splitWords, spacelessWords } = require("./util/text");
const { shortHash } = require("./util/hash");
const { STATE_DIR } = require("./util/paths");
const { TAG, wordsFromAlignment, estimateWords, readCheck, goodRead, wordsFromTranscript, markMisheard, timedWords, plausibleTimings } = require("./voiceAlign");
const { refuse, isRefused, isScriptFailure, refusalOf, withRetry, elevenlabs, openrouterTts, transcribe } = require("./voiceProviders");
const { hookCount, takePlan, rankTakes, spliceHook } = require("./voiceAudition");
const { paceOf } = require("./timeline");
const voiceRead = require("./voiceRead");
const local = require("./voiceLocal");
const { channelLanguage } = require("./channel");

const CACHE = path.join(STATE_DIR, "voice-cache");
const CACHE_VERSION = "v4"; // bump when a change makes old takes wrong
const cacheDays = () => config.advanced.keepDays.voiceCache;
// Room for every model in the chain, with retries and a slow upload for the transcription.
const stageDeadlineMs = () => config.budgets.voiceMinutes * 60 * 1000;
// The error code of a voice failure that is the script's (a story failure; VOICE_FAILED is the infrastructure one).
const VOICE_SCRIPT_FAILED = "VOICE_SCRIPT_FAILED";

/**
 * The cast the storyboard picks a narrator from, per piece: ElevenLabs' premade voices as OpenRouter
 * names them, with ElevenLabs' own character notes. (Its two character voices, a "fierce warrior"
 * and a "husky trickster", are left out: they do not narrate a reel.)
 */
const VOICES = {
  adam: "American man, deep and firm: confident, a little dominant",
  alice: "British woman, clear and engaging: an educator",
  bella: "American woman, bright and warm: professional",
  bill: "American, older man, wise and balanced: documentary",
  brian: "American man, deep and resonant: comforting",
  charlie: "Australian man, deep and confident: energetic, conversational",
  chris: "American man, charming and down-to-earth: casual",
  daniel: "British man, steady: a broadcaster",
  dave: "British man, young, Essex: casual and conversational",
  eric: "American man, smooth: trustworthy",
  george: "British man, warm: a captivating storyteller",
  jessica: "American, young woman, playful and bright: warm",
  jeremy: "American, young man: conversational and natural",
  laura: "American, young woman, enthusiastic: quirky",
  liam: "American, young man, energetic: a social media creator",
  lily: "British woman, velvety: an actress",
  matilda: "American woman, knowledgeable: professional",
  river: "American, relaxed and neutral: informative",
  roger: "American man, laid-back and resonant: casual",
  sarah: "American woman, mature: reassuring and confident",
  will: "American, young man, relaxed: an optimist",
};

// The cast by voice id, sent on both routes (OpenRouter knows dave and jeremy only by id).
const VOICE_IDS = {
  dave: "CYw3kZ02Hs0563khs1Fj", jeremy: "bVMeCyTHy58xNoL34h3p",
  adam: "pNInz6obpgDQGcFmaJgB", alice: "Xb7hH8MSUJpSbSDYk0k2", bella: "hpp4J3VqNfWAUOO0d1Us", bill: "pqHfZKP75CvOlQylNhV4",
  brian: "nPczCjzI2devNBz1zQrb", charlie: "IKne3meq5aSn9XLyUdCD", chris: "iP95p4xoKVk53GoZ742B", daniel: "onwK4e9ZLuTAKqWW03F9",
  eric: "cjVigY5qzO86Huf0OWal", george: "JBFqnCBsd6RMkjVDRZzb", jessica: "cgSgspJ2msm6clMCkdW9", laura: "FGY2WhTYpPnrIDTdsKH5",
  liam: "TX3LPaxmHKxFdv7VOQHJ", lily: "pFZP5JQG7iQjIQuC4Bku", matilda: "XrExE9yKIg1WjnnlVkGX", river: "SAz9YHcvj6GT2YYXdXww",
  roger: "CwhRBWXzGAHq8TQ4Fs17", sarah: "EXAVITQu4vr4xnSDxMaL", will: "bIHbv24MWmeRgasZH58o",
};

// A narrator cast by its ElevenLabs voice id ("id:<id>": any voice in the account's library, `voice voices` lists them).
const VOICE_ID = /^id:([A-Za-z0-9]{12,40})$/;

/**
 * A cast entry as the voice it names: a VOICES name (lowercased), or with an ElevenLabs key on the direct route a voice
 * id ("id:<id>": the account's own voices and those added from ElevenLabs' voice library); "" for anything else.
 */
function castable(x, keys = config.keys) {
  const s = String(x || "").trim();
  if (Object.hasOwn(VOICES, s.toLowerCase())) return s.toLowerCase();
  const id = VOICE_ID.exec(s)?.[1];
  return id && keys.elevenlabs ? id : "";
}

/**
 * The voices this machine can cast, matching `words` (all of them in a voice's name, labels or description): the
 * account's ElevenLabs voices by id when there is a direct key (GET /v1/voices, free), else the VOICES cast.
 * [{ cast ("<name>" or "id:<id>"), name, about }].
 */
async function voiceList(words = "", { keys = config.keys, fetchFn = fetch } = {}) {
  const want = String(words).toLowerCase().split(/\s+/).filter(Boolean);
  let all = Object.entries(VOICES).map(([name, about]) => ({ cast: name, name, about }));
  if (keys.elevenlabs) {
    const r = await fetchFn("https://api.elevenlabs.io/v1/voices", { headers: { "xi-api-key": keys.elevenlabs }, signal: AbortSignal.timeout(30000) });
    if (!r.ok) throw new Error(`ElevenLabs lists no voices (HTTP ${r.status})`);
    all = ((await r.json())?.voices || []).map((v) => ({ cast: `id:${v.voice_id}`, name: String(v.name || ""), about: [v.category, ...Object.values(v.labels || {}), v.description].filter(Boolean).join(", ").slice(0, 200) }));
  }
  return all.filter((v) => want.every((w) => `${v.name} ${v.about}`.toLowerCase().includes(w)));
}

/**
 * The narrators a reel is read by: the series' own (brandVoice: its narrator, the audition hears it alone; a consented
 * clone needs the direct route), unless the storyboard casts another the ask names (its `voice`, quoted by its
 * `voiceAsked`: the ask's words naming it); with no series narrator, the storyboard's cast (a name or an "id:<id>", or a
 * list of them best first, at most 3, the ones it cannot cast dropped: castable), else config.voice.cast. The hook's
 * audition chooses among them.
 */
function castOf(storyboard) {
  const raw = Array.isArray(storyboard?.voice) ? storyboard.voice : [storyboard?.voice];
  const picks = [...new Set(raw.map((x) => castable(x)).filter(Boolean))].slice(0, 3);
  const asked = String(storyboard?.voiceAsked || "").toLowerCase();
  if (picks.some((p) => new RegExp(`\\b${p}\\b`, "i").test(asked))) return picks;
  const own = brandVoice();
  if (own.clone && config.keys.elevenlabs) return [own.clone];
  if (own.narrator) return [own.narrator];
  return picks.length ? picks : config.voice.cast;
}

/** The cast against the series' narrator, said by the voice verbs: "" when the series has none or reads as its own. */
function castNote(storyboard) {
  const series = castOf({}), cast = castOf(storyboard);
  const own = brandVoice();
  if (!own.narrator && !(own.clone && config.keys.elevenlabs)) return "";
  if (cast[0] !== series[0]) return `CAST: ${cast.join(", ")} in place of the series' narrator (${series[0]}), as the ask names it.`;
  const raw = Array.isArray(storyboard?.voice) ? storyboard.voice : [storyboard?.voice];
  const named = raw.map((x) => castable(x)).filter((x) => x && x !== series[0]);
  return named.length ? `CAST: the series' narrator (${series[0]}) reads, not ${named.join(", ")}: another reads only where storyboard.json "voiceAsked" quotes the ask's words naming it.` : "";
}

/**
 * The brand's voice (channel.brand.voice), a voice per tier: { narrator (a VOICES name), clone (an ElevenLabs
 * voice id, only with its consent ticked), own (the founder reads each script), local (lib/voiceLocal.js's recipe) }.
 */
function brandVoice() {
  const v = require("./brand").kit().voice;
  return { narrator: Object.hasOwn(VOICES, v.narrator) ? v.narrator : "", clone: v.clone?.consent && v.clone.voiceId ? v.clone.voiceId : "", own: v.own === true, local: v.local || "" };
}

const stripTags = (t) => String(t || "").replace(TAG, " ").replace(/\s+/g, " ").trim();
// (a Japanese or Thai line is many words with no space between them: each is a word of its own, as the captions set it)
const wordsOf = (t) => splitWords(stripTags(t)).flatMap((w) => spacelessWords(w, channelLanguage().tag));
/** The spoken script: one entry per scene that has a voiceover line, in order (the vocal direction is part of the take: a new direction is a new take). */
function scriptOf(storyboard) {
  return (storyboard.scenes || [])
    .map((s, i) => ({ scene: i + 1, text: s && typeof s.voiceover === "string" ? s.voiceover.trim() : "", perform: s && typeof s.perform === "string" ? s.perform.trim() : (s?.perform ?? null) }))
    .filter((s) => stripTags(s.text));
}

/** Groups word timings into per-scene windows. */
function sceneWindows(script, words) {
  let k = 0;
  return script.map((s) => {
    const n = wordsOf(s.text).length;
    const mine = words.slice(k, k + n);
    k += n;
    return { scene: s.scene, start: mine[0]?.start ?? 0, end: mine[mine.length - 1]?.end ?? 0, text: stripTags(s.text) };
  });
}

// ---------------------------------------------------------------- the take as clips

// A line's clip starts CLIP_IN before its first word and ends CLIP_OUT after its last, never past half the pause to its
// neighbour's word (no clip carries the next line's breath); every clip edge fades over XFADE, the 10-20 ms crossfade an
// editor lays at a voice cut.
const CLIP_IN = 0.08, CLIP_OUT = 0.2, XFADE = 0.015;
const r3 = (x) => Math.round(x * 1000) / 1000;

/**
 * The take's clip table: one clip a script line, cut at its word edges from the word timings the take already has (no
 * re-synthesis: the pitch stays continuous), [{ line, from, to, first, last }] in the take's seconds (`first`/`last` its
 * first word's start and last word's end); [] for a take with no timed lines.
 */
function clipsOf(take) {
  const sc = (take?.scenes || []).filter((s) => Number.isFinite(s?.start) && Number.isFinite(s?.end) && s.end > s.start);
  const end = Number(take?.seconds) || (sc.length ? sc[sc.length - 1].end : 0);
  return sc.map((s, i) => {
    const before = i ? (sc[i - 1].end + s.start) / 2 : 0;
    const after = i + 1 < sc.length ? (s.end + sc[i + 1].start) / 2 : end;
    return { line: s.scene, from: r3(Math.max(before, s.start - CLIP_IN)), to: r3(Math.min(after, s.end + CLIP_OUT)), first: s.start, last: s.end };
  });
}

/**
 * Lays `clips` ([{ file, from, to, at, gain? (dB) }]) into one mono 48 kHz wav `out`, each edge faded over XFADE (where two
 * overlap, a crossfade). Written atomically; returns `out`.
 */
function layClips(clips, out) {
  const args = [], chains = [], labels = [];
  clips.forEach((c, i) => {
    const len = c.to - c.from, fade = Math.min(XFADE, len / 4);
    args.push("-i", c.file);
    chains.push(`[${i}:a]atrim=${c.from.toFixed(3)}:${c.to.toFixed(3)},asetpts=PTS-STARTPTS,aresample=48000,volume=${(c.gain || 0).toFixed(2)}dB,afade=t=in:d=${fade.toFixed(3)},afade=t=out:st=${Math.max(0, len - fade).toFixed(3)}:d=${fade.toFixed(3)},adelay=${Math.round(c.at * 1000)}:all=1[c${i}]`);
    labels.push(`[c${i}]`);
  });
  const tmp = `${out}.lay.wav`;
  try {
    ffmpeg([...args, "-filter_complex", `${chains.join(";")};${labels.join("")}amix=inputs=${labels.length}:normalize=0:dropout_transition=0,aresample=48000[a]`, "-map", "[a]", "-ac", "1", "-ar", "48000", tmp], { timeoutMs: 120000 });
    retryBusy(() => fs.renameSync(tmp, out));
  } finally {
    fs.rmSync(tmp, { force: true });
  }
  return out;
}

// ---------------------------------------------------------------- shared audio steps

/** Decodes provider audio (mp3, or ElevenLabs' raw pcm_44100) into a 48 kHz mono WAV, written atomically. */
function toWav(buf, ext, out) {
  const raw = `${out}.src.${ext}`;
  const tmp = `${out}.tmp.wav`;
  fs.writeFileSync(raw, buf);
  try {
    ffmpeg([...(ext === "pcm" ? ["-f", "s16le", "-ar", "44100", "-ac", "1"] : []), "-i", raw, "-af", "aresample=48000:resampler=soxr", "-ac", "1", tmp], { timeoutMs: 120000 });
    // (antivirus holds a just-written file for a moment on Windows: a paid take is never lost to it)
    retryBusy(() => fs.renameSync(tmp, out));
  } finally {
    fs.rmSync(raw, { force: true });
    fs.rmSync(tmp, { force: true });
  }
}

/**
 * Scribe's transcript of a take (through OpenRouter), asked for once more when it fails (an error, an empty
 * answer); null when the second try fails too, or the deadline is reached.
 */
async function hearBack(mp3, hear, deadline) {
  for (let attempt = 1; ; attempt++) {
    try {
      return await withRetry((t) => transcribe(mp3, hear, t), deadline);
    } catch (e) {
      const last = attempt >= 2 || e.deadline;
      logger.warn(`Factory voice: transcription failed (${e.message}); ${last ? "the take is used unchecked, on estimated word timings unless the provider timed them" : "asking once more"}.`);
      if (last) return null;
    }
  }
}

/**
 * One take as `outWav`, heard back by Scribe when `hear` is set ({model, apiKey, baseUrl}): {words,
 * approximate, read}. ElevenLabs direct times the words itself (its character alignment); otherwise the
 * transcript's words are matched back to the script, else the timings are estimated. `read` is how the take
 * reads the script (readCheck), null when nobody heard it.
 */
async function takeOf(got, text, expected, outWav, hear, deadline) {
  // (Scribe hears the provider's mp3 as sent, or the wav made from a lossless take)
  const mp3 = got.ext === "mp3" ? `${outWav}.take.mp3` : outWav;
  if (got.ext === "mp3") fs.writeFileSync(mp3, got.audio);
  try {
    toWav(got.audio, got.ext, outWav);
    const { seconds } = probe(outWav);
    const aligned = got.alignment ? wordsFromAlignment(got.alignment, expected) : null;
    const heard = hear ? await hearBack(mp3, hear, deadline) : null;
    // (a transcript can come as timed words with no text: what it heard is then its words)
    const read = heard ? readCheck(stripTags(text), heard.text.trim() || heard.words.map((x) => x.w).join(" ")) : null;
    // (a provider alignment with missing, non-numeric or non-monotonic times collapses words onto zero:
    // only finite, ordered, inside-the-take times with a plausible spread count as exact)
    const alignedOk = Array.isArray(aligned) && aligned.length && aligned.every((w) => Number.isFinite(w.start) && Number.isFinite(w.end) && w.end >= w.start)
      && aligned[0].start >= 0 && aligned[aligned.length - 1].end <= seconds + 0.25 && aligned.every((w, i) => !i || w.start >= aligned[i - 1].start) && plausibleTimings(aligned, seconds);
    // (hearing was asked for but the transcription failed: the take goes out without its script-read check)
    const unchecked = Boolean(hear) && !heard;
    // (each script word Scribe heard otherwise is marked on the take's words: the voice read's per-line listen)
    const listened = (ws) => (heard ? markMisheard(ws, expected, heard.words) : ws);
    if (alignedOk) return { words: listened(aligned), approximate: false, read, unchecked };
    // A transcript with no timed word hears the take but times nothing: its timings would only be an estimate.
    const words = heard && timedWords(heard.words).length ? wordsFromTranscript(expected, heard.words, seconds) : null;
    if (words && plausibleTimings(words, seconds)) return { words: listened(words), approximate: false, read, unchecked };
    return { words: estimateWords(expected, 0.05, Math.max(0.5, seconds - 0.2)), approximate: true, read, unchecked };
  } finally {
    if (mp3 !== outWav) fs.rmSync(mp3, { force: true });
  }
}

/**
 * The whole script in one take from provider `name` (ElevenLabs direct, or through OpenRouter), heard back
 * by Scribe when `opts.hear` is set. A take that does not read the script gets one more try; the better of
 * the two is kept when it only misses a word here and there (score >= 0.7, no hole, the ending said, every figure
 * said: a misread number is a misread, voiceAlign.misreadFigures), else
 * it throws a bad read and the next model or provider goes. A take nobody could hear is used as it is, and
 * a second take that fails keeps a first that is good enough.
 */
async function speak(name, text, expected, opts, outWav, deadline, takes = 2) {
  const best = `${outWav}.best.wav`;
  const misread = (read) => (read.figures.length ? `, figures misread: ${read.figures.join(", ")}` : "");
  let kept = null;
  try {
    for (let take = 1; take <= takes; take++) {
      let r;
      try {
        const got = await withRetry((t) => (name === "elevenlabs" ? elevenlabs(text, opts, t) : openrouterTts(text, opts, t)), deadline);
        r = await takeOf(got, text, expected, outWav, opts.hear, deadline);
      } catch (e) {
        if (!kept || !goodRead(kept.read, 0.7)) throw e;
        logger.warn(`Factory voice: ${opts.model} take ${take} failed (${e.message}).`);
        break;
      }
      if (!r.read || goodRead(r.read)) return r;
      logger.info(`Factory voice: ${opts.model} take ${take} does not read the script (match ${r.read.score.toFixed(2)}, longest hole ${r.read.gap} words${r.read.tailMissing ? ", the ending missing" : ""}${misread(r.read)}).`);
      // (a take that says every figure beats a closer one that misreads one: only it can be kept)
      if (!kept || r.read.figures.length < kept.read.figures.length || (r.read.figures.length === kept.read.figures.length && r.read.score > kept.read.score)) { kept = r; fs.copyFileSync(outWav, best); }
    }
    const r = kept.read;
    if (goodRead(r, 0.7)) {
      fs.copyFileSync(best, outWav);
      logger.warn(`Factory voice: keeping the closest take (match ${r.score.toFixed(2)}).`);
      return kept;
    }
    throw Object.assign(new Error(`the take does not read the script (transcript match ${r.score.toFixed(2)}, hole ${r.gap} words${r.tailMissing ? ", ending missing" : ""}${misread(r)})`), { badRead: true });
  } finally {
    fs.rmSync(best, { force: true });
  }
}

// ---------------------------------------------------------------- the comp

// A comp is cut where a sentence closes (never mid-thought: a take's pitch runs on across a comma).
const CLOSES = /[.?!…]["'’”)\]]*$/;
// The level a take is brought to (take 1's) moves it at most this far; a seam holds under these jumps.
const MATCH_DB = 3, SEAM_DB = 1.5, SEAM_ST = 2;

/** `words` with each word's scene (its script line), and the take as clipsOf reads it: { file, words, scenes, seconds }. */
function timedTake(script, words, file) {
  const scenes = sceneWindows(script, words);
  let k = 0;
  for (const sw of scenes) for (let n = wordsOf(sw.text).length; n > 0; n--) if (words[k]) words[k++].scene = sw.scene;
  return { file, words, scenes, seconds: probe(file).seconds };
}

/** The script's lines as voiceRead scores them: [{scene, say, perform}], each perform from its scene. */
const linesFor = (script, storyboard) => script.map((s) => ({ scene: s.scene, say: stripTags(s.text), perform: storyboard?.scenes?.[s.scene - 1]?.perform || null }));

/**
 * The comp: `takes` ([{file, words, read}], timed takes of the whole script, take 1 first) laid a sentence at a time into
 * `out`, each sentence from the take whose lines are nearest their perform (voiceRead distance), brought to take 1's
 * level (within MATCH_DB), each edge faded (layClips). A seam holds when the take cut to starts its
 * sentence within SEAM_DB and SEAM_ST of where the take cut from would have (voiceRead.seam, 100 ms of each); a nearer
 * take that breaks it gives way to the next, else the sentence stays in the take before it. { words, comp: [{lines,
 * take}], seams: [{line, level, pitch}] }, or null when no take has clips for every sentence.
 */
function comp(takes, script, out) {
  const units = [];
  let cur = [];
  for (const s of script) { cur.push(s.scene); if (CLOSES.test(stripTags(s.text))) { units.push(cur); cur = []; } }
  if (cur.length) units.push(cur);
  const clips = takes.map((t) => new Map(clipsOf(t).map((c) => [c.line, c])));
  const can = (k, u) => u.every((line) => clips[k].has(line));
  // (no take can lay every sentence: skip the comp, the caller keeps take 1 whole instead of reading a missing clip)
  if (units.some((u) => !takes.some((_, k) => can(k, u)))) return null;
  const level = takes.map((t) => activeLevel(t.file));
  const gain = level.map((l) => (Number.isFinite(l) && Number.isFinite(level[0]) ? Math.max(-MATCH_DB, Math.min(MATCH_DB, level[0] - l)) : 0));
  const dist = (k, u) => { const d = takes[k].read.lines.filter((l) => u.includes(l.scene)).map((l) => l.distance).filter(Number.isFinite); return d.length ? d.reduce((a, b) => a + b, 0) / d.length : Infinity; };
  const onset = (k, u) => clips[k].get(u[0]).first;
  const picks = [], seams = [];
  units.forEach((u, i) => {
    const order = takes.map((_, k) => k).filter((k) => can(k, u)).sort((a, b) => dist(a, u) - dist(b, u) || a - b);
    const prev = picks[i - 1];
    let take = order[0] ?? 0;
    if (i && take !== prev) {
      take = prev;
      for (const k of order) {
        if (k === prev) break;
        const sm = voiceRead.seam(takes[prev].file, onset(prev, u), takes[k].file, onset(k, u), gain[k] - gain[prev]);
        if (sm.ok) { seams.push({ line: u[0], level: sm.level, pitch: sm.pitch }); take = k; break; }
      }
      if (!can(take, u)) take = order[0];
    }
    picks.push(take);
  });
  const laid = [], words = [];
  let at = 0;
  units.forEach((u, i) => {
    const k = picks[i], a = clips[k].get(u[0]), b = clips[k].get(u[u.length - 1]);
    // (each sentence after its own take's pause before it, never over the clip before: laid end to end, every sentence gap was CLIP_OUT + CLIP_IN)
    const tw = takes[k].words, f = tw.findIndex((w) => u.includes(w.scene));
    if (words.length && f > 0) at = Math.max(at, words[words.length - 1].end + tw[f].start - tw[f - 1].end - (a.first - a.from));
    laid.push({ file: takes[k].file, from: a.from, to: b.to, at: r3(at), gain: gain[k] });
    for (const w of takes[k].words) if (u.includes(w.scene)) words.push({ ...w, start: r3(w.start - a.from + at), end: r3(w.end - a.from + at) });
    at += b.to - a.from;
  });
  layClips(laid, out);
  const runs = [];
  units.forEach((u, i) => { const last = runs[runs.length - 1]; if (last && last.take === picks[i] + 1) last.lines.push(...u); else runs.push({ lines: [...u], take: picks[i] + 1 }); });
  return { words, comp: runs, seams };
}

/**
 * config.voice.takes takes of the whole script on provider `name`, each heard back and read
 * (voiceRead), then comped (comp) into `outWav`. The direct route alternates stability Creative (0, the most
 * expressive) and Natural (0.5). A take that fails after one good one is let go; a take nobody heard (no Scribe) is the
 * read alone. { words, approximate, unchecked, comp?, seams? }.
 */
async function speakTakes(name, script, expected, opts, outWav, deadline, storyboard) {
  const text = script.map((s) => s.text).join(" ");
  const lines = linesFor(script, storyboard);
  const n = Math.max(1, config.voice.takes);
  const takes = [];
  // (a take whose hearing back failed went out unchecked: the result says so, as one take's does)
  let unchecked = false;
  try {
    for (let i = 0; i < n; i++) {
      const file = i ? `${outWav}.take-${i + 1}.wav` : outWav;
      let r;
      try {
        r = await speak(name, text, expected, { ...opts, stability: i % 2 ? 0.5 : 0 }, file, deadline);
      } catch (e) {
        if (!takes.length) throw e;
        logger.warn(`Factory voice: take ${i + 1} of the script failed (${e.message}); the comp uses ${takes.length}.`);
        break;
      }
      if (r.approximate) { if (!takes.length) return r; break; }
      const t = timedTake(script, r.words, file);
      takes.push({ ...t, read: voiceRead.readVoice(file, t.words, lines, { heard: !r.unchecked }) });
      unchecked ||= r.unchecked === true;
    }
    if (takes.length < 2) return { words: takes[0].words, approximate: false, unchecked };
    const mixed = `${outWav}.comp.wav`;
    const c = comp(takes, script, mixed);
    if (!c) {
      logger.warn("Factory voice: no take lays every sentence; keeping take 1 whole.");
      return { words: takes[0].words, approximate: false, unchecked };
    }
    retryBusy(() => fs.renameSync(mixed, outWav));
    const mean = (rows) => rows.reduce((a, l) => a + (l.distance || 0), 0) / Math.max(1, rows.length);
    logger.info(`Factory voice: ${takes.length} takes comped (${c.comp.map((x) => `lines ${x.lines[0]}-${x.lines[x.lines.length - 1]} from take ${x.take}`).join(", ")}); take 1 sits ${mean(takes[0].read.lines).toFixed(2)} from the direction.`);
    return { words: c.words, approximate: false, comp: c.comp, seams: c.seams, unchecked };
  } finally {
    for (let i = 1; i < n; i++) fs.rmSync(`${outWav}.take-${i + 1}.wav`, { force: true });
  }
}

/**
 * The hook's audition (lib/voiceAudition.js) on provider `p`: config.voice.hookTakes takes of the hook lines across
 * the `cast`, all at once, each heard back by Scribe (a take that misreads them or cannot be timed is dropped), then
 * measured by lib/voiceRead.js and ranked (voiceAudition.rankTakes: nearest its lines' perform, lively against the gold
 * narrators, at the faceless pace band, config.voice.pace). The nearest as {voice, file, words, n (its word count), notes, ties, all}; null when there is
 * nothing to choose (no Scribe, no hook lines, fewer than two takes asked) or no take came back: the read then goes ahead
 * in the first narrator cast. The takes are written next to `base` and are the caller's to remove (files).
 */
async function audition(p, cast, script, { optsFor, hear, deadline, base, files, storyboard = null }) {
  const v = config.voice;
  const k = hookCount(script.map((s) => stripTags(s.text)));
  if (!hear || !k || !(v.hookTakes >= 2)) return null;
  const hookLines = script.slice(0, k);
  const takes = (await Promise.all(takePlan(cast, v.hookTakes).map(async ({ voice }, i) => {
    const file = `${base}.hook-${i + 1}.wav`;
    files.push(file);
    const lines = hookLines.map((x) => x.text).join(" ");
    try {
      const got = await withRetry((t) => (p.name === "elevenlabs" ? elevenlabs(lines, optsFor(voice), t) : openrouterTts(lines, optsFor(voice), t)), deadline);
      const r = await takeOf(got, lines, wordsOf(lines), file, hear, deadline);
      if (r.approximate || !r.read || !goodRead(r.read)) return null;
      const t = timedTake(hookLines, r.words, file);
      return { voice, file, words: r.words, read: voiceRead.readVoice(file, t.words, linesFor(hookLines, storyboard), { heard: true }) };
    } catch (e) {
      logger.warn(`Factory voice: hook take ${i + 1} (${voice}) failed (${e.message}).`);
      return null;
    }
  }))).filter(Boolean);
  const won = (t, notes, ties = []) => ({ ...t, n: wordsOf(hookLines.map((x) => x.text).join(" ")).length, notes, ties, all: takes.map((x) => ({ file: x.file, words: x.words, voice: x.voice })) });
  if (!takes.length) return null;
  const { scores, best, ties } = rankTakes(takes);
  const noteOf = (t, i) => `score ${scores[i]} (lower is nearer): pitch range ${t.read.film.pitchRange} st, ${Math.round(paceOf(t.words) * 100) / 100} words/s${t.read.lines.map((l) => (l.stress ? `; "${l.stress.word}" ${l.stress.ok ? "leaned on" : "not leaned on"}` : "") + (l.heard?.misheard.length ? `; heard ${l.heard.misheard.map((m) => `"${m.w}" as "${m.as}"`).join(", ")}` : "")).join("")}`;
  const notes = takes.map((t, i) => ({ take: i + 1, voice: t.voice, won: i === best, score: scores[i], note: noteOf(t, i) }));
  logger.info(`Factory voice: the hook auditioned ${takes.length} takes (${[...new Set(takes.map((t) => t.voice))].join(", ")}); take ${best + 1} (${takes[best].voice}) is nearest: ${notes[best].note}${ties.length > 1 ? `; takes ${ties.map((i) => i + 1).join(", ")} tie` : ""}.`);
  return won(takes[best], notes, ties.map((i) => i + 1));
}

/**
 * The narration on this machine (lib/voiceLocal.js), with no key: the first narrator cast, in Kokoro's voice or blend
 * of their kind (localVoiceOf), the script read as directed (each scene's `perform`), its word timings
 * the model's own and its pieces the take's clips. Cached like a take. null, logged, when the local voice is not this
 * machine's (`t`: voiceTier, or localTier when every keyed provider failed) or fails: a failure is recorded, so the next
 * run makes its reels unnarrated.
 */
async function speakHere(storyboard, script, text, expected, outDir, t = voiceTier()) {
  const { tier, why } = t;
  if (tier !== "local") {
    logger.warn(`Factory voice: no voice on this machine (${why}).`);
    return null;
  }
  const recipe = localVoiceOf(castOf(storyboard)[0]);
  const voiceName = typeof recipe === "string" ? recipe : `${recipe.a}+${recipe.b}@${recipe.mix}`;
  const lines = script.map((s) => ({ scene: s.scene, say: stripTags(s.text), perform: storyboard.scenes?.[s.scene - 1]?.perform }));
  const hash = shortHash(`${CACHE_VERSION}|local-perform|${config.voice.local.model}|${JSON.stringify(recipe)}|${JSON.stringify(lines)}`, 16);
  const cachedWav = path.join(CACHE, `${hash}.wav`);
  const cachedJson = path.join(CACHE, `${hash}.json`);
  let manifest = null;
  try { if (fs.existsSync(cachedWav)) manifest = JSON.parse(fs.readFileSync(cachedJson, "utf8")); } catch { manifest = null; }
  if (!manifest) {
    try {
      const r = await local.perform(lines, recipe, cachedWav);
      // (the script's own words, tags left out, on the model's timings)
      const words = r.words.map((w, i) => ({ ...w, w: expected[i] ?? w.w }));
      manifest = { provider: "local", model: config.voice.local.model, voice: voiceName, recipe, seconds: r.seconds, approximate: r.approximate, scenes: sceneWindows(script, words), words, clips: r.clips, script: text };
      writeJsonAtomic(cachedJson, manifest);
    } catch (e) {
      fs.rmSync(cachedWav, { force: true });
      local.fail(e.message);
      logger.warn(`Factory voice: the local voice failed (${e.message}); this machine makes its reels unnarrated until it is tested again.`);
      return null;
    }
  }
  const wav = path.join(outDir, "voice.wav");
  const manifestFile = path.join(outDir, "voice.json");
  fs.copyFileSync(cachedWav, wav);
  fs.writeFileSync(manifestFile, JSON.stringify(manifest, null, 2));
  logger.info(`Factory voice: local ${manifest.voice}, ${manifest.seconds}s${manifest.approximate ? ", some word timings spread by syllables" : ""}.`);
  return { ...manifest, file: wav, manifestFile };
}

// The founder's own read of a job's script (channel.brand.voice.own), sent from the studio's Sound page.
const OWN_READ = /^voice-own\.(wav|mp3|m4a|webm|ogg)$/i;

/**
 * The founder's own read (a voice-own.<ext> recording in the job, `outDir`) as the take: heard back (lib/transcribe.js:
 * Scribe with an OpenRouter key, else Whisper here), checked against the script like any take, its words timed from the
 * transcript. null when there is no recording, or it does not read this script (logged: a narrator reads it instead).
 */
async function ownRead(script, text, expected, outDir) {
  const name = fs.readdirSync(outDir).find((f) => OWN_READ.test(f));
  if (!name) return null;
  const wav = path.join(outDir, "voice.wav");
  const tmp = `${wav}.own.wav`;
  // (a corrupt upload is a rejected read, never a thrown take: the narrator fallback still runs)
  const fail = (why) => { fs.rmSync(tmp, { force: true }); logger.warn(why); return null; };
  try {
    ffmpeg(["-i", path.join(outDir, name), "-af", "aresample=48000:resampler=soxr", "-ac", "1", tmp], { timeoutMs: 120000 });
    const { seconds } = probe(tmp);
    if (!(seconds > 0)) throw new Error("no audio");
  } catch (e) { return fail(`Factory voice: the founder's recording (${name}) is not usable audio (${String(e.message).slice(0, 120)}); a narrator reads the script.`); }
  // (the founder's file is checked before it becomes the take: a rejected read never touches voice.wav or voice.json)
  let heard;
  try { heard = await require("./transcribe").transcribe(tmp, { language: channelLanguage().base }); } catch (e) { return fail(`Factory voice: the founder's read was not heard back (${e.message}); a narrator reads the script.`); }
  const read = readCheck(stripTags(text), heard.text?.trim() || heard.words.map((x) => x.w).join(" "));
  if (!goodRead(read, 0.7)) return fail(`Factory voice: the founder's read (${name}) does not read this script (match ${read.score.toFixed(2)}, hole ${read.gap} words); a narrator reads it.`);
  retryBusy(() => fs.renameSync(tmp, wav));
  const words = markMisheard(wordsFromTranscript(expected, heard.words, seconds), expected, heard.words);
  const scenes = timedTake(script, words, wav).scenes;
  const manifest = { provider: "own", model: heard.tier || "", voice: "the brand's own", seconds: Number(seconds.toFixed(3)), approximate: false, scenes, words, script: text };
  const manifestFile = path.join(outDir, "voice.json");
  fs.writeFileSync(manifestFile, JSON.stringify(manifest, null, 2));
  logger.info(`Factory voice: the founder's own read (${name}), ${manifest.seconds}s.`);
  return { ...manifest, file: wav, manifestFile };
}

/** The take with its voice read (voiceRead) in voice.json, measured when it has none yet (the local and own routes). */
function withRead(take, script, storyboard) {
  if (!take || take.read || take.approximate) return take;
  try {
    const read = voiceRead.readVoice(take.file, take.words, linesFor(script, storyboard), { heard: take.provider === "own" });
    const { file, manifestFile, ...manifest } = take;
    fs.writeFileSync(manifestFile, JSON.stringify({ ...manifest, read }, null, 2));
    return { ...take, read };
  } catch (e) {
    logger.warn(`Factory voice: the take was not read (${e.message}).`);
    return take;
  }
}

// The line a narrator's sample says (the Brand kit's narrator picker), read like a reel's.
const SAMPLE = "Your phone keeps a shared list of the world's clock rules. Your oven? It just waits for you.";

/**
 * A narrator's sample (`name`: a VOICES name) on this machine's tier, cached in the voice cache: the first keyed provider
 * that answers, else the local voice in its recipe for that narrator. Returns the wav's path; throws when nothing speaks.
 */
async function sample(name) {
  if (!Object.hasOwn(VOICES, name)) throw new Error(`no narrator "${name}"`);
  fs.mkdirSync(CACHE, { recursive: true });
  const p = keyedProviders().find((x) => !isRefused(x.name, x.model));
  const out = path.join(CACHE, `sample-${CACHE_VERSION}-${name}-${p ? `${p.name}-${p.model}` : "local"}.wav`.replace(/[^\w.-]+/g, "_"));
  if (fs.existsSync(out)) return out;
  if (p) {
    const opts = optsOf(p, null)(name);
    const got = await withRetry((t) => (p.name === "elevenlabs" ? elevenlabs(SAMPLE, opts, t) : openrouterTts(SAMPLE, opts, t)), Date.now() + 60000);
    toWav(got.audio, got.ext, out);
    return out;
  }
  if ((await readyTier(localTier)).tier !== "local") throw new Error("no voice on this machine to speak a sample");
  await local.perform([{ scene: 1, say: SAMPLE, perform: { intensity: 3, stress: ["you"] } }], localVoiceOf(name), out);
  return out;
}

/** The keyed providers in the order a take tries them: ElevenLabs direct's models, then OpenRouter's. */
function keyedProviders() {
  const v = config.voice;
  const out = [];
  if (config.keys.elevenlabs) for (const model of new Set([v.model, ...v.fallbackModels])) out.push({ name: "elevenlabs", model });
  if (config.keys.openrouter) for (const model of new Set(v.orModels)) out.push({ name: "openrouter", model });
  return out;
}
const orBase = () => String(config.advanced.openrouterBaseUrl).replace(/\/+$/, "");
/** Scribe, which hears every take back when there is an OpenRouter key (the direct route's too); null without one. */
const hearing = () => (config.keys.openrouter ? { model: config.voice.alignModel, apiKey: config.keys.openrouter, baseUrl: orBase(), language: channelLanguage().base } : null);
/** A narrator's request options on provider `p` (a cast name is sent as its premade voice's id, anything else is an id already). */
const optsOf = (p, hear) => (name) => (p.name === "elevenlabs"
  ? { model: p.model, voiceId: VOICE_IDS[name] || name, apiKey: config.keys.elevenlabs, stability: 0, hear }
  : { model: p.model, voice: VOICE_IDS[name] || name, apiKey: config.keys.openrouter, baseUrl: orBase(), hear });

// The hook's audition as a tool (node run.js voice audition), its takes and its ranking in <dir>/AUDITION.
const AUDITION = "audition";

/**
 * The hook's audition alone (the board segment's `voice audition`): config.voice.hookTakes takes of the hook lines
 * across the cast on the first keyed provider, heard back and measured (voiceRead), kept in `dir`/audition/
 * (take-<n>.wav, and audition.json: the provider, the hook's words, each take's narrator, score, note and words, the nearest as the winner, and the takes that tie with it, each with a spectrogram strip
 * take-<n>.png for the director to look at and choose: pickHook). `voice take` lays the winner in when the hook's words
 * are still these (keptHook). Throws when no audition can run here (no Scribe key, no hook lines, a speaker's own read).
 */
async function auditionHook(storyboard, dir) {
  if ((storyboard.scenes || []).some((x) => x?.from)) throw new Error("the narration is the speaker's own: nothing to audition; go on with voice take");
  const hear = hearing();
  const p = keyedProviders()[0];
  if (!hear || !p) throw new Error("no takes can be heard back here: the audition needs an OpenRouter key (OPENROUTER_API_KEY) for Scribe; voice take reads the script without one");
  const script = scriptOf(storyboard);
  const out = path.join(dir, AUDITION);
  require("./cleanup").removeTree(out);
  fs.mkdirSync(out, { recursive: true });
  const files = [];
  try {
    const pick = await audition(p, castOf(storyboard), script, { optsFor: optsOf(p, hear), hear, deadline: Date.now() + stageDeadlineMs(), base: path.join(out, "take"), files, storyboard });
    if (!pick) throw new Error("no take came back (no hook lines, or every take misread them): help voice says which lines are the hook");
    // (the takes in the notes' order: take-<n> is the notes' take n)
    pick.all.forEach((t, i) => fs.renameSync(t.file, path.join(out, `take-${i + 1}.wav`)));
    for (const n of pick.ties.length > 1 ? pick.ties : []) voiceRead.strip(path.join(out, `take-${n}.wav`), path.join(out, `take-${n}.png`));
    const hook = script.slice(0, hookCount(script.map((s) => stripTags(s.text)))).map((s) => s.text).join(" ");
    const best = pick.all.findIndex((t) => t.file === pick.file);
    const record = {
      provider: p.name, model: p.model, hook, ties: pick.ties.length > 1 ? pick.ties : [],
      takes: pick.notes.map((x, i) => ({ ...x, words: pick.all[i].words })),
      winner: winnerOf(out, best + 1, pick.all[best], pick.n),
    };
    writeJsonAtomic(path.join(out, "audition.json"), record);
    return { ...record, dir: out };
  } finally {
    for (const f of files) fs.rmSync(f, { force: true });
  }
}

/** The audition's winner as audition.json keeps it: take `n` (1-based) of `out`, its words and the hook's word count `n`. */
const winnerOf = (out, take, t, n) => ({ take, voice: t.voice, file: `take-${take}.wav`, words: t.words, n, seconds: probe(path.join(out, `take-${take}.wav`)).seconds });

/**
 * The director's pick among the audition's takes (`voice audition --pick <n>`, after looking at the tied takes' strips):
 * take `n` becomes the winner `voice take` lays in. Returns the record; throws for a take the audition does not hold.
 */
function pickHook(dir, n) {
  const file = path.join(dir, AUDITION, "audition.json");
  if (!fs.existsSync(file)) throw new Error("no audition here yet: run node run.js voice audition first");
  const a = JSON.parse(fs.readFileSync(file, "utf8"));
  const t = a.takes?.find((x) => x.take === n);
  if (!t || !fs.existsSync(path.join(dir, AUDITION, `take-${n}.wav`))) throw new Error(`the audition has no take ${n}`);
  a.winner = winnerOf(path.join(dir, AUDITION), n, t, t.words.length);
  a.takes = a.takes.map((x) => ({ ...x, won: x.take === n }));
  writeJsonAtomic(file, a);
  return a;
}

/**
 * The audition's winner (`dir`/audition/audition.json) as synthesizeVoice's kept `hook`; null when there is none, or the
 * hook lines changed since.
 */
function keptHook(storyboard, dir) {
  let a;
  try { a = JSON.parse(fs.readFileSync(path.join(dir, AUDITION, "audition.json"), "utf8")); } catch { return null; }
  const script = scriptOf(storyboard);
  const lines = script.slice(0, hookCount(script.map((s) => stripTags(s.text)))).map((s) => s.text);
  const file = path.join(dir, AUDITION, String(a?.winner?.file || ""));
  if (!lines.length || lines.join(" ") !== a?.hook || !fs.existsSync(file)) return null;
  // (the audition is bound to the cast that chose it: a winner no longer cast re-auditions instead of reusing the old one)
  const cast = castOf(storyboard);
  if (a?.winner?.voice && !cast.includes(a.winner.voice)) { logger.info(`Factory voice: the kept hook audition used ${a.winner.voice}, but the cast is now ${cast.join(", ")}: re-auditioning.`); return null; }
  // (its takes' notes ride into voice.json as the audition, as a take's own audition's do)
  const notes = (Array.isArray(a.takes) ? a.takes : []).map(({ words, ...x }) => x);
  return { voice: a.winner.voice, provider: a.provider, model: a.model, seconds: a.winner.seconds, file, words: a.winner.words, notes };
}

// ---------------------------------------------------------------- public API

/**
 * The voice this machine narrates with, picked once from the keys and config (never tried model by model): ElevenLabs
 * direct (ELEVENLABS_API_KEY), else ElevenLabs through OpenRouter (OPENROUTER_API_KEY), else the local voice
 * (localTier), else none: reels are made unnarrated. {tier: "elevenlabs" | "openrouter" | "local" | "none", why}.
 * `keys`: the keys to read (the doctor's .env). A keyed machine whose every provider fails falls back to localTier too
 * (synthesizeVoice).
 */
function voiceTier(keys = config.keys) {
  if (keys.elevenlabs) return { tier: "elevenlabs", why: "ELEVENLABS_API_KEY is set: ElevenLabs direct" };
  if (keys.openrouter) return { tier: "openrouter", why: "OPENROUTER_API_KEY is set: ElevenLabs through OpenRouter, the hook auditioned" };
  return localTier();
}

/** The local voice (lib/voiceLocal.js) as a tier: when its test passed here or has not run yet (`untested`), else none. */
function localTier() {
  // (kokoro-js has English voices only: a reel in another language is made unnarrated rather than read in a wrong accent)
  if (!channelLanguage().english) return { tier: "none", why: `no narration key, and the local voice speaks English only (this channel's language is ${channelLanguage().name}): reels are made unnarrated` };
  if (!config.voice.local.model) return { tier: "none", why: "no narration key, and config.voice.local.model is empty: reels are made unnarrated" };
  const v = local.verdict();
  if (!v) return { tier: "local", untested: true, why: "no narration key: Kokoro-82M on this machine, not tested here yet (the first narrated run downloads it, about 90 MB, and tests it)" };
  return v.ok
    ? { tier: "local", why: `no narration key: Kokoro-82M on this machine (tested ${new Date(v.at).toISOString().slice(0, 10)}: it loads in ${(v.loadMs / 1000).toFixed(0)} s and speaks a sentence in ${(v.synthMs / 1000).toFixed(0)} s, ${v.rssMB} MB of memory)` }
    : { tier: "none", why: `no narration key, and Kokoro-82M cannot run here (${v.why}): reels are made unnarrated` };
}

/** `tierOf` (voiceTier), the local voice tested first when it has not been here (a download and one sentence). */
async function readyTier(tierOf = voiceTier) {
  const t = tierOf();
  if (!t.untested) return t;
  await local.test();
  return tierOf();
}

/**
 * The local voice (a Kokoro voice name, or a blend {a, b, mix}) for a narrator the treatment cast: the brand's own
 * (channel.json brand.voice.local, brandVoice) when set, else the narrator's in config.voice.local.voices; a narrator not
 * in the table (an ElevenLabs voice id) reads as Kokoro's plain American man.
 */
const localVoiceOf = (name) => brandVoice().local || config.voice.local.voices[name] || "am_michael";

function pruneCache() {
  const cutoff = Date.now() - cacheDays() * 24 * 3600 * 1000;
  for (const f of fs.readdirSync(CACHE)) {
    const p = path.join(CACHE, f);
    try { if (fs.statSync(p).mtimeMs < cutoff || /\.(tmp\.wav|src\.\w+|take\.mp3|best\.wav|hook-\d+\.wav|splice\.wav|tmp)$/.test(f)) fs.rmSync(p, { force: true }); } catch { /* in use */ }
  }
}

/**
 * Speaks the storyboard's voiceover script. Returns the voice manifest (also voice.json next to voice.wav in outDir;
 * `cached` when the cache held the take: no provider was called), or null when there is no script, or a provider failed
 * on its own side. Throws (code VOICE_SCRIPT_FAILED) only when every provider that ran refused or could not read the
 * script itself: see the header.
 */
async function synthesizeVoice(storyboard, outDir, { hook = null } = {}) {
  // (a speaker on camera, the owner's own footage: the narration is theirs, each line cut from what they said, with its
  // picture as the film's A-roll; a line they never said is the script's failure, thrown: lib/inputs.js)
  const own = require("./inputs").cut(storyboard, outDir);
  if (own) return own;
  {
    const script = scriptOf(storyboard);
    const text = script.map((s) => s.text).join(" ");
    const founder = script.length ? await ownRead(script, text, wordsOf(text), outDir) : null;
    if (founder) return withRead(founder, script, storyboard);
    if (script.length && brandVoice().own) require("./events").degraded("voice", "the brand reads its own voice, but no recording of this script came with the reel (the Sound page: Your read): a narrator reads it", "");
  }
  const scriptFailures = [];
  // providers that failed on their own side: one of them may still read this script once it is back
  const providerSide = [];
  // (every keyed attempt is billed whether its take reads or not: the spend is counted per attempt, not per keeper)
  let paidChars = 0;
  const paidFor = (p, t) => { if (!p.cached) paidChars += String(t).length * Math.max(1, config.voice.takes); };
  try {
    const v = config.voice;
    const script = scriptOf(storyboard);
    if (!script.length) return null;
    const text = script.map((s) => s.text).join(" ");
    const expected = wordsOf(text);
    const providers = keyedProviders();
    // (a kept hook is laid into a read of its own provider and model alone: another would not sound the same)
    if (hook) providers.splice(0, providers.length, ...providers.filter((p) => p.name === hook.provider && p.model === hook.model));
    fs.mkdirSync(CACHE, { recursive: true });
    // (the local voice's takes are cached here too: pruned on every route, or a keyless machine's cache only grows)
    pruneCache();
    if (!providers.length) return withRead(await speakHere(storyboard, script, text, expected, outDir), script, storyboard);
    const deadline = Date.now() + stageDeadlineMs();
    const hear = hearing();
    const wav = path.join(outDir, "voice.wav");
    const manifestFile = path.join(outDir, "voice.json");
    const cast = hook ? [hook.voice] : castOf(storyboard);
    // (what the audition hears and how many takes are comped is part of the take: a new cast or take count is a new take)
    // (the kept hook is named by its audio bytes, not its path: a refreshed audition reuses take-<n>.wav paths,
    // so the same duration must not serve the previous audition's read)
    let hookBytes = "";
    try { hookBytes = hook ? shortHash(fs.readFileSync(hook.file), 12) : ""; } catch { hookBytes = ""; }
    // (the trailing bar is kept so takes cached before still match their key)
    const auditioned = hook ? `kept hook ${hookBytes}|${hook.seconds}` : hear && v.hookTakes >= 2 ? `${v.hookTakes}|` : "one take";
    const cacheOf = (p) => {
      const salt = `${CACHE_VERSION}|${p.name}|${p.model}|${cast.join(",")}|${auditioned}|${hear ? v.takes : 1} takes`;
      const hash = shortHash(`${salt}|${JSON.stringify(script)}`, 16);
      return { cachedWav: path.join(CACHE, `${hash}.wav`), cachedJson: path.join(CACHE, `${hash}.json`) };
    };
    const readCached = (p) => {
      const c = cacheOf(p);
      if (!fs.existsSync(c.cachedWav) || !fs.existsSync(c.cachedJson)) return null;
      try {
        return JSON.parse(fs.readFileSync(c.cachedJson, "utf8"));
      } catch {
        fs.rmSync(c.cachedWav, { force: true });
        fs.rmSync(c.cachedJson, { force: true });
        return null;
      }
    };
    // Best first: ElevenLabs direct (cached, then live), then through OpenRouter (cached, then live).
    const order = [];
    for (const name of ["elevenlabs", "openrouter"]) {
      const mine = providers.filter((p) => p.name === name);
      order.push(...mine.map((p) => ({ ...p, cached: true })), ...mine.map((p) => ({ ...p, cached: false })));
    }
    for (const p of order) {
      if (!p.cached && isRefused(p.name, p.model)) continue;
      const { cachedWav, cachedJson } = cacheOf(p);
      const takes = [];
      // (a take whose pair is in the cache is paid for: a failure after it, a copy into the job, never deletes it)
      let kept = false;
      try {
        let manifest = readCached(p);
        kept = !!manifest;
        if (!manifest) {
          if (p.cached) continue;
          if (Date.now() > deadline - 5000) { logger.warn("Factory voice: deadline reached."); break; }
          const optsFor = optsOf(p, hear);
          paidFor(p, text);
          // (a kept hook is the first read's own opening: its lines are unchanged, so no second audition is paid for)
          const n = hook ? wordsOf(script.slice(0, hookCount(script.map((s) => stripTags(s.text)))).map((s) => s.text).join(" ")).length : 0;
          const pick = hook ? (n ? { voice: hook.voice, file: hook.file, words: hook.words, n, notes: hook.notes || [] } : null) : await audition(p, cast, script, { optsFor, hear, deadline, base: cachedWav, files: takes, storyboard });
          const voiceName = pick?.voice || cast[0];
          // (the comp is one take when no take can be heard back: nothing to measure the takes with)
          let { words, approximate, unchecked, comp: comped, seams } = hear ? await speakTakes(p.name, script, expected, optsFor(voiceName), cachedWav, deadline, storyboard) : await speak(p.name, text, expected, optsFor(voiceName), cachedWav, deadline);
          if (pick && !approximate) {
            let spliced = null;
            try { spliced = spliceHook({ hook: pick, read: { file: cachedWav, words }, n: pick.n, out: cachedWav }); } catch (e) { logger.warn(`Factory voice: the winning hook take was not laid in (${e.message}); the read's own opening stays.`); }
            if (spliced) words = spliced;
          }
          const { seconds } = probe(cachedWav);
          if (!seconds) throw new Error("voice audio is unreadable");
          const scenes = sceneWindows(script, words);
          let k = 0;
          for (const sw of scenes) for (let n = wordsOf(sw.text).length; n > 0; n--) if (words[k]) words[k++].scene = sw.scene;
          manifest = { provider: p.name, model: p.model, voice: voiceName, seconds: Number(seconds.toFixed(3)), approximate, scenes, words, script: text, ...(unchecked ? { uncheckedRead: true } : {}), ...(pick ? { audition: pick.notes, ...(hook ? { hookKept: true } : {}) } : {}), ...(comped ? { comp: comped, seams } : {}) };
          if (!approximate) manifest.read = voiceRead.readVoice(cachedWav, words, linesFor(script, storyboard), { heard: Boolean(hear) && !unchecked });
          // Only measured timings are cached: an estimate (a transcription that failed this time) would
          // otherwise be served for 30 days and never measured again.
          // (the JSON last: a pair without it is never trusted)
          if (!approximate) { writeJsonAtomic(cachedJson, manifest); kept = true; }
        } else if (!p.cached) {
          continue;
        }
        fs.copyFileSync(cachedWav, wav);
        if (manifest.approximate) fs.rmSync(cachedWav, { force: true });
        fs.writeFileSync(manifestFile, JSON.stringify(manifest, null, 2));
        logger.info(`Factory voice: ${manifest.provider} ${manifest.model} (${manifest.voice}), ${manifest.seconds}s${manifest.approximate ? ", estimated word timings" : ""}${p.cached ? ", cached" : ""}.`);
        return { ...manifest, file: wav, manifestFile, paidChars, ...(p.cached ? { cached: true } : {}) };
      } catch (e) {
        if (!kept) fs.rmSync(cachedWav, { force: true });
        const r = refusalOf(e);
        if (r) refuse(r.scope === "provider" ? p.name : `${p.name}:${p.model}`, r.ms);
        logger.warn(`Factory voice: ${p.name} ${p.model} failed (${e.message})${r ? `; skipping that ${r.scope} for ${Math.round(r.ms / 3600000)} h` : ""}.`);
        if (isScriptFailure(e)) scriptFailures.push(`${p.name} ${p.model}: ${e.badRead ? "no take read the script" : "the script was refused by moderation"}`);
        else if (!e.deadline) providerSide.push(`${p.name} ${p.model}`);
        if (e.deadline) break;
      } finally {
        for (const f of takes) fs.rmSync(f, { force: true });
      }
    }
    // (every keyed provider failed, and not all on the script itself: the local voice reads it when it runs here)
    if (!scriptFailures.length || providerSide.length) {
      const t = await readyTier(localTier);
      if (t.tier === "local") {
        // (a keyed voice narrates; the local voice is a tier of its own)
        if (String(config.keys.owner || "").trim()) require("./events").degraded("voice", `no keyed provider produced the voice: the local voice (${config.voice.local.model}) would read it`, providerSide.join(", "));
        logger.warn(`Factory voice: no keyed provider produced the voice; the local voice (${config.voice.local.model}) reads it.`);
        const here = withRead(await speakHere(storyboard, script, text, expected, outDir, t), script, storyboard);
        if (here) return { ...here, paidChars };
      }
    }
  } catch (e) {
    // (a stop, an owner's make stopped on a degraded voice among them, is never a voice skipped)
    if (e?.code === "ABORTED") throw e;
    logger.warn(`Factory voice: skipped (${e.message}).`);
    return null;
  }
  // The script's failure only when every provider that ran went wrong on the script itself (a misread, a
  // moderation refusal); one the deadline left untried does not save it: the stage had its time.
  if (scriptFailures.length && !providerSide.length) {
    logger.warn(`Factory voice: no voice for this script (${scriptFailures.join("; ")}); the story counts it as a failed attempt.`);
    throw Object.assign(new Error(`the voiceover script could not be spoken (${scriptFailures.join("; ")})`), { code: VOICE_SCRIPT_FAILED, paidChars });
  }
  logger.warn(`Factory voice: no provider produced the voice${scriptFailures.length ? ` (${scriptFailures.join("; ")}; ${providerSide.join(", ")} failed on its own side, so the script is not to blame yet)` : ""}; a narrated reel is not made without one.`);
  return null;
}

/**
 * Spoken words per second a script is sized at: measured on this machine's narrator, the last RATE_TAKES takes of
 * the voice tier it reads with (state/voice-cache: each take's words over its first word to its last, the pauses at every
 * line in), DEFAULT_RATE with fewer (eleven-v4 reads 2.43-2.55 words/s; a fixed 2.0 x 0.94 sizes a film 25% short).
 */
const RATE_TAKES = 3, DEFAULT_RATE = 2.5;
function measuredRate({ dir = path.join(require("./util/paths").STATE_DIR, "voice-cache"), tier = voiceTier().tier, voice = "", model = "" } = {}) {
  const keyed = tier === "elevenlabs" || tier === "openrouter";
  let takes = [];
  try {
    takes = fs.readdirSync(dir).filter((f) => f.endsWith(".json")).map((f) => path.join(dir, f))
      .map((f) => { try { return { at: fs.statSync(f).mtimeMs, take: JSON.parse(fs.readFileSync(f, "utf8")) }; } catch { return null; } })
      .filter((x) => x && !x.take.approximate && (keyed ? ["elevenlabs", "openrouter"].includes(x.take.provider) : x.take.provider === tier) && Array.isArray(x.take.words) && x.take.words.length >= 20)
      .sort((a, b) => b.at - a.at);
  } catch { /* no takes yet */ }
  // (a narrator's pace is the narrator's: prefer takes of this voice and model, newest RATE_TAKES of them, so one
  // narrator's rate never prices another's script, however many newer takes another voice has)
  const own = takes.filter(({ take: t }) => (!voice || t.voice === voice) && (!model || t.model === model));
  const rates = (own.length ? own : takes).slice(0, RATE_TAKES).map(({ take: t }) => t.words.length / (t.words[t.words.length - 1].end - t.words[0].start)).filter((r) => r > 1 && r < 5);
  return rates.length ? Math.round((rates.reduce((a, b) => a + b, 0) / rates.length) * 100) / 100 : DEFAULT_RATE;
}

module.exports = {
  synthesizeVoice, measuredRate, sample, auditionHook, pickHook, keptHook, voiceTier, readyTier, castOf, castNote, castable, voiceList, brandVoice, localVoiceOf, VOICES, VOICE_IDS, scriptOf, stripTags, wordsOf,
  comp, OWN_READ, sceneWindows, TAG, AUDITION, clipsOf, layClips,
  VOICE_SCRIPT_FAILED,
};
