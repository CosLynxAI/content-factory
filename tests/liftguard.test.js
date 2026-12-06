// The lift gate (lib/util/liftguard.js): a photo in the workspace taken apart into a cut-out, a plate and a depth map
// at the photo's own size. The hand-polygon path runs everywhere (sharp only); the model path only on a machine with
// onnxruntime-node and the two models in library/models (skipped otherwise, never passed silently).
require("./_env");
const test = require("node:test");
const assert = require("node:assert/strict");
const fs = require("node:fs");
const path = require("node:path");
const crypto = require("node:crypto");
const { spawnSync } = require("node:child_process");
const sharp = require("sharp");

const lift = require("../lib/util/liftguard");
const LIFT_TOOL = require.resolve("../lib/util/liftguard");
const { tmp, hasFfmpeg } = require("./_fixtures");

const W = 240, H = 320;
const SQUARE = [80, 120, 80, 100]; // x, y, w, h: the red subject
/** A workspace with public/media/photo.png: a blue-to-violet ground (no red in it) and a red square. */
async function workspace() {
  const ws = tmp("lift");
  fs.mkdirSync(path.join(ws, "public", "media"), { recursive: true });
  const px = Buffer.alloc(W * H * 3);
  for (let y = 0; y < H; y++) for (let x = 0; x < W; x++) {
    const i = (y * W + x) * 3;
    const red = x >= SQUARE[0] && x < SQUARE[0] + SQUARE[2] && y >= SQUARE[1] && y < SQUARE[1] + SQUARE[3];
    px.set(red ? [230, 20, 20] : [30, 60 + Math.round(y / 4), 200 - Math.round(y / 4)], i);
  }
  await sharp(px, { raw: { width: W, height: H, channels: 3 } }).png().toFile(path.join(ws, "public", "media", "photo.png"));
  return ws;
}
const pixels = async (file) => sharp(file).raw().toBuffer({ resolveWithObject: true });
const sha = (f) => crypto.createHash("sha256").update(fs.readFileSync(f)).digest("hex");

test("lift gate, by hand: a polygon gives a feathered cut, a plate with the hole filled from the ground, a guessed depth, all at the photo's size; the same twice", async () => {
  const ws = await workspace();
  const none = tmp("no-models"); // (the model path is not what this test checks)
  const media = path.join(ws, "public", "media");
  const poly = ["--poly", "80,120 160,120 160,220 80,220"];
  const r = await lift.run([path.join(media, "photo.png"), ...poly], { workspace: ws, library: none });
  assert.equal(r.status, 0, r.out);
  assert.match(r.out, /hand polygons/);
  assert.match(r.out, /depth \(guess\)/);
  assert.match(r.out, /LOOK at out\/lift\/photo\.jpg/);

  const cut = await pixels(path.join(media, "photo.cut.png"));
  assert.deepEqual([cut.info.width, cut.info.height, cut.info.channels], [W, H, 4], "the photo's size, with alpha");
  const at = (img, x, y) => [...img.data.subarray((y * W + x) * img.info.channels, (y * W + x + 1) * img.info.channels)];
  assert.deepEqual(at(cut, 120, 170), [230, 20, 20, 255], "the subject in its own pixels");
  assert.equal(at(cut, 10, 10)[3], 0, "nothing of the ground");
  const edge = [76, 77, 78, 79, 80, 81, 82, 83].map((x) => at(cut, x, 170)[3]);
  assert.ok(edge.some((a) => a > 0 && a < 255), `a feathered edge (${edge})`);
  assert.equal(at(cut, 79, 170)[3] < 128, true, "shrunk, never grown past the outline");

  const plate = await pixels(path.join(media, "photo.plate.png"));
  const src = await pixels(path.join(media, "photo.png"));
  assert.deepEqual([plate.info.width, plate.info.height], [W, H]);
  const [pr, , pb] = at(plate, 120, 170);
  assert.ok(pr < 80 && pb > 100, `the hole filled from the ground, no red (${at(plate, 120, 170)})`);
  for (const [x, y] of [[10, 10], [200, 300], [60, 170]]) assert.deepEqual(at(plate, x, y), at(src, x, y), `outside the hole the plate is the photo (${x},${y})`);

  const depth = await pixels(path.join(media, "photo.depth.png"));
  const dm = await sharp(path.join(media, "photo.depth.png")).metadata();
  assert.deepEqual([dm.width, dm.height, dm.channels], [W, H, 1], "a grey map (sharp reads it back as RGB)");
  assert.equal(at(depth, 120, 170)[0], 255, "the subject nearest");
  assert.ok(at(depth, 10, 300)[0] > at(depth, 10, 10)[0], "the ground nearer lower down");

  const json = JSON.parse(fs.readFileSync(path.join(media, "photo.lift.json"), "utf8"));
  assert.deepEqual([json.width, json.height, json.cut.how, json.cut.touches], [W, H, "hand polygons", []]);
  json.cut.box.forEach((v, k) => assert.ok(Math.abs(v - SQUARE[k]) <= 2, `box ${json.cut.box}`));
  assert.ok(Math.abs(json.cut.centre[0] - 120) <= 1 && Math.abs(json.cut.centre[1] - 170) <= 1, `centre ${json.cut.centre}`);
  assert.match(json.depth.how, /guess/);
  assert.ok(fs.existsSync(path.join(ws, "out", "lift", "photo.jpg")), "the sheet to look at");

  const files = ["cut.png", "plate.png", "depth.png", "lift.json"].map((s) => path.join(media, `photo.${s}`));
  const first = files.map(sha);
  await lift.run([path.join(media, "photo.png"), ...poly], { workspace: ws, library: none });
  assert.deepEqual(files.map(sha), first, "deterministic: the same bytes again");

  // the push-pull fill keeps every known pixel and fills a hole smoothly between its sides
  const rgb = new Float32Array([0, 0, 0, 9, 9, 9, 100, 100, 100]);
  const out = lift.pushPull(rgb, new Float32Array([1, 0, 1]), 3, 1);
  assert.deepEqual([out[0], out[6]], [0, 100]);
  assert.ok(out[3] > 0 && out[3] < 100, "between its sides, not the subject's 9");
});

