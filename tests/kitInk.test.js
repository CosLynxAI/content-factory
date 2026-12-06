// The kit's ink (engine/src/engine/graphics/ink.ts): every line drawn by hand from its seed (rough.js, vendored),
// as pressure strokes (perfect-freehand, vendored) by one of ten pens (rough.js and perfect-freehand each own one), filled by one hatch engine and drawn on by
// length. Run under bun against a Canvas2D stand-in that records every fill: the same seed draws the same hand,
// a seed of 0 is refused, trim() cuts any polyline by arc length, the outline comes before its hatch, a darker tone
// lays more ink, the hatch keeps inside its outline, the weight sits on the side away from the light, a boil stays
// within its amplitude, the labels never sit on each other, and a shape draws nothing before its word and all of
// it by its end; the painted fills (wash, dry, carve, grain) are their seed's and arrive over time, inkReveal keeps the stage order inside its window.
require("./_env"); // isolated even when run on its own
const test = require("node:test");
const assert = require("node:assert/strict");
const path = require("node:path");
const { spawnSync } = require("node:child_process");

const { hasBun, hasEngine } = require("./_fixtures");

const ENGINE = path.join(__dirname, "..", "engine");

const PROBE = String.raw`
let calls = [];
class P2 { constructor() { this.n = 0; } moveTo() { this.n++; } lineTo() { this.n++; } quadraticCurveTo() { this.n++; } arc() { this.n++; } closePath() {} rect() { this.n++; } }
globalThis.Path2D = P2;
class Ctx {
  constructor() { this.T = [1, 0, 0, 1, 0, 0]; this.stack = []; this.fillStyle = '#000'; this.strokeStyle = '#000'; this.lineWidth = 1; this.globalAlpha = 1; this.dash = []; this.canvas = { width: 1080, height: 1920 }; }
  save() { this.stack.push([this.T.slice(), this.fillStyle, this.strokeStyle, this.lineWidth, this.globalAlpha, this.dash]); }
  restore() { const s = this.stack.pop(); if (s) [this.T, this.fillStyle, this.strokeStyle, this.lineWidth, this.globalAlpha, this.dash] = s; }
  translate(x, y) { const [a, b, c, d, e, f] = this.T; this.T = [a, b, c, d, e + a * x + c * y, f + b * x + d * y]; }
  scale(sx, sy) { const [a, b, c, d, e, f] = this.T; this.T = [a * sx, b * sx, c * sy, d * sy, e, f]; }
  rotate() {} setTransform(a, b, c, d, e, f) { this.T = [a, b, c, d, e, f]; } transform() {}
  getTransform() { const [a, b, c, d, e, f] = this.T; return { a, b, c, d, e, f }; }
  fill(p) { calls.push(['fill', this.fillStyle, p && p.n]); } stroke(p) { calls.push(['stroke', this.strokeStyle, this.lineWidth, this.dash.join(',')]); }
  setLineDash(d) { this.dash = d; }
  beginPath() {} moveTo() {} lineTo() {} closePath() {} arc() {} rect() {} ellipse() {} clip() {} fillRect() {} strokeRect() {} quadraticCurveTo() {} bezierCurveTo() {} drawImage() {} fillText() {} measureText(s) { return { width: s.length * 10 }; }
  createLinearGradient() { return { addColorStop() {} }; } createRadialGradient() { return { addColorStop() {} }; } createPattern() { return { setTransform() {} }; }
  createImageData(w, h) { return { width: w, height: h, data: new Uint8ClampedArray(w * h * 4) }; } putImageData() {} getImageData(x, y, w, h) { return this.createImageData(w, h); }
}
globalThis.document = { createElement: () => ({ width: 0, height: 0, getContext: () => new Ctx() }) };
const S = await import('./src/engine/graphics/ink.ts');
const r2 = (v) => Math.round(v * 100) / 100;
const out = {};
const sig = (s) => JSON.stringify(s.strokes.map((x) => [x.fill, x.pts.map((p) => p.map(r2)), x.p.map(r2)]));
const R = [100, 200, 300, 160];
const a = S.inkRect(R, { seed: 7, fill: 'hatch' }), b = S.inkRect(R, { seed: 7, fill: 'hatch' }), d = S.inkRect(R, { seed: 8, fill: 'hatch' });
out.det = [sig(a) === sig(b), sig(a) === sig(d)];
out.order = a.strokes.map((x) => (x.fill ? 1 : 0)).join('');
const st = a.strokes.find((x) => !x.fill), m = Math.floor(st.p.length / 2);
out.pressure = [r2(st.p[0]), r2(st.p[m]), r2(st.p.at(-1))];
const thr = (f) => { try { f(); return null; } catch (e) { return String(e.message).slice(0, 40); } };
out.throws = [thr(() => S.inkRect([0, 0, 10, 10], { seed: 0 })), thr(() => S.inkFill([0, 0, 10, 10], { seed: 0 })), thr(() => S.inkLine([0, 0], [10, 0], { seed: 3 }))];
const L = [[0, 0], [10, 0], [10, 10]];
const len = (p) => p.reduce((s, q, i) => (i ? s + Math.hypot(q[0] - p[i - 1][0], q[1] - p[i - 1][1]) : 0), 0);
out.trim = [S.trim(L, 2, 15), r2(len(S.trim(L, 2, 15))), S.trim(L, 5, 5)];
// a darker tone lays more ink (length x width of its hatch), every hatch stroke inside the region and 4 px
const ink = (tone, mode = 'hatch') => S.inkFill(R, { seed: 5, mode, pen: 'pencil', tone }).strokes.reduce((s, x) => s + x.len * x.width, 0);
out.tone = [ink(0.25), ink(0.8), ink(0.8, 'cross'), ink(0.9, 'engrave') > 0];
const inside = (s) => s.strokes.every((x) => x.pts.every(([px, py]) => px >= R[0] - 4 && px <= R[0] + R[2] + 4 && py >= R[1] - 4 && py <= R[1] + R[3] + 4));
out.inside = ['hatch', 'cross', 'engrave', 'section'].map((mode) => inside(S.inkFill(R, { seed: 9, mode, pen: 'marker', tone: 0.7 })));
// the light-side weight: a brush circle (light from the upper left) is heavier on its lower right than its upper left
const ring = S.inkEllipse(500, 500, 200, 200, { seed: 4, pen: 'brush', hand: 0 }).strokes.filter((x) => !x.fill);
const side = (sgn) => { const v = []; for (const s of ring) s.pts.forEach(([x, y], i) => { if (sgn * ((x - 500) + (y - 500)) > 200) v.push(s.p[i]); }); return v.reduce((p, q) => p + q, 0) / Math.max(1, v.length); };
out.light = [r2(side(-1)), r2(side(1))];
// a boil moves every point by no more than its amplitude (and a hair for the knots between)
const sq = S.inkRect([0, 0, 400, 400], { seed: 3, pen: 'marker' }), bo = S.boiled(sq, 2, 3);
const bb = (s) => S.bbox(s.strokes.flatMap((x) => x.pts));
out.boil = bb(sq).map((v, i) => r2(Math.abs(v - bb(bo)[i])));
// drawn on: nothing before its word, more on, every stroke by its end, then done
const fills = (t) => { calls = []; const r = S.drawInk(new Ctx(), a, t, 1, { dur: 0.5 }); return [calls.filter((k) => k[0] === 'fill').length, r.done]; };
out.draw = [fills(0.9), fills(1.3), fills(4)];
calls = []; S.drawInk(new Ctx(), a, 5, undefined, {}); out.unsaid = calls.length;
// labels: never on each other, each near its part
const items = Array.from({ length: 6 }, (_, i) => ({ w: 220, h: 56, anchor: [[400 + (i % 2) * 40, 500 + i * 20]] }));
const got = S.inkLabels(items, { area: [90, 250, 990, 1180] }), rects = got.filter(Boolean).map((g) => [g.at[0], g.at[1] - 28, g.at[0] + 220, g.at[1] + 28]);
out.labels = { placed: rects.length, overlap: rects.some((p, i) => rects.some((q, j) => j > i && p[0] < q[2] && q[0] < p[2] && p[1] < q[3] && q[1] < p[3])) };
// a note (no leader) may sit far off its part, clear of a taken box; a label keeps its leader under 280 px
const far = { w: 300, h: 60, anchor: [[540, 700]] }, taken = [[0, 250, 1080, 1000]], A = { area: [90, 250, 990, 1180], taken };
const note = S.inkLabels([{ ...far, reach: 900 }], A)[0], lab = S.inkLabels([far], A)[0];
out.reach = [!!note && note.at[1] - 30 >= 1000, !!lab && Math.hypot(lab.to[0] - 540, lab.to[1] - 700) <= 280];
// a dense drawing (a rough look's ten thousand stroke segments, its left half hatched): its labels placed fast
const dense = [];
for (let y = 260; y < 1170; y += 3) for (let x = 100; x < 540; x += 12) dense.push([[x, y], [x + 10, y + 2]]);
const t0 = performance.now(), packed = S.inkLabels(Array.from({ length: 10 }, (_, i) => ({ w: 200, h: 50, anchor: [[560, 300 + i * 85], [600, 330 + i * 85]] })), { area: [90, 250, 990, 1180], segs: dense });
out.dense = { segs: dense.length, ms: performance.now() - t0, placed: packed.filter(Boolean).length, onStrokes: packed.filter(Boolean).some((g) => g.at[0] < 540) };
// a two-point brush stroke still inks a ribbon with round caps
calls = []; S.brushStroke(new Ctx(), [[0, 0], [100, 0]], 6, 0, '#ffffff', { taper: [0.2, 0] }); out.brush = calls.filter((k) => k[0] === 'fill').map((k) => k[2]);
const k0 = S.writeProgress(1, 1, 0);
out.zeroDuration = [k0, S.writeProgress(1.1, 1, 0)];
// the example's poses: a point carried by a pose and back is where it started
const X = await import('./src/scenes/example-ink.ts');
const pose = { dx: 30, dy: -150, rot: 0.4, sx: 1.2, sy: 0.9, level: 1, show: 1 }, q = X.unposed([540, 1040], pose, X.posed([540, 1040], pose, [120, 300]));
out.posed = [r2(q[0]), r2(q[1]), X.posed([0, 0], { ...pose, rot: 0, sx: 1, sy: 1 }, [10, 10]).map(r2)];
// a torn card piece with a stitch: one dashed ring (6 on 5) sewn round it; none without
const Pr = await import('./src/engine/graphics/props.ts');
const stitched = (stitch) => { calls = []; Pr.piece(new Ctx(), [[0, 0], [200, 0], [200, 200], [0, 200]], { paper: 'card', seed: 3, stitch }); return calls.filter((k) => k[0] === 'stroke' && k[3] === '6,5').length; };
out.stitch = [stitched(true), stitched(false)];
// paint: a mask's coverage (even-odd: a hole stays bare), a blur keeps its sum and spreads
const sq2 = (x, y, s) => [[x, y], [x + s, y], [x + s, y + s], [x, y + s]];
const sum = (a) => a.reduce((s, v) => s + v, 0);
out.mask = [r2(sum(S.paintMask([sq2(5, 5, 10)], 0, 0, 20, 20, 1))), r2(sum(S.paintMask([sq2(5, 5, 10), sq2(8, 8, 4)], 0, 0, 20, 20, 1))), r2(sum(S.paintMask([sq2(5, 5, 10)], 0, 0, 40, 40, 2)))];
const spot = new Float32Array(21 * 21); spot[10 * 21 + 10] = 1; const bl = S.paintBlur(spot, 21, 21, 2);
out.blur = [r2(sum(bl)), bl[10 * 21 + 10] < 0.5, bl[10 * 21 + 13] > 0];
// the stage-by-stage reveal: masses, shapes, detail, texture in order, inside the window; a word's time kept; an overfull stage fits
const rv = S.inkReveal([{ stage: 'texture' }, { stage: 'masses', weight: 3 }, { stage: 'detail' }, { stage: 'shapes' }, { stage: 'detail', at: 6 }], 1, 9);
out.reveal = { order: [1, 3, 2, 0].map((i) => r2(rv[i].t0)), end: r2(Math.max(...rv.map((x) => x.t0 + x.dur))), at: r2(rv[4].t0), start: r2(Math.min(...rv.map((x) => x.t0))) };
const many = S.inkReveal(Array.from({ length: 300 }, () => ({ stage: 'detail' })), 0, 4);
out.revealMany = r2(Math.max(...many.map((x) => x.t0 + x.dur)));
// a tube round a line: closed, about w0 wide at its start
const tube = S.inkTube([[0, 0], [100, 0], [200, 0]], 20, 8, 3), tb = S.bbox(tube), nearStart = tube.filter(([x]) => x > 18 && x < 26).map(([, y]) => y);
out.tube = [tube.length > 10, r2(tb[0]), r2(Math.max(...nearStart) - Math.min(...nearStart))];
// each material: deterministic from its seed, its paint on the region, arriving over time (a wash from the light, upper left)
const reg = [sq2(100, 100, 200)];
const fp = (p) => p.layers().map((L) => { let h = 0; for (let i = 0; i < L.rgba.length; i += 97) h = (h * 31 + L.rgba[i] + L.when[i >> 2]) >>> 0; return h; }).join(',');
out.paint = ['wash', 'dry', 'carve', 'grain'].map((mode) => {
  const p = new S.InkPaint(reg, mode, '#336699', {}, 5), q = new S.InkPaint(reg, mode, '#336699', {}, 5), o = new S.InkPaint(reg, mode, '#336699', {}, 6), L = p.layers()[0];
  let on = 0, lo = 65535, hi = 0, ul = [0, 0], lr = [0, 0];
  for (let j = 0; j < L.h; j++) for (let i = 0; i < L.w; i++) { const k = j * L.w + i; if (L.rgba[k * 4 + 3] < 8) continue; on++; lo = Math.min(lo, L.when[k]); hi = Math.max(hi, L.when[k]); const X = L.x + i / L.res, Y = L.y + j / L.res; if (X < 160 && Y < 160) { ul[0] += L.when[k]; ul[1]++; } if (X > 240 && Y > 240) { lr[0] += L.when[k]; lr[1]++; } }
  return { mode, det: fp(p) === fp(q), other: fp(p) !== fp(o), cover: r2(on / (200 * 200)), spread: hi - lo > 20000, light: ul[0] / Math.max(1, ul[1]) < lr[0] / Math.max(1, lr[1]), spans: p.layers().every((x) => x.span[0] >= 0 && x.span[1] <= 1 && x.span[0] < x.span[1]) };
});
out.fillPaint = [S.inkFill([100, 100, 200, 200], { seed: 4, mode: 'wash' }).paint instanceof S.InkPaint, S.inkFill([100, 100, 200, 200], { seed: 4, mode: 'hatch' }).paint ?? null];
// drawPaint: nothing at k <= 0, its layers drawn once begun; the paint that has arrived grows with k
const pnt = new S.InkPaint(reg, 'wash', '#336699', {}, 5), imgs = (k) => { let n = 0; const cx = new Ctx(); cx.drawImage = () => { n++; }; S.drawPaint(cx, pnt, k); return n; };
const shown = (k) => { S.drawPaint(new Ctx(), pnt, k); const L = pnt.layers()[0]; let n = 0; for (let i = 3; i < L.img.data.length; i += 4) if (L.img.data[i] > 0) n++; return n; };
out.drawPaint = [imgs(0), imgs(-1), imgs(0.5) > 0, shown(0.3) < shown(0.7)];
// the tooth: laid over the rect, nothing at 0
const tooth = (a) => { let n = 0; const cx = new Ctx(); cx.fillRect = () => { n++; }; S.inkTooth(cx, [0, 0, 1080, 1920], a); return n; };
out.tooth = [tooth(0), tooth(0.5)];
// the looks: each a known pen and fill; a painted look's fill is a paint
out.looks = Object.entries(S.INK_LOOKS).map(([k, v]) => [k, !!S.PENS[v.pen], v.fill, v.tooth, v.label ? v.label.font : null]);
// a label whose part runs down a card's left edge, asked for its left: kept 24 px inside the card, flipped to the right
const desk = [[[0, 0], [1080, 0], [1080, 1920], [0, 1920]], sq2(300, 300, 600)], own = [[[310, 380], [350, 380], [350, 880], [310, 880]]];
const edgeItem = { w: 220, h: 56, anchor: [[330, 380], [330, 630], [330, 880]], prefer: [120, 630] };
const free = S.inkLabels([edgeItem], { area: [90, 250, 990, 1180] })[0], kept = S.inkLabels([{ ...edgeItem, masses: [desk, own] }], { area: [90, 250, 990, 1180], margin: 24 })[0];
out.edge = { free: free && r2(free.at[0]), kept: kept && [r2(kept.at[0]), r2(kept.at[1]), r2(kept.to[0])] };
// a clip keeps the paint inside it; an even wash (vary) is less patchy than the default
const cover = (p) => { const L = p.layers()[0]; let n = 0; for (let i = 3; i < L.rgba.length; i += 4) if (L.rgba[i] > 8) n++; return n; };
const spread = (p) => { const L = p.layers()[0], v = []; for (let i = 3; i < L.rgba.length; i += 4) if (L.rgba[i] > 8) v.push(L.rgba[i]); const m = v.reduce((a, x) => a + x, 0) / v.length; return Math.sqrt(v.reduce((a, x) => a + (x - m) ** 2, 0) / v.length); };
out.clip = r2(cover(new S.InkPaint(reg, 'dry', '#336699', { clip: [sq2(100, 100, 100)] }, 5)) / cover(new S.InkPaint(reg, 'dry', '#336699', {}, 5)));
out.vary = spread(new S.InkPaint(reg, 'wash', '#336699', { vary: 0.04, gran: 0 }, 5)) < spread(new S.InkPaint(reg, 'wash', '#336699', { gran: 0 }, 5));
// the reusable figures: each expands into plain parts of one group, the label on its first, in stage order a painter keeps
const ex = X.expandParts([{ head: { at: [540, 700], size: [250, 300], hair: '#E2D9C3', glasses: '#0C1611', beard: '#F6F2E8' }, label: 'the cook' }, { hand: { at: [400, 1000], size: 120, holds: { to: [600, 1100] } } }, { toaster: { at: [540, 1500], size: [480, 330], on: { pop: 'pops' } } }, { walker: { hip: [300, 1300], h: 560, holds: 'can' } }, { bowl: { at: [540, 1200], size: [340, 116] } }, { bottle: { at: [900, 1300], size: [94, 372], label: { ink: '#EFE8D6', from: 0.2, to: 0.5 } } }, { jacket: { neck: [540, 820], shoulders: [200, 880, 880, 890], bottom: 1300 } }, { cup: { at: [1000, 1300], size: [80, 160] } }, { rect: [0, 0, 10, 10] }, { head: { size: [1, 1] } }]);
const groups = [...new Set(ex.map((p) => p.group ?? null))];
out.expand = { n: ex.length, groups: groups.length, label: ex.filter((p) => p.label).map((p) => p.label), plain: ex.every((p) => !['head', 'hand', 'toaster', 'walker', 'bowl', 'bottle', 'jacket', 'cup'].some((k) => k in p)), shapes: ex.every((p) => p.rect || p.ellipse || p.poly || p.line || p.path || p.arrow) };
const bare = X.headParts({ at: [540, 700], size: [250, 300] }).length, full = X.headParts({ at: [540, 700], size: [250, 300], hair: '#ccc', glasses: '#000', beard: '#fff' }).length;
out.head = [bare > 8, full > bare + 20, X.headParts({ at: [540, 700], size: [250, 300] }).every((p) => !p.clip || p.clip.length >= 3)];
const tp = X.toasterParts({ at: [540, 1400], size: [480, 330], on: { bend: 'bends', trip: 'trips', pop: 'pops' }, labels: { strip: 'strip bends', latch: 'latch trips' } });
out.toaster = { acts: tp.flatMap((p) => (p.acts ?? []).map((a) => p.group + ':' + a.kind + ':' + a.word)).sort(), labels: tp.filter((p) => p.label).map((p) => p.label).sort(), top: r2(Math.min(...tp.flatMap((p) => (p.poly ?? []).map((q) => q[1])))), none: X.toasterParts({ size: [1, 1] }).length };
out.walker = [X.walkerParts({ hip: [300, 1300], h: 560 }).length, X.walkerParts({ hip: [300, 1300], h: 560, holds: 'can' }).length, X.walkerParts({ hip: [300, 1300], h: 560, facing: -1 }).every((p) => !p.poly || p.poly.every(([x]) => x < 420))];
// a scrawl (the stroke fonts read from disk): nothing before its word or once it has left; a scribble that grows,
// then the word boiling (a new jitter each drawing, held for a drawing's two frames), then a scribble going
const fs = await import('node:fs'); globalThis.fetch = async (u) => ({ text: async () => fs.readFileSync(u, 'utf8') });
// (bun has no DOMParser: the font's tags and attributes read by pattern, enough for its glyphs)
const elOf = (s) => { const a = {}; for (const m of s.matchAll(/([\w:-]+)="([^"]*)"/g)) a[m[1]] = m[2]; return { getAttribute: (k) => a[k] ?? null }; };
globalThis.DOMParser = class { parseFromString(txt) { const all = (tag) => [...txt.matchAll(new RegExp('<' + tag + '[\\s/>]([^>]*)>', 'g'))].map((m) => elOf(m[1])); return { querySelector: (t) => all(t)[0] ?? null, querySelectorAll: (t) => all(t) }; } };
await (await import('./src/engine/stroke.ts')).loadStrokeFonts();
class PH { constructor() { this.h = 0; this.n = 0; } moveTo(x, y) { this.h += x * 1.3 + y; this.n++; } lineTo(x, y) { this.h += x * 1.3 + y; this.n++; } arc(x, y) { this.h += x + y; } closePath() {} }
globalThis.Path2D = PH;
const scr = (t) => { const fills = [], cx = new Ctx(); cx.fill = (p) => fills.push(p); const b = S.inkScrawl(cx, 'climb', 540, 700, t, 1, { until: 3, font: 'script' }); return { on: !!b, n: fills.length, w: r2(fills.reduce((a, p) => a + p.n, 0)), h: r2(fills.reduce((a, p) => a + p.h, 0)) }; };
out.scrawl = { before: scr(0.9), arrive: [scr(1.0), scr(1.2)], held: [scr(2), scr(2.03), scr(2.07)], leave: scr(3.1), gone: scr(3.5) };
// rough.js's own fills (the 'rough' pen): its hachure inside the region, the same seed the same lines, cross-hatch a second set
const rf = (mode, seed) => S.inkFill(sq2(100, 100, 300), { seed, mode, pen: 'rough' });
const rb = S.bbox(rf('hatch', 3).strokes.flatMap((x) => x.pts));
out.roughFill = [rf('hatch', 3).strokes.length > 10, rb[0] > 90 && rb[1] > 90 && rb[2] < 410 && rb[3] < 410, sig(rf('hatch', 3)) === sig(rf('hatch', 3)), rf('cross', 3).strokes.length > rf('hatch', 3).strokes.length * 1.5];
out.scalePath = S.scalePath('M 10 20 A 5 6 30 1 0 40 50 l-4-8 Z', 0.5);
// an icon as path data for inkPath and svgPts: with no brand glyph, Lucide's scaled from its 24 grid; an unknown name none
const IC = await import('./src/engine/graphics/icons.ts');
out.iconPath = [IC.iconPath('plus', 48), IC.iconPath('no-such-icon', 48)];
// a kept box (a ringed note) is as hard as a label: a label asked onto it goes elsewhere
const kp = S.inkLabels([{ w: 200, h: 56, anchor: [[500, 600]], prefer: [520, 560] }], { area: [90, 250, 990, 1180], keep: [[380, 480, 760, 640]] })[0];
out.keep = kp && !(kp.at[0] < 760 && kp.at[0] + 200 > 380 && kp.at[1] - 28 < 640 && kp.at[1] + 28 > 480);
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

test("a seed draws the same hand every time, another seed another hand; a seed of 0 is refused", needs, () => {
  const { det, throws } = probe();
  assert.deepEqual(det, [true, false]);
  assert.match(throws[0], /seed of 1 or more/);
  assert.match(throws[1], /seed of 1 or more/);
  assert.equal(throws[2], null, "a seeded line builds");
});

test("trim() keeps a polyline's stretch between two arc lengths", needs, () => {
  const { trim } = probe();
  assert.deepEqual(trim[0], [[2, 0], [10, 0], [10, 5]]);
  assert.equal(trim[1], 13);
  assert.deepEqual(trim[2], []);
});

test("the outline comes before its hatch; a stroke lands and lifts thin", needs, () => {
  const { order, pressure } = probe();
  assert.match(order, /^0+1+$/);
  assert.ok(pressure[0] < pressure[1] && pressure[2] < pressure[1], `thin at both ends: ${pressure}`);
});

test("a darker tone lays more ink, a crossing set more again; every hatch keeps inside its outline", needs, () => {
  const { tone, inside } = probe();
  assert.ok(tone[1] > tone[0] * 1.3, `tone 0.8 over 0.25: ${tone}`);
  assert.ok(tone[2] > tone[1], "crossed lays a second set");
  assert.equal(tone[3], true, "an engraving inks");
  assert.deepEqual(inside, [true, true, true, true]);
});

test("the weight sits on the side away from the light; a boil stays within its amplitude", needs, () => {
  const { light, boil } = probe();
  assert.ok(light[1] > light[0] * 1.1, `away from the light heavier: ${light}`);
  for (const v of boil) assert.ok(v <= 4, `boil moved the box ${boil}`);
});

test("drawInk: nothing before its word or unsaid, more on, all of it by its end", needs, () => {
  const { draw, unsaid } = probe();
  assert.deepEqual(draw[0], [0, false]);
  assert.ok(draw[1][0] > 0 && draw[1][0] <= draw[2][0]);
  assert.equal(draw[2][1], true);
  assert.equal(unsaid, 0);
});

test("inkLabels: never one on another; a note may sit far off, clear of what is taken; a label stays near", needs, () => {
  const { labels, reach } = probe();
  assert.ok(labels.placed >= 4, `placed ${labels.placed}`);
  assert.equal(labels.overlap, false);
  assert.deepEqual(reach, [true, true]);
});

test("inkLabels: a dense drawing's labels (ten thousand stroke segments) are placed in seconds, off its strokes", needs, () => {
  const { dense } = probe();
  assert.ok(dense.segs > 10000, `${dense.segs} segments`);
  assert.ok(dense.ms < 15000, `placed in ${Math.round(dense.ms)} ms (every candidate read every segment: a minute, past the render's 120 s boot with three plates)`);
  assert.ok(dense.placed >= 8, `placed ${dense.placed} in ${Math.round(dense.ms)} ms`);
  assert.equal(dense.onStrokes, false);
});

