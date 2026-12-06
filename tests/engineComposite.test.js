// The engine's composite and time: an entry's picture time from
// tempo pieces (motion.ts tempo), the timeline camera over stationed entries (cam2d.ts stationCamera), the rate a clip
// is cut at (ffguard cutRate, fps.txt), and one render: a layer over the beat stack keeps its own colour and never its
// own post, a time curve its scene ignores is said, and a station move shows both stations.
require("./_env"); // isolated even when run on its own
const test = require("node:test");
const assert = require("node:assert/strict");
const fs = require("node:fs");
const path = require("node:path");
const { spawnSync } = require("node:child_process");

const { tmp, hasBun, hasChrome, hasEngine } = require("./_fixtures");

const ENGINE = path.join(__dirname, "..", "engine");
const PROBE = String.raw`
const M = await import('./src/engine/motion.ts');
const { stationCamera } = await import('./src/engine/graphics/cam2d.ts');
console.warn = () => {};
const r3 = (v) => Math.round(v * 1000) / 1000;
const throws = (fn) => { try { fn(); return ''; } catch (e) { return String(e.message); } };
const out = {};
const T = M.tempo([M.hold(2, 1), M.ramp(4, 0.5, 1), M.burst(6, 4, 0.5), M.reverse(7, 0.5), M.stutter(8, 3, 0.2)]);
const at = (t) => r3(T(t));
const ts = []; for (let t = 0; t < 4; t += 0.001) ts.push(T(t));
out.tempo = {
  before: [at(0), at(1.5)], hold: [at(2), at(2.5), at(2.999)], after: at(3.5),
  // (a ramp from 1 to 0.5 over 1 s covers 0.75 s of picture; then 0.5x)
  ramp: [at(5), at(5.5)],
  burst: r3((T(6.4) - T(6.2)) / 0.2), reverse: r3((T(7.4) - T(7.2)) / 0.2),
  stutter: [at(8.05), at(8.25), at(8.45), at(8.65)],
  forward: ts.every((v, i) => i === 0 || v >= ts[i - 1] - 1e-12),
  smooth: r3(Math.max(...[4.999, 5.0].map((t) => Math.abs((T(t + 0.001) - T(t)) / 0.001 - 0.5)))),
  empty: M.tempo([])(3.3),
};
out.bad = [throws(() => M.tempo([M.hold(1, 1), M.burst(1.5, 2, 1)])), throws(() => M.tempo([M.burst(1, 0, 1)])), throws(() => M.tempo([M.stutter(1, 1.5, 0.2)]))];
const E = (id, start, end, station, layer) => ({ id, start, end, station, layer });
const S = stationCamera([E('a', 0, 2, { at: [540, 960] }), E('b', 2, 4, { at: [1620, 960], move: 0.4 }), E('c', 4, 6, { at: [1620, 960], size: 0.5 }), E('g', 0, 6, { at: [0, 0] }, 1)]);
const ids = (t) => S.shown(t).map((e) => e.id).join(',');
out.stations = {
  shown: [ids(1), ids(1.85), ids(2.1), ids(3), ids(4.1), ids(4.3)],
  held: [...S.card(1, { at: [540, 960] }).scale, ...S.card(1, { at: [540, 960] }).offset].map((v) => r3(v) + 0),
  next: [...S.card(3, { at: [1620, 960] }).scale, ...S.card(3, { at: [1620, 960] }).offset].map((v) => r3(v) + 0),
  dolly: S.card(5, { at: [1620, 960], size: 0.5 }).scale.map(r3),
  none: stationCamera([E('x', 0, 1)]),
};
console.log(JSON.stringify(out));
`;

let probed = null;
function probe() {
  if (probed) return probed;
  const r = spawnSync(require("../lib/opus").resolveBin("bun"), ["-e", PROBE], { cwd: ENGINE, encoding: "utf8", windowsHide: true, timeout: 120000 });
  assert.equal(r.status, 0, r.stderr);
  probed = JSON.parse(String(r.stdout).trim().split("\n").pop());
  return probed;
}
const needs = { skip: !(hasBun && hasEngine) && "needs bun and the engine's install (npm run engine:install)", timeout: 150000 };

