// the film's motion spotted from its picture, its sound left to the director (lib/sfx.js spot, exitNotes), anchored cues
// (lib/agentFinish.js placeCues with events), layers and pan, the vault re-tag's licence re-check and contradictions
// (scripts/sfx-tags.js reconcile, rowsOf), the new kinds' timing and fit (lib/hearing.js), a HyperFrames
// beat's tweens (lib/util/hf-tweens.js) and the music's cut rule by lead (lib/music.js).
require("./_env"); // isolated even when run on its own
const test = require("node:test");
const assert = require("node:assert/strict");
const fs = require("node:fs");
const path = require("node:path");

const sfx = require("../lib/sfx");
const { placeCues, anchorTime } = require("../lib/agentFinish");
const hearing = require("../lib/hearing");
const tags = require("../scripts/sfx-tags");
const { howOf } = require("../lib/util/hf-tweens");

const FILM = {
  log: [
    { k: "hit", t: 1.0, px: 20, scene: "a" },
    { k: "enter", t: 2.0, t0: 1.9, how: "pop", what: "stamp", scene: "a" },
    { k: "enter", t: 2.2, how: "fade", what: "card", scene: "a" },
    { k: "enter", t: 3.0, how: "move", what: "label", scene: "b" },
    { k: "seam", t: 4.0, t0: 3.7, t1: 4.2, kind: "whip", scene: "b" },
    { k: "cam", t0: 5.0, t: 5.6, peak: 5.3, vmax: 2000, scene: "b" },
  ],
  timeline: [{ id: "a", start: 0, end: 3.4 }, { id: "b", start: 3.4, end: 8 }],
  print: [{ t: 7.0, kind: "move" }],
};

test("spotting lists every motion event with a class, a size and an id; a fade enters no sound", () => {
  const ev = sfx.motionEvents(FILM);
  const by = (c) => ev.filter((e) => e.class === c);
  assert.equal(by("slam").length, 1);
  assert.equal(by("stamp").length, 1);
  assert.equal(by("camera").length, 1);
  assert.equal(by("seam:whip").length, 1);
  assert.equal(ev.filter((e) => e.t === 2.2).length, 0, "a fade is no event");
  assert.ok(ev.some((e) => e.class === "cut" && e.t === 3.4), "the timeline's own cut where no seam draws one");
  assert.ok(ev.some((e) => e.t === 7 && e.class === "landing"), "a measured landing nothing logged");
  assert.deepEqual(ev.map((e) => e.t), [...ev.map((e) => e.t)].sort((a, b) => a - b));
  assert.equal(new Set(ev.map((e) => e.id)).size, ev.length, "every id is its own");
  assert.deepEqual(["camera", "stamp", "seam:whip", "swipe"].map((c) => by(c)[0].id), ["b:camera", "a:stamp-stamp", "b:seam-whip", "b:swipe-label"], "named by entry, class and what moved, never by place");
});

test("ids by name: a page's CUES moment is <shot>.<name>, never merged into a cut beside it; only one name met twice in an entry is numbered", () => {
  const ev = sfx.motionEvents({
    log: [{ k: "cue", name: "land", t: 6.3, scene: "b2" }, { k: "cue", name: "rise", t: 6.33, scene: "b2" }, { k: "hit", t: 7, px: 20, scene: "b2" }, { k: "hit", t: 8, px: 20, scene: "b2" }],
    timeline: [{ id: "b1", start: 0, end: 6.3 }, { id: "b2", start: 6.3, end: 10 }],
  });
  assert.deepEqual(ev.map((e) => e.id), ["b2.land", "b2:cut", "b2.rise", "b2:slam", "b2:slam#2"]);
  // (a rebuilt page that adds a cue before "land" leaves its id as it was)
  const again = sfx.motionEvents({ log: [{ k: "cue", name: "open", t: 6.32, scene: "b2" }, { k: "cue", name: "land", t: 6.5, scene: "b2" }] });
  assert.equal(again.find((e) => e.name === "land").id, "b2.land");
  // (a page's own "cut" and "camera" never share an id with the timeline's cut or a camera move, whichever comes first)
  const named = sfx.motionEvents({
    log: [{ k: "cam", t0: 6.2, t: 6.8, peak: 6.5, vmax: 2000, scene: "b3" }, { k: "cue", name: "cut", t: 7, scene: "b3" }, { k: "cue", name: "camera", t: 8, scene: "b3" }],
    timeline: [{ id: "b2", start: 0, end: 6 }, { id: "b3", start: 6, end: 10 }],
  });
  assert.deepEqual(named.map((e) => [e.id, e.t]), [["b3:cut", 6], ["b3:camera", 6.5], ["b3.cut", 7], ["b3.camera", 8]]);
});

