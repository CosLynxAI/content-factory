// The kit's geography (graphics/map.ts): the atlases read offline and shared, places found by the names people
// use with their centroid, bounds and area, great-circle distances, the orthographic view and its inverse, the
// anchors a cut carries into or out of the map, van Wijk's smooth zoom (as d3's), the camera pure in t with its
// holds, creep, calm and draw times, coasts and land, and the drawing: a hold's linework made once, the coarse
// version a fast move draws, routes, pins, lit places, range rings, a sea's name, a scale bar and the flat world.
// The pure paths run here under bun against a Canvas2D stand-in that records every mark (strokes with their path
// and width on screen, fills with their rule and compositing, clips with their path, text with its alpha) and
// every Path2D made.
require("./_env"); // isolated even when run on its own
const test = require("node:test");
const assert = require("node:assert/strict");
const path = require("node:path");
const { spawnSync } = require("node:child_process");

const { hasBun, hasEngine } = require("./_fixtures");

const ENGINE = path.join(__dirname, "..", "engine");

const PROBE = String.raw`
import * as M from './src/engine/graphics/map.ts';
import { interpolateZoom } from 'd3-interpolate';
import { setMotionScene } from './src/engine/motionlog.ts';
import { DUR } from './src/engine/util.ts';

let calls = [];
class P2 {
  constructor() { this.n = 0; P2.made++; }
  moveTo() { this.n++; } lineTo() { this.n++; } closePath() {} arc() { this.n++; } rect() { this.n++; } addPath() {}
}
P2.made = 0;
globalThis.Path2D = P2;
class Ctx {
  constructor() { this.font = '10px "x"'; this.T = [1, 0, 0, 1, 0, 0]; this.stack = []; this.globalAlpha = 1; this.lineWidth = 1; this.strokeStyle = '#000'; this.fillStyle = '#000'; this.globalCompositeOperation = 'source-over'; }
  measureText(s) { const px = parseFloat(/([\d.]+)px/.exec(this.font)[1]); return { width: Array.from(s).length * px * 0.5, fontBoundingBoxAscent: px * 0.8, fontBoundingBoxDescent: px * 0.2 }; }
  save() { this.stack.push([this.T.slice(), this.globalAlpha, this.lineWidth]); }
  restore() { const s = this.stack.pop(); if (s) [this.T, this.globalAlpha, this.lineWidth] = s; }
  translate(x, y) { const [a, b, c, d, e, f] = this.T; this.T = [a, b, c, d, e + a * x + c * y, f + b * x + d * y]; }
  scale(sx, sy) { const [a, b, c, d, e, f] = this.T; this.T = [a * sx, b * sx, c * sy, d * sy, e, f]; }
  rotate() {}
  setTransform(a, b, c, d, e, f) { this.T = [a, b, c, d, e, f]; }
  getTransform() { const [a, b, c, d, e, f] = this.T; return { a, b, c, d, e, f }; }
  fillText(s) { calls.push(['text', s, this.globalAlpha]); }
  strokeText() {}
  fillRect() { calls.push(['rect']); }
  strokeRect() { calls.push(['rect']); }
  createLinearGradient() { return { addColorStop() {} }; }
  createRadialGradient() { return { addColorStop() {} }; }
  stroke(p) { calls.push(['stroke', p ? p : null, this.lineWidth * Math.hypot(this.T[0], this.T[1])]); }
  fill(p, rule) { calls.push(['fill', p ? p : null, rule ?? 'nonzero', this.globalCompositeOperation]); }
  clip(p) { calls.push(['clip', p ?? null]); }
  beginPath() {} moveTo() {} lineTo() {} arc() {} ellipse() {} rect() {} roundRect() {} setLineDash() {} closePath() {} quadraticCurveTo() {} bezierCurveTo() {}
  drawImage() {} getImageData(x, y, w, h) { return { data: new Uint8ClampedArray(w * h * 4) }; }
}
globalThis.document = { createElement: () => ({ getContext: () => new Ctx(), width: 0, height: 0 }) };
// (warnings apart from the motion log's lines)
const warns = [], motion = [];
console.warn = (m) => { const s = String(m); if (s.startsWith('motion: ')) motion.push(JSON.parse(s.slice(8))); else warns.push(s); };
const take = () => { const k = calls; calls = []; return k; };
const r = (v, d = 2) => (Number.isFinite(v) ? Math.round(v * 10 ** d) / 10 ** d : String(v));
const pt = (p) => (p ? p.map((v) => r(v)) : null);
const out = {};

const geo = await M.loadGeo({ states: true, detail: ['10m'] });
setMotionScene('map', 0, 100);
const MUMBAI = [72.88, 19.08], ASHBURN = [-77.49, 39.04], LONDON = [-0.13, 51.51], NY = [-74.0, 40.71];

// loading: the atlases read once per file; a scene's own Geo shares them
const bare = await M.loadGeo();
let w0 = warns.length;
out.loading = { loaded: bare.loaded(), shared: bare.country('France') !== null, noStates: bare.place('Virginia'), statesHint: warns.slice(w0).some((w) => w.includes('loadGeo({ states: true })')), full: geo.loaded(), counts: [geo.countries.length > 200, geo.states.length] };
w0 = warns.length; bare.levelFor(5000); bare.levelFor(5000);
out.loading.detailWarns = warns.slice(w0).filter((w) => w.includes('geo.detail')).length;
await bare.detail(9000); out.loading.after = bare.loaded();

// names
const name = (q) => geo.place(q)?.name ?? null;
w0 = warns.length;
out.names = {
  usa: name('USA'), us: name('US'), uk: name('UK'), britain: name('Britain'), korea: name('Korea'), drc: name('DRC'), drcLong: name('Democratic Republic of the Congo'),
  ivory: name('Ivory Coast'), czech: name('Czech Republic'), macedonia: name('North Macedonia'), bosnia: name('Bosnia and Herzegovina'), southSudan: name('South Sudan'),
  georgia: name('Georgia'), georgiaState: geo.state('Georgia')?.name ?? null, ga: name('GA'), va: name('VA'), virginia: name('virginia'), dc: name('DC'), accent: name('Cote d\'Ivoire'),
  narnia: name('Narnia'), narnia2: name('Narnia'), empty: name(''), nil: name(null), stateOfCountry: geo.state('France'), countryOfState: geo.country('Virginia'),
};
out.narniaWarns = warns.slice(w0).filter((w) => w.includes('Narnia')).length;

// facts
const usa = geo.place('USA'), fr = geo.place('France');
out.usa = { bounds: usa.bounds.map(pt), centroid: pt(usa.centroid), area: Math.round(usa.area / 1e3), body: usa.body.length, kind: usa.kind, id: usa.id };
out.france = { centroid: pt(fr.centroid), bounds: fr.bounds.map(pt) };
out.km = { mumbaiAshburn: r(M.geoKm(MUMBAI, ASHBURN), 0), londonNY: r(M.geoKm(LONDON, NY), 0), same: M.geoKm(LONDON, LONDON), nan: String(M.geoKm([NaN, 0], LONDON)), antipode: r(M.geoKm([0, 0], [180, 0]), 0) };
const gc = M.greatCircle(LONDON, NY, 8);
out.gc = { n: gc.length, first: pt(gc[0]), last: pt(gc[8]), half: r(M.geoKm(LONDON, gc[4]) / M.geoKm(LONDON, NY), 3), same: M.greatCircle(LONDON, LONDON, 2).map(pt) };

// the view
const v = M.GeoView.of([0, 0], 420);
out.view = {
  centre: pt(v.project([0, 0])), east: pt(v.project([90, 0])), behind: v.project([180, 0]), north: pt(v.project([0, 30])), lifted: pt(v.project([120, 0], 0.5)),
  nan: v.project([NaN, 0]), un: pt(v.unproject(540, 960)), off: v.unproject(10, 10), round: pt(v.unproject(...v.project([23.5, -41.2]))), depth: [r(v.depth([0, 0])), r(v.depth([90, 0])), r(v.depth([180, 0]))],
  disc: v.disc, kmPerPx: r(v.kmPerPx, 3),
};
out.anchor = { point: v.anchor([0, 0]), hidden: v.anchor([180, 0]), france: (() => { const a = M.GeoView.of([2, 47], 2000).anchor(fr); return a && { x: r(a.x, 0), y: r(a.y, 0), w: r(a.box[2], 0), h: r(a.box[3], 0), depth: r(a.depth) }; })() };

// van Wijk: as d3's interpolateZoom
const zoomPairs = [];
for (const [d, w0z, w1z, rho] of [[2, 2.5, 0.1, 1.4], [0.5, 1, 1, Math.SQRT2], [0, 2, 0.5, 1.4], [3, 0.2, 2, 0.8]]) {
  const mine = M.smoothZoom(d, w0z, w1z, rho), theirs = interpolateZoom.rho(rho)([0, 0, w0z], [d, 0, w1z]);
  for (const s of [0, 0.25, 0.5, 0.75, 1]) { const a = mine(s), b = theirs(s); zoomPairs.push(Math.max(Math.abs(a[0] - b[0]), Math.abs(a[1] - b[2]))); }
}
out.zoomErr = Math.max(...zoomPairs);

// the camera
const keys = [
  { t: 1, centre: [60, 10], scale: 500, at: [540, 1000] },
  { t: 4, fit: 'Virginia', move: 1.4 },
  { t: 8, centre: [-75, 38], scale: 9000, move: 1.4, rho: 1.2 },
];
const cam = new M.MapCam(geo, keys, { creep: 0.02 });
const camShuffled = new M.MapCam(geo, [keys[2], keys[0], keys[1]], { creep: 0.02 });
const sig = (vv) => [...vv.m].map((x) => r(x, 9)).concat([r(vv.R, 6), r(vv.at[0], 6), r(vv.at[1], 6)]).join(',');
out.cam = {
  pure: sig(cam.view(3.3)) === sig(cam.view(3.3)) && sig(cam.view(3.3)) === sig(camShuffled.view(3.3)),
  before: [pt(cam.view(0).centre), r(cam.view(0).R)], atFirst: [pt(cam.view(1).centre), r(cam.view(1).R)],
  creep: r(cam.view(2).R), creepCap: r(new M.MapCam(geo, [keys[0]], { creep: 1 }).view(100).R),
  landed: [pt(cam.view(8).centre), r(cam.view(8).R)], virginiaR: r(cam.view(4).R, 0), virginiaAt: (() => { const a = cam.anchor(4, 'Virginia'); return [r(a.x), r(a.y)]; })(), virginiaBox: cam.anchor(4, 'Virginia').box.map((x) => r(x, 0)),
  still: [cam.still(0.5), cam.still(1.5), cam.still(2.59), r(cam.still(3), 2), cam.still(5), cam.still(5, [[4.5, 5.5]]), cam.still(6, [[4.5, 5.5]]), cam.still(6, [[undefined, 5.5]])],
  calm: [r(cam.calm(1.5)), r(Math.min(...[6.8, 7.0, 7.2, 7.4].map((t) => cam.calm(t))))],
  anchor: [cam.anchor(4, 'Narnia'), cam.anchor(4, 'Virginia') !== null, cam.anchor(4, [180, 0])],
  disc: (() => { const d = cam.disc(8); return [r(d.x), r(d.y), r(d.r)]; })(),
  smearHold: (() => { const s = cam.smear(2, 2); return [s.scale, s.offset.map((x) => r(x, 6))]; })(),
  scales: cam.scales().map((x) => r(x, 0)),
};
const bad = [];
for (const k of [[], [{ t: NaN, centre: [0, 0] }], [{ t: undefined }]]) { try { new M.MapCam(geo, k); bad.push('made'); } catch { bad.push('threw'); } }
out.cam.bad = bad;

// the coarse version: through a fast move, in over its first px, out as it lands; never on a slow one
// (a slow turn, 20° of the globe in 2.5 s: at times past the probe's scene, so its move stays out of the motion log)
const slow = new M.MapCam(geo, [{ t: 201, centre: [0, 0], scale: 420 }, { t: 204, centre: [20, 0], move: 2.5 }]);
out.rough = {
  hold: [cam.rough(0.5), cam.rough(1.5), cam.rough(2.6)], rise: [cam.rough(2.62), cam.rough(2.7)], moving: [cam.rough(2.75), cam.rough(3.3), cam.rough(3.99), cam.rough(4)],
  landing: r(cam.rough(4 + DUR.move / 2)), landed: cam.rough(4 + DUR.move), second: [r(cam.rough(6.6)), cam.rough(7.2)],
  still: [cam.still(2.7), cam.still(2.75), cam.still(4 + DUR.move / 2)],
  slow: [201.6, 202.75, 203.9, 204.2].map((t) => slow.rough(t)), slowStill: [slow.still(202.75), slow.still(204.2)],
};

// coasts and land
const coast = geo.coastAlong([-75.24, 37.94], 280);
let len = 0;
for (let i = 1; i < coast.length; i++) len += M.geoKm(coast[i - 1], coast[i]);
out.coast = { n: coast.length, km: r(len, 0), near: r(Math.min(...coast.map((q) => M.geoKm(q, [-75.24, 37.94]))), 0), pacific: geo.coastAlong([-150, -50], 300).length, nan: geo.coastAlong([NaN, 0]).length };
out.land = { richmond: geo.isLand([-77.4, 37.5]), atlantic: geo.isLand([-74, 37]), bay: geo.isLand([-76.1, 37.5]), paris: geo.isLand([2.35, 48.85]), northSea: geo.isLand([3, 55]), nan: geo.isLand([NaN, 0]), wrapped: geo.isLand([2.35 + 360, 48.85]) };

// drawing, against the stand-in
const map = new M.GeoMap(geo, { on: 'ink' });
const c = new Ctx();
const hold1 = cam.view(1.5), hold2 = cam.view(2.0);
// (the linework: every path of more than a few points; the limb's circle is made each frame)
const strokes = (k) => k.filter((x) => (x[0] === 'stroke' || x[0] === 'fill') && x[1] && x[1].n > 4);
take(); let made0 = P2.made; map.draw(c, hold1, 1.5); const a1 = take(); const madeFirst = P2.made - made0;
made0 = P2.made; map.draw(c, hold2, 2.0); const a2 = take(); const madeHold = P2.made - made0;
out.draw = {
  creep: [r(hold1.R), r(hold2.R)],
  same: a1.length === a2.length && strokes(a1).length > 3 && strokes(a1).every((x, i) => x[1] === strokes(a2)[i][1]),
  widths: a1.filter((x) => x[0] === 'stroke').map((x) => r(x[2], 2)),
  clips: a1.filter((x) => x[0] === 'clip').length,
  madeFirst, madeHold,
};
const moving = cam.view(3.3); take(); made0 = P2.made; map.draw(c, moving, 3.3); const a3 = take();
out.draw.newOnMove = strokes(a3).some((x, i) => strokes(a2)[i] && x[1] !== strokes(a2)[i][1]);
take(); map.draw(c, moving, 3.3, { calm: 0 }); out.draw.calmFewer = take().filter((x) => x[0] === 'stroke').length < a3.filter((x) => x[0] === 'stroke').length;
take(); map.draw(c, hold1, 0.5, { t0: 1 }); out.draw.beforeT0 = take().length;
const deep = cam.view(9); take(); map.draw(c, deep, 9); const fineDeep = take(); out.draw.deepClips = fineDeep.filter((x) => x[0] === 'clip').length;

// the coarse version: nothing at 0; its sea, land and coast one detail down, the light and nothing else; at a
// share, the sea round the land and the light atop; its paths kept while the view only creeps; the hold's apart
const most = (k) => Math.max(0, ...k.filter((x) => x[0] === 'fill' && x[1]).map((x) => x[1].n));
take(); map.rough(c, deep, 0); out.rough.draw = { none: take().length };
map.rough(c, deep, 1); const rough1 = take();
map.rough(c, deep, 0.5); const roughHalf = take();
out.rough.draw.whole = { fills: rough1.filter((x) => x[0] === 'fill').map((x) => x[2] + '/' + x[3]), strokes: rough1.filter((x) => x[0] === 'stroke').length, clips: rough1.filter((x) => x[0] === 'clip').length, fineStrokes: fineDeep.filter((x) => x[0] === 'stroke').length };
out.rough.draw.half = roughHalf.filter((x) => x[0] === 'fill').map((x) => x[2] + '/' + x[3]);
out.rough.draw.coarser = [most(rough1), most(fineDeep)];
map.draw(c, hold1, 1.5); take(); made0 = P2.made; map.rough(c, hold1, 1); const roughFirst = P2.made - made0; made0 = P2.made; map.rough(c, hold2, 1); const roughHold = P2.made - made0;
made0 = P2.made; map.draw(c, hold2, 2.0); out.rough.draw.made = [roughFirst, roughHold, P2.made - made0]; take();

const R0 = map.route(c, hold1, MUMBAI, ASHBURN, 1.5, 2);
const routeBefore = take().length;
const R1 = map.route(c, hold1, MUMBAI, ASHBURN, 5, 2, { lift: 0.1, ticks: 1000, packet: { t0: 4.5 } });
const routeAfter = take().filter((x) => x[0] === 'stroke').length;
const Rn = map.route(c, hold1, [NaN, 0], ASHBURN, 5, 2);
const Ru = map.route(c, hold1, MUMBAI, ASHBURN, 5, undefined);
out.route = {
  before: { km: r(R0.km, 0), drawn: R0.drawn, head: R0.head, path: R0.path.length > 10, start: pt(R0.start), marks: routeBefore },
  after: { drawn: R1.drawn, head: R1.head, packet: R1.packet !== null, strokes: routeAfter, end: R1.end !== null },
  nan: { km: String(Rn.km), path: Rn.path.length, after: take().length }, noT0: { drawn: Ru.drawn, marks: take().length },
  pure: JSON.stringify(map.route(c, hold1, MUMBAI, ASHBURN, 3.1, 2, { lift: 0.1 })) === JSON.stringify(map.route(c, hold1, MUMBAI, ASHBURN, 3.1, 2, { lift: 0.1 })),
  mid: (() => { const m = map.route(c, hold1, MUMBAI, ASHBURN, 2.4, 2, { dur: 1 }); return { drawn: r(m.drawn), head: m.head !== null }; })(),
  undone: (() => { take(); const m = map.route(c, hold1, MUMBAI, ASHBURN, 9, 2, { until: 6 }); return { drawn: m.drawn, marks: take().length }; })(),
};
take();
out.place = { behind: map.place(c, v, [180, 0], 2, 1, { label: 'Nowhere' }), behindMarks: take().length, front: pt(map.place(c, v, [0, 0], 2, 1, { label: 'Null Island' })), texts: take().filter((x) => x[0] === 'text').length > 0 };
const nameAlpha = (rough, side) => { map.place(c, v, [0, 0], 2, 1, { label: 'Null Island', rough, side, gap: 40 }); return r(Math.max(...take().filter((x) => x[0] === 'text').map((x) => x[2]))); };
out.place.rough = [nameAlpha(0), nameAlpha(0.5), nameAlpha(1)];
const w1 = warns.length;
map.lit(c, hold1, [{ place: 'Atlantis', t0: 1, hero: true }], 2); out.lit = { unknown: take().length, warned: warns.slice(w1).some((w) => w.includes('Atlantis')) };
map.lit(c, deep, [{ place: 'Virginia', t0: 1, hero: true, from: ASHBURN }], 0.5); out.lit.before = take().length;
map.lit(c, deep, [{ place: 'Virginia', t0: undefined, hero: true }], 5); out.lit.noT0 = take().length;
map.lit(c, deep, [{ place: 'Virginia', t0: 1, hero: true, from: ASHBURN }, { place: 'Maryland', t0: 1.2 }], 5); const lit = take();
out.lit.after = { fills: lit.filter((x) => x[0] === 'fill').length, strokes: lit.filter((x) => x[0] === 'stroke').length, clips: lit.filter((x) => x[0] === 'clip').length };
map.lit(c, deep, [{ place: 'Virginia', t0: 1, until: 3 }], 5); out.lit.gone = take().length;
const landClip = (rough) => { map.lit(c, deep, [{ place: 'Virginia', t0: 1, hero: true, from: ASHBURN }], 5, { rough }); return take().find((x) => x[0] === 'clip')?.[1]?.n ?? 0; };
out.lit.coarse = [landClip(0), landClip(0.4), landClip(1)];
const sb = map.scaleBar(c, deep, 110, 1150, 5, 1); out.scaleBar = { text: take().filter((x) => x[0] === 'text').map((x) => x[1]).join(''), box: sb !== null };
map.scaleBar(c, deep, 110, 1150, 0.5, 1); out.scaleBar.before = take().length;
map.range(c, hold1, ASHBURN, 2000, 5, 1); out.range = take().length > 0;
map.range(c, hold1, ASHBURN, 0, 5, 1); out.range0 = take().length;
take(); const box = map.coastName(c, deep, 'Atlantic', coast, 9, 8.5, { size: 44, shift: 30 }); const named = take().filter((x) => x[0] === 'text').map((x) => x[1]).join('');
map.coastName(c, deep, 'Atlantic', coast, 8, 8.5); const early = take().length;
map.coastName(c, deep, 'Atlantic', [], 9, 8.5); const noCoast = take().length;
out.coastName = { box: box !== null && box !== undefined, named, before: early, empty: noCoast };

// the flat world
const flat = new M.GeoFlat(geo, { rect: [90, 520, 840, 420] });
const p = flat.project(LONDON);
out.flat = { inRect: p[0] > 90 && p[0] < 930 && p[1] > 520 && p[1] < 940, round: pt(flat.unproject(...p)), off: flat.unproject(5, 5), anchor: flat.anchor(fr)?.depth, nan: flat.project([NaN, 1]) };
take(); map.draw(c, flat, 1); const f1 = take(); map.draw(c, flat, 1); const f2 = take();
out.flat.same = f1.length === f2.length && f1.every((x, i) => x[1] === f2[i][1]);
map.lit(c, flat, [{ place: 'Brazil', t0: 0.5, hero: true }], 2); out.flat.lit = take().filter((x) => x[0] === 'fill').length;
const fr2 = map.route(c, flat, LONDON, NY, 3, 1, { lift: 0.2 }); out.flat.route = { drawn: fr2.drawn, km: r(fr2.km, 0) };

const enters = motion.filter((m) => m.k === 'enter');
out.motion = {
  cam: motion.filter((m) => m.k === 'cam').map((m) => [m.t0, m.t1, m.via]), creep: motion.filter((m) => m.k === 'creep').map((m) => m.rate),
  vias: [...new Set(enters.map((m) => m.via))].sort(), routeKm: enters.find((m) => m.via === 'route' && m.what === 'route')?.km, lit: enters.filter((m) => m.via === 'lit').map((m) => m.text).filter((x, i, a) => a.indexOf(x) === i),
};

console.log(JSON.stringify(out));
`;

