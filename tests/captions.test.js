// The narration's captions (lib/captions.js): the plan, the pages, the place off the face, the ink, the checks, and one
// real render through HyperFrames with a move the plan's own js adds.
require("./_env");
const test = require("node:test");
const assert = require("node:assert/strict");
const fs = require("fs");
const os = require("os");
const path = require("path");
const { spawnSync } = require("child_process");
const cap = require("../lib/captions");
const { frameOf } = require("../lib/frame");

const F = frameOf("9:16");
const said = (text, gap = 0.3) => text.split(" ").map((w, i) => ({ w, start: i * gap, end: i * gap + gap * 0.8 }));
const flat = (v) => ({ fps: 5, w: 108, h: 192, frames: Array.from({ length: 200 }, () => new Uint8Array(108 * 192).fill(v)) });
// a person mask, 64 x 64: a head (rows 10-22, cols 34-48) on shoulders (rows 23-63, cols 24-63)
const person = () => {
  const m = new Uint8Array(64 * 64);
  for (let y = 10; y < 64; y++) for (let x = 0; x < 64; x++) m[y * 64 + x] = (y <= 22 ? x >= 34 && x <= 48 : x >= 24) ? 1 : 0;
  return { every: 6, size: 64, frames: [0], data: [m] };
};

test("captions plan: every field checked, beats too; a move the plan's js defines is a name like the kit's own; no code that reaches off the page", () => {
  const ok = cap.planOf({ face: "MonaSans", weight: 480, size: 52, case: "lower", entry: "blur", emphasis: { words: ["engines light"], by: ["lockup", "bar"], face: "NotoSerifDisplay", width: 62.5 }, beats: [{ from: 6, to: 9, place: "band" }] });
  assert.deepEqual(ok.problems, []);
  assert.deepEqual(ok.plan.beats, [{ from: 6, to: 9, place: "band" }]);
  const bad = cap.planOf({ face: "Inter", size: 9, entry: "bounce", place: "anywhere", font: "x", emphasis: { words: ["a"], by: ["sparkle"] }, beats: [{ from: 3, to: 2 }] });
  assert.deepEqual(bad.problems.map((p) => p.split(":")[0]), ["captions.face", "captions.size", "captions.entry", "captions.place", "captions.font", "captions.emphasis", "captions.beats[0]"]);
  assert.match(bad.problems[0], /banned face/);
  assert.deepEqual(Object.keys(bad.plan), [], "nothing invalid is kept");
  const own = cap.planOf({ entry: "drift", emphasis: { words: ["x"], by: ["halo"] }, js: "cap.entry.drift = (w, t) => { w.el.style.opacity = t >= w.s ? 1 : 0; }; cap.mark['halo'] = () => {};" });
  assert.deepEqual(own.problems, [], "the plan's own entry and mark");
  assert.match(cap.planOf({ js: "fetch('/x')" }).problems[0], /captions\.js: never fetch\(\)/);
  assert.deepEqual(cap.planOf(undefined), { plan: {}, problems: [] });
  assert.match(cap.planOf("big").problems[0], /an object/);
  // what the glyphs are made of, per shot (a beat sets any of it), and a lifted word's change as it is said
  const made = cap.planOf({ fill: "gradient", outline: "dash", layers: 2, behind: true, change: { weight: 800, tracking: -0.03, fill: "none", outline: "solid" }, beats: [{ from: 2, to: 4, fill: "texture", outline: "none" }] });
  assert.deepEqual(made.problems, []);
  assert.deepEqual(made.plan.beats[0], { from: 2, to: 4, fill: "texture", outline: "none" });
  assert.deepEqual(cap.planOf({ fill: "rainbow", layers: 9, change: { blur: 3 } }).problems.map((p) => p.split(":")[0]), ["captions.fill", "captions.layers", "captions.change"]);
  // a roulette of faces, the little words quiet, a strike as a lift
  assert.deepEqual(cap.planOf({ entry: "roulette", roulette: ["Caveat-700", "Typewriter", "Anton"], quiet: 0.45, emphasis: { words: ["timelines"], by: ["strike"] } }).problems, []);
  assert.deepEqual(cap.planOf({ roulette: ["Caveat"], quiet: 1.2 }).problems.map((p) => p.split(":")[0]), ["captions.roulette", "captions.quiet"]);
});

test("captions quiet: the little words of a page are marked to step back, never a lifted one", () => {
  const set = cap.setCaptions({ words: said("the engines light and we go"), plan: { quiet: 0.4, emphasis: { words: ["and"], by: ["colour"] } }, luma: flat(10), seconds: 3, F, recents: [], lock: {} });
  const ws = set.pages.flatMap((p) => p.lines.flatMap((l) => l.words));
  assert.deepEqual(ws.filter((w) => w.q).map((w) => w.t.toLowerCase()), ["the", "we"]);
  assert.ok(!cap.setCaptions({ words: said("the engines light"), luma: flat(10), seconds: 3, F, recents: [], lock: {} }).pages.some((p) => p.lines.some((l) => l.words.some((w) => w.q))), "only where the plan asks");
});

