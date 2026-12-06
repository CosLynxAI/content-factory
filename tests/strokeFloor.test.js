require("./_env");
const test = require("node:test");
const assert = require("node:assert/strict");
const path = require("node:path");
const { spawnSync } = require("node:child_process");
const { hasBun, hasFfmpeg } = require("./_fixtures");
const { measure, KEEPS, SHIMMER } = require("./_strokeFloor");
const { penNotes, WOBBLE_PX } = require("../lib/filmCheck");

// the engine's stroke floor (engine/src/engine/stroke.ts) run under bun against a Canvas2D stand-in, then each stroke
// held to it encoded as a platform's copy (tests/_strokeFloor.js).
const ENGINE = path.join(__dirname, "..", "engine");
const COLOURS = { yellow: "#F2CF3B", blue: "#3E63DD", red: "#E5484D", violet: "#6E56CF", graphite: "#6E6E78", bone: "#EDE8DC", ink: "#0A0A0F" };
const GROUNDS = { ink: "#0A0A0F", bone: "#EDE8DC" };
const PROBE = String.raw`
import { floorOf, floorStrokes, strokeGround, STROKE_FLOOR } from './src/engine/stroke.ts';
import { hexToLinear } from './src/engine/util.ts';
const out = { floor: STROKE_FLOOR, by: {}, drawn: [] };
const lum = (h) => { const c = hexToLinear(h); return 0.2126 * c[0] + 0.7152 * c[1] + 0.0722 * c[2]; };
for (const [g, gh] of Object.entries(${JSON.stringify(GROUNDS)})) {
  strokeGround(lum(gh));
  for (const [n, h] of Object.entries(${JSON.stringify(COLOURS)})) out.by[g + '/' + n] = floorOf(h, 1);
  out.by[g + '/faint'] = floorOf('rgba(242,207,59,0.1)', 1);
  out.by[g + '/gradient'] = floorOf({}, 1);
}
// a context that records the width each stroke is drawn at, and the zoom its sheet is at
const ctx = { lineWidth: 1, strokeStyle: '#F2CF3B', globalAlpha: 1, zoom: 1, getTransform() { return { a: this.zoom, b: 0 }; }, stroke() { out.drawn.push(this.lineWidth * this.zoom); }, strokeRect() { out.drawn.push(this.lineWidth * this.zoom); }, strokeText() {} };
strokeGround(lum('#EDE8DC'));
floorStrokes(ctx);
ctx.lineWidth = 1.5; ctx.stroke();            // a thin yellow line on paper: raised to the hue floor
ctx.lineWidth = 1.5; ctx.strokeStyle = '#6E6E78'; ctx.stroke();   // graphite: the luma floor
ctx.zoom = 0.5; ctx.lineWidth = 3; ctx.stroke();                  // a pulled-back sheet: held to the floor on screen, not on the sheet
ctx.zoom = 1; ctx.lineWidth = 9; ctx.strokeStyle = '#F2CF3B'; ctx.stroke();   // already past it
out.restored = ctx.lineWidth;
console.log(JSON.stringify(out));
`;

test("the stroke floor: 2 px where the luma gap is real, 4 px where the stroke differs mainly in hue", { skip: !hasBun }, () => {
  const r = spawnSync(require("../lib/opus").resolveBin("bun"), ["-e", PROBE], { cwd: ENGINE, encoding: "utf8", windowsHide: true, timeout: 120000 });
  assert.equal(r.status, 0, r.stderr);
  const o = JSON.parse(r.stdout.trim().split("\n").pop());
  assert.deepEqual([o.floor.luma, o.floor.hue], [2, 4]);
  // (a bone or ink line, graphite, yellow on ink: real luma gaps; yellow, blue, red and violet on their weak grounds: hue)
  for (const k of ["ink/yellow", "ink/bone", "ink/graphite", "bone/graphite", "bone/ink", "bone/blue"]) assert.equal(o.by[k], 2, k);
  for (const k of ["bone/yellow", "ink/blue", "ink/red", "ink/violet"]) assert.equal(o.by[k], 4, k);
  assert.equal(o.by["bone/faint"], 0, "a stroke too faint to be a line keeps its own width (texture)");
  assert.equal(o.by["ink/gradient"], 2, "a gradient is a luma stroke");
  assert.deepEqual(o.drawn, [4, 2, 2, 9], "1.5 px yellow on paper 4, graphite 2, a pulled-back 3 px sheet stroke 2 on screen, 9 px as drawn");
  assert.equal(o.restored, 9, "the context's own width is put back after the stroke");
});

