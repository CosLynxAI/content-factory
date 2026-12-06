// A film's looks counted from its pixels (lib/looks.js): one look throughout is one, three grounds, palettes and
// renderings of 5 s each are three, a 0.4 s flash is no look of its own, and how much of one film looks like
// another; and the review's note, and the mark that forces a pass, for a film of 20 s or more that keeps one or two looks.
require("./_env");
const test = require("node:test");
const assert = require("node:assert/strict");
const fs = require("node:fs");
const path = require("node:path");
const fx = require("./_fixtures");
const { looksOf, sameLooks, compact } = require("../lib/looks");

const media = () => fx.hasFfmpeg && fx.hasFfprobe;
// Three looks drawn by lavfi at the analysis size: a cream page with a dark box moving on it (light, muted, flat
// fill), a navy ground with an orange bar moving on it (dark, vivid), and grain on grey (a photo's texture).
const CREAM = (d) => `color=c=0xEFE6D2:s=108x192:d=${d},drawbox=x='mod(t*40\\,80)':y=60:w=24:h=24:color=0x333333:t=fill`;
const NAVY = (d) => `color=c=0x101838:s=108x192:d=${d},drawbox=x=20:y='mod(t*50\\,140)':w=60:h=30:color=0xFF8020:t=fill`;
const GRAIN = (d) => `color=c=0x808080:s=108x192:d=${d},noise=alls=60:allf=t`;
const film = (dir, name, src) => fx.makeVideo(path.join(dir, name), { src });

test("looks: one look throughout is one; three looks of 5 s each are three", { skip: !media(), timeout: 60000 }, () => {
  const dir = fx.tmp("looks");
  const one = looksOf(film(dir, "one.mp4", CREAM(6)));
  assert.equal(one.count, 1);
  assert.deepEqual([one.v, one.seconds, one.looks[0].ground], [1, 6, "light"]);
  assert.ok(one.samples.every((s) => s.look === 0), "a box moving on one ground is one look, every frame of it");
  const three = looksOf(film(dir, "three.mp4", `${CREAM(5)}[a];${NAVY(5)}[b];${GRAIN(5)}[c];[a][b][c]concat=n=3:v=1:a=0`));
  assert.equal(three.count, 3);
  assert.deepEqual(three.looks.map((l) => [l.seconds, l.ground]), [[5, "light"], [5, "dark"], [5, "mid-tone"]]);
  assert.equal(looksOf(path.join(dir, "missing.mp4")), null, "a film that cannot be read has no looks");
});

test("looks: a 0.4 s flash of another ground is no look of its own, and its frames join none", { skip: !media(), timeout: 60000 }, () => {
  const dir = fx.tmp("looks-flash");
  const r = looksOf(film(dir, "flash.mp4", `${CREAM(6)},drawbox=x=0:y=0:w=iw:h=ih:color=0x101838:t=fill:enable='between(t\\,3\\,3.4)'`));
  assert.equal(r.count, 1);
  const off = r.samples.filter((s) => s.look === null).map((s) => s.t);
  assert.ok(off.length > 0 && off.every((t) => t >= 2.9 && t <= 3.5), `the flash's frames only: ${off.join(", ")}`);
});

test("sameLooks: a film looks like itself all through, like a film of another look not at all; the ledger's record compares as the film does", { skip: !media(), timeout: 60000 }, () => {
  const dir = fx.tmp("looks-same");
  const three = looksOf(film(dir, "three.mp4", `${CREAM(5)}[a];${NAVY(5)}[b];${GRAIN(5)}[c];[a][b][c]concat=n=3:v=1:a=0`));
  const cream = looksOf(film(dir, "cream.mp4", CREAM(6)));
  const navy = looksOf(film(dir, "navy.mp4", NAVY(6)));
  assert.equal(sameLooks(three, three), 1);
  assert.equal(sameLooks(cream, navy), 0);
  assert.equal(sameLooks(navy, three), 1, "all of the navy film looks like the three-look film's second look");
  assert.equal(sameLooks(three, navy), 0.33, "a third of the three-look film looks like the navy one");
  const kept = compact(three);
  assert.deepEqual(Object.keys(kept), ["v", "count", "seconds", "looks"]);
  assert.equal(sameLooks(JSON.parse(JSON.stringify(kept)), navy), 0.33, "the record keeps what a comparison needs");
  assert.deepEqual([sameLooks(null, three), sameLooks(three, { looks: [] })], [0, 0]);
  assert.equal(sameLooks(three, { ...three, v: three.v + 1 }), 0, "a record measured another way is never compared");
});

