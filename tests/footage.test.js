require("./_env");
const test = require("node:test");
const assert = require("node:assert/strict");
const fs = require("fs");
const os = require("os");
const path = require("path");
const { spawnSync } = require("child_process");
const footage = require("../lib/footage");

const ff = (args) => spawnSync("ffmpeg", ["-hide_banner", "-loglevel", "error", "-y", ...args], { windowsHide: true });
const filters = String(spawnSync("ffmpeg", ["-hide_banner", "-filters"], { encoding: "utf8", windowsHide: true }).stdout || "");
const has = (n) => new RegExp(`^\\s*\\S+\\s+${n}\\s`, "m").test(filters);
const ready = has("idet") && has("cropdetect") && has("scdet") && has("bwdif");

test("footage: the shots between cuts, interlacing judged on the frames, bars worth cropping, jitter off a smooth path", () => {
  assert.deepEqual(footage.shotsOf([2, 3.5], 5), [[0, 2], [2, 3.5], [3.5, 5]]);
  assert.deepEqual(footage.shotsOf([0.01], 5), [[0, 5]], "a cut on the first frame is no cut");
  assert.ok(footage.interlaced({ tff: 75, bff: 0, progressive: 0 }));
  assert.ok(!footage.interlaced({ tff: 40, bff: 24, progressive: 11 }), "both field orders: sharp lines fooling idet");
  assert.ok(!footage.interlaced({ tff: 0, bff: 0, progressive: 0 }));
  assert.deepEqual(footage.barsOf([640, 360, 0, 60], 640, 480), [640, 360, 0, 60]);
  assert.equal(footage.barsOf([638, 478, 0, 0], 640, 480), null, "a pixel or two is no bar");
  assert.deepEqual(footage.barsOf([1668, 808, 0, 136], 1920, 1080), [1920, 808, 0, 136], "space dark at one side is picture: only the even letterbox goes");
  assert.equal(footage.barsOf([100, 100, 0, 0], 640, 480), null, "a mostly black frame is not cropped to a sliver");
  const pan = Array.from({ length: 60 }, () => [3, 0]);
  assert.equal(footage.jitter(pan, 480), 0, "a steady pan is no shake");
  const shake = Array.from({ length: 60 }, (_, i) => [i % 2 ? 8 : -8, i % 3 ? 5 : -10]);
  assert.ok(footage.jitter(shake, 480) > footage.SHAKE);
  assert.deepEqual(footage.motions("VID.STAB 1\nFrame 1 (List 0 [])\nFrame 2 (List 3 [(LM 2 -1 1 1 32 0.5 0.1),(LM 3 -1 1 1 32 0.5 0.1),(LM 9 4 1 1 32 0.5 0.1)])\n"), [null, [3, -1]]);
});