let probed = null;
/** The probe's results (run once; on Windows bun is often an npm .cmd shim: the bun.exe it launches, as the factory runs it). */
function probe() {
  if (probed) return probed;
  const r = spawnSync(require("../lib/opus").resolveBin("bun"), ["-e", PROBE], { cwd: ENGINE, encoding: "utf8", windowsHide: true, timeout: 120000 });
  assert.equal(r.status, 0, r.stderr);
  probed = JSON.parse(String(r.stdout).trim().split("\n").pop());
  return probed;
}
const needs = { skip: !(hasBun && hasEngine) && "needs bun and the engine's install (npm run engine:install)", timeout: 150000 };

test("names: countries by the names people use and the atlas's own, US states by name or postal code; Georgia is the country; an unknown name is null, reported once", needs, () => {
  const { names, narniaWarns } = probe();
  assert.deepEqual(names, {
    usa: "United States of America", us: "United States of America", uk: "United Kingdom", britain: "United Kingdom", korea: "South Korea",
    drc: "Dem. Rep. Congo", drcLong: "Dem. Rep. Congo", ivory: "Côte d'Ivoire", czech: "Czechia", macedonia: "Macedonia",
    bosnia: "Bosnia and Herz.", southSudan: "S. Sudan", georgia: "Georgia", georgiaState: "Georgia", ga: "Georgia", va: "Virginia",
    virginia: "Virginia", dc: "District of Columbia", accent: "Côte d'Ivoire",
    narnia: null, narnia2: null, empty: null, nil: null, stateOfCountry: null, countryOfState: null,
  });
  assert.equal(narniaWarns, 1, "a name it does not know is reported once, however often it is asked");
});