test("measured film: one look for 20 s or more is no note and never sent back; a film mostly in the newest reel's looks is a note", { skip: !media(), timeout: 120000 }, () => {
  const { measureFilm } = require("../lib/filmMeasure");
  const ws = fx.tmp("looks-review");
  fs.mkdirSync(path.join(ws, "out"));
  const long = film(path.join(ws, "out"), "hero.muted.mp4", CREAM(21));
  fs.writeFileSync(`${long}.json`, JSON.stringify({ draft: false, timeline: [{ id: "b1", start: 0, end: 10, medium: "map" }, { id: "b2", start: 10, end: 21, medium: "3d" }] }));
  const m = measureFilm(long);
  assert.deepEqual([m.looks.count, m.looks.seconds, m.looks.looks.length], [1, 21, 1]);
  assert.ok(!m.cueNotes.some((n) => /measured from its pixels/.test(n)), "one look is no note");
  assert.equal(m.sameLooks, false, "no newest reel to repeat");
  const shortFilm = film(fx.tmp("looks-short"), "hero.muted.mp4", CREAM(6));
  // a film mostly in the newest reel's looks is that reel again, whatever its own count; another reel's looks are not
  const again = measureFilm(shortFilm, { last: { title: "the battery reel", looks: m.looks } });
  assert.equal(again.sameLooks, true);
  assert.ok(again.cueNotes.some((n) => n.startsWith("the film: 100% of its seconds are in the looks of the channel's newest reel (\"the battery reel\")")), again.cueNotes.join(" | "));
  const navy = compact(looksOf(film(fx.tmp("looks-navy"), "navy.mp4", NAVY(6))));
  assert.equal(measureFilm(shortFilm, { last: { title: "a navy reel", looks: navy } }).sameLooks, false, "another reel's looks");
});

