require("./_env"); // isolated even when run on its own
// The film segment's exit measures proven on real renders: one film made with every known-bad the measures name (an owner
// picture never drawn, one stock still in two beats, a grid of nine cells from two pictures, one ease on every move, a camera that
// never travels) and its good twin (each picture once, nine pieces, eases of many kinds, a camera moving between stations), both
// rendered by the engine at a quarter of 9:16, then read the way the exit reads them: the render's own media log, the pixel
// measure of its moves and the motion print against a gold film's camera.
const test = require("node:test");
const assert = require("node:assert/strict");
const fs = require("node:fs");
const path = require("node:path");
const { spawnSync } = require("node:child_process");
const filmEngine = require("../lib/filmEngine");
const { runTree } = require("../lib/util/proc");
const ledger = require("../lib/materialLedger");
const { easeNotes, motionNotes } = require("../lib/filmMeasure");
const breakdown = require("../lib/breakdown");
const motionPrint = require("../lib/motionPrint");
const shelf = require("../lib/shelf");
const { tmp, hasBun, hasChrome, hasEngine, hasFfmpeg } = require("./_fixtures");

const bun = () => require("../lib/opus").resolveBin("bun");
// (the gold film the camera is held to: a camera that never stops)
const GOLD = "gold-camera-never-stops";
const skip = (!(hasBun && hasChrome && hasEngine && hasFfmpeg) && "needs bun, Google Chrome, ffmpeg, the engine's install (npm run engine:install)")
  || (!shelf.motionOf(GOLD) && `needs ${GOLD}'s motion print in the library`);

const SECONDS = 20;
// One scene for both films and both beats: params { mode: 'bad' | 'good', beat: 'a' | 'b' }.
const SCENE = `import type * as THREE from 'three';
import { Scene, type Frame } from '../engine/scene';
import { Layer2D, W, H } from '../engine/gl';
import { loadImage, drawMedia, type Media } from '../engine/media';
const outCubic = (u: number) => 1 - (1 - u) ** 3;
const inCubic = (u: number) => u ** 3;
const spring = (u: number) => 1 - Math.exp(-6 * u) * Math.cos(11 * u);
const inOut = (u: number) => (u < 0.5 ? 4 * u ** 3 : 1 - (-2 * u + 2) ** 3 / 2);
const clamp = (u: number) => Math.max(0, Math.min(1, u));
export default class Proof extends Scene {
  private layer = new Layer2D();
  private pics = new Map<string, Media>();
  override async init() {
    // (the known-bad film never even loads the owner's picture: a loaded one counts as used, a scene may draw it itself)
    for (const n of [...(this.ctx.params.mode === 'good' ? ['own1'] : []), 'scout1', 'scout2', ...Array.from({ length: 9 }, (_, i) => 'piece' + (i + 1))]) this.pics.set(n, await loadImage('media/' + n + '.png'));
  }
  override render(f: Frame, out: THREE.WebGLRenderTarget) {
    const good = this.ctx.params.mode === 'good', b = this.ctx.params.beat === 'b';
    const t = f.t;
    // the camera: still, or a station every 2.5 s it travels to over 1.6 s
    let cx = 0, cy = 0;
    if (good) for (let k = 1; k <= Math.floor(t / 2.5); k++) { const u = inOut(clamp((t - k * 2.5) / 1.6)); cx += (k % 2 ? 90 : -60) * u; cy += (k % 3 ? 70 : -50) * u; }
    const c = this.layer.ctx;
    this.layer.clear('#1d2433');
    // (a sheet of tiles the camera moves over, each its own tone, so a move carries the whole frame somewhere new; the still
    // film's sheet is sparse, so its movers read on it)
    for (let j = Math.floor(-cy / 45) - 1; j * 45 + cy < H + 45; j++) for (let i = Math.floor(-cx / 45) - 1; i * 45 + cx < W + 45; i++) {
      const n = Math.abs((i * 73856093) ^ (j * 19349663));
      if (!good && n % 3) continue;
      c.fillStyle = ['#3a4a66', '#8a5a3a', '#2b3550', '#7d8db0', '#5d7a4a', '#a08a60'][n % 6]!;
      c.fillRect(i * 45 + cx, j * 45 + cy, 43, 43);
    }
    // the movers: a block lands every 0.7 s and holds 1.4 s
    for (let k = 0; k * 0.7 <= t; k++) {
      const age = t - k * 0.7;
      if (age > 2.1) continue;
      const u = clamp(age / 0.5), tx = 30 + (k % 4) * 55, ty = 60 + (k % 5) * 70;
      let x = tx, y = ty;
      if (!good) x = -60 + (tx + 60) * outCubic(u);
      else if (k % 4 === 0) x = W + 20 - (W + 20 - tx) * spring(u);
      else if (k % 4 === 1) y = -60 + (ty + 60) * inCubic(u);
      else if (k % 4 === 2) y = H + 20 - (H + 20 - ty) * spring(u);
      else x = -60 + (tx + 60) * inCubic(u);
      c.fillStyle = '#f2e3c0';
      c.fillRect(x, y, 40, 40);
    }
    this.layer.upload();
    this.ctx.comp.draw(this.ctx.renderer, this.layer.texture, out);
    const pic = (n: string, rect: [number, number, number, number]) => drawMedia(this.ctx.renderer, out, this.pics.get(n)!, { rect });
    if (!b) { pic('scout1', [150, 330, 100, 70]); if (good) pic('own1', [20, 330, 100, 70]); return; }
    pic(good ? 'scout2' : 'scout1', [150, 400, 100, 60]);
    for (let r = 0; r < 3; r++) for (let q = 0; q < 3; q++) pic(good ? 'piece' + (r * 3 + q + 1) : 'piece' + (((r + q) % 2) + 1), [20 + q * 60, 200 + r * 60, 54, 54]);
  }
}
`;

