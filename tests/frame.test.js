require("./_env"); // isolated even when run on its own
// The reel's frame (config.js channel.frame): its four sizes, a bad one refused, and every place that draws to it
// (the engine's src/format.ts, the HyperFrames kit, the captions) taking its size.
const test = require("node:test");
const assert = require("node:assert/strict");
const fs = require("node:fs");
const path = require("node:path");
const { withConfig } = require("./_env");
const config = require("../config");
const doctor = require("../lib/doctor");
const { FRAMES, frameOf } = require("../lib/frame");
const filmEngine = require("../lib/filmEngine");
const { verifyWorkspace } = require("../lib/util/agentPolicy");
const { kitFor, pageFor } = require("../lib/util/hfguard");
const { tmp } = require("./_fixtures");

const frameProblems = (frame) => withConfig({ "channel.frame": frame }, () => doctor.configProblems(config).filter((p) => p.path === "channel.frame"));

test("the four frames map to their sizes, the long side 1920; anything else is refused", () => {
  assert.deepEqual(Object.fromEntries(Object.keys(FRAMES).map((f) => [f, [frameOf(f).w, frameOf(f).h]])), { "9:16": [1080, 1920], "3:4": [1440, 1920], "4:5": [1536, 1920], "16:9": [1920, 1080] });
  assert.equal(config.channel.frame, "9:16", "the default is Instagram's reel");
  assert.deepEqual(frameOf("9:16").safe, { left: 90, right: 930, top: 250, bottom: 1340 });
  assert.deepEqual(frameOf("9:16").captions, { top: 1366, bottom: 1496 }, "take 6's band, low under the picture's hero");
  // another frame keeps a plain margin, its captions inside the frame and its read zone above them
  for (const f of ["3:4", "4:5", "16:9"]) {
    const { w, h, safe, captions } = frameOf(f);
    assert.ok(safe.left > 0 && safe.right < w && safe.top > 0 && safe.bottom < h && captions.bottom <= h && captions.top > safe.top + h / 3, f);
  }
  assert.throws(() => frameOf("1:1"), /not one of 9:16, 3:4, 4:5, 16:9/);
  for (const f of Object.keys(FRAMES)) assert.deepEqual(frameProblems(f), [], f);
  for (const bad of ["1:1", "9x16", 916, ""]) assert.match(frameProblems(bad)[0]?.problem || "", /one of "9:16", "3:4", "4:5", "16:9"/, String(bad));
});

test("the test render scale (FACTORY_TEST_RENDER, the stubbed reels') divides each frame, its zones and its type; unset, as on every real run, 9:16 is 1080x1920 and the engine's format.ts byte for byte", () => {
  const was = process.env.FACTORY_TEST_RENDER;
  const own = fs.readFileSync(path.join(filmEngine.ENGINE_DIR, "src/format.ts"), "utf8");
  try {
    delete process.env.FACTORY_TEST_RENDER;
    const f = frameOf("9:16");
    assert.deepEqual([f.w, f.h, f.k, f.safe, f.captions], [1080, 1920, 1, { left: 90, right: 930, top: 250, bottom: 1340 }, { top: 1366, bottom: 1496 }]);
    assert.equal(filmEngine.framedFormat("9:16"), own);
    process.env.FACTORY_TEST_RENDER = "6";
    assert.deepEqual(Object.keys(FRAMES).map((fr) => [frameOf(fr).w, frameOf(fr).h]), [[180, 320], [240, 320], [256, 320], [320, 180]]);
    const t = frameOf("9:16");
    assert.deepEqual([t.k, t.safe, t.captions, t.uiTop], [1 / 6, { left: 15, right: 155, top: 42, bottom: 223 }, { top: 227, bottom: 249 }, 223]);
    assert.match(filmEngine.framedFormat("9:16"), /^export const W = 180;$/m);
    assert.match(filmEngine.framedFormat("9:16"), /^export const H = 320;$/m);
  } finally {
    if (was === undefined) delete process.env.FACTORY_TEST_RENDER;
    else process.env.FACTORY_TEST_RENDER = was;
  }
});

