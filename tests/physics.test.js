// Physics as a bake (engine/src/engine/physics.ts) and the new 3D sources (splats, USDZ). Its pure
// parts run under bun: a rigid-body bake is the same twice and reads between its steps, a body not yet let go is not
// drawn, a rope keeps its length and a let-go point falls, a packing ends with no two bubbles overlapping round a held
// hero, a track anchor holds through lost frames. Then real renders (where the engine runs): a frame of the card pour is
// the same seeked cold as after a playthrough (the AO's denoise noise seeded too), a USDZ written by three's exporter loads and draws, and a splat
// file (.splat) loads through Spark and draws its colour.
require("./_env"); // isolated even when run on its own
const test = require("node:test");
const assert = require("node:assert/strict");
const fs = require("node:fs");
const path = require("node:path");
const { spawnSync } = require("node:child_process");
const filmEngine = require("../lib/filmEngine");
const { runTree } = require("../lib/util/proc");
const { ffmpegBytes } = require("../lib/util/media");
const { tmp, hasBun, hasChrome, hasEngine, hasFfmpeg } = require("./_fixtures");

const ENGINE = path.join(__dirname, "..", "engine");
const bun = () => require("../lib/opus").resolveBin("bun");

const PROBE = String.raw`
import { physicsBake, verletBake, packBake, rope, trackAnchor } from './src/engine/physics.ts';
const out = {};
const spec = () => ({ bodies: Array.from({ length: 30 }, (_, i) => ({ shape: 'box', size: [0.036, 0.078, 0.002], at: [Math.sin(i) * 0.1, 0.4 + i * 0.03, Math.cos(i) * 0.1], rot: [i, i * 0.5, 0], spin: [3, 1, 2], drop: i * 0.02, density: 600 })), seconds: 1.5 });
const [a, b] = [await physicsBake(spec()), await physicsBake(spec())];
out.same = a.data.length === b.data.length && a.data.every((v, i) => v === b.data[i]);
out.steps = a.steps;
const mid = a.at(0.5 + 0.5 / 120, 3), s0 = a.at(0.5, 3), s1 = a.at(0.5 + 1 / 120, 3);
out.between = Math.abs(mid[1] - (s0[1] + s1[1]) / 2) < 1e-4;
out.unit = Math.abs(Math.hypot(mid[3], mid[4], mid[5], mid[6]) - 1) < 1e-5;
out.landed = a.at(1.5, 0)[1] < 0.05;
out.born = a.born[10];
const r = verletBake({ parts: [rope([0, 1, 0], [0.5, 1, 0], 10)], seconds: 2 });
const seg = []; const p = new Float32Array(3), q = new Float32Array(3);
for (let k = 0; k < 10; k++) { r.at(2, k, p); r.at(2, k + 1, q); seg.push(Math.hypot(p[0] - q[0], p[1] - q[1])); }
out.rope = { len: seg.reduce((x, y) => x + y, 0), pin: Array.from(r.at(2, 0)), hangs: r.at(2, 10)[1] < 0.6 };
const part = rope([0, 1, 0], [0, 0.5, 0], 4); part.points[0].release = 0.5;
const cut = verletBake({ parts: [part], seconds: 1 });
out.cut = { held: cut.at(0.4, 0)[1], fell: cut.at(1, 0)[1] };
const items = Array.from({ length: 20 }, (_, i) => (i ? { r: 20 + (i % 5) * 6 } : { r: 60, at: [500, 500], pin: true }));
const pk = packBake(items, { center: [500, 500], seconds: 4, from: 400 });
let worst = 0;
for (let i = 0; i < 20; i++) for (let j = i + 1; j < 20; j++) { const u = pk.at(4, i), v = pk.at(4, j); worst = Math.max(worst, items[i].r + items[j].r - Math.hypot(u[0] - v[0], u[1] - v[1])); }
out.pack = { overlap: worst, hero: Array.from(pk.at(4, 0)), spread: Math.max(...items.map((_, i) => Math.hypot(pk.at(4, i)[0] - 500, pk.at(4, i)[1] - 500))) };
const tr = trackAnchor({ fps: 10, px: [[0, 0], [10, 0], null, [30, 0]] }, ([x, y]) => [x, y, 0]);
out.track = [tr(0.05)[0], tr(0.2)[0], tr(0.25)[0], tr(0.3)[0]];
console.log(JSON.stringify(out));
`;

