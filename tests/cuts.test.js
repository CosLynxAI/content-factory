// THE CUT PRINT (lib/cuts.js): every join of a render measured as a cut, beside THE TARGET's budgets; the
// self-check's notes; THE CUT SHEET's frames.
require("./_env");
const test = require("node:test");
const assert = require("node:assert/strict");
const fs = require("node:fs");
const path = require("node:path");
const fx = require("./_fixtures");
const cuts = require("../lib/cuts");

const media = () => fx.hasFfmpeg && fx.hasFfprobe;
// two whole pictures on a 108x192 frame: P1 a dark ground with a textured block at the left, P2 a light ground with one at the right
const P1 = "if(between(X,8,48)*between(Y,40,130),150+90*mod(floor(X/3)+floor(Y/3),2),30)";
const P2 = "if(between(X,58,100)*between(Y,60,150),20+40*mod(floor(X/4)+floor(Y/2),2),170)";
const make = (name, lum, seconds = 2.5) => fx.makeVideo(path.join(fx.tmp(name), "film.mp4"), { src: `color=c=black:s=108x192:r=30:d=${seconds},format=gray,geq=lum='${lum}'`, fps: 30 });
const measure = (file, extra = {}) => cuts.cutPrint(file, { print: undefined, sidecar: null, pin: null, onsets: null, ...extra });

test("cut print: a hard cut is one step; a crossfade of different pictures fits (1-a)A + aB and is named; the notes say what to do", { skip: !media(), timeout: 180000 }, () => {
  const hard = measure(make("cuts-hard", `if(lt(T,1),${P1},${P2})`));
  assert.equal(hard.joins.length, 1, JSON.stringify(hard.joins));
  assert.deepEqual([hard.joins[0].kind, hard.joins[0].family, hard.joins[0].frames, hard.joins[0].via], ["hard", "hard", 1, "pixels"]);
  assert.ok(Math.abs(hard.joins[0].t - 1) <= 0.1, String(hard.joins[0].t));
  // (the ground's polarity either side, a fact for THE CUT SHEET: P1's dark ground to P2's lighter one)
  const [ga, gb] = hard.joins[0].ground;
  assert.ok(ga < 85 && gb > ga + 60, JSON.stringify(hard.joins[0].ground));
  assert.deepEqual(cuts.notesOf(hard), [], "a hard cut that carries nothing is no failure");

  const fade = measure(make("cuts-fade", `(1-clip((T-1)/0.27,0,1))*(${P1})+clip((T-1)/0.27,0,1)*(${P2})`));
  const j = fade.joins[0];
  assert.deepEqual([j.kind, j.subjects, j.family], ["crossfade", "different", "dissolve"], JSON.stringify(j));
  assert.ok(j.fade.fit < 4 && !j.fade.rests);
  const notes = cuts.notesOf(fade);
  assert.equal(notes.length, 1);
  assert.match(notes[0].change, /^1\.\d\d s: \[JOIN 1 of THE CUT SHEET, node run\.js cuts; measured: crossfade, \d+ frames; carries nothing.*\] a crossfade between two different pictures \(\d+ frames\)/);
  assert.equal(notes[0].kind, "cuts");

  const slow = measure(make("cuts-rest", `(1-clip((T-1)/0.8,0,1))*(${P1})+clip((T-1)/0.8,0,1)*(${P2})`, 3));
  assert.equal(slow.joins[0].fade.rests, true, "a crossfade of half a second or more rests on both sides");
  assert.ok(cuts.notesOf(slow).some((n) => /only their opacity changes: it is a dissolve to nowhere/.test(n.change)));
});

test("cut print: a flash, a wipe and a blur are told from a crossfade and a hard cut", { skip: !media(), timeout: 180000 }, () => {
  const flash = measure(make("cuts-flash", `if(lt(T,1),${P1},if(lt(T,1.1),255,${P2}))`));
  assert.equal(flash.joins[0].kind, "flash", JSON.stringify(flash.joins));
  assert.equal(flash.joins[0].family, "light");
  const wipe = measure(make("cuts-wipe", `if(lt(X,108*clip((T-1)/0.4,0,1)),${P2},${P1})`));
  assert.equal(wipe.joins[0].kind, "wipe", JSON.stringify(wipe.joins));
  assert.equal(wipe.joins[0].family, "mask");
});

