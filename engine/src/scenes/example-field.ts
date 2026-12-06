// EXAMPLE (a starting point, not a look): ANY QUANTITY OVER A REAL LAYOUT (HEAT, LOAD, SIGNAL) AS A CONTOURED FIELD. A chip under load as a thermal survey: the die's
// floorplan drawn as an engineer's figure (seal ring and bond pads, four performance cores with their caches
// and logic rows, a cache slab of SRAM banks, efficiency cores, an NPU's multiply array, a GPU of eight shader
// cores, the memory PHY), and its temperature over it as isotherms every 2 °C, every 10 °C an index line with
// its value set along it, the bands between them a ramp of the ground's tone and the band over 90 °C in the
// accent. At rest the cores idle warm; on its word the load starts and heat spreads out of the busy cores
// (the field contoured again every frame for the 5 s it changes, then once), the hottest core crossing into the
// accent; a probe reads its true temperature, live, and the camera pushes in on it. A key with its unit sits
// over the die. The default chip and load only exercise the API: build the field your story measures.
// also: `densityGrid(points, rect, {cell, bandwidth, per})` (points binned onto a grid over a rect and spread by a
//   gaussian: a density per square, ready as a ContourField's 'grid'); field.isolines(t) (each contour as paths: a word
//   set along one with textAlong, a hot pen run down it with circuitSignal); draw(c, t, {bands: false}) (the lines
//   alone, over a photo or a map)
// params: { title?: string (at most 6 words) + titleWord?: string, emphasis?: string[] (title words in the
//   accent), loadWord?: string (the load starts on it), probeWord?: string (the probe lands and the camera
//   pushes in), labelsWord?: string (the isotherms take their values), hotCore?: number (0-3, the busiest
//   performance core; default 2), probeLabel?: string (what the probe names before its reading: 'core 3'),
//   polarity?: 'bone' (default: the paper page) | 'ink' (a black sheet) }
// The die is the hero: it fills the room under the key down to SAFE.bottom (the safe area's foot, under the captions) (the factory
// captions the narration in y 1366..1496); only the paper runs on under the band, and every word stays above it.
// A cut out of it into another medium reads its shapes on screen at the cut through this camera: the hot core
// `field.anchor(cut, cam)` or the probe's point `field.anchor(cut, cam, { at })` (`at` and `ring` for an iris or a
// match, `box` for a carry's `from` or a push's window).
import type * as THREE from 'three';
import { Scene, type Frame } from '../engine/scene';
import { Layer2D } from '../engine/gl';
import { SAFE, READ_FOOT } from '../engine/spoken';
import { clamp, hash, DUR } from '../engine/util';
import { W, H } from '../format';
import { Cam2D, Ground, rig as R, drawStatement, keyWords, fitKeyWords, statementBox, ContourField, spreadFrom, fieldProbe, swatch, type CamKey, type StatementStyle } from '../engine/graphics';

type Rect = [number, number, number, number];
type Kind = 'pcore' | 'ecore' | 'sram' | 'npu' | 'gpu' | 'phy' | 'logic';

// the die in sheet px (on 9:16 the sheet is the frame at zoom 1): 820 x 1150, its core area 52 px inside its edge
const DIE: Rect = [130, 580, 820, 1150];
/**
 * How the camera holds the die at rest, filling its room down to SAFE.bottom: on a tall frame the room under the
 * key (its foot `top`), the die centred in it; on a wide one from the safe top, on the frame's right, the title and
 * the key in the room left of it.
 */
const WIDE = W > H;
const home = (top: number) => WIDE
  ? (() => { const z = (SAFE.bottom - SAFE.top) / DIE[3], sx = SAFE.right - (DIE[2] * z) / 2 - 20, sy = SAFE.top + (DIE[3] * z) / 2; return { x: DIE[0] + DIE[2] / 2 - (sx - W / 2) / z, y: DIE[1] + DIE[3] / 2 - (sy - H / 2) / z, z }; })()
  : R.frameBox([DIE[0], DIE[1], DIE[0] + DIE[2], DIE[1] + DIE[3]], [SAFE.left, top, SAFE.right - SAFE.left, SAFE.bottom - top]);
