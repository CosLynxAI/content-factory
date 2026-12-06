// What the kits' type reads like on the finished frame (the engine's own legibility check, read back): the ink kit's labels
// printed through the halftone screen hold their contrast (the plates' register thins a pen stroke, so a print's labels are
// written no thinner than the screen holds), and a cel strobe never leaves a shot's words less quiet than it takes to read them.
// Rendered for real on the 16:9 frame (where the vox film's last four notes were), the plates' own casts.
require("./_env"); // isolated even when run on its own
const test = require("node:test");
const assert = require("node:assert/strict");
const fs = require("node:fs");
const path = require("node:path");
const fx = require("./_fixtures");

const needs = {
  skip: !(fx.hasBun && fx.hasEngine && fx.hasFfmpeg && fx.hasChrome) && "needs the film engine (npm run engine:install), bun, ffmpeg and Google Chrome",
  timeout: 600000,
};

test("the ink kit's printed labels hold 3:1 against the paper on the finished frame, on 16:9 and 9:16", needs, async () => {
  const P = require("../lib/bench/plates");
  for (const frame of ["16:9", "9:16"]) {
    const [plate] = P.loadPlates({ only: ["ink-print"] });
    const [r] = await P.renderPlates(path.join(fx.tmp("kit-reads-ink"), "engine"), { plates: [plate], perf: false, frame });
    assert.equal(r.error, null);
    assert.equal(r.notes, "", `${frame}: ${r.notes}`);
  }
});
