// The smear (engine/src/engine/graphics/smear.ts): the edge's progress is the picture whole at the start and gone at
// the end of an 'out', an 'in' is that played backwards, a 'hit' comes back whole; and the same frame drawn twice is the
// same picture (time from the frame clock only, the row noise seeded in logical px).
require("./_env"); // isolated even when run on its own
const test = require("node:test");
const assert = require("node:assert/strict");
const fs = require("node:fs");
const path = require("node:path");
const { spawnSync } = require("node:child_process");
const fx = require("./_fixtures");

const ENGINE = path.join(__dirname, "..", "engine");
const PROBE = String.raw`
import { smearPhase } from './src/engine/graphics/smear.ts';
const xs = Array.from({ length: 41 }, (_, i) => i / 40);
const curves = ['hold', 'whip', 'glide', 'snap', 'linear'];
console.log(JSON.stringify(Object.fromEntries(curves.map((c) => [c, {
  out: xs.map((x) => smearPhase('out', x, c)), in: xs.map((x) => smearPhase('in', x, c)), hit: xs.map((x) => smearPhase('hit', x, c)),
}]))));
`;
const bunNeeds = { skip: !(fx.hasBun && fx.hasEngine) && "needs bun and the engine's install (npm run engine:install)", timeout: 150000 };
const renderNeeds = { skip: !(fx.hasBun && fx.hasEngine && fx.hasFfmpeg && fx.hasChrome) && "needs the film engine (npm run engine:install), bun, ffmpeg and Google Chrome", timeout: 600000 };

test("smear phase: 'out' runs 0 to 1 never back, 'in' is it played backwards, 'hit' rips to half and comes back whole", bunNeeds, () => {
  const run = spawnSync(require("../lib/opus").resolveBin("bun"), ["-e", PROBE], { cwd: ENGINE, encoding: "utf8", windowsHide: true, timeout: 120000 });
  assert.equal(run.status, 0, run.stderr);
  const o = JSON.parse(String(run.stdout).trim().split("\n").pop());
  for (const [c, { out, in: inn, hit }] of Object.entries(o)) {
    assert.ok(Math.abs(out[0]) < 1e-9 && Math.abs(out.at(-1) - 1) < 1e-9, `${c}: out starts whole and ends gone`);
    out.slice(1).forEach((u, i) => assert.ok(u >= out[i] - 1e-9, `${c}: out never runs back`));
    inn.forEach((u, i) => assert.ok(Math.abs(u - out[out.length - 1 - i]) < 1e-9, `${c}: in is out played backwards`));
    assert.ok(Math.abs(hit[0]) < 1e-9 && Math.abs(hit.at(-1)) < 1e-9 && Math.max(...hit) <= 0.5 + 1e-9 && Math.max(...hit) > 0.45, `${c}: hit rips to half and comes back whole`);
  }
  const mid = o.hold.out[20];
  assert.ok(mid > 0.4 && mid < 0.5, "hold: halfway through, the edge holds mid-frame (half streak, half picture)");
});

test("smear determinism: the plate's frame rendered twice is the same picture, byte for byte", renderNeeds, async () => {
  const P = require("../lib/bench/plates");
  const [plate] = P.loadPlates({ only: ["smear"] });
  const shots = [];
  for (const k of [1, 2]) {
    const [r] = await P.renderPlates(path.join(fx.tmp(`kit-smear-${k}`), "engine"), { plates: [plate], perf: false, frame: "9:16" });
    assert.equal(r.error, null);
    shots.push(r.images.map((im) => fs.readFileSync(im.file)));
  }
  assert.ok(shots[0].length >= 1);
  shots[0].forEach((b, i) => assert.ok(b.equals(shots[1][i]), `still ${i} differs between two renders of the same frame`));
});
