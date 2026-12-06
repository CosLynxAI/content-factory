require("./_env"); // isolated even when run on its own
// The GPU particle core (engine/src/engine/particles.ts) run for real on a small film: a particle under gravity lands
// where the closed form puts it (the shader's sums are the physics), one on a leg lands on its slot, and a burst with
// drag, the curl flow and trails is a pure function of film time: a frame seeked cold equals the same frame
// after a playthrough. Swarm's CPU mirror and its plan are tested in kitCount.test.js.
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

const W = 270, H = 480;
function workspace(name, source) {
  const ws = path.join(tmp(name), "agent-pdoom");
  filmEngine.prepareEngine(ws);
  filmEngine.writeEngineData(ws, { seconds: 1 });
  fs.writeFileSync(path.join(ws, "src/scenes/probe.ts"), source);
  const tl = path.join(ws, "src/timeline.ts");
  fs.writeFileSync(tl, fs.readFileSync(tl, "utf8").replace(/return \[[^\n]*\n/, "return [E('probe', 'probe', 0, 1)];\n"));
  // (a quarter of 9:16: a smaller frame renders sooner)
  const file = path.join(ws, "src/format.ts"), q = (v) => Math.round(v / 4);
  let src = fs.readFileSync(file, "utf8");
  const vals = { W, H, SAFE: `{ left: ${q(90)}, right: ${q(930)}, top: ${q(250)}, bottom: ${q(1340)} }`, CAPTIONS: `{ top: ${q(1180)}, bottom: ${q(1340)} }` };
  for (const [k, v] of Object.entries(vals)) src = src.replace(new RegExp(`^export const ${k} = .*;$`, "m"), `export const ${k} = ${v};`);
  fs.writeFileSync(file, src);
  return ws;
}

// one particle falling (p0 40,60; v0 200,0; gravity 0,400: at 0.5 s it is at 140,110) and one flying a leg into 200,400
// (landed by 0.4 s), white dots on black; then a burst of 400 with drag, the curl flow and trails, drawn apart.
const PROBE = (burst) => `import type * as THREE from 'three';
import { Scene, type Frame } from '../engine/scene';
import { clearRT } from '../engine/gl';
import { Particles, emit } from '../engine/particles';
export default class Probe extends Scene {
  private a = new Particles([
    { p0: [40, 60, 0], v0: [200, 0, 0], birth: 0, look: { size: 6, color: [1, 1, 1] } },
    { p0: [20, 20, 0], look: { size: 6, color: [1, 1, 1] }, legs: [{ to: [200, 400, 0], at: 0.1, dur: 0.3, curl: 0.3, size: 6, color: [1, 1, 1] }] },
  ], { forces: { gravity: [0, 400, 0] }, trail: false });
  private b = new Particles(emit({ n: 400, seed: 3, from: [135, 240, 0], at: 0.2, over: 0.1, speed: [100, 500], life: [0.5, 1.5], size: [2, 5], color: [[1, 0.6, 0.2], [0.3, 0.6, 1]] }),
    { sprite: 'tri', blend: 'add', forces: { drag: 2, gravity: [0, 200, 0], curl: { amp: 20, scale: 0.02, speed: 0.5 } }, life: { size: [1, 0.3], fade: [0.05, 0.4], color: [1, 1, 1] }, trail: { dt: 1 / 30, alpha: 0.4, min: 2 } });
  override render(f: Frame, out: THREE.WebGLRenderTarget) {
    clearRT(this.ctx.renderer, out, [0, 0, 0], 1);
    ${burst ? "this.b.render(this.ctx.renderer, out, f.t);" : "this.a.render(this.ctx.renderer, out, f.t);"}
    return { bloom: 0, grain: 0, vignette: 0, ca: 0 };
  }
}
`;

/** The rgb bytes of a PNG. */
const rgb = (png) => ffmpegBytes(["-i", png, "-f", "rawvideo", "-pix_fmt", "rgb24", "-"], { timeoutMs: 60000 });
/** The centroid of the bright pixels inside a box [x0, y0, x1, y1]. */
function centroid(px, [x0, y0, x1, y1]) {
  let sx = 0, sy = 0, n = 0;
  for (let y = y0; y < y1; y++) for (let x = x0; x < x1; x++) { const v = px[(y * W + x) * 3]; if (v > 60) { sx += x * v; sy += y * v; n += v; } }
  return n ? [sx / n + 0.5, sy / n + 0.5] : null;
}

test("particles: the shader's closed form puts a falling particle where the physics does, and a leg lands on its slot", { skip, timeout: 400000 }, async () => {
  const ws = workspace("particles-place", PROBE(false));
  const r = await render(ws, ["stills", "--t", "0.5", "--samples", "1", "--raw", "--out", "out/a"]);
  assert.equal(r.status, 0, r.out.slice(-2000));
  const px = rgb(path.join(ws, "out/a", "f_0000.50.png"));
  const fall = centroid(px, [100, 70, 180, 150]), leg = centroid(px, [170, 370, 230, 430]);
  assert.ok(fall && Math.hypot(fall[0] - 140, fall[1] - 110) < 1, `the falling particle at 140,110: ${fall}`);
  assert.ok(leg && Math.hypot(leg[0] - 200, leg[1] - 400) < 1, `the landed particle on its slot 200,400: ${leg}`);
});

test("particles: a burst under drag, the flow and trails is a pure function of film time (a cold frame equals it after a playthrough)", { skip, timeout: 400000 }, async () => {
  const ws = workspace("particles-seek", PROBE(true));
  const through = await render(ws, ["stills", "--t", "0.3,0.5,0.62", "--samples", "8", "--out", "out/through"]);
  assert.equal(through.status, 0, through.out.slice(-2000));
  const cold = await render(ws, ["stills", "--t", "0.62", "--samples", "8", "--out", "out/cold"]);
  assert.equal(cold.status, 0, cold.out.slice(-2000));
  const a = rgb(path.join(ws, "out/through", "f_0000.62.png")), b = rgb(path.join(ws, "out/cold", "f_0000.62.png"));
  assert.equal(a.length, b.length);
  let worst = 0, lit = 0;
  for (let i = 0; i < a.length; i++) { worst = Math.max(worst, Math.abs(a[i] - b[i])); if (a[i] > 40) lit++; }
  assert.ok(lit > 500, `the burst is on screen: ${lit} lit bytes`);
  assert.equal(worst, 0, "the frame at 0.62 s is the same after a playthrough as seeked cold");
});