test("captions pages: 2-6 words broken by phrase, at a sentence's end, a pause and a comma, never after a little word; filler dropped", () => {
  const text = (ps) => ps.map((p) => p.words.map((w) => w.w).join(" "));
  assert.equal(text(cap.pagesOf(said("Wait. This model just beat every benchmark."), { words: 4 }))[0], "Wait.", "a sentence ends a page, even a word alone");
  const pages = text(cap.pagesOf(said("This model just beat every benchmark on your laptop, and it runs on a phone between meetings and calls every single day."), { words: 4, chars: 40 }));
  assert.ok(pages.every((p) => p.split(" ").length <= 4), JSON.stringify(pages));
  assert.ok(!pages.some((p) => / (on|your|and|the|a|between)$/i.test(p)), `never a little word at a page's end: ${JSON.stringify(pages)}`);
  assert.ok(pages.some((p) => p.endsWith("laptop,")), "a comma ends a page");
  // a pause breaks; a word alone with no pause round it joins its neighbour; um is no word
  const words = [{ w: "So", start: 0, end: 0.2 }, { w: "um", start: 0.25, end: 0.4 }, { w: "light", start: 0.45, end: 0.7 }, { w: "fires.", start: 0.75, end: 1 }, { w: "Then", start: 2, end: 2.2 }, { w: "nothing", start: 2.25, end: 2.6 }];
  assert.deepEqual(text(cap.pagesOf(words, { words: 4 })), ["So light fires.", "Then nothing"]);
  // a lone little word leads the next phrase, no word joins across a comma, and a page grows one word past its count at most
  const two = text(cap.pagesOf(said("we receive here on the ground. The teams in Houston, all over NASA,"), { words: 2, chars: 40 }));
  assert.ok(two.every((p) => p.split(" ").length <= 3) && two.includes("on the ground.") && two.includes("all over NASA,"), JSON.stringify(two));
  // a one-word page of a slight word joins a neighbour even with pauses round it, unless it is a lifted word
  const lone = [{ w: "I", start: 0, end: 0.2 }, { w: "remember.", start: 0.25, end: 0.6 }, { w: "Just", start: 1.4, end: 1.6 }, { w: "thinking", start: 2.3, end: 2.7 }, { w: "hard.", start: 2.75, end: 3 }];
  assert.deepEqual(text(cap.pagesOf(lone, { words: 4 })), ["I remember.", "Just thinking hard."]);
  assert.deepEqual(text(cap.pagesOf(lone, { words: 4, keep: new Set([lone[2]]) })), ["I remember.", "Just", "thinking hard."], "a lifted word may stand alone");
  // a little word that ends its sentence stays with it, never leading the next sentence's page (reel e709ed: "each. Three hundred thousand tokens:")
  const each = text(cap.pagesOf(said("Say thirty steps, ten thousand tokens each. Three hundred thousand tokens: ninety cents."), { words: 4, chars: 24 }));
  assert.ok(each.some((p) => p.endsWith("tokens each.")) && !each.some((p) => p.startsWith("each.")), JSON.stringify(each));
  // a page's leading little words never show alone: its first full word arrives with them
  const page = cap.setCaptions({ words: said("as well, they said"), luma: flat(10), seconds: 3, F, recents: [], lock: {} }).pages[0];
  const [as, well] = page.lines.flatMap((l) => l.words);
  assert.deepEqual([as.t, well.t, well.s], ["as", "well,", as.s]);
  const ts = (text) => said(text).map((w) => ({ ...w, t: w.w }));
  assert.deepEqual(cap.linesOf(ts("one two three four five six"), 2, 12).map((l) => l.length), [3, 3]);
  assert.equal(cap.linesOf(ts("a b c"), 2).length, 1, "a short page stays on one line");
  // (a page breaks into lines only past a line's width: reel 7c52f8 set "A copy of one" on two)
  assert.equal(cap.linesOf(ts("A copy of one"), 2, 18).length, 1, "a page that fits a line stays on one");
  assert.deepEqual(cap.linesOf(ts("then label the 'original by' copy"), 2, 10).map((l) => l.map((w) => w.t).join(" ")), ["then label", "the 'original by' copy"], "never a line break inside a quote");
});

test("captions pages: a quote a page can hold is never split across pages; an apostrophe opens none (reel 7c52f8: \"labels a copy 'original\" / \"by', sending\")", () => {
  const text = (ps) => ps.map((p) => p.words.map((w) => w.w).join(" "));
  assert.deepEqual(text(cap.pagesOf(said("Then Add credit link labels a copy 'original by', sending its viewers to you."), { words: 4, chars: 40 })), ["Then Add credit link", "labels a copy", "'original by',", "sending its viewers", "to you."]);
  assert.deepEqual(text(cap.pagesOf(said("He said \"stop, wait, look now\" and left."), { words: 4, chars: 40 })).filter((p) => p.includes("\"")), ["\"stop, wait, look now\""], "no comma break inside a quote");
  const plain = text(cap.pagesOf(said("It hasn't reached users' teams, you're told."), { words: 3, chars: 40 }));
  assert.ok(plain.every((p) => p.split(" ").length <= 3), JSON.stringify(plain));
});

