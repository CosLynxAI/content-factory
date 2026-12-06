// Capability reach: what the agents can ask for and control. A web clip kept whole
// with its sound; the director's own bed levels, any sound with a loudness role, any workspace track and a cast
// by voice id; the judge's strip labelled by role. No network, no Claude.
require("./_env");
const test = require("node:test");
const assert = require("node:assert/strict");
const fs = require("node:fs");
const path = require("node:path");
const { spawnSync } = require("node:child_process");

const mix = require("../lib/mix");
const grab = require("../lib/grab");
const voice = require("../lib/voice");
const { ffmpeg } = require("../lib/util/media");
const { tmp, hasFfmpeg, hasFfprobe } = require("./_fixtures");

const media = () => hasFfmpeg && hasFfprobe;
const streams = (file) => JSON.parse(spawnSync("ffprobe", ["-v", "error", "-show_entries", "stream=codec_type:format=duration", "-of", "json", file], { encoding: "utf8", windowsHide: true }).stdout);

test("grab --whole: a clip keeps every shot and its sound; by default the longest shot, muted", { skip: !media(), timeout: 120000 }, () => {
  assert.equal(grab.optionsOf(["https://v.example/a.mp4", "out", "--whole"]).whole, true);
  assert.equal(grab.optionsOf(["https://v.example/a.mp4", "out"]).whole, false);
  assert.throws(() => grab.optionsOf(["u", "o", "--seconds", "121"]), /--seconds takes 1-120/);
  assert.equal(grab.optionsOf(["https://getyarn.io/yarn-clip/x", "o", "--seconds", "20"]).seconds, grab.FILM_SECONDS, "a film clip stays under 3 s (the owner's rule)");
  const ws = tmp("whole");
  // two shots (red, then blue) with a tone under both
  const src = path.join(ws, "src.mp4");
  ffmpeg(["-f", "lavfi", "-i", "color=c=red:s=320x240:d=2:r=25", "-f", "lavfi", "-i", "color=c=blue:s=320x240:d=3:r=25", "-f", "lavfi", "-i", "sine=f=440:r=48000:d=5",
    "-filter_complex", "[0:v][1:v]concat=n=2:v=1:a=0[v]", "-map", "[v]", "-map", "2:a", "-c:v", "libx264", "-pix_fmt", "yuv420p", "-c:a", "aac", "-shortest", src]);
  const head = fs.readFileSync(src).subarray(0, 12);
  const whole = grab.keep(src, "video/mp4", head, "https://v.example/a.mp4", path.join(ws, "whole"), { at: 0, seconds: 5, whole: true });
  const w = streams(whole.file);
  assert.ok(w.streams.some((s) => s.codec_type === "audio"), "its sound kept");
  assert.ok(Number(w.format.duration) > 4.5, `every shot kept (${w.format.duration} s)`);
  const cut = grab.keep(src, "video/mp4", head, "https://v.example/a.mp4", path.join(ws, "cut"), { at: 0, seconds: 5 });
  const c = streams(cut.file);
  assert.ok(!c.streams.some((s) => s.codec_type === "audio"), "muted by default");
  assert.ok(Number(c.format.duration) < 3.5, `the longest shot by default (${c.format.duration} s)`);
});

test("music pick file:<path>: a workspace track is measured into the job and played back from it", { skip: !media(), timeout: 120000 }, () => {
  const dir = tmp("own-music");
  const file = path.join(dir, "mine.wav");
  ffmpeg(["-f", "lavfi", "-i", "aevalsrc='0.4*sin(2*PI*60*t)*exp(-8*mod(t,0.5))':s=48000", "-t", "40", file]);
  const job = tmp("own-music-job");
  const own = require("../lib/music").ownTrack(file, job);
  assert.equal(own.id, "file:mine.wav");
  assert.ok(own.duration > 39 && own.bpm > 0 && fs.existsSync(own.file), "measured like a catalogue track");
  assert.equal(own.instagram, false);
  assert.equal(require("../lib/music").ownTrack(null, job).id, own.id, "the job holds it for the mix");
});

test("sfx: a sound of its own plays under any kind word at the level of its role", () => {
  const { roleOf } = require("../lib/sfx");
  assert.equal(roleOf({ kind: "laser", role: "hit" }), "hit");
  assert.equal(roleOf({ kind: "whoosh" }), "move");
  assert.equal(roleOf({ kind: "laser" }), "ui");
  const { ROLE_COLOUR } = require("../lib/hearing");
  assert.deepEqual(Object.keys(ROLE_COLOUR).sort(), ["bed", "foley", "hit", "move", "ui"], "the judge's strip tells each role apart");
});

test("voice: a cast by ElevenLabs voice id on the direct route; the list is the account's, else the premade cast", async () => {
  assert.equal(voice.castable("Adam"), "adam");
  assert.equal(voice.castable("id:21m00Tcm4TlvDq8ikWAM", { elevenlabs: "k" }), "21m00Tcm4TlvDq8ikWAM");
  assert.equal(voice.castable("id:21m00Tcm4TlvDq8ikWAM", {}), "", "no direct key: an id cannot be cast");
  assert.equal(voice.castable("somebody"), "");
  const fetchFn = async (url, o) => ({ ok: true, json: async () => ({ voices: [{ voice_id: "abcdefghijklmnop", name: "Narrator Nina", category: "professional", labels: { accent: "british", use_case: "narration" }, description: "calm" }] }), url, o });
  assert.deepEqual(await voice.voiceList("british", { keys: { elevenlabs: "k" }, fetchFn }), [{ cast: "id:abcdefghijklmnop", name: "Narrator Nina", about: "professional, british, narration, calm" }]);
  assert.ok((await voice.voiceList("british", { keys: {} })).every((v) => voice.VOICES[v.cast]), "no key: the premade cast");
});
