require("./_env");
// The transcribe verb: a clip in the workspace heard as timed words in <clip>.words.json. Scribe is faked (no network, no
// paid call, no model), the clips are tones and picture made by ffmpeg.
const test = require("node:test");
const assert = require("node:assert/strict");
const fs = require("node:fs");
const path = require("node:path");
const { spawnSync } = require("node:child_process");

const tools = require("../lib/tools");
const voiceProviders = require("../lib/voiceProviders");
const { clipWords, speechShare } = require("../lib/transcribe");
const { tmp, hasFfmpeg, withSettings } = require("./_fixtures");

const ff = (args) => assert.equal(spawnSync("ffmpeg", ["-v", "error", "-y", ...args], { windowsHide: true }).status, 0);
/** A workspace with footage/owner/tone.mp4 (3 s of a tone: no speech) and footage/owner/mute.mp4 (3 s of picture, no sound). */
function workspace() {
  const ws = tmp("transcribe");
  const dir = path.join(ws, "footage", "owner");
  fs.mkdirSync(dir, { recursive: true });
  ff(["-f", "lavfi", "-i", "color=c=gray:size=160x90:rate=10:duration=3", "-f", "lavfi", "-i", "sine=frequency=440:duration=3", "-shortest", "-c:v", "libx264", "-c:a", "aac", path.join(dir, "tone.mp4")]);
  ff(["-f", "lavfi", "-i", "color=c=gray:size=160x90:rate=10:duration=3", "-c:v", "libx264", path.join(dir, "mute.mp4")]);
  return ws;
}
async function run(args, ws) {
  let out = "";
  const code = await tools.run("transcribe", args, { ws, print: (s) => { out += `${s}\n`; } });
  return { code, out };
}
/** Runs fn with Scribe on (a key set) and faked: `scribe` is what it hears. */
const withScribe = (scribe, fn) => withSettings({ "keys.openrouter": "k" }, async () => {
  const real = voiceProviders.transcribe;
  voiceProviders.transcribe = scribe;
  try { return await fn(); } finally { voiceProviders.transcribe = real; }
});
const said = async () => ({ text: "hello there world", language: "en", words: [{ w: "hello", start: 0.2, end: 0.6 }, { w: "there", start: 0.7, end: 1.2 }, { w: "world", start: 2, end: 2.5 }] });

test("speech share: the words' coverage of the clip, words a breath apart one run, never past 1", () => {
  assert.equal(speechShare([], 3), 0);
  assert.equal(speechShare([{ w: "a", start: 0.2, end: 0.6 }, { w: "b", start: 0.7, end: 1.2 }, { w: "c", start: 2, end: 2.5 }], 3), 0.5);
  assert.equal(speechShare([{ w: "a", start: 0, end: 5 }], 3), 1);
  assert.equal(speechShare([{ w: "a", start: 1, end: 2 }], 0), 0);
});

test("transcribe: a clip's words are written as { file, language, speech_share, words } beside it and summarised", { skip: !hasFfmpeg }, async () => {
  const ws = workspace();
  await withScribe(said, async () => {
    const r = await run(["footage/owner/tone.mp4"], ws);
    assert.equal(r.code, 0, r.out);
    assert.match(r.out, /speech on 50% of 3 s \(en, scribe\), 3 words/);
    assert.match(r.out, /first words: hello there world/);
    assert.match(r.out, /file: \S+\/footage\/owner\/tone\.mp4\.words\.json/);
    const j = JSON.parse(fs.readFileSync(path.join(ws, "footage/owner/tone.mp4.words.json"), "utf8"));
    assert.equal(j.file, "footage/owner/tone.mp4");
    assert.equal(j.language, "en");
    assert.equal(j.speech_share, 0.5);
    assert.deepEqual(j.words[0], { w: "hello", start: 0.2, end: 0.6 });
    assert.equal(j.words.length, 3);
    // (--out names another file inside the workspace)
    const o = await run(["footage/owner/tone.mp4", "--out", "words/tone.json"], ws);
    assert.equal(o.code, 0, o.out);
    assert.equal(JSON.parse(fs.readFileSync(path.join(ws, "words/tone.json"), "utf8")).words.length, 3);
  });
});