test("places: a country's centroid and bounds from its main body (the contiguous US, mainland France with Corsica), its area every part's", needs, () => {
  const { usa, france } = probe();
  assert.deepEqual(usa.bounds, [[-124.71, 24.54], [-66.99, 49.37]], "Alaska and Hawaii are not the main body");
  assert.deepEqual(usa.centroid, [-98.81, 39.89], "near Lebanon, Kansas");
  assert.ok(usa.area > 9300 && usa.area < 9600, `the whole country, Alaska with it: ${usa.area} thousand km²`);
  assert.deepEqual([usa.kind, usa.id], ["country", "840"]);
  assert.ok(usa.body > 100 && usa.body <= 400, "points round the main body for a fit");
  assert.deepEqual(france.centroid, [2.57, 46.51]);
  assert.deepEqual(france.bounds, [[-4.76, 41.39], [9.56, 51.1]], "Brittany to Corsica: French Guiana is not the main body");
});

test("loading: the atlases read once and shared; the states only when asked (the miss says how); a scale past the coasts loaded warns once until geo.detail loads them", needs, () => {
  const { loading } = probe();
  assert.deepEqual(loading.loaded, ["50m", "110m"]);
  assert.equal(loading.shared, true);
  assert.equal(loading.noStates, null);
  assert.equal(loading.statesHint, true, "the warning names loadGeo({ states: true })");
  assert.deepEqual(loading.full, ["10m", "50m", "110m"]);
  assert.deepEqual(loading.counts, [true, 56], "every country; the 50 states, DC and the territories");
  assert.equal(loading.detailWarns, 1);
  assert.deepEqual(loading.after, ["10m", "50m", "110m"]);
});

