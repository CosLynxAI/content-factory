// The kit cards (scripts/kit-cards.js, engine/kits/<kit>.md), the motion strips and the plates' staleness: a card for
// every plate and none for a plate that is gone, each carrying what a session reads (what it is, its params, how it fails, its
// floors), a strip for every kit whose point is time in both frames, the brief handing the card, and a scene file changed since its
// plate was drawn named stale.
require("./_env"); // isolated even when run on its own
const test = require("node:test");
const assert = require("node:assert/strict");
const fs = require("node:fs");
const path = require("node:path");

const { tmp } = require("./_fixtures");
const kits = require("../lib/kits");
const P = require("../lib/bench/plates");
const cardsOf = require("../scripts/kit-cards");

const ENGINE = path.join(__dirname, "..", "engine");

test("kit cards: one for every published plate and none beside, the committed files are what the generator writes", () => {
  const want = cardsOf.cards();
  const have = fs.readdirSync(path.join(ENGINE, "kits")).filter((f) => f.endsWith(".md"));
  assert.deepEqual([...want.keys()].sort(), have.sort(), "a card per plate (scripts/kit-cards.js writes them)");
  for (const [f, text] of want) assert.equal(fs.readFileSync(path.join(ENGINE, "kits", f), "utf8").replace(/\r\n/g, "\n"), text, `${f} is out of date: node scripts/kit-cards.js`);
  const plates = fs.readdirSync(path.join(ENGINE, "plates")).filter((f) => f.endsWith(".jpg")).map((f) => f.slice(0, -4));
  assert.deepEqual(plates.filter((id) => !want.has(`${id}.md`)), [], "every plate has its card");
});

