// Real 3D models as a kit's subject (ENGINE.md section 9, Real models): a model found on the open web (glTF/GLB with
// Draco, Meshopt or KTX2 inside, OBJ, FBX, STL, PLY, 3MF, USDZ and USD: Apple's product format), loaded as it is, kept inside the render budget (its
// triangles thinned by meshoptimizer past MAX_TRIS, its textures held to MAX_TEXTURE px), read for what it holds
// (inspect: every node with its triangles, size, materials, whether its surface is closed, so a section can cap
// it, and its own animations), and its named nodes gathered into parts (partMesh: one mesh a part, the model's own
// materials kept), which the cutaway (CutModel) cuts, ghosts, slides apart, turns and names like its primitive parts.
//
//   const root = await loadModel('media/watch.glb', ctx.renderer);   // in an async init()
//   const report = inspect(root);                                     // what is in it (render.ts model prints it)
//   const { mesh } = partMesh(pick(root, ['escape wheel']), matrix);  // a part: those nodes' meshes as one
//   poseAt(root, f.t - start, 'Walk');                                // in render(): the model's own clip at that second
import * as THREE from 'three';
import { GLTFLoader } from 'three/examples/jsm/loaders/GLTFLoader.js';
import { DRACOLoader } from 'three/examples/jsm/loaders/DRACOLoader.js';
import { KTX2Loader } from 'three/examples/jsm/loaders/KTX2Loader.js';
import { OBJLoader } from 'three/examples/jsm/loaders/OBJLoader.js';
import { MTLLoader } from 'three/examples/jsm/loaders/MTLLoader.js';
import { FBXLoader } from 'three/examples/jsm/loaders/FBXLoader.js';
import { STLLoader } from 'three/examples/jsm/loaders/STLLoader.js';
import { PLYLoader } from 'three/examples/jsm/loaders/PLYLoader.js';
import { ThreeMFLoader } from 'three/examples/jsm/loaders/3MFLoader.js';
import { USDLoader } from 'three/examples/jsm/loaders/USDLoader.js';
import { MeshoptDecoder } from 'three/examples/jsm/libs/meshopt_decoder.module.js';
import { MeshoptSimplifier } from 'three/examples/jsm/libs/meshopt_simplifier.module.js';
import { mergeGeometries } from 'three/examples/jsm/utils/BufferGeometryUtils.js';
import dracoWrapper from 'three/examples/jsm/libs/draco/gltf/draco_wasm_wrapper.js?url';
import basisWrapper from 'three/examples/jsm/libs/basis/basis_transcoder.js?url';

type V3 = [number, number, number];

/** The most triangles a model keeps: past it every mesh is thinned in proportion (the section and the hairlines are per frame). */
const MAX_TRIS = 400_000;
/** A texture's longest side at most (px): a 8K scan's maps would take the GPU's memory from the render. */
const MAX_TEXTURE = 2048;

const dir = (url: string) => url.slice(0, url.lastIndexOf('/') + 1);
let draco: DRACOLoader | null = null;
let ktx2: { r: THREE.WebGLRenderer; l: KTX2Loader } | null = null;

/**
 * A model file (a URL the page serves: 'media/<file>') as one group in its own units and axes, its meshes' materials
 * all MeshStandardMaterial (what the studio's light and reflections act on; an OBJ's from the .mtl it names, beside
 * it), a mesh of several materials split into one mesh a material, an open shell drawn on both faces, past MAX_TRIS
 * thinned and its textures held to MAX_TEXTURE. Its animations (glTF, FBX) are the group's `animations`: poseAt plays
 * one at a second of the scene, so a frame is the same at any seek.
 */