test("distances: great circles on the Earth's mean radius; the arc's points even along it, its ends exact; NaN in, NaN out", needs, () => {
  const { km, gc } = probe();
  assert.deepEqual(km, { mumbaiAshburn: 12855, londonNY: 5570, same: 0, nan: "NaN", antipode: 20015 });
  assert.equal(gc.n, 9, "n segments, n + 1 points");
  assert.deepEqual([gc.first, gc.last], [[-0.13, 51.51], [-74, 40.71]]);
  assert.equal(gc.half, 0.5, "the middle point halfway along");
  assert.deepEqual(gc.same, [[-0.13, 51.51], [-0.13, 51.51], [-0.13, 51.51]], "a route of no length stays put");
});

test("the view: orthographic about its anchor, the far side hidden (a lifted point shows past the limb), unproject its inverse; its disc and km per px", needs, () => {
  const { view } = probe();
  assert.deepEqual([view.centre, view.east, view.north], [[540, 960], [960, 960], [540, 750]]);
  assert.equal(view.behind, null);
  assert.deepEqual(view.lifted, [1085.6, 960], "half the Earth's radius up, 120° round: past the limb");
  assert.equal(view.nan, null);
  assert.deepEqual([view.un, view.off, view.round], [[0, 0], null, [23.5, -41.2]]);
  assert.deepEqual(view.depth, [1, 0, -1]);
  assert.deepEqual(view.disc, { x: 540, y: 960, r: 420 });
  assert.equal(view.kmPerPx, 15.169);
});

