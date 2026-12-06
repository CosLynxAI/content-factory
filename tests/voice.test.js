// Narration (lib/voice): every reel is narrated, so a narration key is all a take needs. No network: fetch is
// a stub that answers as ElevenLabs' with-timestamps endpoint does (base64 audio and a character alignment),
// or as OpenRouter's speech and Scribe transcription endpoints do, and the audio it sends back is a tone ffmpeg
// makes here.
const { withConfig } = require("./_env");
const test = require("node:test");
const assert = require("node:assert/strict");
const fs = require("node:fs");
const path = require("node:path");
const { spawnSync } = require("node:child_process");
const { tmp, withVoice, hasFfmpeg, hasFfprobe } = require("./_fixtures");
const config = require("../config");
const voice = require("../lib/voice");

test("a narration key is all a take needs: one ElevenLabs request with timestamps, word timings from its alignment", { skip: !(hasFfmpeg && hasFfprobe) }, async () => {
  assert.ok(!("enabled" in config.voice), "narration has no off switch");
  assert.equal(voice.voiceTier().tier, "none", "no key, and no local voice on the tests' machine: no narration");
  const dir = tmp("voice");
  const mp3 = path.join(dir, "tone.mp3");
  const made = spawnSync("ffmpeg", ["-hide_banner", "-loglevel", "error", "-y", "-f", "lavfi", "-i", "sine=frequency=220:duration=3", "-c:a", "libmp3lame", "-b:a", "64k", mp3], { windowsHide: true, encoding: "utf8" });
  assert.equal(made.status, 0, made.stderr);
  const storyboard = { voice: "george", scenes: [{ voiceover: "Your phone follows a shared list of clock rules." }, { voiceover: "Your oven waits for you." }] };
  const text = storyboard.scenes.map((s) => s.voiceover).join(" ");
  const chars = [...text];
  const alignment = { characters: chars, character_start_times_seconds: chars.map((_, i) => i * 0.04), character_end_times_seconds: chars.map((_, i) => i * 0.04 + 0.04) };
  const requests = [];
  const realFetch = global.fetch;
  global.fetch = async (url, opts) => {
    requests.push({ url: String(url), opts });
    return { ok: true, status: 200, json: async () => ({ audio_base64: directAudio(String(url), mp3).toString("base64"), alignment }) };
  };
  let take;
  try {
    take = await withVoice(async () => {
      assert.equal(voice.voiceTier().tier, "elevenlabs");
      return voice.synthesizeVoice(storyboard, dir);
    });
  } finally {
    global.fetch = realFetch;
  }
  assert.ok(take, "a take");
  assert.equal(take.provider, "elevenlabs");
  assert.equal(take.approximate, false, "timings from the alignment, not estimated");
  assert.deepEqual(take.words.map((w) => w.w), voice.wordsOf(text));
  for (const w of take.words) assert.ok(Number.isFinite(w.start) && w.end >= w.start, JSON.stringify(w));
  assert.ok(take.words.every((w, i) => i === 0 || w.start >= take.words[i - 1].start), "in order");
  assert.deepEqual(take.scenes.map((s) => s.scene), [1, 2]);
  assert.ok(take.seconds > 2.5 && take.seconds < 3.5, String(take.seconds));
  assert.ok(fs.existsSync(take.file) && fs.existsSync(take.manifestFile));
  assert.equal(requests.length, 1, "one take of the whole script");
  assert.match(requests[0].url, /\/v1\/text-to-speech\/[^/?]+\/with-timestamps\?output_format=pcm_44100$/, "lossless first");
  assert.equal(requests[0].opts.headers["xi-api-key"], "test-key");
  assert.equal(JSON.parse(requests[0].opts.body).text, text);
});

// ---------------------------------------------------------------- through OpenRouter: the take and Scribe's transcript

/** The direct route's audio as `url` asks for it: raw 16-bit 44.1 kHz pcm for pcm_44100, else the mp3 itself. */
function directAudio(url, mp3) {
  if (!/output_format=pcm_44100/.test(url)) return fs.readFileSync(mp3);
  const r = spawnSync("ffmpeg", ["-hide_banner", "-loglevel", "error", "-i", mp3, "-f", "s16le", "-ar", "44100", "-ac", "1", "-"], { windowsHide: true, maxBuffer: 64 * 1024 * 1024 });
  assert.equal(r.status, 0, String(r.stderr));
  return r.stdout;
}


/** A provider's take: an MP3 tone of `seconds`, made here. */
function toneMp3(dir, seconds) {
  const mp3 = path.join(dir, "tone.mp3");
  const made = spawnSync("ffmpeg", ["-hide_banner", "-loglevel", "error", "-y", "-f", "lavfi", "-i", `sine=frequency=220:duration=${seconds}`, "-c:a", "libmp3lame", "-b:a", "64k", mp3], { windowsHide: true, encoding: "utf8" });
  assert.equal(made.status, 0, made.stderr);
  return mp3;
}

/** A transcript's words as Scribe times them, 0.3 s apart. */
const timed = (text) => text.split(" ").map((w, i) => ({ word: w, start: Math.round((0.1 + i * 0.3) * 100) / 100, end: Math.round((0.35 + i * 0.3) * 100) / 100 }));

/**
 * One narration through OpenRouter with fetch stubbed: `speech(n)` answers the n-th take's request, `heard(n)` is
 * the n-th transcript ({text, words}). Gives the take (or the error it threw) and the requests counted.
 */
async function overOpenRouter(storyboard, dir, { speech, heard, models = ["elevenlabs/eleven-v4"], takes = 1 }) {
  const calls = { speech: 0, heard: 0, models: [] };
  const realFetch = global.fetch;
  global.fetch = async (url, init) => {
    if (/\/audio\/speech$/.test(String(url))) {
      const { model } = JSON.parse(init.body);
      calls.models.push(model);
      return speech(++calls.speech, model);
    }
    return new Response(JSON.stringify(heard(++calls.heard, calls.models[calls.models.length - 1])), { status: 200, headers: { "Content-Type": "application/json" } });
  };
  try {
    return await withConfig({ "keys.openrouter": "or-key", "keys.elevenlabs": "", "voice.orModels": models, "voice.takes": takes }, async () => {
      try { return { take: await voice.synthesizeVoice(storyboard, dir), calls }; } catch (error) { return { error, calls }; }
    });
  } finally {
    global.fetch = realFetch;
  }
}