/** One proof film rendered: its workspace, the film and its sidecar. */
async function film(mode) {
  const ws = path.join(tmp(`exit-${mode}`), "agent-pdoom");
  filmEngine.prepareEngine(ws);
  filmEngine.writeEngineData(ws, { seconds: SECONDS });
  fs.writeFileSync(path.join(ws, "src/scenes/proof.ts"), SCENE);
  const tl = path.join(ws, "src/timeline.ts");
  fs.writeFileSync(tl, fs.readFileSync(tl, "utf8").replace(/return \[[^\n]*\n/, `return [E('a', 'proof', 0, ${SECONDS / 2}, { params: { mode: '${mode}', beat: 'a' } }), E('b', 'proof', ${SECONDS / 2}, au.duration, { params: { mode: '${mode}', beat: 'b' } })];\n`));
  // (a quarter of 9:16: 270 x 480, its zones with it)
  const fmt = path.join(ws, "src/format.ts"), q = (v) => Math.round(v / 4);
  let src = fs.readFileSync(fmt, "utf8");
  for (const [k, v] of Object.entries({ W: 270, H: 480, SAFE: `{ left: ${q(90)}, right: ${q(930)}, top: ${q(250)}, bottom: ${q(1340)} }`, CAPTIONS: `{ top: ${q(1180)}, bottom: ${q(1340)} }` })) src = src.replace(new RegExp(`^export const ${k} = .*;$`, "m"), `export const ${k} = ${v};`);
  fs.writeFileSync(fmt, src);
  fs.mkdirSync(path.join(ws, "public/media"), { recursive: true });
  const colours = ["0xd0402a", "0x2a8fd0", "0x3fae49", "0xe0b020", "0x8a4fd8", "0xe07a9a", "0x20b0a0", "0xf0f0f0", "0x804020", "0x406080", "0xa0a030", "0x302020"];
  for (const [i, n] of ["own1", "scout1", "scout2", ...Array.from({ length: 9 }, (_, k) => `piece${k + 1}`)].entries()) {
    const r = spawnSync("ffmpeg", ["-y", "-loglevel", "error", "-f", "lavfi", "-i", `color=c=${colours[i]}:s=96x96`, "-vf", `drawbox=x=${8 + i * 6}:y=20:w=30:h=40:color=white@0.8:t=fill`, "-frames:v", "1", path.join(ws, `public/media/${n}.png`)]);
    assert.equal(r.status, 0, String(r.stderr));
  }
  const r = await runTree(bun(), ["scripts/render.ts", "video", "--samples", "1", "--workers", "2", "--out", "out/draft.mp4"], { cwd: ws, timeoutMs: 600000, env: filmEngine.renderEnv() });
  assert.equal(r.status, 0, r.out.slice(-2000));
  // (a one-sample draft stands in for the film here: render.ts never writes a draft over out/hero.muted.mp4 itself)
  const file = path.join(ws, "out/hero.muted.mp4");
  fs.renameSync(path.join(ws, "out/draft.mp4"), file);
  fs.renameSync(path.join(ws, "out/draft.mp4.json"), `${file}.json`);
  return { ws, file, sidecar: JSON.parse(fs.readFileSync(`${file}.json`, "utf8")) };
}

const ASSETS = [
  { id: "own1", kind: "own-photo", file: "own1.png", title: "the founder" },
  { id: "scout1", kind: "photo", file: "scout1.png", line: 1, title: "a stock desk" },
  { id: "scout2", kind: "photo", file: "scout2.png", line: 2, title: "a stock street" },
];

/** What the exit reads of a film: its material notes, its ease notes, its camera against the gold's. */
function read({ ws, file, sidecar }) {
  const material = ledger.notesOf({ assets: ASSETS, sidecar, workDir: ws }).map((n) => n.change);
  const ease = easeNotes(breakdown.measure(file));
  const camera = motionNotes(motionPrint.printOf(file), [shelf.motionOf(GOLD)]);
  return { material, ease, camera };
}

test("exit measures on real renders: the known-bad film fires owner-inputs, stock-repeat, the thin grid, one ease and the standing camera; its good twin is quiet", { skip, timeout: 1500000 }, async () => {
  const bad = await film("bad");
  assert.ok(bad.sidecar.media.grids.some((g) => g.cells === 9 && g.pieces === 2), `the engine logged the 3 x 3 grid of two pictures: ${JSON.stringify(bad.sidecar.media.grids)}`);
  const b = read(bad);
  assert.ok(b.material.some((n) => /own1 .* never on screen/.test(n)), b.material.join("\n"));
  assert.ok(b.material.some((n) => /scout1 .* drawn in 2 beats/.test(n)), b.material.join("\n"));
  assert.ok(b.material.some((n) => /a grid of 9 cells shows only 2 distinct pictures/.test(n)), b.material.join("\n"));
  // (every block lands the one way, from the left, on one curve: the measure's out-cubic splits between out-quad and out-cubic, so
  // the family is what reads, and the one direction; a measured event carries its direction)
  assert.ok(b.ease.one && b.ease.notes.some((n) => /directed moves go one way/.test(n)), `one ease on every move, all one way: ${JSON.stringify(b.ease)}`);
  assert.ok(b.camera.standing, `the camera stands while the gold's travels: ${b.camera.notes.join("\n")}`);

  const good = await film("good");
  assert.ok(good.sidecar.media.grids.some((g) => g.cells === 9 && g.pieces === 9), JSON.stringify(good.sidecar.media.grids));
  const g = read(good);
  assert.deepEqual(g.material, [], "each picture once, the owner's on screen, nine pieces in nine cells");
  assert.ok(!g.ease.one, `springs, accelerations and directions: ${g.ease.notes.join("\n")}`);
  assert.ok(!g.camera.standing, `the camera travels between stations: ${g.camera.notes.join("\n")}`);
});
