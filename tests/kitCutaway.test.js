// The kit's cutaway (engine/src/engine/cutaway.ts): the section's keys, the carve, the drawing's edges and the
// cut's outline, the glass's fade, the anchors and the shapes a seam carries, and the callouts that name the
// parts. Its pure paths and a Cutaway in a Stage lit by a World (no renderer: the cut, the anchors and the
// drawing are computed on the CPU) run here under bun against a Canvas2D stand-in that records every mark.
require("./_env"); // isolated even when run on its own
const test = require("node:test");
const assert = require("node:assert/strict");
const path = require("node:path");
const { spawnSync } = require("node:child_process");

const { hasBun, hasEngine } = require("./_fixtures");

const ENGINE = path.join(__dirname, "..", "engine");

const PROBE = String.raw`
let calls = [];
class Ctx {
  constructor() { this.font = '10px "x"'; this.T = [1, 0, 0, 1, 0, 0]; this.stack = []; this.fillStyle = '#000'; this.strokeStyle = '#000'; this.lineWidth = 1; this.globalAlpha = 1; }
  measureText(s) { const px = parseFloat(/([\d.]+)px/.exec(this.font)[1]); return { width: Array.from(s).length * px * 0.55, fontBoundingBoxAscent: px * 0.8, fontBoundingBoxDescent: px * 0.2 }; }
  save() { this.stack.push([this.T.slice(), this.fillStyle, this.strokeStyle, this.lineWidth, this.globalAlpha]); }
  restore() { const s = this.stack.pop(); if (s) [this.T, this.fillStyle, this.strokeStyle, this.lineWidth, this.globalAlpha] = s; }
  translate(x, y) { const [a, b, c, d, e, f] = this.T; this.T = [a, b, c, d, e + a * x + c * y, f + b * x + d * y]; }
  scale(sx, sy) { const [a, b, c, d, e, f] = this.T; this.T = [a * sx, b * sx, c * sy, d * sy, e, f]; }
  rotate() {} setTransform(a, b, c, d, e, f) { this.T = [a, b, c, d, e, f]; }
  getTransform() { const [a, b, c, d, e, f] = this.T; return { a, b, c, d, e, f }; }
  fillText(s, x, y) { calls.push(['text', s, Math.round(x), Math.round(y)]); }
  strokeText(s) { calls.push(['halo', s]); }
  fillRect(x, y, w, h) { calls.push(['rect', Math.round(x), Math.round(y), Math.round(w), Math.round(h)]); }
  strokeRect() {} fill() { calls.push(['fill', this.fillStyle]); } stroke() { calls.push(['stroke', this.strokeStyle, this.lineWidth]); }
  beginPath() {} moveTo() {} lineTo() {} closePath() {} arc() {} rect() {} ellipse() {} clip() {} roundRect() {} setLineDash() {}
  createLinearGradient() { return { addColorStop() {} }; }
  // (the World's materials paint their grain and tooth maps on a canvas)
  createImageData(w, h) { return { data: new Uint8ClampedArray(w * h * 4), width: w, height: h }; }
  putImageData() {} drawImage() {}
}
globalThis.document = { createElement: () => ({ getContext: () => new Ctx() }) };
const warns = [];
console.warn = (m) => warns.push(String(m));
const THREE = await import('three');
const K = await import('./src/engine/cutaway.ts');
const { Stage } = await import('./src/engine/stage.ts');
const { World } = await import('./src/engine/stage.ts');
const take = () => { const k = calls; calls = []; return k; };
const r3 = (v) => (Number.isFinite(v) ? Math.round(v * 1000) / 1000 : String(v));
const v3 = (a) => a.map(r3);
const planes = (cp) => ({ n: v3(cp.n), d: r3(cp.d), side: v3(cp.side), stop: r3(cp.stop) });
const len = (a) => { let L = 0; for (let i = 0; i + 5 < a.length; i += 6) L += Math.hypot(a[i + 3] - a[i], a[i + 4] - a[i + 1], a[i + 5] - a[i + 2]); return r3(L); };
const out = {};

// ---- the section's keys
const keys = [{ t: 1, at: 4 }, { t: 3, at: 0, move: 1 }, { t: 5, reach: 0.5, move: 2, ease: 'snap' }];
out.keys = {
  before: planes(K.cutPlanesAt(keys, 0)), first: planes(K.cutPlanesAt(keys, 1)), held: r3(K.cutPlanesAt(keys, 1.9).d),
  mid: r3(K.cutPlanesAt(keys, 2.5).d), midEase: r3(4 + (0 - 4) * 0.5), landed: planes(K.cutPlanesAt(keys, 3)),
  reachMid: r3(K.cutPlanesAt(keys, 4).stop), reachEnd: planes(K.cutPlanesAt(keys, 9)),
  same: JSON.stringify(K.cutPlanesAt(keys, 2.37)) === JSON.stringify(K.cutPlanesAt(keys, 2.37)),
  empty: planes(K.cutPlanesAt([], 2)), nan: planes(K.cutPlanesAt(keys, NaN)), undef: planes(K.cutPlanesAt(keys, undefined)),
  single: [planes(K.cutPlanesAt([{ t: 2, at: 1.5 }], 0)), planes(K.cutPlanesAt([{ t: 2, at: 1.5 }], 7))],
  zero: planes(K.cutPlanesAt([{ t: 0, at: 0, reach: 0 }], 0)),
  origin: r3(K.cutPlanesAt([{ t: 0, at: 1 }], 0, { origin: [0, 0, 2] }).d),
  normals: [v3(K.cutNormal(0, 0)), v3(K.cutNormal(Math.PI / 2, 0)), v3(K.cutNormal(0, Math.PI / 2))],
  sides: [v3(K.cutSideOf([0, 0, 1], 'right')), v3(K.cutSideOf([0, 0, 1], 'left')), v3(K.cutSideOf([0, 0, 1], 'top')), v3(K.cutSideOf([0, 1, 0], 'right'))],
  removes: (() => { const cp = K.cutPlanesAt([{ t: 0, at: 0, reach: 0 }], 0); return [K.cutRemoves(cp, [0.5, 0, 0.5]), K.cutRemoves(cp, [-0.5, 0, 0.5]), K.cutRemoves(cp, [0.5, 0, -0.5]), K.cutRemoves(K.cutPlanesAt([], 0), [0, 0, 9])]; })(),
};

// ---- the drawing: edges of a box and of a carved box, spans the cut keeps, the cut's outline, silhouettes
const box = new THREE.BoxGeometry(2, 1, 2);
const notch = () => K.carve(new THREE.BoxGeometry(2, 1, 2), [{ geometry: new THREE.BoxGeometry(1.2, 2, 1.2), matrix: new THREE.Matrix4().makeTranslation(0.6, 0.6, 0.6) }]);
const eb = K.edgeSet(box), en = K.edgeSet(notch());
const sphere = K.edgeSet(new THREE.SphereGeometry(1, 24, 16));
const sil = K.silhouetteEdges(sphere.smooth, [0, 0, 10]);
// (a surface drawn twice, back to back, as many exported models are: each triangle again with its winding reversed)
const twice = (g) => { const a = g.toNonIndexed().getAttribute('position').array, b = new Float32Array(a.length); for (let i = 0; i < a.length; i += 9) { b.set(a.subarray(i, i + 3), i); b.set(a.subarray(i + 6, i + 9), i + 3); b.set(a.subarray(i + 3, i + 6), i + 6); } const o = new THREE.BufferGeometry(); o.setAttribute('position', new THREE.BufferAttribute(Float32Array.from([...a, ...b]), 3)); return o; };
const twiceSphere = K.edgeSet(twice(new THREE.SphereGeometry(1, 24, 16))), twiceBox = K.edgeSet(twice(new THREE.BoxGeometry(2, 1, 2)));
const silR = sil.map((i) => Math.hypot(sphere.smooth[i], sphere.smooth[i + 1]));
const half = { n: [0, 0, 1], d: 0, side: [1, 0, 0], stop: -Infinity };
const quarter = { n: [0, 0, 1], d: 0, side: [1, 0, 0], stop: 0 };
out.edges = {
  box: [eb.crease.length / 6, len(eb.crease), eb.smooth.length, r3(eb.radius), v3(eb.center)],
  notch: [len(en.crease), en.smooth.length],
  sphere: [sphere.crease.length, sil.length > 20, silR.every((r) => r > 0.97), r3(sphere.radius)],
  kept: [K.keptSpans([0, 0, -1], [0, 0, 1], half).map((s) => s.map(r3)), K.keptSpans([0, 0, -1], [0, 0, -0.5], half).map((s) => s.map(r3)), K.keptSpans([0, 0, 0.5], [0, 0, 1], half).length, K.keptSpans([-1, 0, 0.5], [1, 0, 0.5], quarter).map((s) => s.map(r3))],
  section: [len(K.sectionSegments(eb.tris, half)), len(K.sectionSegments(eb.tris, quarter)), K.sectionSegments(eb.tris, { n: [0, 0, 1], d: 5, side: [1, 0, 0], stop: -Infinity }).length, K.sectionSegments(eb.tris, { n: [0, 0, 1], d: Infinity, side: [1, 0, 0], stop: -Infinity }).length],
  twice: [twiceSphere.crease.length, K.silhouetteEdges(twiceSphere.smooth, [0, 0, 10]).length > 20, twiceBox.crease.length / 6],
  empty: [K.edgeSet(new THREE.BufferGeometry()).crease.length, K.sectionSegments([], half).length, K.silhouetteEdges([], [0, 0, 1]).length],
};

// ---- the carve: groups 0 (own) and 1 (made), the same triangles every time, each op
const c1 = notch(), c2 = notch();
const bore = K.carve(new THREE.BoxGeometry(2, 1, 2), [new THREE.CylinderGeometry(0.3, 0.3, 3, 24)]);
const keep = K.carve(new THREE.BoxGeometry(2, 1, 2), [{ geometry: new THREE.BoxGeometry(1, 1, 1), matrix: new THREE.Matrix4().makeTranslation(1, 0, 0) }], 'intersect');
const add = K.carve(new THREE.BoxGeometry(2, 1, 2), [{ geometry: new THREE.BoxGeometry(1, 1, 1), matrix: new THREE.Matrix4().makeTranslation(0, 1, 0) }], 'add');
const bb = (g) => { g.computeBoundingBox(); return [...g.boundingBox.min.toArray(), ...g.boundingBox.max.toArray()].map(r3); };
out.carve = {
  groups: c1.groups.map((g) => g.materialIndex), same: JSON.stringify(Array.from(c1.getAttribute('position').array)) === JSON.stringify(Array.from(c2.getAttribute('position').array)),
  bore: [bore.groups.map((g) => g.materialIndex), r3(K.edgeSet(bore).radius)],
  keep: bb(keep), add: bb(add), none: K.carve(new THREE.BoxGeometry(2, 1, 2), []).groups.map((g) => g.materialIndex),
  warns: warns.filter((w) => /deprecated/i.test(w)).length,
};

// ---- the glass
const g = { at: 2, dur: 1, until: 6 };
out.ghost = [K.ghostAt(g, 0), K.ghostAt(g, 2), r3(K.ghostAt(g, 2.5)), K.ghostAt(g, 3), K.ghostAt(g, 5.9), K.ghostAt(g, 9), K.ghostAt({ at: undefined }, 5), K.ghostAt(undefined, 5), K.ghostAt(g, NaN)];

// ---- a Cutaway in a Stage lit by a World: anchors, shapes, the drawing
const mk = (ks) => {
  const st = new Stage({ fov: 30 }), w = new World(st, { light: 'studio' });
  const cut = new K.Cutaway(st, w, { keys: ks });
  const outer = cut.add(new THREE.Mesh(new THREE.BoxGeometry(2, 1, 2), w.mats.matte([0.4, 0.4, 0.4])), { name: 'box', section: { fill: [0.3, 0.3, 0.3] }, ghost: { at: 4, dur: 1 } });
  const balls = new THREE.InstancedMesh(new THREE.SphereGeometry(0.1, 12, 8), w.mats.metal([0.6, 0.6, 0.6], 0.3), 3);
  [-0.6, 0, 0.6].forEach((x, i) => balls.setMatrixAt(i, new THREE.Matrix4().makeTranslation(x, -0.7, 0)));
  cut.add(balls, { name: 'balls' });
  st.look([0, 3, 8], [0, 0, 0]);
  return { st, cut, outer };
};
const A = mk([{ t: 0, at: 0 }]), B = mk([{ t: 0, at: 0 }]), N = mk([]);
const sh = (s) => (s ? { rect: s.rect.map(r3), center: s.center.map(r3), hull: s.hull.length, segs: s.segs.length } : null);
const lines = (m, t) => { m.st.lines.clear(); m.cut.pose(t); m.cut.drawLines(); return m.st.lines.count; };
const sBox = A.cut.shape('box', 1);
const corner = new THREE.Vector3(1, 0.5, 0).project(A.st.cam);
out.cutaway = {
  names: A.cut.names,
  anchor: [A.cut.anchor([0, 0, 0], 1), A.cut.anchor([0, 0, -0.9], 1), A.cut.anchor([0, 0, -0.9], 4.5), A.cut.anchor([0, 0, 30], 1), N.cut.anchor([0, 0, -0.9], 1)].map((a) => ({ x: r3(a.x), y: r3(a.y), front: a.front, hidden: a.hidden })),
  onPlane: v3(A.cut.onPlane([0.3, 0.2, 5], 1)), offPlane: v3(N.cut.onPlane([0.3, 0.2, 5], 1)),
  shape: sh(sBox), hullOnCorner: sBox.hull.some(([x, y]) => Math.abs(x - (corner.x * 0.5 + 0.5) * 1080) < 1e-6 && Math.abs(y - (0.5 - corner.y * 0.5) * 1920) < 1e-6),
  same: JSON.stringify(A.cut.shape('box', 1)) === JSON.stringify(B.cut.shape('box', 1)),
  part: sh(A.cut.shape('box', 1, { of: 'part' })), balls: sh(A.cut.shape('balls', 1)), byIndex: JSON.stringify(A.cut.shape(0, 1)) === JSON.stringify(sBox),
  none: [N.cut.shape('box', 1), A.cut.shape('nothing', 1), A.cut.shape('box', NaN) === null, sh(N.cut.shape('box', 1, { of: 'part' })) !== null],
  lines: [lines(A, 1), lines(A, 1), lines(B, 1), lines(N, 1)],
  ghost: [A.cut.ghostOf('box', 3), A.cut.ghostOf('box', 6), A.cut.ghostOf('balls', 6), A.cut.ghostOf('nothing', 6)],
};

// ---- hulls, label rows, callouts
out.hull = [K.hull2D([[0, 0], [10, 0], [10, 10], [0, 10], [5, 5], [5, 0], [0, 0]]), K.hull2D([]), K.hull2D([[3, 4]]), K.hull2D([[0, 0], [1, 1], [2, 2]]), K.hull2D([[0, 0], [NaN, 3], [4, 0], [0, 4]])];
out.column = [K.labelColumn([500, 520, 510]), K.labelColumn([]), K.labelColumn([700]), K.labelColumn([NaN, 400]), K.labelColumn([100, 1200], { top: 250, bottom: 1160, gap: 60 }), K.labelColumn([1150, 1150, 1150], { bottom: 1160, gap: 60 })];
const c = new Ctx();
const a = { x: 600, y: 900, front: true, hidden: false, depth: 3 };
take();
K.cutCallout(c, a, [410, 880], 'GPU die', 1.9, 2); const before = take().length;
K.cutCallout(c, { ...a, hidden: true }, [410, 880], 'GPU die', 3, 2); const hidden = take().length;
K.cutCallout(c, { ...a, front: false }, [410, 880], 'GPU die', 3, 2); const behind = take().length;
K.cutCallout(c, null, [410, 880], 'GPU die', 3, 2); const nul = take().length;
K.cutCallout(c, a, [410, 880], 'GPU die', 3, undefined); const unsaid = take().length;
K.cutCallout(c, { ...a, x: NaN }, [410, 880], 'GPU die', 3, 2); const nan = take().length;
K.cutCallout(c, a, [410, 880], 'GPU die', 2.1, 2); const drawing = take();
K.cutCallout(c, a, [410, 880], 'GPU die', 3, 2); const up = take();
K.cutCallout(c, a, [410, 880], 'GPU die', 3, 2); const again = take();
K.cutCallout(c, a, [410, 880], 'GPU die', 3, 2, { alpha: 0 }); const gone = take().length;
K.cutCallout(c, a, [410, 880], 'GPU die', 3, 2, { side: 'right' }); const right = take();
const texts = (k) => k.filter((x) => x[0] === 'text').map((x) => x[1]);
const plates = (k) => k.filter((x) => x[0] === 'rect');
out.callout = {
  before, hidden, behind, nul, unsaid, nan, gone, drawingText: texts(drawing), drawingStrokes: drawing.filter((x) => x[0] === 'stroke').length, upText: texts(up), upStrokes: up.filter((x) => x[0] === 'stroke').length,
  same: JSON.stringify(up) === JSON.stringify(again), leftOf: up.filter((x) => x[0] === 'text').every((x) => x[2] <= 410),
  plate: (() => { const p = plates(up)[0], t = up.find((x) => x[0] === 'text'); return p && t ? [p[1] < t[2], p[1] + p[3] >= 410, p[2] < 880 && p[2] + p[4] > 880] : null; })(),
  rightOf: right.filter((x) => x[0] === 'text').every((x) => x[2] >= 410), plateFirst: up.findIndex((x) => x[0] === 'rect') < up.findIndex((x) => x[0] === 'text'),
};
out.warns = warns.filter((w) => !w.startsWith('motion:'));

console.log(JSON.stringify(out));
`;

