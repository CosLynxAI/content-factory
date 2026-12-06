// The transcription tier (lib/transcribe.js): Scribe with an OpenRouter key, else Whisper on this machine, else none;
// a Scribe failure is heard locally; the local words are set on the audio's own pauses.
const test = require("node:test");
const assert = require("node:assert/strict");
const config = require("../config");
const fs = require("fs");
const path = require("path");
const { spawnSync } = require("child_process");
const t = require("../lib/transcribe");
const { tmp, hasFfmpeg } = require("./_fixtures");

// (tests/_env.js switches the local transcriber off: these set one, and stub it)
const was = config.voice.local.hear;
test.beforeEach(() => { config.voice.local.hear = "onnx-community/whisper-small_timestamped"; });
test.afterEach(() => { config.voice.local.hear = was; });

test("the tier: Scribe with a key, local Whisper with none, none when the local transcriber is switched off", () => {
  assert.equal(t.tier({ openrouter: "k" }).tier, "scribe");
  assert.equal(t.tier({ openrouter: "" }).tier, "local");
  config.voice.local.hear = "";
  assert.equal(t.tier({ openrouter: "" }).tier, "none");
  assert.match(t.tier({ openrouter: "" }).why, /no speech is transcribed/);
});

test("transcribe: each tier's path, a Scribe failure heard locally, and no tier a clear error", async () => {
  const said = { text: "hi there", words: [{ w: "hi", start: 0, end: 0.3 }], language: "en" };
  const scribe = async (file, o) => { assert.equal(o.language, null); assert.equal(o.apiKey, "k"); return said; };
  const local = async () => ({ ...said, language: "de" });
  assert.equal((await t.transcribe("a.mp3", { keys: { openrouter: "k" }, scribe, local })).tier, "scribe");
  const fell = await t.transcribe("a.mp3", { keys: { openrouter: "k" }, scribe: async () => { throw new Error("402 out of credit"); }, local });
  assert.deepEqual([fell.tier, fell.language], ["local", "de"]);
  assert.equal((await t.transcribe("a.mp3", { keys: { openrouter: "" }, scribe: () => assert.fail("no key, no Scribe"), local })).tier, "local");
  config.voice.local.hear = "";
  await assert.rejects(t.transcribe("a.mp3", { keys: { openrouter: "" }, scribe, local }), (e) => e.code === "NO_TRANSCRIPTION");
});

test("transcribe: Scribe is sent the speech as a small mp3, never a whole video (a long one is past its upload limit), and the mp3 goes after", { skip: !hasFfmpeg }, async () => {
  const video = path.join(tmp("scribe-video"), "clip.mp4");
  assert.equal(spawnSync("ffmpeg", ["-v", "error", "-y", "-f", "lavfi", "-i", "testsrc=size=640x360:rate=25:duration=2", "-f", "lavfi", "-i", "sine=frequency=440:duration=2", "-shortest", "-c:v", "libx264", "-c:a", "aac", video]).status, 0);
  let sent = null;
  const scribe = async (file) => { sent = { file, there: fs.existsSync(file), bytes: fs.statSync(file).size }; return { text: "", words: [], language: "en" }; };
  assert.equal((await t.transcribe(video, { keys: { openrouter: "k" }, scribe, local: () => assert.fail("Scribe heard it") })).tier, "scribe");
  assert.ok(sent.file.endsWith(".mp3") && sent.there, "an mp3 made from the video, there while Scribe reads it");
  assert.ok(sent.bytes < fs.statSync(video).size, "smaller than the video");
  assert.equal(fs.existsSync(sent.file), false, "deleted after");
});

test("transcribe: a local transcriber that never answers (its model download hung) fails at the call's time, so a run goes on without the words", async () => {
  const hung = () => new Promise(() => {});
  const t0 = Date.now();
  await assert.rejects(t.transcribe("a.mp3", { keys: { openrouter: "" }, local: hung, timeoutMs: 50 }), (e) => e.code === "TIMEOUT");
  assert.ok(Date.now() - t0 < 2000, "it stops waiting at the call's time");
  assert.equal((await t.transcribe("a.mp3", { keys: { openrouter: "" }, local: async () => ({ text: "hi", words: [], language: "en" }), timeoutMs: 50 })).tier, "local", "a later call is heard as usual");
});

test("pauses: the audio's own silences are found, and each word boundary beside one is set on it", () => {
  const sr = t.SR, pcm = new Float32Array(sr * 3);
  // (speech 0.2-1.0 s and 1.5-2.6 s: a tone; a pause between, and a near-silent floor)
  for (let i = 0; i < pcm.length; i++) { const s = i / sr; pcm[i] = (s >= 0.2 && s < 1.0) || (s >= 1.5 && s < 2.6) ? 0.3 * Math.sin(2 * Math.PI * 220 * s) : 0.0005 * Math.sin(i); }
  const pauses = t.pausesOf(pcm);
  assert.ok(pauses.some(([a, b]) => Math.abs(a - 1.0) <= 0.02 && Math.abs(b - 1.5) <= 0.02), JSON.stringify(pauses));
  // (Whisper's times trail the sound: "two" starts at 1.62 and "one" runs on to 1.62)
  const words = t.refine([{ w: "one", start: 0.3, end: 1.62 }, { w: "two", start: 1.62, end: 2.7 }], pauses);
  assert.ok(Math.abs(words[0].start - 0.2) <= 0.02, `the first word starts on the sound: ${words[0].start}`);
  assert.ok(Math.abs(words[0].end - 1.0) <= 0.02 && Math.abs(words[1].start - 1.5) <= 0.02, JSON.stringify(words));
  assert.ok(Math.abs(words[1].end - 2.6) <= 0.02, `the last word ends on the sound: ${words[1].end}`);
  // (no pause near: the times stand)
  assert.deepEqual(t.refine([{ w: "a", start: 0, end: 0.5 }], []), [{ w: "a", start: 0, end: 0.5 }]);
});
