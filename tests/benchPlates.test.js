// The film engine's plates (lib/bench/plates.js): the manifest every fork renders the same way (bench/plates/
// plates.json: its scenes, mediums, times, pictures and coverage of the kit's examples), the words each plate says
// for its examples to find, the timeline the plates are laid on back to back (seams, carried cuts and their
// hand-offs included), the narration laid out with a subset, and the manifest's errors. One test renders (where the
// engine runs): the stills' names render.ts writes and a refused beat its own plate's error.
require("./_env"); // isolated even when run on its own
const test = require("node:test");
const assert = require("node:assert/strict");
const fs = require("node:fs");
const path = require("node:path");

const fixtures = require("./_fixtures");
const { tmp } = fixtures;
const P = require("../lib/bench/plates");
const { MEDIUM_KEYS } = require("../lib/mediums");

const SCENES = path.join(__dirname, "..", "engine", "src", "scenes");
// The examples that show real material (a clip, a clip frozen and marked, a photo worked over, cut
// paper of the story's photos): no plate draws them from code.
const REAL = ["example-footage", "example-freeze", "example-annotate", "example-engrave", "example-collage"];

const plates = P.loadPlates();
const narration = P.voiceFor(plates);
const { spans } = P.layout(plates);

/** The words of the narration that `q` finds, as lyrics.ts findWords does: by their letters and digits, a phrase as words said in a row. */
function said(words, q) {
  const norm = (s) => s.toLowerCase().replace(/[^a-z0-9()]/g, "");
  const qs = q.split(/\s+/).map(norm).filter(Boolean);
  const ws = words.filter((w) => norm(w.w));
  const out = [];
  for (let i = 0; i + qs.length <= ws.length; i++) if (qs.every((x, k) => norm(ws[i + k].w) === x)) out.push(ws[i]);
  return out;
}

/** The rows of a generated src/timeline.ts: {id, scene, start, end, medium, params}. */
function rows(source) {
  const re = /^ {4}\{ id: "([^"]+)", load: scene\("([^"]+)"\), start: ([\d.]+), end: ([\d.]+), (?:medium: "([^"]+)", )?params: (.*) \},$/;
  return source.split("\n").filter((l) => l.startsWith("    { id:")).map((l) => {
    const m = re.exec(l);
    assert.ok(m, `a timeline row in an unknown shape: ${l}`);
    return { id: m[1], scene: m[2], start: Number(m[3]), end: Number(m[4]), medium: m[5] ?? null, params: JSON.parse(m[6]) };
  });
}

/** A manifest of `list` in a test folder. */
function manifest(list) {
  const file = path.join(tmp("plates"), "plates.json");
  fs.writeFileSync(file, typeof list === "string" ? list : JSON.stringify(list));
  return file;
}
const plate = (o = {}) => ({ id: "p", look: "vox", scene: "example-charts", medium: "chart", seconds: 5, at: [1], params: {}, what: "a chart", ...o });

test("plates: every plate names an example, a known medium, its stills inside its span and an id of its own", () => {
  assert.ok(plates.length >= 20, `${plates.length} plates`);
  const ids = plates.flatMap(P.entryIds);
  assert.equal(new Set(ids).size, ids.length, "every timeline entry's id is its own");
  for (const p of plates) {
    for (const s of [p.scene, p.from?.scene, p.params.inner].filter(Boolean)) assert.ok(fs.existsSync(path.join(SCENES, `${s}.ts`)), `${p.id}: ${s} is in engine/src/scenes`);
    assert.ok(p.medium === "transition" || MEDIUM_KEYS.includes(p.medium), `${p.id}: medium ${p.medium}`);
    if (p.from?.medium) assert.ok(MEDIUM_KEYS.includes(p.from.medium), `${p.id}: from.medium ${p.from.medium}`);
    assert.ok(p.at.length >= 1 && p.at.length <= 3 && p.at.every((t) => t >= 0 && t < p.seconds), `${p.id}: at ${p.at} inside ${p.seconds} s`);
    if (p.from) {
      assert.ok(p.from.seconds > 0 && p.from.seconds + (p.from.overlap ?? 0) < p.seconds, `${p.id}: the cut and its overlap end inside the plate`);
      assert.ok(p.at.some((t) => t >= p.from.seconds), `${p.id}: a still is taken after the cut`);
    }
    if (p.medium === "transition") assert.ok(p.from, `${p.id}: a transition has the picture it cuts out of`);
    assert.ok(p.what.length > 30, `${p.id}: says what the frame shows`);
  }
});

