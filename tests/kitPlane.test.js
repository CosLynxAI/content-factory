// The kit's in-world type (graphics/plane.ts): the 4-corner homography that carries a surface's own sheet into the
// picture, and the point map through it (round trips, a pure affine quad, a perspective quad's corners, its
// vanishing shrink, a degenerate quad refused). The pure paths run under bun.
require("./_env"); // isolated even when run on its own
const test = require("node:test");
const assert = require("node:assert/strict");
const path = require("node:path");
const { spawnSync } = require("node:child_process");

const { hasBun, hasEngine } = require("./_fixtures");

const ENGINE = path.join(__dirname, "..", "engine");

const PROBE = String.raw`
globalThis.document = { createElement: () => ({ getContext: () => ({}) }) };
const { homography, applyHomography } = await import('./src/engine/graphics/plane.ts');
const r3 = (v) => Math.round(v * 1000) / 1000;
const U = [[0, 0], [1, 0], [1, 1], [0, 1]];
const WALL = [[2000, 300], [3090, 333], [3090, 803], [2000, 792]];
const m = homography(U, WALL), inv = homography(WALL, U);
const shift = homography(U, [[10, 20], [110, 20], [110, 70], [10, 70]]);
const out = {
  corners: U.map((p) => applyHomography(m, p).map(r3)),
  back: [[0.25, 0.5], [0.9, 0.1]].map((p) => applyHomography(inv, applyHomography(m, p)).map(r3)),
  affine: [r3(shift[6]), r3(shift[7]), applyHomography(shift, [0.5, 0.5]).map(r3)],
  // the wall's far edge (x 3090) is shorter than its near one: the middle of the sheet lies right of the quad's x-middle (vanishing)
  centre: applyHomography(m, [0.5, 0.5]).map(r3),
  degenerate: [homography(U, [[0, 0], [1, 0], [2, 0], [3, 0]]), homography(U, [[5, 5], [5, 5], [5, 5], [5, 5]])],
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

test("homography: the unit square's corners land on the quad's, a round trip returns the point, a rectangle is affine", needs, () => {
  const { corners, back, affine } = probe();
  assert.deepEqual(corners, [[2000, 300], [3090, 333], [3090, 803], [2000, 792]]);
  assert.deepEqual(back, [[0.25, 0.5], [0.9, 0.1]]);
  assert.deepEqual(affine, [0, 0, [60, 45]], "no perspective terms for a rectangle; its middle the rectangle's");
});

test("homography: a receding wall's middle shifts toward its far edge; a quad with three corners in a line is refused", needs, () => {
  const { centre, degenerate } = probe();
  assert.ok(centre[0] > 2545, `the sheet's middle past the quad's x-middle toward the far edge (${centre[0]})`);
  assert.deepEqual(degenerate, [null, null]);
});
