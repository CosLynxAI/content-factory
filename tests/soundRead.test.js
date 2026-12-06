// The sound read (lib/soundRead.js): measured stems, the master's loudness and the closest
// references. Local ffmpeg only; no network, no Claude.
require("./_env");
const test = require("node:test");
const assert = require("node:assert/strict");
const fs = require("node:fs");
const path = require("node:path");
const sr = require("../lib/soundRead");
const { ffmpeg } = require("../lib/util/media");
const { tmp, hasFfmpeg } = require("./_fixtures");

const lavfi = (file, expr, seconds) => ffmpeg(["-f", "lavfi", "-i", `aevalsrc='${expr}':s=16000:d=${seconds}`, file]);

test("measure: hits, the beat grid, designed levels, a music drop-out, a silence and the voice share, from stems", { skip: !hasFfmpeg, timeout: 120000 }, () => {
  const dir = tmp("sound-read");
  const S = 24;
  // music: a 120 bpm kick (a decaying 60 Hz burst every 0.5 s) over a pad, dropped out 12-13 s; all of it out 18-18.5 s
  const music = path.join(dir, "music.wav");
  lavfi(music, `(0.5*sin(2*PI*60*t)*exp(-30*mod(t,0.5))+0.05*sin(2*PI*220*t))*not(between(t,12,13))*not(between(t,18,18.5))`, S);
  // effects: a loud burst at 3, 9, 15 s, one 30 dB quieter at 21 s
  const sfx = path.join(dir, "sfx.wav");
  lavfi(sfx, `sin(2*PI*1500*t)*exp(-20*(t-3))*gte(t,3)*lt(t,3.3)+sin(2*PI*1500*t)*exp(-20*(t-9))*gte(t,9)*lt(t,9.3)+sin(2*PI*1500*t)*exp(-20*(t-15))*gte(t,15)*lt(t,15.3)+0.03*sin(2*PI*1500*t)*exp(-20*(t-21))*gte(t,21)*lt(t,21.3)`, S);
  // voice: a 300 Hz tone spoken 0-12 s
  const voice = path.join(dir, "voice.wav");
  lavfi(voice, "0.3*sin(2*PI*300*t)*lt(t,12)", S);
  const m = sr.measure({ voice, music, sfx, cuts: [3, 9.02, 20], seconds: S });
  assert.ok(m.hitsPerSec >= 1.5, `the kicks are hits: ${m.hitsPerSec}`);
  assert.ok(m.onBeat !== null && m.onBeat > m.beatChance + 0.3, `on the beat ${m.onBeat} against chance ${m.beatChance}`);
  assert.ok(m.musicEdits.some((t) => Math.abs(t - 12) <= 0.15), `the drop-out is a music edit: ${m.musicEdits}`);
  assert.ok(m.silences.some(([a, b]) => a <= 18.05 && b >= 18.4), `the silence: ${JSON.stringify(m.silences)}`);
  assert.equal(m.designed.n, 4, JSON.stringify(m.designed));
  assert.equal(m.designed.buried, 1, "the burst 30 dB down is buried");
  assert.ok(Math.abs(m.voiceShare - 0.5) <= 0.05, `voice share ${m.voiceShare}`);
  assert.ok(!("coverage" in m), "no share of the film's motion is measured against a sound");
  assert.equal(sr.measure({ voice: null, music: null, sfx: null }), null);
});

test("master: integrated loudness, true peak and LRA of a file", { skip: !hasFfmpeg, timeout: 60000 }, () => {
  const f = path.join(tmp("master"), "a.wav");
  ffmpeg(["-f", "lavfi", "-i", "sine=f=1000:d=6", "-af", "volume=-10dB", f]);
  const m = sr.master(f);
  assert.ok(Math.abs(m.TP - -28.1) <= 0.6, JSON.stringify(m)); // (the sine source is at -18 dBFS)
  assert.ok(Number.isFinite(m.I) && Number.isFinite(m.LRA), JSON.stringify(m));
});

const read = (o = {}) => ({ v: sr.V, seconds: 30, hits: 30, hitsPerSec: 1, gap: [4, 9.5], onBeat: 0.5, beatChance: 0.2, bpm: 120, designed: { n: 6, buried: 1, levels: [{ t: 2, db: -20 }] }, builds: { n: 2, onCut: 1 }, musicEdits: [12], silences: [], voiceShare: 0.8, master: { I: -14, TP: -1.6, LRA: 5 }, ...o });


test("readOf: versioned reads", () => {
  const dir = tmp("spots");
  fs.writeFileSync(path.join(dir, sr.FILE), JSON.stringify(read()));
  assert.equal(sr.readOf(dir).hitsPerSec, 1);
  fs.writeFileSync(path.join(dir, sr.FILE), JSON.stringify(read({ v: 0 })));
  assert.equal(sr.readOf(dir), null, "a read of another version is measured again");
});