test("a two-point brush stroke inks one ribbon; zero-duration writing is whole at once", needs, () => {
  const { brush, zeroDuration } = probe();
  assert.equal(brush.length, 1);
  assert.ok(brush[0] > 20, `its path has ${brush[0]} points`);
  assert.deepEqual(zeroDuration, [0, 1]);
});

test("inkScrawl: a scribble grows in, the word boils on its own drawings, a scribble goes, nothing outside its time", needs, () => {
  const { before, arrive, held, leave, gone } = probe().scrawl;
  assert.deepEqual([before.on, gone.on], [false, false]);
  assert.ok(arrive.every((d) => d.on && d.n === 1) && arrive[1].w > arrive[0].w, `the scribble: ${JSON.stringify(arrive)}`);
  assert.ok(held[0].n > 1 && held[0].h === held[1].h && held[1].h !== held[2].h, `the boil: ${JSON.stringify(held)}`);
  assert.equal(leave.n, 1);
});

test("example-ink's poses: posed then unposed is the point it started at", needs, () => {
  const { posed } = probe();
  assert.deepEqual(posed, [120, 300, [40, -140]]);
});

test("a torn card piece takes its stitch only when asked", needs, () => {
  assert.deepEqual(probe().stitch, [1, 0]);
});

test("paintMask covers a region even-odd at its resolution; paintBlur keeps the paint and spreads it", needs, () => {
  const { mask, blur } = probe();
  assert.deepEqual(mask, [100, 84, 400]);
  assert.deepEqual(blur, [1, true, true]);
});

