// The engine's seams (engine/src/engine/seams.ts): into and its iris, held lens, camera window and fill; the pull back
// up; the relook of one registered object in its next medium; the implode into the carried mark and out of it; the
// cut inside a camera move (dolly, spin, swoop); the whip, slide, panels and defocus; the page peel and rip; the
// strobe and the flash; the eases they move on (motion.ts) and the post's saturation. Their pure paths run here under bun: each seam's geometry and timing, read from its exported
// state and from the uniforms its one pass is drawn with (a stand-in renderer records them), its motion-log
// line, determinism, the overlap's first and last frames, a zero-size shape and a missing hand-off.
require("./_env"); // isolated even when run on its own
const test = require("node:test");
const assert = require("node:assert/strict");
const fs = require("node:fs");
const path = require("node:path");
const { spawnSync } = require("node:child_process");

const { hasBun, hasEngine } = require("./_fixtures");

const ENGINE = path.join(__dirname, "..", "engine");

const PROBE = String.raw`
const warns = [];
console.warn = (m) => warns.push(String(m));
const S = await import('./src/engine/seams.ts');
const { EASE } = await import('./src/engine/motion.ts');
const { DEFAULT_POST } = await import('./src/engine/post.ts');
const { LIN } = await import('./src/engine/palette.ts');
const { setMotionScene } = await import('./src/engine/motionlog.ts');
const { default: ExampleTransition } = await import('./src/scenes/example-transition.ts');
const r2 = (v) => (Number.isFinite(v) ? Math.round(v * 100) / 100 + 0 : String(v));
const r4 = (v) => (Number.isFinite(v) ? Math.round(v * 10000) / 10000 + 0 : String(v));
const p2 = (p) => (p ? p.map(r2) : p);
const out = {};
setMotionScene('seams', 0, 100);

// a stand-in renderer: every pass it draws is recorded as its uniforms
const UNDER = { isTexture: true, under: true }, OUT = { out: true };
let snaps = [];
const gl = { setRenderTarget() {}, clear() {}, render(scene) {
  const u = scene.children[0].material.uniforms;
  snaps.push({ kind: u.kind.value, own: u.own.value, rule: r2(u.rule.value), under: u.a.value === UNDER, mine: !!u.b.value, msk: !!u.msk.value,
    p0: u.p0.value.toArray().map(r2), p1: u.p1.value.toArray().map(r2), p2: u.p2.value.toArray().map(r2), p3: u.p3.value.toArray().map(r2), p4: u.p4.value.toArray().map(r2),
    c0: u.c0.value.toArray().map(r4), c1: u.c1.value.toArray().map(r4) });
} };
/** A frame of an entry starting at start, its incoming overlap L s long, tin into it. */
const fr = (start, L, tin, extra = {}) => ({ t: start + tin * L, start, end: start + 10, lt: tin * L, p: 0, tin, tout: 0, under: tin < 1 ? UNDER : null, ...extra });
/** The uniforms of one seam call drawn into the seam's own target (as a scene inside its overlap does). */
const drawn = (f, call) => { snaps = []; S.seamInto(f, OUT); call(f); return snaps; };
const motion = () => warns.filter((w) => w.startsWith('motion: ')).map((w) => JSON.parse(w.slice(8))).filter((e) => e.k === 'seam');
const C = [540, 960];

// ---- the eases
const mono = (fn) => { let last = -1; for (let i = 0; i <= 200; i++) { const v = fn(i / 200); if (v < last - 1e-9) return false; last = v; } return true; };
out.eases = Object.fromEntries(['cam', 'dolly', 'contact'].map((k) => [k, { ends: [r4(EASE[k](0)), r4(EASE[k](1))], mid: r4(EASE[k](0.5)), mono: mono(EASE[k]), endSlope: r2((EASE[k](1) - EASE[k](0.999)) / 0.001), past: [r4(EASE[k](-1)), r4(EASE[k](2))] }]));
out.post = { saturation: DEFAULT_POST.saturation };

// ---- into: the quick iris
const IA = [629, 750];
const iris = (k, o = {}) => S.intoAt(fr(3, 0.34, k), { at: IA, ...o });
const s0 = iris(0), s1 = iris(1), sm = iris(0.5);
const ratios = [0.1, 0.4, 0.8].map((k) => r4(iris(k + 0.1).scale / iris(k).scale));
out.iris = { r0: r2(14 * s0.scale), at0: p2(s0.at), r1: r2(14 * s1.scale), at1: p2(s1.at), cover: r2(s1.cover), ratios, perFrame: r2(Math.pow(s1.scale, 1 / (0.34 * 30))), atMid: p2(sm.at) };
const calm = (k) => S.intoAt(fr(3, 1, k), { at: IA, from: 60, ease: EASE.move, drift: false });
out.calm = { at: p2(calm(0.5).at), r1: r2(60 * calm(1).scale), r0: r2(60 * calm(0).scale) };
const zero = S.intoAt(fr(3, 0.34, 0.6), { at: IA, from: 0 }), zeroEnd = S.intoAt(fr(3, 0.34, 1), { at: IA, from: 0 });
out.zeroIris = { finite: [zero.scale, zero.cover, ...zero.at].every(Number.isFinite), covers: r2(0.5 * zeroEnd.scale) };
const irisDraw = drawn(fr(3, 0.34, 0.5), (f) => S.into(gl, f, OUT, { at: IA }));
out.irisDraw = { n: irisDraw.length, kind: irisDraw[0].kind, p0: irisDraw[0].p0, p1: irisDraw[0].p1, p2: irisDraw[0].p2, rule: irisDraw[0].rule, c0: irisDraw[0].c0, mine: irisDraw[0].mine, under: irisDraw[0].under };
out.signal = LIN.signal.map(r4);

// ---- into, held: the lens out of the die's lit block, holding the heat map's core, then growing to cover
const LA = [790, 660], FOC = [629, 750];
const lens = (tau, o = {}) => S.intoAt(fr(4.2, 1.8, tau / 1.8), { hold: true, at: LA, from: 196, focus: FOC, ...o });
out.lens = {
  seed: r2(196 * lens(0).scale), shift0: p2(lens(0).shift), inBy: r2(lens(0.4).scale), hold: [r2(lens(0.8).scale), p2(lens(0.8).at), p2(lens(0.8).shift)],
  end: [r2(lens(1.8).scale), r2(lens(1.8).cover), p2(lens(1.8).at), p2(lens(1.8).shift)], growing: r2(lens(1.55).scale),
  preview: [r2(lens(0.6, { hold: [4.5, 5.0] }).scale), r2(lens(1.0, { hold: [4.5, 5.0] }).scale)],
};

// ---- into with the camera: the window into the board's package
const U1 = [337.5, 902.5, 405, 405];
const win = (tau) => S.intoAt(fr(0.4, 0.6, tau / 0.6), { camera: true, shape: 'rrect', box: U1, radius: 6, parentGrade: true });
const before = win(0.33 - 1e-6), after = win(0.33);
out.window = {
  pic0: p2(win(0).picture), at0: p2(win(0).at), grade0: r2(win(0).grade), cover: r2(win(0).cover),
  seam: before.picture.map((v, i) => r2(Math.abs(v - after.picture[i]))), after: p2(after.picture), grades: [0.1, 0.2, 0.3].map((t) => r2(win(t).grade)),
  settle: [0.4, 0.5, 0.6 - 1e-6].map((t) => r4((win(t).picture[2] - win(t).picture[0]) / 1080)),
};
const winAt = (tau) => drawn(fr(0.4, 0.6, tau / 0.6), (f) => S.into(gl, f, OUT, { camera: true, shape: 'rrect', box: U1, radius: 6 }))[0];
out.windowDraw = { open: [winAt(0).p1, winAt(0).p2], full: [winAt(0.33 - 1e-6).p1, winAt(0.33 - 1e-6).p2] };

// ---- into with a fill: from the pressed point, held flat
const flood = S.intoAt(fr(2.6, 0.35, 1), { at: IA, fill: 'ink' }), floodMid = S.intoAt(fr(2.6, 0.35, 0.5), { at: IA, fill: 'ink' });
const floodFill = drawn(fr(2.6, 0.35, 0.5), (f) => S.into(gl, f, OUT, { at: IA, fill: 'ink' }))[0];
out.flood = { at: p2(floodMid.at), r1: r2(14 * flood.scale), fill: [floodFill.p2[3], floodFill.c1], ink: LIN.ink.map(r4) };

// ---- pull: the cutaway back into the package's place on the board
const pull = (k, o = {}) => S.pullAt(fr(5.55, 0.45, k), { into: U1, radius: 6, ...o });
const q0 = pull(0), q1 = pull(1), qm = pull(0.3);
out.pull = {
  start: { scale: r2(q0.scale), at: p2(q0.at), pic: p2(q0.picture), fixed: p2(q0.fixed), shapeOver: q0.shapeScale >= q0.scale },
  end: { scale: r2(q1.scale), shape: r2(q1.shapeScale), at: p2(q1.at), pic: p2(q1.picture), land: r2(q1.land) },
  // (the world pulls back about its fixed point: the picture's corner is that point plus its offset at scale s)
  fixed: r2(qm.picture[0] - (qm.fixed[0] + (337.5 - qm.fixed[0]) * qm.scale)),
  land: [0.5, 0.9].map((k) => r2(pull(k).land)),
  circle: [p2(S.pullAt(fr(5, 0.45, 1), { into: { circle: [540, 700, 100] } }).at), r2(S.pullAt(fr(5, 0.45, 0), { into: { circle: [540, 700, 100] } }).scale)],
  travel: [p2(pull(0, { travel: [300, 600] }).at), p2(pull(1, { travel: [300, 600] }).at), r2(Math.min(...[0.2, 0.4, 0.6].map((k) => pull(k, { travel: [300, 600] }).at[0])))],
  zero: [S.pullAt(fr(5, 0.45, 0.5), { into: [100, 100, 0, 0] }), S.pullAt(fr(5, 0.45, 0.5), { into: { circle: [540, 960, 0] } })].every((s) => [s.scale, s.shapeScale, ...s.at, ...s.picture].every(Number.isFinite)),
};
const pullDraw = drawn(fr(5.55, 0.45, 0.5), (f) => S.pull(gl, f, OUT, { into: U1, radius: 6 }))[0];
out.pullDraw = { kind: pullDraw.kind, p2: pullDraw.p2, shape: pullDraw.p1[3] };

// ---- relook: the photo and its drawing on the same pixels, kept to the hand-off
const H0 = { id: 'photo>drawing', t: 2.0, at: [560, 900], size: 300 };
const w0 = warns.length;
const refused = drawn(fr(1.3, 1.3, 0.5), (f) => S.relook(gl, f, OUT, { mode: 'drain', handoff: undefined }));
const refusedAgain = drawn(fr(1.3, 1.3, 0.6), (f) => S.relook(gl, f, OUT, { mode: 'drain', handoff: undefined }));
const noSize = drawn(fr(1.4, 1.3, 0.5), (f) => S.relook(gl, f, OUT, { mode: 'edges', handoff: { id: 'x', t: 2, at: [NaN, 0], size: 300 } }));
const refusals = warns.slice(w0).filter((w) => w.includes('no hand-off'));
out.refuse = { passes: [refused.length, refusedAgain.length, noSize.length], hardCut: [refused[0].kind, refused[0].p0[2], refused[0].rule], warned: refusals.length, says: refusals[0] || '', logged: motion().some((e) => e.kind === 'relook') };
// (each mode its own entry, the hand-off inside its overlap)
const rl = (mode, start, tau, L, o = {}) => drawn(fr(start, L, tau / L), (f) => S.relook(gl, f, OUT, { mode, handoff: start === 1.3 ? H0 : { ...H0, id: mode, t: start + L / 2 }, ...o }))[0];
out.relook = {
  edges: [rl('edges', 1.3, 0.2, 1.3).p0, rl('edges', 1.3, 0.7, 1.3).p0, rl('edges', 1.3, 1.15, 1.3).p0], anchor: rl('edges', 1.3, 0.7, 1.3).p1,
  thr: [rl('edges', 1.3, 0.7, 1.3).p2[0], rl('edges', 1.3, 0.7, 1.3, { threshold: 0.01 }).p2[0]],
  ground: [rl('edges', 1.3, 0.7, 1.3).c0, rl('edges', 1.3, 0.7, 1.3).c1, rl('edges', 1.3, 0.7, 1.3, { ground: 'bone' }).c1],
  drain: [rl('drain', 10, 0.3, 1).p0, rl('drain', 10, 0.8, 1).p0], flood: [rl('flood', 12, 0.12, 0.6).p0, rl('flood', 12, 0.42, 0.6).p0],
  reskin: rl('reskin', 14, 0.15, 0.3).p0, dissolve: rl('dissolve', 16, 0.1, 0.4).p0,
};
out.bone = LIN.bone.map(r4);
const w1 = warns.length;
rl('dissolve', 16, 0.2, 0.4, { handoff: { ...H0, id: 'late', t: 9 } });
out.relookLate = warns.slice(w1).filter((w) => w.includes('outside this seam')).length;

// ---- implode: the turn crushed into its mark, the mark held, the next beat out of it
const imA = (tau, o = {}) => S.implodeAt(fr(2, 0.78, tau / 0.78), { at: IA, ...o });
const taus = Array.from({ length: 79 }, (_, i) => i / 100);
const gone = taus.find((t) => !imA(t).shown), opens = taus.find((t) => imA(t).iris > 0);
out.implode = {
  at0: imA(0), crushed: [r4(imA(0.3).scale), r2(imA(0.3).roll), imA(0.3).shown], mid: r4(imA(0.15).scale), to0: imA(0.3, { to: 0 }).scale, rolled: imA(0.3, { roll: 0.5 }).roll,
  held: r2(opens - gone), mark: [r2(imA(0.2).mark), r2(imA(0.36).mark), r2(imA(0.7).mark)], iris: [r2(imA(0.42).iris), r2(imA(0.78 - 1e-6).iris)],
};
const imp = drawn(fr(2, 0.78, 0.6), (f) => S.implode(gl, f, OUT, { at: IA, fill: 'ink' }))[0];
out.implodeDraw = { kind: imp.kind, p0: imp.p0, p1: imp.p1, rule: imp.rule };

// ---- travelCut: whip, slide, panels, defocus
const tv = (o, start, L, k) => S.travelCutAt(fr(start, L, k), o);
out.whip = [0, 15 / 23, 1].map((k) => tv({ mode: 'whip' }, 2, 0.45, k)).map((s) => ({ out: r2(s.out), in: r2(s.in), blur: r2(s.blur) }));
out.slide = [0, 0.5, 1].map((k) => tv({ mode: 'slide', angle: Math.PI / 2 }, 4.4, 0.2, k)).map((s) => ({ dir: p2(s.dir), out: r2(s.out), in: r2(s.in), blur: r2(s.blur) }));
out.panels = { start: tv({ mode: 'panels' }, 6, 0.6, 0).panels.map(r2), late: tv({ mode: 'panels' }, 6, 0.6, 0.8).panels.map(r2), end: tv({ mode: 'panels' }, 6, 0.6, 1).panels.map(r2), n: [tv({ mode: 'panels', panels: 20 }, 6, 0.6, 0.5).panels.length, tv({ mode: 'panels', panels: 0 }, 6, 0.6, 0.5).panels.length] };
out.defocus = [0.05, 0.11, 0.3, 0.6].map((tau) => tv({ mode: 'defocus' }, 8, 0.6, tau / 0.6)).map((s) => ({ swapped: s.swapped, outBlur: r2(s.outBlur), inBlur: r2(s.inBlur) }));
const panelsDraw = drawn(fr(6, 0.6, 0), (f) => S.travelCut(gl, f, OUT, { mode: 'panels' }))[0];
drawn(fr(6, 0.6, 0.5), (f) => S.travelCut(gl, f, OUT, { mode: 'panels' }));
drawn(fr(4.4, 0.2, 0.5), (f) => S.travelCut(gl, f, OUT, { mode: 'slide', angle: Math.PI / 2 }));
drawn(fr(8, 0.6, 0.5), (f) => S.travelCut(gl, f, OUT, { mode: 'defocus' }));
out.travelDraw = { kind: panelsDraw.kind, panels: [panelsDraw.p1, panelsDraw.p2] };

// ---- the page peel's curl
out.peel = [drawn(fr(1, 0.9, 0.3), (f) => S.peel(gl, f, OUT, { radius: 'page' }))[0].p1[1], drawn(fr(1, 0.9, 0.3), (f) => S.peel(gl, f, OUT))[0].p1[1]];
const rip = drawn(fr(11, 0.8, 0.5), (f) => S.peel(gl, f, OUT, { mode: 'rip' }))[0], split = drawn(fr(12, 0.9, 0.5), (f) => S.peel(gl, f, OUT, { mode: 'rip', split: true, at: [540, 800] }))[0];
out.rip = { kind: [rip.kind, split.kind], dir: rip.p0.slice(0, 2), rough: rip.p0[3], rim: rip.p1[2], apart: [rip.p1[3], split.p1[3] > 0], at: split.p1.slice(0, 2) };

// ---- move: the cut inside a camera move
const mv = (kind, k, o = {}) => S.moveAt(fr(9, 0.4, k), { kind, at: [600, 700], ...o });
out.move = {
  dolly: [0, 0.25, 0.4999, 0.5, 0.75, 1].map((k) => mv('dolly', k)).map((s) => [s.phase, r4(s.scale), r4(s.blur)]),
  spin: [0.4999, 0.5, 1].map((k) => mv('spin', k)).map((s) => [s.phase, r4(s.roll), r4(s.scale)]),
  swoop: [0, 0.4999, 0.5, 1].map((k) => mv('swoop', k)).map((s) => [s.phase, r4(s.yaw), r2(s.slide), r4(s.scale), r2(s.blur)]),
  at: mv('dolly', 0.3).at, centre: S.moveAt(fr(9, 0.4, 0.3), { kind: 'spin' }).at,
};
const md = (kind, k) => drawn(fr(9, 0.4, k), (f) => S.move(gl, f, OUT, { kind }))[0];
out.moveDraw = ['dolly', 'spin', 'swoop'].map((k) => md(k, 0.6)).map((s) => ({ kind: s.kind, p1: s.p1, mk: s.p2[0], p3: s.p3.slice(0, 2) }));

// ---- the strobe and the flash: whole frames from the cut
out.strobe = [0, 1 / 30, 2 / 30, 4.5 / 30, 7 / 30, 19.5 / 30, 20 / 30, 2].map((dt) => S.strobeAt(5 + dt, 5, { negative: [2] })).map((s) => [s.i, s.held, s.negative]);
out.negative = [S.flashAt(6, 6, { at: 0.7 }).twoToneAt, S.negativeHit(2).twoToneAt];
// ---- the paint wipe's strokes: back and forth, staggered, all down by the end, the same twice
const ps = (k, o) => S.paintStrokes(k, o);
out.paint = {
  ks: [0, 0.2, 0.5, 1].map((k) => ps(k).map((st) => Math.round(st.k * 1000) / 1000)),
  dirs: ps(0.5).map((st) => Math.sign(st.pts[st.pts.length - 1][0] - st.pts[0][0])),
  ends: ps(1).map((st) => [st.pts[0][0] < 0 || st.pts[0][0] > 1080, st.pts[st.pts.length - 1][0] < 0 || st.pts[st.pts.length - 1][0] > 1080]),
  cover: (() => { const st = ps(1); const ys = st.map((x) => x.pts[8][1]); return [Math.min(...ys) - st[0].w / 2 <= 0, Math.max(...ys) + st[0].w / 2 >= 1920]; })(),
  same: JSON.stringify(ps(0.37)) === JSON.stringify(ps(0.37)), seeded: JSON.stringify(ps(0.37)) !== JSON.stringify(ps(0.37, { seed: 9 })),
  n: ps(0.5, { n: 6 }).length, vertical: (() => { const st = ps(1, { angle: Math.PI / 2 })[0]; return Math.abs(st.pts[16][1] - st.pts[0][1]) > 1920; })(),
};
out.strobeOwn = [S.strobeAt(5 + 3 / 30, 5, { frames: [4, 4] }).i, S.strobeAt(5 + 9 / 30, 5, { frames: [4, 4] }).held, S.strobeAt(4.9, 5).i];
out.flash = [-1, 0, 1, 2, 3].map((n) => S.flashAt(6 + n / 30, 6)).concat([S.flashAt(6, 6, { kind: 'white' }), S.flashAt(6 + 1 / 30, 6, { kind: 'white' })]);

// ---- the overlap's last frame draws nothing; the same frame draws the same pass
out.done = [drawn(fr(3, 0.34, 1), (f) => S.into(gl, f, OUT, { at: IA })).length, drawn(fr(0.4, 0.6, 1), (f) => S.into(gl, f, OUT, { camera: true, box: U1 })).length, drawn(fr(5.55, 0.45, 1), (f) => S.pull(gl, f, OUT, { into: U1 })).length, drawn(fr(2, 0.78, 1), (f) => S.implode(gl, f, OUT, { at: IA })).length, drawn(fr(9, 0.4, 1), (f) => S.move(gl, f, OUT, { kind: 'spin' })).length];
const twice = () => JSON.stringify([
  drawn(fr(3, 0.34, 0.37), (f) => S.into(gl, f, OUT, { at: IA })), drawn(fr(4.2, 1.8, 0.71), (f) => S.into(gl, f, OUT, { hold: true, at: LA, from: 196, focus: FOC })),
  drawn(fr(0.4, 0.6, 0.41), (f) => S.into(gl, f, OUT, { camera: true, box: U1, radius: 6 })), drawn(fr(5.55, 0.45, 0.63), (f) => S.pull(gl, f, OUT, { into: U1, travel: [300, 600] })), drawn(fr(9, 0.4, 0.55), (f) => S.move(gl, f, OUT, { kind: 'swoop' })),
  drawn(fr(1.3, 1.3, 0.52), (f) => S.relook(gl, f, OUT, { mode: 'edges', handoff: H0 })), drawn(fr(2, 0.45, 0.33), (f) => S.travelCut(gl, f, OUT, { mode: 'whip', angle: 0.3 })),
]);
out.same = twice() === twice();

// ---- every seam logs itself once, by its kind, over its overlap
out.logged = motion().map((e) => [e.kind, e.t0, e.t1, e.t, e.via || '', e.mode || '', e.handoff || '']);

// ---- the example's own way out: a push in on its point over its overlap with the next entry, read from f.tout
const exitZ = (tout, exit) => ExampleTransition.prototype.exitZoom.call({ ctx: { params: { exit } } }, { tout });
out.exitZoom = [exitZ(0, { to: IA, zoom: 1.4 }), exitZ(0.5, { to: IA, zoom: 1.4 }), exitZ(1, { to: IA, zoom: 1.4 }), exitZ(1, { to: IA }), exitZ(0.7, undefined)].map(r4);

// ---- the engine's cut into a scene that draws no seam (entryCut): its whole picture moves with the seam
const OWN = { texture: { isTexture: true, own: true } };
const cutBy = (start, cut) => { snaps = []; S.entryCut(gl, fr(start, 0.6, 0.5), OWN, OUT, cut); return snaps.map((s) => [s.kind, s.own, s.mine, s.p1[1]]); };
out.entryCut = { def: cutBy(20), whip: cutBy(21, { mode: 'whip' }), fn: cutBy(22, (r, f, o) => S.peel(r, f, o, { mode: 'rip' })), none: cutBy(23, () => {}) };
// (a scene's own seam after it, drawn into out, is not handed the entry's picture)
snaps = []; S.travelCut(gl, fr(24, 0.6, 0.5), OUT, { mode: 'slide' }); out.entryCut.after = snaps.map((s) => s.mine);
// a shape of any texture opens a seam by its alpha alone; a Layer2D's green is its rim
let greens = [];
const gl2 = { setRenderTarget() {}, clear() {}, render(scene) { greens.push(scene.children[0].material.uniforms.greenRim.value); } };
S.seamInto(fr(30, 0.4, 0.5), OUT); S.into(gl2, fr(30, 0.4, 0.5), OUT, { shape: { texture: { isTexture: true } }, at: C, box: [440, 860, 200, 200] });
S.seamInto(fr(31, 0.4, 0.5), OUT); S.into(gl2, fr(31, 0.4, 0.5), OUT, { at: C });
out.greenRim = greens;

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
const near = (a, b, tol, msg) => assert.ok(Math.abs(a - b) <= tol, `${msg ?? ""} ${a} vs ${b}`);

test("eases: E.cam, E.dolly and E.contact run 0 to 1 without turning back; the dolly is even, the camera does most of its travel early, contact meets its mark at speed", needs, () => {
  const { eases } = probe();
  for (const [k, e] of Object.entries(eases)) {
    assert.deepEqual(e.ends, [0, 1], k);
    assert.ok(e.mono, `${k} never turns back`);
    assert.deepEqual(e.past, [0, 1], `${k} holds its ends outside 0..1`);
  }
  near(eases.dolly.mid, 0.5, 0.001, "the dolly is symmetric");
  assert.ok(eases.cam.mid > 0.7, `the camera's move is mostly done by half its time (${eases.cam.mid})`);
  assert.ok(eases.contact.mid < 0.3 && eases.contact.endSlope > 4, `contact accelerates into its mark (${eases.contact.mid}, slope ${eases.contact.endSlope})`);
});

