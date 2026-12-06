// The gate sees what is on screen: a page read that cannot run says so first and why; the stills' own pixels are read for
// words cut by the frame, empty ground and a sheet at a slant; a page's words repeated; the guard's refusals quote what matched.
require("./_env"); // isolated even when run on its own
const test = require("node:test");
const assert = require("node:assert/strict");
const fs = require("node:fs");
const os = require("node:os");
const path = require("node:path");
const { spawnSync } = require("node:child_process");
const hf = require("../lib/util/hfguard");
const fc = require("../lib/filmCheck");
const { frameOf } = require("../lib/frame");

const tmp = (name) => fs.mkdtempSync(path.join(os.tmpdir(), `${name}-`));
const SAFE = { x0: 90, y0: 250, x1: 990, y1: 1500 };

test("a page read that does not run says so first, with the reader's own reason: never a bare JSON error", () => {
  const read = (answer) => hf.readPage(tmp("hf-read"), [1080, 1920], { safe: SAFE, spawn: (bin, a) => (a[1] === "browser" ? { stdout: process.execPath } : answer) }).warnings;
  const [waited] = read({ status: 1, stdout: "", stderr: "Waiting failed: 15000ms exceeded\n" });
  assert.match(waited, /^CHECKS-SKIPPED: type, crop and overlap checks did NOT run: Waiting failed: 15000ms exceeded\. [^\n]*read every still by eye/);
  assert.doesNotMatch(waited, /JSON/);
  assert.match(read({ status: null, stdout: "", stderr: "", error: Object.assign(new Error("spawnSync node ETIMEDOUT"), { code: "ETIMEDOUT" }) })[0], /did NOT run: the page read ran past 3 min/);
  assert.match(read({ status: 1, stdout: "", stderr: "" })[0], /did NOT run: the reader exited 1/);
  assert.match(hf.readPage(tmp("hf-read"), [1080, 1920], { safe: SAFE, spawn: () => ({ stdout: "" }) }).warnings[0], /^CHECKS-SKIPPED: type, crop and overlap checks did NOT run: HyperFrames' Chrome was not found/);
});

test("the page reader draws no WebGL: a world's software draw never holds the read; the DOM is still measured", { timeout: 120000 }, (t) => {
  const bin = path.join(path.dirname(require.resolve("hyperframes/package.json")), "bin/hyperframes.mjs");
  const spawn = (b, a, o) => spawnSync(b, a[1] === "browser" ? [bin, ...a.slice(1)] : a, o);
  const dir = tmp("hf-webgl");
  fs.mkdirSync(path.join(dir, "vendor"));
  fs.copyFileSync(require.resolve("gsap/dist/gsap.min.js"), path.join(dir, "vendor/gsap.min.js"));
  fs.writeFileSync(path.join(dir, "index.html"), `<!doctype html><html><head><meta charset="utf-8"><script src="vendor/gsap.min.js"></script></head>
<body style="margin:0"><div id="root" data-composition-id="main" data-duration="1" style="position:relative;width:1080px;height:1920px;background:#222;color:#fff;font:80px sans-serif"><canvas id="c" width="1080" height="1920"></canvas><div id="said" style="position:absolute;left:200px;top:600px"></div></div>
<script>window.__hfTimelinesBuilding = true; const gl = document.getElementById("c").getContext("webgl2");
document.getElementById("said").textContent = /native code/.test(String(WebGL2RenderingContext.prototype.drawArrays)) ? "drawn natively" : "draws skipped";
window.__timelines = { main: gsap.timeline({ paused: true }) }; window.__hfTimelinesBuilding = false;</script></body></html>`);
  const page = hf.readPage(dir, [1080, 1920], { safe: SAFE, spawn });
  if (page.warnings.some((w) => /Chrome was not found/.test(w))) return t.skip("needs HyperFrames' Chrome");
  assert.ok(!page.warnings.some((w) => /CHECKS-SKIPPED/.test(w)), page.warnings.join("\n"));
  assert.deepEqual(page.texts.map((x) => x.text), ["draws skipped"]);
  // (a WebGL page's statement is in its canvas: its DOM's largest words, a source chip, are no statement's size)
  const { warningsOf } = require("../lib/util/hf-tweens"), chip = [[0, { clip: [], small: [], ui: [], top: { k: 40, s: "Glyn Dewis (youtube.com)", e: "div.t-label" } }]];
  assert.match(warningsOf(chip, { W: 1080, H: 1920, safe: [90, 250, 930, 1180] }).join("\n"), /^GLYPH-SIZE/m);
  assert.doesNotMatch(warningsOf(chip, { W: 1080, H: 1920, safe: [90, 250, 930, 1180], gl: true }).join("\n"), /GLYPH-SIZE/);
});

// (a grey frame at half the reel's size, as stillTells reads it, and one written as a PNG at the frame's size)
const F = frameOf(), W = F.w >> 1, H = F.h >> 1;
const field = (fill) => { const g = new Uint8Array(W * H); for (let y = 0; y < H; y++) for (let x = 0; x < W; x++) g[y * W + x] = fill(x, y); return g; };
const png = (dir, name, g) => {
  const file = path.join(dir, name);
  const r = spawnSync("ffmpeg", ["-hide_banner", "-loglevel", "error", "-y", "-f", "rawvideo", "-pix_fmt", "gray", "-s", `${W}x${H}`, "-i", "-", "-vf", `scale=${F.w}:${F.h}:flags=neighbor`, file], { input: Buffer.from(g) });
  assert.equal(r.status, 0, String(r.stderr));
  return file;
};
// (a light sheet turned `deg` on a dark, textured desk; a grain fine enough to count as ground at a tenth of the frame)
const sheet = (deg, { top = 0.3 * H } = {}) => field((x, y) => { const t = Math.tan((deg * Math.PI) / 180), e = top + (x - W / 2) * t; return y > e && y < e + 0.4 * H && x > 20 && x < W - 20 ? 220 : 30 + ((x * 7 + y * 13) % 3); });
// (lines of glyph-like strokes: 3 px bars every 9 px, 18 px tall, the last bar on the frame's right edge or 40 px short of it)
const words = (toEdge) => field((x, y) => { const line = y > 600 && y < 760 && (y - 600) % 40 < 18, end = toEdge ? W : W - 40; return x > 300 && x < end && line && (W - 1 - x) % 9 < 3 ? 40 : 230; });

test("the stills' own pixels: a sheet at rest at a slant, words cut by the frame and empty ground, each with where; a kept one said as kept", { timeout: 60000 }, () => {
  const dir = tmp("still-tells");
  const stills = [0, 0.8, 1.6].map((t) => ({ file: png(dir, `frame-at-${t}s.png`, sheet(1.3)), t }));
  const lines = fc.stillTells(stills, { beat: "b1" });
  const tilted = lines.find((l) => l.startsWith("TILTED")) || lines.join(" | ");
  assert.match(tilted, /^TILTED 0, 0\.8, 1\.6 s: a long straight edge [^\n]*rests turned 1\.[2-4], /, lines.join("\n"));
  assert.match(tilted, /\(or keep it: in out\/beats\/b1\/notes\.md, kept TILTED: "<20\+ characters quoted from ask\.md or out\/chosen\.md>": why\)$/);
  assert.match(lines.find((l) => l.startsWith("EMPTY-PLACE")) || "", /^EMPTY-PLACE 0, 0\.8, 1\.6 s: the top 2\d% of the frame has nothing placed in it \(limit 25%/);
  assert.ok(!lines.some((l) => l.startsWith("EDGE-WORDS")), "no words, none cut");
  // (square to the frame, or turned only in one still between moves: no tilt)
  assert.ok(!fc.stillTells([0, 1].map((t) => ({ file: png(dir, `square-${t}.png`, sheet(0)), t }))).some((l) => l.startsWith("TILTED")));
  assert.ok(!fc.stillTells([[0, 0], [1, 2], [2, 0]].map(([t, d]) => ({ file: png(dir, `toss-${t}.png`, sheet(d)), t }))).some((l) => l.startsWith("TILTED")));
  const cut = fc.stillTells([{ file: png(dir, "cut-9.5s.png", words(true)), t: 9.5 }]).find((l) => l.startsWith("EDGE-WORDS"));
  assert.match(cut, /^EDGE-WORDS 9\.5 s: [^\n]*\(cut-9\.5s\.png: right edge y 1\d{3}-1\d{3} \(4 lines\)\)/);
  assert.ok(!fc.stillTells([{ file: png(dir, "whole.png", words(false)), t: 1 }]).some((l) => l.startsWith("EDGE-WORDS")), "lines ending inside the frame are whole");
  // (kept by a line quoting the owner's ask, never by a bare word)
  const ctx = { clauses: ["lay the screenshot on the desk at a slant like a real print"], chosen: "" };
  const excuse = (notes) => (code) => fc.holdReason(notes, ctx, `kept ${code}`);
  const kept = fc.stillTells(stills, { beat: "b1", excuse: excuse('- kept TILTED: "the screenshot on the desk at a slant": the owner asked for it') });
  assert.ok(kept.includes("kept TILTED (the judges see it, the owner's ask, clause 1): \"the screenshot on the desk at a slant\": the owner asked for it"), kept.join("\n"));
  assert.ok(fc.stillTells(stills, { excuse: excuse('kept TILTED: "slant": fine') }).some((l) => l.startsWith("TILTED")), "a quote under 20 characters keeps nothing");
});

// (a blurred full-bleed backdrop: luma that drifts, never a sharp step; a sharp picture, its pixels stepping at random)
const blurred = (x, y) => 70 + Math.round(40 * Math.sin(x / 45) * Math.cos(y / 60));
const sharp = (x, y) => (x * 37 + y * 91) % 251;

test("EMPTY-PLACE: a band with nothing sharp placed in it, a blurred backdrop or a glow counted as empty and the caption band as no picture; a picture run to the edge fills it", { timeout: 60000 }, () => {
  // (reel 53ca9a's stills, the owner's "bottom half empty": the blur-blind dead measure read their foot 0.00-0.19, under
  // EMPTY-GROUND's 20%; this one reads new-releases 0, 1.6, 4.2 s at 44, 34, 31% and cfo-call 0 s at 38%)
  const dir = tmp("still-place");
  const strip = (x, y) => (y >= 300 && y < 450 ? sharp(x, y) : blurred(x, y));
  const foot = fc.stillTells([{ file: png(dir, "strip.png", field(strip)), t: 1.6 }]).find((l) => l.startsWith("EMPTY-PLACE") && / the bottom /.test(l));
  assert.match(foot || "", /^EMPTY-PLACE 1\.6 s: the bottom [4-6]\d% of the frame has nothing placed in it \(limit 25%; flat ground, a gradient, a glow or a blurred backdrop is no picture, nor the caption band\)/);
  const toEdge = (x, y) => ((y >= 300 && y < 450) || y >= 500 ? sharp(x, y) : blurred(x, y));
  assert.ok(!fc.stillTells([{ file: png(dir, "edge.png", field(toEdge)), t: 1.6 }]).some((l) => / the bottom /.test(l)), "a picture run down to the frame's foot");
  assert.ok(!fc.stillTells([{ file: png(dir, "full.png", field(sharp)), t: 0 }]).some((l) => l.startsWith("EMPTY-PLACE")), "a sharp full-bleed picture");
});

test("hfguard still: a page read that did not run leads the lines with its reason, the stills' tells follow, and a kept one cites the owner's ask", { timeout: 60000 }, () => {
  const job = tmp("still-run"), ws = path.join(job, "agent-pdoom");
  fs.mkdirSync(path.join(ws, "hf", "b1"), { recursive: true });
  fs.writeFileSync(path.join(ws, "hf", "b1", "index.html"), '<!doctype html><html><head></head><body><div data-composition-id="main" data-duration="2"></div></body></html>');
  fs.writeFileSync(path.join(job, "ask.md"), "Lay the screenshot on the desk at a slant like a real print.\n");
  const spawn = (bin, a, o) => {
    if (a[1] === "browser") return { status: 0, stdout: process.execPath };
    if (/hf-tweens\.js$/.test(a[0])) return { status: 1, stdout: "", stderr: "Waiting failed: 15000ms exceeded\n" };
    if (a[1] === "snapshot") { const to = a[a.indexOf("-o") + 1]; fs.mkdirSync(to, { recursive: true }); for (const [i, t] of [0, 0.8, 1.6].entries()) fs.copyFileSync(png(job, `s${i}.png`, sheet(1.3)), path.join(to, `frame-0${i}-at-${t}s.png`)); return { status: 0, stdout: "", stderr: "" }; }
    return spawnSync(bin, a, o);
  };
  const out = hf.run(["still", "b1", "--at", "0.8,1.6"], { workspace: ws, spawn }).out.split("\n");
  assert.match(out[1], /^hfguard: b1 CHECKS-SKIPPED: type, crop and overlap checks did NOT run: Waiting failed: 15000ms exceeded\./, out.join("\n"));
  assert.ok(out.some((l) => /^hfguard: b1 TILTED 0, 0\.8, 1\.6 s: /.test(l)), out.join("\n"));
  fs.mkdirSync(path.join(ws, "out", "beats", "b1"), { recursive: true });
  fs.writeFileSync(path.join(ws, "out", "beats", "b1", "notes.md"), '- kept TILTED: "the screenshot on the desk at a slant": the owner asked for a print on a desk\n');
  const kept = hf.run(["still", "b1", "--at", "0.8,1.6"], { workspace: ws, spawn }).out;
  assert.match(kept, /^hfguard: b1 kept TILTED \(the judges see it, the owner's ask, clause 1\): "the screenshot on the desk at a slant": the owner asked/m, kept);
  assert.doesNotMatch(kept, /^hfguard: b1 TILTED/m);
});

test("a page's words that leave and come back, or stand on another beat too, are a REPEAT-TEXT with both times", () => {
  const { repeatNotes } = require("../lib/util/hf-tweens");
  const lines = repeatNotes([{ text: "Glyn Dewis (youtube.com)", from: 0.3, to: 1.67 }, { text: "Glyn Dewis (youtube.com)", from: 6, to: 7 }, { text: "AI", from: 0, to: 9 }, { text: "fine words here", from: 1, to: 2 }], [{ beat: "b3-box", texts: [{ text: "glyn dewis  (youtube.com)", from: 8.8, to: 9.3 }] }]);
  assert.deepEqual(lines, ['REPEAT-TEXT 0.30-1.67 s: "Glyn Dewis (youtube.com)" comes back at 6.00-7.00 s and also stands on b3-box (8.80-9.30 s): the same words on screen again read as a template (a source chip on every beat); show them once, where they matter']);
  assert.deepEqual(repeatNotes([{ text: "typed on line", from: 0, to: 1 }, { text: "typed on line", from: 1.1, to: 2 }]), [], "a run broken for a frame is one showing");
});

test("the guard's URL refusal quotes what matched with its file:line; file: is a URL only as one; help prints the usage", () => {
  assert.equal(hf.bannedIn("const CUES = { file: 3.835, open: 0 };"), null, "a cue named for a narration word");
  for (const t of ['<img src="file:///C:/x.png">', "a = 'file://host/x'", "background: url( file:x.png )", '<a href="file:x">']) assert.equal(hf.bannedIn(t)?.what, "a file URL", t);
  const ws = tmp("hf-banned"), beat = path.join(ws, "hf", "b1");
  fs.mkdirSync(beat, { recursive: true });
  fs.writeFileSync(path.join(beat, "index.html"), '<!doctype html><html><head></head><body>\n<script>\nconst CUES = { file: 3.8 };\nconst x = "https://example.com/a.png";\n</script></body></html>');
  assert.throws(() => hf.checkBeat(ws, "b1"), (e) => /hf\/b1\/index\.html:4: a URL in "const x = "https:\/\/example\.com\/a\.png";/.test(e.message) && !/file/.test(e.message));
  const r = spawnSync(process.execPath, [path.join(__dirname, "../lib/util/hfguard.js"), "help"], { encoding: "utf8" });
  assert.equal(r.status, 0, r.stderr);
  assert.match(r.stdout, /^usage: node hfguard\.js render <beat> \| still <beat> --at [^\n]*\| catalog \[<words>\] \| add <block> <beat>/);
  assert.doesNotMatch(`${r.stdout}${r.stderr}`, /refused/);
});
