// The voice read (lib/voiceRead.js): the YIN pitch tracker, the per-line read against `perform`, the film against
// the gold narrators' band, a comp's seam; and the direct route's lossless format with its fallback.
require("./_env");
const test = require("node:test");
const assert = require("node:assert/strict");
const fs = require("node:fs");
const path = require("node:path");
const { spawnSync } = require("node:child_process");
const { tmp, hasFfmpeg } = require("./_fixtures");
const vr = require("../lib/voiceRead");

/** A mono 48 kHz wav of `seconds` from an ffmpeg aevalsrc expression of t (commas escaped). */
function wav(dir, name, expr, seconds) {
  const file = path.join(dir, name);
  const r = spawnSync("ffmpeg", ["-hide_banner", "-loglevel", "error", "-y", "-f", "lavfi", "-i", `aevalsrc=${expr}:s=48000:d=${seconds}`, "-ac", "1", file], { windowsHide: true, encoding: "utf8" });
  assert.equal(r.status, 0, r.stderr);
  return file;
}
const st = (f) => 12 * Math.log2(f / 55);
const words = (n, from, scene, step = 0.25) => Array.from({ length: n }, (_, i) => ({ w: `w${scene}${i}`, start: from + i * step, end: from + i * step + 0.2, scene }));

test("YIN hears a tone's pitch within a tenth of a semitone, and silence as unvoiced", () => {
  const sr = vr.SR;
  const x = new Float32Array(sr);
  for (let i = 0; i < sr / 2; i++) x[i] = 0.4 * Math.sin((2 * Math.PI * 220 * i) / sr);
  const { f0 } = vr.pitchTrack(x);
  const voiced = [...f0].filter((f) => f > 0);
  assert.ok(voiced.length > 40 && voiced.every((f) => Math.abs(st(f) - st(220)) < 0.1), voiced.slice(0, 5).join());
  assert.ok([...f0.slice(60)].every((f) => f === 0), "the silent half is unvoiced");
});

test("a line's read: a stressed word louder than its line is leaned on, a level one is not; a flat film is FLAT against the band", { skip: !hasFfmpeg }, () => {
  const dir = tmp("voiceread");
  // (line 1 leans on its 4th word, 0.75-0.95 s, +4.4 dB; line 2 on nothing)
  const file = wav(dir, "lean.wav", "0.3*sin(2*PI*180*t)*(1+0.67*between(t\\,0.75\\,0.95))", 4);
  const w = [...words(6, 0, 1), ...words(6, 2, 2)];
  w[3].w = "ONE"; w[9].w = "two";
  const gold = { pitchRange: { p25: 7.4, p50: 10, p75: 13.1 }, rateSpread: { p25: 0.66, p50: 0.82, p75: 1.14 }, longestGap: { p25: 0.62, p50: 1, p75: 2.08 }, n: 25 };
  const r = vr.readVoice(file, w, [{ scene: 1, say: "", perform: { stress: ["one"] } }, { scene: 2, say: "", perform: { stress: ["two"] } }], { gold });
  assert.ok(r.lines[0].stress.ok && r.lines[0].stress.level > 3, JSON.stringify(r.lines[0].stress));
  assert.ok(!r.lines[1].stress.ok, "the level word is not leaned on");
  assert.ok(r.lines[1].distance > r.lines[0].distance, "the line that missed its stress is further from its direction");
  assert.ok(r.film.flat && r.film.pitchRange < 1 && r.film.why[0].includes("pitch range"), JSON.stringify(r.film));
  assert.ok(Math.abs(r.lines[1].gapBefore - 0.55) < 0.01, "the pause before a line");
  assert.match(vr.table(r), /VOICE READ[\s\S]*FLAT[\s\S]*line 2: .*not leaned on/);
});

