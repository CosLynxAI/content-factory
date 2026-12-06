// The cutaway's measures (model.ts CutModel): the layer stack's brace is drawn only with words on it (each layer named
// at its own middle, or the stack's label at its point), never a bare brace; the dimension laid across a part carries
// its size in a block clear of the other words, or is not drawn. Run for real under bun on a flash cell's section;
// a canvas that records the words it writes stands in for the browser's.
require("./_env"); // isolated even when run on its own
const test = require("node:test");
const assert = require("node:assert/strict");
const path = require("node:path");
const { spawnSync } = require("node:child_process");
const { hasBun, hasEngine } = require("./_fixtures");

const ENGINE = path.join(__dirname, "..", "engine");
const needs = { skip: !(hasBun && hasEngine) && "needs bun and the engine's install (npm run engine:install)", timeout: 150000 };

const PROBE = String.raw`
const fake = new Proxy(function () {}, { get: (_t, k) => (k === 'data' ? new Uint8ClampedArray(4) : k === Symbol.toPrimitive ? () => 0 : fake), apply: () => fake, set: () => true });
globalThis.document = { createElement: () => ({ getContext: () => fake, width: 64, height: 64, style: {} }) };
globalThis.Path2D = class { addPath() {} rect() {} moveTo() {} lineTo() {} closePath() {} arc() {} };
console.log = () => {}; console.warn = () => {};
const { Stage } = await import('./src/engine/stage.ts');
const { CutModel } = await import('./src/engine/model.ts');
const marks = () => { const m = { text: [], strokes: 0 }; const c = new Proxy({}, { get: (_t, k) => k === 'fillText' ? (s) => m.text.push(s) : k === 'stroke' ? () => m.strokes++ : k === 'measureText' ? (s) => ({ width: String(s).length * 20 }) : k === 'getTransform' ? () => ({ a: 1, b: 0, c: 0, d: 1, e: 0, f: 0 }) : () => {}, set: () => true }); return [c, m]; };
const box = (name, at, size, color) => ({ name, shape: 'box', at, size, color });
const model = { title: 'How a flash cell traps a bit', parts: [
  box('silicon substrate', [0, -8, 0], [60, 10, 26], '#8A8F98'), box('tunnel oxide', [0, -2.4, 0], [22, 1.2, 20], '#EDEFF2'),
  box('floating gate', [0, 0.6, 0], [22, 4.6, 20], '#B0643A'), box('oxide-nitride', [0, 3.6, 0], [22, 1.4, 20], '#C9A7E8'), box('control gate', [0, 7.4, 0], [22, 6, 20], '#3A4250')],
  cutWord: 'inside', focus: 'floating gate', focusWord: 'trapped',
  stack: { parts: ['tunnel oxide', 'floating gate', 'oxide-nitride', 'control gate'], label: '4-layer gate', word: 'layers' } };
const said = { inside: 0.9, layers: 3.6, trapped: 8 };
const st = new Stage({ fov: 30, lines: 1000 });
const m = new CutModel({ start: 0, end: 12, renderer: null, params: {} }, st, (w) => said[w], model, null);
const out = {};
for (const [k, tags] of [['open', []], ['crowded', [[0, 0, 4000, 4000]]]]) {
  m.shots.apply(st, { t: 6.2, beatPhase: 0 });
  const [c, r] = marks(); m.stackCallout(c, 6.2, [], tags); out[k] = r;
}
for (const [k, keep] of [['dim', []], ['dimCrowded', [[0, 0, 4000, 4000]]]]) { const [c, r] = marks(); m.inside(c, [400, 600], [400, 900], '20 nm', 1, [], keep); out[k] = r; }
process.stdout.write(JSON.stringify(out) + '\n');
`;

function probe() {
  const r = spawnSync(require("../lib/opus").resolveBin("bun"), ["-e", PROBE], { cwd: ENGINE, encoding: "utf8", windowsHide: true, timeout: 120000 });
  assert.equal(r.status, 0, r.stderr);
  return JSON.parse(String(r.stdout).trim().split("\n").pop());
}

test("cutaway measures: the stack's brace carries its words or is not drawn; the dimension's size sits clear or is not drawn", needs, () => {
  const p = probe();
  assert.ok(p.open.strokes > 0, "with room, the brace is drawn");
  assert.ok(p.open.text.some((t) => /4-layer gate/.test(t)), `and its label written (${p.open.text})`);
  const names = p.open.text.filter((t) => /oxide|gate|nitride/.test(t) && !/4-layer/.test(t));
  assert.ok(names.length === 0 || names.length === 4, `every layer named or none (${names})`);
  assert.deepEqual(p.crowded, { text: [], strokes: 0 }, "no room for its words: no bare brace");
  assert.ok(p.dim.strokes > 0 && p.dim.text.includes("20 nm"), `the dimension and its size (${p.dim.text})`);
  assert.deepEqual(p.dimCrowded, { text: [], strokes: 0 }, "no clear place for its size: not drawn");
});

const COPY = String.raw`
console.log = () => {}; console.warn = () => {};
const THREE = await import('three');
const { nearestCopy } = await import('./src/engine/model.ts');
const m = new THREE.InstancedMesh(new THREE.BoxGeometry(1, 1, 1), new THREE.MeshBasicMaterial(), 3);
[-5, 0, 5].forEach((x, i) => m.setMatrixAt(i, new THREE.Matrix4().makeTranslation(x + 0.2, 0, 0)));
const cam = new THREE.PerspectiveCamera(30, 0.5625, 0.1, 100);
cam.position.set(0, 2, 12); cam.lookAt(0, 0, 0); cam.updateMatrixWorld(true);
const b = nearestCopy(m, cam);
process.stdout.write(JSON.stringify({ mid: b.getCenter(new THREE.Vector3()).x, wide: b.max.x - b.min.x }) + '\n');
`;

test("cutaway measures: a dimension on a part of copies measures the one copy nearest the frame's middle, never the row", needs, () => {
  const r = spawnSync(require("../lib/opus").resolveBin("bun"), ["-e", COPY], { cwd: ENGINE, encoding: "utf8", windowsHide: true, timeout: 120000 });
  assert.equal(r.status, 0, r.stderr);
  const p = JSON.parse(String(r.stdout).trim().split("\n").pop());
  assert.ok(Math.abs(p.mid - 0.2) < 1e-6, `the middle copy (${p.mid})`);
  assert.ok(Math.abs(p.wide - 1) < 1e-6, `one copy's width (${p.wide})`);
});
