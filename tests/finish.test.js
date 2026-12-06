require("./_env"); // isolated even when run on its own
const test = require("node:test");
const assert = require("node:assert/strict");
const fs = require("node:fs");
const path = require("node:path");
const { spawnSync } = require("node:child_process");
const { tmp, hasFfmpeg, hasFfprobe } = require("./_fixtures");
const finish = require("../lib/finish");
const mix = require("../lib/mix");

const need = !(hasFfmpeg && hasFfprobe) && "needs ffmpeg and ffprobe";
const ff = (cwd, ...args) => { const r = spawnSync("ffmpeg", ["-hide_banner", "-loglevel", "error", "-y", ...args], { cwd, encoding: "utf8" }); assert.equal(r.status, 0, r.stderr); };

test("finish: ΔE and SSIM are the standard ones", () => {
  assert.equal(finish.deltaE([168, 85, 247], [168, 85, 247]), 0);
  assert.ok(finish.deltaE([0, 0, 0], [255, 255, 255]) > 99);
  assert.ok(finish.deltaE([22, 22, 22], [19, 22, 17]) > 2, "a green #161616 is over the bar");
  const a = Uint8Array.from({ length: 1024 }, (_, i) => (i * 7) % 251);
  assert.ok(finish.ssim(a, a, 1024) > 0.999);
  assert.ok(finish.ssim(a, a.map((v) => 255 - v), 1024) < 0.5);
});

test("finish: this machine's picture chain keeps the film's colour (the calibration the mix and the doctor run)", { skip: need, timeout: 120000 }, () => {
  const { swatches, worst } = finish.calibrate({ palette: ["#A855F7", "#161616"] });
  assert.ok(swatches.some((s) => s.hex === "#A855F7") && swatches.some((s) => s.hex === "#161616") && swatches.some((s) => s.hex === "#FFFFFF"));
  assert.ok(worst.de <= 2, `worst swatch ${worst.hex} ΔE ${worst.de}`);
});

test("finish: a file that is not a reel a phone plays as drawn is refused with every way it is not", { skip: need, timeout: 60000 }, () => {
  const dir = tmp("finish-stream-");
  ff(dir, "-f", "lavfi", "-i", "testsrc2=s=320x240:r=25:d=1", "-c:v", "libx264", "-pix_fmt", "yuvj420p", "bad.mp4");
  const bad = finish.streamProblems(path.join(dir, "bad.mp4"));
  assert.ok(bad.some((x) => /pix_fmt is yuvj420p/.test(x)) && bad.some((x) => /color_range is unset|color_range is pc/.test(x)) && bad.some((x) => /25\/1/.test(x) || /r_frame_rate/.test(x)) && bad.some((x) => /no audio/.test(x)), bad.join("; "));
  assert.throws(() => finish.read(path.join(dir, "bad.mp4"), { dir }), /not what a phone plays as drawn/);
});

// 4. the motion
const motion = (dir, name, vf) => {
  // (a gradient drifting every frame: a smooth mover, so a held frame is the only thing that stutters)
  ff(dir, "-f", "lavfi", "-i", "gradients=s=720x1280:r=30:d=4:speed=0.05:n=4", "-vf", vf, "-pix_fmt", "yuv420p", "-crf", "12", `${name}.mp4`);
  return finish.motionOf(path.join(dir, `${name}.mp4`));
};

test("finish: a negative flash of three frames is found at its second, a clean film has none", { skip: need, timeout: 120000 }, () => {
  const dir = tmp("finish-flash-");
  const flashed = motion(dir, "flash", "negate=enable='between(n,60,62)'");
  assert.equal(flashed.flashes.length, 1);
  assert.ok(Math.abs(flashed.flashes[0].from - 2) < 0.05 && flashed.flashes[0].kind === "negative", JSON.stringify(flashed.flashes));
  assert.deepEqual(motion(dir, "clean", "null").flashes, []);
});

test("finish: frames held while the picture moves are counted (a 24 fps clip in a 30 fps film judders), a steady film is not", { skip: need, timeout: 120000 }, () => {
  const dir = tmp("finish-repeat-");
  const judder = motion(dir, "judder", "fps=24,fps=30");
  const steady = motion(dir, "steady", "null");
  assert.ok(judder.repeats.share >= 0.12 && judder.repeats.share <= 0.4, `judder ${judder.repeats.share}`);
  assert.ok(steady.repeats.share < 0.12, `steady ${steady.repeats.share}`);
  assert.ok(judder.repeats.spans.length >= 1);
});

