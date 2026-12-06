// Music analysis (data/audio.json, built per reel by factory/lib/engineData.js) sampled at any film time.
// Sections s1..sN are the script's lines, every one (a silent line starts where the speech before it
// ends); `drop` is where the music drops; vocal = the narration; `edit` is out/edit.json in seconds (au.edit).

/** The edit plan as the engine reads it (lib/edit.js apply): shots and joins in film seconds. */
export interface EditPlan {
  shots: { id: string; start: number; end: number; layer?: number }[];
  joins: { t: number; to: string; card: string; sound?: { lead?: number; trail?: number } }[];
}

export interface AudioJSON {
  duration: number;
  bpm: number;
  fps: number;
  beats: number[];
  downbeats: number[];
  sections: { name: string; start: number; end: number }[];
  /** Film seconds where the music drops (the piece's biggest turn lands here), or null. */
  drop?: number | null;
  /** The edit plan in seconds (lib/edit.js, node run.js edit), absent before it is written. */
  edit?: EditPlan;
  features: Record<string, number[]>;
  onsets: Record<string, [number, number][]>;
}

export interface AudioSample {
  rms: number; low: number; mid: number; high: number;
  vocal: number; drums: number; bass: number; other: number;
  /** Decaying pulses (1 at the hit, half-life ~90-140 ms), scaled by hit strength. */
  kick: number; snare: number; hat: number; vonset: number;
}

const FEATURES = ['rms', 'low', 'mid', 'high', 'vocal', 'drums', 'bass', 'other'] as const;

export class AudioData {
  duration: number;
  bpm: number;
  beats: number[];
  downbeats: number[];
  sections: { name: string; start: number; end: number }[];
  /** Film seconds where the music drops, or null. */
  drop: number | null;
  /** out/edit.json in seconds: each shot's span and each join's second, card and sound lead/trail; null before the plan. */
  edit: EditPlan | null;
  private fps: number;
  private feat: Record<string, Float32Array> = {};
  onsets: Record<string, [number, number][]>;

  constructor(j: AudioJSON) {
    this.duration = j.duration;
    this.bpm = j.bpm > 0 ? j.bpm : 120;
    this.beats = j.beats;
    this.downbeats = j.downbeats;
    this.sections = j.sections;
    this.drop = j.drop ?? null;
    this.edit = j.edit && Array.isArray(j.edit.shots) ? j.edit : null;
    this.fps = j.fps || 100;
    // envelopes may be nested under `features` or top-level arrays
    for (const k of FEATURES) this.feat[k] = Float32Array.from(j.features?.[k] ?? ((j as any)[k] as number[] | undefined) ?? []);
    this.onsets = j.onsets ?? {};
  }

  static async load(): Promise<AudioData> {
    const r = await fetch('data/audio.json');
    if (r.ok && (r.headers.get('content-type') ?? '').includes('json')) return new AudioData(await r.json());
    throw new Error('no public/data/audio.json (the factory writes it: lib/engineData.js)');
  }

  /** Linear-interpolated envelope value at time t. */
  env(name: string, t: number): number {
    const a = this.feat[name];
    if (!a || a.length === 0) return 0;
    const x = t * this.fps;
    const i = Math.floor(x);
    if (i < 0) return a[0]!;
    if (i >= a.length - 1) return a[a.length - 1]!;
    const f = x - i;
    return a[i]! * (1 - f) + a[i + 1]! * f;
  }

  /** Max over [t - w, t]: a peak-hold for punchy reactions. */
  envPeak(name: string, t: number, w = 0.08): number {
    let m = 0;
    for (let s = t - w; s <= t; s += 1 / this.fps) m = Math.max(m, this.env(name, s));
    return m;
  }

  /** Sum of decaying pulses from onsets of a kind (kick/snare/hat/vocal) before t. */
  hit(kind: string, t: number, halfLife = 0.11): number {
    const list = this.onsets[kind];
    if (!list || list.length === 0) return 0;
    let lo = 0, hi = list.length;
    while (lo < hi) { const m = (lo + hi) >> 1; if (list[m]![0] <= t) lo = m + 1; else hi = m; }
    let v = 0;
    for (let i = lo - 1; i >= 0 && i >= lo - 6; i--) {
      const [ot, s] = list[i]!;
      const dt = t - ot;
      if (dt > halfLife * 8) break;
      v = Math.max(v, s * Math.pow(0.5, dt / halfLife));
    }
    return v;
  }

