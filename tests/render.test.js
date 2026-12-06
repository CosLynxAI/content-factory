require("./_env"); // isolated even when run on its own
// The film engine's renderer (engine/scripts/render.ts) run for real on small, short films: what it writes, never
// how its source reads.
const test = require("node:test");
const assert = require("node:assert/strict");
const fs = require("node:fs");
const path = require("node:path");
const filmEngine = require("../lib/filmEngine");
const { runTree } = require("../lib/util/proc");
const { ffmpegBytes } = require("../lib/util/media");
const { tmp, hasBun, hasChrome, hasEngine, hasFfmpeg } = require("./_fixtures");

const bun = () => require("../lib/opus").resolveBin("bun");
const skip = !(hasBun && hasChrome && hasEngine && hasFfmpeg) && "needs bun, Google Chrome, ffmpeg, the engine's install (npm run engine:install)";

/** A fresh copy of the engine whose film of `seconds` is one entry, `id`, playing the scene `source`. */
function workspace(name, seconds, id, source) {
  const ws = path.join(tmp(name), "agent-pdoom");
  filmEngine.prepareEngine(ws);
  filmEngine.writeEngineData(ws, { seconds });
  fs.writeFileSync(path.join(ws, `src/scenes/${id}.ts`), source);
  const tl = path.join(ws, "src/timeline.ts");
  fs.writeFileSync(tl, fs.readFileSync(tl, "utf8").replace(/return \[[^\n]*\n/, `return [E('${id}', '${id}', 0, au.duration)];\n`));
  return ws;
}

/** The workspace's frame at a quarter of 9:16 (270x480), its zones with it: a smaller frame renders sooner. */
function quarter(ws) {
  const file = path.join(ws, "src/format.ts"), q = (v) => Math.round(v / 4);
  const vals = { W: 270, H: 480, SAFE: `{ left: ${q(90)}, right: ${q(930)}, top: ${q(250)}, bottom: ${q(1340)} }`, CAPTIONS: `{ top: ${q(1366)}, bottom: ${q(1496)} }` };
  let src = fs.readFileSync(file, "utf8");
  for (const [k, v] of Object.entries(vals)) src = src.replace(new RegExp(`^export const ${k} = .*;$`, "m"), `export const ${k} = ${v};`);
  fs.writeFileSync(file, src);
}

/** A scene that paints a flat ground every frame (a frame of its own colour each, `tick` a square moving with it). */
const TICK = "import type * as THREE from 'three';\nimport { Scene, type Frame } from '../engine/scene';\nimport { Layer2D } from '../engine/gl';\nimport { frameIdx } from '../engine/util';\nexport default class Tick extends Scene {\n  private layer = new Layer2D();\n  override render(f: Frame, out: THREE.WebGLRenderTarget) {\n    const n = frameIdx(f.t);\n    if (this.layer.stale(n)) { this.layer.clear('#202830'); this.layer.ctx.fillStyle = '#e8d8b0'; this.layer.ctx.fillRect(20 + n * 6, 100 + (n % 7) * 15, 55, 55); this.layer.upload(); }\n    this.ctx.comp.draw(this.ctx.renderer, this.layer.texture, out);\n  }\n}\n";

const render = (ws, args, env = {}) => runTree(bun(), ["scripts/render.ts", ...args], { cwd: ws, timeoutMs: 240000, env: { ...filmEngine.renderEnv(), ...env } });

test("render: the sidecar of a two-page render holds each page's type, reading time, legibility and motion once, in order; its data lines stay out of the log", { skip, timeout: 300000 }, async () => {
  // a headline in the colour of its ground the whole film (big type, a contrast problem every page meets), a word up
  // for 0.2 s (too brief to read) and two entrances, the later one logged first by whichever page draws it
  const ws = workspace("render-sidecar", 2, "probe", `import type * as THREE from 'three';
import { Scene, type Frame } from '../engine/scene';
import { Layer2D } from '../engine/gl';
import { markType } from '../engine/legible';
import { logEnter } from '../engine/motionlog';
import { frameIdx } from '../engine/util';
export default class Probe extends Scene {
  private layer = new Layer2D();
  override render(f: Frame, out: THREE.WebGLRenderTarget) {
    const n = frameIdx(f.t);
    if (this.layer.stale(n)) { this.layer.clear('#202830'); this.layer.upload(); }
    this.ctx.comp.draw(this.ctx.renderer, this.layer.texture, out);
    markType({ text: 'OWNED HEADLINE', box: [120, 400, 900, 520], color: [0.015, 0.022, 0.028], family: 'Anybody-1000-900', kind: 'label', size: 110 });
    if (n >= 20 && n < 26) markType({ text: 'Blink', box: [200, 700, 500, 780], color: [0.9, 0.85, 0.7], family: 'Anybody-1000-900', kind: 'label', size: 72 });
    if (f.t >= 1.5) logEnter('late', 'fade', 1.4, 1.5);
    if (f.t >= 0.4) logEnter('early', 'pop', 0.3, 0.4);
  }
}
`);
  const r = await render(ws, ["video", "--samples", "1", "--workers", "2", "--chunk", "4", "--out", "out/probe.mp4"]);
  assert.equal(r.status, 0, r.out.slice(-2000));
  assert.match(r.out, /60 frames in [\d.]+s, 2 workers/);
  assert.match(r.out, /^gpu: .+ \(ANGLE [\w-]+\)$/m, "the log says which GPU and backend drew it");
  assert.doesNotMatch(r.out, /type-owned:|motion: \{/, "data for the sidecar, not lines of the log");
  const side = JSON.parse(fs.readFileSync(path.join(ws, "out/probe.mp4.json"), "utf8"));
  assert.deepEqual([side.from, side.to, side.frames, side.samples, side.draft], [0, 2, 60, 1, true]);
  assert.deepEqual(side.typeOwned, [0, 1], "each whole second big type owns, once, sorted");
  assert.deepEqual(side.typeCells, [{ text: "OWNED HEADLINE", scene: "probe", from: 0, to: 2, box: [120, 400, 900, 520], family: "Anybody-1000-900", size: 110, kind: "label" }], "a word up 0.2 s is no row; a row keeps its face, size and kind (the faces check)");
  assert.equal(side.legibility, side.legibilityNotes.length, "each problem counted once, whichever pages met it");
  assert.ok(side.legibilityNotes.some((l) => /^legibility: "OWNED HEADLINE" in \[probe\] at t=[\d.]+ .*contrast/.test(l)), side.legibilityNotes.join("\n"));
  assert.ok(side.legibilityNotes.some((l) => /^legibility: "Blink" in \[probe\] is up for 0\.20 s, from t=0\.67/.test(l)), "the runs of both pages measured together");
  assert.deepEqual(side.motionEvents.map((e) => [e.what, e.t, e.scene]), [["early", 0.4, "probe"], ["late", 1.5, "probe"]], "every page's events once, by time");
  assert.deepEqual(side.timeline, [{ id: "probe", start: 0, end: 2, scene: "probe.ts" }]);
  assert.deepEqual(side.handoffs, []);
});

test("render: the sidecar says which media the scenes drew and when, and which tiles jumped with no motion blur", { skip, timeout: 300000 }, async () => {
  // a picture drawn from 1 s and one only loaded; a square a frame-keyed layer jumps 160 px a frame (a strobe), then the same
  // square drawn at its sub-frame time (blurred: no strobe)
  const ws = workspace("render-media", 2, "probe", `import type * as THREE from 'three';
import { Scene, type Frame } from '../engine/scene';
import { Layer2D } from '../engine/gl';
import { frameIdx } from '../engine/util';
import { loadImage, drawMedia, type Media } from '../engine/media';
export default class Probe extends Scene {
  private layer = new Layer2D();
  private shown!: Media;
  override async init() { this.shown = await loadImage('media/shown.png'); await loadImage('media/loaded-only.png'); }
  override render(f: Frame, out: THREE.WebGLRenderTarget) {
    const k = f.t < 1 ? frameIdx(f.t) / 30 : this.layer.subframe(f.t);
    if (this.layer.stale(k)) { this.layer.clear('#202830'); this.layer.ctx.fillStyle = '#f0e8d0'; this.layer.ctx.fillRect(40 + k * 4800 % 700, 600, 200, 200); this.layer.upload(); }
    this.ctx.comp.draw(this.ctx.renderer, this.layer.texture, out);
    if (f.t >= 1) drawMedia(this.ctx.renderer, out, this.shown, { rect: [800, 1500, 200, 200] });
  }
}
`);
  for (const f of ["shown", "loaded-only"]) {
    fs.mkdirSync(path.join(ws, "public/media"), { recursive: true });
    const r = require("node:child_process").spawnSync("ffmpeg", ["-y", "-loglevel", "error", "-f", "lavfi", "-i", "color=c=red:s=64x64", "-frames:v", "1", path.join(ws, `public/media/${f}.png`)]);
    assert.equal(r.status, 0);
  }
  const r = await render(ws, ["video", "--samples", "auto", "--min-samples", "4", "--max-samples", "12", "--workers", "1", "--out", "out/probe.mp4"]);
  assert.equal(r.status, 0, r.out.slice(-2000));
  assert.doesNotMatch(r.out, /media-drawn:|media-loaded:|strobe: \d/, "data for the sidecar, not lines of the log");
  const side = JSON.parse(fs.readFileSync(path.join(ws, "out/probe.mp4.json"), "utf8"));
  assert.deepEqual(side.media.loaded, ["media/loaded-only.png", "media/shown.png"]);
  assert.deepEqual(side.media.drawn, { "media/shown.png": [1] }, "drawn from 1 s, the loaded-only picture never");
  assert.deepEqual(side.media.boxes, { "media/shown.png": [[1, 800, 1500, 200, 200]] }, "where it sat, once a second");
  assert.ok(side.strobe.length >= 1 && side.strobe[0].t < 1, `the frame-keyed square strobes in the first second: ${JSON.stringify(side.strobe)}`);
  assert.ok(side.strobe.every((s) => s.t < 1.05), `the sub-frame-timed square does not: ${JSON.stringify(side.strobe)}`);
});

test("render: a disk that fills under the encoder fails the render saying so, and nothing is left in out/", { skip, timeout: 300000 }, async () => {
  const ws = workspace("render-full", 1, "tick", TICK);
  quarter(ws);
  // an ffmpeg that says the disk is full and quits, first on the PATH
  const bin = tmp("full-ffmpeg");
  if (process.platform === "win32") fs.writeFileSync(path.join(bin, "ffmpeg.cmd"), "@echo off\r\necho No space left on device 1>&2\r\nexit /b 1\r\n");
  else fs.writeFileSync(path.join(bin, "ffmpeg"), "#!/bin/sh\necho 'No space left on device' >&2\nexit 1\n", { mode: 0o755 });
  const key = Object.keys(process.env).find((k) => k.toUpperCase() === "PATH") || "PATH";
  const r = await render(ws, ["video", "--samples", "1", "--out", "out/full.mp4"], { [key]: `${bin}${path.delimiter}${process.env[key]}` });
  assert.notEqual(r.status, 0);
  // (in the last lines, which a kit clip's refusal quotes: lib/kitClip.js render)
  assert.ok(String(r.out).trim().split(/\r?\n/).slice(-8).some((l) => l.startsWith("render-failed: the disk is full")), r.out.slice(-1500));
  assert.deepEqual(fs.readdirSync(path.join(ws, "out")).filter((f) => /^\.spool-|\.part\.mp4$|^\.render-|^full/.test(f)), [], "no spool, part file, pid file or film");
});

// (at the reel's own size: a scene laid out in a reel's px breaks in a frame a quarter of its size, which no reel has)
test("render: every example scene draws a still, with no scene error", { skip, timeout: 400000 }, async () => {
  const P = require("../lib/bench/plates");
  // each example's first plate that needs no fetched clip, no HyperFrames beat and no picture to cut out of
  const clips = P.loadClips(), seen = new Set(), plates = [];
  for (const p of P.loadPlates()) {
    if (seen.has(p.scene) || p.from || P.clipsOf([p], clips).length || typeof p.params?.html === "string") continue;
    seen.add(p.scene);
    plates.push({ ...p, at: [p.at[0]] });
  }
  plates.push({ id: "annotate-page", scene: "example-annotate", medium: "page", seconds: 3, at: [2], params: { image: "media/thread.png" }, what: "a post, annotated" });
  seen.add("example-annotate");
  const examples = fs.readdirSync(path.join(filmEngine.ENGINE_DIR, "src/scenes")).filter((f) => /^example-.+\.ts$/.test(f)).map((f) => f.slice(0, -3));
  // (matte, track and capability-track draw through the lift gate's clips, hyperframes through a HyperFrames render, matchcut and handoff only as the seam they cut in on: the next test renders hyperframes, matte and track on clips made there, the plates bench the rest)
  assert.deepEqual(examples.filter((e) => !seen.has(e)), ["example-capability-track", "example-handoff", "example-hyperframes", "example-matchcut", "example-matte", "example-track"]);
  const ws = path.join(tmp("render-smoke"), "agent-pdoom");
  filmEngine.prepareEngine(ws, { kit: null });
  fs.cpSync(P.MEDIA, path.join(ws, "public/media"), { recursive: true });
  const { spans, seconds } = P.layout(plates);
  filmEngine.writeEngineData(ws, { voice: P.voiceFor(plates), music: null, seconds, sceneCount: plates.length });
  fs.writeFileSync(path.join(ws, "src/timeline.ts"), P.timelineSource(plates));
  const shots = spans.map(({ plate, start }) => ({ id: plate.id, t: Math.round((start + plate.at[0]) * 100) / 100 }));
  // (a scene's error, kept wherever it falls in the log: a still of a scene that threw is painted red)
  const r = await runTree(bun(), ["scripts/render.ts", "stills", "--t", shots.map((s) => s.t).join(","), "--samples", "1", "--out", "out/smoke"], { cwd: ws, timeoutMs: 360000, env: filmEngine.renderEnv(), keep: /SCENE ERRORS|^\[[a-z0-9-]+\] \w*Error|scene \S+ (failed|render error)/ });
  filmEngine.stopEngineServers(ws);
  assert.equal(r.status, 0, r.out.slice(-2000));
  assert.deepEqual(r.kept, [], "no scene failed");
  for (const { id, t } of shots) {
    const png = path.join(ws, "out/smoke", `f_${t.toFixed(2).padStart(7, "0")}.png`);
    assert.ok(fs.existsSync(png), `${id}: its still`);
    // (a scene that drew nothing leaves one flat colour)
    const px = ffmpegBytes(["-i", png, "-vf", "scale=32:32,format=gray", "-f", "rawvideo", "-"]);
    assert.ok(Math.max(...px) - Math.min(...px) > 16, `${id}: a still of one flat grey`);
  }
});

// (the three the smoke run above leaves to the plates bench: a HyperFrames beat, a clip matte and a tracked surface,
// each drawn by the engine's own example scene, on clips made here so no fetch and no model is in the way)
test("render: a HyperFrames beat, a clip matte, a tracked surface and a Lottie draw through the engine's example scenes: no scene error, a still that is not flat, the beat's red and the Lottie's purple on screen", { skip: skip || !fs.existsSync(path.join(filmEngine.ENGINE_DIR, "..", "node_modules", "hyperframes")) && "needs the hyperframes package (npm install)", timeout: 600000 }, async () => {
  const P = require("../lib/bench/plates");
  const manifest = P.loadPlates();
  const pick = (id) => { const p = manifest.find((x) => x.id === id); return { ...p, at: [p.at[0]] }; };
  const beat = { id: "hf-probe", scene: "example-hyperframes", medium: "type", seconds: 0.6, at: [0.3], what: "a beat", params: { html: `<!doctype html>
<html><head><meta charset="utf-8"><link rel="stylesheet" href="vendor/hfkit.css"><script src="vendor/gsap.min.js"></script><script src="vendor/hfkit.js"></script>
<style>#box { position: absolute; left: 140px; top: 600px; width: 800px; height: 500px; background: #ff1a1a; } #blk { position: absolute; left: 140px; top: 200px; width: 300px; height: 200px; background: #1aff1a; }</style></head>
<body><div id="root" data-composition-id="main" data-start="0" data-duration="0.8" data-width="1080" data-height="1920">
  <div class="hf-ground"></div><div id="box"></div><div id="blk"></div>
</div>
<script>const tl = HF.timeline(0.8); tl.from("#box", { scale: 0.8, duration: 0.3 }, 0); HF.defocus("#blk", { at: 0, dur: 0.2, blur: 14 }); HF.done(); window.__timelines["main"] = tl;</script></body></html>` } };
  // (and a Lottie, the vendored player drawing its frame for the film's time onto a plane in space: a tile in the brand's purple)
  const lottie = { id: "lottie-probe", scene: "example-uispace", medium: "screen", seconds: 1.5, at: [1.2], what: "a Lottie plane", params: { planes: [{ lottie: "media/brand-spin.json", width: 1.7 }], dof: 0, ground: "#E7E8EC" } };
  const plates = [beat, pick("matte"), pick("track"), lottie];
  const ws = path.join(tmp("render-hf-matte-track"), "agent-pdoom");
  filmEngine.prepareEngine(ws, { kit: null });
  // the clips: 12 frames each, the matte's cut (a white disc, alpha) with the measures the lift gate writes, the track's quad
  const media = path.join(ws, "public/media"), at = (...p) => path.join(media, ...p);
  const ff = (...a) => { const r = require("node:child_process").spawnSync("ffmpeg", ["-y", "-loglevel", "error", ...a]); assert.equal(r.status, 0, String(r.stderr)); };
  for (const d of ["talk", "talk.matte", "laptop"]) fs.mkdirSync(at(d), { recursive: true });
  for (const d of ["talk", "laptop"]) { ff("-f", "lavfi", "-i", "testsrc2=s=360x480:r=30", "-frames:v", "12", "-q:v", "2", at(d, "%04d.jpg")); fs.writeFileSync(at(d, "fps.txt"), "30"); }
  ff("-f", "lavfi", "-i", "nullsrc=s=360x480,format=rgba,geq=r='255':g='255':b='255':a='if(lt(hypot(X-180,Y-240),120),255,0)'", "-frames:v", "12", at("talk.matte", "%04d.png"));
  fs.writeFileSync(at("talk.matte", "fps.txt"), "30");
  const ring = Array.from({ length: 24 }, (_, i) => [Math.round(180 + 120 * Math.cos((i / 24) * 2 * Math.PI)), Math.round(240 + 120 * Math.sin((i / 24) * 2 * Math.PI))]);
  fs.writeFileSync(at("talk.matte.json"), JSON.stringify({ fps: 30, step: 1, per: Array.from({ length: 12 }, () => ({ box: [60, 120, 300, 360], centre: [180, 240], area: 0.26, outline: ring, touches: [] })) }));
  fs.writeFileSync(at("laptop.screen.track.json"), JSON.stringify({ fps: 30, width: 360, height: 480, frames: Array.from({ length: 12 }, (_, i) => ({ quad: [[60 + i, 80], [300 + i, 80], [300 + i, 260], [60 + i, 260]], held: false })) }));
  // (the beat, rendered through the film agent's own gate, then played by its name)
  const beats = P.renderBeats(ws, plates);
  fs.copyFileSync(path.join(P.MEDIA, "brand-spin.json"), at("brand-spin.json"));
  assert.deepEqual(beats.map((b) => b.error), [null, null, null, null], "the beat rendered through the gate");
  const run = plates.map((p, i) => ({ ...p, params: beats[i].params }));
  const { spans, seconds } = P.layout(run);
  filmEngine.writeEngineData(ws, { voice: P.voiceFor(run), music: null, seconds, sceneCount: run.length });
  fs.writeFileSync(path.join(ws, "src/timeline.ts"), P.timelineSource(run));
  const shots = spans.map(({ plate, start }) => ({ id: plate.id, t: Math.round((start + plate.at[0]) * 100) / 100 }));
  const r = await runTree(bun(), ["scripts/render.ts", "stills", "--t", shots.map((s) => s.t).join(","), "--samples", "1", "--out", "out/probe"], { cwd: ws, timeoutMs: 360000, env: filmEngine.renderEnv(), keep: /SCENE ERRORS|^\[[a-z0-9-]+\] \w*Error|scene \S+ (failed|render error)/ });
  filmEngine.stopEngineServers(ws);
  assert.equal(r.status, 0, r.out.slice(-2000));
  assert.deepEqual(r.kept, [], "no scene failed");
  for (const { id, t } of shots) {
    const png = path.join(ws, "out/probe", `f_${t.toFixed(2).padStart(7, "0")}.png`);
    assert.ok(fs.existsSync(png), `${id}: its still`);
    const px = ffmpegBytes(["-i", png, "-vf", "scale=32:32,format=gray", "-f", "rawvideo", "-"]);
    assert.ok(Math.max(...px) - Math.min(...px) > 16, `${id}: a still of one flat grey`);
  }
  // (the beat's red block, 800x500 of its 1080x1920 page, is on screen)
  const red = ffmpegBytes(["-i", path.join(ws, "out/probe", `f_${shots[0].t.toFixed(2).padStart(7, "0")}.png`), "-vf", "crop=200:200:440:860,scale=1:1:flags=area,format=rgb24", "-f", "rawvideo", "-"]);
  assert.ok(red[0] > 150 && red[1] < 90 && red[2] < 90, `the beat's red block: ${[...red]}`);
  // (the rack focus: the green block is held sharp and a blurred copy faded over it, so by 0.3 s the sharp one is gone and the blur spills 8 px past its edge)
  const green = (x, y) => ffmpegBytes(["-i", path.join(ws, "out/probe", `f_${shots[0].t.toFixed(2).padStart(7, "0")}.png`), "-vf", `crop=6:6:${x}:${y},scale=1:1:flags=area,format=rgb24`, "-f", "rawvideo", "-"]);
  assert.ok(green(287, 297)[1] > 150, `the blurred block's middle is still green: ${[...green(287, 297)]}`);
  assert.ok(green(445, 297)[1] > 35, `the defocus spills past the block's edge, as a blur does and a sharp edge does not: ${[...green(445, 297)]}`);
  // (the Lottie's tile, #7C3AED, at the middle of the frame: blue over red over green)
  const tile = ffmpegBytes(["-i", path.join(ws, "out/probe", `f_${shots[3].t.toFixed(2).padStart(7, "0")}.png`), "-vf", "crop=60:60:510:930,scale=1:1:flags=area,format=rgb24", "-f", "rawvideo", "-"]);
  assert.ok(tile[2] > 150 && tile[2] > tile[0] + 40 && tile[0] > tile[1] + 40, `the Lottie's purple tile: ${[...tile]}`);
});