test("a transcript that times no word gives estimated timings, never cached; timed words with no text are still a read", { skip: !(hasFfmpeg && hasFfprobe) }, async () => {
  const dir = tmp("scribe");
  const mp3 = toneMp3(dir, 4);
  const audio = () => new Response(fs.readFileSync(mp3), { status: 200, headers: { "Content-Type": "audio/mpeg" } });
  const nonce = `n${Date.now()}`;
  const said = `Your phone keeps a list ${nonce} of clock rules.`;
  const untimed = () => ({ text: said, words: [] });
  const first = await overOpenRouter({ scenes: [{ voiceover: said }] }, dir, { speech: audio, heard: untimed });
  assert.ok(first.take, String(first.error));
  assert.equal(first.take.approximate, true, "Scribe heard the take but timed nothing: the timings are an estimate");
  const again = await overOpenRouter({ scenes: [{ voiceover: said }] }, dir, { speech: audio, heard: untimed });
  assert.equal(again.calls.speech, 1, "an estimate is never cached: the next run measures the read");

  const oven = `Your oven ${nonce} waits for you to come home.`;
  const wordsOnly = await overOpenRouter({ scenes: [{ voiceover: oven }] }, dir, { speech: audio, heard: () => ({ text: "", words: timed(oven) }) });
  assert.ok(wordsOnly.take, `a transcript of timed words is what was heard, not a silent take (${wordsOnly.error?.code})`);
  assert.equal(wordsOnly.take.approximate, false);
  assert.equal(wordsOnly.calls.speech, 1, "one take: it reads the script");
});

test("a cached take that cannot be copied into its job stays cached, never paid for again", { skip: !(hasFfmpeg && hasFfprobe) }, async () => {
  const dir = tmp("voicekeep");
  const mp3 = toneMp3(dir, 4);
  const said = `Your clock ${Date.now()} keeps a list of rules.`;
  for (const d of ["a", "c"]) fs.mkdirSync(path.join(dir, d));
  const opts = { speech: () => new Response(fs.readFileSync(mp3), { status: 200, headers: { "Content-Type": "audio/mpeg" } }), heard: () => ({ text: said, words: timed(said) }) };
  const first = await overOpenRouter({ scenes: [{ voiceover: said }] }, path.join(dir, "a"), opts);
  assert.ok(first.take, String(first.error));
  // (voice.wav a folder: the copy out of the cache fails, as on a full disk)
  const blocked = path.join(dir, "b");
  fs.mkdirSync(path.join(blocked, "voice.wav"), { recursive: true });
  const failed = await overOpenRouter({ scenes: [{ voiceover: said }] }, blocked, opts);
  assert.equal(failed.calls.speech, 0, "the cached take is not paid for again");
  const again = await overOpenRouter({ scenes: [{ voiceover: said }] }, path.join(dir, "c"), opts);
  assert.ok(again.take, String(again.error));
  assert.equal(again.calls.speech, 0, "still cached after the failed copy");
});

test("a second take that fails keeps a first that reads the script well enough", { skip: !(hasFfmpeg && hasFfprobe) }, async () => {
  const dir = tmp("take2");
  const mp3 = toneMp3(dir, 8);
  const nonce = `n${Date.now()}`;
  const said = `Every phone on earth agrees on the time because of one shared list of rules kept by a few volunteers who meet online ${nonce}.`;
  // a read of 0.77, no hole, the ending said: not good enough to stop at, good enough to keep as the closest
  const misheard = `Every phone in earth agrees with the time since of one common list of laws kept by a few volunteers who meet online ${nonce}.`;
  const { take, error, calls } = await overOpenRouter({ scenes: [{ voiceover: said }] }, dir, {
    speech: (n) => (n === 1 ? new Response(fs.readFileSync(mp3), { status: 200, headers: { "Content-Type": "audio/mpeg" } }) : new Response("upstream gone", { status: 400 })),
    heard: () => ({ text: misheard, words: timed(misheard) }),
  });
  assert.equal(calls.speech, 2, "the first take is not good enough to stop at: a second is asked for");
  assert.ok(take, `the first take is kept when the second fails (${error?.message})`);
  assert.equal(take.provider, "openrouter");
  assert.equal(take.approximate, false);
  assert.ok(fs.existsSync(take.file));
});

test("names read with or without their accents, in either Unicode form, are the same words", () => {
  const { readCheck, wordsFromTranscript } = require("../lib/voiceAlign");
  const script = "Kurt G\u00f6del proved it in Z\u00fcrich, and Erd\u0151s agreed.";
  // Scribe drops an accent, or writes it as a separate mark (NFD)
  const heard = "Kurt Godel proved it in Zu\u0308rich, and Erdos agreed.";
  assert.ok(readCheck(script, heard).score > 0.99, String(readCheck(script, heard).score));
  const words = heard.split(" ").map((w, i) => ({ w, start: 0.2 + i * 0.4, end: 0.5 + i * 0.4 }));
  const got = wordsFromTranscript(voice.wordsOf(script), words, 5);
  assert.deepEqual(got.map((w) => w.start), words.map((w) => w.start), "every word takes its heard time: none is estimated");
});

test("a misread figure is a misread: digits or words, money, percent, decimals, years, times and codes compared by value", () => {
  const { readCheck, goodRead } = require("../lib/voiceAlign");
  const said = (script, heard) => readCheck(script, heard).figures;
  // the same figure in another form a narrator or Scribe uses
  for (const [script, heard] of [
    ["It raised $1.2 billion.", "It raised one point two billion dollars."],
    ["It raised $1.2B.", "It raised $1.2 billion."],
    ["72% of them.", "Seventy-two percent of them."],
    ["Back in 2024.", "Back in twenty twenty-four."],
    ["Back in twenty twenty-four.", "Back in 2024."],
    ["It cost 1,200 people.", "It cost twelve hundred people."],
    ["About 3.5 times.", "About three and a half times."],
    ["At 9:30 sharp.", "At nine thirty sharp."],
    ["Only $0.99 now, $1.50 later.", "Only ninety-nine cents now, one fifty later."],
    ["The 1990s, then the '90s.", "The nineteen nineties, then the nineties."],
    ["Llama 3.1 405B is out.", "Llama three point one, four oh five B is out."],
    ["Over 40,000 GPUs, just 0.1% of them.", "Over forty thousand GPUs, just zero point one percent of them."],
    ["A million users in 2005.", "1 million users in twenty oh five."],
    ["Four ways to win.", "For ways to win."],
    ["Its 100th birthday, then the 1000th user.", "Its hundredth birthday, then the one thousandth user."],
    ["The 1,000,000th car.", "The millionth car."],
    ["In the 1800s, then the 1900s.", "In the eighteen hundreds, then the nineteen hundreds."],
  ]) assert.deepEqual(said(script, heard), [], `${script} | ${heard}`);
  // another figure: every word matches, the read does not
  const wrong = readCheck("It raised $1.2 billion in 2024, 72% of its goal.", "It raised 1.3 billion dollars in 2023, seventy percent of its goal.");
  assert.deepEqual(wrong.figures, ["$1.2 billion", "2024", "72%"]);
  assert.ok(wrong.score > 0.99 && !goodRead(wrong), "the words all match; the figures do not");
  assert.deepEqual(said("About 3.5 times.", "About 3.6 times."), ["3.5"]);
  assert.deepEqual(said("The 100th user.", "The two hundredth user."), ["100th"]);
});

