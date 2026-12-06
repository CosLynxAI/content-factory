// The local voice's performance (lib/voiceLocal.js perform) and cast (lib/voice.js localVoiceOf),
// measured on a 9-line fixture with no model: the planner, the joiner and the stress, read by lib/voiceRead.js.
const { withConfig } = require("./_env");
const test = require("node:test");
const assert = require("node:assert/strict");
const { hasFfmpeg } = require("./_fixtures");
const local = require("../lib/voiceLocal");
const voice = require("../lib/voice");
const { readPcm, pitchTrack, SR } = require("../lib/voiceRead");

// (plain words: the narration is natural, no audio tags reach the local voice; its pauses are the say's own marks)
const LINES = [
  { scene: 1, say: "Why does the fraud text always come at night?", perform: { feel: "hooked", intensity: 3, stress: ["always"] } },
  { scene: 2, say: "Because that's when you're tired... and alone.", perform: { feel: "knowing", intensity: 2, stress: ["alone"] } },
  { scene: 3, say: "The link looks right, the logo looks right, the panic feels right,", perform: { feel: "racing", intensity: 4, stress: ["panic"] } },
  { scene: 4, say: "But your bank never asks for your code... Not once.", perform: { feel: "firm", intensity: 3, stress: ["never"] } },
  { scene: 5, say: "I learned that the expensive way.", perform: { feel: "rueful", intensity: 2, stress: ["expensive"] } },
  { scene: 6, say: "So here's the trick — call the number on your card.", perform: { feel: "lit up", intensity: 5, stress: ["card"] } },
  { scene: 7, say: "Scammers hate that one.", perform: { feel: "conspiratorial", intensity: 1, stress: ["hate"] } },
  { scene: 8, say: "Thirty seconds. That's all it costs.", perform: { feel: "dry", intensity: 2 } },
  { scene: 9, say: "Hang up, and call them back yourself.", perform: { feel: "resolute", intensity: 5 } },
];

test("the planner: a piece per sentence or pause, each pause its class, pace and register per intensity, every word once as written", () => {
  const pieces = local.plan(LINES);
  const G = local.GAP;
  assert.deepEqual(pieces.map((p) => [p.scene, p.text, p.gap]), [
    [1, "Why does the fraud text always come at night?", 0],
    [2, "Because that's when you're tired...", G.sentence],
    [2, "and alone.", G.pause],
    [3, "The link looks right, the logo looks right, the panic feels right,", G.sentence],
    [4, "But your bank never asks for your code...", G.runOn],
    [4, "Not once.", G.pause],
    [5, "I learned that the expensive way.", G.sentence],
    [6, "So here's the trick —", G.sentence],
    [6, "call the number on your card.", G.short],
    [7, "Scammers hate that one.", G.sentence],
    [8, "Thirty seconds.", G.sentence],
    [8, "That's all it costs.", G.sentence],
    [9, "Hang up, and call them back yourself.", G.long],
  ], "an ellipsis ends a piece and waits a pause; a comma at a line's end runs on; a dash waits a short one; the last line waits the beat before the payoff");
  assert.deepEqual(pieces.flatMap((p) => p.words), LINES.flatMap((l) => voice.wordsOf(l.say)), "every word of the script, once, in order, as written");
  const by = (s) => pieces.filter((p) => p.scene === s);
  assert.deepEqual(by(3).map((p) => p.speed), [1.08], "line speed by intensity: 4");
  assert.deepEqual([by(7)[0].speed, by(2)[0].speed, by(1)[0].speed, by(9)[0].speed], [0.88, 0.94, 1, 1.14], "line speed by intensity: 1, 2, 3, 5");
  assert.deepEqual(by(1)[0].stress.map((i) => by(1)[0].words[i]), ["always"], "perform.stress");
  assert.deepEqual(by(6)[1].stress.map((i) => by(6)[1].words[i]), ["card."], "perform.stress, in the piece that holds the word");
  // a piece past the model's 510 sounds is cut at a comma, running on
  const long = Array.from({ length: 9 }, (_, i) => `clause number ${i} goes on and on for a while,`).join(" ");
  const cut = local.plan([{ scene: 1, say: `Short one. ${long} end.` }]);
  assert.ok(cut.every((p) => p.words.length <= 40) && cut.length > 2);
  assert.ok(cut.slice(2).every((p) => p.gap === G.runOn) && cut.slice(1, -1).every((p) => /,$/.test(p.text)), "cut at its commas, running on");
});

