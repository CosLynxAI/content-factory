// The film's moments its spotting reads (lib/agentFinish.js filmMoments: the engine's motion log on screen, the
// edit's entries, the film's motion print), and a marked line runTree keeps (lib/util/proc.js).
require("./_env"); // isolated even when run on its own
const test = require("node:test");
const assert = require("node:assert/strict");
const fs = require("node:fs");
const os = require("node:os");
const path = require("node:path");

const { filmMoments } = require("../lib/agentFinish");
const { runTree } = require("../lib/util/proc");

const TMP = require("./_fixtures").tmp("motion-sound");

test("film moments: the log's events inside their entry, the edit's entries and the print's landings", () => {
  const notes = path.join(TMP, "hero.muted.mp4.json");
  fs.writeFileSync(notes, JSON.stringify({
    timeline: [{ id: "b", start: 4.6, end: 10 }, { id: "a", start: 0, end: 5 }],
    motionEvents: [
      { k: "enter", what: "text", how: "type", t0: 1, t1: 1.5, t: 1.5, scene: "a" },
      { k: "cam", t0: 2, t1: 3, t: 3, ease: "push", dist: 360, peak: 2, vmax: 1800, scene: "a" },
      { k: "enter", what: "word", how: "scale", t0: 8, t1: 8.2, t: 8.2, scene: "a" },
      { k: "seam", kind: "into", t0: 4.6, t1: 5, t: 4.8, scene: "b" },
      { k: "hit", t: 6, px: 24, scene: "b" },
      { k: "drawing", id: "open", i: 1, t: 6.5, scene: "b" },
      { k: "impact", t: 7, t0: 7, t1: 7.2, pattern: "PN", on: 3, scene: "b" },
    ],
  }));
  const print = { v: 2, fps: 10, seconds: 10, landings: [{ t: 1.4 }], transitions: [{ t: 4.9, from: 4.6, kind: "blend" }], camera: [0, 2, 2, 2, 0, 0] };
  const m = filmMoments(path.join(TMP, "none.mp4"), notes, print);
  assert.deepEqual(m.print.map((e) => e.t), [1.4, 4.9]);
  // (the spotting reads the log as logged and the entries)
  assert.deepEqual(m.log.map((e) => e.t), [1.5, 3, 4.8, 6, 6.5, 7], "the six events on screen, the word at 8.2 s past its entry's end left out");
  assert.deepEqual(m.timeline.map((e) => e.id), ["a", "b"]);
  assert.deepEqual(filmMoments(path.join(TMP, "none.mp4"), path.join(TMP, "none.json")), { print: [], log: [], timeline: [] }, "nothing to read: nothing measured");
});

test("runTree keeps a marked line however much output comes after it", { timeout: 30000 }, async () => {
  const code = "process.stdout.write('frame 1\\nrender-failed: ENOSPC 0123456789abcdef\\n'); setTimeout(() => { process.stderr.write('x'.repeat(6000) + '\\n'); process.exit(1); }, 50);";
  const r = await runTree(process.execPath, ["-e", code], { cwd: os.tmpdir(), timeoutMs: 20000, keep: /^render-failed: ENOSPC [0-9a-f]{16}$/ });
  assert.equal(r.status, 1);
  assert.ok(!r.out.includes("render-failed"), "the tail alone has lost it");
  assert.deepEqual(r.kept, ["render-failed: ENOSPC 0123456789abcdef"]);
  const plain = await runTree(process.execPath, ["-e", "process.stdout.write('hi')"], { cwd: os.tmpdir(), timeoutMs: 20000 });
  assert.deepEqual(plain, { status: 0, out: "hi" }, "no keep: the same shape as ever");
});
