// Watching gold before making: what a stage reads of a film's study (library.studyOf: all of it, never rules), the gold
// moments, and the arsenal by sight (lib/kits.js).
require("./_env");
const test = require("node:test");
const assert = require("node:assert/strict");
const fs = require("node:fs");
const path = require("node:path");
const { tmp, hasFfmpeg } = require("./_fixtures");

const library = require("../lib/library");
const kits = require("../lib/kits");
const { MEDIUMS } = require("../lib/mediums");

const STUDY = `# A film

## Why it is on the shelf

One plate a word.

## 1. Card

- Duration 10 s, 9 cuts; first 5 s: 6 cuts.

## 2. Hook (0-3 s)

- Frame 0: a red onion.

## 3. Beat sheet

| time | what is said (paraphrase) | on screen (medium, composition, motion) | transition in | sound |
|---|---|---|---|---|
| 0.0-1.0 | "Onion." | A long description of the plate that stays out | hard cut | a thud on the cut |

## 4. Edit grammar

Hard cuts only.

### Graphic components

A table of sizes that stays out.

### SFX inventory

A riser before the turn.

## 5. Story and value

A method run live.

## 6. Sound design, in full

| time | what plays |
|---|---|
| 0.5 | a low drone |

## What makes it work

- [ ] Each plate is the word.
`;

test("studyOf: a study's sections whole, never its tables of rows by time (studyRows gives a window's) nor a section of rules for the factory", () => {
  const dir = tmp("study");
  fs.writeFileSync(path.join(dir, "study.md"), `${STUDY}\n## Rebuilding it on the film engine (rules for the factory, by stage)\n\n- [concept] Copy this.\n`.replace(/\n/g, "\r\n"));
  const told = library.studyOf({ promptFile: path.join(dir, "study.md") });
  for (const s of ["## Why it is on the shelf\nOne plate a word.", "## 2. Hook (0-3 s)\n- Frame 0: a red onion.", "### Graphic components\nA table of sizes that stays out.", "### SFX inventory\nA riser before the turn.", "| 0.5 | a low drone |", "## What makes it work\n- [ ] Each plate is the word."]) assert.ok(told.includes(s), s);
  for (const s of ["Rebuilding", "Copy this", "\r", "\n\n", "Onion.", "what is said"]) assert.ok(!told.includes(s), JSON.stringify(s));
  fs.writeFileSync(path.join(dir, "flat.md"), `# Notes\n\n${"word ".repeat(1000)}`);
  assert.equal(library.studyOf({ promptFile: path.join(dir, "flat.md") }).length, 5007, "a study without sections is told whole");
  assert.equal(library.studyOf({ promptFile: path.join(dir, "none.md") }), "");
});

