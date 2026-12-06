require("./_env"); // isolated even when run on its own
const test = require("node:test");
const assert = require("node:assert/strict");
const fs = require("node:fs");
const os = require("node:os");
const path = require("node:path");
const { execFileSync } = require("node:child_process");

const fj = require("../lib/filmJudge");

const tmp = (name) => fs.mkdtempSync(path.join(os.tmpdir(), `factory-${name}-`));
const hear = async () => ({ words: [{ w: "Hello", start: 0.2, end: 0.6 }, { w: "(music)", start: 0.6, end: 1 }, { w: "world", start: 0.7, end: 1.1 }] });

/** A store folder: anchors.json with `entries`, and a pack (info.txt alone) for each, unless `missing` names it. */
function store(entries, missing = []) {
  const dir = tmp("judge-store");
  for (const e of entries) if (e.pack && !missing.includes(e.id)) { fs.mkdirSync(path.join(dir, "packs", e.pack), { recursive: true }); fs.writeFileSync(path.join(dir, "packs", e.pack, "info.txt"), "FILM"); }
  fs.writeFileSync(path.join(dir, "anchors.json"), JSON.stringify({ anchors: entries }));
  return dir;
}
const ours = () => store([
  { id: "e6", pack: "pack-01", form: "explainer", score: 6, words: "best cut" },
  { id: "e4", pack: "pack-02", form: "explainer", score: 4, words: "AI slop" },
  { id: "l7", pack: "pack-03", form: "launch", score: 7.5, words: "good enough to upload", also: ["explainer"] },
  { id: "l5", pack: "pack-04", form: "launch", score: 5, words: "too slow" },
  { id: "gone", pack: "pack-05", form: "explainer", score: 3, words: "no pack here" },
], ["gone"]);
const gold = () => store([{ id: "g1", pack: "pack-11", form: "explainer", role: "example" }, { id: "g2", pack: "pack-12", form: "launch", role: "example" }]);

const reply = (overall, ai, causes = []) => JSON.stringify({ watched: "x", axes: Object.fromEntries(fj.AXES.map((a) => [a, { score: ai, evidence: "0-3 s" }])), overall, root_causes: causes });