  /** Onset events of a kind in [t0, t1). */
  events(kind: string, t0: number, t1: number): [number, number][] {
    return (this.onsets[kind] ?? []).filter(([t]) => t >= t0 && t < t1);
  }

  sample(t: number): AudioSample {
    return {
      rms: this.env('rms', t), low: this.env('low', t), mid: this.env('mid', t), high: this.env('high', t),
      vocal: this.env('vocal', t), drums: this.env('drums', t), bass: this.env('bass', t), other: this.env('other', t),
      kick: this.hit('kick', t, 0.12), snare: this.hit('snare', t, 0.14), hat: this.hit('hat', t, 0.06),
      vonset: this.hit('vocal', t, 0.15),
    };
  }

  /** The average beat period (s) of the grid, or the tempo's when it has fewer than two beats. */
  get beatPeriod(): number {
    const b = this.beats, n = b.length, p = n > 1 ? (b[n - 1]! - b[0]!) / (n - 1) : 0;
    return p > 1e-6 ? p : 60 / this.bpm;
  }

  /** Continuous beat index: 0 at first beat, fractional in between (extrapolated outside). */
  beatAt(t: number): number {
    return gridIndex(this.beats, t, this.beatPeriod);
  }

  /** Time of (fractional) beat index (the inverse of beatAt). */
  timeOfBeat(i: number): number {
    const b = this.beats, n = b.length, period = this.beatPeriod;
    if (n === 0) return i * period;
    if (i <= 0) return b[0]! + i * period;
    if (i >= n - 1) return b[n - 1]! + (i - (n - 1)) * period;
    const k = Math.floor(i);
    return b[k]! + (b[k + 1]! - b[k]!) * (i - k);
  }

  /** Continuous bar index from downbeats (0 at the first downbeat; bars of 4 beats when there are fewer than two). */
  barAt(t: number): number {
    const d = this.downbeats;
    if (d.length === 0) return this.beatAt(t) / 4;
    const n = d.length, p = n > 1 ? (d[n - 1]! - d[0]!) / (n - 1) : 0;
    return gridIndex(d, t, p > 1e-6 ? p : 4 * this.beatPeriod);
  }

  nearestBeat(t: number): number {
    return this.timeOfBeat(Math.round(this.beatAt(t)));
  }

  /**
   * `t` moved onto the music's grid: the nearest beat ('beat'), or the nearest half beat ('eighth' in 4/4). For a landing or
   * a move's fastest frame, so the picture lands on the music. It moves the PICTURE to the grid: a sound never leaves its
   * changing frame (a hit lands on the frame that changes, or one frame before it), so cue the sound on the snapped time.
   */
  snap(t: number, grid: 'beat' | 'eighth' = 'beat'): number {
    const k = grid === 'eighth' ? 2 : 1;
    return this.timeOfBeat(Math.round(this.beatAt(t) * k) / k);
  }

  section(t: number) {
    return this.sections.find((s) => t >= s.start && t < s.end) ?? this.sections[this.sections.length - 1];
  }
}

/**
 * Continuous index of t on a grid of times (0 at its first point, fractional in between); outside it,
 * and between two points at the same time, it goes on at `period` s a step.
 */
function gridIndex(g: number[], t: number, period: number): number {
  const n = g.length;
  if (n === 0) return t / period;
  const step = (a: number, b: number) => (b - a > 1e-6 ? b - a : period);
  if (n === 1 || t <= g[0]!) return (t - g[0]!) / (n > 1 ? step(g[0]!, g[1]!) : period);
  if (t >= g[n - 1]!) return n - 1 + (t - g[n - 1]!) / step(g[n - 2]!, g[n - 1]!);
  let lo = 0, hi = n - 1;
  while (hi - lo > 1) { const m = (lo + hi) >> 1; if (g[m]! <= t) lo = m; else hi = m; }
  return lo + Math.min(1, (t - g[lo]!) / step(g[lo]!, g[hi]!));
}