test("plates: every example drawn from code has a plate, the transitions' seams among them", () => {
  const examples = fs.readdirSync(SCENES).filter((f) => /^example-.*\.ts$/.test(f)).map((f) => f.slice(0, -3));
  const drawn = new Set(plates.flatMap((p) => [p.scene, p.from?.scene, p.params.inner]).filter(Boolean));
  const missing = examples.filter((e) => !REAL.includes(e) && !drawn.has(e));
  assert.deepEqual(missing, [], "an example drawn from code that no plate draws");
  const seams = new Set(plates.filter((p) => p.scene === "example-transition").map((p) => p.params.seam));
  for (const s of ["into", "move", "pull", "relook", "implode", "peel", "strobe", "flash"]) assert.ok(seams.has(s), `a ${s} plate`);
  const of = (seam, k) => new Set(plates.filter((p) => p.scene === "example-transition" && p.params.seam === seam).map((p) => p.params[k] ?? ""));
  for (const [seam, k, v] of [["into", "hold", true], ["into", "camera", true], ["peel", "mode", "rip"], ["move", "move", "dolly"], ["move", "move", "spin"], ["move", "move", "swoop"]]) assert.ok(of(seam, k).has(v), `a ${seam} plate with ${k} ${v}`);
  assert.ok(plates.some((p) => p.handoff && p.scene === "example-handoff"), "a carried cut");
});

test("plates: the pictures they draw through are in bench/plates/media, small, with their source", () => {
  let bytes = 0;
  for (const f of fs.readdirSync(P.MEDIA)) bytes += fs.statSync(path.join(P.MEDIA, f)).size;
  // (real photos with their cut, depth and plate, and the cutaway's three real 3D models, meshopt-compressed: the gold
  // plates draw on real material, so a few MB tracked by git; and the texture ground's CC0 plaster set at 512 px; the
  // material plate's CC0 concrete set at 512 px and a 512x256 studio HDRI)
  assert.ok(bytes <= 8.6 * 1024 * 1024, `${bytes} bytes of media`);
  for (const p of plates) {
    const refs = JSON.stringify([p.params, p.from?.params ?? {}]).match(/media\/[\w.-]+/g) ?? [];
    for (const r of refs) {
      // (a clip is a recipe, made on first need: bench/plates/clips.json)
      assert.ok(fs.existsSync(path.join(P.PLATES_DIR, r)) || P.clipsOf([{ params: { r } }]).length, `${p.id}: ${r} is in bench/plates or bench/plates/clips.json`);
      assert.ok(p.source?.includes(r), `${p.id}: its source names where ${r} comes from`);
    }
  }
});

test("plates: each clip recipe is a licensed file, pinned by its sha1; its lift runs are the gate's", () => {
  const clips = P.loadClips(), lift = require("../lib/util/liftguard");
  const { FREE_LICENCE } = require("../lib/agentCommands");
  assert.ok(Object.keys(clips).length >= 3);
  for (const [name, c] of Object.entries(clips)) {
    assert.match(name, /^[a-z0-9-]+$/);
    assert.ok(!fs.existsSync(path.join(P.MEDIA, name)), `${name}: not also a tracked folder`);
    assert.ok(typeof c.credit === "string" && c.credit && typeof c.licence === "string", name);
    assert.ok(c.source.startsWith("https://commons.wikimedia.org/wiki/File:"), name);
    assert.ok(c.file.startsWith("https://upload.wikimedia.org/"), name);
    assert.match(c.sha1, /^[0-9a-f]{40}$/, name);
    assert.ok(FREE_LICENCE.test(c.licence), `${name}: ${c.licence}`);
    assert.ok(c.seconds > 0 && c.seconds <= 4, `${name}: a short stretch`);
    for (const args of c.lift || []) assert.doesNotThrow(() => lift.parse([`public/media/${name}`, ...args]), `${name} ${args.join(" ")}`);
  }
  const ps = P.loadPlates();
  assert.deepEqual(P.clipsOf(ps).sort(), Object.keys(clips).sort(), "every recipe is drawn by a plate, and every clip a plate names has one");
});