test("captions readout: each script line with its pages, a clause left out, a fragment beside it and a repeat of the film's type", () => {
  const row = (text, from, to) => ({ text, words: new Set(cap.plainWords(text)), from, to });
  const words = [...said("Not there? Apply today, the address is on screen.").map((w) => ({ ...w, scene: 1 })), ...said("Then add the credit link.").map((w) => ({ ...w, start: w.start + 4, end: w.end + 4, scene: 2 }))];
  const set = cap.setCaptions({ words, luma: flat(10), seconds: 8, F, recents: [], lock: {}, type: [row("Not there?", 0, 0.6), row("credit link", 4, 6)] });
  const read = cap.readout(set.read, ["Not there? Apply today, the address is on screen.", "Then add the credit link."]);
  assert.match(read, /^THE CAPTIONS beside the script/);
  assert.match(read, /line 1: "Not there\? Apply today, the address is on screen\."\n {2}LEFT OUT 0\.0-0\.5 s "Not there\?": the film's type shows it\n {2}0\.6-/);
  assert.match(read, /line 2: [^\n]*\n {2}4\.0-[^\n]*\n {4}! repeats the type on screen: "credit link"/);
  // (a fragment: a page beside words left out mid-sentence)
  const frag = cap.readout({ ...set.read, dropped: [set.read.words.slice(2, 4)] });
  assert.match(frag, /! a fragment: the words before it \("Not there\? Apply today,"\) are left out/);
});

test("captions place: beside the speaker's head in the room they leave, never on the face; the band without a person", () => {
  const who = cap.personAt(person(), F, 0);
  assert.ok(who.head.y < who.body.y + 20 && who.head.w < who.body.w, JSON.stringify(who));
  const style = { ...cap.defaultsOf(), align: "auto", size: 50, leading: 1.1 };
  const box = cap.placeOf("beside", style, who, F, { w: 300, h: 120 });
  assert.ok(box && box.x + box.w <= who.head.x, `on the open side, left of the head: ${JSON.stringify(box)}`);
  assert.equal(box.align, "right", "aligned toward the speaker");
  assert.ok(box.x >= F.safe.left, "inside the safe area");
  const band = cap.placeOf("auto", style, null, F, { w: 300, h: 120 });
  assert.deepEqual([band.anchor, band.y], ["bottom", F.captions.bottom - F.caption.lift]);
  // every page is placed off the face: a place the plan names holds while it clears it, moves off it as an auto place does when it covers it, and says so
  const onFace = (p) => p.rect.x < who.head.x + who.head.w && who.head.x < p.rect.x + p.rect.w && p.rect.y < who.head.y + who.head.h && who.head.y < p.rect.y + p.rect.h;
  const auto = cap.setCaptions({ words: said("the engines light and we go"), plan: { size: 90 }, luma: flat(20), masks: person(), seconds: 3, F, recents: [], lock: {} });
  assert.ok(auto.pages.length && !auto.pages.some(onFace), "no page on the face");
  const set = cap.setCaptions({ words: said("the engines light and we go"), plan: { place: "box", box: [500, 400, 400] }, luma: flat(20), masks: person(), seconds: 3, F, recents: [], lock: {} });
  assert.ok(set.pages.length && !set.pages.some(onFace), "a planned box over the face moves off it");
  assert.match(set.info.join(" | "), /at [0-9., ]+ s a page's place would have covered the speaker's face, so it moved off it/);
  assert.ok(!/planned place covers/.test(set.notes.join(" | ")), "no note: the captions did it");
  // a body the frame's top cuts has no head in shot: nothing to keep off
  const cut = person(); for (let x = 0; x < 64; x++) cut.data[0][x] = 1;
  assert.equal(cap.personAt(cut, F, 0).head, null);
});

test("captions place: a page moved off a face is that page's alone; the pages after it go back to their own place", () => {
  // a head low in the frame, over the band, in the first page's first frame only (a segmenter's one false find on a title)
  const low = new Uint8Array(64 * 64);
  for (let y = 44; y < 64; y++) for (let x = 0; x < 64; x++) low[y * 64 + x] = (y <= 56 ? x >= 26 && x <= 40 : x >= 12 && x <= 54) ? 1 : 0;
  const masks = { every: 6, size: 64, frames: [0], data: [low, ...Array.from({ length: 60 }, () => new Uint8Array(64 * 64))] };
  const set = cap.setCaptions({ words: said("one false face at the very start then nothing else here at all", 0.45), plan: { words: 3, place: "band" }, luma: flat(20), masks, seconds: 8, F, recents: [], lock: {} });
  assert.match(set.info.join(" | "), /at 0\.0 s a page's place would have covered/);
  const bottom = (p) => Math.round(p.rect.y + p.rect.h);
  const band = F.captions.bottom - F.caption.lift;
  assert.notEqual(bottom(set.pages[0]), band, "the first page moved off the face");
  assert.ok(set.pages.length >= 3 && set.pages.slice(1).every((p) => Math.abs(bottom(p) - band) <= 1), set.pages.map(bottom).join(", "));
});

test("captions hidden: a page the plan draws with no ink (fill and outline none) gets no scrim, dim or box under it, and no contrast note", () => {
  // dark ink on a mid ground: the ink alone does not read, so "auto" lays a scrim (the hook's light blob under invisible words)
  const plan = { colour: "#15121A", legibility: "auto", words: 3, beats: [{ from: 0, to: 1.6, fill: "none", outline: "none" }] };
  const set = cap.setCaptions({ words: said("no video model drew this frame of the film at all", 0.4), plan, luma: flat(90), seconds: 5, F, recents: [], lock: {} });
  const hidden = set.pages.filter((p) => p.from < 1.6), shown = set.pages.filter((p) => p.from >= 1.6);
  assert.ok(hidden.length && shown.length);
  assert.ok(hidden.every((p) => p.style.legibility === "none" && p.style.scrim === 0 && p.style.dim === 1), JSON.stringify(hidden.map((p) => p.style.legibility)));
  assert.ok(shown.every((p) => ["scrim", "box"].includes(p.style.legibility)), "the pages that show keep what their ground asks");
  assert.ok(!set.notes.some((n) => hidden.some((p) => n.includes(`at ${p.from.toFixed(1)} s "`))), set.notes.join("\n"));
  // a lifted word on such a page still draws its mark, so its page keeps its legibility
  const lifted = cap.setCaptions({ words: said("no video model drew this frame of the film at all", 0.4), plan: { ...plan, emphasis: { words: ["video"], by: ["bar"] } }, luma: flat(90), seconds: 5, F, recents: [], lock: {} });
  assert.notEqual(lifted.pages.find((p) => p.lines.some((l) => l.words.some((w) => w.emph))).style.legibility, "none");
});

test("captions ink: read off the picture under the words; a soft shadow on a calm dark ground, a scrim on a busy one, white in a blend", () => {
  const style = { colour: "auto", legibility: "auto" };
  const ink = { light: "#F5F3EE", dark: "#101010" };
  const dark = cap.inkFor(style, { mean: 0.02, p10: 0.01, p90: 0.04, busy: 0.03 }, ink);
  assert.deepEqual([dark.ink, dark.legibility], ["#F5F3EE", "shadow"]);
  assert.ok(dark.ratio >= 4.5);
  const bright = cap.inkFor(style, { mean: 0.8, p10: 0.7, p90: 0.9, busy: 0.2 }, ink);
  assert.equal(bright.ink, "#101010", "dark ink on a bright ground");
  const busy = cap.inkFor(style, { mean: 0.3, p10: 0.02, p90: 0.85, busy: 0.83 }, ink);
  assert.equal(busy.legibility, "scrim");
  assert.ok(busy.scrim >= 0.3 && busy.scrim <= 0.75 && busy.ratio >= 4.5, JSON.stringify(busy));
  assert.equal(cap.inkFor({ colour: "#00FF00", legibility: "blend" }, { mean: 0.1, p10: 0, p90: 0.2, busy: 0.2 }, ink).ink, "#FFFFFF");
  const low = cap.setCaptions({ words: said("grey on grey reads badly"), plan: { colour: "#777777", legibility: "shadow" }, luma: flat(128), seconds: 3, F, recents: [], lock: {} });
  assert.match(low.notes.join("\n"), /reads [\d.]+:1 on the picture under it \(with shadow\): at least 4\.5:1/);
  // the ink follows the ground: the film's light ink over the darker ground, the dark ink where the ground lightens and the light one would
  // need a scrim (never a dark smudge to rescue white on cream); the accent is the palette's colour, not its black
  const mid = { frames: Array.from({ length: 200 }, (_, i) => new Uint8Array(108 * 192).fill(i < 13 ? 90 : 150)), fps: 5, w: 108, h: 192 };
  const film = cap.setCaptions({ words: said("the engines light and we go up and up and away", 0.4), plan: { emphasis: { words: ["engines"], by: ["colour"] } }, luma: mid, look: { palette: ["#0D0F11", "#E8EBE4", "#B4F03C"] }, seconds: 5, F, recents: [], lock: {} });
  assert.deepEqual([...new Set(film.pages.map((p) => p.style.ink))].sort(), ["#0D0F11", "#E8EBE4"]);
  assert.deepEqual([film.pages[0], film.pages.at(-1)].map((p) => [p.style.ink, p.style.legibility]), [["#E8EBE4", "shadow"], ["#0D0F11", "shadow"]], "a shadow alone on either ground (the page that spans the change keeps its scrim: neither ink reads on both)");
  assert.match(film.info.join(" | "), /the ink flipped to the film's other ink, where its own would have needed a scrim/);
  const white = cap.setCaptions({ words: said("light can switch a neuron on"), plan: { colour: "#FFFFFF", legibility: "scrim" }, luma: flat(200), seconds: 3, F, recents: [], lock: {} });
  assert.match(white.notes.join(" | "), /at [0-9., ]+ s the named ink needs a scrim, a box or a dim to read on its ground[^]*set colour "auto" for those beats/);
  assert.equal(film.pages[0].style.accent, "#B4F03C");
  // a busy ground (letters, stripes) or a bar laid under the ink asks 7:1, so the scrim under the words is stronger than
  // on a plain ground as light as the stripes' light ones
  const calm = { mean: 0.15, p10: 0.13, p90: 0.19, busy: 0.06, edge: 0.005 };
  assert.ok(cap.inkFor(style, calm, ink, 7).scrim > cap.inkFor(style, calm, ink).scrim, "a stronger scrim at 7:1");
  const stripes = { fps: 5, w: 108, h: 192, frames: Array.from({ length: 50 }, () => Uint8Array.from({ length: 108 * 192 }, (_, i) => (i % 2 ? 60 : 140))) };
  const plain = { fps: 5, w: 108, h: 192, frames: Array.from({ length: 50 }, () => new Uint8Array(108 * 192).fill(140)) };
  const set = (luma) => cap.setCaptions({ words: said("light can switch a neuron on"), plan: { legibility: "scrim" }, luma, seconds: 3, F, recents: [], lock: {} }).pages[0].style.scrim;
  assert.ok(set(stripes) > set(plain), `striped ground ${set(stripes)} > plain ${set(plain)}`);
  // an accent on a ground of its own hue: the auto accent takes another colour; a named one darkens the ground and says so
  const red = (rgb) => ({ fps: 5, w: 108, h: 192, frames: Array.from({ length: 50 }, () => new Uint8Array(108 * 192).fill(Math.round(0.2126 * rgb[0] + 0.7152 * rgb[1] + 0.0722 * rgb[2]))), rgb: Array.from({ length: 50 }, () => Uint8Array.from({ length: 3 * 108 * 192 }, (_, i) => rgb[i % 3])) });
  const lifted = { accent: "auto", emphasis: { words: ["neuron"], by: ["colour"] } };
  const auto = cap.setCaptions({ words: said("light can switch a neuron on"), plan: lifted, luma: red([200, 60, 50]), look: { palette: ["#E8402A", "#7CD4FF"] }, seconds: 3, F, recents: [], lock: {} });
  assert.equal(auto.pages[0].style.accent, "#7CD4FF", "not the red on red");
  const named = cap.setCaptions({ words: said("light can switch a neuron on"), plan: { ...lifted, accent: "#E8402A" }, luma: red([200, 60, 50]), seconds: 3, F, recents: [], lock: {} });
  assert.match(named.info.join("\n"), /the accent sits on a ground of its own hue; the ground under the words was darkened and both read/, "resolved by the factory: info, not a fix");
  assert.ok(!named.notes.some((n) => /own hue/.test(n)));
});

test("captions lines: a lockup locks its key line tight under the running line by the faces' real extents; lines that would touch are opened and named", () => {
  const style = { ...cap.defaultsOf(), face: "MonaSans", size: 60, leading: 0.8, emphasis: { face: "NotoSerifDisplay", scale: 2.4, by: ["lockup"] } };
  const w = (t) => ({ t });
  const key = cap.gapsOf([{ key: false, words: [w("when"), w("the")] }, { key: true, words: [w("engines"), w("light,")] }], style, 1)[0];
  assert.ok(Math.abs(key.set - key.min) < 1e-9 && key.min > 0, `a key line sits the minimum under the line above: ${JSON.stringify(key)}`);
  const two = cap.gapsOf([{ key: false, words: [w("going"), w("quickly")] }, { key: false, words: [w("through"), w("light")] }], style, 1)[0];
  assert.ok(two.planned < two.min && two.set === two.min, `descenders on ascenders at leading 0.8 are opened: ${JSON.stringify(two)}`);
  // (the kit opens them itself, so the review says so as info, with the leading that would not need it)
  const info = cap.setCaptions({ words: said("going quickly through the night sky"), plan: { face: "MonaSans", size: 60, leading: 0.8, lines: 2, words: 6 }, luma: flat(10), seconds: 3, F, recents: [], lock: {} }).info.join("\n");
  assert.match(info, /lines would touch at their leading .* set captions\.leading to about [\d.]+/);
});

test("captions trim: a fast run sheds its slips, hedges, openers and needless words down to the plan's trim, never a lifted word, a negation or a number; the note only while the agent can still act", () => {
  const text = "so you know it was it was really just not two hours and we actually landed it";
  const fast = said(text, 0.12);
  const base = { luma: flat(10), seconds: 4, F, recents: [], lock: {} };
  const set = cap.setCaptions({ ...base, words: fast, plan: { trim: 0.6, emphasis: { words: ["landed"], by: ["weight"] } } });
  const shown = set.pages.flatMap((p) => p.lines.flatMap((l) => l.words.map((w) => w.t)));
  for (const w of ["not", "two", "landed"]) assert.ok(shown.includes(w), `${w} is kept: ${shown.join(" ")}`);
  assert.ok(!shown.includes("know") && !shown.includes("really") && shown.join(" ").split("it was").length === 2, `the slips and hedges go first: ${shown.join(" ")}`);
  assert.ok(shown.length >= Math.ceil(0.6 * fast.length), `no fewer than the trim's share: ${shown.length} of ${fast.length}`);
  assert.match(set.info.join("\n"), /words left off the pages where the voice runs over 20 characters a second/);
  // trim 1 keeps every word, so the fast run stays and the note says what the agent can do
  const verbatim = cap.setCaptions({ ...base, words: fast, plan: { trim: 1 } });
  assert.equal(verbatim.pages.flatMap((p) => p.lines.flatMap((l) => l.words)).length, fast.length);
  assert.match(verbatim.notes.join("\n"), /characters a second \(over 20\) with its slightest words left off down to captions\.trim 1: lower the trim/);
  assert.match(cap.planOf({ trim: 0.3 }).problems[0], /captions\.trim: a number 0\.6\.\.1/);
  // then the words a line reads the same without; a run of content words alone keeps the voice's pace as info, no note
  const dense = cap.setCaptions({ ...base, words: said("we knew that we had the crew here in houston the whole time we flew", 0.08), plan: { trim: 0.6 } });
  const kept = dense.pages.flatMap((p) => p.lines.flatMap((l) => l.words.map((w) => w.t))).join(" ");
  assert.ok(!/knew that we|here in/.test(kept) && /knew we had the crew in houston/.test(kept), kept);
  assert.equal(dense.notes.filter((n) => /characters a second/.test(n)).length, 0);
  assert.match(dense.info.join("\n"), /as the voice says it: every word left there carries the line/);
});

test("captions checks: italic as the default stress, too many lifted words or none (pale), too fast, and the last reels' look unless the brand locks it", () => {
  const words = said("light can switch a neuron on and off in a living brain today", 0.12);
  const base = { words, luma: flat(10), seconds: 4, F, recents: [], lock: {} };
  const italic = cap.setCaptions({ ...base, plan: { emphasis: { words: ["light", "neuron", "living brain"], by: ["face"], face: "AnybodyItalic" } } });
  assert.match(italic.notes.join("\n"), /lifted words are set in italic: italic is one way to stress a word, not the default/);
  assert.match(italic.notes.join("\n"), /words are lifted/);
  assert.match(italic.info.join("\n"), /run at \d+ characters a second \(over 20\) as the voice says it/);
  const plan = { face: "LeagueGothic", case: "upper", entry: "rise", legibility: "stroke", place: "band", emphasis: { words: ["neuron"], by: ["colour"] } };
  const again = cap.setCaptions({ ...base, plan, recents: [plan] });
  assert.match(again.notes.join("\n"), /the same caption look as 1 of the last 1 reels/);
  assert.equal(cap.setCaptions({ ...base, plan, recents: [plan], lock: { face: "LeagueGothic" } }).notes.filter((n) => /same caption look/.test(n)).length, 0, "a look the brand locks is no repeat");
  assert.notEqual(cap.signature({ ...plan, entry: "blur" }), cap.signature(plan));
  // the lock wins over the film's plan
  assert.equal(cap.setCaptions({ ...base, plan, lock: { face: "SchibstedGrotesk", beats: [] } }).pages[0].style.face, "SchibstedGrotesk");
  // pale pages: 12 words or more with nothing lifted are a note; nothing is lifted, moved or lit until the plan says so
  assert.match(cap.setCaptions({ ...base, plan: {} }).notes.join("\n"), /no word lifted in \d+ words: pages at one size and one ink read pale/);
  assert.ok(!cap.setCaptions({ ...base, plan }).notes.some((n) => /no word lifted/.test(n)));
  assert.deepEqual([cap.defaultsOf().entry, cap.defaultsOf().emphasis.by, cap.defaultsOf().fill, cap.defaultsOf().outline], ["cut", [], "flat", "none"]);
  assert.notEqual(cap.signature({ ...plan, fill: "gradient" }), cap.signature(plan), "a lit fill is another look");
});

test("captions face: the brand's text face, else the film's cast, else none and a note to cast one; the face ledger names a face the last reels cast too", () => {
  const base = { words: said("the engines light and we go up"), luma: flat(10), seconds: 4, F, recents: [], lock: {} };
  assert.equal(cap.defaultsOf({ fonts: ["Anybody-1125-900", "HankenGrotesk-500"] }).face, "HankenGrotesk-500", "the cast's text face");
  assert.equal(cap.defaultsOf({ fonts: ["Anybody-1125-900"] }).face, "Anybody-1125-900", "else its first");
  const none = cap.setCaptions(base);
  assert.equal(none.pages[0].style.face, undefined);
  assert.match(none.notes.join("\n"), /no face: this film's faces are not cast \(src\/look\.ts TYPE\)/);
  assert.equal(cap.setCaptions({ ...base, look: { fonts: ["Newsreader-400"] } }).notes.filter((n) => /no face/.test(n)).length, 0);
  const looks = [{ title: "One", fonts: ["Anybody-1000-700"] }, { title: "Two", fonts: ["Anybody-620-900", "Antonio-400"] }, { title: "Three", fonts: ["Newsreader-400"] }];
  assert.match(cap.faceNotes(["Anybody-1125-900", "Newsreader-600"], looks).join(""), /Anybody \(also in "One", "Two"\)/, "one face, any of its keys");
  assert.deepEqual(cap.faceNotes(["Newsreader-600", "Antonio-700"], looks), [], "a face in one of the last reels is no habit");
});

test("captions face: a cast instance key is drawn as itself on the captions' page, never the script fallback", () => {
  const set = cap.setCaptions({ words: said("the engines light and we go up"), luma: flat(10), seconds: 4, F, recents: [], lock: {}, look: { fonts: ["Rubik-600"] }, plan: { entry: "roulette", roulette: ["Caveat-650", "Anton"], emphasis: { words: ["light"], by: ["face"], face: "MonaSans-750-800" } } });
  assert.equal(set.pages[0].style.face, "Rubik-600");
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), "cap-faces-"));
  try {
    cap.stageProject(dir, { set, F, seconds: 4 });
    const page = fs.readFileSync(path.join(dir, "index.html"), "utf8");
    assert.match(page, /font-family: "Rubik-600"; src: url\(fonts\/Rubik-VF\.ttf\); font-weight: 600; \}/);
    assert.match(page, /font-family: "Caveat-650"; src: url\(fonts\/Caveat-VF\.ttf\); font-weight: 650; \}/, "a roulette face");
    assert.match(page, /font-family: "MonaSans-750-800"; src: url\(fonts\/MonaSans-VF\.ttf\); font-weight: 800; font-stretch: 75%; \}/, "a lift's face, at its width");
  } finally { fs.rmSync(dir, { recursive: true, force: true }); }
});

