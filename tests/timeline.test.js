// The timeline verb (lib/timeline.js): a voice take and the storyboard's beats made into the film's clock. Take 6's own
// take (tests/fixtures/timeline, copied from its job) is cut and compared with the timeline.json take 6 was built on.
require("./_env");
const test = require("node:test");
const assert = require("node:assert/strict");
const fs = require("node:fs");
const os = require("node:os");
const path = require("node:path");
const { spawnSync } = require("node:child_process");
const config = require("../config");
const { plan, paceOf, paceBand, tempoFor, talkOf, FPS } = require("../lib/timeline");
const { VERBS } = require("../lib/tools/verbs");

const FIX = path.join(__dirname, "fixtures", "timeline");
const voice = JSON.parse(fs.readFileSync(path.join(FIX, "voice.json"), "utf8"));
const storyboard = JSON.parse(fs.readFileSync(path.join(FIX, "storyboard.json"), "utf8"));
// (the owner's own take, in owner/: a copy of the public repo does not have it)
const TAKE6_FILE = path.join(__dirname, "..", "owner", "rework-2026-11-30", "take6", "timeline", "timeline.json");
const TAKE6 = fs.existsSync(TAKE6_FILE) ? JSON.parse(fs.readFileSync(TAKE6_FILE, "utf8")) : null;
const FACELESS = config.voice.pace.faceless;
const whole = (x) => Math.abs(x * FPS - Math.round(x * FPS)) < 1e-6;

