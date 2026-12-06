// EXAMPLE (a starting point, not a look): A HEATMAP A CURSOR SWEEPS (Heatmap). The matrix of the source's values,
// each cell's colour its value, standing from the cut as empty tiles under its narrative title and its key; a
// cursor sweeps the rows on the words that name them, filling what it passes and typing the row's values in its
// cells; the cell the voice names is ringed with its value while the rest dims; then the frontier is drawn on along
// the cell edges where the values cross the line that matters, ticked on the key in the accent. Under the matrix the
// cursor's row is drawn out as bars on the key's scale (no words on them), under the caption band where the frame
// runs on below it (9:16), never in the band.
// mode 'attention' (the default): a model's attention over nine tokens, "The cat ate the fish because it was
// hungry": the causal mask's future cells hatched, the column labels set in that masked triangle over their own
// diagonal cells; the cursor stops on The, fish and it; "it" -> "cat" ringed; then every weight past 0.4 boxed (a
// closed frontier: the strong links are scattered cells). Its weights only exercise the API (the key says
// ILLUSTRATIVE: a heatmap is the source's numbers or nothing).
// mode 'password': the time to try every password of each length and character set at a stated guessing rate, on a
// log scale (the rate is the key's note; the times are that arithmetic, no measured data), the cursor on eight,
// twelve and sixteen, eight characters with symbols ringed (17 h, under the 14k yrs of sixteen lowercase), the
// frontier where cracking takes a year.
// options: Heatmap's `rect`, `rows` and `cols` (the labels), `rowTitle`, `colTitle`, `colLabels` ('top' or 'diagonal' for a
//   causal matrix), `domain` (the ramp's span), `mid` (diverging about a value: losses below in the accent's ramp),
//   `hot` (a value class filled in the accent), `steps` (a stepped key), `gap` (px; 0 a dense field), `mask` (cells
//   that hold no value, hatched), `format` and `unit` (how a value prints), `sweep` (the cursor's plan on the spoken
//   words).
// params: { ground?: GroundKind (the sheet: default 'paper'), mode?: 'attention' | 'password', title?: string (at most 6 words), titleWord?: string, emphasis?:
//   string[], sweepWords?: string[] (the cursor's stops, a word each), litWord?: string (the named cell is ringed),
//   frontierWord?: string (the frontier is drawn on), keyNote?: string (the key's note: its source, or ILLUSTRATIVE) }
// Every word (the title, the key, the labels, the values, the frontier's label) stays above y 1340: the factory
// captions the narration in y 1366..1496; only the bars run on under it.
import type * as THREE from 'three';
import { Scene, type Frame } from '../engine/scene';
import { Layer2D } from '../engine/gl';
import { SAFE, CAPTIONS, READ_FOOT } from '../engine/spoken';
import { W, H, REEL } from '../format';
import { Cam2D, Ground, type GroundKind, Heatmap, drawStatement, statementBox, keyWords, fitKeyWords, labelWidth, type CamKey, type HeatmapTick, type StatementStyle } from '../engine/graphics';

const TOKENS = ['The', 'cat', 'ate', 'the', 'fish', 'because', 'it', 'was', 'hungry'];
// each row a query's softmax over the tokens up to it (the rest is the causal mask): illustrative
const WEIGHTS = [
  [1.0],
  [0.38, 0.62],
  [0.1, 0.55, 0.35],
  [0.12, 0.18, 0.3, 0.4],
  [0.05, 0.12, 0.36, 0.17, 0.3],
  [0.06, 0.14, 0.22, 0.05, 0.25, 0.28],
  [0.04, 0.48, 0.07, 0.03, 0.13, 0.1, 0.15],
  [0.03, 0.18, 0.05, 0.02, 0.06, 0.08, 0.44, 0.14],
  [0.02, 0.41, 0.08, 0.02, 0.05, 0.06, 0.22, 0.1, 0.04],
].map((row) => TOKENS.map((_, c) => row[c] ?? NaN));

// the password table: lengths down, character sets across (their sizes), at a stated rate of guesses a second
const LENGTHS = [6, 8, 10, 12, 14, 16, 18];
const SETS: [string, number][] = [['123', 10], ['abc', 26], ['aBc', 52], ['aB1', 62], ['aB1!', 94]];
const RATE = 1e11;
/** A wide frame sets the title and the key in a column on the left (COL px wide), the matrix beside it its whole height. */
const WIDE = W > H;
const COL = WIDE ? Math.round((SAFE.right - SAFE.left) * 0.4) : SAFE.right - SAFE.left;
const YEAR = 3.156e7;
const crack = LENGTHS.map((L) => SETS.map(([, n]) => n ** L / RATE));

