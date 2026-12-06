// EXAMPLE (a starting point, not a look): EVERYDAY OBJECTS AS THE MECHANISM. The story's own things, drawn at
// their real proportions (graphics/objects.ts), each acting on its word: a phone rings, shaking on the paper, its
// alarm lit; a hand reaches in and taps Stop on its word, the phone falling still; the desk lamp switches on on its
// word, its cone and pool of light thrown on the desk; the earbuds case opens on its word, its light green; the
// tea's steam starts rising on its word. The objects stand from the cut; only the hand arrives. Swap in the story's
// objects: the kit has a laptop, a watch, a router, a charger and its cable, a cell, a bank card, a door key, an
// envelope, a receipt, a parcel and bottles, each with its anchors.
// also: `earbud(c, x, y, size, opts)` (one `earbud`, 21.8 x 30.9 mm: its head, silicone tip, vent and the stem with its
//   contact)
// with: a phone riding a hand in real footage: `ride(c, {follow, m: clip.at(ct), view, ct}, () => phone(...))`
//   (`loadFollow`); along a path: `pointAtLength(path, polylineLengths(path), s)` for its place and `angle`; a clip or
//   the real app in a screen: `content: (c, rect) => c.drawImage(mediaCanvas(clip.at(ct)), ...rect)`
//   (`Footage.load(dir, {canvas: true})`); the brand's mark on a parcel's or bottle's `label(c, rect)` or a screen;
//   `finish`, `tint`, `colour` any role or hex (the channel's accent); on a tracked desk or wall: into a `planeLayer`,
//   then `drawOnPlane` on `trackAt`; thrown past the lens as the cut: `pass(r, f, out, {layer: {tex: layer.texture, w,
//   h}})`; turned to cel: `celObject(c, s, key, (g) => phone(g, ...))`; its silhouette becoming a word:
//   `alphaOutline(layer.canvas)` into `Morph`; a lifted subject in front: its `Matte` drawn after.
// options: every object {look 'fill' | 'line', on, angle (radians), shadow (its lift), tooth (paper grain), alpha,
//   weight (line px)}; phone {view 'front' | 'back' | 'side', cutout 'island' | 'notch' | 'punch' | 'none', finish,
//   lit, wallpaper, content}; hand {pose 'point' | 'tap' | 'swipe' | 'pinch', press 0..1, spread 0..1, skin, side,
//   sleeve}; heldPhone {thumb 0..1 its reach}; laptop {view, lid (degrees), facing, finish}; smartwatch {finish, strap,
//   band, time}; earbudsCase {open, light, colour}; earbud {side, colour}; wifiRouter {antennas, tilt, lights, waves
//   (s)}, colour; cable {width, sag, from, ends 'usbc' | 'lightning' | 'usba' | 'none', flow (s), colour}; connector
//   {kind, colour}; charger {view, prongs 'us' | 'eu', colour}; battery {kind 'level' | 'cell', level, charging,
//   percent, cell 'AA' | '18650', tint}; bankCard {face, tint, last4, lean, waves}; doorKey {turn, finish, seed};
//   envelope {side, open, letter, tint, liner}; receipt {title, rows, total, footer, shown 0..1, seed}; mug {glaze,
//   fill, drink, steam}; deskLamp {light, lower, upper, aim, colour, glow}; parcelBox {open, dims [w, h, d] mm, label};
//   bottle {kind 'bottle' | 'jar' | 'pump' | 'dropper', material 'glass' | 'plastic', tint, liquid, fill, cap, label};
//   FlatScene {said, start, end, frame, fit (sparse art scaled up), seed}.
// params: { look?: 'fill' | 'line' (the illustration on bone paper, default; or ink's technical pen on graph
//   paper: structure, detail and the shadow side hatched in its ruled lines), skin?: Skin (the hand's), tapWord?:
//   string (the finger lands on Stop), lightWord?: string (the lamp comes on), openWord?: string (the case's lid
//   opens), steamWord?: string (the steam starts rising), time?: string (the alarm's, default '6:30') }
// Its only words are the objects' own (the alarm's screen). The objects stand in the hero's room, from the safe top
// down to SAFE.bottom (the safe area's foot, under the captions; the factory captions the narration in y 1366..1496 on 9:16); only the
// paper runs on under the band, and the hand crosses it on its way in.
import type * as THREE from 'three';
import { Scene, type Frame } from '../engine/scene';
import { Layer2D } from '../engine/gl';
import { clamp, keys, EASE, DUR, TAU } from '../engine/util';
import { F, font } from '../engine/type';
import { W, H, SAFE } from '../format';
import { Ground, swatch, phone, hand, deskLamp, earbudsCase, mug, tapPress, tapRing, type ObjectOpts, type Skin } from '../engine/graphics';

