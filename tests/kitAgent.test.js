// The kit's agent evidence and its new moves: a model's text arriving in seeded bursts (code.ts: tokenEnds,
// tokenChunks), an agent run's two clocks (agent.ts: agentRunTimes, agentClock), a waterfall's
// levels (chart.ts), a word's letters paired with the next word's (statement.ts: matchGlyphs) and a freeze
// (motion.ts: freezeTime). The pure paths run under bun against a Canvas2D stand-in.
require("./_env"); // isolated even when run on its own
const test = require("node:test");
const assert = require("node:assert/strict");
const path = require("node:path");
const { spawnSync } = require("node:child_process");

const { hasBun, hasEngine } = require("./_fixtures");

const ENGINE = path.join(__dirname, "..", "engine");
const PROBE = String.raw`
import { tokenEnds, tokenChunks } from './src/engine/graphics/code.ts';
import { agentRunTimes, agentClock, agentRun, agentProof, formatSecs } from './src/engine/graphics/agent.ts';
import { voiceWave, voicePill, transcript, talkAt, replyWords, fitReply } from './src/engine/graphics/voice.ts';
import { ringPoints, busiestBox, timecode } from './src/engine/graphics/source.ts';
import { Chart } from './src/engine/graphics/chart.ts';
import { matchGlyphs } from './src/engine/graphics/statement.ts';
import { freezeTime, rampTime } from './src/engine/motion.ts';

class Ctx {
  constructor() { this.font = '10px "x"'; this.stack = []; this.canvas = { width: 1080, height: 1920 }; }
  measureText(s) { const px = parseFloat(/([\d.]+)px/.exec(this.font)[1]); return { width: Array.from(s).length * px * 0.5, fontBoundingBoxAscent: px * 0.8, fontBoundingBoxDescent: px * 0.2 }; }
  save() {} restore() {} translate() {} scale() {} rotate() {}
  getTransform() { return { a: 1, b: 0, c: 0, d: 1, e: 0, f: 0 }; }
  fillText() {} strokeText() {} fillRect() {} strokeRect() {} stroke() {} fill() {}
  createLinearGradient() { return { addColorStop() {} }; } createRadialGradient() { return { addColorStop() {} }; } createPattern() { return null; } drawImage() {} closePath() {} arcTo() {} quadraticCurveTo() {} bezierCurveTo() {} ellipse() {}
  setTransform() {}
  beginPath() {} moveTo() {} lineTo() {} arc() {} rect() {} clip() {} setLineDash() {}
  // (as a browser: a negative radius throws)
  roundRect(x, y, w, h, r) { if (r < 0) throw new RangeError('roundRect radius ' + r); }
}
globalThis.document = { createElement: () => ({ getContext: () => new Ctx() }) };
// (the voice capsule's mic is a Lucide icon: its paths)
globalThis.Path2D = class { addPath() {} moveTo() {} lineTo() {} closePath() {} arc() {} rect() {} roundRect() {} ellipse() {} bezierCurveTo() {} quadraticCurveTo() {} arcTo() {} };
const warns = [];
console.warn = (m) => warns.push(String(m));
const r3 = (v) => Math.round(v * 1000) / 1000;
const out = {};

// ---- bursts
const text = 'The job stopped at 02:14 when the disk filled.\n\nYesterday a deploy kept logs for 90 days instead of 7.';
const a = tokenChunks(text, 2, { seed: 7 }), b = tokenChunks(text, 2, { seed: 7 }), other = tokenChunks(text, 2, { seed: 8 });
const frames = a.slice(1).map((ch, i) => Math.round((ch.at - a[i].at) * 30 * 1000) / 1000);
const para = text.indexOf('\n\n') + 2, paraIdx = a.findIndex((ch) => ch.end === para);
out.stream = {
  ends: tokenEnds('Hi 2024 ok.\nx'),
  same: JSON.stringify(a) === JSON.stringify(b), differs: JSON.stringify(a) !== JSON.stringify(other),
  first: a[0].at, last: a[a.length - 1].end, len: text.length,
  rising: a.every((ch, i) => i === 0 || (ch.at > a[i - 1].at && ch.end > a[i - 1].end)),
  whole: frames.every((f) => Number.isInteger(f)), lo: Math.min(...frames), hi: Math.max(...frames),
  paraCut: paraIdx >= 0, paraWait: paraIdx >= 0 ? frames[paraIdx] : null,
  sizes: [Math.min(...a.map((ch, i) => tokenEnds(text).filter((e) => e > (i ? a[i - 1].end : 0) && e <= ch.end).length)), Math.max(...a.map((ch, i) => tokenEnds(text).filter((e) => e > (i ? a[i - 1].end : 0) && e <= ch.end).length))],
  // a long text keeps the stated pace: about 55 tokens a second
  rate: (() => { const long = 'word '.repeat(600), ch = tokenChunks(long, 0); return Math.round(tokenEnds(long).length / ch[ch.length - 1].at); })(),
};

// ---- an agent run's clocks
const run = { prompt: 'Why did the backup fail?', plan: ['Read the log', 'Check the disk'], steps: [
  { name: 'Search logs', secs: 2.1 }, { name: 'Run command', secs: 0.2 }, { name: 'Read sources', secs: 6.4 }, { name: 'Long job', secs: 90 }], answer: 'The disk was full.' };
const T = agentRunTimes(run, 1, { compression: 3 });
const lens = T.tools.map(([x, y]) => Math.round((y - x) * 30));
const samples = []; for (let t = 0; t < T.end + 1; t += 1 / 30) samples.push(agentClock(T, t));
out.run = {
  sent: r3(T.sent), lens, thinkStarts: r3(T.think[0]),
  ordered: T.segs.every((s, i) => i === 0 || Math.abs(s.from - T.segs[i - 1].to) < 1e-9),
  // each call's row reads its real seconds as it ends, the film taking secs / 3 (12-120 frames)
  atEnds: T.tools.map(([, y], i) => r3(agentClock(T, y - 1e-9) - agentClock(T, T.tools[i][0]))),
  monotone: samples.every((v, i) => i === 0 || v >= samples[i - 1] - 1e-9),
  before: agentClock(T, 0.5), total: r3(T.total), after: r3(agentClock(T, T.end + 5)),
  planFirst: r3(T.plan[0].at - T.think[0]),
  answer: r3(T.answer[0] - T.tools[3][1]),
};
// a step pinned to its word lands on it, its seconds still real; one pinned too soon is held to 0.35 and warned of
const pinned = agentRunTimes({ ...run, steps: run.steps.map((s, i) => (i === 2 ? { ...s, at: 9 } : s)) }, 1);
const early = warns.length;
const soon = agentRunTimes({ ...run, steps: run.steps.map((s, i) => (i === 2 ? { ...s, at: 1.6 } : s)) }, 1);
out.pin = {
  lands: r3(pinned.tools[2][0]), real: r3(agentClock(pinned, pinned.tools[2][1] - 1e-9) - agentClock(pinned, pinned.tools[2][0])),
  warned: warns.slice(early).some((w) => w.includes("'Read sources' is said")), held: soon.tools[2][0] > 1.6,
};
const before = warns.length;
agentRunTimes({ prompt: 'x', steps: [{ name: 'Mystery' }], answer: 'y' }, 0);
out.noSecs = warns.slice(before).some((w) => w.includes("no real duration for 'Mystery'"));

// ---- a waterfall's levels
const chart = new Chart({ rect: [100, 400, 800, 600], y: { domain: [0, 6000] } });
const c = new Ctx();
const y = (v) => 400 + 600 - (v / 6000) * 600;
const steps = [{ label: 'Salary', value: 5000, total: true, t0: 0 }, { label: 'Tax', value: -1150, t0: 0 }, { label: 'Bonus', value: 400, t0: 0 }, { label: 'Left', value: 4250, total: true, t0: 0 }];
const wf = chart.waterfall(c, 10, steps);
const w0 = warns.length;
chart.waterfall(c, 10, steps.map((s, i) => (i === 3 ? { ...s, value: 4000 } : s)));
chart.waterfall(c, 10.04, steps.map((s, i) => (i === 3 ? { ...s, value: 4000 } : s)));
out.waterfall = {
  once: warns.slice(w0).filter((w) => w.includes('"Left" is 4000')).length,
  end: wf.end, boxes: wf.boxes.map((bx) => bx.map(r3)),
  expect: [[y(5000), y(0)], [y(5000), y(3850)], [y(4250), y(3850)], [y(4250), y(0)]].map(([t, bt]) => [r3(t), r3(bt - t)]),
  mismatch: warns.slice(w0).some((w) => w.includes('"Left" is 4000, but its steps add up to 4250')),
  building: chart.waterfall(c, 0, steps).boxes.map((bx) => r3(bx[3])),
};

// ---- small rects and many calls: nothing drawn with a negative size (a browser throws on its radius)
const thrown = (f) => { try { f(); return null; } catch (e) { return String(e.message); } };
const many = { prompt: 'Audit every service', steps: Array.from({ length: 40 }, (_, i) => ({ name: 'Check ' + i, secs: 1 + (i % 3) })), answer: 'All fine.' };
out.small = {
  trace: thrown(() => agentRun(c, [90, 250, 900, 1400], 30, 1, many, {})),
  wave: thrown(() => voiceWave(c, [0, 0, 100, 40], 2, null, { words: [[1, 3]] })),
  secs: [formatSecs(4.24), formatSecs(59.94), formatSecs(59.97), formatSecs(125.5)],
};

// ---- the proof: the call's own output at 60 px and up, the proving line marked, the page landing
const pstep = { name: 'Run command', detail: 'df -h /mnt/backups', secs: 0.8, log: ['/mnt/backups 100% 0B free'] };
const landed = agentProof(c, [40, 560, 1000], 7, 6.55, pstep, { cite: '[1]' }), long = agentProof(c, [40, 560, 1000], 7, 6.55, { name: 'x', secs: 1, log: ['a '.repeat(60).trim(), 'ok'] }, { line: 0 });
out.proof = { line: landed.line.map(r3), box: landed.box.map(r3), early: agentProof(c, [40, 560, 1000], 6.6, 6.55, pstep).box[1] > 560, before: agentProof(c, [40, 560, 1000], 6, 6.55, pstep).box[1], longLine: long.line[3], longBox: long.box[3], bare: thrown(() => agentProof(c, [40, 560, 1000], 7, 6.55, { name: 'n', secs: 1 })) };

// ---- letters paired
const brief = (from, to) => matchGlyphs(from, to).map((p) => [p.from ?? null, p.to ?? null, p.ch]);
out.glyphs = { domain: brief('rnicrosoft.com', 'microsoft.com'), gpu: brief('GPU', 'Graphics\nProcessing\nUnit').filter((p) => p[0] !== null), listen: brief('listen', 'silent') };

// ---- a freeze
const F = (t) => freezeTime(t, 2, 1.5);
const ts = []; for (let t = 0; t <= 6; t += 0.001) ts.push(F(t));
out.freeze = {
  points: [F(1.5), F(2), F(2.9), F(3.49), F(3.5 + 0.73), F(5)].map(r3),
  forward: ts.every((v, i) => i === 0 || v >= ts[i - 1] - 1e-12),
  jump: r3(Math.max(...ts.slice(1).map((v, i) => Math.abs(v - ts[i])))),
  none: [freezeTime(3, undefined, 1.5), freezeTime(3, 2, 0)],
};
// ---- a speed ramp: 0.35x for 0.8 s from 2, caught up over 0.5 s
const R = (t) => rampTime(t, 2, 0.8, 0.35, 0.5);
const rs = []; for (let t = 0; t <= 5; t += 0.001) rs.push(R(t));
const speeds = rs.slice(1).map((v, i) => (v - rs[i]) / 0.001);
out.ramp = {
  points: [R(1.5), R(2), R(2.4), R(2.8), R(3.3), R(4)].map(r3),
  forward: rs.every((v, i) => i === 0 || v >= rs[i - 1] - 1e-12),
  slow: r3(speeds[2400]), thawStart: r3(speeds[2805]), after: r3(speeds[3400]),
  freeze: [0.5, 2.2, 2.9, 3.4].map((t) => r3(rampTime(t, 2, 0.8, 0, 0.73)) === r3(freezeTime(t, 2, 0.8))),
  none: [rampTime(3, undefined, 1), rampTime(3, 2, 0), r3(rampTime(2.4, 2, 0.8, 7))],
};
// ---- a voice heard live: its envelope, the capsule and the transcript at every stage of the send
const spoken = [{ w: 'How', start: 1, end: 1.3 }, { w: 'far', start: 1.35, end: 1.6 }, { w: 'is', start: 2.4, end: 2.5 }, { w: 'it?', start: 2.55, end: 2.9 }];
out.voice = {
  env: [talkAt([[1, 2]], 0.9), talkAt([[1, 2]], 1.5), r3(talkAt([[1, 2]], 2.1)), talkAt([[1, 2]], 2.4)],
  draws: thrown(() => { for (const t of [0.5, 1.1, 1.5, 2.2, 3.1, 3.3, 3.6, 5]) { voicePill(c, [60, 1446, 960, 196], t, { words: spoken.map((w) => [w.start, w.end]), from: 0.5, send: 3.2 }); transcript(c, spoken, [90, 330, 900], t, { size: 104, send: 3.2, bubble: [990, 214], hint: 'Ask' }); } }),
  quiet: thrown(() => voicePill(c, [0, 0, 760, 196], 9, { words: [], from: 0 })),
  // the answer coming back: its words in bursts landing by 8 s, its key facts marked, the capsule speaking it
  reply: (() => { const r = replyWords('A drum lifts **tiny pins**. Each pin plucks **one tooth** of the comb.', 5, { until: 8 }); return { words: r.words.map((w) => w.w), starts: r.words.map((w) => r3(w.start)), accent: r.accent, spans: r.spans.length, loud: r.spans.filter((s) => s[2] === 1).length, speaks: thrown(() => { for (const t of [4, 5.2, 6, 8.5]) { voicePill(c, [60, 960, 960, 196], t, { words: [[1, 2]], from: 0.5, send: 3.2, reply: { at: 5, words: r.spans } }); transcript(c, r.words, [540, 700, 840], t, { size: 64, accent: r.accent, caret: 8.8 }); } }), level: r3(voicePill(c, [60, 960, 960, 196], r.spans[0][0] + 0.1, { words: [], from: 0, send: 3, reply: { at: 5, words: r.spans } })) }; })(),
  // as large as fits, whole sentences only: all of it in a tall room, its first sentence alone in a short one
  fit: [fitReply(c, 'One two three. Four five six.', 840, 1000, 84, 44), fitReply(c, 'One two three four five six seven eight. Nine ten.', 400, 120, 84, 44)],
};
// ---- the marker: a clean ring by default (its seed moves only a felt tip's jitter, asked for), that closes inside itself,
// the busiest part of a picture, the timecode
const ring = ringPoints([500, 800, 200, 150]), again = ringPoints([500, 800, 200, 150]), unjittered = ringPoints([500, 800, 200, 150], { seed: 4 });
const felt = ringPoints([500, 800, 200, 150], { jitter: 4 }), reseeded = ringPoints([500, 800, 200, 150], { jitter: 4, seed: 4 });
const rad = ([x, y]) => Math.hypot((x - 500) / 200, (y - 800) / 150);
const grid = new Float32Array(64 * 36); for (let y = 4; y < 14; y++) for (let x = 44; x < 60; x++) grid[y * 64 + x] = (x + y) % 2;
out.marker = {
  n: ring.length, same: JSON.stringify(ring) === JSON.stringify(again), clean: JSON.stringify(ring) === JSON.stringify(unjittered), differs: JSON.stringify(felt) !== JSON.stringify(reseeded),
  inside: rad(ring[ring.length - 1]) < rad(ring[0]), near: ring.every((p) => rad(p) > 0.85 && rad(p) < 1.25),
  busy: busiestBox(grid, 64, 36, 0.3, 0.42).map(r3), flat: busiestBox(new Float32Array(64 * 36), 64, 36, 0.3, 0.42).map(r3),
  code: [timecode(3.5), timecode(0), timecode(61.2)],
};
console.log(JSON.stringify(out));
`;

