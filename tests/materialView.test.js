require("./_env"); // isolated even when run on its own
// Seeing the material: a piece's pixels against the frame (lib/frame.js fillLine), the page's own pictures a capture keeps
// (lib/assets.js pageImages), a picture's part 1:1 (lib/watch.js --box) and the material sheet's used and unused pieces
// (lib/materialLedger.js sheet).
const test = require("node:test");
const assert = require("node:assert/strict");
const fs = require("node:fs");
const path = require("node:path");
const sharp = require("sharp");
const { fillLine } = require("../lib/frame");
const { pageImages } = require("../lib/assets");
const { boxOf, crop } = require("../lib/watch");
const { sheet } = require("../lib/materialLedger");
const { tmp } = require("./_fixtures");

const picture = (file, width, height) => sharp({ create: { width, height, channels: 3, background: "#3a6" } }).jpeg().toFile(file);
const inWorkspace = async (ws, fn) => {
  const was = process.env.FACTORY_WORKSPACE;
  process.env.FACTORY_WORKSPACE = ws;
  try { return await fn(); } finally { if (was === undefined) delete process.env.FACTORY_WORKSPACE; else process.env.FACTORY_WORKSPACE = was; }
};

test("fillLine: a piece's pixels, how far it is enlarged to fill the frame (from which crop) and shown whole; nothing without a size", () => {
  assert.equal(fillLine(1920, 1080, "9:16"), "1920x1080: fills 9:16 (1080x1920) at 1.78x, from a 608x1080 crop of it; shown whole at 0.56x");
  assert.equal(fillLine(1170, 2532, "9:16"), "1170x2532: fills 9:16 (1080x1920) at 0.92x, from a 1170x2080 crop of it; shown whole at 0.76x");
  assert.equal(fillLine(1920, 1080, "16:9"), "1920x1080: fills 16:9 (1920x1080) at 1x, from a 1920x1080 crop of it; shown whole at 1x");
  assert.equal(fillLine(0, 0, "9:16"), "");
  assert.equal(fillLine(100, 100, "2:1"), "");
});

test("pageImages: each picture's largest file, never an icon, sprite, logo, SVG, one under the frame's short side or the share image; the article's own where the page marks one, never a sidebar's or related posts'; the largest first, at most max", () => {
  const found = [
    { url: "https://a.test/shots/home-800.jpg", w: 800, h: 1732, shown: [390, 844], sets: ["/shots/home-800.jpg 800w, /shots/home-1170.jpg 1170w"], name: "the home screen" },
    { url: "https://a.test/press/hero.jpg", w: 1920, h: 1080, shown: [960, 540], sets: [], name: "" },
    { url: "https://a.test/press/hero.jpg?v=2", w: 1920, h: 1080, shown: [960, 540], sets: [], name: "the same file again" },
    { url: "https://a.test/og.png", w: 1200, h: 630, shown: [600, 315], sets: [], name: "" },
    { url: "https://a.test/img/icons/menu.png", w: 900, h: 900, shown: [24, 24], sets: [], name: "" },
    { url: "https://a.test/brand.png", w: 1000, h: 400, shown: [200, 80], sets: [], name: "site-logo" },
    { url: "https://a.test/art/diagram.svg", w: 1600, h: 900, shown: [800, 450], sets: [], name: "" },
    { url: "https://a.test/t.gif", w: 1, h: 1, shown: [1, 1], sets: [], name: "" },
    { url: "https://a.test/thumb.jpg", w: 320, h: 240, shown: [320, 240], sets: [], name: "" },
    { url: "data:image/png;base64,AAAA", w: 2000, h: 2000, shown: [10, 10], sets: [], name: "" },
    { url: "https://a.test/retina.jpg", w: 500, h: 400, shown: [500, 400], sets: ["/retina.jpg 1x, /retina@2x.jpg 2x"], name: "" },
    { url: "https://a.test/pixel-9-hero.jpg", w: 1400, h: 1400, shown: [700, 700], sets: [], name: "Pixel 9 in hand" },
  ];
  const got = pageImages(found, { base: "https://a.test/page", og: "/og.png" });
  assert.deepEqual(got.map((p) => [p.url, p.w, p.h]), [
    ["https://a.test/shots/home-1170.jpg", 1170, 2533],
    ["https://a.test/press/hero.jpg", 1920, 1080],
    ["https://a.test/pixel-9-hero.jpg", 1400, 1400],
  ], "a 1000 px picture is under the 9:16 frame's 1080 px short side");
  assert.deepEqual(pageImages(found, { base: "https://a.test/page", og: "/og.png", min: 900 }).map((p) => p.url).at(-1), "https://a.test/retina@2x.jpg");
  const page = [
    { url: "https://a.test/lead.jpg", w: 2000, h: 1200, sets: [], name: "", body: true },
    { url: "https://a.test/related.jpg", w: 2400, h: 1600, sets: [], name: "", body: true, aside: true },
    { url: "https://a.test/banner.jpg", w: 3000, h: 1000, sets: [], name: "" },
  ];
  assert.deepEqual(pageImages(page, { base: "https://a.test/page" }).map((p) => p.url), ["https://a.test/lead.jpg"], "the article's own picture alone");
  assert.deepEqual(pageImages(page.map(({ body, ...p }) => p), { base: "https://a.test/page" }).map((p) => p.url), ["https://a.test/banner.jpg", "https://a.test/lead.jpg"], "a page with no article: all but the sidebar's");
  assert.equal(pageImages(found, { base: "https://a.test/page", og: "/og.png", max: 2 }).length, 2);
  assert.deepEqual(pageImages(null), []);
});