// ---------------------------------------------------------------- a bad read, Scribe on every route, the refusal memory

const audioOf = (mp3) => () => new Response(fs.readFileSync(mp3), { status: 200, headers: { "Content-Type": "audio/mpeg" } });

test("a misread tries the next model; only when every model that ran misread is it the script's failure", { skip: !(hasFfmpeg && hasFfprobe) }, async () => {
  const dir = tmp("misread");
  const mp3 = toneMp3(dir, 4);
  const models = ["elevenlabs/eleven-v4", "elevenlabs/eleven-v3"];
  const nonce = `n${Date.now()}`;
  const said = `Your phone keeps a shared list ${nonce} of clock rules.`;
  const wrong = { text: "Something else entirely was said here instead.", words: timed("Something else entirely was said here instead.") };
  const right = { text: said, words: timed(said) };
  // v4 misreads both its takes, v3 reads the script
  const next = await overOpenRouter({ scenes: [{ voiceover: said }] }, dir, { models, speech: audioOf(mp3), heard: (n, model) => (model === models[0] ? wrong : right) });
  assert.ok(next.take, String(next.error));
  assert.equal(next.take.model, models[1], "the next model reads it");
  assert.deepEqual(next.calls.models, [models[0], models[0], models[1]]);
  // v4 misreads, v3 fails on its own side: the script is not to blame yet (no voice, no story failure)
  const other = `Your oven ${nonce} waits for you to come home.`;
  const down = await overOpenRouter({ scenes: [{ voiceover: other }] }, dir, {
    models,
    speech: (n, model) => (model === models[0] ? audioOf(mp3)() : new Response("upstream gone", { status: 400 })),
    heard: () => wrong,
  });
  assert.equal(down.error, undefined, `a provider down is never the script's failure (${down.error?.code})`);
  assert.equal(down.take, null);
  // both misread: the script's failure
  const both = await overOpenRouter({ scenes: [{ voiceover: `The kettle ${nonce} boils at the same time.` }] }, dir, { models, speech: audioOf(mp3), heard: () => wrong });
  assert.equal(both.error?.code, voice.VOICE_SCRIPT_FAILED);
  assert.equal(both.calls.speech, 4, "two takes of each model");
  // a take that says every word but another figure is a misread too
  const money = `The round ${nonce} raised $1.2 billion last week.`;
  const off = `The round ${nonce} raised 1.3 billion dollars last week.`;
  const figure = await overOpenRouter({ scenes: [{ voiceover: money }] }, dir, { models, speech: audioOf(mp3), heard: (n, model) => (model === models[0] ? { text: off, words: timed(off) } : { text: money, words: timed(money) }) });
  assert.equal(figure.take?.model, models[1], String(figure.error));
  assert.deepEqual(figure.calls.models, [models[0], models[0], models[1]]);
});

test("a failed transcription is asked for once more before the timings are estimated", { skip: !(hasFfmpeg && hasFfprobe) }, async () => {
  const dir = tmp("scribe-again");
  const mp3 = toneMp3(dir, 4);
  const said = `Your phone keeps a list n${Date.now()} of clock rules.`;
  const { take, error, calls } = await overOpenRouter({ scenes: [{ voiceover: said }] }, dir, {
    speech: audioOf(mp3),
    heard: (n) => (n === 1 ? { error: { code: 400, message: "bad audio" } } : { text: said, words: timed(said) }),
  });
  assert.ok(take, String(error));
  assert.equal(calls.heard, 2, "asked once more");
  assert.equal(take.approximate, false, "the second answer times the words");
});

test("the direct ElevenLabs take is heard back by Scribe when there is an OpenRouter key: a misread goes to the next provider", { skip: !(hasFfmpeg && hasFfprobe) }, async () => {
  const dir = tmp("direct-heard");
  const mp3 = toneMp3(dir, 4);
  const nonce = `n${Date.now()}`;
  const alignmentOf = (text) => { const chars = [...text]; return { characters: chars, character_start_times_seconds: chars.map((_, i) => i * 0.04), character_end_times_seconds: chars.map((_, i) => i * 0.04 + 0.04) }; };
  const run = async (said, heardOf) => {
    const calls = { direct: 0, or: 0, heard: 0 };
    const realFetch = global.fetch;
    global.fetch = async (url) => {
      const u = String(url);
      if (/text-to-speech/.test(u)) { calls.direct++; return new Response(JSON.stringify({ audio_base64: directAudio(u, mp3).toString("base64"), alignment: alignmentOf(said) }), { status: 200 }); }
      if (/\/audio\/speech$/.test(u)) { calls.or++; return audioOf(mp3)(); }
      calls.heard++;
      return new Response(JSON.stringify(heardOf(calls)), { status: 200, headers: { "Content-Type": "application/json" } });
    };
    try {
      return await withConfig({ "keys.elevenlabs": "el-key", "keys.openrouter": "or-key", "voice.model": "eleven_v4", "voice.fallbackModels": [], "voice.orModels": ["elevenlabs/eleven-v4"], "voice.takes": 1 }, async () => ({ take: await voice.synthesizeVoice({ scenes: [{ voiceover: said }] }, dir), calls }));
    } finally {
      global.fetch = realFetch;
    }
  };
  const good = `Your phone keeps a list ${nonce} of clock rules.`;
  const heardRight = await run(good, () => ({ text: good, words: timed(good) }));
  assert.equal(heardRight.take.provider, "elevenlabs");
  assert.equal(heardRight.take.approximate, false, "the alignment times the words");
  assert.deepEqual([heardRight.calls.direct, heardRight.calls.heard, heardRight.calls.or], [1, 1, 0], "one direct take, heard once");
  const other = `Your oven ${nonce} waits for you to come home.`;
  const wrong = "Something else entirely was said here instead.";
  // the two direct takes are misheard; OpenRouter's take reads the script
  const misread = await run(other, (c) => (c.or ? { text: other, words: timed(other) } : { text: wrong, words: timed(wrong) }));
  assert.equal(misread.take.provider, "openrouter");
  assert.deepEqual([misread.calls.direct, misread.calls.or], [2, 1]);
});

