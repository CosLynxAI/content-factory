// What the factory measures on the agent's rendered film: the seconds that send a film back and the ones that are
// only warnings, seconds that big type owns, the cut's rhythm, the loop, the hook, the renderer's legibility reports,
// the look as it is kept, and how long the film is planned to run
// against the cut a narrated reel gets.
const { withConfig } = require("./_env");
const test = require("node:test");
const assert = require("node:assert/strict");
const fs = require("node:fs");
const path = require("node:path");
const fx = require("./_fixtures");

const { tmp, makeVideo } = fx;
const media = () => fx.hasFfmpeg && fx.hasFfprobe;

// ---------------------------------------------------------------- what sends a film back, and what is a warning

test("measured film: dead and sparse seconds force a pass; blown seconds, dead air and pops go with one as warnings", { skip: !media(), timeout: 60000 }, () => {
  const filmCheck = require("../lib/filmCheck");
  const { measureFilm } = require("../lib/filmMeasure");
  const film = path.join(tmp("film-classes"), "hero.muted.mp4");
  // 6 s of flat black: nothing ever lands (dead air); its seconds' classes come from the stub below
  makeVideo(film, { size: "108x192", seconds: 6 });
  fs.writeFileSync(`${film}.json`, JSON.stringify({ draft: false }));
  const fine = { deadTop: 0, deadFoot: 0, blown: 0, detail: 0.6 };
  const seconds = [{ deadFoot: 0.5 }, { detail: 0.05 }, { blown: 0.4 }, {}, {}, {}].map((m, t) => ({ t, ...fine, ...m }));
  const real = filmCheck.auditFilm;
  filmCheck.auditFilm = () => seconds;
  let m;
  try { m = measureFilm(film); } finally { filmCheck.auditFilm = real; }
  assert.deepEqual([m.dead, m.sparse, m.blown, m.pops], [1, 1, 1, 0]);
  const hook = m.cueNotes.filter((n) => /speed over frames 0-3 is 0|nothing happens to it by/.test(n)), audited = m.notes;
  assert.deepEqual(audited.map((n) => n.split(":")[0]), ["0 s", "1 s"], "of the seconds, only the dead and the sparse one force (the hook's measurements go with a pass)");
  assert.match(audited[1], /^1 s: almost nothing on screen outside the caption band/);
  assert.deepEqual(hook.map((n) => n.split(":")[0]), ["0 s", "0-3 s"], "flat black: the subject is at rest over frames 0-3, and nothing happens by 3 s");
  const warn = m.cueNotes.join(" | ");
  for (const re of [/2 s: 40% of the frame is clipped white/, /0-6 s: nothing new lands/]) assert.match(warn, re);
  assert.ok(m.still > 0, "dead air is still counted for the lessons");
});

