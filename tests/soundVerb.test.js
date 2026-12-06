// The sound verb (lib/sound.js) on a short made film: a 4 s picture, a tone "voice" on its words, a made track cut by a bed
// plan with a drop-out, and one cue. No network.
require("./_env");
const test = require("node:test");
const assert = require("node:assert/strict");
const fs = require("node:fs");
const path = require("node:path");
const { spawnSync } = require("node:child_process");
const { tmp, hasFfmpeg } = require("./_fixtures");
const { withConfig } = require("./_env");

const ff = (...args) => { const r = spawnSync("ffmpeg", ["-y", "-v", "error", ...args], { encoding: "utf8" }); assert.equal(r.status, 0, r.stderr); };
const WORDS = [[0.2, 0.6], [0.7, 1.1], [2.7, 3.1], [3.3, 3.7]];

/** A job folder (its film `picture`, a lavfi source) with its workspace (agent-pdoom) holding what the sound verb reads. */
function job(picture = "color=c=gray:s=108x192:r=30:d=4") {
  const dir = tmp("sound-verb"), ws = path.join(dir, "agent-pdoom");
  for (const d of ["out", "timeline", "sound"]) fs.mkdirSync(path.join(ws, d), { recursive: true });
  ff("-f", "lavfi", "-i", picture, "-c:v", "libx264", "-pix_fmt", "yuv420p", path.join(ws, "out", "film-silent.mp4"));
  const on = WORDS.map(([a, b]) => `between(t\\,${a}\\,${b})`).join("+");
  // (two 2 ms spikes near full scale inside words: the limiter, not the gain, must hold the true peak)
  ff("-f", "lavfi", "-i", `aevalsrc=0.3*(sin(2*PI*220*t)+0.5*sin(2*PI*660*t)+0.3*sin(2*PI*1320*t))*(${on})+0.95*(between(t\\,0.4\\,0.402)+between(t\\,2.9\\,2.902)):s=48000:d=4`, path.join(ws, "timeline", "guide.wav"));
  const timeline = { fps: 30, seconds: 4, beats: [{ id: "B1", start: 0, end: 4, frames: 120 }], lines: [{ text: "a b c d", start: 0.2, end: 3.7, beat: "B1" }], words: WORDS.map(([start, end], i) => ({ w: `w${i}`, start, end, line: "a" })) };
  fs.writeFileSync(path.join(ws, "timeline", "timeline.json"), JSON.stringify(timeline));
  // the picked track, as music pick file:<path> leaves it
  const track = path.join(dir, "tone.wav");
  ff("-f", "lavfi", "-i", "aevalsrc=0.2*sin(2*PI*110*t)+0.1*sin(2*PI*440*t)+0.05*sin(2*PI*990*t):s=48000:d=6", track);
  require("../lib/music").ownTrack(track, dir);
  fs.writeFileSync(path.join(dir, "music.json"), JSON.stringify({ id: "file:tone.wav", start: 0 }));
  // the bed out from 1.2 to 2.6 s; one push at 2.2 s in that gap
  fs.writeFileSync(path.join(ws, "sound", "bed.json"), JSON.stringify({ parts: [{ from: 0, to: 1.2, at: 0, under: 12 }, { from: 2.6, to: 4, at: 2.6, under: 12, out: 0.5 }] }));
  fs.writeFileSync(path.join(ws, "out", "cues.json"), JSON.stringify([{ t: 2.2, kind: "thump", beat: "B1", label: "a push", weight: 0.8 }]));
  return ws;
}

