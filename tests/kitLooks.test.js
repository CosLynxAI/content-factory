// Seven looks over a real picture (engine/src/engine/looks.ts, ENGINE.md 2.1): the ordered dither's thresholds and
// levels, the datamosh's block damage (straight runs from the subject, most of the frame clean), the tracker's
// detections, the numbers each look holds to, and each look's card with the way it fails, which the judges read
// (lib/kits.js lookFails). The pure paths run under bun; the cards and the kit boards' gate run in node.
require("./_env"); // isolated even when run on its own
const test = require("node:test");
const assert = require("node:assert/strict");
const fs = require("node:fs");
const path = require("node:path");
const { spawnSync } = require("node:child_process");

const { hasBun, hasEngine } = require("./_fixtures");

const ROOT = path.join(__dirname, "..");
const ENGINE = path.join(ROOT, "engine");

const PROBE = String.raw`
globalThis.document = { createElement: () => ({ getContext: () => ({}) }) };
const { bayerAt, ditherLevels, moshMap, trackPoints, lookNumbers, LOOKS } = await import('./src/engine/looks.ts');
const out = { looks: Object.keys(LOOKS) };

// ---- the Bayer 8x8: 64 distinct thresholds in (0, 1), repeating every 8 cells
const b = [];
for (let y = 0; y < 8; y++) for (let x = 0; x < 8; x++) b.push(bayerAt(x, y));
out.bayer = { distinct: new Set(b.map((v) => Math.round(v * 6400))).size, min: Math.min(...b), max: Math.max(...b), wraps: bayerAt(3, 5) === bayerAt(11, 13) && bayerAt(-1, 0) === bayerAt(7, 0), mean: b.reduce((s, v) => s + v, 0) / 64 };

// ---- the dither's levels: the 25th and 85th percentiles in display light, at least 0.1 apart
out.levels = { ramp: ditherLevels(Array.from({ length: 1000 }, (_, i) => Math.pow(i / 999, 2.2))), flat: ditherLevels(new Array(100).fill(0.2)), empty: ditherLevels([]) };

// ---- the datamosh on a frame of 90 x 160 blocks, the subject a block 20 x 60 in its middle, the run to the left
const cols = 90, rows = 160;
const subject = (x, y) => (x >= 35 && x < 55 && y >= 50 && y < 110 ? 1 : 0);
const m = moshMap(subject, cols, rows, { block: 12, dir: 'left', seed: 7 });
let run = 0, runOk = true, floating = 0, decoupled = 0, damaged = 0, offTop = 0;
for (let i = 0; i < cols * rows; i++) {
  const ox = m.data[i * 4] - 128, oy = m.data[i * 4 + 1] - 128, f = m.data[i * 4 + 2];
  if (!(f & 1)) continue;
  damaged++;
  if (f & 2) decoupled++;
  if (f & 4) { floating++; const x = i % cols, y = Math.floor(i / cols); if (!subject(x + ox, y + oy)) runOk = false; continue; }
  if (subject(i % cols, Math.floor(i / cols))) continue;
  run++;
  // (a run's block drags the subject from its right, whole blocks along the row)
  if (!(oy === 0 && ox > 0)) runOk = false;
  if (Math.floor(i / cols) < 50 || Math.floor(i / cols) >= 110) offTop++;
}
out.mosh = { clean: m.clean, damaged: m.damaged, counted: damaged, run, runOk, floating, decoupled, offTop, same: JSON.stringify(Array.from(moshMap(subject, cols, rows, { block: 12, seed: 7 }).data)) === JSON.stringify(Array.from(m.data)), none: moshMap(() => 0, 20, 20).clean };

// ---- the tracker on a noisy light grid with a subject in its middle
const w = 64, h = 114, l = new Float32Array(w * h), mask = new Float32Array(w * h);
let s = 1; const rnd = () => ((s = (s * 16807) % 2147483647) / 2147483647);
for (let i = 0; i < w * h; i++) { l[i] = rnd() * 0.6; const x = i % w, y = Math.floor(i / w); mask[i] = x > 8 && x < 56 && y > 25 && y < 90 ? 1 : 0; }
const d = trackPoints(l, w, h, mask, 30, 17);
const many = trackPoints(l, w, h, mask, 100, 17), few = trackPoints(l, w, h, null, 3, 17);
const boxes = (ds) => ds.filter((x) => x.kind !== 'node');
out.track = { boxes: boxes(d).length, many: boxes(many).length, few: boxes(few).length, onSubject: boxes(d).filter((x) => x.subject).length, kinds: [...new Set(boxes(d).map((x) => x.kind))].sort(), labels: boxes(d).every((x) => /^(obj_\d{4}|0x[0-9A-F]{4}|x\d+ y\d+|0\.\d\d|id [0-9A-F]{4})$/.test(x.label)), nodes: d.length - boxes(d).length, maskless: boxes(few).some((x) => x.subject) };

// ---- the numbers each look holds to
const mask1 = {};
out.numbers = {
  mosh: lookNumbers({ look: 'datamosh', t: 0, mask: mask1 }),
  moshBad: lookNumbers({ look: 'datamosh', t: 0, block: 20 }, { clean: 0.3 }),
  tracker: lookNumbers({ look: 'tracker', t: 0 }, { boxes: 12 }),
  flash: lookNumbers({ look: 'flash', t: 0 }),
  crt: lookNumbers({ look: 'crt', t: 0, pitch: 9 }),
  dither: lookNumbers({ look: 'dither', t: 0 }),
  phosphor: lookNumbers({ look: 'phosphor', t: 0, cell: 6 }),
  receipt: lookNumbers({ look: 'receipt', t: 0, pitch: 4 }),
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

const NAMES = ["datamosh", "tracker", "flash", "receipt", "crt", "dither", "phosphor"];

test("the seven looks, each with its card", needs, () => {
  assert.deepEqual(probe().looks, NAMES);
});

test("bayerAt: 64 distinct thresholds inside (0, 1), centred, repeating every 8 cells either way", needs, () => {
  const { bayer } = probe();
  assert.equal(bayer.distinct, 64);
  assert.ok(bayer.min > 0 && bayer.max < 1);
  assert.equal(bayer.wraps, true);
  assert.ok(Math.abs(bayer.mean - 0.5) < 1e-9, `mean ${bayer.mean}`);
});

test("ditherLevels: the darkest quarter to black and the lightest 15% to white, never closer than 0.1; a default for nothing", needs, () => {
  const { levels } = probe();
  assert.ok(Math.abs(levels.ramp[0] - 0.25) < 0.01 && Math.abs(levels.ramp[1] - 0.85) < 0.01, `a ramp in display light (${levels.ramp})`);
  assert.ok(levels.flat[1] - levels.flat[0] >= 0.1 - 1e-9, `a flat picture still gets two levels (${levels.flat})`);
  assert.deepEqual(levels.empty, [0.25, 0.85]);
});

test("moshMap: straight runs dragging the subject whole blocks along its rows, floating blocks of it, under 10% decoupled, most of the frame clean", needs, () => {
  const { mosh } = probe();
  assert.ok(mosh.clean >= 0.4, `clean ${mosh.clean}`);
  assert.equal(mosh.counted, mosh.damaged);
  assert.ok(mosh.run > 100, `runs grown from the subject (${mosh.run} blocks)`);
  assert.equal(mosh.runOk, true, "each run block drags the subject from its own row, whole blocks; each floating block copies a subject block");
  assert.equal(mosh.offTop, 0, "no run outside the subject's rows");
  assert.ok(mosh.floating > 0);
  assert.ok(mosh.decoupled > 0 && mosh.decoupled / mosh.damaged < 0.1, `decoupled ${mosh.decoupled} of ${mosh.damaged}`);
  assert.equal(mosh.same, true, "a pure function of its seed");
  assert.equal(mosh.none, 1, "no subject, no damage");
});

test("trackPoints: 15-40 imperfect boxes of mixed kinds, about two fifths on the subject, data labels only, then bare nodes", needs, () => {
  const { track } = probe();
  assert.equal(track.boxes, 30);
  assert.equal(track.many, 40, "at most 40");
  assert.equal(track.few, 15, "at least 15");
  assert.ok(track.onSubject >= 10 && track.onSubject <= 14, `on the subject: ${track.onSubject}`);
  assert.deepEqual(track.kinds, ["box", "corners", "double"]);
  assert.equal(track.labels, true, "no words to read");
  assert.ok(track.nodes > 0 && track.nodes <= 24);
  assert.equal(track.maskless, false);
});

test("lookNumbers: each look's measurable failure named before a frame is drawn, nothing when it holds", needs, () => {
  const { numbers: n } = probe();
  assert.deepEqual(n.mosh, []);
  assert.equal(n.moshBad.length, 3, n.moshBad.join(" | "));
  assert.match(n.moshBad.join(" "), /block \(px\) 20 is outside 8-16/);
  assert.match(n.moshBad.join(" "), /only 30% of the frame is clean/);
  assert.match(n.tracker.join(" "), /boxes 12 is outside 15-40/);
  assert.match(n.flash.join(" "), /no subject mask/);
  assert.match(n.crt.join(" "), /line pitch \(px\) 9/);
  assert.deepEqual(n.dither, []);
  assert.match(n.phosphor.join(" "), /cell \(px\) 6/);
  assert.deepEqual(n.receipt, []);
});

test("each look's card says how it fails, and the judges read that line for a line built in its kit", () => {
  const kits = require("../lib/kits");
  const src = fs.readFileSync(path.join(ENGINE, "src/engine/looks.ts"), "utf8");
  for (const name of NAMES) {
    const fails = kits.lookFails(`looks-${name}`);
    assert.ok(fails.length > 30, `${name}: ${fails}`);
    assert.ok(src.includes(`fails: '${fails}'`), name);
  }
  assert.match(kits.lookFails("looks-dither"), /mid-tones collapse to mush and faces/);
  assert.match(kits.lookFails("looks-crt-chart"), /so dense the shape or the type stops reading/);
  for (const id of ["looks-nothing", "chart", "", null, "custom: datamosh"]) assert.equal(kits.lookFails(id), "");
  assert.ok(fs.existsSync(path.join(ENGINE, "plates", "looks-dither.jpg")));
});

test("the shot and looks kits are on the kit boards; a scene drawn with drawLook is built of real material", () => {
  const kits = require("../lib/kits");
  const ours = (c) => c.filter((k) => k.example === "example-shot" || k.example === "example-looks").map((k) => k.id).sort();
  assert.deepEqual(ours(kits.catalog()), ["looks-crt-chart", "looks-datamosh", "looks-dither", "looks-flash", "looks-flash-clip", "looks-phosphor", "looks-receipt", "looks-tracker", "looks-tracker-clip", "shot", "shot-grade", "shot-key"]);
  assert.deepEqual(kits.keysOf("looks-crt-chart"), ["looks"]);
  assert.ok(kits.keysOf("shot-key").includes("shot"));
  const { kitOf } = require("../lib/lookprint");
  assert.deepEqual(kitOf(["import { drawLook } from '../engine/looks';\nconst { post } = drawLook(r, out, this.photo, { look: 'dither', t: f.t });"]), ["looks"]);
});