/** A voiced fixture: each word a harmonic tone at its pitch (Hz, from → to), 60 ms apart. {pcm, words} at `sr`. */
function voiced(spec, sr, { amp = 0.2 } = {}) {
  const parts = [], words = [];
  let t = 0.05, phase = 0;
  const lead = new Float32Array(Math.round(0.05 * sr));
  parts.push(lead);
  for (const [w, f1, f2 = f1, len = 0.3, a = amp] of spec) {
    const n = Math.round(len * sr), x = new Float32Array(n);
    for (let i = 0; i < n; i++) {
      const f = f1 + ((f2 - f1) * i) / n;
      phase += (2 * Math.PI * f) / sr;
      let v = 0;
      for (let h = 1; h <= 8; h++) v += Math.sin(h * phase) / h;
      x[i] = a * v * Math.min(1, i / (0.01 * sr), (n - i) / (0.01 * sr));
    }
    parts.push(x, new Float32Array(Math.round(0.06 * sr)));
    words.push({ w, start: t, end: t + len });
    t += len + 0.06;
  }
  const pcm = new Float32Array(parts.reduce((a, p) => a + p.length, 0));
  let k = 0;
  for (const p of parts) { pcm.set(p, k); k += p.length; }
  return { pcm, words };
}

test("the joiner: every gap between pieces within 30 ms of its class, over room tone (never digital zero)", () => {
  const pieces = local.plan(LINES);
  const sr = 24000;
  const takes = pieces.map((p, i) => voiced(p.words.map((w) => [w, 110 + 10 * (i % 4), 100 + 10 * (i % 4)]), sr));
  const r = local.join(pieces, takes, sr);
  let k = 0;
  const gaps = [];
  pieces.forEach((p, i) => { if (i) gaps.push([p.gap, r.words[k].start - r.words[k - 1].end]); k += p.words.length; });
  for (const [want, got] of gaps) assert.ok(Math.abs(got - want) <= 0.03, `a ${want} s pause measured ${got.toFixed(3)} s`);
  assert.equal(r.words.length, LINES.flatMap((l) => voice.wordsOf(l.say)).length);
  assert.deepEqual([...new Set(r.clips.map((c) => c.line))], LINES.map((l) => l.scene), "a clip per piece, by line");
  assert.ok(r.clips.every((c, i) => c.to > c.from && c.at === c.from && (!i || c.from >= r.clips[i - 1].to)), "clips in order, never overlapping");
  // the room tone: no digital zero anywhere in a pause
  const rms = (a, b) => 20 * Math.log10(Math.sqrt(r.pcm.slice(Math.round(a * sr), Math.round(b * sr)).reduce((s, v) => s + v * v, 0) / Math.round((b - a) * sr)));
  const pause = r.words.findIndex((w, i) => i && w.start - r.words[i - 1].end > 0.4);
  const quiet = rms(r.words[pause - 1].end + 0.1, r.words[pause].start - 0.1);
  assert.ok(quiet > -75 && quiet < -55, `room tone ${quiet.toFixed(1)} dB`);
});

