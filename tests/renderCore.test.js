// The render core: a real render of a lit 3D set over a drawn 2D ground. The tone curve touches only what the
// set's lit materials drew (the `lit` pass): the ground keeps its hex to the byte, and a purple product under a white
// key keeps its hue (PBR Neutral); the same set path-traced (Tracer) comes out lit, not empty. And the
// 2D lens (Cam2D defocus) and the render's degrade order, without a browser.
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

const bun = () => require("../lib/opus").resolveBin("bun");
const skip = !(hasBun && hasChrome && hasEngine && hasFfmpeg) && "needs bun, Google Chrome, ffmpeg, the engine's install (npm run engine:install)";
const render = (ws, args) => runTree(bun(), ["scripts/render.ts", ...args], { cwd: ws, timeoutMs: 280000, env: filmEngine.renderEnv() });

const SCENE = (trace, flat = false) => `import * as THREE from 'three';
import { Scene, type Frame } from '../engine/scene';
import { Layer2D } from '../engine/gl';
import { Stage, World${trace ? ', Tracer' : ''} } from '../engine/stage';
import { W, H } from '../format';
export default class Lit extends Scene {
  private layer = new Layer2D();
  private st = new Stage({ fov: 30 });
  private w = new World(this.st, { light: 'studio', key: [1, 1, 1], fill: [1, 1, 1], rim: [1, 1, 1] });
  ${trace ? 'private trace: Tracer | null = null;' : ''}
  override async init() {
    const ball = new THREE.Mesh(new THREE.SphereGeometry(1, 64, 32), new THREE.MeshStandardMaterial({ color: new THREE.Color('#A855F7'), roughness: 0.35 }));
    this.w.add(ball);
    this.st.look([0, 0, 6], [0, 0, 0]);
    ${trace ? 'this.trace = await Tracer.make(this.ctx.renderer, this.st, { samples: 64 });' : ''}
  }
  override render(f: Frame, out: THREE.WebGLRenderTarget) {
    if (this.layer.stale(0)) { this.layer.clear('#E8D8B0'); this.layer.upload(); }
    this.ctx.comp.draw(this.ctx.renderer, this.layer.texture, out);
    ${flat ? '' : `this.st.render(this.ctx.renderer, out${trace ? ', { trace: this.trace! }' : ''});`}
  }
}
`;

