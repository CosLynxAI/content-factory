// The owner's gold intake (scripts/gold-intake.js, node run.js --gold): every outside step stubbed (no download, no
// measure, no Claude). What it writes for a gold reel, how its study is pinned to the measure, how an info reel's
// lesson reaches only the craft's knowledge files (anything else a proposal, applied only with --gold-apply), and that
// a buyer's release has none of it.
require("./_env");
const test = require("node:test");
const assert = require("node:assert/strict");
const fs = require("node:fs");
const path = require("node:path");
const { tmp } = require("./_fixtures");
const gi = require("../scripts/gold-intake");

const ROOT = path.resolve(__dirname, "..");
const URL = "https://www.instagram.com/reel/AbC123xyz/";

/** A factory to write into: the real catalogs and craft files, copied. */
function factory() {
  const root = tmp("gold-intake");
  for (const p of ["THIRD_PARTY.md", "library/shelf.json", "library/release.json", "library/craft/techniques.json", "lib/directorSession.js", "library/videos/gold-noise-pileup-calm-product/study.md"]) {
    fs.mkdirSync(path.dirname(path.join(root, p)), { recursive: true });
    fs.copyFileSync(path.join(ROOT, p), path.join(root, p));
  }
  return root;
}

const BD = { v: 1, fps: 24, seconds: 12.5, size: [1920, 1080], measured: "2026-10-26", heard: "", onsets: [[2.5, "low", 60, -8, false]], music: { drops: [], entries: [0.1], stops: [] }, ease: { "out-cubic": 1 },
  moments: [
    { id: "m1", at: [1.2, 1.5], frames: [29, 36], kind: "cut", box: [0, 0, 1, 1], family: "", technique: [], construction: null, motion: [], stagger: null, traits: {}, sound: [] },
    { id: "m2", at: [2.4, 2.9], frames: [58, 70], kind: "move", box: [0.1, 0.1, 0.5, 0.5], family: "", technique: [], construction: null, motion: [{ part: "element", kind: "travel", per_frame: [4, 9, 3], unit: "px/frame", total: 16, ease: "out-cubic", fit: 0.02, frames: 3 }], stagger: null, traits: {}, sound: [] },
  ] };

/** A study the checks take: the eight sections, the moments table and the sound table, `sound` its one sound row's time. */
const studyOf = ({ moment = "m2", sound = "1.234", type = "No word change was measured in it." } = {}) => `Our own study, in our words; the reel is its creator's.

## Why it is on the shelf

A cut lands, then a card travels in on an out-cubic curve. The owner chose it as gold: take the move, leave the look.

## Frame by frame

## 1. Card

- Kind: gold. 12.5 s, 1920x1080, 24 fps.

## 2. Hook (0-3 s)

- A hard cut at 1.2 s (m1), then a card travels in at 2.4 s (m2).

## 3. Beat sheet

| time | what is said (paraphrase) | on screen (medium, composition, motion) | transition in | sound |
|---|---|---|---|---|
| 0.0-1.2 | none | a dark frame | opens | music |
| 1.2-2.9 | none | a card travels in | hard cut | music, a hit |

## 4. Edit grammar

Two moves, one ease.

## 5. Story and value

A setup and a reveal.

## 6. Moments

| time | moment | what moves (measured) | how it is built | style traits | sound (UCS, offset) |
|---|---|---|---|---|---|
| 1.2-1.5 | m1 | the whole frame cuts | hard cut | none | 1.234 s, DSGNImpt, +34 ms |
| 2.4-2.9 | ${moment} | a card, 16 px in 3 frames, out-cubic | drawn card | none | none |

## What makes it work

- [ ] The hit lands on the cut (m1, 1.234 s).

## 7. Type

${type}

## 8. Sound design, in full

A soft synth bed enters at 0.1 s.

| time | stem | UCS | what it is | lands on |
|---|---|---|---|---|
| ${sound} | other | DSGNImpt | a short synthetic thud | m1, +34 ms |
`;

const fields = (over = {}) => ({ slug: "gold-cut-then-card-glide", title: "A cut, then a card glides in (hard cut, eased travel)", why: "A hard cut lands on a designed hit, then one card travels in on an out-cubic curve.", tags: ["cut", "travel"], engine: "unknown", group: "form", device: "a hard cut on a designed hit, then one drawn card travelling in on an out-cubic curve over three frames", serves: ["concept", "film"], made: "unknown", hand_made: false, study: studyOf(), ...over });