test("captions roulette: every face it wears is asked for before the fonts are awaited, so none first loads on the frame it is worn", () => {
  const set = cap.setCaptions({ words: said("the engines light and we go up"), luma: flat(10), seconds: 4, F, recents: [], lock: {}, look: { fonts: ["Rubik-600"] }, plan: { entry: "roulette", roulette: ["Caveat-650", "Anton"] } });
  const el = (tag) => ({ tag, children: [], dataset: {}, style: { setProperty() {} }, classList: { add() {}, toggle() {} }, getContext: () => ({}), appendChild(c) { this.children.push(c); return c; }, insertBefore(c) { this.children.push(c); return c; } });
  const caps = el("div"), under = el("div"), CAP = { ...set, k: 1, gap: 0.2, duration: 4, offset: 0, fallback: ["Tektur"], w: F.w, h: F.h };
  let awaited = null;
  const document = { createElement: el, createTextNode: () => ({}), getElementById: (id) => (id === "caps" ? caps : under), body: { offsetHeight: 1 }, fonts: { get ready() { awaited = caps.children.filter((c) => c.style.opacity === "0").map((c) => c.style.fontFamily); return new Promise(() => {}); } } };
  const window = { CAP };
  require("node:vm").runInNewContext(fs.readFileSync(path.join(__dirname, "../lib/util/captionKit.js"), "utf8"), { window, document, gsap: { parseEase: () => (x) => x } });
  window.cap.start();
  assert.deepEqual(awaited.map((f) => f.split(",")[0]), ['"Caveat-650"', '"Anton"'], "an unseen word in each face, laid out before the fonts are awaited");
});