test("cut print: a label held across every cut is a fixed overlay and no carry; a big part that holds is one", { skip: !media(), timeout: 180000 }, () => {
  // five cuts, the ground flipping each second; a textured label (50 x 20) held on its spot
  const label = (extra) => `if(between(X,10,60)*between(Y,10,30),128+100*mod(floor(X/3)+floor(Y/3),2),${extra})`;
  const chrome = measure(make("cuts-chrome", label("40+160*mod(floor(T),2)"), 6));
  assert.ok(chrome.joins.length >= 4, JSON.stringify(chrome.joins.map((x) => x.t)));
  assert.ok(chrome.joins.every((x) => x.carry.kind === "fixed"), JSON.stringify(chrome.joins.map((x) => x.carry)));
  const notes = cuts.notesOf(chrome);
  assert.ok(notes.length >= 4 && notes.every((n) => /bar, label or border that sits on the same spot at every cut: that is no carry/.test(n.change)));
  // the same flips with a block of 70 x 110 px held (the subject stays): a carry
  const world = (extra) => `if(between(X,20,90)*between(Y,50,160),128+100*mod(floor(X/3)+floor(Y/3),2),${extra})`;
  const held = measure(make("cuts-world", world("40+160*mod(floor(T),2)"), 6));
  assert.ok(held.joins.length >= 4 && held.joins.every((x) => x.carry.kind === "held"), JSON.stringify(held.joins.map((x) => x.carry)));
  assert.deepEqual(cuts.notesOf(held), []);
});

// a carried part: a 40 px square of an unsymmetric, smooth texture in its own coordinates, at (cx, cy), scaled by k and turned by deg
const tex = (u, v) => `128+60*sin(0.23*(${u})+2.2*sin(0.11*(${v})))+50*sin(0.19*(${v})+1.7*sin(0.14*(${u})+0.5))`;
const part = (cx, cy, k, deg, ground) => {
  const c = Math.cos((deg * Math.PI) / 180), s = Math.sin((deg * Math.PI) / 180);
  const u = `((X-${cx})*${c}+(Y-${cy})*${s})/${k}`, v = `(-(X-${cx})*${s}+(Y-${cy})*${c})/${k}`;
  return `if(between(${u},-20,20)*between(${v},-20,20),${tex(u, v)},${ground})`;
};

test("cut print: a carry that moved, scaled or turned across a cut is a carry (the ground changes whole); another picture is none", { skip: !media(), timeout: 240000 }, () => {
  const carry = (name, b) => measure(make(name, `if(lt(T,1),${part(36, 62, 1, 0, 30)},${b})`)).joins[0].carry.kind;
  const kinds = {
    moved: carry("cuts-moved", part(66, 120, 1, 0, 170)),
    scaled: carry("cuts-scaled", part(66, 120, 1.5, 0, 170)),
    turned: carry("cuts-turned", part(66, 120, 1, 40, 170)),
    both: carry("cuts-both", part(66, 120, 1.5, 30, 170)),
    other: carry("cuts-other", "if(between(X,40,100)*between(Y,90,160),128+60*sin(0.31*X+1.7*sin(0.17*Y))+50*sin(0.22*Y+1.3*sin(0.31*X+0.4)),170)"),
    bars: carry("cuts-bars", "if(between(X,50,100)*between(Y,100,160),20+45*mod(floor(X/5)+floor(Y/3),2)+30*sin(X*0.8),170)"),
  };
  assert.deepEqual(kinds, { moved: "moved", scaled: "moved", turned: "moved", both: "moved", other: "none", bars: "none" });
});

test("cut sound: a join's sound is read from the onsets handed in, and unread without them", { skip: !media(), timeout: 120000 }, () => {
  const film = make("cuts-sound", `if(lt(T,1),${P1},${P2})`);
  assert.deepEqual([measure(film, { onsets: [{ t: 1, db: -10 }] }).joins[0].sound, measure(film, { onsets: [{ t: 2, db: -10 }] }).joins[0].sound, measure(film).joins[0].sound], [true, false, null]);
});

