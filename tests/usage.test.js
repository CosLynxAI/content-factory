// Per-reel reach telemetry (lib/usage.js): <job>/usage.json from the job's own files, and the rollup's never-used lists
// against the live inventory, printed in audit.md.
require("./_env");
const test = require("node:test");
const assert = require("node:assert/strict");
const fs = require("node:fs");
const path = require("node:path");
const usage = require("../lib/usage");
const audit = require("../lib/audit");
const { tmp } = require("./_fixtures");

// (director.jsonl's lines: the session's own calls, or a subagent's under its Agent call's id)
let n = 0;
const tool = (name, input, parent = null) => JSON.stringify({ type: "assistant", parent_tool_use_id: parent, message: { content: [{ type: "tool_use", id: `t${++n}`, name, input }] } });
const bash = (command, parent) => tool("Bash", { command }, parent);
const read = (file_path, parent) => tool("Read", { file_path }, parent);
const write = (f, s) => { fs.mkdirSync(path.dirname(f), { recursive: true }); fs.writeFileSync(f, s); };

test("usage: a Bash command as the verb it runs, older script names included; a Read under its kind's key", () => {
  assert.equal(usage.verbOf("node C:/f/run.js shelf search paper"), "shelf");
  assert.equal(usage.verbOf("node C:/f/lib/util/liftguard.js public/media/a.jpg"), "lift");
  assert.equal(usage.verbOf("bun scripts/render.ts stills --t 1"), "render");
  assert.equal(usage.verbOf("ls out"), null);
  assert.equal(usage.readKey("C:/w/engine/kits/sticker.md"), "kits/*.md");
  assert.equal(usage.readKey("/lib/videos/gold-x/study.md"), "videos/*/study.md");
  assert.equal(usage.readKey("/w/craft/tools.md"), "craft/tools.md");
});