/** The key's foot under its top (its box and 18 px of air): the die's room starts there on a tall frame. */
const KEY_FOOT = 70 + 18;
/** The die's left edge on screen at rest (the words on a wide frame stand left of it). */
const DIE_LEFT = WIDE ? (DIE[0] - home(0).x) * home(0).z + W / 2 : 0;

/** Where this kit's hero stands on screen at rest per view, its room's top and the box its ground covers (tests/heroRoom.test.js). */
export function heroRoom(): Record<string, { hero: Rect; top: number; ground: Rect }> {
  // (no title: the key at SAFE.top + 34)
  const top = WIDE ? SAFE.top : SAFE.top + 34 + KEY_FOOT, k = home(top), on = (x: number, y: number) => [(x - k.x) * k.z + W / 2, (y - k.y) * k.z + H / 2];
  return { die: { hero: [...on(DIE[0], DIE[1]), ...on(DIE[0] + DIE[2], DIE[1] + DIE[3])] as Rect, top, ground: [0, 0, W, H] } };
}
const IN = 52, CX = DIE[0] + IN, CY = DIE[1] + IN, CW = DIE[2] - 2 * IN;
/** What the thermal survey covers: the die inside its pad ring. */
const CORE: Rect = [DIE[0] + 42, DIE[1] + 42, DIE[2] - 84, DIE[3] - 84];
/** Where the isotherms' values may sit: sheet rows that stay above the captions before and after the push. */
const LABELS: Rect = [CORE[0], CORE[1], CORE[2], 400];
/** The floorplan: each block's rect and kind; the heat sources are the cores, the NPU and the GPU. */
const BLOCKS: { r: Rect; kind: Kind }[] = [
  ...[0, 1, 2, 3].map((k): { r: Rect; kind: Kind } => ({ r: [CX + k * 181, CY, 170, 236], kind: 'pcore' })),
  { r: [CX, CY + 248, CW, 128], kind: 'sram' },
  ...[0, 1, 2, 3].map((k): { r: Rect; kind: Kind } => ({ r: [CX + (k % 2) * 92, CY + 388 + Math.floor(k / 2) * 104, 84, 96], kind: 'ecore' })),
  { r: [CX + 186, CY + 388, 252, 200], kind: 'logic' },
  { r: [CX + 450, CY + 388, CW - 450, 200], kind: 'npu' },
  ...[0, 1, 2, 3, 4, 5, 6, 7].map((k): { r: Rect; kind: Kind } => ({ r: [CX + (k % 4) * 181, CY + 600 + Math.floor(k / 4) * 186, 170, 176], kind: 'gpu' })),
  { r: [CX, CY + 974, CW, 62], kind: 'phy' },
];

export default class ExampleField extends Scene {
  private on: 'ink' | 'bone' = this.ctx.params.polarity === 'ink' ? 'ink' : 'bone';
  private ground = new Ground(this.on === 'bone' ? {} : { kind: 'black' });
  private layer = new Layer2D();
  private cam!: Cam2D;
  private title: ReturnType<typeof keyWords> | null = null;
  private style: StatementStyle = { size: 100, x: SAFE.left, y: SAFE.top + 6, maxWidth: (WIDE ? DIE_LEFT - 60 : SAFE.right) - SAFE.left, mode: 'wipe', emphasis: this.ctx.params.emphasis, on: this.on, unsaid: 'hidden' };
  private field!: ContourField;
  private plan: { outline: Path2D; fine: Path2D; texture: Path2D; pads: Path2D } | null = null;
  private times = { load: 0, probe: 0, labels: 0 };
  private keyY = 0;
  private hot = 2;