test("goldMoments.studyRows: the rows of a study's time tables that overlap a window, under their section; none outside it", () => {
  const gm = require("../lib/goldMoments");
  const dir = tmp("study-rows");
  fs.writeFileSync(path.join(dir, "study.md"), STUDY);
  const film = library.film;
  library.film = (slug) => (slug === "gold-x" ? { slug, promptFile: path.join(dir, "study.md") } : null);
  try {
    assert.match(gm.studyRows("gold-x", 0.5, 2), /^## 3\. Beat sheet\n\| time \| what is said .*\n\| 0\.0-1\.0 \| "Onion\." \|/);
    assert.equal(gm.studyRows("gold-x", 2, 3), "");
    assert.ok(!gm.studyRows("gold-x", 0, 1).includes("drone"), "a sound design table stays in the study, not in a window's rows");
  } finally {
    library.film = film;
  }
});

test("goldMoments: a breakdown measured but not named is matched by its study's beat sheet; a named moment by its own words", () => {
  const gm = require("../lib/goldMoments");
  const dir = tmp("gm-named");
  fs.writeFileSync(path.join(dir, "study.md"), STUDY);
  fs.mkdirSync(path.join(dir, "videos", "gold-x"), { recursive: true });
  const moment = (id, at, family) => ({ id, at, frames: [0, 1], kind: "move", family, motion: [], sound: [] });
  const write = (moments) => fs.writeFileSync(path.join(dir, "videos", "gold-x", "breakdown.json"), JSON.stringify({ v: 2, moments }));
  const [film, lib] = [library.film, Object.getOwnPropertyDescriptor(library, "LIB")];
  library.film = (slug) => (slug === "gold-x" ? { slug, promptFile: path.join(dir, "study.md") } : null);
  Object.defineProperty(library, "LIB", { get: () => dir, configurable: true });
  try {
    write([moment("m1", [0.4, 0.9], "")]);
    assert.deepEqual(gm.search("an onion lands with a thud", { slugs: ["gold-x"] }).map((m) => [m.from, m.to]), [[0, 1]], "matched by its study's beat sheet");
    write([moment("m1", [0.4, 0.9], "a slab of type slammed in")]);
    assert.deepEqual(gm.search("a slab of type", { slugs: ["gold-x"] }).map((m) => [m.from, m.to]), [[0.4, 0.9]], "a named moment by its own words");
    assert.deepEqual(gm.search("relief", { slugs: ["gold-x"] }), [], "no feeling the study names");
    fs.writeFileSync(path.join(dir, "study.md"), STUDY.replace("A method run live.", "A method run live; why it gets shared: the pileup's exhaustion turns to relief."));
    assert.deepEqual(gm.search("relief after exhaustion", { slugs: ["gold-x"] }).map((m) => [m.from, m.to]), [[0.4, 0.9]], "a moment found by the feeling its film's story names");
  } finally {
    library.film = film;
    Object.defineProperty(library, "LIB", lib);
  }
});

test("goldMoments search and the shelf moments verb: every shelf film's moments ranked against words, as slug@from-to; shelf open writes the study with its sound read and the motion strip", async () => {
  const gm = require("../lib/goldMoments");
  const dir = tmp("gm-search");
  fs.writeFileSync(path.join(dir, "study.md"), STUDY);
  fs.mkdirSync(path.join(dir, "videos", "gold-x"), { recursive: true });
  fs.writeFileSync(path.join(dir, "videos", "gold-x", "breakdown.json"), JSON.stringify({ v: 2, moments: [{ id: "m1", at: [2, 3], frames: [0, 1], kind: "move", family: "a slab of type slammed in", motion: [], sound: [] }, { id: "m2", at: [5, 6], frames: [0, 1], kind: "move", family: "a slow orbit round a globe", motion: [], sound: [] }] }));
  const [film, lib] = [library.film, Object.getOwnPropertyDescriptor(library, "LIB")];
  library.film = (slug) => (slug === "gold-x" ? { slug, promptFile: path.join(dir, "study.md") } : null);
  Object.defineProperty(library, "LIB", { get: () => dir, configurable: true });
  try {
    assert.deepEqual(gm.search("type slammed", { slugs: ["gold-x"] }), [{ slug: "gold-x", from: 2, to: 3 }]);
    assert.deepEqual(gm.search("orbit globe type", { slugs: ["gold-x"], n: 1 }).map((m) => m.from), [5]);
    assert.deepEqual(gm.search("nothing alike", { slugs: ["gold-x"] }), []);
  } finally {
    library.film = film;
    Object.defineProperty(library, "LIB", lib);
  }
  // the verb on the real shelf: lines a watch can take, and one film opened whole into the workspace
  const { VERBS } = require("../lib/tools/verbs");
  const ws = tmp("gm-verb");
  const found = (await VERBS.shelf.run(["moments", "a camera push", "--n", "5"], { ws })).text.split("\n");
  assert.ok(found.length <= 5 && found.every((l) => /^[a-z0-9-]+@[\d.]+-[\d.]+$/.test(l)), found.join(" | "));
  const slug = require("../lib/shelf").load().films[0].slug;
  const opened = await VERBS.shelf.run(["open", slug], { ws });
  assert.ok(opened.files.includes(`out/shelf/${slug}-study.md`), opened.files.join(", "));
  const study = fs.readFileSync(path.join(ws, "out", "shelf", `${slug}-study.md`), "utf8");
  assert.match(study, /SOUND MEASURED/);
  assert.ok(!/^\| *time *\| *(moment|what is said)/im.test(study), "the opened study holds no beat sheet or moments table");
  const window = (await VERBS.shelf.run(["open", slug, "--at", "0-3"], { ws })).text;
  assert.match(window, /^## .*\n\| time \|/m, "--at prints the rows of that window");
  assert.throws(() => VERBS.shelf.run(["open", slug, "--at", "soon"], { ws }), /--at takes seconds/);
});

test("kits: every plate is a kit of a medium or its own; every medium has one; a medium's first kit's plate is its example", () => {
  const all = kits.catalog();
  assert.ok(all.length > 40, String(all.length));
  assert.equal(new Set(all.map((k) => k.id)).size, all.length);
  for (const m of MEDIUMS) assert.ok(all.some((k) => k.medium === m.key), `${m.key} has a kit`);
  const ink = all.find((k) => k.id.startsWith("ink-"));
  assert.equal(kits.mediumOf(ink.id), "sketch");
  assert.equal(kits.mediumOf("no-such-kit"), "");
  const first = (m) => all.find((k) => k.medium === m).plate;
  assert.equal(path.basename(first("chart")), "charts.jpg", "a medium's first kit is the plate named as its example");
  assert.ok(kits.keysOf("capability-physics").includes("3D stage"), kits.keysOf("capability-physics").join());
});

test("kits: how often the last reels used each kit (its id named, or what its example calls measured in the look), and a legend that says so", () => {
  const recent = [{ kits: ["capability-physics"] }, { look: { measured: { kit: ["3D stage"] } } }, { look: { measured: { kit: ["chart"] } } }];
  const used = kits.usage(recent);
  assert.equal(used["capability-physics"], 2);
  assert.equal(used.charts, 1);
  assert.equal(used.footage, 0);
  const legend = kits.legend([{ file: "b1.jpg", kits: ["capability-physics", "charts"] }], recent);
  // (each tile also carries its cost a frame and latest bench score where it has them: kits.msOf, kits.scoreOf)
  const tile = (id, medium, n) => `${id} \\(${medium}(?:; motion tile)?(?:; \\d+ ms a frame)?(?:; bench [\\d.]+)?; ${n} of the last 3 reels\\)`;
  assert.match(legend, new RegExp(`^Board 1, left to right, top to bottom: 1\\. ${tile("capability-physics", "3d", 2)}; 2\\. ${tile("charts", "chart", 1)}$`));
});

test("kits: the boards tile every plate in catalog order, kept until a plate changes", { skip: !hasFfmpeg }, () => {
  const boards = kits.boards();
  assert.deepEqual(boards.flatMap((b) => b.kits), kits.catalog().map((k) => k.id));
  assert.ok(boards.every((b) => b.kits.length <= kits.BOARD.cols * kits.BOARD.rows && fs.existsSync(b.file)));
  const at = fs.statSync(boards[0].file).mtimeMs;
  assert.equal(kits.boards()[0].file, boards[0].file);
  assert.equal(fs.statSync(boards[0].file).mtimeMs, at, "made once");
  // (a board made again replaces the one of its place made from older plates; another place's board stays)
  const dir = path.dirname(boards[0].file);
  const [stale, other] = [path.join(dir, "board-1-stale.jpg"), path.join(dir, "board-99-stale.jpg")];
  for (const f of [stale, other]) fs.writeFileSync(f, "x");
  fs.rmSync(boards[0].file);
  assert.equal(kits.boards()[0].file, boards[0].file);
  assert.ok(!fs.existsSync(stale) && fs.existsSync(other));
  fs.rmSync(other);
});