test("post: saturation is 1 (the picture as drawn) unless a scene drains it", needs, () => {
  assert.equal(probe().post.saturation, 1);
  const post = fs.readFileSync(path.join(ENGINE, "src/engine/post.ts"), "utf8");
  assert.match(post, /col = mix\(vec3\(luma\(col\)\), col, saturation\);/, "toward each pixel's own grey, its light kept");
});

test("iris: a 14 px seed on the marked point grows at a constant ratio until it covers the frame, its centre drifting to the frame's centre", needs, () => {
  const { iris, irisDraw, signal } = probe();
  assert.equal(iris.r0, 14, "the seed");
  assert.deepEqual(iris.at0, [629, 750], "on the marked point");
  near(iris.r1, Math.hypot(540, 960) + 5, 0.05, "covers the frame from its centre, the rim and feather to spare");
  assert.deepEqual(iris.at1, [540, 960]);
  near(iris.ratios[0], iris.ratios[1], 1e-4, "a constant ratio (log space), never a px lerp");
  near(iris.ratios[1], iris.ratios[2], 1e-4);
  assert.ok(iris.perFrame > 1.45 && iris.perFrame < 1.65, `about x1.55 a frame over 0.34 s (${iris.perFrame})`);
  assert.deepEqual(iris.atMid, [584.5, 855], "half way on EASE.move at half time");
  assert.equal(irisDraw.n, 1, "one pass");
  assert.equal(irisDraw.kind, 1);
  assert.deepEqual(irisDraw.p1.slice(0, 4), [629, 750, 0, 0], "a circle, in place");
  assert.equal(irisDraw.p2[0], 14);
  assert.equal(irisDraw.rule, 2, "a 2 px rim");
  assert.deepEqual(irisDraw.c0, signal, "in the accent");
  assert.ok(irisDraw.mine && irisDraw.under, "this scene's picture and the outgoing's");
});

