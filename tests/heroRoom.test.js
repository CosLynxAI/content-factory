// The hero's room: at every frame the kits' shared framings put the hero's focal part inside the safe area,
// fill that room, and never run past its foot. The framings run for
// real under bun with each frame's src/format.ts: a Cam2D shot size (shot.ts frameFor: the 2D kits an agent lays
// out), the drawing kit's sheet (rig.ts RigShot: mechanism, turned parts, pipework, coming apart) and the cutaway
// (model.ts CutModel, on the cutaway plate's own winch).
require("./_env"); // isolated even when run on its own
const test = require("node:test");
const assert = require("node:assert/strict");
const fs = require("node:fs");
const path = require("node:path");
const { spawnSync } = require("node:child_process");
const { hasBun, hasEngine } = require("./_fixtures");
const { FRAMES, frameOf } = require("../lib/frame");
const { framedFormat } = require("../lib/filmEngine");

const ENGINE = path.join(__dirname, "..", "engine");
const needs = { skip: !(hasBun && hasEngine) && "needs bun and the engine's install (npm run engine:install)", timeout: 240000 };

// (each frame's src/format.ts served in place of the engine's own, so every module lays out at that frame; a canvas
// that draws nothing stands in for the browser's: only where things land is read)
const PROBE = String.raw`
const FORMAT = process.env.HERO_FORMAT;
Bun.plugin({ setup(b) { b.onLoad({ filter: /src[\\/]format\.ts$/ }, () => ({ contents: FORMAT, loader: 'ts' })); } });
const fake = new Proxy(function () {}, { get: (_t, k) => (k === 'data' ? new Uint8ClampedArray(4) : k === Symbol.toPrimitive ? () => 0 : fake), apply: () => fake, set: () => true });
globalThis.document = { createElement: () => ({ getContext: () => fake, width: 64, height: 64, style: {} }) };
globalThis.Path2D = class { addPath() {} rect() {} moveTo() {} lineTo() {} closePath() {} arc() {} };
console.log = () => {}; console.warn = () => {};
const THREE = await import('three');
const { W, H } = await import('./src/format.ts');
const { frameFor } = await import('./src/engine/shot.ts');
const R = await import('./src/engine/graphics/rig.ts');
const { Stage } = await import('./src/engine/stage.ts');
const { CutModel } = await import('./src/engine/model.ts');
const { SAFE } = await import('./src/format.ts');
const out = {};
// a shot size: the subject's box on screen through its key
for (const [name, b] of Object.entries({ tall: [0, 0, 100, 400], wide: [0, 0, 400, 100], square: [0, 0, 300, 300] })) {
  const k = frameFor('close', b), on = (x, y) => [(x - k.x) * k.z + W / 2, (y - k.y) * k.z + H / 2];
  out['shot ' + name] = [...on(b[0], b[1]), ...on(b[2], b[3])];
}
// the drawing's sheet: a wide machine and a tall one, under two rows of corner type
const rigs = {
  wide: { parts: [{ name: 'frame', shape: 'box', at: [0, 0, 0], size: [150, 70, 14] }, { name: 'wheel', label: 'wheel', shape: 'gear', at: [30, 0, 54], r: 50, teeth: 28, length: 8, lit: true }] },
  tall: { parts: [{ name: 'barrel', label: 'barrel', shape: 'cylinder', at: [0, 0, 0], r: 20, length: 260, lit: true }, { name: 'foot', shape: 'box', at: [0, 0, 0], size: [90, 60, 10] }] },
};
for (const [name, p] of Object.entries(rigs)) {
  const shot = new R.RigShot(R.readRig({}, p, true), { when: (_w, s) => s, start: 0, top: R.ROWS[1] + 40, bottom: SAFE.bottom, sheet: 'vellum' });
  const [x0, y0, x1, y1] = shot.rig.screenBox('rest', false, false);
  out['rig ' + name] = [...shot.cam.toScreen(1, [x0, y0]), ...shot.cam.toScreen(1, [x1, y1])];
  out['rig ' + name + ' top'] = R.ROWS[1] + 40;
}
// the cutaway: the solid object's silhouette in the wide view, once its camera has arrived
const st = new Stage({ fov: 30, lines: 1000 });
const m = new CutModel({ start: 0, end: 12, renderer: null, params: {} }, st, () => undefined, JSON.parse(process.env.HERO_CUTAWAY), null);
m.shots.apply(st, { t: m.t.named + 2.5, beatPhase: 0 });
const pts = [];
for (const b of m.built.filter((b) => !b.p.glass && b.p.finish !== 'glass')) b.obj.traverse((o) => {
  const pos = o.geometry?.attributes?.position;
  if (!pos) return;
  o.updateMatrixWorld(true);
  const v = new THREE.Vector3(), im = new THREE.Matrix4(), n = o.isInstancedMesh ? o.count : 1;
  for (let c = 0; c < n; c++) {
    if (o.isInstancedMesh) o.getMatrixAt(c, im);
    for (let i = 0; i < pos.count; i += Math.max(1, Math.floor(pos.count / 300))) {
      v.fromBufferAttribute(pos, i); if (o.isInstancedMesh) v.applyMatrix4(im);
      v.applyMatrix4(o.matrixWorld).project(st.cam); pts.push([(v.x * 0.5 + 0.5) * W, (0.5 - v.y * 0.5) * H]);
    }
  }
});
out.cutaway = [Math.min(...pts.map((p) => p[0])), Math.min(...pts.map((p) => p[1])), Math.max(...pts.map((p) => p[0])), Math.max(...pts.map((p) => p[1]))];
out['cutaway top'] = m.roomTop;
// the other kits: each reports its own views' hero box, room top and ground box (its heroRoom export, from the same
// numbers it lays out with)
out.kits = {};
for (const name of JSON.parse(process.env.HERO_KITS)) {
  try { const m = await import('./src/scenes/example-' + name + '.ts'); out.kits[name] = m.heroRoom ? m.heroRoom() : 'it exports no heroRoom'; }
  catch (e) { out.kits[name] = 'it does not load: ' + e.message; }
}
process.stdout.write(JSON.stringify(out) + '\n');
`;