test("refusals are remembered in the state folder with their expiry, across runs", async () => {
  const providers = require("../lib/voiceProviders");
  const { STATE_DIR } = require("../lib/util/paths");
  assert.equal(path.dirname(providers.REFUSALS), STATE_DIR);
  try {
    fs.writeFileSync(providers.REFUSALS, "{ not json");
    assert.equal(providers.isRefused("elevenlabs", "eleven_v4"), false, "an unreadable memory refuses nothing");
    fs.writeFileSync(providers.REFUSALS, JSON.stringify({ "elevenlabs:old": Date.now() - 1000 }));
    assert.equal(providers.isRefused("elevenlabs", "old"), false, "expired");
    providers.refuse("elevenlabs:eleven_x", 60000);
    const saved = JSON.parse(fs.readFileSync(providers.REFUSALS, "utf8"));
    assert.deepEqual(Object.keys(saved), ["elevenlabs:eleven_x"], "the expired entry is let go");
    assert.ok(saved["elevenlabs:eleven_x"] > Date.now() + 50000);
    assert.equal(providers.isRefused("elevenlabs", "eleven_x"), true);
    assert.equal(providers.isRefused("elevenlabs", "eleven_v4"), false, "a model's refusal is that model's");
    // a model the account cannot use, refused live: the next run (the file, not this process) skips it
    const dir = tmp("refused");
    const asked = [];
    const realFetch = global.fetch;
    global.fetch = async (url, init) => { asked.push(JSON.parse(init.body).model_id); return new Response("model eleven_gone is not available for this account", { status: 422 }); };
    try {
      await withConfig({ "keys.elevenlabs": "el-key", "voice.model": "eleven_gone", "voice.fallbackModels": [] }, async () => {
        const sb = { scenes: [{ voiceover: `Refused ${Date.now()} model.` }] };
        assert.equal(await voice.synthesizeVoice(sb, dir), null);
        assert.ok(JSON.parse(fs.readFileSync(providers.REFUSALS, "utf8"))["elevenlabs:eleven_gone"] > Date.now(), "written to the file");
        assert.equal(await voice.synthesizeVoice(sb, dir), null);
      });
    } finally {
      global.fetch = realFetch;
    }
    assert.deepEqual(asked, ["eleven_gone"], "asked once; the second run skips the refused model");
  } finally {
    fs.rmSync(providers.REFUSALS, { force: true });
  }
});

// ---------------------------------------------------------------- the hook's audition (lib/voiceAudition)

test("the hook's audition: which lines a take reads, who reads each take, and how the voice read picks one", () => {
  const { hookCount, takePlan, rankTakes } = require("../lib/voiceAudition");
  assert.equal(hookCount(["Your reels stop at followers.", "Instagram decides that."]), 1);
  assert.equal(hookCount(["Your reels stop,", "at followers.", "And then?"]), 2, "a take never ends mid-thought");
  assert.equal(hookCount(["\"Who changed it?\"", "Nobody did."]), 1, "a closing quote after the mark still closes it");
  assert.equal(hookCount(["Only line."]), 0, "nothing after it: the read is the only take");
  assert.equal(hookCount(["a,", "b,", "c,", "d."]), 0, "no sentence closes in 3 lines: no audition");
  assert.equal(hookCount(["a,", "b."]), 0, "no line left after the hook's");
  assert.deepEqual(takePlan(["jessica", "liam"], 5).map((x) => x.voice), ["jessica", "liam", "jessica", "liam", "jessica"], "the cast in turn");
  assert.deepEqual(takePlan([], 4), []);
  const band = { pitchRange: { p25: 7.4 } };
  // (ten words back to back at `rate` words a second: no pause, so the timeline's pace is the rate; config's faceless band 3.2-3.6)
  const read = (range, rate, distances) => ({ read: { film: { pitchRange: range }, lines: distances.map((distance) => ({ distance })), band }, words: Array.from({ length: 10 }, (_, i) => ({ w: "word", start: i / rate, end: (i + 1) / rate })) });
  const r = rankTakes([read(6.4, 3.4, [0.2]), read(10, 3.4, [0.2]), read(10, 3.4, [1]), null, read(10, 2.2, [0])]);
  assert.equal(r.best, 1, "a lively take at the film's pace, near its direction, wins");
  assert.deepEqual(r.scores, [0.7, 0.2, 1, null, 1], "half a point a semitone under the band, a point a word a second off the pace band, the lines' mean distance");
  assert.deepEqual(r.ties, [1]);
  assert.deepEqual(rankTakes([read(10, 3.4, [0.3]), read(10, 3.4, [0.25])]).ties, [1, 0], "within 0.1 of the best ties: the director looks");
  assert.equal(rankTakes([null, null]).best, -1, "no take read");
});

/** A mono 48 kHz wav of `seconds` from an ffmpeg aevalsrc expression of t. */
function evalWav(dir, name, expr, seconds) {
  const file = path.join(dir, name);
  const made = spawnSync("ffmpeg", ["-hide_banner", "-loglevel", "error", "-y", "-f", "lavfi", "-i", `aevalsrc=${expr}:s=48000:d=${seconds}`, "-ac", "1", file], { windowsHide: true, encoding: "utf8" });
  assert.equal(made.status, 0, made.stderr);
  return file;
}

test("the winning hook take is laid over the read's opening: cut in the silence, the read's own pause kept, at the read's loudness, every word re-timed", { skip: !(hasFfmpeg && hasFfprobe) }, () => {
  const { spliceHook } = require("../lib/voiceAudition");
  const { activeLevel, probe } = require("../lib/util/media");
  const dir = tmp("splice");
  // the take: its word from 0.3 to 1.3 s, loud; the read: its hook word 0.2-1.2 s, a 0.6 s pause, its next word 1.8-2.8 s, quiet
  const hook = { file: evalWav(dir, "hook.wav", "if(between(t\\,0.3\\,1.3)\\,0.5*sin(2*PI*220*t)\\,0)", 1.6), words: [{ w: "Hi", start: 0.3, end: 1.3 }] };
  const read = { file: evalWav(dir, "read.wav", "if(between(t\\,0.2\\,1.2)+between(t\\,1.8\\,2.8)\\,0.1*sin(2*PI*330*t)\\,0)", 3), words: [{ w: "Hi", start: 0.2, end: 1.2 }, { w: "there", start: 1.8, end: 2.8 }] };
  const out = path.join(dir, "out.wav");
  const words = spliceHook({ hook, read, n: 1, out });
  assert.deepEqual(words.map((w) => [w.w, w.start, w.end]), [["Hi", 0.1, 1.1], ["there", 1.7, 2.7]], "the take starts 0.1 s before its word; the read's 0.6 s pause is kept");
  assert.ok(Math.abs(probe(out).seconds - 2.9) < 0.03, String(probe(out).seconds));
  const takeLevel = activeLevel(hook.file, { start: 0.3, seconds: 1 });
  const laid = activeLevel(out, { start: 0.1, seconds: 1 });
  assert.ok(Math.abs(laid - (takeLevel - 6)) < 1, `brought toward the read's level, at most 6 dB (${takeLevel.toFixed(1)} -> ${laid.toFixed(1)})`);
  assert.ok(Math.abs(activeLevel(out, { start: 1.7, seconds: 1 }) - activeLevel(read.file, { start: 1.8, seconds: 1 })) < 0.5, "the read after it untouched");
  assert.equal(spliceHook({ hook: { ...hook, words: [{ w: "Hi", start: NaN, end: 1 }] }, read, n: 1, out: path.join(dir, "x.wav") }), null, "an untimed word: no splice");
  assert.equal(spliceHook({ hook, read: { ...read, words: read.words.slice(0, 1) }, n: 1, out: path.join(dir, "y.wav") }), null, "nothing after the hook: no splice");
});