test("pack: a film's anonymous perception pack, its words heard, nothing naming its source", async () => {
  const dir = tmp("judge-pack"), video = path.join(dir, "secret-launch-name.mp4");
  execFileSync("ffmpeg", ["-v", "error", "-f", "lavfi", "-i", "testsrc=s=180x320:d=4:r=30", "-f", "lavfi", "-i", "sine=f=440:d=4", "-pix_fmt", "yuv420p", "-shortest", video]);
  const out = path.join(dir, "pack-07");
  const r = await fj.pack(video, out, { hear });
  assert.deepEqual([r.sheets, r.strips, r.dur, r.frame], [1, 2, 4, "180x320"]);
  for (const f of ["info.txt", "sheet-1.jpg", "hook.jpg", "strip-01.jpg", "strip-02.jpg", "motion.txt", "sound.jpg", "sound.txt", "transcript.txt", "joins.txt"]) assert.ok(fs.existsSync(path.join(out, f)), f);
  assert.equal(fs.readFileSync(path.join(out, "joins.txt"), "utf8"), "JOINS: no picture change measured (one shot throughout).", "one shot: no join");
  assert.match(fs.readFileSync(path.join(out, "transcript.txt"), "utf8"), /\[0\.2-1\.1\] Hello world$/m, "a (music) tag is not a word");
  assert.match(fs.readFileSync(path.join(out, "motion.txt"), "utf8"), /^total: 3\.\d s/m);
  assert.match(fs.readFileSync(path.join(out, "sound.txt"), "utf8"), /integrated loudness -?\d/);
  const first = +fs.readFileSync(path.join(out, "sound.txt"), "utf8").match(/^0:(-?\d+)/m)[1];
  assert.ok(first > -40, `a tone from frame 0 reads loud in second 0 (its loudest reading, not the meter's empty first): ${first}`);
  assert.match(fs.readFileSync(path.join(out, "info.txt"), "utf8"), /^FILM pack-07: 4\.0 s, 180x320 \(portrait\), 30 fps, with sound\./);
  for (const f of fs.readdirSync(out).filter((x) => x.endsWith(".txt"))) {
    const s = fs.readFileSync(path.join(out, f), "utf8");
    assert.ok(!s.includes("secret-launch-name") && !/[A-Za-z]:[\\/]/.test(s), `${f} names its source`);
  }
  // a silent film, and a machine that hears nothing
  const mute = path.join(dir, "mute.mp4");
  execFileSync("ffmpeg", ["-v", "error", "-f", "lavfi", "-i", "testsrc=s=320x180:d=2:r=30", "-pix_fmt", "yuv420p", mute]);
  await fj.pack(mute, out, { hear: async () => { throw new Error("never asked: no audio"); } });
  assert.equal(fs.readFileSync(path.join(out, "sound.txt"), "utf8"), "SOUND: the film has no audio track.");
  assert.ok(!fs.existsSync(path.join(out, "strip-02.jpg")), "the folder is emptied first");
  await fj.pack(video, out, { hear: async () => { throw Object.assign(new Error("none"), { code: "NO_TRANSCRIPTION" }); } });
  assert.match(fs.readFileSync(path.join(out, "transcript.txt"), "utf8"), /transcribes no speech/);
  await assert.rejects(fj.pack(video, out, { hear: async () => { throw new Error("scribe down"); } }), /scribe down/);
  await assert.rejects(fj.pack(path.join(dir, "none.mp4"), out, { hear }), /no film/);
  // (the film's type proof and its key ride in when given: the looks read the builders' type at 1:1 against the voice)
  fs.writeFileSync(path.join(dir, "type-proof.jpg"), "jpg");
  fs.writeFileSync(path.join(dir, "type-proof.txt"), "1 (3.8 s) type \"You didn't miss setting.\" / the voice: \"You didn't miss a setting.\"\n");
  await fj.pack(video, out, { hear, proof: path.join(dir, "type-proof.jpg") });
  assert.deepEqual(["type-proof.jpg", "type-proof.txt"].map((f) => fs.readFileSync(path.join(out, f), "utf8")), ["jpg", fs.readFileSync(path.join(dir, "type-proof.txt"), "utf8")]);
  assert.match(fs.readFileSync(path.join(out, "info.txt"), "utf8"), /^type-proof\.jpg \+ type-proof\.txt: the film's own type at 1:1/m);
});

test("pack: each join drawn at the film's own rate, with the word under it", async () => {
  const dir = tmp("judge-joins"), video = path.join(dir, "two.mp4");
  execFileSync("ffmpeg", ["-v", "error", "-f", "lavfi", "-i", "testsrc=s=180x320:d=2:r=30", "-f", "lavfi", "-i", "testsrc2=s=180x320:d=2:r=30", "-f", "lavfi", "-i", "sine=f=440:d=4", "-filter_complex", "[0:v]negate[a];[a][1:v]concat=n=2:v=1:a=0[v]", "-map", "[v]", "-map", "2:a", "-pix_fmt", "yuv420p", "-shortest", video]);
  const out = path.join(dir, "pack-08");
  await fj.pack(video, out, { hear: async () => ({ words: [{ w: "Turn", start: 2.05, end: 2.4 }] }) });
  const txt = fs.readFileSync(path.join(out, "joins.txt"), "utf8");
  assert.match(txt, /^JOINS: 1 picture changes measured/);
  assert.match(txt, /^join 1 at 2\.\d\d s \(joins-1\.jpg row 1; frames [\d. ]+\): .+; voice: "Turn" starts \+0\.\d\d s$/m);
  assert.ok(fs.existsSync(path.join(out, "joins-1.jpg")) && !fs.existsSync(path.join(out, "joins.tmp")), "the sheet named for the pack, its scratch gone");
  assert.match(fs.readFileSync(path.join(out, "info.txt"), "utf8"), /^joins-1\.jpg \+ joins\.txt: every picture change/m);
});

test("anchors: past MAX_FRAME_ANCHORS frame anchors, evenly over the owner's scale, his lowest and highest kept, text anchors all", () => {
  const list = [...[6, 1, 8, 4, 7, 5, 6.5, 3, 7.5, 2, 5.5, 7].map((score, i) => ({ id: `f${i}`, dir: `d${i}`, score })), { id: "t", dir: null, score: 9 }];
  const kept = fj.spread(list, 4);
  assert.deepEqual(kept.map((a) => a.id), ["f1", "f2", "f5", "f6", "t"], "1, 5, 6.5, 8 by score, in the list's order");
  assert.equal(fj.spread(list.slice(0, 3), 4).length, 3);
  assert.equal(fj.MAX_FRAME_ANCHORS, 9);
});

test("anchors: a form's own rated films, then those that set its level; never the film itself; examples stay owner-side", () => {
  const stores = [ours(), gold()], list = fj.anchors(stores);
  assert.deepEqual(list.map((a) => a.id), ["e6", "e4", "l7", "l5", "g1", "g2"], "an anchor with no pack on this machine is passed over");
  assert.deepEqual(fj.anchorsFor("explainer", { list }).map((a) => a.id), ["e6", "e4", "l7"]);
  assert.deepEqual(fj.anchorsFor("launch", { list }).map((a) => a.id), ["l7", "l5"]);
  assert.deepEqual(fj.anchorsFor("explainer", { list, self: list[0].dir }).map((a) => a.id), ["e4", "l7"], "leave-one-out by the pack judged");
  assert.deepEqual(fj.anchorsFor("teaser", { list }).map((a) => a.id), ["e6", "e4", "l7", "l5"], "a form with none of its own: every rated film, for the level");
  assert.deepEqual(fj.examplesFor("explainer", { list }).map((a) => a.id), ["g1"]);
  assert.deepEqual(fj.anchors([stores[0]]).filter((a) => a.role === "example"), [], "the shipped store alone has no example");
  // a later store's rating of the same film wins
  const local = store([{ id: "e4", pack: "pack-09", form: "explainer", score: 4.5, words: "re-rated" }]);
  const again = fj.anchors([stores[0], local]);
  assert.equal(again.find((a) => a.id === "e4").score, 4.5);
  assert.equal(again.filter((a) => a.id === "e4").length, 1);
});

test("gate: passes only at overall 8.5 and a machine-made look of 7, the overall at most ai_look + 1, every look answered and over a single look's floor", () => {
  assert.deepEqual(fj.gate({ overall: 8.5, ai_look: 7.5, answered: 3, asked: 3 }), { pass: true, why: [] });
  assert.match(fj.gate({ overall: 8.5, ai_look: 7, answered: 3, asked: 3 }).why.join(), /over the machine-made look's 7 \+ 1/);
  const looks = [{ overall: 9, ai_look: 8 }, { overall: 9, ai_look: 8 }, { overall: 7.4, ai_look: 8 }];
  assert.match(fj.gate({ overall: 8.5, ai_look: 8, answered: 3, asked: 3, looks }).why.join(), /look 3 scores overall 7\.4, ai_look 8: under a single look's floor \(7\.5, 6\)/);
  assert.equal(fj.gate({ overall: 8.5, ai_look: 8, answered: 3, asked: 3, looks: [...looks.slice(0, 2), { overall: 8, ai_look: 5.5 }] }).pass, false, "one look's machine-made look under 6 holds it");
  assert.equal(fj.gate({ overall: 8.49, ai_look: 9, answered: 3, asked: 3 }).pass, false);
  assert.match(fj.gate({ overall: 9, ai_look: 6.9, answered: 3, asked: 3 }).why.join(), /machine-made look scores 6\.9/);
  assert.match(fj.gate({ overall: 9, ai_look: 9, answered: 2, asked: 3 }).why.join(), /only 2 of 3/);
  assert.equal(fj.gate({ overall: 9, ai_look: null, answered: 1, asked: 1 }).pass, false, "no machine-made-look score is no pass");
  assert.equal(fj.gate({ overall: null, ai_look: null, answered: 0, asked: 3 }).why.length, 3);
  assert.equal(fj.gate({ overall: 9, ai_look: 8, answered: 3, asked: 3, axes: { hook: 2, story: 8 } }).pass, false, "a failed hook holds the film whatever the overall says");
  assert.match(fj.gate({ overall: 9, ai_look: 8, answered: 3, asked: 3, axes: { hook: 8, story: 3 } }).why.join(), /story 3 is under a single look's floor/);
  assert.equal(fj.gate({ overall: 9, ai_look: 8, answered: 3, asked: 3, axes: { hook: 8, story: 8 } }).pass, true);
  // the other axes: a clear failure holds the film, naming the axis; a mild score never does
  const good = Object.fromEntries(fj.AXES.map((a) => [a, 8]));
  assert.match(fj.gate({ overall: 8.6, ai_look: 8, answered: 3, asked: 3, axes: { ...good, legibility: 2 } }).why.join(), /legibility 2 is under the axis floor \(5\)/);
  for (const a of ["motion", "brand-world", "material", "frame-fill", "craft", "type", "sound", "authenticity"]) assert.equal(fj.gate({ overall: 8.6, ai_look: 8, answered: 3, asked: 3, axes: { ...good, [a]: 4.9 } }).pass, false, `${a} under the floor holds the film`);
  assert.equal(fj.gate({ overall: 8.6, ai_look: 8, answered: 3, asked: 3, axes: { ...good, legibility: 5, sound: 6, type: 5.5 } }).pass, true, "mild scores pass");
  assert.equal(fj.verdictOf([{ overall: 8.6, ai_look: 8, axes: { ...good, legibility: 2 } }, { overall: 8.6, ai_look: 8, axes: { ...good, legibility: 3 } }], { asked: 2 }).pass, false, "the verdict's means are gated");
});

test("parseReply: fenced or wrapped JSON, a broken reply's scores kept, the cap at ai_look + 1, at most 5 ranked causes", () => {
  const causes = [6, 2, 1, 3, 4, 5].map((rank) => ({ rank, at: `${rank}-${rank + 1}`, cause: `c${rank}`, fix: "f" }));
  const a = fj.parseReply(`Here it is:\n\`\`\`json\n${reply(8, 6.5, [...causes, { rank: 0, cause: "  " }])}\n\`\`\`\nthanks`);
  assert.equal(a.overall, 7.5, "overall never above ai_look + 1");
  assert.equal(a.ai_look, 6.5);
  assert.deepEqual(a.root_causes.map((c) => [c.rank, c.cause]), [[1, "c1"], [2, "c2"], [3, "c3"], [4, "c4"], [5, "c5"]]);
  assert.equal(a.partial, false);
  // a quote left unescaped in the free text after the scores (seen once in 60 pilot calls): with only two axes scored, the answer is unanswered, not salvaged
  const broken = '{"axes": {"motion": {"score": 6, "evidence": "ok"}, "ai_look": {"score": 7.5, "evidence": "he said "premium" here"}}, "overall": 7, "root_causes": [{"cause": "x"}]}';
  assert.equal(fj.parseReply(broken), null);
  // (a look needs every axis)
  const six = JSON.stringify({ overall: 5.5, axes: Object.fromEntries(["brand-world", "craft", "type", "legibility", "authenticity", "ai_look"].map((k) => [k, { score: 5 }])) });
  assert.equal(fj.parseReply(six), null);
  assert.equal(fj.parseReply("I could not open the files."), null);
  assert.equal(fj.parseReply('{"overall": "high"}'), null);
  assert.equal(fj.parseReply(""), null);
  assert.deepEqual([fj.parseReply(JSON.stringify({ overall: 14, axes: Object.fromEntries(fj.AXES.map((a) => [a, { score: -2 }])) })).ai_look, fj.parseReply('{"overall": 14}')], [0, null], "scores are clamped to 0-10; an answer with no axes is unanswered");
  // causes placed on the film's beats by their time, a named beat kept
  const beats = [{ id: "hook", from: 0, to: 3 }, { id: "b2", from: 3, to: 9 }, { id: "end", from: 9, to: 12 }];
  assert.deepEqual(fj.placeCauses([{ at: "4.5-6 s", beat: "" }, { at: "1", beat: "end" }, { at: "12", beat: "" }, { at: "strip-x", beat: "" }], beats).map((c) => [c.beat, c.from, c.to]), [["b2", 4.5, 6], ["end", 1, 1], ["end", 12, 12], ["", null, null]]);
});

test("task: a look's task among the anchors (never the film itself), on the film-judge skill; verdictOf averages the looks, the gate applied, causes on beats", () => {
  const stores = [ours(), gold()], self = path.join(stores[0], "packs", "pack-01");
  const t = fj.task(self, "explainer", { stores, beats: [{ id: "hook", from: 0, to: 3 }, { id: "proof", from: 3, to: 6 }] });
  assert.deepEqual(t.anchors, ["e4", "l7"]);
  assert.deepEqual(t.examples, ["g1"]);
  assert.ok(t.dirs.includes(path.resolve(self)) && t.dirs.every((d) => fs.existsSync(d)), "Read on the packs alone");
  assert.match(t.text, /THE FILM to judge is in the folder .*pack-01\/ \(a narrated short explainer reel\)/);
  assert.match(t.text, /- .*pack-03\/: 7\.5: good enough to upload \(a product launch film: use it for the level only\)/);
  assert.match(t.text, /THE EXAMPLES \(gold films from the owner's shelf: what is possible, never the bar\): .*pack-11\//);
  assert.match(t.text, /THE BEATS \(id: from-to s\): hook: 0-3, proof: 3-6/);
  assert.ok(!t.text.includes("{{") && !/pack-01\/: /.test(t.text), "the film is never its own anchor");
  assert.match(t.system, /THE OWNER'S SCALE/);
  assert.ok(!t.system.startsWith("---"), "the skill's body, its frontmatter left out");
  assert.match(fj.task(self, "explainer", { stores: [stores[0]] }).text, /THE EXAMPLES: none in this copy; the anchors alone set the owner's scale\./);
  assert.match(fj.task(self, "teaser", { stores }).text, /CALIBRATION: no rated .* film exists in this copy yet/, "a form with no rated film of its own is judged on a borrowed, uncalibrated scale");
  assert.ok(!fj.task(self, "explainer", { stores }).text.includes("CALIBRATION"), "a form with its own anchors stays calibrated");
  assert.deepEqual([fj.task(self, "teaser", { stores }).calibrated, fj.task(self, "explainer", { stores }).calibrated], [false, true], "the task says whether its scale is the form's own, for the round's verdict to carry");
  assert.throws(() => fj.task(path.join(stores[0], "packs", "nothing"), "explainer", { stores }), /no perception pack/);
  // (what the maker chose on purpose rides in the task, judged on how it is done; none chosen, no line)
  assert.match(fj.task(self, "showreel", { stores, chosen: "Five kit looks, each at its extreme." }).text, /THE MAKER'S CHOICES, made on purpose for this film: never a fault in themselves nor a root cause[^\n]*\nFive kit looks, each at its extreme\./);
  assert.ok(!t.text.includes("THE MAKER'S CHOICES"));
  // (a near-empty hold the gate let through rides in the task with its reason, scored; none kept, no line)
  assert.match(fj.task(self, "showreel", { stores, holds: ["b5-blind 29.5-30.7 s: \"the unexposed sheet bare\": the turn (cites out/chosen.md as it stood before the build)"] }).text, /THE MAKER'S HOLDS: [^\n]*\n- b5-blind 29\.5-30\.7 s: "the unexposed sheet bare": the turn/);
  assert.ok(!t.text.includes("THE MAKER'S HOLDS"));
  // (the judge counts the makers' own list of tells: its list section alone, never their checks)
  assert.match(t.text, /THE TELLS \(what ai_look counts[^\n]*\n- \*\*Type:\*\*[^]*- \*\*The exception:\*\* only what the film itself draws counts/);
  assert.ok(!t.text.includes("## On every still") && !t.text.includes("could someone guess it"), "the list section alone");
  // (the channel's own palette and rules are the owner's: never a tell)
  assert.match(fj.task(self, "explainer", { stores, channel: "THE BRAND x" }).text, /THE CHANNEL'S OWN CHOICES \(the owner's, like the ask: its palette, faces and rules are never a tell[^\n]*\nTHE BRAND x/);
  // the looks as one verdict: the means, every look's causes (the same cause once), placed on the beats
  const beats = [{ id: "hook", from: 0, to: 3 }, { id: "proof", from: 3, to: 6 }];
  const v = fj.verdictOf([reply(9, 8, [{ rank: 1, at: "3.5-4", cause: "far" }, { rank: 2, at: "1", cause: "Near." }]), reply(8.5, 7.5, [{ rank: 1, at: "1-2", cause: "near" }]), reply(8, 7, [])].map(fj.parseReply), { beats });
  assert.deepEqual([v.overall, v.ai_look, v.pass], [8.5, 7.5, true]);
  assert.deepEqual(v.root_causes.map((c) => [c.rank, c.cause, c.beat, c.from]), [[1, "near", "hook", 1], [2, "far", "proof", 3.5]], "a beat two looks name outranks one look's first; the same words once");
  // a look that holds no score fails the gate closed; the mean overall never over the mean ai_look + 1
  const short = fj.verdictOf([fj.parseReply(reply(9, 9)), null, fj.parseReply(reply(9, 9))], { asked: 3 });
  assert.equal(short.pass, false);
  assert.match(short.why.join(), /only 2 of 3/);
  assert.equal(fj.verdictOf([{ overall: 9, ai_look: 6, axes: {}, root_causes: [] }]).overall, 7);
});

test("the owner's ask in the task, and one look's verdict on a beat", () => {
  const stores = [ours(), gold()], film = path.join(tmp("judge-ask"), "pack-31");
  fs.mkdirSync(film);
  fs.writeFileSync(path.join(film, "info.txt"), "FILM");
  const t = fj.task(film, "launch", { stores, beats: [{ id: "b1", from: 0, to: 4 }] });
  const v = fj.verdictOf([fj.parseReply(reply(9, 6, [{ rank: 1, beat: "b1", at: "2", cause: "glass card" }]))], { beats: [{ id: "b1", from: 0, to: 4 }] });
  assert.deepEqual([v.overall, v.ai_look, v.pass, v.root_causes.map((c) => c.beat)], [7, 6, false, ["b1"]]);
  // the owner's ask: the judge's brief and acceptance test, clause by clause, above the anchors, without ask.md's words to the maker or rows no viewer can check
  const ask = require("../lib/campaign").askOf({ brief: "Tease the system, never show it. Close on the CTA: comment SYSTEM.", url: "https://example.com", form: "showreel", seconds: 40, goal: "comments" });
  const at = fj.task(film, "showreel", { stores, ask });
  assert.deepEqual(at.clauses, ["Tease the system, never show it.", "Close on the CTA: comment SYSTEM.", "Length: 40 s", "Goal: comments"]);
  assert.ok(at.text.indexOf("Tease the system") < at.text.indexOf("THE ANCHORS:"));
  assert.match(at.text, /THE OWNER'S ASK.*acceptance test.*outranks.*\n1\. Tease the system, never show it\.\n2\. Close on the CTA: comment SYSTEM\.\n3\. Length: 40 s\n4\. Goal: comments\nTHE FORM, showreel: the craft is the subject: range shown at its extremes/);
  assert.ok(!at.text.includes("direction.md") && !at.text.includes("example.com") && !at.text.includes("{{"));
  assert.match(at.text, /THE OWNER'S CLASSES, scored as the axes of the same names:\n- brand-world: Each scene in the medium[^\n]*one screen or composition repeated scene after scene: sameness is no world\.[^\n]*\n- frame-fill: [^\n]+\n- material: /);
  assert.match(at.text, /"brand-world": \{\.\.\.\}, "material": \{\.\.\.\}, "frame-fill": \{\.\.\.\}/, "the answer's shape asks every axis");
  assert.ok(!t.text.includes("THE OWNER'S ASK, their own words") && t.clauses.length === 0, "no ask, no line");
  const bullets = fj.task(film, "showreel", { stores, ask: require("../lib/campaign").askOf({ brief: "Tease the system.\n- no logo until the end\n- comment SYSTEM to get it", frame: "9:16" }) });
  assert.deepEqual(bullets.clauses, ["Tease the system.", "no logo until the end", "comment SYSTEM to get it"], "the owner's own bullets are clauses; a setting row is not");
  const picked = fj.task(film, "showreel", { stores, ask: require("../lib/campaign").askOf({ idea: "Why clocks drift.", goal: "comments", form: "showreel", picks: { idea: "the week's top question", form: "the channel's form" } }) });
  assert.deepEqual(picked.clauses, ["Goal: comments"], "the system's pick is no clause of the owner's ask");
  assert.match(picked.text, /THE IDEA the system picked for this film, no clause of the ask.*\nWhy clocks drift\. \(the week's top question\)\nTHE FORM/, "but the judge is told the idea, as context");
  assert.ok(!at.text.includes("THE IDEA the system picked"), "an owner's brief has no pick");
  // the owner's live notes ride after the ask and win over a clause they change; they are no clause of their own
  const noted = fj.task(film, "showreel", { stores, ask, notes: ["Show the system after all, at 20 s.", "(beat b3-hook) warmer light"] });
  assert.deepEqual(noted.clauses, at.clauses);
  assert.match(noted.text, /4\. Goal: comments\nTHE OWNER'S NOTES while the film was made, oldest first: they win like the ask, a later one over an earlier, and a clause above that a note changes is judged as the note changed it[^\n]*\n- Show the system after all, at 20 s\.\n- \(beat b3-hook\) warmer light\nTHE FORM/);
  assert.ok(!at.text.includes("THE OWNER'S NOTES"), "no note, no line");
  const numbered = fj.task(film, "showreel", { stores, ask: require("../lib/campaign").askOf({ brief: "1. Hook on the bug, e.g. A crash.\n2) Show the fix, i.e. The patch. We shipped in 2024. Then it broke.", frame: "9:16" }) });
  assert.deepEqual(numbered.clauses, ["Hook on the bug, e.g. A crash.", "Show the fix, i.e. The patch.", "We shipped in 2024.", "Then it broke."], "a numbered list's numbers and an e.g. or i.e. never make a clause");
});

test("THE VIEWER and the system's must-nots ride beside the ask as context, never clauses", () => {
  const stores = [ours(), gold()], film = path.join(tmp("judge-viewer"), "pack-32");
  fs.mkdirSync(film);
  fs.writeFileSync(path.join(film, "info.txt"), "FILM");
  const audiences = [
    { key: "creators", who: "solo creators", profile: { tried: "templates and hook lists" }, awarenessStage: "problem-aware" },
    { key: "builders", who: "founders who automate their content", profile: { life: "ships alone", problem: "launch videos take a week", tried: "Remotion and skill repos", objections: "AI video looks fake", desires: "\"a demo I'd post\"" }, awarenessStage: "solution-aware" },
  ];
  assert.equal(fj.viewerLine("builders", audiences), "THE VIEWER the film is for: founders who automate their content; their problem: launch videos take a week; what they tried: Remotion and skill repos; their objections: AI video looks fake; what they want, in their words: \"a demo I'd post\"; awareness: solution-aware");
  assert.match(fj.viewerLine("", audiences), /^THE VIEWER the film is for: solo creators;/, "none named: the main audience");
  assert.match(fj.viewerLine("all", audiences), /solo creators.* \| founders/, "all: every audience");
  assert.equal(fj.viewerLine("builders", []), "", "a channel with no audience names no viewer");
  const ask = require("../lib/campaign").askOf({ idea: "Why clocks drift.", creative: { mustNots: ["stock footage of hands"] }, picks: { idea: "the week's top question", mustNots: "the brief's" } });
  const t = fj.task(film, "explainer", { stores, ask, viewer: fj.viewerLine("builders", audiences), mustNots: ["stock footage of hands"] });
  assert.deepEqual(t.clauses, [], "a picked must-not is no clause");
  assert.match(t.text, /THE IDEA the system picked[^\n]*THE VIEWER[^\n]*\nWhy clocks drift\.[^\n]*\nTHE SYSTEM'S MUST-NOTS, context and no clause[^\n]*\n- stock footage of hands\nTHE VIEWER the film is for: founders/);
});

test("the owner's ratings: each rated reel an anchor of the film (his score and words, never the gate's), the judge's error against him by band and version said at the gate, a job never its own anchor", () => {
  const jobs = tmp("judge-rated"), job = (name, files) => { for (const [f, v] of Object.entries(files)) { fs.mkdirSync(path.dirname(path.join(jobs, name, f)), { recursive: true }); fs.writeFileSync(path.join(jobs, name, f), JSON.stringify(v)); } };
  job("j-held", { "storyboard.json": { form: "explainer", scenes: [{ what: "a blurred phone", voiceover: "No button?" }, { voiceover: "You didn't miss it." }, { onScreen: "IT RUNS FORWARD" }] }, "out/c4/verdict-1.json": { overall: 5.67, judgeVersion: "v1", axes: { hook: 5.33, "brand-world": 7.5 }, weakest: [{ axis: "hook", score: 5.33, looks: [{ evidence: "0-2.8: type over a blur" }] }], root_causes: [{ at: "0-7", cause: "one screen overlay" }] } });
  job("j-unjudged", { "storyboard.json": { form: "showreel", scenes: [{ what: "a burin cuts a plate", voiceover: "ENGRAVED BY" }] } });
  // (the film judge's part of a rating is its picture: the story's score and line are the story judge's)
  const rows = [{ job: "j-held", story: 8, picture: 5 }, { job: "j-held", story: 8, picture: 3, classes: ["hook", "frame-fill", "nonsense"], storyLine: "a fine story", pictureLine: "no context in the hook" }, { job: "j-unjudged", story: 2, picture: 6, pictureLine: "weird captions" }, { job: "j-gone", story: 9, picture: 4 }];
  const rated = fj.ratedAnchors(rows, jobs), held = rated.find((a) => a.id === "j-held");
  assert.deepEqual(rated.map((a) => [a.id, a.form, a.score]), [["j-held", "explainer", 3], ["j-unjudged", "showreel", 6], ["j-gone", "explainer", 4]], "the newest rating of each job");
  assert.equal(held.words, "no context in the hook; missed: hook, frame fill, nonsense");
  assert.ok(rated.every((a) => !("judged" in a)), "a rating never carries the gate's scores: that would calibrate the judge against itself");
  // the error: the gate's last overall less the owner's rating, over the rated reels whose verdict is of this judge's version
  assert.deepEqual(fj.ratedVerdicts(rows, jobs), [{ job: "j-held", score: 3, overall: 5.67, judgeVersion: "v1" }]);
  assert.deepEqual(fj.ownerError(fj.ratedVerdicts(rows, jobs), "v1"), { n: 1, version: "v1", bands: { "≤4": { n: 1, mean: 2.67, within1: 0 } } });
  assert.deepEqual(fj.ownerError(fj.ratedVerdicts(rows, jobs), "v2"), { n: 0, version: "v2", bands: {} }, "another version's verdicts measure nothing");
  const e = fj.ownerError(fj.ratedVerdicts(rows, jobs), "v1");
  assert.match(fj.gate({ overall: 7, ai_look: 8, answered: 3, asked: 3, error: e }).why.join(), /overall 7 is under 8\.5 \(the judge against the owner's own ratings, this version: owner ≤4: \+2\.67 over 1, 0 within 1\)/);
  assert.match(fj.gate({ overall: 8, ai_look: 8, answered: 3, asked: 3, error: { n: 0, bands: {} }, top: 7.5 }).why.join(), /overall 8 is under 8\.5 \(8 is above the highest film the owner rated \(7\.5\): unvalidated; the judge is uncalibrated for this version/);
  const v = fj.verdictOf([fj.parseReply(reply(8, 7))], { error: e, version: "v1", top: 7.5 });
  assert.deepEqual([v.error, v.judgeVersion, v.top], [e, "v1", 7.5], "the verdict keeps them");
  assert.equal(fj.verdictOf([fj.parseReply(reply(8, 7))]).judgeVersion, fj.judgeVersion(), "stamped with this judge's version by default");
  // a store's anchor naming the job stands in for its rating; the others join the anchors
  const shipped = store([{ id: "cp", form: "explainer", score: 3, words: "shipped", job: "j-held", judged: { overall: 5.67, axes: { hook: { score: 5.33, note: "0-2.8: type over a blur" } } } }]);
  assert.deepEqual(fj.anchors([shipped], rated).map((a) => a.id), ["cp", "j-unjudged", "j-gone"]);
  assert.deepEqual(fj.anchorsFor("explainer", { list: fj.anchors([shipped], rated), job: "j-held" }).map((a) => a.id), ["j-gone"], "a job's own rating is no anchor of its look");
  assert.deepEqual(fj.anchorsFor("explainer", { list: fj.anchors([shipped], rated), job: "cp" }).map((a) => a.id), ["j-gone"], "leave-one-out by an anchor's id too (a text anchor with no job)");
  const film = path.join(tmp("judge-rated-film"), "pack-40");
  fs.mkdirSync(film);
  fs.writeFileSync(path.join(film, "info.txt"), "FILM");
  const t = fj.task(film, "explainer", { stores: [shipped] });
  assert.match(t.text, /- a rated film given as notes only \(no folder to open\): 3: shipped\. What a judge noted in it: hook: 0-2\.8: type over a blur/);
  assert.ok(!/5\.33|5\.67/.test(t.text), "never a past judge's numbers");
  assert.equal(t.top, 3, "the highest score the owner gave any anchor");
});

test("the judge's error by the owner's band, on the plan's table: bad films pulled up, good ones down; no correction", () => {
  // (owner -> judge: proof 1 -> 6.5, cp-button 3 -> 5.67, pilot-p2 4 -> 5, run5 4 -> 5.5, showreel 5 -> 7.67, cf-final 7.5 -> 5.5, twin 6.5 -> 5.5, pilot-p1-r3 6.75 -> 7.5)
  const table = [[1, 6.5], [3, 5.67], [4, 5], [4, 5.5], [5, 7.67], [7.5, 5.5], [6.5, 5.5], [6.75, 7.5]].map(([score, overall]) => ({ score, overall, judgeVersion: "v" }));
  assert.deepEqual(fj.ownerError([...table, { score: 2, overall: 9, judgeVersion: "old" }], "v"), { n: 8, version: "v", bands: { "≤4": { n: 4, mean: 2.67, within1: 1 }, "4.5-6": { n: 1, mean: 2.67, within1: 0 }, "≥6.5": { n: 3, mean: -0.75, within1: 2 } } });
  assert.equal(fj.errorLine(null, { overall: 7.5, top: 7.5 }), "", "at the top anchor: validated, and no error to say");
});

test("the ask is the acceptance test: every clause marked or the look is unanswered; a clause most looks miss holds the film, its first cause; at most 5 causes", () => {
  const clauses = ["Tease the system.", "Close on comment SYSTEM."];
  // (each look's own three causes, on no beat)
  const marked = (k) => JSON.parse(reply(9, 8.5, [1, 2, 3].map((rank) => ({ rank, at: `${rank * 10}`, cause: `c${rank} of look ${k}` }))));
  const look = (k, no = []) => fj.parseReply(JSON.stringify({ ...marked(k), ask: clauses.map((_, i) => ({ clause: i + 1, delivered: !no.includes(i + 1), evidence: `seen ${i + 1}` })) }), { clauses });
  assert.equal(fj.parseReply(reply(9, 8.5), { clauses }), null, "no clause marked");
  assert.equal(fj.parseReply(JSON.stringify({ ...marked(1), ask: [{ clause: 1, delivered: true }] }), { clauses }), null, "one clause left unmarked");
  assert.deepEqual(look(1, [2]).ask.map((a) => a.delivered), [true, false]);
  assert.deepEqual(fj.parseReply(reply(9, 8.5)).ask, [], "no ask, no clauses");
  const pass = fj.verdictOf([look(1), look(2, [2]), look(3)], { clauses });
  assert.deepEqual([pass.overall, pass.pass], [9, true], "one look of three is no majority");
  assert.deepEqual(pass.root_causes.map((c) => c.cause), ["c1 of look 1", "c1 of look 2", "c1 of look 3", "c2 of look 1", "c2 of look 2"], "the top 5 of nine, every look's first");
  const held = fj.verdictOf([look(1, [2]), look(2, [2]), look(3)], { clauses });
  assert.deepEqual([held.overall, held.pass], [8, false]);
  assert.deepEqual(held.root_causes.map((c) => c.cause), ["the film misses the owner's ask: Close on comment SYSTEM. (seen 2)", "c1 of look 1", "c1 of look 2", "c1 of look 3", "c2 of look 1"]);
  assert.equal(held.why[0], "the film misses the owner's ask: Close on comment SYSTEM.");
});

test("verdicts and latest: a gate's verdicts by round, an unreadable one still counted", () => {
  const dir = tmp("judge-verdicts");
  assert.deepEqual([fj.verdicts(dir), fj.latest(dir), fj.latest(path.join(dir, "none"))], [[], null, null]);
  for (const n of [2, 10, 1]) fs.writeFileSync(path.join(dir, `verdict-${n}.json`), JSON.stringify({ round: n }));
  assert.deepEqual(fj.verdicts(dir).map((v) => v.round), [1, 2, 10]);
  fs.writeFileSync(path.join(dir, "verdict-11.json"), "{ broken");
  assert.deepEqual([fj.verdicts(dir).length, fj.latest(dir)], [4, null], "a crash's half-written verdict still counts as a round");
});

test("an anchor's sheet and hook as one picture, made once beside its pack", { skip: !require("./_fixtures").hasFfmpeg && "needs ffmpeg" }, async () => {
  const s = store([{ id: "e6", pack: "pack-01", form: "explainer", score: 6, words: "best cut" }]), dir = path.join(s, "packs", "pack-01");
  const video = path.join(tmp("judge-anchor"), "a.mp4");
  execFileSync("ffmpeg", ["-v", "error", "-f", "lavfi", "-i", "testsrc=s=180x320:d=4:r=30", "-pix_fmt", "yuv420p", video]);
  await fj.pack(video, dir, { hear });
  const film = path.join(tmp("judge-film"), "pack-31");
  fs.mkdirSync(film);
  fs.writeFileSync(path.join(film, "info.txt"), "FILM");
  const t = fj.task(film, "explainer", { stores: [s] });
  const media = require("../lib/util/media"), [sheet, hook, one] = ["sheet-1.jpg", "hook.jpg", "anchor.jpg"].map((f) => media.probe(path.join(dir, f)));
  const tall = sheet.height + (hook.height * sheet.width) / hook.width;
  assert.ok(one.height === Math.min(2000, Math.round(tall)) || Math.abs(one.height - tall) <= 2, `the sheet over the hook, 2000 px tall at most: ${one.height}`);
  assert.ok(Math.abs(one.width / one.height - sheet.width / tall) < 0.01, "the sheet's width, the hook scaled to it");
  assert.match(t.text, /its info\.txt, transcript\.txt, motion\.txt and anchor\.jpg/);
  const made = fs.statSync(path.join(dir, "anchor.jpg")).mtimeMs;
  fj.task(film, "explainer", { stores: [s] });
  assert.equal(fs.statSync(path.join(dir, "anchor.jpg")).mtimeMs, made, "made once");
});

test("a corrupt anchor pack is left out of the look, never breaks it, and leaves no anchor.jpg", () => {
  const s = store([{ id: "e6", pack: "pack-01", form: "explainer", score: 6, words: "best cut" }, { id: "e4", pack: "pack-02", form: "explainer", score: 4, words: "AI slop" }]), dir = path.join(s, "packs", "pack-01");
  for (const f of ["sheet-1.jpg", "hook.jpg"]) fs.writeFileSync(path.join(dir, f), "not a picture");
  const film = path.join(tmp("judge-film"), "pack-31");
  fs.mkdirSync(film);
  fs.writeFileSync(path.join(film, "info.txt"), "FILM");
  const t = fj.task(film, "explainer", { stores: [s] });
  assert.deepEqual(t.anchors, ["e4"]);
  assert.deepEqual(fs.readdirSync(dir).sort(), ["hook.jpg", "info.txt", "sheet-1.jpg"]);
});



test("a store folder that is absent (a public copy has no owner/media/judge) is skipped: anchors, version and a task go on", () => {
  const gone = path.join(tmp("judge-none"), "owner", "media", "judge");
  const s = ours();
  assert.deepEqual(fj.anchors([s, gone]).map((a) => a.id), fj.anchors([s]).map((a) => a.id));
  assert.equal(fj.judgeVersion([s, gone]), fj.judgeVersion([s]));
  const film = path.join(s, "packs", "pack-01");
  assert.deepEqual(fj.task(film, "explainer", { stores: [s, gone] }).anchors, fj.task(film, "explainer", { stores: [s] }).anchors);
  assert.doesNotThrow(() => fj.anchors(), "the real stores, whichever of them this copy lacks");
  assert.doesNotThrow(() => fj.judgeVersion());
});

test("the shipped store: text anchors of our own rated films, no frames, none naming the owner", () => {
  const list = fj.anchors([fj.STORES[0]]);
  assert.ok(list.length >= 12, String(list.length));
  assert.ok(list.every((a) => a.role === "anchor" && a.dir === null && Number.isFinite(a.score) && ["launch", "explainer", "showreel"].includes(a.form)), "text only, and no example (a third-party film) ships");
  assert.ok(list.filter((a) => a.judged).every((a) => Object.keys(a.judged.axes).length >= 9 && Object.keys(a.judged.axes).every((k) => fj.AXES.includes(k)) && a.judged.root_causes.length > 0), "where one carries what a judge saw: its axes' notes, in today's axes, and its root causes");
  assert.ok(["proof-squoosh", "faces-take-c", "chatgpt-t1"].every((id) => list.find((a) => a.id === id && !a.judged)), "the films added since carry the owner's score and words alone");
  assert.deepEqual([Math.min(...list.map((a) => a.score)), Math.max(...list.map((a) => a.score))], [1, 7.5], "the scale runs from the owner's 1 to his 7.5");
  assert.ok(["cp-button", "redacted-credits", "run5"].every((id) => !list.find((a) => a.id === id).judged.axes["brand-world"]), "a note that praised one repeated screen as one world is no brand-world evidence");
  assert.ok(!fs.existsSync(path.join(fj.STORES[0], "packs")), "no pack folder in the library");
  assert.ok(!/[A-Za-z]:[\/]/i.test(fs.readFileSync(path.join(fj.STORES[0], "anchors.json"), "utf8")));
});

test("text anchors alone: a buyer's copy judges with no frame anchor, each film's notes in its line; a frame pack where it is stands in for its text", () => {
  const notes = { overall: 5, axes: { motion: { score: 5, note: "held slide 12-15 s" }, ai_look: { score: 4, note: "glass cards 3-9 s" } }, root_causes: [{ at: "12-15", cause: "held slide" }] };
  const text = store([{ id: "e6", form: "explainer", score: 6, words: "best cut", judged: notes }, { id: "l7", form: "launch", score: 7.5, words: "good enough to upload", also: ["explainer"], judged: notes }]);
  const film = path.join(tmp("judge-film"), "pack-31");
  fs.mkdirSync(film);
  fs.writeFileSync(path.join(film, "info.txt"), "FILM");
  const t = fj.task(film, "explainer", { stores: [text] });
  assert.deepEqual([t.anchors, t.examples], [["e6", "l7"], []]);
  assert.deepEqual(t.dirs, [path.resolve(film)], "nothing to open but the film itself");
  assert.match(t.text, /- a rated film given as notes only \(no folder to open\): 6: best cut\. What a judge noted in it: motion: held slide 12-15 s \| ai_look: glass cards 3-9 s \| root cause at 12-15: held slide/);
  assert.match(t.text, /: 7\.5: good enough to upload \(a product launch film: use it for the level only\)\. What a judge noted/);
  assert.match(t.text, /THE EXAMPLES: none in this copy/);
  // the owner's copy: the same film's frame pack wins over its text, whichever store comes first
  const frames = store([{ id: "e6", pack: "pack-01", form: "explainer", score: 6, words: "best cut" }]);
  const list = fj.anchors([text, frames]);
  assert.deepEqual(list.map((a) => [a.id, !!a.dir]), [["e6", true], ["l7", false]]);
  assert.deepEqual(fj.anchorsFor("explainer", { list, self: list[0].dir }).map((a) => a.id), ["l7"], "leave-one-out drops the film's text too");
});

test("the axes weakest first: each look's evidence and fix kept per axis, a look with none or a broken reply's scores alone", () => {
  const look = (scores, fix) => JSON.stringify({ overall: 6, root_causes: [], axes: Object.fromEntries(fj.AXES.map((a) => [a, { score: scores[a] ?? 7, evidence: `${a} at 0-3 s`, ...(fix ? { fix: `${fix} ${a}` } : {}) }])) });
  const a = fj.parseReply(look({ motion: 4 }, "lift"));
  assert.deepEqual(a.said.motion, { evidence: "motion at 0-3 s", fix: "lift motion" });
  assert.deepEqual(fj.parseReply(look({})).said.hook, { evidence: "hook at 0-3 s", fix: "" }, "an answer with no fix keeps its evidence");
  const v = fj.verdictOf([a, fj.parseReply(look({ motion: 5, hook: 5 }, "more"))]);
  assert.deepEqual(v.weakest.slice(0, 2).map((w) => [w.axis, w.score]), [["motion", 4.5], ["hook", 6]]);
  assert.deepEqual(v.weakest[0].looks.map((l) => l.fix), ["lift motion", "more motion"]);
  assert.equal(v.weakest.length, fj.AXES.length, "every axis");
  assert.deepEqual(fj.verdictOf([{ overall: 9, ai_look: 6, axes: { hook: 5 }, root_causes: [] }]).weakest, [{ axis: "hook", score: 5, looks: [] }], "a reply with no words per axis lists its score alone");
});

test("what the maker excused: page elements marked data-*-ok with their words and film time, and the left-out, held and kept passages of the notes", () => {
  const ws = tmp("judge-excused");
  const at = (...p) => path.join(ws, ...p), put = (f, s) => { fs.mkdirSync(path.dirname(f), { recursive: true }); fs.writeFileSync(f, s); };
  put(at("timeline", "timeline.json"), JSON.stringify({ fps: 30, beats: [{ id: "B2", start: 10, frames: 180 }] }));
  put(at("hf", "b2", "index.html"), '<div id="rule" data-said-ok><span>From enrolment every original reel</span> is covered.</div><p data-small-ok data-dwell-ok>tiny print</p><p>free text</p>');
  put(at("out", "film", "b2.json"), JSON.stringify({ texts: [{ text: "From enrolment every original reel", from: 1, to: 4, saidOk: true }], warnings: [] }));
  // (the real shapes: a heading opening bullets, a paragraph wrapped, a bold kept list with sub-bullets, a set-aside fix)
  put(at("out", "beats", "b2", "notes.md"), "# b2 notes\n\n## built\n\n- the page lands\n\nheld on purpose: 3.3-5.05 is the page being read\n(the camera pushes), so the stretch is never still.\n\nleft out (material, the director):\n- smt-cp.jpg: a fact source.\n- page-6bed.jpg: a stock image.\n");
  put(at("direction.md"), "## After the render\n\n- **Must-show, verbatim on screen** (the check can't find it in the pages' pixels):\n  - the enrolment rule (b2 `#rule`), film about 10.5-15.9;\n- **Near-empty at 22 s (14%):** the slide in travel. It isn't a\n  hold.\n- **Measured and kept:**\n  - the cut peak in the hook is the attention device;\n  - a landing rate of 0.62/s suits a calm explainer.\n- **Sound:** a hero on Apply.\n- **b4 FAST-MOVE:** a gate false positive.\n   - **The toggle stays off.** Set aside.\n");
  const lines = fj.excusedOf(ws, ws, [{ id: "b2", from: 10, to: 16 }]);
  assert.deepEqual(lines, [
    '- b2 11.0-14.0 s, data-said-ok: "From enrolment every original reel is covered."',
    '- b2 10.0-16.0 s, data-small-ok data-dwell-ok: "tiny print"',
    "- b2 10.0-16.0 s, its notes: held on purpose: 3.3-5.05 is the page being read (the camera pushes), so the stretch is never still.",
    "- b2 10.0-16.0 s, its notes: left out (material, the director): smt-cp.jpg: a fact source.",
    "- b2 10.0-16.0 s, its notes: left out (material, the director): page-6bed.jpg: a stock image.",
    "- the maker's direction notes: Must-show, verbatim on screen (the check can't find it in... the enrolment rule (b2 `#rule`), film about 10.5-15.9;",
    "- the maker's direction notes: Near-empty at 22 s (14%): the slide in travel. It isn't a hold.",
    "- the maker's direction notes: Measured and kept: the cut peak in the hook is the attention device;",
    "- the maker's direction notes: Measured and kept: a landing rate of 0.62/s suits a calm explainer.",
    "- the maker's direction notes: b4 FAST-MOVE: a gate false positive. The toggle stays off. Set aside.",
  ]);
  assert.deepEqual(fj.excusedOf(tmp("judge-none"), tmp("judge-none")), [], "nothing excused, nothing listed");
  // (the list rides in the task with one line to the judge; none, no block)
  const film = path.join(store([{ id: "e6", pack: "pack-01", form: "explainer", score: 6, words: "best cut" }]), "packs", "pack-01");
  const t = fj.task(film, "explainer", { stores: [], excused: lines });
  assert.match(t.text, /THE MAKER EXCUSED THESE \([^)]*\); see whether you agree:\n- b2 11\.0-14\.0 s, data-said-ok/);
  assert.ok(!fj.task(film, "explainer", { stores: [] }).text.includes("EXCUSED"));
});

test("what the gate measured on each page beat rides in the task, unmeasured said as such; the reference moments beside it", () => {
  const ws = tmp("judge-measured");
  const at = (...p) => path.join(ws, ...p), put = (f, s) => { fs.mkdirSync(path.dirname(f), { recursive: true }); fs.writeFileSync(f, s); };
  // (the film's page beats are the timeline's with a page: b4 has none, so it is no page beat)
  put(at("timeline", "timeline.json"), JSON.stringify({ fps: 30, beats: ["b1", "b2", "b3", "b4"].map((id, i) => ({ id, start: 4 * i, frames: 120 })) }));
  for (const b of ["b1", "b2", "b3"]) put(at("hf", b, "index.html"), "<div></div>");
  put(at("out", "film", "b1.json"), JSON.stringify({ warnings: ["CHECKS-SKIPPED: the page could not be read (Unexpected end of JSON input)", "CROP-WORDS 1.20 s: cut", "CROP-WORDS 1.20 s: cut", ...Array.from({ length: 9 }, (_, i) => `TILT ${i} s: 4 deg`)] }));
  put(at("out", "film", "b2.json"), JSON.stringify({ warnings: [] }));
  const lines = fj.measuredOf(ws, [{ id: "b1", from: 0, to: 4 }, { id: "b3", from: 8, to: 12 }]);
  assert.deepEqual(lines.slice(0, 2), ["- b1 0.0-4.0 s: CHECKS-SKIPPED: the page could not be read (Unexpected end of JSON input)", "- b1 0.0-4.0 s: CROP-WORDS 1.20 s: cut"]);
  assert.deepEqual(lines.slice(-2), ["- b1: 3 more warnings left out", "- b3 8.0-12.0 s: unmeasured (its render carries no warnings)"], "the same line once, a cap a beat; b2 measured clean says nothing");
  const film = path.join(store([{ id: "e6", pack: "pack-01", form: "explainer", score: 6, words: "best cut" }]), "packs", "pack-01");
  const t = fj.task(film, "explainer", { stores: [], measured: lines, refs: [{ beat: "b1 (0.0-4.0 s), gold-x 1-1.4 s", file: path.join(film, "ref-b1-1.jpg") }] });
  assert.match(t.text, /THE TELLS[\s\S]*THE GATE'S MEASURES [^\n]*CHECKS-SKIPPED means those checks did not run[^\n]*\n- b1 0\.0-4\.0 s: CHECKS-SKIPPED/);
  assert.match(t.text, /THE REFERENCE MOMENTS [^\n]*never its devices or layout:\n- b1 \(0\.0-4\.0 s\), gold-x 1-1\.4 s: .*\/ref-b1-1\.jpg/);
  assert.ok(!/MEASURES|REFERENCE MOMENTS/.test(fj.task(film, "explainer", { stores: [] }).text), "none: no block");
});

test("an anchor the owner rated well but 'not our style' is said so: craft for the level, never this channel's look", () => {
  const list = [{ id: "a", form: "explainer", score: 7.5, words: "but not our style", fit: false, dir: "/x/pack-35", also: [] }, { id: "b", form: "explainer", score: 8, words: "", dir: "/x/pack-33", also: [] }];
  const [off, on] = fj.anchorLines("explainer", list).split("\n");
  assert.match(off, /: 7\.5: but not our style \(not this channel's style\)$/);
  assert.doesNotMatch(on, /not this channel's style/);
});