/** A crack time as a person says it ("2 s", "17 h", "151k yrs"), short enough for its cell. */
function span(s: number) {
  const y = s / YEAR, big = (v: number, u: string) => `${parseFloat(v.toPrecision(2))}${u}`;
  if (s < 1) return 'instant';
  if (s < 60) return `${Math.round(s)} s`;
  if (s < 3600) return `${Math.round(s / 60)} min`;
  if (s < 86400 * 2) return `${Math.round(s / 3600)} h`;
  if (y < 1) return `${Math.round(s / 86400)} days`;
  if (y < 1e3) return `${Math.round(y)} yrs`;
  if (y < 1e6) return `${big(y / 1e3, 'k')} yrs`;
  if (y < 1e9) return `${big(y / 1e6, 'M')} yrs`;
  return y < 1e12 ? `${big(y / 1e9, 'bn')} yrs` : `${big(y / 1e12, 'tn')} yrs`;
}

export default class ExampleHeatmap extends Scene {
  private ground = new Ground({ kind: (this.ctx.params.ground as GroundKind) ?? 'paper' });
  private on = this.ground.on === 'ink' ? 'ink' as const : 'bone' as const;
  private layer = new Layer2D();
  private cam!: Cam2D;
  private hm!: Heatmap;
  private title: ReturnType<typeof keyWords> | null = null;
  private style: StatementStyle = { size: 110, x: SAFE.left, y: SAFE.top + 6, maxWidth: SAFE.right - SAFE.left, mode: 'wipe', emphasis: this.ctx.params.emphasis, on: this.on, unsaid: 'hidden' };
  // (off 9:16, in by what the camera's 3% creep carries the safe area's left edge out)
  private keyAt = { x: SAFE.left + (REEL ? 0 : (W / 2 - SAFE.left) * 0.03), y: 0, w: COL };
  private ticks: HeatmapTick[] = [];
  private bars: [number, number, number, number] = [0, 0, 0, 0];
  private lit: [number, number] = [0, 0];
  private over = 0;
  private overLabel = '';
  private closed = false;

