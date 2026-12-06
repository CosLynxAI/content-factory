// The music as an editor's tool: each track's form measured once, the
// menu by form and the brand's taste, the edits planned per act turn with the ending on the lockup.
// No network, no Claude.
require("./_env");
const test = require("node:test");
const assert = require("node:assert/strict");
const fs = require("node:fs");
const path = require("node:path");

const music = require("../lib/music");
const mix = require("../lib/mix");
const { ffmpeg } = require("../lib/util/media");
const { tmp, hasFfmpeg, hasFfprobe } = require("./_fixtures");

const media = () => hasFfmpeg && hasFfprobe;
const BAR = 2; // 120 bpm
// 16 quiet bars, 16 loud, 8 quiet, then 6 s of nothing: per second
const ENERGY = [...Array(32).fill(-30), ...Array(32).fill(-12), ...Array(16).fill(-28), ...Array(6).fill(-70)];

test("a track's form: its sections by level on its bar lines, the break, where its music lets go, and its level per bar", () => {
  const f = music.formOf({ energy: ENERGY, bpm: 120, refDb: -12 });
  assert.deepEqual(f.sections.map((s) => [s.t, s.kind]), [[0, "low"], [32, "full"], [64, "low"], [80, "low"]]);
  assert.deepEqual(f.breaks, [64, 80], "a fall of 4 dB or more is a break");
  assert.equal(f.ending, 64, "the end of the last bar within 6 dB of the track's level");
  assert.equal(f.curve.length, 43);
  assert.ok(f.curve.slice(16, 32).split("").every((d) => d === "9") && Number(f.curve[0]) < 5);
  // a beat map's downbeats are its bar lines; a drop opening a section marks it
  const mapped = music.formOf({ energy: ENERGY, bpm: 120, refDb: -12, beatMap: { bars: Array.from({ length: 42 }, (_, i) => 0.5 + i * BAR) }, drops: [{ t: 32, rise: 18 }] });
  assert.deepEqual(mapped.sections[1], { t: 32.5, db: -12, kind: "full", drop: true });
  assert.deepEqual(music.formOf({ energy: [-20], bpm: 120 }), { curve: "", sections: [], breaks: [], ending: null });
});

test("every track of the shipped catalogue carries its measured form", () => {
  const tracks = Object.values(JSON.parse(fs.readFileSync(path.join(__dirname, "../library/music/catalog.json"), "utf8")).tracks);
  for (const t of tracks) assert.ok(Array.isArray(t.sections) && t.sections.length && typeof t.curve === "string" && Number.isFinite(t.ending), `${t.id}: its form`);
});

const T = (id, o = {}) => ({ id, title: id, artist: "A", mood: "x", bpm: 120, beatConfidence: 0.9, duration: 120, energy: ENERGY, refDb: -12, drops: [], tags: [], vocals: false, ...music.formOf({ energy: ENERGY, bpm: 120, refDb: -12 }), ...o });