let probed = null;
function probe() {
  if (probed) return probed;
  const r = spawnSync(require("../lib/opus").resolveBin("bun"), ["-e", PROBE], { cwd: ENGINE, encoding: "utf8", windowsHide: true, timeout: 120000 });
  assert.equal(r.status, 0, r.stderr);
  probed = JSON.parse(String(r.stdout).trim().split("\n").pop());
  return probed;
}
const needs = { skip: !(hasBun && hasEngine) && "needs bun and the engine's install (npm run engine:install)", timeout: 150000 };

test("tokens: a run of letters, up to three digits, one other character; the spaces before ride with it; a line end its own", needs, () => {
  assert.deepEqual(probe().stream.ends, [2, 6, 7, 10, 11, 12, 13]);
});

test("bursts: seeded and the same twice, 1-6 tokens a frame-true 1-4 frames apart (stalls and paragraphs longer), to the text's end", needs, () => {
  const s = probe().stream;
  assert.equal(s.same, true);
  assert.equal(s.differs, true, "another seed, another rhythm");
  assert.equal(s.first, 2, "the first burst lands on t0");
  assert.equal(s.last, s.len);
  assert.equal(s.rising, true);
  assert.equal(s.whole, true, "every burst on a frame");
  assert.ok(s.lo >= 1 && s.hi <= 17, `gaps ${s.lo}-${s.hi} frames (1-4, a stall 4-8 more, a paragraph 2-5 more)`);
  assert.ok(s.hi > 4, "the rhythm stalls somewhere");
  assert.equal(s.paraCut, true, "a chunk ends at the blank line");
  assert.ok(s.paraWait >= 3, `the paragraph after it waits longer (${s.paraWait} frames)`);
  assert.ok(s.sizes[0] >= 1 && s.sizes[1] <= 6, `chunk sizes ${s.sizes}`);
  assert.ok(s.rate >= 45 && s.rate <= 65, `about 55 tokens a second (${s.rate})`);
});