test("the audition through OpenRouter: takes across the cast, each heard back and measured, no hearing model; the nearest take's narrator reads, its take opens", { skip: !(hasFfmpeg && hasFfprobe) }, async () => {
  const dir = tmp("audition");
  // (jessica's takes a level tone, liam's a voice-like glide: the voice read hears liam's pitch move)
  const flat = (s) => fs.readFileSync(evalWav(dir, `flat-${s}.wav`, "0.4*sin(2*PI*200*t)", s));
  const lively = (s) => fs.readFileSync(evalWav(dir, `lively-${s}.wav`, "0.4*sin(2*PI*(160*t+60*sin(2*PI*0.7*t)/(2*PI*0.7)))", s));
  const nonce = `n${Date.now()}`;
  const hookSay = `Your reels stop at ${nonce} followers.`;
  const rest = "Instagram decides that.";
  // (line 1 carries the writer's tag: it reaches the voice call as written, and code adds no tag and no CAPS word)
  const sb = { voice: ["jessica", "Liam"], scenes: [{ voiceover: `[curious] ${hookSay}`, perform: { feel: "curious", intensity: 3, stress: ["stop"] } }, { voiceover: rest, perform: { feel: "dry", intensity: 2, stress: ["Instagram"] } }] };
  const calls = { speech: [], heard: 0, chat: 0 };
  const realFetch = global.fetch;
  let said = { hook: hookSay, all: `${hookSay} ${rest}` };
  global.fetch = async (url, init) => {
    const body = JSON.parse(init.body);
    if (/\/audio\/speech$/.test(String(url))) {
      calls.speech.push(body);
      const whole = body.input.includes("decides");
      const audio = body.voice === voice.VOICE_IDS.liam ? lively(whole ? 4 : 2) : flat(whole ? 4 : 2);
      return new Response(audio, { status: 200, headers: { "Content-Type": "audio/wav" } });
    }
    if (/\/audio\/transcriptions$/.test(String(url))) {
      calls.heard++;
      const text = Buffer.from(body.input_audio.data, "base64").length < 300000 ? said.hook : said.all;
      return new Response(JSON.stringify({ text, words: timed(text) }), { status: 200 });
    }
    calls.chat++;
    return new Response("no", { status: 500 });
  };
  const cache = path.join(require("../lib/util/paths").STATE_DIR, "voice-cache");
  const settings = { "keys.openrouter": "or-key", "keys.elevenlabs": "", "voice.orModels": ["elevenlabs/eleven-v4"], "voice.hookTakes": 4, "voice.takes": 1 };
  try {
    const take = await withConfig(settings, () => voice.synthesizeVoice(sb, dir));
    assert.ok(take, "a take");
    assert.equal(calls.chat, 0, "no hearing model is asked");
    assert.equal(calls.speech.length, 5, "4 hook takes and the read");
    const opened = `[curious] ${hookSay}`, J = voice.VOICE_IDS.jessica, L = voice.VOICE_IDS.liam;
    assert.deepEqual(calls.speech.slice(0, 4).map((b) => [b.voice, b.input]), [[J, opened], [L, opened], [J, opened], [L, opened]], "the hook as the writer directed it: their [curious] sent, no tag or CAPS added; the cast in turn, each sent by its voice id");
    assert.equal(calls.speech[4].input, `${opened} ${rest}`, "the read is the script as written: no tag from a turned feel, no CAPS on a stressed word");
    assert.ok(calls.speech.every((b) => b.input.split("[").length === 2 && !/\b[A-Z]{3,}\b/.test(b.input)), "only the writer's own tag reaches a voice call, and no stressed CAPS word is added");
    assert.equal(calls.speech[4].voice, L, "the nearest take's narrator reads the script");
    assert.equal(calls.heard, 5, "every take heard back");
    assert.equal(take.voice, "liam");
    assert.deepEqual(take.audition.map((a) => [a.take, a.voice]), [[1, "jessica"], [2, "liam"], [3, "jessica"], [4, "liam"]]);
    assert.ok(take.audition.find((a) => a.won).voice === "liam" && take.audition.every((a) => Number.isFinite(a.score) && /pitch range/.test(a.note)), JSON.stringify(take.audition));
    assert.ok(take.read && take.read.lines.length === 2 && Number.isFinite(take.read.film.pitchRange), "the read is measured into voice.json");
    assert.deepEqual(take.words.map((w) => w.w), voice.wordsOf(`${hookSay} ${rest}`), "the words as written: no CAPS reaches the captions");
    assert.ok(take.words.every((w, i) => Number.isFinite(w.start) && w.end >= w.start && (i === 0 || w.start >= take.words[i - 1].end)), "in order, never overlapping");
    assert.equal(take.words[0].start, 0.1, "the winning take opens 0.1 s before its first word");
    assert.deepEqual(fs.readdirSync(cache).filter((f) => /hook-\d+\.wav|splice/.test(f)), [], "the takes are cleared away");

    // A read cut to length keeps the first read's hook (its lines unchanged): its narrator reads, no second audition,
    // and the first read's opening is laid in
    calls.speech.length = 0;
    calls.heard = 0;
    const first = path.join(dir, "voice.first.wav");
    fs.copyFileSync(take.file, first);
    said = { hook: hookSay, all: `${hookSay} ${rest} Cut.` };
    const cut = { ...sb, scenes: [sb.scenes[0], { voiceover: `${rest} Cut.` }] };
    const kept = await withConfig(settings, () => voice.synthesizeVoice(cut, dir, { hook: { voice: take.voice, provider: take.provider, model: take.model, seconds: take.seconds, file: first, words: take.words } }));
    assert.deepEqual([calls.speech.length, calls.speech[0].voice, calls.heard], [1, L, 1], "one read in the first read's narrator, heard back; no audition");
    assert.deepEqual([kept.voice, kept.audition], ["liam", []]);
    assert.equal(kept.words[0].start, 0.1, "the first read's opening is laid in");
  } finally {
    global.fetch = realFetch;
  }
});

