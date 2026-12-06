// Anatomy's leaders (engine/src/engine/graphics/rig.ts placeLabels, relabel, untangle: mechanism, turned parts,
// pipework, coming apart and a real model's plate): however the parts move after their labels were placed, the leaders
// drawn on a frame never cross, and each ends on its own part's spot (the label's side of it). Run for real under bun,
// on seeded random machines: labels placed at one pose, kept or placed again at the next, then drawn while the parts
// are carried somewhere else.
require("./_env"); // isolated even when run on its own
const test = require("node:test");
const assert = require("node:assert/strict");
const path = require("node:path");
const { spawnSync } = require("node:child_process");
const { hasBun, hasEngine } = require("./_fixtures");

const ENGINE = path.join(__dirname, "..", "engine");
const needs = { skip: !(hasBun && hasEngine) && "needs bun and the engine's install (npm run engine:install)", timeout: 120000 };

// (a canvas that draws nothing stands in for the browser's: only where things land is read)
const PROBE = String.raw`
const fake = new Proxy(function () {}, { get: (_t, k) => (k === 'data' ? new Uint8ClampedArray(4) : k === Symbol.toPrimitive ? () => 0 : fake), apply: () => fake, set: () => true });
globalThis.document = { createElement: () => ({ getContext: () => fake, width: 64, height: 64, style: {} }) };
globalThis.Path2D = class { addPath() {} rect() {} moveTo() {} lineTo() {} closePath() {} arc() {} };
console.log = () => {}; console.warn = () => {};
const R = await import('./src/engine/graphics/rig.ts');
let seed = 7; const rnd = () => ((seed = (seed * 16807) % 2147483647) / 2147483647);
const h = 40, area = [60, 330, 1020, 1150], free = () => 0, frames = [];
// a part: its middle, and its spots a little in from its left and right
const part = (x, y) => ({ at: [x, y], atLeft: [x - 20, y], atRight: [x + 20, y] });
for (let m = 0; m < 60; m++) {
  const n = 3 + Math.floor(rnd() * 4), names = ['frame', 'wheel', 'shaft', 'riser pipe', 'valve', 'nozzle'].slice(0, n);
  const at = () => names.map((text) => ({ text, ...part(260 + rnd() * 560, 420 + rnd() * 680), lit: text === 'wheel', w: 120 + rnd() * 160 }));
  const list = (ps) => ps.map((p, i) => ({ ...p, side: p.at[0] < 540 ? 'left' : 'right', i }));
  // placed at one pose, then at the next with the parts moved (some kept, re-aimed; others placed again)
  const p0 = list(at()), first = R.relabel(null, p0, () => free, area, h);
  const p1 = list(p0.map((p) => (rnd() < 0.5 ? { ...p, ...part(p.at[0] + (rnd() - 0.5) * 150, p.at[1] + (rnd() - 0.5) * 150) } : p)));
  const second = R.relabel(first, p1, () => free, area, h);
  // drawn at the second pose, and on a frame after it with the parts carried anywhere, the layout as placed
  for (const now of [p1, list(at())]) {
    const drawn = R.untangle(second.rows.map((r) => { const l = now.find((x) => x.text === r.text); return { ...r, atLeft: l.atLeft, atRight: l.atRight }; }), h);
    frames.push(drawn.map((r) => ({ text: r.text, from: R.leaderEnd(r, h), to: r.to, own: now.find((x) => x.text === r.text), align: r.align })));
  }
}
process.stdout.write(JSON.stringify(frames) + '\n');
`;

const cross = (a, b, c, d) => {
  const o = (p, q, r) => (q[0] - p[0]) * (r[1] - p[1]) - (q[1] - p[1]) * (r[0] - p[0]);
  return o(a, b, c) * o(a, b, d) < 0 && o(c, d, a) * o(c, d, b) < 0;
};

test("Anatomy's leaders: on every frame none cross, and each ends on its own part's spot on its label's side", needs, () => {
  const r = spawnSync(require("../lib/opus").resolveBin("bun"), ["-e", PROBE], { cwd: ENGINE, encoding: "utf8", windowsHide: true, timeout: 100000 });
  assert.equal(r.status, 0, r.stderr);
  const frames = JSON.parse(String(r.stdout).trim().split("\n").pop());
  assert.ok(frames.length >= 100);
  for (const [f, leaders] of frames.entries()) {
    assert.ok(leaders.length >= 3, `frame ${f}: its labels are placed`);
    for (const l of leaders) {
      // (a label left of its part reads into it: its leader lands on the part's left spot; right likewise)
      assert.deepEqual(l.to, l.align === "right" ? l.own.atLeft : l.own.atRight, `frame ${f}: '${l.text}' ends on its own part`);
    }
    for (let i = 0; i < leaders.length; i++) for (let j = i + 1; j < leaders.length; j++) {
      const a = leaders[i], b = leaders[j];
      assert.ok(!cross(a.from, a.to, b.from, b.to), `frame ${f}: the leaders of '${a.text}' and '${b.text}' cross`);
    }
  }
});
