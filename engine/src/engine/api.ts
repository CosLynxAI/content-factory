// The export API the app puts on `window.__engine` (?export=1) for scripts/render.ts, which drives it
// in headless Chrome. Self-contained (no imports): the render script type-checks against it too.

/** Adaptive motion-blur sampling (see Engine.render). */
export interface SamplingSpec { min: number; max: number; tol: number; refine?: 'tiles' | 'frame' }

/** The parts of the engine the render script's perf mode drives directly. */
export interface EngineHandle {
  /** prepare(t) and render(t), again if a footage frame was not prepared (Engine.renderReady): the sub-frame count. */
  renderReady(t: number, dt?: number, toScreen?: boolean, samples?: number | SamplingSpec, shutter?: number): Promise<number>;
  readPixelsAsync(buf?: Uint8Array): Promise<Uint8Array>;
}

export interface EngineAPI {
  ready: true;
  engine: EngineHandle;
  /** The film's length (data/audio.json). */
  duration: number;
  /** Scenes that failed to load, or threw while rendering ("[id] ..."): a film with any is never written. */
  errors: string[];
  /** Output size in px (W x H times scale); stream() sends frames of width*height*3 bytes (rgb24). */
  scale: number;
  width: number;
  height: number;
  timeline: { id: string; start: number; end: number; medium?: string; layer?: number; shutter?: number }[];
  /** Each entry's scene file in src/scenes ({ id: 'route.ts' }), by the module whose class it plays. */
  sceneFiles(): Promise<Record<string, string>>;
  /** The frames each key word and line was up on in this page's exported frames (readCheck.ts measures them). */
  readRuns(): ReadRun[];
  /** This page's legibility reports, [key, problem, `legibility:` line] each (legible.ts reports). */
  reports(): [string, string, string][];
  /** The characters this page's scenes drew in a face that has no glyph for them (legible.ts glyphGaps). */
  glyphGaps(): { scene: string; family: string; chars: string }[];
  /** Render a single frame at t (seeks as needed); returns the sub-frames used. */
  still(t: number, samples?: number | SamplingSpec, shutter?: number): Promise<number>;
  /** The last rendered frame as a full-resolution PNG, base64 (half: at half its width and height, a rough frame). */
  png(half?: boolean): Promise<string>;
  /** The last rendered frame with `title` set over it in the film's own type (the cover), as a full-resolution PNG, base64, moved `dy` px to keep its type off the grid crop's edges; `clipped`: the words still touching them. */
  cover(title: string): Promise<{ png: string; dy: number; clipped: string[] }>;
  /** Render [from, to) at fps and stream raw rgb24 frames over a WebSocket (see main.ts). */
  stream(opts: { from: number; to: number; fps: number; ws: string; samples?: number | SamplingSpec; shutter?: number; inflight?: number }): Promise<Record<number, number>>;
}

/**
 * A key word or a line of key words up on a run of exported frames (`from`..`to`, frame numbers), with its box on
 * screen on the first and the last of them (logical px [x0, y0, x1, y1]).
 */
export interface ReadRun {
  /** Its entry, its text, and whether it is a word or a line (drawStatement's words are each, and their line). */
  key: string;
  text: string;
  scene: string;
  words: number;
  from: number;
  to: number;
  box0: [number, number, number, number];
  box1: [number, number, number, number];
  /** The face, size (px on screen) and kind of the first mark that set it. */
  family?: string;
  size?: number;
  kind?: string;
}

/** What the page sets instead when it fails to boot. */
export interface EngineBootError { ready?: undefined; error: string }

declare global {
  interface Window { __engine?: EngineAPI | EngineBootError }
}