type Rect = [number, number, number, number];
// the layout (sheet px): on a tall frame drawn for 9:16's room (1080 across, y 250..1316), the phone top left, the
// case under it, the mug and the lamp standing right of them on the desk's line, the room fitted to the frame's own
// (ROOM: scaled about its middle, as large as its width allows); on a wide one the four in a row, ending at 830
const WIDE = W > H;
const PH = WIDE ? { x: 360, y: 450, h: 760 } : { x: 330, y: 570, h: 600 }, LAMP = WIDE ? { x: 880, y: 800, h: 450 } : { x: 905, y: 1140, h: 470 };
const CASE = WIDE ? { x: 1300, y: 700, h: 240 } : { x: 300, y: 1050, h: 190 }, MUG = WIDE ? { x: 1640, y: 680, h: 290 } : { x: 650, y: 1040, h: 220 };
const ROOM = WIDE ? { k: 1, dx: 0, dy: 0 } : (() => { const k = Math.min(W / 1080, (SAFE.bottom - SAFE.top) / 906); return { k, dx: W / 2 - 540 * k, dy: (SAFE.top + SAFE.bottom) / 2 - 703 * k }; })();

export default class ExampleObjects extends Scene {
  private line = this.ctx.params.look === 'line';
  private ground = new Ground(this.line ? { kind: 'grid', polarity: 'bone', step: 60, strength: 0.4 } : { kind: 'plain', polarity: 'bone' });
  private layer = new Layer2D();
  private o: ObjectOpts = { look: this.line ? 'line' : 'fill', on: 'bone' };
  private times = { tap: 0, light: 0, open: 0, steam: 0 };

  override init() {
    const P = this.ctx.params, s = this.ctx.start;
    // each beat on its word, or spaced through the scene
    const tap = this.said(P.tapWord) ?? s + 1;
    const light = this.said(P.lightWord) ?? tap + 2.6;
    const open = this.said(P.openWord) ?? light + 2.6;
    this.times = { tap, light, open, steam: this.said(P.steamWord) ?? open + 2.3 };
  }

  override dispose() { this.ground.dispose(); this.layer.texture.dispose(); }