test("watch --box: x,y,w,h in whole px, anything else refused; the crop is 1:1 at native px, inside the workspace, and a box past the picture refused", async () => {
  assert.deepEqual(boxOf("10, 20,300,40"), { x: 10, y: 20, w: 300, h: 40 });
  for (const bad of ["", "1,2,3", "1,2,0,4", "-1,2,3,4", "1.5,2,3,4", "a,b,c,d"]) assert.throws(() => boxOf(bad), /--box takes x,y,w,h/, bad);
  const ws = tmp("box");
  await picture(path.join(ws, "shot.jpg"), 1170, 2532);
  await inWorkspace(ws, async () => {
    const r = await crop("shot.jpg", { x: 100, y: 200, w: 390, h: 120 });
    assert.ok(path.isAbsolute(r.file) && fs.existsSync(r.file) && r.file.startsWith(path.join(ws, "out", "watch")));
    const m = await sharp(r.file).metadata();
    assert.deepEqual([m.width, m.height], [390, 120], "never scaled");
    assert.match(r.text, /390x120 px of its 1170x2532, 1:1/);
    assert.match(r.text, /^390x120: fills/m);
    await assert.rejects(crop("shot.jpg", { x: 1000, y: 0, w: 400, h: 10 }), /runs past the picture's 1170x2532 px/);
    const outside = tmp("elsewhere");
    await picture(path.join(outside, "x.jpg"), 50, 50);
    await assert.rejects(crop(path.join(outside, "x.jpg"), { x: 0, y: 0, w: 10, h: 10 }), /outside the workspace/);
  });
});

test("watch --fill: the job's frame at its px as the film fills it from the picture, or from its box", async () => {
  const ws = tmp("fill");
  fs.writeFileSync(path.join(ws, "brief.json"), JSON.stringify({ frame: "9:16" }));
  await picture(path.join(ws, "press.jpg"), 1920, 1080);
  await inWorkspace(ws, async () => {
    const whole = await crop("press.jpg", null, undefined, { fill: true });
    const m = await sharp(whole.file).metadata();
    assert.deepEqual([m.width, m.height], [1080, 1920], "the frame, enlarged as shown");
    assert.match(whole.text, /the 9:16 frame \(1080x1920\) as the film fills it from its 1920x1080\n1920x1080: fills 9:16 \(1080x1920\) at 1\.78x/);
    const part = await crop("press.jpg", { x: 100, y: 100, w: 400, h: 400 }, undefined, { fill: true });
    assert.match(part.text, /from the box 100,100,400,400 of its 1920x1080\n400x400: fills 9:16 \(1080x1920\) at 4\.8x/);
  });
});

test("the material sheet: a tile a grabbed picture or clip, each used where a beat's page names it; none without grabs; built again when a label changes", async () => {
  const ws = tmp("sheet");
  assert.equal(sheet(ws), null, "no grabs: no sheet");
  fs.mkdirSync(path.join(ws, "public", "media"), { recursive: true });
  await picture(path.join(ws, "public", "media", "a.jpg"), 640, 360);
  await picture(path.join(ws, "public", "media", "b.jpg"), 360, 640);
  await picture(path.join(ws, "public", "media", "c.jpg"), 400, 400);
  fs.mkdirSync(path.join(ws, "capture", "2"), { recursive: true });
  await picture(path.join(ws, "capture", "2", "a.jpg"), 640, 360);
  const rec = (file, w, h) => JSON.stringify({ kind: "image", file, url: `https://a.test/${file}`, credit: "a.test", width: w, height: h });
  fs.writeFileSync(path.join(ws, "grabbed.jsonl"), `${[rec("public/media/a.jpg", 640, 360), rec("public/media/b.jpg", 360, 640), rec("public/media/c.jpg", 400, 400), rec("capture/2/a.jpg", 640, 360), JSON.stringify({ kind: "sound", file: "s.wav", url: "https://a.test/s.wav" })].join("\n")}\n`);
  fs.mkdirSync(path.join(ws, "hf", "b1"), { recursive: true });
  fs.writeFileSync(path.join(ws, "hf", "b1", "index.html"), `<img src="media/a.jpg">`);
  const first = sheet(ws);
  assert.deepEqual([first.pieces, first.used], [3, 1], "one tile a piece (the repeat and the sound left out), a used by its page");
  assert.ok(fs.existsSync(first.file) && first.file === path.join(ws, "out", "material.jpg"));
  const labels = () => JSON.parse(fs.readFileSync(path.join(ws, "out", "material.json"), "utf8")).map((t) => t.label);
  assert.deepEqual(labels(), [["a.jpg", "640x360 photo used"], ["b.jpg", "360x640 photo unused"], ["c.jpg", "400x400 photo unused"]]);
  fs.mkdirSync(path.join(ws, "hf", "b2"), { recursive: true });
  fs.writeFileSync(path.join(ws, "hf", "b2", "index.html"), `<div style="background:url(media/c.jpg)"></div>`);
  assert.equal(sheet(ws).used, 2, "b2's page loads c");
  assert.deepEqual(labels()[2], ["c.jpg", "400x400 photo used"]);
  // (a page recording is a moving piece, tiled by its contact sheet: the sheet counts the moving pieces and how many a beat loads)
  await picture(path.join(ws, "public", "media", "rec.sheet.jpg"), 640, 400);
  fs.writeFileSync(path.join(ws, "public", "media", "rec.mp4"), "a clip");
  fs.appendFileSync(path.join(ws, "grabbed.jsonl"), `${JSON.stringify({ kind: "page-recording", file: "public/media/rec.mp4", sheet: "public/media/rec.sheet.jpg", url: "https://a.test/page", width: 2880, height: 1800 })}\n`);
  const moved = sheet(ws);
  assert.deepEqual([moved.pieces, moved.moving, moved.movingUsed], [4, 1, 0], "a recording no beat loads: the film is stills so far");
  assert.deepEqual(labels()[3], ["rec.mp4", "2880x1800 page unused"], "a page recording proves; it is no part of a scene");
  assert.deepEqual(moved.parts, { "cut-out": 0, ground: 0, photo: 3, clip: 0, page: 1 });
  fs.writeFileSync(path.join(ws, "hf", "b1", "index.html"), `<img src="media/a.jpg"><video src="media/rec.mp4"></video>`);
  assert.equal(sheet(ws).movingUsed, 1);
  // (a lift cut-out is a part of its own: a scene's subject)
  await picture(path.join(ws, "public", "media", "a.cut.png"), 200, 300);
  assert.equal(sheet(ws).parts["cut-out"], 1);
});
