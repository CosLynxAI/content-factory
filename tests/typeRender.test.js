require("./_env"); // isolated even when run on its own
// Slow type drifts glide, never step: a free plate, rendered for real, of three lines of the claim face set with
// Canvas2D fillText, one drifting 3 px/s across, one 3 px/s down and one creeping 3% a second (Cam2D's creep), read
// frame by frame at one sample a frame (no motion blur to hide a step). Each line's ink centroid must move every frame
// and each step must stay within 0.5x-1.5x the line's mean step: Chromium snapping glyphs to whole pixels would hold
// the line still for frames, then jump.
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

const DRIFT = `import type * as THREE from 'three';
import { Scene, type Frame } from '../engine/scene';
import { Layer2D } from '../engine/gl';
import { TYPE, font } from '../engine/type';
export default class Probe extends Scene {
  private layer = new Layer2D();
  override render(f: Frame, out: THREE.WebGLRenderTarget) {
    const t = this.layer.at(f);
    if (this.layer.stale(t)) {
      const c = this.layer.ctx;
      this.layer.clear('#101418');
      c.fillStyle = '#f0e8d0'; c.font = font(TYPE.claim, 96); c.textBaseline = 'alphabetic';
      c.fillText('Drift across', 100 + 3 * t, 400);
      c.fillText('Drift down', 100, 760 + 3 * t);
      c.save(); c.translate(300, 1200); c.scale(1 + 0.03 * t, 1 + 0.03 * t); c.fillText('Creep in', 0, 0); c.restore();
      this.layer.upload();
    }
    this.ctx.comp.draw(this.ctx.renderer, this.layer.texture, out);
    return { bloom: 0, grain: 0, vignette: 0, ca: 0 };
  }
}
`;

const W = 1080, H = 1920, N = 12, T0 = 1;

/** The ink centroid (x, y) of rows y0..y1 of a grey frame, weighted by how much brighter than the ground each pixel is. */
function centroid(px, y0, y1) {
  let sw = 0, sx = 0, sy = 0;
  for (let y = y0; y < y1; y++) for (let x = 0; x < W; x++) {
    const v = Math.max(0, px[y * W + x] - 30);
    sw += v; sx += v * x; sy += v * y;
  }
  return [sx / sw, sy / sw];
}

