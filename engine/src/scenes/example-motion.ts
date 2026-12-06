// EXAMPLE (a starting point, not a look): WEIGHT AND TIME (act, follow, arc, impact, rampTime, tempo). A card thrown
// from low left to its mark on a curved path: it winds up (dips back 7% first, stopping at the bottom), runs on
// the throw, overshoots its mark by 10% and settles back on a damped spring (`act`), leaning into the curve
// (`arc`'s bank) with a shadow that shrinks as it rises. A chip trails it a few frames late, covering 60% of the
// card's travel and overshooting more (`follow`). On the frame it lands the frame jolts along a direction of its own
// and the shock ring leaves the card's edge (`impact`); the ring and six sparks then run on the picture's time
// slowed to 30% for half a second and caught up (`rampTime`): the hit read slowly, the rest at
// speed. The key words land on their word above. The shapes only exercise the calls: move your own scene's positions,
// scales and rotations on them, never opacity or colour.
// with: every kit moves on these: `act` (wind-up, throw, overshoot), `follow`, `kick` and `impact`, `spring`, `arc(k, a, b,
//   { bend, orient, bank })` a throw along a bowed path (any polyline: `pointAtLength`), `stagger` (start, end, centre,
//   edges), `punch(keys)` a framing over a picture's View, time bent by `freezeTime`, `rampTime`, `tempo([hold, ramp,
//   burst, reverse, stutter])`, `keys(t, [[t, v], ...])` (util) a chain of poses passing through each at speed, a key
//   naming an `EASE` that curve rest to rest (acting: an ease on every key stops at every pose)
// options: act's `antic`, `over`, `settle`, `wind`, `ease`; follow's `lag` and `share` (a part pulled along behind its
//   leader); kick's `px`, `dir`, `roll`, `zoom`, `hl` (its half-life), `seed`; stagger's `from`, `span`, `ease`, `jitter`
//   (0 is a machine), `seed`.
// params: { line?: string (the key words, at most 6; default 'Weight is in the wind-up'), lineWord?: string (they land
//   on it, and the throw starts 0.2 s after; default 0.4 s in), emphasis?: string[] (default ['wind-up']),
//   dur?: number (the throw's length, s; default 0.55), antic?: number (the wind-up's depth, default 0.07),
//   over?: number (the overshoot, default 0.1), bend?: number (the path's bow, default 0.3; 0 is straight) }
// Every word stays above y 1340: the factory captions the narration in y 1366..1496.
import type * as THREE from 'three';
import { Scene, type Frame } from '../engine/scene';
import { Layer2D, W, H } from '../engine/gl';
import { SAFE } from '../engine/spoken';
import { Ground, drawStatement, keyWords, fitKeyWords, type StatementStyle } from '../engine/graphics';
import { act, follow, arc, impact, rampTime, EASE } from '../engine/motion';
import { rgba } from '../engine/palette';
import { clamp } from '../engine/util';

type P = [number, number];

export default class ExampleMotion extends Scene {
  private P = this.ctx.params;
  private ground = new Ground({ kind: 'paper' });
  private layer = new Layer2D();
  private key = keyWords(String(this.P.line ?? 'Weight is in the wind-up'), this.said(this.P.lineWord) ?? this.ctx.start + 0.4);
  private style: StatementStyle = { size: 120, x: SAFE.left, y: SAFE.top + 10, maxWidth: SAFE.right - SAFE.left, mode: 'slam', emphasis: this.P.emphasis ?? ['wind-up'], on: 'bone' };
  private dur = Number(this.P.dur ?? 0.55);
  private t0 = (this.said(this.P.lineWord) ?? this.ctx.start + 0.4) + 0.2;
  // the card reaches its mark about three quarters of the way through the throw: the contact is there
  private land = this.t0 + this.dur * 0.78;
  private a: P = [W * 0.22, H * 0.7];
  private b: P = [W * 0.68, H * 0.46];
  private size = Math.min(W, H) * 0.21;

  override async init() {
    this.style.size = fitKeyWords(this.key, this.style, { lines: 2, min: 96, max: 150 });
  }

  /** A shape's travel as a share of the way from a to b (above 1 past the mark, below 0 in the wind-up): its point on the curve. */
  private place(s: number, bend: number): { x: number; y: number; angle: number; off: number } {
    const dist = Math.hypot(this.b[0] - this.a[0], this.b[1] - this.a[1]), dir: P = [(this.b[0] - this.a[0]) / dist, (this.b[1] - this.a[1]) / dist];
    const p = arc(clamp(s, 0, 1), this.a, this.b, { bend, bank: 0.35 });
    // (past the mark or back in the wind-up the card carries on along the line it arrived on)
    const extra = s < 0 ? s : Math.max(0, s - 1);
    return { x: p.x + dir[0] * extra * dist, y: p.y + dir[1] * extra * dist, angle: p.angle, off: Math.hypot(p.x - (this.a[0] + (this.b[0] - this.a[0]) * clamp(s, 0, 1)), p.y - (this.a[1] + (this.b[1] - this.a[1]) * clamp(s, 0, 1))) };
  }

