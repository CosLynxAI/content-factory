// The creative brief's mandatories as code checks on the finished frames (STD-15, lib/mandatory.js): what the render's
// sidecar says it drew against what the brief says must be in the film.
require("./_env");
const { test } = require("node:test");
const assert = require("node:assert/strict");
const mandatory = require("../lib/mandatory");
const { creativeOf } = require("../lib/campaign");

const row = (text, from = 20, to = 24) => ({ text, scene: "s", from, to, box: [0, 0, 100, 40] });
const creative = creativeOf({ mandatories: [{ kind: "url", text: "example.com/go" }, { kind: "price", text: "$270, tax included" }, { kind: "logo", text: "the logo" }, "Terms apply"] });
const logo = { id: "logo-1", kind: "logo", file: "C:/x/logo-1.png" };

test("every mandatory the render drew passes: whole, or its words in separate rows, and the logo in media.drawn", () => {
  const sidecar = { typeCells: [row("Example.com/go"), row("$270"), row("tax included"), row("terms apply.")], media: { drawn: { "media/logo-1.png": [24, 25] } } };
  assert.deepEqual(mandatory.notesOf({ creative, sidecar, assets: [logo] }), []);
});

test("a mandatory no frame shows is a brand note naming it as written, and the logo never drawn or never fetched is one too", () => {
  const sidecar = { typeCells: [row("example.com/go")], media: { drawn: {} } };
  const notes = mandatory.notesOf({ creative, sidecar, assets: [logo] });
  assert.ok(notes.every((n) => n.kind === "brand-world"));
  assert.equal(notes.length, 3);
  assert.match(notes[0].change, /the price must be in the film, legibly, as written: "\$270, tax included"/);
  assert.match(notes[1].change, /logo-1\.png is never drawn/);
  assert.match(notes[2].change, /this must be in the film.*"Terms apply"/);
  assert.match(mandatory.notesOf({ creative: creativeOf({ mandatories: [{ kind: "logo", text: "logo" }] }), sidecar, assets: [] })[0].change, /holds no logo file/);
});

test("a mandatory's words in different scenes, or in one scene but never at the same time, do not pass", () => {
  const m = creativeOf({ mandatories: [{ kind: "legal", text: "Capital at risk" }] });
  const splitScenes = { typeCells: [row("Capital", 20, 24), { ...row("at risk", 20, 24), scene: "other" }], media: { drawn: {} } };
  assert.equal(mandatory.notesOf({ creative: m, sidecar: splitScenes }).length, 1);
  const splitTimes = { typeCells: [row("Capital", 20, 21), row("at risk", 22, 24)], media: { drawn: {} } };
  assert.equal(mandatory.notesOf({ creative: m, sidecar: splitTimes }).length, 1);
  const together = { typeCells: [row("Capital", 20, 24), row("at risk", 21, 23)], media: { drawn: {} } };
  assert.deepEqual(mandatory.notesOf({ creative: m, sidecar: together }), []);
});

test("a film of page beats logs no type: a line the log misses is one unverified note naming the beats, never 'no frame shows it'", () => {
  const m = creativeOf({ mandatories: ["No video model drew a single frame of this.", "Made by Content Factory", "coslynx.com"] });
  const sidecar = { typeCells: [row("coslynx.com")], media: { drawn: { "media/hf-b1-hook": [0, 1], "media/hf-b7-close": [40] }, loaded: ["media/hf-b1-hook", "media/hf-b7-close"] } };
  const notes = mandatory.notesOf({ creative: m, sidecar });
  assert.equal(notes.length, 1);
  assert.match(notes[0].change, /^the brief's must-show lines "No video model drew a single frame of this\."; "Made by Content Factory" are not in the render's logged type, and its page beats \(b1-hook, b7-close\) draw their words/);
  assert.ok(!/no frame of the render shows it/.test(notes[0].change));
});

test("a page beat's texts.json is read as its type: a line it shows passes, one it never shows is missed, a beat with none stays unverified", () => {
  const ws = require("./_fixtures").tmp("mandatory-pages"), fs = require("fs"), path = require("path");
  const put = (beat, texts) => { const d = path.join(ws, "public", "media", `hf-${beat}`); fs.mkdirSync(d, { recursive: true }); fs.writeFileSync(path.join(d, "texts.json"), JSON.stringify(texts)); };
  put("b1-hook", [{ text: "No video model drew a single frame of this.", from: 0.2, to: 3 }]);
  put("b7-close", [{ text: "coslynx.com", from: 0, to: 2 }]);
  const m = creativeOf({ mandatories: ["No video model drew a single frame of this.", "Made by Content Factory"] });
  const sidecar = { typeCells: [], media: { drawn: { "media/hf-b1-hook": [0, 1], "media/hf-b7-close": [40] } } };
  const notes = mandatory.notesOf({ creative: m, sidecar, workDir: ws });
  assert.equal(notes.length, 1);
  assert.match(notes[0].change, /"Made by Content Factory"; no frame of the render shows it/);
  const old = { typeCells: [], media: { drawn: { ...sidecar.media.drawn, "media/hf-b2-old": [5] } } };
  assert.match(mandatory.notesOf({ creative: m, sidecar: old, workDir: ws })[0].change, /^the brief's must-show line "Made by Content Factory" is not in the render's logged type, and its page beats \(b2-old\)/);
});

test("a logo a scene draws with its own drawImage (loaded, never drawn) counts as placed", () => {
  const sidecar = { typeCells: [row("example.com/go")], media: { drawn: {}, loaded: ["media/logo-1.png"] } };
  assert.deepEqual(mandatory.notesOf({ creative: creativeOf({ mandatories: [{ kind: "logo", text: "the logo" }] }), sidecar, assets: [logo] }), []);
});

test("nothing is said without a brief's mandatories, or of a render that logged no type", () => {
  assert.deepEqual(mandatory.notesOf({ creative: {}, sidecar: { typeCells: [] } }), []);
  assert.deepEqual(mandatory.notesOf({ creative, sidecar: {}, assets: [logo] }), []);
});

test("a compliance line due in the script is held to the render like a mandatory; one whose words the script never says is not due", () => {
  const lines = [{ text: "Capital at risk.", when: "invest, returns" }, { text: "Not financial advice", when: "" }, { text: "Past results vary", when: "history" }];
  const script = [{ say: "Most people invest too late.", keyWords: "invest" }, { say: "Start today.", keyWords: "start" }];
  const due = mandatory.complianceDue(script, lines);
  assert.deepEqual(due.map((m) => m.text), ["Capital at risk.", "Not financial advice"]);
  assert.deepEqual(mandatory.complianceDue([{ say: "investing in it", keyWords: "" }], [lines[0]]), [], "a when word is matched whole");
  const notes = mandatory.notesOf({ creative: { mandatories: due }, sidecar: { typeCells: [row("not financial advice")] } });
  assert.equal(notes.length, 1);
  assert.match(notes[0].change, /the channel's compliance says this line must be in the film, legibly, as written: "Capital at risk\."/);
});