test("agent run: each call's row reads its real seconds while the film runs it 3x faster, held to 12-120 frames; one clock, rising", needs, () => {
  const r = probe().run;
  assert.equal(r.sent, 1.47, "the bubble lands 0.47 s after t0 and the clock starts");
  assert.equal(r.thinkStarts, 1.47);
  assert.deepEqual(r.lens, [21, 12, 64, 120], "2.1 s, 0.2 s (held to 12 frames), 6.4 s, 90 s (squeezed to 120 frames) at 3x");
  assert.deepEqual(r.atEnds, [2.1, 0.2, 6.4, 90]);
  assert.equal(r.ordered, true);
  assert.equal(r.monotone, true);
  assert.equal(r.before, 0);
  assert.equal(r.after, r.total);
  assert.ok(r.total > 98.7 && r.total < 110, `the real total: the calls' seconds plus thinking and the gaps (${r.total})`);
  assert.equal(r.planFirst, 0.467, "the plan streams from 14 frames into the thinking");
  assert.equal(r.answer, 0.267, "the answer 8 frames after the last call");
});

test("agent run: a step pinned to its word starts on it, its clock still real; too soon is held and warned; no secs is warned", needs, () => {
  const p = probe().pin;
  assert.equal(p.lands, 9);
  assert.equal(p.real, 6.4);
  assert.equal(p.warned, true);
  assert.equal(p.held, true);
  assert.equal(probe().noSecs, true);
});