test("the comp: three takes of the script, each sentence from the take nearest its perform, every seam checked, the choice in the cache key", { skip: !(hasFfmpeg && hasFfprobe) }, async () => {
  const dir = tmp("comp");
  // (each take leans on one line's stressed word: take 1 on line 1's "rules", take 2 on line 2's "never", take 3 on neither)
  const leanOn = (name, from, to) => fs.readFileSync(evalWav(dir, name, `0.3*sin(2*PI*190*t)*(1+0.67*between(t\\,${from}\\,${to}))`, 6));
  const tk = [leanOn("t1.wav", 2.35, 2.55), leanOn("t2.wav", 3.6, 3.8), leanOn("t3.wav", 9, 9)];
  const nonce = `n${Date.now()}`;
  const a = `Your phone keeps ${nonce} a shared list of clock rules.`;
  const b = "Your oven never sees the new list at all.";
  const sb = { voice: ["daniel"], scenes: [{ voiceover: a, perform: { stress: ["rules"] } }, { voiceover: b, perform: { stress: ["never"] } }] };
  const words = (text, from) => text.split(" ").map((w, i) => ({ word: w, start: Math.round((from + i * 0.25) * 100) / 100, end: Math.round((from + 0.2 + i * 0.25) * 100) / 100 }));
  let n = 0;
  const realFetch = global.fetch;
  global.fetch = async (url) => {
    if (/\/audio\/speech$/.test(String(url))) { n++; return new Response(tk[n - 1], { status: 200, headers: { "Content-Type": "audio/wav" } }); }
    return new Response(JSON.stringify({ text: `${a} ${b}`, words: [...words(a, 0.1), ...words(b, 3.1)] }), { status: 200 });
  };
  try {
    const take = await withConfig({ "keys.openrouter": "or-key", "keys.elevenlabs": "", "voice.orModels": ["elevenlabs/eleven-v4"], "voice.hookTakes": 0, "voice.takes": 3 }, () => voice.synthesizeVoice(sb, dir));
    assert.equal(n, 3, "three takes of the whole script");
    assert.ok(take.comp, JSON.stringify(take));
    assert.deepEqual(take.comp.map((c) => c.take), [1, 2], "sentence 1 from take 1 (the first nearest), sentence 2 from take 2");
    assert.ok(take.seams.every((x) => x.level < 1.5 && x.pitch < 2), JSON.stringify(take.seams));
    assert.deepEqual(take.words.map((w) => w.w), voice.wordsOf(`${a} ${b}`));
    assert.ok(take.words.every((w, i) => i === 0 || w.start >= take.words[i - 1].start), "in order");
    const k = take.words.findIndex((w, i) => i && w.w === "Your");
    assert.ok(Math.abs(take.words[k].start - take.words[k - 1].end - 0.55) < 0.002, "sentence 2 after its take's own 0.55 s pause, not two clip edges' 0.28");
    const again = await withConfig({ "keys.openrouter": "or-key", "keys.elevenlabs": "", "voice.orModels": ["elevenlabs/eleven-v4"], "voice.hookTakes": 0, "voice.takes": 3 }, () => voice.synthesizeVoice(sb, dir));
    assert.equal(n, 3, "the comp is cached");
    assert.deepEqual(again.comp, take.comp);
  } finally {
    global.fetch = realFetch;
  }
});

test("the words and their times leave a writer's tags out, and no code performs the script", () => {
  const sb = { scenes: [
    { voiceover: "[curious] Your phone keeps the rules.", perform: { feel: "curious", stress: ["rules"] } },
    { voiceover: "[low, steady voice] Your oven keeps nothing.", perform: { feel: "quiet dread", stress: ["nothing"] } },
    { voiceover: "So it waits [long pause] for you. [sighs]", perform: { stress: ["you"] } },
  ] };
  assert.equal(voice.stripTags(voice.scriptOf(sb).map((s) => s.text).join(" ")), "Your phone keeps the rules. Your oven keeps nothing. So it waits for you.");
  assert.equal(voice.performed, undefined, "no code performs the script any more");
  assert.equal(voice.untagged, undefined);
});

// ---------------------------------------------------------------- the voice tiers and the local voice (lib/voiceLocal)

const local = require("../lib/voiceLocal");
const KOKORO = "onnx-community/Kokoro-82M-v1.0-ONNX-timestamped";
const keep = (v) => fs.writeFileSync(local.VERDICT, JSON.stringify(v));

test("the voice tier is picked once from the keys and the local voice's kept verdict: direct, OpenRouter, local, else none", async () => {
  try {
    assert.equal(voice.voiceTier({ elevenlabs: "k", openrouter: "k" }).tier, "elevenlabs", "a direct key first");
    assert.equal(voice.voiceTier({ elevenlabs: "", openrouter: "k" }).tier, "openrouter");
    assert.deepEqual(voice.voiceTier({}), { tier: "none", why: "no narration key, and config.voice.local.model is empty: reels are made unnarrated" });
    await withConfig({ "voice.local.model": KOKORO }, async () => {
      fs.rmSync(local.VERDICT, { force: true });
      const untested = voice.voiceTier({});
      assert.deepEqual([untested.tier, untested.untested], ["local", true], "not tested here yet: tested on the first run that needs it");
      keep({ ok: true, model: KOKORO, at: Date.now(), loadMs: 4000, synthMs: 6900, rssMB: 350 });
      assert.match(voice.voiceTier({}).why, /Kokoro-82M on this machine \(tested \d{4}-\d\d-\d\d: it loads in 4 s and speaks a sentence in 7 s, 350 MB of memory\)/);
      keep({ ok: false, why: "only 600 MB of memory free, under 1000", model: KOKORO, at: Date.now() });
      assert.deepEqual(voice.voiceTier({}), { tier: "none", why: "no narration key, and Kokoro-82M cannot run here (only 600 MB of memory free, under 1000): reels are made unnarrated" });
      assert.equal(voice.voiceTier({ openrouter: "k" }).tier, "openrouter", "a key wins whatever the local verdict");
      keep({ ok: false, why: "download failed", model: KOKORO, at: Date.now() - 25 * 3600 * 1000 });
      assert.equal(voice.voiceTier({}).untested, true, "a failure a day old is tested again (a download can fail on a bad line)");
      keep({ ok: true, model: "another/model", at: Date.now() });
      assert.equal(voice.voiceTier({}).untested, true, "a verdict on another model is not this one's");
      // readyTier tests an untested local voice first, once
      const test = local.test;
      let tested = 0;
      local.test = async () => { tested++; keep({ ok: false, why: "no model here", model: KOKORO, at: Date.now() }); };
      try {
        fs.rmSync(local.VERDICT, { force: true });
        assert.equal((await voice.readyTier()).tier, "none");
        assert.equal((await voice.readyTier()).tier, "none");
        assert.equal(tested, 1, "the verdict is kept: tested once");
      } finally {
        local.test = test;
      }
    });
  } finally {
    fs.rmSync(local.VERDICT, { force: true });
  }
});