const cutaway = () => {
  const plates = JSON.parse(fs.readFileSync(path.join(__dirname, "..", "bench/plates/plates.json"), "utf8"));
  return JSON.stringify((Array.isArray(plates) ? plates : plates.plates).find((p) => p.id === "cutaway").params.model);
};

// the kits that lay their hero out themselves (each exports heroRoom(): { [view]: { hero, top, ground } }, screen px)
const KITS = ["map", "field", "formula", "voice", "parts", "collage", "props", "homing"];

function boxes(frame) {
  const r = spawnSync(require("../lib/opus").resolveBin("bun"), ["-e", PROBE], { cwd: ENGINE, encoding: "utf8", windowsHide: true, timeout: 200000, env: { ...process.env, HERO_FORMAT: framedFormat(frame), HERO_CUTAWAY: cutaway(), HERO_KITS: JSON.stringify(KITS) } });
  assert.equal(r.status, 0, r.stderr);
  return JSON.parse(String(r.stdout).trim().split("\n").pop());
}

test("the hero's room: at every frame each kit's hero ends inside the safe area and fills its room", needs, () => {
  for (const frame of Object.keys(FRAMES)) {
    const f = frameOf(frame), b = boxes(frame), room = (top) => [f.safe.left, top, f.safe.right, f.safe.bottom];
    // [hero, the room's top, its least fill (the hero's share of the room along its tighter side), slack px]
    const kits = [
      ["rig wide", b["rig wide top"], 0.7, 1], ["rig tall", b["rig tall top"], 0.7, 1],
      // (a 3D object's silhouette lands within a few px of its measured box; its sides may run off the frame)
      ["cutaway", b["cutaway top"], 0.85, 6],
    ];
    for (const [kit, top, least, slack] of kits) {
      const [x0, y0, x1, y1] = b[kit], [rx0, ry0, rx1, ry1] = room(top);
      assert.ok(y1 <= f.safe.bottom + slack, `${frame} ${kit}: its foot at y ${Math.round(y1)} runs past the safe area's foot (${f.safe.bottom})`);
      assert.ok(y0 >= ry0 - slack, `${frame} ${kit}: its top at y ${Math.round(y0)} is under its header (${Math.round(ry0)})`);
      const fill = Math.max(Math.min(x1, rx1) - Math.max(x0, rx0), 0) / (rx1 - rx0), tall = (Math.min(y1, ry1) - Math.max(y0, ry0)) / (ry1 - ry0);
      assert.ok(Math.max(fill, tall) >= least, `${frame} ${kit}: it fills ${Math.round(100 * Math.max(fill, tall))}% of its room along its tighter side (at least ${100 * least}%)`);
    }
    // a close shot: the whole frame's tighter side, its focal point (the box's centre) on the safe area's centre, the part that matters clear of the app's UI
    for (const name of ["tall", "wide", "square"]) {
      const [x0, y0, x1, y1] = b["shot " + name], mid = [(f.safe.left + f.safe.right) / 2, (f.safe.top + f.safe.bottom) / 2];
      assert.ok(Math.max((x1 - x0) / f.w, (y1 - y0) / f.h) >= 0.99, `${frame} shot ${name}: it fills the frame's tighter side`);
      assert.ok(Math.abs((x0 + x1) / 2 - mid[0]) < 1 && Math.abs((y0 + y1) / 2 - mid[1]) < 1, `${frame} shot ${name}: its centre is the safe area's`);
    }
  }
});