  override init() {
    const P = this.ctx.params, s = this.ctx.start, pw = P.mode === 'password';
    // the title: hidden until its word, landing on it (the matrix stands from the cut: the frame opens composed)
    const text = String(P.title ?? (pw ? 'Length beats symbols' : 'Where “it” looks'));
    let top = SAFE.top;
    if (text) {
      this.title = keyWords(text, this.said(P.titleWord) ?? s + 0.3);
      this.style.maxWidth = COL;
      this.style.size = fitKeyWords(this.title, this.style, { lines: WIDE ? 2 : 1, min: 72, max: 112 });
      top = statementBox(this.title, this.style)[3];
    }
    // the key under the title (its title and note over the bar, its ticks under it), then the column labels and
    // the matrix down to just over the caption band; the stops on the voice's words
    this.keyAt.y = top + 90;
    const said = (q: string | undefined) => this.said(q);
    const words: string[] = P.sweepWords ?? (pw ? ['eight', 'twelve', 'sixteen'] : ['The', 'fish', 'it']);
    // (the matrix's block, its labels over it: under the key, or beside the column from the top on a wide frame)
    // (and its right edge: the cursor's mark rides past it, so it keeps 110 px to the frame's)
    const bottom = READ_FOOT - 14, left = WIDE ? SAFE.left + COL + 80 : SAFE.left, right = Math.min(SAFE.right, W - 110), above = WIDE ? SAFE.top : this.keyAt.y + 24 + 18 + 40;
    if (pw) {
      // row labels "18" wide; the column labels over the columns, the axis titles over them
      const x0 = left + labelWidth('18') + 22, colTop = above + 140, rowH = (bottom - colTop) / LENGTHS.length;
      this.hm = new Heatmap(this.opts('Heatmap', {
        rect: [x0, colTop, right - x0, rowH * LENGTHS.length], values: crack, log: true, domain: [1, 1e20],
        rows: LENGTHS.map(String), cols: SETS.map(([l]) => l), rowTitle: 'length ↓', colTitle: 'characters used →', format: span,
        sweep: { along: 'rows', at: words.map(said), stops: [1, 3, 5] }, on: this.on,
      }));
      // (eight characters with symbols, ringed while the cursor is on sixteen lowercase: 17 h against 14k yrs)
      this.lit = [1, 4];
      this.over = YEAR;
      this.overLabel = 'a year +';
      this.ticks = [{ v: 1, label: '1 s' }, { v: 3600, label: '1 h' }, { v: YEAR, label: '1 yr', hot: true }, { v: YEAR * 1e6, label: '1M yrs' }, { v: 1e20, label: '3tn yrs' }];
    } else {
      // a square matrix: the row labels' column as wide as "because", the cells square to the caption band, and
      // room on the right for the last column's label, which runs on past its diagonal cell
      const x0 = left + labelWidth('because') + 22, n = TOKENS.length, last = labelWidth(TOKENS[n - 1]!);
      const side = Math.min(bottom - (above + 70), ((right - x0 - last) * n) / (n - 1)), over = Math.max(0, last + 16 - side / n);
      this.hm = new Heatmap(this.opts('Heatmap', {
        rect: [right - over - side, bottom - side, side, side], values: WEIGHTS, domain: [0, 1], mask: (r, c) => c > r,
        rows: TOKENS, cols: TOKENS, colLabels: 'diagonal', format: (v) => v.toFixed(2).replace(/^0/, ''),
        sweep: { along: 'rows', at: words.map(said), stops: [0, 4, 6] }, on: this.on,
      }));
      this.lit = [6, 1];
      this.over = 0.4;
      // (the strong links are scattered cells: each boxed, no label; the key's tick says the line)
      this.overLabel = '';
      this.closed = true;
      this.ticks = [{ v: 0, label: '0' }, { v: 0.4, label: '0.4', hot: true }, { v: 1, label: '1' }];
    }
    const [mx, my, mw, mh] = this.hm.o.rect;
    // the cursor's row drawn out under the matrix, below the caption band where the frame runs on under it (9:16):
    // the band itself stays the captions'
    const barsTop = Math.max(my + mh + 26, CAPTIONS.bottom + 20);
    this.bars = [mx, barsTop, mw, Math.max(0, H - 60 - barsTop)];
    // the camera holds, creeping 3% about the matrix's centre (its bottom row stays over the caption band)
    const keys: CamKey[] = [{ t: s, x: W / 2, y: H / 2, z: 1 }];
    this.cam = new Cam2D(keys, { creep: 0.03 / Math.max(1, this.ctx.end - s) });
  }

  override dispose() { this.ground.dispose(); this.layer.texture.dispose(); }

  override render(f: Frame, out: THREE.WebGLRenderTarget) {
    const r = this.ctx.renderer, P = this.ctx.params, s = this.ctx.start;
    this.ground.render(r, out, { t: f.t, cam: this.cam, light: [W / 2, (H * 860) / 1920, 1100] });
    if (this.layer.stale(this.layer.at(f))) {
      const tf = this.layer.at(f), c = this.layer.ctx, pw = P.mode === 'password';
      this.layer.clear();
      if (this.title) drawStatement(c, this.title, tf, this.style);
      c.save();
      this.cam.apply(c, tf);
      // the key and the empty matrix stand from the cut; the values arrive behind the cursor; the named cell is
      // ringed on its word (the rest dims while it is up); the frontier is drawn on, its line ticked on the key
      const litAt = this.said(P.litWord ?? (pw ? 'symbols' : 'cat')), frontierAt = this.said(P.frontierWord ?? (pw ? 'year' : 'strongest'));
      this.hm.key(c, tf, s - 1, { ...this.keyAt, ticks: this.ticks, title: pw ? 'illustrative crack time' : 'attention', note: P.keyNote ?? (pw ? 'assumes 100bn guesses/s exhaustive search: illustrative' : 'ILLUSTRATIVE') });
      this.hm.draw(c, tf, { t0: s, lit: [{ cells: [this.lit], at: litAt, until: frontierAt }], frontier: { over: this.over, at: frontierAt, label: this.overLabel, closed: this.closed }, values: 'cursor', dim: 0.4 });
      this.hm.readout(c, tf, this.bars, { over: this.over });
      c.restore();
      this.layer.upload();
    }
    this.ctx.comp.draw(r, this.layer.texture, out);
    // (no glow: a page is lit, it does not shine)
    if (this.on === 'bone') return { ca: 0 };
  }
}