test("kit cards: what a session reads is on them, and a card stays a few KB", () => {
  const c = kits.cardText("annotate"), pen = kits.cardText("ink-pen"), look = kits.cardText("looks-datamosh");
  assert.match(c, /^# annotate\n.*plate plates\/annotate\.jpg/);
  assert.match(c, /\nDOES: \[takes image\] ANY CAPTURE, PAGE, CHART OR PHOTO, ANNOTATED.+\nPLATE \(a demo on made-up material: a beat draws its own subject\): .+\nCALLS: .+\nPARAMS: \{ image/, "the material it takes and what it does to any of it first, its plate's demo second");
  assert.match(kits.cardText("hyperframes-boil"), /\nDOES: \[takes beat, footage\] Hand lettering, boiled/, "a page move's card opens on what the move does");
  assert.match(kits.cardText("hyperframes-footage"), /\nDOES: \[takes beat, footage\] ANY HTML.+ Its plate: A HyperFrames card played over real footage.\n/, "a scene's later card that sets nothing: its scene's capability, then its plate");
  assert.match(kits.cardText("hyperframes"), /\nCOST: its page renders about 64 s a beat second, then plays at \d+ ms a frame \(a 4 s beat about \d+ min\)/, "a page's cost counts its own render");
  assert.match(fs.readFileSync(path.join(ENGINE, "ENGINE.md"), "utf8"), /\*\*The stroke floor\*\* \(`stroke\.ts` `STROKE_FLOOR`, every `Layer2D`\): a stroke is never drawn thinner than 2 px/, "the floor is stated once, for every kit");
  assert.match(pen, /\nPEN: the line is exact by default \(`hand` 0/, "wobble is a named pen");
  assert.doesNotMatch(c, /\nPEN:/, "a kit that draws no ink states no pen");
  assert.match(look, /FAILS \/ KEEP OFF:\n- /, "a look's own failure modes");
  assert.match(kits.cardText("count"), /GOLD it answers:\n- .*: gold-/, "the gold moment a kit answers, from techniques.json");
  assert.match(kits.cardText("uispace-lit"), /\nDOES: \[takes planes\] ANY CAPTURE, PHOTO, RECORDING OR PAGE AS PLANES/, "a kit that fits captures says so before its demo");
  assert.match(kits.cardText("handoff"), /\nDOES: \[takes no media\] /, "a kit that draws its own picture says it takes none");
  assert.equal(kits.cardText("no-such-kit"), "");
  // (an example's params and dials are whole on its first card, never clipped, and its other cards point there)
  for (const f of fs.readdirSync(path.join(ENGINE, "kits")).filter((x) => x.endsWith(".md"))) {
    const text = fs.readFileSync(path.join(ENGINE, "kits", f), "utf8"), whole = ["PARAMS", "DIALS"].map((k) => new RegExp(`^${k}[: (].*$`, "m").exec(text)?.[0] || "").join("");
    assert.ok(Buffer.byteLength(text) - Buffer.byteLength(whole) < (text.includes("\nOPTIONS (every") ? 5200 : 4400), `${f} is a few lines, not a manual (the card carrying its example's options a little more)`);
  }
  const hf = kits.cardText("hyperframes"), handoff = kits.cardText("hyperframes-handoff");
  assert.match(hf, /footage\?: string .*lift\?: number/, "a long page contract is whole, never clipped");
  assert.match(handoff, /\nPARAMS: every param its scene takes is on kits\/hyperframes\.md\nDIALS: on kits\/hyperframes\.md\nRECIPE .*"kit":"hyperframes-handoff".*\(left out, the plate's own drawing: html\); its page calls HF\.handoff\('#a', '#b', \{/, "a scene's other cards point to it; a page's recipe is the moves it calls");
});

test("kit cards: each kit's dials and recipe come from the code and the plate, the range at the point of choice", () => {
  const card = (id) => kits.cardText(id), line = (id, k) => new RegExp(`^${k}[ :(].*$`, "m").exec(card(id))?.[0] || "";
  assert.match(line("typecraft", "DIALS"), /technique: behind\|reveal\|window\|lockup\|number\|axis \(default behind\)/, "a variant param's values, from its header's union");
  assert.match(line("typecraft", "DIALS"), /opts\.maskReveal\.stagger \(default 0\.028\); /, "an advertised call's options, from its interface's doc");
  assert.doesNotMatch(line("typecraft", "DIALS"), /\bline: |\bkey: |\by \(default|opts\.stagger\./, "sample content, an option word and a default its code picks per variant are no dials");
  assert.match(line("type", "DIALS"), /mode: wipe\|glyphs\|stroke\|snap\|slam\|stamp\|rise \(default glyphs\)/, "a union type's members (Entrance), each one on the card");
  assert.match(line("veil", "DIALS"), /glow: 0\.\.1 \(default 0\.5\)/, "a param's range and default from the option of the same name");
  assert.match(line("looks-datamosh", "DIALS"), /opts\.drawLook\.block: 8\.\.16 \(default 12\)/, "a range the look's own check holds it to");
  assert.match(line("capability-physics", "DIALS"), /count: 40\.\.600\/8\.\.80\/12\.\.60/, "numParam's bounds, each mode's");
  assert.doesNotMatch(line("typecraft", "DOES"), /its id sets/, "a merged kit, its scene's only card: its variants are its params, its id sets none");
  assert.deepEqual(kits.variantOf("type-jizura"), { ground: "photo", poster: true, keyMode: "slam", mode: "stroke", glitch: true, monument: true });
  assert.deepEqual(kits.variantOf("uispace-lit"), { layout: "stack", set: "wallpaper", overview: false });
  assert.ok(kits.dialsOf("cutaway").find((d) => d.name === "model.parts.finish")?.values.includes("ceramic"), "a field inside a param typed by an engine union: its members, at its path");
  const pd = kits.dialsOf("capability-particles");
  assert.ok(!pd.some((d) => d.name === "opts.Particles.trail" && d.def !== undefined), "an object option takes no one default");
  assert.equal(kits.recipeOf("ink-brush", { at: "min" }).params.opts?.inkWrite?.alpha, undefined, "an opacity at its bottom draws nothing: never moved");
  assert.equal(kits.recipeOf("typecraft").params.line, "STILL|STANDING", "the recipe keeps the plate's content");
  assert.equal(kits.recipeOf("looks-datamosh", { at: "max" }).params.opts.drawLook.block, 16, "--max: a ranged option at its top");
  assert.deepEqual(["max", "min"].map((at) => kits.recipeOf("veil", { at }).params.glow), [1, 0], "a ranged param at its top and bottom");
  assert.deepEqual(["max", "min"].map((at) => kits.recipeOf("capability-physics-stack", { at }).params.count), [60, 40], "the top and bottom every mode takes");
  const def = kits.recipeOf("matte-kit", { at: "default" }).params;
  assert.deepEqual([def.ground, def.text], ["paper", "The speaker"], "default: each dial the plate moves back to its default, its content kept");
  assert.equal(kits.recipeOf("typecraft", { at: "default" }).params.technique, "behind", "default: the plate's own variant kept");
  assert.equal(kits.recipeOf("no-such-kit"), null);
  assert.match(line("ink-linocut", "RECIPE"), /\(left out, the plate's own drawing: parts\)$/, "a whole drawing is named, never pasted");
  assert.match(line("hyperframes", "MORE MOVES"), /HF\.rack: A rack focus/, "a move no plate draws is on the home card");
});

test("motion strips: every kit that states one has its file in both frames, and the boards stack them four to a page", () => {
  const withStrip = P.loadPlates().filter((p) => p.strips).flatMap((p) => Object.keys(p.strips));
  assert.ok(withStrip.length >= 15 && withStrip.includes("motion") && withStrip.includes("agent-run"));
  for (const id of withStrip) {
    for (const frame of ["9:16", "16:9"]) assert.ok(kits.stripOf(id, frame), `${id}: its strip at ${frame}`);
    assert.match(kits.cardText(id), new RegExp(`motion strip plates/strips/${id}\\.jpg \\(frames at 0\\.00`), `${id}: its card names its strip`);
  }
  assert.equal(kits.stripOf("annotate", "9:16"), "", "a kit whose point is not time has none");
  const pages = kits.motionBoards("9:16");
  assert.equal(pages.length, Math.ceil(withStrip.length / 4));
  assert.deepEqual(pages.flatMap((b) => b.kits).sort(), withStrip.slice().sort());
  for (const b of pages) assert.ok(fs.statSync(b.file).size > 5000, "a picture");
});

test("stale plates: a plate is stale in a frame until it is recorded from its scene file as it is, and a scene changed since names it again", () => {
  const dir = tmp("kit-cards-hash"), file = path.join(dir, "hashes.json");
  const all = P.loadPlates();
  assert.ok(all.every((p) => fs.existsSync(path.join(ENGINE, "src", "scenes", `${p.scene}.ts`))), "every plate's scene file is read");
  const [a, b] = all;
  assert.deepEqual(P.stale("9:16", [a, b], file).map((p) => p.id), [a.id, b.id], "never drawn: stale");
  P.recordHashes("9:16", [a], all, file);
  assert.deepEqual(P.stale("9:16", [a, b], file).map((p) => p.id), [b.id], "recorded in one frame");
  assert.deepEqual(P.stale("16:9", [a], file).map((p) => p.id), [a.id], "and still stale in the other");
  const kept = JSON.parse(fs.readFileSync(file, "utf8"));
  fs.writeFileSync(file, JSON.stringify({ ...kept, "9:16": { ...kept["9:16"], [a.id]: "old" } }));
  assert.deepEqual(P.stale("9:16", [a], file).map((p) => p.id), [a.id], "a scene that is not what the plate was drawn from");
  P.recordHashes("9:16", [], [b], file);
  assert.deepEqual(Object.keys(JSON.parse(fs.readFileSync(file, "utf8"))["9:16"]), [], "a plate the manifest no longer names is forgotten");
  const check = require("../lib/doctor").checkPlates({ manifest: file, stale: () => [{ id: "x" }] });
  assert.equal(check[0].level, "WARN");
  assert.match(check[0].fix, /scripts.plates[.]js --stale/);
  assert.equal(require("../lib/doctor").checkPlates({ manifest: file, stale: () => [] })[0].level, "PASS");
  assert.deepEqual(require("../lib/doctor").checkPlates({ manifest: path.join(dir, "none.json"), stale: () => [{ id: "x" }] }), [], "a copy with no manifest says nothing");
});

const sharp = require("sharp");

/** The mean absolute difference of two equal raw RGB buffers, 0-255. */
const mad = (x, y) => { let d = 0; for (let i = 0; i < x.length; i++) d += Math.abs(x[i] - y[i]); return d / x.length; };

test("a line's board tile carries its kit's strip, four of its frames in the one tile; a still kit's tile is its plate", async () => {
  for (const frame of ["9:16", "16:9"]) {
    const wide = frame === "16:9", B = wide ? kits.BOARD_WIDE : kits.BOARD, tw = B.tile, th = Math.round(wide ? (tw * 9) / 16 : (tw * 16) / 9);
    const boards = kits.boards(frame);
    // (one legend call for all boards: each call reads the usage for a second)
    const legends = new Map(kits.legend(boards, []).split("\n").map((l, i) => [boards[i], l]));
    const motion = kits.catalog(frame).map((k) => k.id).filter((id) => kits.stripOf(id, frame));
    assert.ok(motion.length >= 15, "the motion kits");
    // (a script line that plans kit `id`: the tile its board shows is the line's picture)
    for (const id of [...motion, "annotate"]) {
      const board = boards.find((b) => b.kits.includes(id)), n = board.kits.indexOf(id);
      const [x0, y0] = [(n % B.cols) * tw, Math.floor(n / B.cols) * th];
      const tile = await sharp(board.file).extract({ left: x0, top: y0, width: tw, height: th }).removeAlpha().raw().toBuffer();
      const strip = kits.stripOf(id, frame);
      assert.equal(new RegExp(`\\b${id} \\((?:[^()]|\\([^)]*\\))*; motion tile`).test(legends.get(board)), !!strip, `${frame} ${id}: the legend marks a motion tile and no other`);
      if (!strip) {
        // a still kit: its tile is its plate scaled
        const under = (buf) => sharp(buf, { raw: { width: tw, height: th, channels: 3 } }).extract({ left: 0, top: Math.round(th * 0.3), width: tw, height: Math.round(th * 0.7) }).raw().toBuffer();
        const plate = await sharp(kits.catalog(frame).find((k) => k.id === id).plate).resize(tw, th, { fit: "fill" }).removeAlpha().raw().toBuffer();
        assert.ok(mad(await under(tile), await under(plate)) < 12, `${frame} ${id}: its tile is its plate`);
        continue;
      }
      // (the strip decoded once and each cell cut once, not once a quarter)
      const whole = await sharp(strip).removeAlpha().raw().toBuffer({ resolveWithObject: true }), [cw, ch] = wide ? [320, 180] : [216, 384], cells = Math.round(whole.info.width / cw);
      const [hw, hh] = [tw / 2, th / 2];
      const cell = async (c) => sharp(whole.data, { raw: whole.info }).extract({ left: c * cw, top: 0, width: cw, height: ch }).resize(hw, hh, { fit: "fill" }).raw().toBuffer();
      const crop = (buf) => sharp(buf, { raw: { width: hw, height: hh, channels: 3 } }).extract({ left: 0, top: Math.round(hh * 0.3), width: hw, height: Math.round(hh * 0.7) }).raw().toBuffer();
      const crops = [];
      for (let j = 0; j < cells; j++) crops.push(await crop(await cell(j)));
      const pick = [0, 1, 2, 3].map((i) => Math.round((i * (cells - 1)) / 3));
      for (const [i, c] of pick.entries()) {
        // (the quarter below the lettering: each quarter is the cell it should be, no worse than any other cell of the strip)
        const q = await sharp(tile, { raw: { width: tw, height: th, channels: 3 } }).extract({ left: (i % 2) * hw, top: Math.floor(i / 2) * hh + Math.round(hh * 0.3), width: hw, height: Math.round(hh * 0.7) }).raw().toBuffer();
        const own = mad(q, crops[c]);
        for (let j = 0; j < cells; j++) assert.ok(own <= mad(q, crops[j]) + 1, `${frame} ${id}: quarter ${i + 1} of its tile is its strip's frame ${c + 1}`);
        assert.ok(own < 12, `${frame} ${id}: quarter ${i + 1} reads as strip frame ${c + 1} (${own.toFixed(1)})`);
      }
    }
  }
});

test("the menu: a kit's bench score is its newest case, the sources bench's first; its cost a frame is the plates bench's, on its card", () => {
  const runs = [
    { run: "r1", stages: { plates: { cases: { map: { overall: 6.9 }, chart: { overall: 3.8 } } } } },
    { run: "r2", stages: { sources: { cases: { homing: { overall: 4.17 }, chart: { overall: null } } }, plates: { cases: { homing: { overall: 5 } } } } },
    { run: "r3", stages: { plates: { cases: { map: { overall: 7.1 } } } } },
  ];
  assert.deepEqual(kits.latestScores(runs), { map: { overall: 7.1, stage: "plates", run: "r3" }, homing: { overall: 4.17, stage: "sources", run: "r2" }, chart: { overall: 3.8, stage: "plates", run: "r1" } });
  assert.deepEqual(kits.latestScores(null), {}, "no history, no scores");
  const text = kits.legend([{ file: "b1.jpg", kits: ["motion", "annotate"] }], []);
  assert.match(text, /1\. motion \(motion; motion tile; \d+ ms a frame/, "a kit's cost on the menu");
  const ms = kits.msTable();
  assert.match(ms.on, /\S/, "the machine it was timed on");
  const published = P.loadPlates().flatMap((p) => Object.keys(P.publishes(p)));
  assert.deepEqual(published.filter((id) => !(kits.msOf(id) > 0)), [], "every kit has its cost a frame (node scripts/plates.js --ms <plate>)");
  assert.ok(kits.cardText("motion").includes(`\nCOST: about ${Math.round(kits.msOf("motion"))} ms a frame (a 4 s beat about `), "and on its card");
});

test("a header edit never makes a plate stale: the hash is of the scene's code, under its `//` header", () => {
  const code = "import x from 'y';\nexport default class A {}\n";
  assert.equal(P.codeHash(`// EXAMPLE: one\n// params: { a }\n${code}`), P.codeHash(`// EXAMPLE: another\n// also: \`b\`\n// params: { a, b }\r\n${code.replace(/\n/g, "\r\n")}`));
  assert.notEqual(P.codeHash(`// EXAMPLE\n${code}`), P.codeHash(`// EXAMPLE\n${code.replace("class A", "class B")}`), "a code edit does");
});

test("casts: a tier cast sets every type role from that tier of the type library, and each tier has plates in its cast", () => {
  const looks = P.loadLooks(), tiers = new Set(JSON.parse(fs.readFileSync(path.join(ENGINE, "fonts", "fonts.json"), "utf8")).faces.map((f) => f.tier));
  for (const tier of tiers) {
    const casts = Object.entries(looks).filter(([, l]) => l.tier === tier).map(([n]) => n);
    assert.ok(casts.length, `the ${tier} tier has a cast`);
    assert.ok(P.loadPlates().filter((p) => casts.includes(p.look)).length >= 4, `${tier}: plates drawn in its cast`);
  }
  const dir = tmp("kit-cards-looks"), bad = JSON.parse(fs.readFileSync(P.PLATES_DIR + "/looks.json", "utf8"));
  bad.looks["text-tier"].tier = "display";
  fs.writeFileSync(path.join(dir, "looks.json"), JSON.stringify(bad));
  assert.throws(() => P.loadLooks(path.join(dir, "looks.json")), /look text-tier is a display-tier cast but key MonaSans-1000-700/);
});

test("judge reads: every kit of the objects, units, parts and plane scenes carries a read of its plate beside its source on its card", () => {
  const scenes = ["example-objects", "example-count", "example-parts", "example-plane"];
  const plates = P.loadPlates().filter((p) => scenes.includes(p.scene) && p.medium !== "transition");
  assert.ok(plates.length >= 8, "the plates of those four scenes");
  for (const p of plates) {
    assert.ok(p.read, `${p.id} has a judge read (bench/plates/plates.json read)`);
    for (const id of Object.keys(P.publishes(p))) {
      const card = kits.cardText(id);
      assert.ok(card.includes(`\nJUDGED (${p.read.on}, the plate beside ${p.read.against}): ${p.read.says}`), `${id}: the read is on its card`);
    }
  }
  const dir = tmp("kit-cards-reads"), list = JSON.parse(fs.readFileSync(P.MANIFEST, "utf8"));
  list.find((p) => p.id === "plane").read = { on: "yesterday", against: "x", says: "y" };
  fs.writeFileSync(path.join(dir, "plates.json"), JSON.stringify(list));
  assert.throws(() => P.loadPlates({ file: path.join(dir, "plates.json") }), /plane\): read is not \{ on \(a date\)/);
});

test("range tiles: a still kit's plate at its dials' default, bottom and top, then as set, its own drawing kept; none with no dial to move", () => {
  const { rangePlates } = require("../scripts/plates"), all = P.loadPlates(), of = (id) => all.find((p) => id in P.publishes(p));
  const veil = rangePlates(of("veil"), "veil");
  assert.deepEqual(veil.map((x) => x.id), ["veil-range-default", "veil-range-bottom", "veil-range-top", "veil-range-plate"]);
  assert.deepEqual(veil.map((x) => x.params.glow), [undefined, 0, 1, undefined], "the plate leaves glow at its default");
  assert.ok(veil.every((x) => x.at.length === 1 && x.at[0] === P.publishes(of("veil")).veil && !x.plates && !x.strips && !x.frames), "one still each, at the kit's own");
  const ink = rangePlates(of("ink-linocut"), "ink-linocut");
  assert.ok(ink.length === 4 && ink.every((x) => x.params.parts === P.atFrame(of("ink-linocut"), "9:16").params.parts), "the drawing a recipe leaves out is kept");
  assert.deepEqual(rangePlates(of("hyperframes-boil"), "hyperframes-boil"), []);
});

test("headerKeys: the keys at a scene header's outer brace, required or not; prose, nesting and an apostrophe are details", () => {
  const k = kits.sceneKeys("example-annotate").keys;
  assert.deepEqual(k.filter((x) => !x.optional).map((x) => x.key), ["image"]);
  for (const key of ["crop", "focus", "redact", "callouts", "drain"]) assert.ok(k.some((x) => x.key === key && x.optional), key);
  assert.ok(!k.some((x) => ["rows", "words", "box", "x"].includes(x.key)), "keys of nested objects are not the scene's");
  assert.equal(kits.headerKeys("// params: an angle grinder's disc on one\nexport {}"), null, "a prose header names no keys");
  assert.deepEqual(kits.headerKeys("// params: { a: number, b?: string (the page's own: x: y)\n//   + c?: 'x' }").keys.map((x) => x.key), ["a", "b", "c"]);
  const bare = kits.headerKeys("// params: { technique, image?: 'media/<photo>' (behind, window), line?: string, drainWord?, floodWord?: string }").keys;
  assert.deepEqual(bare.map((x) => [x.key, x.optional]), [["technique", false], ["image", true], ["line", true], ["drainWord", true], ["floodWord", true]], "a bare key, first or marked ?, is a key; prose between commas is not");
});

test("kits recipe: each kit's plate, and its --max, plays its kit or its scene, its options on calls its scene lets a shot set", () => {
  const { VERBS } = require("../lib/tools/verbs");
  for (const { id, example } of kits.catalog("9:16")) {
    for (const max of [[], ["--max"]]) {
      const shot = JSON.parse(VERBS.kits.run(["recipe", id, ...max]).text.split("\n")[0]);
      // (a plate its id cannot play, close-lockup's example-closelockup, is its scene's shot)
      assert.ok(example ? shot.kit === id : shot.scene && !shot.kit, id);
      for (const call of Object.keys(shot.params.opts || {})) assert.ok(cardsOf.advertised(example || shot.scene)[call], `${id}: opts.${call} is no call its scene's OPTIONS name`);
    }
  }
  assert.match(VERBS.kits.run(["recipe", "ink-linocut"]).text, /\n\(left out, the plate's own drawing: parts\)$/);
  assert.throws(() => VERBS.kits.run(["recipe", "no-such-kit"]), /no kit no-such-kit/);
});

test("kits: only the owner's selection is listed, each kit with its mark, the kit it belongs to and what it does", () => {
  const { VERBS } = require("../lib/tools/verbs"), marks = require("../bench/plates/marks.json");
  const ids = kits.catalog("9:16").map((k) => k.id);
  assert.deepEqual(ids.filter((id) => !marks[id]), [], "every card is one the owner selected (bench/plates/marks.json)");
  assert.deepEqual(kits.choiceOf("charts"), { mark: "merge", kit: "charts", does: "[takes bars] FIGURES COMPARED OR CHANGING OVER TIME, VALUE-TRUE, BUILT AS THEY ARE SAID." });
  assert.deepEqual([kits.choiceOf("capability-ribbon").mark, kits.choiceOf("capability-ribbon").kit], ["keep", "ribbon"]);
  assert.equal(kits.choiceOf("no-such-kit"), null, "a card with no mark is no selected kit");
  const rows = VERBS.kits.run([]).text.split("\n");
  assert.equal(rows.length, ids.length);
  assert.match(rows.find((r) => r.startsWith("charts |")), /^charts \| chart \| merge \(charts\) \| about \d+ ms a frame .*\| \[takes bars\] FIGURES COMPARED OR CHANGING OVER TIME, VALUE-TRUE, BUILT AS THEY ARE SAID\.$/);
  assert.match(rows.find((r) => r.startsWith("freeze-drawn |")), /\| as freeze; Its plate: /, "a scene's later card names its first instead of repeating it");
  for (const gone of ["odometer", "odometer-count", "looks-crt", "shot-long"]) assert.ok(!rows.some((r) => r.startsWith(`${gone} |`)), `${gone} is not the owner's`);
});