test("captions ink: the film's grade is its white and its black, so the words sit in the graded picture", () => {
  const grade = { white: "#E4DFD2", black: "#0B0D12" };
  const onDark = cap.setCaptions({ words: said("graded white over a dark ground"), luma: flat(10), look: { grade }, seconds: 4, F, recents: [], lock: {} });
  assert.equal(onDark.pages[0].style.ink, "#E4DFD2");
  const onLight = cap.setCaptions({ words: said("graded black over a bright ground"), luma: flat(235), look: { grade }, seconds: 4, F, recents: [], lock: {} });
  assert.equal(onLight.pages[0].style.ink, "#0B0D12");
  // (a grade whose white is not light enough to be a white is not taken for one)
  const dim = cap.setCaptions({ words: said("a grey is no white here"), luma: flat(10), look: { grade: { white: "#666666" } }, seconds: 4, F, recents: [], lock: {} });
  assert.equal(dim.pages[0].style.ink, "#F5F3EE");
});

test("captions: a page whose words the film sets as type over most of its span is not captioned again; the close line is the card's own", () => {
  const row = (text, from, to) => ({ words: new Set(cap.plainWords(text)), from, to });
  const words = [...said("Two film engines, one story.").map((w, i) => ({ ...w, scene: 1 })), ...said("Then get yours today.").map((w) => ({ ...w, start: w.start + 4, end: w.end + 4, scene: 2 }))];
  const pages = (extra) => cap.setCaptions({ words, luma: flat(10), seconds: 8, F, recents: [], lock: {}, ...extra }).pages.map((p) => p.lines.flatMap((l) => l.words.map((w) => w.t)).join(" "));
  assert.equal(pages({}).length > 1, true);
  // "2 FILM ENGINES, ONE STORY" set by a scene (a number word is its digits), up the sentence's span
  const shown = pages({ type: [row("2 FILM ENGINES, ONE STORY", 0, 3)] });
  assert.ok(!shown.some((p) => /film engines|story/i.test(p)), `the sentence over its own type is dropped: ${shown.join(" | ")}`);
  assert.ok(shown.join(" ").includes("get yours"), "the sentence the type does not carry stays");
  // (type over part of a sentence leaves it whole: a fragment never stands alone, and the readout marks the repeat)
  const part = pages({ type: [row("2 FILM ENGINES", 0, 3)] });
  assert.ok(part.join(" ").includes("Two film engines, one story."), part.join(" | "));
  assert.ok(pages({ type: [row("2 FILM ENGINES", 0, 0.1)] }).some((p) => /film engines/i.test(p)), "type that leaves at once is no cover for the page");
  assert.ok(pages({ type: [row("$270 a licence", 4, 7)] }).some((p) => /get yours/i.test(p)), "other words stay");
  assert.equal(cap.shownType(words.slice(0, 2), [row("two", 0, 3)]), false, "a page of its function words only is never shown");
  // a clause is shown or captioned whole: type over its tail never leaves its head as a fragment (reel e709ed: "and which model runs" over "Model per step?")
  const ask = said("Is the cache on, and which model runs each step?");
  const asked = (type) => cap.setCaptions({ words: ask, luma: flat(10), seconds: 4, F, recents: [], lock: {}, type }).pages.map((p) => p.lines.flatMap((l) => l.words.map((w) => w.t)).join(" "));
  const tail = asked([row("Model per step?", 0, 4)]);
  assert.ok(tail.join(" ").includes("which model runs each step?"), `the clause stays whole: ${tail.join(" | ")}`);
  assert.ok(asked([row("Cache on?", 0, 4)]).join(" ").includes("Is the cache on, and which"), "a comma's clause is no sentence: kept whole");
  assert.ok(!asked([row("Cache on? Which model runs each step?", 0, 4)]).length, "a sentence its type carries is dropped");
  // (a colon opens what completes it, a semicolon closes a clause that reads alone: reel 7c52f8 "Apply today: the address is on screen.")
  const cut = (text, type) => cap.setCaptions({ words: said(text), luma: flat(10), seconds: 4, F, recents: [], lock: {}, type }).pages.map((p) => p.lines.flatMap((l) => l.words.map((w) => w.t)).join(" ")).join(" ");
  assert.ok(cut("Apply today: the address is on screen.", [row("Apply today", 0, 4)]).startsWith("Apply today:"), "the colon's clause stays");
  assert.equal(cut("It hasn't reached everyone; it goes to accounts.", [row("It hasn't reached everyone", 0, 4)]), "it goes to accounts.", "a semicolon's clause reads alone");
  // the close: no page starts at or after the close line's first word
  const closed = pages({ close: 2 });
  assert.ok(closed.length > 0 && !closed.some((p) => /get yours/i.test(p)), `a close line's pages are absent: ${closed.join(" | ")}`);
  // a sidecar's typeCells are the rows; none without one
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), "captions-shown-"));
  const side = path.join(dir, "film.mp4.json");
  fs.writeFileSync(side, JSON.stringify({ typeCells: [{ text: "$270", from: 1, to: 2, scene: "a" }, { text: "bad" }] }));
  assert.deepEqual(cap.shownRows(side).map((r) => [[...r.words], r.from, r.to]), [[["270"], 1, 2]]);
  assert.deepEqual(cap.shownRows(path.join(dir, "none.json")), []);
  // a HyperFrames page beat's texts.json (from its own zero) is read on the film's clock, clamped to its beat; other scenes' are not
  const ws = fs.mkdtempSync(path.join(os.tmpdir(), "captions-pages-"));
  fs.mkdirSync(path.join(ws, "out"));
  for (const b of ["b2", "b3"]) { fs.mkdirSync(path.join(ws, "public", "media", `hf-${b}`), { recursive: true }); fs.writeFileSync(path.join(ws, "public", "media", `hf-${b}`, "texts.json"), JSON.stringify([{ text: "$13.95", from: 1, to: 9 }])); }
  const film = path.join(ws, "out", "hero.muted.mp4.json");
  fs.writeFileSync(film, JSON.stringify({ typeCells: [], timeline: [{ id: "b1", start: 0, end: 4, scene: "example-hyperframes.ts" }, { id: "b2", start: 4, end: 8, scene: "example-hyperframes.ts" }, { id: "b3", start: 8, end: 12, scene: "example-charts.ts" }] }));
  assert.deepEqual(cap.shownRows(film).map((r) => [[...r.words], r.from, r.to]), [[["13", "95"], 5, 8]]);
  assert.equal(cap.closeOf({ form: "product", scenes: [1, 2, 3] }), 3, "a form that ends on a card");
  assert.equal(cap.closeOf({ form: "explainer", scenes: [1, 2, 3] }), 0);
});

