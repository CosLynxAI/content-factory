// A picture to dust and back (engine/src/engine/graphics/dissolve.ts): the departure field the particles and the eroding
// photo share is seeded and runs downwind first, and the same frame drawn twice is the same picture (time from the frame
// clock only, every particle a pure function of t).
require("./_env"); // isolated even when run on its own
const test = require("node:test");
const assert = require("node:assert/strict");
const fs = require("node:fs");
const path = require("node:path");
const { spawnSync } = require("node:child_process");
const fx = require("./_fixtures");

const ENGINE = path.join(__dirname, "..", "engine");
const PROBE = String.raw`
import { noiseMap, shareAt } from './src/engine/graphics/dissolve.ts';
const a = noiseMap(1), b = noiseMap(1), c = noiseMap(2);
const grid = []; for (let j = 0; j <= 10; j++) for (let i = 0; i <= 10; i++) grid.push(shareAt(a, i / 10, j / 10, -22));
console.log(JSON.stringify({
  same: a.every((v, i) => v === b[i]), other: a.some((v, i) => v !== c[i]),
  lo: Math.min(...grid), hi: Math.max(...grid),
  // (wind to the right: the right edge leaves before the left; wind up: the top before the foot, uv's v running up)
  right: shareAt(a, 0.95, 0.5, 0), left: shareAt(a, 0.05, 0.5, 0), top: shareAt(a, 0.5, 0.95, -90), foot: shareAt(a, 0.5, 0.05, -90),
}));
`;
const bunNeeds = { skip: !(fx.hasBun && fx.hasEngine) && "needs bun and the engine's install (npm run engine:install)", timeout: 150000 };
const renderNeeds = { skip: !(fx.hasBun && fx.hasEngine && fx.hasFfmpeg && fx.hasChrome) && "needs the film engine (npm run engine:install), bun, ffmpeg and Google Chrome", timeout: 600000 };

test("dissolve field: seeded (one seed one map, another seed another), shares in 0..1, downwind leaving first", bunNeeds, () => {
  const run = spawnSync(require("../lib/opus").resolveBin("bun"), ["-e", PROBE], { cwd: ENGINE, encoding: "utf8", windowsHide: true, timeout: 120000 });
  assert.equal(run.status, 0, run.stderr);
  const o = JSON.parse(String(run.stdout).trim().split("\n").pop());
  assert.ok(o.same, "the same seed gives the same map");
  assert.ok(o.other, "another seed gives another map");
  assert.ok(o.lo >= 0 && o.hi <= 1 && o.hi - o.lo > 0.5, `shares span the sweep inside 0..1 (${o.lo}..${o.hi})`);
  assert.ok(o.right < o.left, "a wind to the right takes the right edge first");
  assert.ok(o.top < o.foot, "a wind upward takes the top first");
});

test("dissolve determinism: the plate's frames rendered twice are the same pictures, byte for byte", renderNeeds, async () => {
  const P = require("../lib/bench/plates");
  const [plate] = P.loadPlates({ only: ["dissolve"] });
  const shots = [];
  for (const k of [1, 2]) {
    const [r] = await P.renderPlates(path.join(fx.tmp(`kit-dissolve-${k}`), "engine"), { plates: [plate], perf: false, frame: "9:16" });
    assert.equal(r.error, null);
    shots.push(r.images.map((im) => fs.readFileSync(im.file)));
  }
  assert.ok(shots[0].length >= 4);
  shots[0].forEach((b, i) => assert.ok(b.equals(shots[1][i]), `still ${i} differs between two renders of the same frame`));
});
