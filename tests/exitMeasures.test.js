require("./_env"); // isolated even when run on its own
// The film segment's exit measures: what each former review-pass check reads from the film's pixels, its render sidecar
// and the job's material, as the ledger notes the exit refuses on. Each fires on a made defect and stays quiet on its clean twin.
const test = require("node:test");
const assert = require("node:assert/strict");
const fs = require("node:fs");
const path = require("node:path");
const { spawnSync } = require("node:child_process");
const sharp = require("sharp");

const standIn = require("../lib/standIn");
const ledger = require("../lib/materialLedger");
const liftguard = require("../lib/util/liftguard");
const person = require("../lib/util/person");
const journey = require("../lib/journey");
const { strobeNotes } = require("../lib/filmMeasure");
const { tmp, hasFfmpeg } = require("./_fixtures");

const skip = !hasFfmpeg && "needs ffmpeg";

/** A 2 s 540 x 960 white clip at 10 fps with a 120 x 200 grey box laid over it at `x` (an overlay expression). */
function clip(name, x, box = "color=c=0x808080:s=120x200:r=10:d=2") {
  const out = path.join(tmp(name), "f.mp4");
  const r = spawnSync("ffmpeg", ["-y", "-loglevel", "error", "-f", "lavfi", "-i", "color=c=white:s=540x960:r=10:d=2", "-f", "lavfi", "-i", box, "-filter_complex", `[0][1]overlay=x='${x}':y=300,format=yuv420p`, "-c:v", "libx264", "-crf", "1", out], { windowsHide: true });
  assert.equal(r.status, 0, String(r.stderr));
  return out;
}