test("anchors for a cut: a point with its pin's box, a country's centroid with its main body's box, null where the globe hides it; the camera's at t", needs, () => {
  const { anchor, cam } = probe();
  assert.deepEqual(anchor.point, { x: 540, y: 960, box: [524, 944, 32, 32], depth: 1 }, "a box as seams' Rect [x, y, w, h], as carry() takes it");
  assert.equal(anchor.hidden, null);
  assert.deepEqual([anchor.france.x, anchor.france.y, anchor.france.depth], [554, 977, 1]);
  assert.ok(anchor.france.w > 300 && anchor.france.w < 400 && anchor.france.h > 280 && anchor.france.h < 370, `about 1,000 km across at 3.2 km a px (${anchor.france.w} x ${anchor.france.h})`);
  assert.deepEqual(cam.anchor, [null, true, null], "an unknown name and a place behind the globe give null");
  const [x, y, w, h] = cam.virginiaBox;
  assert.ok(x >= 90 && x + w <= 930 && y >= 330 && y + h <= 1150, `a fit lands the place in its rect (${cam.virginiaBox})`);
  assert.ok(Math.abs(x + w / 2 - 510) <= 1 && Math.abs(y + h / 2 - 740) <= 1 && w >= 700, "centred, its width filled but for the pad");
  assert.deepEqual(cam.disc, [...cam.virginiaAt, 9000], "the globe's disc at t: the next key keeps the fitted place's screen point");
});

