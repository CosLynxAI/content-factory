require("./_env"); // isolated even when run on its own
const test = require("node:test");
const assert = require("node:assert/strict");
const fs = require("node:fs");
const path = require("node:path");

const { sectionsOf, audioJson, lyricsJson } = require("../lib/engineData");
const filmEngine = require("../lib/filmEngine");
const { measure, auditNotes, auditFilm } = require("../lib/filmCheck");

const { tmp, hasBun, hasChrome, hasEngine, waitFor, alive } = require("./_fixtures");
const span = (sections) => sections.map((s) => [s.name, s.start, s.end]);
/** Sections are contiguous from 0 to the film's end, in order, never running backwards. */
function contiguous(sections, seconds) {
  assert.equal(sections[0].start, 0, "the first section starts at 0");
  assert.equal(sections[sections.length - 1].end, seconds, "the last ends with the film");
  for (let i = 1; i < sections.length; i++) {
    assert.equal(sections[i].start, sections[i - 1].end, `${sections[i].name} starts where ${sections[i - 1].name} ends`);
    assert.ok(sections[i].start >= sections[i - 1].start, `${sections[i].name} never starts before ${sections[i - 1].name}`);
  }
}

// ---------------------------------------------------------------- sections: every script line

test("engine data: a silent scene between voiced ones gets its section, from where the speech before it ends", () => {
  // scene 2 has no voiceover (voice.js drops it from the script): the manifest has windows for 1 and 3
  const scenes = [{ scene: 1, start: 0.2, end: 2.4 }, { scene: 3, start: 5, end: 7.5 }];
  const s = sectionsOf(scenes, 3, 10);
  assert.deepEqual(span(s), [["s1", 0, 2.4], ["s2", 2.4, 5], ["s3", 5, 10]]);
  contiguous(s, 10);
});

test("engine data: silent scenes after the last voiced one are known from the storyboard's count and share the tail", () => {
  const scenes = [{ scene: 1, start: 0.1, end: 3 }, { scene: 2, start: 3.4, end: 6 }];
  const s = sectionsOf(scenes, 4, 10);
  assert.deepEqual(span(s), [["s1", 0, 3.4], ["s2", 3.4, 6], ["s3", 6, 8], ["s4", 8, 10]]);
  contiguous(s, 10);
  // without the count only the voiced scenes are known (the factory passes it: hero.js)
  assert.deepEqual(span(sectionsOf(scenes, 0, 10)), [["s1", 0, 3.4], ["s2", 3.4, 10]]);
});

test("engine data: a silent first scene starts at 0 and a run of silent scenes splits its gap evenly", () => {
  const s = sectionsOf([{ scene: 4, start: 6, end: 8 }], 5, 12);
  assert.deepEqual(span(s), [["s1", 0, 2], ["s2", 2, 4], ["s3", 4, 6], ["s4", 6, 8], ["s5", 8, 12]]);
  contiguous(s, 12);
});

test("engine data: odd manifests still give contiguous sections s1..sN (duplicates, missing starts, times past the film)", () => {
  const scenes = [
    { scene: 2, start: 4, end: 5 },
    { scene: 2, start: 9, end: 9.5 }, // a duplicate: the first window wins
    { scene: 3, start: NaN, end: 6 }, // no start: treated as silent
    { scene: 4, start: 30, end: 31 }, // past the film's end: clamped
    { scene: 0, start: 1, end: 2 }, // not a scene number
    null,
  ];
  const s = sectionsOf(scenes, 0, 12);
  assert.deepEqual(s.map((x) => x.name), ["s1", "s2", "s3", "s4"]);
  assert.equal(s[1].start, 4);
  assert.equal(s[2].start, 5, "the silent scene starts where scene 2's speech ends");
  assert.equal(s[3].start, 12);
  contiguous(s, 12);
});

test("engine data: no voice and no scenes is one section 'all'; a scene count alone spreads the scenes evenly", () => {
  assert.deepEqual(sectionsOf(null, 0, 4), [{ name: "all", start: 0, end: 4 }]);
  assert.deepEqual(sectionsOf([], undefined, 4), [{ name: "all", start: 0, end: 4 }]);
  assert.deepEqual(span(sectionsOf(null, 4, 8)), [["s1", 0, 2], ["s2", 2, 4], ["s3", 4, 6], ["s4", 6, 8]]);
});

// ---------------------------------------------------------------- audio.json and lyrics.json

test("engine data: audio.json without music or a voice file (no decoding): a 120 bpm grid, flat envelopes, every scene a section", () => {
  const voice = { words: [{ w: "Hello.", start: 0.3, end: 0.8, scene: 1 }, { w: "Bye.", start: 4.1, end: 4.6, scene: 3 }], scenes: [{ scene: 1, start: 0.3, end: 0.8 }, { scene: 3, start: 4.1, end: 4.6 }] };
  const a = audioJson({ seconds: 6, voice, sceneCount: 3 });
  assert.equal(a.bpm, 120);
  assert.equal(a.beats.length, 12);
  assert.deepEqual(a.downbeats, a.beats.filter((_, i) => i % 4 === 0));
  assert.deepEqual(span(a.sections), [["s1", 0, 0.8], ["s2", 0.8, 4.1], ["s3", 4.1, 6]]);
  assert.equal(a.vocal.length, 601);
  assert.ok(a.vocal.every((v) => v === 0), "no voice file: a flat vocal envelope");
  assert.deepEqual(a.onsets.vocal, [[0.3, 1], [4.1, 1]]);
  // (the note names a section's unit in engineData's own words; what it promises is one contiguous run of them)
  assert.match(a.notes, /sections s1\.\.sN are every [a-z ]+, contiguous/);
});

test("engine data: a music plan with no tempo or beats falls back to 120 bpm; its bars and drop are kept", () => {
  const a = audioJson({ seconds: 3, music: { track: {}, plan: { bpm: 0, beats: [], bars: [0, 2], dropAt: 1.5 } } });
  assert.equal(a.bpm, 120);
  assert.equal(a.beat_period, 0.5);
  assert.equal(a.beats.length, 6);
  assert.deepEqual(a.downbeats, [0, 2]);
  assert.equal(a.drop, 1.5);
  assert.deepEqual(a.sections, [{ name: "all", start: 0, end: 3 }]);
});

test("engine data: an unnarrated film's lines sit on the downbeats their bars reach (a track's real bars, else its tempo), never spread evenly", () => {
  const plan = { bpm: 120, beats: [], bars: [0.1, 2.12, 4.08, 6.1], dropAt: null };
  const on = audioJson({ seconds: 14, music: { track: {}, plan }, lineBeats: [8, 4, 16] });
  assert.deepEqual(on.sections, [{ name: "s1", start: 0, end: 4.08 }, { name: "s2", start: 4.08, end: 6.1 }, { name: "s3", start: 6.1, end: 14 }]);
  // no bar there (a short plan, or no music): the beats' time at the tempo
  assert.deepEqual(audioJson({ seconds: 14, lineBeats: [8, 4, 16] }).sections.map((s) => s.start), [0, 4, 6]);
  // a narrated film keeps its voice's windows
  const voice = { words: [], scenes: [{ scene: 1, start: 0.2, end: 2 }, { scene: 2, start: 2.5, end: 5 }] };
  assert.deepEqual(audioJson({ seconds: 6, voice, sceneCount: 2, lineBeats: [4, 4] }).sections.map((s) => s.start), [0, 2.5]);
});

test("engine data: lyrics never run across a scene, end at a sentence, and keep a minimum word length", () => {
  const words = [["One", 0, 0.2, 1], ["two.", 0.25, 0.25, 1], ["Three", 1, 1.3, 2], ["four", 1.35, 1.6, 3]].map(([w, start, end, scene]) => ({ w, start, end, scene }));
  const ly = lyricsJson({ words });
  assert.deepEqual(ly.lines.map((l) => [l.text, l.scene]), [["One two.", 1], ["Three", 2], ["four", 3]]);
  assert.equal(ly.lines[0].words[1].end, 0.27, "a zero-length word lasts 20 ms");
  assert.deepEqual(lyricsJson({ words: [] }), { lines: [] });
});

