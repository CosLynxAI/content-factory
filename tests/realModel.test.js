// Real 3D models (engine/src/engine/realModel.ts): reading a model's nodes, picking a part's nodes, joining them into
// one mesh, the closed-surface test the section's cap needs, the triangle budget, a mesh of several materials split,
// an open shell drawn on both faces, an OBJ's .mtl read, a model's own animation posed at any second, and the render
// script's model mode.
require("./_env");
const test = require("node:test");
const assert = require("node:assert/strict");
const path = require("node:path");
const { spawnSync } = require("node:child_process");
const fs = require("node:fs");
const { hasBun, hasEngine, tmp } = require("./_fixtures");
const ENGINE = path.join(__dirname, "..", "engine");
const PROBE = String.raw`
import * as THREE from 'three';
import { pick, partGeometry, openEdges, inspect, listed, reportText, thin, nodesOf, piecesOf, dropSurroundings, capped, assemblyOf, splitMaterials, bothSides, poseAt, loadModel } from './src/engine/realModel.ts';
import { pathToFileURL } from 'node:url';
import { mergeGeometries } from 'three/examples/jsm/utils/BufferGeometryUtils.js';
const out = {};
const steel = new THREE.MeshStandardMaterial({ name: 'steel' }), brass = new THREE.MeshStandardMaterial({ name: 'brass' });
const root = new THREE.Group(); root.name = 'model';
const engine = new THREE.Group(); engine.name = 'Engine'; root.add(engine);
const p1 = new THREE.Mesh(new THREE.BoxGeometry(1, 2, 1), steel); p1.name = 'Piston001'; p1.position.set(5, 0, 0); engine.add(p1);
const p2 = new THREE.Mesh(new THREE.BoxGeometry(1, 2, 1), steel); p2.name = 'piston002'; engine.add(p2);
const crank = new THREE.Mesh(new THREE.CylinderGeometry(1, 1, 4, 16), brass); crank.name = 'crank'; engine.add(crank);
const sheet = new THREE.Mesh(new THREE.PlaneGeometry(2, 2), brass); sheet.name = ''; root.add(sheet);
const lone = new THREE.Group(); lone.name = 'Holder'; const inner = new THREE.Mesh(new THREE.BoxGeometry(1, 1, 1), steel); inner.name = 'Holder_0'; lone.add(inner); root.add(lone);
root.updateMatrixWorld(true);
out.pick = { glob: pick(root, ['PISTON*']).map((o) => o.name), id: pick(root, ['n0']).map((o) => o.name), none: pick(root, ['nothing']).length, ids: nodesOf(root).map((n) => n.id + ':' + n.o.name) };
const taken = new Set();
const a = partGeometry(pick(root, ['piston*', 'crank']), new THREE.Matrix4().makeScale(2, 2, 2), taken);
a.geometry.computeBoundingBox();
out.part = { groups: a.geometry.groups.length, mats: a.materials.map((m) => m.name), tris: a.tris, maxX: a.geometry.boundingBox.max.x, white: [...a.geometry.getAttribute('color').array.slice(0, 3)] };
const rest = partGeometry([root], new THREE.Matrix4(), taken);
out.rest = { tris: rest.tris, again: partGeometry(pick(root, ['crank']), new THREE.Matrix4(), taken) };
out.open = { box: openEdges(new THREE.BoxGeometry(1, 1, 1)), sphere: openEdges(new THREE.SphereGeometry(1, 16, 8)), plane: openEdges(new THREE.PlaneGeometry(1, 1)) };
const r = inspect(root);
out.report = { tris: r.tris, nodes: r.nodes.map((n) => [n.name, n.tris, n.closed]), listed: listed(r).map((n) => n.name), text: reportText(r) };
out.assembly = assemblyOf(root);
const two = mergeGeometries([new THREE.BoxGeometry(1, 1, 1), new THREE.BoxGeometry(2, 2, 2).translate(5, 0, 0)]);
out.pieces = piecesOf(two).map((p) => [p.length, Math.min(...p)]);
const scene = (extra) => { const g = new THREE.Group(); const thing = new THREE.Mesh(new THREE.BoxGeometry(1, 1, 1), steel); thing.name = 'thing'; g.add(thing, extra); g.updateMatrixWorld(true); return g; };
const named = (m, n) => { m.name = n; return m; };
const sky = scene(named(new THREE.Mesh(new THREE.SphereGeometry(100, 16, 8), steel), 'Sphere_2'));
const ground = scene(named(new THREE.Mesh(new THREE.PlaneGeometry(50, 50).rotateX(-Math.PI / 2), steel), 'Floor'));
const casing = scene(named(new THREE.Mesh(new THREE.BoxGeometry(3, 3, 3), steel), 'Casing'));
out.drop = { sky: dropSurroundings(sky), skyLeft: nodesOf(sky).map((n) => n.o.name).filter(Boolean), ground: dropSurroundings(ground), casing: dropSurroundings(casing) };
const pin = new THREE.SphereGeometry(1, 64, 32), tri = Array.from(pin.index.array); tri.splice(3000, 3); pin.setIndex(tri);
out.capped = { box: capped(new THREE.BoxGeometry(1, 1, 1)), plane: capped(new THREE.PlaneGeometry(1, 1)), pinhole: capped(pin), pinOpen: openEdges(pin) };
const big = new THREE.Group(); big.add(new THREE.Mesh(new THREE.SphereGeometry(1, 256, 128), steel));
const before = big.children[0].geometry.index.count / 3;
await thin(big, 4000);
out.thin = { before, after: big.children[0].geometry.index.count / 3 };
// a mesh of two materials: one mesh a material, named for it (a box's six faces: the first steel, the rest brass)
const lid = new THREE.Mesh(new THREE.BoxGeometry(1, 1, 1), [steel, brass]); lid.name = 'lid';
const held = new THREE.Group(); held.add(lid); splitMaterials(held);
out.split = held.children[0].children.map((m) => [m.name, m.material.name, m.geometry.index.count / 3]);
// an open sheet takes both faces, in its own copy of the material; a closed box sharing it keeps its back faces culled
const shell = new THREE.Group(), sheet2 = new THREE.Mesh(new THREE.PlaneGeometry(1, 1), steel), closedBox = new THREE.Mesh(new THREE.BoxGeometry(1, 1, 1), steel);
shell.add(sheet2, closedBox); bothSides(shell);
out.sides = { sheet: sheet2.material.side === THREE.DoubleSide, box: closedBox.material === steel && steel.side === THREE.FrontSide };
// the model's own clip, posed at any second in any order, looping
const anim = new THREE.Group(), arm = new THREE.Mesh(new THREE.BoxGeometry(1, 1, 1), steel); arm.name = 'arm'; anim.add(arm);
anim.animations = [new THREE.AnimationClip('Swing', 2, [new THREE.VectorKeyframeTrack('arm.position', [0, 2], [0, 0, 0, 10, 0, 0])])];
out.pose = [1, 0.5, 1, 3].map((t) => (poseAt(anim, t, 'Swing'), arm.position.x)).concat([poseAt(anim, 1, 'Nope') ? 1 : 0]);
out.poseReport = reportText(inspect(anim)).split(String.fromCharCode(10))[2];
// loaded from files: an OBJ with its .mtl, and one whose .mtl is missing (a glTF's loaders take vite's ?url imports: the browser's)
globalThis.ProgressEvent ??= class extends Event { constructor(type, o = {}) { super(type); Object.assign(this, o); } };
const renderer = { extensions: { has: () => false } };
const at = (f) => pathToFileURL(process.env.MODEL_DIR + '/' + f).href;
const cube = await loadModel(at('cube.obj'), renderer), cubeReport = inspect(cube);
out.obj = { materials: cubeReport.materials.map((m) => [m.name, m.color]), nodes: listed(cubeReport).map((n) => n.name) };
const warned = []; const w0 = console.warn; console.warn = (m) => warned.push(String(m));
const bare = await loadModel(at('bare.obj'), renderer);
console.warn = w0;
out.bare = { warned: warned.filter((m) => m.includes('missing.mtl')).length, tris: inspect(bare).tris };
console.log(JSON.stringify(out));
`;
const needs = { skip: !(hasBun && hasEngine) && "needs bun and the engine's install", timeout: 120000 };
/** A folder of small model files: an OBJ of two materials with its .mtl, and one naming a .mtl that is not there. */
function modelFiles() {
  const dir = tmp("models");
  fs.writeFileSync(path.join(dir, "cube.obj"), "mtllib cube.mtl\no Lid\nv 0 0 0\nv 1 0 0\nv 0 1 0\nv 0 0 1\nusemtl red\nf 1 3 2\nf 1 2 4\nusemtl blue\nf 1 4 3\nf 2 3 4\n");
  fs.writeFileSync(path.join(dir, "cube.mtl"), "newmtl red\nKd 1 0 0\nnewmtl blue\nKd 0 0 1\n");
  fs.writeFileSync(path.join(dir, "bare.obj"), "mtllib missing.mtl\nv 0 0 0\nv 1 0 0\nv 0 1 0\nf 1 2 3\n");
  return dir;
}

