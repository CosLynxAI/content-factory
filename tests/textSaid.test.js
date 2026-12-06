// The page's words against its voice and the guard's read of text set in pieces (lib/util/hf-tweens.js). Nothing renders.
require("./_env");
const test = require("node:test");
const assert = require("node:assert/strict");
const { saidNotes, sameNotes, textsOf, warningsOf } = require("../lib/util/hf-tweens");
const { plainWords, FUNCTION_WORD } = require("../lib/captions");

const plain = (t) => plainWords(t).filter((w) => !FUNCTION_WORD.test(w));
const said = (text, from, gap = 0.3) => text.split(" ").map((w, i) => ({ w, start: from + i * gap, end: from + i * gap + gap * 0.8 }));

test("TEXT-SAID: a line that is the voice's sentence, or a long line under another sentence; key words, short holds and data-said-ok pass", () => {
  // (reel e709ed: the label set as the voice says it, then left standing under the next sentences)
  const voice = [...said("Say thirty steps, ten thousand tokens each.", 0), ...said("The loop bills over fifteen times that.", 3)];
  const label = { text: "example: 30 steps × 10,000 tokens each", from: 1.2, to: 2.6 };
  assert.match(saidNotes([label], voice, plain).join("\n"), /^TEXT-SAID 1\.20-2\.60 s: "example: 30 steps × 10,000 tokens each" is the voice's own sentence: 4 of its 5 content words said while it stands or 1\.5 s before \(80% or more is the voice's own\)/, "set just after its words were said");
  assert.match(saidNotes([{ ...label, from: 3, to: 5.4, el: "#label" }], voice, plain).join("\n"), /^TEXT-SAID 3\.00-5\.40 s: #label "example[^\n]*stands while the voice says another sentence \("The loop bills[^\n]*\): 0 of its 5 content words said \(a line over 4 words needs 80%\)/, "its element, measure and limit");
  assert.deepEqual(saidNotes([{ text: "Cache on? Model per step?", from: 0, to: 3 }], said("is the cache on, and which model runs each step?", 0), plain), [], "a key-word recap is no sentence");
  assert.deepEqual(saidNotes([{ ...label, to: 1.6 }], voice, plain), [], "a line gone in under a second");
  assert.deepEqual(saidNotes([{ ...label, saidOk: true }], voice, plain), [], "data-said-ok");
  assert.deepEqual(saidNotes([{ ...label, from: 6, to: 9 }], voice, plain), [], "the voice silent: read in a pause");
});