test("the per-line listen: a word Scribe heard otherwise is marked, costs its line distance and is named UNCLEAR with the fix", { skip: !hasFfmpeg }, () => {
  const { markMisheard } = require("../lib/voiceAlign");
  const expected = ["The", "AI-generated", "prior", "beat", "costs", "$1.2B", "today."];
  const heard = ["the", "AI", "generated", "pryer", "beet", "costs", "one", "point", "two", "billion", "today"].map((w, i) => ({ w, start: i / 4, end: i / 4 + 0.2 }));
  const marked = markMisheard(expected.map((w, i) => ({ w, start: i / 2, end: i / 2 + 0.3 })), expected, heard);
  assert.deepEqual(marked.filter((w) => "misheard" in w).map((w) => [w.w, w.misheard]), [["prior", "pryer beet"], ["beat", "pryer beet"]], "a split compound and a figure said in words are no mishearing");
  assert.ok(!("misheard" in markMisheard([{ w: "x" }], ["x"], [{ w: "x" }])[0]));

  const dir = tmp("listen");
  const file = wav(dir, "flat.wav", "0.3*sin(2*PI*180*t)", 4);
  const w = [...words(6, 0, 1), ...words(6, 2, 2)];
  w[8].misheard = "pryer";
  const lines = [{ scene: 1, say: "" }, { scene: 2, say: "" }];
  const heardRead = vr.readVoice(file, w, lines, { heard: true });
  assert.deepEqual(heardRead.lines[1].heard, { words: 6, misheard: [{ w: "w22", as: "pryer" }] });
  assert.deepEqual(heardRead.lines[0].heard.misheard, []);
  assert.ok(heardRead.lines[1].distance >= heardRead.lines[0].distance + 0.5, "the unclear line is further from its direction: the comp and the audition pass it by");
  assert.match(vr.table(heardRead), /line 1: .*heard clear[\s\S]*line 2: .*HEARD OTHERWISE: "w22" as "pryer"[\s\S]*UNCLEAR line 2: .*a name heard in another spelling is fine; else rewrite the line for the ear/i);
  const unheard = vr.readVoice(file, w, lines);
  assert.ok(!("heard" in unheard.lines[1]) && !/UNCLEAR|heard clear/.test(vr.table(unheard)), "a take nobody heard back claims no listen");
});

test("a comp's seam: the same take holds, a jump of 3 dB or 4 semitones breaks", { skip: !hasFfmpeg }, () => {
  const dir = tmp("seam");
  const a = wav(dir, "a.wav", "0.3*sin(2*PI*180*t)", 2);
  const loud = wav(dir, "b.wav", "0.42*sin(2*PI*180*t)", 2);
  const high = wav(dir, "c.wav", "0.3*sin(2*PI*227*t)", 2);
  assert.ok(vr.seam(a, 1, a, 1).ok);
  assert.ok(!vr.seam(a, 1, loud, 1).ok, "3 dB louder");
  assert.ok(vr.seam(a, 1, loud, 1, -3).ok, "brought to level by its gain");
  assert.ok(!vr.seam(a, 1, high, 1).ok, "4 semitones higher");
});

test("the direct route asks for lossless pcm_44100 and steps down to 192 kbit/s mp3 when the plan refuses it", async () => {
  const { elevenlabs } = require("../lib/voiceProviders");
  const asked = [];
  const real = global.fetch;
  global.fetch = async (url) => {
    asked.push(String(url).split("output_format=")[1]);
    if (asked.length === 1) return new Response(JSON.stringify({ detail: { status: "output_format_not_allowed", message: "pcm_44100 needs a Pro subscription" } }), { status: 403 });
    return new Response(JSON.stringify({ audio_base64: Buffer.from("x").toString("base64") }), { status: 200 });
  };
  try {
    const got = await elevenlabs("Hi.", { model: "eleven_v4", voiceId: "v", apiKey: "k", stability: 0 }, 5000);
    assert.deepEqual(asked, ["pcm_44100", "mp3_44100_192"]);
    assert.equal(got.ext, "mp3");
  } finally {
    global.fetch = real;
  }
});

test("the gold narrators' band is measured and in range", () => {
  const b = vr.band();
  assert.ok(b && b.n >= 20, "measured on the narrated gold reels");
  assert.ok(b.pitchRange.p25 < b.pitchRange.p50 && b.pitchRange.p50 < b.pitchRange.p75 && b.rateSpread.p25 > 0);
});
