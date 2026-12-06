// The light veil (engine/src/engine/graphics/veil.ts): its colours are the channel's palette roles mixed in oklab (the
// fringes two stops of its own ramp, never a rainbow), its placement composed for the frame, and the same frame drawn
// twice is the same picture (time from the frame clock only, the noise seeded).
require("./_env"); // isolated even when run on its own
const test = require("node:test");
const assert = require("node:assert/strict");
const fs = require("node:fs");
const path = require("node:path");
const { spawnSync } = require("node:child_process");
const fx = require("./_fixtures");

const ENGINE = path.join(__dirname, "..", "engine");
const PROBE = String.raw`
import { veilTones, defaultVeil } from './src/engine/graphics/veil.ts';
import { litRamp } from './src/engine/graphics/lightField.ts';
import { oklab, oklch, parseColour } from './src/engine/palette.ts';
const lab = (c) => oklab(parseColour(c).lin);
const t = veilTones(litRamp('signal'));
const luma = (c) => 0.2126 * c[0] + 0.7152 * c[1] + 0.0722 * c[2];
let threw = false; try { veilTones(['ink', 'signal']); } catch { threw = true; }
console.log(JSON.stringify({
  L: t.stops.map((s) => s[0]),
  stops: t.stops, ramp: litRamp('signal').map(lab),
  fringeLuma: t.fringe.map(luma),
  fringeHue: t.fringe.map((c) => oklch(c)[2]), signalHue: oklch(parseColour('signal').lin)[2],
  other: veilTones(litRamp('#2F7BFF')).stops,
  threw, tall: defaultVeil(1080, 1920), wide: defaultVeil(1920, 1080),
}));
`;
const bunNeeds = { skip: !(fx.hasBun && fx.hasEngine) && "needs bun and the engine's install (npm run engine:install)", timeout: 150000 };
const renderNeeds = { skip: !(fx.hasBun && fx.hasEngine && fx.hasFfmpeg && fx.hasChrome) && "needs the film engine (npm run engine:install), bun, ffmpeg and Google Chrome", timeout: 600000 };

test("veil palette: its stops are the ramp's palette roles in oklab, lightness rising; its fringes two of them at one luma, in the role's own hue; a 2-stop ramp is refused", bunNeeds, () => {
  const run = spawnSync(require("../lib/opus").resolveBin("bun"), ["-e", PROBE], { cwd: ENGINE, encoding: "utf8", windowsHide: true, timeout: 120000 });
  assert.equal(run.status, 0, run.stderr);
  const o = JSON.parse(String(run.stdout).trim().split("\n").pop());
  assert.deepEqual(o.L, [...o.L].sort((a, b) => a - b), "lightness rises along the ramp");
  const near = (a, b) => a.every((v, i) => Math.abs(v - b[i]) < 1e-6);
  for (const s of o.stops) assert.ok(o.ramp.some((r) => near(r, s)), "every stop is one of the ramp's colours, in oklab");
  for (const l of o.fringeLuma) assert.ok(Math.abs(l - 1) < 1e-3, "each fringe tint at one luma");
  const turn = (a, b) => Math.abs(Math.atan2(Math.sin(a - b), Math.cos(a - b)));
  for (const h of o.fringeHue) assert.ok(turn(h, o.signalHue) < 0.6, "the fringes stay in the role's hue family, never a rainbow");
  assert.ok(!near(o.other[2], o.stops[2]), "another role, another veil");
  assert.ok(o.threw, "a ramp under 3 stops is refused");
  assert.ok(o.tall.angle < -30 && o.tall.angle > -90 && o.tall.length >= 1920 * 0.5, "9:16: a composed rising diagonal across the tall frame, never a centre crop");
  assert.ok(Math.abs(o.wide.angle) < 20, "16:9: a low wide sweep");
});

test("veil determinism: the plate's frame rendered twice is the same picture, byte for byte", renderNeeds, async () => {
  const P = require("../lib/bench/plates");
  const [plate] = P.loadPlates({ only: ["veil"] });
  const shots = [];
  for (const k of [1, 2]) {
    const [r] = await P.renderPlates(path.join(fx.tmp(`kit-veil-${k}`), "engine"), { plates: [plate], perf: false, frame: "9:16" });
    assert.equal(r.error, null);
    shots.push(r.images.map((im) => fs.readFileSync(im.file)));
  }
  assert.ok(shots[0].length >= 1);
  shots[0].forEach((b, i) => assert.ok(b.equals(shots[1][i]), `still ${i} differs between two renders of the same frame`));
});
