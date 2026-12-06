// The kit's app screens (graphics/screens.ts): the app the story happens on, redrawn and acting on its words (the
// SMS code, a ticker). The pure
// paths run here under bun against a Canvas2D stand-in that records every text and keeps the transform, so the parts'
// rects can be checked against each other and the context against where it started (the stills are looked at, not
// checked here).
require("./_env"); // isolated even when run on its own
const test = require("node:test");
const assert = require("node:assert/strict");
const path = require("node:path");
const { spawnSync } = require("node:child_process");

const { hasBun, hasEngine } = require("./_fixtures");

const ENGINE = path.join(__dirname, "..", "engine");

const PROBE = String.raw`
import { setMarking } from './src/engine/legible.ts';
import { uiPt, covered, lockScreen, appScreen, notification, smsCode, prompt, tickerTape, rows, button, icon } from './src/engine/graphics/index.ts';
import { backdrop, panel } from './src/engine/graphics/index.ts';

const r2 = (v) => Math.round(v * 100) / 100;
let calls = [];
class Path { constructor() { this.n = 0; } moveTo() { this.n++; } lineTo() { this.n++; } closePath() {} arc() { this.n++; } arcTo() { this.n++; } ellipse() { this.n++; } rect() { this.n++; } roundRect() { this.n++; } quadraticCurveTo() { this.n++; } bezierCurveTo() { this.n++; } addPath(p) { this.n += p.n; } }
globalThis.Path2D = Path;
const grad = () => ({ gradient: true, addColorStop() {} });
class Ctx {
  constructor() { this.canvas = { width: 1080, height: 1920 }; this.font = '10px "x"'; this.T = [1, 0, 0, 1, 0, 0]; this.stack = []; this.fillStyle = '#000'; this.strokeStyle = '#000'; this.lineWidth = 1; this.globalAlpha = 1; this.globalCompositeOperation = 'source-over'; this.textAlign = 'left'; this.textBaseline = 'alphabetic'; this.depth = 0; }
  measureText(s) { const px = parseFloat(/([\d.]+)px/.exec(this.font)[1]); return { width: Array.from(s).length * px * 0.55, fontBoundingBoxAscent: px * 0.8, fontBoundingBoxDescent: px * 0.2, actualBoundingBoxAscent: px * 0.7, actualBoundingBoxDescent: px * 0.1 }; }
  save() { this.stack.push([this.T.slice(), this.fillStyle, this.strokeStyle, this.lineWidth, this.globalAlpha, this.globalCompositeOperation]); this.depth++; }
  restore() { const s = this.stack.pop(); this.depth--; if (s) [this.T, this.fillStyle, this.strokeStyle, this.lineWidth, this.globalAlpha, this.globalCompositeOperation] = s; }
  translate(x, y) { const [a, b, c, d, e, f] = this.T; this.T = [a, b, c, d, e + a * x + c * y, f + b * x + d * y]; }
  scale(sx, sy) { const [a, b, c, d, e, f] = this.T; this.T = [a * sx, b * sx, c * sy, d * sy, e, f]; }
  rotate(r) { const [a, b, c, d, e, f] = this.T, cs = Math.cos(r), sn = Math.sin(r); this.T = [a * cs + c * sn, b * cs + d * sn, c * cs - a * sn, d * cs - b * sn, e, f]; }
  setTransform(a, b, c, d, e, f) { this.T = [a, b, c, d, e, f]; }
  getTransform() { const [a, b, c, d, e, f] = this.T; return { a, b, c, d, e, f }; }
  fill(p) { calls.push(['fill', this.fillStyle, r2(this.globalAlpha), p ? p.n : 0]); }
  stroke(p) { calls.push(['stroke', this.strokeStyle, r2(this.lineWidth), p ? p.n : 0]); }
  fillText(s, x, y) { calls.push(['text', s, this.fillStyle, r2(x), r2(y)]); } strokeText() {}
  fillRect(x, y, w, h) { calls.push(['rect', this.fillStyle, r2(w), r2(h)]); } strokeRect() {} clearRect() {}
  beginPath() {} moveTo() {} lineTo() {} closePath() {} arc() {} arcTo() {} ellipse() {} rect() {} roundRect() {} quadraticCurveTo() {} bezierCurveTo() {}
  clip() {} setLineDash() {} drawImage() {} transform() {}
  createLinearGradient() { return grad(); } createRadialGradient() { return grad(); }
  createImageData(w, h) { return { width: w, height: h, data: new Uint8ClampedArray(w * h * 4) }; } putImageData() {} createPattern() { return { setTransform() {} }; }
}
globalThis.document = { createElement: () => ({ getContext: () => new Ctx() }) };
globalThis.DOMMatrix = class { scale() { return this; } translate() { return this; } };
console.warn = () => {};
const take = () => { const k = calls; calls = []; return k; };
const texts = (k) => k.filter((x) => x[0] === 'text').map((x) => x[1]);
const R = (a) => a.map(r2);
const out = {};
const SCREEN = [100, 200, 585, 1266];

out.pt = [uiPt([0, 0, 390, 844]), uiPt([0, 0, 960, 600]), r2(uiPt(SCREEN))];

// the SMS code: nothing before its word; once lit, the code kept whole on its line, its rect inside the banner
{
  const s = { sender: 'BANK', body: 'Your code is 481 207. Never share it.', code: '481 207', at: 2, lit: 3, until: 6 };
  take();
  const before = smsCode(new Ctx(), SCREEN, s, 1.9);
  const lit = smsCode(new Ctx(), SCREEN, s, 3.5);
  const k = take();
  const gone = smsCode(new Ctx(), SCREEN, s, 6.5);
  out.sms = { before, box: R(lit.box), code: R(lit.code), whole: texts(k).includes('481 207'), gone };
}

// the alert: two actions side by side, three stacked
{
  const p = (actions) => prompt(new Ctx(), SCREEN, { title: 'Send $4,500?', actions, at: 0 }, 1);
  const two = p([{ label: 'Cancel' }, { label: 'Confirm', kind: 'primary' }]), three = p([{ label: 'A' }, { label: 'B' }, { label: 'C' }]);
  out.prompt = { two: two.actions.map(R), three: three.actions.map(R), before: prompt(new Ctx(), SCREEN, { title: 'x', actions: [{ label: 'A' }], at: 2 }, 1) };
}

// rows: landing 0.12 s apart from their word, each rh pt tall; a long text cut before its value; the hero lit on its word
{
  const list = [{ icon: 'thermometer', text: 'Water at the intake', value: '14 C' }, { icon: 'droplets', text: 'A very long reading name that cannot fit beside its value at all', value: '1,240 L' }, { text: 'Pump B', detail: 'idle', value: 'off' }];
  take();
  const early = rows(new Ctx(), SCREEN, list, 1.05, { at: 1, rh: 80 });
  const k0 = texts(take());
  const late = rows(new Ctx(), SCREEN, list, 4, { at: 1, rh: 80, hero: [0], heroAt: [2] });
  const k1 = texts(take());
  out.rows = { early: k0, h: R(late.map((r) => r[3])), y: R(late.map((r) => r[1])), cut: k1.find((x) => x.startsWith('A very long')), lit: k1.includes('14 C'), initials: k1.includes('PB') };
}

// button: pressed on its tap and lit with its label kept
{
  const b0 = button(new Ctx(), SCREEN, { label: 'Export', at: 1 }, 0.5), b1 = button(new Ctx(), SCREEN, { label: 'Export', at: 1, tap: 2 }, 3);
  // (an icon name not in Lucide draws the question mark instead of throwing)
  let unknown = 'ok';
  try { icon(new Ctx(), 'no-such-icon', 10, 10, 24); } catch (e) { unknown = e.message; }
  out.button = { b0, b1: R(b1), unknown };
}

// the ticker: its hero's rect while it shows, nothing lit before heroAt
{
  const items = [{ sym: 'ACME', price: 161.4, change: -11.5 }, { sym: 'BOLT', price: 48.22, change: 1.3 }];
  out.ticker = { hero: !!tickerTape(new Ctx(), [0, 1000, 1080, 60], items, 1, { at: 0, hero: 'ACME', heroAt: 0.5 }).hero };
}

// every painter deterministic and leaving the context as it found it
{
  const run = (f) => { const c = new Ctx(); take(); f(c); const k = take(); return { k: JSON.stringify(k), depth: c.depth, T: c.T.map(r2) }; };
  const all = (c) => {
    const col = lockScreen(c, SCREEN);
    notification(c, col, { title: 'BANK', body: 'Verify now', at: 0 }, 0.8);
    tickerTape(c, [0, 0, 400, 40], [{ sym: 'A', price: 1, change: 1 }], 3, { theme: 'dark' });
    rows(c, SCREEN, [{ icon: 'sun', text: 'South roof', value: '9.8 kWh' }], 3, { at: 0, hero: [0], heroAt: [1], theme: 'dark' });
    button(c, SCREEN, { label: 'Go', at: 0, tap: 1 }, 1.02);
  };
  const a = run(all), b = run(all);
  out.det = { same: a.k === b.k, depth: a.depth, T: a.T, covered: covered(true, () => 7) + covered(false, () => 1) };
  // (inside the engine's replay of a stateful scene's past marking is off: covered() leaves it off)
  setMarking(false);
  covered(true, () => 0);
  out.det.replay = setMarking(true);
}

// the screens' UI: every painter deterministic and leaving the context as it was
{
  const g = {};
  const glassAll = (c) => {
    backdrop(c, { glow: [540, 900] }); panel(c, [90, 400, 900, 300], { shadow: true });
    for (const theme of ['light', 'dark', { dark: true, card: '#101820' }]) panel(c, [0, 0, 100, 100], { theme });
  };
  const run = (f) => { const c = new Ctx(); take(); f(c); const k = take(); return { k: JSON.stringify(k), depth: c.depth, T: c.T.map(r2) }; };
  const a = run(glassAll), b = run(glassAll);
  g.det = { same: a.k === b.k, depth: a.depth, T: a.T };
  // a panel is an opaque card in its theme's colours (a product's own tokens over the theme's); it blurs what is under
  // it only when asked (real glass over real material)
  const blurs = (o) => { const c = new Ctx(); let n = 0; c.drawImage = () => n++; take(); panel(c, [0, 0, 100, 100], o); return { n, fills: take().filter((x) => x[0] === 'rect').map((x) => x[1]) }; };
  g.panel = [blurs({}), blurs({ theme: 'dark' }), blurs({ theme: { dark: true, card: '#101820' } }), blurs({ theme: 'dark', blur: 10 })];
  out.glass = g;
}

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
const inside = (a, b, what) => assert.ok(a[0] >= b[0] - 0.5 && a[1] >= b[1] - 0.5 && a[0] + a[2] <= b[0] + b[2] + 0.5 && a[1] + a[3] <= b[1] + b[3] + 0.5, `${what}: ${a} is not inside ${b}`);

test("screens: sized in UI points, a portrait screen 390 pt wide, a landscape one 480 pt tall", needs, () => {
  assert.deepEqual(probe().pt, [1, 1.25, 1.5]);
});

test("smsCode: nothing before its word or after it leaves; lit, the code is drawn whole and its rect sits in the banner", needs, () => {
  const { sms } = probe();
  assert.equal(sms.before, null);
  assert.equal(sms.gone, null);
  assert.ok(sms.whole, "the code is one string, never broken across a line");
  inside(sms.code, sms.box, "the code");
});

test("prompt: two actions side by side in the order given, more stacked; nothing before its word", needs, () => {
  const { prompt: p } = probe();
  const [a, b] = p.two;
  assert.equal(a[1], b[1]);
  assert.ok(b[0] > a[0] + a[2], "Confirm right of Cancel");
  assert.ok(p.three[0][0] === p.three[1][0] && p.three[1][1] > p.three[0][1] && p.three[2][1] > p.three[1][1], "three stack");
  assert.equal(p.before, null);
});

test("rows: land from their word rh pt apart, a long text cut before its value, a row with no icon its initials", needs, () => {
  const { rows: r, pt } = probe();
  assert.ok(r.early.includes("14 C") && !r.early.includes("1,240 L") && !r.early.includes("off"), "only the first row has begun landing 0.05 s after the word");
  const k = pt[2];
  r.h.forEach((h) => assert.ok(Math.abs(h - 80 * k) < 0.02, "each row rh pt tall"));
  assert.ok(Math.abs(r.y[1] - r.y[0] - 80 * k) < 0.02);
  assert.ok(r.cut && r.cut.endsWith("…") && r.cut.length < 60, "the long text is cut with an ellipsis");
  assert.ok(r.lit && r.initials);
});

test("button: a tapped button keeps its label; an unknown icon draws the question mark", needs, () => {
  const { button: b } = probe();
  assert.equal(b.b0, null);
  assert.ok(b.b1[3] > 0);
  assert.equal(b.unknown, "ok");
});

test("tickerTape: the hero lit once its word has come", needs, () => {
  assert.ok(probe().ticker.hero);
});

test("screens UI: deterministic, the context left as found", needs, () => {
  const { glass: g } = probe();
  assert.ok(g.det.same);
  assert.equal(g.det.depth, 0);
  assert.deepEqual(g.det.T, [1, 0, 0, 1, 0, 0]);
  assert.deepEqual(g.panel.map((p) => p.n), [0, 0, 0, 1], "no backdrop blur unless asked");
  assert.deepEqual(g.panel.map((p) => p.fills[0]), ["#FFFFFF", "#1E1E21", "#101820", "#26262A"], "light by default, the product's tokens over the theme's");
});

test("screens: every painter is deterministic and leaves the context as it found it; covered() hands back its draw's value", needs, () => {
  const { det } = probe();
  assert.ok(det.same);
  assert.equal(det.depth, 0);
  assert.deepEqual(det.T, [1, 0, 0, 1, 0, 0]);
  assert.equal(det.covered, 8);
  assert.equal(det.replay, false, "covered() puts marking back as it was, never on during a replay");
});
