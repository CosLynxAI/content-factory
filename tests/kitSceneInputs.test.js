// Scenes refuse what they cannot draw truthfully: example-charts's waterfall throws for a first or last row that is not a total.
// The example scenes' low-severity input gaps: a half-given brief throws, an unsaid or out-of-order word warns with its path.
require("./_env"); // isolated even when run on its own
const test = require("node:test");
const assert = require("node:assert/strict");
const path = require("node:path");
const { spawnSync } = require("node:child_process");
const { hasBun, hasEngine } = require("./_fixtures");

const ENGINE = path.join(__dirname, "..", "engine");
const PROBE = String.raw`
const ctx2 = new Proxy({ font: '', measureText: (s) => ({ width: s.length * 10, fontBoundingBoxAscent: 8, fontBoundingBoxDescent: 2 }), getTransform: () => ({ a: 1, b: 0, c: 0, d: 1, e: 0, f: 0 }), createLinearGradient: () => ({ addColorStop() {} }), createRadialGradient: () => ({ addColorStop() {} }) },
  { get: (t, k) => (k in t ? t[k] : () => {}), set: (t, k, v) => ((t[k] = v), true) });
globalThis.document = { createElement: () => ({ getContext: () => ctx2, width: 1080, height: 1920 }) };
const W = [];
console.warn = (...a) => { W.push(a.join(' ')); };
const { default: Chart } = await import('./src/scenes/example-charts.ts');
const out = {};
const build = async (waterfall) => { try { await new Chart({ params: { waterfall }, start: 0, end: 6, lyrics: { words: [], findWords: () => [] } }).init(); return 'built'; } catch (e) { return String(e.message); } };
const s = (label, value, total) => ({ label, value, ...(total ? { total: true } : {}) });
out.good = await build([s('Start', 100, true), s('Fees', -30), s('End', 70, true)]);
out.noLast = await build([s('Start', 100, true), s('Fees', -30), s('End', 70)]);
out.noFirst = await build([s('Start', 100), s('Fees', -30), s('End', 70, true)]);
// a scene built on a stub context: said maps a word to its time, words are the narration its init reads
const scene = async (name, params, said = {}, words = []) => {
  const { default: Cls } = await import('./src/scenes/example-' + name + '.ts');
  const s = new Cls({ params, start: 0, end: 6, lyrics: { words, findWords: (q) => (q in said ? [{ w: q, start: said[q], end: said[q] + 0.2 }] : []) }, renderer: {}, comp: {} });
  W.length = 0;
  try { await s.init(); return { err: null, warns: [...W] }; } catch (e) { return { err: String(e.message), warns: [...W] }; }
};
const { checkParts } = await import('./src/engine/graphics/ink.ts');
W.length = 0; checkParts('x', [{ rect: [0, 0, 1, 1] }, { rect: [0, 0, 1, 1] }, { rect: [0, 0, 1, 1] }]); out.fewParts = [...W];
try { checkParts('x', Array.from({ length: 8 }, (_, i) => ({ rect: [0, 0, 1, 1], ...(i === 2 ? { hero: 'false' } : {}) }))); out.heroString = 'ok'; } catch (e) { out.heroString = String(e.message); }
out.half = {
  flows: (await scene('flows', { nodes: [{ id: 'a' }] })).err,
  network: (await scene('network', { nodes: [{ id: 'a' }] })).err,
  morph: (await scene('morph', { beats: [0.1, 0.2, 0.3, 0.4, 0.5, 0.6] })).err,
  voice: (await scene('voice', { untilWord: 'gone' })).err,
  typecraft: (await scene('typecraft', { technique: 'behind' })).err,
  sticker: (await scene('sticker', { logo: 'media/no-such-logo.png' })).err,
};
out.field = (await scene('field', { loadWord: 'load', probeWord: 'probe' }, { load: 3, probe: 1 })).warns;
out.voice = (await scene('voice', { answer: 'Yes.' }, {}, [{ w: 'hi', start: 0.2, end: 0.5 }, { w: 'there', start: 3.9, end: 5.4 }])).warns;
// a scene built (its init run inside the try: a constructor can refuse too) and handed back, to read what it settled on
const built = async (name, params, said = {}) => {
  const { default: Cls } = await import('./src/scenes/example-' + name + '.ts');
  W.length = 0;
  try {
    const sc = new Cls({ params, start: 0, end: 6, lyrics: { words: [], findWords: (q) => (q in said ? [{ w: q, start: said[q], end: said[q] + 0.2 }] : []) }, renderer: {}, comp: {} });
    await sc.init();
    return { sc, err: null, warns: [...W] };
  } catch (e) { return { sc: null, err: String(e.message), warns: [...W] }; }
};
const bar = (label, value, more = {}) => ({ label, value, ...more });
const dom = (r) => ({ err: r.err, domain: r.sc?.chart.o.y.domain });
out.chart = {
  pos: dom(await built('charts', { bars: [bar('A', 100), bar('B', 50)] })),
  neg: dom(await built('charts', { bars: [bar('A', 100), bar('B', -80)] })),
  wf: dom(await built('charts', { waterfall: [s('Start', 100, true), s('Cut', -180), s('End', -80, true)] })),
  empty: await built('charts', { waterfall: [], bars: [bar('A', 1), bar('B', 2)] }).then((r) => ({ err: r.err, waterfall: r.sc?.waterfall, bars: r.sc?.bars.length })),
  modes: (await built('charts', { ranks: { after: { A: 3 }, word: 'zz' }, waterfall: [s('S', 1, true), s('E', 2, true)], bars: [bar('A', 1), bar('B', 2)] })).warns,
  barsBeside: (await built('charts', { waterfall: [s('S', 1, true), s('E', 2, true)], bars: [bar('A', 1), bar('B', 2)] })).warns,
  barsAlone: (await built('charts', { bars: [bar('A', 1), bar('B', 2)] })).warns,
  ranks: await built('charts', { bars: [bar('A', 1), bar('B', 2)], ranks: { after: { A: 3 }, word: 'zz' } }).then((r) => ({ warns: r.warns, at: r.sc?.ranksAt })),
  said: await built('charts', { bars: [bar('A', 1), bar('B', 2)], ranks: { after: { A: 3 }, word: 'now' } }, { now: 2 }).then((r) => ({ warns: r.warns, at: r.sc?.ranksAt })),
  total: (await built('charts', { waterfall: [s('Start', 100, true), { ...s('Fees', -30), total: 'false' }, s('End', 70, true)] })).err,
  hero: (await built('charts', { bars: [bar('A', 1, { hero: 'false' }), bar('B', 2)] })).err,
  span: await built('charts', { bars: [bar('A', 100), bar('B', 146, { hero: true, word: 'now' })], span: { text: '+46%', word: 'more' } }, { now: 2, more: 3 }).then((r) => r.sc?.span),
  spanNoHero: (await built('charts', { bars: [bar('A', 1), bar('B', 2)], span: { text: '+1' } })).warns,
  // the hero first or last and tallest breaks past the title where the rest clear it (the title narrowed, the plot's top
  // up at the frame's head); blocks too close to the hero to clear a narrowed title keep the full-width layout
  breaks: await built('charts', { title: 'Savings grow', bars: [bar('A', 40), bar('B', 55), bar('C', 100, { hero: true })] }).then((r) => ({ width: r.sc?.style.maxWidth, top: r.sc?.chart.o.rect[1] })),
  holds: await built('charts', { title: 'Savings grow', bars: [bar('A', 96), bar('B', 98), bar('C', 100, { hero: true })] }).then((r) => ({ width: r.sc?.style.maxWidth, top: r.sc?.chart.o.rect[1] })),
  stock: (await built('charts', { material: 'velvet', bars: [bar('A', 1), bar('B', 2)] })).warns,
  lands: await built('charts', { bars: [bar('A', 100), bar('B', 146, { word: 'now' })] }, { now: 2 }).then((r) => [r.sc?.bars[0].t0, r.sc?.bars[1].t0, r.sc?.chart.grow]),
  caps: (await built('charts', { bars: [bar('A', 1), bar('B', 2, { hero: true })], ref: { value: 1, label: 'l'.repeat(50) }, span: { text: 's'.repeat(20) }, source: 's'.repeat(100) })).warns,
};
const cards3 = [{ title: 'a' }, { title: 'b' }, { title: 'c' }];
out.freeze = { late: (await built('freeze', { cards: cards3, target: 3 })).err, first: (await built('freeze', { cards: cards3, target: -1 })).err, ok: (await built('freeze', { cards: cards3, target: 1 })).err };
const { reliefOf } = await import('./src/scenes/example-engrave.ts');
W.length = 0; try { reliefOf(Array.from({ length: 6 }, (_, i) => ({ rect: [10 + i * 12, 20, 8, 30], label: 'part ' + i, ...(i === 4 ? { hero: true } : {}) }))); out.engrave = [...W]; } catch (e) { out.engrave = String(e.message); }
const { Footage } = await import('./src/engine/media.ts');
Footage.load = async () => Object.create(Footage.prototype, { seconds: { value: 2 } });
out.hyper = (await built('hyperframes', { beat: 'x' })).warns;
out.handoff = (await built('handoff', {})).warns;
// count's bars: the widest stack the margins and the gap between the two leave
const { maxBarWidth } = await import('./src/scenes/example-count.ts');
const { W: FW } = await import('./src/format.ts');
out.bars = { max: maxBarWidth, w: FW };
console.log(JSON.stringify(out));
`;
let probed;
function probe() {
  if (probed) return probed;
  const r = spawnSync(require("../lib/opus").resolveBin("bun"), ["-e", PROBE], { cwd: ENGINE, encoding: "utf8", windowsHide: true, timeout: 120000 });
  assert.equal(r.status, 0, r.stderr);
  probed = JSON.parse(String(r.stdout).trim().split("\n").pop());
  return probed;
}
const needs = { skip: !(hasBun && hasEngine) && "needs bun and the engine's install (npm run engine:install)", timeout: 150000 };

