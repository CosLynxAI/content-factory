// The journey a render really took (lib/journey.js): each timeline entry's medium and the renderer's verdict
// on every carried cut, read from the film's sidecar and set against the treatment's plan and THE TARGET's measured
// grammar: notes for the judge, never a send-back.
require("./_env");
const test = require("node:test");
const assert = require("node:assert/strict");
const fs = require("node:fs");
const path = require("node:path");
const fx = require("./_fixtures");
const { journeyNotes, recordedKits, entriesOf, runsOf } = require("../lib/journey");
const { COUNTS } = require("../lib/mediums");

/** A treatment whose script lines take these mediums, in order. */
const plan = (...mediums) => ({ script: mediums.map((medium, i) => ({ say: `line ${i + 1}`, medium })) });
/** A sidecar whose timeline plays these [id, start, end, medium] entries. */
const side = (entries, extra = {}) => ({ draft: false, timeline: entries.map(([id, start, end, medium]) => ({ id, start, end, ...(medium === undefined ? {} : { medium }) })), ...extra });
const PLAN = plan("footage", "map", "cutaway", "units", "map");

test("journey: the mediums the film shows, its returns and its longest run, from the timeline the renderer kept", () => {
  const sc = side([["hook", 0, 4.2, "footage"], ["route", 4.2, 9.5, "map"], ["inside", 9.5, 14, "Cutaway "], ["flash", 14, 14.3, "type"], ["share", 14, 19, "units"], ["back", 19, 23, "map"], ["loop", 23, 26, "map"]]);
  assert.deepEqual(entriesOf(sc).map((e) => [e.id, e.medium]), [["hook", "footage"], ["route", "map"], ["inside", "cutaway"], ["share", "units"], ["back", "map"], ["loop", "map"]], "in time order, the key as written in lower case; a flash under 0.5 s is a transition's own");
  const j = journeyNotes(sc, PLAN);
  assert.deepEqual(j.notes, [], "a film that moves as its plan does needs no note");
  assert.deepEqual([j.short, j.flat], [false, false]);
  assert.deepEqual(j.stats, { kits: null, drawnKits: null, tagged: true, mediums: 4, used: ["footage", "map", "cutaway", "units"], returns: 1, longest: 7, handoffs: 0, handoffMisses: 0, changesPer30: 6.9, unbuilt: 0, offPlan: 0, offKit: 0, offModel: 0, offDom: 0, engines: null });
  const slow = journeyNotes(side([["a", 0, 10, "footage"], ["b", 10, 20, "map"], ["c", 20, 30, "cutaway"], ["d", 30, 40, "units"]]), PLAN);
  assert.deepEqual([slow.flat, slow.short, slow.stats.changesPer30], [true, false, 3], "four beats in 40 s change too seldom, whatever their mediums");
  assert.ok(slow.notes[0].startsWith("the film: its picture changes 3 times every 30 s (4 timeline entries in 40.0 s)"), slow.notes.join(" | "));
  assert.deepEqual(runsOf(entriesOf(side([["a", 0, 3, "map"], ["b", 3, 6, "map"], ["c", 6, 9, ""], ["d", 9, 12, "map"]]))), [{ medium: "map", start: 0, end: 6 }, { medium: "map", start: 9, end: 12 }], "one medium in a row is one run; an entry with no medium breaks it");
});