  override render(f: Frame, out: THREE.WebGLRenderTarget) {
    const r = this.ctx.renderer, P = this.ctx.params, { tap, light, open, steam } = this.times;
    this.ground.render(r, out, { t: f.t, light: [W / 2, (H * 860) / 1920, 1300] });
    if (this.layer.stale(this.layer.at(f))) {
      const t = this.layer.at(f), c = this.layer.ctx, o = this.o, sw = swatch('bone');
      this.layer.clear();
      c.save(); c.translate(ROOM.dx, ROOM.dy); c.scale(ROOM.k, ROOM.k);
      // the lamp: off until its word, then its cone and pool thrown on the desk (a breath of flicker as it strikes)
      const on = keys(t, [[light, 0], [light + 0.06, 0.7], [light + 0.1, 0.35], [light + 0.22, 1, EASE.enter]]);
      deskLamp(c, LAMP.x, LAMP.y, LAMP.h, this.opts('deskLamp', { ...o, light: on }));
      // the case's lid turns back on its word, its light green once open; the tea steaming from its word
      earbudsCase(c, CASE.x, CASE.y, CASE.h, this.opts('earbudsCase', { ...o, open: keys(t, [[open, 0], [open + 0.5, 1, EASE.move]]), light: t >= open + 0.3 ? 'green' : 'off' }));
      mug(c, MUG.x, MUG.y, MUG.h, this.opts('mug', { ...o, glaze: '#5C7A8A', drink: '#9A5B2A', steam: t >= steam ? t - steam : undefined }));
      // the phone: ringing (shaking on the paper, its alarm lit) until the fingertip lands on Stop, then still
      const ringing = t < tap, stopped = clamp((t - tap - 0.1) / DUR.move);
      const shake = ringing ? 7 * Math.sin(t * TAU * 11) * (Math.sin(t * TAU * 1.5) > -0.3 ? 1 : 0) : 0;
      const alarm = (g: CanvasRenderingContext2D, [x, y, w, h]: Rect) => {
        g.fillStyle = this.line ? 'rgba(255,255,255,0.04)' : '#121316'; g.fillRect(x, y, w, h);
        g.textAlign = 'center'; g.textBaseline = 'alphabetic';
        g.fillStyle = this.line ? sw.type(0.7) : 'rgba(255,255,255,0.62)';
        g.font = font(F.grotesk(100, 600), w * 0.115); g.fillText('Alarm', x + w / 2, y + h * 0.22);
        g.fillStyle = this.line ? sw.type() : '#ffffff';
        g.font = font(F.grotesk(88, 700), w * 0.3); g.fillText(String(P.time ?? '6:30'), x + w / 2, y + h * 0.36);
        // the Stop button, pulsing while it rings; once tapped, the alarm's word for it (its words 40 px and up on the phone)
        const bw = w * 0.7, bh = h * 0.1, bx = x + (w - bw) / 2, by = y + h * 0.72 - bh / 2;
        if (stopped < 1) {
          g.globalAlpha = 1 - stopped;
          g.fillStyle = this.line ? sw.accent() : '#FF9F0A';
          g.beginPath(); g.roundRect(bx, by, bw, bh, bh / 2); g.fill();
          if (ringing) { g.strokeStyle = this.line ? sw.accent(0.5) : 'rgba(255,159,10,0.45)'; g.lineWidth = w * 0.012; const p = (t * 1.6) % 1; g.beginPath(); g.roundRect(bx - p * w * 0.05, by - p * w * 0.05, bw + p * w * 0.1, bh + p * w * 0.1, bh / 2 + p * w * 0.05); g.globalAlpha = 1 - p; g.stroke(); g.globalAlpha = 1 - stopped; }
          g.fillStyle = this.line ? sw.type() : '#1c1c1e'; g.font = font(F.grotesk(100, 700), w * 0.115); g.fillText('Stop', x + w / 2, by + bh * 0.68);
        }
        if (stopped > 0) {
          g.globalAlpha = stopped; g.fillStyle = this.line ? sw.type(0.7) : 'rgba(255,255,255,0.62)';
          g.font = font(F.grotesk(100, 600), w * 0.115); g.fillText('Alarm off', x + w / 2, by + bh * 0.68);
        }
        g.globalAlpha = 1; g.textAlign = 'left';
      };
      const ph = phone(c, PH.x + shake, PH.y, PH.h, this.opts('phone', { ...o, lit: 1, content: alarm }));
      const [sx, sy, sw2, sh] = ph.screen ?? [PH.x - 150, PH.y - 330, 300, 660], TAP: [number, number] = [sx + sw2 / 2, sy + sh * 0.72];
      if (ringing) {
        // the ring: two arcs either side of its head, pulsing with the buzz
        c.save(); c.strokeStyle = sw.type(0.55); c.lineWidth = 6; c.lineCap = 'round';
        for (const side of [-1, 1]) for (let i = 1; i <= 2; i++) {
          const R = 40 + i * 34 + 8 * Math.sin(t * TAU * 3), cx = PH.x + side * (PH.h * 0.245 + 10), cy = PH.y - PH.h * 0.4;
          c.beginPath(); c.arc(cx, cy, R, side > 0 ? -0.6 : Math.PI - 0.6, side > 0 ? 0.6 : Math.PI + 0.6); c.stroke();
        }
        c.restore();
      }
      tapRing(c, TAP[0], TAP[1], 110, t, tap, { on: o.on });
      // the hand: in from the foot of the frame, its tip landing on Stop, then out again before the lamp's beat
      const reach = keys(t, [[tap - 0.75, 0], [tap - 0.07, 1, EASE.enter], [tap + 0.9, 1], [tap + 0.9 + DUR.exit(0.68), 0, EASE.exit]]);
      if (reach > 0) {
        const ang = -0.5, away = 1300 * (1 - reach);
        hand(c, TAP[0] + Math.sin(-ang) * away, TAP[1] + Math.cos(ang) * away, 560, this.opts('hand', { ...o, pose: 'tap', press: tapPress(t, tap), angle: ang, skin: P.skin as Skin | undefined }));
      }
      c.restore();
      this.layer.upload();
    }
    this.ctx.comp.draw(r, this.layer.texture, out);
    return { bloom: 0.05, bloomThreshold: 1.8 };
  }
}