test("the engine's W and H follow the frame: 9:16 leaves src/format.ts byte for byte, another is written in and passes the workspace check", () => {
  const own = fs.readFileSync(path.join(filmEngine.ENGINE_DIR, "src/format.ts"), "utf8");
  assert.equal(filmEngine.framedFormat("9:16"), own);
  for (const f of ["3:4", "4:5", "16:9"]) {
    const src = filmEngine.framedFormat(f), { w, h, safe, captions } = frameOf(f);
    assert.match(src, new RegExp(`^export const W = ${w};$`, "m"));
    assert.match(src, new RegExp(`^export const H = ${h};$`, "m"));
    assert.match(src, new RegExp(`^export const SAFE = \\{ left: ${safe.left}, right: ${safe.right}, top: ${safe.top}, bottom: ${safe.bottom} \\};$`, "m"));
    assert.match(src, new RegExp(`^export const CAPTIONS = \\{ top: ${captions.top}, bottom: ${captions.bottom} \\};$`, "m"));
    assert.doesNotMatch(src, /PICTURE_BOTTOM/);
  }
  // a workspace with the 4:5 frame written in is intact; one with any other change to src/format.ts is not
  const ws = tmp("frame-ws"), src = tmp("frame-src");
  for (const d of [ws, src]) fs.mkdirSync(path.join(d, "src"), { recursive: true });
  fs.writeFileSync(path.join(src, "src/format.ts"), own);
  const formats = Object.keys(FRAMES).map((f) => filmEngine.framedFormat(f));
  fs.writeFileSync(path.join(ws, "src/format.ts"), filmEngine.framedFormat("4:5"));
  assert.deepEqual(verifyWorkspace(ws, src, { formats }), []);
  assert.deepEqual(verifyWorkspace(ws, src), ["src/format.ts differs from the engine's"]);
  fs.writeFileSync(path.join(ws, "src/format.ts"), own.replace("export const W = 1080;", "export const W = 1081;"));
  assert.deepEqual(verifyWorkspace(ws, src, { formats }), ["src/format.ts differs from the engine's"]);
});