test("the local test never throws: too little memory is a kept verdict, and the tier falls to none", async () => {
  const freeBytes = local.freeBytes;
  local.freeBytes = () => 300e6;
  try {
    await withConfig({ "voice.local.model": KOKORO }, async () => {
      const v = await local.test();
      assert.deepEqual([v.ok, v.why], [false, "only 300 MB of memory free, under 1000"]);
      assert.equal(voice.voiceTier({}).tier, "none");
    });
  } finally {
    local.freeBytes = freeBytes;
    fs.rmSync(local.VERDICT, { force: true });
  }
});

test("free memory on macOS counts the pages it hands back at once (vm_stat's free, inactive and speculative), never only the empty ones", () => {
  const os = require("os");
  const vmStat = () => ["Mach Virtual Memory Statistics: (page size of 16384 bytes)", "Pages free:                               20000.", "Pages active:                            400000.",
    "Pages inactive:                          150000.", "Pages speculative:                        10000.", "Pages wired down:                        90000."].join("\n");
  // (os.freemem() held still: a machine's own free memory moves between two reads of it, more under load)
  const freemem = os.freemem;
  try {
    os.freemem = () => 1e9;
    assert.equal(local.freeBytes("darwin", vmStat), 180000 * 16384);
    assert.equal(local.freeBytes("darwin", () => { throw new Error("no vm_stat"); }), 1e9);
    assert.equal(local.freeBytes("win32", vmStat), 1e9);
    os.freemem = () => 8e9;
    assert.equal(local.freeBytes("darwin", vmStat), 8e9, "never less than the empty pages");
  } finally {
    os.freemem = freemem;
  }
});

test("local word timings: a word per group of sounds between spaces, punctuation and padding left out; a sentence that does not split one for one gives each word the group its letters fall in", () => {
  const space = 16;
  const marks = new Set([4, 3]);
  // pad, "jʊɹ"(3 sounds), space, "ɹiːlz."(4 + "."), pad: one frame each but the "." (4) and the pads (2)
  const ids = [0, 50, 51, 52, 16, 60, 61, 62, 63, 4, 0];
  const durations = [2, 1, 1, 1, 1, 1, 1, 1, 1, 4, 2];
  const r = local.timeWords(["Your", "reels."], { ids, durations, space, marks, seconds: 1.6 });
  assert.equal(r.exact, true);
  // 16 frames in 1.6 s: 0.1 s a frame
  assert.deepEqual(r.words.map((w) => [w.w, Number(w.start.toFixed(2)), Number(w.end.toFixed(2))]), [["Your", 0.2, 0.5], ["reels.", 0.6, 1]]);
  const spread = local.timeWords(["at", "2am,", "cut"], { ids, durations, space, marks, seconds: 1.6 });
  assert.equal(spread.exact, false, "3 words, 2 groups (the model read a figure as several words)");
  assert.deepEqual(spread.words.map((w) => [w.w, Number(w.start.toFixed(2)), Number(w.end.toFixed(2))]), [["at", 0.2, 0.5], ["2am,", 0.6, 0.87], ["cut", 0.87, 1]], "letters 2, 3, 3 over sounds 3, 4: 'at' is the first group; '2am' and 'cut' share the second by syllables, 2 and 1");
});

test("no key: the local voice reads the whole script as directed (no tags), in Kokoro's voice of the narrator, timed by the model, its pieces the clips; a failure is logged, kept, and the next tier is none", { skip: !(hasFfmpeg && hasFfprobe) }, async () => {
  const dir = tmp("local");
  const perform = local.perform;
  const asked = [];
  const nonce = `n${Date.now()}`;
  const direct = { feel: "puzzled", intensity: 4, stress: ["stop"] };
  const sb = { voice: ["jessica"], scenes: [{ voiceover: `[curious] Your reels ${nonce} stop.`, perform: direct }, { voiceover: "Instagram [pause] decides that." }] };
  local.perform = async (lines, recipe, out) => {
    asked.push([lines, recipe]);
    fs.copyFileSync(toneMp3(dir, 2), `${out}.mp3`);
    spawnSync("ffmpeg", ["-hide_banner", "-loglevel", "error", "-y", "-i", `${out}.mp3`, out], { windowsHide: true });
    const words = lines.flatMap((l) => voice.wordsOf(l.say).map((w) => ({ w, scene: l.scene }))).map((w, i) => ({ ...w, start: i * 0.3, end: i * 0.3 + 0.25 }));
    return { words, seconds: 2, approximate: false, clips: lines.map((l) => ({ line: l.scene, from: 0, to: 1, at: 0 })) };
  };
  try {
    await withConfig({ "voice.local.model": KOKORO }, async () => {
      keep({ ok: true, model: KOKORO, at: Date.now(), loadMs: 1, synthMs: 1, rssMB: 1 });
      const stale = path.join(require("../lib/util/paths").STATE_DIR, "voice-cache", `stale-${nonce}.wav`);
      fs.mkdirSync(path.dirname(stale), { recursive: true });
      fs.writeFileSync(stale, "x");
      const old = new Date(Date.now() - 400 * 86400000);
      fs.utimesSync(stale, old, old);
      const take = await voice.synthesizeVoice(sb, dir);
      assert.ok(take, "a take");
      assert.ok(!fs.existsSync(stale), "the cache is pruned on the local route too");
      assert.deepEqual(asked, [[[{ scene: 1, say: `Your reels ${nonce} stop.`, perform: direct }, { scene: 2, say: "Instagram decides that.", perform: undefined }], { a: "af_kore", b: "af_heart", mix: 0.4 }]], "the lines with the writers' tags stripped, and each scene's perform, in jessica's voice");
      assert.deepEqual([take.provider, take.model, take.voice, take.approximate], ["local", KOKORO, "af_kore+af_heart@0.4", false]);
      assert.equal(take.clips.length, 2, "the pieces are the clip table");
      assert.deepEqual(take.words.map((w) => w.w), ["Your", "reels", nonce, "stop.", "Instagram", "decides", "that."], "the script's own words, tags left out");
      assert.deepEqual(take.scenes.map((s) => [s.scene, s.start]), [[1, 0], [2, 1.2]]);
      assert.ok(fs.existsSync(path.join(dir, "voice.wav")));
      // a narrator who is not a woman: Kokoro's man's voice; and a failure records the verdict
      local.perform = async () => { throw new Error("onnxruntime: unsupported CPU"); };
      assert.equal(await voice.synthesizeVoice({ voice: ["chris"], scenes: [{ voiceover: `Other ${nonce} line.` }] }, dir), null, "no take, never a crash");
      assert.deepEqual(voice.voiceTier({}), { tier: "none", why: "no narration key, and Kokoro-82M cannot run here (onnxruntime: unsupported CPU): reels are made unnarrated" });
    });
  } finally {
    local.perform = perform;
    fs.rmSync(local.VERDICT, { force: true });
  }
});