test("iris: the calm iris opens from the ring's own radius in place; a zero-size seed still grows to cover, never NaN", needs, () => {
  const { calm, zeroIris } = probe();
  assert.deepEqual(calm.at, [629, 750], "no drift");
  assert.equal(calm.r0, 60);
  near(calm.r1, Math.hypot(629, 1920 - 750) + 5, 0.05, "covers from the mark itself");
  assert.ok(zeroIris.finite);
  assert.ok(zeroIris.covers >= Math.hypot(540, 960), `a 0 px seed is taken as 0.5 px (${zeroIris.covers})`);
});

test("lens: in from a seed, a hold at its size with the next beat's focus at its centre, then growth to cover, drifting to the frame's centre", needs, () => {
  const { lens } = probe();
  assert.equal(lens.seed, 14, "a seed on its first frame");
  assert.deepEqual(lens.shift0, [161, -90], "the next beat's own point held at the lens's centre");
  assert.equal(lens.inBy, 1, "in by 0.4 s");
  assert.deepEqual(lens.hold, [1, [790, 660], [161, -90]], "held");
  assert.ok(lens.growing > 1 && lens.growing < lens.end[1], "growing over the last 0.5 s");
  assert.equal(lens.end[0], lens.end[1], "covers at the end");
  near(lens.end[1] * 196, Math.hypot(540, 960) + 6, 0.5, "its 3 px rim and feather to spare");
  assert.deepEqual(lens.end.slice(2), [[540, 960], [0, 0]], "centred, the next beat at its own place");
  assert.deepEqual(lens.preview, [1, lens.preview[1]], "a preview given in film times holds the lens");
  assert.ok(lens.preview[1] > 1, "and it grows from its second time");
});