test("stand-ins: a blank grey box held in one place is a hit; the same box sliding across the frame, and a clean frame, are not", { skip, timeout: 120000 }, () => {
  const held = standIn.standInsOf(clip("held", "200"));
  assert.equal(held.length, 1, JSON.stringify(held));
  assert.ok(held[0].to - held[0].from >= 1.5, "held for the clip");
  assert.ok(held[0].share > 0.04 && held[0].share < 0.06, "its share of the frame");
  assert.deepEqual(standIn.standInsOf(clip("slide", "t*220")), [], "a box on the move is a card, not a placeholder");
  assert.deepEqual(standIn.standInsOf(clip("clean", "200", "color=c=white:s=120x200:r=10:d=2")), [], "a white box on white is no box");
  assert.deepEqual(standIn.standInsOf(clip("flash", "200':enable='eq(n,0)+eq(n,6)")), [], "a box seen twice, six frames apart, is not held");
  const [n] = standIn.standInNotes(held);
  assert.match(n, /^\d+(\.\d+)?-\d+(\.\d+)? s: a blank grey box \(\d/);
});

test("material ledger: an owner input never drawn, an outside piece drawn in two beats, an open fetch ask; the clean job says nothing", () => {
  const dir = tmp("ledger");
  fs.mkdirSync(path.join(dir, "out"), { recursive: true });
  const assets = [
    { id: "own1", kind: "own-photo", file: "a.png", title: "the founder" },
    { id: "scout2", kind: "photo", file: "b.jpg", line: 2, title: "a desk" },
    { id: "pic3", kind: "photo", file: "c.jpg", line: 3 },
  ];
  const timeline = [{ id: "a", start: 0, end: 4 }, { id: "b", start: 4, end: 8 }];
  const sidecar = { timeline, media: { loaded: ["media/scout2.jpg"], drawn: { "media/scout2.jpg": [1, 5] } } };
  fs.writeFileSync(path.join(dir, "out/asks.json"), JSON.stringify({ asks: [{ kind: "fetch", line: 5, why: "the real dashboard" }, { kind: "fetch", line: 3 }] }));
  const notes = ledger.notesOf({ assets, sidecar, workDir: dir });
  assert.ok(notes.every((n) => n.kind === "material"));
  assert.equal(notes.length, 3, notes.map((n) => n.change).join("\n"));
  assert.match(notes[0].change, /own1 .* never on screen/);
  assert.match(notes[1].change, /^1-6 s: scout2 .* drawn in 2 beats/);
  assert.match(notes[2].change, /line 5 \(the real dashboard\)/, "the ask pic3 answers is closed");
  // (the clean job: the owner's piece drawn, the outside piece in one beat, no ask)
  fs.rmSync(path.join(dir, "out/asks.json"));
  const clean = { timeline, media: { loaded: [], drawn: { "media/own1.png": [0], "media/scout2.cut.png": [1, 2] } } };
  assert.deepEqual(ledger.notesOf({ assets, sidecar: clean, workDir: dir }), []);
  // (a render that logged no media claims nothing: the agent may have renamed the files)
  assert.deepEqual(ledger.notesOf({ assets, sidecar: { timeline }, workDir: dir }), []);
});

test("material ledger: a picture or clip a scout grabbed that no page, shared file or kit loads is dropped; a sound never is", () => {
  const job = tmp("ledger-dropped"), ws = path.join(job, "agent-pdoom");
  const rec = (file, kind, url = `https://example.com/${path.basename(file)}`) => JSON.stringify({ kind, file, url, title: path.basename(file) });
  const files = ["public/media/pages/quote.jpg", "public/media/pages/left.jpg", "footage/run.mp4", "public/media/logos/brand.png", "public/media/kit.jpg", "public/media/scanner.wav", "public/media/shot.jpg", "public/media/deep.jpg", "footage/rival.mp4"];
  for (const f of files) { fs.mkdirSync(path.dirname(path.join(ws, f)), { recursive: true }); fs.writeFileSync(path.join(ws, f), "x"); }
  fs.writeFileSync(path.join(ws, "grabbed.jsonl"), [rec("public/media/pages/quote.jpg", "page"), rec("public/media/pages/left.jpg", "page"), rec("footage/run.mp4", "video-clip"), rec("public/media/logos/brand.png", "image"), rec("public/media/kit.jpg", "image"), rec("public/media/scanner.wav", "sound"), rec("public/media/gone.jpg", "image"), rec("public/media/shot.jpg", "image"), rec("public/media/deep.jpg", "image"), rec("footage/rival.mp4", "video-clip", "https://www.instagram.com/reel/AAA")].join("\n"));
  fs.writeFileSync(path.join(job, "brief.json"), JSON.stringify({ market: [{ url: "https://instagram.com/reel/AAA/", why: "its hook" }] }));
  for (const [f, text] of [["hf/b2/index.html", '<img src="media/pages/quote.jpg">'], ["hf/b3/index.html", "HF.frames('media/run/')"], ["out/beats/shared/diagram.js", "load('media/logos/brand.png')"], ["out/beats/b4/shot.json", '{"kit":"cards","params":{"img":"media/shot.jpg"}}'], ["hf/b5/parts/scene.js", "img('media/deep.jpg')"]]) {
    fs.mkdirSync(path.dirname(path.join(ws, f)), { recursive: true });
    fs.writeFileSync(path.join(ws, f), text);
  }
  // (a file gone since the grab, a kit beat's shot.json, a page's own folder and the market reel the pick studies: none is a note)
  const used = { drawn: new Map([["media/kit.jpg", new Set([2])]]), loaded: new Set() };
  assert.deepEqual(ledger.dropped(ws, used).map((r) => path.basename(r.file)), ["left.jpg"], "a page names it, a clip plays as its frames' folder, a shared file loads it, a kit drew it");
  assert.deepEqual(ledger.dropped(ws, null).map((r) => path.basename(r.file)), ["left.jpg", "kit.jpg"], "no render log: only the pages' text");
  const [note] = ledger.notesOf({ assets: [], sidecar: { media: { loaded: [], drawn: { "media/kit.jpg": [2] } } }, workDir: ws }).map((n) => n.change);
  assert.match(note, /^left\.jpg \(left\.jpg\), grabbed for this film, is loaded by no page or kit: put it in a beat, or say in that beat's notes\.md why it is left out$/);
  fs.mkdirSync(path.join(ws, "out", "beats", "b2"), { recursive: true });
  fs.writeFileSync(path.join(ws, "out", "beats", "b2", "notes.md"), "## built\n- left out: public/media/pages/left.jpg: too small to read at phone size\n");
  assert.deepEqual(ledger.dropped(ws, used), [], "a piece a beat's notes.md declines with its reason is said");
});

test("material ledger: a grid with fewer distinct pictures than cells (or under six) is a note, run by run; a full one is not", () => {
  const grids = [{ t: 3, cells: 9, pieces: 2 }, { t: 4, cells: 9, pieces: 3 }, { t: 7, cells: 12, pieces: 7 }, { t: 9, cells: 4, pieces: 4 }, { t: 11, cells: 4, pieces: 3 }];
  assert.deepEqual(ledger.thinGrids({ media: { grids } }), [{ from: 3, to: 5, cells: 9, pieces: 2 }, { from: 11, to: 12, cells: 4, pieces: 3 }]);
  const notes = ledger.notesOf({ assets: [], sidecar: { media: { loaded: [], drawn: {}, grids } }, workDir: tmp("grids") }).map((n) => n.change);
  assert.equal(notes.length, 2);
  assert.match(notes[0], /^3-5 s: a grid of 9 cells shows only 2 distinct pictures/);
});

test("material ledger: a photo's runs of seconds, and the share of the film with real footage or a photo on screen", () => {
  const assets = [{ id: "own1", kind: "own-photo", file: "a.png" }, { id: "cap1", kind: "capture", file: "c.png" }];
  const sidecar = { media: { loaded: [], drawn: { "media/own1.png": [0, 1, 2, 6], "media/cap1.png": [3, 4] } } };
  assert.deepEqual(ledger.stillSpans(assets, sidecar), [{ id: "own1", from: 0, to: 3 }, { id: "own1", from: 6, to: 7 }, { id: "cap1", from: 3, to: 5 }]);
  assert.equal(ledger.realShare(assets, sidecar, 8), 0.5, "four of eight seconds show a real photo; a capture of the product's UI is not the world's");
  assert.equal(ledger.realShare(assets, { }, 8), null, "no log: nothing is claimed");
});

test("dead stills: a flat card on screen for a second with nothing moving in the film is a note; one the film moves is not", () => {
  const stills = [{ id: "own1", from: 2, to: 6 }];
  const [n] = journey.deadStills(stills, { holds: [{ from: 3, to: 5.5 }] });
  assert.equal(n.kind, "camera");
  assert.match(n.change, /^3-6 s: own1 sits as a flat card/);
  assert.deepEqual(journey.deadStills(stills, { holds: [{ from: 3, to: 3.6 }] }), [], "under a second");
  assert.deepEqual(journey.deadStills(stills, { holds: [] }), []);
});

test("strobe: the render's runs of frames that jump with no motion blur become finish notes, none for a clean render", () => {
  const [n] = strobeNotes({ strobe: [{ t: 4.2, frames: 3, tiles: 11 }] });
  assert.equal(n.kind, "finish");
  assert.equal(n.seconds, 4);
  assert.match(n.change, /^4-5 s: 3 frames jump with no motion blur \(11 tiles/);
  assert.deepEqual(strobeNotes({ strobe: [] }), []);
  assert.deepEqual(strobeNotes({}), []);
  // (a HyperFrames page beat's frames come rendered: the engine's sub-frame fix cannot reach them)
  const timeline = [{ id: "b1", start: 0, end: 4, scene: "example-hyperframes.ts" }, { id: "b2", start: 4, end: 8, scene: "kinetic.ts" }, { id: "b3", start: 8, end: 9, scene: "hyperframes" }];
  assert.deepEqual(strobeNotes({ timeline, strobe: [{ t: 0.5, frames: 9, tiles: 40 }, { t: 4.2, frames: 3, tiles: 11 }, { t: 8.5, frames: 2, tiles: 9 }] }).map((x) => x.seconds), [4]);
});

/** A cut-out (an opaque red square on transparent) and a plate (`ground`: the colour of its background). */
async function lifted(name, ground) {
  const dir = tmp(name), N = 128;
  const cut = Buffer.alloc(N * N * 4), plate = Buffer.alloc(N * N * 3);
  for (let y = 0; y < N; y++) for (let x = 0; x < N; x++) {
    const inside = x >= 32 && x < 96 && y >= 32 && y < 96;
    cut.set(inside ? [200, 30, 30, 255] : [0, 0, 0, 0], (y * N + x) * 4);
    plate.set(ground, (y * N + x) * 3);
  }
  await sharp(cut, { raw: { width: N, height: N, channels: 4 } }).png().toFile(path.join(dir, "s.cut.png"));
  await sharp(plate, { raw: { width: N, height: N, channels: 3 } }).png().toFile(path.join(dir, "s.plate.png"));
  return [path.join(dir, "s.cut.png"), path.join(dir, "s.plate.png")];
}

test("lift leak: a cut whose edge is the plate's own colour took its background with it; a clean cut does not", { skip, timeout: 60000 }, async () => {
  const [cut, plate] = await lifted("leak", [200, 30, 30]);
  assert.ok(liftguard.leakOf(cut, plate).leak > 0.9, "the plate is the cut's own colour at the edge");
  const [cut2, plate2] = await lifted("noleak", [20, 120, 220]);
  assert.ok(liftguard.leakOf(cut2, plate2).leak < 0.05, "the plate is another colour");
});

test("a person in the photo: the matte is kept to the person (grown three cells, and all under them), never to a person it mostly leaves out, and as it was with no model", () => {
  const S = 64, w = 64, h = 64;
  const matte = new Uint8Array(w * h).fill(0);
  for (let y = 8; y < 56; y++) for (let x = 8; x < 56; x++) matte[y * w + x] = 255;
  const mask = new Uint8Array(S * S);
  for (let y = 8; y < 40; y++) for (let x = 8; x < 24; x++) mask[y * S + x] = 1; // the person's head and shoulders: the matte's left third
  const real = { available: person.available, masks: person.masks };
  try {
    person.available = () => true;
    person.masks = () => ({ every: 1, size: S, frames: [0], data: [mask] });
    const out = liftguard.andPerson(matte, w, h, "x.png");
    assert.equal(out[30 * w + 12], 255, "the person stays");
    assert.equal(out[30 * w + 26], 255, "three cells of hair and hand are grown");
    assert.equal(out[50 * w + 12], 255, "the legs the selfie model drops, under the person, stay");
    assert.equal(out[30 * w + 40], 0, "the boxes behind them go");
    assert.equal(out[50 * w + 40], 0, "and those beside the legs");
    const elsewhere = new Uint8Array(S * S);
    for (let y = 0; y < 30; y++) for (let x = 56; x < 64; x++) elsewhere[y * S + x] = 1;
    person.masks = () => ({ every: 1, size: S, frames: [0], data: [elsewhere] });
    assert.equal(liftguard.andPerson(matte, w, h, "x.png"), matte, "a person the matte leaves out (behind the product): as it was");
    person.masks = () => ({ every: 1, size: S, frames: [0], data: [new Uint8Array(S * S)] });
    assert.equal(liftguard.andPerson(matte, w, h, "x.png"), matte, "no person under the matte: as it was");
    person.available = () => false;
    assert.equal(liftguard.andPerson(matte, w, h, "x.png"), matte, "no model: as it was");
  } finally { Object.assign(person, real); }
});

test("a person in a real photo: the real person model keeps a matte that took the whole kitchen to the woman in it", { skip: !person.available() && "needs onnxruntime-node and the person model" }, () => {
  const photo = path.join(__dirname, "fixtures", "person-kitchen.jpg");
  const w = 320, h = 327;
  const out = liftguard.andPerson(new Uint8Array(w * h).fill(255), w, h, photo);
  const at = (fx, fy) => out[Math.floor(fy * h) * w + Math.floor(fx * w)];
  assert.equal(at(0.45, 0.28), 255, "her face stays");
  assert.equal(at(0.4, 0.95), 255, "her skirt at the frame's foot stays");
  assert.equal(at(0.85, 0.25), 0, "the wall beside her goes");
  assert.equal(at(0.1, 0.6), 0, "the cupboard behind her goes");
  let kept = 0;
  for (const v of out) kept += v > 0;
  assert.ok(kept / out.length > 0.15 && kept / out.length < 0.45, `about her share of the photo kept: ${(kept / out.length).toFixed(3)}`);
});
