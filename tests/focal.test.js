require("./_env"); // isolated even when run on its own
// The focal box (lib/focal.js: the pixel focus): a lone bright card the eye goes to, held under the 9:16 safe
// area for 3 s, is a note; the same card in the middle is not; a frame of several equal regions is no verdict.
const test = require("node:test");
const assert = require("node:assert/strict");
const path = require("node:path");
const { spawnSync } = require("node:child_process");
const { focalOf, focusOf, safeNotes, headOf } = require("../lib/focal");
const { tmp, hasFfmpeg } = require("./_fixtures");

const skip = !hasFfmpeg && "needs ffmpeg";
const SAFE = { left: 90, right: 930, top: 250, bottom: 1340 };

/** A 3 s 540 x 960 dark film with a striped card (200 x 160 film px) whose top-left is at (x, y) in 1080 x 1920 px. */
function film(name, x, y) {
  const out = path.join(tmp(name), "f.mp4");
  const card = `drawbox=x=${x / 2}:y=${y / 2}:w=100:h=80:color=0xf0e0c0:t=fill,drawgrid=x=${x / 2}:y=${y / 2}:w=10:h=10:t=3:color=0x302010`;
  const r = spawnSync("ffmpeg", ["-y", "-loglevel", "error", "-f", "lavfi", "-i", "color=c=0x101820:s=540x960:r=30:d=3", "-vf", `${card},format=yuv420p`, "-c:v", "libx264", "-crf", "12", out], { windowsHide: true });
  assert.equal(r.status, 0, String(r.stderr));
  return out;
}

test("focal: a card held under the safe area is a note; the card in the middle is not", { skip, timeout: 120000 }, () => {
  const low = focalOf(film("focal-low", 440, 1600));
  assert.ok(low.length >= 5 && low.every((f) => f.centre[1] > 790 && f.centre[1] < 890), "in the film's own px", JSON.stringify(low.slice(0, 2)));
  const [note] = safeNotes(low, { safe: SAFE, size: [1080, 1920], film: [540, 960] });
  assert.match(note, /^0-3 s: the eye's focal point sits at \d+, \d+, under the safe area/);
  assert.deepEqual(safeNotes(focalOf(film("focal-mid", 440, 880)), { safe: SAFE, size: [1080, 1920], film: [540, 960] }), []);
});

test("focal: two equal regions are no verdict; a flat frame has no focus", () => {
  const w = 108, h = 192, g = new Uint8Array(w * h).fill(20);
  assert.equal(focusOf(g, null, w, h), null, "nothing to look at");
  const stripe = (x0, y0) => { for (let y = y0; y < y0 + 24; y++) for (let x = x0; x < x0 + 24; x++) g[y * w + x] = (x + y) % 4 < 2 ? 230 : 20; };
  stripe(6, 6); stripe(78, 160);
  assert.ok(focusOf(g, null, w, h).share < 0.6, "two regions of one weight: neither dominates");
});

test("a person mask with two people or a stray speck: the head is the largest person's, never a box over them all", () => {
  const S = 20, d = new Uint8Array(S * S);
  for (let y = 6; y < 18; y++) for (let x = 2; x < 8; x++) d[y * S + x] = 1; // the person: rows 6-17
  for (let y = 1; y < 4; y++) for (let x = 14; x < 16; x++) d[y * S + x] = 1; // a second, smaller one higher up
  const [x0, y0, x1, y1] = headOf(d, S);
  assert.deepEqual([x0, y0, x1], [2 / S, 6 / S, 8 / S], "the head box starts at the largest person's own top and sides");
  assert.equal(y1, 9 / S, "a quarter of the largest person's height down");
  assert.equal(headOf(new Uint8Array(S * S), S), null, "no person");
});
