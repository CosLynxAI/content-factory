// The type's variety and craft (lib/lookprint.js typePrint, typeNotes, typeVariety): fix notes the film agent and the
// judges weigh, never a ban: a device, colour family, face pairing or emphasis repeated from the recent reels or over
// too many of one reel's beats, italic as the default emphasis, a hero word that just appears, and pale type (no device,
// a timid hierarchy) beside the costume.
const { withConfig } = require("./_env");
const test = require("node:test");
const assert = require("node:assert/strict");
const fs = require("node:fs");
const path = require("node:path");
const fx = require("./_fixtures");
const lookprint = require("../lib/lookprint");

/** A workspace with a look, these scene files (all played) and these HyperFrames pages. */
function workspace({ look = "", scenes = {}, hf = {} } = {}) {
  const ws = fx.tmp("typechecks");
  fs.mkdirSync(path.join(ws, "src/scenes"), { recursive: true });
  fs.writeFileSync(path.join(ws, "src/look.ts"), look);
  for (const [name, src] of Object.entries(scenes)) fs.writeFileSync(path.join(ws, "src/scenes", name), src);
  fs.writeFileSync(path.join(ws, "src/timeline.ts"), `export const TIMELINE = [${Object.keys(scenes).map((n) => `{ scene: '${n.replace(/\.ts$/, "")}' }`).join(", ")}];\n`);
  for (const [beat, src] of Object.entries(hf)) { fs.mkdirSync(path.join(ws, "hf", beat), { recursive: true }); fs.writeFileSync(path.join(ws, "hf", beat, "index.html"), src); }
  return ws;
}
const look = (signal, key, claim, keyScale = 3) => `export const PALETTE = { ink: '#0A0A0B', bone: '#D8DCD3', signal: '${signal}' };\nexport const TYPE = { key: '${key}', claim: '${claim}', label: 'MonaSans-1000-500', keyScale: ${keyScale} };`;
const SCENE = [
  "import { drawStatement, typeTag, maskReveal } from '../engine/graphics';",
  "export function draw(c: any, p: any, t: number) { drawStatement(c, p, t, { mode: 'slam' }); typeTag(c, 'now', 0, 0, t, 1); maskReveal(c, 'Taller', 90, 400, t, 1); }",
].join("\n");

test("the type print: devices (kit, statement modes, HyperFrames moves), accent family, face pairing, emphasis, italic", () => {
  const ws = workspace({
    look: look("#F2CF3B", "BodoniModaItalic-700", "Anybody-875-900"),
    scenes: { "hook.ts": SCENE },
    hf: { claim: "<style>@font-face{font-family:'Mona Sans';src:url(fonts/a.ttf)}@font-face{font-family:\"Noto Serif Display\";src:url(fonts/b.ttf)}</style><script>HF.timeline(3); HF.decode('#w'); HF.lockup('#l'); HF.done();</script>" },
  });
  const t = lookprint.lookPrint(ws).type;
  assert.deepEqual(t.devices, ["type tag", "masked reveal", "statement slam", "HF decode", "HF lockup"]);
  assert.equal(t.accent, "yellow");
  assert.equal(t.faces, "BodoniModaItalic + Anybody");
  assert.equal(t.emphasis, "BodoniModaItalic key, 3x, italic");
  assert.equal(t.keyItalic, true);
  // one face for key and claim: the pairing is the beat's @font-face pair
  const one = lookprint.lookPrint(workspace({ look: look("#2F7BFF", "MonaSans-1100-800", "MonaSans-1000-600", 1.6), hf: { b: "<style>@font-face{font-family:'Mona Sans'}@font-face{font-family:'Martian Mono'}</style>" } })).type;
  assert.equal(one.faces, "Mona Sans + Martian Mono");
  assert.equal(one.emphasis, "MonaSans key, 1.6x");
  assert.equal(one.accent, "blue");
  assert.deepEqual(["#121212", "#A855F7", "#67CEE1", "#D6F06B", "nope"].map(lookprint.hueFamily), ["neutral", "violet", "cyan", "lime", null]);
});