test("a key whose every provider fails on its own side falls back to the local voice when it runs here, else to no voice", { skip: !(hasFfmpeg && hasFfprobe) }, async () => {
  const dir = tmp("fallback");
  const perform = local.perform;
  const realFetch = global.fetch;
  const asked = [];
  const nonce = `f${Date.now()}`;
  local.perform = async (lines, recipe, out) => {
    asked.push(recipe);
    fs.copyFileSync(toneMp3(dir, 2), `${out}.mp3`);
    spawnSync("ffmpeg", ["-hide_banner", "-loglevel", "error", "-y", "-i", `${out}.mp3`, out], { windowsHide: true });
    return { words: lines.flatMap((l) => voice.wordsOf(l.say).map((w, i) => ({ w, scene: l.scene, start: i * 0.3, end: i * 0.3 + 0.25 }))), seconds: 2, approximate: false, clips: [] };
  };
  global.fetch = async () => new Response("upstream down", { status: 503 });
  try {
    // (a stage deadline too near for the retry's 4 s wait: each failed request is thrown at once, not retried)
    await withConfig({ "keys.elevenlabs": "el-key", "keys.openrouter": "", "voice.local.model": KOKORO, "voice.fallbackModels": [], "budgets.voiceMinutes": 0.15 }, async () => {
      keep({ ok: true, model: KOKORO, at: Date.now(), loadMs: 1, synthMs: 1, rssMB: 1 });
      const take = await voice.synthesizeVoice({ voice: ["george"], scenes: [{ voiceover: `Your clock ${nonce} moved.` }] }, dir);
      assert.ok(take, "a take");
      assert.deepEqual([take.provider, take.model], ["local", KOKORO]);
      assert.deepEqual(asked, ["bm_fable"], "Kokoro's British storyteller for george");
      // the local voice cannot run here: no voice, as before
      keep({ ok: false, why: "no model here", model: KOKORO, at: Date.now() });
      assert.equal(await voice.synthesizeVoice({ voice: ["george"], scenes: [{ voiceover: `Other ${nonce} line.` }] }, dir), null);
      assert.equal(asked.length, 1);
    });
  } finally {
    global.fetch = realFetch;
    local.perform = perform;
    fs.rmSync(local.VERDICT, { force: true });
  }
});

test("the pace a script is sized at is the narrator's: its own newest takes count, whatever newer takes another voice has", () => {
  const dir = tmp("voice-rate");
  const take = (name, voice, wps, ageS) => {
    const words = Array.from({ length: 30 }, (_, i) => ({ w: "w", start: i / wps, end: (i + 0.5) / wps }));
    const file = path.join(dir, `${name}.json`);
    fs.writeFileSync(file, JSON.stringify({ provider: "elevenlabs", voice, model: "m", words }));
    const when = new Date(Date.now() - ageS * 1000);
    fs.utimesSync(file, when, when);
  };
  take("old-own", "liam", 2, 400);
  for (const [i, n] of ["a", "b", "c"].entries()) take(`new-${n}`, "jessica", 4, 10 + i);
  const rate = voice.measuredRate({ dir, tier: "elevenlabs", voice: "liam", model: "m" });
  assert.ok(Math.abs(rate - 2) < 0.1, `liam's older take prices his script (${rate}), not the three newer takes of another voice`);
  assert.ok(voice.measuredRate({ dir, tier: "elevenlabs", voice: "someone-new", model: "m" }) > 3, "a voice with no take of its own falls back to the newest of any");
});

test("the series' narrator reads every reel, another only where the storyboard quotes the ask naming it, said by the voice verbs", () => withConfig({ "channel.brand": { voice: { narrator: "george" } } }, () => {
  assert.deepEqual(voice.castOf({}), ["george"], "chosen once for the series");
  assert.deepEqual(voice.castOf({ voice: ["matilda"] }), ["george"], "a director's habit of casting never replaces it");
  assert.match(voice.castNote({ voice: ["matilda"] }), /the series' narrator \(george\) reads, not matilda.*voiceAsked/);
  const asked = { voice: ["liam"], voiceAsked: "read this one in Liam's voice" };
  assert.deepEqual(voice.castOf(asked), ["liam"], "a narrator the ask names reads its own reel");
  assert.match(voice.castNote(asked), /^CAST: liam in place of the series' narrator \(george\)/);
  assert.deepEqual(voice.castOf({ voice: ["liam"], voiceAsked: "a calmer read" }), ["george"], "the quote must name the narrator");
  assert.equal(voice.castNote({}), "");
}));

test("a kept audition carries its notes into the take, and its winner is kept while still cast", () => {
  assert.equal(voice.castNote({ voice: ["liam"] }), "", "no series narrator: nothing to say");
  const dir = tmp("kept-hook");
  fs.mkdirSync(path.join(dir, voice.AUDITION));
  fs.writeFileSync(path.join(dir, voice.AUDITION, "take-2.wav"), "x");
  const sb = { voice: ["jessica", "liam"], scenes: [{ voiceover: "Your reels stop." }, { voiceover: "Then what." }] };
  const takes = [{ take: 1, voice: "jessica", won: false, score: 1, note: "a", words: [] }, { take: 2, voice: "liam", won: true, score: 0.5, note: "b", words: [{ w: "Your" }] }];
  fs.writeFileSync(path.join(dir, voice.AUDITION, "audition.json"), JSON.stringify({ provider: "openrouter", model: "m", hook: "Your reels stop.", takes, winner: { take: 2, voice: "liam", file: "take-2.wav", words: [{ w: "Your" }], n: 3, seconds: 1 } }));
  const kept = voice.keptHook(sb, dir);
  assert.equal(kept?.voice, "liam", "a winner second in the cast is kept, never auditioned and paid for again");
  assert.deepEqual(kept.notes, takes.map(({ words, ...x }) => x), "the audition's notes, never empty because the director ran it apart");
  assert.equal(voice.keptHook({ ...sb, voice: ["jessica"] }, dir), null, "a winner no longer cast re-auditions");
});
