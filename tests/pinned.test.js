// The pinned-chrome mask (lib/pinned.js) and the dead-area measure's gold calibration (lib/filmCheck.js).
require("./_env");
const test = require("node:test");
const assert = require("node:assert/strict");
const fs = require("node:fs");
const os = require("node:os");
const path = require("node:path");
const fx = require("./_fixtures");
const { pinnedMask, pinnedNotes } = require("../lib/pinned");

const media = () => fx.hasFfmpeg && fx.hasFfprobe;
// six seconds of a 108x192 film whose whole ground flips between dark and light each second (five cuts), with a textured label
// (a checker, x 10-60, y 10-30) that never moves: pinned chrome. `pin` false leaves the label out.
const film = (name, pin) => {
  const label = pin ? "if(between(X,10,60)*between(Y,10,30),128+100*mod(floor(X/3)+floor(Y/3),2),GROUND)" : "GROUND";
  const src = `color=c=black:s=108x192:r=30:d=6,format=gray,geq=lum='${label.replace("GROUND", "40+160*mod(floor(T),2)")}'`;
  return fx.makeVideo(path.join(fx.tmp(name), "film.mp4"), { src, fps: 30 });
};

test("pinned: a textured label unchanged across five cuts is found, its box and cuts named; a film without one has none", { skip: !media(), timeout: 120000 }, () => {
  const pin = pinnedMask(film("pinned-label", true));
  assert.equal(pin.cuts.length, 5, JSON.stringify(pin.cuts));
  assert.equal(pin.boxes.length, 1, JSON.stringify(pin.boxes));
  const [b] = pin.boxes;
  assert.ok(b.x0 >= 0 && b.x1 <= 700 && b.y0 >= 0 && b.y1 <= 350 && b.cuts >= 3, JSON.stringify(b));
  assert.deepEqual(pinnedNotes(pin, { budget: 1 }), [], "one element is the chrome budget");
  assert.match(pinnedNotes(pin, { budget: 0 })[0], /^\d+-\d+ s: an element stays on the same spot across \d cuts \(.*\): the film's chrome budget is 0/);
  assert.deepEqual(pinnedMask(film("pinned-none", false)).boxes, []);
  assert.equal(pinnedMask(path.join(os.tmpdir(), "missing-film.mp4")), null, "a film that cannot be read has no mask");
});

test("pinned: the cuts a caller names (the sidecar's timeline) are the cuts used", { skip: !media(), timeout: 120000 }, () => {
  const pin = pinnedMask(film("pinned-named", true), { cuts: [1, 2, 3, 4, 5] });
  assert.deepEqual(pin.cuts, [1, 2, 3, 4, 5]);
  assert.equal(pin.boxes.length, 1);
  assert.equal(pinnedMask(film("pinned-two", true), { cuts: [2, 4] }).boxes.length, 0, "under three cuts nothing is pinned");
});

// the frozen films (owner/judge-calibration.json, in ~/cf-proof): our run 4 and the owner's references
const PROOF = path.join(os.homedir(), "cf-proof");
const frozen = (id, file) => { const f = path.join(PROOF, id, file); return fs.existsSync(f) ? f : null; };

test("dead area: run 4's dead lower frame fires, the gold films stay quiet (calibration)", { skip: !media() || !frozen("run4-reel", "reel.mp4") && "the frozen films are not here (node scripts/proof.js freeze)", timeout: 300000 }, () => {
  const { auditFilm, auditNotes } = require("../lib/filmCheck");
  const dead = (file) => auditNotes(auditFilm(file), undefined, { only: ["dead"] }).map((n) => n.split(":")[0]);
  assert.ok(dead(frozen("run4-reel", "reel.mp4")).some((s) => /^2[1-4]/.test(s)), "run 4: 21.8-24.3 s");
  assert.ok(dead(frozen("run4-first", "first.mp4")).some((s) => /^1[1-3]/.test(s)), "the first run's 11-13 s");
  for (const [id, file] of [["ref51", "reel.mp4"], ["x-example-3", "video.mp4"]]) {
    const f = frozen(id, file);
    if (f) assert.deepEqual(dead(f), [], `${id}: designed darks and balanced margins are not dead`);
  }
});

test("pinned: run 4's held label and playhead are found; Pulse It has none over the budget (calibration)", { skip: !media() || !frozen("run4-reel", "reel.mp4") && "the frozen films are not here (node scripts/proof.js freeze)", timeout: 300000 }, () => {
  const pin = pinnedMask(frozen("run4-reel", "reel.mp4"));
  assert.ok(pin.boxes.some((b) => b.y0 < 400 && b.x0 < 540), `the MADE BY A GENERATOR label, top left: ${JSON.stringify(pin.boxes.map((b) => [b.x0, b.y0, b.x1, b.y1]))}`);
  assert.ok(pin.boxes.some((b) => b.y0 <= 1128 && b.y1 >= 1128), "the playhead rail, y 1128");
  const gold = frozen("ref51", "reel.mp4");
  if (gold) assert.deepEqual(pinnedNotes(pinnedMask(gold)), []);
});