test("lift gate: refuses anything outside the workspace's public/media, any other option or a malformed outline, and says why; no model means trace by hand", async () => {
  const ws = await workspace();
  const none = tmp("no-models");
  const media = path.join(ws, "public", "media");
  const photo = path.join(media, "photo.png");
  const refused = async (argv, re) => assert.rejects(lift.run(argv, { workspace: ws, library: none }), (e) => e.refused && re.test(e.message), argv.join(" "));
  const outside = path.join(tmp("outside"), "x.png");
  fs.copyFileSync(photo, outside);
  fs.mkdirSync(path.join(media, "sub"));
  fs.copyFileSync(photo, path.join(media, "sub", "a.png"));
  fs.writeFileSync(path.join(media, "notes.txt"), "x");
  fs.writeFileSync(path.join(media, "fake.jpg"), "not a picture");
  const sq = "80,120 160,120 160,220 80,220";
  for (const [argv, re] of [
    [[], /usage/], [["https://evil.example/a.jpg"], /URL or a protocol/], [["\\\\host\\share\\a.jpg"], /network path/],
    [[outside, "--poly", sq], /outside the workspace/], [[path.join(media, "sub", "a.png"), "--poly", sq], /not directly in public\/media/],
    [[path.join(media, "notes.txt")], /not a photo/], [[path.join(media, "gone.png")], /does not exist/], [[path.join(media, "nul.png")], /device name/],
    [[photo, "--poly", "1,2 3,4"], /at least 3 points/], [[photo, "--poly", "a,b c,d e,f"], /not numbers/], [[photo, "--poly", "1,2,3 4,5 6,7"], /two numbers/],
    [[photo, "--poly", "1,2 3,4 1e9,5"], /not numbers/], [[photo, "--box", "1,2,3"], /x,y,w,h/], [[photo, "--box", "0,0,0,10"], /x,y,w,h/],
    [[photo, "--box", "0,0,10,10", "--poly", sq], /one or the other/], [[photo, "--depth"], /not an option/], [[photo, photo], /one photo at a time/],
    [[photo, "--poly"], /needs a value/], [[path.join(media, "fake.jpg"), "--poly", sq], /not a picture sharp can read/],
  ]) await refused(argv, re);
  // an output that is a folder (or a link) is never written through
  fs.mkdirSync(path.join(media, "photo.cut.png"));
  await refused([photo, "--poly", sq], /a link or a folder/);
  fs.rmdirSync(path.join(media, "photo.cut.png"));
  // a link in public/media to a photo outside is outside (where links can be made)
  let linked = true;
  try { fs.symlinkSync(outside, path.join(media, "link.png")); } catch { linked = false; }
  if (linked) await refused([path.join(media, "link.png"), "--poly", sq], /outside the workspace/);
  // no model on this machine: the gate says to trace the subject by hand
  const r = await lift.run([photo], { workspace: ws, library: none });
  assert.equal(r.status, 1);
  assert.match(r.out, /no subject model on this machine .*--poly/);
  // from its real place, as the agent runs it: a refusal exits 2 and says so
  const cli = spawnSync(process.execPath, [LIFT_TOOL, path.join(path.dirname(require.resolve("../package.json")), "package.json")], { cwd: ws, env: { ...process.env, FACTORY_WORKSPACE: ws }, encoding: "utf8", windowsHide: true });
  assert.equal(cli.status, 2, cli.stderr);
  assert.match(cli.stderr, /^liftguard refused: .*not a photo/);
});