test("measured film: a measure that throws or gives nothing is a note on the run's record with its error; the film and every other measure stand", { skip: !media(), timeout: 60000 }, () => {
  const filmCheck = require("../lib/filmCheck");
  const motionPrint = require("../lib/motionPrint");
  const events = require("../lib/events");
  const { measureFilm } = require("../lib/filmMeasure");
  const job = tmp("film-unmeasured");
  const film = path.join(job, "agent-pdoom", "out", "hero.muted.mp4");
  fs.mkdirSync(path.dirname(film), { recursive: true });
  makeVideo(film, { size: "108x192", seconds: 4 });
  fs.writeFileSync(`${film}.json`, JSON.stringify({ draft: false }));
  const real = { loopNote: filmCheck.loopNote, printOf: motionPrint.printOf };
  filmCheck.loopNote = () => { throw new Error("the loop read broke"); };
  // (the crash that threw a finished film away: a motion print with no stats)
  motionPrint.printOf = () => ({});
  events.job(job);
  let m;
  try { m = measureFilm(film); } finally { filmCheck.loopNote = real.loopNote; motionPrint.printOf = real.printOf; events.job(null); }
  assert.deepEqual([m.loop, m.sits], [0, 0], "the failed measures find nothing");
  assert.ok(Number.isInteger(m.dead) && m.still > 0, "the other measures stand");
  assert.ok(fs.existsSync(film), "the film stays");
  const noted = fs.readFileSync(path.join(job, "events.jsonl"), "utf8").split("\n").filter(Boolean).map((l) => JSON.parse(l)).filter((l) => l.degraded?.measure);
  assert.ok(noted.some((l) => /the film's loop were not measured/.test(l.degraded.what) && /the loop read broke/.test(l.degraded.why)), JSON.stringify(noted));
  assert.ok(noted.every((l) => !l.degraded.skip), "a note, never a skip");
});

test("measured film: an empty sidecar is no render log, and a params warning or an audio band that would not decode is a note to fix", { skip: !media(), timeout: 180000 }, () => {
  const events = require("../lib/events");
  const { measureFilm } = require("../lib/filmMeasure");
  const job = tmp("film-notes");
  const film = path.join(job, "agent-pdoom", "out", "hero.muted.mp4");
  fs.mkdirSync(path.dirname(film), { recursive: true });
  fs.mkdirSync(path.join(job, "agent-pdoom", "public", "data"), { recursive: true });
  makeVideo(film, { size: "108x192", seconds: 2 });
  fs.writeFileSync(path.join(job, "agent-pdoom", "public/data/audio.json"), JSON.stringify({ sections: [], decodeFailures: ["music low: decode failed"] }));
  events.job(job);
  try {
    fs.writeFileSync(`${film}.json`, JSON.stringify({ draft: false, params: ["timeline: entry s1 params colour not named in scenes/title.ts's params header"] }));
    const notes = measureFilm(film).exit.map((n) => n.change);
    assert.ok(notes.some((c) => /^the render warned: entry s1 params colour/.test(c)), notes.join(" | "));
    assert.ok(notes.some((c) => /analysis failed for music low/.test(c)), notes.join(" | "));
    fs.writeFileSync(`${film}.json`, "{}");
    assert.ok(measureFilm(film).exit.some((n) => /sidecar .* is unreadable/.test(n.change)), "an empty object is no log");
  } finally { events.job(null); }
});

// ---------------------------------------------------------------- seconds that big type owns

// a drawn top (colour bars over the top half, edges in every row) on a dead foot: dead on one side only; nothing in it lands
const LIVE_TOP = "smptebars=s=108x96:r=10:d=4,pad=108:192:0:0:black";

test("measured film: a second the renderer says big type owns gets no dead note, but frame 0 always does; dead air stays a warning", { skip: !media(), timeout: 60000 }, () => {
  const { measureFilm } = require("../lib/filmMeasure");
  const film = path.join(tmp("film-owned"), "hero.muted.mp4");
  // 4 s with a live top and a dead foot: every second measures dead, and nothing ever lands
  makeVideo(film, { src: LIVE_TOP, fps: 10 });
  fs.writeFileSync(`${film}.json`, JSON.stringify({ draft: false, legibility: 0, legibilityNotes: [], typeOwned: [0, 1] }));
  const m = measureFilm(film);
  assert.equal(m.dead, 3, "second 1 is spared; second 0 is the thumbnail, a hook on a dead foot is the defect itself");
  assert.deepEqual(m.notes.filter((n) => /dead foot/.test(n)).map((n) => n.split(":")[0]), ["0 s", "2-3 s"]);
  assert.ok(m.cueNotes.some((n) => /^0-4 s: nothing new lands/.test(n)), `dead air is a warning: ${m.cueNotes.join(" | ")}`);
  assert.ok(!m.notes.some((n) => /nothing new lands/.test(n)));
  // without the field, every second is measured as before
  fs.writeFileSync(`${film}.json`, JSON.stringify({ draft: false }));
  const all = measureFilm(film);
  assert.equal(all.dead, 4);
  assert.match(all.notes.find((n) => /dead foot/.test(n)), /^0-3 s: /);
});

test("type-owned seconds: every second big type owns is spared (a type-led film may carry many: a measure, never a cap), never second 0", () => {
  const { spareOwned, auditNotes } = require("../lib/filmCheck");
  const flat = (t) => ({ t, deadTop: 0, deadFoot: 0.6, blown: 0 });
  const picture = (t) => ({ t, deadTop: 0, deadFoot: 0.05, blown: 0 });
  const black = (n) => Array.from({ length: n }, (_, t) => flat(t));
  const spans = (audit, owned) => auditNotes(spareOwned(audit, owned)).map((n) => n.split(":")[0]);
  assert.deepEqual(spans(black(7), [0, 1, 2, 3, 4, 5]), ["0 s", "6 s"], "big type on flat black from 1 to 5 s: all of it is the picture, only frame 0 and the bare second are measured");
  assert.deepEqual(spans(black(6), [1, 3, 4]), ["0 s", "2 s", "5 s"], "two runs of big type: both spared, the bare seconds measured");
  assert.deepEqual(spans([flat(0), flat(1), picture(2), flat(3), flat(4), flat(5)], [1, 3, 4]), ["0 s", "5 s"]);
  assert.deepEqual(spans(black(3), [0]), ["0-2 s"], "second 0 alone is never spared");
  assert.deepEqual(spans(black(3), undefined), ["0-2 s"]);
  // a spared second is still measured for clipped white
  const blown = auditNotes(spareOwned([picture(0), { t: 1, deadTop: 0, deadFoot: 0.6, blown: 1 }], [1]));
  assert.deepEqual(blown.map((n) => n.split(":")[0]), ["1 s"]);
  assert.match(blown[0], /clipped white/);
});

test("dead air: the pace is the references', and 3 s with nothing new is dead air, so 3.5 s with nothing landing is pointed out", () => {
  const { stillNotes } = require("../lib/filmCheck");
  const steps = (dur, hit) => Array.from({ length: dur * 4 }, (_, i) => ({ t: (i + 1) / 4, change: hit((i + 1) / 4) ? 120 : 12 }));
  assert.deepEqual(stillNotes(steps(12, (t) => t % 3 === 0)).notes, [], "every 3 s");
  const slow = stillNotes(steps(12, (t) => t === 3.5 || t === 6 || t === 9 || t === 12));
  assert.equal(slow.notes.length, 1);
  assert.match(slow.notes[0], /^0-4 s: nothing new lands for 3\.5 s \(a viewer swipes in dead air: something new lands at the references' pace, or the plan names the hold: a sub-cut, a reframe or a new element;/);
});

test("dead air: a freeze's hold (its motion event) is a still the film means, never a stalled picture; the steps round it are measured as ever", () => {
  const { stillNotes, spareHolds } = require("../lib/filmCheck");
  // 4 s of film moving every half second but for a dead stretch from 1 s to 3.5 s
  const steps = Array.from({ length: 16 }, (_, i) => ({ t: (i + 1) / 4, change: (i + 1) / 4 > 1 && (i + 1) / 4 <= 3.5 ? 0 : 120 }));
  assert.equal(stillNotes(steps).notes.length, 1, "2.5 s that does not move");
  const freeze = { motionEvents: [{ k: "freeze", t: 1, t0: 1, t1: 3.23, hold: 1.5 }, { k: "move", t: 0 }] };
  const spared = spareHolds(steps, freeze);
  assert.deepEqual(spared.filter((m) => m.change !== steps[spared.indexOf(m)].change).map((m) => m.t), [1.25, 1.5, 1.75, 2, 2.25, 2.5], "both frames inside 1-2.5 s");
  assert.equal(stillNotes(spared).notes.length, 0, "the 1 s left after the hold is under the 2 s a stall needs");
  // a freeze inside dead air is no new thing landing: a cut at 10 s, a creep to 16 s, frozen 12-13 s is still 6 s dead
  const creep = Array.from({ length: 64 }, (_, i) => { const t = (i + 1) / 4; return { t, change: t === 10 ? 100 : t > 12 && t <= 13 ? 0 : t < 10 ? 40 : 10 }; });
  assert.deepEqual(stillNotes(spareHolds(creep, { motionEvents: [{ k: "freeze", t0: 12, hold: 1 }] }), 16).notes.map((n) => n.split(":")[0]), ["10-16 s"]);
  assert.equal(spareHolds(steps, {}), steps, "no freeze: the audit as it is");
  assert.equal(spareHolds(steps, { motionEvents: [{ k: "freeze", t0: 1, hold: 0 }] }), steps, "a hold of nothing spares nothing");
});

// ---------------------------------------------------------------- the loop

test("loop: a last frame far from frame 0 is pointed out; one that leads back into it is not", () => {
  const { loopNote, LOOP_GAP } = require("../lib/filmCheck");
  const frame = (v) => new Uint8Array(108 * 192).fill(v);
  assert.deepEqual(loopNote("film.mp4", { first: () => frame(30), last: () => frame(200), flow: () => null, level: () => null }), ["the last frame does not lead back into frame 0 (the apps loop the reel): end on the payoff picture moving toward frame 0's framing"]);
  assert.deepEqual(loopNote("film.mp4", { first: () => frame(30), last: () => frame(30 + LOOP_GAP), flow: () => null, level: () => null }), [], "at the threshold");
  assert.deepEqual(loopNote("film.mp4", { first: () => frame(30), last: () => null, flow: () => null, level: () => null }), [], "an unreadable film says nothing");
});

test("the hook's crop: the key words and the subject sit inside the profile grid's 3:4 crop (y 240..1680) up to the cover moment", () => {
  const { hookNotes } = require("../lib/filmCheck");
  const at = (values) => (film, t) => (t in values ? new Uint8Array(108 * 192).fill(values[t]) : null);
  const moving = at({ 0: 100, 0.1: 160, 0.25: 160, 0.5: 160, 3: 250 });
  const cells = (y0, y1, from = 0.4) => ({ typeCells: [{ text: "MADE BY A GENERATOR", box: [90, y0, 990, y1], from, to: 4, scene: "s1" }] });
  assert.deepEqual(hookNotes("f", { frameAt: moving, sidecar: cells(300, 500) }), []);
  assert.match(hookNotes("f", { frameAt: moving, sidecar: cells(100, 300) }).join(), /^0 s: "MADE BY A GENERATOR" sits at y 100-300, outside the profile grid's 3:4 crop \(y 240-1680\): the grid cuts it from the cover$/);
  assert.match(hookNotes("f", { frameAt: moving, sidecar: cells(1500, 1750) }).join(), /sits at y 1500-1750, outside the profile grid's 3:4 crop/);
  assert.deepEqual(hookNotes("f", { frameAt: moving, sidecar: cells(1500, 1750, 2.5), cover: 2 }), [], "a line that lands after the cover moment is the film's, not the cover's");
  // the subject: the picture changes only in the top tenth of the frame
  const top = (f, t) => Uint8Array.from({ length: 108 * 192 }, (_, i) => (i < 108 * 19 ? (t === 0 ? 100 : t < 1 ? 160 : 250) : 100));
  assert.match(hookNotes("f", { frameAt: top }).join(), /the hook's subject \(where the picture changes\) sits at y \d+, outside the profile grid's 3:4 crop/);
});

test("loop: a form that ends seams its picture back to frame 0 too; the replay's motion and sound continue across the seam", () => {
  const { loopNote } = require("../lib/filmCheck");
  const frame = (v) => new Uint8Array(108 * 192).fill(v);
  const far = { first: () => frame(30), last: () => frame(200) };
  assert.match(loopNote("film.mp4", { ...far, flow: () => null, form: { ends: "product" } }).join(), /the last frame does not lead back into frame 0/, "a close left standing at the last frame breaks the replay");
  assert.deepEqual(loopNote("film.mp4", { first: () => frame(30), last: () => frame(30), flow: () => null, level: () => ({ tail: -40, head: -12 }), form: { ends: "product" } }), [], "a close's sound ends on its hit and button: its level is not held");
  const flow = (tail, head) => () => ({ tail, head });
  const near = { first: () => frame(30), last: () => frame(30) };
  assert.deepEqual(loopNote("film.mp4", { ...near, flow: flow([6, 0], [5, 1]), level: () => null }), [], "the same way at about the same speed");
  assert.deepEqual(loopNote("film.mp4", { ...near, flow: flow([0.3, 0], [0.2, 0.1]), level: () => null }), [], "both ends at rest");
  assert.match(loopNote("film.mp4", { ...near, flow: flow([6, 0], [0, 6]), level: () => null }).join(), /90 degrees apart: the direction within 30 degrees/, "a quarter turn at the seam");
  assert.match(loopNote("film.mp4", { ...near, flow: flow([6, 0], [15, 0]), level: () => null }).join(), /the speed within 1\.5x/, "2.5 times as fast");
  assert.match(loopNote("film.mp4", { ...near, flow: flow([0, 0], [6, 0]), level: () => null }).join(), /rests over the last 3 frames and moves over the first 3/);
  assert.deepEqual(loopNote("film.mp4", { ...near, flow: () => null, level: () => ({ tail: -20, head: -24 }) }), [], "4 dB is within 6");
  assert.match(loopNote("film.mp4", { ...near, flow: () => null, level: () => ({ tail: -37, head: -16 }) }).join(), /the replay's sound jumps 21 dB at the seam/, "a mix: -37 dB at the end, -16 dB at the start");
});

test("close: an end-card slip over the price fires; a close that holds does not", () => {
  const { closeNote } = require("../lib/filmCheck");
  const row = (text, box, from, to, scene = "s9") => ({ text, box, from, to, scene });
  const close = [row("Content Factory", [100, 700, 980, 900], 31, 36), row("$270", [380, 1000, 700, 1100], 31.5, 36), row("contentfactory.example", [100, 1500, 700, 1560], 32, 36)];
  const sidecar = (...more) => ({ timeline: [{ end: 36 }], typeCells: [...close, ...more] });
  assert.deepEqual(closeNote(sidecar()), [], "the close alone holds from 32 s to the end");
  // the carbon slip that grew over "$270" at 34.0-34.45 s
  const slip = closeNote(sidecar(row("carbon slip", [300, 980, 760, 1120], 34.0, 34.45, "s8")));
  assert.equal(slip.length, 1);
  assert.match(slip[0], /^34 s: "carbon slip" crosses the close's "\$270" from 34\.00 to 34\.45 s: the name, the logo, the address and the offer stand clear and still/);
  // an object drawn over it (a capture, the logo)
  assert.match(closeNote(sidecar(), { objects: [{ x0: 300, y0: 980, x1: 760, y1: 1120, from: 34, to: 34.2, what: "a padlock cell" }] }).join(), /a padlock cell covers the close's "\$270"/);
  // before the last 2.5 s it is the loop seam's and the collision check's, not the close's
  assert.deepEqual(closeNote(sidecar(row("rail", [300, 980, 760, 1120], 20, 21, "s5"))), []);
  assert.deepEqual(closeNote(sidecar(row("rail", [300, 980, 760, 1120], 33.0, 33.4, "s8"))), [], "33.0 is before 33.5");
  assert.equal(closeNote(sidecar(row("rail", [300, 980, 760, 1120], 33.4, 33.6, "s8"))).length, 1, "33.5 s starts the window (45 frames before the end)");
  // the close's own lines never overlap each other, a line and its own words aside
  assert.match(closeNote({ timeline: [{ end: 36 }], typeCells: [...close, row("Get started", [150, 760, 700, 880], 32, 36, "s9")] }).join(), /the close's "Content Factory" and "Get started" overlap/);
  // it holds, all up together, for 1.5 s to the last frame
  assert.match(closeNote({ timeline: [{ end: 36 }], typeCells: [...close.slice(0, 2), row("contentfactory.example", [100, 1500, 700, 1560], 35, 36)] }).join(), /the close lands at 35\.0 s, 1\.0 s before the last frame: it holds, all up together, for at least 1\.5 s/);
  // a lockup is two to four elements
  const many = Array.from({ length: 6 }, (_, i) => row(`line ${i}`, [100, 100 + i * 200, 900, 180 + i * 200], 30, 36));
  assert.match(closeNote({ timeline: [{ end: 36 }], typeCells: many }).join(), /the close holds 6 lines of type: a lockup holds two to four elements/);
  assert.deepEqual(closeNote({}), [], "no type table, nothing to read");
});

test("loop: measured on a real film, frame 0 against the last frame", { skip: !media(), timeout: 60000 }, () => {
  const { loopNote } = require("../lib/filmCheck");
  const dir = tmp("film-loop");
  const same = makeVideo(path.join(dir, "same.mp4"), { size: "108x192", seconds: 2, color: "gray" });
  assert.deepEqual(loopNote(same), []);
  // black for a second, then white: the end is nothing like the start
  const away = makeVideo(path.join(dir, "away.mp4"), { size: "108x192", src: "color=c=black:s=108x192:d=2,geq=lum='if(gt(T,1),255,0)':cb=128:cr=128" });
  assert.equal(loopNote(away).length, 1);
});

// ---------------------------------------------------------------- the renderer's reports

test("legibility: the renderer's reports in the film go with a pass, relabelled, every one (no capped prefix)", () => {
  const { legibilityNotes } = require("../lib/filmMeasure");
  const reports = Array.from({ length: 8 }, (_, i) => `legibility: "label ${i}" in [s${i + 2}] at ${i + 3}.00 s (box 1,2,3,4) has 2.1:1 contrast with what is behind it`);
  const notes = legibilityNotes(reports);
  assert.equal(notes.length, 8);
  assert.equal(notes[0], 'legibility (in the film): "label 0" in [s2] at 3.00 s (box 1,2,3,4) has 2.1:1 contrast with what is behind it');
  assert.deepEqual(legibilityNotes(undefined), []);
});

test("measured film: the renderer's reports and the voice's hook timing reach the pass without forcing one; a moving hook forces nothing", { skip: !media(), timeout: 60000 }, () => {
  const { measureFilm } = require("../lib/filmMeasure");
  const ws = tmp("film-reports");
  const film = path.join(ws, "out", "hero.muted.mp4");
  fs.mkdirSync(path.dirname(film), { recursive: true });
  makeVideo(film, { size: "108x192", seconds: 2, src: "testsrc2=s=108x192:d=2" });
  // (four type beats whose tallest row is barely over their next: the type notes reach the pass)
  const typeCells = ["s1", "s2", "s3", "s4"].flatMap((scene) => [100, 80].map((h) => ({ text: "w", scene, from: 1, to: 2, box: [90, 400, 900, 400 + h] })));
  fs.writeFileSync(`${film}.json`, JSON.stringify({ draft: false, legibility: 1, legibilityNotes: ['legibility: "x" and "y" overlap at 1.20 s: type over type'], typeCells }));
  fs.mkdirSync(path.join(ws, "public/data"), { recursive: true });
  fs.writeFileSync(path.join(ws, "public/data/lyrics.json"), JSON.stringify({ lines: [{ scene: 1, words: [{ w: "Your", start: 0.8, end: 1 }, { w: "phone", start: 1, end: 1.4 }] }, { scene: 2, words: [{ w: "Then", start: 2, end: 2.2 }] }] }));
  const m = measureFilm(film, { treatment: { script: [{ keyWords: "Your phone" }] } });
  assert.ok(!m.notes.some((n) => /in the film|first word/.test(n)), m.notes.join(" | "));
  assert.deepEqual(m.cueNotes.filter((n) => /^legibility \(in the film\)/.test(n)), ['legibility (in the film): "x" and "y" overlap at 1.20 s: type over type']);
  assert.ok(m.cueNotes.some((n) => /^0 s: the voice's first word starts at 0\.80 s/.test(n)), m.cueNotes.join(" | "));
  assert.ok(!m.cueNotes.some((n) => /claim's last word/.test(n)), "line 1's claim lands at 1.4 s");
  assert.ok([...m.notes, ...m.cueNotes].some((n) => /^the film's type: 4 of its 4 type beats set their words at about one size/.test(n)), m.cueNotes.join(" | "));
  // what the sidecar says lands just before a cut is a warning too; the type's crowding is the send judge's hint only
  fs.writeFileSync(`${film}.json`, JSON.stringify(SETTLE_SIDECAR));
  const side = measureFilm(film);
  assert.ok(side.cueNotes.some((n) => n.startsWith('2 s: "46%" in [a] lands at 2.85 s')), side.cueNotes.join(" | "));
  assert.ok(![...side.notes, ...side.cueNotes].some((n) => /key words are up/.test(n)), "crowding never reaches the agent");
  assert.ok(!side.notes.some((n) => /lands at/.test(n)), "it forces no pass");
});

// ---------------------------------------------------------------- from the renderer's sidecar: lands, then cut; type crowding

// A render's sidecar as the engine writes it: a hard cut at 3 s, a whip seam over b's cut (5.6-6 s), a carried cut at 9 s.
const SETTLE_SIDECAR = {
  draft: false,
  timeline: [{ id: "a", start: 0, end: 3 }, { id: "b", start: 3, end: 6 }, { id: "c", start: 5.6, end: 9 }, { id: "d", start: 9, end: 12 }],
  motionEvents: [
    { k: "enter", what: "ring", how: "draw", t0: 1.5, t1: 2, t: 2, scene: "a" },
    { k: "cam", t0: 2.5, t1: 2.9, t: 2.9, scene: "a" },
    { k: "enter", what: "word", how: "scale", t0: 2.7, t1: 2.85, t: 2.85, text: "46%", scene: "a" },
    { k: "enter", what: "bar", how: "scale", t0: 5.5, t1: 5.9, t: 5.9, scene: "b" },
    { k: "seam", kind: "whip", t: 5.72, t0: 5.6, t1: 6, via: "travelCut", scene: "c" },
    { k: "enter", what: "chip", how: "pop", t0: 8.7, t1: 8.95, t: 8.95, scene: "c" },
    { k: "enter", what: "mark", how: "pop", t0: 9.4, t1: 9.5, t: 9.5, scene: "gone" },
  ],
  handoffs: [{ id: "chip", t: 9, out: null, in: null, ok: true, misses: [] }],
  typeCells: [
    { text: "THE RULEBOOK OPENS", scene: "a", from: 1, to: 4, box: [90, 300, 900, 420] },
    { text: "46%", scene: "a", from: 2, to: 5, box: [300, 560, 500, 700] },
    { text: "2AM", scene: "a", from: 2.5, to: 3.5, box: [600, 560, 800, 700] },
    { text: "every country", scene: "a", from: 2.5, to: 3.2, box: [100, 900, 500, 960] },
    ...["one", "two", "three", "four", "five", "six", "seven"].map((text, i) => ({ text, scene: "d", from: 10, to: 12, box: [100, 300 + i * 100, 300, 360 + i * 100] })),
  ],
};

test("lands, then cut: an entrance that lands under 0.3 s before its entry's cut is told; one a seam or a hand-off carries across, or of no entry, is not", () => {
  const { settleNotes } = require("../lib/filmCheck");
  assert.deepEqual(settleNotes(SETTLE_SIDECAR), ['2 s: "46%" in [a] lands at 2.85 s, 0.15 s before its cut: gone before it reads (land it 0.3-0.8 s before the cut, or carry it across)']);
  // with the seam and the hand-off gone, their cuts are hard cuts too
  const bare = { ...SETTLE_SIDECAR, motionEvents: SETTLE_SIDECAR.motionEvents.filter((e) => e.k !== "seam"), handoffs: [] };
  assert.deepEqual(settleNotes(bare).map((n) => n.split(":")[0]), ["2 s", "5 s", "8 s"]);
  assert.match(settleNotes(bare)[2], /^8 s: chip in \[c\] lands at 8\.95 s, 0\.05 s before its cut/);
  assert.deepEqual([settleNotes({}), settleNotes(null), settleNotes({ timeline: SETTLE_SIDECAR.timeline })], [[], [], []]);
});

test("tilt on a product: a tag, lift or mark turned on a capture/page/UI beat is told; upright ones, and a turn on a paper beat, are not", () => {
  const { tiltNotes } = require("../lib/filmCheck");
  const sidecar = { motionEvents: [
    { k: "real", what: "media/fees.png", via: "lift", t0: 1, t1: 2, t: 1, scene: "ui" },
    { k: "enter", what: "part", how: "move", via: "lift", rot: -3.4, t0: 1, t1: 1.5, t: 1.5, scene: "ui" },
    { k: "enter", what: "mark", how: "draw", via: "uiMark", kind: "fill", rot: 0, t0: 2, t1: 2.3, t: 2.3, scene: "ui" },
    { k: "enter", what: "page", how: "move", via: "typeInto", t0: 4, t1: 5, t: 5, scene: "web" },
    { k: "enter", what: "tag", how: "pop", text: "NEW", style: "sticker", rot: 4.58, t0: 6, t1: 6.15, t: 6.15, scene: "web" },
    // (a sticker turned on a hand-made collage is the paper's, not a product's)
    { k: "enter", what: "tag", how: "pop", text: "cut out", style: "sticker", rot: -4.6, t0: 8, t1: 8.15, t: 8.15, scene: "paper" },
  ] };
  const notes = tiltNotes(sidecar);
  assert.deepEqual(notes.map((n) => n.split(":")[0]), ["1 s", "6 s"]);
  assert.match(notes[0], /^1 s: lift in \[ui\] is turned 3\.4 degrees on a product\/UI beat/);
  assert.match(notes[1], /^6 s: "NEW" in \[web\] is turned 4\.6 degrees/);
  assert.deepEqual([tiltNotes({}), tiltNotes(null)], [[], []]);
});

test("the hook's measurements, on the subject's layers only: a black frame 0 that rises, a subject at rest over frames 0-3, a 3 s frame like the 0.5 s one, the first change late beside the target's, the voice's first word and claim off their times", () => {
  const { hookNotes } = require("../lib/filmCheck");
  const frame = (v) => new Uint8Array(108 * 192).fill(v);
  const at = (values) => (film, t) => (t in values ? frame(values[t]) : null);
  const moving = at({ 0: 100, 0.1: 160, 0.25: 160, 0.5: 160, 3: 250 });
  assert.deepEqual(hookNotes("f", { frameAt: moving }), []);
  const still = hookNotes("f", { frameAt: at({ 0: 100, 0.1: 101, 0.5: 160, 3: 161 }) });
  assert.deepEqual(still.map((n) => n.split(":")[0]), ["0 s", "0-3 s"]);
  assert.match(still[0], /the subject's speed over frames 0-3 is 0/);
  assert.match(still[1], /nothing happens to it by 3 s/);
  // (a target that opens as a still makes a still frame 0 no finding)
  assert.deepEqual(hookNotes("f", { frameAt: at({ 0: 100, 0.1: 101, 0.5: 160, 3: 250 }), opening: { firstChange: 0.5, moves: false } }), []);
  assert.deepEqual(hookNotes("f", { frameAt: at({ 0: 3, 0.1: 3, 0.5: 80, 3: 250 }) }).map((n) => n.split(":")[0]), ["0 s"], "black, then lit");
  // the type up between two seconds is no picture: what changes under it is no hook
  const topOnly = (f, t) => Uint8Array.from({ length: 108 * 192 }, (_, i) => (i < 108 * 96 ? (t === 0 ? 100 : t < 1 ? 160 : 250) : 100));
  const topType = { typeCells: [{ from: 0, to: 4, box: [0, 0, 1080, 960], text: "x" }] };
  assert.deepEqual(hookNotes("f", { frameAt: topOnly }), []);
  assert.deepEqual(hookNotes("f", { frameAt: topOnly, sidecar: topType }).map((n) => n.split(":")[0]), ["0 s", "0-3 s", "0 s"], "only the type moved: the subject did not (and the type, from y 0, is outside the grid's crop)");
  // the first change against THE TARGET's: told when it comes over a second later
  const slow = at({ 0: 100, 0.1: 100, 0.25: 100, 0.5: 100, 0.75: 100, 1: 100, 1.25: 100, 1.5: 100, 1.75: 100, 2: 100, 2.25: 100, 2.5: 100, 2.75: 100, 3: 250 });
  assert.match(hookNotes("f", { frameAt: slow, opening: { firstChange: 0.4, moves: true } }).join(" | "), /the subject's first change comes at 3 s, where THE TARGET's opening changes by 0\.4 s/);
  assert.deepEqual(hookNotes("f", { frameAt: slow, opening: { firstChange: 2.5, moves: true } }).filter((n) => /first change/.test(n)), []);
  // line 1's words as lyrics.json times them; the claim's words found in order among them
  const late = [{ w: "Your", start: 0.7, end: 0.9 }, { w: "phone", start: 0.9, end: 1.2 }, { w: "lies.", start: 1.3, end: 2.4 }];
  const w = hookNotes("f", { frameAt: moving, words: late, claim: "Phone LIES" });
  assert.deepEqual(w.map((n) => n.split(":")[0]), ["0 s", "2 s"]);
  assert.match(w[0], /first word starts at 0\.70 s, after 0\.5 s/);
  assert.match(w[1], /claim's last word is said at 2\.40 s, after 2\.2 s/);
  assert.deepEqual(hookNotes("f", { frameAt: moving, words: late, claim: "Phone lies 46%" }).map((n) => n.split(":")[0]), ["0 s"], "a last word the voice says otherwise (46% as forty-six percent) is not timed by the word before it");
  const onTime = [{ w: "Your", start: 0.2, end: 0.5 }, { w: "phone", start: 0.5, end: 0.9 }, { w: "lies.", start: 1, end: 1.4 }];
  assert.deepEqual(hookNotes("f", { frameAt: moving, words: onTime, claim: "phone lies" }), []);
  assert.deepEqual(hookNotes("f", { frameAt: () => null, claim: "phone" }), [], "an unreadable film with no voice says nothing");
});

test("a beat's page read: clipped, small, thin and unreadable text, a capture shown too small, a failed or missing face, text over text, a word too brief, a refused request and the page's errors, each with its span, element, measure and limit", { timeout: 180000 }, (t) => {
  const { readPage } = require("../lib/util/hfguard");
  const dir = tmp("hf-page-read");
  fs.mkdirSync(path.join(dir, "vendor"));
  fs.copyFileSync(require.resolve("gsap/dist/gsap.min.js"), path.join(dir, "vendor/gsap.min.js"));
  fs.mkdirSync(path.join(dir, "fonts"));
  fs.copyFileSync(path.join(__dirname, "../engine/fonts/HankenGrotesk-VF.ttf"), path.join(dir, "fonts/house.ttf"));
  fs.writeFileSync(path.join(dir, "big.svg"), '<svg xmlns="http://www.w3.org/2000/svg" width="2000" height="1250"><rect width="2000" height="1250" fill="#888"/></svg>');
  fs.writeFileSync(path.join(dir, "index.html"), `<!doctype html><html><head><meta charset="utf-8"><script src="vendor/gsap.min.js"></script>
<style>@font-face { font-family: Gone; src: url(fonts/gone.woff2); } @font-face { font-family: House; src: url(fonts/house.ttf); font-weight: 100 900; } body { margin: 0 } #root { position: relative; width: 1080px; height: 1920px; overflow: hidden; background: #222; color: #fff; font-family: House }
#root div, #shot { position: absolute; left: 300px } #edge { left: 10px !important; top: 900px; font-size: 80px } #tiny { top: 600px; font-size: 14px; font-family: Gone } #ok { top: 1200px; font-size: 60px } #shot { top: 300px; width: 400px } #tex { top: 1500px; font-size: 10px } #thin { top: 1000px; font: 200 40px House } #a, #b { top: 1350px; font-size: 60px } #b { opacity: 0 } #brief, #tick { top: 1650px; font-size: 60px; opacity: 0 } #tick { left: 800px !important } #axis { top: 1100px; font: 700 40px House; font-variation-settings: "wght" 200 } #split { top: 1760px; font-size: 120px } .hf-g { display: inline-block } #odo { top: 790px; font-size: 90px } #bits { top: 450px; font-size: 60px } #card { top: 1480px; left: 700px !important; font-size: 14px }</style></head>
<body><div id="root" data-composition-id="main" data-duration="1" data-width="1080" data-height="1920"><div id="edge">clipped</div><div id="tiny">small words</div><div id="ok">fine words</div><img id="shot" src="big.svg"><div id="tex" data-small-ok>texture words</div><div id="thin">thin words</div><div id="a">cut.</div><div id="b">move</div><div id="brief">gone too soon</div><div id="tick" data-dwell-ok>tick</div><div id="axis">axis words</div><div id="split" data-hf-split><span class="hf-g">B</span><span class="hf-g">I</span><span class="hf-g">G</span></div><div id="odo" aria-label="$13.95"><span>$</span><span>1</span><span>3</span><span>.</span><span>9</span><span>5</span></div><div id="bits"><span>4</span><span>6</span><span>5</span><span>0</span></div><div id="card" aria-label="a card"><span>fine print</span></div></div>
<script>const tl = gsap.timeline({ paused: true }); tl.from("#tiny, #card", { opacity: 0, duration: 0.01 }, 0.4); tl.to("#ok", { x: 10, duration: 1 }, 0); tl.to("#b", { opacity: 1, duration: 0.4 }, 0.3); tl.to("#a", { opacity: 0, duration: 0.4 }, 0.5); tl.set("#brief, #tick", { opacity: 1 }, 0.3).set("#brief, #tick", { opacity: 0 }, 0.5); window.__timelines = { main: tl }; notDefined();</script></body></html>`);
  // (a box 65 px in from every edge: the safe area hfguard reads from the film's src/format.ts)
  const safe = { x0: 65, y0: 65, x1: 1015, y1: 1855 }, page = readPage(dir, [1080, 1920], { safe });
  if (page.warnings.some((w) => /HyperFrames' Chrome was not found/.test(w))) return t.skip("needs HyperFrames' Chrome");
  const w = page.warnings.join("\n");
  assert.ok(page.tweens.some((x) => x.what === "#ok" && x.how === "move"), "the tweens are read as before");
  assert.match(w, /^TEXT-CLIP 0\.00-1\.00 s: #edge "clipped" reaches 55 px outside the safe area \(x 65\.\.1015, y 65\.\.1855\): [^\n]*; move it inside, or data-clip-ok where it bleeds off the frame on purpose$/m, "what it means, its fix and its opt-out, in the line");
  assert.match(w, /^TEXT-SMALL 0\.50-1\.00 s: #tiny "small words" is at most 14px on screen \(min 39px, 14 phone points\)/m, "from when it shows, not before");
  assert.match(w, /^UI-SMALL 0\.00-1\.00 s: the capture #shot big\.svg is shown at most 0\.2x its own pixels, filling \d+% of the frame, so its ~15-px UI text lands at 3px \(min 39px\), unreadable on a phone: crop to the part the beat is about and show it at 2\.6x or more \(data-small-ok on a capture that is texture no one reads\)$/m);
  assert.match(w, /^FONT-FAILED at load: Gone: an @font-face whose file did not load, [^\n]*fonts\//m);
  assert.match(w, /^FONT-FALLBACK 0\.50 s: #tiny "small words" asks first for gone, which no @font-face of the page loaded/m, "a face that never loaded leaves its text in a system face");
  assert.match(w, /^HAIRLINE 0\.00-1\.00 s: #thin "thin words" is weight 200 at 40px \(a weight of 300 or less needs 78px\)/m);
  assert.match(w, /^HAIRLINE 0\.00-1\.00 s: #axis "axis words" is weight 200 at 40px/m, "a thin weight set on the variable axis");
  assert.match(w, /^TEXT-CLIP 0\.00-1\.00 s: #split "BIG" reaches \d+ px outside the safe area \(x 65\.\.1015, y 65\.\.1855\): /m, "a line HF.split took apart is read as the line its glyphs make");
  assert.ok(!/DWELL[^\n]*"tick"/.test(w), "a text marked data-dwell-ok ticks by on purpose");
  assert.match(w, /^TEXT-OVER 0\.40-0\.60 s: #a "cut\." and #b "move" overlap \d+% of the smaller's box \(limit 25%\)/m, "a crossfade of two words in one place (the 'cutmove' glitch)");
  assert.match(w, /^DWELL 0\.30-0\.50 s: #brief "gone too soon" is readable 0\.2 s, under the 0\.7 s its 13 characters need \(1 s per 20 characters, at least 0\.4 s; data-dwell-ok where a word ticks by on purpose\)$/m);
  assert.ok(!/GLYPH-SIZE/.test(w), "an 80 px line is a statement's size on a 1080 frame");
  assert.match(w, /^REFUSED at load \(outside the beat's copy\): fonts\/gone\.woff2$/m);
  assert.match(w, /^ERRORS at load: notDefined is not defined$/m);
  assert.ok(!/fine words/.test(w), `readable text says nothing:\n${w}`);
  // (an odometer's digit columns name their whole in aria-label and are read as it; digits set one an element and not named are no text)
  assert.ok(page.texts.some((x) => x.text === "$13.95"), JSON.stringify(page.texts));
  assert.match(w, /^TEXT-PIECES 0\.00 s: #bits "4650" is set a character an element \(4 or more readable ones/m);
  assert.match(w, /^TEXT-SMALL [^\n]*"fine print"/m, "an aria-label over whole words never hides them");
  assert.match(w, /^SMALL-OK: 1 text marked data-small-ok under 39px, [^\n]*: #tex "texture words" 10px 0\.00-1\.00 s$/m, "marked texture is still listed");
  assert.ok(!/TEXT-SMALL[^\n]*texture words/.test(w), "unvoiced texture stays texture");
  // (the film's box is the one read: its foot raised to the captions band's top leaves the words at y 1200 outside)
  const raised = readPage(dir, [1080, 1920], { safe: { ...safe, y1: 1180 } }).warnings.join("\n");
  assert.match(raised, /^TEXT-CLIP 0\.00-1\.00 s: #ok "fine words" reaches \d+ px outside the safe area \(x 65\.\.1015, y 65\.\.1180\): /m);
  const { warningsOf } = require("../lib/util/hf-tweens");
  assert.match(warningsOf([[0, { clip: [], small: [], ui: [] }], [0.3, { clip: [], small: [], ui: [], top: { k: 40, s: "tiny statement", e: "#claim" } }]], { W: 1080, H: 1920 }).join("\n"), /^GLYPH-SIZE 0\.30 s: the largest words on the page, #claim "tiny statement", are at most 40px, 3\.7% of the frame's short side \(floor 7%, 76px\)/);
});

test("TEXT-CUT: words cut short by a box that clips them, an ellipsis or a line clamp, at rest; whole words in a clipping box, a mask reveal and the frame's own edge are not", { timeout: 180000 }, (t) => {
  const { readPage } = require("../lib/util/hfguard");
  const dir = tmp("hf-text-cut");
  fs.mkdirSync(path.join(dir, "vendor"));
  fs.copyFileSync(require.resolve("gsap/dist/gsap.min.js"), path.join(dir, "vendor/gsap.min.js"));
  fs.mkdirSync(path.join(dir, "fonts"));
  fs.copyFileSync(path.join(__dirname, "../engine/fonts/HankenGrotesk-VF.ttf"), path.join(dir, "fonts/house.ttf"));
  const LONG = "Nearly 45% of recommended Instagram Reels are under a day old";
  fs.writeFileSync(path.join(dir, "index.html"), `<!doctype html><html><head><meta charset="utf-8"><script src="vendor/gsap.min.js"></script>
<style>@font-face { font-family: House; src: url(fonts/house.ttf); font-weight: 100 900; } body { margin: 0 } #root { position: relative; width: 1080px; height: 1920px; overflow: hidden; background: #222; color: #fff; font: 600 56px/1.2 House }
#root > div { position: absolute; left: 100px; width: 700px; overflow: hidden } #box { top: 300px; height: 100px } #ell { top: 500px; white-space: nowrap; text-overflow: ellipsis } #clamp { top: 700px; display: -webkit-box; -webkit-line-clamp: 2; -webkit-box-orient: vertical } #whole { top: 1000px; height: 300px } #mask { top: 1400px; height: 80px } #edge { top: 1600px; left: 800px !important; overflow: visible !important; white-space: nowrap }</style></head>
<body><div id="root" data-composition-id="main" data-duration="1" data-width="1080" data-height="1920"><div id="box">${LONG}</div><div id="ell">${LONG}</div><div id="clamp">${LONG}, up 11 points from Q2 and climbing</div><div id="whole">Whole words</div><div id="mask"><span id="rise" style="display:inline-block">Rising line</span></div><div id="edge">Off the edge words</div></div>
<script>const tl = gsap.timeline({ paused: true }); tl.from("#rise", { y: 80, duration: 0.4 }, 0); tl.set({}, {}, 1); window.__timelines = { main: tl };</script></body></html>`);
  const page = readPage(dir, [1080, 1920], { safe: { x0: 65, y0: 65, x1: 1015, y1: 1855 } });
  if (page.warnings.some((w) => /HyperFrames' Chrome was not found/.test(w))) return t.skip("needs HyperFrames' Chrome");
  const cut = page.warnings.filter((w) => w.startsWith("TEXT-CUT"));
  assert.ok(cut.some((w) => /^TEXT-CUT 0\.50-1\.00 s: #box "Nearly 45%[^"]*" is cut short by a box that clips it, \d+ px of it hidden \(limit 4 px\)/.test(w)), cut.join("\n"));
  assert.ok(cut.some((w) => /^TEXT-CUT [^\n]*#ell "[^"]*" is cut short by an ellipsis/.test(w)), cut.join("\n"));
  assert.ok(cut.some((w) => /^TEXT-CUT [^\n]*#clamp "[^"]*" is cut short by a line clamp/.test(w)), cut.join("\n"));
  assert.ok(!cut.some((w) => /#whole|#rise|#mask|#edge/.test(w)), `whole words, a reveal under 0.5 s and the frame's edge (TEXT-CLIP's) are not cut:\n${cut.join("\n")}`);
  assert.ok(page.warnings.some((w) => /^TEXT-CLIP [^\n]*#edge/.test(w)), "the frame's edge stays TEXT-CLIP's");
});

test("a gate warning says what it means, its fix and its opt-out in its own line: a builder never greps the gate's code", () => {
  const { warningsOf } = require("../lib/util/hf-tweens");
  const w = warningsOf([[0, { clip: [[1, { k: 40, s: "edge words", e: "#edge" }]], small: [], ui: [[2, { k: 0.2, s: "#shot app.png", share: 30, px: 3, need: 2.6 }]], top: { k: 40, s: "tiny", e: "#claim" } }]], { W: 1080, H: 1920, safe: [90, 250, 930, 1180], fonts: ["Gone"] }).join("\n");
  assert.match(w, /^TEXT-CLIP 0\.00 s: #edge "edge words" reaches 40 px outside the safe area \(x 90\.\.930, y 250\.\.1180\): [^\n]*; move it inside, or data-clip-ok where it bleeds off the frame on purpose$/m);
  assert.match(w, /^UI-SMALL 0\.00 s: the capture #shot app\.png is shown at most 0\.2x its own pixels, filling 30% of the frame, so its ~15-px UI text lands at 3px \(min 39px\), unreadable on a phone: crop to the part the beat is about and show it at 2\.6x or more \(data-small-ok on a capture that is texture no one reads\)$/m);
  assert.match(w, /^GLYPH-SIZE 0\.00 s: [^\n]*; set the words the beat turns on larger$/m);
  assert.match(w, /^FONT-FAILED at load: Gone: an @font-face whose file did not load, so its text shows in a system face; point it at a face in fonts\/ \(the film's cast\)$/m);
});

test("a beat's page read in words: small text is never offered the opt-out, marked texture is listed, a fast text ghosts; each line names its element, measure and limit", () => {
  const { warningsOf, voicedOf } = require("../lib/util/hf-tweens");
  const at = (t, more) => [t, { clip: [], small: [], quiet: [], ui: [], top: { k: 200, s: "big" }, ...more }];
  const small = warningsOf([at(0, { small: [[1, { k: 26, s: "Launch.tsx" }]], quiet: [[2, { k: 10, s: "grid ticks" }], [3, { k: 30, s: "row 2" }]] }), at(0.5, { quiet: [[2, { k: 12, s: "grid ticks" }]] })], { W: 1080, H: 1920 }).join("\n");
  assert.match(small, /^TEXT-SMALL 0\.00 s: "Launch\.tsx" is at most 26px on screen \(min 39px, 14 phone points\): crop and push in, or set it larger$/m);
  assert.match(small, /^SMALL-OK: 2 texts marked data-small-ok under 39px, [^\n]*: "grid ticks" 12px 0\.00-0\.50 s; "row 2" 30px 0\.00 s$/m, "every silenced text in one line, each at its largest");
  assert.deepEqual(voicedOf("It calls seek, then the screenshot of THIS frame."), ["calls", "seek", "screenshot", "frame"], "four letters or more, stop words out");
  // (10 Hz samples: 120 px in 0.1 s is 10 px a 1/120 s page frame: over half of 18 px type ghosts, not half of 60 px)
  const pos = (x, k) => ({ pos: [[7, x, 500, k, "frame_0212.png", "#reel img"]] });
  const fast = warningsOf([at(0, pos(100, 18)), at(0.1, pos(220, 18)), at(0.2, pos(340, 18)), at(0.3, pos(340, 18))], { W: 1080, H: 1920 }).join("\n");
  assert.match(fast, /^FAST-MOVE 0\.00-0\.20 s: #reel img "frame_0212\.png" travels at least 10 px a page frame \(1\/120 s\), over the 9 px limit \(50% of its 18px type\)/m, "two fast steps are one move");
  assert.equal(fast.match(/FAST-MOVE/g).length, 1);
  assert.ok(!/FAST-MOVE/.test(warningsOf([at(0, pos(100, 60)), at(0.1, pos(220, 60))], { W: 1080, H: 1920 }).join("\n")), "big type at the same speed");
  // (runs keyed by their element and place in it: one element split in two slow runs is no jump; a fast counter whose words change still ghosts)
  const two = (x) => ({ pos: [[9, x, 500, 40, "the page keeps", "#page"], [9, x + 300, 500, 40, "its own words", "#page"]] });
  assert.ok(!/FAST-MOVE/.test(warningsOf([at(0, two(100)), at(0.1, two(102))], { W: 1080, H: 1920 }).join("\n")), "two slow runs of one element");
  const count = (x, s) => ({ pos: [[5, x, 500, 18, s, "#count"]] });
  assert.match(warningsOf([at(0, count(100, "41")), at(0.1, count(220, "42"))], { W: 1080, H: 1920 }).join("\n"), /^FAST-MOVE 0\.00-0\.10 s: #count "42"/m, "a moving counter is one text");
  // (a slip that lands turned and stays so is a tilt at rest; one turning between half-second samples is moving)
  const slip = (d) => ({ tilt: [[4, { k: Math.abs(d), d, s: "Meta turned it back on", e: "#slip" }]] });
  const tilted = warningsOf([at(0, slip(-8)), at(0.5, slip(-3.5)), at(1, slip(-3.5)), at(1.5, slip(-3.5))], { W: 1080, H: 1920 }).join("\n");
  assert.match(tilted, /^TILT 1\.00-1\.50 s: #slip "Meta turned it back on" rests turned 3\.5 degrees \(over 0\.5\): a label, slip, stamp or badge rests straight once it lands, and may turn only while it moves; set its rest to 0, or data-tilt-ok where it sits on something tilted in the shot$/m);
  assert.ok(!/TILT/.test(warningsOf([at(0, slip(-8)), at(0.5, slip(-3)), at(1, slip(1))], { W: 1080, H: 1920 }).join("\n")), "a turn that never rests");
});

test("the picture tells: a picture centred alone in rounded corners, a coloured glow, a blurred copy of a shown picture and a blurred wall under words; a full-bleed picture, a speaker in the corner, a grey cast, a counter's second on a blurred frame and a cut-out's tinted cast shadow are not; a kept one says kept", { timeout: 180000 }, (t) => {
  const { readPage, pageNotes } = require("../lib/util/hfguard");
  const dir = tmp("hf-picture-tells");
  fs.mkdirSync(path.join(dir, "vendor"));
  fs.copyFileSync(require.resolve("gsap/dist/gsap.min.js"), path.join(dir, "vendor/gsap.min.js"));
  fs.mkdirSync(path.join(dir, "fonts"));
  fs.copyFileSync(path.join(__dirname, "../engine/fonts/HankenGrotesk-VF.ttf"), path.join(dir, "fonts/house.ttf"));
  fs.writeFileSync(path.join(dir, "pic.svg"), '<svg xmlns="http://www.w3.org/2000/svg" width="800" height="1040"><rect width="800" height="1040" fill="#3a6"/></svg>');
  fs.writeFileSync(path.join(dir, "page.svg"), '<svg xmlns="http://www.w3.org/2000/svg" width="1080" height="1300"><rect width="1080" height="1300" fill="#eee"/></svg>');
  // (a second each: the card, the same full width, Orion's speaker at lower right, a glow, a blurred copy behind its sharp self; then a blurred page under words for 3 s and under a counter for 1 s; a cut-out on its set casting a tinted shadow)
  const shows = [["#card", 0, 1], ["#full", 1, 2], ["#orion", 2, 3], ["#glow", 3, 4], ["#blurry, #sharp", 4, 5], ["#wall, #words", 5, 8], ["#wall2, #count", 8, 9], ["#cast", 9, 10]];
  fs.writeFileSync(path.join(dir, "index.html"), `<!doctype html><html><head><meta charset="utf-8"><script src="vendor/gsap.min.js"></script>
<style>@font-face { font-family: House; src: url(fonts/house.ttf); font-weight: 100 900; } body { margin: 0 } #root { position: relative; width: 1080px; height: 1920px; overflow: hidden; background: #222; color: #fff; font: 600 80px House }
#root > * { position: absolute; opacity: 0; margin: 0 } #card { left: 340px; top: 700px; width: 400px; height: 520px; border-radius: 22px; box-shadow: 0 30px 60px rgba(0,0,0,.5) } #full { left: 0; top: 258px; width: 1080px; height: 1404px; border-radius: 22px }
#orion { left: 640px; top: 1300px; width: 389px; height: 500px; border-radius: 40px } #glow { left: 100px; top: 600px; width: 300px; height: 390px; box-shadow: 0 0 46px #7c3aec }
#blurry { left: 0; top: 0; width: 1080px; height: 1920px; object-fit: cover; filter: blur(26px) } #sharp { left: 0; top: 600px; width: 1080px; height: 1404px } #wall, #wall2 { left: 0; top: 300px; width: 1080px; height: 1300px; filter: blur(9px) } #words { left: 100px; top: 800px } #count { left: 300px; top: 800px; font-size: 200px } #cast { left: 0; top: 900px; width: 500px; height: 650px; filter: drop-shadow(2px 3px 3px #3b1f7a) drop-shadow(14px 22px 22px #3b1f7a) }</style></head>
<body><div id="root" data-composition-id="main" data-duration="10" data-width="1080" data-height="1920"><img id="card" src="pic.svg"><img id="full" src="pic.svg"><img id="orion" src="pic.svg"><img id="glow" src="pic.svg"><img id="blurry" src="pic.svg"><img id="sharp" src="pic.svg"><img id="wall" src="page.svg"><img id="wall2" src="page.svg"><div id="words">the transcript</div><div id="count">45%</div><img id="cast" src="pic.svg"></div>
<script>const tl = gsap.timeline({ paused: true }); ${shows.map(([s, a, b]) => `tl.set("${s}", { opacity: 1 }, ${a}).set("${s}", { opacity: 0 }, ${b});`).join(" ")} window.__timelines = { main: tl };</script></body></html>`);
  const page = readPage(dir, [1080, 1920], { safe: { x0: 65, y0: 65, x1: 1015, y1: 1855 } });
  if (page.warnings.some((w) => /HyperFrames' Chrome was not found/.test(w))) return t.skip("needs HyperFrames' Chrome");
  const w = page.warnings.filter((l) => /^(PICTURE|BLUR-GROUND)/.test(l));
  assert.match(w.join("\n"), /^PICTURE-CARD 0\.00-0\.90 s: #card pic\.svg sits alone as a card: 37% of the width, centred \(0\.5\), clear of every edge, 22 px corners: a picture centred, alone, framed is the card tell; run it to an edge, cut it to its subject \(lift\), or put it in a relation \(a hand, a person, its place\)$/m);
  assert.match(w.join("\n"), /^PICTURE-GLOW 3\.00-3\.90 s: #glow pic\.svg wears a coloured glow \(46 px, #7c3aec\): a picture glows only when it is a light$/m);
  assert.match(w.join("\n"), /^BLUR-GROUND 4\.00-4\.90 s: #blurry pic\.svg blurred 26 px is a copy of a picture shown sharp beside it: /m);
  assert.match(w.join("\n"), /^BLUR-GROUND 5\.00-7\.90 s: #wall page\.svg blurred 9 px fills 68% of the frame under words for 2\.9 s: a blurred copy is no depth and a blurred wall is no picture; show the thing itself, or a designed ground$/m);
  assert.equal(w.length, 4, `the full-bleed picture, the corner speaker, the grey cast, the counter's second and the cut-out's cast shadow fire none:\n${w.join("\n")}`);
  // (report-only, kept as a refusing code is: a notes.md line quoting the ask)
  const ws = tmp("hf-picture-kept");
  fs.mkdirSync(path.join(ws, "out/beats/b1"), { recursive: true });
  fs.writeFileSync(path.join(ws, "ask.md"), "Open on the rack of her own earnings page, the page soft behind her words\n");
  fs.writeFileSync(path.join(ws, "out/beats/b1/notes.md"), '- kept BLUR-GROUND: "the page soft behind her words": the owner asked for it\n');
  const notes = pageNotes(ws, "b1", { warnings: w });
  assert.ok(notes.some((l) => /^kept BLUR-GROUND \(the judges see it/.test(l)) && notes.some((l) => /^PICTURE-CARD [^\n]*\(or keep it: in out\/beats\/b1\/notes\.md, kept PICTURE-CARD: /.test(l)), notes.join("\n"));
});

test("TYPE-ALONE: statement-size words on no picture past a turn's 2 s; on a picture, a 1.5 s turn, the caption, a racked page's words, words on a canvas scene and on a video not yet decoded are not", { timeout: 180000 }, (t) => {
  const { readPage } = require("../lib/util/hfguard");
  const dir = tmp("hf-type-alone");
  fs.mkdirSync(path.join(dir, "vendor"));
  fs.copyFileSync(require.resolve("gsap/dist/gsap.min.js"), path.join(dir, "vendor/gsap.min.js"));
  fs.mkdirSync(path.join(dir, "fonts"));
  fs.copyFileSync(path.join(__dirname, "../engine/fonts/HankenGrotesk-VF.ttf"), path.join(dir, "fonts/house.ttf"));
  fs.writeFileSync(path.join(dir, "pic.svg"), '<svg xmlns="http://www.w3.org/2000/svg" width="1080" height="1920"><rect width="1080" height="1920" fill="#3a6"/></svg>');
  const shows = [["#alone", 0, 3], ["#pic, #onpic", 3, 6], ["#turn", 6, 7.5], ["#hf-cap", 7.5, 10.5], ["#rack", 10.5, 13.5], ["#scene, #onscene", 13.5, 16.5], ["#clip, #onclip", 16.5, 19.5]];
  fs.writeFileSync(path.join(dir, "index.html"), `<!doctype html><html><head><meta charset="utf-8"><script src="vendor/gsap.min.js"></script>
<style>@font-face { font-family: House; src: url(fonts/house.ttf); font-weight: 100 900; } body { margin: 0 } #root { position: relative; width: 1080px; height: 1920px; overflow: hidden; background: #111; color: #fff; font: 700 120px House }
#root > * { position: absolute; opacity: 0; margin: 0; left: 100px; top: 800px } #pic, #scene, #clip { left: 0; top: 0; width: 1080px; height: 1920px }</style></head>
<body><div id="root" data-composition-id="main" data-duration="19.5" data-width="1080" data-height="1920"><div id="alone">whole run</div><img id="pic" src="pic.svg"><div id="onpic">whole run</div><div id="turn">the turn</div><div id="hf-cap">a whole run</div><div id="rack" class="hf-rk"><span>off line for now</span></div><canvas id="scene" width="1080" height="1920"></canvas><div id="onscene">the world</div><video id="clip" src="none.mp4" muted></video><div id="onclip">the world</div></div>
<script>const tl = gsap.timeline({ paused: true }); ${shows.map(([s, a, b]) => `tl.set("${s}", { opacity: 1 }, ${a}).set("${s}", { opacity: 0 }, ${b});`).join(" ")} window.__timelines = { main: tl };</script></body></html>`);
  const page = readPage(dir, [1080, 1920], { safe: { x0: 65, y0: 65, x1: 1015, y1: 1855 } });
  if (page.warnings.some((w) => /HyperFrames' Chrome was not found/.test(w))) return t.skip("needs HyperFrames' Chrome");
  const w = page.warnings.filter((l) => /^TYPE-ALONE/.test(l));
  assert.match(w.join("\n"), /^TYPE-ALONE 0\.00-2\.90 s: #alone "whole run" \(120px\) stands on no picture for 2\.9 s: type is the whole picture only on a turn, under 2 s; set it in the picture \(over the thing the line is about, on its surface, behind its subject\), or cut to the picture sooner$/m);
  assert.equal(w.length, 1, w.join("\n"));
  // (a still picture alone for 3 s is a one-element frame; the canvas scene and the footage are not)
  const solo = page.warnings.filter((l) => /^PICTURE-ALONE/.test(l));
  assert.match(solo.join("\n"), /^PICTURE-ALONE 3\.00-5\.90 s: #pic pic\.svg is the frame's one picture for 2\.9 s/m);
  assert.equal(solo.length, 1, solo.join("\n"));
});

test("a page's readable texts as the engine's type rows: a typed line whole, a swapped text its own run, a flash left out", () => {
  const { textsOf } = require("../lib/util/hf-tweens");
  const at = (t, texts) => [t, { texts }];
  const found = [at(0, [[1, "N"], [2, "blink"]]), at(0.1, [[1, "No video"]]), at(0.2, [[1, "No video model drew a single frame of this."]]), at(0.5, [[1, "No video model drew a single frame of this."], [3, "$270"]]), at(0.6, [[3, "$999"]]), at(1, [[3, "$999"]])];
  assert.deepEqual(textsOf(found), [{ text: "No video model drew a single frame of this.", from: 0, to: 0.6 }, { text: "$999", from: 0.6, to: 1 }]);
});

test("a near-empty still hold: low strong detail and no move for 0.8 s, and the reasons that may keep one", () => {
  const { emptyHolds, holdReason, HOLD } = require("../lib/filmCheck");
  const steps = (xs) => xs.map(([ink, change], i) => ({ t: i / HOLD.fps, ink, change: i ? change : Infinity }));
  // (a held reel's turn: ink 2-7%, change under 1.5, for 1.2 s and more; then a move)
  const turn = steps([[0.4, 30], ...Array(13).fill([0.03, 0.5]), [0.03, 20], [0.4, 1]]);
  assert.deepEqual(emptyHolds(turn), [{ from: 0, to: 1.3, ink: 0.03 }]);
  assert.deepEqual(emptyHolds(steps([[0.4, 30], ...Array(13).fill([0.12, 0.5])])), [], "a headline on a flat field is no empty frame");
  assert.deepEqual(emptyHolds(steps([[0.4, 30], ...Array(13).fill([0.03, 4])])), [], "a sparse frame that moves");
  assert.deepEqual(emptyHolds(steps([[0.4, 30], ...Array(6).fill([0.03, 0.5])])), [], "0.6 s is under the hold");
  // (a close a form that ends holds still, and a freeze the engine logged, are deliberate stills)
  const { unspared } = require("../lib/filmCheck");
  const holds = [{ from: 2, to: 3.2 }, { from: 10, to: 11 }, { from: 40.5, to: 43 }];
  assert.deepEqual(unspared(holds, { closeFrom: 40.5, sidecar: { motionEvents: [{ k: "freeze", t0: 9.8, hold: 1 }] } }), [holds[0]]);
  assert.deepEqual(unspared([{ from: 4.8, to: 6 }], { at: 24.7, closeFrom: 29 }), [], "a beat's seconds on the film's");
  assert.deepEqual(unspared(holds), holds);
  // (the close's start, one reading for render film and the gate's render: a form that ends, never one that loops)
  const { closeFrom } = require("../lib/filmCheck"), job = fx.tmp("close-from");
  fs.writeFileSync(path.join(job, "brief.json"), JSON.stringify({ form: "product" }));
  assert.equal(closeFrom(job, 30), 27.5);
  fs.writeFileSync(path.join(job, "brief.json"), JSON.stringify({ form: "explainer" }));
  assert.equal(closeFrom(job, 30), Infinity);
  const clauses = ["Hold the blank sheet still for a breath before the develop", "Keep it short"];
  const chosen = "- the device: a light table\n- the turn holds the unexposed sheet bare, a breath of nothing\n";
  assert.deepEqual(holdReason('held on purpose: "the unexposed sheet bare, a breath": the turn', { clauses, chosen }), { reason: '"the unexposed sheet bare, a breath": the turn', cites: "out/chosen.md as it stood before the build" });
  assert.equal(holdReason('- held on purpose: "blank sheet still for a breath": asked', { clauses }).cites, "the owner's ask, clause 1");
  assert.equal(holdReason('held on purpose: "a breath": short quote', { clauses, chosen }), null, "a few words excuse nothing");
  assert.equal(holdReason('held on purpose: "the camera sits lower to clear the band": written after', { clauses, chosen }), null, "a reason citing nothing that was there");
  assert.equal(holdReason("the turn holds the unexposed sheet bare, a breath", { clauses, chosen }), null, "no held-on-purpose line");
});

// ---------------------------------------------------------------- the look

test("measured look: an example played with the story's params is the build, one played with its own sample content is the copy", () => {
  const { lookPrint } = require("../lib/lookprint");
  const scenes = path.join(__dirname, "..", "engine", "src", "scenes");
  const ws = tmp("film-lookprint");
  fs.mkdirSync(path.join(ws, "src/scenes"), { recursive: true });
  for (const f of ["example-footage.ts", "example-charts.ts"]) fs.copyFileSync(path.join(scenes, f), path.join(ws, "src/scenes", f));
  fs.writeFileSync(path.join(ws, "src/timeline.ts"), "export const t = [E('open', 'example-footage', 0, 4, { params: { clip: 'media/open' } }), E('ledger', 'ledger', 4, 9)];");
  assert.deepEqual(lookPrint(ws).copied, []);
  // a header that names no content keys (example-charts's is prose): only no params at all is the sample
  fs.writeFileSync(path.join(ws, "src/timeline.ts"), "export const t = [E('open', 'example-footage', 0, 4, { params: { clip: 'media/open' } }), E('c', 'example-charts', 4, 9, { medium: 'chart' })];");
  assert.deepEqual(lookPrint(ws).copied.map((c) => c.scene), ["example-charts.ts"]);
  fs.writeFileSync(path.join(ws, "src/timeline.ts"), "export const t = [E('open', 'example-footage', 0, 4, { medium: 'footage', params: { fit: 'band' } })];");
  assert.deepEqual(lookPrint(ws).copied.map((c) => c.scene), ["example-footage.ts"], "params of style alone leave the sample content on screen");
});

test("measured look: only the scenes the timeline plays, with the local modules they import; a scene left behind is not the film; each entry's scene is the file its render recorded, with its kit", () => {
  const { lookPrint, entryScenes } = require("../lib/lookprint");
  const scenes = path.join(__dirname, "..", "engine", "src", "scenes");
  const ws = tmp("film-played");
  fs.mkdirSync(path.join(ws, "src/scenes"), { recursive: true });
  const put = (f, code) => fs.writeFileSync(path.join(ws, "src/scenes", f), code);
  for (const f of ["example-footage.ts", "example-charts.ts"]) fs.copyFileSync(path.join(scenes, f), path.join(ws, "src/scenes", f));
  put("swipe.ts", fs.readFileSync(path.join(scenes, "example-charts.ts"), "utf8").replace(/0\.5/g, "0.6"));
  put("shelf.ts", "import { wire } from './parts';\nexport default class Shelf { render() { wire(); } }\n");
  put("parts.ts", "export const wire = () => new THREE.Mesh(geo, mat);\n");
  put("beat.ts", "export default class Beat { load() { return loadFrames('media/hf-swipe/'); } }\n");
  fs.writeFileSync(path.join(ws, "src/timeline.ts"), "export const t = [E('s1', 'shelf', 0, 5, { medium: '3d' }), E('s2', 'beat', 5, 9, { medium: 'chart' })];\n");
  assert.deepEqual(lookPrint(ws).copied, [], "the copy nothing plays is not the film");
  // (the sidecar's timeline: the file whose class each entry played, whatever src/timeline.ts names; s2 plays the
  // copy, which its literals never name)
  const of = entryScenes(ws, { timeline: [{ id: "s1", start: 0, end: 5, scene: "shelf.ts" }, { id: "s2", start: 5, end: 9, scene: "swipe.ts" }, { id: "s3", start: 9, end: 10, scene: "gone.ts" }, { id: "s4", start: 10, end: 11 }] });
  assert.deepEqual([of("s1").file, of("s1").three, of("s1").hf], ["shelf.ts", true, false], "its imports are what it draws");
  assert.deepEqual([of("s2").file, of("s2").kit.includes("chart")], ["swipe.ts", true]);
  assert.deepEqual([of("s3"), of("s4"), of("s9")], [null, null, null], "a file not in the workspace, an entry with no file recorded, an entry the render never had");
  assert.equal(entryScenes(ws, {})("s1"), null, "a sidecar with no timeline names none");
  fs.writeFileSync(path.join(ws, "src/timeline.ts"), "export const t = [E('s1', 'swipe', 0, 5)];\n");
  assert.deepEqual(lookPrint(ws).copied, [], "a scene of the piece's own is never a copy by its lines: only an example played with its sample content is");
});

test("measured look: a kit's names count only where the file imports them from the engine, never a scene's own helper or method of that name", () => {
  const { entryScenes } = require("../lib/lookprint");
  const ws = tmp("film-kit-imports");
  fs.mkdirSync(path.join(ws, "src/scenes"), { recursive: true });
  const put = (f, code) => fs.writeFileSync(path.join(ws, "src/scenes", f), code);
  put("own.ts", "import { Chart, INK } from '../engine/graphics';\nconst phone = (c) => c.fillRect(0, 0, 9, 9);\nfunction hand(c) { phone(c); }\nexport default class Own { render(c) { hand(c); this.net.travel(c); INK.print(0.5); } }\n");
  put("kit.ts", "import { phone, type ObjectOpts } from '../engine/graphics';\nimport * as G from '../engine/graphics';\nexport default class Kit { render(c) { phone(c, {}); G.travel(c); } }\n");
  put("parts.ts", "import { iso as k } from '../engine/graphics';\nexport const lift = (t) => k.apart(t, 0, 1);\n");
  put("lift.ts", "import { lift } from './parts';\nexport default class Lift { render() { lift(0); } }\n");
  const of = entryScenes(ws, { timeline: [{ id: "a", scene: "own.ts" }, { id: "b", scene: "kit.ts" }, { id: "c", scene: "lift.ts" }] });
  assert.deepEqual(of("a").kit, [], "its own phone() and hand(), a method named travel and INK.print are not the kit");
  assert.deepEqual(of("b").kit, ["everyday objects", "lit list"], "imported, or called on an engine namespace");
  assert.deepEqual(of("c").kit, ["coming apart"], "in a local module it imports, on the iso namespace");
  // a scene nested in another by name draws its kit there too, and the host's render of it as media is a kit of its own
  put("host.ts", "import { Inner } from '../engine/inner';\nimport { targetMedia } from '../engine/media';\nexport default class Host { async init() { this.m = await Inner.load(this.ctx, 'kit', {}); } render(f) { targetMedia(r, this.m.render(f)); } }\n");
  assert.deepEqual(entryScenes(ws, { timeline: [{ id: "h", scene: "host.ts" }] })("h").kit, ["everyday objects", "lit list", "render as media", "nested scene"]);
});

// ---------------------------------------------------------------- the planned length

test("film length: the beats or the voice, never past the cut a narrated reel gets", () => {
  const { filmSeconds, VOICE_TAIL, END_SLACK } = require("../lib/director");
  const sb = (beats) => ({ bpm: 120, scenes: [{ beats }] });
  assert.equal(filmSeconds(sb(64), { seconds: 25.3 }), 27, "32 s of beats under a 25.3 s voice: cut at 27.0, not planned to 32");
  assert.equal(filmSeconds(sb(64), { seconds: 25.9 }), 27.5, "the whole second past the voice would pass the cut (27.6): the tenth below it");
  assert.equal(filmSeconds(sb(40), { seconds: 25.3 }), 27, "a voice longer than the beats sets the length");
  assert.equal(filmSeconds(sb(40)), 20, "no voice: the beats");
  assert.equal(filmSeconds({ ...sb(64), seconds: 31 }, { seconds: 25.3 }), 31, "a length already settled stays");
  for (let v = 10; v <= 40; v += 0.01) {
    const s = filmSeconds(sb(90), { seconds: v });
    assert.ok(s >= v + VOICE_TAIL - 1e-9 && s <= v + VOICE_TAIL + END_SLACK + 1e-9, `${v.toFixed(2)} s of voice: ${s}`);
  }
});

test("sound facts: a hero line that matches no section is named in a warning, not dropped silently", () => {
  const { soundFacts } = require("../lib/agentFinish");
  const { logger } = require("../lib/util/log");
  const job = tmp("sound-facts");
  const ws = path.join(job, "agent-pdoom");
  fs.mkdirSync(path.join(ws, "public/data"), { recursive: true });
  fs.writeFileSync(path.join(job, "storyboard.json"), JSON.stringify({ treatment: { sound: { heroes: [1, 99] } } }));
  fs.writeFileSync(path.join(ws, "public/data/audio.json"), JSON.stringify({ sections: [{ name: "s1", start: 2 }] }));
  const warned = [], warn = logger.warn;
  logger.warn = (m) => warned.push(String(m));
  try { assert.deepEqual(soundFacts(ws).heroes.map((h) => h.line), [1]); } finally { logger.warn = warn; }
  assert.equal(warned.length, 1);
  assert.match(warned[0], /hero line 99/);
});

test("YouTube's end screen: a 16:9 film of 25 s or more keeps the outer fifth clear of type for its last 5 s; nothing else is asked", () => withConfig({ "channel.platforms": ["instagram", "youtube"] }, () => {
  const { endScreenNote } = require("../lib/filmCheck");
  const row = (text, box, from, to) => ({ text, box, from, to, scene: "s1" });
  const sidecar = (...rows) => ({ timeline: [{ end: 40 }], typeCells: rows });
  // (1920 wide: the middle is x 384..1536; the last 5 s of a 40 s film start at 35)
  assert.deepEqual(endScreenNote(sidecar(row("Lumen", [600, 400, 1300, 600], 30, 40), row("early", [100, 400, 500, 500], 5, 20)), { frame: "16:9" }), [], "inside the middle, or before the end screen");
  const hit = endScreenNote(sidecar(row("lumen.example/app", [100, 960, 700, 1020], 36, 40), row("Get started", [1500, 960, 1900, 1020], 36, 40)), { frame: "16:9" });
  assert.equal(hit.length, 2);
  assert.match(hit[0], /^36 s: "lumen\.example\/app" sits at x 100-700 in the last 5 s, inside the outer fifth of the frame that YouTube's end screen takes: keep every line of type, the close included, between x 384 and 1536 from 35 s/);
  assert.deepEqual(endScreenNote(sidecar(row("wide", [100, 400, 500, 500], 36, 40)), { frame: "16:9", seconds: 24 }), [], "under 25 s: no end screen");
  assert.deepEqual(endScreenNote(sidecar(row("wide", [100, 400, 500, 500], 36, 40)), { frame: "9:16" }), [], "a Short has none");
  return withConfig({ "channel.platforms": ["instagram"] }, () => assert.deepEqual(endScreenNote(sidecar(row("wide", [100, 400, 500, 500], 36, 40)), { frame: "16:9" }), [], "a channel that is not on YouTube"));
}));
