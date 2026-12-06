// EXAMPLE (a starting point, not a look): WHAT THE AGENT WAS ASKED AND DID, REPLAYED ON ITS TRUE CLOCK. The run as a
// glass window (graphics/agent.ts agentRun) over the agent's own app capture, blurred and graded dark (`capture`), or
// the glass ground's glow, inside the grid's frame guide: the prompt arriving on its word, 'Thinking' while its plan
// streams, each tool call a row whose timer counts its real seconds while the film runs three times faster, the
// answer streaming in a model's bursts, the window scrolling as it grows, and under the captions the run's trace
// (each call a bar as long as its real seconds); with `freeze`, the run stops dead on the word that names a step,
// the step drained round and bracketed, an arrow to it, the clock PAUSED, then it catches up.
// also: `agentRun(c, rect, t, t0, run, {compression, theme, size, wordsAbove, paused})` fills any rect: a laptop's
//   content, an appScreen's body, a Board station, a real monitor in footage (its Layer2D into drawOnPlane on
//   trackAt's quad); theme takes the app's own UiTokens; `agentRunTimes`/`agentClock` time a cut, a sound or another
//   kit to a tool call; `rampTime` slows a step instead of freezing it; `agentProof` alone is any log as evidence.
// params: { title?: string (at most 6 words), titleWord?: string, emphasis?: string[], theme?: 'dark' | 'light',
//   capture?: 'media/<the agent's app or terminal, captured>' (behind the window), compression?: number (default 3),
//   run: { title?, prompt, promptWord?, plan?: string[], think?: number, steps: { name, detail?, secs, word?,
//     log?: string[], sources?: string[], fail?: boolean }[], answer, answerWord? },
//   freeze?: { word: string, step?: number (zero-based; the row it marks; default the one running on the word, none when the word is in no call), hold?: number
//     (s, default 1.5: 0.6-1.5), label?: string (typed by the arrow's tail) },
//   proof?: { word: string, step?: number (zero-based, a call with a log that did not fail; default the last such call), line?: number (the log line that proves
//     the claim; default its last), cite?: string ('[1]', the answer's citation) } }
// With `proof`, on its word the run drains and the call's own output lands over it on a bone page at full contrast
// (agentProof): its lines at 60 px and up, the proving one highlighted, held to the end.
// Every word stays above y 1340: the factory captions the narration in y 1366..1496; under it only the trace.
import type * as THREE from 'three';
import { Scene, type Frame } from '../engine/scene';
import { Layer2D } from '../engine/gl';
import { SAFE, READ_FOOT } from '../engine/spoken';
import { setMarking } from '../engine/legible';
import { clamp, cadence, freezeTime } from '../engine/util';
import { loadImage, mediaCanvas } from '../engine/media';
import { FPS, W, H } from '../format';
import { Cam2D, backdrop, drawStatement, statementBox, keyWords, fitKeyWords, agentRun, agentRunTimes, agentProof, scrim, arrow, label, boolParam, type AgentRun, type StatementStyle, type UiTheme } from '../engine/graphics';
/** This scene's own floor: its words end 24 px over READ_FOOT (the safe area's foot on 9:16, over the caption band). */
const FLOOR = READ_FOOT - 24;

/** The window's foot: the hero's, over the caption band, on every frame. */
const FOOT = FLOOR;

/** The proof page's top: its lines centred in the picture above the captions. */
const PROOF_Y = 560;

/** A step index as the kit documents it: zero-based, one of the run's calls. */
function stepOf(path: string, v: unknown, n: number): number {
  if (!Number.isInteger(v) || (v as number) < 0 || (v as number) >= n) throw new Error(`example-agent: ${path} must be a zero-based step index 0..${n - 1}, got ${JSON.stringify(v)}`);
  return v as number;
}

export default class ExampleAgent extends Scene {
  private P = this.ctx.params;
  private theme: UiTheme = this.P.theme === 'light' ? 'light' : 'dark';
  private on: 'ink' | 'bone' = this.theme === 'light' ? 'bone' : 'ink';
  private capture: HTMLCanvasElement | undefined;
  private layer = new Layer2D();
  private cam!: Cam2D;
  private title: ReturnType<typeof keyWords> | null = null;
  private style: StatementStyle = { size: 104, x: SAFE.left, y: SAFE.top + 6, maxWidth: SAFE.right - SAFE.left, mode: 'wipe', emphasis: this.P.emphasis, on: this.on, unsaid: 'hidden' };
  /** The window: across the safe width, from under the title down to the picture's foot. */
  private rect: [number, number, number, number] = [SAFE.left, SAFE.top, SAFE.right - SAFE.left, FOOT - SAFE.top];
  private run!: AgentRun;
  private t0: number | undefined;
  private freeze: { at: number | undefined; hold: number; step?: number; label?: string } | null = null;
  private proof: { at: number; step: number; line?: number; cite?: string } | null = null;