test("transcribe: a clip with no speech, no sound, or no transcriber says so and still writes the file with no words", { skip: !hasFfmpeg }, async () => {
  const ws = workspace();
  const file = (n) => JSON.parse(fs.readFileSync(path.join(ws, `footage/owner/${n}.words.json`), "utf8"));
  await withScribe(async () => ({ text: "", language: "en", words: [] }), async () => {
    const r = await run(["footage/owner/tone.mp4"], ws);
    assert.equal(r.code, 0, r.out);
    assert.match(r.out, /no speech was heard/);
    assert.deepEqual([file("tone.mp4").words, file("tone.mp4").speech_share], [[], 0]);
  });
  await withScribe(() => assert.fail("a clip with no sound is not sent to a transcriber"), async () => {
    const r = await run(["footage/owner/mute.mp4"], ws);
    assert.equal(r.code, 0, r.out);
    assert.match(r.out, /the clip has no sound/);
    assert.deepEqual(file("mute.mp4").words, []);
  });
  await withSettings({ "keys.openrouter": "", "voice.local.hear": "" }, async () => {
    const r = await run(["footage/owner/tone.mp4"], ws);
    assert.equal(r.code, 0, r.out);
    assert.match(r.out, /no speech is transcribed/);
    assert.equal(file("tone.mp4").tier, "none");
  });
});

test("transcribe: Whisper's 'heard no words' is no speech, a transcriber that fails is a failure with no file written", { skip: !hasFfmpeg }, async () => {
  const ws = workspace();
  const clip = path.join(ws, "footage/owner/tone.mp4");
  const none = await clipWords(clip, { hear: async () => { throw Object.assign(new Error("Whisper heard no words"), { code: "NO_SPEECH" }); } });
  assert.deepEqual([none.words, none.speech_share, none.why], [[], 0, "no speech was heard in the clip"]);
  await withScribe(async () => { throw new Error("402 out of credit"); }, async () => {
    const r = await withSettings({ "voice.local.hear": "" }, () => run(["footage/owner/tone.mp4"], ws));
    assert.equal(r.code, 1, r.out);
    assert.match(r.out, /402 out of credit/);
    assert.equal(fs.existsSync(`${clip}.words.json`), false);
  });
});

test("transcribe: a clip outside the workspace, a missing or no clip, and an --out outside it or not .json are refused", { skip: !hasFfmpeg }, async () => {
  const ws = workspace();
  const outside = path.join(workspace(), "footage/owner/tone.mp4");
  fs.writeFileSync(path.join(ws, "notes.txt"), "not a clip");
  await withScribe(() => assert.fail("a refused call hears nothing"), async () => {
    for (const [args, why] of [
      [[outside], /inside this workspace/],
      [["../outside.mp4"], /inside this workspace/],
      [["footage/owner/none.mp4"], /no clip at footage\/owner\/none\.mp4/],
      [[], /takes a clip/],
      [["notes.txt"], /no video or sound ffmpeg reads/],
      [["footage/owner/tone.mp4", "--out", path.join(path.dirname(ws), "words.json")], /\.json file inside this workspace/],
      [["footage/owner/tone.mp4", "--out", "footage/owner/tone.mp4"], /\.json file inside this workspace/],
      [["footage/owner/tone.mp4", "--out"], /--out takes a file/],
    ]) {
      const r = await run(args, ws);
      assert.equal(r.code, 2, `${args.join(" ")}: ${r.out}`);
      assert.match(r.out, why);
    }
  });
  assert.equal(fs.existsSync(path.join(ws, "footage/owner/tone.mp4.words.json")), false);
});
