// EXAMPLE (a starting point, not a look): LABELS IN 3D ROUND A HUB (src/engine/mograph.ts Constellation). The story's own
// words as boxed labels in depth, each a card filled with the accent's gradient and named in the label face, tied to a lit
// hub square by hairline edges, white handles on each card's corners. On its word they burst out of the hub, the near
// ring first and its children after them, each on a spring a little past its place and back (a d3-force bake with z: no
// two overlap, the graph keeps its depth); the camera turns round the hub the whole time, so the near labels sweep past
// the far ones and the depth reads. Where the words are what a product joins up (its inputs, its signals, its users).
// params: { labels?: string[] (6-24 words, the first ones the hub's own ring; default the gold's market words), word?:
//   string (the burst; default 0.4 s in), title?: string (one line over it, in the claim face), seed?: number }
// Every word stays above y 1340: the factory captions the narration in y 1366..1496.
import type * as THREE from 'three';
import { Scene, type Frame } from '../engine/scene';
import { Stage } from '../engine/stage';
import { Shots } from '../engine/shots';
import { Layer2D } from '../engine/gl';
import { Ground } from '../engine/graphics';
import { LIN, HEX } from '../engine/palette';
import { TYPE, font } from '../engine/type';
import { SAFE } from '../engine/spoken';
import { clamp, EASE } from '../engine/util';
import { Constellation, orbitShots } from '../engine/mograph';
import { logEnter } from '../engine/motionlog';
import { W } from '../format';

const LABELS = ['Attention', 'Demand', 'Fees', 'Activity', 'Buybacks', 'Volume', 'Holders', 'Creators', 'Signals', 'Reach', 'Demand', 'Fees', 'Activity', 'Attention'];

export default class ExampleCapabilityConstellation extends Scene {
  private P = this.ctx.params;
  private st = new Stage({ fov: 32, lines: 4000 });
  private ground = new Ground({ kind: 'mesh', colours: [HEX.ink, HEX.ink, HEX.ink2, HEX.blood], speed: 0.15 });
  private layer = new Layer2D();
  private at = this.said(this.P.word) ?? this.ctx.start + 0.4;
  private web!: Constellation;
  private cam!: Shots;

  override init() {
    const labels: string[] = Array.isArray(this.P.labels) && this.P.labels.length ? this.P.labels.map(String) : LABELS;
    // (a supplied list is the film's concepts: too few understate them, too many lose their tail, a repeat is a second node for one concept)
    if (this.P.labels?.length) {
      if (labels.length < 6 || labels.length > 24) throw new Error(`example-capability-constellation: labels has ${labels.length}; it takes 6-24`);
      const seen = new Set<string>();
      labels.forEach((l, i) => { const k = l.trim().replace(/\s+/g, ' ').toLowerCase(); if (seen.has(k)) console.warn(`example-capability-constellation: labels[${i}] '${l.slice(0, 30)}' repeats an earlier label: it becomes a second node`); seen.add(k); });
    }
    this.web = new Constellation(labels, { at: this.at, family: TYPE.label, fill: LIN.signal, edge: LIN.bone, spread: 2.2, box: [0.42, 1.3, 0.9], cap: 0.06, seed: Number(this.P.seed ?? 5) });
    this.st.scene.add(this.web.group);
    this.cam = new Shots(orbitShots([0, 0, 0], { t0: this.ctx.start, t1: this.ctx.end, radius: [4.6, 5.4], height: [0.6, 1.2], from: -0.7, to: 0.9, fov: 32 }));
    logEnter('labels', 'build', this.at, this.at + 1.6);
  }

  override render(f: Frame, out: THREE.WebGLRenderTarget) {
    const r = this.ctx.renderer;
    this.ground.render(r, out, { t: f.t });
    this.cam.apply(this.st, f);
    this.web.update(f.t, this.st.cam);
    this.st.lines.clear();
    this.web.lines(this.st.lines, f.t, { line: LIN.bone.map((v) => v * 0.8) as [number, number, number], node: LIN.bone, hub: LIN.signal.map((v) => v * 2.2) as [number, number, number] });
    this.st.render(r, out);
    if (this.P.title) this.title(f, out, String(this.P.title));
    return { bloom: 0.3, bloomThreshold: 1.2 };
  }

  private title(f: Frame, out: THREE.WebGLRenderTarget, text: string) {
    const L = this.layer, tl = L.at(f);
    if (L.stale(tl)) {
      L.clear();
      const c = L.ctx, k = EASE.enter(clamp((tl - this.ctx.start - 0.1) / 0.45));
      // (the title fits the safe width: shrink toward a readable minimum, refuse past it)
      let size = 76;
      c.font = font(TYPE.claim, size);
      const wide = SAFE.right - SAFE.left, want = c.measureText(text).width;
      if (want > wide) {
        size = Math.floor((76 * wide) / want);
        if (size < 40) throw new Error(`example-capability-constellation: the title is ${Math.round(want)} px at 76 px, wider than the ${Math.round(wide)} px safe width even at 40 px: shorten it`);
        c.font = font(TYPE.claim, size);
      }
      c.textAlign = 'center'; c.fillStyle = HEX.bone; c.globalAlpha = k;
      c.fillText(text, W / 2, SAFE.top + 70 + 24 * (1 - k));
      L.upload();
    }
    this.ctx.comp.draw(this.ctx.renderer, L.texture, out);
  }

  override dispose() { this.web.dispose(); this.layer.release(); this.ground.dispose(); this.st.dispose(); }
}