test("waterfall: totals stand from zero, each step hangs from the running total, the end is what is left; a wrong total warns", needs, () => {
  const w = probe().waterfall;
  assert.equal(w.end, 4250);
  assert.deepEqual(w.boxes.map((b) => [b[1], b[3]]), w.expect);
  assert.ok(w.boxes.every((b, i) => i === 0 || b[0] > w.boxes[i - 1][0]), "left to right");
  assert.equal(w.mismatch, true);
  assert.equal(w.once, 1, "warned once, not on every frame");
  assert.deepEqual(w.building, [0, 0, 0, 0], "nothing built before its word's build");
});

test("agent proof: the call's result at 60 px and up (sized to fit, 76 at most), a line too long at 60 wraps, the proving one marked; the page rises into place", needs, () => {
  const p = probe().proof;
  assert.equal(p.line[3], 96, "one row at 74 px (its 25 characters across 928 px), 1.3 lines high");
  assert.equal(p.line[0], 66);
  assert.deepEqual([p.box[0], p.box[1], p.box[2]], [40, 560, 1000], "landed where it was put, across the frame");
  assert.ok(p.early && p.before === 584, "rising from 24 px below until it lands");
  assert.ok(p.longLine >= 3 * 78 && p.longBox > p.longLine, "held at 60 px, wrapped onto rows, all of them the proving line's");
  assert.equal(p.bare, null, "a call with no log shows its command");
});