  override init() {
    const p = this.ctx.params, s = this.ctx.start, e = this.ctx.end;
    this.hot = clamp(Math.round(Number(p.hotCore ?? 2)), 0, 3);
    // (a fixed label naming another core than the hot one mislabels the reading)
    if (typeof p.probeLabel === 'string' && p.probeLabel) {
      const named = /core\s*(\d+)/i.exec(p.probeLabel);
      if (named && Number(named[1]) !== this.hot + 1) console.warn(`example-field: probeLabel names core ${named[1]} but hotCore is ${this.hot} (core ${this.hot + 1})`);
    }
    const load = this.said(p.loadWord) ?? s + Math.min(1.2, (e - s) * 0.1);
    const probe = this.said(p.probeWord) ?? load + 2.6;
    this.times = { load, probe, labels: this.said(p.labelsWord) ?? load + 2.2 };
    if (this.times.probe < load) console.warn(`example-field: probeWord is said before loadWord: the probe lands on a die that is not yet loaded`);
    if (this.times.labels < load) console.warn(`example-field: labelsWord is said before loadWord: the labels name a die that is not yet loaded`);
    let top = SAFE.top;
    if (p.title) {
      this.title = keyWords(String(p.title), this.said(p.titleWord) ?? s + 0.2);
      this.style.size = fitKeyWords(this.title, this.style, { lines: 1, min: 72, max: 100 });
      top = statementBox(this.title, this.style)[3] + 6;
    }
    this.keyY = top + 34;
    // the load: every block idles warm; on its word the busy ones draw more, approaching their load with the
    // die's thermal time constant (1.1 s) while their heat spreads (sigma 34 -> 60 px) and the whole die warms
    // under its spreader (a broad rise centred on the CPU cluster)
    const hotCore = this.hot;
    const power = (b: { kind: Kind }, i: number): [number, number] => {
      if (b.kind === 'pcore') return i === hotCore ? [10, 46] : i === (hotCore + 1) % 4 ? [9, 30] : [8, 16];
      if (b.kind === 'ecore') return [5, 12];
      if (b.kind === 'gpu') return [4, 7 + 4 * hash(i, 3)];
      if (b.kind === 'npu') return [3, 16];
      return [1.5, 3];
    };
    const src = BLOCKS.map((b, i) => ({ r: b.r, p: power(b, i) }));
    const u = (t: number) => (t < load ? 0 : 1 - Math.exp(-(t - load) / 1.1));
    this.field = new ContourField({
      rect: CORE, cell: 7, levels: { from: 40, to: 100, step: 2 }, hot: 90, span: [load, load + 4],
      f: (x, y, t) => {
        const k = u(t), sigma = 34 + 26 * k;
        let v = 40 + 3 * k + (6 + 10 * k) * Math.exp(-((x - 540) ** 2 + (y - 760) ** 2) / (2 * 520 ** 2));
        for (const q of src) {
          // (a source too far to reach this point adds nothing: skip it)
          if (x < q.r[0] - 3 * sigma || x > q.r[0] + q.r[2] + 3 * sigma || y < q.r[1] - 3 * sigma || y > q.r[1] + q.r[3] + 3 * sigma) continue;
          v += (q.p[0] + (q.p[1] - q.p[0]) * k) * spreadFrom(q.r, sigma, x, y);
        }
        return v;
      },
    });
    // the camera: the whole die, then a push in on the hottest core half a second after the probe lands,
    // over DUR.dive, its value staying above the captions
    // (the push closes in about the core itself, so it stays where it stood)
    const HOME = home(WIDE ? SAFE.top : this.keyY + KEY_FOOT), core = BLOCKS[this.hot]!.r, keys: CamKey[] = [{ t: s, ...HOME }];
    const tk = probe + 0.5 + DUR.dive, z2 = 1.28 * HOME.z, cc: [number, number] = [core[0] + core[2] / 2, core[1] + core[3] / 2];
    if (tk + DUR.dwell > e) console.warn(`example-field: the probe lands at ${probe.toFixed(1)} s, too late in the ${(e - s).toFixed(1)} s entry for the push in on the hot core: it is skipped`);
    if (tk + DUR.dwell <= e) keys.push({ t: tk, x: cc[0] - ((cc[0] - HOME.x) * HOME.z) / z2, y: cc[1] - ((cc[1] - HOME.y) * HOME.z) / z2, z: z2, move: DUR.dive, ease: 'push' });
    this.cam = new Cam2D(keys, { creep: 0.03 / Math.max(1, e - s) });
  }