test("cut print: the joins of a log, a timeline, a joined film's beats and a print are merged within 0.2 s, the log's name and span winning", () => {
  const joins = cuts.joinsOf({
    sidecar: { motionEvents: [{ k: "seam", kind: "whip", t: 5.05, t0: 4.9, t1: 5.2 }, { k: "handoff", t: 9 }], timeline: [{ id: "a", start: 0 }, { id: "b", start: 5.0 }, { id: "c", start: 8, layer: 1 }, { id: "d", start: 12 }], beats: [{ id: "b1", start: 0 }, { id: "b2", start: 16 }] },
    print: { transitions: [{ t: 5.1, kind: "blend", from: 4.8 }, { t: 12.1, kind: "cut" }, { t: 20, kind: "move", from: 19.5 }] },
  });
  assert.deepEqual(joins.map((j) => [Math.round(j.t * 100) / 100, j.logged || j.print || "timeline"]), [[5.05, "whip"], [12, "cut"], [16, "timeline"], [20, "move"]]);
  assert.deepEqual([joins[0].t0, joins[0].t1], [4.8, 5.2]);
});

test("tempo: a line a beat (shots, median, joins at rest and carrying nothing), the joins in a pause, one pace; nothing with no timeline", () => {
  const j = (t, motion, carry) => ({ t, motion, carry: carry ? { kind: carry } : { kind: "none" } });
  const cp = { joins: [j(2, "rest"), j(4, "continued", "held"), j(8, "rest", "fixed"), j(10, "rest")] };
  const tl = { beats: [{ id: "a", start: 0, end: 6 }, { id: "b", start: 6, end: 12 }], words: [{ start: 1.8, end: 2.2 }, { start: 4.1, end: 4.5 }] };
  assert.deepEqual(cuts.tempoLines(cp, tl), [
    "TEMPO a 0.00-6.00 s: 3 shots, median 2.00 s, joins at rest 1/2, carrying nothing 1/2",
    "TEMPO b 6.00-12.00 s: 3 shots, median 2.00 s, joins at rest 2/2, carrying nothing 2/2",
    "in a pause: 3 of 4 joins fall between two words, 1 inside a word",
    "one pace: every beat's median shot is within 20% of the film's 2.00 s",
  ]);
  assert.equal(cuts.tempoLines({ joins: [j(1, "rest"), j(2, "rest")] }, { beats: [{ id: "a", start: 0, end: 3 }, { id: "b", start: 3, end: 12 }] }).some((l) => l.startsWith("one pace")), false, "a slow beat beside a quick one");
  const paced = cuts.tempoLines({ per30: 10, joins: [{ ...j(2, "rest"), family: "hard" }, { ...j(4, "rest"), family: "light" }] }, tl);
  assert.ok(paced.includes(`pace: 10 picture changes a 30 s (1 hard cuts, 1 flashes, moves or transforms); ${require("../lib/board").PACE}`));
  assert.deepEqual(cuts.tempoLines(cp, null), []);
});

