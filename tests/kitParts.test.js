require("./_env");
const test = require("node:test");
const assert = require("node:assert/strict");
const path = require("node:path");
const { spawnSync } = require("node:child_process");
const { hasBun, hasEngine } = require("./_fixtures");
const { resolveBin } = require("../lib/opus");

const ENGINE = path.join(__dirname, "..", "engine");
const PROBE = String.raw`
import { expandRows, inkPrim } from './src/engine/graphics/ink.ts';
const rows = expandRows([{ rect: [0, 0, 2, 4], label: 'KEY', repeat: [3, 5, 0, 2, 0, 10] }, { pts: [[0, 0], [1, 1]] }], 5);
const around = expandRows([{ pts: [[10, 0], [12, 4]], label: 'BLADE', around: [0, 0, 4] }, { rect: [5, -1, 2, 2], around: [0, 0, 2] }]);
const smooth = inkPrim({ pts: [[0, 0], [10, 10], [20, 0], [10, -10]], closed: true, smooth: true }, [0, 0, 1, 1], [0, 1]);
const coil = inkPrim({ coil: [0, 0, 40, 0, 5, 4] }, [0, 0, 1, 1], [0, 1]);
const round = inkPrim({ rect: [0, 0, 20, 10], round: 3 }, [0, 0, 1, 1], [0, 1]);
console.log(JSON.stringify({ rows, around, smooth, coil, round }));
`;
const needs = { skip: !(hasBun && hasEngine) && "needs bun and the engine's install", timeout: 60000 };

function probe() {
  const r = spawnSync(resolveBin("bun"), ["-e", PROBE], { cwd: ENGINE, encoding: "utf8", timeout: 50000 });
  assert.equal(r.status, 0, r.stderr);
  return JSON.parse(String(r.stdout).trim().split("\n").pop());
}

test("parts: a part's repeat prints its rows, the copies unlabelled, within the cap", needs, () => {
  const { rows } = probe();
  assert.equal(rows.length, 5);
  assert.deepEqual(rows.map((r) => r.rect), [[0, 0, 2, 4], [5, 0, 2, 4], [10, 0, 2, 4], [0, 10, 2, 4], [5, 10, 2, 4]]);
  assert.equal(rows[0].label, "KEY");
  assert.ok(rows.slice(1).every((r) => r.label === undefined));
});

test("parts: around turns a part's copies round a centre, smooth curves through its points, coil loops, round rounds", needs, () => {
  const { around, smooth, coil, round } = probe();
  assert.equal(around.length, 6);
  const near = (a, b) => Math.abs(a - b) < 1e-6;
  // (the second blade a quarter turn on: (10, 0) to (0, 10), (12, 4) to (-4, 12); only the first keeps its name)
  assert.ok(near(around[1].pts[0][0], 0) && near(around[1].pts[0][1], 10) && near(around[1].pts[1][0], -4) && near(around[1].pts[1][1], 12));
  assert.equal(around[0].label, "BLADE");
  assert.ok(around.slice(1).every((r) => r.label === undefined));
  // (a turned rect is its outline: the half turn of x 5..7 lands on x -7..-5)
  assert.ok(Array.isArray(around[5].pts) && around[5].rect === undefined && around[5].pts.every(([x]) => x <= -5 + 1e-6 && x >= -7 - 1e-6));
  // (the smooth outline passes through its points, closed, with many more points between)
  assert.ok(smooth.closed && smooth.pts.length > 30);
  for (const [x, y] of [[0, 0], [10, 10], [20, 0], [10, -10]]) assert.ok(smooth.pts.some((q) => Math.hypot(q[0] - x, q[1] - y) < 1e-6), `through ${x},${y}`);
  // (the coil runs end to end, its loops going back on themselves along the axis)
  const xs = coil.pts.map((q) => q[0]);
  assert.ok(near(xs[0], 0) && Math.abs(xs[xs.length - 1] - 40) < 1e-6);
  assert.ok(xs.some((x, i) => i > 0 && x < xs[i - 1] - 0.1), "a loop doubles back");
  assert.ok(round.closed && round.pts.every(([x, y]) => x >= -1e-6 && x <= 20 + 1e-6 && y >= -1e-6 && y <= 10 + 1e-6) && !round.pts.some(([x, y]) => near(x, 0) && near(y, 0)), "the corner is cut round");
});