test("lift gate: the photo it read is never held open, so the next one downloaded under its name can be written (Windows: the bench's 'Could not open file')", async () => {
  const ws = tmp("lift-held"), photo = path.join(ws, "public", "media", "photo1.jpg");
  fs.mkdirSync(path.dirname(photo), { recursive: true });
  await sharp({ create: { width: 64, height: 48, channels: 3, background: "#246" } }).jpeg().toFile(photo);
  const r = await lift.run([photo], { workspace: ws, library: tmp("lift-held-nolib") });
  assert.equal(r.status, 1, "read, then no model to cut it with");
  const next = await sharp({ create: { width: 64, height: 48, channels: 3, background: "#642" } }).jpeg().toBuffer();
  fs.writeFileSync(photo, next);
  assert.equal(sha(photo), crypto.createHash("sha256").update(next).digest("hex"));
});

test("lift gate: a picture that came cut out (a transparent PNG) keeps its own alpha as the cut, with no model; --box still asks for one", async () => {
  const ws = tmp("lift-own");
  const media = path.join(ws, "public", "media");
  fs.mkdirSync(media, { recursive: true });
  // a red square with a soft half-alpha rim on a clear ground, as a cut-out site serves one
  const px = Buffer.alloc(W * H * 4);
  for (let y = 0; y < H; y++) for (let x = 0; x < W; x++) {
    const inSq = (g) => x >= SQUARE[0] - g && x < SQUARE[0] + SQUARE[2] + g && y >= SQUARE[1] - g && y < SQUARE[1] + SQUARE[3] + g;
    px.set([230, 20, 20, inSq(0) ? 255 : inSq(1) ? 128 : 0], (y * W + x) * 4);
  }
  const photo = path.join(media, "prop.png");
  await sharp(px, { raw: { width: W, height: H, channels: 4 } }).png().toFile(photo);
  const none = tmp("no-models");
  const r = await lift.run([photo], { workspace: ws, library: none });
  assert.equal(r.status, 0, r.out);
  assert.match(r.out, /own transparency: it came cut out/);
  const cut = await pixels(path.join(media, "prop.cut.png"));
  const src = await pixels(photo);
  for (const [x, y] of [[120, 170], [SQUARE[0] - 1, 170], [10, 10]]) assert.equal(cut.data[(y * W + x) * 4 + 3], src.data[(y * W + x) * 4 + 3], `its own alpha, never shrunk (${x},${y})`);
  const json = JSON.parse(fs.readFileSync(path.join(media, "prop.lift.json"), "utf8"));
  assert.match(json.cut.how, /own transparency/);
  json.cut.box.forEach((v, k) => assert.ok(Math.abs(v - SQUARE[k]) <= 2, `box ${json.cut.box}`));
  // asked to cut afresh, it needs the model like any photo
  const again = await lift.run([photo, "--box", "60,100,120,140"], { workspace: ws, library: none });
  assert.equal(again.status, 1);
  assert.match(again.out, /no subject model/);
});