test("type: a 3 px/s drift and a 3%/s creep glide, a step every frame within 0.5x-1.5x the mean", { skip, timeout: 400000 }, async () => {
  const ws = path.join(tmp("type-drift"), "agent-pdoom");
  filmEngine.prepareEngine(ws);
  filmEngine.writeEngineData(ws, { seconds: 2 });
  fs.writeFileSync(path.join(ws, "src/scenes/probe.ts"), DRIFT);
  const tl = path.join(ws, "src/timeline.ts");
  fs.writeFileSync(tl, fs.readFileSync(tl, "utf8").replace(/return \[[^\n]*\n/, "return [E('probe', 'probe', 0, 2)];\n"));
  const times = Array.from({ length: N }, (_, i) => (T0 + i / 30).toFixed(4));
  const r = await runTree(bun(), ["scripts/render.ts", "stills", "--t", times.join(","), "--samples", "1", "--raw", "--out", "out/drift"], { cwd: ws, timeoutMs: 300000, env: filmEngine.renderEnv() });
  assert.equal(r.status, 0, r.out.slice(-2000));
  const files = fs.readdirSync(path.join(ws, "out/drift")).filter((f) => f.endsWith(".png")).sort();
  assert.equal(files.length, N, files.join(","));
  const reads = files.map((f) => {
    const px = ffmpegBytes(["-i", path.join(ws, "out/drift", f), "-vf", "format=gray", "-f", "rawvideo", "-"], { timeoutMs: 60000 });
    return { across: centroid(px, 300, 440)[0], down: centroid(px, 640, 800)[1], creep: centroid(px, 1080, 1240)[0] };
  });
  for (const k of ["across", "down", "creep"]) {
    const steps = reads.slice(1).map((v, i) => v[k] - reads[i][k]), mean = steps.reduce((a, b) => a + b, 0) / steps.length;
    const line = `${k}: steps ${steps.map((s) => s.toFixed(3)).join(" ")} (mean ${mean.toFixed(3)} px)`;
    console.log(line);
    assert.ok(mean > 0.05, line);
    for (const s of steps) assert.ok(s >= 0.5 * mean && s <= 1.5 * mean, `a step outside 0.5x-1.5x the mean: ${line}`);
  }
});

// Words on planes stay sharp on a push-in: a WordPlane the camera pushes in on from 8 units to 0.6, its cap
// filling most of the frame at the end; fitted to the camera's path (WordPlane.fit) its letters' edges stay a pixel or two
// wide, where the same plane rasterised once at its default size is stretched about 12x and its edges smear.
const PLANE = (fit) => `import type * as THREE from 'three';
import { Scene, type Frame } from '../engine/scene';
import { Stage } from '../engine/stage';
import { Shots } from '../engine/shots';
import { WordPlane } from '../engine/words';
import { TYPE } from '../engine/type';
export default class Probe extends Scene {
  private st = new Stage({ fov: 30 });
  private word = new WordPlane('HIH', TYPE.claim, { cap: 0.16, ax: 0.5, ay: 0.5, shadow: 0, outline: 0 });
  private cam = new Shots([{ t: 0, pos: [0, 0, 8], at: [0, 0, 0] }, { t: 0.9, pos: [0, 0, 0.35], at: [0, 0, 0], move: 0.9 }], { creep: 0 });
  override async init() {
    this.word.set({ prog: 1, done: 1, rest: [1, 1, 1] });
    this.st.scene.add(this.word.mesh);
    ${fit ? "this.st.scene.updateMatrixWorld(true); console.log('texCap', this.word.fit(this.cam, 0, 1));" : ""}
  }
  override render(f: Frame, out: THREE.WebGLRenderTarget) { this.cam.apply(this.st, f); this.st.render(this.ctx.renderer, out); return { bloom: 0, grain: 0, vignette: 0, ca: 0 }; }
}
`;

/** The mean width of a row's edges: its pixels between 10% and 90% of its range, over how many times it crosses the middle. */
function edgeWidth(row) {
  const lo = Math.min(...row), hi = Math.max(...row), mid = (lo + hi) / 2;
  const between = row.filter((v) => v > lo + 0.1 * (hi - lo) && v < lo + 0.9 * (hi - lo)).length;
  let cross = 0;
  for (let i = 1; i < row.length; i++) if ((row[i - 1] < mid) !== (row[i] < mid)) cross++;
  return between / Math.max(1, cross);
}

test("type: a word on a plane fitted to the camera's path stays sharp at the end of a push-in", { skip, timeout: 400000 }, async () => {
  const ws = path.join(tmp("type-plane"), "agent-pdoom");
  filmEngine.prepareEngine(ws);
  filmEngine.writeEngineData(ws, { seconds: 2 });
  fs.writeFileSync(path.join(ws, "src/scenes/fit.ts"), PLANE(true));
  fs.writeFileSync(path.join(ws, "src/scenes/raw.ts"), PLANE(false));
  const tl = path.join(ws, "src/timeline.ts");
  fs.writeFileSync(tl, fs.readFileSync(tl, "utf8").replace(/return \[[^\n]*\n/, "return [E('fit', 'fit', 0, 1), E('raw', 'raw', 1, 2)];\n"));
  const r = await runTree(bun(), ["scripts/render.ts", "stills", "--t", "0.95,1.95", "--samples", "1", "--raw", "--out", "out/plane"], { cwd: ws, timeoutMs: 300000, env: filmEngine.renderEnv() });
  assert.equal(r.status, 0, r.out.slice(-2000));
  const [fit, raw] = fs.readdirSync(path.join(ws, "out/plane")).filter((f) => f.endsWith(".png")).sort().map((f) => {
    const px = ffmpegBytes(["-i", path.join(ws, "out/plane", f), "-vf", "format=gray", "-f", "rawvideo", "-"], { timeoutMs: 60000 });
    return edgeWidth([...px.subarray((H / 2) * W, (H / 2 + 1) * W)]);
  });
  console.log(`edge width at the push's end: fitted ${fit.toFixed(2)} px, rasterised once ${raw.toFixed(2)} px`);
  assert.ok(fit <= 2.5, `the fitted plane's edges are sharp: ${fit.toFixed(2)} px`);
  assert.ok(raw >= fit + 2, `the plane rasterised once smears: ${raw.toFixed(2)} px against ${fit.toFixed(2)}`);
});

// A tracked line drawn inside save() glides as it is set (Chrome reads letterSpacing as '' after save(), so the run
// canvas once drew it untracked, wider than its measured box, its last glyphs cut: "Written," as "Writter."). The same
// line, off the pixel grid (the glide's run canvas) and with a gradient fill (the browser's own fillText), must ink the
// same columns.
const TRACKED = `import type * as THREE from 'three';
import { Scene, type Frame } from '../engine/scene';
import { Layer2D } from '../engine/gl';
import { TYPE, font } from '../engine/type';
export default class Probe extends Scene {
  private layer = new Layer2D();
  override render(f: Frame, out: THREE.WebGLRenderTarget) {
    const c = this.layer.ctx;
    this.layer.clear('#101418');
    const line = (y: number, fill: string | CanvasGradient) => {
      c.font = font(TYPE.claim, 80); c.letterSpacing = '-6px'; c.textBaseline = 'alphabetic';
      c.save(); c.fillStyle = fill; c.fillText('Written, not typed', 100.37, y); c.restore();
    };
    const g = c.createLinearGradient(0, 0, 1080, 0); g.addColorStop(0, '#f0e8d0'); g.addColorStop(1, '#f0e8d0');
    line(500, '#f0e8d0'); line(900, g);
    this.layer.upload();
    this.ctx.comp.draw(this.ctx.renderer, this.layer.texture, out);
    return { bloom: 0, grain: 0, vignette: 0, ca: 0 };
  }
}
`;

test("type: a tracked line set inside save() glides as the browser draws it, every glyph whole (Written, not Writter.)", { skip, timeout: 400000 }, async () => {
  const ws = path.join(tmp("type-tracked"), "agent-pdoom");
  filmEngine.prepareEngine(ws);
  filmEngine.writeEngineData(ws, { seconds: 1 });
  fs.writeFileSync(path.join(ws, "src/scenes/probe.ts"), TRACKED);
  const tl = path.join(ws, "src/timeline.ts");
  fs.writeFileSync(tl, fs.readFileSync(tl, "utf8").replace(/return \[[^\n]*\n/, "return [E('probe', 'probe', 0, 1)];\n"));
  const r = await runTree(bun(), ["scripts/render.ts", "stills", "--t", "0.5", "--samples", "1", "--raw", "--out", "out/tracked"], { cwd: ws, timeoutMs: 300000, env: filmEngine.renderEnv() });
  assert.equal(r.status, 0, r.out.slice(-2000));
  const [f] = fs.readdirSync(path.join(ws, "out/tracked")).filter((x) => x.endsWith(".png"));
  const px = ffmpegBytes(["-i", path.join(ws, "out/tracked", f), "-vf", "format=gray", "-f", "rawvideo", "-"], { timeoutMs: 60000 });
  // each line's ink by column, its baseline 500 or 900 (the cap 90 px above, the comma's tail 40 below)
  const columns = (base) => Array.from({ length: W }, (_, x) => { let s = 0; for (let y = base - 110; y < base + 45; y++) s += Math.max(0, px[y * W + x] - 30); return s; });
  const glided = columns(500), drawn = columns(900);
  const total = drawn.reduce((a, b) => a + b, 0), off = glided.reduce((a, v, x) => a + Math.abs(v - drawn[x]), 0) / total;
  const right = (cols) => cols.findLastIndex((v) => v > 0);
  console.log(`tracked line: ${(off * 100).toFixed(1)}% of its ink in other columns, right edge ${right(glided)} vs ${right(drawn)} px`);
  assert.ok(total > 0, "the line is drawn");
  assert.ok(off < 0.1, `the glided line inks the drawn one's columns: ${(off * 100).toFixed(1)}% elsewhere`);
  assert.ok(Math.abs(right(glided) - right(drawn)) <= 2, `the same right edge: ${right(glided)} vs ${right(drawn)}`);
});
