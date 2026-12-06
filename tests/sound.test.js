// The sound of a reel: the music library and its analysis, the effects, the mix and its captions, the film
// brief's music, sound and captions contract, the film engine's data, workspace and brief, and the narrator a
// storyboard casts. No network, no Claude.
require("./_env"); // isolated even when run on its own
const test = require("node:test");
const assert = require("node:assert/strict");
const fs = require("node:fs");
const path = require("node:path");
const { spawnSync } = require("node:child_process");

const music = require("../lib/music");
const { normalizeEvents, KINDS, plan, designRead, designNotes, seedOf, editsOf, CATALOG } = require("../lib/sfx");
const mix = require("../lib/mix");
const config = require("../config");

const { ROOT, tmp, hasFfmpeg: ffmpegHere, hasFfprobe } = require("./_fixtures");
const hasFfmpeg = ffmpegHere && hasFfprobe;

/** A 16-bit mono WAV: a click on every beat at `bpm`, quiet until `dropAt`, loud after. */
function clickTrack(file, { bpm = 120, seconds = 40, dropAt = 20, sr = 22050 } = {}) {
  const n = seconds * sr;
  const buf = Buffer.alloc(44 + n * 2);
  buf.write("RIFF", 0); buf.writeUInt32LE(36 + n * 2, 4); buf.write("WAVE", 8);
  buf.write("fmt ", 12); buf.writeUInt32LE(16, 16); buf.writeUInt16LE(1, 20); buf.writeUInt16LE(1, 22);
  buf.writeUInt32LE(sr, 24); buf.writeUInt32LE(sr * 2, 28); buf.writeUInt16LE(2, 32); buf.writeUInt16LE(16, 34);
  buf.write("data", 36); buf.writeUInt32LE(n * 2, 40);
  const beat = (60 / bpm) * sr;
  for (let i = 0; i < n; i++) {
    const t = i / sr;
    const k = i % Math.round(beat);
    const amp = t < dropAt ? 0.08 : 0.7;
    const click = k < sr * 0.03 ? Math.sin((2 * Math.PI * 90 * k) / sr) * Math.exp(-k / (sr * 0.008)) * amp : 0;
    const bed = Math.sin(2 * Math.PI * 220 * t) * (t < dropAt ? 0.01 : 0.12);
    buf.writeInt16LE(Math.round((click + bed) * 30000), 44 + i * 2);
  }
  fs.writeFileSync(file, buf);
}

test("music: file names become id, mood, title and artist", () => {
  const dir = tmp();
  fs.mkdirSync(path.join(dir, "inspirational"));
  fs.writeFileSync(path.join(dir, "inspirational", "Summer - Antonio Vivaldi.mp3"), "x");
  fs.writeFileSync(path.join(dir, "inspirational", "notes.txt"), "x");
  const [t, ...rest] = music.scanFiles(dir);
  assert.equal(rest.length, 0, "only audio files count");
  assert.deepEqual({ id: t.id, mood: t.mood, title: t.title, artist: t.artist }, { id: "summer-antonio-vivaldi", mood: "inspirational", title: "Summer", artist: "Antonio Vivaldi" });
});

test("music: a click track's tempo, drop and window are found, and the drop lands on the climax", { skip: !hasFfmpeg }, () => {
  const dir = tmp();
  fs.mkdirSync(path.join(dir, "educational"));
  clickTrack(path.join(dir, "educational", "Clicks - Test.wav"));
  const file = path.join(dir, "catalog.json");
  const [t] = music.catalog({ dir, file, refresh: true });
  assert.ok(Math.abs(t.bpm - 120) < 1.5, `bpm ${t.bpm}`);
  assert.ok(t.drops.some((d) => Math.abs(d.t - 20) <= 1), `drops ${JSON.stringify(t.drops)}`);
  assert.equal(t.vocals, true, "unknown tracks are assumed to have vocals (ducked deeper)");
  const saved = JSON.parse(fs.readFileSync(file, "utf8"));
  assert.ok(saved.tracks[t.id] && !saved.tracks[t.id].file, "catalog saved without machine paths");

  const plan = music.planWindow(t, { seconds: 15, climaxAt: 9 });
  assert.ok(plan.dropAt !== null && Math.abs(plan.dropAt - 9) <= 1.1, `drop at ${plan.dropAt}`);
  assert.ok(plan.bars.includes(plan.dropAt), "the drop sits on a bar line");
  assert.ok(plan.start >= 0 && plan.start + 15 <= t.duration);
  assert.ok(Math.abs(plan.beats[1] - plan.beats[0] - 0.5) < 0.02, "beats every 0.5 s at 120 bpm");
  assert.equal(plan.energy.length, 15);
  // (a hit off the film's bar grid: the music comes in mid-bar so the drop is on the hit, not a bar after it in its breakdown)
  const late = music.planWindow(t, { seconds: 15, climaxAt: 10.9 });
  assert.equal(late.dropAt, 10.9, "the drop on the payoff's hit");
  assert.ok(late.bars.includes(late.dropAt), `on one of the track's own downbeats: ${late.bars}`);
  assert.equal(late.hit, 10.9);
  assert.ok(Math.abs(late.bars[1] - late.bars[0] - 2) < 0.05 && late.bars[0] < 2, `the bars every 2 s at 120 bpm from the first downbeat in the film: ${late.bars}`);

  // Hand edits survive re-analysis.
  saved.tracks[t.id].vocals = false;
  saved.tracks[t.id].version = 0;
  fs.writeFileSync(file, JSON.stringify(saved));
  const [again] = music.catalog({ dir, file, refresh: true });
  assert.equal(again.vocals, false);
});