const have = lift.available();
test("lift gate, by model: BiRefNet-lite finds the subject and Depth-Anything-V2-small its depth, at the photo's size", { skip: !(have.runtime && have.subject && have.depth) && "needs onnxruntime-node (npm install) and library/models (node run.js --sync-library)" }, async () => {
  const ws = await workspace();
  const media = path.join(ws, "public", "media");
  const r = await lift.run([path.join(media, "photo.png")], { workspace: ws });
  assert.match(r.out, /BiRefNet-lite/);
  assert.match(r.out, /depth \(model\)/);
  const json = JSON.parse(fs.readFileSync(path.join(media, "photo.lift.json"), "utf8"));
  assert.equal(r.status, 0, r.out);
  const [cx, cy] = json.cut.centre;
  assert.ok(cx > SQUARE[0] && cx < SQUARE[0] + SQUARE[2] && cy > SQUARE[1] && cy < SQUARE[1] + SQUARE[3], `the matte's centre ${json.cut.centre} is on the square`);
  const share = (SQUARE[2] * SQUARE[3]) / (W * H);
  assert.ok(json.cut.area > share * 0.6 && json.cut.area < share * 1.5, `the matte is the square's size (${json.cut.area} vs ${share.toFixed(3)})`);
  for (const f of ["cut.png", "plate.png", "depth.png"]) {
    const m = await sharp(path.join(media, `photo.${f}`)).metadata();
    assert.deepEqual([m.width, m.height], [W, H], f);
  }
  assert.ok(json.depth.std > 0, "a depth map, not a flat sheet");
});

test("lift gate: the depth model sees 518 px on the short side, and at most twice that on the long one (a panorama's patches)", { skip: !have.runtime && "needs onnxruntime-node (npm install)" }, async () => {
  const library = tmp("lift-depth-lib");
  fs.mkdirSync(path.join(library, "models"));
  fs.writeFileSync(path.join(library, lift.MODELS.depth.rel), "a stand-in: the session is stubbed");
  const seen = [];
  const ort = {
    Tensor: class { constructor(type, data, dims) { Object.assign(this, { type, data, dims }); } },
    InferenceSession: { create: async () => ({ inputNames: ["x"], outputNames: ["y"], release: async () => {}, run: async ({ x }) => {
      const [, , h, w] = x.dims;
      seen.push([w, h]);
      return { y: { data: Float32Array.from({ length: w * h }, (_, i) => i % w), dims: [1, h, w] } };
    } }) },
  };
  const ws = await workspace();
  const media = path.join(ws, "public", "media");
  await sharp({ create: { width: 1400, height: 200, channels: 3, background: "#3366cc" } }).png().toFile(path.join(media, "wide.png"));
  for (const [file, poly] of [["photo.png", "80,120 160,120 160,220 80,220"], ["wide.png", "600,50 800,50 800,150 600,150"]]) {
    const r = await lift.run([path.join(media, file), "--poly", poly], { workspace: ws, library, ort });
    assert.match(r.out, /depth \(model\)/, r.out);
  }
  assert.deepEqual(seen, [[518, 686], [1036, 154]], "an ordinary photo as before; the panorama's long side capped");
});

test("lift gate: --part takes one box, never beside --box or --poly; without the part models it says to trace the part by hand", async () => {
  assert.deepEqual(lift.parse(["public/media/a.jpg", "--part", "10,20,30,40"]).part, [10, 20, 30, 40]);
  assert.throws(() => lift.parse(["a.jpg", "--part", "10,20,0,40"]), /--part is x,y,w,h/);
  assert.throws(() => lift.parse(["a.jpg", "--part", "1,2,3,4", "--part", "1,2,3,4"]), /one --part/);
  assert.throws(() => lift.parse(["a.jpg", "--part", "1,2,3,4", "--box", "1,2,3,4"]), /--part cuts the one component/);
  assert.throws(() => lift.parse(["a.jpg", "--part", "1,2,3,4", "--poly", "1,1 5,1 5,5"]), /--part cuts the one component/);
  const ws = await workspace();
  const r = await lift.run([path.join(ws, "public", "media", "photo.png"), "--part", "80,120,80,100"], { workspace: ws, library: tmp("lift-nopart") });
  assert.equal(r.status, 1);
  assert.match(r.out, /no part model on this machine .*--poly/);
});