test("window: the outgoing, the window and the next beat grow as one into the frame, 4% past it, then settle; the outline opens to the box's rect", needs, () => {
  const { window: w, windowDraw } = probe();
  assert.deepEqual(w.pic0, [337.5, 745, 742.5, 1465], "the next beat fills the window's 9:16 box");
  assert.deepEqual(w.at0, [540, 1105]);
  near(w.cover, (1080 / 405) * 1.04, 0.01, "full: the box at the frame's width, 4% past");
  assert.ok(w.seam.every((d) => d < 1), `no jump where the growth hands to the settle (${w.seam})`);
  assert.deepEqual(w.after, [-21.6, -38.4, 1101.6, 1958.4], "4% past the frame");
  assert.ok(w.settle[0] > w.settle[1] && w.settle[1] > w.settle[2] && w.settle[2] >= 1 && w.settle[2] < 1.002, `settles back to 1 (${w.settle})`);
  assert.ok(w.grade0 > 0.8 && w.grades[0] >= w.grades[1] && w.grades[1] >= w.grades[2], `graded in the outgoing's look, less as it grows (${w.grade0}, ${w.grades})`);
  assert.deepEqual(windowDraw.open[1].slice(0, 3), [202.5, 202.5, 6], "the window as drawn");
  assert.equal(windowDraw.open[0][3], 2, "the window mode");
  const full = windowDraw.full[1];
  near(full[0], 202.5, 0.01); near(full[1], 360, 0.05, "opened to the box's 9:16"); near(full[2], 0, 0.05, "square corners");
});