test("a waterfall's first and last rows must be totals: the one that is not is named, a correct one builds", needs, () => {
  const o = probe();
  assert.equal(o.good, "built");
  assert.match(o.noLast, /"End"/);
  assert.match(o.noFirst, /"Start"/);
});

test("a part list says it is not the 6-16 the kits want and refuses a flag that is a string", needs, () => {
  const o = probe();
  assert.equal(o.fewParts.length, 1);
  assert.match(o.fewParts[0], /parts has 3 rows.*6-16/);
  assert.match(o.heroString, /parts\[2\]\.hero must be a boolean/);
});

test("a brief half given throws naming what is missing: links, edges, seven beats, the narration's end, a capture, a readable logo", needs, () => {
  const h = probe().half;
  assert.match(h.flows, /links/);
  assert.match(h.network, /edges/);
  assert.match(h.morph, /beats must be 7/);
  assert.match(h.voice, /untilWord "gone" is not said/);
  assert.match(h.typecraft, /behind needs image/);
  assert.match(h.sticker, /logo .*could not be loaded/);
});

test("what is said in the wrong order or not at all is warned, naming its path: a probe before the load, an answer past the end", needs, () => {
  const o = probe();
  assert.ok(o.field.some((w) => /probeWord is said before loadWord/.test(w)));
  assert.ok(o.voice.some((w) => /the answer starts at 6\.\d+ s, within 1 s of the entry's end/.test(w)));
});

test("count's bars: the widest stack leaves 60 px between the two inside the margins, and the default 300 px fits", needs, () => {
  const b = probe().bars;
  assert.ok(b.w - 2 * 90 - 2 * b.max >= 60 && b.max >= 300, JSON.stringify(b));
});

test("a chart holds a bar or a waterfall total below zero, takes an empty waterfall for none and says which of its forms draws", needs, () => {
  const c = probe().chart;
  assert.deepEqual(c.pos.domain, [0, 100], "all-positive data: the tallest block reaches the plot's top");
  for (const d of [c.neg, c.wf]) assert.ok(d.domain[0] <= -80 && d.domain[1] >= 100, `the scale holds -80..100: ${d.domain}`);
  assert.deepEqual(c.empty, { err: null, waterfall: false, bars: 2 });
  assert.match(c.modes.find((w) => /alternatives/.test(w)), /ranks, waterfall are alternatives: only ranks is drawn/);
  assert.match(c.barsBeside[0], /waterfall, bars are alternatives: only waterfall is drawn, bars ignored/);
  assert.deepEqual(c.barsAlone, []);
});

test("a chart's blocks land on their words, the reference stands from the cut; its span measures from the reference to the hero on its word", needs, () => {
  const c = probe().chart;
  const [ref, landed, grow] = c.lands;
  assert.ok(ref < 0, "the bar with no word stands risen from the cut");
  assert.ok(landed < 2 && landed > 2 - grow, `the named bar starts before its word so it lands on it (${landed})`);
  assert.deepEqual(c.span, { text: "+46%", at: 3, from: 100, side: "right" });
  assert.match(c.spanNoHero[0], /span needs a hero bar/);
});

test("a chart's hero breaks past the title only where the other blocks clear it; an unknown stock is named", needs, () => {
  const c = probe().chart;
  assert.ok(c.breaks.width < c.holds.width, `the breaking hero narrows the title (${c.breaks.width} < ${c.holds.width})`);
  assert.ok(c.breaks.top < c.holds.top, `and lifts the plot's top past it (${c.breaks.top} < ${c.holds.top})`);
  assert.match(c.stock[0], /material "velvet" is not one of card, kraft/);
});

test("a chart's revision word that is not said is warned with its path and lands mid-entry; a said one is untouched", needs, () => {
  const c = probe().chart;
  assert.match(c.ranks.warns[0], /ranks\.word "zz" is not said/);
  assert.equal(c.ranks.at, 3);
  assert.deepEqual(c.said, { warns: [], at: 2 });
});

test("a chart's booleans must be booleans and its cut text is named: total, hero; ref label, span text, source", needs, () => {
  const c = probe().chart;
  assert.match(c.total, /waterfall\[1\]\.total must be a boolean/);
  assert.match(c.hero, /bars\[0\]\.hero must be a boolean/);
  for (const [path, n] of [["ref.label", 32], ["span.text", 8], ["source", 80]]) assert.ok(c.caps.some((w) => w.includes(`${path} "`) && w.includes(`is cut to ${n} characters`)), `${path}: ${JSON.stringify(c.caps)}`);
});

test("a freeze selector is zero-based and refused outside its list", needs, () => {
  const o = probe();
  assert.match(o.freeze.late, /target must be a zero-based index 0\.\.2, got 3/);
  assert.match(o.freeze.first, /target must be a zero-based index 0\.\.2, got -1/);
  assert.doesNotMatch(o.freeze.ok, /zero-based/);
});

test("only three labelled parts are ringed, the rest said", needs, () => {
  const o = probe();
  assert.match(o.engrave[0], /parts has 6 labelled parts but only 3 are ringed, the hero's first: "part 2", "part 3", "part 5" stay unringed/);
});

test("a hyperframes beat shorter than its entry and a handoff meter with no cuts say so", needs, () => {
  const o = probe();
  assert.match(o.hyper[0], /the beat is 2\.00 s but its entry runs 6\.00 s: it holds its last frame for the final 4\.00 s/);
  assert.match(o.handoff[0], /no cuts: drawing the sample reservoir/);
});
