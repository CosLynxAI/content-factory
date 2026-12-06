// The time freeze's marker note (example-freeze.ts placeNote): written beside the ring where the held picture has
// room, else on the picture itself, never over the card's words above it (an arrow from there ran through them).
// The scene's layout runs for real under bun with the 9:16 frame; a canvas that draws nothing stands in for the browser's.
require("./_env"); // isolated even when run on its own
const test = require("node:test");
const assert = require("node:assert/strict");
const path = require("node:path");
const { spawnSync } = require("node:child_process");
const { hasBun, hasEngine } = require("./_fixtures");

const ENGINE = path.join(__dirname, "..", "engine");
const needs = { skip: !(hasBun && hasEngine) && "needs bun and the engine's install (npm run engine:install)", timeout: 120000 };

const PROBE = String.raw`
const fake = new Proxy(function () {}, { get: (_t, k) => (k === 'data' ? new Uint8ClampedArray(4) : k === Symbol.toPrimitive ? () => 0 : fake), apply: () => fake, set: () => true });
globalThis.document = { createElement: () => ({ getContext: () => fake, width: 64, height: 64, style: {} }) };
globalThis.Path2D = class { addPath() {} rect() {} moveTo() {} lineTo() {} closePath() {} arc() {} };
console.log = () => {}; console.warn = () => {};
const { placeNote } = await import('./src/scenes/example-freeze.ts');
// the held picture as the 9:16 card shows it: x 180..900, y 745..1140
const pic = [180, 745, 720, 395];
process.stdout.write(JSON.stringify({
  small: placeNote('Four legs carry it', [760, 940, 120, 150], pic),
  whole: placeNote('400 kV drops to 11 kV', [540, 942, 360, 198], pic),
  high: placeNote('Plasma out here', [540, 860, 360, 140], pic),
}) + '\n');
`;

function notes() {
  const r = spawnSync(require("../lib/opus").resolveBin("bun"), ["-e", PROBE], { cwd: ENGINE, encoding: "utf8", windowsHide: true, timeout: 100000 });
  assert.equal(r.status, 0, r.stderr);
  return JSON.parse(String(r.stdout).trim().split("\n").pop());
}

test("time freeze: the marker's note stands beside its ring with room, else on the held picture, never over the card's words", needs, () => {
  const n = notes(), pic = [180, 745, 720, 395], top = (x) => x.top, foot = (x) => x.top + x.size * 0.78 + (x.lines.length - 1) * x.size * 1.06;
  // a small ring on the right: beside it (left of it) or over it, inside the picture's height
  assert.ok(n.small.top >= pic[1], `beside the ring, on the picture (top ${n.small.top})`);
  // a ring filling the picture: no room round it, so written on the picture at its foot or top, inside it
  for (const [k, x] of [["whole", n.whole], ["high", n.high]]) {
    assert.ok(top(x) >= pic[1] && foot(x) <= Math.min(pic[1] + pic[3], 1170), `${k}: on the picture (${Math.round(top(x))}..${Math.round(foot(x))})`);
    assert.ok(x.size >= 60, `${k}: read at a glance (${x.size} px)`);
  }
  // a ring sitting high leaves its foot for the note
  assert.ok(top(n.high) > pic[1] + pic[3] / 2, `under a high ring (${Math.round(top(n.high))})`);
});
