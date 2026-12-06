// The brand's motion language and the stop measure: the brand's own films measured into named curves,
// a pace and a mix (lib/motionPrint.js brandFilms), a motion export or the site's CSS read as the kit's motion (lib/brandKit.js),
// the page read for its films and its UI's transitions in a real Chrome, the doctor's rule, the curves cast over the engine's
// MOTION, the brand block's line, and the ease check that exempts the brand's curves and counts a move that stops dead part-way.
// Nothing reaches the network: the films' measure is a stand-in and the page is a file.
require("./_env"); // isolated even when run on its own
const test = require("node:test");
const assert = require("node:assert/strict");
const fs = require("node:fs");
const path = require("node:path");
const { pathToFileURL } = require("node:url");

const { withConfig, TMP_ROOT } = require("./_env");
const { tmp: fixtureTmp, hasChrome } = require("./_fixtures");
const mp = require("../lib/motionPrint");
const breakdown = require("../lib/breakdown");
const brandKit = require("../lib/brandKit");
const brand = require("../lib/brand");
const doctor = require("../lib/doctor");
const filmEngine = require("../lib/filmEngine");
const { easeNotes, mixOf, targetMotion } = require("../lib/filmMeasure");

// (no name is looked up here: a real Chrome's own services reach the capture proxy, which gets no address)
require("dns").promises.lookup = async (host) => { throw Object.assign(new Error(`getaddrinfo ENOTFOUND ${host}`), { code: "ENOTFOUND" }); };

const tmp = (name) => fs.mkdtempSync(path.join(TMP_ROOT, `${name}-`));
const mv = (part, kind, ease, frames, extra = {}) => ({ part, kind, ease, frames, overshoot: 0, stops: 0, ...extra });

/** A measured film as breakdown.measure returns it: `moves` in moments of 4 each, a 30 fps film of `seconds`. */
const film = (moves, { seconds = 20, stagger = null, cuts = 3 } = {}) => ({
  seconds, fps: 30,
  moments: [
    ...Array.from({ length: cuts }, () => ({ kind: "cut", motion: [], stagger: null })),
    ...Array.from({ length: Math.ceil(moves.length / 4) }, (_, i) => ({ kind: "appear", motion: moves.slice(i * 4, i * 4 + 4), stagger: i === 0 ? stagger : null })),
  ],
});
const print = () => ({ stats: { cameraMove: 0.3, cameraDrift: 0.2, holdShare: 0.1, shotMedian: 1.5 } });

test("the named eases are cubic-beziers the engine can run: every measured ease has one, and a bezier maps back to its nearest name", () => {
  assert.deepEqual(Object.keys(breakdown.EASES).filter((k) => !mp.BEZIER[k]), [], "every ease breakdown names has a bezier");
  for (const [name, b] of Object.entries(mp.BEZIER)) {
    assert.equal(b.length, 4);
    assert.ok(b[0] >= 0 && b[0] <= 1 && b[2] >= 0 && b[2] <= 1, `${name}: x within 0..1`);
    const back = mp.nearestEase(b);
    assert.ok(back === name || (name === "spring" && back === "out-back") || (name === "out-back" && back === "spring"), `${name} -> ${back}`);
  }
  const f = mp.bezierFn(mp.BEZIER["out-cubic"]);
  assert.ok(Math.abs(f(0)) < 1e-9);
  assert.ok(Math.abs(f(1) - 1) < 1e-9);
  assert.ok(Math.abs(f(0.5) - 0.875) < 0.01, `cubic-bezier(0.33, 1, 0.68, 1) is out-cubic: ${f(0.5)}`);
  assert.equal(mp.nearestEase([0.25, 0.1, 0.25, 1]), "out-quad", "CSS's `ease` decelerates: it is the nearest of the named curves to out-quad");
});

test("a move's role: a camera move is a move, an overshoot a pop, an element's by the ease it fits; linear and a person's own movement play none", () => {
  const roles = [[{ part: "frame", ease: "in-out-quart" }, "move"], [{ part: "element", ease: "out-cubic" }, "enter"], [{ part: "element", ease: "in-cubic" }, "exit"], [{ part: "element", ease: "in-out-sine" }, "move"],
    [{ part: "element", ease: "spring" }, "pop"], [{ part: "element", ease: "out-quad", overshoot: 8 }, "pop"], [{ part: "element", ease: "linear" }, ""], [{ part: "subject", ease: "out-cubic" }, ""], [{ part: "element", ease: "" }, ""]];
  for (const [x, role] of roles) assert.equal(mp.roleOf(x), role, JSON.stringify(x));
});