test("lift gate: a still's depth map alone, beside it at its size (near white); none where the depth model cannot run", async () => {
  const ws = await workspace(), photo = path.join(ws, "public", "media", "photo.png");
  assert.equal(await lift.depthBeside(photo, { library: tmp("nolib") }), null);
  assert.ok(!fs.existsSync(path.join(ws, "public", "media", "photo.depth.png")));
  if (!(have.runtime && have.depth)) return;
  const out = await lift.depthBeside(photo);
  assert.equal(out, path.join(ws, "public", "media", "photo.depth.png"));
  const meta = await sharp(out).metadata();
  assert.deepEqual([meta.width, meta.height], [W, H]);
});

/** A checker as a frame of a clip, sharp or blurred (`sh` its squares' size: 2 for 4 px, 1 for a finer 2 px). */
const checker = (file, blur, sh = 2) => {
  const px = Buffer.alloc(320 * 180 * 3);
  for (let y = 0; y < 180; y++) for (let x = 0; x < 320; x++) px.fill(((x >> sh) + (y >> sh)) % 2 ? 230 : 20, (y * 320 + x) * 3, (y * 320 + x + 1) * 3);
  const img = sharp(px, { raw: { width: 320, height: 180, channels: 3 } });
  return (blur ? img.blur(6) : img).jpeg().toFile(file);
};

test("a clip's still: its sharpest frame beside its folder, kept until a frame is newer, then remade", async () => {
  const dir = path.join(tmp("clip-still"), "clip");
  fs.mkdirSync(dir, { recursive: true });
  await checker(path.join(dir, "0001.jpg"), true);
  await checker(path.join(dir, "0002.jpg"), false);
  assert.equal(path.basename(await lift.clearestFrame(dir)), "0002.jpg");
  const opts = { library: tmp("clip-still-nolib") };
  const still = await lift.clipStill(dir, opts);
  assert.equal(still, `${dir}.still.jpg`);
  assert.ok(fs.readFileSync(still).equals(fs.readFileSync(path.join(dir, "0002.jpg"))));
  // (kept while no frame is newer; a sharper cut of the clip remakes it)
  const t0 = fs.statSync(still).mtimeMs;
  await lift.clipStill(dir, opts);
  assert.equal(fs.statSync(still).mtimeMs, t0);
  await checker(path.join(dir, "0003.jpg"), false, 1);
  const later = new Date(t0 + 5000);
  fs.utimesSync(path.join(dir, "0003.jpg"), later, later);
  await lift.clipStill(dir, opts);
  assert.ok(fs.readFileSync(still).equals(fs.readFileSync(path.join(dir, "0003.jpg"))));
  assert.equal(await lift.clipStill(fs.mkdtempSync(path.join(tmp("clip-still"), "empty-")), opts), null);
});

test("the ffmpeg gate: frames cut into public/media/<folder>/ get the clip's still beside the folder, as the plates make it", { skip: !hasFfmpeg, timeout: 120000 }, () => {
  const ws = tmp("clip-still-gate");
  fs.mkdirSync(path.join(ws, "public", "media", "clip"), { recursive: true });
  spawnSync("ffmpeg", ["-v", "error", "-y", "-f", "lavfi", "-i", "testsrc=s=160x90:d=1:r=4", path.join(ws, "a.mp4")], { windowsHide: true });
  const gate = require.resolve("../lib/util/ffguard");
  const r = spawnSync(process.execPath, [gate, "ffmpeg", "-v", "error", "-y", "-i", "a.mp4", "public/media/clip/%03d.jpg"], { cwd: ws, env: { ...process.env, FACTORY_WORKSPACE: ws }, encoding: "utf8", windowsHide: true });
  assert.equal(r.status, 0, r.stderr);
  assert.ok(fs.existsSync(path.join(ws, "public", "media", "clip.still.jpg")), r.stderr);
  // (frames cut anywhere else are left alone)
  fs.mkdirSync(path.join(ws, "out", "f"), { recursive: true });
  const o = spawnSync(process.execPath, [gate, "ffmpeg", "-v", "error", "-y", "-i", "a.mp4", "out/f/%03d.jpg"], { cwd: ws, env: { ...process.env, FACTORY_WORKSPACE: ws }, encoding: "utf8", windowsHide: true });
  assert.equal(o.status, 0, o.stderr);
  assert.ok(!fs.existsSync(path.join(ws, "out", "f.still.jpg")));
});