test("agent UI: forty calls' trace and a narrow wave draw nothing of negative size; seconds round to the tenth before the minute", needs, () => {
  const s = probe().small;
  assert.equal(s.trace, null);
  assert.equal(s.wave, null);
  assert.deepEqual(s.secs, ["4.2s", "59.9s", "1m 00s", "2m 05s"]);
});

test("glyph pairs: letters in order stay paired, a changed letter swaps, a leftover goes alone, twins out of order trade places", needs, () => {
  const g = probe().glyphs;
  // rnicrosoft.com: the r becomes the m, the n is left over, "icrosoft.com" keeps its letters in order
  assert.deepEqual(g.domain[0], [0, 0, "m"]);
  assert.deepEqual(g.domain.slice(1, 13).map((p) => [p[0], p[1]]), Array.from({ length: 12 }, (_, i) => [i + 2, i + 1]));
  assert.deepEqual(g.domain[13], [1, null, "n"]);
  assert.equal(g.domain.length, 14);
  // GPU: each initial travels to its word's first letter
  assert.deepEqual(g.gpu, [[0, 0, "G"], [1, 8, "P"], [2, 18, "U"]]);
  // an anagram: every letter paired with its twin, none left over
  assert.equal(g.listen.length, 6);
  assert.ok(g.listen.every((p) => p[0] !== null && p[1] !== null && "listen"[p[0]] === "silent"[p[1]]));
});