let got = null;
function probe() {
  if (got) return got;
  const r = spawnSync(require("../lib/opus").resolveBin("bun"), ["-e", PROBE], { cwd: ENGINE, encoding: "utf8", windowsHide: true, timeout: 110000, env: { ...process.env, MODEL_DIR: modelFiles() } });
  assert.equal(r.status, 0, r.stderr);
  return (got = JSON.parse(String(r.stdout).trim().split("\n").pop()));
}

test("a part names its nodes by name in any case, with * for a run of characters, or by its report id", needs, () => {
  const { pick } = probe();
  assert.deepEqual(pick.glob, ["Piston001", "piston002"]);
  assert.deepEqual(pick.id, ["model"]);
  assert.equal(pick.none, 0);
  assert.equal(pick.ids[0], "n0:model");
});

test("a part's meshes join into one mesh with a group per material, baked through the fit, each mesh taken once", needs, () => {
  const { part, rest } = probe();
  assert.equal(part.groups, 3);
  assert.deepEqual(part.mats, ["steel", "steel", "brass"]);
  assert.equal(part.maxX, 11, "the piston at x 5, half a unit wide, scaled by 2");
  assert.deepEqual(part.white, [1, 1, 1], "a mesh with no colours of its own is white, so it joins one that has them");
  assert.equal(rest.tris, 2 + 12, "the rest is what no part took: the sheet and the holder");
  assert.equal(rest.again, null, "a mesh already taken is not taken again");
});