test("stress: each stressed word lands above its line in pitch and level, even in a sentence's closing fall", { skip: !hasFfmpeg }, () => {
  // 9 lines, the stressed word mid-line or last (falling), at 16 kHz for voiceRead
  const lines = LINES.map((l, i) => ({ scene: l.scene, perform: { stress: [`w${i}x`] } }));
  const parts = [], words = [];
  let at = 0;
  lines.forEach((l, i) => {
    const last = i % 2 === 1;
    const spec = [["a", 130, 128], ["b", 126, 124], ...(last ? [] : [[`w${i}x`, 122, 120]]), ["c", 122, 118], ...(last ? [[`w${i}x`, 112, 98]] : [])];
    const v = voiced(spec, SR);
    const idx = v.words.findIndex((w) => w.w === `w${i}x`);
    const pcm = local.stressed(v.pcm, SR, v.words, [idx]);
    parts.push(pcm);
    for (const w of v.words) words.push({ w: w.w, start: w.start + at, end: w.end + at, scene: l.scene });
    at += pcm.length / SR;
  });
  const x = new Float32Array(parts.reduce((a, p) => a + p.length, 0));
  let k = 0;
  for (const p of parts) { x.set(p, k); k += p.length; }
  const read = readPcm(x, words, lines, null);
  for (const l of read.lines) assert.ok(l.stress.pitch > 0.5 && l.stress.level > 0, `line ${l.scene}: stress ${JSON.stringify(l.stress)}`);
  // an unstressed fixture reads under: the lift is the stress's, not the fixture's
  const flat = voiced([["a", 130, 128], ["b", 126, 124], ["c", 122, 118], ["w", 112, 98]], SR);
  const plain = readPcm(flat.pcm, flat.words.map((w) => ({ ...w, scene: 1 })), [{ scene: 1, perform: { stress: ["w"] } }], null);
  assert.ok(plain.lines[0].stress.pitch < 0, "the falling last word sits under its line before the stress");
  // a question's last half second climbs above its line, however low the read ended
  const asked = local.rising(flat.pcm, SR, flat.words);
  const end = flat.words.at(-1).end;
  const med = (x, a, b) => { const f = pitchTrack(x).f0.slice(Math.floor(a * 100), Math.ceil(b * 100)).filter((v) => v > 0).map((v) => 12 * Math.log2(v / 55)).sort((p, q) => p - q); return f[Math.floor(f.length / 2)]; };
  const tail = (x) => med(x, end - 0.5, end), line = med(flat.pcm, flat.words[0].start, end);
  assert.ok(tail(flat.pcm) < line && tail(asked) > line + 1.5, `question end ${tail(flat.pcm)} -> ${tail(asked)} against its line's ${line}`);
});

test("the local cast: every narrator in Kokoro's voice of their accent and gender, grade A/B only, no two neighbours alike; the brand's own recipe wins", () => {
  // kokoro-js's voices of target grade A or B
  const AB = new Set(["af_heart", "af_bella", "af_alloy", "af_aoede", "af_kore", "af_nicole", "af_nova", "af_sarah", "af_sky", "am_fenrir", "am_michael", "am_puck", "bf_emma", "bf_isabella", "bm_george", "bm_fable"]);
  const names = Object.keys(voice.VOICES);
  const recipes = names.map((n) => voice.localVoiceOf(n));
  const keyOf = (r) => JSON.stringify(r);
  names.forEach((n, i) => {
    const r = recipes[i], a = typeof r === "string" ? r : r.a, used = typeof r === "string" ? [r] : [r.a, r.b];
    assert.ok(used.every((v) => AB.has(v)), `${n}: ${keyOf(r)} uses only A/B voices`);
    if (typeof r !== "string") assert.ok(r.mix > 0 && r.mix <= 0.5, `${n}: the blend leans on its first voice`);
    const note = voice.VOICES[n];
    assert.equal(a[0], /^(British|Australian)/.test(note) ? "b" : "a", `${n} (${note}) reads in their accent`);
    if (/\bwoman\b/.test(note)) assert.equal(a[1], "f", `${n} is a woman`);
    if (/\bman\b/.test(note)) assert.equal(a[1], "m", `${n} is a man`);
    if (i) assert.notEqual(keyOf(r), keyOf(recipes[i - 1]), `${n} and ${names[i - 1]} sound different`);
  });
  assert.equal(new Set(recipes.map(keyOf)).size, names.length, "nineteen narrators, nineteen voices");
  assert.equal(voice.localVoiceOf("pNInz6obpgDQGcFmaJgB"), "am_michael", "an ElevenLabs voice id: the plain voice");
  withConfig({ "channel.brand": { voice: { local: { a: "bf_emma", b: "af_bella", mix: 0.2 } } } }, () => {
    assert.deepEqual(voice.localVoiceOf("adam"), { a: "bf_emma", b: "af_bella", mix: 0.2 }, "the brand's own voice wins");
  });
});