test("place: a join on a beat's first frame is the two builders' seam, held to the board's carry; else the beat it is in; the voice there, stressed words in capitals", () => {
  const tl = { beats: [{ id: "a", start: 0, end: 6 }, { id: "b", start: 6, end: 12 }], words: [{ w: "the", start: 5.5, end: 5.8 }, { w: "bill", start: 6.1, end: 6.5, key: true }, { w: "came", start: 8.9, end: 9.3 }] };
  const board = [{ beat: "a", carry: "cut" }, { beat: "a", carry: "the receipt's motion" }, { beat: "b", carry: "" }];
  const seam = cuts.placeLines({ t: 6, carry: { kind: "none" }, motion: "rest" }, tl, board);
  assert.equal(seam[0], `  seam a | b: the board carries "the receipt's motion"; the pixels show nothing carried and no motion across: look at its row`);
  assert.match(seam.join("\n"), /voice: in a 0\.30 s gap, "the" \| "BILL"/);
  assert.equal(seam.some((l) => l.startsWith("  card:")), false);
  assert.equal(cuts.placeLines({ t: 6, carry: { kind: "none" }, motion: "continued" }, tl, board)[0], `  seam a | b: the board carries "the receipt's motion"`);
  assert.equal(cuts.placeLines({ t: 6, carry: { kind: "none" } }, tl, null)[0], "  seam a | b: the board says cut");
  assert.equal(cuts.placeLines({ t: 6, carry: { kind: "none" } }, tl, [{ beat: "a", carry: "the red ground" }])[0], `  seam a | b: the board carries "the red ground"; the pixels cannot read a colour carry: look at its row`);
  const inside = cuts.placeLines({ t: 9.1 }, tl, board);
  assert.equal(inside[0], "  inside b");
  assert.match(inside.join("\n"), /voice: inside "came"/);
});

test("target cuts: the cut grammar of a film, and its ratios to THE TARGET's as one measured line, never a gate", () => {
  const row = (family, frames = 1, extra = {}) => ({ t: 1, frames, family, kind: family === "hard" ? "hard" : family, carry: { kind: "none" }, sound: true, ...extra });
  const target = cuts.studyOf({ per30: 12, joins: [row("hard"), row("hard"), row("camera", 6), row("light", 3), row("camera", 8, { carry: { kind: "held" } }), row("mask", 4)] });
  assert.equal(target.per30, 12);
  assert.deepEqual(target.families, { hard: 0.33, camera: 0.33, light: 0.17, mask: 0.17 });
  assert.deepEqual([target.hardShare, target.framesMedian.camera, target.soundOnCut], [0.33, 8, 1]);
  assert.equal(cuts.studyOf({ joins: [] }), null);
  // a film cut unlike its target is measured, never failed: no note reaches the ledger, one line reaches the reader
  const unlike = { per30: 3, joins: [row("transform", 6), row("transform", 6)] };
  assert.deepEqual(cuts.notesOf(unlike), []);
  const line = cuts.ratioLine(unlike, target);
  assert.match(line, /never a gate/);
  assert.match(line, /3 joins per 30 s where it has 12 \(0\.25x\)/);
  assert.match(line, /1 kinds of join where it uses 4/);
  assert.match(line, /transform 100% \(its 0%\)/);
  // with no target there is nothing to measure against
  assert.equal(cuts.ratioLine(unlike, null), "");
  assert.equal(cuts.ratioLine(unlike, { per30: 0 }), "");
  // a target we only know by its motion print is coarse: blends and moves
  const coarse = { per30: 10, families: { hard: 0.5, blend: 0.3, camera: 0.2 } };
  assert.match(cuts.ratioLine({ per30: 10, joins: [row("hard"), row("mask"), row("light"), row("camera"), row("hard")] }, coarse), /blend 40% \(its 30%\)/);
});

test("cut sheet: every frame from 2 before a join to 2 after, at most 12, every 2nd on a long one; a family by the kind's words", () => {
  assert.deepEqual(cuts.frameTimes({ t0: 1, t1: 1.033 }), [0.933, 0.967, 1, 1.033, 1.067, 1.1]);
  const long = cuts.frameTimes({ t0: 1, t1: 2 });
  assert.equal(long.length, 12);
  assert.deepEqual([long[0], long[long.length - 1]], [0.933, 2.067]);
  assert.deepEqual(["hard", "whip", "iris", "flash", "dissolve", "relook", "implode"].map(cuts.familyOf), ["hard", "camera", "mask", "light", "dissolve", "dissolve", "transform"]);
});