  override async init() {
    const P = this.P, s = this.ctx.start, e = this.ctx.end;
    if (P.title) {
      this.title = keyWords(String(P.title), this.said(P.titleWord) ?? s + 0.3);
      this.style.size = fitKeyWords(this.title, this.style, { lines: 2, min: 72, max: 104 });
      this.rect = [SAFE.left, statementBox(this.title, this.style)[3] + 36, SAFE.right - SAFE.left, FOOT - statementBox(this.title, this.style)[3] - 36];
    }
    if (P.capture) this.capture = mediaCanvas(await loadImage(String(P.capture), { canvas: true }));
    {
      // (a film's every step and second come from its source: no sample run stands in for an omitted one)
      const R = P.run;
      if (!R || !Array.isArray(R.steps) || !R.steps.length) throw new Error('example-agent: run is required, with its steps: the scene draws only the run it is given');
      // (each step's word pins its start; the run's clocks still read the source's seconds)
      this.run = { ...R, steps: R.steps.map((st: any, i: number) => ({ ...st, fail: boolParam('example-agent', `run.steps[${i}].fail`, st.fail) ?? false, at: this.said(st.word) })), answerAt: this.said(R.answerWord) };
      this.t0 = this.said(R.promptWord) ?? s + 0.35;
      if (P.freeze) {
        const at = this.said(P.freeze.word);
        // (the row it marks: the one the voice names, else the one running on the word)
        const times = agentRunTimes(this.run, this.t0, { compression: P.compression });
        const running = times.tools.findIndex(([a, b]) => at !== undefined && at >= a && at < b + 0.4);
        if (P.freeze.step === undefined && running < 0) console.warn(`example-agent: freeze.word ${JSON.stringify(P.freeze.word)} is not said while a tool call runs: freezing with no row marked (set freeze.step)`);
        const step = P.freeze.step === undefined ? (running < 0 ? undefined : running) : stepOf('freeze.step', P.freeze.step, this.run.steps.length);
        this.freeze = { at, hold: Math.min(1.5, Math.max(0.6, P.freeze.hold ?? 1.5)), step, label: P.freeze.label };
      }
    }
    if (P.proof) {
      const at = this.said(P.proof.word), withLog = this.run.steps.map((st, i) => (st.log?.length ? i : -1)).filter((i) => i >= 0);
      const step = P.proof.step === undefined ? withLog[withLog.length - 1] : stepOf('proof.step', P.proof.step, this.run.steps.length);
      if (step !== undefined) {
        const st = this.run.steps[step]!;
        // (a step with no output would put its command on the evidence page; a failed call is no support for the claim)
        if (!st.log?.length) throw new Error(`example-agent: proof.step ${step} (${st.name}) has no log: the proof page shows a call's own output`);
        if (st.fail) throw new Error(`example-agent: proof.step ${step} (${st.name}) is a failed call: it cannot prove the claim`);
        if (P.proof.cite !== undefined && !String(this.run.answer).includes(String(P.proof.cite))) console.warn(`example-agent: proof.cite ${JSON.stringify(P.proof.cite)} is not in run.answer`);
      } else console.warn('example-agent: proof has no step with a log: drawing no proof page');
      if (at === undefined) console.warn(`example-agent: proof.word ${JSON.stringify(P.proof.word)} is not said in this scene: drawing no proof page`);
      if (at !== undefined && step !== undefined) this.proof = { at, step, line: P.proof.line, cite: P.proof.cite };
    }
    // the camera: the window framed whole, creeping 2% over the entry (the stream and the scroll carry the motion)
    this.cam = new Cam2D([{ t: s, x: W / 2, y: H / 2, z: 1 }], { creep: 0.02 / Math.max(1, e - s) });
  }

  override dispose() { this.layer.texture.dispose(); }