test("brandFilms: a brand's films give its curve for each role, a pace, durations, its stagger and entrances; under 8 designed moves is no language", () => {
  const a = film([...Array(5).fill(0).map(() => mv("element", "travel", "out-cubic", 12)), ...Array(3).fill(0).map(() => mv("element", "scale", "in-cubic", 8)), mv("subject", "travel", "out-quad", 20), mv("element", "reveal", "out-cubic", 6)], { stagger: [0.1, 0.12] });
  const b = film([...Array(3).fill(0).map(() => mv("frame", "pan", "in-out-quart", 40)), ...Array(3).fill(0).map(() => mv("element", "scale", "spring", 14, { overshoot: 9 })), mv("element", "travel", "out-cubic", 12)], { stagger: [0.08] });
  const r = mp.brandFilms(["a.mp4", "b.mp4", "missing.mp4"], { measure: (f) => ({ "a.mp4": a, "b.mp4": b })[f] ?? null, print });
  assert.ok(r.language, r.why);
  const l = r.language;
  assert.equal(l.films, 2, "a film that could not be measured is skipped");
  assert.deepEqual(Object.keys(l.curves).sort(), ["enter", "exit", "move", "pop"]);
  assert.deepEqual([l.curves.enter.ease, l.curves.enter.bezier], ["out-cubic", [0.33, 1, 0.68, 1]]);
  assert.equal(l.curves.exit.ease, "in-cubic");
  assert.equal(l.curves.move.ease, "in-out-quart");
  assert.equal(l.curves.pop.ease, "spring");
  assert.equal(l.moves, 16, "every designed move of both films: 9 and 7 (the person's own movement is none)");
  assert.deepEqual(l.durations, { enter: 0.4, exit: 0.27 }, "the median element move of each role, in seconds (the camera's is no element's)");
  assert.equal(l.pace, 1.14, "a median element move of 0.4 s over the house's 0.35");
  assert.equal(l.stagger, 0.1, "the median gap between the starts of its moves");
  assert.ok(l.entrances.slide > 0 && l.entrances.scale > 0 && l.entrances.fade > 0, JSON.stringify(l.entrances));
  assert.equal(l.cuts, 9, "cuts a minute: 6 in 40 s of film is 9");
  assert.deepEqual([l.cameraMove, l.holdShare, l.shot], [0.3, 0.1, 1.5]);
  assert.ok(r.moves.every((m) => m.role && !("per_frame" in m)), "the moves come back for the mix, by role");
  const thin = mp.brandFilms(["a.mp4"], { measure: () => film([mv("element", "travel", "out-cubic", 12), mv("element", "travel", "out-cubic", 12)]), print });
  assert.match(thin.why, /2 designed moves, under 8/);
  assert.match(mp.brandFilms([], { print }).why, /no designed move/);
  const two = mp.brandFilms(["a.mp4"], { measure: () => film(Array(9).fill(0).map(() => mv("element", "travel", "out-quart", 10))), print });
  assert.deepEqual(Object.keys(two.language.curves), ["enter"], "a role of fewer than 3 moves has no curve");
  const slow = mp.brandFilms(["a.mp4"], { measure: () => film(Array(9).fill(0).map(() => mv("element", "travel", "out-quart", 60))), print });
  assert.equal(slow.language.pace, 1.5, "its pace is held to 0.6-1.5");
});

test("the stop measure: a path that stops dead at each key has a stop per key, an in-out move, a drawing on twos and a reversal have none", () => {
  const inOut = (t) => (t < 0.5 ? 4 * t ** 3 : 1 - (-2 * t + 2) ** 3 / 2);
  const path3 = (seg, keys) => {
    const pos = (f) => { const s = Math.min(keys - 2, Math.floor(f / seg)); return s + inOut((f - s * seg) / seg); };
    return Array.from({ length: seg * (keys - 1) }, (_, i) => (pos(i + 1) - pos(i)) * 100);
  };
  for (const seg of [12, 20, 30, 45]) {
    assert.equal(breakdown.stopsOf(path3(seg, 4)), 2, `three keys of ${seg} frames: a stop at each interior key`);
    assert.equal(breakdown.stopsOf(path3(seg, 2)), 0, `one move of ${seg} frames: its slow ends are no stop`);
  }
  // (a film's measured path through a key, whole px a frame: its stop begins on a frame that does not move at all)
  const measured = [1.95, 3.96, 6.21, 9.96, 13.95, 19.95, 24.15, 21.84, 19.98, 14.19, 9.96, 5.94, 4.05, 2.07, 0, 2.07, 0, 0, 2.07, 3.81, 6.06, 10.05, 14.07, 19.8, 24, 22.08, 20.13, 13.92, 9.99, 6, 3.99, 2.01, 0, 2.01];
  assert.equal(breakdown.stopsOf(measured), 1, "a stop read from px steps, a still frame either side of it");
  assert.equal(breakdown.stopsOf([0, 5, 0, 5, 0, 5, 0, 5, 0, 5]), 0, "a drawing on twos moves every other frame");
  assert.equal(breakdown.stopsOf([1, 4, 7, 4, 1, -1, -4, -7, -4, -1]), 0, "a move that turns back stops where it turns, by nature");
  assert.equal(breakdown.stopsOf([5, 5, 0, 5, 5]), 0, "under 6 frames there is nothing to read");
  assert.equal(breakdown.stopsOf([3, 3, 3, 3, 3, 3, 3]), 0, "constant speed");
  assert.equal(breakdown.stopsOf([]), 0);
  // a measured move carries its stops, and the shelf's moves are read from their per-frame values
  assert.equal(mixOf([{ part: "element", kind: "travel", ease: "out-cubic", frames: 60, per_frame: path3(20, 4) }]).stops, 2);
  const m = mixOf([{ part: "element", kind: "travel", ease: "out-cubic", frames: 10, stops: 1 }, { part: "element", kind: "travel", ease: "out-quad", frames: 10, stops: 0 }, { part: "element", kind: "pan", ease: "out-quad", frames: 4, stops: 3 }]);
  assert.deepEqual([m.long, m.stops], [2, 0.5], "a move of under 6 frames has none to count");
});