test("an event within a frame of a beat is snapped to it; one further is never moved", () => {
  const ev = sfx.motionEvents({ log: [{ k: "hit", t: 1.02, px: 20 }, { k: "hit", t: 2.2, px: 20 }] }, { beats: [1.0, 2.0] });
  assert.equal(ev[0].t, 1.0);
  assert.equal(ev[0].beat, 0);
  assert.equal(ev[1].t, 2.2);
  assert.equal(ev[1].beat, undefined);
});

test("spot: every motion event listed, no sound written for it; the sound plan's heroes alone are layered, with a hole in the music", () => {
  const out = sfx.spot({ moments: FILM, seconds: 8, heroes: [{ line: 3, hit: 7 }], narrated: true });
  assert.equal(out.events.length, sfx.motionEvents(FILM).length, "every event is listed");
  assert.equal(out.cues.sfx.length, 1, "the hero alone has a cue: the rest is the director's cast");
  const hero = out.cues.sfx[0];
  assert.ok(hero.layers.length >= 2 && hero.weight === 1, "a build, the hit and its body");
  assert.deepEqual(hero.anchor, { line: 3, by: -0.15 });
  assert.equal(out.cues.music.length, 1);
  assert.equal(out.cues.music[0].edit, "drop");
  assert.equal(out.events.filter((e) => e.hero).map((e) => e.t).join(), "7", "the event a hero's hit lands on is marked");
  assert.deepEqual(sfx.spot({ moments: FILM, seconds: 8 }).cues, { sfx: [], music: [] }, "no hero, no sound");
  assert.equal(sfx.motionEvents(FILM).every((e) => !("music" in e)), true, "no event is passed to the music's beat on a rule");
});

test("the exit notes: a hero with no layers and fewer music edits than act turns are asked; how many motion events sound never is", () => {
  const events = sfx.motionEvents(FILM);
  const planned = [{ t: 1.0, kind: "impact" }];
  const notes = sfx.exitNotes({ events, planned, cues: {}, heroes: [{ line: 2, hit: 6.5 }], acts: 3, seconds: 30 });
  const text = notes.map((n) => n.change).join("\n");
  assert.ok(notes.every((n) => n.kind === "sound"));
  assert.match(text, /the hero of line 2 \(at 6\.5 s\) has no built sound/);
  assert.match(text, /one track, no section change for 2 act turns/);
  assert.doesNotMatch(text, /motion events carry|target/, "no share of the film's motion is asked to sound");
  const met = sfx.exitNotes({ events, planned: events.map((e) => ({ t: e.t, kind: "impact" })), cues: {}, music: [{ t: 10, edit: "switch", to: 40, track: "b" }, { t: 20, edit: "drop", seconds: 2 }], acts: 3, seconds: 30 });
  assert.deepEqual(met, [], "a film that builds its heroes and edits its music is quiet");
  const breaths = sfx.exitNotes({ events, planned: events.map((e) => ({ t: e.t, kind: "impact" })), cues: { silence: { from: 4, to: 6 } }, music: [{ t: 10, edit: "drop", seconds: 0.25 }, { t: 20, edit: "drop", seconds: 0.6 }], acts: 3, seconds: 30 });
  assert.match(breaths.map((n) => n.change).join(" "), /one track, no section change for 2 act turns/, "a silence, a hero's hole and short drops are breaths in one bed, never a change");
  const sparse = sfx.exitNotes({ events, planned: [events[0], events[3]].map((e) => ({ t: e.t, kind: "impact" })), cues: {}, seconds: 8 });
  assert.deepEqual(sparse, [], "two sounds that each land on an event are a cast, never a shortfall");
  assert.deepEqual(sfx.exitNotes({ events, planned: [], cues: {}, acts: 3, seconds: 10 }).filter((n) => /music edit/.test(n.change)), [], "a film under 20 s needs no edit per turn");
});