test("music: an Instagram track is measured into its beat map and planned from it alone", { skip: !hasFfmpeg, timeout: 120000 }, async () => {
  const dir = tmp();
  fs.mkdirSync(path.join(dir, "educational"));
  clickTrack(path.join(dir, "educational", "Clicks - Test.wav"), { bpm: 120, seconds: 60 });
  const [t] = music.scanFiles(dir);
  const ig = music.measure(t, dir);
  assert.equal(ig.instagram, true);
  assert.equal(ig.rel, "educational/Clicks - Test.wav", "its library path: the recording its recipe makes");
  assert.ok(ig.beatMap.beats.length >= 110 && ig.beatMap.bars.length >= 27, `a beat every 0.5 s over 60 s: ${ig.beatMap.beats.length} beats, ${ig.beatMap.bars.length} bars`);
  const file = path.join(dir, "educational", "Clicks - Test.wav");
  const fromFile = music.planWindow({ ...ig, beatMap: undefined, file }, { seconds: 15, climaxAt: 9 });
  // (a file of the same name is never read: the plan comes from the map)
  const fromMap = music.planWindow({ ...ig, file: path.join(dir, "missing.wav") }, { seconds: 15, climaxAt: 9 });
  assert.ok(Math.abs(fromMap.start - fromFile.start) < 0.01, `${fromMap.start} ${fromFile.start}`);
  assert.ok(Math.abs(fromMap.bpm - fromFile.bpm) < 0.5 && fromMap.beats.filter((b) => b < 14.5).every((b) => fromFile.beats.some((f) => Math.abs(b - f) < 0.03)), `the same grid as the recording gives: ${fromMap.beats} | ${fromFile.beats}`);

});

test("music: a trending track is mixed in through its recording in a film that is no ad, never picked for an ad (licence-clean: the CC0 library) nor for a business account; one whose recording cannot be had gives way", async () => {
  const { pickMusic } = require("../lib/boardSound");
  const store = require("../lib/store");
  const { musicRecord } = require("../lib/agentFinish");
  const { withConfig } = require("./_env");
  const base = { duration: 120, bpm: 120, drops: [], refDb: -9, energy: Array(120).fill(-10), vocals: false, mood: "educational", version: 3 };
  const beats = Array.from({ length: 240 }, (_, i) => i * 0.5);
  const hit = { ...base, id: "hit-them", rel: "educational/Hit - Them.mp3", title: "Hit", artist: "Them", instagram: true, beatMap: { beats, bars: beats.filter((_, i) => i % 4 === 0) }, file: path.join(store.LIB, "music", "educational", "Hit - Them.mp3") };
  const calm = { ...base, id: "calm-holiznacc0", rel: "educational/Calm - HoliznaCC0.mp3", title: "Calm", artist: "HoliznaCC0", file: path.join(store.LIB, "music", "educational", "Calm - HoliznaCC0.mp3") };
  const dir = tmp();
  const asked = [];
  const real = { catalog: music.catalog, ensure: store.ensure };
  let recording = "got/Hit - Them.mp3";
  music.catalog = () => [calm, hit];
  store.ensure = async (key) => { asked.push(key); return key === `music/${hit.rel}` ? recording : `got/${key}`; };
  const pick = () => pickMusic({ named: "hit-them", seconds: 20, narrated: true, dir });
  try {
    // no ad (the default): the recording, made by its recipe, played as a file track on the beat map's grid
    const on = await pick();
    assert.deepEqual([on.track.id, on.track.file, on.track.instagram, on.track.bed, on.plan.bpm], ["hit-them", "got/Hit - Them.mp3", undefined, undefined, 120]);
    assert.equal(musicRecord(on).instagram, undefined, "music.json asks nothing of the posting session or the pack");
    assert.deepEqual(asked, [`music/${hit.rel}`]);
    // its recording cannot be had: the next pick plays, and no other trending track's recording is tried (the same
    // trouble, most often no yt-dlp, would take every try and leave the reel no bed)
    recording = null;
    const other = { ...hit, id: "edit-them", rel: "educational/Edit - Them.mp3", title: "Edit", tags: ["edit"], file: path.join(store.LIB, "music", "educational", "Edit - Them.mp3") };
    music.catalog = () => [calm, hit, other];
    asked.length = 0;
    const random = Math.random;
    Math.random = () => 0;
    try { assert.equal((await pick()).track.id, "calm-holiznacc0"); } finally { Math.random = random; }
    assert.deepEqual(asked, [`music/${hit.rel}`, `music/${calm.rel}`]);
    music.catalog = () => [calm, hit];
    recording = "got/Hit - Them.mp3";
    // an ad (New reel's "This reel is an ad", job new --ad), and a business account: no trending track at all; a CC0 file track plays as itself
    asked.length = 0;
    const ad = async (fn) => { process.env.FACTORY_CAMPAIGN = JSON.stringify({ ad: true }); try { await fn(); } finally { delete process.env.FACTORY_CAMPAIGN; } };
    for (const run of [ad, (fn) => withConfig({ "switches.igAccount": "business" }, fn)]) {
      await run(async () => {
        assert.equal(music.trendingMode(), "none");
        const got = await pick();
        assert.deepEqual([got.track.id, got.track.file, musicRecord(got).instagram], ["calm-holiznacc0", calm.file, undefined]);
        assert.doesNotMatch(music.trackMenu({ tracks: [calm, hit] }), /hit-them/, "the treatment is not offered it");
      });
    }
    assert.ok(!asked.includes(`music/${hit.rel}`), "nor its recording made");
    assert.match(music.trackMenu({ tracks: [calm, hit] }), /hit-them/);
  } finally {
    music.catalog = real.catalog;
    store.ensure = real.ensure;
  }
});

