// A model's contact sheet (bun scripts/render.ts model media/<file>): what a found model really is before a film uses
// it. Nine views on one sheet, each 600 px: front, right, back; top, three-quarter from above and from below; the
// model cut through its middle (its insides, or the hollow of a shell), seen through as x-ray glass, and its parts
// map (each part in its own colour, named by its id and name from the report). The page sets window.__model.
import * as THREE from 'three';
import { envTexture } from './env';
import { F, font, loadFonts } from './type';
import { loadModel, inspect, reportText, boxOf, nodesOf, listed, type ModelReport } from './realModel';

declare global { interface Window { __model?: { png: string; report: ModelReport; text: string } | { error: string } } }

const CELL = 600, COLS = 3;

/** @internal */
export async function sheetPage(url: string) {
  try {
    const gl = document.createElement('canvas');
    gl.width = gl.height = CELL;
    const r = new THREE.WebGLRenderer({ canvas: gl, antialias: true, preserveDrawingBuffer: true });
    r.setPixelRatio(1);
    r.toneMapping = THREE.ACESFilmicToneMapping;
    r.localClippingEnabled = true;
    await loadFonts();
    const root = await loadModel(url, r);
    const report = inspect(root);
    const png = sheet(r, root, report, url.split('/').pop() ?? url);
    r.dispose();
    window.__model = { png, report, text: reportText(report) };
  } catch (e) {
    window.__model = { error: String((e as Error)?.stack ?? e) };
  }
}

function sheet(r: THREE.WebGLRenderer, root: THREE.Group, report: ModelReport, title: string) {
  const scene = new THREE.Scene();
  scene.background = new THREE.Color(0xe6ddd4);
  scene.environment = envTexture(r, 'studio');
  const key = new THREE.DirectionalLight(0xffffff, 1.6);
  scene.add(key, new THREE.AmbientLight(0xffffff, 0.25));
  scene.add(root);
  const box = boxOf(root), c = box.getCenter(new THREE.Vector3()), R = Math.max(1e-6, box.getBoundingSphere(new THREE.Sphere()).radius);
  const cam = new THREE.PerspectiveCamera(30, 1, R * 0.01, R * 20);
  const out = document.createElement('canvas');
  out.width = CELL * COLS; out.height = CELL * 3 + 70;
  const x = out.getContext('2d')!;
  x.fillStyle = '#111'; x.fillRect(0, 0, out.width, out.height);
  const dist = R / Math.sin((15 * Math.PI) / 180) * 1.02;
  const corners = [0, 1, 2, 3, 4, 5, 6, 7].map((k) => new THREE.Vector3(k & 1 ? box.max.x : box.min.x, k & 2 ? box.max.y : box.min.y, k & 4 ? box.max.z : box.min.z));
  // (each view fills its cell: the box's corners projected, the camera brought in until the widest reaches 90% of it)
  const view = (dir: THREE.Vector3) => {
    dir.normalize();
    cam.up.set(0, 1, 0); if (Math.abs(dir.y) > 0.99) cam.up.set(0, 0, -1);
    let d = dist;
    for (let i = 0; i < 3; i++) {
      cam.position.copy(c).addScaledVector(dir, d); cam.lookAt(c); cam.updateMatrixWorld(); cam.updateProjectionMatrix();
      const ext = Math.max(...corners.map((p) => { const q = p.clone().project(cam); return Math.max(Math.abs(q.x), Math.abs(q.y)); }));
      d = Math.max(R * 1.05, d * ext / 0.9);
    }
    cam.position.copy(c).addScaledVector(dir, d); cam.lookAt(c);
    key.position.copy(cam.position).add(new THREE.Vector3(-R, R * 2, R));
  };
  const mats: THREE.Material[] = [];
  root.traverse((o) => { for (const m of [(o as THREE.Mesh).material ?? []].flat()) if (!mats.includes(m)) mats.push(m); });
  const keep = mats.map((m) => ({ m, side: m.side, transparent: m.transparent, opacity: m.opacity, depthWrite: m.depthWrite, clip: m.clippingPlanes }));
  const restore = () => { for (const k of keep) Object.assign(k.m, { side: k.side, transparent: k.transparent, opacity: k.opacity, depthWrite: k.depthWrite, clippingPlanes: k.clip }); mats.forEach((m) => (m.needsUpdate = true)); };
  const cells: [string, () => void][] = [
    ['front', () => view(new THREE.Vector3(0, 0, 1))], ['right', () => view(new THREE.Vector3(1, 0, 0))], ['back', () => view(new THREE.Vector3(0, 0, -1))],
    ['top', () => view(new THREE.Vector3(0, 1, 0))], ['three-quarter', () => view(new THREE.Vector3(-0.7, 0.55, 1))], ['from below', () => view(new THREE.Vector3(0.8, -0.6, 0.9))],
    ['cut at its middle (front half removed)', () => { view(new THREE.Vector3(-0.5, 0.35, 1)); const p = new THREE.Plane(new THREE.Vector3(0, 0, -1), c.z); for (const m of mats) { m.clippingPlanes = [p]; m.side = THREE.DoubleSide; m.needsUpdate = true; } }],
    ['x-ray', () => { view(new THREE.Vector3(-0.7, 0.55, 1)); for (const m of mats) { m.transparent = true; m.opacity = 0.22; m.depthWrite = false; m.side = THREE.DoubleSide; m.needsUpdate = true; } }],
  ];
  cells.forEach(([label, set], i) => {
    restore();
    set();
    r.render(scene, cam);
    x.drawImage(r.domElement, (i % COLS) * CELL, Math.floor(i / COLS) * CELL);
    tag(x, label, (i % COLS) * CELL, Math.floor(i / COLS) * CELL);
  });
  restore();
  partsMap(r, scene, root, report, cam, view, x, CELL * 2, CELL * 2);
  x.fillStyle = '#fff'; x.font = font(F.grotesk(100, 700), 26);
  x.fillText(`${title}: ${report.tris.toLocaleString('en')} triangles, ${report.size.map((v) => +v.toPrecision(3)).join(' x ')} units`, 16, CELL * 3 + 44);
  return out.toDataURL('image/png');
}