test("a data-said-ok text keeps its mark in texts.json, a text its element; text set a character an element is TEXT-PIECES", () => {
  const at = (t, texts) => [t, { texts }];
  assert.deepEqual(textsOf([at(0, [[1, "Contains all previous history", 1], [2, "$3 / MTok", 0, null, 0, "#price"]]), at(1, [[1, "Contains all previous history", 1], [2, "$3 / MTok", 0]])]), [
    { text: "Contains all previous history", from: 0, to: 1, saidOk: true },
    { text: "$3 / MTok", from: 0, to: 1, el: "#price" },
  ]);
  const w = warningsOf([[0, { clip: [], small: [], ui: [], pieces: null }], [0.5, { clip: [], small: [], ui: [], pieces: { s: "1395", e: "#odo" } }]], { W: 1080, H: 1920, safe: [90, 250, 990, 1180] }).join("\n");
  assert.match(w, /^TEXT-PIECES 0\.50 s: #odo "1395" is set a character an element \(4 or more readable ones/m);
  assert.ok(!/TEXT-PIECES/.test(warningsOf([[0, { clip: [], small: [], ui: [] }]], { W: 1080, H: 1920, safe: [90, 250, 990, 1180] }).join("\n")));
});

test("TEXT-SAID reads a text set a word an element as its sentence; a paraphrase of the voice is another sentence", () => {
  const { blocksOf } = require("../lib/util/hf-tweens");
  // (reel e709ed's hook: the comment typed a word an element on three lines, its attribution under it at half the size)
  const word = (text, x, x1, y) => ({ text, from: 0, to: 3.7, box: [x, y, x1, y + 84], px: 84 });
  const hook = [word("How", 90, 254, 295), word("much", 274, 464, 295), word("does", 484, 628, 295), word("something", 90, 439, 389), word("like", 459, 580, 389), word("cost", 90, 216, 483), word("to", 236, 301, 483), word("run?", 321, 488, 483), { text: "976 likes, under a Jarvis reel", from: 1, to: 3.7, box: [90, 587, 700, 627], px: 40 }];
  assert.deepEqual(blocksOf(hook).map((b) => b.text), ["How much does something like cost to run?", "976 likes, under a Jarvis reel"]);
  const voice = said("What does your own Jarvis cost to run? The setup is free.", 0.1);
  assert.match(saidNotes(hook, voice, plain).join("\n"), /^TEXT-SAID 0\.00-3\.70 s: "How much does something like cost to run\?" stands while the voice says another sentence/m);
  // (one text seen in two runs, gone and back, is one row and said once)
  const twice = [...hook.slice(0, 8), ...hook.slice(0, 8).map((r) => ({ ...r, from: 3, to: 5 }))];
  assert.equal(blocksOf(twice).length, 1);
  assert.equal(saidNotes(twice, voice, plain).length, 1, "said once over its runs");
  assert.deepEqual(blocksOf([{ text: "$13.95", from: 0, to: 2, box: [90, 300, 600, 500], px: 200 }, { text: "4.65M tokens × $3", from: 0, to: 2, box: [90, 510, 500, 550], px: 40 }]).length, 2, "a figure and its small line are two texts");
});

test("CROP-WORDS: a capture cropped through its words, read against its boxes.json; whole lines and pictures without a map pass", () => {
  const fs = require("fs"), os = require("os"), path = require("path");
  const { cropNotes } = require("../lib/util/hfguard");
  const ws = fs.mkdtempSync(path.join(os.tmpdir(), "crop-words-"));
  fs.mkdirSync(path.join(ws, "public", "media"), { recursive: true });
  fs.writeFileSync(path.join(ws, "public", "media", "docs.boxes.json"), JSON.stringify([
    { role: "text", text: "Contains all previous conversation history", box: [100, 600, 900, 40] },
    { role: "text", text: "Prompt caching", box: [100, 400, 300, 40] },
    { role: "icon", text: "", box: [0, 0, 40, 40] },
  ]));
  const strip = cropNotes(ws, "b4", [{ src: "media/docs.jpg", rect: [380, 596, 682, 646], t: 0.8, e: "#docs" }]);
  assert.match(strip.join("\n"), /^CROP-WORDS 0\.80 s: #docs media\/docs\.jpg's crop \(x 380\.\.682, y 596\.\.646 in its px\) has an edge over 4 px inside its words \("Contains all previous conversation histo"\)/, "its element, measure and limit");
  assert.deepEqual(cropNotes(ws, "b4", [{ src: "media/docs.jpg", rect: [80, 380, 1020, 660], t: 0 }]), [], "whole lines");
  assert.match(cropNotes(ws, "b4", [{ src: "media/docs.jpg", rect: [80, 380, 1020, 620], t: 0 }]).join("\n"), /Contains all/, "a foot edge across a line");
  assert.deepEqual(cropNotes(ws, "b4", [{ src: "media/clip/f001.png", rect: [0, 0, 10, 10], t: 0 }, { src: "media/../x.jpg", rect: [0, 0, 9, 9], t: 0 }]), [], "no map, or off the media folder");
});

test("TEXT-OVER on a capture: a page text lying on the capture's own words (its boxes.json), mapped from the screen into the picture's px; a text off the capture, one marked data-over-ok, a quiet part and a picture without a map pass", () => {
  const fs = require("fs"), os = require("os"), path = require("path");
  const { overNotes } = require("../lib/util/hfguard"), { oversOf } = require("../lib/util/hf-tweens");
  const ws = fs.mkdtempSync(path.join(os.tmpdir(), "text-over-"));
  fs.mkdirSync(path.join(ws, "public", "media"), { recursive: true });
  fs.writeFileSync(path.join(ws, "public", "media", "docs.boxes.json"), JSON.stringify([
    { role: "text", text: "Contains all previous conversation history", box: [100, 600, 900, 40] },
    { role: "card", text: "a card holds everything", box: [0, 0, 1000, 1000] },
  ]));
  // (the capture's part x 0..500, y 300..800 of its px drawn at half size on screen, x 40..290, y 400..650)
  const crop = ["http://127.0.0.1:9/media/docs.jpg", [0, 300, 500, 800], "#docs", [40, 400, 290, 650]];
  const sample = (t) => [t, { crops: [crop], texts: [[1, "not covered", 0, [90, 545, 290, 575], 60, "#l-nc1", 0], [2, "off it", 0, [400, 100, 600, 160], 60, "#far", 0], [3, "on purpose", 0, [90, 545, 290, 575], 60, "#ok", 1], [4, "quiet", 0, [60, 410, 200, 440], 60, "#q", 0]] }];
  const overs = oversOf([sample(0.5), sample(0.6)], "http://127.0.0.1:9/");
  assert.deepEqual(overs.map((o) => [o.src, o.t, o.e, o.box]), [["media/docs.jpg", 0.5, "#l-nc1", [100, 590, 500, 650]], ["media/docs.jpg", 0.5, "#q", [40, 320, 320, 380]]], "once each, in the picture's px; off it and over-ok left out");
  const [line, ...rest] = overNotes(ws, "b2", overs);
  assert.match(line, /^TEXT-OVER 0\.50 s: #l-nc1 "not covered" lies on media\/docs\.jpg's own words \("Contains all previous conversation histo"\), 67% of the smaller's box \(limit 25%\)/, line);
  assert.deepEqual(rest, [], "a text on a quiet part of it, and its card, pass");
  // (a picture without a map is never silent: its texts and moments, and the still that shows them, for the eye; footage's frames are none)
  const unmapped = [{ ...overs[0], src: "media/ig.jpg" }, { ...overs[0], src: "media/ig.jpg", t: 0.9 }, { ...overs[1], src: "media/ig.jpg", t: 1.25 }];
  assert.deepEqual(overNotes(ws, "b2", unmapped), [`TEXT-OVER unread 0.50 s: media/ig.jpg has no word map (.boxes.json), so the page's text on it is not read against its words: #l-nc1 "not covered" at 0.50 s, #q "quiet" at 1.25 s. Look for its words under them: node lib/util/hfguard.js still b2 --at 0.5,1.25; move a text onto a quiet part of it, or crop its words away (data-over-ok where the overlap is the point)`]);
  assert.deepEqual(overNotes(ws, "b2", [{ ...overs[0], src: "media/clip/f001.png" }, { ...overs[0], src: "media/../x.jpg" }]), [], "a frame sequence, or off the media folder");
});

test("DEAD-FOOT: a page whose foot is flat and unchanged is told before the film renders; a page drawn to its edge is not", { timeout: 120000 }, () => {
  const fs = require("fs"), os = require("os"), path = require("path");
  const { pageDeadNotes } = require("../lib/filmCheck");
  const page = (name, filter) => {
    const dir = fs.mkdtempSync(path.join(os.tmpdir(), `dead-${name}-`));
    fs.writeFileSync(path.join(dir, "fps.txt"), "8");
    const r = require("child_process").spawnSync("ffmpeg", ["-v", "error", "-f", "lavfi", "-i", `testsrc2=s=1080x1920:r=8:d=3,${filter}`, path.join(dir, "frame_%06d.png")]);
    assert.equal(r.status, 0, String(r.stderr));
    return dir;
  };
  const bare = page("bare", "drawbox=x=0:y=1250:w=1080:h=670:color=0xEEEEE8:t=fill");
  assert.match(pageDeadNotes(bare, "b5").join("\n"), /^DEAD-FOOT 0-3 s: the frame's foot \(3\d% of its height, limit 25%\)[^\n]*out\/beats\/b5\/notes\.md$/m);
  assert.deepEqual(pageDeadNotes(page("full", "null")), []);
});

test("SAME-WORDS: one claim set twice in one frame (a label, a lifted line, the caption box), data-said-ok read past; a lone hero figure beside the caption, and a twin, are not", () => {
  // (reel 53ca9a, beat new-releases: the voice's "Nearly 45% of the Instagram Reels it recommends are under a day old, up
  // over 11 points" as hf-kit's caption, a row a word; #claim with data-said-ok from 2.33 s; the 45% hero until the cut at
  // 5.57 s; the transcript's lifted line from 6.2 s)
  const cap = (ws, end) => ws.map(([w, from]) => ({ text: w, from, to: end, el: "#hf-cap span.hf-cw", box: [90, 1366, 300, 1430], px: 58, saidOk: true }));
  const rows = [
    ...cap([["Nearly", 2.03], ["45%", 2.46], ["of", 3.6], ["the", 3.7], ["Instagram", 3.84], ["Reels", 4.39]], 4.62),
    ...cap([["it", 4.62], ["recommends", 4.74], ["are", 5.37]], 5.57),
    ...cap([["up", 6.71], ["over", 6.91], ["11", 7.15], ["points", 7.4]], 8.35),
    { text: "Nearly 45% of recommended Instagram Reels are under a day old (up 11+ points from Q2)", from: 2.33, to: 8.6, el: "#claim", box: [100, 1150, 920, 1330], px: 48, saidOk: true },
    { text: "45%", from: 2.03, to: 5.57, el: "#n45", box: [220, 360, 800, 590], px: 260 },
    { text: "up more than 11 percentage points from Q2.", from: 6.2, to: 8.35, el: "#rk div.hf-rk-lift", box: [120, 700, 960, 820], px: 52 },
  ];
  const lines = sameNotes(rows, plain);
  const span = (l) => l.split(":")[0].split(" ")[1].split("-").map(Number);
  assert.ok(lines.every((l) => l.startsWith("SAME-WORDS ")), lines.join("\n"));
  assert.ok(lines.some((l) => /#claim .* and #hf-cap "Nearly 45% of the Instagram Reels"/.test(l) && span(l)[0] <= 4.2 && span(l)[1] >= 4.2), `the claim and the caption at the 4.2 s still:\n${lines.join("\n")}`);
  assert.ok(lines.some((l) => /#rk div\.hf-rk-lift "up more than 11[^\n]* and #hf-cap "up over 11 points"/.test(l) && span(l)[0] < 8 && span(l)[1] > 7.5), "the lifted line and the caption at 6.2-8.35 s");
  assert.ok(!lines.some((l) => /#n45/.test(l)), "the lone 45% beside the caption and the claim is the beat's hero, no repeat");
  assert.match(lines[0], /say one thing \(\d+ content words shared, 80% of the smaller's is the limit\): the same line twice in one frame; keep one/);
  assert.deepEqual(sameNotes([rows.at(-3), { ...rows.at(-3), el: "#claim-twin", box: [104, 1152, 924, 1332] }], plain), [], "its own twin, lying on it, is one text");
  assert.deepEqual(sameNotes([rows.at(-3), { ...rows.at(-3), el: "#claim b" }], plain), [], "a part of it is no second text");
  assert.equal(sameNotes([rows.at(-3), { ...rows.at(-3), el: "#again", box: [100, 300, 920, 480], from: 8.2 }], plain).length, 0, "together under 0.5 s");
  assert.equal(sameNotes([rows.at(-3), { ...rows.at(-3), el: "#again", box: [100, 300, 920, 480], from: 7 }], plain).length, 1, "two copies standing together");
});

test("SAME-WORDS: a hero word the caption says with it is the line twice (53ca9a's playlist, Meta's CFO); a small name tag, a figure hero and a giant word with its own small line are not", () => {
  const cap = (ws, end) => ws.map(([w, from]) => ({ text: w, from, to: end, el: "#hf-cap span.hf-cw", box: [90, 1366, 300, 1430], px: 58 }));
  const hero = (text, px, from, to, el = "#k1 span.hf-lw") => ({ text, from, to, el, box: [120, 400, 960, 400 + px], px });
  const rows = [...cap([["works", 1.5], ["like", 1.8], ["playlist", 2.0], ["now.", 2.5]], 3), hero("playlist", 150, 2, 3)];
  const [line, ...more] = sameNotes(rows, plain, 1080);
  assert.match(line, /^SAME-WORDS 2\.00-3\.00 s: #k1 span\.hf-lw "playlist" and #hf-cap "works like playlist now\." say one thing \(1 of the hero's words in the caption\): a hero over the caption saying it; turn the caption off under it \(HF\.shot's o\.cap false\), or drop the hero$/);
  assert.equal(more.length, 0);
  // (cfo-call: the two-word hero set a word an element, each word its own hero)
  const cfo = [...cap([["Meta's", 0.2], ["CFO", 0.5], ["told", 1]], 1.8), hero("Meta's", 120, 0.1, 1.8), hero("CFO", 120, 0.1, 1.8)];
  assert.equal(sameNotes(cfo, plain, 1080).length, 2);
  assert.deepEqual(sameNotes([...cap([["Susan", 0.2], ["Li", 0.4], ["said", 0.6]], 2), hero("Susan Li", 40, 0.2, 2, "#who")], plain, 1080), [], "a 40 px name tag is no hero");
  assert.deepEqual(sameNotes([...cap([["nearly", 2], ["forty-five", 2.3], ["percent", 2.7]], 4), hero("45%", 150, 2, 4, "#n")], plain, 1080), [], "a figure is the reveal");
  // (Orion's giant word behind the head: one big word, a small line completing the phrase, no caption saying it)
  assert.deepEqual(sameNotes([hero("FASTER", 320, 0, 2, "#big"), hero("ships ten times", 52, 0, 2, "#line")], plain, 1080), []);
  assert.deepEqual(sameNotes([...cap([["it", 0], ["ships", 0.3]], 2), hero("FASTER", 320, 0, 2, "#big")], plain, 1080), [], "a hero the caption does not say");
});