test("timeline: take 6's own take cuts into whole-frame beats that add up to the film, its words in order, its pauses closed", () => {
  const p = plan({ voice, storyboard, band: FACELESS, tail: storyboard.tail });
  const t = p.timeline;
  assert.equal(t.fps, FPS);
  assert.deepEqual(t.beats.map((b) => b.id), ["B1", "B2", "B3", "B4", "B5", "B6"]);
  assert.equal(t.beats.reduce((s, b) => s + b.frames, 0), Math.round(t.seconds * FPS), "the beats' frames are the film's");
  assert.ok(whole(t.seconds), "the film is a whole number of frames");
  t.beats.forEach((b, i) => {
    assert.ok(whole(b.start) && whole(b.end) && Number.isInteger(b.frames), `${b.id} starts and ends on a frame`);
    assert.equal(Math.round((b.end - b.start) * FPS), b.frames);
    assert.equal(b.start, i ? t.beats[i - 1].end : 0, "each beat starts where the one before ends");
  });
  assert.equal(t.words.length, voice.words.length);
  assert.deepEqual(t.words.map((w) => w.w), voice.words.map((w) => w.w), "every word, in order");
  t.words.forEach((w, i) => {
    assert.ok(w.end >= w.start, w.w);
    if (i) assert.ok(w.start >= t.words[i - 1].end, `${w.w} starts after the word before ends`);
  });
  // (a pause is closed to the line gap stretched, but the take's five longest after a sentence (one a 10 s of read) keep their own, up to 0.6 s: its breaths)
  const gaps = t.words.slice(1).map((w, i) => [w.start - t.words[i].end, w.w]);
  assert.deepEqual(gaps.filter(([g]) => g > 0.25 / t.tempo + 0.002).map(([, w]) => w), ["Two", "Happy?", "Meta's", "Summarize", "Promise"]);
  assert.ok(Math.max(...gaps.map(([g]) => g)) <= 0.6 / t.tempo + 0.002);
  // (a cut never lands inside a word: every word sits wholly in one beat)
  for (const w of t.words) assert.ok(t.beats.some((b) => w.start >= b.start && w.end <= b.end), `${w.w} sits in one beat`);
  // lines: their beat as the storyboard names it, their times their words'
  assert.deepEqual(t.lines.map((l) => [l.id, l.beat]), storyboard.scenes.map((s) => [s.id, s.beat]));
  for (const l of t.lines) {
    const mine = t.words.filter((w) => w.line === l.id);
    assert.deepEqual([l.start, l.end], [mine[0].start, mine[mine.length - 1].end]);
    assert.doesNotMatch(l.text, /\[/, "the delivery tags are not said");
  }
  // beatFrom: "Same mistake." stays in B3, "Meta's research chief" opens B4
  const b3 = t.beats[2], same = t.words.find((w) => w.w === "Same"), metas = t.words.find((w) => w.line === "gap" && w.w === "Meta's");
  assert.ok(same.start >= b3.start && same.end <= b3.end && metas.start >= b3.end);
  assert.deepEqual(t.beats.map((b) => b.lines), [["hook"], ["fakes", "happy"], ["jokes", "gap"], ["gap", "promise"], ["tweet", "play"], ["close"]]);
  assert.equal(t.narrator, "chris");
});

test("timeline: take 6's take lands where take 6's hand-tuned timeline did (seconds, beat frames, the words of each beat)", { skip: !TAKE6 }, () => {
  const p = plan({ voice, storyboard, band: FACELESS, tail: storyboard.tail }), t = p.timeline;
  // (its five held breaths, before "Two", "Happy?", "Meta's", "Summarize" and "Promise", add about a second to take 6's hand-closed read, which held two of them)
  assert.equal(p.held, 5);
  assert.ok(Math.abs(t.seconds - p.heldSeconds - TAKE6.seconds) < 0.25, `${t.seconds} s less ${p.heldSeconds} s held against take 6's ${TAKE6.seconds} s`);
  assert.ok(Math.abs(t.tempo - TAKE6.tempo) < 0.02, `tempo ${t.tempo} against ${TAKE6.tempo}`);
  t.beats.forEach((b, i) => assert.ok(Math.abs(b.frames - TAKE6.beats[i].frames) <= 14, `${b.id}: ${b.frames} frames against take 6's ${TAKE6.beats[i].frames}`));
  const said = (tl) => tl.beats.map((b) => tl.words.filter((w) => w.start >= b.start && w.start < b.end).map((w) => w.w).join(" "));
  assert.deepEqual(said(t), said(TAKE6), "every beat says the same words as take 6's");
});

test("timeline: tempo lands the read in the middle half of the band, never past 0.9-1.12", () => {
  assert.equal(tempoFor(3.0, [3.2, 3.6]), 1.1, "slow: up to a quarter inside the floor (3.3)");
  assert.equal(tempoFor(3.4, [3.2, 3.6]), 1, "in the middle half: as read");
  assert.equal(tempoFor(3.8, [3.2, 3.6]), 0.921, "fast: down to a quarter inside the ceiling (3.5)");
  assert.equal(tempoFor(2.5, [3.2, 3.6]), 1.12, "held at the most a stretch hides");
  assert.equal(tempoFor(4.5, [3.2, 3.6]), 0.9);
  const p = plan({ voice, storyboard, band: FACELESS, tail: 1 });
  assert.ok(Math.abs(p.pace.film - p.pace.read * p.timeline.tempo) < 0.01, "the film's pace is the read's times the tempo");
  assert.ok(p.pace.film >= FACELESS[0] && p.pace.film <= FACELESS[1], `${p.pace.film} in the band`);
  // (a slower band asks a slower film of the same take)
  const camera = plan({ voice, storyboard, band: [2.6, 3.0], tail: 1 }).timeline;
  assert.ok(camera.seconds > p.timeline.seconds);
});

test("timeline: pauses close from their middle, to 0.25 s between lines and after a sentence, 0.11 s inside one, the longest before a new beat held to 0.6 s and never counted in the pace; none opens", () => {
  // line 1: "a b." with a 0.5 s pause inside; a 1 s pause to line 2 "c, d" with a 0.15 s and a 0.6 s pause after "c,"; line 3 after 0.2 s
  const words = [
    { w: "a", start: 0.5, end: 0.8, scene: 1 }, { w: "b.", start: 1.3, end: 1.6, scene: 1 },
    { w: "c,", start: 2.6, end: 2.9, scene: 2 }, { w: "d", start: 3.05, end: 3.3, scene: 2 }, { w: "e.", start: 3.9, end: 4.2, scene: 2 },
    { w: "f", start: 4.4, end: 4.7, scene: 3 },
  ];
  const sb = { scenes: [{ id: "one", beat: "A" }, { id: "two", beat: "B" }, { id: "three", beat: "B" }] };
  const p = plan({ voice: { voice: "x", words }, storyboard: sb, band: [1.5, 3.5], tail: 0.5 });
  const t = p.timeline;
  assert.equal(t.tempo, 1);
  const gap = (i) => +(t.words[i].start - t.words[i - 1].end).toFixed(3);
  assert.deepEqual([1, 2, 3, 4, 5].map(gap), [0.11, 0.6, 0.15, 0.11, 0.2], "inside a sentence 0.11, the pause before beat B held to 0.6, under 0.18 or under its keep as said");
  assert.equal(p.removed, +((0.5 - 0.11) + (1 - 0.6) + (0.6 - 0.11)).toFixed(3));
  assert.equal(p.held, 1);
  // (the held 0.35 s past a line's pause is no slower read: the pace counts it as a line's)
  assert.equal(p.pace.read, +(6 / (4.7 - 0.5 - p.removed - 0.35)).toFixed(3));
  assert.deepEqual(p.keeps[0], [0.4, 0.8 + 0.055], "the read starts 0.1 s before its first word; the first cut is in the middle of the pause");
  assert.equal(t.words[0].start, 0.1);
  // the beat B starts on a frame in the pause before "c,"
  const cut = t.beats[1].start;
  assert.ok(cut > t.words[1].end && cut < t.words[2].start && whole(cut));
  assert.equal(t.seconds, Math.round((t.words[5].end + 0.5) * FPS) / FPS);
  // paceOf: the words over the read, its pauses closed (none held: the 1 s pause closes to a line's)
  assert.equal(+paceOf(words).toFixed(4), +(6 / (4.7 - 0.5 - ((0.5 - 0.11) + (1 - 0.25) + (0.6 - 0.11)))).toFixed(4));
  assert.equal(paceOf([]), 0);
});

test("timeline: the pace band by kind; a take or a beat plan it cannot cut is refused, named", () => {
  assert.equal(paceBand({ voice: "narrated" }), config.voice.pace.faceless);
  assert.equal(paceBand({ voice: "speaker" }), config.voice.pace.camera, "a person speaking in the footage: on camera");
  const words = [{ w: "a.", start: 0, end: 0.3, scene: 1 }, { w: "b", start: 0.6, end: 0.9, scene: 2 }, { w: "c.", start: 1, end: 1.3, scene: 2 }, { w: "d", start: 1.6, end: 1.9, scene: 3 }];
  const cut = (scenes, v = {}) => plan({ voice: { words, ...v }, storyboard: { scenes }, band: FACELESS });
  const refused = (fn, re) => assert.throws(fn, (e) => e.refused && re.test(e.message));
  refused(() => cut([{ id: "x", beat: "A" }, { id: "y" }, { id: "z", beat: "B" }]), /these do not: y$/);
  refused(() => cut([{ id: "x", beat: "A" }, { id: "y", beat: "B" }, { id: "z", beat: "A" }]), /beat A comes back after B/);
  refused(() => cut([{ id: "x", beat: "hook_1" }, { id: "y", beat: "B" }, { id: "z", beat: "Film" }]), /letters, digits and dashes.*: hook_1, Film$/);
  refused(() => cut([{ id: "x", beat: "A" }, { id: "y", beat: "B", beatFrom: "zz" }, { id: "z", beat: "B" }]), /beatFrom "zz" is not one/);
  refused(() => cut([{ id: "x", beat: "A", beatFrom: "a" }, { id: "y", beat: "B" }, { id: "z", beat: "C" }]), /on the first line/);
  refused(() => cut([{ id: "x", beat: "A" }, { id: "y", beat: "A", beatFrom: "c" }, { id: "z", beat: "C" }]), /starts a new beat/);
  refused(() => cut([{ id: "x", beat: "A" }, { id: "y", beat: "B" }, { id: "z", beat: "C" }], { approximate: true }), /estimated/);
  refused(() => plan({ voice: { words: [] }, storyboard: { scenes: [] }, band: FACELESS }), /no words/);
  // beatFrom matches the word as said, punctuation and case aside
  const split = cut([{ id: "x", beat: "A" }, { id: "y", beat: "B", beatFrom: "C" }, { id: "z", beat: "B" }]).timeline;
  assert.deepEqual(split.beats.map((b) => b.lines), [["x", "y"], ["y", "z"]], "b stays in A, c. opens B");
});

test("timeline: a speaker's own read is never stretched and cuts its picture with its sound: only pauses that take 0.3 s or more out, on whole frames, its jumps named", () => {
  // "a b. c d." said by the speaker: 0.3 s inside the first sentence (a breath: kept), 0.7 s inside the second (dead air: cut)
  const words = [
    { w: "a", start: 0.1, end: 0.4, scene: 1 }, { w: "b.", start: 0.7, end: 1.0, scene: 1 },
    { w: "c", start: 1.2, end: 1.5, scene: 2 }, { w: "d.", start: 2.2, end: 2.5, scene: 2 },
  ];
  const sb = { scenes: [{ id: "one", beat: "A" }, { id: "two", beat: "B" }] };
  const voice = { voice: "clip1", provider: "speaker", aroll: "aroll.mp4", words, cuts: [{ at: 0 }, { at: 1.1 }] };
  const p = plan({ voice, storyboard: sb, band: config.voice.pace.camera, tail: 0.5 });
  const t = p.timeline;
  assert.equal(t.tempo, 1, "a filmed face plays at its own speed");
  assert.equal(+(t.words[1].start - t.words[0].end).toFixed(3), 0.3, "a breath under 0.3 s out stays: cutting it would twitch the face");
  assert.ok(Math.abs(t.words[3].start - t.words[2].end - 0.11) <= 1 / FPS, "the dead air inside a sentence closes to a word's gap, on whole frames");
  for (const [a, b] of p.keeps) assert.ok(whole(a) && whole(b), `kept ${a}-${b} on whole frames`);
  assert.equal(t.aroll.file, "media/aroll.mp4");
  assert.deepEqual(t.aroll.jumps, [1.1, 1.567], "the join of the two lines and the closed pause, film seconds");
  // (a narrator's read of the same words still closes the breath and stretches into its band)
  const narrated = plan({ voice: { voice: "x", words }, storyboard: sb, band: config.voice.pace.camera, tail: 0.5 }).timeline;
  assert.equal(narrated.aroll, undefined);
  assert.ok(narrated.words[1].start - narrated.words[0].end < 0.2);
});

test("timeline: the verb cuts the speaker's A-roll with the read, frame for frame, onto the film's clock in public/media", { timeout: 120000 }, (tt) => {
  const job = fs.mkdtempSync(path.join(os.tmpdir(), "timeline-aroll-")), ws = path.join(job, "agent-pdoom");
  tt.after(() => fs.rmSync(job, { recursive: true, force: true }));
  fs.mkdirSync(ws);
  // (a 3 s picture whose frame n is lit 16 + 2n: each output frame says which source frame it is; a tone for the read)
  const aroll = path.join(job, "aroll.mp4");
  const ff = (args) => assert.equal(spawnSync("ffmpeg", ["-hide_banner", "-loglevel", "error", "-y", ...args], { windowsHide: true }).status, 0);
  ff(["-f", "lavfi", "-i", "color=c=black:s=32x32:r=30:d=3,format=yuv420p,geq=lum='16+2*N':cb=128:cr=128", "-c:v", "libx264", "-qp", "0", aroll]);
  ff(["-f", "lavfi", "-i", "sine=frequency=220:duration=3", "-ar", "48000", "-ac", "1", path.join(job, "voice.wav")]);
  const words = [{ w: "One", start: 0.1, end: 0.5, scene: 1 }, { w: "two.", start: 1.5, end: 2, scene: 1 }];
  fs.writeFileSync(path.join(job, "voice.json"), JSON.stringify({ voice: "clip1", provider: "speaker", aroll, approximate: false, cuts: [{ at: 0 }], scenes: [{ scene: 1, text: "One two." }], words }));
  fs.writeFileSync(path.join(job, "storyboard.json"), JSON.stringify({ tail: 0.4, scenes: [{ id: "a", voiceover: "One two.", beat: "B1" }] }));
  fs.writeFileSync(path.join(job, "brief.json"), JSON.stringify({ form: "explainer" }));
  const { text: said, code } = VERBS.timeline.run([], { ws });
  assert.equal(code, 0, said);
  assert.match(said, /speaker's own read: never stretched/);
  assert.doesNotMatch(said, /PACE:/, "an owner's recording is never asked to be taken again");
  const t = JSON.parse(fs.readFileSync(path.join(ws, "timeline", "timeline.json"), "utf8"));
  const out = path.join(ws, "public", t.aroll.file);
  const raw = spawnSync("ffmpeg", ["-hide_banner", "-loglevel", "error", "-i", out, "-f", "rawvideo", "-pix_fmt", "yuv420p", "-"], { windowsHide: true, maxBuffer: 1 << 22 }).stdout;
  assert.equal(raw.length / 1536, Math.round(t.seconds * FPS), "one picture frame a film frame");
  const src = Array.from({ length: raw.length / 1536 }, (_, i) => Math.round((raw[i * 1536] - 16) / 2));
  // each film frame shows the source frame its sound comes from: 0-16 (the pause cut from 0.567 s to 1.433 s), 43-63
  // (2.12 s, the read's end), then the last held through the tail
  const want = [...Array.from({ length: 17 }, (_, i) => i), ...Array.from({ length: 21 }, (_, i) => 43 + i)];
  while (want.length < src.length) want.push(63);
  assert.deepEqual(src, want);
  assert.deepEqual(t.aroll.jumps, [0.567]);
});

test("talkOf: how the script talks, a report: sentence lengths, negations, the voice's onset and first number, never a refusal", () => {
  const lines = [{ text: "[warm] Meta shipped it first. It was gone in 3 days." }, { text: "Nobody noticed, so the next lab didn't wait a single week before it shipped one of its own to everyone." }];
  const words = [{ w: "Meta", start: 0.08 }, { w: "shipped", start: 0.4 }, { w: "3", start: 2.1 }];
  assert.deepEqual(talkOf(lines, words, 1), { sentences: [4, 6, 20], median: 6, spread: 7.1, long: 1, negations: 1, onset: 0.08, firstNumber: 2.1, tail: 1 });
  assert.equal(talkOf([{ text: "No number here." }], [{ w: "No", start: 0.1 }], 0.4).firstNumber, null);
});

test("timeline: the verb writes timeline.json and a guide.wav exactly the film's length, beside a job's take", (tt) => {
  const job = fs.mkdtempSync(path.join(os.tmpdir(), "timeline-")), ws = path.join(job, "agent-pdoom");
  tt.after(() => fs.rmSync(job, { recursive: true, force: true }));
  fs.mkdirSync(ws);
  // (a 3 s tone stands for the read: three words, a 1 s pause between the lines)
  const words = [{ w: "One", start: 0.2, end: 0.6, scene: 1 }, { w: "two.", start: 0.65, end: 1, scene: 1 }, { w: "Three.", start: 2, end: 2.5, scene: 2 }];
  fs.writeFileSync(path.join(job, "voice.json"), JSON.stringify({ voice: "x", approximate: false, scenes: [{ scene: 1, text: "One two." }, { scene: 2, text: "Three." }], words }));
  fs.writeFileSync(path.join(job, "storyboard.json"), JSON.stringify({ tail: 0.4, scenes: [{ id: "a", voiceover: "One two.", beat: "B1" }, { id: "b", voiceover: "[warm] Three.", beat: "B2" }] }));
  fs.writeFileSync(path.join(job, "brief.json"), JSON.stringify({ form: "explainer" }));
  const tone = spawnSync("ffmpeg", ["-hide_banner", "-loglevel", "error", "-y", "-f", "lavfi", "-i", "sine=frequency=220:duration=3", "-ar", "48000", "-ac", "1", path.join(job, "voice.wav")], { windowsHide: true });
  assert.equal(tone.status, 0);
  // (through the verb as a session runs it: node run.js timeline, its module run as a command in the workspace)
  const { text: said, code } = VERBS.timeline.run([], { ws });
  assert.equal(code, 0, said);
  const t = JSON.parse(fs.readFileSync(path.join(ws, "timeline", "timeline.json"), "utf8"));
  assert.match(said, /^timeline\/timeline\.json, timeline\/guide\.wav: /);
  assert.match(said, /\nB2 /);
  assert.match(said, /\ntalk \(a report, never a refusal\): median /);
  assert.deepEqual(t.talk.sentences, [2, 1]);
  const probe = spawnSync("ffprobe", ["-v", "error", "-show_entries", "format=duration", "-of", "csv=p=0", path.join(ws, "timeline", "guide.wav")], { encoding: "utf8", windowsHide: true });
  assert.ok(Math.abs(Number(probe.stdout) - t.seconds) < 0.002, `guide.wav ${probe.stdout.trim()} s, the film ${t.seconds} s`);
  assert.equal(t.beats.reduce((s, b) => s + b.frames, 0), Math.round(t.seconds * FPS));
  assert.deepEqual(t.lines.map((l) => [l.text, l.beat]), [["One two.", "B1"], ["Three.", "B2"]]);
  // (the job's take is read, never written)
  assert.deepEqual(JSON.parse(fs.readFileSync(path.join(job, "voice.json"), "utf8")).words, words);
});

test("timeline: the voice's stressed phrases mark their words key (the caption's .hf-cw.key), only in their own line", () => {
  const words = [
    { w: "a", start: 0.5, end: 0.8, scene: 1 }, { w: "whole", start: 0.9, end: 1.2, scene: 1 }, { w: "run.", start: 1.3, end: 1.6, scene: 1 },
    { w: "45%", start: 2.0, end: 2.4, scene: 2 }, { w: "whole", start: 2.5, end: 2.8, scene: 2 }, { w: "day.", start: 2.9, end: 3.2, scene: 2 },
  ];
  const sb = { scenes: [{ id: "one", beat: "A", perform: { stress: ["whole run"] } }, { id: "two", beat: "B", perform: { stress: ["45%", "run"] } }] };
  const t = plan({ voice: { voice: "x", words }, storyboard: sb, band: [1.5, 3.5], tail: 0.5 }).timeline;
  assert.deepEqual(t.words.filter((w) => w.key).map((w) => `${w.line}:${w.w}`), ["one:whole", "one:run.", "two:45%"]);
});