let probed = null;
/** The probe's results (run once; on Windows bun is often an npm .cmd shim: the bun.exe it launches, as the factory runs it). */
function probe() {
  if (probed) return probed;
  const r = spawnSync(require("../lib/opus").resolveBin("bun"), ["-e", PROBE], { cwd: ENGINE, encoding: "utf8", windowsHide: true, timeout: 120000 });
  assert.equal(r.status, 0, r.stderr);
  probed = JSON.parse(String(r.stdout).trim().split("\n").pop());
  return probed;
}
const needs = { skip: !(hasBun && hasEngine) && "needs bun and the engine's install (npm run engine:install)", timeout: 150000 };

const NONE = { n: [0, 0, 1], d: "Infinity", side: [1, 0, 0], stop: "-Infinity" };

test("section keys: nothing is cut before the first key's values, the plane holds, moves over its last `move` seconds on its ease and lands", needs, () => {
  const { keys } = probe();
  assert.deepEqual(keys.before, { ...NONE, d: 4 }, "before its first key the plane stands at the first key's place");
  assert.deepEqual(keys.first, keys.before);
  assert.equal(keys.held, 4, "held until the move begins (move 1 s before t 3)");
  assert.equal(keys.mid, keys.midEase, "halfway through on EASE.move (symmetric: half the way)");
  assert.deepEqual(keys.landed, { ...NONE, d: 0 });
  assert.ok(Number.isFinite(keys.reachMid) && keys.reachMid < -1000, `a reach eased in from Infinity comes in from far off (${keys.reachMid}): animate between finite values`);
  assert.deepEqual(keys.reachEnd, { n: [0, 0, 1], d: 0, side: [1, 0, 0], stop: -0.5 }, "missing fields carry the key before's (at 0), reach 0.5 stops at -0.5");
  assert.equal(keys.same, true, "the same t gives the same cut");
});