test("inkReveal: masses, then shapes, detail, texture, inside the window, never before a word; an overfull stage fits", needs, () => {
  const { reveal, revealMany } = probe();
  assert.deepEqual([...reveal.order].sort((a, b) => a - b), reveal.order, "stage order");
  assert.equal(reveal.start, 1);
  assert.ok(reveal.end <= 9.001, `ends at ${reveal.end}`);
  assert.ok(reveal.at >= 6, `the worded item starts at ${reveal.at}`);
  assert.ok(revealMany <= 4.001, `300 items end at ${revealMany}`);
});

test("inkTube: a closed ribbon about w0 wide at its start", needs, () => {
  const [closed, x0, wide] = probe().tube;
  assert.ok(closed);
  assert.ok(x0 >= -1, `starts at x ${x0}`);
  assert.ok(wide > 14 && wide < 26, `${wide} px wide near its start`);
});

test("InkPaint: every material is its seed's, covers its region and arrives over time from the light", needs, () => {
  const { paint, fillPaint } = probe();
  for (const p of paint) {
    assert.ok(p.det && p.other, `${p.mode}: deterministic from its seed`);
    assert.ok(p.cover > 0.6 && p.cover < 1.15, `${p.mode}: covers ${p.cover}`);
    assert.ok(p.spread && p.light && p.spans, `${p.mode}: arrives over time, from the light`);
  }
  assert.deepEqual(fillPaint, [true, null]);
});