test("a stroke at the floor keeps 70% of its contrast in a 3.5 Mbit/s copy and does not crawl; one below it does not", { skip: !hasFfmpeg }, () => {
  for (const [g, hex] of Object.entries(GROUNDS)) {
    const hue = g === "ink" ? ["blue", "red", "violet"] : ["yellow"], luma = g === "ink" ? ["yellow", "graphite", "bone"] : ["graphite", "ink", "blue"];
    const strokes = [...hue.map((n) => ({ n, w: 4 })), ...luma.map((n) => ({ n, w: 2 }))];
    const got = measure({ ground: hex, strokes: strokes.map((s) => ({ colour: COLOURS[s.n], width: s.w })) });
    got.forEach((x, i) => {
      assert.ok(x.retention >= KEEPS, `${strokes[i].n} ${strokes[i].w} px on ${g} keeps ${x.retention}`);
      assert.ok(x.shimmer <= SHIMMER, `${strokes[i].n} ${strokes[i].w} px on ${g} crawls ${x.shimmer}`);
    });
  }
  // (the proof the floor is needed: yellow on paper at 1 px is the worst case the engine drew)
  const [thin] = measure({ ground: GROUNDS.bone, strokes: [{ colour: COLOURS.yellow, width: 1 }] });
  assert.ok(thin.retention < KEEPS && thin.shimmer > SHIMMER, `yellow 1 px on paper: ${thin.retention} and ${thin.shimmer}`);
});

test("penNotes: a film whose unchosen wobble averages over 1.5 px is named, a chosen wobble or the exact hand is not", () => {
  const ev = (chosen, wobble) => ({ k: "pen", t: 3.2, pen: "marker", wobble, chosen });
  assert.equal(WOBBLE_PX, 1.5);
  assert.deepEqual(penNotes({ motionEvents: [ev(true, 3), ev(true, 4)] }), []);
  assert.deepEqual(penNotes({ motionEvents: [ev(false, 0), ev(false, 0.2)] }), []);
  assert.deepEqual(penNotes({}), []);
  const [n] = penNotes({ motionEvents: [ev(false, 2), ev(false, 3), ev(true, 0.1)] });
  assert.match(n, /^3 s: 2 drawn shapes wander 2\.5 px/);
});

// the drawn line is the exact shape unless the film chooses a hand or a wandering pen.
const INK_PROBE = String.raw`
import { inkRect, inkEllipse, inkLine, inkPoly, inkPath, inkArrow } from './src/engine/graphics/ink.ts';
const r = (s) => ({ wobble: Math.round(s.wobble * 100) / 100, wobbly: s.wobbly, strokes: s.strokes.length });
const out = {
  rect: r(inkRect([100, 100, 300, 200], { seed: 3 })),
  ellipse: r(inkEllipse(300, 300, 120, 80, { seed: 4 })),
  line: r(inkLine([0, 0], [400, 90], { seed: 5 })),
  poly: r(inkPoly([[0, 0], [200, 60], [320, 10]], { seed: 6 })),
  path: r(inkPath('M0 0 L300 0 L300 200 Z', { seed: 7 })),
  arrow: r(inkArrow([0, 0], [300, 100], { seed: 8 })),
  hand: r(inkRect([100, 100, 300, 200], { seed: 3, hand: 1 })),
  hurried: r(inkLine([0, 0], [400, 90], { seed: 5, hand: 1.6 })),
  pencil: r(inkLine([0, 0], [400, 90], { seed: 5, pen: 'pencil' })),
  plotter: r(inkLine([0, 0], [400, 90], { seed: 5, pen: 'plotter' })),
  rough: r(inkLine([0, 0], [400, 90], { seed: 5, pen: 'rough' })),
};
console.log(JSON.stringify(out));
`;

test("the ink default is the exact shape: wobble 0 and unchosen, a hand or a wandering pen measured and chosen", { skip: !hasBun }, () => {
  const r = spawnSync(require("../lib/opus").resolveBin("bun"), ["-e", INK_PROBE], { cwd: ENGINE, encoding: "utf8", windowsHide: true, timeout: 120000 });
  assert.equal(r.status, 0, r.stderr);
  const o = JSON.parse(r.stdout.trim().split("\n").pop());
  for (const k of ["rect", "ellipse", "line", "poly", "path", "arrow", "plotter"]) assert.deepEqual([o[k].wobble, o[k].wobbly], [0, false], `${k} is exact by default`);
  for (const k of ["hand", "hurried", "rough"]) assert.ok(o[k].wobble > 0.5 && o[k].wobbly, `${k} wanders and says it was chosen: ${JSON.stringify(o[k])}`);
  assert.ok(o.hurried.wobble > o.rough.wobble * 0.5, "a hurried hand wanders more than a careful one");
  assert.deepEqual([o.pencil.wobble, o.pencil.wobbly], [0.71, true], "the pencil's own wander (1 px, RMS 0.71) is a pen chosen");
});