test("section keys: no keys, NaN or undefined t cut nothing; one key holds; reach 0 is a quarter; the origin offsets the plane", needs, () => {
  const { keys } = probe();
  assert.deepEqual(keys.empty, NONE);
  assert.deepEqual(keys.nan, NONE);
  assert.deepEqual(keys.undef, NONE);
  assert.deepEqual(keys.single, [{ ...NONE, d: 1.5 }, { ...NONE, d: 1.5 }]);
  assert.deepEqual(keys.zero, { n: [0, 0, 1], d: 0, side: [1, 0, 0], stop: 0 });
  assert.equal(keys.origin, 3, "at 1 past an origin at z 2");
  assert.deepEqual(keys.normals, [[0, 0, 1], [1, 0, 0], [0, 1, 0]], "yaw 0 faces +z, yaw PI/2 +x, tilt PI/2 cuts from the top");
  assert.deepEqual(keys.sides, [[1, 0, 0], [-1, 0, 0], [0, 1, 0], [1, 0, 0]], "right of a +z cut is +x; a level cut falls back to +x");
  assert.deepEqual(keys.removes, [true, false, false, false], "a quarter takes only what is past both planes");
});

test("drawing: a box's twelve creases, a notched box's 25.8 of edge (T-junctions welded), a sphere's silhouette at its rim", needs, () => {
  const { edges } = probe();
  assert.deepEqual(edges.box, [12, 20, 0, 1.5, [0, 0, 0]]);
  assert.deepEqual(edges.notch, [25.8, 0], "the carve's split edges are one edge, none left open");
  assert.equal(edges.sphere[0], 0, "a sphere has no crease");
  assert.equal(edges.sphere[1], true);
  assert.equal(edges.sphere[2], true, "its silhouette runs round its rim seen from +z");
  assert.equal(edges.sphere[3], 1);
  assert.deepEqual(edges.twice, [0, true, 12], "a surface drawn twice back to back draws as once: no crease on the sphere, its rim still a silhouette, the box's 12 edges");
  assert.deepEqual(edges.empty, [0, 0, 0], "an empty geometry draws nothing");
});

