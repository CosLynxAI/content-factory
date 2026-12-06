// The example scenes refuse or say out loud what they used to draw falsely or drop silently: an agent's proof on a step
// that has no output or failed, a sample run standing in for an omitted one, a sequence kit's count outside its range, a
// word out of order, an id that is on no die, a money step that falls, a missing tape. Each scene's
// init() runs for real under bun on a canvas that draws nothing; a throw is read from its message, a warning from the log.
require("./_env"); // isolated even when run on its own
const test = require("node:test");
const assert = require("node:assert/strict");
const path = require("node:path");
const { spawnSync } = require("node:child_process");
const { hasBun, hasEngine } = require("./_fixtures");

const ENGINE = path.join(__dirname, "..", "engine");
const needs = { skip: !(hasBun && hasEngine) && "needs bun and the engine's install (npm run engine:install)", timeout: 180000 };

const PROBE = String.raw`
const fake = new Proxy(function () {}, { get: (_t, k) => (k === 'data' ? new Uint8ClampedArray(4) : k === Symbol.toPrimitive ? () => 0 : fake), apply: () => fake, set: () => true });
globalThis.document = { createElement: () => ({ getContext: () => fake, width: 64, height: 64, style: {} }) };
globalThis.Path2D = class { constructor() { return new Proxy(this, { get: (t, k) => (k in t ? t[k] : () => {}) }); } };
const warns = [];
console.warn = (m) => warns.push(String(m)); console.log = () => {};
// words said: a at 5 s, b at 2 s, c at 6 s
const lyrics = { findWords: (q) => ({ a: [{ start: 5 }], b: [{ start: 2 }], c: [{ start: 6 }] })[q] ?? [] };
const run = async (name, params) => {
  warns.length = 0;
  try {
    const M = await import('./src/scenes/example-' + name + '.ts');
    await new M.default({ params, lyrics, start: 0, end: 8, renderer: {} }).init();
    return { ok: true, warns: warns.filter((w) => !w.startsWith('motion:')) };
  } catch (e) { return { ok: false, err: String(e.message).slice(0, 300), warns: [...warns] }; }
};
const R = { prompt: 'p', steps: [{ name: 'a', secs: 1 }, { name: 'b', secs: 1, log: ['x'] }, { name: 'c', secs: 1, log: ['y'], fail: true }], answer: 'ans [1]' };
const PH = [{ s: 'rect', x: 0, y: 0, w: 10, h: 10 }], out = {};
out.agent = {
  none: await run('agent', {}),
  badStep: await run('agent', { run: R, proof: { word: 'a', step: 9 } }),
  noLog: await run('agent', { run: R, proof: { word: 'a', step: 0 } }),
  failed: await run('agent', { run: R, proof: { word: 'a', step: 2 } }),
  cite: await run('agent', { run: R, proof: { word: 'zz', step: 1, cite: '[9]' } }),
  freeze: await run('agent', { run: R, freeze: { word: 'zz' } }),
  freezeStep: await run('agent', { run: R, freeze: { word: 'zz', step: 3 } }),
};
out.counts = {
  freeze: await run('freeze', { cards: [{ title: 'a' }, { title: 'b' }] }),
  freezeNone: await run('freeze', {}),
  ribbon: await run('capability-ribbon', { images: ['a', 'b', 'c', 'd', 'e'] }),
  constellation: await run('capability-constellation', { labels: ['a', 'b', 'c'] }),
  constellationDup: await run('capability-constellation', { labels: ['a', 'b', 'c', 'd', 'e', ' A'] }),
  split: await run('capability-mograph', { show: 'split', images: ['a'] }),
  mographGrid: await run('capability-mograph', { pattern: 'grid', count: 0 }),
  strings: await run('capability-physics', { show: 'strings', text: 'x'.repeat(200) }),
};
const { default: Physics } = await import('./src/scenes/example-capability-physics.ts');
out.pour = await Physics.prototype.pile.call({ show: 'pour', P: { count: 20 } }).then(() => 'ok', (e) => e.message);
out.stack = await Physics.prototype.pile.call({ show: 'stack', P: { count: 100 } }).then(() => 'ok', (e) => e.message);
out.refs = {
  path: await run('circuits', { path: ['nope'] }),
  lit: await run('circuits', { lit: 'nope' }),
  cel: await run('cel', { hero: { parts: [{ name: 'lid', shape: 'box', at: [100, 100], size: [100, 50] }] }, hit: { part: 'lidd' } }),
};
out.order = {
  money: await run('count', { show: 'money', steps: [{ n: 60 }, { n: 20 }, { n: 50 }] }),
};
out.frame = {
  barWidth: await run('count', { show: 'bars', barWidth: 999 }),
  barOk: await run('count', { show: 'bars', barWidth: 200 }),
};
out.device = {
  none: await run('device', { app: { items: [] } }),
  price: await run('device', { app: { items: [{ sym: 'A', price: 'x', change: 1 }, { sym: 'B', price: 1, change: 1 }, { sym: 'C', price: 1, change: 1 }] } }),
};
const { Splat } = await import('./src/engine/splat.ts');
out.splat = await Splat.photo({}, { width: 1600, height: 900 }, { width: 400, height: 300 }, {}).then(() => 'ok', (e) => e.message);
process.stdout.write(JSON.stringify(out) + '\n');
`;

