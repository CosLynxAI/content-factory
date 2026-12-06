// The kit's everyday objects (graphics/objects.ts): a phone, a hand, a card, a key... each drawn to its real
// proportions in two looks and returning its anchors (a screen's rect, a fingertip, a cable's points). The pure
// paths run here under bun against a Canvas2D stand-in (and a Path2D one) that records every mark and keeps the
// transform, so an anchor can be checked against where the object was placed and the context against where it
// started (the stills are looked at, not checked here).
require("./_env"); // isolated even when run on its own
const test = require("node:test");
const assert = require("node:assert/strict");
const path = require("node:path");
const { spawnSync } = require("node:child_process");

const { hasBun, hasEngine } = require("./_fixtures");

const ENGINE = path.join(__dirname, "..", "engine");

const PROBE = String.raw`
import * as O from './src/engine/graphics/objects.ts';
import { DIMS, phone, hand, heldPhone, laptop, smartwatch, earbudsCase, earbud, wifiRouter, charger, cable, connector, battery, bankCard, doorKey, envelope, receipt, mug, deskLamp, parcelBox, bottle, tapPress, blink, tapRing } from './src/engine/graphics/index.ts';

const r2 = (v) => Math.round(v * 100) / 100;
let calls = [];
class Path { constructor() { this.n = 0; } moveTo() { this.n++; } lineTo() { this.n++; } closePath() {} arc() { this.n++; } arcTo() { this.n++; } ellipse() { this.n++; } rect() { this.n++; } roundRect() { this.n++; } quadraticCurveTo() { this.n++; } bezierCurveTo() { this.n++; } addPath(p) { this.n += p.n; } }
globalThis.Path2D = Path;
const grad = () => ({ gradient: true, addColorStop() {} });
class Ctx {
  constructor() { this.canvas = { width: 1080, height: 1920 }; this.font = '10px "x"'; this.T = [1, 0, 0, 1, 0, 0]; this.stack = []; this.fillStyle = '#000'; this.strokeStyle = '#000'; this.lineWidth = 1; this.globalAlpha = 1; this.globalCompositeOperation = 'source-over'; this.textAlign = 'left'; this.textBaseline = 'alphabetic'; this.depth = 0; }
  measureText(s) { const px = parseFloat(/([\d.]+)px/.exec(this.font)[1]); return { width: Array.from(s).length * px * 0.55, fontBoundingBoxAscent: px * 0.8, fontBoundingBoxDescent: px * 0.2 }; }
  save() { this.stack.push([this.T.slice(), this.fillStyle, this.strokeStyle, this.lineWidth, this.globalAlpha, this.globalCompositeOperation]); this.depth++; }
  restore() { const s = this.stack.pop(); this.depth--; if (s) [this.T, this.fillStyle, this.strokeStyle, this.lineWidth, this.globalAlpha, this.globalCompositeOperation] = s; }
  translate(x, y) { const [a, b, c, d, e, f] = this.T; this.T = [a, b, c, d, e + a * x + c * y, f + b * x + d * y]; }
  scale(sx, sy) { const [a, b, c, d, e, f] = this.T; this.T = [a * sx, b * sx, c * sy, d * sy, e, f]; }
  rotate(r) { const [a, b, c, d, e, f] = this.T, cs = Math.cos(r), sn = Math.sin(r); this.T = [a * cs + c * sn, b * cs + d * sn, c * cs - a * sn, d * cs - b * sn, e, f]; }
  setTransform(a, b, c, d, e, f) { this.T = [a, b, c, d, e, f]; }
  getTransform() { const [a, b, c, d, e, f] = this.T; return { a, b, c, d, e, f }; }
  fill(p) { calls.push(['fill', this.fillStyle, r2(this.globalAlpha), p ? p.n : 0]); }
  stroke(p) { calls.push(['stroke', this.strokeStyle, r2(this.lineWidth), p ? p.n : 0]); }
  fillText(s) { calls.push(['text', s, this.fillStyle]); } strokeText() {}
  fillRect(x, y, w, h) { calls.push(['rect', this.fillStyle, r2(w), r2(h)]); } strokeRect() {} clearRect() {}
  beginPath() {} moveTo() {} lineTo() {} closePath() {} arc() {} arcTo() {} ellipse() {} rect() {} roundRect() {} quadraticCurveTo() {} bezierCurveTo() {}
  clip() {} setLineDash() {} drawImage() {}
  createLinearGradient() { return grad(); } createRadialGradient() { return grad(); }
  createImageData(w, h) { return { width: w, height: h, data: new Uint8ClampedArray(w * h * 4) }; } putImageData() {} createPattern() { return { setTransform() {} }; }
}
globalThis.document = { createElement: () => ({ getContext: () => new Ctx() }) };
globalThis.DOMMatrix = class { scale() { return this; } translate() { return this; } };
console.warn = () => {};
const take = () => { const k = calls; calls = []; return k; };
const out = {};
const box = (a) => a.box.map(r2);

// the real things' sizes
out.dims = { phone: [DIMS.phone.w, DIMS.phone.h, DIMS.phone.d], card: [DIMS.card.w, DIMS.card.h], hand: DIMS.hand.l };

// a phone 738 px tall at (540, 960): its box, its screen inside it
{
  const c = new Ctx(), seen = [];
  const a = phone(c, 540, 960, 738, { content: (g, r) => seen.push(r.map(r2)), lit: 1 });
  const dark = phone(new Ctx(), 540, 960, 738, { content: (g, r) => seen.push('dark'), lit: 0 });
  out.phone = { box: box(a), screen: a.screen.map(r2), mm: r2(a.mm), radius: r2(a.radius), island: a.island.map(r2), top: a.top.map(r2), bottom: a.bottom.map(r2), content: seen, dark: !!dark.screen,
    back: phone(new Ctx(), 540, 960, 738, { view: 'back' }).screen, side: phone(new Ctx(), 540, 960, 738, { view: 'side' }).screen,
    sideW: r2(phone(new Ctx(), 540, 960, 738, { view: 'side' }).box[2]) };
  // turned a quarter: the screen anchor turns with it about (x, y)
  const q = phone(new Ctx(), 540, 960, 738, { angle: Math.PI / 2 });
  out.phone.turned = q.box.map(r2);
}

// hands: the fingertip is where it is placed, in every pose, turn and side
{
  const poses = ['point', 'tap', 'swipe', 'pinch'];
  out.hand = poses.map((pose) => { const a = hand(new Ctx(), 400, 700, 500, { pose, press: 1, spread: 0.5 }); return { pose, tip: a.tip.map(r2), at: a.at, wrist: a.wrist.map(r2), thumb: a.thumb.map(r2), mm: r2(a.mm) }; });
  const turned = hand(new Ctx(), 400, 700, 500, { angle: -Math.PI / 2 });
  out.handTurned = { tip: turned.tip.map(r2), wrist: turned.wrist.map(r2) };
  const right = hand(new Ctx(), 400, 700, 500, {}), left = hand(new Ctx(), 400, 700, 500, { side: 'left' });
  out.handSides = { right: right.thumb[0] - right.wrist[0], left: left.thumb[0] - left.wrist[0], tips: [right.tip.map(r2), left.tip.map(r2)] };
  // pressing shrinks the hand a touch (it pushes into the screen), its tip still on its spot
  out.handPress = [r2(hand(new Ctx(), 0, 0, 500, { pose: 'tap', press: 0 }).mm), r2(hand(new Ctx(), 0, 0, 500, { pose: 'tap', press: 1 }).mm)];
  // the thumb: across toward the index's root when pointing; a pinch's second contact, on the index tip when closed
  const mmOf = (a, p, q) => r2(Math.hypot(p[0] - q[0], p[1] - q[1]) / a.mm);
  out.thumb = { point: ['point', 'tap', 'swipe'].map((pose) => { const a = hand(new Ctx(), 400, 700, 500, { pose }); return r2(Math.abs(a.thumb[0] - a.knuckle[0]) / a.mm); }),
    closed: [0, 0.3].map((spread) => { const a = hand(new Ctx(), 400, 700, 500, { pose: 'pinch', spread }); return mmOf(a, a.thumb, a.tip) * 2; }),
    left: (() => { const a = hand(new Ctx(), 400, 700, 500, { pose: 'pinch', spread: 0, side: 'left' }); return mmOf(a, a.thumb, a.tip) * 2; })() };
  const held = heldPhone(new Ctx(), 540, 960, 700, { thumb: 1 });
  out.held = { screen: !!held.screen, thumb: held.thumb.map(r2), inside: held.thumb[0] > held.screen[0] && held.thumb[0] < held.screen[0] + held.screen[2] && held.thumb[1] > held.screen[1] && held.thumb[1] < held.screen[1] + held.screen[3] };
  // a forearm, bare or in its sleeve, and a held phone's wrist run on off the canvas wherever they are placed (the box
  // takes in the arm): a small hand high in the frame, one turned to run its arm across it, a small held phone
  const past = (b) => b[0] < 0 || b[1] < 0 || b[0] + b[2] > 1080 || b[1] + b[3] > 1920;
  out.offCanvas = [hand(new Ctx(), 540, 300, 200, { sleeve: false }), hand(new Ctx(), 900, 960, 300, { angle: Math.PI / 2 }), heldPhone(new Ctx(), 540, 400, 300, {})].map((a) => past(a.box));
}

// a laptop by its hinge; its screen above the hinge, shut it has none to show
{
  const open = laptop(new Ctx(), 540, 1000, 900, {}), shut = laptop(new Ctx(), 540, 1000, 900, { lid: 0 });
  out.laptop = { hinge: open.hinge.map(r2), screenAbove: open.screen[1] + open.screen[3] <= open.hinge[1] + 1, screenW: r2(open.screen[2]), shut: shut.screen, width: r2(open.box[2]) };
}

// a cable between two anchors
{
  const a = [100, 200], b = [700, 900], k = cable(new Ctx(), a, b, { ends: ['usbc', 'lightning'], flow: 0.5 });
  out.cable = { start: k.at(0).map(r2), end: k.at(1).map(r2), long: k.length >= Math.hypot(600, 700) - 0.5, mid: k.at(0.5).map(r2) };
}

// a card's chip and its waves; a battery's colours; an envelope's letter; a receipt's rows
{
  const card = bankCard(new Ctx(), 540, 960, 856, {});
  out.card = { box: box(card), chip: card.chip.map(r2) };
  take(); bankCard(new Ctx(), 540, 960, 856, { waves: 0.5 }); const waved = take().filter((x) => x[0] === 'stroke').length;
  take(); bankCard(new Ctx(), 540, 960, 856, {}); out.card.waves = waved - take().filter((x) => x[0] === 'stroke').length;
  const colours = (o) => { take(); battery(new Ctx(), 540, 960, 300, o); return new Set(take().filter((x) => x[0] === 'fill' || x[0] === 'rect').map((x) => String(x[1]))); };
  out.battery = { low: colours({ level: 0.15 }).has('#FF3B30'), half: colours({ level: 0.5 }).has('#FF3B30'), charging: colours({ level: 0.5, charging: true }).has('#34C759'), cellLow: colours({ kind: 'cell', level: 0.1 }).has('#FF3B30') };
  const e0 = envelope(new Ctx(), 540, 960, 700, { open: 1, letter: 0.2 }), e1 = envelope(new Ctx(), 540, 960, 700, { open: 1, letter: 1 });
  out.envelope = { rises: e1.letter[1] < e0.letter[1] };
  const rc = receipt(new Ctx(), 540, 300, 400, { rows: ['Coffee', ['Tea', '2.50'], '-', ['Cake', '4.00']], total: '6.50' });
  out.receipt = { rows: rc.rows.length, top: r2(rc.box[1]), down: rc.rows.every((r, i) => i === 0 || r[1] > rc.rows[i - 1][1]) };
}

// the motion: a tap's press, a light's blink
out.motion = {
  tap: [tapPress(0.9, 1), tapPress(0.97, 1), tapPress(1, 1), tapPress(1.12, 1), tapPress(1.6, 1), tapPress(5, undefined)].map(r2),
  blink: [blink(0), blink(0.3), blink(0.55), blink(0.3, 1)],
};
{ take(); tapRing(new Ctx(), 0, 0, 100, 0.5, 1); const before = take().length; tapRing(new Ctx(), 0, 0, 100, 1.2, 1); const during = take().length; tapRing(new Ctx(), 0, 0, 100, 1.6, 1); out.ring = [before, during > 0, take().length]; }

// every object, both looks, every ground: no throw, the context left as it was found, the line look flat
const all = {
  phone: (c, o) => phone(c, 540, 960, 700, o), phoneBack: (c, o) => phone(c, 540, 960, 700, { ...o, view: 'back' }), phoneSide: (c, o) => phone(c, 540, 960, 700, { ...o, view: 'side', cutout: 'notch' }),
  hand: (c, o) => hand(c, 540, 960, 500, { ...o, pose: 'tap', press: 0.5, skin: 'deep' }), pinch: (c, o) => hand(c, 540, 960, 500, { ...o, pose: 'pinch', spread: 0, side: 'left', sleeve: false }),
  heldPhone: (c, o) => heldPhone(c, 540, 960, 700, { ...o, thumb: 0.5 }), laptop: (c, o) => laptop(c, 540, 960, 900, { ...o, content: (g, r) => g.fillRect(...r) }), laptopSide: (c, o) => laptop(c, 540, 960, 600, { ...o, view: 'side', lid: 60 }),
  watch: (c, o) => smartwatch(c, 540, 960, 300, o), budsCase: (c, o) => earbudsCase(c, 540, 960, 300, { ...o, open: 0.7 }), bud: (c, o) => earbud(c, 540, 960, 200, o),
  router: (c, o) => wifiRouter(c, 540, 960, 700, { ...o, antennas: 3, waves: 0.4, lights: [1, 0, 1, 1] }), charger: (c, o) => charger(c, 540, 960, 300, { ...o, prongs: 'eu' }),
  cable: (c, o) => cable(c, [100, 100], [900, 1500], { ...o, ends: ['usba', 'usbc'], flow: 0.3 }), connector: (c, o) => connector(c, 540, 960, 200, { ...o, kind: 'lightning' }),
  level: (c, o) => battery(c, 540, 960, 300, { ...o, level: 0.1, percent: true }), cell: (c, o) => battery(c, 540, 960, 500, { ...o, kind: 'cell', cell: '18650', level: 0.6, charging: true }),
  card: (c, o) => bankCard(c, 540, 960, 700, { ...o, lean: 0.5, waves: 0.3 }), cardBack: (c, o) => bankCard(c, 540, 960, 700, { ...o, face: 'back' }),
  key: (c, o) => doorKey(c, 540, 960, 400, { ...o, turn: 0.3 }),
  envelope: (c, o) => envelope(c, 540, 960, 700, { ...o, open: 0.6, letter: 0.5 }), envelopeFront: (c, o) => envelope(c, 540, 960, 700, { ...o, side: 'front' }),
  receipt: (c, o) => receipt(c, 540, 200, 400, { ...o, rows: ['A', ['B', '1.00'], '-'], total: '1.00', shown: 0.7 }),
  mug: (c, o) => mug(c, 540, 960, 400, { ...o, steam: 1 }), lamp: (c, o) => deskLamp(c, 540, 1400, 800, { ...o, light: 1 }), lampOff: (c, o) => deskLamp(c, 540, 1400, 800, { ...o, light: 0 }),
  parcel: (c, o) => parcelBox(c, 540, 960, 500, { ...o, open: 0.8 }), bottle: (c, o) => bottle(c, 540, 960, 600, o), jar: (c, o) => bottle(c, 540, 960, 400, { ...o, kind: 'jar' }),
  pump: (c, o) => bottle(c, 540, 960, 600, { ...o, kind: 'pump' }), dropper: (c, o) => bottle(c, 540, 960, 400, { ...o, kind: 'dropper', material: 'plastic' }),
};
out.draw = { errors: [], unbalanced: [], moved: [], gradients: [], marks: [], boxes: [] };
for (const [name, draw] of Object.entries(all)) for (const look of ['fill', 'line']) for (const on of ['bone', 'ink', 'print']) {
  if (look === 'fill' && on === 'print') continue;
  const c = new Ctx(); c.translate(10, 20); take();
  let a;
  try { a = draw(c, { look, on, angle: 0.2 }); } catch (e) { out.draw.errors.push(name + '/' + look + '/' + on + ': ' + e.message); continue; }
  const k = take();
  if (c.depth !== 0) out.draw.unbalanced.push(name + '/' + look + '/' + on + ': ' + c.depth);
  if (c.T.join() !== '1,0,0,1,10,20' || c.globalAlpha !== 1) out.draw.moved.push(name + '/' + look + '/' + on);
  if (look === 'line' && k.some((x) => x[0] === 'fill' && typeof x[1] === 'object' && x[1].gradient)) out.draw.gradients.push(name + '/' + on);
  if (!k.some((x) => x[0] === 'stroke' || x[0] === 'fill')) out.draw.marks.push(name + '/' + look + '/' + on);
  if (!(a && a.box && a.box.length === 4 && a.box.every(Number.isFinite) && a.box[2] > 0 && a.box[3] > 0)) out.draw.boxes.push(name + '/' + look + '/' + on);
}
// a pure function of its params: the same call draws the same marks
{ const once = () => { take(); receipt(new Ctx(), 540, 200, 400, { rows: ['A', 'B'], seed: 4 }); doorKey(new Ctx(), 540, 900, 300, { seed: 9 }); hand(new Ctx(), 540, 960, 500, { pose: 'swipe' }); return JSON.stringify(take()); }; out.pure = once() === once(); }
out.exports = Object.keys(O).length;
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
const near = (a, b, tol, what) => assert.ok(Math.abs(a - b) <= tol, `${what}: ${a} is not within ${tol} of ${b}`);

test("objects: drawn from the real things' sizes in mm", needs, () => {
  const { dims } = probe();
  assert.deepEqual(dims, { phone: [71.6, 147.6, 7.8], card: [85.6, 53.98], hand: 190 });
});

test("phone: placed by its centre at its true proportions, the display inset inside its body; no screen from the back or side", needs, () => {
  const { phone: p } = probe();
  near(p.mm, 738 / 147.6, 0.01, "px a mm");
  near(p.box[1], 960 - 369, 1, "its top");
  near(p.box[3], 738, 1, "its height");
  near(p.box[0] + p.box[2] / 2, 540, 1, "centred");
  near(p.box[2], (738 * 71.6) / 147.6, 6, "its width (its buttons stand proud of the body)");
  const [x, y, w, h] = p.screen;
  assert.ok(x > p.box[0] && x + w < p.box[0] + p.box[2] && y > p.box[1] && y + h < p.box[1] + p.box[3], "the screen inside the body");
  near(w / (738 / 147.6), 71.6 - 2 * 3.3, 0.2, "the display 3.3 mm in from each edge");
  near(x + w / 2, 540, 0.5, "the screen centred");
  assert.ok(p.island[1] > y && p.island[1] + p.island[3] < y + h * 0.1, "the island near the screen's top");
  assert.ok(p.top[1] < p.bottom[1]);
  assert.deepEqual(p.content, [p.screen], "content drawn once into the screen rect, upright, only when lit");
  assert.equal(p.dark, true);
  assert.equal(p.back, null);
  assert.equal(p.side, null);
  near(p.sideW, 7.8 * (738 / 147.6), 8, "the side view as thick as the phone, buttons proud");
  near(p.turned[2], 738, 1, "turned a quarter, its box turns with it");
});

test("hand: its fingertip lands where it is placed in every pose (a pinch: between its tips), the wrist below it, the forearm off the canvas; a left hand mirrors; a press pushes in", needs, () => {
  const { hand, handTurned, handSides, handPress, held, thumb, offCanvas } = probe();
  assert.deepEqual(offCanvas, [true, true, true], "no forearm or wrist ends in the frame: a stump is never seen");
  for (const h of hand) {
    assert.deepEqual(h.tip, [400, 700], `${h.pose}: tip`);
    assert.ok(h.wrist[1] > 700 + 300, `${h.pose}: the wrist below the tip`);
    near(h.mm, (500 / 190) * 0.965, 0.02, `${h.pose}: pressed, a touch smaller`);
  }
  assert.deepEqual(handTurned.tip, [400, 700]);
  assert.ok(handTurned.wrist[0] > 700 && Math.abs(handTurned.wrist[1] - 700) < 120, "turned a quarter left, the forearm runs off to the right");
  assert.ok(handSides.right < 0 && handSides.left > 0, "the right hand's thumb on the viewer's left of its wrist, the left hand's on the right");
  assert.deepEqual(handSides.tips, [[400, 700], [400, 700]]);
  assert.ok(handPress[1] < handPress[0]);
  for (const d of thumb.point) assert.ok(d < 16, `the thumb angles in to the index's root (its tip ${d} mm across from the knuckle)`);
  assert.ok(thumb.closed[0] < 6 && thumb.left < 6, `a closed pinch's tips meet (${thumb.closed[0]} mm, left ${thumb.left} mm)`);
  assert.ok(thumb.closed[1] > thumb.closed[0] + 10, "opening, they part");
  assert.ok(held.screen && held.inside, "a held phone's thumb rests on its screen");
});

