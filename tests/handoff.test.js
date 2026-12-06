// What the film's code draws against what its plan and its notes say (lib/lookprint.js: free checks, cue notes for the
// next pass, never a gate), and how near its look sits to the engine's seed and the last reels'.
const { withConfig } = require("./_env");
const config = require("../config");
const test = require("node:test");
const assert = require("node:assert/strict");
const fs = require("node:fs");
const path = require("node:path");
const fx = require("./_fixtures");
const lookprint = require("../lib/lookprint");
const { journeyNotes } = require("../lib/journey");

/** A workspace with these scene files and a timeline that plays the first `played` of them. */
function workspace(scenes, played = Object.keys(scenes)) {
  const ws = fx.tmp("handoff");
  fs.mkdirSync(path.join(ws, "src/scenes"), { recursive: true });
  for (const [name, src] of Object.entries(scenes)) fs.writeFileSync(path.join(ws, "src/scenes", name), src);
  fs.writeFileSync(path.join(ws, "src/timeline.ts"), `export const TIMELINE = [${played.map((n) => `{ scene: '${n.replace(/\.ts$/, "")}' }`).join(", ")}];\n`);
  return ws;
}

const POUR = [
  "// a Swarm: each point one viewer",
  "import { Swarm, swarmAt, drawStatement, type Pt } from '../engine/graphics';",
  "import type { Scene } from '../engine/scene';",
  "import * as kit from '../engine/kit';",
  "void Swarm; void swarmAt;",
  "export function draw(c: any, p: Pt) { drawStatement(c, { text: 'RECOMMENDABLE' }); kit.grid(c); }",
].join("\n");

test("handoff: an engine import a played scene never draws with (none, or only `void`) is a silent swap; a type import, a used one and a scene the film does not play are not", () => {
  const ws = workspace({ "1-pour.ts": POUR, "2-left.ts": "import { Chart } from '../engine/graphics';\n" }, ["1-pour.ts"]);
  assert.deepEqual(lookprint.droppedImports(ws), [{ file: "1-pour.ts", names: ["Swarm", "swarmAt"] }]);
  const notes = lookprint.handoffNotes(ws);
  assert.equal(notes.length, 1, notes.join(" | "));
  assert.match(notes[0], /^src\/scenes\/1-pour\.ts imports Swarm, swarmAt from the engine and never draws with them: .*declare the swap in out\/treatment\.md \("SWAP line <n>: <planned> -> <drawn>: <why>"\)$/);
});

test("handoff: a declared swap is said, so it gets no note; one line of out/treatment.md each, Markdown around it aside", () => {
  const said = "## Review pass 1\n- **SWAP line 1**: the swarm (Swarm) -> a grid of phones: the render time\nSWAP line 7: pip tiles -> a bar: no time\nswapped line 3 without the form";
  assert.deepEqual(lookprint.swapsOf(said), [{ line: 1, text: "the swarm (Swarm) -> a grid of phones: the render time" }, { line: 7, text: "pip tiles -> a bar: no time" }]);
  const ws = workspace({ "1-pour.ts": POUR });
  const notes = lookprint.handoffNotes(ws, said);
  assert.ok(notes.some((n) => /imports swarmAt from the engine and never draws with it:/.test(n)), notes.join(" | "));
  assert.ok(!notes.some((n) => /\bSwarm\b/.test(n)), "the swap names Swarm");
});

test("handoff: what the notes say is gone and a played scene still draws is a note; a word the scenes never draw, or a line that removes nothing, is not", () => {
  const ws = workspace({ "1-pour.ts": POUR });
  const notes = "Lines 3 and 8: the invented RECOMMENDABLE switch is gone, a status now\nThe ALPHA tag is removed\nThe RECOMMENDABLE badge stays\nFIXED: the \"grid of phones\" was dropped";
  assert.deepEqual(lookprint.stillDrawn(ws, notes).map((g) => [g.word, g.file]), [["RECOMMENDABLE", "1-pour.ts"]]);
  assert.ok(lookprint.handoffNotes(ws, notes).includes('out/treatment.md says "Lines 3 and 8: the invented RECOMMENDABLE switch is gone, a status now", and src/scenes/1-pour.ts still draws "RECOMMENDABLE": check the film against the notes'));
  // (a quoted phrase is found in any case; an upper-case word only as written)
  const lower = workspace({ "a.ts": "export const s = ['the Grid of Phones', 'fixed'];\n" });
  assert.deepEqual(lookprint.stillDrawn(lower, notes).map((g) => g.word), ["grid of phones"]);
});

test("handoff: a line whose swap out/treatment.md declares keeps its count in the journey and gets no note", () => {
  const t = { script: [{ medium: "photo" }, { medium: "3d" }] };
  const lines = [{ start: 0, end: 4 }, { start: 4, end: 9 }];
  const sc = { timeline: [{ id: "hook", start: 0, end: 4, medium: "photo" }, { id: "shelf", start: 4, end: 9, medium: "3d" }] };
  const own = (file, media = false) => ({ file, kit: [], three: false, hf: false, media });
  const scenes = (id) => (id === "hook" ? own("hook.ts", true) : own("shelf.ts"));
  const silent = journeyNotes(sc, t, { scenes, lines });
  assert.equal(silent.stats.offPlan, 1);
  assert.ok(silent.notes.some((n) => n.startsWith("4-9 s: line 2 is planned in 3d")), silent.notes.join(" | "));
  const said = journeyNotes(sc, t, { scenes, lines, swaps: [{ line: 2, text: "the 3D shelf -> a flat drawing: time" }] });
  assert.equal(said.stats.offPlan, 1, "still counted");
  assert.ok(!said.notes.some((n) => / is planned in /.test(n)), said.notes.join(" | "));
});