test("the hero's room: at every frame every other kit's hero ends inside the safe area and fills its room, its ground running on under the band", needs, () => {
  const bad = [];
  for (const frame of Object.keys(FRAMES)) {
    // (a hero fills the room above the words' floor, the band's top less 24: it may run on under the band to the safe area's foot)
    const f = frameOf(frame), b = boxes(frame), floor = f.captions.top - Math.round(24 * f.k);
    for (const kit of KITS) {
      const views = b.kits[kit];
      if (typeof views === "string" || !views || !Object.keys(views).length) { bad.push(`${frame} ${kit}: ${views || "no views"}`); continue; }
      for (const [view, { hero: [x0, y0, x1, y1], top, ground: [gx0, gy0, gx1, gy1] }] of Object.entries(views)) {
        const at = `${frame} ${kit} ${view}`, [rx0, rx1] = [f.safe.left, f.safe.right];
        if (!(y1 <= f.safe.bottom + 1)) bad.push(`${at}: its foot at y ${Math.round(y1)} runs past the safe area's foot (${f.safe.bottom})`);
        if (!(y0 >= top - 1)) bad.push(`${at}: its top at y ${Math.round(y0)} is over its room's top (${Math.round(top)})`);
        const fill = Math.max(Math.min(x1, rx1) - Math.max(x0, rx0), 0) / (rx1 - rx0), tall = (Math.min(y1, floor) - Math.max(y0, top)) / (floor - top);
        if (!(Math.max(fill, tall) >= 0.7)) bad.push(`${at}: it fills ${Math.round(100 * Math.max(fill, tall))}% of its room along its tighter side (at least 70%)`);
        if (!(gx0 <= rx0 && gx1 >= rx1 && gy0 <= f.captions.top && gy1 >= f.captions.bottom)) bad.push(`${at}: its ground [${[gx0, gy0, gx1, gy1].map(Math.round)}] leaves the caption band (${rx0}..${rx1} x ${f.captions.top}..${f.captions.bottom}) a blank field`);
      }
    }
  }
  assert.deepEqual(bad, []);
});

test("the caption band, take 6's: a tall frame's two rows low under the hero, its foot at 78% of the frame (y 1366..1496 on 9:16); a wide frame's one row at 16 pt, a tenth of the frame up", () => {
  for (const frame of Object.keys(FRAMES)) {
    const f = frameOf(frame), { size } = f.caption, wide = f.w > f.h, n = wide ? 1 : 2;
    assert.equal(f.captions.bottom, Math.round((wide ? 0.9 : 1496 / 1920) * f.h), `${frame}: the band's foot`);
    assert.equal(f.captions.bottom - f.captions.top, Math.round(n * 1.12 * size), `${frame}: ${n} row${n > 1 ? "s" : ""} at line height 1.12`);
    assert.equal(size, Math.round(wide ? f.pt(16) : 58 * f.k), `${frame}: the caption's size`);
  }
  assert.deepEqual(frameOf("9:16").captions, { top: 1366, bottom: 1496 });
});

test("the hero's room: a titled ink drawing on a wide frame stands beside its title and fills the frame's height, never a narrow column under it", {
  skip: !(hasBun && hasEngine && require("./_fixtures").hasFfmpeg && require("./_fixtures").hasChrome) && "needs the film engine (npm run engine:install), bun, ffmpeg and Google Chrome",
  timeout: 600000,
}, async () => {
  const P = require("../lib/bench/plates");
  const work = path.join(require("./_fixtures").tmp("ink-wide"), "engine");
  const [pen] = P.loadPlates({ only: ["ink-pen"] });
  const [r] = await P.renderPlates(work, { plates: [pen], perf: false, frame: "16:9" });
  assert.equal(r.error, null);
  const [w, h] = [192, 108];
  const raw = spawnSync("ffmpeg", ["-v", "error", "-i", r.images.find((x) => Math.abs(x.at - 7.6) < 1e-6).file, "-vf", `scale=${w}:${h}`, "-f", "rawvideo", "-pix_fmt", "gray", "-"], { maxBuffer: 1 << 24 }).stdout;
  assert.equal(raw.length, w * h);
  // (the paper's grey is the picture's most common; ink is what stands off it)
  const hist = new Array(256).fill(0);
  for (const v of raw) hist[v]++;
  const paper = hist.indexOf(Math.max(...hist));
  const ink = (i) => Math.abs(raw[i] - paper) > 60;
  const cols = [...Array(w).keys()].filter((x) => [...Array(h).keys()].some((y) => ink(y * w + x)));
  const rows = [...Array(h).keys()].filter((y) => [...Array(w).keys()].some((x) => ink(y * w + x)));
  // (the title's lettering at the left and the drawing at the right: ink from the safe margin to the right one, and down most of the height; the pump alone stood in the middle third)
  assert.ok((cols.at(-1) - cols[0]) / w >= 0.75, `ink spans ${Math.round((100 * (cols.at(-1) - cols[0])) / w)}% of the frame's width (at least 75%)`);
  assert.ok((rows.at(-1) - rows[0]) / h >= 0.6, `ink spans ${Math.round((100 * (rows.at(-1) - rows[0])) / h)}% of the frame's height (at least 60%)`);
  const left = cols.filter((x) => x < w * 0.36).length, right = cols.filter((x) => x > w * 0.4).length;
  assert.ok(left >= w * 0.12 && right >= w * 0.35, `the title's column holds ${left} ink columns and the drawing's room ${right}`);
});