  /** The floorplan's line work, built once: block outlines, their parts, their texture (bank grids, cell rows), the pads. */
  private build() {
    const outline = new Path2D(), fine = new Path2D(), texture = new Path2D(), pads = new Path2D();
    const [x, y, w, h] = DIE;
    outline.rect(x, y, w, h);
    fine.rect(x + 10, y + 10, w - 20, h - 20);
    // bond pads along every edge, 24 px apart, and the corner marks of the seal ring
    for (let px = x + 40; px <= x + w - 52; px += 24) { pads.rect(px, y + 22, 12, 14); pads.rect(px, y + h - 36, 12, 14); }
    for (let py = y + 40; py <= y + h - 52; py += 24) { pads.rect(x + 22, py, 14, 12); pads.rect(x + w - 36, py, 14, 12); }
    for (const [cx, cy, sx, sy] of [[x + 10, y + 10, 1, 1], [x + w - 10, y + 10, -1, 1], [x + 10, y + h - 10, 1, -1], [x + w - 10, y + h - 10, -1, -1]] as const) {
      fine.moveTo(cx + sx * 26, cy); fine.lineTo(cx + sx * 26, cy + sy * 26); fine.lineTo(cx, cy + sy * 26);
    }
    const bank = (r: Rect, bw: number, bh: number) => {
      for (let by = r[1] + 4; by + bh <= r[1] + r[3] - 3; by += bh + 3) for (let bx = r[0] + 4; bx + bw <= r[0] + r[2] - 3; bx += bw + 3) {
        texture.rect(bx, by, bw, bh);
        // (each bank's row decoder down its middle)
        texture.moveTo(bx + bw / 2, by); texture.lineTo(bx + bw / 2, by + bh);
      }
    };
    const rows = (r: Rect, step: number) => { for (let ry = r[1] + step; ry < r[1] + r[3] - 2; ry += step) { texture.moveTo(r[0] + 3, ry); texture.lineTo(r[0] + r[2] - 3, ry); } };
    for (const b of BLOCKS) {
      const [bx, by, bw, bh] = b.r;
      outline.rect(bx, by, bw, bh);
      if (b.kind === 'pcore') {
        // L1 instruction and data caches across the top, the register file, two logic regions, the L2 slice
        const l1i: Rect = [bx + 8, by + 8, bw / 2 - 12, 54], l1d: Rect = [bx + bw / 2 + 4, by + 8, bw / 2 - 12, 54];
        const rf: Rect = [bx + 8, by + 72, 46, 82], alu: Rect = [bx + 62, by + 72, bw - 70, 82], l2: Rect = [bx + 8, by + 164, bw - 16, bh - 172];
        for (const r of [l1i, l1d, rf, alu, l2]) fine.rect(...r);
        bank(l1i, 16, 10); bank(l1d, 16, 10); bank(l2, 22, 14); rows(alu, 5);
        for (let k = 1; k < 6; k++) { texture.moveTo(rf[0] + (k * rf[2]) / 6, rf[1] + 2); texture.lineTo(rf[0] + (k * rf[2]) / 6, rf[1] + rf[3] - 2); }
      } else if (b.kind === 'ecore') {
        const l1: Rect = [bx + 6, by + 6, bw - 12, 26], lg: Rect = [bx + 6, by + 38, bw - 12, bh - 44];
        fine.rect(...l1); fine.rect(...lg); bank(l1, 10, 8); rows(lg, 5);
      } else if (b.kind === 'sram') {
        // the shared cache: eight slices with their tag arrays, banks inside
        for (let k = 0; k < 8; k++) { const r: Rect = [bx + 6 + (k * (bw - 12)) / 8, by + 6, (bw - 12) / 8 - 6, bh - 12]; fine.rect(...r); bank([r[0], r[1] + 14, r[2], r[3] - 14], 16, 12); }
      } else if (b.kind === 'npu') {
        // a 16 x 10 multiply-accumulate array beside its weight buffer
        const buf: Rect = [bx + 8, by + 8, 52, bh - 16], arr: Rect = [bx + 70, by + 10, bw - 80, bh - 20];
        fine.rect(...buf); fine.rect(...arr); bank(buf, 18, 12);
        for (let i = 0; i < 16; i++) for (let j = 0; j < 10; j++) texture.rect(arr[0] + 3 + (i * (arr[2] - 6)) / 16, arr[1] + 3 + (j * (arr[3] - 6)) / 10, (arr[2] - 6) / 16 - 3, (arr[3] - 6) / 10 - 3);
      } else if (b.kind === 'gpu') {
        // a shader core: its four ALU lanes, a register file and a texture cache
        const tc: Rect = [bx + 8, by + bh - 46, bw - 16, 38];
        fine.rect(...tc); bank(tc, 14, 10);
        for (let k = 0; k < 4; k++) { const r: Rect = [bx + 8 + (k * (bw - 16)) / 4, by + 8, (bw - 16) / 4 - 5, bh - 64]; fine.rect(...r); rows(r, 6); }
      } else if (b.kind === 'phy') {
        for (let fx = bx + 8; fx < bx + bw - 8; fx += 9) { texture.moveTo(fx, by + 10); texture.lineTo(fx, by + bh - 10); }
        fine.rect(bx + 4, by + 4, bw - 8, bh - 8);
      } else rows(b.r, 5);
    }
    return { outline, fine, texture, pads };
  }