test("physics: a rigid bake is the same twice and reads between steps; ropes keep their length, a released pin falls; a packing has no overlaps; a track holds through lost frames", { skip: !(hasBun && hasEngine) && "needs bun and the engine's install", timeout: 120000 }, () => {
  const r = spawnSync(bun(), ["-e", PROBE], { cwd: ENGINE, encoding: "utf8", windowsHide: true, timeout: 110000 });
  assert.equal(r.status, 0, r.stderr);
  const o = JSON.parse(r.stdout.trim().split("\n").pop());
  assert.ok(o.same, "the bake is a pure function of its input: two bakes are the same to the bit");
  assert.equal(o.steps, 180, "120 steps a second for 1.5 s");
  assert.ok(o.between && o.unit, "a sub-frame between two steps reads between them, its rotation a unit quaternion");
  assert.ok(o.landed, "the first card is on the floor by 1.5 s");
  assert.equal(o.born, 0.2, "each body's release second is kept, so it is not drawn before it");
  assert.ok(Math.abs(o.rope.len - 0.5) < 0.02, `the rope keeps its 0.5 length: ${o.rope.len}`);
  assert.deepEqual(o.rope.pin, [0, 1, 0], "its pinned end stays on its anchor");
  assert.ok(o.rope.hangs, "its free end has swung down");
  assert.equal(o.cut.held, 1, "a pinned point holds until its release");
  assert.ok(o.cut.fell < 0.5, `then falls: ${o.cut.fell}`);
  assert.ok(o.pack.overlap < 3, `no two bubbles overlap by more than 3 px: ${o.pack.overlap}`);
  assert.deepEqual(o.pack.hero, [500, 500], "the held hero stays where it was put");
  assert.ok(o.pack.spread < 300, `the rest have packed round it: ${o.pack.spread}`);
  assert.deepEqual(o.track, [5, 10, 20, 30], "a track anchor interpolates its frames and holds the last found one through a lost frame");
});

const skip = !(hasBun && hasChrome && hasEngine && hasFfmpeg) && "needs bun, Google Chrome, ffmpeg, the engine's install (npm run engine:install)";
const render = (ws, args) => runTree(bun(), ["scripts/render.ts", ...args], { cwd: ws, timeoutMs: 280000, env: filmEngine.renderEnv() });