test("footage: synthetic HDR, interlaced, letterboxed, cut and shaky clips each cleaned, a clean clip left as it is", { skip: !ready && "this ffmpeg lacks idet/cropdetect/scdet/bwdif" }, () => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), "footage-"));
  const f = (n) => path.join(dir, `${n}.mp4`);
  const enc = ["-c:v", "libx264", "-preset", "ultrafast", "-pix_fmt", "yuv420p"];
  try {
    ff(["-f", "lavfi", "-i", "mandelbrot=s=640x360:start_scale=0.3", "-frames:v", "1", path.join(dir, "still.png")]);
    const still = ["-loop", "1", "-framerate", "25", "-i", path.join(dir, "still.png"), "-t", "2"];
    ff([...still, "-vf", "crop=320:180:160:90", ...enc, f("steady")]);
    ff([...still, "-vf", "crop=320:180:'40+t*60':90", ...enc, f("pan")]);
    ff([...still, "-vf", "crop=320:180:'154+12*random(1)':'84+12*random(2)'", ...enc, f("shaky")]);
    ff([...still, "-vf", "crop=320:180:160:90,scale=320:136,pad=320:180:0:22", ...enc, f("letterbox")]);
    ff(["-f", "lavfi", "-i", "testsrc2=s=320x180:r=50:d=2", "-vf", "interlace=scan=tff", "-c:v", "libx264", "-preset", "ultrafast", "-flags", "+ilme+ildct", "-pix_fmt", "yuv420p", f("interlaced")]);
    ff(["-f", "lavfi", "-i", "testsrc2=s=320x180:r=25:d=2", "-vf", "setparams=color_trc=smpte2084:color_primaries=bt2020:colorspace=bt2020nc,format=yuv420p10le", "-c:v", "libx264", "-preset", "ultrafast", f("hdr")]);
    ff(["-i", f("steady"), "-f", "lavfi", "-i", "testsrc2=s=320x180:r=25:d=3", "-filter_complex", "[0][1]concat=n=2:v=1", ...enc, f("cut")]);
    const run = (n, o = {}) => footage.clean(f(n), f(`${n}-clean`), { encode: enc, ...o });

    assert.deepEqual(run("steady").done, [], "a clean clip: nothing done");
    assert.deepEqual(run("pan").done, [], "a steady pan is never stabilised");
    const lb = run("letterbox");
    assert.match(lb.done.join(" "), /black bars cropped \(320x180 to 320x13\d\)/);
    const inter = run("interlaced");
    assert.match(inter.done.join(" "), /deinterlaced/);
    if (has("zscale") && has("tonemap")) {
      assert.match(run("hdr").done.join(" "), /tonemapped from PQ HDR/);
      const t = spawnSync("ffprobe", ["-v", "error", "-select_streams", "v:0", "-show_entries", "stream=color_transfer", "-of", "csv=p=0", f("hdr-clean")], { encoding: "utf8", windowsHide: true });
      assert.equal(t.stdout.trim(), "bt709");
    }
    const cut = run("cut", { at: 0.5, seconds: 4 });
    assert.match(cut.done.join(" "), /longest of 2 shots kept/);
    assert.ok(Math.abs(cut.at - 2) < 0.1 && cut.seconds > 2.3 && cut.seconds < 2.6, JSON.stringify(cut));
    assert.deepEqual(cut.shots, [[0.5, 2], [2, 4.5]], "the shots in the source's own seconds");
    const kept = run("cut", { oneShot: false });
    assert.match(kept.done.join(" "), /2 shots, left whole \(cuts at 2 s/);
    assert.equal(kept.at, 0);
    if (has("vidstabdetect")) {
      const sh = run("shaky");
      assert.match(sh.done.join(" "), /stabilised/);
      const after = footage.clean(f("shaky-clean"), f("shaky-again"), { encode: enc }).shake;
      assert.ok(after < sh.shake / 3, `the stabilised clip shakes far less (${sh.shake}% before, ${after}% after)`);
    }
    // a post's or a page's video (assets.js): its cuts and its moves are its content, its sound stays, and a clip with
    // nothing to fix is left as it came
    const post = { oneShot: false, stabilise: false, audio: true, always: false };
    const steady = footage.clean(f("steady"), f("steady-post"), { ...post, encode: [...enc, "-c:a", "copy"] });
    assert.equal(steady.encoded, false);
    assert.ok(!fs.existsSync(f("steady-post")), "nothing to fix: no copy written");
    assert.deepEqual(run("shaky", post).done, [], "a post's video is never stabilised");
    ff(["-i", f("letterbox"), "-f", "lavfi", "-i", "sine=d=2", "-shortest", "-c:v", "copy", "-c:a", "aac", f("talk")]);
    const talk = run("talk", { ...post, encode: [...enc, "-c:a", "copy"] });
    assert.equal(talk.encoded, true);
    assert.match(talk.done.join(" "), /black bars cropped/);
    const streams = spawnSync("ffprobe", ["-v", "error", "-show_entries", "stream=codec_type", "-of", "csv=p=0", f("talk-clean")], { encoding: "utf8", windowsHide: true }).stdout;
    assert.match(streams, /audio/, "its sound is kept");
    for (const r of [lb, inter, cut]) assert.ok(r.ms.analyse >= 0 && r.ms.encode >= 0 && r.ms.total >= r.ms.encode);
  } finally {
    fs.rmSync(dir, { recursive: true, force: true });
  }
});