test("the exit notes: sounds that sit on the picture no better than chance are a note, with the hand-made films' measure; designed ones are not", () => {
  const seconds = 60;
  const events = Array.from({ length: 40 }, (_, i) => ({ t: 1 + i * 1.43, class: i % 3 ? "slam" : "cut", size: 0.9 }));
  const bed = Array.from({ length: 180 }, (_, i) => ({ t: 0.17 + i * 0.331, kind: "tick" }));
  const at = (planned) => sfx.exitNotes({ events, planned, cues: {}, seconds }).filter((n) => /by chance/.test(n.change));
  const chance = at(bed);
  assert.equal(chance.length, 1);
  assert.match(chance[0].change, /^sound: the effects sit on \d+% of the picture's weighted events against \d+% by chance \(lift [\d.]+\); the hand-made films measure a lift of 1\.13-2\.62/);
  assert.deepEqual(at([...bed, ...events.filter((_, i) => i % 2).map((e) => ({ t: e.t + 0.01, kind: "impact" }))]), [], "hits on what lands");
});

const w = (word, start) => ({ w: word, start, end: start + 0.3 });
// Three script lines: "Prices rose. Then they fell, and fell, and stopped. We saw it first."
const lyrics = { lines: [
  { text: "Prices rose.", start: 0.2, end: 1.3, scene: 1, words: [w("Prices", 0.2), w("rose.", 0.8)] },
  { text: "Then they fell, and fell, and stopped.", start: 2.0, end: 5.1, scene: 2, words: [w("Then", 2.0), w("they", 2.4), w("fell,", 2.8), w("and", 3.3), w("fell,", 3.7), w("and", 4.2), w("stopped.", 4.8)] },
  { text: "We saw it first.", start: 6.0, end: 7.5, scene: 3, words: [w("We", 6.0), w("saw", 6.4), w("it", 6.8), w("first.", 7.2)] },
] };
const audio = { duration: 9, beats: Array.from({ length: 19 }, (_, i) => i * 0.5), downbeats: [0, 2, 4, 6, 8], sections: [{ name: "s1", start: 0, end: 2 }, { name: "s2", start: 2, end: 6 }, { name: "s3", start: 6, end: 9 }] };

test("anchored cues placed again on their words, a line and a beat; a word no longer said is lost, punctuation names none, any script's word is found", () => {
  const { cues, moved, lost } = placeCues({ sfx: [{ t: 1, anchor: { word: "stopped" }, kind: "impact" }, { t: 2, kind: "pop" }, { t: 3, anchor: { word: "gone" } }], silence: [{ from: 5, to: 5.6, anchor: { line: 3, by: -0.5 } }], music: [{ t: 0, edit: "drop", anchor: { beat: 4 } }] }, { lyrics, audio });
  assert.deepEqual(cues.sfx.map((x) => x.t), [4.8, 2], "an anchored cue moves to its word; a bare t stays");
  assert.deepEqual([cues.silence[0].from, cues.silence[0].to], [5.5, 6.1]);
  assert.equal(cues.music[0].t, 2);
  assert.equal(moved, 3);
  assert.deepEqual(lost, ['{"word":"gone"}']);
  const ru = { lines: [{ words: [w("Привет", 0.2), w("мир,", 1), w("данные", 3.5)] }] }, fr = { lines: [{ words: [w("été", 0.2), w("tête", 1), w("t", 3.5)] }] };
  assert.deepEqual([anchorTime({ word: "Данные" }, { lyrics: ru }), anchorTime({ word: "мир данные" }, { lyrics: ru }), anchorTime({ word: "t" }, { lyrics: fr }), anchorTime({ word: "—" }, { lyrics: fr })], [3.5, 1, 3.5, null], "any case, a phrase across punctuation, an accented word not its letters stripped, punctuation alone none");
  // the engine's lyrics import the same word match
  assert.match(fs.readFileSync(path.join(__dirname, "..", "engine/src/engine/lyrics.ts"), "utf8"), /import \{ norm \} from '\.\/wordNorm\.js';/);
});

test("a cue anchored to a film's moment follows it when the film is placed again; a missing one is lost", () => {
  const cues = { sfx: [{ kind: "impact", anchor: { cue: "a:slam" } }, { kind: "pop", anchor: { cue: "a.gone" } }] };
  const kept = placeCues(cues, {});
  assert.equal(kept.cues.sfx[0].t, undefined, "without the render's moments a cue anchor waits for the mix");
  const placed = placeCues(cues, { cues: { "a:slam": 1.4 } });
  assert.equal(placed.cues.sfx.find((c) => c.kind === "impact").t, 1.4);
  assert.deepEqual(placed.lost, ['{"cue":"a.gone"}']);
  assert.equal(placed.cues.sfx.some((c) => c.kind === "pop"), false);
  // (an older job's anchor of a kind this copy does not place: kept as written and said, never lost)
  const old = { t: 2, kind: "impact", anchor: { event: "slam@a#1" } };
  const kept2 = placeCues({ sfx: [old] }, { cues: {} });
  assert.deepEqual([kept2.cues.sfx, kept2.lost, kept2.unknown], [[old], [], [old]]);
});

test("one clock: a sound on a page's CUES lands where the render logged it (its entry's start plus its page second, a travel card's lead in); a bare second, a name the film lacks and a cue the mix leaves out are each said", () => {
  const { soundPlan } = require("../lib/agentFinish");
  const ws = path.join(fs.mkdtempSync(path.join(require("node:os").tmpdir(), "one-clock-")), "ws");
  fs.mkdirSync(path.join(ws, "out"), { recursive: true });
  const film = path.join(ws, "out/hero.muted.mp4");
  // (b2's shot starts at 6 s; a whip into it enters it 0.5 s early, so its page's 0 is 5.5 s: the engine logs CUES.land 0.8 at 6.3)
  const page = { b1: { start: 0, cues: { open: 0.4 } }, b2: { start: 5.5, cues: { land: 0.8, slam: 3.6 } } };
  fs.writeFileSync(`${film}.json`, JSON.stringify({
    timeline: [{ id: "b1", start: 0, end: 6.2 }, { id: "b2", start: 5.5, end: 10 }],
    motionEvents: Object.entries(page).flatMap(([scene, p]) => Object.entries(p.cues).map(([name, s]) => ({ k: "cue", name, t: p.start + s, scene }))),
  }));
  const cues = { sfx: [
    { anchor: { cue: "b2.land" }, kind: "thump" },
    { anchor: { cue: "b2.slam", by: -0.04 }, kind: "thump", pitch: 3 },
    { anchor: { cue: "b1.open" }, kind: "body" },
    { t: 3, kind: "thump" },
    { anchor: { cue: "b2.gone" }, kind: "thump" },
    { anchor: { cue: "b2.land", by: 0.02 }, kind: "body", weight: 0.1 },
    { t: 8, anchor: { event: "slam@b2#1" }, kind: "impact" },
  ] };
  const plan = soundPlan({ film, cues, seconds: 10, workDir: ws, print: { landings: [], transitions: [] } });
  assert.deepEqual(plan.events.map((e) => [e.t, e.kind]), [[0.4, "body"], [6.3, "thump"], [9.06, "thump"]]);
  const said = plan.unplayed.join("\n");
  assert.match(said, /^cue 3 \(thump\) has no anchor: it plays nothing/m, "a hand-typed second never plays");
  assert.match(said, /the anchor \{"cue":"b2\.gone"\} names nothing in this film/);
  assert.match(said, /within 0\.06 s of a heavier one and were left out: cue 5 at 6\.32 s/, "a cue the mix thins is said, by its place in out/cues.json");
  assert.match(said, /the anchor \{"event":"slam@b2#1"\} is of no kind the mix places: its cue plays nothing/, "an old job's cue never plays on its stale second");
  assert.deepEqual(plan.spotting.events.filter((e) => e.class === "cue").map((e) => e.id), ["b1.open", "b2.land", "b2.slam"]);
});

test("layers play as one cue: a build ending on t, the hit and its tail start on it; a pan is kept", () => {
  const ev = sfx.normalizeEvents({ sfx: [{ t: 5, weight: 1, layers: [{ kind: "riser", seconds: 1 }, { kind: "impact" }, { kind: "boom" }], pan: "with", way: -1 }] }, 10);
  assert.equal(ev.length, 3);
  assert.ok(ev.every((e) => e.t === 5 && e.pan === "with" && e.way === -1));
  assert.deepEqual(ev.map((e) => e.kind), ["riser", "impact", "boom"]);
});

test("the sound read: the hero hierarchy and the line the cue sheet carries", () => {
  const events = sfx.normalizeEvents({ sfx: [{ t: 1, kind: "impact", weight: 0.8 }, { t: 6.5, weight: 1, hero: true, layers: [{ kind: "riser", seconds: 1 }, { kind: "impact" }] }, { t: 3, kind: "impact", weight: 0.9 }] }, 8);
  const r = sfx.designRead(events, 8, 0, { beats: [] });
  assert.equal(r.heroes, 1);
  assert.equal(r.crowded.length, 1, "a hit within one weight step of the hero");
  assert.doesNotMatch(sfx.readLine(r), /motion events|target/, "the line reports the sound, it sets no share of the motion to cover");
  assert.match(sfx.designNotes(r)[0], /within one weight step of a hero's/);
});

test("kinds by job: the new kinds hear, fit and tag; a hit is never over 6 s (an impact 2 s) and a bed never over 12 s", () => {
  for (const k of ["toggle", "stinger", "braam", "downlifter", "suck", "whip", "scroll", "drag", "success", "hover", "tap", "pen", "hand", "cloth", "logo", "room", "drone", "air"]) assert.ok(hearing.FAMILY[k], `${k} has a family`);
  assert.equal(hearing.fits("impact", 1.8), true);
  assert.equal(hearing.fits("impact", 5.5), false, "a 5.5 s drum roll is no impact");
  assert.equal(hearing.fits("pop", 2), false);
  assert.equal(hearing.fits("whoosh", 5), true);
  assert.equal(hearing.fits("whoosh", 7), false, "no hit runs past 6 s");
  assert.equal(hearing.fits("drone", 11), true);
  assert.equal(hearing.fits("drone", 13), false, "a bed is cut at 12 s");
  const k = hearing.classOf(Object.fromEntries(Object.keys(hearing.PROMPTS).map((p) => [p, 0.01])), ["toggle"]);
  assert.equal(typeof k.named, "boolean");
  assert.ok(Array.isArray(k.also));
});

test("the vault re-tag: the host's licence flag is re-checked on every row, and a row the host no longer lists leaves", () => {
  const out = {
    "a@0.000": { id: "a", kind: "whoosh", pack: "old", buyers: true },
    "b@0.100": { id: "b", kind: "impact", pack: "p", buyers: true },
    "c@0.000": { id: "c", kind: "riser", pack: "p", buyers: true },
    "d@0.000": { id: "d", kind: "tick", pack: "p", buyers: true },
  };
  const host = [{ id: "a", pack: "new", buyers: true }, { id: "b", pack: "p", buyers: false }, { id: "d", pack: "p", buyers: true }];
  const { rows, dropped } = tags.reconcile(out, host);
  assert.deepEqual(Object.keys(rows), ["a@0.000", "d@0.000"]);
  assert.equal(rows["a@0.000"].pack, "new", "the host's pack wins");
  assert.deepEqual(dropped.sort(), ["b@0.100", "c@0.000"], "a pack kept from buyers and an unlisted sound both leave");
});

test("the vault re-tag round trip: a kind is kept at CLAP 0.5 or when the name agrees; a contradicting name drops the row", async () => {
  const sr = 48000;
  const click = () => { const x = new Float32Array(sr * 2); for (let i = 0; i < 14400; i++) x[i] = 0.8 * Math.exp(-i / 3000) * Math.sin(i * 0.4); return x; };
  const rows = async (name, got) => tags.rowsOf({ id: name, name, pack: "p" }, click(), null, {}, async () => got);
  assert.equal((await rows("thing-01", { kind: "tick", score: 0.7, label: "a click", also: [], named: false })).length, 1, "kept at 0.7");
  assert.equal((await rows("thing-02", { kind: "tick", score: 0.3, label: "a click", also: [], named: false })).length, 0, "dropped at 0.3");
  assert.equal((await rows("tick-03", { kind: "tick", score: 0.3, label: "a click", also: [], named: true })).length, 1, "kept when the name agrees");
  assert.equal((await rows("whoosh-04", { kind: "boom", score: 0.9, label: "a boom", also: [], named: false })).length, 0, "the name says whoosh, CLAP a boom: dropped");
  assert.equal((await rows("riser-05", { kind: "reverse", score: 0.9, label: "a reverse", also: [], named: false })).length, 1, "a name of the same family is no contradiction");
  const kept = (await rows("thing-06", { kind: "tick", score: 0.7, label: "a click", also: ["pop"], named: false }))[0][1];
  assert.equal(kept.taggedBy.hearing, hearing.HEARING);
  assert.ok(kept.intensity >= 1 && kept.intensity <= 5);
  assert.deepEqual(kept.alsoFits, ["pop"]);
  assert.equal(kept.buyers, true);
});

test("the committed library and vault are tagged at this hearing, every vault row licensed for buyers, no hit over 6 s", () => {
  for (const f of ["catalog.json", "vault.json"]) {
    const rows = Object.values(JSON.parse(fs.readFileSync(path.join(__dirname, "..", "library", "sfx", f), "utf8")));
    assert.ok(rows.length > 30, f);
    for (const r of rows) {
      assert.equal(r.taggedBy.hearing, hearing.HEARING, `${f}: ${r.id || r.kind} tagged at the current hearing`);
      assert.ok(r.intensity >= 1 && r.intensity <= 5 && Array.isArray(r.alsoFits), "the schema's new fields");
      assert.ok(hearing.FAMILY[r.kind], `${r.kind} is a known kind`);
      if (f === "vault.json") {
        assert.equal(r.buyers, true);
        assert.ok(hearing.fits(r.kind, r.seconds), `${r.id} (${r.kind}, ${r.seconds} s) is a length its kind plays`);
      }
    }
  }
});

test("a HyperFrames tween says what it does: type, draw, build, scale, move or fade", () => {
  assert.equal(howOf(["opacity"]), "fade");
  assert.equal(howOf(["x", "opacity"]), "move");
  assert.equal(howOf(["scale", "x"]), "scale");
  assert.equal(howOf(["strokeDashoffset"]), "draw");
  assert.equal(howOf(["clipPath"]), "build");
  assert.equal(howOf(["text"]), "type");
  assert.equal(howOf(["somethingElse"]), "move");
});

test("designed sound beats the same sounds shifted round the film; sounds at chance do not", () => {
  const seconds = 60;
  const events = Array.from({ length: 40 }, (_, i) => ({ t: 1 + i * 1.43, w: i % 3 ? 1 : sfx.HERO.cut }));
  // (half the events carry a hit to the frame, over a bed of 3 sounds a second that ignores the picture)
  const bed = Array.from({ length: 180 }, (_, i) => 0.17 + i * 0.331);
  const on = sfx.alignment(events, [...bed, ...events.filter((_, i) => i % 2).map((e) => e.t + 0.01)], { seconds });
  assert.ok(on.designed && on.lift >= sfx.LIFT_MIN && on.p <= 0.05, JSON.stringify(on));
  const chance = sfx.alignment(events, bed, { seconds });
  assert.ok(!chance.designed, JSON.stringify(chance));
  assert.ok(Math.abs(chance.share - chance.chance) < 0.15);
  assert.equal(sfx.alignment([], bed, { seconds }), null);
  // (a hero carries more: the same hit on a cut lifts the share more than on an appearance)
  const two = [{ t: 10, w: sfx.HERO.cut }, { t: 20, w: sfx.HERO.appear }];
  assert.ok(sfx.alignment(two, [10], { seconds }).share > sfx.alignment(two, [20], { seconds }).share);
});