let cached;
function probe() {
  if (cached) return cached;
  const r = spawnSync(require("../lib/opus").resolveBin("bun"), ["-e", PROBE], { cwd: ENGINE, encoding: "utf8", windowsHide: true, timeout: 170000 });
  assert.equal(r.status, 0, r.stderr);
  return (cached = JSON.parse(String(r.stdout).trim().split("\n").pop()));
}
const threw = (r, re) => { assert.equal(r.ok, false, "it throws"); assert.match(r.err, re); };
const warned = (r, re) => { assert.equal(r.ok, true, r.err); assert.ok(r.warns.some((w) => re.test(w)), `warns ${re}: ${JSON.stringify(r.warns)}`); };

test("agent run: no sample run for an omitted one; a proof step must be a zero-based call with output that did not fail", needs, () => {
  const a = probe().agent;
  threw(a.none, /run is required/);
  threw(a.badStep, /proof\.step must be a zero-based step index 0\.\.2, got 9/);
  threw(a.noLog, /proof\.step 0 \(a\) has no log/);
  threw(a.failed, /proof\.step 2 \(c\) is a failed call/);
  threw(a.freezeStep, /freeze\.step must be a zero-based step index/);
  warned(a.cite, /proof\.cite "\[9\]" is not in run\.answer/);
  warned(a.cite, /proof\.word "zz" is not said/);
  warned(a.freeze, /freeze\.word "zz" is not said while a tool call runs/);
});

test("sequence kits refuse a count outside their range instead of slicing, underfilling or substituting a sample", needs, () => {
  const c = probe().counts;
  threw(c.freeze, /cards needs 3-5 cards, got 2/);
  threw(c.freezeNone, /cards needs 3-5 cards, got none/);
  threw(c.ribbon, /images has 5 screens; the stack holds 1-4/);
  threw(c.constellation, /labels has 3; it takes 6-24/);
  warned(c.constellationDup, /labels\[5\] ' A' repeats an earlier label/);
  threw(c.split, /split needs exactly 2/);
  threw(c.mographGrid, /count must be at least 1/);
  threw(c.strings, /text is 200 characters; the hung word takes at most 24/);
  assert.match(probe().pour, /count must be at least 40, got 20/);
  assert.match(probe().stack, /count must be at most 80, got 100/);
});

test("ids and anchors that name nothing are refused or said: die blocks, a cel's part, a splat's sidecar", needs, () => {
  const r = probe().refs;
  threw(r.path, /path\[0\] 'nope' is not a block of the die/);
  threw(r.lit, /lit 'nope' is not a block of the die/);
  threw(r.cel, /hit\.part "lidd" names no part \(lid\)/);
  assert.match(probe().splat, /the depth map is 400x300, not the photo's 1600x900 aspect/);
});

test("framing params the scenes cannot draw are refused at init, naming the path: a bar's width", needs, () => {
  const f = probe().frame;
  threw(f.barWidth, /barWidth must be at most \d+, got 999/);
  assert.equal(f.barOk.ok, true, f.barOk.err);
});

test("anchors out of order and values that would draw falsely: a falling money step, the phone's tape", needs, () => {
  const o = probe().order, d = probe().device;
  threw(o.money, /steps\[1\]\.n \(20\) must be above steps\[0\]\.n \(60\)/);
  threw(d.none, /app\.items needs 3-8 rows.*got 0/);
  threw(d.price, /app\.items\[0\]\.price must be a finite number, got "x"/);
});
