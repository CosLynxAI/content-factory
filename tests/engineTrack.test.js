// Footage moved and ridden in the engine, run under bun: a mark riding a followed point turns and grows with it (the
// lift gate's similarity: a sticker on a turning, approaching thing), a label stays level; a clip laid under a Cam2D
// lands where the camera puts its sheet (toScreen through cam.place's View agrees with the camera's own toScreen).
require("./_env");
const test = require("node:test");
const assert = require("node:assert/strict");
const path = require("node:path");
const { spawnSync } = require("node:child_process");
const { hasBun, hasEngine } = require("./_fixtures");

const ENGINE = path.join(__dirname, "..", "engine");
const PROBE = String.raw`
import { ride, toScreen, followPose, solvedCamera } from './src/engine/media.ts';
import { Stage } from './src/engine/stage.ts';
import { W, H, PW, PH } from './src/engine/gl.ts';
import { Cam2D } from './src/engine/graphics/cam2d.ts';
const m = { w: 1080, h: 1920, name: 'clip', tex: null };
// a point at (500, 900) on the follow's frame (at 0 s), 1 s later at (600, 1000), turned 0.3 rad and 1.5x nearer
const follow = { fps: 1, width: 1080, height: 1920, box: [480, 880, 40, 40], at: 0, drift: { fb: 0, loop: 0 },
  frames: [{ at: [500, 900], scale: 1, turn: 0, held: false }, { at: [600, 1000], scale: 1.5, turn: 0.3, held: false }] };
const T = [];
const ctx = { save() {}, restore() {}, transform(...a) { T.push(a); } };
const apply = ([a, b, c, d, e, f], [x, y]) => [a * x + c * y + e, b * x + d * y + f];
ride(ctx, { follow, m, view: {}, ct: 1 }, () => 0);
ride(ctx, { follow, m, view: {}, ct: 1, fixed: true }, () => 0);
ride(ctx, { follow, m, view: {}, ct: 0.5 }, () => 0);
const cam = new Cam2D([{ t: 0, x: 540, y: 960, z: 1 }, { t: 1, x: 700, y: 800, z: 1.6, r: 0.2, move: 1 }]);
const v = cam.place(0.7, [0, 0, 1080, 1920], 0.8);
// the solved camera's principal point follows the clip's centre through its View: none off-centre moves it, a crop does
const solved = { fps: 30, width: 1080, height: 1920, f: 1500, fov: 60, at: 0, ground: null, frames: [{ rx: 0, ry: 0, rz: 0, f: 1500, held: false }] };
const stage = new Stage();
const axis = (view) => { solvedCamera(stage, solved, 0, { m, view }); const o = stage.cam.view; return { off: o && o.enabled ? [o.offsetX, o.offsetY] : null, at: toScreen(m, view, [540, 960]), fov: stage.cam.fov }; };
const centred = axis({ zoom: 1.3 }), cropped = axis({ zoom: 1.6, focus: [760, 1200] }), back = axis({ zoom: 1.3 }), nofocus = axis({ crop: [0, 0, 1080, 1920] });
console.log(JSON.stringify({
  point: apply(T[0], [500, 900]), side: apply(T[0], [540, 900]), fixedSide: apply(T[1], [540, 900]), half: followPose(follow, 0.5),
  placed: [[100, 200], [900, 1700]].map((p) => [toScreen(m, v, p), cam.toScreen(0.7, p, 0.8)]), turn: v.turn,
  axis: { centred, cropped, back, nofocus, W, H, PW, PH },
}));
`;

test("ride: a mark turns and grows with the followed point (its similarity), a fixed one only moves; footage under a Cam2D lands where the camera puts its sheet", { skip: !(hasBun && hasEngine) && "needs bun and the engine's install" }, () => {
  const r = spawnSync(require("../lib/opus").resolveBin("bun"), ["-e", PROBE], { cwd: ENGINE, encoding: "utf8", windowsHide: true, timeout: 120000 });
  assert.equal(r.status, 0, r.stderr);
  const got = JSON.parse(String(r.stdout).trim().split("\n").pop());
  const near = (a, b, tol = 1e-6) => a.every((x, i) => Math.abs(x - b[i]) < tol);
  assert.ok(near(got.point, [600, 1000]), `the point itself lands on its place now: ${got.point}`);
  // (40 px to the right of the point, then: 60 px at 0.3 rad clockwise from it now)
  assert.ok(near(got.side, [600 + 60 * Math.cos(0.3), 1000 + 60 * Math.sin(0.3)]), `a mark beside it turns and grows: ${got.side}`);
  assert.ok(near(got.fixedSide, [640, 1000]), `fixed: only moved: ${got.fixedSide}`);
  assert.ok(near(got.half.at, [550, 950]) && Math.abs(got.half.scale - 1.25) < 1e-9 && Math.abs(got.half.turn - 0.15) < 1e-9, JSON.stringify(got.half));
  for (const [viaView, viaCam] of got.placed) assert.ok(near(viaView, viaCam, 1e-6), `toScreen through cam.place ${viaView} = the camera's ${viaCam}`);
  assert.ok(got.turn !== 0, "the camera's roll is the picture's turn");
  // a clip framed about its centre leaves the camera's view window alone; one cropped off-centre moves the optical axis with the picture's own centre
  const { centred, cropped, back, nofocus, W, H, PW, PH } = got.axis;
  assert.equal(centred.off, null);
  assert.equal(nofocus.off, null);
  assert.ok(cropped.off && cropped.off[0] > 1 && cropped.off[1] > 1, `an off-centre View gives a view offset: ${cropped.off}`);
  // (the window starts that far left of the frame, so the full frame's middle, the axis, lands on the picture's centre on screen)
  assert.ok(Math.abs(W / 2 - (cropped.off[0] * W) / PW - cropped.at[0]) < 1e-6 && Math.abs(H / 2 - (cropped.off[1] * H) / PH - cropped.at[1]) < 1e-6, JSON.stringify(cropped));
  assert.equal(back.off, null, "a centred View after it puts the axis back");
  assert.ok(Math.abs(cropped.fov - centred.fov) > 1, "the field of view still follows the View's scale");
});