test("music: the sound plan's lead, instrumental and freshness decide", () => {
  const base = { duration: 200, drops: [], refDb: -12, bpm: 100 };
  const tracks = [
    { ...base, id: "a-vocal-hype", vocals: true, tags: ["hype", "edit"] },
    { ...base, id: "b-inst-calm", vocals: false, tags: ["calm"] },
    { ...base, id: "c-inst-driving", vocals: false, tags: ["driving"] },
    { ...base, id: "d-short", vocals: false, duration: 20 },
  ];
  const pick = (o) => music.chooseTrack({ tracks, seconds: 30, climaxAt: 18, random: () => 0, ...o })?.id;
  // a voice that leads: an instrumental under it, one that drives a little ahead of a calm one
  assert.equal(pick({ narrated: true, lead: "voice" }), "c-inst-driving");
  assert.equal(pick({ narrated: true, lead: "voice", recent: ["c-inst-driving"] }), "b-inst-calm");
  // the music leads: the track that drives, its vocals no bar
  assert.equal(pick({ narrated: true, lead: "music", recent: ["c-inst-driving"] }), "a-vocal-hype");
  assert.equal(pick({ narrated: false }), "a-vocal-hype", "no voice: the music leads, a track that drives");
  assert.equal(pick({ narrated: true, lead: "voice", recent: ["a-vocal-hype", "b-inst-calm", "c-inst-driving"] }), "c-inst-driving", "every track used lately: the best again");
});

test("music: a track with vocals is never the bed under a narrator nor the chosen file track; a voiceless film may have one", () => {
  const base = { duration: 200, drops: [], refDb: -12, bpm: 100, file: "x.mp3" };
  const sung = { ...base, id: "sung", vocals: true, tags: ["hype", "edit"] };
  const plain = { ...base, id: "plain", vocals: false, tags: [] };
  const pick = (o) => music.chooseTrack({ tracks: [sung, plain], seconds: 30, climaxAt: 18, random: () => 0, ...o })?.id;
  assert.equal(pick({ narrated: true, lead: "voice", recent: ["plain"] }), "plain", "used lately, still the only instrumental");
  assert.equal(music.chooseTrack({ tracks: [sung], seconds: 30, climaxAt: 18, narrated: true, random: () => 0 }), null, "only a sung one: no bed");
  assert.equal(pick({ narrated: true, lead: "voice", recent: ["plain"], named: "sung" }), "sung", "the board's own pick stands");
  assert.equal(pick({ narrated: false }), "sung");
});

test("music: the track the board picks plays when it can; else the best fit", () => {
  const base = { duration: 200, drops: [], refDb: -12, bpm: 100, mood: "educational", vocals: false };
  const tracks = [
    { ...base, id: "a-piano" },
    { ...base, id: "b-edit", tags: ["edit", "steady"] },
    { ...base, id: "c-trending-emo", mood: "emotional", tags: ["trending"] },
    { ...base, id: "d-short", duration: 20 },
    { ...base, id: "e-out", exclude: true },
    { ...base, id: "f-title-artist", title: "F", artist: "Title Artist" },
  ];
  const pick = (named, o) => music.chooseTrack({ tracks, seconds: 30, climaxAt: 18, narrated: true, random: () => 0, named, ...o })?.id;
  assert.equal(pick(""), "b-edit", "edit audio beats piano, under a voice too");
  assert.equal(pick("c-trending-emo"), "c-trending-emo", "named: another mood is fine");
  assert.equal(pick("F - Title Artist"), "f-title-artist", "a name as Title - Artist finds its id");
  assert.equal(pick("d-short"), "b-edit", "too short for the film");
  assert.equal(pick("e-out"), "b-edit", "excluded");
  assert.equal(pick("c-trending-emo", { recent: ["c-trending-emo"] }), "b-edit", "used lately");
  assert.equal(pick("no-such-track"), "b-edit", "not in the library");
});

test("music: the track menu lists what a treatment may name, a line a track, by its form", () => {
  const tracks = [
    { id: "b-glue", title: "Glue", artist: "Bicep", mood: "educational", bpm: 129.96, vocals: false, tags: ["edit", "garage", "steady"] },
    { id: "a-nightcall", title: "Nightcall", artist: "Kavinsky", mood: "storytelling", bpm: 91, vocals: true, tags: ["synthwave"] },
    { id: "c-out", title: "Out", artist: "", mood: "educational", bpm: 90, exclude: true },
    { id: "d-recent", title: "Recent", artist: "", mood: "educational", bpm: 90 },
  ];
  const lines = music.trackMenu({ tracks, recent: ["d-recent"], trends: [], k: music.taste({}) }).split("\n");
  assert.deepEqual(lines.slice(1), [
    "a-nightcall | Nightcall - Kavinsky | 91 bpm | vocals | - | - | synthwave",
    "b-glue | Glue - Bicep | 130 bpm | instrumental | - | - | edit garage steady",
  ]);
  assert.equal(music.trackMenu({ tracks: [], trends: [], k: music.taste({}) }), "", "an empty library offers nothing");
});

test("music: a drop in a track's first 6 s is its intro coming in from silence: never planned on, never what makes a track fit", () => {
  // (no file: the window keeps the catalog's grid)
  const track = { id: "intro", duration: 60, bpm: 120, refDb: -12, energy: Array(60).fill(-10), drops: [{ t: 3, rise: 30 }] };
  assert.equal(music.planWindow(track, { seconds: 30, climaxAt: 18.6 }).dropAt, null, "no drop in the film");
  const later = { ...track, drops: [{ t: 3, rise: 30 }, { t: 14, rise: 6 }] };
  assert.equal(music.planWindow(later, { seconds: 30, climaxAt: 18.6 }).dropAt, 14, "the real one, on its bar");
  const base = { duration: 200, refDb: -12, bpm: 100, mood: "educational", vocals: false };
  const tracks = [{ ...base, id: "a-intro-only", drops: [{ t: 2, rise: 40 }] }, { ...base, id: "b-real-drop", drops: [{ t: 40, rise: 5 }] }];
  // (a climax 1 s in, so the intro's drop could land on it: listed first, it would win a tie)
  assert.equal(music.chooseTrack({ tracks, seconds: 30, climaxAt: 1, narrated: true, random: () => 0 }).id, "b-real-drop");
});

const SFX_CATALOG = Object.entries(JSON.parse(fs.readFileSync(path.join(ROOT, "library/sfx/catalog.json"), "utf8")));

