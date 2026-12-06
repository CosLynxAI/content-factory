require("./_env"); // isolated even when run on its own
// The renderer's motion (engine/src/engine/engine.ts, post.ts, scripts/render.ts) run for real on a small film: a hit's
// shake, zoom and roll are read at every motion-blur sub-frame, so its frame is smeared along the hit's direction;
// a frame is a pure function of time (a cold frame equals the same frame after a playthrough); an entry's shutter
// angle reaches the sidecar and a narrower shutter is not held to the strobe check.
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
const render = (ws, args) => runTree(bun(), ["scripts/render.ts", ...args], { cwd: ws, timeoutMs: 240000, env: { ...filmEngine.renderEnv() } });

/** A fresh copy of the engine whose film of `seconds` plays `entries` ([id, start, end, extra]) of the one scene `source`. */
function workspace(name, seconds, entries, source) {
  const ws = path.join(tmp(name), "agent-pdoom");
  filmEngine.prepareEngine(ws);
  filmEngine.writeEngineData(ws, { seconds });
  fs.writeFileSync(path.join(ws, "src/scenes/probe.ts"), source);
  const tl = path.join(ws, "src/timeline.ts");
  const list = entries.map(([id, a, b, extra]) => `E('${id}', 'probe', ${a}, ${b}${extra ? `, ${extra}` : ""})`).join(", ");
  fs.writeFileSync(tl, fs.readFileSync(tl, "utf8").replace(/return \[[^\n]*\n/, `return [${list}];\n`));
  return ws;
}

/** The workspace's frame at a quarter of 9:16 (270x480), its zones with it: a smaller frame renders sooner. */
function quarter(ws) {
  const file = path.join(ws, "src/format.ts"), q = (v) => Math.round(v / 4);
  const vals = { W: 270, H: 480, SAFE: `{ left: ${q(90)}, right: ${q(930)}, top: ${q(250)}, bottom: ${q(1340)} }`, CAPTIONS: `{ top: ${q(1180)}, bottom: ${q(1340)} }` };
  let src = fs.readFileSync(file, "utf8");
  for (const [k, v] of Object.entries(vals)) src = src.replace(new RegExp(`^export const ${k} = .*;$`, "m"), `export const ${k} = ${v};`);
  fs.writeFileSync(file, src);
}

// A bright half-plane on a dark ground, the contact at 0.5 s: a 40 px kick along x, with its roll and punch, returned as the
// scene's post (the engine reads it at every sub-frame of the shutter).
const HIT = `import type * as THREE from 'three';
import { Scene, type Frame } from '../engine/scene';
import { Layer2D } from '../engine/gl';
import { impact } from '../engine/util';
import { W, H } from '../format';
export default class Probe extends Scene {
  private layer = new Layer2D(W, H, undefined, { still: true });
  override render(f: Frame, out: THREE.WebGLRenderTarget) {
    if (this.layer.stale(0)) { this.layer.clear('#101418'); this.layer.ctx.fillStyle = '#f0e8d0'; this.layer.ctx.fillRect(W / 2, 0, W / 2, H); this.layer.upload(); }
    this.ctx.comp.draw(this.ctx.renderer, this.layer.texture, out);
    return { ...impact(f.t, 0.5, { px: 40, dir: 0, roll: 0.5 }), bloom: 0, grain: 0, vignette: 0 };
  }
}
`;

/** The grey values of row `y` of a PNG, `w` px wide. */
const row = (png, w, y) => [...ffmpegBytes(["-i", png, "-vf", "format=gray", "-f", "rawvideo", "-"], { timeoutMs: 60000 }).subarray(y * w, (y + 1) * w)];
/** How many px of a row are neither the dark side nor the light one (the 10-90% of its range): an edge's width. */
const edgeWidth = (r) => { const lo = Math.min(...r), hi = Math.max(...r); return r.filter((v) => v > lo + 0.1 * (hi - lo) && v < lo + 0.9 * (hi - lo)).length; };

test("render: a hit's frame is smeared along its direction, and a cold frame equals the same frame after a playthrough", { skip, timeout: 400000 }, async () => {
  const ws = workspace("render-hit", 1, [["probe", 0, 1]], HIT);
  quarter(ws);
  const through = await render(ws, ["stills", "--t", "0.3,0.5,0.52", "--samples", "12", "--out", "out/through"]);
  assert.equal(through.status, 0, through.out.slice(-2000));
  const cold = await render(ws, ["stills", "--t", "0.52", "--samples", "12", "--out", "out/cold"]);
  assert.equal(cold.status, 0, cold.out.slice(-2000));
  const [still, hit] = ["0.30", "0.52"].map((t) => path.join(ws, "out/through", `f_000${t}.png`));
  const a = row(still, 270, 240), b = row(hit, 270, 240);
  assert.ok(edgeWidth(a) <= 3, `before the hit the edge is sharp: ${edgeWidth(a)} px wide`);
  assert.ok(edgeWidth(b) >= edgeWidth(a) + 2, `on the hit's frame the edge is smeared along x: ${edgeWidth(b)} px against ${edgeWidth(a)} (today's single read at the frame's time would leave it sharp: 0 px of spread)`);
  const seq = ffmpegBytes(["-i", hit, "-f", "rawvideo", "-pix_fmt", "rgb24", "-"], { timeoutMs: 60000 });
  const one = ffmpegBytes(["-i", path.join(ws, "out/cold", "f_0000.52.png"), "-f", "rawvideo", "-pix_fmt", "rgb24", "-"], { timeoutMs: 60000 });
  assert.equal(seq.length, one.length);
  let worst = 0;
  for (let i = 0; i < seq.length; i++) worst = Math.max(worst, Math.abs(seq[i] - one[i]));
  assert.equal(worst, 0, "the frame at 0.52 s is the same after a playthrough as seeked cold: a pure function of film time");
});

// A square a frame-keyed layer moves 160 px a frame: a strobe when the shutter is the film's (180 degrees), not checked when
// the entry's shutter is a staccato 90.
const STROBE = `import type * as THREE from 'three';
import { Scene, type Frame } from '../engine/scene';
import { Layer2D } from '../engine/gl';
import { frameIdx } from '../engine/util';
export default class Probe extends Scene {
  private layer = new Layer2D();
  override render(f: Frame, out: THREE.WebGLRenderTarget) {
    const k = frameIdx(f.t) / 30;
    if (this.layer.stale(k)) { this.layer.clear('#202830'); this.layer.ctx.fillStyle = '#f0e8d0'; this.layer.ctx.fillRect(40 + k * 4800 % 700, 600, 200, 200); this.layer.upload(); }
    this.ctx.comp.draw(this.ctx.renderer, this.layer.texture, out);
  }
}
`;

test("render: an entry's shutter angle is written to the sidecar, and the strobe check skips a shutter under 144 degrees", { skip, timeout: 400000 }, async () => {
  const ws = workspace("render-shutter", 2, [["wide", 0, 1], ["staccato", 1, 2, "{ shutter: 90 }"]], STROBE);
  const r = await render(ws, ["video", "--samples", "auto", "--min-samples", "4", "--max-samples", "12", "--workers", "1", "--out", "out/probe.mp4"]);
  assert.equal(r.status, 0, r.out.slice(-2000));
  const side = JSON.parse(fs.readFileSync(path.join(ws, "out/probe.mp4.json"), "utf8"));
  assert.deepEqual(side.timeline.map((e) => [e.id, e.shutter]), [["wide", undefined], ["staccato", 90]], "the entry that names a shutter carries it");
  assert.ok(side.strobe.some((s) => s.t < 1), `the frame-keyed square strobes at the film's shutter: ${JSON.stringify(side.strobe)}`);
  assert.ok(side.strobe.every((s) => s.t < 1.05), `and its steps are intended at 90 degrees: ${JSON.stringify(side.strobe)}`);
});

// Three marks a layer draws at its sub-frame time (layer.at(f)), each moving 1200 px/s: a rect, a path made anew each
// sub-frame and a gradient's hard stop. A drawing's print (gl.ts) must tell every sub-frame's drawing apart, a path and a
// gradient by what they were made from, or the layer would be uploaded once and each mark would stand sharp.
const MOVERS = `import type * as THREE from 'three';
import { Scene, type Frame } from '../engine/scene';
import { Layer2D } from '../engine/gl';
import { W } from '../format';
export default class Probe extends Scene {
  // (each mark on a layer of its own: a drawing that only one of them changes)
  private rect = new Layer2D(); private path = new Layer2D(); private grad = new Layer2D();
  override render(f: Frame, out: THREE.WebGLRenderTarget) {
    const t = this.rect.at(f), x = 20 + t * 1200;
    // (the first on the ground's colour, the others clear over it)
    const draw = (l: Layer2D, mark: (c: CanvasRenderingContext2D) => void) => {
      if (l.stale(t)) { l.clear(l === this.rect ? '#101418' : undefined); l.ctx.fillStyle = '#f0e8d0'; mark(l.ctx); l.upload(); }
      this.ctx.comp.draw(this.ctx.renderer, l.texture, out);
    };
    draw(this.rect, (c) => c.fillRect(x, 60, 300, 60));
    draw(this.path, (c) => { const p = new Path2D(); p.rect(x, 200, 300, 60); c.fill(p); });
    draw(this.grad, (c) => { const g = c.createLinearGradient(0, 0, W, 0); g.addColorStop(0, 'rgba(0,0,0,0)'); g.addColorStop(x / W, 'rgba(0,0,0,0)'); g.addColorStop(Math.min(1, x / W + 0.001), '#f0e8d0'); g.addColorStop(1, '#f0e8d0'); c.fillStyle = g; c.fillRect(0, 340, W, 60); });
    return { bloom: 0, grain: 0, vignette: 0 };
  }
}
`;

test("render: a layer drawn at its sub-frame times is uploaded for each different drawing, a new path or gradient known by its content", { skip, timeout: 400000 }, async () => {
  const ws = workspace("render-print", 1, [["probe", 0, 1]], MOVERS);
  quarter(ws);
  const r = await render(ws, ["stills", "--t", "0.1", "--samples", "12", "--out", "out/print"]);
  assert.equal(r.status, 0, r.out.slice(-2000));
  const png = path.join(ws, "out/print", "f_0000.10.png");
  for (const [what, y] of [["rect", 90], ["path", 230], ["gradient", 370]]) {
    const w = edgeWidth(row(png, 270, y));
    assert.ok(w >= 4, `the ${what}'s edge is smeared over the sub-frames: ${w} px`);
  }
});