test("captions: the type a film shows is matched word by word while each is spoken, across spaceless phrases and spoken compound numbers", () => {
  const row = (text, from, to) => ({ words: new Set(cap.plainWords(text)), from, to });
  const w = (t, start, end) => ({ w: t, start, end });
  const page = [w("alpha", 0, 1), w("beta", 1, 2)];
  assert.equal(cap.shownType(page, [row("alpha beta", 0, 2)]), true);
  assert.equal(cap.shownType(page, [row("beta", 0, 1), row("alpha", 1.6, 2.6)]), false, "each word on screen only while the other is said, or past the hold, covers nothing");
  // a page lands its word on the voice a beat behind: type up just after the word is said shows it (reel 7c52f8: "credit link" set twice)
  assert.equal(cap.shownType(page, [row("alpha beta", 1.3, 3)]), true);
  assert.equal(cap.shownType([w("two", 0, 0.4), w("thousand", 0.4, 1), w("users", 1, 1.5)], [row("2,000 users", 0, 2)]), true, "two thousand is 2,000");
  assert.equal(cap.shownType([w("今日", 0, 1), w("いい", 1, 2), w("天気", 2, 3)], [row("今日いい天気", 0, 3)]), true, "a Japanese phrase is its words");
});

test("captions pager: a possessive never ends a page or a line, and the engine's own break check holds the same function words", () => {
  const w = (t, i) => ({ w: t, start: i * 0.2, end: i * 0.2 + 0.18 });
  const pages = cap.pagesOf(["Content", "Factory's", "film", "makes", "reels", "for", "users'", "teams"].map(w), { words: 2, chars: 99 });
  assert.ok(pages.every((p) => !/'s?$|s'$/.test(p.words[p.words.length - 1].w) || p === pages[pages.length - 1]), pages.map((p) => p.words.map((x) => x.w).join(" ")).join(" | "));
  assert.ok(pages.every((p) => !/^(for|users')$/.test(p.words[p.words.length - 1].w)));
  const ts = fs.readFileSync(path.join(__dirname, "..", "engine/src/engine/legible.ts"), "utf8");
  assert.equal(/export const FUNCTION_WORD = \/(.*)\/i;/.exec(ts)[1], cap.FUNCTION_WORD.source, "legible.ts and captions.js hold one list");
});

const hasFfmpeg = spawnSync("ffmpeg", ["-version"]).status === 0;
test("captions burn: transparent layers for the mix, word by word, with a move the plan's own js adds; the film never goes through the page", { skip: !hasFfmpeg && "needs ffmpeg", timeout: 300000 }, () => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), "captions-burn-"));
  const film = path.join(dir, "film.mp4");
  spawnSync("ffmpeg", ["-v", "error", "-f", "lavfi", "-i", "color=c=0x202830:s=1080x1920:r=30:d=2", "-pix_fmt", "yuv420p", film]);
  const plan = { face: "SchibstedGrotesk", weight: 800, size: 90, place: "middle", entry: "drop", js: "cap.entry.drop = (w, t) => { w.el.style.opacity = t >= w.s ? 1 : 0; w.inner.style.transform = t >= w.s ? 'none' : 'translateY(-40%)'; };" };
  const r = cap.burn({ film, dir: path.join(dir, "layers"), words: [{ w: "Привет", start: 0.1, end: 0.5 }, { w: "world", start: 0.6, end: 1.2 }], plan, F, hold: 0.5 });
  assert.deepEqual([r.pages, r.layers, r.persons, r.fps], [1, ["front"], [], 120]);
  // (the layer is transparent ProRes at 120 frames a second, 2.5 s of them: the film's 2 s and the 0.5 s hold the voice asks for)
  const layer = path.join(r.dir, "front.mov");
  const probe = spawnSync("ffprobe", ["-v", "error", "-count_frames", "-select_streams", "v:0", "-show_entries", "stream=nb_read_frames,pix_fmt", "-of", "csv=p=0", layer], { encoding: "utf8" }).stdout.trim();
  assert.match(probe, /^yuva444p\w*,300$/);
  const alpha = (t) => spawnSync("ffmpeg", ["-v", "error", "-ss", String(t), "-i", layer, "-frames:v", "1", "-vf", "alphaextract,crop=1080:400:0:760,format=gray", "-f", "rawvideo", "-"], { maxBuffer: 1 << 26 }).stdout;
  const lit = (buf) => buf.filter((v) => v > 160).length;
  assert.equal(lit(alpha(0.05)), 0, "nothing before the first word");
  assert.ok(lit(alpha(1.3)) > 2000, "the page, both words in, in the middle of the frame");
  fs.rmSync(dir, { recursive: true, force: true });
});