  override dispose() { this.ground.dispose(); this.layer.texture.dispose(); }

  override render(f: Frame, out: THREE.WebGLRenderTarget) {
    const r = this.ctx.renderer, bone = this.on === 'bone', s = this.ctx.start;
    this.ground.render(r, out, { t: f.t, cam: this.cam, light: [W / 2, (H * 900) / 1920, 1150] });
    if (this.layer.stale(this.layer.at(f))) {
      const tf = this.layer.at(f), c = this.layer.ctx, sw = swatch(this.on), P = this.ctx.params;
      this.plan ??= this.build();
      this.layer.clear();
      if (this.title) drawStatement(c, this.title, tf, this.style);
      const keyBox = this.field.drawKey(c, tf, WIDE ? { x: SAFE.left + 20, y: this.keyY, w: DIE_LEFT - 80 - SAFE.left, unit: '°C', on: this.on, t0: s + 0.15 } : { x: W / 2 - 430, y: this.keyY, w: 800, unit: '°C', on: this.on, t0: s + 0.15 });
      c.save();
      // (the die stays under the key, or right of it on a wide frame, and over the caption band, whatever the camera does)
      const y0 = WIDE ? 0 : (keyBox?.[3] ?? this.keyY + 70) + 18;
      c.beginPath(); c.rect(WIDE ? DIE_LEFT - 20 : 0, y0, W, SAFE.bottom - y0); c.clip();
      this.cam.apply(c, tf);
      // the floorplan under the heat: texture, parts, blocks, the seal ring and pads
      c.lineJoin = 'miter';
      c.lineWidth = 1.2; c.strokeStyle = sw.type(0.2); c.stroke(this.plan.texture);
      c.lineWidth = 1.6; c.strokeStyle = sw.type(0.38); c.stroke(this.plan.fine);
      c.fillStyle = sw.type(0.3); c.fill(this.plan.pads);
      c.lineWidth = 2.5; c.strokeStyle = sw.type(0.62); c.stroke(this.plan.outline);
      // the isotherms' values laddered straight down from the hottest point, where the lines run level
      const pk = this.field.peak(tf), core = BLOCKS[this.hot]!.r;
      this.field.draw(c, tf, { on: this.on, enter: s, labels: { at: this.times.labels, format: (v) => `${v}°`, ladder: [pk.x, pk.y, 90], within: LABELS, wordsAbove: READ_FOOT - 12 } });
      // the probe on the hottest point, read each frame
      const at: [number, number] = Number.isFinite(pk.x) ? [pk.x, pk.y] : [core[0] + core[2] / 2, core[1] + core[3] / 2];
      const v = this.field.probe(at[0], at[1], tf);
      fieldProbe(c, at, [at[0] - 120, at[1] - 70], `${P.probeLabel ? `${P.probeLabel} ` : `core ${this.hot + 1} `}${Math.round(v)} °C`, tf, this.times.probe, { on: this.on, size: 40 });
      c.restore();
      this.layer.upload();
    }
    this.ctx.comp.draw(r, this.layer.texture, out);
    return { bloom: 0 };
  }
}