test("near look: a look kept at the engine's seed, or beside a recent reel's, is a note; one of its own, or the measure off, is not", () => {
  const seed = fs.readFileSync(lookprint.SEED_LOOK, "utf8");
  const s = lookprint.readPalette(seed), st = lookprint.readType(seed);
  assert.ok(s.ink && s.bone && st.key && st.claim && st.label, "the seed sets the roles the measure reads");
  // (the seed's own tells are gone: no cream paper, no italic serif key word)
  assert.ok(lookprint.rgbDistance(s.bone, "#F4F1EA") > 24 && lookprint.rgbDistance(s.bone, "#EEE9DF") > 24);
  assert.doesNotMatch(st.key, /italic/i);
  const look = (ink, bone, key, claim) => `export const PALETTE = { ink: '${ink}', bone: '${bone}', signal: '#D8FF3C' };\nexport const TYPE = { key: '${key}', claim: '${claim}', label: 'Gaegu-400' };\n`;
  const keptLook = look("#0D0F11", "#D5DAD0", "Gloock", st.claim);
  const kitOf = (palette) => ({ "channel.brand": { ...config.channel.brand, palette } });
  const kept = withConfig(kitOf([]), () => lookprint.nearLookNotes(keptLook, { seed, near: 24 }));
  assert.equal(kept.length, 1);
  assert.match(kept[0], /^the film: its look is src\/look\.ts's seed, kept rather than chosen: its ground #0D0F11 \(#0A0A0B\) and paper #D5DAD0 \(#D8DCD3\) sit within a hair of the seed's; TYPE claim is the seed's own face\./);
  // (a ground the brand kit owns is its world, never kept by habit: the note names only the paper)
  const branded = withConfig(kitOf([{ hex: "#0E1116", role: "ground" }]), () => lookprint.nearLookNotes(keptLook, { seed, near: 24 }));
  assert.match(branded[0], /kept rather than chosen: its paper #D5DAD0 \(#D8DCD3\) sits within a hair of the seed's;/);
  const own = look("#2B0F3A", "#F7D9A8", "Gloock", "Anton");
  assert.deepEqual(lookprint.nearLookNotes(own, { seed, near: 24 }), []);
  const recents = [{ title: "the reach reel", palette: { ink: "#2A0E39", bone: "#FFFFFF" }, fonts: ["Anton", "Gaegu-400"] }, { title: "far", palette: { ink: "#FFFFFF", bone: "#000000" }, fonts: [] }];
  const beside = lookprint.nearLookNotes(own, { seed, near: 24, recents });
  assert.equal(beside.length, 1);
  assert.match(beside[0], /^the film: its ground, paper and faces sit beside the channel's recent reels': "the reach reel" \(ground #2B0F3A \(#2A0E39\); Anton, Gaegu-400\);/);
  assert.match(beside[0], /write in out\/chosen\.md why this look returns/, "a reason asked for, never 'the choice is yours'");
  assert.deepEqual(lookprint.nearLookNotes(look("#0A0A0B", s.bone, st.key, st.claim), { seed, near: 0 }), [], "0 = off");
  // (a text-tier face is the channel's voice: sharing it with a recent reel is never a kept look)
  const voice = look("#2B0F3A", "#F7D9A8", "Gloock", "MonaSans-1000-700");
  assert.deepEqual(lookprint.nearLookNotes(voice, { seed, near: 24, recents: [{ title: "last", palette: { ink: "#2A0E39" }, fonts: ["MonaSans-1000-700"] }] }), []);
  assert.ok(lookprint.isTextFace("MonaSans-875-450") && lookprint.isTextFace("SchibstedGrotesk-700") && !lookprint.isTextFace("Anton") && !lookprint.isTextFace("Anybody-1000-700"));
  assert.deepEqual(lookprint.nearLookNotes("", { seed, near: 24 }), [], "a look that sets nothing");
});

test("novelty face: one the library rates for one beat, set in more than two page beats or in a TYPE role, is a note with that rating", () => {
  const ws = fx.tmp("novelty");
  const beat = (id, family) => { fs.mkdirSync(path.join(ws, "hf", id), { recursive: true }); fs.writeFileSync(path.join(ws, "hf", id, "index.html"), `<style>.n { font-family: '${family}'; }</style>`); };
  ["b1", "b2", "b3"].forEach((b) => beat(b, "PermanentMarker"));
  beat("b4", "Anybody-1000-700");
  const [n] = lookprint.noveltyNotes(ws, {}, ["b1", "b2", "b3", "b4"]);
  assert.match(n, /^the film's type: Permanent Marker, which the library rates "a hand-made voice for one beat[^"]*", is cast film-wide \(set in 3 of its 4 page beats\)/);
  assert.deepEqual(lookprint.noveltyNotes(ws, {}, ["b1", "b2", "b4"]), [], "two beats is what the library allows");
  assert.match(lookprint.noveltyNotes(ws, { key: "PermanentMarker", claim: "Anybody-875-900" }, [])[0], /\(TYPE\.key\)/, "a TYPE role sets every scene");
});