test("captions chunks: a chunk past its time box is killed and run once more; one that hangs twice fails the layer, saying so", { timeout: 60000 }, () => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), "captions-chunks-"));
  const marker = path.join(dir, "tried");
  // (hangs on its first run only, as a starved HyperFrames chunk did)
  const once = ["-e", "const fs = require('fs'); if (fs.existsSync(process.argv[1])) process.exit(0); fs.writeFileSync(process.argv[1], '1'); setInterval(() => {}, 1000);", marker];
  const quick = ["-e", "process.exit(0)"];
  const ok = cap.runChunks([{ args: once, out: path.join(dir, "a.mov") }, { args: quick, out: path.join(dir, "b.mov") }], 2000, process.env);
  assert.equal(ok.status, 0, String(ok.stderr));
  assert.deepEqual(ok.secs.map((s) => s.length), [2, 1], "the hung chunk ran twice, the quick one once");
  const hang = cap.runChunks([{ args: ["-e", "setInterval(() => {}, 1000)"], out: path.join(dir, "c.mov") }], 1500, process.env);
  assert.equal(hang.status, 1);
  assert.match(String(hang.stderr), /chunk 0 still running after 2 s, twice/);
  fs.rmSync(dir, { recursive: true, force: true });
});

test("captions chunks: a chunk that fails is run once more; one that fails twice fails the layer, saying so", { timeout: 60000 }, () => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), "captions-chunks-"));
  const marker = path.join(dir, "tried");
  // (a HyperFrames page load that timed out the first time)
  const flaky = ["-e", "const fs = require('fs'); if (fs.existsSync(process.argv[1])) process.exit(0); fs.writeFileSync(process.argv[1], '1'); process.exit(1);", marker];
  const ok = cap.runChunks([{ args: flaky, out: path.join(dir, "a.mov") }], 5000, process.env);
  assert.equal(ok.status, 0, String(ok.stderr));
  assert.deepEqual(ok.secs.map((s) => s.length), [2], "the failed chunk ran twice");
  const bad = cap.runChunks([{ args: ["-e", "process.stderr.write('Navigation timeout'); process.exit(1)"], out: path.join(dir, "b.mov") }], 5000, process.env);
  assert.equal(bad.status, 1);
  assert.match(String(bad.stderr), /chunk 0 failed twice: Navigation timeout/);
  fs.rmSync(dir, { recursive: true, force: true });
});

test("captions chunks: the hang box is twice a chunk's time, held to half of what the mix has left (a minute at least)", () => {
  const thirty = [{ seconds: 30 }, { seconds: 30 }];
  assert.equal(cap.watchdogMs(thirty), 30 * 60000, "a 4-thread machine's 30 s chunks: 30 min with no deadline");
  assert.equal(cap.watchdogMs(thirty, 1000 + 20 * 60000, 1000), 10 * 60000, "20 min left: the chunk and its rerun fit in it");
  assert.equal(cap.watchdogMs(thirty, 1000 + 30000, 1000), 60000, "nearly out of time: a minute");
  assert.equal(cap.watchdogMs([{ seconds: 2 }], 1000 + 60 * 60000, 1000), 6 * 60000, "never above the chunk's own box");
});