const NO_KIT = { source: "", palette: [], faces: {}, logo: {}, shots: [], files: [] };

test("repeats from the recent reels: a device, colour family, pairing or emphasis in 2 of the last 3 is a note; one reel or none is not", () => withConfig({ "channel.brand": NO_KIT }, () => {
  const ws = workspace({ look: look("#F2CF3B", "BodoniModa-700", "Anybody-875-900"), scenes: { "hook.ts": SCENE } });
  const mine = lookprint.lookPrint(ws).type;
  const same = { devices: ["type tag"], accent: "yellow", faces: mine.faces, emphasis: mine.emphasis };
  const notes = lookprint.typeNotes(ws, {}, [{ title: "reach reel", type: same }, { title: "ftc reel", type: same }, { title: "other", type: { devices: [], accent: "blue" } }]);
  for (const what of ["the type device type tag", "the accent's colour family yellow", `the face pairing ${mine.faces}`, `the emphasis method ${mine.emphasis}`]) {
    assert.ok(notes.some((n) => n.startsWith(`the film's type: ${what} repeats from "reach reel" and "ftc reel"`)), what);
  }
  assert.ok(notes.every((n) => /may stay/.test(n) || !/repeats/.test(n)), "the brand's own colour and face may stay");
  assert.deepEqual(lookprint.typeNotes(ws, {}, [{ title: "one", type: same }, { title: "two", type: { devices: [] } }]).filter((n) => /repeats/.test(n)), [], "once is not a repeat");
  assert.deepEqual(lookprint.typeNotes(ws, {}, []).filter((n) => /repeats/.test(n)), []);
  // the next piece's brief hears it too (variety)
  const prints = [{ type: same }, { type: same }, { type: same }];
  assert.match(lookprint.variety(prints).join("\n"), /The recent reels kept repeating their type \(the type device type tag; the accent's colour family yellow/);
  assert.ok(!lookprint.variety([{ type: same }, { type: { devices: [] } }]).some((r) => /repeating their type/.test(r)));
}));

test("a brand kit's own accent and faces repeat by design: only the devices are a repeat", () => withConfig({ "channel.brand": { ...NO_KIT, palette: [{ hex: "#F2CF3B", role: "accent" }], faces: { display: { family: "BodoniModa", file: "brand/a.ttf" }, text: { family: "Anybody", file: "brand/b.ttf" } } } }, () => {
  const ws = workspace({ look: look("#F2CF3B", "BodoniModa-700", "Anybody-875-900"), scenes: { "hook.ts": SCENE } });
  const mine = lookprint.lookPrint(ws).type;
  const same = { devices: ["type tag"], accent: "yellow", faces: mine.faces, emphasis: mine.emphasis };
  const notes = lookprint.typeNotes(ws, {}, [{ title: "reach reel", type: same }, { title: "ftc reel", type: same }]).filter((n) => /repeats/.test(n));
  assert.ok(notes.some((n) => /the type device type tag repeats/.test(n)), "a device still repeats");
  assert.ok(!notes.some((n) => /colour family|face pairing/.test(n)), "the brand's accent and faces do not");
}));

test("one entrance device on most of a reel's type beats is a note; a mix is not", () => {
  const ws = workspace({ look: look("#2F7BFF", "MonaSans-1100-800", "MonaSans-1000-600", 1.6) });
  const enter = (scene, mode, t) => ({ k: "enter", what: "word", how: "scale", mode, scene, t0: t, t1: t + 0.2, t: t + 0.2 });
  const same = { motionEvents: [enter("s1", "slam", 1), enter("s2", "slam", 4), enter("s3", "slam", 8), enter("s4", "wipe", 12)] };
  const notes = lookprint.typeNotes(ws, same);
  assert.ok(notes.includes("the film's type: statement slam brings the words in on 3 of its 4 type beats (s1, s2, s3): one device on every beat reads as a template; give each beat the entrance its word means"));
  const mixed = { motionEvents: [enter("s1", "slam", 1), enter("s2", "wipe", 4), enter("s3", "stroke", 8), { k: "enter", what: "word", how: "move", via: "glyphFlight", scene: "s4", t0: 12 }] };
  assert.ok(!lookprint.typeNotes(ws, mixed).some((n) => /brings the words in/.test(n)));
});

test("italic as the default emphasis is a note: an italic key face, or italic in most of the type scenes; one italic word is not", () => {
  const key = lookprint.typeNotes(workspace({ look: look("#2F7BFF", "BodoniModaItalic-700", "MonaSans-1000-600") }), {});
  assert.ok(key.some((n) => n.startsWith("the film's type: TYPE.key is an italic face")));
  const it = "import { drawStatement } from '../engine/graphics';\nexport function d(c: any) { drawStatement(c, p, t, { keyFamily: 'BodoniModaItalic-500' }); }";
  const plain = "import { drawStatement } from '../engine/graphics';\nexport function d(c: any) { drawStatement(c, p, t, {}); }";
  const most = lookprint.typeNotes(workspace({ look: look("#2F7BFF", "MonaSans-1100-800", "MonaSans-1000-600"), scenes: { "a.ts": it, "b.ts": it, "c.ts": plain }, hf: { x: "<b>no</b>" } }), {});
  assert.ok(most.some((n) => n.startsWith("the film's type: 2 of its 4 scenes and beats that set type set italic")));
  const once = lookprint.typeNotes(workspace({ look: look("#2F7BFF", "MonaSans-1100-800", "MonaSans-1000-600"), scenes: { "a.ts": it, "b.ts": plain, "c.ts": plain } }), {});
  assert.ok(!once.some((n) => /italic/.test(n)), "one italic word is a choice");
});

test("a hero word with no entrance, or only a fade, is a note; one with a crafted entry, a small label or a word up on its cut is not", () => {
  const ws = workspace({ look: look("#2F7BFF", "MonaSans-1100-800", "MonaSans-1000-600") });
  const row = (text, from, h, scene = "s2") => ({ text, scene, from, to: from + 2, box: [90, 400, 900, 400 + h] });
  const side = {
    timeline: [{ id: "s1", start: 0, end: 5 }, { id: "s2", start: 5, end: 12 }],
    typeCells: [row("Taller", 6.2, 180), row("label", 6.4, 40), row("Faded", 8, 140), row("Crafted", 10, 160), row("On the cut", 5.0, 200)],
    motionEvents: [{ k: "enter", what: "word", how: "fade", scene: "s2", t0: 7.9, t1: 8.2, t: 8.2 }, { k: "enter", what: "word", how: "draw", via: "maskReveal", scene: "s2", t0: 9.9, t1: 10.5, t: 10.5 }],
  };
  const notes = lookprint.typeNotes(ws, side).filter((n) => /just appears/.test(n));
  assert.deepEqual(notes.map((n) => n.slice(0, n.indexOf(":", 6))), ['6 s: "Taller" in [s2] (180 px tall) just appears', '8 s: "Faded" in [s2] (140 px tall) just appears with a fade']);
  assert.match(notes[0], /a hero word gets an entry with craft \(a mask with shutter blur, a decode/);
});

test("the pale tell: no type device in a film, or most type beats at one timid size, is a note; a bold hierarchy or a device is not", () => {
  const plain = "import { drawStatement } from '../engine/graphics';\nexport function d(c: any) { drawStatement(c, p, t, {}); }";
  const bare = lookprint.typeNotes(workspace({ look: look("#2F7BFF", "MonaSans-1100-800", "MonaSans-1000-600"), scenes: { "a.ts": plain } }), {});
  assert.ok(bare.some((n) => n.startsWith("the film's type: no type device in the whole film")));
  const dressed = lookprint.typeNotes(workspace({ look: look("#2F7BFF", "MonaSans-1100-800", "MonaSans-1000-600"), scenes: { "a.ts": SCENE } }), {});
  assert.ok(!dressed.some((n) => /no type device/.test(n)));
  const ws = workspace({ look: look("#2F7BFF", "MonaSans-1100-800", "MonaSans-1000-600"), scenes: { "a.ts": SCENE } });
  const row = (scene, h) => ({ text: "w", scene, from: 1, to: 2, box: [90, 400, 900, 400 + h] });
  const flat = lookprint.typeNotes(ws, { typeCells: [row("s1", 100), row("s1", 80), row("s2", 96), row("s2", 90), row("s3", 120), row("s3", 100), row("s4", 300), row("s4", 100)] });
  assert.ok(flat.some((n) => n.startsWith("the film's type: 3 of its 4 type beats set their words at about one size (s1, s2, s3")));
  const bold = lookprint.typeNotes(ws, { typeCells: [row("s1", 300), row("s1", 100), row("s2", 96), row("s2", 90), row("s3", 360)] });
  assert.ok(!bold.some((n) => /about one size/.test(n)), "a beat led at 3x, or one word alone, is a hierarchy");
});

test("type collisions: two rows overlapping while both are up, or a row over a pinned bar, past 0.1 s (one frame in the first or last second); a row and its own word, or a figure rolling on, is no collision", () => {
  const { collisionNotes } = require("../lib/filmCheck");
  const row = (text, from, to, box, scene = "a") => ({ text, scene, from, to, box });
  const side = { timeline: [{ id: "a", start: 0, end: 40 }], typeCells: [
    row("MADE BY A GENERATOR", 24, 27, [90, 300, 900, 420]),
    row("grease pencil", 24.5, 25.5, [100, 330, 700, 400], "b"),
    row("quick", 30, 30.06, [100, 600, 300, 660]),
    row("pass", 30, 30.06, [100, 610, 300, 670], "b"),
    row("seam", 39.2, 39.25, [100, 900, 300, 960]),
    row("seam two", 39.2, 39.25, [100, 910, 300, 970], "b"),
    row("1 byte", 5, 7, [100, 500, 300, 560]),
    row("1", 5.5, 6, [100, 510, 150, 560]),
    row("far", 10, 12, [800, 1500, 900, 1560]),
  ] };
  const notes = collisionNotes(side);
  assert.equal(notes.length, 2, notes.join("\n"));
  assert.match(notes[0], /^24-25 s: "MADE BY A GENERATOR" and "grease pencil" overlap in .* for 1\.0 s \(type over type\)/);
  assert.match(notes[1], /^39 s: "seam" and "seam two" overlap/, "one frame counts in the last second");
  const bar = collisionNotes({ typeCells: [row("far", 10, 12, [800, 1500, 900, 1560])] }, { bars: [{ x0: 700, y0: 1450, x1: 1080, y1: 1600, from: 0, to: 0 }] });
  assert.match(bar[0], /^10-11 s: "far" sits over a bar that stays on the same spot/);
  assert.deepEqual([collisionNotes({}), collisionNotes(null), collisionNotes({ typeCells: "x" })], [[], [], []]);
});

test("type collisions with objects: a row over a face, the logo or an inset capture is a note; a full-frame capture is the ground", () => {
  const { collisionNotes } = require("../lib/filmCheck");
  const { typeObjects } = require("../lib/filmMeasure");
  const sidecar = {
    timeline: [{ id: "a", start: 0, end: 20 }],
    typeCells: [{ text: "ONE TAP", scene: "a", from: 4, to: 7, box: [300, 300, 800, 420] }, { text: "PRICE", scene: "a", from: 10, to: 12, box: [100, 1000, 500, 1100] }, { text: "OVER THE PAGE", scene: "a", from: 14, to: 16, box: [100, 600, 900, 700] }],
    media: { boxes: { "media/logo.png": [[10, 120, 980, 300, 160], [11, 120, 980, 300, 160]], "media/page1.png": [[14, 0, 0, 1080, 1920], [15, 0, 0, 1080, 1920]] } },
  };
  const assets = [{ id: "logo", kind: "logo", file: "logo.png" }, { id: "page1", kind: "page", file: "page1.png" }];
  const focal = [4, 4.5, 5, 5.5].map((t) => ({ t, person: true, box: [350, 280, 700, 480], centre: [525, 380] }));
  const objects = typeObjects({ focal, sidecar, assets });
  assert.equal(objects.length, 2, "a head held 2 s, the logo 2 s, each one span; the page fills the frame: no object");
  const notes = collisionNotes(sidecar, { objects });
  assert.equal(notes.length, 2, notes.join("\n"));
  assert.match(notes[0], /^4-5 s: "ONE TAP" covers a face .* \(type over a face\)/);
  assert.match(notes[1], /^10-11 s: "PRICE" covers the logo/);
});

test("the type proof: each distinct type block and each caption page cropped at 1:1 into one tiled picture, the caption pages it is handed among them; none without type", { skip: require("node:child_process").spawnSync("ffmpeg", ["-version"]).status !== 0 && "needs ffmpeg" }, () => {
  const { typeProof } = require("../lib/typeProof");
  const { probe } = require("../lib/util/media");
  const dir = fx.tmp("typeproof");
  const film = path.join(dir, "film.mp4");
  require("node:child_process").spawnSync("ffmpeg", ["-v", "error", "-f", "lavfi", "-i", "color=c=0x303840:s=1080x1920:r=30:d=3", "-pix_fmt", "yuv420p", film]);
  const rows = [{ text: "MADE BY A", from: 0.5, to: 1.5, box: [90, 300, 700, 420] }, { text: "MADE BY A", from: 2, to: 3, box: [90, 300, 700, 420] }, { text: "GENERATOR", from: 1, to: 2, box: [90, 430, 900, 560] }];
  const pages = [{ from: 1, to: 2, rect: { x: 90, y: 1180, w: 800, h: 120 }, text: "Two film engines," }];
  const proof = typeProof(film, { rows, pages, out: path.join(dir, "type-proof.jpg") });
  assert.deepEqual(proof.tiles.map((t) => t.what), ['type "MADE BY A"', 'type "GENERATOR"', 'caption "Two film engines,"'].sort((a, b) => proof.tiles.findIndex((t) => t.what === a) - proof.tiles.findIndex((t) => t.what === b)), "one tile a distinct text, the caption page among them, in time order");
  assert.equal(proof.tiles.length, 3, "a repeated text is one tile");
  assert.equal(fs.readFileSync(path.join(dir, "type-proof.txt"), "utf8"), `${proof.tiles.map(require("../lib/typeProof").keyLine).join("\n")}\n`, "its key beside it, for the film gate's pack");
  const p = probe(proof.file);
  assert.deepEqual([p.width, p.height], [1440, 720], "two columns of 720 x 360 tiles, two rows");
  assert.equal(typeProof(film, { rows: [], out: path.join(dir, "none.jpg") }), null);
  assert.equal(typeProof(film, { rows: [...rows, { text: "PAST THE END", from: 11, to: 15, box: [90, 300, 700, 420] }], pages, out: path.join(dir, "past.jpg") }).tiles.length, 3, "a row past the film's end is left out, never the whole proof");
});

test("the type proof covers a page beat's type: its words one block, read whole, keyed to what the voice says while it stands (reel e709ed's weird text, 7c52f8's \"You didn't miss setting.\")", () => {
  const { tilesOf } = require("../lib/typeProof");
  const { blocksOf } = require("../lib/util/hf-tweens");
  const dir = fx.tmp("typerows");
  fs.mkdirSync(path.join(dir, "out"), { recursive: true });
  fs.mkdirSync(path.join(dir, "public", "media", "hf-b1-hook"), { recursive: true });
  // (texts.json, as hfguard writes a page beat's words: one row a word, on the beat's own clock)
  const word = (text, from, x, y) => ({ text, from, to: 3.1, box: [x, y, x + 200, y + 150], px: 114 });
  fs.writeFileSync(path.join(dir, "public", "media", "hf-b1-hook", "texts.json"), JSON.stringify([word("You", 1.9, 168, 773), word("didn't", 2, 380, 773), word("miss", 2.2, 168, 887), word("setting.", 2.5, 380, 887)]));
  fs.writeFileSync(path.join(dir, "out", "hero.muted.mp4.json"), JSON.stringify({ timeline: [{ id: "b1-hook", start: 1, end: 8, scene: "example-hyperframes.ts" }] }));
  const rows = blocksOf(require("../lib/captions").typeRowsOf(path.join(dir, "out", "hero.muted.mp4.json")));
  const voice = ["You", "didn't", "miss", "a", "setting."].map((w, i) => ({ w, start: 2.9 + 0.2 * i, end: 3.05 + 0.2 * i }));
  const [tile] = tilesOf(rows, [], voice);
  assert.equal(tile.what, 'type "You didn\'t miss setting."');
  assert.ok(tile.t >= 3.5 && tile.t <= 4.1, `read once every word is up: ${tile.t}`);
  assert.equal(tile.said, "You didn't miss a setting.");
});

test("CAP-CONTRAST: a caption under 3:1 on the ground ringed around its line box is reported (a report, never a refusal); a light one on the same ground is not", () => {
  const { capContrast, contrastNotes } = require("../lib/captions");
  // (a noisy #4a4038 band, the line box in its middle)
  const w = 320, h = 200, rgb = Buffer.alloc(w * h * 3);
  for (let i = 0; i < w * h; i++) { const n = ((i * 7919) % 13) - 6; rgb[i * 3] = 0x4a + n; rgb[i * 3 + 1] = 0x40 + n; rgb[i * 3 + 2] = 0x38 + n; }
  const box = [80, 70, 160, 50];
  const dark = capContrast(rgb, w, h, box, "rgb(51, 51, 51)"), light = capContrast(rgb, w, h, box, "color(srgb 0.98 0.98 0.98)");
  assert.equal(dark.ground, "#4a4038");
  assert.ok(dark.ratio < 3 && light.ratio > 3, `${dark.ratio} and ${light.ratio}`);
  // (a dark halo of 50% alpha or more under light words counts; a faint one does not save dark words)
  assert.ok(capContrast(rgb, w, h, box, "rgb(51, 51, 51)", "rgba(255, 255, 255, 0.9) 0px 2px 14px").ratio > 3);
  assert.ok(capContrast(rgb, w, h, box, "rgb(51, 51, 51)", "rgba(255, 255, 255, 0.2) 0px 2px 14px").ratio < 3);
  // (on a still: the page showing at its second, the worst still a page)
  const dir = fx.tmp("capcontrast"), still = path.join(dir, "s.png");
  fs.writeFileSync(path.join(dir, "s.rgb"), rgb);
  require("../lib/util/media").ffmpeg(["-f", "rawvideo", "-pix_fmt", "rgb24", "-s", `${w}x${h}`, "-i", path.join(dir, "s.rgb"), still]);
  const caps = (fg) => [{ words: [{ w: "a", a: 0, b: 0.4 }], end: 2, box, W: w, fg, shadow: "none" }];
  const [line] = contrastNotes([{ file: still, t: 0.5 }], caps("rgb(51, 51, 51)"));
  assert.match(line, /^CAP-CONTRAST 0\.50 s: 1\.\d:1, #333333 on ground ~#4a4038/);
  assert.deepEqual(contrastNotes([{ file: still, t: 0.5 }], caps("rgb(250, 250, 250)")), []);
  assert.deepEqual(contrastNotes([{ file: still, t: 3 }], caps("rgb(51, 51, 51)")), [], "no caption shows at 3 s");
});