test("sound: the film's samples, -14 LUFS, under -1.5 dBTP, a silent drop-out, the cue on its frame, a full-level end, the AI mark", { skip: !hasFfmpeg, timeout: 240000 }, async () => {
  const ws = job();
  const sound = require("../lib/sound");
  const r = await sound.make(ws);
  assert.ok(r.ok, r.report.join("\n"));
  assert.equal(r.samples, 4 * 48000);
  assert.equal(r.NS, r.samples);
  assert.ok(Math.abs(r.I + 14) <= 0.3 && Math.abs(r.reel.I + 14) <= 0.3, `${r.I} / ${r.reel.I} LUFS`);
  assert.ok(r.TP <= -1.5 && r.reel.TP <= -1.5 && r.reel.TP > -3.5, `${r.TP} / ${r.reel.TP} dBTP: limited, not turned down`);
  assert.ok(Math.abs(r.reel.audio - r.reel.video) <= 1 / 30, `audio ${r.reel.audio} s, video ${r.reel.video} s`);
  const reel = path.join(ws, "out", "reel.mp4");
  const x = require("../lib/util/media").decodePcm(reel, { sr: 48000 });
  const rms = (a, b) => { let s = 0; for (let i = Math.round(a * 48000); i < Math.round(b * 48000); i++) s += x[i] * x[i]; return 10 * Math.log10(s / ((b - a) * 48000) + 1e-12); };
  assert.ok(rms(1.3, 2.1) < -60, `the drop-out is ${rms(1.3, 2.1).toFixed(1)} dBFS`);
  const onset = x.findIndex((v, i) => i > 2.0 * 48000 && Math.abs(v) > 0.01) / 48000;
  assert.ok(Math.abs(onset - 2.2) <= 1 / 30, `the push sounds at ${onset.toFixed(3)} s`);
  assert.ok(rms(3.85, 3.95) > rms(2.65, 2.7) - 6, `the end ${rms(3.85, 3.95).toFixed(1)} dBFS against the bed ${rms(2.65, 2.7).toFixed(1)}: never faded out`);
  const comment = spawnSync("ffprobe", ["-v", "error", "-show_entries", "format_tags=comment", "-of", "default=nw=1:nk=1", reel], { encoding: "utf8" }).stdout;
  assert.ok(comment.includes(require("../lib/mix").AI_MARK), comment);
  assert.ok(fs.existsSync(path.join(ws, "sound", "check.txt")) && !fs.existsSync(path.join(ws, "sound", "stems")));
  const check = fs.readFileSync(path.join(ws, "sound", "check.txt"), "utf8");
  assert.match(check, /effects: 1 moments, 2\.5 per 10 s \(gold 4\.3-13\.9\)\nbeat joins with a hit: 0\/0\nclicks: 0 of 1\nthe house's sounds played for thump/);
  assert.ok(fs.existsSync(path.join(ws, "sound", "strip.jpg")), check);
  assert.match(check, /^end after the last word \(3\.700 s\): 0\.300 s, the bed -?\d+\.\d dB against its body/m);
  assert.match(check, /^B1 0\.000-4\.000 \| part 1 12 dB under, part 2 12 dB under \| w0 w1 w2 w3 \| 2\.200 @thump$/m, "the sheet's row");
  // (the finished film every later step reads, the judge's byte check and the finish: the job's reel.mp4, the same bytes)
  assert.ok(fs.readFileSync(path.join(path.dirname(ws), "reel.mp4")).equals(fs.readFileSync(reel)), "the job's reel.mp4 is the mix");
  // (a beat rendered again after the join: mixing the old film is refused)
  fs.mkdirSync(path.join(ws, "out", "film"), { recursive: true });
  fs.writeFileSync(path.join(ws, "out", "film", "b1.mp4"), "x");
  const later = new Date(fs.statSync(path.join(ws, "out", "film-silent.mp4")).mtimeMs + 5000);
  fs.utimesSync(path.join(ws, "out", "film", "b1.mp4"), later, later);
  await assert.rejects(sound.make(ws), (e) => e.refused && /out\/film\/b1\.mp4 rendered after out\/film-silent\.mp4/.test(e.message));
});

test("sound: a bed plan or cue it cannot play is refused, named", () => {
  const { bedOf, cuesOf } = require("../lib/sound");
  const dir = tmp("sound-refuse"), f = path.join(dir, "x.json");
  const refused = (fn, re) => assert.throws(fn, (e) => e.refused && re.test(e.message));
  fs.writeFileSync(f, JSON.stringify({ parts: [{ from: 2, to: 1, at: 0 }] }));
  refused(() => bedOf(f, 4), /part 1: needs from < to/);
  fs.writeFileSync(f, JSON.stringify({ parts: [{ from: 1, to: 9, at: 0, out: 2 }] }));
  assert.equal(bedOf(f, 4)[0].to, 4, "a part past the film ends with it");
  assert.equal(bedOf(f, 4)[0].out, 0.03, "the last part ends at full level");
  fs.writeFileSync(f, JSON.stringify([{ kind: "tick" }]));
  refused(() => cuesOf(f, 4), /cue 1 needs a t/);
  assert.deepEqual(bedOf(path.join(dir, "none.json"), 4), [], "no bed plan: no bed");
});

test("sound: the film casts its own sounds and its quiet spans in the bed plan; the house's start per film; sound list", () => {
  const { planOf, pickerOf, quietOf, listText } = require("../lib/sound");
  const dir = tmp("sound-cast"), f = path.join(dir, "bed.json");
  const refused = (fn, re) => assert.throws(fn, (e) => e.refused && re.test(e.message));
  const write = (j) => fs.writeFileSync(f, JSON.stringify({ parts: [], ...j }));
  write({ sfx: { impact: ["impact-design", "@wood"] }, quiet: [[1, 2]] });
  const p = planOf(f, 4);
  assert.deepEqual(p.sfx.impact, ["impact-design", "@wood"]);
  // (the film's cast in turn, its first first, never one sound twice running)
  const has = (n) => ["impact-design", "@wood", "@thump"].includes(n);
  const pk = pickerOf(p.sfx, "a b c", has, {});
  assert.deepEqual([pk.pick("impact"), pk.pick("impact"), pk.pick("impact")], ["impact-design", "@wood", "impact-design"]);
  assert.equal(pk.pick("thump"), "@thump");
  assert.deepEqual([...pk.house], ["thump"], "a kind the film did not cast plays the house's, said");
  // (a house list of several starts where each film's words put it)
  const cat = { a: { kind: "pop" }, b: { kind: "pop" }, c: { kind: "pop" } }, firsts = new Set(["one", "two", "three", "four", "five"].map((w) => pickerOf({}, w, () => true, cat).pick("pop")));
  assert.ok(firsts.size > 1, "every film opens on the same house sound");
  assert.deepEqual(quietOf([{ t: 0.5 }, { t: 1.2 }, { t: 2 }], p.quiet).dropped, [{ t: 1.2 }]);
  write({ sfx: { impact: ["no-such-sound"] } });
  refused(() => planOf(f, 4), /sfx\.impact: no sound "no-such-sound" here; impact's are .*@thump, @marker, @wood, @slap/);
  write({ quiet: [[3, 5]] });
  refused(() => planOf(f, 4), /quiet 1: needs \[from, to\]/);
  write({ quiet: [[2, 2]] });
  refused(() => planOf(f, 4), /quiet 1/);
  const list = listText().split("\n").filter((l) => l.startsWith("  "));
  assert.equal(list.length, Object.keys(require("../lib/sfx").CATALOG).length + 4);
});

test("sound: a part that comes back within a bar is held against the beat the bed was keeping, said; the end after the last word; the sheet a beat a row", () => {
  const { onTheBeat, endLine, sheet } = require("../lib/sound");
  const grid = () => ({ bpm: 120, phase: 0 }); // (a beat every 0.5 s, a downbeat every 2 s)
  const bed = [{ from: 0, to: 4, at: 10, under: 12 }, { from: 4, to: 8, at: 30.1, under: 9 }, { from: 11, to: 12, at: 51.25, under: 7 }, { from: 12, to: 14, at: 60, under: 7 }];
  const said = onTheBeat(bed, { file: "x" }, grid);
  assert.deepEqual(bed.map((x) => x.at), [10, 30.1, 51.25, 60], "said, never moved");
  assert.deepEqual(said, [
    "part 2 comes in 100 ms off the beat the bed was keeping; from track second 30.000 it keeps it",
    "part 4 comes in 250 ms off the beat the bed was keeping; from track second 60.250 it keeps it",
  ], "part 3, after a drop-out longer than a bar, may start a new pulse");
  assert.deepEqual(onTheBeat([bed[0], { from: 4, to: 8, at: 15, under: 9 }], { file: "x" }, grid), ["part 2's downbeats land on beat 3 of the bar the bed was keeping"]);
  assert.deepEqual(onTheBeat(bed, { file: "x", loose: true }, grid), ["the track's beat is loose: its parts play where written"]);
  const words = [{ w: "never", start: 1, end: 1.4, key: true }, { w: "again.", start: 1.5, end: 2 }, { w: "done", start: 4.2, end: 12.5 }];
  const end = endLine({ words, DUR: 14, bed, track: { ending: 90 }, level: (a) => (a > 12 ? -20 : -18) });
  assert.match(end, /^end after the last word \(12\.500 s\): 1\.500 s, the bed -2\.0 dB against its body; the track lets go at its second 90\.000: the part from 12\.000 s played from track second 89\.500 ends it on the last word \(gold: 6 of 10/);
  assert.match(endLine({ words, DUR: 14, bed, track: { ending: 90, duration: 90.5 }, level: () => -18 }), /; the track ends too soon after its own ending \(90\.000 of 90\.500 s\) to ring out over 1\.500 s \(gold/);
  const rows = sheet({ beats: [{ id: "a", start: 0, end: 4 }, { id: "b", start: 4, end: 14 }] }, words, bed, [{ kind: "impact", at: 1.2, name: "impact-design" }, { at: 1.2, name: "@thump" }]);
  assert.deepEqual(rows.slice(1), ["a 0.000-4.000 | part 1 12 dB under | NEVER again. | 1.200 impact-design on \"NEVER\"", "b 4.000-14.000 | part 2 9 dB under, part 3 7 dB under, part 4 7 dB under | done | no sound"]);
});

test("sound: the channel's sonic logo is a sound the film places, named sonic; refused where the channel has none; check.txt says where it played", { skip: !hasFfmpeg, timeout: 240000 }, async () => {
  const sound = require("../lib/sound"), config = require("../config");
  const ws = job(), f = path.join(ws, "sound", "bed.json");
  const cast = { parts: [{ from: 0, to: 4, at: 0, under: 12 }], sfx: { logo: ["sonic"] } };
  fs.writeFileSync(f, JSON.stringify(cast));
  assert.throws(() => sound.planOf(f, 4), (e) => e.refused && /sfx\.logo: no sound "sonic" here/.test(e.message), "no sonic logo in the brand kit: the name is refused");
  const brandDir = path.join(path.dirname(ws), "brand");
  fs.mkdirSync(brandDir, { recursive: true });
  ff("-f", "lavfi", "-i", "aevalsrc=0.5*sin(2*PI*880*t)*exp(-4*t):s=48000:d=0.6", path.join(brandDir, "sonic.wav"));
  const was = process.env.FACTORY_BRAND_DIR;
  process.env.FACTORY_BRAND_DIR = brandDir;
  config.channel.brand.sonic = "brand/sonic.wav";
  try {
    assert.deepEqual(sound.planOf(f, 4).sfx.logo, ["sonic"]);
    assert.match(sound.listText(), /^logo:\n {2}sonic \| the channel's sonic logo \| - \| - \| 0\.60 s/m);
    fs.writeFileSync(path.join(ws, "out", "cues.json"), JSON.stringify([{ t: 3.8, kind: "impact", beat: "B1", label: "the card lands", weight: 0.9 }, { t: 3.85, kind: "logo", beat: "B1", label: "the lockup", sound: "sonic" }]));
    const r = await sound.make(ws);
    assert.ok(r.ok, r.report.join("\n"));
    assert.deepEqual(r.uses.map((u) => u.name), ["sonic"], "a cue naming its sound carries its moment over a builder's impact beside it");
    assert.match(fs.readFileSync(path.join(ws, "sound", "check.txt"), "utf8"), /^the channel's sonic logo at 3\.850 s$/m);
    fs.writeFileSync(path.join(ws, "out", "cues.json"), "[]");
    assert.ok((await sound.make(ws)).report.includes("the channel's sonic logo: no cue placed it (a cue's \"sound\": \"sonic\" lays it where it has a job)"));
  } finally {
    delete config.channel.brand.sonic;
    if (was === undefined) delete process.env.FACTORY_BRAND_DIR; else process.env.FACTORY_BRAND_DIR = was;
  }
});

test("sound: the sheet says a bed part coming in or stopping inside a stressed word; the menu prints each 4 bars' quietest bar", () => {
  const { sheet } = require("../lib/sound");
  const words = [{ w: "not", start: 1, end: 1.3, key: true }, { w: "setup.", start: 1.4, end: 2 }, { w: "only", start: 2.5, end: 2.9, key: true }];
  const rows = sheet({ beats: [{ id: "a", start: 0, end: 4 }] }, words, [{ from: 0, to: 2.6, at: 0, under: 12 }, { from: 1.1, to: 4, at: 20, under: 9 }], []);
  assert.equal(rows[1], "a 0.000-4.000 | part 1 12 dB under (out on \"ONLY\"), part 2 9 dB under (in on \"NOT\") | NOT setup. ONLY | no sound");
  const music = require("../lib/music");
  const menu = music.trackMenu({ tracks: [{ id: "x", title: "X", bpm: 100, duration: 90, curve: "99959999", sections: [], tags: [] }], recent: [], mode: "none", trends: [], k: music.taste({}) });
  assert.match(menu, /its quietest bar per 4 bars/);
  assert.match(menu, /^x \| .* \| -; 59 \| $/m, "the valley in the first 4 bars shows; the max hid it");
});