test("drawPaint draws nothing at k <= 0 and more paint as k grows; inkTooth lays the tooth only above 0", needs, () => {
  const { drawPaint, tooth } = probe();
  assert.deepEqual(drawPaint, [0, 0, true, true]);
  assert.deepEqual(tooth, [0, 1]);
});

test("INK_LOOKS: each look a known pen; the painted looks fill in paint, over the paper's tooth", needs, () => {
  const looks = Object.fromEntries(probe().looks.map(([k, ...v]) => [k, v]));
  for (const [k, [pen]] of Object.entries(looks)) assert.ok(pen, `${k}: a pen in PENS`);
  for (const k of ["watercolor", "penwash", "drybrush", "linocut", "riso", "cyanotype"]) {
    assert.ok(["wash", "dry", "carve", "grain"].includes(looks[k][1]), `${k} paints`);
    assert.ok(looks[k][2] > 0, `${k} has tooth`);
    assert.ok(looks[k][3], `${k} letters its labels in the medium`);
  }
});

test("inkLabels: a label at a card's edge is kept 24 px inside the card, flipped to its part's other side, its leader to it", needs, () => {
  const { free, kept } = probe().edge;
  assert.ok(free < 300, `without the card it takes the side it was asked for: x ${free}`);
  const [x, y, to] = kept;
  assert.ok(x >= 300 + 24 && x + 220 <= 900 - 24, `inside the card: x ${x}`);
  assert.ok(y - 28 >= 300 + 24 && y + 28 <= 900 - 24, `inside the card: y ${y}`);
  assert.ok(x > 350 && to <= x && to > 330, `flipped to the right, the leader ending at its left edge: ${kept}`);
});