test("into with a fill: grows from the pressed point without drift, holding that flat colour", needs, () => {
  const { flood } = probe();
  assert.deepEqual(flood.at, [629, 750]);
  near(flood.r1, Math.hypot(629, 1920 - 750) + 3, 0.05, "to the farthest corner, its feather to spare");
  assert.equal(flood.fill[0], 1);
  assert.deepEqual(flood.fill[1], flood.ink);
});

test("pull: the last picture shrinks onto its place in this one while the world pulls back about one fixed point; it lands and resolves", needs, () => {
  const { pull, pullDraw } = probe();
  assert.equal(pull.start.scale, 2.67);
  assert.deepEqual(pull.start.at, [540, 960]);
  assert.deepEqual(pull.start.pic, [0, 0, 1080, 1920], "the outgoing whole on its first frame");
  assert.deepEqual(pull.start.fixed, [540, 1192], "the point that lands the frame on the window");
  assert.ok(pull.start.shapeOver, "the window's shape starts past the frame");
  assert.deepEqual(pull.end, { scale: 1, shape: 1, at: [540, 1105], pic: [337.5, 745, 742.5, 1465], land: 1 });
  near(pull.fixed, 0, 0.01, "the world scales about its fixed point");
  assert.deepEqual(pull.land, [0, 0.5], "resolves over the last 20%");
  assert.deepEqual(pull.circle, [[540, 700], 5.4], "a lens on its circle");
  assert.deepEqual(pull.travel[0], [540, 960]);
  assert.deepEqual(pull.travel[1], [540, 1105]);
  assert.ok(pull.travel[2] < 500, "bent through the point it travels by");
  assert.ok(pull.zero, "a zero-size window stays finite");
  assert.equal(pullDraw.kind, 6);
  assert.deepEqual(pullDraw.p2.slice(0, 3), [202.5, 202.5, 6]);
});