test("sameLooks: two looks whose ground and hues the brand owns are compared on their rendering alone", () => {
  const { sameLooks, renderDistance, groundHex, huesIn, RENDER_THRESHOLD } = require("../lib/looks");
  const sig = (o) => ({ L: 0.15, a: 0.02, b: -0.05, share: 0.7, tones: [0.8, 0.1, 0.05, 0.03, 0.02], hue: [0, 0, 0, 0, 0, 0, 0, 0, 0.02, 0.01, 0, 0], flat: 0.8, edge: 0.05, ...o });
  const rec = (s) => ({ v: 1, seconds: 10, looks: [{ id: 0, seconds: 10, sig: s }] });
  const flatDark = sig(), photoDark = sig({ flat: 0.3, edge: 0.12, tones: [0.4, 0.2, 0.2, 0.1, 0.1] });
  assert.ok(renderDistance(flatDark, flatDark) === 0 && renderDistance(flatDark, photoDark) >= RENDER_THRESHOLD);
  // (same ground, same hues, a new device: the full measure calls it the same reel; the brand's world calls it new)
  const lineDark = sig({ flat: 0.65, edge: 0.11 });
  assert.equal(sameLooks(rec(lineDark), rec(flatDark)), 1, "no brand: the full signature, ground and hues weigh in");
  assert.equal(sameLooks(rec(lineDark), rec(flatDark), { owned: () => true }), 0, "the brand owns ground and hues: a new rendering is new");
  assert.equal(sameLooks(rec(flatDark), rec(flatDark), { owned: () => true }), 1, "the same rendering in the brand's world is still a repeat");
  assert.match(groundHex(flatDark), /^#[0-9A-F]{6}$/);
  assert.equal(groundHex({ L: 1, a: 0, b: 0 }), "#FFFFFF");
  assert.equal(huesIn(sig({ hue: new Array(12).fill(0) }), ["#FF0000"]), true, "a grey look sits in any palette");
});

test("ease variety: one curve over the target's most used (0.4 with none), opacity-only entrances, rises and one direction are notes; the brand's own curves, a linear drift and fewer than 8 moves are none", () => {
  const { easeNotes } = require("../lib/filmMeasure");
  const ev = (ease, n, extra = {}) => Array.from({ length: n }, () => ({ part: "title", kind: "move", ease, ...extra }));
  const film = (...parts) => { const events = parts.flat(); return { events, landings: events.map((e, i) => ({ t: i + 0.25, ease: e.ease, moment: `m${i}` })) }; };
  const one = easeNotes(film(ev("out-expo", 7), ev("spring", 2), ev("in-cubic", 1)));
  assert.equal(one.one, true);
  assert.match(one.notes[0], /70% of its 10 measured moves ease the same way \(out-expo\), landing at 0\.3, 1\.3, 2\.3/);
  assert.match(one.notes[0], /Let what moves choose its curve/);
  assert.doesNotMatch(one.notes.join(" "), /overshoots its mark|wind-up|a spring/, "never asks for an overshoot");
  assert.deepEqual(easeNotes(film(ev("out-expo", 4), ev("spring", 2), ev("in-cubic", 2), ev("out-quad", 2))), { one: false, notes: [] }, "40% is not over");
  assert.deepEqual(easeNotes(film(ev("out-expo", 7))), { one: false, notes: [] }, "7 moves: no verdict");
  assert.deepEqual(easeNotes(film(ev("linear", 9), ev("spring", 1), ev("in-cubic", 1))), { one: false, notes: [] }, "a linear drift is no ease");
  assert.deepEqual(easeNotes(null), { one: false, notes: [] }, "a film that could not be measured");
  // (the target's bar: its own most used curve, and the brand's curves, are its language)
  const mostly = film(ev("out-expo", 9), ev("spring", 1));
  assert.equal(easeNotes(mostly).one, true);
  assert.equal(easeNotes(mostly, { target: { curves: ["out-expo"], mix: { top: 0.2, fade: 0, up: 0, dir: 0 } } }).one, false, "the brand's own curve");
  assert.equal(easeNotes(mostly, { target: { curves: [], mix: { top: 0.9, fade: 0, up: 0, dir: 0 } } }).one, false, "a target that is as one-curved");
  assert.match(easeNotes(mostly, { target: { curves: [], mix: { top: 0.3, fade: 0, up: 0, dir: 0 } } }).notes[0], /where the target's most used curve is 30%/);
  // (what the code calls, beside the pixels)
  const calls = easeNotes(film(ev("out-quad", 2), ev("out-cubic", 2), ev("spring", 2), ev("in-quad", 2)), { source: { text: "EASE.enter x45, spring( x2", top: ["EASE.enter", 45], total: 50 } });
  assert.match(calls.notes[0], /90% of its 50 easing calls in the code are one curve \(EASE\.enter\)/);
  assert.match(calls.notes[0], /the code calls EASE\.enter x45, spring\( x2/);
  // (the property mix)
  assert.match(easeNotes(film(ev("out-quad", 2), ev("out-cubic", 2), ev("in-quad", 1), ev("spring", 1), ev("x", 8, { kind: "reveal", ease: "" }))).notes.join(" "), /57% of its 14 designed moves are opacity-only/, "fades only");
  const rising = film(ev("out-quad", 2), ev("out-cubic", 2), ev("in-quad", 2), ev("spring", 2), ev("out-quart", 2));
  rising.events.forEach((e) => Object.assign(e, { kind: "travel", dir: -90 }));
  assert.match(easeNotes(rising).notes.join(" "), /100% of its 10 directed moves rise from below/);
  assert.deepEqual(easeNotes(film(ev("out-quad", 2), ev("out-cubic", 2), ev("out-quart", 2), ev("out-sine", 2))).notes.filter((n) => /overshoot|accelerat/.test(n)), [], "no overshoot or wind-up is asked for");
  assert.deepEqual(easeNotes(film(ev("spring", 3), ev("out-quad", 2), ev("in-cubic", 1), ev("out-quart", 2))).notes.filter((n) => /overshoot/.test(n)), [], "an overshoot note stays off until gold's share is measured near 0");
  // (one family the fit splits between neighbours: the one-curve tell all the same, over 70% or the target's family by 0.15)
  const split = film(ev("out-quad", 3), ev("out-cubic", 3), ev("out-quart", 2), ev("spring", 1), ev("in-quad", 1));
  assert.match(easeNotes(split).notes[0], /80% of its 10 measured moves ease the same way \(out: out-quad, out-cubic, out-quart\)/);
  assert.equal(easeNotes(split, { target: { curves: [], mix: { top: 0.3, family: 0.7, fade: 0, up: 0, dir: 0 } } }).one, false, "a target as decelerated");
  assert.equal(easeNotes(split, { target: { curves: ["out-cubic"], mix: { top: 0.3, family: 0.5, fade: 0, up: 0, dir: 0 } } }).one, false, "the brand's own curve is of that family");
});

test("ease variety: one move copied everywhere (one curve for one length) and one stagger on every close gap are notes; the gold's own spread is none", () => {
  const { easeNotes, mixOf } = require("../lib/filmMeasure");
  const eases = ["out-cubic", "in-cubic", "spring", "out-quart", "in-out-quad"];
  // (12 moves, every one out-cubic over 10-11 frames, starting 3 frames apart: a web page's entrance on every element)
  const copied = Array.from({ length: 12 }, (_, i) => ({ part: "card", kind: "travel", ease: "out-cubic", frames: 10 + (i % 2), t0: i * 0.1, overshoot: i === 0 ? 9 : 0, dir: i * 30 }));
  const m = mixOf(copied);
  assert.deepEqual([m.same, m.sameAs.ease, m.gap, m.stagger], [1, "out-cubic", 3, 1]);
  const said = easeNotes({ events: copied, landings: [] }).notes.join(" ");
  assert.match(said, /100% of its 12 measured moves are one move \(out-cubic over about 1[01] frames\)/);
  assert.match(said, /100% of the 11 gaps between moves starting together are one stagger \(3 frames\)/);
  assert.equal(easeNotes({ events: copied, landings: [] }, { target: { curves: ["out-cubic"], mix: { top: 1, family: 1, fade: 0, up: 0, dir: 1, stops: 0, same: 1, stagger: 1 } } }).one, false, "a brand whose films move so");
  // (lengths and gaps that vary with what moves: none)
  const varied = Array.from({ length: 12 }, (_, i) => ({ part: "card", kind: "travel", ease: eases[i % 5], frames: 6 + 4 * i, t0: [0, 0.03, 0.2, 0.27, 0.6, 0.66, 1.1, 1.3, 1.35, 1.8, 2.1, 2.16][i], overshoot: i === 2 ? 9 : 0, dir: i * 30 }));
  assert.deepEqual(easeNotes({ events: varied, landings: [] }).notes.filter((n) => /one move|one stagger/.test(n)), []);
});

// The reskin audit's layout (plan-kits change 3): colour-free, so a demo recoloured into the brand still reads as its plate.
const plateLayout = (id, vf = "") => {
  const { layoutOf } = require("../lib/looks"), { ffmpegBytes } = require("../lib/util/media");
  return layoutOf(ffmpegBytes(["-i", path.join(__dirname, "..", "engine", "plates", `${id}.jpg`), "-vf", `${vf}scale=108:192:flags=area,format=rgb24`, "-frames:v", "1", "-f", "rawvideo", "-"]), 108, 192);
};

test("layout: a plate hue-turned, inverted or cropped to 90% is its plate's layout; another plate of its medium is not", { skip: !fx.hasFfmpeg }, () => {
  const { layoutSame, LAYOUT_SAME } = require("../lib/looks");
  const plate = plateLayout("annotate");
  assert.equal(plate.length, 2 * 9 * 16, "each cell's edge and flat share");
  for (const vf of ["hue=h=180,", "negate,", "crop=iw*0.9:ih*0.9,"]) assert.ok(layoutSame(plate, plateLayout("annotate", vf)) >= LAYOUT_SAME, vf);
  assert.ok(layoutSame(plate, plateLayout("engrave")) < LAYOUT_SAME, "a different plate of the same medium");
  assert.equal(layoutSame(plate, plate.map(() => 0)), 0, "a blank frame matches nothing");
});

test("reskin audit: a still in a used kit's plate layout is a RESKIN line, a common plate is spared, a page with no kit has none", { skip: !fx.hasFfmpeg }, () => {
  const hf = require("../lib/util/hfguard");
  const ws = fx.tmp("reskin"), still = path.join(ws, "still.png");
  fs.mkdirSync(path.join(ws, "hf", "b1"), { recursive: true });
  fs.writeFileSync(path.join(ws, "hf", "b1", "index.html"), "<script>HF.strike('#a', { at: 1 }); HF.done();</script>");
  require("../lib/util/media").ffmpeg(["-i", path.join(__dirname, "..", "engine", "plates", "hyperframes-strike.jpg"), "-vf", "hue=h=120", still]);
  const plate = plateLayout("hyperframes-strike"), other = plateLayout("engrave");
  const notes = (layouts) => hf.reskinNotes(ws, "b1", [{ file: still, t: 1.5 }], { layouts, reels: [] });
  // (a layout alone is no line: gold sits near plates too; beside the move kept as it comes, a RESKIN)
  assert.deepEqual(notes({ "hyperframes-strike": { plate, strip: [] }, engrave: { plate: other, strip: [] } }), []);
  fs.writeFileSync(path.join(ws, "hf", "b1", "index.html"), "<script>HF.strike('#a'); HF.strike('#b', { at: 2 }); HF.done();</script>");
  const kept = notes({ "hyperframes-strike": { plate, strip: [] }, engrave: { plate: other, strip: [] } }).join("\n");
  assert.match(kept, /^MOVE-KEPT b1: HF\.strike as it comes \(1 call\)$/m);
  assert.match(kept, /^RESKIN 1\.5 s: layout 1\.00 to plate hyperframes-strike/m);
  fs.writeFileSync(path.join(ws, "hf", "b1", "index.html"), "<script>HF.strike('#a', { at: 1 }); HF.done();</script>");
  // (a plate as alike as a quarter of the others is a common form: no copy)
  assert.deepEqual(notes({ "hyperframes-strike": { plate, strip: [] }, a: { plate, strip: [] }, b: { plate: other, strip: [] } }), []);
  fs.writeFileSync(path.join(ws, "hf", "b1", "index.html"), "<script>HF.film('b1'); HF.done();</script>");
  assert.deepEqual(notes({ "hyperframes-strike": { plate, strip: [] } }), [], "no kit part, no recent reel: nothing read");
  // (a recent reel's look of the same signature: its layout repeated, or a record with no layout said unmeasured)
  const { sigOf, layoutOf, V } = require("../lib/looks"), px = require("../lib/util/media").ffmpegBytes(["-i", still, "-vf", "scale=108:192:flags=area,format=rgb24", "-frames:v", "1", "-f", "rawvideo", "-"]);
  const look = { id: 0, sig: sigOf(px, 108, 192), layout: layoutOf(px, 108, 192) };
  const reel = (lk) => ({ id: "last-week", title: "Last week", looks: { v: V, looks: [lk] } });
  assert.match(hf.reskinNotes(ws, "b1", [{ file: still, t: 2 }], { reels: [reel(look)] }).join("\n"), /^REPEAT-LAYOUT 2 s: as "Last week" at its look 0 \(layout 1\.00, same look\)$/m);
  assert.deepEqual(hf.reskinNotes(ws, "b1", [{ file: still, t: 2 }], { reels: [reel({ ...look, layout: undefined })] }), ['REPEAT-LAYOUT unmeasured against "Last week"']);
  assert.deepEqual(hf.reskinNotes(ws, "b1", [{ file: still, t: 2 }], { reels: [{ ...reel(look), id: path.basename(ws) }] }), [], "the film's own entry: its grammar, no repeat");
  // (the house binds a kit or a character: its return is the channel's signature, never a repeat)
  const house = (must, images = []) => ({ characters: images.length ? [{ name: "Mo", images }] : [], kits: { must, only: [] } });
  fs.writeFileSync(path.join(ws, "hf", "b1", "index.html"), "<script>HF.strike('#a', { at: 1 }); HF.done();</script>");
  assert.match(hf.reskinNotes(ws, "b1", [{ file: still, t: 2 }], { reels: [reel(look)], house: house([]) }).join("\n"), /^REPEAT-LAYOUT 2 s/m);
  assert.deepEqual(hf.reskinNotes(ws, "b1", [{ file: still, t: 2 }], { reels: [reel(look)], house: house(["type-moves"]) }).filter((l) => l.startsWith("REPEAT")), [], "a kits.must part");
  fs.writeFileSync(path.join(ws, "hf", "b1", "index.html"), "<script>HF.film('b1'); HF.done();</script><img src=\"media/mo.png\">");
  assert.deepEqual(hf.reskinNotes(ws, "b1", [{ file: still, t: 2 }], { reels: [reel(look)], house: house([], ["brand/mo.png"]) }), [], "a house character's picture");
  // (film join keeps a joined film's looks in its job's looks.json; a later job's still is held to the newest other jobs')
  const { record, recent, RECORD } = require("../lib/looks"), before = fx.tmp("reel-before"), film = path.join(before, "film.mp4");
  require("../lib/util/media").ffmpeg(["-loop", "1", "-i", still, "-t", "2", "-r", "30", "-vf", "scale=1080:1920,format=yuv420p", film]);
  assert.ok(record(before, film).looks.every((lk) => lk.layout.length === 288), "each look with its layout");
  assert.ok(fs.existsSync(path.join(before, RECORD)));
  assert.ok(recent(ws).some((r) => r.id === path.basename(before)) && !recent(before).some((r) => r.id === path.basename(before)), "the others' records, never its own");
  assert.match(hf.reskinNotes(ws, "b1", [{ file: still, t: 2 }]).join("\n"), new RegExp(`^REPEAT-LAYOUT 2 s: as "${path.basename(before)}" at its look 0`, "m"));
});