test("usage: a job's usage.json and the rollup's never-used lists, written with audit.md", () => {
  const jobs = tmp("usage-jobs"), dir = path.join(jobs, "2026-10-31-reel"), ws = path.join(dir, "agent-pdoom");
  fs.mkdirSync(path.join(ws, "out"), { recursive: true });
  fs.writeFileSync(path.join(dir, "director.jsonl"), [bash("node /f/run.js grab https://commons.wikimedia.org/x a"), bash("node /f/run.js watch gold-x --at 1-2"), read("/w/ENGINE.md"), read("/w/engine/kits/a.md")].join("\n"));
  fs.writeFileSync(path.join(ws, "calls.jsonl"), `${JSON.stringify({ verb: "grab" })}\n${JSON.stringify({ verb: "kits" })}\n`);
  fs.writeFileSync(path.join(dir, "storyboard.json"), JSON.stringify({ treatment: { script: [{ kit: "chart", layers: ["grain"], medium: "chart" }] } }));
  fs.writeFileSync(path.join(dir, "sound.json"), JSON.stringify({ sfx: [{ t: 1, kind: "whoosh", sound: "swoosh-1@0.2" }] }));
  fs.writeFileSync(path.join(dir, "look.json"), JSON.stringify({ fonts: ["LeagueGothic", "not-a-face"] }));
  const u = usage.usageOf(dir);
  assert.deepEqual(u.verbs, { grab: 1, kits: 1, watch: 1 }, "a call in both the stream and the ledger counts once");
  assert.deepEqual(u.kits.beats, [], "no page: no beat's kits");
  assert.deepEqual(u.sfx, { files: ["swoosh-1"], kinds: ["whoosh"] });
  assert.deepEqual(u.fonts, ["League Gothic"], "font keys as the library's faces, never free text");
  assert.deepEqual(u.readFiles, { "ENGINE.md": 1, "kits/*.md": 1 });
  const inv = { verbs: ["grab", "kits", "look"], kits: ["chart", "map"], fonts: ["League Gothic", "Anton"] };
  fs.writeFileSync(path.join(dir, usage.FILE), JSON.stringify(u));
  const r = usage.rollup(jobs, { inv, out: path.join(jobs, "rollup.json") });
  assert.equal(r.reels, 1);
  assert.deepEqual(r.never, { verbs: ["look"], kits: ["chart", "map"], fonts: ["Anton"] });
  assert.deepEqual(JSON.parse(fs.readFileSync(path.join(jobs, "rollup.json"), "utf8")).never.verbs, ["look"]);
  assert.match(usage.neverLines(r).join("\n"), /^- verbs: 1 of 3 never used in the last 1 reel\(s\): look$/m);
  // (the audit writes the job's usage.json and closes with the never-used lists)
  audit.write(dir);
  assert.ok(fs.existsSync(path.join(dir, usage.FILE)));
  assert.match(fs.readFileSync(path.join(dir, audit.FILE), "utf8"), /## Never used lately\n\n- verbs: \d+ of \d+ never used in the last 1 reel\(s\)/);
});

test("usage: the kit-use ledger reads the page's code against the beat's notes and its builder's opened demos, printed at film join", () => {
  const dir = tmp("kit-ledger"), ws = path.join(dir, "agent-pdoom");
  // (a move some card's prose names, that no card owns and no function card studies yet: the catch-all one; none once every kit is studied)
  const K = require("../lib/kits"), ix = K.moveIndex(), ca = [...ix.named].find((f) => /^[a-z]/.test(f) && !ix.own[f] && !ix.studied[f] && !K.PLUMBING.has(f));
  // (a page with an own-card move, a catch-all move, a kit clip and a ported part; its notes claim one part it does not use)
  write(path.join(ws, "hf", "b1", "index.html"), `<video src=\"media/ann.mp4\"></video><script>HF.film('b1'); HF.strike('#a', { at: 1 }); ${ca ? `HF.${ca}('#p', {}); ` : ""}/* kit: annotate.loupe */ HF.cue(1, 'impact'); HF.done();</script>`);
  write(path.join(ws, "out", "beats", "b1", "notes.md"), "used type-moves.strike over the struck words, and typecraft.window for the name; look.css as handed\n");
  write(path.join(ws, "calls.jsonl"), [{ verb: "kit", args: ["annotate", "--out", "public/media/ann.mp4"], ok: true }, { verb: "kit", args: ["odometer-count", "--out", "public/media/odo.mp4"], ok: true }, { verb: "kit", args: ["annotate", "--out", "x.mp4"], ok: false }].map((r) => JSON.stringify(r)).join("\n"));
  const agent = tool("Agent", { description: "b1: build", subagent_type: "beat-builder" }), id = `t${n}`;
  write(path.join(dir, "director.jsonl"), [agent, bash("node run.js plates annotate typecraft", id), read("C:\\w\\engine\\plates\\strips\\veil.jpg", id), bash("node run.js kits parts --kind photo", id)].join("\n"));
  const k = usage.kitLedger(dir);
  assert.deepEqual(k.used.b1.map((u) => `${u.part} ${u.how}`), ["type-moves.strike move", ca && `catch-all.${ca} move`, "annotate.annotate clip", "annotate.loupe port"].filter(Boolean), "4 used, 1 of them catch-all; the film's frame (film, cue, done) is no part");
  assert.deepEqual(k.claimed.b1, ["type-moves.strike", "typecraft.window"], "a file name is no claim");
  assert.deepEqual(k.looked.b1, require("../lib/kits").partsFor(["--kind", "photo"]).sort(), "the parts the lookup printed");
  // (a lookup's parts from the function cards: a kit's own, or every kit's of a kind or a move)
  const fns = path.join(dir, "functions");
  write(path.join(fns, "annotate.json"), JSON.stringify({ kit: "annotate", parts: [{ part: "ring", move: "reveal", takes: ["photo", "page"] }, { part: "loupe", move: "push", takes: ["page"] }] }));
  write(path.join(fns, "typecraft.json"), JSON.stringify({ kit: "typecraft", parts: [{ part: "window", move: "reveal", takes: ["photo", "type"] }] }));
  const { partsFor } = require("../lib/kits");
  assert.deepEqual(partsFor(["annotate"], fns), ["annotate.ring", "annotate.loupe"]);
  assert.deepEqual(partsFor(["--kind", "photo"], fns), ["annotate.ring", "typecraft.window"]);
  assert.deepEqual(partsFor(["--move", "push"], fns), ["annotate.loupe"]);
  assert.deepEqual(partsFor(["photo"], fns), [], "a kind is no kit without --kind");
  assert.deepEqual(k.demoSeen.b1, ["annotate", "typecraft", "veil"]);
  assert.deepEqual(k.rendered, { annotate: 1, "odometer-count": 1 }, "a failed render is no clip");
  assert.deepEqual(k.removed, ["odometer-count"], "a kit with no owner's card");
  const lines = usage.kitLines(k).join("\n");
  for (const want of [new RegExp(`^KITS b1: type-moves\\.strike \\(move\\), ${ca ? `catch-all\\.${ca} \\(move\\), ` : ""}annotate\\.annotate \\(clip\\), annotate\\.loupe \\(port\\)$`, "m"),
    /^KITS claimed, not in the page: b1: typecraft\.window$/m,
    /^KITS removed: odometer-count \(1 render\(s\)\)$/m, /^KITS clips in no page: 1 file\(s\) of 2 kit render\(s\): odo\.mp4$/m]) assert.match(lines, want);
  assert.doesNotMatch(lines, /handed|not read|catch-all:|off-card|DEMO-SEEN|mixed/, "kits are optional: no line asks for their use");
  // (no beat builder tied to its beat, the look builder's session aside: the film's opened demos from calls.jsonl, kept per film)
  const look = tool("Agent", { description: "shared: the film's look" }), lookId = `t${n}`;
  write(path.join(dir, "director.jsonl"), [look, bash("node run.js kits boards", lookId), tool("Agent", { description: "Build the beat" }), bash("node run.js plates veil", `t${n}`)].join("\n"));
  write(path.join(ws, "calls.jsonl"), [{ verb: "kits", args: ["recipe", "annotate"] }, { verb: "plates", args: ["veil"] }].map((r) => JSON.stringify(r)).join("\n"));
  assert.deepEqual(usage.kitLedger(dir).demoSeen["(film)"], ["annotate", "veil"]);
});

test("usage: a display face reel after reel is said at join; the brand's own face is spared; too few kept reels say unmeasured", () => {
  const job = path.join(tmp("repeat-jobs"), "now");
  const recent = [0, 1, 2, 3, 4].map((i) => ({ id: `r${i}`, looks: { faces: i < 2 ? ["Gloock", "Inter Tight"] : ["Anton"] } }));
  assert.deepEqual(usage.repeatLines(job, ["Gloock"], { recent, display: "" }), ["FACE-REPEAT: display Gloock in 2 of the last 5 reels"]);
  assert.deepEqual(usage.repeatLines(job, ["Gloock"], { recent, display: "Gloock" }), [], "the brand's own display face is the channel's signature");
  assert.deepEqual(usage.repeatLines(job, ["Gloock"], { recent: recent.slice(0, 3), display: "" }), ["FACE-REPEAT unmeasured (3 reels kept)"]);
});