test("lift gate: a fill in a grainy photo gets the photo's own grain back, a clean photo's fill and every known pixel are left exactly as pushPull made them", () => {
  const w = 160, h = 160, hole = (x, y) => (x - 80) ** 2 + (y - 80) ** 2 < 30 ** 2;
  let seed = 5;
  const gauss = () => { let v = 0; for (let k = 0; k < 12; k++) v += (seed = (seed * 16807) % 2147483647) / 2147483647; return v - 6; };
  /** A ground that falls from 90 to 170 down the picture, a stripe-textured band along its top, and noise of `sigma` everywhere. */
  const photo = (sigma) => {
    const rgb = new Float32Array(w * h * 3);
    for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) for (let c = 0; c < 3; c++) {
      const stripes = y < 24 ? (x % 2 ? 30 : -30) : 0;
      rgb[(y * w + x) * 3 + c] = 90 + (80 * y) / h + 10 * c + stripes + sigma * gauss();
    }
    return rgb;
  };
  const wt = Float32Array.from({ length: w * h }, (_, i) => (hole(i % w, Math.floor(i / w)) ? 0 : 1));
  /** Immerkaer's sigma (green) over the pixels inside `inside`, from the fill itself. */
  const sigmaIn = (px, inside) => {
    let s = 0, n = 0;
    for (let y = 1; y < h - 1; y++) for (let x = 1; x < w - 1; x++) {
      if (![[0, 0], [-1, -1], [1, 1], [-1, 1], [1, -1]].every(([dx, dy]) => inside(x + dx, y + dy))) continue;
      const at = (dx, dy) => px[((y + dy) * w + x + dx) * 3 + 1];
      s += Math.abs(at(-1, -1) - 2 * at(0, -1) + at(1, -1) - 2 * at(-1, 0) + 4 * at(0, 0) - 2 * at(1, 0) + at(-1, 1) - 2 * at(0, 1) + at(1, 1)); n++;
    }
    return (Math.sqrt(Math.PI / 2) * s) / (6 * n);
  };
  const inHole = (x, y) => hole(x, y), around = (x, y) => !hole(x, y) && y > 40;

  const grainy = photo(6), plain = lift.pushPull(grainy, wt, w, h), fed = Float32Array.from(plain);
  const laid = lift.grainFill(grainy, wt, fed, w, h);
  const surround = sigmaIn(grainy, around), smooth = sigmaIn(plain, inHole), grained = sigmaIn(fed, inHole);
  assert.ok(Math.abs(surround - 6) < 0.9, `the photo's grain read back, its stripes outvoted: ${surround}`);
  assert.ok(laid && Math.abs(laid[1] - 6) < 1.2, `the grain read from the known blocks, not the textured band: ${laid}`);
  assert.ok(smooth < 1.5 && Math.abs(grained - surround) < 0.2 * surround, `smooth ${smooth}, grained ${grained}, round it ${surround}`);
  for (let i = 0; i < w * h; i++) if (wt[i] === 1) for (let c = 0; c < 3; c++) assert.equal(fed[i * 3 + c], plain[i * 3 + c], "a known pixel is exactly pushPull's");
  assert.ok(fed.every((v) => v >= 0 && v <= 255));
  // the same grain every time, and a soft edge (a half-known pixel) takes half of it
  const again = Float32Array.from(plain);
  lift.grainFill(grainy, wt, again, w, h);
  assert.deepEqual(again, fed);
  const half = Float32Array.from(wt, (v, i) => (v === 0 && i % 2 ? 0.5 : v)), halved = Float32Array.from(plain);
  lift.grainFill(grainy, half, halved, w, h);
  let checked = 0;
  for (let i = 0; i < w * h; i++) if (half[i] === 0.5) { checked++; for (let c = 0; c < 3; c++) assert.ok(Math.abs(halved[i * 3 + c] - plain[i * 3 + c] - 0.5 * (fed[i * 3 + c] - plain[i * 3 + c])) < 1e-3, "half known, half the grain"); }
  assert.ok(checked > 500, String(checked));

  // a clean photo has no grain to match: its fill is untouched
  const clean = photo(0), cleanFill = lift.pushPull(clean, wt, w, h), cleanOut = Float32Array.from(cleanFill);
  assert.equal(lift.grainFill(clean, wt, cleanOut, w, h), null);
  assert.deepEqual(cleanOut, cleanFill);
  // nearly all hole: nothing known to read it from
  assert.equal(lift.grainOf(grainy, new Float32Array(w * h), w, h), null);
});
