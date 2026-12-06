// The lit gradient's second light (graphics/lightField.ts lightAt): a light on its own path, deterministic in t, held
// still at motion 0. The field itself is a GL pass (its stills are looked at, not checked here).
require("./_env"); // isolated even when run on its own
const test = require("node:test");
const assert = require("node:assert/strict");
const path = require("node:path");
const { spawnSync } = require("node:child_process");
const { hasBun, hasEngine } = require("./_fixtures");

const ENGINE = path.join(__dirname, "..", "engine");
const PROBE = String.raw`
import { lightAt } from './src/engine/graphics/lightField.ts';
const r = (p) => p.map((v) => Math.round(v * 100) / 100);
console.log(JSON.stringify({
  start: r(lightAt([500, 900], [300, -200], 1, 0, 12)),
  quarter: r(lightAt([500, 900], [300, -200], 1, 3, 12)),
  again: r(lightAt([500, 900], [300, -200], 1, 3, 12)),
  half: r(lightAt([500, 900], [300, -200], 0.5, 9, 12)),
  held: r(lightAt([500, 900], [300, -200], 0, 3, 12)),
  slow: r(lightAt([0, 0], [100, 0], 1, 2, 4)),
}));
`;
const needs = { skip: !(hasBun && hasEngine) && "needs bun and the engine's install (npm run engine:install)", timeout: 150000 };

test("a second light moves along its path, the same at the same t; motion 0 holds it; a period under 8 s is held to 8", needs, () => {
  const run = spawnSync(require("../lib/opus").resolveBin("bun"), ["-e", PROBE], { cwd: ENGINE, encoding: "utf8", windowsHide: true, timeout: 120000 });
  assert.equal(run.status, 0, run.stderr);
  const o = JSON.parse(String(run.stdout).trim().split("\n").pop());
  assert.deepEqual(o.start, [500, 900]);
  assert.deepEqual(o.quarter, [800, 700], "a quarter period on: the whole path out");
  assert.deepEqual(o.again, o.quarter, "deterministic in t");
  assert.deepEqual(o.half, [350, 1000], "three quarters on at half motion: half the path back");
  assert.deepEqual(o.held, [500, 900], "motion 0 holds it still");
  assert.deepEqual(o.slow, [100, 0], "a 4 s period is held to 8: at 2 s it is a quarter on");
});