test("a closed surface has no open edge (its section is capped); a sheet has its border open", needs, () => {
  const { open } = probe();
  assert.equal(open.box, 0, "a box's faces are welded by position across their seams");
  assert.equal(open.sphere, 0);
  assert.equal(open.plane, 4);
});

test("a lump's separate solids are its pieces, largest first; a skybox or ground plane round the thing is dropped, a casing kept", needs, () => {
  const { pieces, drop } = probe();
  assert.deepEqual(pieces, [[12, 12], [12, 0]], "the 2-unit box (its triangles after the first box's 12) before the 1-unit one");
  assert.deepEqual(drop.sky, ["Sphere_2"]);
  assert.deepEqual(drop.skyLeft, ["thing"]);
  assert.deepEqual(drop.ground, ["Floor"]);
  assert.deepEqual(drop.casing, [], "a casing three times its insides' size is the thing's own");
});

test("a section caps a closed surface, or one with a pinhole, and leaves a sheet hollow", needs, () => {
  const { capped } = probe();
  assert.equal(capped.box, true);
  assert.equal(capped.plane, false);
  assert.equal(capped.pinOpen, 3, "one triangle out of a sphere opens its three edges");
  assert.equal(capped.pinhole, true);
});

test("a model's assembly is the children of its first node holding more than one meshed child", needs, () => {
  const { assembly } = probe();
  assert.deepEqual(assembly, ["n1", "n5", "n6"], "the engine group, the sheet and the holder");
});

test("the report lists each node with its triangles and closure, folding an only child into its named parent", needs, () => {
  const { report } = probe();
  assert.equal(report.tris, 12 + 12 + 64 + 2 + 12);
  assert.deepEqual(report.nodes.find((n) => n[0] === "")[2], false, "the sheet is open");
  assert.ok(report.listed.includes("Holder") && !report.listed.includes("Holder_0"), "the holder's one mesh is folded into it");
  assert.match(report.text, /n\d+ "crank": 64 tris/);
  assert.match(report.text, /^102 triangles in 5 meshes/);
});

test("a mesh of several materials is split into one mesh a material; an open shell takes both faces, a closed one keeps its own", needs, () => {
  const { split, sides } = probe();
  assert.deepEqual(split, [["lid steel", "steel", 2], ["lid brass", "brass", 10]], "a box's first face steel, the other five brass");
  assert.deepEqual(sides, { sheet: true, box: true });
});

test("a model's own animation is posed at any second, in any order, looping; a clip it lacks poses nothing", needs, () => {
  const { pose, poseReport } = probe();
  assert.deepEqual(pose, [5, 2.5, 5, 5, 0]);
  assert.equal(poseReport, 'its own animations (poseAt(root, t, name) plays one): "Swing" 2 s', "the report names each clip and its length");
});

test("an OBJ takes its .mtl's materials, each its own node; a missing .mtl warns and the model loads plain", needs, () => {
  const { obj, bare } = probe();
  assert.deepEqual(obj.materials, [["red", "#ff0000"], ["blue", "#0000ff"]]);
  assert.ok(obj.nodes.includes("Lid red") && obj.nodes.includes("Lid blue"), `each material its own node: ${obj.nodes}`);
  assert.deepEqual(bare, { warned: 1, tris: 1 });
});

test("a model past the triangle budget is thinned to about it", needs, () => {
  const { thin } = probe();
  assert.ok(thin.before > 60000);
  assert.ok(thin.after <= 4400 && thin.after > 1000, `thinned to ${thin.after}`);
});

test("the render script's model mode takes a model file in public/ and nothing else", needs, () => {
  const run = (f) => spawnSync(require("../lib/opus").resolveBin("bun"), ["scripts/render.ts", "model", f, "--check"], { cwd: ENGINE, encoding: "utf8", windowsHide: true, timeout: 60000 });
  for (const f of ["media/none.glb", "../package.json", "media/x.txt", "media/../../src/main.ts"]) {
    const r = run(f);
    assert.equal(r.status, 2, `${f}: ${r.stdout}${r.stderr}`);
    assert.match(r.stderr, /a model file in public/);
  }
});