test("speed ramp: t until the word, slowed to its speed over its span, caught up over the thaw with no jolt, back on t; speed 0 is a freeze", needs, () => {
  const r = probe().ramp;
  assert.deepEqual(r.points, [1.5, 2, 2.14, 2.28, 3.3, 4]);
  assert.equal(r.forward, true);
  assert.equal(r.slow, 0.35);
  assert.ok(Math.abs(r.thawStart - 0.35) < 0.05, `the thaw starts at the slow speed (${r.thawStart})`);
  assert.equal(r.after, 1);
  assert.deepEqual(r.freeze, [true, true, true, true]);
  assert.deepEqual(r.none, [3, 3, 2.4], "no word or no span: film time; a speed over 1 is held to 1");
});

test("freeze: t until the word, held still for the hold, caught up over 0.73 s, back on t; never backwards, no jump", needs, () => {
  const f = probe().freeze;
  assert.deepEqual(f.points.slice(0, 4), [1.5, 2, 2, 2]);
  assert.equal(f.points[4], 4.23);
  assert.equal(f.points[5], 5);
  assert.equal(f.forward, true);
  // (catching up 1.5 s over 0.73 s peaks near 5x real speed: 0.005 s a ms; a jump would be the whole hold)
  assert.ok(f.jump <= 0.008, `continuous (largest step ${f.jump} per ms)`);
  assert.deepEqual(f.none, [3, 3]);
});

