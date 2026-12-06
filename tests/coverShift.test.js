// The cover's safe margin (engine/src/engine/graphics/coverTitle.ts coverShift): the profile grid shows a reel's cover as a
// 3:4 centre crop (y 240..1680 of 1920), so the cover moves its frame as little as keeps every word whole inside the crop or wholly
// outside it, never cut by the crop's edge.
require("./_env");
const test = require("node:test");
const assert = require("node:assert/strict");
const path = require("node:path");
const { spawnSync } = require("node:child_process");
const { hasBun, hasEngine } = require("./_fixtures");

const ENGINE = path.join(__dirname, "..", "engine");
const PROBE = String.raw`
const { coverShift, CROP_MARGIN } = await import('./src/engine/graphics/coverTitle.ts');
const out = {
  margin: CROP_MARGIN,
  kicker: coverShift([[80, 230, 500, 275], [80, 390, 760, 960]]),
  clear: coverShift([[80, 400, 760, 960]]),
  outside: coverShift([[80, 100, 500, 180]]),
  both: coverShift([[80, 230, 500, 275], [80, 1650, 500, 1700]]),
  wide: coverShift([[0, 0, 100, 30]], 1920, 1080),
};
console.log(JSON.stringify(out));
`;
const needs = { skip: !(hasBun && hasEngine) && "needs bun and the engine's install (npm run engine:install)", timeout: 120000 };

test("the cover moves its frame the least that keeps a kicker off the grid crop's edge", needs, () => {
  const r = spawnSync(require("../lib/opus").resolveBin("bun"), ["-e", PROBE], { cwd: ENGINE, encoding: "utf8", windowsHide: true, timeout: 100000 });
  assert.equal(r.status, 0, r.stderr);
  const o = JSON.parse(String(r.stdout).trim().split("\n").pop());
  // (the run's hook kicker at y 230..275 straddles 240: moved down inside the crop past the margin, never pushed off the grid)
  assert.deepEqual(o.kicker.clipped, []);
  const k = 230 + o.kicker.dy;
  assert.ok(k >= 240 + o.margin && k - (240 + o.margin) < 2, `kicker at ${k}: the least move that keeps it whole inside`);
  assert.deepEqual(o.clear, { dy: 0, clipped: [] }, "type inside the crop stays put");
  assert.deepEqual(o.outside, { dy: 0, clipped: [] }, "type wholly outside the crop is not cut");
  // (a word on each edge: one move cannot clear both within its reach, so the fewest left touching are named)
  assert.ok(o.both.clipped.length <= 1);
  assert.deepEqual(o.wide, { dy: 0, clipped: [] }, "a wide frame has no grid crop");
});