test("drawing: the cut keeps the spans short of it, and its outline is the section's perimeter (a quarter's two faces)", needs, () => {
  const { edges } = probe();
  assert.deepEqual(edges.kept[0], [[0, 0.5]], "a line through the plane is kept up to it");
  assert.deepEqual(edges.kept[1], [[0, 1]], "one short of it is whole");
  assert.equal(edges.kept[2], 0, "one past it is gone");
  assert.deepEqual(edges.kept[3], [[0, 0.5]], "a quarter keeps the half of the line short of its stop");
  assert.equal(edges.section[0], 6, "the section of a 2 x 1 box: 2 + 1 + 2 + 1");
  assert.equal(edges.section[1], 6, "a quarter's two faces, each three sides of a 1 x 1 square");
  assert.equal(edges.section[2], 0, "a plane that misses draws no outline");
  assert.equal(edges.section[3], 0, "nor does no plane");
});

test("carve: the part's own faces in group 0, the cut's in group 1, the same triangles every time, for every op", needs, () => {
  const { carve } = probe();
  assert.deepEqual(carve.groups, [0, 1]);
  assert.equal(carve.same, true);
  assert.deepEqual(carve.bore[0], [0, 1]);
  assert.equal(carve.bore[1], 1.5);
  assert.deepEqual(carve.keep, [0.5, -0.5, -0.5, 1, 0.5, 0.5], "intersect keeps what lies inside the cutter");
  assert.deepEqual(carve.add, [-1, -0.5, -1, 1, 1.5, 1], "add joins it");
  assert.deepEqual(carve.none, [0], "no cutters: the part's own faces only");
  assert.equal(carve.warns, 0, "the csg library builds its trees with the option three-mesh-bvh takes (its patch, engine/patches): no deprecation notice");
});