test("engine data: writeEngineData passes the storyboard's scene count through to audio.json", () => {
  const dir = tmp();
  filmEngine.writeEngineData(dir, { seconds: 5, sceneCount: 2, voice: { words: [], scenes: [{ scene: 1, start: 0, end: 1 }] } });
  const a = JSON.parse(fs.readFileSync(path.join(dir, "public/data/audio.json"), "utf8"));
  assert.deepEqual(span(a.sections), [["s1", 0, 1], ["s2", 1, 5]]);
  assert.deepEqual(JSON.parse(fs.readFileSync(path.join(dir, "public/data/lyrics.json"), "utf8")), { lines: [] });
});

test("the preflight refuses an ffmpeg that would lose every paid take: none on PATH, or no libx264 or soxr", () => {
  const asked = [];
  const with_ = (fails) => filmEngine.ffmpegMissing((bin, args) => { asked.push(args.join(" ")); return !fails(bin, args.join(" ")); });
  assert.equal(with_(() => false), "");
  assert.ok(asked.some((a) => /resampler=soxr/.test(a)) && asked.some((a) => /libx264/.test(a)), "it tries soxr and libx264");
  assert.match(with_((bin) => bin === "ffprobe"), /not on PATH/);
  assert.match(with_((bin, a) => /soxr/.test(a)), /soxr/);
  assert.match(with_((bin, a) => /libx264/.test(a)), /libx264/);
});

// ---------------------------------------------------------------- the engine's sources

const ENGINE = filmEngine.ENGINE_DIR;
const read = (f) => fs.readFileSync(path.join(ENGINE, f), "utf8");

test("engine sources: the export API is window.__engine, and no P(doom) HUD", () => {
  for (const f of ["src/main.ts", "src/engine/engine.ts"]) assert.doesNotMatch(read(f), /__pdoom/, f);
  assert.match(read("src/main.ts"), /window\.__engine = api/);
  assert.ok(!fs.existsSync(path.join(ENGINE, "src/engine/hud.ts")), "no hud.ts");
  assert.doesNotMatch(read("src/engine/post.ts"), /hudTex|pdoomText|hudCorruption/);
  assert.doesNotMatch(read("src/engine/engine.ts"), /caption\?:/, "TimelineEntry has no HUD caption");
  for (const f of ["src/engine/audio.ts", "src/engine/lyrics.ts"]) assert.doesNotMatch(read(f), /approx\.json/, f);
});

// (the render's network rules are proved by renders: Chrome's WebRTC and the frames' socket, below)
test("engine sources: the engine's toolchain is pinned", () => {
  const pkg = JSON.parse(read("package.json"));
  assert.ok(pkg.devDependencies.typescript, "typescript is a devDependency");
  assert.match(pkg.devDependencies["@types/bun"], /^\d+\.\d+\.\d+$/, "@types/bun is pinned");
  assert.ok(!pkg.devDependencies["@types/opentype.js"], "no 1.x types for opentype.js 2 (src/opentype.d.ts)");
});

// ---------------------------------------------------------------- ENGINE.md, the film agent's manual