test("narration: every word a plate looks up is said inside the entry that looks it up", () => {
  let looked = 0;
  for (const { plate: p, start, end, cut } of spans) {
    for (const { q, entry } of P.wordsOf(p)) {
      looked++;
      const [from, to] = entry === "from" ? [start, cut + (p.from.overlap ?? 0)] : [cut, end];
      // (an example takes a word said from 0.2 s before its entry until its end)
      const hits = said(narration.words, q).filter((w) => w.start >= from - 0.2 && w.start < to);
      assert.ok(hits.length, `${p.id}: "${q}" is said between ${from} and ${to} s`);
      assert.ok(hits.every((w) => w.end <= to), `${p.id}: "${q}" ends inside its entry`);
    }
  }
  assert.ok(looked >= 8, `${looked} words looked up`);
});

test("narration: the voice module's shape, each line on its plate and inside its span", () => {
  assert.ok(narration.words.length >= 8);
  let last = 0;
  for (const w of narration.words) {
    assert.equal(typeof w.w, "string");
    assert.ok(w.end > w.start && w.start >= last, `"${w.w}" is timed in order`);
    last = w.start;
    const s = spans[w.scene - 1];
    assert.ok(s && w.start >= s.start && w.end <= s.end, `"${w.w}" (line ${w.scene}) is inside plate ${s?.plate.id}'s span`);
  }
  for (const sc of narration.scenes) {
    const ws = narration.words.filter((w) => w.scene === sc.scene);
    assert.deepEqual([sc.start, sc.end], [ws[0].start, ws[ws.length - 1].end], `line ${sc.scene}'s window`);
  }
});

test("timeline: two plates back to back from the lead, each with its medium and params", () => {
  const two = P.loadPlates({ only: ["charts", "map"] });
  assert.deepEqual(two.map((p) => p.id), ["map", "charts"], "in the manifest's order");
  const src = P.timelineSource(two);
  assert.match(src, /export function makeTimeline\(\): TimelineEntry\[\]/);
  assert.match(src, /import\.meta\.glob<\{ default: SceneClass \}>\('\.\/scenes\/\*\.ts'\)/);
  const [a, b] = rows(src);
  const map = plates.find((p) => p.id === "map"), chart = plates.find((p) => p.id === "charts");
  assert.deepEqual(a, { id: "map", scene: "example-map", start: P.LEAD, end: P.LEAD + map.seconds, medium: "map", params: map.params });
  assert.deepEqual(b, { id: "charts", scene: "example-charts", start: a.end, end: a.end + chart.seconds, medium: "chart", params: chart.params });
  assert.equal(P.layout(two).seconds, b.end);
});

test("timeline: a seam runs its outgoing picture on under it for the overlap, inside the plate's span", () => {
  const two = P.loadPlates({ only: ["charts", "transition-iris"] });
  const seamPlate = two[1];
  const [chart, out, seam] = rows(P.timelineSource(two));
  assert.equal(chart.id, "charts");
  assert.deepEqual([out.id, out.scene, out.medium], ["transition-iris-from", seamPlate.from.scene, seamPlate.from.medium]);
  assert.equal(out.start, chart.end);
  const cut = chart.end + seamPlate.from.seconds;
  assert.equal(seam.start, cut);
  assert.equal(out.end, Math.round((cut + seamPlate.from.overlap) * 1000) / 1000);
  assert.equal(seam.end, chart.end + seamPlate.seconds);
  assert.deepEqual([seam.medium, seam.params], ["transition", seamPlate.params]);
});

test("timeline: a carried cut's hand-off goes to both sides, timed on the cut", () => {
  const [die, heat] = rows(P.timelineSource(P.loadPlates({ only: ["handoff"] })));
  const h = plates.find((p) => p.id === "handoff");
  const cut = P.LEAD + h.from.seconds;
  assert.deepEqual(die.params, { ...h.from.params, out: { ...h.handoff, t: cut } });
  assert.deepEqual(heat.params, { ...h.params, in: { ...h.handoff, t: cut } });
  assert.equal(die.end, cut, "a hard cut: no overlap");
  // example-transition registers its relook by `handoff`, on both sides
  const [photo, drawing] = rows(P.timelineSource(P.loadPlates({ only: ["transition-relook"] })));
  const r = plates.find((p) => p.id === "transition-relook");
  assert.deepEqual(photo.params.handoff, { ...r.handoff, t: P.LEAD + r.from.seconds });
  assert.deepEqual(drawing.params.handoff, photo.params.handoff);
});