export async function loadModel(url: string, renderer: THREE.WebGLRenderer, o: { maxTris?: number; maxTexture?: number } = {}): Promise<THREE.Group> {
  const ext = (/\.([a-z0-9]+)(?:[?#].*)?$/i.exec(url)?.[1] ?? '').toLowerCase();
  let root: THREE.Object3D, clips: THREE.AnimationClip[] = [];
  if (ext === 'glb' || ext === 'gltf') {
    const l = new GLTFLoader();
    l.setDRACOLoader((draco ??= new DRACOLoader().setDecoderPath(dir(dracoWrapper))));
    if (ktx2?.r !== renderer) ktx2 = { r: renderer, l: new KTX2Loader().setTranscoderPath(dir(basisWrapper)).detectSupport(renderer) };
    l.setKTX2Loader(ktx2.l);
    l.setMeshoptDecoder(MeshoptDecoder);
    const gltf = await l.loadAsync(url);
    root = gltf.scene; clips = gltf.animations;
  } else if (ext === 'obj') {
    const text = String(await new THREE.FileLoader().loadAsync(url)), obj = new OBJLoader();
    const lib = /^mtllib\s+(.+?)\s*$/m.exec(text)?.[1];
    if (lib) {
      try { const m = await new MTLLoader().setPath(dir(url)).loadAsync(lib); m.preload(); obj.setMaterials(m); }
      catch { console.warn(`model ${url}: its material file ${lib} could not be read: its parts take a plain finish`); }
    }
    root = obj.parse(text);
  } else if (ext === 'fbx') { root = await new FBXLoader().loadAsync(url); clips = root.animations; }
  else if (ext === '3mf') root = await new ThreeMFLoader().loadAsync(url);
  else if (ext === 'usdz' || ext === 'usda' || ext === 'usdc' || ext === 'usd') root = await new USDLoader().loadAsync(url);
  else if (ext === 'stl' || ext === 'ply') {
    const g = await (ext === 'stl' ? new STLLoader() : new PLYLoader()).loadAsync(url);
    if (!g.getAttribute('normal')) g.computeVertexNormals();
    root = new THREE.Mesh(g, new THREE.MeshStandardMaterial({ vertexColors: !!g.getAttribute('color'), roughness: 0.5 }));
    root.name = decodeURIComponent(url.split('/').pop()!.replace(/\.[^.]+$/, ''));
  } else throw new Error(`model ${url}: not a model file the engine loads (glb, gltf, obj, fbx, stl, ply, 3mf, usdz, usd)`);
  const group = new THREE.Group();
  group.name = 'model';
  group.add(root);
  group.updateMatrixWorld(true);
  standardMaterials(group);
  capTextures(group, o.maxTexture ?? MAX_TEXTURE);
  group.userData.dropped = dropSurroundings(group);
  splitMaterials(group);
  await thin(group, o.maxTris ?? MAX_TRIS);
  splitPieces(group);
  bothSides(group);
  group.animations = clips;
  group.updateMatrixWorld(true);
  return group;
}

const mixers = new WeakMap<THREE.Object3D, THREE.AnimationMixer>();

/**
 * The model's own animation `clip` (its name, as the report lists it; the first when left out) posed at `t` seconds
 * from its start, looping: set from scratch at every call, so a frame is the same at any seek. False when it has no
 * such clip.
 */
export function poseAt(root: THREE.Object3D, t: number, clip?: string): boolean {
  const c = clip ? THREE.AnimationClip.findByName(root.animations, clip) : root.animations[0];
  if (!c) return false;
  let mixer = mixers.get(root);
  if (!mixer) mixers.set(root, (mixer = new THREE.AnimationMixer(root)));
  const a = mixer.clipAction(c);
  if (!a.isRunning()) { mixer.stopAllAction(); a.play(); }
  mixer.setTime(Math.max(0, t));
  return true;
}

/**
 * What stands round the thing rather than in it, removed: a skybox's sphere, a studio's dome or room (a mesh whose box
 * holds all the rest and is 5 times its size), a ground plane (flat, 4 times the rest's footprint both ways). Returns
 * their names (the report lists them).
 * @internal
 */
export function dropSurroundings(root: THREE.Object3D): string[] {
  const dropped: string[] = [];
  for (let pass = 0; pass < 4; pass++) {
    const list = meshes(root);
    if (list.length < 2) break;
    const boxes = list.map((m) => new THREE.Box3().setFromObject(m)), diag = boxes.map((b) => b.getSize(new THREE.Vector3()).length());
    const i = diag.indexOf(Math.max(...diag)), big = boxes[i]!, bs = big.getSize(new THREE.Vector3());
    const rest = boxes.reduce((u, b, k) => (k === i ? u : u.union(b)), new THREE.Box3()), rs = rest.getSize(new THREE.Vector3());
    if (rest.isEmpty()) break;
    const encloses = diag[i]! > 5 * rs.length() && big.clone().expandByScalar(diag[i]! * 0.01).containsBox(rest);
    const ground = Math.min(bs.x, bs.y, bs.z) < 0.02 * Math.max(bs.x, bs.y, bs.z) && bs.y < 0.02 * Math.max(bs.x, bs.z) && bs.x > 4 * rs.x && bs.z > 4 * rs.z;
    if (!encloses && !ground) break;
    dropped.push(list[i]!.name || `a ${encloses ? 'shell' : 'ground plane'}`);
    list[i]!.removeFromParent();
  }
  return dropped;
}

/** Each mesh's triangles grouped by the separate solid each belongs to (vertices welded by position): its pieces, largest first. @internal */
export function piecesOf(g: THREE.BufferGeometry): number[][] {
  const pos = g.getAttribute('position');
  if (!pos) return [];
  const vid = weld(g), parent = Int32Array.from({ length: vid.max + 1 }, (_, i) => i);
  const find = (x: number) => { while (parent[x] !== x) x = parent[x] = parent[parent[x]!]!; return x; };
  const n = g.index ? g.index.count : pos.count, at = (i: number) => vid.ids[g.index ? g.index.getX(i) : i]!;
  for (let i = 0; i + 2 < n; i += 3) { const a = find(at(i)); for (const k of [1, 2]) { const b = find(at(i + k)); if (a !== b) parent[b] = a; } }
  const by = new Map<number, number[]>();
  for (let i = 0; i + 2 < n; i += 3) { const r = find(at(i)); let l = by.get(r); if (!l) by.set(r, (l = [])); l.push(i / 3); }
  const size = (tris: number[]) => { const b = new THREE.Box3(), v = new THREE.Vector3(); for (const t of tris) for (let k = 0; k < 3; k++) { const j = g.index ? g.index.getX(t * 3 + k) : t * 3 + k; b.expandByPoint(v.fromBufferAttribute(pos, j)); } return b.getSize(v).length(); };
  return [...by.values()].map((t) => ({ t, s: size(t) })).sort((a, b) => b.s - a.s).map((x) => x.t);
}

/** The most pieces a mesh is split into: the rest, its smallest, stay together as one. */
const MAX_PIECES = 40;
/** A model of fewer meshes than this is a lump whose meshes are split into their pieces. */
const LUMP = 8;

/**
 * A lump's own parts: a model of few meshes, each holding several separate solids (a CAD export merged into one: its
 * plates, posts and gears), has each mesh turned into a group of one mesh a piece ('<name> piece 1', the largest first;
 * past MAX_PIECES the smallest stay together), so a part names, cuts, moves or slides apart one piece.
 */
function splitPieces(root: THREE.Object3D) {
  const list = meshes(root);
  if (list.length >= LUMP) return;
  for (const m of list) {
    // (a mesh still of several materials is one an animation deforms: it stays whole)
    if (Array.isArray(m.material) || deformed(m)) continue;
    const parts = piecesOf(m.geometry);
    if (parts.length < 2) continue;
    const keep = parts.slice(0, MAX_PIECES - 1), small = parts.slice(MAX_PIECES - 1).flat();
    asGroup(m, [...keep, ...(small.length ? [small] : [])].map((tris, k) => ({ tris, material: m.material as THREE.Material, name: `${m.name || 'mesh'} piece ${k + 1}${k === keep.length ? ' (the small ones)' : ''}` })));
  }
}

/** Whether an animation deforms the mesh (a skin or morph targets): split into meshes of its own, it would no longer move. */
const deformed = (m: THREE.Mesh) => (m as THREE.SkinnedMesh).isSkinnedMesh === true || Object.keys(m.geometry.morphAttributes).length > 0;

/**
 * A mesh of several materials (its geometry's groups) as a group of one mesh a material ('<name> <material>'), so a
 * part names one material's faces (a watch's glass apart from its case) and a lump splits each into its pieces. A
 * mesh an animation deforms stays whole.
 * @internal
 */
export function splitMaterials(root: THREE.Object3D) {
  for (const m of meshes(root)) {
    if (!Array.isArray(m.material) || deformed(m)) continue;
    const mats = m.material, g = m.geometry, n = trisOf(g), by = new Map<number, number[]>();
    for (const gr of g.groups) {
      const mi = Math.min(gr.materialIndex ?? 0, mats.length - 1);
      let l = by.get(mi);
      if (!l) by.set(mi, (l = []));
      for (let t = Math.floor(gr.start / 3); t < Math.min(n, Math.floor((gr.start + gr.count) / 3)); t++) l.push(t);
    }
    if (by.size < 2) { m.material = mats[[...by.keys()][0] ?? 0] ?? mats[0]!; g.clearGroups(); continue; }
    asGroup(m, [...by].map(([mi, tris]) => ({ tris, material: mats[mi]!, name: `${m.name || 'mesh'} ${matName(mats[mi]!)}` })));
  }
}

/** A mesh replaced in its place by a group of its name and placement holding one mesh each of `parts` (its triangles, material and name). */
function asGroup(m: THREE.Mesh, parts: { tris: number[]; material: THREE.Material; name: string }[]) {
  const group = new THREE.Group(), inst = m as THREE.InstancedMesh;
  group.name = m.name;
  group.position.copy(m.position); group.quaternion.copy(m.quaternion); group.scale.copy(m.scale);
  for (const p of parts) {
    const piece = inst.isInstancedMesh ? new THREE.InstancedMesh(subGeometry(m.geometry, p.tris), p.material, inst.count) : new THREE.Mesh(subGeometry(m.geometry, p.tris), p.material);
    if (inst.isInstancedMesh) { (piece as THREE.InstancedMesh).instanceMatrix.copy(inst.instanceMatrix); if (inst.instanceColor) (piece as THREE.InstancedMesh).instanceColor = inst.instanceColor.clone() as THREE.InstancedBufferAttribute; }
    piece.name = p.name;
    piece.castShadow = m.castShadow; piece.receiveShadow = m.receiveShadow;
    group.add(piece);
  }
  m.parent!.add(group);
  m.removeFromParent();
  m.geometry.dispose();
}

/**
 * An open surface (a shell open wide, a sheet, a scan with no back: not capped) drawn on both faces, so it is solid
 * from inside, where its opening shows it, rather than hollow; its own copy of each material, so a closed mesh that
 * shares one keeps its back faces culled.
 * @internal
 */
export function bothSides(root: THREE.Object3D) {
  const two = new Map<THREE.Material, THREE.Material>();
  const both = (x: THREE.Material) => { let c = two.get(x); if (!c) { c = x.clone(); c.side = THREE.DoubleSide; two.set(x, c); } return c; };
  for (const m of meshes(root)) if (!capped(m.geometry)) m.material = Array.isArray(m.material) ? m.material.map(both) : both(m.material);
}

/** The given triangles of a geometry as a geometry of their own, only the vertices they use. */
function subGeometry(g: THREE.BufferGeometry, tris: number[]) {
  const map = new Map<number, number>(), idx = new Uint32Array(tris.length * 3);
  tris.forEach((t, i) => { for (let k = 0; k < 3; k++) { const j = g.index ? g.index.getX(t * 3 + k) : t * 3 + k; let v = map.get(j); if (v === undefined) map.set(j, (v = map.size)); idx[i * 3 + k] = v; } });
  const out = new THREE.BufferGeometry(), order = [...map.keys()];
  // (getComponent reads a normalized attribute as its 0..1 value: the copy is plain floats)
  for (const [name, a] of Object.entries(g.attributes) as [string, THREE.BufferAttribute][]) {
    const n = a.itemSize, arr = new Float32Array(order.length * n);
    order.forEach((j, i) => { for (let c = 0; c < n; c++) arr[i * n + c] = a.getComponent(j, c); });
    out.setAttribute(name, new THREE.BufferAttribute(arr, n));
  }
  out.setIndex(new THREE.BufferAttribute(idx, 1));
  return out;
}

/** Each mesh (instances included) and its triangles. */
function meshes(root: THREE.Object3D) {
  const out: THREE.Mesh[] = [];
  root.traverse((o) => { if ((o as THREE.Mesh).isMesh && !(o as THREE.Mesh).userData.noShadow) out.push(o as THREE.Mesh); });
  return out;
}
const trisOf = (g: THREE.BufferGeometry) => Math.floor((g.index ? g.index.count : g.getAttribute('position')?.count ?? 0) / 3);
const instancesOf = (m: THREE.Mesh) => ((m as THREE.InstancedMesh).isInstancedMesh ? (m as THREE.InstancedMesh).count : 1);

/** A Phong, Lambert or Basic material (OBJ, FBX, STL) as the standard one, its colour, map and transparency kept. */
function standardMaterials(root: THREE.Object3D) {
  for (const m of meshes(root)) {
    const one = (x: THREE.Material): THREE.Material => {
      if ((x as THREE.MeshStandardMaterial).isMeshStandardMaterial) {
        // (glTF's default surface, metal 1 and rough 1, on a material that set none: a dull chrome no maker meant; a plain satin)
        const m = x as THREE.MeshStandardMaterial;
        if (m.metalness >= 0.999 && m.roughness >= 0.999 && !m.metalnessMap && !m.roughnessMap) { m.metalness = 0; m.roughness = 0.5; }
        return x;
      }
      const s = x as THREE.MeshPhongMaterial;
      const out = new THREE.MeshStandardMaterial({ name: x.name, color: s.color ?? 0xffffff, map: s.map ?? null, vertexColors: x.vertexColors, transparent: x.transparent, opacity: x.opacity, side: x.side, roughness: 0.5, metalness: 0 });
      x.dispose();
      return out;
    };
    m.material = Array.isArray(m.material) ? m.material.map(one) : one(m.material);
  }
}

/** Every texture held to `max` px on its longest side (drawn smaller on a canvas); a compressed one is left as it is. */
function capTextures(root: THREE.Object3D, max: number) {
  const seen = new Set<THREE.Texture>();
  for (const m of meshes(root)) for (const mat of [m.material].flat()) for (const v of Object.values(mat)) {
    const t = v as THREE.Texture;
    if (!t?.isTexture || seen.has(t) || (t as THREE.CompressedTexture).isCompressedTexture) continue;
    seen.add(t);
    const img = t.image as { width?: number; height?: number } | null;
    const w = img?.width ?? 0, h = img?.height ?? 0;
    if (!w || !h || Math.max(w, h) <= max) continue;
    const k = max / Math.max(w, h), cv = document.createElement('canvas');
    cv.width = Math.round(w * k); cv.height = Math.round(h * k);
    cv.getContext('2d')!.drawImage(img as CanvasImageSource, 0, 0, cv.width, cv.height);
    t.image = cv;
    t.needsUpdate = true;
  }
}

/** Thins every mesh in proportion when the model has more than `max` triangles (meshoptimizer, its open borders and seams kept). */
export async function thin(root: THREE.Object3D, max: number) {
  const list = meshes(root), total = list.reduce((a, m) => a + trisOf(m.geometry) * instancesOf(m), 0);
  if (total <= max) return;
  await MeshoptSimplifier.ready;
  const done = new Set<THREE.BufferGeometry>();
  for (const m of list) {
    const g = m.geometry;
    // (a mesh still of several materials, one an animation deforms, keeps its groups: thinning reorders its triangles)
    if (done.has(g) || trisOf(g) < 500 || !g.getAttribute('position') || Array.isArray(m.material)) continue;
    done.add(g);
    const pos = g.getAttribute('position'), n = pos.count, P = new Float32Array(n * 3);
    for (let i = 0; i < n; i++) { P[i * 3] = pos.getX(i); P[i * 3 + 1] = pos.getY(i); P[i * 3 + 2] = pos.getZ(i); }
    const idx = g.index ? new Uint32Array(g.index.array) : Uint32Array.from({ length: n }, (_, i) => i);
    const target = Math.max(3, Math.floor((idx.length * max) / total / 3) * 3);
    const [out] = MeshoptSimplifier.simplify(idx, P, 3, target, 0.02, ['LockBorder']);
    if (out.length && out.length < idx.length) { g.setIndex(new THREE.BufferAttribute(out, 1)); g.clearGroups(); }
  }
}

/** The model's own box, in its units. @internal */
export function boxOf(root: THREE.Object3D) {
  root.updateMatrixWorld(true);
  const b = new THREE.Box3();
  for (const m of meshes(root)) b.union(new THREE.Box3().setFromObject(m));
  return b;
}

/**
 * The edges of a surface that only one triangle has (vertices welded by position): 0 for a closed surface, which a
 * section closes with a solid cap; an open one (a scan's shell, a sheet, a surface with holes) is left hollow.
 */
export function openEdges(g: THREE.BufferGeometry): number {
  return edgeCounts(g).open;
}

/**
 * Whether a section closes it with a solid cap: a surface with no open edge, or with so few (a CAD export's seams, a
 * scan's pinholes: at most 1 in 200 of its edges) that the cap's count still holds but for a sliver at each; a shell
 * open wide (a sheet, a scan with no back) is left hollow.
 */
export function capped(g: THREE.BufferGeometry): boolean {
  const { open, edges } = edgeCounts(g);
  return open <= edges * 0.005;
}

/** Each vertex's id once its position is welded (to a hundred-thousandth of the geometry's size), and the largest. */
function weld(g: THREE.BufferGeometry) {
  const pos = g.getAttribute('position');
  const b = (g.boundingBox ?? (g.computeBoundingBox(), g.boundingBox!)), q = Math.max(1e-9, b.max.distanceTo(b.min) * 1e-5);
  const map = new Map<string, number>(), ids = new Int32Array(pos.count);
  for (let i = 0; i < pos.count; i++) {
    const k = `${Math.round(pos.getX(i) / q)},${Math.round(pos.getY(i) / q)},${Math.round(pos.getZ(i) / q)}`;
    let v = map.get(k);
    if (v === undefined) map.set(k, (v = map.size));
    ids[i] = v;
  }
  return { ids, max: map.size - 1 };
}

/** Its edges (vertices welded by position) and those only one triangle has. */
function edgeCounts(g: THREE.BufferGeometry) {
  const pos = g.getAttribute('position');
  if (!pos) return { open: 0, edges: 0 };
  const vid = weld(g), V = vid.max + 2;
  const n = g.index ? g.index.count : pos.count, at = (i: number) => vid.ids[g.index ? g.index.getX(i) : i]!;
  const count = new Map<number, number>();
  for (let i = 0; i + 2 < n; i += 3) {
    const t = [at(i), at(i + 1), at(i + 2)];
    for (let e = 0; e < 3; e++) {
      const a = t[e]!, c = t[(e + 1) % 3]!;
      if (a === c) continue;
      const key = Math.min(a, c) * V + Math.max(a, c);
      count.set(key, (count.get(key) ?? 0) + 1);
    }
  }
  let open = 0;
  for (const c of count.values()) if (c === 1) open++;
  return { open, edges: count.size };
}

/** One node of a model as inspect() reads it: its id (`n<k>`, for a node with no name), name, place and what it holds. */
export interface ModelNode {
  id: string;
  name: string;
  depth: number;
  /** Meshes and triangles in it and under it. */
  meshes: number;
  tris: number;
  /** Its box's size and centre, in the model's units. */
  size: V3;
  center: V3;
  /** Its materials (name, or the colour of one with none). */
  materials: string[];
  /** Whether every surface under it is closed (a section caps it solid); null for a node with no mesh of its own under it. */
  closed: boolean | null;
}
export interface ModelReport {
  tris: number;
  meshes: number;
  /** The whole model's box, in its units, and the axis it is tallest along. */
  size: V3;
  min: V3;
  materials: { name: string; color: string; metalness: number; roughness: number; map: boolean; transparent: boolean }[];
  textures: number;
  nodes: ModelNode[];
  /** What stood round the thing and was removed at load (dropSurroundings). */
  dropped: string[];
  /** Its own animations (poseAt plays one by name), each with its length in seconds. */
  animations: { name: string; seconds: number }[];
}

const r3 = (v: THREE.Vector3): V3 => [+v.x.toPrecision(4), +v.y.toPrecision(4), +v.z.toPrecision(4)];
const matName = (m: THREE.Material) => m.name || `#${((m as THREE.MeshStandardMaterial).color?.getHexString() ?? 'none')}`;

/** Each node in order (depth first), with its id: the order inspect() lists them and pick() finds them by. @internal */
export function nodesOf(root: THREE.Object3D) {
  const out: { o: THREE.Object3D; id: string; depth: number }[] = [];
  const walk = (o: THREE.Object3D, depth: number) => {
    out.push({ o, id: `n${out.length}`, depth });
    for (const c of o.children) if (!c.userData.noShadow) walk(c, depth + 1);
  };
  walk(root, 0);
  return out;
}

/** What a model holds: its size, materials and every node that holds a mesh, with its triangles, box and whether it is closed. */
export function inspect(root: THREE.Object3D): ModelReport {
  root.updateMatrixWorld(true);
  const closed = new Map<THREE.BufferGeometry, boolean>(), mats = new Map<THREE.Material, true>(), tex = new Set<THREE.Texture>();
  const nodes: ModelNode[] = [];
  for (const { o, id, depth } of nodesOf(root)) {
    const list = meshes(o);
    if (!list.length) continue;
    const box = new THREE.Box3();
    const names = new Set<string>();
    let tris = 0, shut = true;
    for (const m of list) {
      box.union(new THREE.Box3().setFromObject(m));
      tris += trisOf(m.geometry) * instancesOf(m);
      for (const x of [m.material].flat()) {
        names.add(matName(x)); mats.set(x, true);
        for (const v of Object.values(x)) if ((v as THREE.Texture)?.isTexture) tex.add(v as THREE.Texture);
      }
      if (!closed.has(m.geometry)) closed.set(m.geometry, capped(m.geometry));
      shut &&= closed.get(m.geometry)!;
    }
    nodes.push({ id, name: o.name, depth, meshes: list.length, tris, size: r3(box.getSize(new THREE.Vector3())), center: r3(box.getCenter(new THREE.Vector3())), materials: [...names].slice(0, 6), closed: shut });
  }
  const all = boxOf(root);
  return {
    tris: nodes[0]?.tris ?? 0, meshes: nodes[0]?.meshes ?? 0, size: r3(all.getSize(new THREE.Vector3())), min: r3(all.min), textures: tex.size, nodes, dropped: Array.isArray(root.userData.dropped) ? root.userData.dropped : [],
    animations: root.animations.map((c) => ({ name: c.name, seconds: +c.duration.toFixed(2) })),
    materials: [...mats.keys()].map((m) => { const s = m as THREE.MeshStandardMaterial; return { name: matName(m), color: `#${s.color?.getHexString() ?? 'ffffff'}`, metalness: +(s.metalness ?? 0).toFixed(2), roughness: +(s.roughness ?? 1).toFixed(2), map: !!s.map, transparent: m.transparent }; }),
  };
}

/** The nodes worth naming: an only child holding all its parent holds says nothing of its own (a mesh node under its named node). */
export function listed(r: ModelReport): ModelNode[] {
  const only = (i: number) => { const n = r.nodes[i]!; let p = i - 1; while (p >= 0 && r.nodes[p]!.depth >= n.depth) p--; if (p < 0) return false; const up = r.nodes[p]!; return up.tris === n.tris && up.meshes === n.meshes; };
  return r.nodes.filter((_, i) => !only(i));
}

/** The report as lines to read: the model, its materials, then the node tree (nodes with one child that holds it all folded into it). */
export function reportText(r: ModelReport, maxNodes = 220): string {
  const f = (v: V3) => v.map((x) => +x.toPrecision(3)).join(' x ');
  const lines = [`${r.tris.toLocaleString('en')} triangles in ${r.meshes} meshes; size ${f(r.size)} (model units, x y z; y up), lowest point ${r.min.map((x) => +x.toPrecision(3)).join(', ')}; ${r.textures} textures`, `materials: ${r.materials.map((m) => `${m.name} (${m.color}${m.metalness > 0.5 ? ', metal' : ''}${m.map ? ', textured' : ''}${m.transparent ? ', transparent' : ''})`).join('; ')}`, 'nodes (id "name": triangles, size, centre, materials, closed/open):'];
  if (r.dropped?.length) lines.splice(2, 0, `removed at load, standing round the thing rather than in it: ${r.dropped.join('; ')}`);
  if (r.animations?.length) lines.splice(2, 0, `its own animations (poseAt(root, t, name) plays one): ${r.animations.map((a) => `"${a.name}" ${a.seconds} s`).join('; ')}`);
  const shown = listed(r);
  for (const n of shown.slice(0, maxNodes)) lines.push(`${'  '.repeat(Math.min(n.depth, 8))}${n.id} "${n.name}": ${n.tris.toLocaleString('en')} tris, ${f(n.size)} at ${n.center.map((x) => +x.toPrecision(3)).join(', ')}, ${n.materials.join('/')}, ${n.closed ? 'closed' : 'open'}`);
  if (shown.length > maxNodes) lines.push(`... ${shown.length - maxNodes} more nodes`);
  return lines.join('\n');
}

/**
 * The nodes a part names: each entry a node's name (any case), its id from inspect() (`n12`), or a name with `*`
 * for any run of characters ('piston*'). A node holds what is under it.
 */
export function pick(root: THREE.Object3D, names: string[]): THREE.Object3D[] {
  const all = nodesOf(root), out: THREE.Object3D[] = [];
  for (const raw of names) {
    const s = String(raw).trim();
    if (!s) continue;
    const re = new RegExp(`^${s.toLowerCase().replace(/[.+?^${}()|[\]\\]/g, '\\$&').replace(/\*/g, '.*')}$`);
    for (const n of all) if ((n.id === s || re.test(n.o.name.toLowerCase())) && !out.includes(n.o)) out.push(n.o);
  }
  return out;
}

/**
 * The meshes under `nodes` (each once, skipping `taken` and adding to it) baked through their world matrices and
 * `matrix` into one geometry with a group per material, its materials in order: a part the cutaway handles as one
 * mesh. Null when they hold no mesh.
 */
export function partGeometry(nodes: THREE.Object3D[], matrix: THREE.Matrix4, taken = new Set<THREE.Mesh>()): { geometry: THREE.BufferGeometry; materials: THREE.Material[]; tris: number } | null {
  const pieces: THREE.BufferGeometry[] = [], materials: THREE.Material[] = [];
  const M = new THREE.Matrix4(), I = new THREE.Matrix4();
  for (const node of nodes) for (const m of meshes(node)) {
    if (taken.has(m)) continue;
    taken.add(m);
    const src = m.geometry;
    if (!src.getAttribute('position')) continue;
    const mats = [m.material].flat();
    const groups = Array.isArray(m.material) && src.groups.length ? src.groups : [{ start: 0, count: src.index ? src.index.count : src.getAttribute('position').count, materialIndex: 0 }];
    for (let k = 0; k < instancesOf(m); k++) {
      if ((m as THREE.InstancedMesh).isInstancedMesh) { (m as THREE.InstancedMesh).getMatrixAt(k, I); M.multiplyMatrices(m.matrixWorld, I); } else M.copy(m.matrixWorld);
      M.premultiply(matrix);
      for (const gr of groups) {
        const g = clean(src, gr.start, gr.count);
        g.applyMatrix4(M);
        pieces.push(g);
        materials.push(mats[gr.materialIndex ?? 0] ?? mats[0]!);
      }
    }
  }
  if (!pieces.length) return null;
  const geometry = pieces.length === 1 ? pieces[0]! : mergeGeometries(pieces, true);
  if (!geometry) throw new Error('model: a part\'s meshes could not be joined');
  if (pieces.length > 1) pieces.forEach((g) => g.dispose());
  else geometry.addGroup(0, geometry.index!.count, 0);
  return { geometry, materials, tris: trisOf(geometry) };
}

/** A range of a geometry's triangles as an indexed geometry of position, normal, uv and colour only (so any two join: white where it had none). */
function clean(src: THREE.BufferGeometry, start: number, count: number) {
  const g = new THREE.BufferGeometry();
  const pos = src.getAttribute('position'), nor = src.getAttribute('normal'), uv = src.getAttribute('uv'), col = src.getAttribute('color');
  const copy = (a: THREE.BufferAttribute | THREE.InterleavedBufferAttribute, n: number) => {
    const out = new Float32Array(a.count * n);
    for (let i = 0; i < a.count; i++) for (let c = 0; c < n; c++) out[i * n + c] = a.getComponent(i, c);
    return new THREE.BufferAttribute(out, n);
  };
  g.setAttribute('position', copy(pos, 3));
  g.setAttribute('uv', uv ? copy(uv, 2) : new THREE.BufferAttribute(new Float32Array(pos.count * 2), 2));
  // (getX/Y/Z read a normalized colour as 0..1; a scan's colours are often its only paint)
  const c = new Float32Array(pos.count * 3).fill(1);
  if (col) for (let i = 0; i < pos.count; i++) { c[i * 3] = col.getX(i); c[i * 3 + 1] = col.getY(i); c[i * 3 + 2] = col.getZ(i); }
  g.setAttribute('color', new THREE.BufferAttribute(c, 3));
  const idx = src.index ? Uint32Array.from({ length: Math.min(count, src.index.count - start) }, (_, i) => src.index!.getX(start + i)) : Uint32Array.from({ length: Math.min(count, pos.count - start) }, (_, i) => start + i);
  g.setIndex(new THREE.BufferAttribute(idx, 1));
  if (nor) g.setAttribute('normal', copy(nor, 3)); else g.computeVertexNormals();
  return g;
}

/**
 * A model's assembly: the nodes its maker grouped it into (the children of the first node with more than one that
 * holds a mesh, by their report ids), 2 to `max` of them, or none.
 */
export function assemblyOf(root: THREE.Object3D, max = 30): string[] {
  const ids = new Map(nodesOf(root).map((n) => [n.o, n.id]));
  const holds = (o: THREE.Object3D) => { let any = false; o.traverse((x) => { any ||= (x as THREE.Mesh).isMesh === true && !x.userData.noShadow; }); return any; };
  let node: THREE.Object3D = root;
  for (;;) {
    const kids = node.children.filter((c) => !c.userData.noShadow && holds(c));
    if (kids.length === 1) { node = kids[0]!; continue; }
    return kids.length >= 2 && kids.length <= max ? kids.map((k) => ids.get(k)!).filter(Boolean) : [];
  }
}