test("ENGINE.md: a one-screen index of every section, no wall of text, the hook's words stated once as everywhere", () => {
  const md = read("ENGINE.md");
  const heads = [...md.matchAll(/^## (\d+)\./gm)].map((m) => m[1]);
  assert.deepEqual(heads, Array.from({ length: 14 }, (_, i) => String(i)), "sections 0-13, in order");
  const s0 = md.slice(md.indexOf("\n## 0."), md.indexOf("\n## 1."));
  const index = [...s0.matchAll(/^\| (\d+|A) \| [^|]+ \| [^|]+ \|$/gm)].map((m) => m[1]);
  assert.deepEqual(index, heads, "the index at the top of section 0 names every section, with when to read it");
  // (one bullet of 7,292 characters was a wall: every line is now a short list item, a table row or a code line)
  const longest = Math.max(...md.split("\n").map((l) => l.length));
  assert.ok(longest < 800, `the longest line is ${longest} characters`);
  assert.ok(md.includes("The hook's key words are its claim: at most 5 words taken from the hook line, never the whole spoken line. The narration is the burned-in captions' job: type that repeats a spoken sentence word for word is 'narration spelled out as a headline' (banned); key words are not."), "HOOK WORDS");
  assert.ok(md.includes("The camera keeps travelling or creeping: a hold is a beat's last 0.3-0.8 s settling, never a locked frame for a whole line."), "the camera never locks for a line");
  // the contradictions the review found are gone: no other pace, no locked frame, no kit call 'never required'
  for (const gone of ["No kit call is ever required", "then the frame locks", "holds still on purpose", "about every 1.5 s", "every ~1.5 s", "every 1-2 s", "(0.5-3 s each)", "rack focus, lock)", "kinetic type that acts out its verb"]) assert.ok(!md.includes(gone), `no "${gone}"`);
  // (the hook's seconds are lib/forms.js HOOK's: a second written here goes stale)
  assert.ok(!/by about 1\.6 s|1\.2-1\.6 s|HOOK CHECK/.test(md) && md.includes("the last by the hook's claim time (`HOOK.claim`, lib/forms.js)"), "the hook's claim timed by HOOK.claim, never a second of its own");
  assert.ok(md.trimEnd().length > 100000, "nothing was cut");
});

test("ENGINE.md: every example scene and every plate is named, in the examples' and the plates' tables", () => {
  const md = read("ENGINE.md");
  const examples = fs.readdirSync(path.join(ENGINE, "src/scenes")).filter((f) => /^example-.+\.ts$/.test(f)).map((f) => f.slice(0, -3));
  assert.ok(examples.length >= 27);
  for (const e of examples) assert.ok(md.includes(`| \`${e}\` |`), `${e} has its row`);
  const plates = md.slice(md.indexOf("**The plates**"), md.indexOf("\n## 4."));
  const files = fs.readdirSync(path.join(ENGINE, "plates")).filter((f) => f.endsWith(".jpg")).map((f) => f.slice(0, -4));
  assert.ok(files.length >= 38);
  for (const f of files) assert.ok(plates.includes(`| \`${f}\` |`), `plate ${f} has its row`);
  for (const [, name] of plates.matchAll(/^\| `([a-z0-9-]+)` \|/gm)) assert.ok(files.includes(name), `the plates' tables name ${name}, which is no plate`);
});

test("the examples time their actions with the Scene's own said(), never a copy of it", () => {
  const scene = read("src/engine/scene.ts");
  assert.match(scene, /^ {2}said\(q\?: string\): number \| undefined \{$/m, "Scene.said");
  for (const f of fs.readdirSync(path.join(ENGINE, "src/scenes")).filter((x) => /^example-.+\.ts$/.test(x))) {
    const src = read(`src/scenes/${f}`);
    assert.doesNotMatch(src, /private (word|said)(\(| = \()/, `${f} keeps no word finder of its own`);
    assert.doesNotMatch(src, /findWords\([^)]*\)\.find\(\(x\) => x\.start >= this\.ctx\.start - 0\.2/, `${f} re-rolls no said()`);
  }
});

// (on Windows bun is often an npm .cmd shim: the bun.exe it launches, as the factory runs it)
const bunBin = () => require("../lib/opus").resolveBin("bun");

test("the timeline template: its helpers anchor on words, lines and beats, scene cuts on the beat before their first word, a missing section never throws", { skip: !hasBun && "needs bun" }, () => {
  const { spawnSync } = require("node:child_process");
  // a 10 s film at 120 bpm (a beat every 0.5 s): scene 2 said from 3.4 s, scene 3 silent, scene 4 from 7.3 s
  const words = [["The", 0.3, 0.5, 1], ["river", 0.55, 0.9, 1], ["rose.", 0.95, 1.4, 1], ["Forty-six", 3.4, 3.9, 2], ["percent", 3.95, 4.4, 2], ["more", 4.45, 4.7, 2], ["homes.", 4.75, 5.2, 2], ["Build", 7.3, 7.6, 4], ["higher.", 7.65, 8.2, 4]].map(([w, start, end, scene]) => ({ w, start, end, scene }));
  const voice = { words, scenes: [{ scene: 1, start: 0.3, end: 1.4 }, { scene: 2, start: 3.4, end: 5.2 }, { scene: 4, start: 7.3, end: 8.2 }] };
  const audio = audioJson({ seconds: 10, voice, sceneCount: 4 });
  assert.deepEqual(span(audio.sections), [["s1", 0, 3.4], ["s2", 3.4, 5.2], ["s3", 5.2, 7.3], ["s4", 7.3, 10]]);
  const dir = tmp("timeline");
  // s3 left out: a section the data lacks
  fs.writeFileSync(path.join(dir, "audio.json"), JSON.stringify({ ...audio, sections: audio.sections.filter((s) => s.name !== "s3") }));
  fs.writeFileSync(path.join(dir, "lyrics.json"), JSON.stringify(lyricsJson({ words })));
  // The template as the agent receives it, run under bun: Vite's module discovery (import.meta.glob) is
  // stubbed, and its empty list is returned with the helpers a timeline calls beside it.
  const code = `
    const tl = (await Bun.file('./src/timeline.ts').text())
      .replace('import.meta.glob', '((_: string) => ({}))')
      .replace('return [];', 'return Object.assign([], { sceneCut, cut, word, line, beat });');
    Bun.plugin({ name: 'timeline', setup(b) { b.onLoad({ filter: /[\\\\/]src[\\\\/]timeline\\.ts$/ }, () => ({ contents: tl, loader: 'ts' })); } });
    const { makeTimeline } = await import('./src/timeline.ts');
    const { Lyrics } = await import('./src/engine/lyrics.ts');
    const { AudioData } = await import('./src/engine/audio.ts');
    const read = (f) => JSON.parse(require('node:fs').readFileSync(require('node:path').join(process.env.TL_DIR, f), 'utf8'));
    const t = makeTimeline(new Lyrics(read('lyrics.json')), new AudioData(read('audio.json')));
    console.log(JSON.stringify({ entries: t.map((e) => [e.id, e.start, e.end]), cuts: [1, 2, 3, 4, 6].map((n) => t.sceneCut(n)), line: t.cut('percent more'), word: t.word('more'), line4: t.line(4), beat: t.beat(3) }));`;
  const r = spawnSync(bunBin(), ["-e", code], { cwd: ENGINE, env: { ...process.env, TL_DIR: dir }, encoding: "utf8", windowsHide: true, timeout: 60000 });
  assert.equal(r.status, 0, r.stderr);
  const { entries, cuts, line, word, line4, beat } = JSON.parse(r.stdout);
  assert.deepEqual(entries, [], "the template plays nothing until the edit writes its shots");
  assert.deepEqual([word, line4, beat], [4.45, 7.3, 1.5], "word() is the word as said, line() its section unsnapped, beat() the beat's second");
  assert.deepEqual(cuts, [0, 3, 7, 7, 10], "scene 1 at 0; scene 2 on the beat at or before 0.3 s ahead of its first word; a missing s3 starts with s4; past the last scene, the film's end");
  assert.equal(line, 3, "cut() finds the line by its words and cuts the same way");
  assert.match(r.stderr, /no section s3 in data\/audio\.json; scene 3 starts with s4/);
  assert.match(r.stderr, /no section s6 in data\/audio\.json; scene 6 starts at the film's end/);
});

test("the engine typechecks: every shipped scene and example compiles", { skip: !(hasBun && hasEngine) && "needs bun and the engine's install (npm run engine:install)", timeout: 180000 }, () => {
  const { spawnSync } = require("node:child_process");
  const r = spawnSync(bunBin(), ["x", "tsc", "--noEmit", "-p", "tsconfig.json"], { cwd: ENGINE, encoding: "utf8", windowsHide: true, timeout: 170000 });
  assert.equal(r.status, 0, `${r.stdout}${r.stderr}`);
});

// ---------------------------------------------------------------- the film's measurements

const frame = (w, h, f) => Uint8Array.from({ length: w * h }, (_, i) => f(i % w, Math.floor(i / w)));

test("film check: a frame too small for one tile, and an empty one, measure as nothing", () => {
  assert.deepEqual(measure(frame(4, 4, () => 0), 4, 4), { blown: 0 });
  assert.deepEqual(measure(new Uint8Array(0), 0, 0), { blown: 0 });
});

test("film check: clipped white, and dead tiles (flat, gradient-free, unchanged) read from sampled frames", () => {
  assert.deepEqual(measure(frame(108, 192, () => 3)), { blown: 0 });
  assert.equal(measure(frame(108, 192, () => 255)).blown, 1);
  // (five sampled frames of flat paper: every row dead, top and foot the whole frame)
  const { tileStats, deadTiles, deadEdges } = require("../lib/filmCheck");
  const same = Array.from({ length: 5 }, () => tileStats(frame(108, 192, () => 230)));
  assert.deepEqual(deadEdges(deadTiles(same, 2), 18, 32), { top: 1, foot: 1, left: 1, right: 1 });
  // a lit ground (a steep gradient) and a changing one are not dead; two frames are too few to call a tile unchanged
  const lit = Array.from({ length: 5 }, () => tileStats(frame(108, 192, (x) => 20 + x * 2)));
  assert.deepEqual(deadEdges(deadTiles(lit, 2), 18, 32), { top: 0, foot: 0, left: 0, right: 0 });
  const moving = Array.from({ length: 5 }, (_, i) => tileStats(frame(108, 192, () => 100 + i * 30)));
  assert.deepEqual(deadEdges(deadTiles(moving, 2), 18, 32), { top: 0, foot: 0, left: 0, right: 0 });
  assert.deepEqual(deadEdges(deadTiles(same.slice(0, 2), 1), 18, 32), { top: 0, foot: 0, left: 0, right: 0 });
  // one stray frame (a flash) does not break the rows round it
  const flash = same.map((f, i) => (i === 2 ? tileStats(frame(108, 192, () => 40)) : f));
  assert.deepEqual(deadEdges(deadTiles(flash, 1), 18, 32), { top: 1, foot: 1, left: 1, right: 1 });
  // (a picture on the right two thirds, paper on the left third: the left side is dead but for its edge, the rows are not)
  const side = Array.from({ length: 5 }, () => tileStats(frame(108, 192, (x, y) => (x < 36 ? 230 : 20 + ((x * 7 + y * 13) % 200)))));
  assert.deepEqual(deadEdges(deadTiles(side, 2), 18, 32), { top: 0, foot: 0, left: 5 / 18, right: 0 }, "the tile beside the picture carries its edge: no dead tile");
});

test("film check: notes group consecutive seconds and name the worst of each run", () => {
  const foot = { deadTop: 0, deadFoot: 0.3, blown: 0 };
  const fine = { deadTop: 0, deadFoot: 0.05, blown: 0 };
  const audit = [{ t: 0, ...fine }, { t: 1, ...foot }, { t: 2, ...foot, deadFoot: 0.4 }, { t: 3, ...fine }, { t: 4, ...fine, deadTop: 0.3 }, { t: 5, ...fine, blown: 0.3 }, { t: 6, deadTop: 0.4, deadFoot: 0.4, blown: 0 }];
  const notes = auditNotes(audit);
  assert.equal(notes.length, 2, "a margin dead on both sides is negative space round a hero, and a dead top alone is under the app's header: neither is pointed out");
  assert.match(notes[0], /^1-2 s: a dead foot, \S*FOOT \(40% of the frame's height\): flat, no gradient and unchanged/);
  assert.match(notes[1], /^5 s: 30% of the frame is clipped white/);
  assert.deepEqual(auditNotes([{ t: 0, ...fine }]), []);
  // (the whole frame: a dead top past the app's header, a dead side; both sides dead is a balanced margin)
  const whole = auditNotes([{ t: 0, ...fine, deadTop: 0.45 }, { t: 2, ...fine, deadLeft: 0.3 }, { t: 4, ...fine, deadLeft: 0.3, deadRight: 0.3 }]);
  assert.equal(whole.length, 2, whole.join("\n"));
  assert.match(whole[0], /^0 s: a dead top, \S+ \(45% of the frame's height\)/);
  assert.match(whole[1], /^2 s: a dead left side, \S+ \(30% of the frame's width\)/);
});

test("film check: a film that cannot be read refuses its audit instead of measuring nothing", () => {
  assert.throws(() => auditFilm(path.join(tmp(), "missing.mp4")), /cannot decode/);
});

// ---------------------------------------------------------------- the engine's render, run for real

/** A workspace whose only scene throws on every frame, for a film of `seconds`. */
function brokenWorkspace(seconds) {
  const ws = path.join(tmp("render"), "agent-pdoom");
  filmEngine.prepareEngine(ws);
  filmEngine.writeEngineData(ws, { seconds });
  fs.writeFileSync(path.join(ws, "src/scenes/boom.ts"), "import { Scene } from '../engine/scene';\nexport default class Boom extends Scene {\n  override render() { throw new Error('boom: this scene throws'); }\n}\n");
  const tl = path.join(ws, "src/timeline.ts");
  const edited = fs.readFileSync(tl, "utf8").replace(/return \[\];\n/, "return [E('boom', 'boom', 0, au.duration)];\n");
  assert.match(edited, /E\('boom', 'boom'/, "the timeline template still ends on its empty edit");
  fs.writeFileSync(tl, edited);
  return ws;
}
/** The TCP addresses (host:port) process `pid` listens on (netstat on Windows, lsof elsewhere). */
async function listenOn(pid) {
  const { spawnSync } = require("node:child_process");
  // (a listener is a socket of its own with no peer: some Windows builds report no state, or another state's name, for
  // a listening socket, and netstat leaves it out, so the state is never asked; a socket bound for an outgoing
  // connection has no peer either and no state on those builds, so only one that accepts a connection counts)
  if (process.platform === "win32") {
    const found = spawnSync("powershell", ["-NoProfile", "-Command", `Get-NetTCPConnection -OwningProcess ${Number(pid)} -ErrorAction SilentlyContinue | Where-Object { $_.RemotePort -eq 0 } | ForEach-Object { "$($_.LocalAddress):$($_.LocalPort)" }`], { encoding: "utf8", windowsHide: true }).stdout.split(/\r?\n/).map((l) => l.trim()).filter(Boolean);
    const accepts = (a) => new Promise((done) => {
      const host = a.slice(0, a.lastIndexOf(":"));
      const s = require("node:net").connect({ host: ["0.0.0.0", "::"].includes(host) ? "127.0.0.1" : host, port: Number(a.slice(a.lastIndexOf(":") + 1)) }, () => { s.destroy(); done(true); });
      s.on("error", () => done(false));
      s.setTimeout(2000, () => { s.destroy(); done(false); });
    });
    return (await Promise.all(found.map(async (a) => ((await accepts(a)) ? a : null)))).filter(Boolean);
  }
  return spawnSync("lsof", ["-nP", "-a", "-p", String(pid), "-iTCP", "-sTCP:LISTEN"], { encoding: "utf8" }).stdout.split("\n").slice(1).map((l) => l.trim().split(/\s+/)[8]).filter(Boolean);
}
const leftovers = (ws) => fs.readdirSync(path.join(ws, "out")).filter((f) => /^hero\.muted\.mp4|^\.render-|^\.spool-|\.part\.mp4$|^draft/.test(f));

test("the film engine's render: a scene that throws never becomes a film; a render left running is found by its pid file and stopped", { skip: !(hasBun && hasChrome && hasEngine) && "needs bun, Google Chrome, the engine's install (npm run engine:install)", timeout: 300000 }, async () => {
  const { runTree } = require("../lib/util/proc");
  const bun = require("../lib/opus").resolveBin("bun");
  const args = ["scripts/render.ts", "video", "--samples", "2", "--out", "out/hero.muted.mp4"];
  const ws = brokenWorkspace(1.5);
  const r = await runTree(bun, args, { cwd: ws, timeoutMs: 180000 });
  assert.notEqual(r.status, 0);
  assert.match(r.out, /SCENE ERRORS \(the film was not written\)[\s\S]*boom: this scene throws/);
  assert.deepEqual(leftovers(ws), [], "no film, no sidecar, no spool, no pid file");

  // a long render whose agent is gone: the factory finds it by its pid file and stops it, with its Chrome;
  // killed hard, it leaves its spool in out/ whatever its --out is, where the factory clears a killed render's leftovers
  const cleanup = require("../lib/cleanup");
  const long = brokenWorkspace(90);
  const run = runTree(bun, ["scripts/render.ts", "video", "--samples", "2", "--out", "drafts/long.mp4"], { cwd: long, timeoutMs: 240000 });
  const out = path.join(long, "out");
  const pidFile = await waitFor(() => fs.readdirSync(out).find((f) => /^\.render-\d+\.pid$/.test(f)), 60000);
  assert.ok(pidFile, "a running render writes its pid file");
  const pid = Number(fs.readFileSync(path.join(out, pidFile), "utf8"));
  assert.ok(alive(pid));
  assert.ok(await waitFor(() => fs.readdirSync(out).includes(`.spool-${pid}`), 60000), "its spool is in out/");
  // the frames' socket, the only port the render itself listens on: on the loopback only, and closed to a page
  // without this render's token
  const listening = await listenOn(pid);
  assert.equal(listening.length, 1, listening.join(" "));
  const [host, port] = [listening[0].slice(0, listening[0].lastIndexOf(":")), listening[0].slice(listening[0].lastIndexOf(":") + 1)];
  assert.equal(host, "127.0.0.1");
  for (const q of ["?w=0", "?w=0&token=x"]) assert.equal((await fetch(`http://127.0.0.1:${port}/${q}`)).status, 403, q);
  filmEngine.stopEngineServers(long);
  const ended = await run;
  assert.notEqual(ended.status, 0);
  assert.ok(await waitFor(() => !alive(pid), 15000), "the render is gone");
  assert.ok(!fs.existsSync(path.join(out, pidFile)), "its pid file with it");
  assert.ok(!fs.existsSync(path.join(long, "drafts/long.mp4")));
  assert.ok(cleanup.renderLeftovers(long).includes(path.join(out, `.spool-${pid}`)), "the spool it left is found");
  cleanup.removeRenderLeftovers(long);
  assert.deepEqual([...cleanup.renderLeftovers(long), ...fs.readdirSync(path.join(long, "drafts"))], [], "and nothing is left beside the film's own path");
});

test("the film engine's render: one worker and two write the same frames", { skip: !(hasBun && hasChrome && hasEngine && require("./_fixtures").hasFfmpeg) && "needs bun, Google Chrome, ffmpeg and the engine's install", timeout: 540000 }, async () => {
  const { runTree } = require("../lib/util/proc");
  const { ffmpegBytes } = require("../lib/util/media");
  const bun = require("../lib/opus").resolveBin("bun");
  const ws = path.join(tmp("workers"), "agent-pdoom");
  filmEngine.prepareEngine(ws);
  filmEngine.writeEngineData(ws, { seconds: 1 });
  // a picture that changes every frame: a frame out of order or drawn twice changes the film
  fs.writeFileSync(path.join(ws, "src/scenes/tick.ts"), "import type * as THREE from 'three';\nimport { Scene, type Frame } from '../engine/scene';\nimport { Layer2D } from '../engine/gl';\nimport { frameIdx } from '../engine/util';\nexport default class Tick extends Scene {\n  private layer = new Layer2D();\n  override render(f: Frame, out: THREE.WebGLRenderTarget) {\n    const n = frameIdx(f.t);\n    if (this.layer.stale(n)) { this.layer.clear('#202830'); this.layer.ctx.fillStyle = '#e8d8b0'; this.layer.ctx.fillRect(100 + n * 25, 400 + (n % 7) * 60, 220, 220); this.layer.upload(); }\n    this.ctx.comp.draw(this.ctx.renderer, this.layer.texture, out);\n  }\n}\n");
  const tl = path.join(ws, "src/timeline.ts");
  fs.writeFileSync(tl, fs.readFileSync(tl, "utf8").replace(/return \[\];\n/, "return [E('tick', 'tick', 0, au.duration)];\n"));
  // (lossless, chunks of 4: the two pages take turns over 30 frames, and a frame that differs shows in its hash)
  const hashes = [];
  for (const workers of ["1", "2"]) {
    const out = `out/w${workers}.mp4`;
    const r = await runTree(bun, ["scripts/render.ts", "video", "--samples", "1", "--workers", workers, "--chunk", "4", "--crf", "0", "--preset", "ultrafast", "--out", out], { cwd: ws, timeoutMs: 240000 });
    assert.equal(r.status, 0, r.out.slice(-2000));
    assert.match(r.out, new RegExp(`30 frames in [\\d.]+s, ${workers} workers`));
    hashes.push(String(ffmpegBytes(["-i", path.join(ws, out), "-f", "framemd5", "-"])).split("\n").filter((l) => l && !l.startsWith("#")).map((l) => l.split(",").pop().trim()));
  }
  assert.equal(hashes[0].length, 30);
  assert.deepEqual(hashes[1], hashes[0]);
  assert.equal(new Set(hashes[0]).size, 30, "every frame its own picture");
});

test("the film engine's render: a long footage render fetches past Chrome's 2 GB blob storage (each frame's bytes freed)", { skip: !(hasBun && hasChrome && hasEngine && require("./_fixtures").hasFfmpeg) && "needs bun, Google Chrome, ffmpeg and the engine's install", timeout: 540000 }, async () => {
  const { runTree } = require("../lib/util/proc");
  const zlib = require("node:zlib");
  const ws = path.join(tmp("longclip"), "agent-pdoom");
  filmEngine.prepareEngine(ws);
  filmEngine.writeEngineData(ws, { seconds: 7 });
  // 4 noise PNGs of 25 MB (stored, incompressible) under 200 names (hard links): one page fetches 5 GB, over twice
  // the blob storage a response.blob() per frame filled at about frame 85, "Failed to fetch"
  const clip = path.join(ws, "public/media/long"), w = 2160, h = 3840;
  fs.mkdirSync(clip, { recursive: true });
  const chunk = (type, data) => { const len = Buffer.alloc(4), sum = Buffer.alloc(4), td = Buffer.concat([Buffer.from(type), data]); len.writeUInt32BE(data.length); sum.writeUInt32BE(zlib.crc32(td)); return Buffer.concat([len, td, sum]); };
  const ihdr = Buffer.alloc(13);
  ihdr.writeUInt32BE(w, 0); ihdr.writeUInt32BE(h, 4); ihdr[8] = 8; ihdr[9] = 2;
  for (let i = 0; i < 4; i++) {
    const raw = require("node:crypto").randomBytes((w * 3 + 1) * h);
    for (let y = 0; y < h; y++) raw[y * (w * 3 + 1)] = 0;
    fs.writeFileSync(path.join(clip, `src${i}.bin`), Buffer.concat([Buffer.from([137, 80, 78, 71, 13, 10, 26, 10]), chunk("IHDR", ihdr), chunk("IDAT", zlib.deflateSync(raw, { level: 0 })), chunk("IEND", Buffer.alloc(0))]));
  }
  for (let k = 0; k < 200; k++) fs.linkSync(path.join(clip, `src${k % 4}.bin`), path.join(clip, `${String(k + 1).padStart(4, "0")}.png`));
  fs.writeFileSync(path.join(ws, "src/scenes/long.ts"), "import type * as THREE from 'three';\nimport { Scene, type Frame } from '../engine/scene';\nimport { Footage, drawMedia } from '../engine/media';\nexport default class Long extends Scene {\n  private clip!: Footage;\n  override async init() { this.clip = await Footage.load('media/long'); }\n  override prepare(t: number) { return this.clip.prepare(t - this.ctx.start); }\n  override render(f: Frame, out: THREE.WebGLRenderTarget) { drawMedia(this.ctx.renderer, out, this.clip.at(f.lt)); }\n}\n");
  const tl = path.join(ws, "src/timeline.ts");
  fs.writeFileSync(tl, fs.readFileSync(tl, "utf8").replace(/return \[\];\n/, "return [E('long', 'long', 0, au.duration)];\n"));
  const r = await runTree(require("../lib/opus").resolveBin("bun"), ["scripts/render.ts", "video", "--to", String(200 / 30), "--samples", "1", "--workers", "1", "--scale", "0.25", "--preset", "ultrafast", "--out", "out/long.mp4"], { cwd: ws, timeoutMs: 480000 });
  assert.equal(r.status, 0, String(r.out).slice(-2000));
  assert.match(r.out, /200 frames in [\d.]+s, 1 workers/);
});

test("film check: characters set in a face without their glyph are a note a scene and face, timed by its entry", () => {
  const { glyphNotes } = require("../lib/filmCheck");
  const notes = glyphNotes({ timeline: [{ id: "cause", start: 2.4, end: 5.1 }], glyphGaps: [{ scene: "cause", family: "Anybody-1000-700", chars: "→Ж" }, { scene: "gone", family: "Anton", chars: "中" }, { scene: "x", family: "Anton", chars: "" }, null] });
  assert.deepEqual(notes, [
    '2-6 s: [cause] sets "→" "Ж" in Anybody-1000-700, which has no glyph for them, nor has any script face it falls back to: the browser draws them in its default face; set them in a face of the library that has them, or write the words without them',
    '[gone] sets "中" in Anton, which has no glyph for it, nor has any script face it falls back to: the browser draws it in its default face; set it in a face of the library that has it, or write the words without it',
  ]);
  assert.deepEqual(glyphNotes({}), []);
  assert.equal(glyphNotes({ glyphGaps: Array.from({ length: 9 }, (_, i) => ({ scene: `s${i}`, family: "Anton", chars: "Ж" })) }).length, 7, "six notes plus the remainder count");
});

test("the film engine's render: the characters a scene draws that neither its face nor a script fallback has are in the sidecar", { skip: !(hasBun && hasChrome && hasEngine) && "needs bun, Google Chrome and the engine's install", timeout: 180000 }, async () => {
  const { runTree } = require("../lib/util/proc");
  const bun = require("../lib/opus").resolveBin("bun");
  const ws = path.join(tmp("glyphs"), "agent-pdoom");
  filmEngine.prepareEngine(ws);
  filmEngine.writeEngineData(ws, { seconds: 1 });
  // (Anybody has no arrow and no Cyrillic, Anton no Cyrillic: the script faces draw them; no face of the library has the rune)
  fs.writeFileSync(path.join(ws, "src/scenes/words.ts"), "// params: { size?: number (its type's px) }\nimport type * as THREE from 'three';\nimport { Scene, type Frame } from '../engine/scene';\nimport { Layer2D } from '../engine/gl';\nimport { font } from '../engine/type';\nexport default class Words extends Scene {\n  private layer = new Layer2D();\n  override render(f: Frame, out: THREE.WebGLRenderTarget) {\n    const c = this.layer.ctx;\n    this.layer.clear('#202830'); c.fillStyle = '#e8d8b0';\n    c.font = font('Anybody-1000-700', 80); c.fillText('Cause → Effect Ж ᚠ', 100, 600);\n    c.font = font('Anton', 80); c.fillText('Ω and Ж ᚠ', 100, 800);\n    this.layer.upload();\n    this.ctx.comp.draw(this.ctx.renderer, this.layer.texture, out);\n  }\n}\n");
  const tl = path.join(ws, "src/timeline.ts");
  fs.writeFileSync(tl, fs.readFileSync(tl, "utf8").replace(/return \[\];\n/, "return [E('words', 'words', 0, au.duration, { params: { sise: 80 } })];\n"));
  const r = await runTree(bun, ["scripts/render.ts", "video", "--to", "0.2", "--samples", "1", "--out", "out/glyphs.mp4"], { cwd: ws, timeoutMs: 120000 });
  assert.equal(r.status, 0, r.out.slice(-2000));
  const side = JSON.parse(fs.readFileSync(path.join(ws, "out/glyphs.mp4.json"), "utf8"));
  // (a params key the scene's header never names is warned in the sidecar)
  assert.deepEqual(side.params, ["timeline: entry words params sise not named in scenes/words.ts's params header: the scene never reads them, so its own sample content may show (its header names size)"]);
  assert.deepEqual(side.glyphGaps, [{ scene: "words", family: "Anybody-1000-700", chars: "ᚠ" }, { scene: "words", family: "Anton", chars: "ᚠ" }]);
});

// A tiny PNG of one colour (8-bit RGB), for a footage sequence a test writes.
function solidPng(w, h, [r, g, b]) {
  const zlib = require("node:zlib");
  const table = Array.from({ length: 256 }, (_, n) => { let c = n; for (let k = 0; k < 8; k++) c = c & 1 ? 0xedb88320 ^ (c >>> 1) : c >>> 1; return c >>> 0; });
  const crc = (buf) => { let c = 0xffffffff; for (const x of buf) c = table[(c ^ x) & 0xff] ^ (c >>> 8); return (c ^ 0xffffffff) >>> 0; };
  const chunk = (type, data) => { const len = Buffer.alloc(4), sum = Buffer.alloc(4), td = Buffer.concat([Buffer.from(type), data]); len.writeUInt32BE(data.length); sum.writeUInt32BE(crc(td)); return Buffer.concat([len, td, sum]); };
  const ihdr = Buffer.alloc(13);
  ihdr.writeUInt32BE(w, 0); ihdr.writeUInt32BE(h, 4); ihdr[8] = 8; ihdr[9] = 2;
  const row = Buffer.concat([Buffer.from([0]), Buffer.from(Array.from({ length: w }, () => [r, g, b]).flat())]);
  return Buffer.concat([Buffer.from([137, 80, 78, 71, 13, 10, 26, 10]), chunk("IHDR", ihdr), chunk("IDAT", zlib.deflateSync(Buffer.concat(Array(h).fill(row)))), chunk("IEND", Buffer.alloc(0))]);
}

test("the film engine's render: type falls back per glyph run to the script faces, Anybody moves smoothly, overlays keep true alpha and a still never shows a neighbour frame", { skip: !(hasBun && hasChrome && hasEngine && require("./_fixtures").hasFfmpeg) && "needs bun, Google Chrome, ffmpeg and the engine's install", timeout: 240000 }, async () => {
  const { runTree } = require("../lib/util/proc");
  const { spawnSync } = require("node:child_process");
  const ws = path.join(tmp("probe"), "agent-pdoom");
  filmEngine.prepareEngine(ws);
  filmEngine.writeEngineData(ws, { seconds: 1 });
  // a clip of 10 frames, frame k red k * 25: frame 6 (0.2 s) is red 150, its neighbours 125 and 175, frame 0 black
  const clip = path.join(ws, "public/media/clip");
  fs.mkdirSync(clip, { recursive: true });
  for (let k = 0; k < 10; k++) fs.writeFileSync(path.join(clip, `${String(k + 1).padStart(4, "0")}.png`), solidPng(16, 16, [k * 25, 0, 0]));
  fs.writeFileSync(path.join(ws, "src/scenes/probe.ts"), `import * as THREE from 'three';
import { Scene, type Frame } from '../engine/scene';
import { font, F, faceFor, missingGlyphs, textPathCommands } from '../engine/type';
import { Footage, drawMedia, canvasMedia } from '../engine/media';

const canvas = (w: number, h: number) => { const cv = document.createElement('canvas'); cv.width = w; cv.height = h; return cv.getContext('2d', { willReadFrequently: true })!; };
const ink = (fam: string, s: string) => { const c = canvas(500, 200); c.font = font(fam, 90); c.fillStyle = '#fff'; c.fillText(s, 20, 140); return c.getImageData(0, 0, 500, 200).data.join(); };
const width = (fam: string, s: string) => { const c = canvas(1, 1); c.font = font(fam, 90); return c.measureText(s).width; };
const span = (fam: string) => { const xs = textPathCommands('O', fam, 200).flatMap((k) => ('x' in k ? [k.x] : [])); return Math.max(...xs) - Math.min(...xs); };

export default class Probe extends Scene {
  private clip!: Footage;
  override async init() {
    const out: Record<string, unknown> = {}, A = 'Anybody-1000-700', chars = [...'Жनعשกあ这한'];
    out.faces = chars.map((ch) => faceFor(A, ch));
    out.antonCyrillic = faceFor('Anton', 'Ж');
    out.sameInk = chars.filter((ch) => ink(A, ch) !== ink(faceFor(A, ch), ch));
    out.mixed = width(A, 'Hi Жизнь') - width(A, 'Hi ') - width(faceFor(A, 'Ж'), 'Жизнь');
    out.gaps = [missingGlyphs(A, 'Hi Жᚠ'), missingGlyphs(A, 'Hi Жᚠ', true)];
    out.widths = [80, 80.5, 81, 100].map((w) => width(F.grotesk(w, 700), 'Stretch'));
    out.weightMoves = ink(F.grotesk(100, 650), 'Weight') !== ink(F.grotesk(100, 655), 'Weight');
    out.outline = [span(F.grotesk(62, 900)), span(F.grotesk(125, 900))];
    // a white at alpha 0.5 over a clear, a half and an opaque grey target, in each blend: the raw bytes it leaves
    const r = this.ctx.renderer, rt = new THREE.WebGLRenderTarget(2, 2), cv = document.createElement('canvas');
    cv.width = cv.height = 2;
    const g = cv.getContext('2d')!; g.fillStyle = 'rgba(255,255,255,0.5)'; g.fillRect(0, 0, 2, 2);
    const m = await canvasMedia(cv), px = new Uint8Array(16), keepA = r.getClearAlpha(), keepC = r.getClearColor(new THREE.Color());
    const blends: Record<string, number[][]> = {};
    for (const blend of ['screen', 'add', 'multiply'] as const) {
      blends[blend] = [0, 0.5, 1].map((a) => {
        r.setRenderTarget(rt); r.setClearColor(new THREE.Color().setRGB(0.5, 0.5, 0.5, THREE.LinearSRGBColorSpace), a); r.clear();
        drawMedia(r, rt, m, { blend });
        r.readRenderTargetPixels(rt, 0, 0, 2, 2, px);
        return [...px.slice(0, 4)];
      });
    }
    out.blend = blends;
    r.setClearColor(keepC, keepA); r.setRenderTarget(null);
    console.error('probe: ' + JSON.stringify(out));
    this.clip = await Footage.load('media/clip');
  }
  // (only clip time 0, whatever t is: the render must load the frame it was not given, never show a neighbour)
  override prepare() { return this.clip.prepare(0); }
  override render(f: Frame, out: THREE.WebGLRenderTarget) { drawMedia(this.ctx.renderer, out, this.clip.at(f.lt)); }
}
`);
  const tl = path.join(ws, "src/timeline.ts");
  fs.writeFileSync(tl, fs.readFileSync(tl, "utf8").replace(/return \[\];\n/, "return [E('probe', 'probe', 0, au.duration)];\n"));
  const r = await runTree(require("../lib/opus").resolveBin("bun"), ["scripts/render.ts", "stills", "--t", "0.2", "--raw", "--scale", "0.25", "--out", "out/check"], { cwd: ws, timeoutMs: 180000 });
  assert.equal(r.status, 0, String(r.out).slice(-2000));
  const p = JSON.parse(/probe: (\{.*\})/.exec(r.out)[1]);

  // every script draws in its own face, glyph for glyph as that face draws it, and a mixed line measures as its runs
  assert.deepEqual(p.faces, ["Tektur-1000-700", "Sarpanch-700", "ReemKufi-700", "SecularOne", "ChakraPetch-700", "DelaGothicOne", "ZCOOLQingKeHuangYou", "BlackHanSans"]);
  assert.equal(p.antonCyrillic, "Tektur-1000-900", "a heavy face falls back at its own weight");
  assert.deepEqual(p.sameInk, [], "the fallback draws each script's glyph as its own face does");
  assert.ok(Math.abs(p.mixed) < 0.5, `a mixed line measures as its runs (${p.mixed})`);
  assert.deepEqual(p.gaps, [["Ж", "ᚠ"], ["ᚠ"]], "only what no face has is a gap");
  // Anybody's width moves by small steps (the static cuts jumped 12.5 points at once), and its weight by 5
  const [w80, w805, w81, w100] = p.widths;
  assert.ok(w80 < w805 && w805 < w81 && w81 < w100, `width grows with the axis: ${p.widths}`);
  assert.ok(w81 - w80 < w80 * 0.02, `a half-point step is a small step: ${p.widths}`);
  assert.ok(p.weightMoves, "650 and 655 differ");
  assert.ok(p.outline[1] > p.outline[0] * 1.3, `the outline takes the instance: ${p.outline}`);
  // true alpha: W3C compositing of a white at alpha 0.5 over grey (straight 0.5) at alpha 0, 0.5 and 1, as premultiplied bytes
  const as = 128 / 255, cs = as;
  const want = { screen: (cb, ab) => cs + cb - cs * cb, add: (cb, ab) => cs + cb, multiply: (cb, ab) => cs * (1 - ab) + cb * (1 - as) + cs * cb };
  for (const [blend, rows] of Object.entries(p.blend)) rows.forEach((got, i) => {
    const ab = [0, 0.5, 1][i], cb = 0.5 * ab, c = Math.min(1, want[blend](cb, ab)), a = as + ab - as * ab;
    const exp = [c, c, c, a].map((x) => Math.round(x * 255));
    assert.ok(got.every((v, k) => Math.abs(v - exp[k]) <= 2), `${blend} over alpha ${ab}: ${got}, want ${exp}`);
  });
  // the still at 0.2 s is frame 6 (red 150), never the prepared frame 0 nor a neighbour
  const still = fs.readdirSync(path.join(ws, "out/check")).find((f) => f.endsWith(".png"));
  const raw = spawnSync("ffmpeg", ["-v", "error", "-i", path.join(ws, "out/check", still), "-f", "rawvideo", "-pix_fmt", "rgb24", "-"], { maxBuffer: 1 << 26 }).stdout;
  const mid = Math.floor(raw.length / 6) * 3;
  assert.ok(Math.abs(raw[mid] - 150) <= 8, `the still shows frame 6 (red ${raw[mid]})`);
  assert.match(r.out, /footage media\/clip: frame 6 .* was not prepared/, "and says the scene's prepare missed it");
});

test("a brand cast: the house's fixed faces become the brand's (a variable file at the width and weight asked), the axis moves in its face, a white paper is its light", { skip: !(hasBun && hasChrome && hasEngine) && "needs bun, Google Chrome and the engine's install", timeout: 240000 }, async () => {
  const { runTree } = require("../lib/util/proc");
  const brandKit = require("../lib/brandKit"), brand = require("../lib/brand");
  const base = path.join(tmp("brand-faces"), "brand"), ws = path.join(path.dirname(base), "agent-pdoom");
  fs.mkdirSync(path.join(base, "fonts"), { recursive: true });
  // (a variable display face with width and weight, a static text face: the owner's channel's pair, from the library's files)
  fs.copyFileSync(path.join(filmEngine.ENGINE_FONTS, "NotoSerifDisplay-VF.ttf"), path.join(base, "fonts", "display.ttf"));
  fs.copyFileSync(path.join(filmEngine.ENGINE_FONTS, "SchibstedGrotesk-700.ttf"), path.join(base, "fonts", "text.ttf"));
  const kit = brand.kit({ palette: [{ hex: "#7C3AED", role: "accent" }, { hex: "#0F1B3D", role: "ground" }, { hex: "#FAFAFA", role: "ink" }], faces: { display: { family: "Brand Display", file: "brand/fonts/display.ttf", weight: 800 }, text: { family: "Brand Text", file: "brand/fonts/text.ttf", weight: 700 } } });
  filmEngine.prepareEngine(ws, { kit, brandDir: base, frame: "9:16", format: null });
  filmEngine.castRoles(path.join(ws, "src/look.ts"), brandKit.cast(kit, base).type);
  filmEngine.writeEngineData(ws, { seconds: 1 });
  fs.writeFileSync(path.join(ws, "src/scenes/probe.ts"), `import { Scene } from '../engine/scene';
import { font, F, axisFamily, axisFace } from '../engine/type';
import { paperColour } from '../engine/graphics/props';
import { HEX } from '../engine/palette';

const width = (fam: string, s: string) => { const c = document.createElement('canvas').getContext('2d')!; c.font = font(fam, 90); return c.measureText(s).width; };
export default class Probe extends Scene {
  override async init() {
    const faces = { grotesk: F.grotesk(62, 900), sans: F.sans(100, 500), serif: F.serif(700), italic: F.groteskItalic(), typewriter: F.typewriter(), script: F.script(), mono: F.mono() };
    const axis = axisFamily();
    const out = { faces, axis, axisKey: axisFace(axis, { wdth: 75, wght: 800 }), narrower: width(F.grotesk(62, 900), 'Stretch') < width(F.grotesk(100, 900), 'Stretch') * 0.9, white: paperColour('white').toUpperCase(), bone: HEX.bone.toUpperCase() };
    console.error('probe: ' + JSON.stringify(out));
  }
  override render() {}
}
`);
  const tl = path.join(ws, "src/timeline.ts");
  fs.writeFileSync(tl, fs.readFileSync(tl, "utf8").replace(/return \[\];\n/, "return [E('probe', 'probe', 0, au.duration)];\n"));
  const r = await runTree(require("../lib/opus").resolveBin("bun"), ["scripts/render.ts", "stills", "--t", "0.2", "--raw", "--scale", "0.25", "--out", "out/check"], { cwd: ws, timeoutMs: 180000 });
  const p = JSON.parse(/probe: (\{.*\})/.exec(r.out)?.[1] || "null");
  assert.ok(p, String(r.out).slice(-2000));
  assert.deepEqual(p.faces, { grotesk: "Brand Display-625-900", sans: "Brand Text", serif: "Brand Display-1000-700", italic: "Brand Display-1000-800", typewriter: "Brand Text", script: "Brand Display-1000-400", mono: "CommitMono-400" }, "each fixed face is the brand's, a variable one at the instance asked (its width clamped to the file's), code keeps its mono");
  assert.ok(p.narrower, "a condensed call draws condensed in the brand's variable face");
  assert.deepEqual([p.axis, p.axisKey], ["Brand Display", "Brand Display-750-800"], "the axis moves in the brand's variable face");
  assert.equal(p.white, p.bone, "a white paper is the brand's light");
});

test("the render's Chrome reaches nothing but this machine: a scene's WebRTC sends nothing past the dead proxy", { skip: !(hasBun && hasChrome && hasEngine) && "needs bun, Google Chrome and the engine's install", timeout: 180000 }, async (t) => {
  const os = require("node:os");
  const dgram = require("node:dgram");
  // an address of this machine other than the loopback the proxy lets through: a STUN server there stands for one anywhere
  const lan = Object.values(os.networkInterfaces()).flat().find((x) => x.family === "IPv4" && !x.internal)?.address;
  if (!lan) return t.skip("no network interface but the loopback");
  const udp = dgram.createSocket("udp4");
  const got = [];
  udp.on("message", (m) => got.push(m.length));
  await new Promise((res) => udp.bind(0, lan, res));
  try {
    const ws = path.join(tmp("render-webrtc"), "agent-pdoom");
    filmEngine.prepareEngine(ws);
    filmEngine.writeEngineData(ws, { seconds: 1 });
    fs.writeFileSync(path.join(ws, "src/scenes/probe.ts"), `import { Scene } from '../engine/scene';
export default class Probe extends Scene {
  override async init() {
    const pc = new RTCPeerConnection({ iceServers: [{ urls: 'stun:${lan}:${udp.address().port}' }] });
    pc.createDataChannel('x');
    await pc.setLocalDescription(await pc.createOffer());
    await new Promise((r) => setTimeout(r, 3000));
    console.error('probe: ' + (pc.localDescription?.sdp.match(/a=candidate:/g) || []).length + ' candidates');
    pc.close();
  }
  override render() {}
}
`);
    const tl = path.join(ws, "src/timeline.ts");
    fs.writeFileSync(tl, fs.readFileSync(tl, "utf8").replace(/return \[\];\n/, "return [E('probe', 'probe', 0, au.duration)];\n"));
    const r = await require("../lib/util/proc").runTree(require("../lib/opus").resolveBin("bun"), ["scripts/render.ts", "stills", "--t", "0", "--out", "out/check"], { cwd: ws, timeoutMs: 150000 });
    assert.equal(r.status, 0, String(r.out).slice(-800));
    assert.match(r.out, /probe: 0 candidates/, "no address of this machine is offered to a peer");
    await new Promise((res) => setTimeout(res, 300));
    assert.deepEqual(got, [], `no STUN request reached ${lan}`);
  } finally {
    udp.close();
  }
});

test("Anatomy's kits: turned parts and pipes are the kit's solids, a pipe is gapped under its collar, and a machine comes apart top first and closes from the inside out", { skip: !hasBun && "needs bun" }, () => {
  const { spawnSync } = require("node:child_process");
  const code = String.raw`
import * as k from './src/engine/graphics/iso.ts';
import * as G from './src/engine/graphics/anatomy/lathe.js';
import * as tube from './src/engine/graphics/anatomy/tube.js';
const P = k.fitInto([[-80, -80, 0], [80, 80, 240]], [90, 400, 840, 760]);
const F = G.frameOf([0, 0, 0], [0, 0, 1], [1, 0, 0], [0, 1, 0]);
const dome = G.solidOf([[0, 66], [6, 66], [6, 58], [18, 58, 1], [31, 52, 1], [42, 36, 1], [49, 0]], F, P);
const ball = G.sphereOf([0, 0, 120], 10, P);
const route = G.fillet([[0, 0, 50], [0, 0, 80], [140, 0, 80], [140, 0, 30]], 18);
const total = G.pathLength(route);
const pieces = tube.tubePieces(route, 7, P, { maxLength: 14, gaps: [[60, 90]] });
const faded = G.dotsOf(F, 6, 63, 20, P, { fade: [0.04, 0.42] });
const ribs = G.ribsOf(F, 14, 46, 62, 36, P, { fade: [0.04, 0.42], seams: true });
const share = (t, i, o = {}) => k.apart(t, 1, i, o);
console.log(JSON.stringify({
  dome: { shades: dome.shades.length, filled: dome.fill.length > 100 && dome.outline.length > 100, seamless: dome.seamless },
  ball: ball.shades.length,
  total: Math.round(total),
  pieces: pieces.length, inGap: pieces.filter((p) => p.from < 89 && p.to > 61).length, wide: pieces.every((p) => p.wide), sortable: pieces.every((p) => p.mid.length === 3),
  fades: faded.some((d) => d.length === 3) && faded.some((d) => d.length === 2), ribs: Array.isArray(ribs) && ribs.every((r) => typeof r.d === 'string' && r.alpha > 0),
  before: share(0.9, 0), settled: share(2.4, 0), order: [share(1.05, 0), share(1.05, 2)],
  closing: [share(4.3, 0, { n: 3, t1: 4 }), share(4.3, 2, { n: 3, t1: 4 })], closed: share(6, 1, { n: 3, t1: 4 }),
}));`;
  const r = spawnSync(require("../lib/opus").resolveBin("bun"), ["-e", code], { cwd: path.join(__dirname, "..", "engine"), encoding: "utf8", windowsHide: true, timeout: 60000 });
  assert.equal(r.status, 0, r.stderr);
  const o = JSON.parse(r.stdout);
  assert.deepEqual(o.dome, { shades: 4, filled: true, seamless: true }, "a dome of smooth knots: four shades, smoothly shaded, as paintSolid paints any solid");
  assert.equal(o.ball, 4);
  assert.ok(o.pieces >= 10 && o.wide && o.sortable);
  assert.equal(o.inGap, 0, "no piece runs through the collar's span");
  assert.ok(o.fades, "a bolt circle fades toward the limbs (a third number, its opacity)");
  assert.ok(o.ribs);
  assert.equal(o.before, 0);
  assert.ok(Math.abs(o.settled - 1) < 0.01, "settled within about a second");
  assert.ok(o.order[0] > o.order[1], "the first assembly leads; the third leaves 70 ms later");
  assert.ok(o.closing[1] < o.closing[0], "closing, the last one out is the first one back");
  assert.ok(Math.abs(o.closed) < 0.01);
});

test("motion tokens: a whip runs slow, fast, slow and never back; a set of any size lands within half a second", { skip: !hasBun && "needs bun" }, () => {
  const { spawnSync } = require("node:child_process");
  const code = "import { EASE, STAGGER } from './src/engine/motion.ts'; const ts = Array.from({ length: 101 }, (_, i) => i / 100); console.log(JSON.stringify({ whip: ts.map((t) => EASE.whip(t)), sets: [1, 3, 8, 12, 40].map((n) => STAGGER.set(n) * n) }));";
  // (on Windows bun is often an npm .cmd shim: the bun.exe it launches, as the factory runs it)
  const r = spawnSync(require("../lib/opus").resolveBin("bun"), ["-e", code], { cwd: path.join(__dirname, "..", "engine"), encoding: "utf8", windowsHide: true, timeout: 60000 });
  assert.equal(r.status, 0, r.stderr);
  const { whip, sets } = JSON.parse(r.stdout);
  assert.equal(whip[0], 0);
  assert.equal(whip[100], 1);
  assert.ok(whip.every((v, i) => i === 0 || v >= whip[i - 1]), "never moves back");
  const speed = (a, b) => (whip[b] - whip[a]) / ((b - a) / 100);
  assert.ok(speed(0, 20) < 0.5 && speed(58, 65) > 2.5 && speed(65, 72) > 2 && speed(85, 100) < 0.5, "slow off the mark, fastest through the cut at WHIP_CUT, a long settle");
  assert.ok(sets.every((s) => s <= 0.5 + 1e-9), "every set lands within 0.5 s");
});

test("the engine's findWords in any script, under bun: a Cyrillic word, an accented one, a phrase; punctuation alone finds none", { skip: !(hasBun && hasEngine) && "needs bun and the engine's install", timeout: 120000 }, () => {
  const probe = String.raw`import { Lyrics } from './src/engine/lyrics.ts';
const l = new Lyrics({ lines: [{ text: 'x', start: 0, end: 4.2, words: [{ w: 'Привет', start: 0.2, end: 0.5 }, { w: '—', start: 0.6, end: 0.7 }, { w: 'данные,', start: 3.5, end: 3.8 }, { w: 'été', start: 3.9, end: 4 }, { w: 't', start: 4.1, end: 4.2 }] }] });
console.log(JSON.stringify(['Данные', '—', 't', 'привет данные'].map((q) => l.findWords(q).map((w) => w.start))));`;
  const r = require("child_process").spawnSync(require("../lib/opus").resolveBin("bun"), ["-e", probe], { cwd: path.join(__dirname, "..", "engine"), encoding: "utf8", windowsHide: true, timeout: 110000 });
  assert.deepEqual(JSON.parse(String(r.stdout).trim().split("\n").pop()), [[3.5], [], [4.1], [0.2]], r.stderr);
});