/** The parts map: the deepest listed nodes (the report's leaves, the 30 largest), each flat in its own colour, its id and name on it. */
function partsMap(r: THREE.WebGLRenderer, scene: THREE.Scene, root: THREE.Group, report: ModelReport, cam: THREE.PerspectiveCamera, view: (d: THREE.Vector3) => void, x: CanvasRenderingContext2D, ox: number, oy: number) {
  view(new THREE.Vector3(-0.7, 0.55, 1));
  const byId = new Map(nodesOf(root).map((n) => [n.id, n.o]));
  const ids = report.nodes.map((n) => n.id);
  const shown = listed(report);
  const leaves = shown.filter((n, i) => !(shown[i + 1] && shown[i + 1]!.depth > n.depth)).sort((a, b) => Math.max(...b.size) - Math.max(...a.size)).slice(0, 30);
  const saved = new Map<THREE.Mesh, THREE.Material | THREE.Material[]>();
  const flat: THREE.Material[] = [];
  leaves.forEach((n, k) => {
    const color = new THREE.Color().setHSL((k * 0.618) % 1, 0.65, 0.55), m = new THREE.MeshLambertMaterial({ color });
    flat.push(m);
    byId.get(n.id)?.traverse((o) => { const me = o as THREE.Mesh; if (me.isMesh && !saved.has(me)) { saved.set(me, me.material); me.material = m; } });
  });
  const grey = new THREE.MeshLambertMaterial({ color: 0x8a8a8a, transparent: true, opacity: 0.35 });
  root.traverse((o) => { const me = o as THREE.Mesh; if (me.isMesh && !saved.has(me)) { saved.set(me, me.material); me.material = grey; } });
  r.render(scene, cam);
  x.drawImage(r.domElement, ox, oy);
  for (const [me, m] of saved) me.material = m;
  [...flat, grey].forEach((m) => m.dispose());
  x.font = font(F.grotesk(87.5, 700), 15);
  const taken: [number, number][] = [];
  for (const n of leaves) {
    const p = new THREE.Vector3(...n.center).project(cam);
    let px = ox + (p.x * 0.5 + 0.5) * CELL, py = oy + (0.5 - p.y * 0.5) * CELL;
    while (taken.some(([a, b]) => Math.abs(a - px) < 90 && Math.abs(b - py) < 18)) py += 18;
    taken.push([px, py]);
    const s = `${n.id} ${n.name}`.slice(0, 22), w = x.measureText(s).width + 8;
    px = Math.min(Math.max(px - w / 2, ox), ox + CELL - w);
    x.fillStyle = 'rgba(0,0,0,0.7)'; x.fillRect(px, py - 13, w, 18);
    x.fillStyle = '#fff'; x.fillText(s, px + 4, py + 1);
  }
  tag(x, `parts map (${ids.length} nodes listed)`, ox, oy);
}

function tag(x: CanvasRenderingContext2D, s: string, ox: number, oy: number) {
  x.font = font(F.grotesk(100, 700), 20);
  const w = x.measureText(s).width + 16;
  x.fillStyle = 'rgba(0,0,0,0.75)'; x.fillRect(ox + 8, oy + 8, w, 30);
  x.fillStyle = '#fff'; x.fillText(s, ox + 16, oy + 30);
}