test("captions burn: the layers are kept with their key, and a mix whose pages come out the same uses them without rendering", { skip: !hasFfmpeg && "needs ffmpeg", timeout: 300000 }, () => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), "captions-cache-"));
  const film = path.join(dir, "film.mp4");
  spawnSync("ffmpeg", ["-v", "error", "-f", "lavfi", "-i", "color=c=0x202830:s=1080x1920:r=30:d=2", "-pix_fmt", "yuv420p", film]);
  const cache = path.join(dir, "cache");
  const burn = (words) => cap.burn({ film, dir: path.join(dir, "layers"), words, plan: { face: "SchibstedGrotesk", place: "middle" }, F, cache });
  const words = [{ w: "kept", start: 0.1, end: 0.5 }, { w: "layers", start: 0.6, end: 1.2 }];
  const first = burn(words);
  assert.equal(first.dir, cache);
  const made = fs.statSync(path.join(cache, "front.mov")).mtimeMs, key = fs.readFileSync(path.join(cache, "key.txt"), "utf8");
  burn(words);
  assert.equal(fs.statSync(path.join(cache, "front.mov")).mtimeMs, made, "the same pages: the layer as it was");
  burn([{ w: "new", start: 0.1, end: 0.5 }, { w: "words", start: 0.6, end: 1.2 }]);
  assert.notEqual(fs.readFileSync(path.join(cache, "key.txt"), "utf8"), key, "a new key for the new pages");
  assert.ok(fs.statSync(path.join(cache, "front.mov")).mtimeMs > made, "other words: rendered again");
  fs.rmSync(dir, { recursive: true, force: true });
});

test("captions defaults: THE TARGET's measured captions (words a page, place; meta.json captions) lead the plain defaults, and a field the plan checks as invalid is left out", () => {
  const plain = cap.defaultsOf();
  assert.deepEqual([plain.words, plain.place], [4, "auto"]);
  const measured = cap.planOf({ words: 2, place: "band", lines: 9 }).plan;
  assert.deepEqual(measured, { words: 2, place: "band" }, "lines 9 is no caption field value: dropped, never trusted");
  const d = cap.defaultsOf({ target: measured });
  assert.deepEqual([d.words, d.place, d.lines], [2, "band", 2], "the target sets what it measured, the rest stay plain");
  // the plan and the brand's lock still win over the target's defaults
  const set = cap.setCaptions({ words: said("the engines light and we go up"), plan: { words: 3 }, luma: flat(10), seconds: 4, F, recents: [], lock: {} });
  assert.ok(set.pages.every((p) => p.lines.reduce((n, l) => n + l.words.length, 0) <= 4));
});

test("captions in a script written without spaces (Thai, Japanese): a transcript's long run is cut into words, set with no space between them", () => {
  const thai = cap.splitSpaceless([{ w: "สวัสดีครับวันนี้อากาศดีมาก", start: 1, end: 3 }, { w: "OK", start: 3.1, end: 3.4 }], "th");
  assert.ok(thai.length >= 4, `cut into its words: ${thai.map((w) => w.w).join("|")}`);
  assert.equal(thai.slice(0, -1).map((w) => w.w).join(""), "สวัสดีครับวันนี้อากาศดีมาก", "nothing lost or added");
  assert.deepEqual([thai[0].start, thai[thai.length - 2].end], [1, 3], "the run's time shared out, end to end");
  assert.ok(thai.slice(0, -2).every((w, i) => w.end === thai[i + 1].start && w.end > w.start), "each piece its share, in order");
  const ja = cap.splitSpaceless([{ w: "今日は良い天気ですね。", start: 0, end: 2 }], "ja");
  assert.ok(ja.length >= 3 && ja[ja.length - 1].w.endsWith("。"), `the stop stays with its word: ${ja.map((w) => w.w).join("|")}`);
  assert.deepEqual(cap.splitSpaceless([{ w: "hello", start: 0, end: 1 }, { w: "ครับ", start: 1, end: 2 }], "th").map((w) => w.w), ["hello", "ครับ"], "a short or a spaced word as it is");
  assert.equal(cap.joinWords(["今日は", "良い", "天気", "OK", "fine"]), "今日は良い天気 OK fine");
  // set on pages: no space between two Thai words, a space beside a Latin one
  const set = cap.setCaptions({ words: [{ w: "สวัสดีครับวันนี้อากาศดีมาก", start: 0.2, end: 2.2 }], plan: { words: 3, lines: 1 }, luma: flat(10), seconds: 4, F, recents: [], lock: {} });
  const ws = set.pages.flatMap((p) => p.lines.flatMap((l) => l.words));
  assert.ok(set.pages.length >= 2, "the run breaks over pages");
  assert.ok(ws.every((x) => x.sp === false), "no space after any word of the run");
});

// (reel 53ca9a, beat new-releases: "Nearly 45% of the Instagram Reels it recommends are under a day old, up over 11", film seconds)
const REELS = [["Nearly", 13.268, 13.641], ["45%", 13.7, 14.799], ["of", 14.838, 14.897], ["the", 14.936, 15.015], ["Instagram", 15.074, 15.545], ["Reels", 15.623, 15.819], ["it", 15.859, 15.918], ["recommends", 15.976, 16.546], ["are", 16.605, 16.742], ["under", 16.801, 17.056], ["a", 17.115, 17.174], ["day", 17.291, 17.527], ["old,", 17.605, 17.841], ["up", 17.949, 18.067], ["over", 18.145, 18.322], ["11", 18.381, 18.813]].map(([w, start, end]) => ({ w, start, end }));

test("caption pages never split a name nor end on a little word: \"Instagram Reels\" stays one, \"are\" opens the next page", () => {
  const pages = cap.pagesOf(REELS, { words: 6, chars: 48 }).map((p) => p.words.map((w) => w.w).join(" "));
  assert.ok(!pages.some((p) => /\b(the|are|Instagram)$/.test(p)), pages.join(" | "));
  assert.ok(pages.some((p) => /Instagram Reels/.test(p)), pages.join(" | "));
});

test("CAPTION-BREAK reports the kit's old grouping: a phrase split between two words said as one, and a page ending on a little word cleared by a cut", () => {
  const at = (ws, end, cut = false) => ({ words: ws.map((x) => ({ w: x.w, a: x.start, b: x.end })), end, cut });
  const old = [at(REELS.slice(0, 6), 15.859), at(REELS.slice(6, 9), 16.801, true), at(REELS.slice(9, 13), 17.9)];
  const lines = cap.capNotes(old);
  assert.equal(lines.length, 2, lines.join("\n"));
  assert.match(lines[0], /^CAPTION-BREAK 15\.82 s: the caption breaks "the Instagram Reels" \| "it recommends are": "Reels" and "it" are said 40 ms apart, one phrase/);
  assert.match(lines[1], /^CAPTION-BREAK 16\.74 s: the caption breaks "it recommends are" \| "under a day" at a cut: it ends on "are", a word that leans on the next \(a report/);
  assert.deepEqual(cap.capNotes([at(REELS.slice(0, 2), 14.838), at(REELS.slice(2, 8), 16.6), at(REELS.slice(8, 13), 17.9)]).filter((l) => /"45%"|day old,/.test(l)), [], "a page that ends a clause, or before a pause, is no break");
});