test("a paint's clip keeps it inside the clip; an even wash is less patchy", needs, () => {
  const { clip, vary } = probe();
  assert.ok(clip > 0.15 && clip < 0.4, `a quarter of the region kept: ${clip}`);
  assert.equal(vary, true);
});

test("expandParts: each figure becomes plain parts of one group, its label on the first; a figure with no place is left out", needs, () => {
  const { expand } = probe();
  assert.ok(expand.n > 100, `${expand.n} parts`);
  assert.equal(expand.groups, 13, "eight figures, the toaster's slice, strip, latch and glow, and the plain rect");
  assert.deepEqual(expand.label, ["the cook"]);
  assert.ok(expand.plain && expand.shapes);
});

test("the figures: a head gains its hair, glasses and beard; the toaster's strip bends, its latch trips and its slices pop on their words; the walker its can, mirrored by facing", needs, () => {
  const { head, toaster, walker } = probe();
  assert.deepEqual(head, [true, true, true]);
  assert.deepEqual(toaster.acts, ["latch:tilt:trips", "slice:move:pops", "strip:tilt:bends"], "one act a moving piece, on its word");
  assert.deepEqual(toaster.labels, ["latch trips", "strip bends"]);
  assert.ok(toaster.top > 1400 - 330 * 1.6 && toaster.top < 1400 - 330, `the bread stands out of the top: ${toaster.top}`);
  assert.equal(toaster.none, 0, "no place, no toaster");
  assert.ok(walker[1] === walker[0] + 3, `the can adds its body, handle and spout: ${walker}`);
  assert.equal(walker[2], true, "facing left: the arm reaches left");
});

test("the rough pen fills with rough.js's own hachure inside its region, seeded, cross-hatch a second set; scalePath scales a path but an arc's turn and flags", needs, () => {
  const { roughFill, scalePath } = probe();
  assert.deepEqual(roughFill, [true, true, true, true]);
  assert.equal(scalePath, "M 5 10 A 2.5 3 30 1 0 20 25 l-2-4 Z");
  assert.equal(probe().iconPath[0], "M10 24h28 M24 10v28", "Lucide's plus at 48 px: its 24 grid doubled");
  assert.equal(probe().iconPath[1], null);
});

test("inkLabels: a kept box (a ringed note) is never under a label", needs, () => {
  assert.equal(probe().keep, true);
});
