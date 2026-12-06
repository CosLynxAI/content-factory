// Scene API. A scene owns a time window of the film and renders HDR linear colour
// into the render target it is given. Everything must be a deterministic function of
// time (plus internal state advanced only through render() calls, see `stateful`).
import type * as THREE from 'three';
import type { AudioData, AudioSample } from './audio';
import type { Lyrics } from './lyrics';
import { norm } from './wordNorm.js';
import type { Compositor } from './gl';
import type { PostParams } from './post';
import type { Cam2D } from './graphics/cam2d';

export interface SceneCtx {
  renderer: THREE.WebGLRenderer;
  audio: AudioData;
  lyrics: Lyrics;
  comp: Compositor;
  W: number;
  H: number;
  /** Timeline entry id and its free-form params (lets one scene module serve several entries). */
  id: string;
  params: Record<string, any>;
  /** Entry window (film seconds). */
  start: number;
  end: number;
  /**
   * For a `moving` entry of Scene.tileMasked, before drawing into it in a sub-frame: its texel at uv is read
   * on screen at uv * map.xy + map.zw this sub-frame (a zoom or pan), so its tile mask is mapped there; null
   * draws it whole. A no-op outside masked sub-frames.
   */
  mapTileMask(rt: THREE.WebGLRenderTarget, map: THREE.Vector4 | null): void;
}

export interface Frame {
  /** Film time (s). */
  t: number;
  /** Time since the previous rendered frame (1/fps on export; 0 after a seek). */
  dt: number;
  /** Local time since this scene's start, and 0..1 progress through its window. */
  lt: number;
  p: number;
  /**
   * The picture's time (film seconds) and its local time: the entry's `time` curve at t (a hold, a burst, a
   * reverse: motion.ts tempo), else t and lt. Move the picture on these (camera keys, Footage.at, a kit call's t);
   * words, said() and the type that marks them stay on t, the voice's clock.
   */
  pt: number;
  lpt: number;
  /**
   * The timeline camera (engine.ts: entries placed as `station`s in one world, the moves between them its cuts), for an
   * entry on a station: it may draw parallax layers of its own with it (cam.view(f.t, depth)); the engine already
   * places the entry's whole picture. Absent otherwise.
   */
  cam?: Cam2D;
  start: number;
  end: number;
  /** True when time jumped (scrub/seek) — stateful scenes should reset. */
  seeked: boolean;
  /** True while the engine fast-forwards a stateful scene after a seek (skip non-essential work). */
  preroll: boolean;
  /** Continuous beat/bar indices from the analysed grid, and their fractional phases. */
  beat: number;
  bar: number;
  beatPhase: number;
  barPhase: number;
  /** Audio features at t (envelopes 0..1 and decaying hit pulses). */
  a: AudioSample;
  /**
   * When this scene overlaps the previous one (a transition), the previous scene's
   * output texture for this frame; otherwise null. Scenes that set
   * `handlesTransition = true` composite it themselves.
   */
  under: THREE.Texture | null;
  /** 0..1 progress through the overlap with the previous scene (1 when not overlapping). */
  tin: number;
  /** 0..1 progress through the overlap with the next scene (0 when not overlapping). */
  tout: number;
}

export type PostOverrides = Partial<PostParams>;

export abstract class Scene {
  /** If true, the engine fast-forwards (calls render with preroll=true) after seeks. */
  stateful = false;
  /** Max seconds of history the engine re-simulates when seeking into a stateful scene. */
  prerollMax = 6;
  /** If true, this scene composites `f.under` itself during its incoming transition. */
  handlesTransition = false;
  /**
   * The scene's own render targets (with a depth buffer) that adaptive per-tile refinement may mask like
   * `out`: once a tile has converged, later sub-frames skip shading it there too. Only for a target whose
   * texels are read back at their own screen position, or at most a few px off it (`margin: 1` widens the
   * mask by a tile, 32 logical px), or, if `moving`, at a place the scene gives with ctx.mapTileMask before
   * each sub-frame's draws. Targets read elsewhere (warped, blurred far) must not be listed.
   */
  tileMasked: { rt: THREE.WebGLRenderTarget; margin: 0 | 1; moving?: boolean }[] = [];

  constructor(protected ctx: SceneCtx) {}

  /**
   * A call's options with this entry's own over them, `params.opts.<call>` (a shot sets any option its kit's card names as
   * DIALS `opts.<call>.<option>`): `decodeText(c, word, x, y, t, at, this.opts('decodeText', { per: 0.09 }))`.
   */
  // (NoInfer: T is the call's own options type, so `base` is typed by it, its literals kept)
  protected opts<T extends object>(call: string, base: NoInfer<T>): T {
    const own = this.ctx.params?.opts?.[call];
    return own && typeof own === 'object' && !Array.isArray(own) ? { ...base, ...own } : base;
  }

  /**
   * When the word or phrase `q` is said in this entry's window (findWords: its first saying from 0.2 s before
   * the entry starts, a cut landing just ahead of its line's first word, to the entry's end; a phrase only when its
   * whole phrase fits the window, so a phrase starting at the cut belongs to the next scene), in film seconds;
   * undefined when `q` is empty or not said there. Time every action by it: `this.said('46%') ?? start + 0.3`.
   */
  said(q?: string): number | undefined {
    if (!q) return undefined;
    const found = this.ctx.lyrics.findWords(String(q)).find((w) => w.start >= this.ctx.start - 0.2 && w.start < this.ctx.end);
    if (!found) return undefined;
    // (a phrase anchor fires only when the whole phrase fits the window: a phrase starting at the cut whose tail
    // runs past it belongs to the next scene, so this one leaves it alone)
    const qs = String(q).split(/\s+/).map(norm).filter(Boolean);
    if (qs.length > 1) {
      let k = 1, last = found;
      for (let i = found.gi + 1; k < qs.length && i < this.ctx.lyrics.words.length; i++) {
        if (!norm(this.ctx.lyrics.words[i]!.w)) continue;
        last = this.ctx.lyrics.words[i]!; k++;
      }
      if (k < qs.length || last.end > this.ctx.end) return undefined;
    }
    return found.start;
  }

  /** Load/create resources. Called once before first render. */
  init(): Promise<void> | void {}

  /**
   * Load what render(t) will need that cannot be loaded synchronously (footage frames, see media.ts).
   * Awaited before every exported frame and still; render() itself stays synchronous.
   */
  prepare(_t: number): Promise<void> | void {}

  /**
   * Lets go of what prepare() loaded once the film has moved on (the engine calls it when t is more
   * than a second away from this scene's window): free footage frames here (Footage.release()). The
   * engine then releases the Layer2D and PrintPlate canvases and textures held in the scene's fields
   * itself (gl.ts releaseHeld): they come back, redrawn through stale(), if the film returns.
   */
  release(): void {}

  /** Reset internal state (called on seeks for stateful scenes). */
  reset(): void {}

  /**
   * Render into `out` (HalfFloat, linear HDR, premultiplied). Must fully overwrite/clear it: through clearRT or a
   * ground, which draw nothing under `params.ground: 'none'` (a layer over other pictures, gl.ts GROUND). Return
   * post-processing overrides (a layer entry's are ignored: the frame's post is the base stack's).
   */
  abstract render(f: Frame, out: THREE.WebGLRenderTarget): PostOverrides | void;

  dispose(): void {}
}

export type SceneClass = new (ctx: SceneCtx) => Scene;