test("voice: the talk envelope rises over 5 frames and falls over 7; the capsule and the transcript draw at every stage of the send", needs, () => {
  const v = probe().voice;
  assert.deepEqual(v.env.slice(0, 2), [0, 1]);
  assert.ok(v.env[2] > 0 && v.env[2] < 1, `falling after the word (${v.env[2]})`);
  assert.equal(v.env[3], 0);
  assert.equal(v.draws, null);
  assert.equal(v.quiet, null);
});

test("voice: the answer comes back in the source's own terms, in bursts landing by its end, its key facts kept, the capsule speaking it, whole sentences fitted", needs, () => {
  const { reply: r, fit } = probe().voice;
  assert.deepEqual(r.words, ["A", "drum", "lifts", "tiny", "pins.", "Each", "pin", "plucks", "one", "tooth", "of", "the", "comb."]);
  assert.deepEqual(r.accent, [false, false, false, true, true, false, false, false, true, true, false, false, false]);
  assert.ok(r.starts.every((s, i) => s >= 5 && (i === 0 || s >= r.starts[i - 1])), `in order from the answer's start: ${r.starts}`);
  assert.ok(Math.abs(r.starts.at(-1) - 8) < 0.01, `its last burst lands at the end (${r.starts.at(-1)})`);
  assert.ok(r.spans >= 2 && r.loud >= 1 && r.loud < r.spans, "a burst a span, a key fact's louder");
  assert.equal(r.speaks, null);
  assert.ok(r.level > 0, "the capsule speaks the answer's bursts");
  assert.deepEqual(fit[0], { text: "One two three. Four five six.", size: 84 });
  assert.equal(fit[1].text, "One two three four five six seven eight.", "a sentence that does not fit is left out whole");
  assert.ok(fit[1].size >= 44);
});

test("marker: the ring is clean by default and seeded when jittered, a hand's (it ends inside its start, near its box), the busiest part of a picture is found, timecodes at 30 fps", needs, () => {
  const m = probe().marker;
  assert.equal(m.n, 141);
  assert.equal(m.same, true);
  assert.equal(m.clean, true, "no jitter unless a scene asks: the seed changes nothing");
  assert.equal(m.differs, true, "a jittered ring's seed moves its wobble");
  assert.equal(m.inside, true);
  assert.equal(m.near, true);
  const [x, y, w, h] = m.busy;
  assert.ok(x <= 44 / 64 && x + w >= 0.85 && y <= 4 / 36 + 0.01, `the box holds the detail (${m.busy})`);
  assert.ok(Math.abs(m.flat[0] + m.flat[2] / 2 - 0.5) < 0.05 && Math.abs(m.flat[1] + m.flat[3] / 2 - 0.5) < 0.05, `a flat picture: the middle (${m.flat})`);
  assert.deepEqual(m.code, ["00:00:03:15", "00:00:00:00", "00:01:01:06"]);
});