test("glass: nothing before its word, EASE.move over its dur, glass until `until`, nothing for no word or NaN", needs, () => {
  const { ghost } = probe();
  assert.deepEqual(ghost, [0, 0, 0.5, 1, 1, 0, 0, 0, 0]);
});

test("cutaway: anchors land where the camera puts them and are hidden behind a cap, never behind glass; nothing cut hides nothing", needs, () => {
  const { cutaway } = probe();
  assert.deepEqual(cutaway.names, ["box", "balls"]);
  const [face, inside, glass, behind, uncut] = cutaway.anchor;
  assert.deepEqual(face, { x: 540, y: 960, front: true, hidden: false }, "the origin, on the cut face, at the frame's centre");
  assert.equal(inside.hidden, true, "a point inside what stands, behind the cap");
  assert.equal(glass.hidden, false, "the same point once the box is glass");
  assert.equal(behind.front, false, "a point behind the camera");
  assert.equal(uncut.hidden, true, "inside a whole box");
  assert.deepEqual(cutaway.onPlane, [0.3, 0.2, 0], "carried onto the plane along its normal");
  assert.deepEqual(cutaway.offPlane, [0.3, 0.2, 5], "no plane: where it was");
  assert.deepEqual(cutaway.ghost, [0, 1, 0, 0]);
});

