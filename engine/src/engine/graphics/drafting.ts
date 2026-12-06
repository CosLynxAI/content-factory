// A drawing's sheet and lettering: cyanotype paper (uneven Prussian blue, its grain, the grid it was set out on, one
// fold, its border with zone ticks), a white print or pale plotter paper, and drafting's single-stroke technical
// capitals in the sheet's line colour. The drawing kit (graphics/rig.ts: sheetTones, paintSheet) draws its blueprint
// on blueprintGround; ink and the plotter letter their notes with `lettered`.
//
//   blueprintGround(c);                                                               // render(), under the camera
//   inkWrite(c, 'SECTION A-A', 110, 410, tf, t0, { size: 40, ...lettered('blueprint') });     // a note in its lettering
import { W, H } from '../../format';
import { rgba } from '../palette';
import { paper } from './props';
import { GROUND } from '../gl';
import type { InkWriteOpts } from './ink';

type Rect = [number, number, number, number];

/** What the sheet is (its colours): a cyanotype, a white print (blue lines), a plot on pale paper (black hairlines), the film's dark ground or its bone. */
export type DraftOn = 'blueprint' | 'white' | 'paper' | 'ink' | 'bone';

const PRUSSIAN = '#1C3D6E', WHITEPRINT = '#ECEEE8', PLOT = '#EDEDEB';
/** The lines' colour on each sheet, at an alpha. @internal */
export const LINE: Record<DraftOn, (a?: number) => string> = {
  blueprint: (a = 1) => `rgba(236,243,255,${a})`,
  white: (a = 1) => `rgba(28,74,140,${a})`,
  paper: (a = 1) => `rgba(24,24,27,${a})`,
  ink: (a = 1) => rgba('bone', a),
  bone: (a = 1) => rgba('ink', a),
};

/**
 * Drafting's lettering, for inkWrite: single-stroke technical capitals ('tech') ruled by the technical pen in the
 * sheet's line colour.
 *
 *   inkWrite(c, 'SECTION A-A', 110, 410, tf, t0, { size: 40, ...lettered('blueprint') });
 */
export const lettered = (on: DraftOn = 'blueprint', alpha?: number): InkWriteOpts => ({ font: 'tech', caps: true, nib: 'technical', color: LINE[on](0.95), on: on === 'blueprint' || on === 'ink' ? 'ink' : 'bone', alpha });

/**
 * The sheet of a drawing: cyanotype paper ('blueprint': uneven Prussian blue, its fibre and grain, the exposure
 * paler toward the middle), a white print ('white') or pale plotter paper ('paper'), a faint drafting grid, one fold across it, and the sheet's
 * border with its zone ticks inset by `margin` (default 44 px) round `rect` (default the frame). Draw it first,
 * through the camera, so it moves with the drawing.
 */
export function blueprintGround(c: CanvasRenderingContext2D, o: { tint?: 'blueprint' | 'white' | 'paper'; rect?: Rect; grid?: number; fold?: number | false; margin?: number; border?: boolean } = {}) {
  if (GROUND.none) return; // (a layer over other pictures: no sheet under it, gl.ts GROUND)
  const [x, y, w, h] = o.rect ?? [0, 0, W, H], tint = o.tint ?? 'blueprint', white = tint !== 'blueprint', col = LINE[tint];
  c.save();
  // (the paper runs far past the sheet, so a camera move never finds its edge)
  c.fillStyle = paper(c, 'card', tint === 'paper' ? PLOT : white ? WHITEPRINT : PRUSSIAN);
  c.fillRect(x - 2000, y - 2000, w + 4000, h + 4000);
  // the exposure: paler where the light stood, deeper at the edges
  const g = c.createRadialGradient(x + w * 0.45, y + h * 0.42, 0, x + w * 0.45, y + h * 0.42, Math.max(w, h) * 0.75);
  g.addColorStop(0, white ? 'rgba(255,255,255,0.18)' : 'rgba(120,170,230,0.16)'); g.addColorStop(1, white ? 'rgba(80,90,90,0.12)' : 'rgba(4,14,34,0.42)');
  c.fillStyle = g; c.fillRect(x - 2000, y - 2000, w + 4000, h + 4000);
  // a faint grid the drawing was set out on
  const step = o.grid ?? 40;
  if (step > 0) {
    c.strokeStyle = col(white ? 0.06 : 0.07); c.lineWidth = 1;
    c.beginPath();
    for (let gx = x; gx <= x + w; gx += step) { c.moveTo(gx, y); c.lineTo(gx, y + h); }
    for (let gy = y; gy <= y + h; gy += step) { c.moveTo(x, gy); c.lineTo(x + w, gy); }
    c.stroke();
  }
  // one fold across the sheet: a soft crease, light on one side and shadowed on the other
  if (o.fold !== false) {
    const fy = y + h * (o.fold ?? 0.58);
    const fg = c.createLinearGradient(0, fy - 26, 0, fy + 26);
    fg.addColorStop(0, 'rgba(255,255,255,0)'); fg.addColorStop(0.46, white ? 'rgba(255,255,255,0.35)' : 'rgba(170,200,240,0.12)');
    fg.addColorStop(0.54, white ? 'rgba(60,60,60,0.08)' : 'rgba(0,8,24,0.22)'); fg.addColorStop(1, 'rgba(0,0,0,0)');
    c.fillStyle = fg; c.fillRect(x - 2000, fy - 26, w + 4000, 52);
  }
  if (o.border ?? true) {
    const m = o.margin ?? 44;
    c.strokeStyle = col(0.55); c.lineWidth = 2.5;
    c.strokeRect(x + m, y + m, w - 2 * m, h - 2 * m);
    c.lineWidth = 1.2; c.strokeRect(x + m + 8, y + m + 8, w - 2 * m - 16, h - 2 * m - 16);
    // zone ticks along the border, as a drawing sheet is divided
    c.lineWidth = 2;
    c.beginPath();
    for (let i = 1; i < 6; i++) { const zx = x + m + ((w - 2 * m) * i) / 6; c.moveTo(zx, y + m); c.lineTo(zx, y + m + 8); c.moveTo(zx, y + h - m); c.lineTo(zx, y + h - m - 8); }
    for (let i = 1; i < 10; i++) { const zy = y + m + ((h - 2 * m) * i) / 10; c.moveTo(x + m, zy); c.lineTo(x + m + 8, zy); c.moveTo(x + w - m, zy); c.lineTo(x + w - m - 8, zy); }
    c.stroke();
  }
  c.restore();
}