test("cut sheet: a workspace's render is cut into rows of its frames, with the measured verdicts, the budget and the sheet's files", { skip: !media(), timeout: 240000 }, () => {
  const ws = fx.tmp("cuts-sheet");
  fs.mkdirSync(path.join(ws, "out"), { recursive: true });
  fs.copyFileSync(make("cuts-sheet-src", `(1-clip((T-1)/0.27,0,1))*(${P1})+clip((T-1)/0.27,0,1)*(${P2})`), path.join(ws, "out/film-silent.mp4"));
  const r = cuts.sheet(ws);
  assert.match(r.text, /^THE CUT SHEET of out\/film-silent\.mp4: 1 joins/);
  assert.match(r.text, /JOIN 1 at 1\.\d\d s \(out\/cuts\/sheet-1\.jpg row 1; frames [\d. ]+\)/);
  assert.match(r.text, /measured: crossfade, \d+ frames; carries nothing; motion rest; sound unread/);
  assert.ok(r.files.length === 1 && fs.statSync(r.files[0]).size > 1000, "the sheet is written");
  // the print is kept beside the film while it stays as it was
  assert.equal(JSON.parse(fs.readFileSync(path.join(ws, "out/cuts.json"), "utf8")).cp.joins.length, 1);
  assert.deepEqual(cuts.sheet(ws).cp, JSON.parse(fs.readFileSync(path.join(ws, "out/cuts.json"), "utf8")).cp);
  // no film: said, with the verb that makes it
  assert.match(cuts.sheet(fx.tmp("cuts-sheet-none")).problem, /no render to read at out\/film-silent\.mp4: node run\.js film join makes it/);
});

// THE CARDS: library/craft/cuts.json, and beside it the six frames of each card the engine draws.
const ROOT = path.join(__dirname, "..");
const CARDS = JSON.parse(fs.readFileSync(path.join(ROOT, "library/craft/cuts.json"), "utf8"));
const jpgs = (dir) => fs.readdirSync(dir).filter((f) => f.endsWith(".jpg")).map((f) => f.slice(0, -4)).sort();

test("cards: each is one way of joining two pictures, in the same fields, in one of the six families, citing films the library has", () => {
  const films = new Set(fs.readdirSync(path.join(ROOT, "library/videos")));
  const ids = CARDS.map((c) => c.id);
  assert.deepEqual(ids.filter((id, i) => ids.indexOf(id) !== i), [], "unique ids");
  assert.ok(CARDS.length >= 35, `${CARDS.length} cards`);
  for (const c of CARDS) {
    assert.match(c.id, /^[a-z0-9]+(-[a-z0-9]+)*$/, c.id);
    assert.ok(["hard", "dissolve", "light", "camera", "mask", "transform"].includes(c.family), `${c.id}: family ${c.family}`);
    for (const k of ["name", "is", "needs", "swap", "energy", "curve", "kit", "fails"]) assert.ok(typeof c[k] === "string" && c[k].trim(), `${c.id}: ${k}`);
    assert.equal(typeof c.strip, "boolean", c.id);
    assert.ok(Array.isArray(c.refs), c.id);
    for (const r of c.refs) {
      assert.ok(films.has(r.slug), `${c.id}: ${r.slug} is in library/videos`);
      assert.ok(String(r.at).trim(), `${c.id}: ${r.slug} says the seconds`);
    }
    // (a card says how it fails, never how many a reel may hold: the counts are THE TARGET's)
    assert.doesNotMatch([c.is, c.needs, c.swap, c.frames, c.fails].join(" "), /\b(at most|once a|twice a|a reel)\b/i, c.id);
  }
});

test("cards: each card the engine draws has its six frames upright and wide, the manifest makes exactly those, and a card with no strip says so", () => {
  const drawn = CARDS.filter((c) => c.strip).map((c) => c.id).sort();
  assert.ok(drawn.length >= 25, `${drawn.length} strips`);
  assert.deepEqual(jpgs(path.join(ROOT, "library/craft/cuts")), drawn);
  assert.deepEqual(jpgs(path.join(ROOT, "library/craft/cuts/wide")), drawn);
  const P = require("../lib/bench/plates");
  const made = P.loadPlates().flatMap((p) => P.strips(p).filter((s) => s.kind === "card").map((s) => s.id)).sort();
  assert.deepEqual(made, drawn, "bench/plates/plates.json makes each card's strip and no other");
  assert.ok(!fs.readdirSync(path.join(ROOT, "engine/plates")).some((f) => f.startsWith("transition-")), "the transition kits are cards now, not plates");
});