  private draw(c: CanvasRenderingContext2D, tf: number) {
    const o = { antic: Number(this.P.antic ?? 0.07), over: Number(this.P.over ?? 0.1), settle: 0.3 }, bend = Number(this.P.bend ?? 0.3);
    const s = act(tf, this.t0, this.dur, this.opts('act', o)), card = this.place(s, bend), w = this.size, h = w * 0.64;
    // its shadow on the sheet, under where it would be flat: smaller and paler the higher it flies
    const flat = this.place(s, 0), lift = clamp(card.off / (this.size * 1.6), 0, 1);
    c.save();
    c.fillStyle = rgba('ink', 0.22 * (1 - 0.6 * lift));
    c.beginPath(); c.ellipse(flat.x + w * 0.05, flat.y + h * 0.62, w * 0.48 * (1 - 0.3 * lift), h * 0.14 * (1 - 0.3 * lift), 0, 0, Math.PI * 2); c.fill();
    c.restore();
    // the chip trailing it: follow()'s share of the travel, late and overshooting more
    const fk = follow(tf, this.t0, this.dur, this.opts('follow', { lag: 0.1, share: 0.6 })), chip = { x: this.a[0] + (this.b[0] - this.a[0]) * fk - w * 0.1, y: this.a[1] + (this.b[1] - this.a[1]) * fk + h * 0.9 };
    c.save();
    c.fillStyle = rgba('signal', 1);
    c.beginPath(); c.roundRect(chip.x - w * 0.38, chip.y - h * 0.14, w * 0.76, h * 0.28, h * 0.14); c.fill();
    c.restore();
    // the card
    c.save();
    c.translate(card.x, card.y); c.rotate(card.angle);
    // (it squashes a little in the wind-up and stretches in the throw: scale on the same share)
    const stretch = 1 + 0.12 * clamp(Math.abs(s) * 2, 0, 1) * (s < 0 ? -0.5 : 1) * (s > 1 ? 0.1 : 1);
    c.scale(stretch, 1 / stretch);
    c.fillStyle = rgba('ink', 1);
    c.beginPath(); c.roundRect(-w / 2, -h / 2, w, h, h * 0.12); c.fill();
    c.fillStyle = rgba('signal', 1);
    c.fillRect(-w / 2 + w * 0.08, -h / 2 + h * 0.18, w * 0.34, h * 0.1);
    c.fillStyle = rgba('bone', 0.9);
    c.fillRect(-w / 2 + w * 0.08, -h / 2 + h * 0.42, w * 0.84, h * 0.07);
    c.fillRect(-w / 2 + w * 0.08, -h / 2 + h * 0.6, w * 0.6, h * 0.07);
    c.restore();
    // the shock: a ring from the card's edge and six sparks, both on rampTime's clock: slow after the contact, then caught up (tempo's ramp keeps the speed it left at, so the ring would never finish with the sparks)
    const picture = rampTime(tf, this.land, 0.45, 0.3), u = (picture - this.land) / 0.9;
    if (tf >= this.land && u < 1) {
      const e = EASE.enter(clamp(u, 0, 1)), cx = this.b[0], cy = this.b[1], r0 = w * 0.55;
      c.save();
      c.strokeStyle = rgba('signal', 1 - clamp(u, 0, 1)); c.lineWidth = 12 * (1 - 0.6 * e);
      c.beginPath(); c.arc(cx, cy, r0 + w * 0.9 * e, 0, Math.PI * 2); c.stroke();
      c.restore();
    }
    const v = (picture - this.land) / 0.9;
    if (tf >= this.land && v < 1) {
      c.save();
      for (let i = 0; i < 6; i++) {
        const ang = -Math.PI * 0.9 + (i / 5) * Math.PI * 0.8, d = w * (0.7 + 0.9 * EASE.enter(clamp(v, 0, 1)));
        c.fillStyle = rgba(i % 2 ? 'signal' : 'ink', 1 - clamp(v, 0, 1));
        c.beginPath(); c.arc(this.b[0] + Math.cos(ang) * d, this.b[1] + Math.sin(ang) * d, w * 0.045 * (1 - 0.5 * clamp(v, 0, 1)), 0, Math.PI * 2); c.fill();
      }
      c.restore();
    }
    drawStatement(c, this.key, tf, this.style);
  }

  override render(f: Frame, out: THREE.WebGLRenderTarget) {
    const r = this.ctx.renderer;
    this.ground.render(r, out, { t: f.t });
    if (this.layer.stale(this.layer.at(f))) {
      this.layer.clear();
      this.draw(this.layer.ctx, this.layer.at(f));
      this.layer.upload();
    }
    this.ctx.comp.draw(r, this.layer.texture, out);
    // (the contact's jolt: the frame, not the card, shakes)
    return { ...impact(f.t, this.land), bloom: 0.1, bloomThreshold: 1.6 };
  }

  override dispose() { this.layer.texture.dispose(); this.ground.dispose(); }
}