test("relook: without a hand-off it refuses, says so once and draws a hard cut; it logs nothing", needs, () => {
  const { refuse } = probe();
  assert.deepEqual(refuse.passes, [1, 1, 1], "one pass each: the hard cut");
  assert.deepEqual(refuse.hardCut, [10, 0, 0], "this scene whole, no rule");
  assert.equal(refuse.warned, 1, "said once");
  assert.match(refuse.says, /crossfade, not a relook/);
  assert.equal(refuse.logged, false);
});

test("relook: the trace, the hold and the take-over; drain and flood by thirds; the anchor and the ground from the hand-off and its options", needs, () => {
  const { relook: r, bone, relookLate } = probe();
  assert.deepEqual(r.edges, [[3, 0.5, 0, 0], [3, 1, 0, 0], [3, 1, 0.5, 0]]);
  assert.equal(r.anchor[0], 560); assert.equal(r.anchor[1], 900);
  near(r.anchor[2], Math.hypot(560, 1020), 0.01, "its farthest corner");
  assert.equal(r.anchor[3], 150, "the kept circle: the hand-off's size across");
  assert.deepEqual(r.thr, [0.15, 0.08], "the threshold, never under 0.08");
  assert.deepEqual(r.ground[0], bone, "bone lines");
  assert.deepEqual(r.ground[2], bone, "on a bone ground");
  assert.deepEqual(r.drain, [[1, 0.5, 0, 0], [1, 1, 0.5, 0]]);
  assert.deepEqual(r.flood, [[2, 0.5, 0, 0], [2, 1, 0.5, 0]]);
  assert.deepEqual(r.reskin, [4, 0.5, 0, 0]);
  assert.deepEqual(r.dissolve, [0, 0.25, 0, 0]);
  assert.equal(relookLate, 1, "a hand-off outside the overlap is named");
});