test("the HyperFrames kit takes the workspace's frame and palette, and draws no house look of its own", () => {
  assert.match(kitFor("hfkit.js", [1920, 1080]), /const FW = 1920, FH = 1080;/);
  assert.match(kitFor("hfkit.css", [1536, 1920]), /#root \{[^}]*width: 1536px; height: 1920px;/);
  assert.equal(kitFor("hfkit.css", [1080, 1920]), fs.readFileSync(path.join(__dirname, "../lib/util/hf-kit/hfkit.css"), "utf8"));
  // (the film's look.ts PALETTE over the kit's colours; a role it leaves unset keeps the seed's)
  const css = kitFor("hfkit.css", [1080, 1920], { ink: "#F4EFE6", bone: "#1B1A17", ash: null, signal: "#2F6BFF" });
  assert.match(css, /^:root \{ --ink: #F4EFE6; --bone: #1B1A17; --ash: #999E97; --accent: #2F6BFF; \}$/m);
  // (the generated-motion template: no glow, brackets, italic serif, mono caps tags or ruled ground by default)
  for (const tell of [/radial-gradient\(ellipse/, /hf-corners/, /BodoniModaItalic/, /\.hf-tag \{[^}]*(HF Mono|uppercase)/, /^\.hf-ground \{[^}]*background-image/m]) assert.doesNotMatch(css, tell, String(tell));
  assert.equal(kitFor("hfkit.js", [1080, 1920]), fs.readFileSync(path.join(__dirname, "../lib/util/hf-kit/hfkit.js"), "utf8"));
});

test("a beat's words keep the film's safe area, above its captions band, and its moves the brand's curves the film cast", () => {
  const { safeOf, curvesOf } = require("../lib/util/hfguard");
  const ws = tmp("frame-hf-safe");
  fs.mkdirSync(path.join(ws, "src"), { recursive: true });
  assert.deepEqual(safeOf(ws), { x0: 90, x1: 930, y0: 250, y1: 1340, band: { y0: 1366, y1: 1496 } }, "no src/format.ts: the engine's own, 9:16's, as hfkit.js ships it");
  assert.equal(kitFor("hfkit.js", [1080, 1920], {}, null, [], { safe: safeOf(ws) }), fs.readFileSync(path.join(__dirname, "../lib/util/hf-kit/hfkit.js"), "utf8"));
  fs.writeFileSync(path.join(ws, "src/format.ts"), filmEngine.framedFormat("16:9"));
  const { safe, captions } = frameOf("16:9"), box = safeOf(ws);
  assert.deepEqual(box, { x0: safe.left, x1: safe.right, y0: safe.top, y1: Math.min(safe.bottom, captions.top), band: { y0: captions.top, y1: captions.bottom } });
  // (the brand's curves cast into src/look.ts MOTION: enter and exit set, move and pop left to the house)
  fs.copyFileSync(path.join(filmEngine.ENGINE_DIR, "src/look.ts"), path.join(ws, "src/look.ts"));
  filmEngine.castMotion(path.join(ws, "src/look.ts"), { curves: { enter: { bezier: [0.2, 0, 0, 1] }, exit: { bezier: [0.7, 0, 0.84, 0] } } });
  assert.deepEqual(curvesOf(ws), { enter: [0.2, 0, 0, 1], exit: [0.7, 0, 0.84, 0] });
  const js = kitFor("hfkit.js", [1920, 1080], {}, null, [], { safe: box, curves: curvesOf(ws) });
  assert.match(js, new RegExp(`^  const SAFE = \\{ x0: ${box.x0}, x1: ${box.x1}, y0: ${box.y0}, y1: ${box.y1} \\};$`, "m"));
  assert.match(js, new RegExp(`^  const BAND = \\{ y0: ${captions.top}, y1: ${captions.bottom} \\};$`, "m"), "the one caption band, the frame's");
  assert.match(js, /^ {4}enter: bezier\(0\.2, 0, 0, 1\), enterSoft: 'power4\.out', move: 'power3\.inOut', snap: 'expo\.out', exit: bezier\(0\.7, 0, 0\.84, 0\), anticipate: 'back\.in\(1\.1\)', pop: 'back\.out\(1\.2825\)', WHIP_CUT,$/m);
  assert.deepEqual(curvesOf(tmp("frame-hf-none")), {});
});

test("a beat's page renders at the workspace's frame, whatever size its root names", () => {
  const page = pageFor('<html><head></head><body><div id="root" data-composition-id="main" data-width="1080" data-height="1920"><div data-width="5"></div></div></body></html>', [1920, 1080]);
  assert.match(page, /data-composition-id="main" data-width="1920" data-height="1080"/);
  assert.match(page, /<div data-width="5">/, "only the root's");
  assert.match(page, /<head>\n<meta http-equiv="Content-Security-Policy"/);
});

test("type reads at phone size on every frame: k is the width over 1080, pt(n) is n phone points, and a wide frame's captions are one line at 16 pt a tenth up", () => {
  const { frameOf: of } = require("../lib/frame");
  const [tall, wide, four] = [of("9:16"), of("16:9"), of("3:4")];
  assert.deepEqual([tall.k, tall.caption.size, tall.captions.bottom, Math.round(tall.pt(14))], [1, 58, 1496, 39], "9:16's numbers: take 6's caption and band");
  assert.equal(wide.k.toFixed(2), "1.78");
  assert.equal(Math.round(wide.pt(14)), 69, "the label floor on 16:9");
  assert.deepEqual([wide.caption.size, Math.round(wide.pt(16)), wide.captions.bottom], [79, 79, Math.round(0.9 * wide.h)]);
  assert.deepEqual([four.caption.size, four.captions.bottom - four.captions.top], [Math.round(58 * four.k), Math.round(2 * 1.12 * Math.round(58 * four.k))], "an upright frame keeps the two-row band");
});