test("narration: a subset's words move with their plates and take their lines' new numbers", () => {
  const sub = P.loadPlates({ only: ["drawing", "letters"] });
  const voice = P.voiceFor(sub);
  const [mechanism, letters] = P.layout(sub).spans;
  const fullMechanism = spans.find((s) => s.plate.id === "drawing"), fullLetters = spans.find((s) => s.plate.id === "letters");
  const k = (id) => spans.findIndex((s) => s.plate.id === id) + 1;
  const near = (a, b) => Math.abs(a - b) < 1e-6;
  const expect = [
    ...narration.words.filter((w) => w.scene === k("drawing")).map((w) => ({ w: w.w, start: w.start - fullMechanism.start + mechanism.start, scene: 1 })),
    ...narration.words.filter((w) => w.scene === k("letters")).map((w) => ({ w: w.w, start: w.start - fullLetters.start + letters.start, scene: 2 })),
  ];
  assert.equal(voice.words.length, expect.length);
  voice.words.forEach((w, i) => assert.ok(w.w === expect[i].w && near(w.start, expect[i].start) && w.scene === expect[i].scene, `${w.w} at ${w.start} on line ${w.scene}`));
  assert.deepEqual(voice.scenes.map((s) => s.scene), [1, 2]);
  assert.equal(voice.scenes[0].start, voice.words[0].start);
  assert.deepEqual(P.voiceFor(P.loadPlates({ only: ["flows"] })), { words: [], scenes: [] }, "a plate with nothing said");
});

test("looks: the plates rotate among casts after gold reels, none the seed's accent or the old house faces, each a cast of its own, many pairings and accent families", () => {
  const looks = P.loadLooks();
  const names = Object.keys(looks);
  assert.ok(names.length >= 4, `${names.length} casts`);
  const seed = fs.readFileSync(path.join(__dirname, "..", "engine", "src", "look.ts"), "utf8");
  const seedSignal = /signal: '(#[0-9A-F]{6})'/i.exec(seed)[1].toUpperCase();
  const faces = (l) => Object.values(l.type).map((v) => v.split("-")[0]);
  for (const [name, l] of Object.entries(looks)) {
    assert.notEqual(l.palette.signal.toUpperCase(), seedSignal, `${name}: not the seed's accent`);
    assert.ok(!faces(l).includes("Gloock"), `${name}: no Gloock`);
  }
  // many pairings, not one: a family in two weights and a key face apart from its line both appear
  const pairs = new Set(Object.values(looks).map((l) => `${l.type.key.split("-")[0]}/${l.type.claim.split("-")[0]}`));
  assert.ok(pairs.size >= 8, `${pairs.size} pairings`);
  assert.ok(Object.values(looks).some((l) => l.type.key.split("-")[0] !== l.type.claim.split("-")[0]) && Object.values(looks).some((l) => l.type.key.split("-")[0] === l.type.claim.split("-")[0]), "both a one-family cast and a paired one");
  // many accent families, no one colour the house's: no hue (30-degree bucket of signal) and no yellow anywhere on a quarter of the plates
  const hue = (hex) => { const [r, g, b] = [1, 3, 5].map((i) => parseInt(hex.slice(i, i + 2), 16) / 255), mx = Math.max(r, g, b), d = mx - Math.min(r, g, b); if (d < 0.15) return null; const h = mx === r ? ((g - b) / d) % 6 : mx === g ? (b - r) / d + 2 : (r - g) / d + 4; return (h * 60 + 360) % 360; };
  const yellow = (l) => [l.palette.signal, l.palette.acid].some((c) => { const h = hue(c); return h !== null && h >= 40 && h <= 65; });
  const share = (pred) => plates.filter((p) => pred(looks[p.look])).length / plates.length;
  assert.ok(share(yellow) <= 0.25, `yellow on ${Math.round(share(yellow) * 100)}% of the plates`);
  for (let b = 0; b < 12; b++) assert.ok(share((l) => { const h = hue(l.palette.signal); return h !== null && Math.floor(h / 30) === b; }) <= 0.25, `signal hues ${b * 30}-${b * 30 + 30} on over a quarter of the plates`);
  assert.ok(Object.values(looks).filter((l) => faces(l).includes("Anybody")).length <= 1, "the house grotesk carries one cast at most");
  assert.equal(new Set(Object.values(looks).map((l) => l.palette.ink)).size, names.length, "every cast its own ground");
  // every cast carries plates, and no one cast most of them
  const per = names.map((n) => plates.filter((p) => p.look === n).length);
  assert.ok(Math.min(...per) > 0 && Math.max(...per) <= plates.length / 3, `plates a cast: ${per.join(", ")}`);
  const bad = path.join(tmp("plates-looks"), "looks.json");
  fs.writeFileSync(bad, JSON.stringify({ looks: { x: { ...looks[names[0]], palette: { ...looks[names[0]].palette, acid: "lime" } } } }));
  assert.throws(() => P.loadLooks(bad), /look x palette is not every role/);
});