function workspace(name, source) {
  const ws = path.join(tmp(name), "agent-pdoom");
  filmEngine.prepareEngine(ws);
  filmEngine.writeEngineData(ws, { seconds: 1 });
  fs.writeFileSync(path.join(ws, "src/scenes/lit.ts"), source);
  const tl = path.join(ws, "src/timeline.ts");
  fs.writeFileSync(tl, fs.readFileSync(tl, "utf8").replace(/return \[[^\n]*\n/, "return [E('lit', 'lit', 0, au.duration)];\n"));
  // (a quarter frame renders sooner)
  const file = path.join(ws, "src/format.ts"), q = (v) => Math.round(v / 4);
  const vals = { W: 270, H: 480, SAFE: `{ left: ${q(90)}, right: ${q(930)}, top: ${q(250)}, bottom: ${q(1340)} }`, CAPTIONS: `{ top: ${q(1180)}, bottom: ${q(1340)} }` };
  let src = fs.readFileSync(file, "utf8");
  for (const [k, v] of Object.entries(vals)) src = src.replace(new RegExp(`^export const ${k} = .*;$`, "m"), `export const ${k} = ${v};`);
  fs.writeFileSync(file, src);
  return ws;
}

const px = (png, x, y, s = 6) => [...ffmpegBytes(["-i", png, "-vf", `crop=${s}:${s}:${x}:${y},scale=1:1:flags=area,format=rgb24`, "-f", "rawvideo", "-"])];
const hue = (rgb) => require("../lib/brandKit").hslOf(`#${rgb.map((v) => v.toString(16).padStart(2, "0")).join("")}`)[0];

/** The ground as the film's grade leaves it with no set drawn over it: what the lit-only tone curve must not change. */
let flatGround = null;
async function groundAlone() {
  if (flatGround) return flatGround;
  const ws = workspace("render-core-flat", SCENE(false, true));
  const r = await render(ws, ["stills", "--t", "0.5", "--samples", "4", "--out", "out/s"]);
  filmEngine.stopEngineServers(ws);
  assert.equal(r.status, 0, r.out.slice(-2000));
  return (flatGround = px(path.join(ws, "out/s/f_0000.50.png"), 10, 10));
}

test("render core: the tone curve is for lit surfaces only (the 2D ground keeps its hex) and keeps a purple product's hue", { skip, timeout: 300000 }, async () => {
  const want = await groundAlone();
  const ws = workspace("render-core-tone", SCENE(false));
  const r = await render(ws, ["stills", "--t", "0.5", "--samples", "4", "--out", "out/s"]);
  filmEngine.stopEngineServers(ws);
  assert.equal(r.status, 0, r.out.slice(-2000));
  const png = path.join(ws, "out/s/f_0000.50.png");
  const ground = px(png, 10, 10);
  // (within 3 levels: the ball's bloom reaches the corner; the curve on the ground would take its blue down by about 8)
  assert.ok(ground.every((v, i) => Math.abs(v - want[i]) <= 3), `the ground keeps its colour under the set's tone curve: ${ground} vs ${want}`);
  // (the ball's lit face, up and left of its centre toward the key)
  const ball = px(png, 120, 220, 10);
  assert.ok(Math.max(...ball) > 90, `the ball is lit: ${ball}`);
  assert.ok(Math.abs(hue(ball) - hue([0xa8, 0x55, 0xf7])) < 12, `the ball keeps the purple's hue (${hue(ball).toFixed(0)} vs ${hue([0xa8, 0x55, 0xf7]).toFixed(0)}): ${ball}`);
});

test("render core: the same set path-traced (Tracer) renders lit over the ground", { skip, timeout: 300000 }, async () => {
  const want = await groundAlone();
  const ws = workspace("render-core-trace", SCENE(true));
  const r = await render(ws, ["stills", "--t", "0.5", "--samples", "4", "--out", "out/s"]);
  filmEngine.stopEngineServers(ws);
  assert.equal(r.status, 0, r.out.slice(-2000));
  const png = path.join(ws, "out/s/f_0000.50.png");
  const ground = px(png, 10, 10), ball = px(png, 120, 220, 10);
  assert.ok(ground.every((v, i) => Math.abs(v - want[i]) <= 5), `the ground shows through around the traced set: ${ground} vs ${want}`);
  assert.ok(Math.max(...ball) > 60 && Math.abs(hue(ball) - hue([0xa8, 0x55, 0xf7])) < 20, `the traced ball is lit purple: ${ball}`);
});

test("render core: a 2D camera's lens blurs each layer by its depth and racks focus (Cam2D defocus)", { skip: !(hasBun && hasEngine) && "needs bun and the engine's install", timeout: 60000 }, () => {
  const probe = `const { Cam2D } = await import('./src/engine/graphics/cam2d.ts');
const k = [{ t: 0, x: 540, y: 960, z: 1 }];
const still = new Cam2D(k, { lens: { aperture: 12, focus: 1 } });
const rack = new Cam2D(k, { lens: { aperture: 12, focus: [{ t: 0, depth: 1 }, { t: 2, depth: 1.5, move: 1 }] } });
const none = new Cam2D(k);
console.log(JSON.stringify({ sheet: still.defocus(0, 1), near: still.defocus(0, 1.5), far: still.defocus(0, 0.5), farther: still.defocus(0, 0.25), before: rack.defocus(0.5, 1.5), mid: rack.defocus(1.5, 1.5), after: rack.defocus(2.5, 1.5), sheetAfter: rack.defocus(2.5, 1), none: none.defocus(0, 2), lensed: [still.lensed, none.lensed] }));`;
  const r = spawnSync(bun(), ["-e", probe], { cwd: path.join(__dirname, "..", "engine"), encoding: "utf8", timeout: 50000, windowsHide: true });
  assert.equal(r.status, 0, r.stderr);
  const o = JSON.parse(r.stdout.trim().split("\n").pop());
  assert.equal(o.sheet, 0, "the focused layer is sharp");
  assert.ok(o.near > 0 && o.far > 0 && o.farther > o.far && o.farther < 12, `blur grows away from focus, far toward the aperture: ${JSON.stringify(o)}`);
  assert.ok(o.before > o.mid && o.mid > o.after && o.after === 0 && o.sheetAfter > 0, `a rack moves the sharp plane: ${JSON.stringify(o)}`);
  assert.deepEqual([o.none, o.lensed], [0, [true, false]]);
});

test("render core: a lit gradient's facts reach the review (filmCheck.fieldNotes): a rainbow, a centred source, no spill, a band", () => {
  const { fieldNotes } = require("../lib/filmCheck");
  const ev = (o) => ({ motionEvents: [{ k: "field", t: 3.4, scene: "glow", hueFamilies: 1, centred: false, spill: 0.4, ditheredStep: 1, ...o }] });
  assert.deepEqual(fieldNotes(ev({})), [], "a clean field says nothing");
  const [n] = fieldNotes(ev({ hueFamilies: 4, centred: true, spill: 0, ditheredStep: 9 }));
  assert.match(n, /^3 s: the lit gradient in \[glow\] has 4 unrelated hue families \(a rainbow\), its light on the frame's exact centre, no spill onto the ground under it, an 8-bit step 9 px wide/);
  assert.deepEqual(fieldNotes({}), []);
});