test("the ease check counts a move that stops dead part-way: over the target's rate by 0.15, or 0.30 with none; a brand's curves stay exempt", () => {
  const events = (stops, n = 12) => Array.from({ length: n }, (_, i) => ({ part: "element", kind: "travel", ease: ["out-cubic", "in-cubic", "in-out-quad", "out-quart", "spring", "out-quint"][i % 6], frames: 12, stops: i < stops ? 1 : 0, overshoot: i % 6 === 4 ? 9 : 0, dir: 0 }));
  const bd = (e) => ({ events: e, landings: [] });
  const none = easeNotes(bd(events(0)));
  assert.deepEqual(none.notes.filter((n) => /stop/.test(n)), [], "no stops: no note");
  const some = easeNotes(bd(events(4)));
  assert.match(some.notes.join("\n"), /4 stops in its 12 measured moves of 6 frames or more \(0\.33 a move\)/);
  assert.match(some.notes.join("\n"), /Pass the interior keys at speed/);
  assert.deepEqual(easeNotes(bd(events(1))).notes.filter((n) => /stop/.test(n)), [], "one in 12 (0.08) is inside the references' own 0.04-0.15");
  const mix = { top: 0.3, family: 0.5, fade: 0, up: 0, dir: 0, stops: 0.4 };
  assert.deepEqual(easeNotes(bd(events(4)), { target: { curves: [], mix } }).notes.filter((n) => /stop/.test(n)), [], "a target that stops that often sets the bar");
  const high = easeNotes(bd(events(8)), { target: { curves: [], mix } });
  assert.match(high.notes.join("\n"), /the target's 0\.40/);
  // a brand's own curve is its language: the top curve of the film is the brand's, so it is no tell
  const oneCurve = Array.from({ length: 12 }, () => ({ part: "element", kind: "travel", ease: "out-cubic", frames: 12, stops: 0, overshoot: 0, dir: 0 }));
  assert.match(easeNotes(bd(oneCurve)).notes.join("\n"), /ease the same way \(out-cubic\)/);
  assert.deepEqual(easeNotes(bd(oneCurve), { target: { curves: ["out-cubic"], mix: null } }).notes.filter((n) => /ease the same way/.test(n)), [], "the brand's curve is never itself the tell");
});

test("one move and one stagger are told under a brand kit's mix that has no such share (its floors hold); the code's count is the film's played scenes only", () => {
  // twelve moves, each out-cubic over 12 frames, one starting every 3 frames
  const one = { events: Array.from({ length: 12 }, (_, i) => ({ part: "element", kind: "travel", ease: "out-cubic", frames: 12, stops: 0, overshoot: 0, dir: 0, t0: i * 0.1 })), landings: [] };
  const kitMix = { n: 40, top: 1, family: 1, fade: 0.1, up: 0.2, dir: 0.5, stops: 0.02 };
  const notes = easeNotes(one, { target: { curves: [], mix: kitMix } }).notes.join("\n");
  assert.match(notes, /100% of its 12 measured moves are one move \(out-cubic over about 12 frames\)/);
  assert.match(notes, /gaps between moves starting together are one stagger \(3 frames\)/);
  // the code: the scene the timeline plays, never an example copied into the workspace and left unplayed
  const ws = fixtureTmp("source-mix");
  fs.mkdirSync(path.join(ws, "src/scenes"), { recursive: true });
  fs.writeFileSync(path.join(ws, "src/timeline.ts"), "export const t = () => [E('a', 'mine', 0, 4)];\n");
  fs.writeFileSync(path.join(ws, "src/scenes/mine.ts"), "const a = EASE.move(0);\n".repeat(10));
  fs.writeFileSync(path.join(ws, "src/scenes/example-unplayed.ts"), "const b = EASE.enter(0);\n".repeat(50));
  const s = require("../lib/filmMeasure").sourceMix(ws);
  assert.deepEqual([s.text, s.total], ["EASE.move x10", 10]);
});

test("the target's motion bar takes the brand kit's curves and mix: target.json first, the shelf's film next, the brand's own films' mix last", () => {
  const kit = { motion: { source: "films", curves: { enter: { ease: "out-quart", bezier: [0.25, 1, 0.5, 1] }, exit: { ease: "in-cubic", bezier: [0.32, 0, 0.67, 0] } }, mix: { n: 40, top: 0.4, family: 0.6, fade: 0.1, up: 0.2, dir: 0.5, stops: 0.02 } } };
  withConfig({ "channel.brand": kit }, () => {
    const t = targetMotion(null);
    assert.deepEqual(t.curves, ["out-quart", "in-cubic"], "the brand's curves are its language");
    assert.deepEqual(t.mix, kit.motion.mix, "its own films' mix is the bar with no target");
  });
  withConfig({ "channel.brand": { motion: { source: "export", curves: { enter: { ease: "out-expo", bezier: [0.16, 1, 0.3, 1] } } } } }, () => {
    assert.deepEqual(targetMotion(null), { curves: ["out-expo"], mix: null }, "an export has curves and no mix");
  });
  withConfig({ "channel.brand": { motion: { source: "css", ui: { eases: [[0.4, 0, 0.2, 1]], ms: [200] } } } }, () => {
    assert.equal(targetMotion(null), null, "the UI's CSS is no film's language: nothing to exempt");
  });
});

test("CSS timing functions: the keywords, a cubic-bezier, and nothing for steps(), linear and a bezier that leaves 0..1 on x", () => {
  assert.deepEqual(brandKit.cssBezier("ease-in-out"), [0.42, 0, 0.58, 1]);
  assert.deepEqual(brandKit.cssBezier(" cubic-bezier(0.2, 0, 0, 1) "), [0.2, 0, 0, 1]);
  assert.deepEqual(brandKit.cssBezier("cubic-bezier(.4,0,.2,1)"), [0.4, 0, 0.2, 1]);
  for (const bad of ["linear", "steps(4, end)", "cubic-bezier(1.2, 0, 0, 1)", "cubic-bezier(0.2, 0, 0)", "", undefined, "linear(0, 0.5, 1)"]) assert.equal(brandKit.cssBezier(bad), null, String(bad));
});

test("the site's UI motion: its most used curve and time, linear spinners left out; null with none", () => {
  const ui = brandKit.uiMotion([{ ease: "cubic-bezier(0.2, 0, 0, 1)", ms: 200, n: 9 }, { ease: "ease-out", ms: 300, n: 4 }, { ease: "linear", ms: 1000, n: 20 }, { ease: "cubic-bezier(0.2, 0, 0, 1)", ms: 150, n: 2 }, { ease: "steps(3)", ms: 90, n: 5 }]);
  assert.deepEqual(ui, { eases: [[0.2, 0, 0, 1], [0, 0, 0.58, 1]], ms: [200, 300, 150] });
  assert.equal(brandKit.uiMotion([{ ease: "linear", ms: 1000, n: 3 }]), null);
  assert.equal(brandKit.uiMotion(undefined), null);
});

test("a motion export (Figma Motion's curves, a design system's tokens) as CSS or JSON: each name that says a role and holds a cubic-bezier; 'ease-out' alone says none", () => {
  const css = ":root {\n  --ease-enter: cubic-bezier(0.33, 1, 0.68, 1);\n  --ease-exit: cubic-bezier(0.32, 0, 0.67, 0);\n  --ease-emphasis: cubic-bezier(0.34, 1.56, 0.64, 1);\n  --ease-out: cubic-bezier(0, 0, 0.58, 1);\n  --duration-enter: 400ms;\n  --duration-exit: 0.25s;\n}";
  const c = brandKit.exportMotion(css);
  assert.equal(c.source, "export");
  assert.deepEqual(Object.keys(c.curves).sort(), ["enter", "exit", "pop"], "`ease-out` names no role");
  assert.deepEqual([c.curves.enter.ease, c.curves.exit.ease, c.curves.pop.ease], ["out-cubic", "in-cubic", "out-back"]);
  assert.deepEqual(c.curves.enter.bezier, [0.33, 1, 0.68, 1]);
  assert.deepEqual(c.durations, { enter: 0.4, exit: 0.25 });
  assert.equal(c.pace, 0.93, "its enter and exit times over the house's 0.35 s: (0.4 + 0.25) / 2 / 0.35");
  const json = brandKit.exportMotion(JSON.stringify({ motion: { enter: { easing: "cubic-bezier(0.16, 1, 0.3, 1)", duration: "300ms" }, move: { bezier: [0.65, 0, 0.35, 1] }, tokens: [{ name: "exit", easing: "cubic-bezier(0.7, 0, 0.84, 0)" }] } }));
  assert.deepEqual([json.curves.enter.ease, json.curves.move.ease, json.curves.exit.ease], ["out-expo", "in-out-cubic", "in-expo"]);
  assert.deepEqual(json.durations, { enter: 0.3 });
  assert.equal(brandKit.exportMotion("body { color: red }"), null);
  assert.equal(brandKit.exportMotion(JSON.stringify({ layers: [], v: "5.7" })), null, "a Lottie is no export of curves");
  assert.equal(brandKit.exportMotion("--ease-enter: cubic-bezier(2, 0, 0, 1)"), null, "a bezier off 0..1 on x is no curve");
});

test("a real Figma Motion Dev Mode export (github.com/bear2u/flutter_figma_motion's workout onboarding, 24 nodes): its eased segments name the curves, a fade that settles is an exit, a spring is left out, and an upload takes it", () => {
  const file = path.join(__dirname, "fixtures", "brand", "figma-motion-dev-mode.json");
  const real = brandKit.exportMotion(fs.readFileSync(file, "utf8"));
  assert.deepEqual(real, { source: "export", curves: { enter: { ease: "out-quad", bezier: [0, 0, 0.58, 1] }, move: { ease: "in-out-quad", bezier: [0.42, 0, 0.58, 1] } }, durations: { enter: 2.1, move: 2.6 }, pace: 1.5 });
  const seg = (field, a, b, p) => ({ field, keyframes: [{ timeMs: 0, value: a, easingToNext: p }, { timeMs: 400, value: b }] });
  const out = { p1x: 0.16, p1y: 1, p2x: 0.3, p2y: 1 };
  const made = brandKit.exportMotion(JSON.stringify({ nodes: [{ node: "1:1", fields: [seg("opacity@-1:-1", 100, 0, { bezierValues: out }), seg("motionTranslationY@-1:-1", 40, 0, { bezierValues: out }), seg("motionScaleX@-1:-1", 0.5, 1, { bezierValues: { p1x: 0.34, p1y: 1.56, p2x: 0.64, p2y: 1 } }), seg("opacity@-1:-1", 0, 100, { spring: { bounce: 0.3 } })] }] }));
  assert.deepEqual([made.curves.exit.ease, made.curves.enter.ease, made.curves.pop.ease], ["out-expo", "out-expo", "out-back"], "the fade out is an exit, the slide in an enter, the overshoot a pop");
  assert.deepEqual(made.durations, { exit: 0.4, enter: 0.4 });
  assert.equal(brandKit.exportMotion(JSON.stringify({ nodes: [{ fields: [seg("opacity@-1:-1", 0, 1, { hold: true })] }] })), null);
  const up = brandKit.upload(file, { kit: { files: [], palette: [], faces: [], shots: [] }, dir: path.join(tmp("figmaexport"), "brand") });
  assert.deepEqual(up.kit.motion.curves.enter.bezier, [0, 0, 0.58, 1], "the upload gate lets it through to the read");
  assert.match(up.note, /the brand's motion: enter on out-quad, move on in-out-quad, pace 1.5/);
});

test("the kit's motion: films first, the CSS's UI beside it or alone, an export under films; the more trusted source's curves stay and the fresher UI wins", () => {
  const films = { language: { films: 2, seconds: 40, moves: 20, curves: { enter: { ease: "out-cubic", bezier: [0.33, 1, 0.68, 1], n: 9 } }, pace: 0.9, durations: { enter: 0.3 }, stagger: 0.08, entrances: { fade: 0.1, slide: 0.6, scale: 0.3 }, cuts: 9, cameraMove: 0.3, cameraDrift: 0.2, holdShare: 0.1, shot: 1.5 }, moves: [...Array(10).fill(0).map(() => ({ part: "element", kind: "travel", ease: "out-cubic", frames: 12, stops: 0 })), ...Array(6).fill(0).map(() => ({ part: "element", kind: "scale", ease: "in-cubic", frames: 8, stops: 0 }))] };
  const ui = { eases: [[0.2, 0, 0, 1]], ms: [200] };
  const k = brandKit.motionKit({ films, ui });
  assert.equal(k.source, "films");
  assert.deepEqual(k.curves, { enter: { ease: "out-cubic", bezier: [0.33, 1, 0.68, 1] } }, "a curve is its name and its bezier");
  assert.deepEqual([k.pace, k.moves, k.ui], [0.9, 20, ui]);
  assert.equal(k.mix.n, 16);
  assert.equal(k.mix.top, 0.63, "10 of the 16 moves ease the same way");
  assert.equal(k.mix.stops, 0);
  assert.equal(doctor.configProblems({ ...structuredClone(require("../config")), channel: { ...structuredClone(require("../config")).channel, brand: { motion: k } } }).filter((p) => /brand/.test(p.path) && p.level === "FAIL").length, 0, "the doctor takes what the kit builds");
  assert.deepEqual(brandKit.motionKit({ ui }), { source: "css", ui });
  assert.equal(brandKit.motionKit({}), null);
  const exp = { source: "export", curves: { exit: { ease: "in-expo", bezier: [0.7, 0, 0.84, 0] } }, pace: 1.2 };
  assert.deepEqual(brandKit.mergeMotion(exp, k).source, "films", "its own films outrank an export");
  assert.deepEqual(brandKit.mergeMotion(k, exp).curves, k.curves);
  const css = { source: "css", ui: { eases: [[0.4, 0, 0.2, 1]], ms: [100] } };
  assert.deepEqual(brandKit.mergeMotion(k, css), { ...k, ui: css.ui }, "a fresh read of the CSS alone keeps the films' curves and takes the CSS's UI");
  assert.deepEqual(brandKit.mergeMotion(css, exp), { ...exp, ui: css.ui });
  assert.equal(brandKit.mergeMotion({}, null), null);
  assert.deepEqual(brandKit.mergeMotion(undefined, css), css);
});

test("motionOf: the owner's films first, a film that cannot be had is said and the rest are measured, the temp folder is gone; no film at all is said", async () => {
  const dir = tmp("motionof"), notes = [], seen = [];
  const have = async (src, d, i) => { if (/private/.test(src)) throw new Error("it is private"); seen.push(src); const f = path.join(d, `film-${i}.mp4`); fs.writeFileSync(f, "x"); return f; };
  const measure = (files) => { assert.ok(files.every((f) => fs.existsSync(f)), "the films are on disk while they are measured"); return { language: { films: files.length, seconds: 30, moves: 12, curves: { enter: { ease: "out-quart", bezier: [0.25, 1, 0.5, 1], n: 6 } }, pace: 1, durations: {}, stagger: 0, entrances: { fade: 0, slide: 1, scale: 0 }, cuts: 5, cameraMove: 0, cameraDrift: 0, holdShare: 0, shot: 2 }, moves: [] }; };
  const page = { own: { motion: { films: ["https://brand.example/og.mp4", "https://brand.example/loop.mp4", "https://brand.example/third.mp4"], ui: [{ ease: "ease", ms: 200, n: 3 }] } } };
  const m = await brandKit.motionOf({ page, links: ["https://youtu.be/private1", "https://youtu.be/ok1"], dir, notes, have, measure });
  assert.deepEqual(seen, ["https://youtu.be/ok1"], "the owner's links come first, at most 2 films in all");
  assert.ok(notes.some((n) => /youtu\.be\/private1 could not be had \(it is private\)/.test(n)), notes.join("; "));
  assert.equal(m.source, "films");
  assert.deepEqual(m.ui, { eases: [[0.25, 0.1, 0.25, 1]], ms: [200] });
  assert.deepEqual(fs.readdirSync(dir), [], "the downloaded films are removed");
  const lone = [];
  const css = await brandKit.motionOf({ page: { own: { motion: { films: [], ui: [{ ease: "ease-in-out", ms: 150, n: 2 }] } } }, dir, notes: lone, have, measure });
  assert.deepEqual(css, { source: "css", ui: { eases: [[0.42, 0, 0.58, 1]], ms: [150] } });
  assert.match(lone[0], /no film of the brand's own was found on its page/);
  const thin = [];
  const none = await brandKit.motionOf({ page, dir, notes: thin, have, measure: () => ({ why: "its films have 3 designed moves, under 8" }) });
  assert.equal(none.source, "css", "films that give no language leave the UI's CSS");
  assert.match(thin.join("; "), /its films' motion was not read: its films have 3 designed moves/);
  assert.equal(await brandKit.motionOf({ page: { own: {} }, dir, notes: [], have, measure }), null);
});

test("the capture of a brand page (read) keeps its motion, and an owner's export sent later outranks nothing it already measured from films", async () => {
  const FIX = path.join(__dirname, "fixtures", "brand");
  const raw = JSON.parse(fs.readFileSync(path.join(FIX, "coslynx.json"), "utf8"));
  const dir = path.join(tmp("readmotion"), "brand");
  const page = { ...raw.page, own: { ...raw.page.own, motion: { films: ["https://coslynx.example/reel.mp4"], ui: [{ ease: "cubic-bezier(0.4, 0, 0.2, 1)", ms: 200, n: 5 }] } }, shots: { desktop: path.join(FIX, "coslynx-hero.jpg"), mobile: null } };
  const language = { films: 1, seconds: 30, moves: 14, curves: { enter: { ease: "out-expo", bezier: [0.16, 1, 0.3, 1], n: 7 } }, pace: 0.8, durations: { enter: 0.28 }, stagger: 0.06, entrances: { fade: 0, slide: 1, scale: 0 }, cuts: 8, cameraMove: 0.2, cameraDrift: 0.1, holdShare: 0.1, shot: 1.2 };
  const read = await brandKit.read(raw.url, {
    dir, look: false, browser: async () => page, text: async (u) => raw.texts[u] || "", get: async (u) => Buffer.from(raw.files[u], "base64"),
    films: [], have: async (src, d, i) => { const f = path.join(d, `film-${i}.mp4`); fs.writeFileSync(f, "x"); return f; }, measure: () => ({ language, moves: Array(14).fill({ part: "element", kind: "travel", ease: "out-expo", frames: 8, stops: 0 }) }),
  });
  assert.equal(read.kit.motion.source, "films");
  assert.equal(read.kit.motion.curves.enter.ease, "out-expo");
  assert.deepEqual(read.kit.motion.ui, { eases: [[0.4, 0, 0.2, 1]], ms: [200] });
  assert.deepEqual(doctor.configProblems({ ...structuredClone(require("../config")), channel: { ...structuredClone(require("../config")).channel, brand: read.kit } }).filter((p) => /brand/.test(p.path) && p.level === "FAIL"), []);
  // an owner's motion export, sent as a file, becomes the kit's motion when it holds none better, and is kept as a guide file
  const exp = path.join(tmp("exportfile"), "tokens.css");
  fs.writeFileSync(exp, ":root { --ease-enter: cubic-bezier(0.22, 1, 0.36, 1); --ease-exit: cubic-bezier(0.64, 0, 0.78, 0); }");
  const up = brandKit.upload(exp, { kit: { ...read.kit, motion: undefined }, dir });
  assert.equal(up.kit.motion.source, "export");
  assert.deepEqual([up.kit.motion.curves.enter.ease, up.kit.motion.curves.exit.ease], ["out-quint", "in-quint"]);
  assert.match(up.note, /the brand's motion: enter on out-quint, exit on in-quint/);
  assert.ok(up.kit.files.some((f) => f.kind === "guide" && /tokens\.css$/.test(f.file)), "the export is kept for the film agent");
  const over = brandKit.upload(exp, { kit: read.kit, dir });
  assert.equal(over.kit.motion.source, "films", "an export never replaces curves measured from the brand's own films");
});

test("the doctor's rule for the kit's motion: a curve with a bezier off 0..1, an unknown role or source, a pace out of range, a stray key", () => {
  const bad = (motion) => doctor.configProblems({ ...structuredClone(require("../config")), channel: { ...structuredClone(require("../config")).channel, brand: { motion } } }).filter((p) => /brand/.test(p.path) && p.level === "FAIL").map((p) => p.problem || p.message || JSON.stringify(p));
  assert.deepEqual(bad({ source: "films", curves: { enter: { ease: "out-cubic", bezier: [0.33, 1, 0.68, 1] } }, pace: 0.9, ui: { eases: [[0.4, 0, 0.2, 1]], ms: [200] } }), []);
  assert.match(bad({ curves: { enter: { bezier: [1.4, 0, 0, 1] } } })[0], /motion\.curves\.enter/);
  assert.match(bad({ curves: { whoosh: { bezier: [0, 0, 1, 1] } } })[0], /motion\.curves: \{ enter, exit, move, pop \}/);
  assert.match(bad({ source: "tiktok" })[0], /motion\.source/);
  assert.match(bad({ pace: 9 })[0], /motion\.pace/);
  assert.match(bad({ colour: "red" })[0], /only source, curves/);
  assert.match(bad("fast")[0], /motion: \{ source/);
  assert.match(bad({ ui: { eases: [[0.4, 0, 0.2, 1]], ms: [0] } })[0], /motion\.ui/);
});

test("the engine's MOTION is cast from the kit: the brand's curves over the house's, its pace over every DUR; a role it has none for stays null; no MOTION in the file throws", () => {
  const look = path.join(tmp("castmotion"), "look.ts");
  const seed = fs.readFileSync(path.join(__dirname, "..", "engine/src/look.ts"), "utf8");
  fs.writeFileSync(look, seed);
  filmEngine.castMotion(look, { source: "films", curves: { enter: { ease: "out-quart", bezier: [0.25, 1, 0.5, 1] }, pop: { ease: "spring", bezier: [0.34, 1.56, 0.64, 1] } }, pace: 0.8, ui: { eases: [[0.4, 0, 0.2, 1]], ms: [200] } });
  const cast = fs.readFileSync(look, "utf8");
  assert.match(cast, /^ {2}curves: \{ enter: \[0\.25, 1, 0\.5, 1\], exit: null, move: null, pop: \[0\.34, 1\.56, 0\.64, 1\] \},$/m);
  assert.match(cast, /^ {2}pace: 0\.8,$/m);
  assert.ok(!/0\.4, 0, 0\.2, 1/.test(cast), "the UI's CSS is never cast over the film's tokens");
  assert.throws(() => filmEngine.castMotion(look, { pace: 1 }), /no MOTION to cast/, "cast twice: the file is not the seed's");
  fs.writeFileSync(look, seed);
  filmEngine.castMotion(look, { source: "export", curves: { exit: { bezier: [0.7, 0, 0.84, 0] } } });
  assert.match(fs.readFileSync(look, "utf8"), /pace: 1,/, "no pace in the kit: the house's");
  // the engine workspace takes it from the kit
  const ws = path.join(tmp("prep"), "agent-x");
  filmEngine.prepareEngine(ws, { kit: { ...brand.kit(), palette: [{ hex: "#7C3AED", role: "accent" }], motion: { source: "films", curves: { enter: { ease: "out-quart", bezier: [0.25, 1, 0.5, 1] } }, pace: 1.2 } } });
  assert.match(fs.readFileSync(path.join(ws, "src/look.ts"), "utf8"), /curves: \{ enter: \[0\.25, 1, 0\.5, 1\], exit: null, move: null, pop: null \}/);
  assert.match(fs.readFileSync(path.join(ws, "src/look.ts"), "utf8"), /split: null as [^\n]+\n {2}black: null as [^\n]+\n {2}white: null as /, "a purple kit seeds no grade: the film casts its own");
  const house = path.join(tmp("prephouse"), "agent-y");
  filmEngine.prepareEngine(house, { kit: null });
  assert.equal(fs.readFileSync(path.join(house, "src/look.ts"), "utf8"), seed, "no kit: the engine's own look, byte for byte");
});

test("THE BRAND block says how the brand moves: its curves and times from its films or its export, its UI's curves for recreated UI moves only", () => {
  const films = { source: "films", curves: { enter: { ease: "out-quart", bezier: [0.25, 1, 0.5, 1] }, exit: { ease: "in-cubic", bezier: [0.32, 0, 0.67, 0] } }, durations: { enter: 0.4, exit: 0.2 }, pace: 0.9, stagger: 0.08, ui: { eases: [[0.4, 0, 0.2, 1]], ms: [200, 300] } };
  const text = withConfig({ "channel.brand": { palette: [{ hex: "#7C3AED", role: "accent" }], motion: films } }, () => require("../lib/channel").brandBlock());
  assert.match(text, /Its motion language, measured from its own films: arrives on out-quart over 0\.4 s; leaves on in-cubic over 0\.2 s; the pace 0\.9x the house's; things follow each other 80 ms apart\./);
  assert.match(text, /The engine's EASE and DUR tokens already carry it/);
  assert.match(text, /Its site's UI moves on cubic-bezier\(0\.4, 0, 0\.2, 1\) over 200 and 300 ms: a recreated UI move \(a button press, a panel slide\) takes those, never the film's camera or its cuts/);
  const exp = withConfig({ "channel.brand": { palette: [{ hex: "#7C3AED", role: "accent" }], motion: { source: "export", curves: { enter: { bezier: [0.22, 1, 0.36, 1] } } } } }, () => require("../lib/channel").brandBlock());
  assert.match(exp, /from the motion export its owner sent: arrives on cubic-bezier\(0\.22, 1, 0\.36, 1\)/);
  const css = withConfig({ "channel.brand": { palette: [{ hex: "#7C3AED", role: "accent" }], motion: { source: "css", ui: { eases: [[0.4, 0, 0.2, 1]], ms: [200] } } } }, () => require("../lib/channel").brandBlock());
  assert.ok(!/motion language/.test(css) && /Its site's UI moves on/.test(css), "the CSS alone gives no film language");
  assert.ok(!/Its motion language|UI moves on/.test(withConfig({ "channel.brand": { palette: [{ hex: "#7C3AED", role: "accent" }] } }, () => require("../lib/channel").brandBlock())), "a kit with no motion says nothing of it");
});

const needsChrome = !hasChrome && "needs Google Chrome (the page is read in it)";
test("the page read in a real Chrome gives the brand's own films (a social card, an embed, a <video>) and the transitions its UI runs", { skip: needsChrome, timeout: 120000 }, async () => {
  const dir = fixtureTmp("brandpage");
  const page = path.join(dir, "brand.html");
  fs.writeFileSync(page, `<!doctype html><html><head><title>Brand</title>
<meta property="og:video" content="https://cdn.example.com/brand/film.mp4"><meta property="og:video:type" content="video/mp4"><meta property="og:video:width" content="1280">
<style>:root { --brand: #7c3aed } body { margin: 0; background: #0a0a0a; color: #fafafa; font: 16px sans-serif } h1 { font-size: 60px }
button { background: #7c3aed; color: #fff; width: 200px; height: 50px; border: 0; transition: transform 200ms cubic-bezier(0.2, 0, 0, 1), opacity 0.3s ease-out }
a.card { display: block; width: 220px; height: 100px; background: #222; transition: background-color 150ms ease-in-out }
.spin { width: 60px; height: 60px; background: #7c3aed; animation: turn 1s linear infinite } @keyframes turn { to { transform: rotate(360deg) } }</style></head>
<body><h1>Brand</h1><button>Go</button><a class="card" href="#">Card</a><div class="spin card"></div>
<iframe src="https://www.youtube.com/embed/abc123" width="320" height="180"></iframe><video src="https://cdn.example.com/loop.mp4" muted></video></body></html>`);
  const browser = require("../lib/captureBrowser");
  const got = await browser.brandPage(pathToFileURL(page).href, dir);
  const m = got.own.motion;
  assert.deepEqual(m.films, ["https://cdn.example.com/brand/film.mp4", "https://www.youtube.com/embed/abc123", "https://cdn.example.com/loop.mp4"], "the social card's video, the embedded film, the <video>: og:video:type and :width are no film");
  const by = Object.fromEntries(m.ui.map((u) => [`${u.ease}@${u.ms}`, u.n]));
  assert.ok(by["cubic-bezier(0.2, 0, 0, 1)@200"] >= 1 && by["ease-out@300"] >= 1 && by["ease-in-out@150"] >= 1, JSON.stringify(m.ui));
  assert.ok(m.ui.some((u) => u.ease === "linear" && u.ms === 1000), "an animation's curve too (the kit leaves linear out)");
  assert.deepEqual(brandKit.uiMotion(m.ui).eases.slice(0, 3).sort(), [[0, 0, 0.58, 1], [0.2, 0, 0, 1], [0.42, 0, 0.58, 1]].sort());
});