test("finish checks: a frozen and quiet stretch, a flat frame, a flat loudness range and an unhit turn, each naming its beat and span; a gold match moves the quiet floor", { skip: need, timeout: 300000 }, () => {
  const dir = tmp("finish-checks-");
  const v = (src) => `${src},format=yuv420p,setsar=1`;
  // b1 moves 0-2 s; b2 is one frame held 2-4.5 s; b3 a bare field fading up 4.5-6.5 s (moving, no edges); b4 moves 6.5-8 s.
  // The sound: silence, then one steady tone from 1 s (it rises at 1 s, never at 7 s; its range is flat).
  ff(dir, "-f", "lavfi", "-i", v("testsrc2=s=360x640:r=30:d=2"), "-f", "lavfi", "-i", v("testsrc2=s=360x640:r=30:d=0.04,tpad=stop_mode=clone:stop_duration=2.46"), "-f", "lavfi", "-i", v("color=c=gray:s=360x640:r=30:d=2,fade=t=in:st=0:d=2"), "-f", "lavfi", "-i", v("testsrc2=s=360x640:r=30:d=1.5"),
    "-f", "lavfi", "-i", "aevalsrc=0:s=48000:d=1", "-f", "lavfi", "-i", "sine=f=440:r=48000:d=7",
    "-filter_complex", "[0:v][1:v][2:v][3:v]concat=n=4:v=1:a=0[v];[4:a][5:a]concat=n=2:v=0:a=1,volume=0.3[a]", "-map", "[v]", "-map", "[a]", "-c:v", "libx264", "-c:a", "aac", "film.mp4");
  const file = path.join(dir, "film.mp4");
  const beats = [{ id: "b1", at: 0 }, { id: "b2", at: 2 }, { id: "b3", at: 4.5 }, { id: "b4", at: 6.5 }];
  const r = finish.checks(file, { beats, turns: [{ at: 1, cue: "b1.tone" }, { at: 7, cue: "b4.turn" }] });
  const by = (k) => r.findings.filter((f) => f.kind === k);
  assert.ok(by("FROZEN").some((f) => f.beat === "b2" && f.from >= 1.9 && f.to <= 4.6 && f.to - f.from > 2), r.lines.join("\n"));
  assert.ok(by("QUIET").some((f) => f.beat === "b2" && /floor 0\.4\)$/.test(f.note)), "QUIET past the fixed 1 s with no gold");
  assert.ok(by("FLAT").some((f) => f.beat.includes("b3") && f.from >= 4.3 && f.to <= 6.7), r.lines.join("\n"));
  assert.ok(!by("FLAT").some((f) => f.from < 4), "the test pattern is no flat frame");
  assert.ok(!by("FROZEN").some((f) => f.from > 4.4) && !by("QUIET").some((f) => f.from > 4.4), "the field fading up moves");
  assert.ok(by("SOUND-FLAT").some((f) => f.beat === "the film" && f.from === 0), r.lines.join("\n"));
  assert.deepEqual(by("NO-HIT").map((f) => [f.beat, f.from]), [["b4", 7]], "the tone's entrance is a hit; the steady tone at 7 s is not");
  assert.ok(r.findings.every((f) => f.change && r.lines.includes(f.line)), "every finding says what to change and has its line");
  assert.ok(r.lines.some((l) => /^CHECKS-SKIPPED the gold match/.test(l)), "no gold matched is said");
  // matched to itself: nothing off the gold, and QUIET only past the gold's own longest hold + 1 s
  const self = finish.checks(file, { beats, match: file });
  assert.ok(!self.findings.some((f) => f.kind === "MOTION-OFF" || f.kind === "QUIET"), self.lines.join("\n"));
  assert.ok(self.stats.gold.longestHoldS > 2, JSON.stringify(self.stats));
  // a file that cannot be read warns, never throws
  const gone = finish.checks(path.join(dir, "missing.mp4"), { match: path.join(dir, "missing-gold.mp4") });
  assert.deepEqual(gone.findings, []);
  assert.ok(gone.lines.length && gone.lines.every((l) => l.startsWith("CHECKS-SKIPPED")), gone.lines.join("\n"));
});