test("cutaway: a part's shape on screen is its cut face's outline (rect, centre, hull on the projected corners), the same every time", needs, () => {
  const { cutaway } = probe();
  const s = cutaway.shape;
  assert.equal(s.hull, 4, "the cap of a box: four corners, the points on its edges dropped");
  assert.equal(cutaway.hullOnCorner, true, "a corner of the hull is the face's corner projected");
  assert.ok(Math.abs(s.center[0] - 540) < 1e-6, "centred across the frame");
  assert.ok(s.rect[2] > 0 && s.rect[3] > 0);
  assert.equal(s.segs % 4, 0);
  assert.equal(cutaway.same, true, "two constructions, one shape");
  assert.equal(cutaway.byIndex, true, "by name or by index");
  assert.ok(cutaway.part.rect[3] > s.rect[3], "the whole part's drawing reaches past its cut face");
  assert.ok(cutaway.balls.hull >= 4, "an instanced part: the hull of every instance's cut");
  assert.deepEqual(cutaway.none, [null, null, true, true], "no cut face before a cut, an unknown part, or NaN t: null; the part's drawing still");
});

test("cutaway: the drawing is the same each time and cut where the cut begins", needs, () => {
  const { cutaway } = probe();
  const [a, again, other, whole] = cutaway.lines;
  assert.ok(a > 0);
  assert.equal(again, a);
  assert.equal(other, a, "two constructions draw the same lines");
  assert.ok(whole !== a, "an uncut set draws other lines");
});