test("plates: every kit plate in engine/plates and engine/plates-wide is published by one manifest plate, and every published one is there", () => {
  const published = plates.flatMap((p) => Object.keys(P.publishes(p))).sort();
  for (const dir of ["plates", "plates-wide"]) {
    const files = fs.readdirSync(path.join(__dirname, "..", "engine", dir)).filter((f) => f.endsWith(".jpg")).map((f) => f.slice(0, -4)).sort();
    assert.deepEqual(files, published, dir);
  }
  assert.deepEqual(P.publishes({ id: "a", at: [2, 4] }), { a: 2 });
  assert.deepEqual(P.publishes({ id: "a", at: [2, 4], plates: { a: 4, "a-close": 2 } }), { a: 4, "a-close": 2 });
});

test("plates-wide: the 16:9 frame sees the same kits laid out wide, on boards of wide tiles; every upright frame sees the tall set, and a workspace gets its frame's", async () => {
  const kits = require("../lib/kits");
  const sharp = require("sharp");
  assert.equal(kits.plateDir("16:9"), kits.PLATES_WIDE);
  for (const f of ["9:16", "3:4", "4:5"]) assert.equal(kits.plateDir(f), kits.PLATES);
  const wide = kits.catalog("16:9");
  assert.deepEqual(wide.map((k) => k.id), kits.catalog("9:16").map((k) => k.id));
  for (const k of wide) {
    assert.equal(path.dirname(k.plate), kits.PLATES_WIDE);
    const { width, height } = await sharp(k.plate).metadata();
    assert.ok(width > height, `${k.id}: a wide plate (${width}x${height})`);
  }
  assert.equal(kits.BOARD_WIDE.cols * kits.BOARD_WIDE.rows, kits.BOARD.cols * kits.BOARD.rows);
  assert.equal(kits.BOARD_WIDE.cols * kits.BOARD_WIDE.tile, kits.BOARD.cols * kits.BOARD.tile, "a board 1080 px wide on every frame");
  const ws = path.join(tmp("plates-wide"), "ws");
  require("../lib/filmEngine").prepareEngine(ws, { kit: null, frame: "16:9" });
  assert.deepEqual(fs.readdirSync(path.join(ws, "plates")).sort(), fs.readdirSync(kits.PLATES_WIDE).sort());
});

test("castRoles: a cast's palette and faces are written over the seed's look.ts, and a role it lacks throws", () => {
  const { castRoles } = require("../lib/filmEngine");
  const file = path.join(tmp("plates-cast"), "look.ts");
  fs.writeFileSync(file, "export const PALETTE = {\n  ink: '#0A0A0B',\n  signal: '#FF4D12',\n};\nexport const TYPE = {\n  key: 'Anybody-1125-900',\n  keyScale: 3,\n};\n");
  castRoles(file, { ink: "#1E5C3A", key: "BodoniModa-700" });
  assert.equal(fs.readFileSync(file, "utf8"), "export const PALETTE = {\n  ink: '#1E5C3A',\n  signal: '#FF4D12',\n};\nexport const TYPE = {\n  key: 'BodoniModa-700',\n  keyScale: 3,\n};\n");
  assert.throws(() => castRoles(file, { ghost: "#39C6E0" }), /has no ghost role to cast/);
});