test("the smooth zoom is van Wijk and Nuij's, as d3's interpolateZoom", needs, () => {
  assert.ok(probe().zoomErr < 1e-9, `at most ${probe().zoomErr} off d3`);
});

test("the camera: pure in t whatever the keys' order; holds before its first key; creeps in at most 25%; lands on its keys; keys without a finite t throw", needs, () => {
  const { cam } = probe();
  assert.equal(cam.pure, true);
  assert.deepEqual(cam.before, cam.atFirst);
  assert.deepEqual(cam.atFirst, [[60, 10], 500]);
  assert.equal(cam.creep, 510, "2% a second, one second into the hold");
  assert.equal(cam.creepCap, 625);
  assert.deepEqual(cam.landed, [[-75, 38], 9000]);
  assert.equal(cam.virginiaR, 6046);
  assert.deepEqual(cam.bad, ["threw", "threw", "threw"], "no keys, a NaN t, an undefined t (a word not found)");
  assert.deepEqual(cam.scales, [500, 625, 6046, 7557, 9000, 11250], "every radius it holds at or creeps to, for geo.detail");
});

test("the still layer's draw time: a hold's start (busy spans redrawn, then held from their end), t itself while the camera moves; calm only on a fast move; smear still on its own frame", needs, () => {
  const { cam } = probe();
  assert.deepEqual(cam.still, [1, 1, 1, 3, 4, 5, 5.5, 4], "0.5, 1.5, 2.59 hold; 3 moves; 5 holds from 4; 5 busy; 6 held from the busy span's end; a span without times ignored");
  assert.equal(cam.calm[0], 1, "a hold is calm");
  assert.ok(cam.calm[1] < 0.6, `the dive's middle eases the finest finish out (${cam.calm[1]})`);
  assert.deepEqual(cam.smearHold, [[1, 1], [0, 0]]);
});