test("cards: cardOf finds one in any case; its family is the budget's, a logged seam's is by its name; cardText says what the director needs", () => {
  assert.equal(cuts.cardOf("Iris").id, "iris");
  assert.equal(cuts.cardOf("hard"), null, "a hard cut is no card");
  assert.equal(cuts.cardOf("custom: a torn page"), null);
  assert.equal(cuts.familyOf("whip"), "camera");
  assert.equal(cuts.familyOf("negative-flash"), "light");
  assert.equal(cuts.familyOf("hard"), "hard");
  assert.equal(cuts.familyOf("hard-cut-carry"), "hard", "the card's own family beats the name's");
  assert.equal(path.basename(cuts.cardStrip("iris", "9:16")), "iris.jpg");
  assert.equal(path.basename(path.dirname(cuts.cardStrip("iris", "16:9"))), "wide");
  assert.equal(cuts.cardStrip("custom: x"), null);
  const text = cuts.cardText(cuts.cardOf("whip"));
  for (const part of ["whip (camera):", "needs:", "swap:", "sound:", "fails:", "engine: travelCut", "HyperFrames:", "watch (node run.js watch"]) assert.ok(text.includes(part), part);
});

test("the cut board: the strips stacked four rows a board upright and six wide, each row under its card's id", { skip: !fx.hasFfmpeg, timeout: 120000 }, () => {
  const drawn = CARDS.filter((c) => c.strip).length;
  for (const [frame, per] of [["9:16", 4], ["16:9", 6]]) {
    const got = cuts.cutBoards(fx.tmp(`cut-board-${per}`), frame);
    assert.equal(got.length, Math.ceil(drawn / per), frame);
    assert.equal(got.flatMap((b) => b.cards).length, drawn);
    assert.ok(got.every((b) => fs.statSync(b.file).size > 5000 && b.cards.length <= per), frame);
  }
});

test("the cuts verb: board lays the boards out and lists every card; card prints one card with its strip; an unknown card is refused", { skip: !fx.hasFfmpeg, timeout: 120000 }, async () => {
  const { VERBS } = require("../lib/tools/verbs");
  const ws = fx.tmp("cuts-verb");
  const board = await VERBS.cuts.run(["board"], { ws });
  assert.match(board.text, /^THE CUT BOARD: image 1 \(/);
  for (const c of CARDS) assert.ok(board.text.includes(`- ${c.id} (${c.family}`), c.id);
  assert.ok(board.files.length >= 5 && board.files.every((f) => fs.existsSync(f)));
  const one = await VERBS.cuts.run(["card", "iris", "Whip"], { ws });
  assert.ok(one.text.includes("iris (mask):") && one.text.includes("whip (camera):"));
  assert.deepEqual(one.files.map((f) => path.basename(f)), ["iris.jpg", "whip.jpg"]);
  await assert.rejects(() => VERBS.cuts.run(["card", "no-such"], { ws }), /no card no-such/);
});

test("cuts card: the vault's transition clips that fit the join, ranked by the pair's travel and the brand's accent", async () => {
  const cuts = require("../lib/cuts");
  const asked = [];
  const vault = { ready: async () => ({ total: 1 }), search: async (q, o) => { asked.push([q, o]); return [{ id: "leak-1", kind: "transition", sub: "film-burn", pack: "p", caption: "warm burn", tags: ["burn"], m: { dur: 0.7, peak: 0.3, dir: 90, hue: "#ff8800" }, ext: "webm" }]; } };
  const text = await cuts.vaultClips(cuts.cardOf("iris"), { vault, travel: 90, hue: "#ff0000" });
  assert.deepEqual(asked[0][1], { kind: "transition", n: 6, travel: 90, hue: "#ff0000" });
  assert.match(text, /vault clips for this join, best fit first .*\n    leak-1 \| transition\/film-burn/);
  assert.equal(await cuts.vaultClips(cuts.cardOf("iris"), { vault: { ready: async () => null } }), "", "no vault here: nothing");
});
