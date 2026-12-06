// The product finishes and devices (engine/src/engine/stage.ts materials, props.ts Phone and Laptop): each finish is
// the physical surface it names (glass transmits, frost is roughness, a thin film, anisotropy, sheen, dispersion, a
// flaked clear coat), CutModel's finishes are the same surfaces, and the photoreal devices are built to real
// proportions (a 19.5:9 phone screen, a full keyboard of 77 keys in rows of 14.5 key widths). Probed in bun with a
// fake canvas, as kitCutaway does.
require("./_env"); // isolated even when run on its own
const test = require("node:test");
const assert = require("node:assert/strict");
const path = require("node:path");
const { spawnSync } = require("node:child_process");
const { hasBun, hasEngine } = require("./_fixtures");

const ENGINE = path.join(__dirname, "..", "engine");

const PROBE = String.raw`
class Ctx {
  fillRect() {} beginPath() {} arc() {} fill() {}
  createImageData(w, h) { return { data: new Uint8ClampedArray(w * h * 4), width: w, height: h }; }
  putImageData() {}
}
globalThis.document = { createElement: () => ({ getContext: () => new Ctx() }) };
const THREE = await import('three');
const { Stage, World, FINISHES } = await import('./src/engine/stage.ts');
const { Phone, Laptop } = await import('./src/engine/props.ts');
const st = new Stage(), w = new World(st, { light: 'studio' }), m = w.mats;
const pick = (x, keys) => Object.fromEntries(keys.map((k) => [k, x[k]]));
const out = {
  glass: pick(m.glass(), ['transmission', 'roughness', 'ior', 'transparent']),
  frosted: m.glass([1, 1, 1], { frost: 0.4 }).roughness,
  tinted: m.glass([1, 1, 1], { tint: [0.2, 0.6, 0.3], depth: 0.3 }).attenuationDistance,
  crystal: pick(m.crystal(), ['transmission', 'dispersion', 'ior']),
  chrome: pick(m.chrome(), ['metalness', 'roughness']),
  iridescent: { iridescence: m.iridescent().iridescence, map: !!m.iridescent().iridescenceThicknessMap },
  brushed: { anisotropy: m.brushed().anisotropy, map: !!m.brushed().roughnessMap },
  velvet: m.velvet([0.2, 0.1, 0.4]).sheen,
  carpaint: { clearcoat: m.carpaint([0.5, 0, 0]).clearcoat, flakes: !!m.carpaint([0.5, 0, 0]).normalMap },
  finishes: Object.keys(FINISHES).sort(),
};
const media = { tex: new THREE.Texture(), w: 1170, h: 1740, name: 'x.png' };
const phone = new Phone(w, media, { width: 0.72 });
out.phone = { aspect: Math.round((phone.plane.height / phone.plane.width) * 100) / 100, height: Math.round(phone.height * 1000) / 1000 };
const lap = new Laptop(w, { ...media, w: 1800, h: 1140 }, { width: 3 });
const keys = lap.root.children.find((c) => c.isInstancedMesh);
out.laptop = { keys: keys.count, depth: Math.round(lap.depth * 1000) / 1000, screenAspect: Math.round((lap.plane.width / lap.plane.height) * 100) / 100 };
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

test("finishes: glass and crystal transmit (frost is roughness, a tint is a body colour), chrome mirrors, the film, grain, sheen and flakes are there", needs, () => {
  const o = probe();
  assert.deepEqual(o.glass, { transmission: 1, roughness: 0.02, ior: 1.5, transparent: false });
  assert.equal(o.frosted, 0.4);
  assert.equal(o.tinted, 0.3);
  assert.deepEqual(o.crystal, { transmission: 1, dispersion: 5, ior: 2 });
  assert.deepEqual(o.chrome, { metalness: 1, roughness: 0.04 });
  assert.deepEqual(o.iridescent, { iridescence: 1, map: true });
  assert.deepEqual(o.brushed, { anisotropy: 0.85, map: true });
  assert.equal(o.velvet, 1);
  assert.deepEqual(o.carpaint, { clearcoat: 1, flakes: true });
  assert.deepEqual(o.finishes, ["brushed", "carpaint", "chrome", "crystal", "glass", "iridescent", "velvet"]);
});

test("devices: the phone's screen is 19.5:9 inside its frame, the laptop has a full keyboard and a 14-inch deck's depth", needs, () => {
  const o = probe();
  assert.ok(o.phone.aspect >= 2.1 && o.phone.aspect <= 2.2, JSON.stringify(o.phone));
  assert.equal(o.phone.height, 1.48);
  assert.equal(o.laptop.keys, 77);
  assert.equal(o.laptop.depth, 2.124);
  assert.equal(o.laptop.screenAspect, 1.58);
});