test("coasts: coastAlong a stretch of about the km asked on the nearest coast, short of a cape; nothing far from one or for NaN; isLand by the finest coasts loaded", needs, () => {
  const { coast, land } = probe();
  assert.ok(coast.km >= 120 && coast.km <= 290, `${coast.km} km of the Delmarva coast for 280 asked (cut where it turns round Cape Charles)`);
  assert.ok(coast.n > 20 && coast.near <= 30, "evenly sampled, through the coast nearest the point");
  assert.deepEqual([coast.pacific, coast.nan], [0, 0]);
  assert.deepEqual(land, { richmond: true, atlantic: false, bay: false, paris: true, northSea: false, nan: false, wrapped: true });
});

test("the coarse version: 1 through a fast move, coming in over its first px with the hold's layer kept under it, giving way over DUR.move as it lands; never on a slow move", needs, () => {
  const { rough } = probe();
  assert.deepEqual(rough.hold, [0, 0, 0], "before the first key, through the hold, at the move's start");
  assert.ok(rough.rise[0] > 0 && rough.rise[0] < 0.01 && rough.rise[1] > 0.2 && rough.rise[1] < 0.6, `in over the first px the move travels (${rough.rise})`);
  assert.deepEqual(rough.moving, [1, 1, 1, 1], "through the move, to the frame it lands on");
  assert.ok(rough.landing > 0 && rough.landing < 0.1, `the fine finish mostly in halfway through DUR.move (${rough.landing})`);
  assert.equal(rough.landed, 0);
  assert.deepEqual(rough.second, [0, 1], "the dive from Virginia to the coast is fast too");
  assert.deepEqual(rough.still, [1, 2.75, 4], "the hold's layer kept while the coarse version comes in; redrawn each frame once it is in; the landing's hold drawn once");
  assert.deepEqual(rough.slow, [0, 0, 0, 0], "a slow turn of the globe is drawn fine");
  assert.deepEqual(rough.slowStill, [202.75, 204], "t while it moves, as before");
});

test("drawing the coarse version: nothing at 0; the sea, the land and its coasts one detail down and the light, no other linework and no clip; at a share the sea round the land and the light atop; its paths kept through a creep, the hold's apart", needs, () => {
  const { draw } = probe().rough;
  assert.equal(draw.none, 0);
  assert.deepEqual(draw.whole.fills, ["nonzero/source-over", "nonzero/source-over", "nonzero/source-over"], "the sea, the land, the light");
  assert.equal(draw.whole.strokes, 1, "the coast alone (the frame is all globe: no limb)");
  assert.ok(draw.whole.fineStrokes >= 5, `the fine map's linework (${draw.whole.fineStrokes} strokes)`);
  assert.equal(draw.whole.clips, 0);
  assert.deepEqual(draw.half, ["evenodd/source-over", "nonzero/source-over", "nonzero/source-atop"], "one sheet over the hold's map: it shows through evenly");
  const [coarse, fine] = draw.coarser;
  assert.ok(coarse > 0 && coarse < fine / 1.5, `the land at 1:50m against 1:10m (${coarse} points against ${fine})`);
  assert.deepEqual(draw.made, [3, 1, 1], "the disc, land and coast made once, then only the disc through the creep; the hold's linework untouched (the limb's circle)");
});