test("implode: the outgoing shrinks to 3% about the mark on EASE.exit, rolling; the mark holds alone at most 0.15 s; the next beat irises out of it", needs, () => {
  const { implode, implodeDraw } = probe();
  assert.deepEqual(implode.at0, { scale: 1, roll: 0, shown: true, mark: 0, iris: 0 });
  assert.deepEqual(implode.crushed.slice(0, 2), [0.03, -0.24], "crushed by 0.3 s");
  near(implode.mid, Math.pow(0.03, Math.pow(2, -5)), 1e-4, "EASE.exit: it leaves at speed");
  assert.ok(implode.to0 > 0 && implode.to0 < 1.0001e-4, "a zero size is held above 0");
  near(implode.rolled, 0.5, 1e-9);
  assert.ok(implode.held > 0.05 && implode.held <= 0.15, `the mark alone for at most 0.15 s, never dead frames (${implode.held})`);
  assert.deepEqual(implode.mark, [0.21, 1, 0], "the mark comes up as the picture lands, holds, and goes as the iris opens");
  near(implode.iris[0], 30.6, 1.5, "the iris opens from the mark's ring");
  near(implode.iris[1], Math.hypot(629, 1920 - 750) + 6, 1, "and covers the farthest corner by the overlap's end");
  assert.equal(implodeDraw.kind, 8);
  assert.deepEqual(implodeDraw.p0.slice(0, 2), [629, 750]);
  assert.ok(implodeDraw.p0[3] > 0, "the sampling turns against the picture's roll");
  assert.deepEqual([implodeDraw.p1[0], implodeDraw.p1[1]], [0, 18], "the outgoing gone, the 18 px mark");
  assert.ok(implodeDraw.p1[2] > 18 && implodeDraw.rule === 2, "the iris open, its 2 px accent rim");
});

test("travelCut: a whip swaps at its cut, its fastest, with a smear that follows its speed; a slide on the dolly; panels from alternate edges; a defocus swaps soft", needs, () => {
  const { whip, slide, panels, defocus, travelDraw } = probe();
  assert.deepEqual(whip[0], { out: 0, in: 1080, blur: 0 });
  assert.equal(whip[1].blur, 24, "24 px at its fastest");
  assert.deepEqual(whip[2], { out: -1080, in: 0, blur: 0 });
  assert.deepEqual(slide[0].dir, [0, 1]);
  assert.deepEqual([slide[1].out, slide[1].in], [-960, 960], "down by the frame's height");
  near(slide[1].blur, 12, 0.1, "12 px");
  assert.deepEqual(panels.start, [1080, -1080, 1080]);
  assert.deepEqual(panels.end, [0, 0, 0]);
  assert.ok(panels.late[0] === 0 && panels.late[1] === 0 && panels.late[2] > 0, `in order (${panels.late})`);
  assert.deepEqual(panels.n, [8, 1]);
  assert.deepEqual(defocus[0], { swapped: false, outBlur: 4, inBlur: 24 });
  assert.deepEqual(defocus[1], { swapped: true, outBlur: 16, inBlur: 24 });
  assert.ok(defocus[2].inBlur > 0 && defocus[2].inBlur < 24, "then sharpens");
  assert.equal(defocus[3].inBlur, 0);
  assert.equal(travelDraw.kind, 9);
  assert.deepEqual(travelDraw.panels, [[0, 1, 3, 0], [1080, -1080, 1080, 0]]);
});

test("move: the outgoing accelerates into the camera move, the pictures swap at its fastest, this scene brakes out of it", needs, () => {
  const { move, moveDraw } = probe();
  assert.deepEqual(move.dolly[0], [0, 1, 0], "at rest on the first frame");
  assert.ok(move.dolly[1][1] > 1 && move.dolly[1][1] < 1.2, "in-cubic: slow to leave");
  near(move.dolly[2][1], 1.7, 0.01, "the outgoing grown 1.7x by the swap"); near(move.dolly[2][2], 0.35, 0.01, "its blur at its peak");
  assert.deepEqual(move.dolly[3], [1, 0.6, 0.35], "this scene out of the point at 0.6, as blurred");
  assert.ok(move.dolly[4][1] > 0.9 && move.dolly[4][2] < 0.05, "braking: nearly settled half way out");
  assert.deepEqual(move.dolly[5], [1, 1, 0], "settled");
  assert.deepEqual(move.at, [600, 700], "about its point");
  assert.deepEqual(move.centre, [540, 960], "the frame's centre by default");
  near(move.spin[0][1], Math.PI / 2, 0.01, "90 degrees out"); near(move.spin[1][1], -Math.PI / 2, 0.01, "and 90 back: one turn across the cut");
  near(move.spin[1][2], 1920 / 1080, 0.001, "scaled to keep the frame covered");
  assert.deepEqual(move.spin[2], [1, 0, 1]);
  assert.deepEqual(move.swoop[0], [0, 0, 0, 1, 0]);
  assert.ok(move.swoop[1][1] > 1.1 && move.swoop[1][2] < -480, "swung away and sliding off");
  assert.deepEqual(move.swoop[2].slice(0, 3), [1, -1.15, 486], "this scene swinging in from the other side");
  assert.deepEqual(move.swoop[3], [1, 0, 0, 1, 0]);
  assert.deepEqual(moveDraw.map((d) => [d.kind, d.mk, d.p1[0]]), [[2, 0, 1], [2, 1, 1], [2, 2, 1]], "one pass, by its move, past the swap");
  assert.deepEqual(moveDraw[0].p3, [1.7, 0.35], "the dolly's outgoing round this scene as it was at the swap");
});

test("strobeAt: images on whole frames, 2-3 each, the listed ones negative, then the hold; flashAt: the incoming's first frames inverted or flashed white", needs, () => {
  const { strobe, strobeOwn, flash } = probe();
  assert.deepEqual(strobe.slice(0, 5), [[0, false, false], [0, false, false], [1, false, false], [2, false, true], [3, false, false]]);
  assert.deepEqual(strobe.slice(5), [[9, true, false], [9, true, false], [9, true, false]], "held once the burst's 20 frames are out");
  assert.deepEqual(strobeOwn, [0, true, 0], "its own frames; before it starts the first image");
  const neg = { twoTone: -1, twoToneAt: 0.5, bloom: 0, halation: 0, vignette: 0, ca: 0 };
  assert.deepEqual(flash.slice(0, 5), [{}, neg, neg, neg, {}], "three frames from the cut (0.1 s), true black and white swapped, none before or after");
  assert.deepEqual(flash.slice(5).map((x) => ({ flash: Math.round(x.flash * 1000) / 1000 })), [{ flash: 0.9 }, { flash: 0.6 }], "a white flash fading over its frames");
  assert.deepEqual(probe().negative, [0.7, 0.99], "the negative's threshold as given, held inside 0..1");
});