test("sfx: every cue plays (none thinned: only a cue within 60 ms of a heavier one goes); nothing when the agent gave no cues", () => {
  const ev = normalizeEvents({ sfx: [{ t: 1, kind: "whoosh" }, { t: 1.1, kind: "impact" }, { t: 2, kind: "laser" }, { t: 99, kind: "pop" }, { t: 3, kind: "riser", weight: 7 }, { t: 4, kind: "glitch" }, { t: 5, kind: "meme", sample: "ba-dum-tss" }, { t: 6, kind: "meme", weight: 0.2 }, { t: 7, kind: "pop", sample: "ba-dum-tss" }] }, 10);
  assert.deepEqual(ev.map((e) => e.kind), ["whoosh", "impact", "riser", "glitch", "meme", "meme", "pop"], "every cue plays but a kind we lack and one past the end (a second meme is the director's call)");
  assert.equal(ev[2].weight, 1, "weights are clamped");
  assert.deepEqual(ev.map((e) => e.sample), [undefined, undefined, undefined, undefined, "ba-dum-tss", undefined, undefined], "an event names a file of its own kind only");
  assert.deepEqual(normalizeEvents({ sfx: [{ t: 1, kind: "whoosh", weight: 0.2 }, { t: 1.05, kind: "impact", weight: 0.9 }, { t: 2, kind: "pop" }] }, 10).map((e) => e.kind), ["impact", "pop"], "two cues within 60 ms: the heavier stays");
  assert.ok(ev.every((e) => SFX_CATALOG.some(([f, s]) => f === e.sound && s.kind === e.kind)), "each is given a file of its kind to play");
  const busy = normalizeEvents({ sfx: Array.from({ length: 40 }, (_, i) => ({ t: i * 0.25, kind: ["whoosh", "boom", "pop", "meme"][i % 4], weight: (i % 7) / 7 })) }, 20);
  assert.ok(busy.length > 8, `${busy.length} of 40 cues in 20 s: no one-in-2.5-s cap`);
  assert.deepEqual(normalizeEvents({ cuts: [0, 2.5, 5] }, 10, { dropAt: 6 }), [], "no cues, no sound: no accent on the music's drop");
  for (const k of ["whoosh", "swipe", "riser", "reverse", "impact", "boom", "glitch", "pop", "tick", "shutter", "type", "ding", "sparkle", "cash", "scratch", "tapestop", "buzz", "heartbeat", "stamp", "paper", "meme"]) assert.ok(KINDS.includes(k), `a ${k} in the library`);
});