test("journey: short and flat are measured against THE TARGET's grammar where it measures, never the house norm: one look and no cuts are right beside a target that holds them", () => {
  const { targetGrammar } = require("../lib/mediums");
  const film = (slug, looks, transitions, seconds) => {
    const dir = fx.tmp(`journey-target-${slug}`);
    fs.writeFileSync(path.join(dir, "breakdown.json"), JSON.stringify({ look: { hz: 4, at: [], sigs: Object.fromEntries(Array.from({ length: looks }, (_, k) => [k, {}])) } }));
    // (a real print of a still picture, its seconds and transitions set: the version is the print's own)
    const still = require("../lib/motionPrint").printFrames(Array.from({ length: 8 }, () => new Uint8Array(256).fill(100)), 16, 16);
    fs.writeFileSync(path.join(dir, "motion.json"), JSON.stringify({ ...still, seconds, transitions: Array.from({ length: transitions }, (_, k) => ({ t: k, kind: "cut" })) }));
    return { slug, dir };
  };
  const polar = targetGrammar([film("polar", 2, 0, 61)]);
  assert.deepEqual([polar.kinds, polar.changesPer30, polar.counts.minMediums, polar.counts.minChangesPer30], [[1, 1], [0, 0], 1, 0], "a film of 1-2 looks holds one; no transition, no floor");
  const slow = journeyNotes(side([["a", 0, 10, "screen"], ["b", 10, 20, "screen"], ["c", 20, 40, "screen"]]), PLAN, { grammar: polar });
  assert.deepEqual([slow.flat, slow.short], [false, false], "one held look, as the target holds it");
  const fast = targetGrammar([film("fast", 6, 20, 30)]);
  assert.equal(fast.counts.minChangesPer30, 15, "three quarters of the target's slowest");
  const quick = journeyNotes(side([["a", 0, 3, "footage"], ["b", 3, 6, "map"], ["c", 6, 9, "cutaway"], ["d", 9, 12, "units"]]), PLAN, { grammar: fast });
  assert.deepEqual([quick.flat, quick.stats.changesPer30], [true, 10], "10 changes every 30 s where the target makes 20");
  assert.match(quick.notes.join(" | "), /THE TARGET's picture \(fast 20\) changes 20-20 times every 30 s/);
  assert.equal(targetGrammar([]), null, "no target film: the house norms hold, as advice");
  // THE TARGET by default: the owner's examples
  const examples = require("../lib/examples");
  const dir = path.join(require("../lib/util/paths").STATE_DIR, "makes", "journey-target");
  const entry = (slug, key, looks) => {
    const at = examples.folderOf({ key });
    fs.mkdirSync(at, { recursive: true });
    for (const f of ["breakdown.json", "motion.json"]) fs.copyFileSync(path.join(film(slug, looks, 0, 60).dir, f), path.join(at, f));
    return { slug, key };
  };
  fs.mkdirSync(path.join(dir, "examples"), { recursive: true });
  fs.writeFileSync(path.join(dir, "examples", "examples.json"), JSON.stringify({ examples: [entry("example-1", "k1", 2)] }));
  const was = process.env.FACTORY_CAMPAIGN;
  process.env.FACTORY_CAMPAIGN = JSON.stringify({ dir });
  try {
    assert.deepEqual(targetGrammar().films.map((f) => f.slug), ["example-1"], "the owner's example is the target");
  } finally {
    if (was === undefined) delete process.env.FACTORY_CAMPAIGN; else process.env.FACTORY_CAMPAIGN = was;
  }
});

test("journey: a film in one kind of picture where its plan moves is short; a planned medium never shown is a note; how long a picture holds and whether it returns are the idea's", () => {
  const one = journeyNotes(side([["a", 0, 10, "map"], ["b", 10, 20, "map"], ["c", 20, 26, "map"]]), PLAN);
  assert.equal(one.short, true);
  assert.equal(one.notes[0], "the film: it shows 1 kind of picture (map), where its treatment moves through 4 (footage, map, cutaway and units): build each line in the medium its job takes, every cut carrying the object across");
  assert.ok(!one.notes.some((n) => /never appear/.test(n)), "a short film is told once, not medium by medium");
  const two = journeyNotes(side([["a", 0, 10, "map"], ["b", 10, 20, "cutaway"], ["c", 20, 26, "map"]]), PLAN);
  assert.equal(two.short, true, "two kinds of picture where the plan moves through four: it collapsed");
  const most = journeyNotes(side([["a", 0, 10, "map"], ["b", 10, 20, "cutaway"], ["c", 20, 26, "footage"]]), PLAN);
  assert.equal(most.short, false, "three of the plan's four kinds of picture are enough; the missing one is a note");
  assert.ok(most.notes.some((n) => /never appear/.test(n)), most.notes.join(" | "));
  assert.equal(COUNTS.minMediums, 2);

  const three = journeyNotes(side([["a", 0, 5, "footage"], ["b", 5, 10, "map"], ["c", 10, 15, "cutaway"], ["d", 15, 20, "chart"]]), PLAN);
  assert.equal(three.short, false, "four kinds of picture are enough, whichever they are");
  assert.ok(three.notes.includes("the film: the treatment's units (line 4) never appears in its timeline"), three.notes.join(" | "));
  assert.ok(!three.notes.some((n) => /comes back/.test(n)), "a return is the idea's call");

  const long = journeyNotes(side([["a", 0, 4, "footage"], ["b", 4, 12, "map"], ["c", 12, 22, "map"], ["d", 22, 26, "cutaway"], ["e", 26, 30, "units"], ["f", 30, 33, "footage"]]), PLAN);
  assert.ok(!long.notes.some((n) => /stays in one medium/.test(n)), "how long one picture holds is the idea's");
});

test("journey: a timeline that names no medium says so once; an entry with none or an unknown one is named; with no plan there is nothing to hold it to", () => {
  const none = journeyNotes(side([["a", 0, 3], ["b", 3, 6], ["c", 6, 9], ["d", 9, 12]]), PLAN);
  assert.deepEqual(none.notes, ["the film: no timeline entry names its medium ({ medium: 'map' } on each entry in src/timeline.ts, the one its line takes in THE PLAN): the factory cannot see its journey across mediums"]);
  assert.deepEqual([none.short, none.stats.tagged], [false, false], "a journey it cannot see never sends the film back");
  assert.deepEqual(journeyNotes(side([["a", 0, 10], ["b", 10, 20]]), null).notes, [], "no plan, nothing to hold it to (not even its pace)");
  const some = journeyNotes(side([["a", 0, 5, "footage"], ["b", 5, 10], ["c", 10, 15, "Diagram"], ["d", 15, 20, "map"], ["e", 20, 25, "units"], ["f", 25, 30, "footage"]]), PLAN);
  assert.ok(some.notes.includes("the film: 1 timeline entry names no medium (b): give each the medium its line takes"), some.notes.join(" | "));
  assert.ok(some.notes.some((n) => n.startsWith("the film: an entry's medium is not one the factory knows (c: \"diagram\"): name each as THE PLAN does (footage, photo, page,")));
});

test("journey: every carried cut the renderer checked and found off its mark is a note at its second", () => {
  const handoffs = [
    { id: "hook>route", t: 4.2, ok: true, misses: [] },
    { id: "route>inside", t: 9.5, ok: false, misses: ["the centres are 64 px apart (at most 30): out [540, 700], in [604, 700]"] },
    { id: "inside>share", t: 14, ok: false },
    { id: 7, t: 1, ok: false },
  ];
  const j = journeyNotes(side([["hook", 0, 4.2, "footage"], ["route", 4.2, 9.5, "map"], ["inside", 9.5, 14, "cutaway"], ["share", 14, 19, "units"], ["back", 19, 23, "map"], ["loop", 23, 26, "map"]], { handoffs }), PLAN);
  assert.deepEqual(j.notes, [
    "9 s: the carried cut route>inside misses its mark: the centres are 64 px apart (at most 30): out [540, 700], in [604, 700]",
    "14 s: the carried cut inside>share misses its mark: the two sides do not meet",
  ]);
  assert.deepEqual([j.stats.handoffs, j.stats.handoffMisses], [3, 2]);
  assert.deepEqual(journeyNotes({ handoffs }, PLAN).notes.length, 2, "a sidecar with no timeline still reports its cuts");
});

test("measured film: the journey's notes go with a pass, timed ones in time order, and a short journey is evidence for the judge, never a forced pass", { skip: !(fx.hasFfmpeg && fx.hasFfprobe), timeout: 60000 }, () => {
  const { measureFilm } = require("../lib/filmMeasure");
  const film = path.join(fx.tmp("film-journey"), "hero.muted.mp4");
  fx.makeVideo(film, { size: "108x192", seconds: 4 });
  fs.writeFileSync(`${film}.json`, JSON.stringify(side([["a", 0, 2, "map"], ["b", 2, 4, "map"]], { handoffs: [{ id: "a>b", t: 2, ok: false, misses: ["nothing carried"] }] })));
  const m = measureFilm(film, { treatment: PLAN });
  assert.deepEqual([m.journey.short, m.journey.mediums, m.journey.handoffMisses], [true, 1, 1]);
  assert.ok(m.cueNotes.some((n) => n.startsWith("the film: it shows 1 kind of picture (map), where its treatment moves through 4")), m.cueNotes.join(" | "));
  assert.ok(m.cueNotes.includes("2 s: the carried cut a>b misses its mark: nothing carried"));
  assert.ok(!m.notes.some((n) => /kind of picture|carried cut/.test(n)), "never a measured second that forces the audit pass");
  assert.equal(measureFilm(film).journey.short, false, "no treatment, no plan to hold the film to");
});

test("measured film: each line's seconds come from the workspace's audio.json, and a line drawn without its planned medium's kit is a note for the review", { skip: !(fx.hasFfmpeg && fx.hasFfprobe), timeout: 60000 }, () => {
  const { measureFilm } = require("../lib/filmMeasure");
  const ws = fx.tmp("film-off-plan");
  const film = path.join(ws, "out", "hero.muted.mp4");
  fs.mkdirSync(path.dirname(film), { recursive: true });
  fx.makeVideo(film, { size: "108x192", seconds: 4 });
  fs.mkdirSync(path.join(ws, "src/scenes"), { recursive: true });
  fs.mkdirSync(path.join(ws, "public/data"), { recursive: true });
  // (a scene drawn with its own helpers, none of the map kit; and one that draws the map with GeoMap)
  fs.writeFileSync(path.join(ws, "src/scenes/own.ts"), "import { pin } from './own-kit';\nexport default class Own { draw(c) { pin(c); } }\n");
  fs.writeFileSync(path.join(ws, "src/scenes/route.ts"), "import { GeoMap } from '../engine/graphics';\nexport default class Route { draw(c) { new GeoMap(c); } }\n");
  fs.writeFileSync(path.join(ws, "public/data/audio.json"), JSON.stringify({ sections: [{ name: "s2", start: 2, end: 4 }, { name: "s1", start: 0, end: 2 }] }));
  const timeline = (second) => side([["a", 0, 2, "type"], ["b", 2, 4, "map"]]).timeline.map((e, i) => ({ ...e, scene: i ? second : "own.ts" }));
  fs.writeFileSync(`${film}.json`, JSON.stringify({ draft: false, timeline: timeline("route.ts") }));
  const m = measureFilm(film, { treatment: plan("map", "map") });
  assert.equal(m.journey.unbuilt, 0, "line 1, labelled type, is drawn without the map kit its plan names: a note, never a declared-not-built entry");
  assert.ok(m.cueNotes.some((n) => n.startsWith("0-2 s: line 1 is planned in map, and its scene (own.ts) draws it with none of that medium's kit (GeoMap or MapCam)")), m.cueNotes.join(" | "));
  fs.writeFileSync(`${film}.json`, JSON.stringify({ draft: false, timeline: timeline("route.ts").map((e) => ({ ...e, scene: "route.ts" })) }));
  assert.ok(!measureFilm(film, { treatment: plan("map", "map") }).cueNotes.some((n) => / is planned in /.test(n)), "both lines drawn with the map kit");
});

test("journey: an entry whose scene uses none of its medium's kit is declared, not built, and shows no kind of picture; a HyperFrames beat or an unknown scene is taken as declared", () => {
  const t = plan("3d", "3d", "chart", "map", "units");
  const sc = side([["shelf", 0, 6, "3d"], ["closed", 6, 12, "3d"], ["bars", 12, 18, "chart"], ["route", 18, 24, "map"], ["share", 24, 30, "units"]]);
  const kit = { shelf: { file: "shelf.ts", kit: ["chart"], three: false, hf: false, media: false }, closed: { file: "closed.ts", kit: [], three: false, hf: false, media: false }, bars: { file: "bars.ts", kit: ["chart"], three: false, hf: false, media: false }, route: { file: "hfbeat.ts", kit: [], three: false, hf: true, media: false } };
  const j = journeyNotes(sc, t, { scenes: (id) => kit[id] || null });
  assert.equal(j.stats.unbuilt, 2);
  assert.deepEqual(j.stats.used, ["chart", "map", "units"], "the two 3d entries show no kind of picture");
  const note = j.notes.find((n) => n.startsWith("the film: declared, not built: "));
  assert.ok(note && note.includes('say "3d", but their scenes (shelf.ts, closed.ts) use none of its kit (Stage, World, Cutaway or a three.js mesh)') && note.endsWith("they do not count as that medium; build each in its medium, or name the medium it is"), j.notes.join(" | "));
  const built = journeyNotes(sc, t, { scenes: (id) => (id === "closed" || id === "shelf" ? { file: "x.ts", kit: [], three: true, hf: false, media: false } : kit[id] || null) });
  assert.equal(built.stats.unbuilt, 0, "a three.js world of its own is 3D");
  assert.equal(journeyNotes(sc, t).stats.unbuilt, 0, "no scenes to read: every medium as declared");
});

test("journey: each planned line against what draws in its seconds: a line its scenes draw with none of its medium's kit is a note (evidence, never a send-back), whatever its entries declare; a HyperFrames beat, an unknown scene or a medium the kit takes as declared is not", () => {
  // (the battery reel: lines planned in 3D drawn by scenes that share one private helper, labelled what the kit takes as declared)
  const t = plan("photo", "3d", "map", "3d", "type");
  const lines = [[0, 4], [4, 9], [9, 14], [14, 19], [19, 24]].map(([start, end]) => ({ start, end }));
  const sc = side([["hook", 0, 4, "photo"], ["shelf", 4, 9, "chart"], ["route", 9, 14, "map"], ["rebuild", 14, 19, "type"], ["close", 19, 24, "type"]]);
  const own = (file) => ({ file, kit: [], three: false, hf: false, media: false });
  const kit = { hook: { ...own("hook.ts"), media: true }, shelf: own("shelf.ts"), route: { ...own("route.ts"), kit: ["map"] }, rebuild: own("rebuild.ts"), close: own("close.ts") };
  const j = journeyNotes(sc, t, { scenes: (id) => kit[id], lines });
  assert.equal(j.stats.offPlan, 2);
  assert.deepEqual(j.notes.filter((n) => / is planned in /.test(n)).map((n) => n.split(":")[0]), ["4-9 s", "14-19 s"]);
  assert.ok(j.notes.some((n) => n.startsWith("4-9 s: line 2 is planned in 3d, and its scene (shelf.ts) draws it with none of that medium's kit (Stage, World, Cutaway or a three.js mesh): if the line is weaker for it, THE MEDIUMS' 3d kit is Stage, World and its materials")), j.notes.join(" | "));
  // a three.js world of its own, a HyperFrames beat's frames, or a scene the render did not record: no claim
  const built = journeyNotes(sc, t, { scenes: (id) => (id === "shelf" ? { ...own("shelf.ts"), three: true } : id === "rebuild" ? { ...own("rebuild.ts"), hf: true } : kit[id]), lines });
  assert.equal(built.stats.offPlan, 0);
  assert.equal(journeyNotes(sc, t, { scenes: (id) => (id === "shelf" || id === "rebuild" ? null : kit[id]), lines }).stats.offPlan, 0);
  // no line seconds (an older workspace) or no scenes: nothing to hold the lines to
  assert.equal(journeyNotes(sc, t, { scenes: (id) => kit[id] }).stats.offPlan, 0);
  assert.equal(journeyNotes(sc, t, { lines }).stats.offPlan, 0);
  // an objects line draws the story's own things (a lipstick, a loaf), which no kit holds for every subject: as declared
  const things = journeyNotes(side([["hook", 0, 4, "photo"], ["shelf", 4, 9, "objects"]]), plan("photo", "objects"), { scenes: (id) => kit[id], lines });
  assert.deepEqual([things.stats.offPlan, things.stats.unbuilt], [0, 0]);
  // a line planned as a photo is held to it only when it has material of its own: a search that found nothing is drawn in code
  const drawn = { ...kit, hook: own("hook.ts") };
  assert.equal(journeyNotes(sc, t, { scenes: (id) => drawn[id], lines }).stats.offPlan, 3);
  assert.equal(journeyNotes(sc, t, { scenes: (id) => drawn[id], lines, material: (n) => n !== 1 }).stats.offPlan, 2);
  const { ownMaterial } = require("../lib/director");
  const sb = { scenes: [{ visual: { use: "post-video" } }, { visual: { use: "web: a phone ringing" } }, { visual: { use: "cutout: a phone" } }, { visual: { use: "web: a bank" } }] };
  const assets = [{ id: "post-video" }, { id: "scout-1", line: 2 }, { id: "scout-2", line: 3 }, { id: "scout-3", line: 14 }];
  assert.deepEqual([1, 2, 3, 4].map((n) => ownMaterial(sb, assets, n)), [true, true, true, false], "what the scout kept for line 14 is line 14's");
});

test("journey: a line the plan hands a real 3D model is built on it: a scene in its seconds that never loads the file is a note, unless a swap says why", () => {
  const { modelAt } = require("../lib/director");
  const assets = [{ id: "scout-1", file: "/job/assets/scout/watch.glb", line: 2 }, { id: "scout-2", file: "/job/assets/scout/watch.jpg", line: 2 }];
  assert.deepEqual(assets.map(modelAt), ["media/scout-1.glb", null], "a model is named by the file the workspace serves; a photo is no model");
  const t = plan("photo", "cutaway");
  const lines = [{ start: 0, end: 4 }, { start: 4, end: 9 }];
  const sc = side([["hook", 0, 4, "photo"], ["inside", 4, 9, "cutaway"]]);
  const scene = (code) => (id) => ({ file: `${id}.ts`, kit: id === "inside" ? ["cutaway"] : [], three: id === "inside", hf: false, media: id === "hook", code: id === "inside" ? code : "" });
  const models = [{ line: 2, file: "scout-1.glb" }];
  const primitives = journeyNotes(sc, t, { scenes: scene("new Cutaway({ parts: [] })"), lines, models });
  assert.equal(primitives.stats.offModel, 1);
  assert.ok(primitives.notes.includes("4-9 s: line 2's plan hands it the real 3D model of the thing (media/scout-1.glb), and its scene (inside.ts) never loads it: build the line on it (loadModel, its parts its own nodes: read its report with render.ts model), or say in out/treatment.md why it is swapped"), primitives.notes.join(" | "));
  assert.equal(journeyNotes(sc, t, { scenes: scene("await loadModel('media/scout-1.glb', r)"), lines, models }).stats.offModel, 0, "built on it");
  assert.equal(journeyNotes(sc, t, { scenes: scene('const oldAsset = "scout-1.glb"'), lines, models }).stats.offModel, 1, "a dead string naming the model is not a load");
  const swapped = journeyNotes(sc, t, { scenes: scene(""), lines, models, swaps: [{ line: 2, text: "the scan is a shell: built from primitives" }] });
  assert.deepEqual([swapped.stats.offModel, swapped.notes.some((n) => /hands it the real 3D model/.test(n))], [1, false], "a declared swap is counted, never noted");
  assert.equal(journeyNotes(sc, t, { scenes: () => null, lines, models }).stats.offModel, 0, "scenes it cannot read: no claim");
});

test("journey: a line planned in a board kit is held to that kit: its seconds call what the kit's example calls, or out/steal.md says which kit it was built in instead and why, and the build shows it; else a note (evidence), and the medium's note is not said again", () => {
  const t = { script: [{ say: "a", kit: "map", medium: "map" }, { say: "b", kit: "count", medium: "units" }, { say: "c", kit: "ink-linocut", medium: "sketch" }] };
  const lines = [[0, 4], [4, 9], [9, 14]].map(([start, end]) => ({ start, end }));
  const sc = side([["route", 0, 4, "map"], ["share", 4, 9, "units"], ["print", 9, 14, "sketch"]]);
  const own = (file, kit = []) => ({ file, kit, three: false, hf: false, media: false });
  const kit = { route: own("route.ts", ["map"]), share: own("share.ts"), print: own("print.ts", ["ink"]) };
  const j = journeyNotes(sc, t, { scenes: (id) => kit[id], lines });
  assert.deepEqual([j.stats.offKit, j.stats.offPlan], [1, 0], "the units line is held to its kit alone");
  assert.ok(j.notes.includes("4-9 s: line 2 is planned in the count kit, its scene (share.ts) calls none of it (rolling figure, count objects), and out/steal.md records no kit it was built in instead, or why"), j.notes.join(" | "));
  const swapped = (rec, calls) => journeyNotes(sc, t, { scenes: (id) => (id === "share" ? own("share.ts", calls) : kit[id]), lines, recorded: recordedKits(rec) });
  assert.equal(swapped("2. refs/line-2-x.jpg | works: w | differently: d | kit: charts, a bar reads the share faster", ["chart"]).stats.offKit, 0, "a swap said and shown is the agent's call");
  assert.match(swapped("2. x | kit: charts", ["chart"]).notes.join(" | "), /out\/steal\.md names charts instead with no reason/);
  assert.match(swapped("2. x | kit: count", []).notes.join(" | "), /though out\/steal\.md says it was built in count/);
  assert.match(swapped("2. x | kit: charts, a bar reads better", []).notes.join(" | "), /out\/steal\.md says charts \(a bar reads better\), which its scenes do not call either/);
  // (a custom look with a reason in steal.md alone is held to the plan: only a declared SWAP passes)
  const custom = (swaps = []) => journeyNotes(sc, t, { scenes: (id) => (id === "share" ? own("share.ts") : kit[id]), lines, recorded: recordedKits("2. x | kit: custom: torn newsprint, the story is a paper"), swaps });
  assert.deepEqual([custom().stats.offKit, custom().exit.map((x) => x.kind)], [1, ["template"]], "a custom look said with why is no swap");
  assert.deepEqual(custom([{ line: 2, text: "the story is a paper" }]).exit, [], "a declared SWAP passes");
  assert.deepEqual(recordedKits("1. a | kit: ink-linocut\nnot a line | kit: map\n3. c | works: w"), { 1: { kit: "ink-linocut", why: "" } });
  // (markdown around the label or the id is part of neither)
  assert.deepEqual(recordedKits("1. a | **kit:** `chart`, a bar reads better\n2. b | **kit**: `custom: torn newsprint`"), { 1: { kit: "chart", why: "a bar reads better" }, 2: { kit: "custom: torn newsprint", why: "" } });
});

test("journey: carried cuts the render never checked are a note; the joins are no count (lib/cuts.js measures them)", () => {
  const cut = (medium, kind, carry = "the phone") => ({ say: "x", medium, change: { kind, carry } });
  const t = { script: [{ say: "x", medium: "map" }, cut("chart", "down"), cut("units", "relook"), cut("map", "next"), cut("chart", "apart")] };
  const sc = (extra) => side([["a", 0, 5, "map"], ["b", 5, 10, "chart"], ["c", 10, 15, "units"], ["d", 15, 20, "map"], ["e", 20, 25, "chart"]], extra);
  const none = journeyNotes(sc({ motionEvents: [], handoffs: [] }), t);
  assert.ok(none.notes.some((n) => n.startsWith("the film: its plan carries something across 4 cuts (lines 2, 3, 4 and 5), and the render checked no hand-off")), none.notes.join(" | "));
  assert.ok(!none.notes.some((n) => /plan designs/.test(n)) && none.undesigned === undefined && none.stats.designed === undefined, "no count of designed transitions is left here");
  const some = journeyNotes(sc({ motionEvents: [{ k: "seam", t: 5 }], handoffs: [{ id: "a>b", t: 5, ok: true }] }), t, { print: { transitions: [{ t: 10.1, kind: "blend" }] } });
  assert.ok(!some.notes.some((n) => /checked no hand-off/.test(n)), some.notes.join(" | "));
});

test("journey: which engine draws each entry is the ledger's, read only when every entry's scene is known; one engine alone is the film agent's choice", () => {
  const sc = side([["a", 0, 5, "map"], ["b", 5, 10, "chart"], ["c", 10, 15, "type"], ["d", 15, 20, "map"]]);
  const t = plan("map", "chart", "type", "map");
  const scene = (hf) => (id) => ({ file: id + ".ts", kit: ["map", "chart"], three: false, hf: hf(id), media: false });
  const kitOnly = journeyNotes(sc, t, { scenes: scene(() => false) });
  assert.deepEqual([kitOnly.oneEngine, kitOnly.stats.engines], [undefined, { kit: 4, hf: 0 }]);
  assert.ok(!kitOnly.notes.some((n) => /engine/.test(n)), kitOnly.notes.join(" | "));
  assert.deepEqual(journeyNotes(sc, t, { scenes: scene((id) => id === "c") }).stats.engines, { kit: 3, hf: 1 });
  assert.equal(journeyNotes(sc, t, { scenes: (id) => (id === "a" ? null : scene(() => false)(id)) }).stats.engines, null, "a scene the render did not record");
});

test("journey: a plan of many board kits (kits and layers) drawn in a few has collapsed: a note, and the kits planned and drawn for the ledger", () => {
  const kits = require("../lib/kits");
  const t = { script: [{ kit: "charts", layers: ["flows"] }, { kit: "map" }, { kit: "network" }, { kit: "charts" }].map((l, i) => ({ say: `line ${i + 1}`, medium: kits.mediumOf(l.kit), ...l })) };
  const sc = side([["a", 0, 10, "chart"], ["b", 10, 20, "map"], ["c", 20, 30, "chart"]]);
  const scenes = (id) => ({ file: `${id}.ts`, kit: id === "b" ? ["map"] : ["chart"], hf: false });
  const j = journeyNotes(sc, t, { scenes });
  assert.deepEqual(j.stats.kits, { planned: 4, drawn: 2 });
  assert.deepEqual(j.stats.drawnKits, ["charts", "map"], "the kits drawn by name, for usage.json's built kits");
  assert.ok(j.notes[0].startsWith("the film: its plan builds in 4 kits (charts, flows, map and network) and its scenes draw 2 of them (charts and map)"), j.notes.join(" | "));
  const all = journeyNotes(sc, t, { scenes: (id) => ({ file: `${id}.ts`, kit: ["chart", "flows", "map", "network"], hf: false }) });
  assert.ok(!all.notes.some((n) => /collapsed/.test(n)), "every planned kit drawn: no note");
  assert.equal(journeyNotes(sc, t).stats.kits, null, "no scenes known: nothing counted");
});

test("kits: a variant example (re-exported or extended) is held to what its base example calls, the rig and real models included", () => {
  const kits = require("../lib/kits");
  assert.ok(kits.keysOf("drawing").includes("machine rig"), "drawing");
  assert.ok(kits.keysOf("plot").includes("plotter type"), "example-plot extends example-plotter");
  assert.ok(kits.keysOf("ascii-relook").includes("ascii"));
  assert.equal(kits.mediumOf("formula"), "chart");
  assert.match(kits.mediumOf("hyperframes"), /^any /);
});

test("journey: a line the plan hands the product's own screen to rebuild in HyperFrames is a note when its seconds play no beat, unless a swap says why", () => {
  const t = plan("photo", "screen");
  const lines = [{ start: 0, end: 4 }, { start: 4, end: 9 }];
  const sc = side([["hook", 0, 4, "photo"], ["app", 4, 9, "screen"]]);
  const scene = (hf) => (id) => ({ file: `${id}.ts`, kit: [], three: false, hf: hf && id === "app", media: false, code: "" });
  const doms = [{ line: 2, id: "app", components: [{ id: "form-2", role: "form", text: "Ask" }] }];
  const drawn = journeyNotes(sc, t, { scenes: scene(false), lines, doms });
  assert.equal(drawn.stats.offDom, 1);
  assert.ok(drawn.notes.some((n) => /^4-9 s: line 2 shows the product's own screen, and its plan hands it the page its capture saved \(public\/dom\/app\/\) to rebuild live as a HyperFrames beat, and its scene \(app\.ts\) plays none/.test(n)), drawn.notes.join(" | "));
  assert.equal(journeyNotes(sc, t, { scenes: scene(true), lines, doms }).stats.offDom, 0, "a beat plays there");
  const swapped = journeyNotes(sc, t, { scenes: scene(false), lines, doms, swaps: [{ line: 2, text: "the real recording shows the click" }] });
  assert.deepEqual([swapped.stats.offDom, swapped.notes.some((n) => /rebuild live as a HyperFrames beat/.test(n))], [1, false], "a declared swap is counted, never noted");
  assert.equal(journeyNotes(sc, t, { scenes: () => null, lines, doms }).stats.offDom, 0, "scenes it cannot read: no claim");
});

test("journey: a build that hand-writes its canvas over 16 planned kits is counted off its kits, never sent back; a declared swap is counted too", () => {
  const kits = require("../lib/kits");
  // (16 lines, each in its own board kit, every scene a hand-written canvas calling none of them)
  const chosen = [...new Map(kits.catalog().filter((k) => k.example && kits.keysOf(k.id).length).map((k) => [k.example, k])).values()].slice(0, 16);
  assert.equal(chosen.length, 16);
  const t = { script: chosen.map((k, i) => ({ say: `line ${i + 1}`, kit: k.id, medium: k.medium })) };
  const lines = chosen.map((_, i) => ({ start: i * 3, end: i * 3 + 3 }));
  const sc = side(chosen.map((_, i) => [`s${i + 1}`, i * 3, i * 3 + 3, undefined]));
  const canvas = () => ({ file: "reel.ts", kit: [], three: false, hf: false, media: false, code: "ctx.fillRect(0, 0, w, h)" });
  const j = journeyNotes(sc, t, { scenes: canvas, lines });
  assert.deepEqual([j.stats.kits, j.stats.offKit], [{ planned: 16, drawn: 0 }, 16]);
  assert.ok(j.exit.every((x) => x.kind === "template"), "notes for the judges, never a turn of their own");
  const swapped = journeyNotes(sc, t, { scenes: canvas, lines, swaps: [{ line: 1, text: "torn paper beats it" }] });
  assert.equal(swapped.stats.offKit, 16);
});