test("drawing a globe: a hold makes its linework once (a later frame of it reuses every path), a move afresh; hairlines a px on screen; no clip; calm drops the finest finish; nothing before t0", needs, () => {
  const { draw } = probe();
  assert.deepEqual(draw.creep, [505, 510], "two frames of one hold, creeping in");
  assert.equal(draw.same, true, "the same paths, scaled to the frame");
  assert.ok(draw.madeFirst >= 5 && draw.madeHold <= 1, `${draw.madeFirst} paths made, then ${draw.madeHold} (the limb's circle)`);
  assert.equal(draw.newOnMove, true);
  assert.ok(draw.widths.every((w) => [1, 2, 2.5].includes(w)) && draw.widths.includes(2) && draw.widths.includes(2.5), `hairlines at 1 px, the coast at 2, the limb 2.5 (${draw.widths})`);
  assert.equal(draw.clips, 0, "a clip costs every line a mask a frame");
  assert.equal(draw.calmFewer, true);
  assert.equal(draw.beforeT0, 0);
  assert.equal(draw.deepClips, 1, "close in, only the states' dashes kept to the land");
});

test("routes: the true km from the first frame; nothing before t0, without one, or for NaN; the hot pen while it draws; the packet; its ends null behind the globe; undone after until", needs, () => {
  const { route } = probe();
  assert.deepEqual(route.before, { km: 12855, drawn: 0, head: null, path: true, start: [646.39, 918.22], marks: 0 });
  assert.deepEqual(route.after, { drawn: 1, head: null, packet: true, strokes: 5, end: false }, "the track, the arc, the ticks, the packet's trail and ring; Ashburn behind the globe");
  assert.deepEqual(route.mid, { drawn: 0.26, head: true }, "inOutCubic(0.4) of it drawn, the pen showing");
  assert.deepEqual(route.nan, { km: "NaN", path: 0, after: 0 });
  assert.deepEqual(route.noT0, { drawn: 0, marks: 0 });
  assert.deepEqual(route.undone, { drawn: 0, marks: 0 });
  assert.equal(route.pure, true);
});

test("on the map: pins hidden behind the globe; lit places on their word (an unknown one warned), each state kept to the coast; range rings; a scale bar in round km; a sea's name", needs, () => {
  const { place, lit, scaleBar, range, range0, coastName } = probe();
  assert.deepEqual(place, { behind: null, behindMarks: 0, front: [540, 960], texts: true, rough: [1, 0.5, 0] }, "its name gives way with the coarse version");
  assert.deepEqual([lit.unknown, lit.warned, lit.before, lit.noT0, lit.gone], [0, true, 0, 0, 0]);
  const [fine, half, coarse] = lit.coarse;
  assert.ok(half === fine && coarse > 0 && coarse < fine / 1.5, `a state kept to the coarse coasts once they are most of the map (${lit.coarse} points)`);
  assert.deepEqual(lit.after, { fills: 2, strokes: 3, clips: 3 }, "two states filled; the hero's tint band and both outlines; each state clipped to the land, the band to its fill");
  assert.deepEqual(scaleBar, { text: "100 km", box: true, before: 0 });
  assert.deepEqual([range, range0], [true, 0]);
  assert.deepEqual(coastName, { box: true, named: "Atlantic", before: 0, empty: 0 });
});

test("the flat world: Equal Earth in its rect, unproject its inverse (null off the map), its paths made once; lit places and routes on it", needs, () => {
  const { flat } = probe();
  assert.deepEqual(flat, { inRect: true, round: [-0.13, 51.51], off: null, anchor: 1, nan: null, same: true, lit: 1, route: { drawn: 1, km: 5570 } });
});

test("the motion log: the camera's moves and creep under its entry, each entrance with its via, the route's km; an unknown place logs nothing", needs, () => {
  const { motion } = probe();
  assert.deepEqual(motion.cam, [[2.6, 4, "MapCam"], [6.6, 8, "MapCam"]]);
  assert.ok(motion.creep.includes(0.02));
  for (const via of ["lit", "marker", "range", "route", "scaleBar", "textAlong"]) assert.ok(motion.vias.includes(via), via);
  assert.equal(motion.routeKm, 12855);
  assert.deepEqual(motion.lit, ["Virginia", "Maryland", "Brazil"]);
});