/** A fresh engine copy whose 1 s film plays scene `file` (an example, or `source` written as src/scenes/probe.ts) with `params`, at a quarter of 9:16. */
function workspace(name, scene, params = {}, source = null) {
  const ws = path.join(tmp(name), "agent-pdoom");
  filmEngine.prepareEngine(ws);
  filmEngine.writeEngineData(ws, { seconds: 2 });
  if (source) fs.writeFileSync(path.join(ws, "src/scenes/probe.ts"), source);
  const tl = path.join(ws, "src/timeline.ts");
  fs.writeFileSync(tl, fs.readFileSync(tl, "utf8").replace(/return \[[^\n]*\n/, `return [E('probe', '${scene}', 0, au.duration, { params: ${JSON.stringify(params)} })];\n`));
  const file = path.join(ws, "src/format.ts"), q = (v) => Math.round(v / 4);
  const vals = { W: 270, H: 480, SAFE: `{ left: ${q(90)}, right: ${q(930)}, top: ${q(250)}, bottom: ${q(1340)} }`, CAPTIONS: `{ top: ${q(1180)}, bottom: ${q(1340)} }` };
  let src = fs.readFileSync(file, "utf8");
  for (const [k, v] of Object.entries(vals)) src = src.replace(new RegExp(`^export const ${k} = .*;$`, "m"), `export const ${k} = ${v};`);
  fs.writeFileSync(file, src);
  fs.mkdirSync(path.join(ws, "public/media"), { recursive: true });
  return ws;
}
const rgb = (png) => ffmpegBytes(["-i", png, "-f", "rawvideo", "-pix_fmt", "rgb24", "-"], { timeoutMs: 60000 });

test("render: a frame of the card pour is the same seeked cold as after a playthrough: the bake is read, never stepped", { skip, timeout: 600000 }, async () => {
  const ws = workspace("physics-pour", "example-capability-physics", { show: "pour", count: 60, images: ["media/a.png"] });
  // (one picture the atlas cuts its faces from: a red and blue card)
  const png = path.join(ws, "public/media/a.png");
  ffmpegBytes(["-f", "lavfi", "-i", "testsrc2=s=180x320", "-frames:v", "1", "-y", png], { timeoutMs: 60000 });
  const through = await render(ws, ["stills", "--t", "0.4,0.8,1.1", "--samples", "2", "--out", "out/through"]);
  assert.equal(through.status, 0, through.out.slice(-2000));
  const cold = await render(ws, ["stills", "--t", "1.1", "--samples", "2", "--out", "out/cold"]);
  assert.equal(cold.status, 0, cold.out.slice(-2000));
  const a = rgb(path.join(ws, "out/through/f_0001.10.png")), b = rgb(path.join(ws, "out/cold/f_0001.10.png"));
  let worst = 0, lit = 0;
  for (let i = 0; i < a.length; i++) { worst = Math.max(worst, Math.abs(a[i] - b[i])); if (i % 3 === 0 && a[i] > 150) lit++; }
  assert.equal(worst, 0, "the frame at 1.1 s is the same after a playthrough as seeked cold");
  assert.ok(lit > 500, `the cards are drawn: ${lit} bright px`);
});

// A knot in red written as a USDZ by three's own exporter (under bun, in the engine), loaded by loadModel and drawn lit.
const USDZ = String.raw`
import * as THREE from 'three';
import { USDZExporter } from 'three/examples/jsm/exporters/USDZExporter.js';
const s = new THREE.Scene();
s.add(new THREE.Mesh(new THREE.TorusKnotGeometry(1, 0.35, 160, 24), new THREE.MeshStandardMaterial({ color: '#E0402A', roughness: 0.4 })));
await Bun.write(process.argv[process.argv.length - 1], await new USDZExporter().parseAsync(s));
`;
const MODEL = `import * as THREE from 'three';
import { Scene, type Frame } from '../engine/scene';
import { clearRT } from '../engine/gl';
import { Stage, World } from '../engine/stage';
import { loadModel } from '../engine/realModel';
import { Splat } from '../engine/splat';
export default class Probe extends Scene {
  private st = new Stage({ fov: 30 });
  private w = new World(this.st, { light: 'studio' });
  private splat: Splat | null = null;
  override async init() {
    if (this.ctx.params.model) this.w.add(await loadModel(this.ctx.params.model, this.ctx.renderer));
    else this.splat = await Splat.load(this.ctx.renderer, this.ctx.params.splat);
    this.st.look([0, 0, 7], [0, 0, 0]);
  }
  override async prepare() { await this.splat?.sort(this.st.cam); }
  override render(f: Frame, out: THREE.WebGLRenderTarget) {
    clearRT(this.ctx.renderer, out, [0, 0, 0]);
    this.st.render(this.ctx.renderer, out);
    this.splat?.render(this.ctx.renderer, out, this.st.cam);
    return { bloom: 0, grain: 0, vignette: 0 };
  }
}
`;
/** The share of a frame's px that are red (r over twice g and b) and lit. */
const reds = (png) => { const px = rgb(png); let n = 0; for (let i = 0; i < px.length; i += 3) if (px[i] > 60 && px[i] > 2 * px[i + 1] && px[i] > 2 * px[i + 2]) n++; return n / (px.length / 3); };

test("render: a USDZ loads through loadModel and is drawn lit; a .splat file loads through Spark and draws its splats", { skip, timeout: 600000 }, async () => {
  const ws = workspace("physics-usdz", "probe", { model: "media/knot.usdz" }, MODEL);
  const w = spawnSync(bun(), ["-e", USDZ, path.join(ws, "public/media/knot.usdz")], { cwd: ENGINE, encoding: "utf8", windowsHide: true, timeout: 60000 });
  assert.equal(w.status, 0, w.stderr);
  const r = await render(ws, ["stills", "--t", "0.5", "--samples", "1", "--out", "out/usdz"]);
  assert.equal(r.status, 0, r.out.slice(-2000));
  const usdz = reds(path.join(ws, "out/usdz/f_0000.50.png"));
  assert.ok(usdz > 0.05, `the red knot covers ${(usdz * 100).toFixed(1)}% of the frame`);

  // a ball of 4000 red splats in the antimatter .splat layout (32 bytes each: position, scale as float32; rgba, rotation as bytes)
  const n = 4000, buf = Buffer.alloc(n * 32);
  for (let i = 0; i < n; i++) {
    const u = (i * 0.618034) % 1, v = i / n, th = 2 * Math.PI * u, ph = Math.acos(1 - 2 * v), o = i * 32;
    [Math.sin(ph) * Math.cos(th), Math.cos(ph), Math.sin(ph) * Math.sin(th), 0.08, 0.08, 0.08].forEach((x, k) => buf.writeFloatLE(x, o + 4 * k));
    buf.set([230, 40, 30, 255, 255, 128, 128, 128], o + 24);
  }
  const tl = path.join(ws, "src/timeline.ts");
  fs.writeFileSync(path.join(ws, "public/media/ball.splat"), buf);
  fs.writeFileSync(tl, fs.readFileSync(tl, "utf8").replace('{"model":"media/knot.usdz"}', '{"splat":"media/ball.splat"}'));
  const s = await render(ws, ["stills", "--t", "0.5", "--samples", "1", "--out", "out/splat"]);
  assert.equal(s.status, 0, s.out.slice(-2000));
  const splat = reds(path.join(ws, "out/splat/f_0000.50.png"));
  assert.ok(splat > 0.03, `the red splat ball covers ${(splat * 100).toFixed(1)}% of the frame`);
});