const SWAPS = { fps: 24, moments: [
  { id: "m3", at: [3, 3.1], kind: "swap", box: [0.1, 0.6, 0.9, 0.75] }, { id: "m4", at: [4, 4.1], kind: "swap", box: [0.1, 0.62, 0.9, 0.76] },
  { id: "m5", at: [5, 5.1], kind: "swap", box: [0.12, 0.6, 0.88, 0.74] }, { id: "m6", at: [6, 6.1], kind: "swap", box: [0.1, 0.6, 0.9, 0.75] },
  { id: "m7", at: [7, 7.1], kind: "move", box: [0, 0, 1, 1] },
] };
const TYPE_ROWS = (t) => `| time | moment | face | size against the running words | entry | carried or covered by | sound |\n|---|---|---|---|---|---|---|\n| ${t} | m3 | a geometric sans, bold, upper case | 4x the running line | cuts in | a bar | none |`;

test("the type study: the word changes are the breakdown's swaps, spread at most 16; a row of the type table is pinned to one within 2 frames; no change measured, no table needed; the captions are measured from the swaps in the speech", () => {
  const ex = require("../lib/examples");
  assert.deepEqual(ex.typeEvents(SWAPS).map((e) => e.id), ["m3", "m4", "m5", "m6"], "swaps only");
  const many = { moments: Array.from({ length: 40 }, (_, i) => ({ id: `m${i}`, at: [i, i + 0.1], kind: "swap", box: [0, 0, 1, 1] })) };
  assert.equal(ex.typeEvents(many).length, 16);
  assert.deepEqual([ex.typeEvents(many)[0].id, ex.typeEvents(many)[15].id], ["m0", "m39"], "the first and the last kept");
  assert.deepEqual(ex.typeProblems(studyOf({ type: TYPE_ROWS("3.04") }), SWAPS), [], "3.04 s is 1 frame from m3's 3.00 s");
  assert.match(ex.typeProblems(studyOf({ type: TYPE_ROWS("3.2") }), SWAPS)[0], /type m3: its row's time 3\.2 is not its measured 3\.00 s \(within 2 frames\)/);
  assert.match(ex.typeProblems(studyOf({ type: "No word change was measured in it." }), SWAPS)[0], /needs a table with the columns "time" and "moment" first: word changes were measured/);
  assert.match(ex.typeProblems(studyOf({ type: TYPE_ROWS("3.0").replace("| m3 |", "| m9 |") }), SWAPS)[0], /names no measured word change/);
  assert.deepEqual(ex.typeProblems(studyOf(), BD), [], "no swap measured: a sentence is enough");
  assert.match(ex.typeProblems("## 6. Moments\n", BD)[0], /needs "## 7\. Type"/);
  assert.match(ex.typeAsk([{ id: "m3", at: 3 }, { id: "m4", at: 4 }]), /the last 2 images .* m3 at 3\.00 s; m4 at 4\.00 s/);
  const words = Array.from({ length: 8 }, (_, i) => ({ w: `w${i}`, start: 2.5 + i * 0.5, end: 2.9 + i * 0.5 }));
  assert.deepEqual(ex.captionsOf(SWAPS, words), { words: 2, place: "band" }, "8 words over 4 caption-like swaps in the lower half: 2 a page");
  assert.equal(ex.captionsOf(SWAPS, []), null, "no speech, no captions");
  assert.equal(ex.captionsOf({ moments: SWAPS.moments.slice(0, 3) }, words), null, "under 4 swaps");
  assert.equal(ex.captionsOf({ moments: SWAPS.moments.map((m) => ({ ...m, box: [0, 0.1, 0.5, 0.2] })) }, words), null, "swaps in the top half are no captions");
});

/** The steps, stubbed: `answers` the study call's replies in turn, `info` the info step's. */
function stubs({ answers = [fields()], info = null, seen = {} } = {}) {
  return {
    fetch: async (url, dir) => { seen.dir = dir; const video = path.join(dir, "got.mp4"); fs.writeFileSync(video, "creator's video"); return { video, info: { uploader: "Some Studio", channel: "somestudio", description: "a caption", like_count: 10, comment_count: 2 } }; },
    crop: (video) => ({ video }),
    size: () => [1920, 1080],
    measure: () => JSON.parse(JSON.stringify(BD)),
    motion: () => ({ v: 1, seconds: 12.5 }),
    stems: () => { seen.stems = (seen.stems || 0) + 1; return { vocals: "vocals.wav" }; },
    sound: () => ({ v: 1, hits: 1, hitsPerSec: 0.1 }),
    hits: async () => [{ t: 1.234, stem: "mix", band: "low", hz: 60, db: -8, tonal: false, label: "a cinematic trailer impact hit", kind: "impact", score: 0.6 }],
    transcribe: async () => [],
    name: async (video, b, { tmp }) => { assert.ok(fs.existsSync(tmp), "its images folder is made"); return { ...b, heard: "claude+clap", moments: b.moments.map((m) => ({ ...m, family: "named" })) }; },
    typeFrames: () => ({ events: [], files: [] }),
    images: () => [],
    ask: async (a) => { (seen.prompts ||= []).push(a.prompt); return JSON.stringify(answers.shift() || {}); },
    info: async () => info,
  };
}

test("--gold: a gold reel's whole set is written (its folder, the owner's notes, five verdicts, shelf line, credit, recipe with its download), and the creator's video is gone", async () => {
  const root = factory(), seen = {};
  const r = await gi.intake({ url: URL, note: "the cut on the hit", root, state: tmp("gold-state"), steps: stubs({ seen }), today: "2026-10-26" });
  assert.equal(r.slug, "gold-cut-then-card-glide");
  const dir = path.join(root, "library/videos", r.slug);
  assert.deepEqual(fs.readdirSync(dir).sort(), ["breakdown.json", "meta.json", "motion.json", "sound.json", "study.md"], "one pass: its sound read too");
  const meta = JSON.parse(fs.readFileSync(path.join(dir, "meta.json"), "utf8"));
  assert.deepEqual(meta.study, { by: "cli", heard: true }, "the study's origin: this intake, its sound heard");
  assert.equal(meta.sha256, require("node:crypto").createHash("sha256").update("creator's video").digest("hex"));
  const sound = JSON.parse(fs.readFileSync(path.join(dir, "sound.json"), "utf8"));
  assert.deepEqual([sound.hitsPerSec, sound.stemHits.map((h) => h.t)], [0.1, [1.234]], "the sound read from the same stems as the hits, the hits kept in it");
  assert.equal(seen.stems, 1, "Demucs runs once");
  assert.equal(meta.url, URL);
  assert.equal(meta.author, "Some Studio (@somestudio)");
  assert.match(fs.readFileSync(path.join(dir, "study.md"), "utf8"), /^# A cut, then a card glides in[\s\S]*- \*\*Length:\*\* 13 s, 1920x1080[\s\S]*## 8\. Sound design, in full/);
  const bd = JSON.parse(fs.readFileSync(path.join(dir, "breakdown.json"), "utf8"));
  assert.equal(bd.heard, "claude+clap");
  assert.ok(!bd.moments.some((m) => "rebuild" in m), "no rebuild check (dropped by the owner, 2026-11-01)");
  assert.match(fs.readFileSync(path.join(root, "owner/videos", r.slug, "prompt.md"), "utf8"), /## The owner's note\n\nthe cut on the hit/);
  const verdicts = JSON.parse(fs.readFileSync(path.join(root, "library/release.json"), "utf8")).verdicts;
  assert.deepEqual(["meta.json", "prompt.md", "study.md", "motion.json", "breakdown.json", "sound.json"].map((f) => verdicts[`videos/${r.slug}/${f}`]?.verdict), ["keep", "replace", "keep", "keep", "keep", "keep"]);
  const line = JSON.parse(fs.readFileSync(path.join(root, "library/shelf.json"), "utf8")).films.find((f) => f.slug === r.slug);
  assert.deepEqual(line, { slug: r.slug, group: "form", device: fields().device, serves: ["concept", "film"], vertical: false });
  const rows = fs.readFileSync(path.join(root, "THIRD_PARTY.md"), "utf8").split("\n").filter((l) => l.startsWith("| gold-")).map((l) => l.split(" | ")[0].slice(2));
  assert.ok(rows.includes(r.slug) && rows.every((s, i) => !i || s >= rows[i - 1]), "credited, in slug order");
  const recipe = JSON.parse(fs.readFileSync(path.join(root, "owner/recipes.json"), "utf8")).items[`videos/${r.slug}/`];
  assert.deepEqual([recipe.download, recipe.seconds, recipe.size], [{ source: URL, get: "yt-dlp" }, 12.5, "1920x1080"]);
  assert.ok(!fs.existsSync(path.join(root, "library/recipes.json")), "the public recipes are never written: a creator's reel is the owner's recipe alone");
  assert.ok(!fs.existsSync(seen.dir), "the temporary folder with the creator's video is removed");
  await assert.rejects(gi.intake({ url: URL, root, steps: stubs() }), /gold already: gold-cut-then-card-glide/, "the same reel twice is refused before any download");
});

test("--gold: no stems, no sound.json and no verdict for it; --again studies a gold reel again under its slug, its measure of the same video kept (no Demucs, CLAP, measure or naming)", async () => {
  const root = factory();
  const noStems = { ...stubs(), stems: () => ({ missing: "not here" }), sound: () => null };
  const r = await gi.intake({ url: URL, root, state: tmp("gold-state"), steps: noStems });
  const dir = path.join(root, "library/videos", r.slug);
  const verdict = () => JSON.parse(fs.readFileSync(path.join(root, "library/release.json"), "utf8")).verdicts[`videos/${r.slug}/sound.json`];
  const study = () => JSON.parse(fs.readFileSync(path.join(dir, "meta.json"), "utf8")).study;
  assert.ok(!fs.existsSync(path.join(dir, "sound.json")));
  assert.equal(verdict(), undefined, "a verdict only for a file it wrote");
  assert.deepEqual(study(), { by: "cli", heard: false });
  // (--again, with stems this time: the sound is read; its breakdown and motion print are this video's, so kept)
  const shelf = fs.readFileSync(path.join(root, "library/shelf.json"), "utf8");
  const measured = () => { throw new Error("measured twice"); };
  fs.writeFileSync(path.join(dir, "meta.json"), JSON.stringify({ ...JSON.parse(fs.readFileSync(path.join(dir, "meta.json"), "utf8")), model: "hand-made" }));
  const again = await gi.intake({ url: URL, again: true, root, state: tmp("gold-state"), steps: { ...stubs({ answers: [fields({ slug: "gold-another-name" })] }), measure: measured, motion: measured, name: measured } });
  assert.equal(again.slug, r.slug, "its slug is kept");
  assert.ok(!again.files.some((f) => /shelf\.json|THIRD_PARTY|recipes/.test(f)), "its shelf line, credit and recipe stay");
  assert.equal(fs.readFileSync(path.join(root, "library/shelf.json"), "utf8"), shelf);
  assert.ok(fs.existsSync(path.join(dir, "sound.json")) && verdict());
  assert.deepEqual(study(), { by: "cli", heard: true });
  assert.equal(JSON.parse(fs.readFileSync(path.join(dir, "meta.json"), "utf8")).model, "hand-made", "its credit stays when the study says nothing new");
  // (once more: its hits and sound read are kept too)
  const sound = fs.readFileSync(path.join(dir, "sound.json"), "utf8");
  const third = await gi.intake({ url: URL, again: true, root, state: tmp("gold-state"), steps: { ...stubs(), measure: measured, motion: measured, name: measured, stems: measured, hits: measured, sound: measured } });
  assert.ok(!third.files.includes(`library/videos/${r.slug}/sound.json`), "nothing heard twice");
  assert.equal(fs.readFileSync(path.join(dir, "sound.json"), "utf8"), sound);
});

test("--gold: a study is pinned to the measure: a moment row naming no measured moment, or a sound with no onset near, is sent back once, then nothing is written", async () => {
  const bad = fields({ study: studyOf({ moment: "m9", sound: "5.000" }) });
  const seen = {};
  const root = factory();
  const r = await gi.intake({ url: URL, root, state: tmp("gold-state"), steps: stubs({ answers: [bad, fields()], seen }) });
  assert.equal(r.slug, "gold-cut-then-card-glide");
  assert.match(seen.prompts[1], /moment row "m9" names no measured moment/);
  assert.match(seen.prompts[1], /sound row 5\.000: no measured onset within 30 ms/);
  const root2 = factory();
  await assert.rejects(gi.intake({ url: URL, root: root2, steps: stubs({ answers: [bad, bad] }) }), /after two rounds, so nothing was written/);
  assert.equal(fs.readFileSync(path.join(root2, "library/shelf.json"), "utf8"), fs.readFileSync(path.join(ROOT, "library/shelf.json"), "utf8"));
});

test("--gold: a story whose arc is nested under its label is sent back, so no study lands that the shelf's digest reads as its label alone", async () => {
  const nested = studyOf().replace("A setup and a reveal.", "- Arc:\n  - setup: a dark frame (m1);\n  - the turn: a card travels in (m2).\n- What the viewer gets: a cut and a glide to take.");
  const opener = studyOf().replace("A setup and a reveal.", "- Structure:\n- setup, then the turn.");
  const problem = /"## 5\. Story and value" opens with the story's arc on one line/;
  assert.ok(gi.studyProblems(nested).some((p) => problem.test(p) && p.includes("has its arc in the lines nested under it")), gi.studyProblems(nested).join(" | "));
  assert.ok(gi.studyProblems(opener).some((p) => problem.test(p) && p.includes("only opens a list")));
  for (const ok of [studyOf(), studyOf().replace("A setup and a reveal.", "- Arc: setup (m1), then the turn (m2).\n- Pacing:\n  - Holds: through m2.")]) assert.ok(!gi.studyProblems(ok).some((p) => problem.test(p)), "one line, a nested list after it is fine");
  // (the intake: sent back once with the reason, then written; what lands is a line the digest reads)
  const seen = {};
  const r = await gi.intake({ url: URL, root: factory(), state: tmp("gold-state"), steps: stubs({ answers: [fields({ study: nested }), fields()], seen }) });
  assert.equal(r.slug, "gold-cut-then-card-glide");
  assert.match(seen.prompts[1], problem);
  assert.equal(require("../lib/shelf").storyIn(nested).story, "Arc:", "what the digest would have read");
});

test("--gold --kind info: the lesson is written only into the craft's knowledge files; an edit anywhere else is a proposal, applied only by --gold-apply", async () => {
  const root = factory(), state = tmp("gold-state");
  const rules = fs.readFileSync(path.join(root, "library/craft/techniques.json"), "utf8");
  const prompt = fs.readFileSync(path.join(root, "lib/directorSession.js"), "utf8");
  const ruleLine = rules.split("\n").find((l) => /^\s*"for": ".{30,}",$/.test(l));
  const promptLine = prompt.split("\n").find((l) => /^const /.test(l));
  const info = { lesson: "a hit sells a cut", edits: [
    { path: "library/craft/techniques.json", find: ruleLine, replace: ruleLine.replace(/",$/, ` A hit on the cut's first frame sells it (m1).",`), why: "m1: the hit at 1.234 s" },
    { path: "lib/directorSession.js", find: promptLine, replace: `${promptLine} // changed`, why: "m2" },
  ] };
  const r = await gi.intake({ url: URL, kind: "info", root, state, steps: stubs({ info }) });
  assert.equal(r.slug, "info-abc123xyz");
  assert.deepEqual(r.files, ["library/craft/techniques.json"], "no library entry, and only the knowledge file written");
  assert.ok(fs.readFileSync(path.join(root, "library/craft/techniques.json"), "utf8").includes("A hit on the cut's first frame sells it (m1)."));
  assert.equal(fs.readFileSync(path.join(root, "lib/directorSession.js"), "utf8"), prompt, "a prompt in lib/ is never edited by the intake");
  assert.equal(r.proposals, 1);
  const md = fs.readFileSync(path.join(state, r.slug, "proposals.md"), "utf8");
  assert.ok(md.includes("## 1. lib/directorSession.js") && md.includes(`-${promptLine}`) && md.includes(`+${promptLine} // changed`), "the proposal shows its diff");
  await assert.rejects(gi.intake({ url: URL, kind: "info", root, state, steps: stubs({ info }) }), /taken in as info already/);
  assert.equal(gi.apply(r.slug, 1, { root, state }), "lib/directorSession.js");
  assert.ok(fs.readFileSync(path.join(root, "lib/directorSession.js"), "utf8").includes(`${promptLine} // changed`));
  assert.throws(() => gi.apply(r.slug, 1, { root, state }), /was applied on/);
});

test("--gold-restudy: a named film's study is written again under its old header, pinned to the measure; one that fails its checks twice stays as it was", async () => {
  const slug = "gold-cut-then-card-glide", header = "# A cut, then a card glides in (hard cut)\n\n- **Source:** https://www.instagram.com/reel/AbC123xyz/\n\nOur study, written in our own words.\n\n";
  const setup = (heard) => {
    const root = factory(), dir = path.join(root, "library/videos", slug);
    fs.mkdirSync(dir, { recursive: true });
    fs.mkdirSync(path.join(root, "owner/videos", slug), { recursive: true });
    fs.writeFileSync(path.join(dir, "breakdown.json"), JSON.stringify({ ...BD, heard, moments: BD.moments.map((m) => ({ ...m, family: "named" })) }));
    fs.writeFileSync(path.join(dir, "study.md"), `${header}${studyOf({ sound: "1.234" }).replace(/^[^\n]*\n\n/, "").replace("Two moves, one ease.", "OLD EDIT GRAMMAR")}`);
    fs.writeFileSync(path.join(dir, "meta.json"), JSON.stringify({ title: "A cut", tags: ["cut"] }));
    fs.writeFileSync(path.join(root, "owner/videos", slug, "prompt.md"), "# x\n\n## The owner's note\n\nthe cut on the hit\n\n## The creator's caption\n\n(none)\n\n## Transcript\n\n(no speech)\n");
    return { root, file: path.join(dir, "study.md") };
  };
  const steps = (answers, seen) => ({ ...stubs({ answers, seen }), video: async (s) => { seen.slug = s; return "x.mp4"; } });
  await assert.rejects(gi.restudy({ slug, ...setup(""), steps: steps([], {}) }), /is not named yet/);
  const { root, file } = setup("claude+clap"), seen = {};
  const r = await gi.restudy({ slug, root, steps: steps([{ study: `Our own sentence, to be dropped.\n\n${studyOf({ sound: "1.234" }).replace("Two moves, one ease.", "NEW EDIT GRAMMAR")}` }], seen) });
  assert.deepEqual([r.slug, r.rounds, seen.slug], [slug, 1, slug]);
  const out = fs.readFileSync(file, "utf8");
  assert.ok(out.startsWith(header), "the header it had stays");
  assert.match(out, /NEW EDIT GRAMMAR[\s\S]*## 8\. Sound design, in full/);
  assert.doesNotMatch(out, /to be dropped|OLD EDIT GRAMMAR/);
  assert.match(seen.prompts[0], /BEGIN UNTRUSTED CURRENT STUDY[\s\S]*OLD EDIT GRAMMAR/, "the call sees the current study");
  const bad = { study: studyOf({ moment: "m9", sound: "5.000" }) }, again = setup("claude+clap"), before = fs.readFileSync(again.file, "utf8");
  await assert.rejects(gi.restudy({ slug, ...again, steps: steps([bad, bad], {}) }), /still breaks the factory's rules after two rounds, so it stays as it was/);
  assert.equal(fs.readFileSync(again.file, "utf8"), before, "nothing is written");
  // (an old study is told so; once restudied its sound read is beside it with its verdict, and its meta says it is heard)
  assert.match(seen.prompts[0], /CURRENT STUDY \(this reel's own; written before its sound was heard\)/);
  const dir = path.dirname(file);
  assert.deepEqual(JSON.parse(fs.readFileSync(path.join(dir, "meta.json"), "utf8")).study, { by: "old", heard: true });
  assert.ok(JSON.parse(fs.readFileSync(path.join(root, "library/release.json"), "utf8")).verdicts[`videos/${slug}/sound.json`]);
  assert.ok(require("../lib/hearing").fullyHeard(dir), "the one count: fully heard");
});

test("--gold-restudy of a CLI frame study: only its moments and sound sections are replaced, whatever the call sends for the rest", async () => {
  const slug = "gold-cut-then-card-glide", root = factory(), dir = path.join(root, "library/videos", slug), seen = {};
  fs.mkdirSync(dir, { recursive: true });
  fs.mkdirSync(path.join(root, "owner/videos", slug), { recursive: true });
  fs.writeFileSync(path.join(dir, "breakdown.json"), JSON.stringify({ ...BD, heard: "claude+clap" }));
  const frame = studyOf().replace("Two moves, one ease.", "THE FRAME STUDY'S EDIT GRAMMAR").replace("| 2.4-2.9 | m2 |", "| 2.6-2.9 | m2 |");
  fs.writeFileSync(path.join(dir, "study.md"), `# A cut\n\n${frame}`);
  fs.writeFileSync(path.join(dir, "meta.json"), JSON.stringify({ title: "A cut", tags: ["cut"], study: { by: "cli", heard: false } }));
  fs.writeFileSync(path.join(root, "owner/videos", slug, "prompt.md"), "# x\n\n## The owner's note\n\n(none)\n\n## The creator's caption\n\n(none)\n\n## Transcript\n\n(no speech)\n");
  const answer = { study: studyOf().replace("Two moves, one ease.", "A REWRITTEN EDIT GRAMMAR").replace("A setup and a reveal.", "A REWRITTEN STORY.") };
  const r = await gi.restudy({ slug, root, steps: { ...stubs({ answers: [answer], seen }), video: async () => "x.mp4" } });
  assert.equal(r.rounds, 1, "its stale moment row (m2 at 2.6 s) is replaced from the answer, so it pins");
  const out = fs.readFileSync(path.join(dir, "study.md"), "utf8");
  assert.match(out, /THE FRAME STUDY'S EDIT GRAMMAR/);
  assert.match(out, /A setup and a reveal\./);
  assert.doesNotMatch(out, /REWRITTEN/, "the guard: the frame study's other sections are the code's to keep");
  assert.match(out, /\| 2\.4-2\.9 \| m2 \|/, "its moments are the answer's");
  assert.doesNotMatch(seen.prompts[0], /written before its sound was heard/, "a CLI study is never called unheard");
  assert.deepEqual(JSON.parse(fs.readFileSync(path.join(dir, "meta.json"), "utf8")).study, { by: "cli", heard: true });
  assert.equal(gi.withSoundSections("## 1. Card\n\nA\n\n## 6. Moments\n\nOLD\n\n## 7. Type\n\nT\n", "## 1. Card\n\nB\n\n## 6. Moments\n\nNEW\n"), "## 1. Card\n\nA\n\n## 6. Moments\n\nNEW\n\n## 7. Type\n\nT\n");
});

test("gold making is the maintainers': no file of lib or run.js requires the intake or the naming but through ownerScript", () => {
  const { leftOut } = require("../scripts/make-release");
  const shipped = require("node:child_process").spawnSync("git", ["ls-files", "lib", "run.js"], { cwd: ROOT, encoding: "utf8" }).stdout.split("\n").filter((f) => f.endsWith(".js") && !leftOut(f));
  for (const f of shipped) assert.doesNotMatch(fs.readFileSync(path.join(ROOT, f), "utf8"), /require\(\s*["'][./]*scripts\/|require\(\s*["'][./]*rebuildCheck/, `${f} requires gold-making code`);
  for (const gone of ["name", "namePrompt", "carryNames"]) assert.equal(require("../lib/breakdown")[gone], undefined, `breakdown.${gone} is the owner's`);
  for (const gone of ["makeBreakdowns", "namingDue", "dailyNaming"]) assert.equal(require("../lib/shelf")[gone], undefined, `shelf.${gone} is the owner's`);
  assert.equal(require("../lib/studio/control").spawnNaming, undefined);
  const { ownerScript } = require("../lib/util/paths");
  assert.equal(ownerScript("no-such-script"), null, "a missing script says so");
  assert.equal(typeof ownerScript("gold-naming").dailyNaming, "function");
  const run = fs.readFileSync(path.join(ROOT, "run.js"), "utf8");
  assert.match(run, /--gold is the owner's gold intake: it is not part of this copy/);
  assert.match(run, /--shelf-naming is the owner's gold naming: it is not part of this copy/);
});