test("laptop: placed by its hinge, the screen above it; shut, no screen", needs, () => {
  const { laptop } = probe();
  assert.deepEqual(laptop.hinge, [540, 1000]);
  assert.ok(laptop.screenAbove);
  assert.ok(laptop.screenW > 600 && laptop.screenW < 900);
  assert.equal(laptop.shut, null);
  near(laptop.width, 900, 30, "its width");
});

test("cable: runs from one anchor to the other, at(s) along it, never shorter than the straight line", needs, () => {
  const { cable } = probe();
  assert.deepEqual(cable.start, [100, 200]);
  assert.deepEqual(cable.end, [700, 900]);
  assert.ok(cable.long);
  assert.ok(cable.mid[1] > (200 + 900) / 2, "it sags");
});

test("card, battery, envelope, receipt: their states move their anchors and colours", needs, () => {
  const { card, battery, envelope, receipt } = probe();
  near(card.box[2], 856, 2, "a card its width");
  near(card.box[3], (856 * 53.98) / 85.6, 2, "ISO ID-1 proportions");
  assert.ok(card.chip[0] < 540 && card.chip[1] > card.box[1], "the chip on its left");
  assert.ok(card.waves >= 1, "waves after a tap");
  assert.deepEqual(battery, { low: true, half: false, charging: true, cellLow: true });
  assert.ok(envelope.rises, "the letter slides up out of the envelope");
  assert.deepEqual(receipt, { rows: 3, top: 300, down: true }, "a row for each line of text (the rule is none)");
});

test("motion: a tap's press, a blink, the ring a touch leaves", needs, () => {
  const { motion, ring } = probe();
  assert.deepEqual(motion.tap.map((v) => v > 0.99 ? 1 : v < 0.01 ? 0 : "mid"), [0, "mid", 1, "mid", 0, 0], "pressing, landed on t0, letting go, gone");
  assert.deepEqual(motion.blink, [1, 0, 1, 1], "twice a second, half on; once a second");
  assert.deepEqual(ring, [0, true, 0], "a ring only for 0.45 s after the touch");
});

test("every object draws in both looks on every ground without throwing, leaves the context as it found it, and the line look stays flat", needs, () => {
  const { draw, pure, exports } = probe();
  assert.deepEqual(draw.errors, []);
  assert.deepEqual(draw.unbalanced, [], "every save restored");
  assert.deepEqual(draw.moved, [], "the transform and alpha as they were");
  assert.deepEqual(draw.gradients, [], "line work: no material gradients");
  assert.deepEqual(draw.marks, [], "each draws something");
  assert.deepEqual(draw.boxes, [], "each returns its box");
  assert.ok(pure, "the same call draws the same marks");
  assert.ok(exports >= 26);
});