test("sfx: no sound again at the same pitch within 4 s, a tonal file never twice running, and the design read says so", () => {
  // 40 pops a second apart in 40 s: each pop file in turn, none again within 4 s at the same pitch
  const pops = normalizeEvents({ sfx: Array.from({ length: 40 }, (_, i) => ({ t: i + 0.5, kind: "pop" })) }, 40);
  const last = {};
  for (const e of pops) { assert.ok(!(e.t - (last[e.sound] ?? -9) < 4), `${e.sound} again at ${e.t}`); last[e.sound] = e.t; }
  // a climbing run of one named sound plays whole: each step another pitch
  const ladder = normalizeEvents({ sfx: [0, 1, 2, 3].map((i) => ({ t: 8 + i * 0.7, kind: "whoosh", sample: "whoosh-fast", pitch: i * 2, weight: 1 })) }, 40);
  assert.deepEqual(ladder.map((e) => [e.sound, e.pitch]), [["whoosh-fast.mp3", undefined], ["whoosh-fast.mp3", 2], ["whoosh-fast.mp3", 4], ["whoosh-fast.mp3", 6]]);
  assert.equal(normalizeEvents({ sfx: [{ t: 8, kind: "whoosh", sample: "whoosh-fast" }, { t: 9, kind: "whoosh", sample: "whoosh-fast" }] }, 40).length, 1, "the same sound at the same pitch twice within 4 s: the second goes");
  assert.equal(normalizeEvents({ sfx: [{ t: 1, kind: "pop", pitch: 40 }] }, 10)[0].pitch, 12, "pitch is clamped to an octave");
  // a tonal file: never right after itself, at most three times
  const tonal = Object.keys(CATALOG).find((f) => CATALOG[f].kind === "ding");
  CATALOG[tonal].tonal = true;
  try {
    const rung = plan([0, 5, 10, 15, 20].map((t) => ({ t, kind: "ding", sample: tonal.replace(/\.mp3$/, "") })));
    assert.deepEqual(rung.map((e) => e.t), [0, 10, 20].slice(0, rung.length), "a tonal file never twice running");
    assert.ok(rung.length <= 3);
  } finally {
    delete CATALOG[tonal].tonal;
  }
  // the same workspace seeds the same turns
  assert.equal(seedOf("/a/b"), seedOf("/a/b"));
  assert.notEqual(seedOf("/a/b"), seedOf("/a/c"));
  // the design read and its notes
  // (only the edits that change the music's section count: the 2 s drop-out and the switch, never the 0.3 s breath)
  const r = designRead(pops, 40, editsOf([{ t: 9, edit: "drop" }, { t: 14, edit: "drop", seconds: 2 }, { t: 20, edit: "switch", to: 30 }], 40));
  assert.equal(r.edits, 2);
  assert.equal(r.perTen, Math.round((pops.length / 40) * 100) / 10);
  const busy = designRead(Array.from({ length: 20 }, (_, i) => ({ t: i * 2, kind: "whoosh", sound: `w${i % 2}` })), 40, 0);
  assert.equal(busy.repeats, 10);
  assert.equal(busy.bare, 2);
  assert.deepEqual(designNotes(busy), [], "no hero, no hierarchy to break: the count of sounds is never rationed");
  // a hero with another hit within one weight step of its weight is the one note
  const crowded = designRead([{ t: 5, kind: "impact", weight: 1, hero: true, sound: "a" }, { t: 5.6, kind: "impact", weight: 0.9, sound: "b" }, { t: 9, kind: "pop", weight: 0.3, sound: "c" }], 20);
  assert.equal(crowded.heroes, 1);
  assert.equal(designNotes(crowded).length, 1, designNotes(crowded).join("\n"));
  assert.match(designNotes(crowded)[0], /within one weight step of a hero's/);
  // three separate small sounds piled in the first 0.7 s are a stack; a hero's layers on one cut are one moment
  const piled = designRead([{ t: 0, kind: "pop" }, { t: 0.3, kind: "pop" }, { t: 0.62, kind: "tick" }, { t: 5, kind: "riser", hero: true, weight: 1 }, { t: 5, kind: "impact", hero: true, weight: 1 }, { t: 5.4, kind: "pop" }], 10);
  assert.deepEqual(piled.stacks, [{ from: 0, to: 0.62, kinds: ["pop", "pop", "tick"] }]);
  assert.match(designNotes(piled).join("\n"), /0\.00-0\.62 s stacks pop, pop, tick[^\n]*keep the sound that carries the moment/);
});

test("sfx tags: every catalogue file says what it sounds like; a vault file is cut into its single sounds; a held pitch reads tonal, a recorded click does not", () => {
  for (const [f, s] of SFX_CATALOG) assert.ok(typeof s.label === "string" && typeof s.tonal === "boolean", `${f} has its label and tonal (node scripts/sfx-tags.js)`);
  const { soundsIn } = require("../scripts/sfx-tags");
  const { tonalOf, KIND_OF, LABELS } = require("../lib/hearing");
  const { FAMILY } = require("../lib/hearing");
  for (const k of Object.values(KIND_OF)) if (k) assert.ok(FAMILY[k], `${k} is a kind the taxonomy knows`);
  assert.ok(LABELS.includes("a pure sine beep") && KIND_OF["a pure sine beep"] === null, "a beep is never cued from the vault");
  const SR = 48000, sec = (s) => Math.round(s * SR);
  const tone = (n, hz) => Float32Array.from({ length: n }, (_, i) => 0.5 * Math.sin((2 * Math.PI * hz * i) / SR) * Math.min(1, (n - i) / 480));
  let r = 7;
  const click = (n) => Float32Array.from({ length: n }, (_, i) => ((r = (r * 1103515245 + 12345) >>> 0) / 2 ** 32 - 0.5) * Math.exp(-i / 1500));
  // a blip, 0.3 s of silence, a click, 0.3 s of silence, then a 7 s tone: three sounds (a file is cut into sounds up to a bed's 12 s; the kind it is heard as says whether a copy plays it)
  const x = new Float32Array(sec(8));
  x.set(tone(sec(0.2), 1000), sec(0.1));
  x.set(click(sec(0.1)), sec(0.6));
  x.set(tone(sec(7), 220).map((v) => v * 0.3), sec(0.95));
  const parts = soundsIn(x).map(([a, b]) => [Math.round((a / SR) * 100) / 100, Math.round((b / SR) * 100) / 100]);
  assert.equal(parts.length, 3, JSON.stringify(parts));
  assert.equal(require("../lib/hearing").fits("drone", 7), true, "a 7 s tone is a drone: a bed runs to 12 s");
  assert.ok(Math.abs(parts[0][0] - 0.075) < 0.02 && Math.abs(parts[1][0] - 0.575) < 0.02, JSON.stringify(parts));
  // (each from 0.1 s in, as a cut file starts just before its sound)
  const lead = (y) => { const z = new Float32Array(sec(0.1) + y.length); z.set(y, sec(0.1)); return z; };
  assert.equal(tonalOf(lead(tone(sec(0.3), 1000))), true, "a sine beep is tonal");
  assert.equal(tonalOf(lead(click(sec(0.1)))), false, "a click is not");
});

test("hearing: a bed's own notes are heard as music, a guess under the floor names nothing, a designed hit keeps its kind", () => {
  const { classOf, PROMPTS } = require("../lib/hearing");
  // (CLAP's softmax over every prompt: `on` share the mass, the rest a crumb)
  const scores = (on, crumb = 0.0005) => {
    const s = Object.fromEntries(Object.keys(PROMPTS).map((p) => [p, crumb]));
    for (const [p, v] of Object.entries(on)) s[p] = v;
    return s;
  };
  const boom = ["This is a sound of a deep sub bass boom.", "a deep low boom felt in the chest", "a trailer boom with a long low tail"];
  const music = ["This is a sound of music.", "a bass note from a song's bass line", "a kick drum in a music beat", "a note of a synthesizer melody"];
  assert.ok([...boom, ...music].every((p) => p in PROMPTS));
  // a bass note: each boom prompt scores a little above each music prompt, the music class still wins
  assert.deepEqual(classOf(scores({ ...Object.fromEntries(boom.map((p) => [p, 0.12])), ...Object.fromEntries(music.map((p) => [p, 0.1])) })), { kind: null, score: 0.4, label: "music", also: [], named: false });
  assert.deepEqual(classOf(scores(Object.fromEntries(boom.map((p) => [p, 0.25])))), { kind: "boom", score: 0.75, label: "a deep sub bass boom", also: [], named: false });
  const guess = classOf(scores({ "This is a sound of a cash register.": 0.2, "coins clinking": 0.05 }, 0.004));
  assert.equal(guess.kind, null, `a cash register at ${guess.score} is a guess`);
});

test("hearing: a file's own name is a second witness beside CLAP, never the only one; a kind with no label of its own is labelled by its own prompts", () => {
  const { classOf, namedKinds, PROMPTS } = require("../lib/hearing");
  const scores = (on, crumb = 0.0005) => ({ ...Object.fromEntries(Object.keys(PROMPTS).map((p) => [p, crumb])), ...on });
  // detected-3-whoosh in the vault: CLAP's reversed swell at 0.50 against its whoosh at 0.44
  const swell = scores({ "This is a sound of a reversed cymbal swell.": 0.25, "a reversed cymbal swelling up and stopping abruptly": 0.25, "This is a sound of an air whoosh.": 0.22, "a cinematic whoosh transition sound effect": 0.22 }, 0);
  assert.equal(classOf(swell).kind, "reverse", "CLAP alone");
  assert.deepEqual(classOf(swell, ["whoosh"]), { kind: "whoosh", score: 0.44, label: "an air whoosh", also: ["reverse"], named: true }, "the name agrees with CLAP's runner-up; the reverse it was heard as also fits");
  // a whoosh-to-hit's hit: the name says whoosh, CLAP hears an impact at 0.95 and the whoosh at 0.03
  const hit = scores({ "This is a sound of a cinematic trailer impact hit.": 0.5, "a heavy cinematic impact hit": 0.45, "a cinematic whoosh transition sound effect": 0.03 }, 0);
  assert.equal(classOf(hit, ["whoosh"]).kind, "impact", "a name CLAP barely hears never wins");
  // a typewriter: kind type, labelled by its own prompt, never another kind's label (it was "a camera shutter")
  const typing = scores({ "an old typewriter typing": 0.5, "This is a sound of a camera shutter.": 0.28 }, 0);
  assert.deepEqual(classOf(typing), { kind: "type", score: 0.5, label: "an old typewriter typing", also: ["shutter"], named: false });
  // a train of six clicks, and a single click cut from the same typing file
  const SR = 48000;
  let r = 7;
  const train = new Float32Array(SR);
  for (let k = 0; k < 6; k++) for (let i = 0; i < 1500; i++) train[k * 8000 + i] = ((r = (r * 1103515245 + 12345) >>> 0) / 2 ** 32 - 0.5) * Math.exp(-i / 300);
  assert.deepEqual(namedKinds("Typewriter Sound Effect", train), ["type"]);
  assert.deepEqual(namedKinds("office keyboard typing 4", train.subarray(0, 4000)), [], "a single key from a typing file is no typing");
  assert.deepEqual(namedKinds("tick-tock clock timer", train), ["clock"]);
  assert.deepEqual(namedKinds("whoosh to hit reverse 01", train), ["whoosh", "reverse", "impact"]);
  assert.deepEqual(namedKinds("motion audio 7", train), []);
});

test("sfx tags: a vault file heard by an older hearing is heard again; one this hearing heard is passed over", () => {
  const { heard } = require("../scripts/sfx-tags");
  const { HEARING } = require("../lib/hearing");
  const now = { taggedBy: { hearing: HEARING, clap: "x" } };
  assert.equal(heard([now, now]), true);
  assert.equal(heard([now, { taggedBy: { hearing: HEARING - 1, clap: "x" } }]), false, "one sound heard by an older hearing");
  assert.equal(heard([{ taggedBy: { dsp: "v1", clap: "x" } }]), false, "a sound tagged before the hearing had a version");
  assert.equal(heard([]), false, "a file with no sound written yet");
  const rows = Object.values(JSON.parse(fs.readFileSync(path.join(ROOT, "library", "sfx", "vault.json"), "utf8")));
  assert.ok(rows.every((s) => s.taggedBy?.hearing === HEARING), "library/sfx/vault.json is heard by the current hearing (node scripts/sfx-tags.js --vault)");
});

test("sfx taxonomy: every catalogue file carries its family, UCS category and measured attributes; the measures read a low hit, a rising sweep, noise and a train of clicks", () => {
  const { attributesOf, FAMILY, UCS } = require("../lib/hearing");
  for (const k of new Set(SFX_CATALOG.map(([, s]) => s.kind))) assert.ok(FAMILY[k] && UCS[k]?.length, `${k} has its family and UCS categories`);
  for (const [f, s] of SFX_CATALOG) {
    assert.equal(s.family, FAMILY[s.kind], `${f}: its family (node scripts/sfx-tags.js)`);
    assert.ok(UCS[s.kind].some(([id, cat, sub]) => id === s.ucs && cat === s.category && sub === s.subcategory), `${f}: a UCS category of its kind`);
    for (const a of ["onset", "length", "attackMs", "tail", "flatness", "centroidHz", "lowRatio", "crestDb"]) assert.ok(Number.isFinite(s[a]), `${f}: ${a}`);
    assert.ok(["impulse", "swell", "build", "sustain", "train"].includes(s.envelope) && ["rising", "falling", "flat"].includes(s.pitchMove) && s.weight >= 1 && s.weight <= 5 && Array.isArray(s.texture), f);
  }
  const SR = 48000, n = (s) => Math.round(s * SR);
  // (mulberry32: white enough for a flatness to read as noise)
  let r = 3;
  const rnd = () => { r = (r + 0x6d2b79f5) >>> 0; let z = Math.imul(r ^ (r >>> 15), 1 | r); z ^= z + Math.imul(z ^ (z >>> 7), 61 | z); return ((z ^ (z >>> 14)) >>> 0) / 2 ** 32 - 0.5; };
  const hit = attributesOf(Float32Array.from({ length: n(1.5) }, (_, i) => Math.sin((2 * Math.PI * 70 * i) / SR) * Math.exp(-i / n(0.3))));
  assert.ok(hit.envelope === "impulse" && hit.lowRatio > 0.4 && hit.weight >= 3 && hit.flatness < 0.05, JSON.stringify(hit));
  let ph = 0;
  const sweep = attributesOf(Float32Array.from({ length: n(1) }, (_, i) => 0.5 * Math.sin((ph += (2 * Math.PI * (300 + 3000 * (i / n(1)))) / SR))));
  assert.equal(sweep.pitchMove, "rising", JSON.stringify(sweep));
  const hiss = attributesOf(Float32Array.from({ length: n(0.5) }, () => rnd()));
  assert.ok(hiss.flatness > 0.3 && hiss.weight === 1, JSON.stringify(hiss));
  const keys = new Float32Array(n(1));
  for (let k = 0; k < 6; k++) for (let i = 0; i < n(0.02); i++) keys[n(0.05 + k * 0.15) + i] = rnd() * Math.exp(-i / 200);
  assert.equal(attributesOf(keys).envelope, "train", "six keys are a train");
});

test("sfx matching: a cue gets the file of its kind that fits it: as long as the move it covers, rising into an approach, the heaviest for the heaviest cue, of the texture it names", () => {
  const whooshes = Object.keys(CATALOG).filter((f) => CATALOG[f].kind === "whoosh");
  const saved = whooshes.map((f) => ({ ...CATALOG[f] }));
  try {
    for (const f of whooshes) Object.assign(CATALOG[f], { length: 3, pitchMove: "flat", weight: 2, texture: ["synth"] });
    Object.assign(CATALOG["whoosh-fast.mp3"], { length: 0.4 });
    Object.assign(CATALOG["whoosh-airy.mp3"], { length: 1.5, pitchMove: "rising" });
    assert.equal(plan([{ t: 1, kind: "whoosh", weight: 0.6, seconds: 0.4 }])[0].sound, "whoosh-fast.mp3", "a whoosh as long as its move");
    assert.equal(plan([{ t: 1, kind: "whoosh", weight: 0.6, seconds: 1.5, dir: "in" }])[0].sound, "whoosh-airy.mp3", "rising into an approach");
    Object.assign(CATALOG["whoosh-design.mp3"], { weight: 5 });
    assert.equal(plan([{ t: 1, kind: "whoosh", weight: 1 }])[0].sound, "whoosh-design.mp3", "the heaviest cue, the heaviest file");
    Object.assign(CATALOG["whoosh-sweep.mp3"], { texture: ["airy"] });
    assert.equal(plan([{ t: 1, kind: "whoosh", weight: 0.2, texture: "airy" }])[0].sound, "whoosh-sweep.mp3", "the texture it names");
    // (a file once played gives way: the same cue again and again plays more than one)
    const run = plan([1, 6, 11].map((t) => ({ t, kind: "whoosh", weight: 0.6, seconds: 0.4 })));
    assert.ok(new Set(run.map((e) => e.sound)).size >= 2, JSON.stringify(run.map((e) => e.sound)));
  } finally {
    whooshes.forEach((f, i) => { for (const k of Object.keys(CATALOG[f])) delete CATALOG[f][k]; Object.assign(CATALOG[f], saved[i]); });
  }
  // the cue's own words reach the plan; a value it cannot use is left off
  const [a, b] = normalizeEvents({ sfx: [{ t: 1, kind: "whoosh", seconds: 0.4, dir: "IN", texture: "airy" }, { t: 5, kind: "pop", seconds: 40, dir: "sideways", texture: "plaid" }] }, 10);
  assert.deepEqual([a.seconds, a.dir, a.texture], [0.4, "in", "airy"]);
  assert.deepEqual([b.seconds, b.dir, b.texture], [undefined, undefined, undefined]);
});

test("music: a grid that sits between the kicks moves half a beat; one on them, or with no kick, stays", () => {
  const FPS = 11025 / 256;
  const bpm = 100;
  const period = (FPS * 60) / bpm;
  // kicks as onset spikes, every beat, starting `at` frames in
  const kicks = (at) => { const e = new Float32Array(Math.round(FPS * 20)); for (let f = at; f < e.length; f += period) e[Math.round(f)] = 1; return e; };
  const half = 30 / bpm;
  assert.equal(music.onTheKick(kicks(period / 2), { bpm, phase: 0 }).toFixed(3), half.toFixed(3), "the kicks fall between the beats: the grid moves onto them");
  assert.equal(music.onTheKick(kicks(0), { bpm, phase: 0 }), 0, "on the kicks already");
  assert.equal(music.onTheKick(new Float32Array(Math.round(FPS * 20)), { bpm, phase: 0 }), 0, "no kick, no evidence: the grid stays");
});

// ---------------------------------------------------------------- the film engine (factory/engine)

test("film engine data: the narration as sentence lines that never cross scenes; P(doom)'s audio.json from the music and the voice", { skip: !hasFfmpeg, timeout: 60000 }, () => {
  const { lyricsJson, audioJson } = require("../lib/engineData");
  const words = [["AI's", 0.1, 0.5, 1], ["next", 0.55, 0.8, 1], ["bottleneck.", 0.85, 1.4, 1], ["It's", 2.0, 2.2, 1], ["light", 2.25, 2.6, 2], ["pulses.", 2.7, 3.2, 2]].map(([w, start, end, scene]) => ({ w, start, end, scene }));
  const ly = lyricsJson({ words });
  assert.deepEqual(ly.lines.map((l) => [l.text, l.scene]), [["AI's next bottleneck.", 1], ["It's", 1], ["light pulses.", 2]], "a sentence ends a line, and so does a scene change");
  assert.equal(ly.lines[0].start, 0.1);
  assert.equal(ly.lines[2].end, 3.2);

  const dir = tmp();
  const track = path.join(dir, "track.wav");
  clickTrack(track, { bpm: 120, seconds: 30, dropAt: 4 });
  const voiceFile = path.join(dir, "voice.wav");
  spawnSync("ffmpeg", ["-hide_banner", "-loglevel", "error", "-y", "-f", "lavfi", "-i", "sine=f=300:d=3", "-ar", "48000", voiceFile]);
  const plan = { start: 2, seconds: 8, bpm: 120, beats: [0, 0.5, 1, 1.5, 2, 2.5, 3, 3.5, 4], bars: [0, 2, 4], dropAt: 2 };
  const a = audioJson({ seconds: 8, music: { track: { file: track }, plan }, voice: { file: voiceFile, words, scenes: [{ scene: 1, start: 0.1, end: 2.2 }, { scene: 2, start: 2.25, end: 3.2 }] } });
  assert.deepEqual(a.sections.map((s) => [s.name, s.start, s.end]), [["s1", 0, 2.25], ["s2", 2.25, 8]], "scenes are sections from their first word (the first from 0)");
  assert.deepEqual([a.duration, a.bpm, a.drop, a.fps, a.downbeats.length], [8, 120, 2, 100, 3]);
  for (const k of ["rms", "low", "mid", "high", "vocal", "drums", "bass", "other"]) assert.equal(a[k].length, 801, `${k} has 100 frames a second`);
  assert.ok(a.vocal.slice(50, 250).some((v) => v > 0.5) && a.vocal.slice(500).every((v) => v < 0.05), "the vocal envelope is the narration");
  // The click track has a kick on every beat (0.5 s): the onsets find them.
  assert.ok(a.onsets.kick.length >= 8, `kicks found: ${a.onsets.kick.length}`);
  const gaps = a.onsets.kick.slice(1).map(([t], i) => t - a.onsets.kick[i][0]);
  assert.ok(gaps.filter((g) => Math.abs(g - 0.5) < 0.05).length >= gaps.length * 0.7, `kicks every half second: ${gaps.map((g) => g.toFixed(2)).join(" ")}`);
  assert.deepEqual(a.onsets.vocal.map(([t]) => t), words.map((w) => w.start), "every spoken word is a vocal onset");
  const none = audioJson({ seconds: 4 });
  assert.equal(none.beats.length, 8, "no music: a 120 bpm grid");
  assert.deepEqual(none.sections, [{ name: "all", start: 0, end: 4 }]);
});

test("film engine workspace: the engine's sources, the shared install linked (never copied) and the house type", () => {
  const filmEngine = require("../lib/filmEngine");
  const ws = path.join(tmp(), "ws");
  filmEngine.prepareEngine(ws);
  for (const f of ["ENGINE.md", "src/engine/engine.ts", "src/engine/media.ts", "src/engine/spoken.ts", "src/format.ts", "src/look.ts", "src/timeline.ts", "scripts/render.ts", "index.html", "kits/count.md", "public/data", "public/media", "out"]) assert.ok(fs.existsSync(path.join(ws, f)), f);
  const nm = path.join(ws, "node_modules");
  assert.ok(fs.lstatSync(nm).isSymbolicLink(), "node_modules is the shared install, linked");
  assert.equal(path.resolve(fs.readlinkSync(nm)).toLowerCase(), path.resolve(filmEngine.ENGINE_DIR, "node_modules").toLowerCase());
  assert.ok(fs.existsSync(path.join(ws, "public/fonts/Anybody-w1000-700.ttf")), "the house type, copied");
  assert.equal(fs.lstatSync(path.join(ws, "public/fonts/Anybody-w1000-700.ttf")).nlink, 1, "a copy, never a link a workspace write could reach the library through");
  assert.match(fs.readFileSync(path.join(ws, "src/format.ts"), "utf8"), /W = 1080;[\s\S]*H = 1920;[\s\S]*FPS = 30;/);
  // prepared again (a same-day retry): still one link, nothing doubled
  filmEngine.prepareEngine(ws);
  assert.ok(fs.lstatSync(nm).isSymbolicLink());
});

test("voice: the direct ElevenLabs route speaks in the narrator the storyboard cast, else the first of config.voice.cast", async () => {
  const config = require("../config");
  const voice = require("../lib/voice");
  const v = config.voice;
  const saved = { elevenlabsKey: config.keys.elevenlabs, model: v.model, fallbackModels: v.fallbackModels, fetch: global.fetch, orKey: config.keys.openrouter };
  assert.deepEqual(Object.keys(voice.VOICE_IDS).sort(), Object.keys(voice.VOICES).sort(), "every narrator in the cast has its ElevenLabs id");
  const asked = [];
  try {
    config.keys.elevenlabs = "test-key";
    Object.assign(v, { model: "eleven_v4", fallbackModels: [] });
    config.keys.openrouter = "";
    // (refused, so nothing is spoken or cached: only the voice each request names matters here)
    global.fetch = async (url) => { asked.push(decodeURIComponent(String(url).match(/text-to-speech\/([^/]+)\//)[1])); return new Response("nope", { status: 400 }); };
    const sb = (cast) => ({ ...(cast ? { voice: cast } : {}), scenes: [{ type: "hook", beats: 6, text: "x", voiceover: `Cast ${cast || "none"} ${Date.now()}.` }] });
    for (const cast of ["daniel", "george", "a stranger", ""]) assert.equal(await voice.synthesizeVoice(sb(cast), tmp("cast")), null);
    assert.deepEqual(asked, [voice.VOICE_IDS.daniel, voice.VOICE_IDS.george, voice.VOICE_IDS[v.cast[0]], voice.VOICE_IDS[v.cast[0]]]);
  } finally {
    config.keys.elevenlabs = saved.elevenlabsKey;
    Object.assign(v, { model: saved.model, fallbackModels: saved.fallbackModels });
    global.fetch = saved.fetch;
    config.keys.openrouter = saved.orKey;
  }
});

test("a cue that is lost says so: no time in the film, no kind, or thinned under a heavier one", () => {
  const { logger } = require("../lib/util/log");
  const warn = logger.warn, info = logger.info, said = [];
  logger.warn = (m) => said.push(String(m));
  logger.info = (m) => said.push(String(m));
  try {
    const ev = normalizeEvents({ sfx: [{ t: 99, kind: "impact" }, { kind: "pop" }, { t: 1, weight: 1 }, { t: 2, kind: "impact", weight: 1 }, { t: 2.02, kind: "pop", weight: 0.2 }] }, 8);
    assert.deepEqual(ev.map((e) => e.t), [2], "the one that holds plays");
    const all = said.join("\n");
    assert.match(all, /2 cue\(s\) of the plan have no time inside the film.*cue 0 \(99\), 1 \(no t\)/);
    assert.match(all, /cue 2 names no kind/, "a missing kind is said as a typo is, by its place in the plan");
    assert.match(all, /1 cue\(s\) lay within 0\.06 s of a heavier one.*cue 4 at 2\.02 s/);
  } finally { logger.warn = warn; logger.info = info; }
});