test("hulls and label rows: corners only, empty and single inputs; rows in order, apart, inside the band, NaN kept", needs, () => {
  const { hull, column } = probe();
  assert.deepEqual(hull[0], [[0, 0], [10, 0], [10, 10], [0, 10]]);
  assert.deepEqual(hull[1], []);
  assert.deepEqual(hull[2], [[3, 4]]);
  assert.deepEqual(hull[3], [[0, 0], [2, 2]], "collinear points: the two ends");
  assert.deepEqual(hull[4], [[0, 0], [4, 0], [0, 4]], "a NaN point is left out");
  const [three, empty, one, nan, clamp, crowd] = column;
  assert.deepEqual(three, [500, 604, 552], "top to bottom in the anchors' order, each at its anchor or pushed down a gap below the one above");
  assert.deepEqual(empty, []);
  assert.deepEqual(one, [700]);
  assert.deepEqual(nan, [null, 400], "NaN keeps its place");
  assert.deepEqual(clamp, [250, 1160], "inside [top, bottom]");
  assert.deepEqual(crowd, [1040, 1100, 1160], "pushed up from the bottom when they crowd it");
});

test("callouts: nothing before the word, while hidden, behind the camera, unsaid or gone; the leader draws, then the label types beside it", needs, () => {
  const { callout, warns } = probe();
  for (const k of ["before", "hidden", "behind", "nul", "unsaid", "nan", "gone"]) assert.equal(callout[k], 0, k);
  assert.deepEqual(callout.drawingText, [], "while the leader draws, no label yet");
  assert.equal(callout.drawingStrokes, 2, "the leader on its dark keyline");
  assert.ok(callout.upText.join("").includes("GPU"), `the label (${callout.upText})`);
  assert.equal(callout.upStrokes, 2);
  assert.equal(callout.same, true, "the same frame twice draws the same marks");
  assert.equal(callout.leftOf, true, "the label stands on the side its row lies (left of the anchor here)");
  assert.deepEqual(callout.plate, [true, true, true], "on a solid plate round its words, under them");
  assert.equal(callout.plateFirst, true);
  assert.equal(callout.rightOf, true, "`side` sets it right of its point even with the anchor to its right (a column fanning out)");
  assert.deepEqual(warns, []);
});