  /** A run frozen on its step: the run read at the frozen time, the step drained round, ringed and pointed at, its label typed. */
  private drawRun(c: CanvasRenderingContext2D, t: number) {
    const F0 = this.freeze, at = F0?.at;
    const tm = F0 ? freezeTime(t, at, F0.hold) : t, frozen = !!F0 && at !== undefined && t >= at && t < at + F0.hold;
    // (under the drained scrim the run's words are not meant to be read: they are left out of the legibility check)
    const drained = frozen || (!!F0 && at !== undefined && F0.step !== undefined && t >= at && t < at + F0.hold + 0.3);
    // (and never back on inside the engine's replay of the past, which marks nothing)
    const was = setMarking(false);
    setMarking(was && !drained);
    let r: ReturnType<typeof agentRun>;
    try { r = agentRun(c, this.rect, tm, this.t0, this.run, { compression: this.P.compression, theme: this.theme, wordsAbove: READ_FOOT - 24, paused: frozen }); } finally { setMarking(was); }
    if (!F0 || at === undefined || F0.step === undefined) return;
    const row = r.rows[F0.step];
    if (!row) return;
    const end = at + F0.hold, gone = clamp((t - end) / 0.3);
    if (t < at || gone >= 1) return;
    // the shutter: three frames of light over the step alone (a small area, never the whole frame)
    const flash = 1 - clamp((t - at) / (3 / FPS));
    if (flash > 0) { c.fillStyle = `rgba(255,255,255,${0.35 * flash})`; c.beginPath(); c.roundRect(row[0], row[1], row[2], row[3], 18); c.fill(); }
    // the rest drains, the bracket lands on the step (a ring round a row this wide would cut its words); then the
    // arrow on twos (shaft 0.2 s, head 0.1) and what it says typed at its tail: under the row when there is room
    // above the captions, otherwise over it
    scrim(c, row, t, at, { on: this.on, dim: 0.62 * (1 - gone), dur: 0.25, bracket: gone > 0 ? false : 0.12, radius: 18 });
    const below = READ_FOOT - 24 - (row[1] + row[3]) >= 220, dir = below ? 1 : -1, edge = below ? row[1] + row[3] : row[1];
    const tip: [number, number] = [row[0] + row[2] * 0.62, edge + dir * 12], tail: [number, number] = [row[0] + row[2] * 0.84, edge + dir * 140];
    if (gone <= 0) arrow(c, tail, tip, cadence(t, 2), at + 0.2, { on: this.on, dur: 0.3, curve: 0.18 });
    if (F0.label && gone <= 0) label(c, F0.label, tail[0] + 40, tail[1] + dir * 44, t, at + 0.5, { on: this.on, size: 44, align: 'right', accent: true });
  }

  override render(f: Frame, out: THREE.WebGLRenderTarget) {
    const r = this.ctx.renderer;
    // the app's screen steps a frame at a time, as a capture of it does, and the camera over it is drawn at the sub-frames
    // only while it moves (Cam2D.layerTime): the layer is drawn once a frame unless the camera travels
    const tf = this.cam.layerTime(this.layer, f);
    if (this.layer.stale(tf)) {
      const c = this.layer.ctx;
      this.layer.clear();
      // the agent's own app behind the window, blurred and graded down
      backdrop(c, { theme: this.theme, photo: this.capture, blur: this.capture ? 2 : undefined, dim: 0.58 });
      if (this.title) drawStatement(c, this.title, tf, this.style);
      const pr = this.proof, was = setMarking(false);
      // (under the proof the run's words are not meant to be read: left out of the legibility check)
      setMarking(was && !(pr && tf >= pr.at));
      c.save();
      this.cam.apply(c, tf);
      try { this.drawRun(c, tf); } finally { setMarking(was); }
      c.restore();
      if (pr && tf >= pr.at) {
        // the run drains, the call's own output lands over it
        c.fillStyle = this.on === 'bone' ? `rgba(242,239,232,${0.7 * clamp((tf - pr.at) / 0.25)})` : `rgba(8,8,10,${0.84 * clamp((tf - pr.at) / 0.25)})`; c.fillRect(0, 0, W, H);
        agentProof(c, [(W - 1000) / 2, PROOF_Y, 1000], tf, pr.at, this.run.steps[pr.step]!, { line: pr.line, cite: pr.cite });
      }
      this.layer.upload();
    }
    this.ctx.comp.draw(r, this.layer.texture, out);
    return this.on === 'bone' ? { bloom: 0.1, bloomThreshold: 1.6 } : { bloom: 0.14, bloomThreshold: 1.4 };
  }
}