test("paintStrokes: three broad strokes back and forth, each from past one edge to past the other, staggered and all down by the end, covering the frame, seeded", needs, () => {
  const p = probe().paint;
  assert.deepEqual(p.ks[0], [0, 0, 0], "none laid at the start");
  assert.ok(p.ks[1][0] > 0 && p.ks[1][2] === 0, "the first starts at once, the last later");
  assert.ok(p.ks[2].every((k, i) => i === 0 || k <= p.ks[2][i - 1]), "each lands after the one before");
  assert.deepEqual(p.ks[3], [1, 1, 1], "all down by the end");
  assert.deepEqual(p.dirs, [1, -1, 1], "back and forth");
  assert.ok(p.ends.every(([a, b]) => a && b), "the brush lands and lifts off the frame");
  assert.deepEqual(p.cover, [true, true], "the bands reach both edges");
  assert.ok(p.same && p.seeded, "the same every frame; another seed moves them");
  assert.equal(p.n, 6);
  assert.ok(p.vertical, "angle turns them");
});

test("peel: the page's curl is 16% of the frame's width (173 px); a print's 110; a rip tears on a ragged line or in two", needs, () => {
  const { peel, rip } = probe();
  assert.deepEqual(peel, [172.8, 110]);
  assert.deepEqual(rip.kind, [4, 4]);
  assert.deepEqual(rip.dir, [0, -1], "bottom to top by default");
  assert.deepEqual([rip.rough, rip.rim, rip.apart[0]], [22, 8, 0], "torn away behind its line, not split");
  assert.ok(rip.apart[1], "split: the halves pulled apart");
  assert.deepEqual(rip.at, [540, 800]);
});

test("seams: the overlap's last frame draws nothing; the same frame draws the same pass", needs, () => {
  const { done, same } = probe();
  assert.deepEqual(done, [0, 0, 0, 0, 0]);
  assert.ok(same);
});

test("seams: each logs itself once as a seam event by its kind, over its overlap, at the moment a sound lands on", needs, () => {
  const { logged } = probe();
  const of = (kind) => logged.filter((e) => e[0] === kind);
  for (const k of ["into", "pull", "relook", "implode", "dolly", "spin", "swoop", "whip", "slide", "panels", "defocus", "peel"]) assert.ok(of(k).length >= 1, `${k} logged`);
  const lens = of("into").find((e) => e[1] === 4.2);
  assert.deepEqual(lens.slice(0, 4), ["into", 4.2, 6, 5.73], "the held lens's moment: as it grows to cover");
  assert.ok(of("dolly").every((e) => e[4] === "move"), "a camera move says so");
  assert.ok(of("peel").some((e) => e[5] === "rip split"), "a peel names its mode");
  const imp = of("implode").find((e) => e[1] === 2);
  near(imp[3], 2.3, 1e-9, "the implode's moment: the crush lands at its end");
  const pull = of("pull").find((e) => e[1] === 5.55);
  near(pull[3], 5.6625, 0.001, "a pull's: its fastest, early");
  assert.ok(of("whip").every((e) => e[4] === "travelCut"));
  const rl = of("relook");
  assert.ok(rl.every((e) => e[6]), "a relook names its hand-off");
  assert.deepEqual(rl.find((e) => e[1] === 1.3).slice(5), ["edges", "photo>drawing"]);
  assert.ok(["drain", "flood", "reskin", "dissolve"].every((m) => rl.some((e) => e[5] === m)));
  const keys = logged.map((e) => `${e[0]}|${e[1]}`);
  assert.equal(new Set(keys).size, keys.length, "once each");
});

test("example-transition: its own way out pushes in on its point over its overlap with the next entry, faster and faster", needs, () => {
  const { exitZoom } = probe();
  assert.equal(exitZoom[0], 1);
  assert.ok(exitZoom[1] > 1 && exitZoom[1] < 1.02, `slow at first (${exitZoom[1]})`);
  assert.equal(exitZoom[2], 1.4);
  assert.equal(exitZoom[3], 1.5, "1.5x by default");
  assert.equal(exitZoom[4], 1, "none without an exit");
});

test("entryCut: a scene with no seam of its own cuts in by its entry's cut, its whole picture moving with it: a defocus by default, any travelCut or seam, a hard cut when the cut draws none; never a crossfade", needs, () => {
  const { entryCut, greenRim } = probe();
  assert.deepEqual(entryCut.def, [[9, true, true, 2]], "a defocus cut drawn with this scene's picture");
  assert.deepEqual(entryCut.whip.map((s) => s.slice(0, 3)), [[9, true, true]]);
  assert.deepEqual(entryCut.fn.map((s) => s[2]), [true], "a seam called by the cut takes the picture too");
  assert.deepEqual(entryCut.none.map((s) => s.slice(0, 3)), [[10, true, true]], "a cut that draws nothing is a hard cut");
  assert.deepEqual(entryCut.after, [false], "the next scene's own seam is never handed the entry's picture");
  assert.deepEqual(greenRim, [false, true], "a picture's green is no rim");
  const engine = fs.readFileSync(path.join(ENGINE, "src/engine/engine.ts"), "utf8");
  assert.match(engine, /entryCut\(r, d\.fr, rt, mix, e\.cut\)/);
  assert.doesNotMatch(engine, /xfade/, "no crossfade left in the engine");
});