test("atFrame: a plate's params for a frame are merged over its own, and its handoff replaced, at that frame only", () => {
  const p = { id: "s", params: { at: [497, 1119], seam: "lens" }, handoff: { at: [1, 2] }, frames: { "16:9": { params: { at: [960, 500] }, handoff: { at: [3, 4] } } } };
  assert.deepEqual(P.atFrame(p, "16:9").params, { at: [960, 500], seam: "lens" });
  assert.deepEqual(P.atFrame(p, "16:9").handoff, { at: [3, 4] });
  assert.equal(P.atFrame(p, "9:16"), p);
  assert.equal(P.atFrame(p, "4:5"), p);
});

test("paramWords: the words an example finds through its params, at any depth", () => {
  assert.deepEqual(P.paramWords({ titleWord: "tap", words: ["a", "b"], bars: [{ label: "2016", word: "then" }], nameWords: { die: "die" }, labels: ["Spring"], waveWord: "" }, "example-charts"), ["tap", "a", "b", "then", "die"]);
  assert.deepEqual(P.paramWords({ dive: "kilometre", title: "near" }, "example-letters"), ["kilometre"]);
  assert.deepEqual(P.paramWords({ dive: "kilometre" }, "example-charts"), [], "a name of its own only for its own scene");
});

test("loadPlates: an unknown id, a manifest that cannot be read and every malformed plate throw, naming it", () => {
  assert.throws(() => P.loadPlates({ only: ["map", "nope"] }), /no plate nope in bench\/plates\/plates\.json/);
  assert.throws(() => P.loadPlates({ file: manifest("{ not json") }), /is not readable JSON/);
  assert.throws(() => P.loadPlates({ file: manifest({ id: "p" }) }), /is not an array of plates/);
  const bad = [
    [{ id: "Bad id" }, /plate 1 \(Bad id\): no id/],
    [{ look: undefined }, /look undefined is not one of vox, /],
    [{ look: "neon" }, /look "neon" is not one of/],
    [{ plates: { p: 2 } }, /plates is not \{ id: one of its at times \}/],
    [{ cards: { iris: [0.5, 1, 1.5, 2, 2.5] } }, /cards is not/],
    [{ cards: { iris: [0.5, 1, 1.5, 2, 2.5, 5] } }, /cards is not/],
    [{ cards: { iris: [0.5, 1, 1.4, 1.2, 2.5, 3] } }, /cards is not/],
    [{ strips: { motion: [1, 2, 3] } }, /strips is not/],
    [{ plates: { "Bad id": 1 } }, /plates is not/],
    [{ scene: "example-nope" }, /plate 1 \(p\): scene "example-nope" is not an example/],
    [{ medium: "hologram" }, /medium "hologram" is not one of footage,/],
    [{ seconds: 0 }, /seconds is not a positive number/],
    [{ at: [5] }, /at is not 1-3 times inside its 5 s/],
    [{ at: [] }, /at is not 1-3 times/],
    [{ at: [1, 1.001] }, /two of its stills are at the same time/],
    [{ params: null }, /params is not an object/],
    [{ what: " " }, /no what/],
    [{ said: "tap" }, /said is not a list of words/],
    [{ said: [{ w: "tap", at: 4, end: 5.5 }] }, /said's word 1 is not \{w, at, end\} inside its 5 s/],
    [{ said: [{ w: "one", at: 1, end: 2 }, { w: "tap", at: 1.5, end: 2.5 }] }, /said's word 2 is not .* after the word before it/],
    [{ medium: "transition" }, /a transition has no `from`/],
    [{ handoff: { id: "a>b" } }, /a handoff needs `from`/],
    [{ from: { scene: "example-count", seconds: 5 } }, /from\.seconds \(the cut\) is not inside its 5 s/],
    [{ from: { scene: "example-count", seconds: 2, overlap: 3 } }, /from\.overlap is not 0 or more, ending before the plate does/],
    [{ from: { scene: "units", seconds: 2 } }, /from\.scene "units" is not an example/],
    [{ from: { scene: "example-count", seconds: 2, medium: "paper" } }, /from\.medium "paper"/],
    [{ frames: { "9:16": { params: {} } } }, /frames\.9:16 is not a frame other than 9:16/],
    [{ frames: { "1:1": { params: {} } } }, /frames\.1:1 is not a frame/],
    [{ frames: { "16:9": { what: "x" } } }, /frames\.16:9 is not a frame other than 9:16 with only params and handoff/],
  ];
  for (const [o, re] of bad) assert.throws(() => P.loadPlates({ file: manifest([plate(o)]) }), re, JSON.stringify(o));
  assert.throws(() => P.loadPlates({ file: manifest([plate(), plate()]) }), /plate 2 \(p\): the id p is taken twice/);
  assert.throws(() => P.loadPlates({ file: manifest([plate(), plate({ id: "q", plates: { p: 1 } })]) }), /plate 2 \(q\): the kit plate p is published twice/);
  assert.throws(() => P.loadPlates({ file: manifest([plate({ id: "a-from" }), plate({ id: "a", from: { scene: "example-count", seconds: 2 } })]) }), /the id a-from is taken twice/);
  const ok = P.loadPlates({ file: manifest([plate(), plate({ id: "q", medium: "transition", from: { scene: "example-count", seconds: 2, overlap: 0.5 } })]), only: ["q"] });
  assert.deepEqual(ok.map((p) => p.id), ["q"]);
  const selected = [plate(), plate({ id: "unselected", seconds: 5, at: [5] })];
  assert.deepEqual(P.loadPlates({ file: manifest(selected), only: ["p"] }).map((p) => p.id), ["p"]);
  assert.throws(() => P.loadPlates({ file: manifest(selected) }), /unselected.*at is not 1-3 times inside its 5 s/);
});

test("beats: a plate's html is written as hf/plate-<n>/ and rendered through the gate, its entry playing it by name", () => {
  const dir = tmp("plates-beats"), calls = [];
  const run = (argv, o) => { calls.push([argv, o.workspace]); return argv[1] === "plate-2" ? { status: 0, out: "ok" } : { status: 1, out: "boom" }; };
  const list = [plate(), plate({ id: "b", scene: "example-hyperframes", params: { html: "<html><head></head></html>", x: 1 } }), plate({ id: "c", scene: "example-hyperframes", params: { html: "<p>" } })];
  const got = P.renderBeats(dir, list, run);
  assert.deepEqual(got[0], { params: {}, error: null }, "a plate with no html is left as it is");
  assert.deepEqual(got[1], { params: { x: 1, beat: "plate-2" }, error: null });
  assert.equal(fs.readFileSync(path.join(dir, "hf/plate-2/index.html"), "utf8"), "<html><head></head></html>");
  assert.match(got[2].error, /did not render: boom/);
  assert.deepEqual(calls, [[["render", "plate-2"], dir], [["render", "plate-3"], dir]]);
  const refused = P.renderBeats(dir, [list[1]], () => { throw new Error("a URL"); });
  assert.match(refused[0].error, /was refused: a URL/);
  // every shipped plate's beat passes the gate's own check of what a page may hold
  for (const shipped of plates.filter((p) => p.scene === "example-hyperframes")) {
    assert.equal(require("../lib/util/hfguard").bannedIn(shipped.params.html), null, shipped.id);
    // HyperFrames' strict lint reads the registration in the page itself, not in vendor/hfkit.js
    assert.match(shipped.params.html, /window\.__timelines\["main"\] = tl/, shipped.id);
  }
});

test("plates: a render's legibility notes on a plate are kept as its own, never another's", () => {
  const log = ['[warning] legibility: "Route" in [map-a] at t=3.50 (box 1,2,3,4) is cut by the frame\'s edge: bring it inside', '[warning] legibility: "Gate" in [map-b] at t=9.00 sits under y 1180', "[map-a] Error: boom"].join("\n");
  assert.equal(P.notesOf(log, { id: "map-a" }), '"Route" in [map-a] at t=3.50 (box 1,2,3,4) is cut by the frame\'s edge: bring it inside');
  assert.equal(P.notesOf(log, { id: "map-c" }), "");
});

test("clipWindow: a showcase clip is the asked seconds around the plate's first still, always inside its span", () => {
  assert.deepEqual(P.clipWindow({ at: [5.3, 8.8] }, 10, 20, 4), [13.7, 17.7], "40% of it before the first still");
  assert.deepEqual(P.clipWindow({ at: [0.2] }, 10, 20, 4), [10, 14], "never before the span starts");
  assert.deepEqual(P.clipWindow({ at: [9.5] }, 10, 20, 4), [16, 20], "never past where it ends");
  assert.deepEqual(P.clipWindow({ at: [1] }, 0, 3, 4), [0, 3], "a span shorter than the clip is played whole");
  assert.deepEqual(P.clipWindow({ at: [2] }, 0, 8), [0.4, 4.4], "four seconds unless asked otherwise");
});

test("render: each plate's stills are <id>-<t>.jpg, and a refused beat is its own plate's error", { skip: !(fixtures.hasEngine && fixtures.hasBun && fixtures.hasFfmpeg && fixtures.hasChrome) && "needs the film engine (npm run engine:install), bun, ffmpeg and Google Chrome", timeout: 600000 }, async () => {
  const [flows] = P.loadPlates({ only: ["flows"] });
  // (the same scene twice, the second given a beat the gate refuses: no <head>)
  const list = [flows, { ...flows, id: "flows-beat", params: { html: "<p>no head</p>" } }];
  const dir = path.join(tmp("plates-render"), "engine");
  const got = await P.renderPlates(dir, { plates: list, perf: false, media: null });
  assert.equal(got[0].error, null);
  assert.deepEqual(got[0].images.map((x) => [path.relative(dir, x.file).split(path.sep).join("/"), x.label]), P.takenAt(flows).map((t) => [`out/plates/flows-${t}.jpg`, `flows at ${t} s`]));
  for (const x of got[0].images) assert.ok(fs.statSync(x.file).size > 1000, x.file);
  assert.match(got[1].error, /its HyperFrames beat was refused: .*has no <head>/);
});

test("render: the cutaway's CutModel builds from its plate's parts, and the drawing draws its machine on each sheet", { skip: !(fixtures.hasEngine && fixtures.hasBun && fixtures.hasFfmpeg && fixtures.hasChrome) && "needs the film engine (npm run engine:install), bun, ffmpeg and Google Chrome", timeout: 600000 }, async () => {
  const [cutaway, drawing] = P.loadPlates({ only: ["cutaway", "drawing"] });
  const list = [{ ...cutaway, at: [cutaway.at[0]] }, ...["vellum", "slate"].map((sheet) => ({ ...drawing, id: `drawing-${sheet}`, at: [3.2], strips: undefined, plates: {}, params: { ...drawing.params, sheet } }))];
  const dir = path.join(tmp("plates-models"), "engine");
  const got = await P.renderPlates(dir, { plates: list, perf: false });
  for (const g of got) {
    assert.equal(g.error, null, `${g.id}: ${g.error}`);
    assert.equal(g.images.length, 1, g.id);
    assert.ok(fs.statSync(g.images[0].file).size > 20000, `${g.id}: a picture, not a blank card`);
  }
});

test("strips: a plate's cards and kit strips take their own stills beside its `at`, each strip is published once, and `plates: {}` publishes no plate", () => {
  const strips = { cards: { iris: [0.5, 1, 1.5, 2, 2.5, 3] }, strips: { motion: [1, 2, 3.5, 4] }, plates: {} };
  const [p] = P.loadPlates({ file: manifest([plate(strips)]) });
  assert.deepEqual(P.strips(p).map((s) => [s.kind, s.id, s.times.length]), [["card", "iris", 6], ["kit", "motion", 4]]);
  assert.deepEqual(P.publishes(p), {}, "a plate with `plates: {}` publishes none");
  assert.deepEqual(P.takenAt(p), [0.5, 1, 1.5, 2, 2.5, 3, 3.5, 4], "its at (1) and the strips' times, each once, in order");
  assert.throws(() => P.loadPlates({ file: manifest([plate(strips), plate({ ...strips, id: "q", strips: undefined })]) }), /plate 2 \(q\): the card strip iris is published twice/);
  assert.ok(P.loadPlates().every((x) => P.strips(x).every((s) => s.times.every((t) => t < x.seconds))), "the real manifest's strips sit inside their spans");
});