test("tempo: holds, ramps, bursts, reverse and stutter compose into one picture clock; overlaps and bad pieces are refused", needs, () => {
  const { tempo: t, bad } = probe();
  assert.deepEqual(t.before, [0, 1.5], "film time before the first piece");
  assert.deepEqual(t.hold, [2, 2, 2], "a hold stands still");
  assert.equal(t.after, 2.5, "and leaves the picture behind by its length: nothing catches up");
  assert.deepEqual(t.ramp, [3.75, 4], "a ramp to 0.5x covers 0.75 s over its 1 s, then runs at 0.5x");
  assert.equal(t.burst, 4, "a burst runs at its speed");
  assert.equal(t.reverse, -0.5, "a reverse runs backwards at the speed before (0.5x after the ramp)");
  assert.equal(new Set(t.stutter.slice(0, 3)).size, 1, "a stutter plays the same step again and again");
  assert.equal(Math.round((t.stutter[3] - t.stutter[0]) * 1000) / 1000, 0.1, "then runs on from the step's end (0.2 s of picture at 0.5x, from 0.05 s in)");
  assert.ok(t.forward, "monotone without a reverse or a stutter");
  assert.ok(t.smooth < 0.01, "the ramp lands on its speed with no jolt");
  assert.equal(t.empty, 3.3);
  assert.match(bad[0], /starts at 1\.5 inside the hold/);
  assert.match(bad[1], /needs a speed/);
  assert.match(bad[2], /needs n \(a whole number/);
});

test("the timeline camera: each station framed whole while it plays, both shown inside the move, a smaller station a dolly", needs, () => {
  const { stations: s } = probe();
  assert.deepEqual(s.shown, ["a", "a,b", "a,b", "b", "b,c", "c"], "the move is centred on the cut; a layer is never a station");
  assert.deepEqual(s.held, [1, 1, 0, 0], "a station played is its whole picture, untouched");
  assert.deepEqual(s.next, [1, 1, 0, 0]);
  assert.deepEqual(s.dolly, [1, 1], "a station of size 0.5 framed whole: the camera has zoomed 2x onto it");
  assert.equal(s.none, null, "no station, no camera");
});

test("ffguard writes the rate a clip was cut at beside its frames: the filter's, -r, else the source's own", async () => {
  const { cutRate, clipStills } = require("../lib/util/ffguard");
  const src = () => "25/1";
  assert.equal(cutRate(["-i", "a.mp4", "-vf", "fps=30,scale=-2:720", "o/%04d.jpg"], src), 30);
  assert.equal(cutRate(["-i", "a.mp4", "-vf", "minterpolate=fps=120:mi_mode=mci", "o/%04d.jpg"], src), 120);
  assert.equal(cutRate(["-i", "a.mp4", "-r", "24", "o/%04d.jpg"], src), 24);
  assert.equal(cutRate(["-ss", "1", "-i", "a.mp4", "-vf", "scale=-2:720", "o/%04d.jpg"], src), 25);
  assert.equal(cutRate(["-i", "a.mp4", "o/%04d.jpg"], () => "30000/1001"), 29.97);
  assert.equal(cutRate(["-i", "a.mp4", "o/%04d.jpg"], () => ""), null);
  const ws = tmp("ffguard-rate"), dir = path.join(ws, "public", "media", "clip-a");
  fs.mkdirSync(dir, { recursive: true });
  fs.writeFileSync(path.join(dir, "fps.txt"), "30");
  await clipStills(["-i", "footage/a.mp4", "-vf", "scale=-2:720", "public/media/clip-a/%04d.jpg"], ws, { probe: () => "24000/1001", still: async () => {} });
  assert.equal(fs.readFileSync(path.join(dir, "fps.txt"), "utf8"), "23.976", "a new cut writes its own rate over an old one");
});

test("ffguard: a recut into a frames folder leaves none of the earlier cut's frames or clip peak; a cut that reads the folder is left alone", async () => {
  const { clearFrames, clipStills } = require("../lib/util/ffguard");
  const ws = tmp("ffguard-recut"), dir = path.join(ws, "public", "media", "clip-b");
  fs.mkdirSync(dir, { recursive: true });
  for (let i = 1; i <= 10; i++) fs.writeFileSync(path.join(dir, `${String(i).padStart(4, "0")}.jpg`), "x");
  fs.writeFileSync(path.join(dir, "still.png"), "x");
  fs.writeFileSync(path.join(dir, "cover.json"), JSON.stringify({ peak: 1 }));
  const cut = ["-i", "footage/b.mp4", "public/media/clip-b/%04d.jpg"];
  clearFrames(["-i", "public/media/clip-b/%04d.jpg", "public/media/clip-b/%04d.jpg"], ws);
  assert.equal(fs.readdirSync(dir).filter((f) => /^\d+\.jpg$/.test(f)).length, 10, "it reads that folder: nothing is cleared");
  clearFrames(cut, ws);
  assert.deepEqual(fs.readdirSync(dir).sort(), ["cover.json", "still.png"], "the old frames are gone, its other files stay");
  for (let i = 1; i <= 4; i++) fs.writeFileSync(path.join(dir, `${String(i).padStart(4, "0")}.jpg`), "x");
  await clipStills(cut, ws, { probe: () => "25/1", still: async () => {} });
  assert.deepEqual(fs.readdirSync(dir).sort(), ["0001.jpg", "0002.jpg", "0003.jpg", "0004.jpg", "fps.txt", "still.png"], "four frames and no cover.json of the earlier clip");
});

test("the film check notes a clip under 24 fps; journey and the hook read no layer as a beat", () => {
  const fc = require("../lib/filmCheck");
  const side = { motionEvents: [{ k: "cadence", t: 4.2, fps: 10, dir: "media/studio", scene: "tour" }], timeline: [{ id: "grain", start: 0, end: 9, layer: 1 }, { id: "tour", start: 4, end: 9 }] };
  const [note] = fc.cadenceNotes(side);
  assert.match(note, /^4 s: the clip studio in \[tour\] plays at 10 fps/);
  assert.deepEqual(fc.cadenceNotes({}), []);
  const journey = require("../lib/journey");
  assert.deepEqual(journey.entriesOf(side).map((e) => e.id), ["tour"]);
});

// ---- one render: a layer over the beat stack, a time curve no scene reads, two stations

const SCENES = {
  "solid.ts": `import type * as THREE from 'three';
import { Scene, type Frame } from '../engine/scene';
import { clearRT } from '../engine/gl';
export default class Solid extends Scene {
  render(_f: Frame, out: THREE.WebGLRenderTarget) { clearRT(this.ctx.renderer, out, this.ctx.params.rgb); return {}; }
}
`,
  "square.ts": `import type * as THREE from 'three';
import { Scene, type Frame } from '../engine/scene';
import { clearRT, Layer2D } from '../engine/gl';
export default class Square extends Scene {
  private l = new Layer2D();
  render(_f: Frame, out: THREE.WebGLRenderTarget) {
    clearRT(this.ctx.renderer, out, [1, 0, 0]);
    this.l.clear(); this.l.ctx.fillStyle = '#3366cc'; this.l.ctx.fillRect(340, 760, 400, 400); this.l.upload();
    this.ctx.comp.draw(this.ctx.renderer, this.l.texture, out);
    return { invert: 1, saturation: 0 };
  }
}
`,
};

function workspace() {
  const filmEngine = require("../lib/filmEngine");
  const ws = path.join(tmp("engine-composite"), "agent-pdoom");
  filmEngine.prepareEngine(ws);
  filmEngine.writeEngineData(ws, { seconds: 8 });
  for (const [f, body] of Object.entries(SCENES)) fs.writeFileSync(path.join(ws, "src/scenes", f), body);
  fs.writeFileSync(path.join(ws, "src/timeline.ts"), `import type { TimelineEntry } from './engine/engine';
import type { SceneClass } from './engine/scene';
import { tempo, hold } from './engine/motion';
const modules = import.meta.glob<{ default: SceneClass }>('./scenes/*.ts');
const scene = (n: string) => () => modules['./scenes/' + n + '.ts']!();
export function makeTimeline(): TimelineEntry[] {
  return [
    { id: 'base', load: scene('solid'), start: 0, end: 4, params: { rgb: [0.2, 0.2, 0.2] }, time: tempo([hold(1, 0.5)]) },
    { id: 'sq', load: scene('square'), start: 0, end: 4, layer: 1, params: { ground: 'none' } },
    { id: 'red', load: scene('solid'), start: 4, end: 6, params: { rgb: [0.6, 0.02, 0.02] }, station: { at: [540, 960] } },
    { id: 'blue', load: scene('solid'), start: 6, end: 8, params: { rgb: [0.02, 0.02, 0.6] }, station: { at: [1620, 960], move: 0.6 } },
  ];
}
`);
  return ws;
}

/** The sRGB bytes of a still at logical (x, y), read through ffmpeg. */
function pixel(png, x, y) {
  const r = spawnSync("ffmpeg", ["-v", "error", "-i", png, "-vf", `crop=1:1:${x}:${y}`, "-f", "rawvideo", "-pix_fmt", "rgb24", "-"], { windowsHide: true });
  return [...r.stdout];
}
const near = (got, want, tol, what) => assert.ok(got.every((v, i) => Math.abs(v - want[i]) <= tol), `${what}: ${got} is not within ${tol} of ${want}`);

test("a render: a layer keeps its colour over the beat stack and its post is ignored; a curve no scene reads is said; a station move shows both stations", { skip: !(hasBun && hasChrome && hasEngine) && "needs bun, Google Chrome, the engine's install (npm run engine:install)", timeout: 400000 }, async () => {
  const { runTree } = require("../lib/util/proc");
  const bun = require("../lib/opus").resolveBin("bun");
  const ws = workspace();
  const r = await runTree(bun, ["scripts/render.ts", "stills", "--raw", "--t", "2,5,6,7", "--samples", "1", "--out", "out/check"], { cwd: ws, timeoutMs: 300000 });
  assert.equal(r.status, 0, String(r.out).slice(-1500));
  const f = (t) => path.join(ws, "out/check", `f_${t.toFixed(2).padStart(7, "0")}.png`);
  near(pixel(f(2), 540, 960), [0x33, 0x66, 0xcc], 1, "the layer's square, its own hex (its invert and grey post ignored)");
  near(pixel(f(2), 100, 300), [124, 124, 124], 2, "the beat stack under it, where the layer is clear (ground: 'none')");
  assert.match(r.out, /entry base has a time curve but its scene never read f\.pt/);
  const red = pixel(f(5), 540, 960), blue = pixel(f(7), 540, 960);
  assert.ok(red[0] > 150 && red[2] < 60 && blue[2] > 150 && blue[0] < 60, `each station framed whole: ${red} then ${blue}`);
  const mid = [pixel(f(6), 20, 960), pixel(f(6), 1060, 960)];
  assert.ok(mid.some((p) => p[0] > 150) && mid.some((p) => p[2] > 150), `inside the move both stations show: ${mid.join(" | ")}`);
});
