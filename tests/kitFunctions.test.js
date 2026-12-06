// The kits' function cards (engine/kits/functions/<kit>.json, scripts/kit-study.js): every studied kit's file holds its
// shape, covers its cards as they are today and points only at code that is there; the study's checks refuse a job that
// is no relation, a demo word in a job, a code reference that resolves nowhere and a card entry left uncovered.
require("./_env");
const test = require("node:test");
const assert = require("node:assert/strict");
const fs = require("node:fs");
const path = require("node:path");
const K = require("../lib/kits");
const S = require("../scripts/kit-study");

const DIR = path.join(__dirname, "..", "engine", "kits", "functions");
// (every selected kit is studied: a test of the unstudied path moves `kit`'s study aside for `fn`, then puts it back)
const unstudied = (kit, fn) => {
  const f = path.join(DIR, `${kit}.json`), aside = `${f}.aside`, had = fs.existsSync(f);
  if (had) fs.renameSync(f, aside);
  try { return fn(); } finally { if (had) fs.renameSync(aside, f); }
};

test("the parts' moves are all named in motion.md rule 1", () => {
  const rule = fs.readFileSync(path.join(__dirname, "..", "library", "craft", "motion.md"), "utf8").split("\n").find((l) => l.startsWith("1. "));
  for (const m of K.MOVES) assert.match(rule, new RegExp(`\\b${m}\\b`), m);
  assert.deepEqual(K.KINDS, require("../lib/board").KINDS);
});

test("every studied kit's function card has its shape, covers today's cards and resolves its code", () => {
  const files = fs.existsSync(DIR) ? fs.readdirSync(DIR).filter((f) => f.endsWith(".json")) : [];
  for (const f of files) {
    const kit = f.slice(0, -5), a = JSON.parse(fs.readFileSync(path.join(DIR, f), "utf8"));
    assert.equal(a.kit, kit, f);
    assert.ok(K.moveIndex().kits.has(kit), `${f}: ${kit} is no selected kit`);
    // (a kit changed since its study is no failure here: kits parts and the doctor say so, and its next study is checked whole)
    if (a.hash === K.studyHash(kit)) assert.deepEqual(S.check(a, kit), [], `${f}: node scripts/kit-study.js ${kit}`);
    else assert.ok(Array.isArray(a.parts) && a.parts.length && a.parts.every((p) => K.MOVES.includes(p.move)), f);
  }
});

test("the study's checks name what does not hold", () => {
  const good = { parts: [{ part: "ring", move: "reveal", takes: ["photo", "page"], job: "the viewer notices the one place that matters because a hand mark circles it on the source", fails: "on a drawing or as decoration; a plain crop of the place does better", code: "kit annotate --alpha", composes: ["seam: a ring the next beat opens through"], covers: ["annotated source", "loupe", "drain", "lit list"], carry: ["Tokyo, 1945"], look: "a map card under a label, a ring and two callouts" }], not_parts: [{ call: "redaction", why: "a mode of the same marks" }] };
  assert.deepEqual(S.check(good, "annotate"), []);
  const bad = JSON.parse(JSON.stringify(good));
  Object.assign(bad.parts[0], { move: "zoom", takes: ["video"], job: "Tokyo, 1945 in #ff0000", code: "HF.nothing | engine/src/engine/media.ts noSuchThing | kit nosuchcard", carry: ["Tokyo, 1945", "made up"] });
  bad.not_parts = [];
  const p = S.check(bad, "annotate").join("\n");
  for (const want of ["move \"zoom\"", "takes must be", "job must read", "hex colour", "the demo's \"Tokyo, 1945\"", "HF.nothing is no move", "has no noSuchThing", "kit nosuchcard is no card", "carry \"made up\"", "not covered and not in not_parts: redaction"]) assert.ok(p.includes(want), `${want}\n${p}`);
});

test("a kit's entries: its cards' calls, moves and ticked ALSO names once each, and the HF moves only it names", () => {
  const names = S.entriesOf("typecraft").map((e) => e.name);
  assert.ok(names.includes("type window") && names.includes("wordOpening") && names.includes("numberSteps"));
  assert.equal(names.filter((n) => n === "type window").length, 1, "a kit names each entry once");
  const hf = S.entriesOf("diagram").map((e) => e.name);
  assert.ok(hf.includes("HF.rack") && hf.includes("HF.count") && hf.includes("HF.dots"), "the catch-all moves are the diagram study's");
  assert.ok(!hf.includes("HF.reveal") && !hf.includes("HF.timeline"), "a move another kit's card owns, and the page's plumbing, are not");
});

test("the doctor WARNs a kit not studied or changed since, with the command; a copy with no study script says nothing", () => {
  const { checkStudies } = require("../lib/doctor");
  const w = checkStudies({ state: { unstudied: ["ink"], stale: ["map"] } })[0];
  assert.equal(w.level, "WARN");
  assert.match(w.detail, /ink \(not studied\), map \(changed since\)/);
  assert.equal(w.fix, "node scripts/kit-study.js ink map");
  assert.equal(checkStudies({ state: { unstudied: [], stale: [] } })[0].level, "PASS");
  assert.deepEqual(checkStudies({ script: path.join(DIR, "none.js") }), []);
});

test("kits parts: a kit, a kind or a move, each only its own list; a word of no list is refused with the vocabulary", () => {
  const { VERBS } = require("../lib/tools/verbs"), run = (...a) => VERBS.kits.run(["parts", ...a]);
  assert.match(run("annotate").text, /^`annotate\.[\w-]+` \| /);
  // (a "(<kit> was studied before its kit changed ...)" note may lead the list: not a part)
  const parts = (r) => r.text.split("\n").filter((l) => !l.startsWith("("));
  assert.ok(parts(run("--kind", "photo")).every((l) => / \| [^|]*\bphoto\b[^|]* \| /.test(l.split(" | ").slice(0, 3).join(" | ") + " | ")));
  assert.ok(parts(run("--move", "push")).every((l) => l.split(" | ")[1] === "push"));
  assert.match(unstudied("footage", () => run("footage").text), /^footage is not studied yet/, "footage the kit, not the kind");
  assert.throws(() => run("zoom"), /kinds: footage, person/);
  assert.throws(() => run("--move", "zoom"), /moves: push, reveal/);
});