test("the menu lists each track's form, never its mood; a loose grid is said; the brand's taste leads it and what it avoids is left out; live audio trends join it", () => {
  const k = music.taste({ likes: "piano, warm", bpm: [130, 90], avoid: ["trap"] });
  assert.deepEqual(k, { likes: ["piano", "warm"], bpm: [90, 130], avoid: ["trap"] });
  const menu = music.trackMenu({ tracks: [T("calm-piano"), T("its-a-trap", { tags: ["trap"] }), T("no-pulse", { beatConfidence: 0.2 })], recent: [], mode: "mix", trends: music.trendTracks({ mode: "mix", trends: [{ kind: "audio", name: "\"we fell in love in october\" (girl in red) + the line \"x\"", url: "https://www.instagram.com/reels/audio/1/" }, { kind: "format", name: "a meme" }] }), k });
  const lines = menu.split("\n");
  assert.match(lines[0], /^THE BRAND'S MUSIC TASTE: likes piano, warm; 90-130 bpm; never trap \(left out\)\.$/);
  assert.match(lines[1], /^id \| track \| bpm \| vocals \| length \| form: /);
  assert.ok(!/\| x \|/.test(menu), "no mood column");
  assert.match(menu, /^calm-piano \| calm-piano - A \| 120 bpm \| instrumental \| 120 s \| 0 low, 32 full, 64 low break, 80 low break; ends 64; \d+ \|/m);
  assert.match(menu, /^no-pulse \| .* \| 120 bpm \(loose grid: cut on words and motion\) \|/m);
  assert.doesNotMatch(menu, /its-a-trap/);
  assert.match(menu, /^trend:we-fell-in-love-in-october-girl-in-red \| "we fell in love in october \(girl in red\)" \(a live audio trend this week/m);
  assert.deepEqual(music.trendTracks({ mode: "none", trends: [{ kind: "audio", name: "x" }] }), [], "a business account gets no trend");
});

test("the chooser keeps to the brand's taste: what it avoids never plays while another fits, what it likes and its tempo win", () => {
  const tracks = [T("trap-beat", { tags: ["trap"] }), T("slow-piano", { bpm: 70, tags: ["piano"] }), T("warm-keys", { bpm: 110, tags: ["warm"] }), T("plain", { bpm: 110 })];
  const pick = (m) => music.chooseTrack({ tracks, seconds: 20, climaxAt: 10, narrated: true, random: () => 0, k: music.taste(m) }).id;
  assert.equal(pick({ likes: ["trap"] }), "trap-beat");
  assert.notEqual(pick({ likes: ["trap"], avoid: ["trap"] }), "trap-beat");
  assert.equal(pick({ likes: ["piano", "warm"], bpm: [90, 130] }), "warm-keys", "in its tempo range");
  assert.equal(music.chooseTrack({ tracks, seconds: 20, climaxAt: 10, narrated: true, random: () => 0, k: music.taste({ avoid: ["trap"] }), named: "trap-beat" }).id, "trap-beat", "the board's own pick stands");
  assert.equal(music.chooseTrack({ tracks: [T("trap-only", { tags: ["trap"] })], seconds: 20, climaxAt: 10, k: music.taste({ avoid: ["trap"] }) }).id, "trap-only", "never no track");
});

const PLAN = (o = {}) => ({ start: 10, seconds: 30, bpm: 120, beats: Array.from({ length: 60 }, (_, i) => i * 0.5), bars: Array.from({ length: 15 }, (_, i) => i * 2), hit: 20, loose: false, ...o });

test("the music edits planned: a drop-out back on the downbeat of each act turn, none on the payoff; the track's own ending switched in to land on the lockup, or a hard stop under a sonic logo", () => {
  const track = T("t", { ending: 100, beatMap: { bars: Array.from({ length: 60 }, (_, i) => i * 2) } });
  const e = music.planEdits(track, PLAN(), { turns: [6.3, 13.8, 19.5, 26], close: 25.5 });
  assert.deepEqual(e, [
    { t: 6, edit: "drop", seconds: 0.25, why: "an act turn" },
    { t: 14, edit: "drop", seconds: 0.25, why: "an act turn" },
    { t: 22, edit: "switch", to: 96, why: "the track's own ending lands on the lockup" },
  ], "the turn on the payoff and the one past the lockup take none; the run-in starts after the payoff");
  // the switch: the track's second 100 (its ending) plays at film second 26, the lockup
  const sw = e[2];
  assert.equal(sw.to + (26 - sw.t), 100);
  assert.deepEqual(music.planEdits(track, PLAN(), { turns: [], close: 25.5, sonic: true }), [{ t: 26, edit: "out", why: "the lockup: the brand's sonic logo lands alone" }]);
  assert.deepEqual(music.planEdits(track, PLAN({ loose: true }), { turns: [6.3], close: null }), [{ t: 6.3, edit: "drop", seconds: 0.25, why: "an act turn" }], "a loose grid: on the word itself");
  assert.deepEqual(music.planEdits({ ...track, ending: 36 }, PLAN(), { close: 25.5 }), [], "its ending lands there already");
});

test("act turns and the lockup from the script: a line that plays a new story beat, the close line of a form that ends on a card", () => {
  const form = Object.entries(require("../lib/forms").FORMS).find(([, f]) => f.ends)[0];
  const sb = { form, scenes: [{}, {}, {}, {}], treatment: { script: [{ beat: 1 }, { beat: 1 }, { beat: 2 }, { beat: 3 }] } };
  const voice = { scenes: [{ scene: 1, start: 0.2 }, { scene: 2, start: 3 }, { scene: 3, start: 7.5 }, { scene: 4, start: 12 }] };
  assert.deepEqual(music.turnsOf(sb, voice), [7.5, 12]);
  assert.equal(music.closeAt(sb, voice), 12);
  assert.equal(music.closeAt({ ...sb, form: Object.entries(require("../lib/forms").FORMS).find(([, f]) => !f.ends)[0] }, voice), null);
  assert.deepEqual(music.turnsOf({ ...sb, narrated: false, bpm: 120, scenes: [{ beats: 8 }, { beats: 8 }, { beats: 4 }, { beats: 4 }] }, null), [8, 10], "an unnarrated film's on its bars");
});

test("a live audio trend is made by the catalogue's recipe path and measured once", { skip: !media(), timeout: 120000 }, async () => {
  const dir = tmp("trend-music");
  const trends = music.trendTracks({ mode: "mix", trends: [{ kind: "audio", name: "Some Song (An Artist)", url: "https://example.com/a" }] });
  let built = 0;
  const build = async (key, r, { lib }) => {
    built++;
    assert.equal(r.source, "ytsearch1:Some Song (An Artist) audio");
    fs.mkdirSync(path.dirname(path.join(lib, key)), { recursive: true });
    ffmpeg(["-f", "lavfi", "-i", "aevalsrc='0.4*sin(2*PI*60*t)*exp(-8*mod(t,0.5))':s=22050", "-t", "40", path.join(lib, key)]);
  };
  const t = await music.makeTrend(trends[0].id, { trends, dir, build });
  assert.equal(t.instagram, true);
  assert.ok(Math.abs(t.duration - 40) < 0.5 && Array.isArray(t.sections) && t.beatMap.bars.length > 5);
  assert.ok(Math.abs(t.bpm - 120) < 2, `${t.bpm} bpm`);
  await music.makeTrend(trends[0].id, { trends, dir, build });
  assert.equal(built, 1, "made once");
  assert.equal(music.madeTrend(trends[0].id, dir).file, t.file);
  await assert.rejects(music.makeTrend("trend:nope", { trends, dir, build }), /not one of this week's audio trends/);
});


test("the music's edits read for the mix: a switch may name another track and its crossfade, a drop runs any length beside a silence, and only section changes count as edits", () => {
  const e = mix.soundEdits({ silence: { from: 3, to: 4 } }, 40, [{ t: 10, edit: "switch", to: 30, track: " calm-b ", xf: 2 }, { t: 20, edit: "switch", to: 5, xf: 99 }, { t: 18, edit: "drop", seconds: 8 }, { t: 4.5, edit: "drop", seconds: 2 }, { t: 30, edit: "drop", seconds: 0.25 }]);
  assert.deepEqual(e.switches, [{ t: 10, to: 30, track: "calm-b", xf: 2 }, { t: 20, to: 5, xf: 4 }], "a track's id kept, the crossfade held to 4 s");
  assert.deepEqual(e.drops, [[10, 18], [2.5, 4.5], [29.75, 30]], "an 8 s drop-out, and one over the silence: the music's own");
  assert.equal(mix.changesOf(e), 4, "two switches and the two drops of a second or more; the silence and the 0.25 s breath are none");
  assert.equal(mix.changesOf(mix.soundEdits({ silence: { from: 3, to: 4 }, sfx: [{ t: 9, hole: 0.5 }] }, 40, [{ t: 12, edit: "drop", seconds: 0.3 }])), 0);
  assert.equal(mix.soundEdits({}, 40, [{ t: 6, edit: "drop", seconds: 6 }]), null, "a drop that would start before the film's first half second is none");
});

test("a brand's go-to tracks, named among its likes by id or title, come back reel after reel; any other recent track waits", () => {
  const tracks = [T("theme-song", { title: "Theme Song" }), T("other")];
  const k = music.taste({ likes: ["Theme Song"] });
  assert.equal(music.chooseTrack({ tracks, seconds: 20, climaxAt: 10, narrated: true, recent: ["theme-song"], random: () => 0, k }).id, "theme-song");
  assert.equal(music.chooseTrack({ tracks, seconds: 20, climaxAt: 10, narrated: true, recent: ["theme-song"], random: () => 0, k: music.taste({}) }).id, "other");
  const menu = music.trackMenu({ tracks, recent: ["theme-song", "other"], mode: "mix", trends: [], k });
  assert.match(menu, /^theme-song \|/m);
  assert.doesNotMatch(menu, /^other \|/m);
});
