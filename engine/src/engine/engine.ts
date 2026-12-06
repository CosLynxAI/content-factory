// The engine: owns the renderer, loads scenes for the timeline, renders any film time
// deterministically (with preroll for stateful scenes), composites transitions, post.
import * as THREE from 'three';
import { AudioData } from './audio';
import { Lyrics } from './lyrics';
import { Compositor, FSPass, W, H, PW, PH, SCALE, SUBFRAME, GROUND, STAGED, PASSES, passFrame, clearPasses, makeRT, clearRT, releaseHeld } from './gl';
import { stationCamera, type Station } from './graphics/cam2d';
import { DEFAULT_POST, Post, TONE_GLSL, FRAME_UV_GLSL, type PostParams } from './post';
import type { Frame, Scene, SceneClass, SceneCtx, PostOverrides } from './scene';
import { loadFonts } from './type';
import { loadStrokeFonts } from './stroke';
import { loadIcons } from './graphics/icons';
import { FPS } from '../format';
import { clearMarks, checkLegibility, typeOwns, setMarking, setMarkScene, shownEntries, traceText, setTracing, recordShown } from './legible';
import { seamLeftover, entryCut, inSeam, type EntryCut } from './seams';
import { setMotionScene } from './motionlog';
import { repeatedIds } from './util';
import type { Framing } from './motion';
import { settleFootage } from './media';

/** Exported frames and stills check the type they show (legible.ts); the live preview does not. */
const CHECK_TYPE = typeof location !== 'undefined' && new URLSearchParams(location.search).has('export');
// ?raw=1 (render.ts --raw): a render taken as material for another kit has no film-camera post of its own (the frame it
// is drawn into gets it once, its grade too); the scenes' looks (exposure, two-tone, invert, saturation, the tone curve) stay
const RAW = typeof location !== 'undefined' && new URLSearchParams(location.search).has('raw');
const RAW_POST: Partial<PostParams> = { bloom: 0, halation: 0, ca: 0, grain: 0, vignette: 0, distort: 0, shake: [0, 0], roll: 0 };
// ?key=0|1 (render.ts --alpha): the frame's stack is laid over a flat black (0) or white (1) instead of opaque black; the two
// renders give the alpha of every entry drawn with `ground: 'none'` (render.ts pulls the matte from their difference)
const KEY = typeof location !== 'undefined' ? new URLSearchParams(location.search).get('key') : null;
// (and the strings a scene draws itself with them: legible.ts)
if (CHECK_TYPE) traceText();
/**
 * The frame of each second s the factory's audit measures (lib/filmCheck.js auditFilm samples the film
 * with ffmpeg's fps=1, which keeps the last frame before s + 0.5: frame 30·s + 14 at 30 fps); a second's
 * type-owned line describes that frame, so the spared second is the one measured.
 */
const AUDITED = Math.ceil(FPS / 2) - 1;

/** An entry's held grain: its own pattern (a small number from its id), still while it holds, new on a cut. shortcut: screen-fixed, not pinned to the ground under a moving timeline camera. */
const seedOf = (id: string) => 1 + ([...id].reduce((h, c) => (h * 31 + c.charCodeAt(0)) >>> 0, 7) % 997);

export interface TimelineEntry {
  id: string;
  /** Lazy module loader; the module's default export is the Scene class. */
  load: () => Promise<{ default: SceneClass }>;
  start: number;
  end: number;
  /** Default post overrides for this entry (the scene's own overrides win). */
  post?: PostOverrides;
  /** Params handed to the scene as ctx.params: a key its scene's `// params:` header does not name is warned (headerKeys). */
  params?: Record<string, any>;
  /** The scene file it plays (src/scenes/<scene>.ts, as E() names it): its params are checked against that file's header. */
  scene?: string;
  /** Cap on adaptive motion-blur sub-frames while this entry is on screen (for noise that converges slowly). */
  maxSamples?: number;
  /**
   * The shutter angle in degrees while this entry is on screen: 180 is the film's (render.ts --shutter 0.5), 90 a staccato hit (movers
   * stay sharp and step), 270-360 a smear. The sidecar logs it, and the strobe check skips a frame drawn narrower than 144.
   */
  shutter?: number;
  /** The kind of picture this entry shows, as the treatment names its line's ('map', 'cutaway', 'units'...): the factory reads the film's journey from it. */
  medium?: string;
  /**
   * The cut into this entry over its overlap with the one before, when its scene draws no seam itself (seams.ts
   * EntryCut: a travelCut's mode and angle, or any seam called on the frame); default a defocus cut. A hard cut needs
   * no overlap.
   */
  cut?: EntryCut;
  /**
   * Its place in the frame's stack. 0 or absent: the beat stack, one picture at a time with seams between. Negative
   * draws under the beat stack, positive over it, in z order (equal layers by start): a thread, a brand ground, a
   * grain, a logo bug, a counter, a particle field over a capture, a second or third kit in one beat. A layer entry
   * is drawn every frame of its span into a picture of its own, composited premultiplied; it is never a seam, never
   * a neighbour for the beat stack's tin/tout, and its post is ignored (the frame's post is the beat stack's). With
   * `params.ground: 'none'` its scene draws no ground (gl.ts GROUND), so what is under it shows.
   */
  layer?: number;
  /**
   * The picture's time at film time t (film seconds; motion.ts tempo builds one: holds, ramps, bursts, reverse,
   * stutter): the scene reads it as f.pt and f.lpt, its prepare() gets it; words and said() stay on f.t.
   */
  time?: (t: number) => number;
  /**
   * Its framing at film time t (motion.ts punch: a punch in or out, a reframe, keyed on words or beats by the edit):
   * the beat stack's picture drawn whole, then scaled about the point it is re-centred on. A layer ignores it.
   */
  frame?: (t: number) => Framing;
  /** Where it stands in the film's one world (cam2d.ts Station): the timeline camera moves between stations, the cut hidden in the move. */
  station?: Station;
}

// The scenes' sources, for their `// params:` headers (read once an entry with params loads).
const sceneSources = import.meta.glob<string>('../scenes/*.ts', { query: '?raw', import: 'default' });

/**
 * The keys a scene's `// params: { ... }` header names at its outer brace, or null when it names none as an object.
 * lib/edit.js headerKeys reads headers the same way (it writes the params skeleton from them).
 * @internal
 */
export function headerKeys(src: string): string[] | null {
  const at = /^\/\/ params:\s*\{/m.exec(src);
  if (!at) return null;
  const text = src.slice(at.index).split(/\r?\n/).filter((l, i) => i === 0 || l.startsWith('//')).map((l) => l.replace(/^\/\/ ?(params:)?/, '')).join('\n');
  const keys: string[] = [];
  // (prev: the last character that was not white space; a key follows "{", "," or "+"; a quote opens only where a value starts)
  let depth = 0, quote = '', prev = '';
  for (let i = text.indexOf('{'); i < text.length; i++) {
    const c = text[i]!;
    if (quote) { if (c === quote) quote = ''; continue; }
    if (/\s/.test(c)) continue;
    if ((c === "'" || c === '"' || c === '`') && ':,[({|=+?'.includes(prev)) { quote = c; prev = c; continue; }
    if ('{[('.includes(c)) { depth++; prev = c; continue; }
    if ('}])'.includes(c)) { if (--depth === 0) break; prev = c; continue; }
    // (a bare key, `{ technique, ...` or `ink?,`, has no type: the first one, or one marked optional)
    const m = depth === 1 && '{,+'.includes(prev) ? /^([A-Za-z_$][\w$]*)(\??)(?::|(?=[,}]))/.exec(text.slice(i)) : null;
    if (m && (m[0].endsWith(':') || m[2] || prev === '{')) { keys.push(m[1]!); i += m[0].length - 1; prev = m[0].endsWith(':') ? ':' : m[0].slice(-1); continue; }
    prev = c;
  }
  return keys.length ? keys : null;
}

/**
 * Warns (`timeline: entry <id> params ...`, which the render's sidecar keeps) on each params key an entry passes that its
 * scene's header never names: a misspelt key falls back to the scene's own sample content, silently. A scene with no
 * object header (the director's own) is not checked.
 */
async function checkParams(e: TimelineEntry) {
  const keys = Object.keys(e.params ?? {});
  const load = e.scene ? sceneSources[`../scenes/${e.scene}.ts`] : undefined;
  if (!keys.length || !load) return;
  const named = headerKeys(await load());
  // (`opts` is every scene's: a call's options over its own, Scene.opts)
  const unknown = named ? keys.filter((k) => k !== 'opts' && !named.includes(k)) : [];
  if (unknown.length) console.warn(`timeline: entry ${e.id} params ${unknown.join(', ')} not named in scenes/${e.scene}.ts's params header: the scene never reads them, so its own sample content may show (its header names ${named!.join(', ')})`);
}

interface Loaded { entry: TimelineEntry; scene: Scene | null; error?: string; lastT: number }

/**
 * Per-frame adaptive motion-blur sampling (see Engine.render): the sub-frame count steps through
 * 4, 12, 36, 108, 324 … from `min` up to at most `max` (both rounded to that series) until the
 * estimated remaining sampling error is below `tol` 8-bit levels (worst 2x2-logical-px block).
 * `refine: 'tiles'` (the default) decides that per 32x32-logical-px tile, `'frame'` for the whole frame.
 */
// The strobe check (strobeCheck): a tile has jumped when its worst block moved this far in the error's units (170 = the
// display's whole range), and the frame strobes from this many tiles (a tile is 32 x 32 logical px).
const STROBE_JUMP = 85, STROBE_TILES = 8;
// A frame drawn with a shutter under this share of the frame (144 degrees: a staccato hit's 90) is not checked for strobe: its sharp steps are intended.
const STROBE_SHUTTER = 0.4;
export interface AdaptiveSampling { min: number; max: number; tol: number; refine?: 'tiles' | 'frame' }

/**
 * Shutter offsets (-0.5..0.5) of an adaptive run's sub-frames in rendering order: 4 evenly spread, then
 * each step splits every interval in three, adding a sub-frame either side of each old one. Every
 * prefix of 4·3^l is then evenly spread and centred on the frame's time, and so is each step's new set:
 * comparing the new set's average with the old one's measures sampling error, not a shift in time
 * (with doublings the new half sits half a step later, and any motion at all would read as error).
 */
function ternaryOffsets(steps: number) {
  const u = [0, 1, 2, 3].map((i) => (i + 0.5) / 4 - 0.5);
  for (let l = 0, n = 4; l < steps; l++, n *= 3)
    for (let m = 0; m < n; m++) u.push((3 * m + 0.5) / (3 * n) - 0.5, (3 * m + 2.5) / (3 * n) - 0.5);
  return u;
}

/** Resolve on the next task (a MessageChannel message: no timer clamping), to poll GPU fences cheaply. */
const yieldChannel = typeof MessageChannel !== 'undefined' ? new MessageChannel() : null;
const yieldQueue: (() => void)[] = [];
if (yieldChannel) yieldChannel.port1.onmessage = () => yieldQueue.shift()?.();
function yieldTask() {
  return new Promise<void>((res) => {
    if (!yieldChannel) { setTimeout(res, 0); return; }
    yieldQueue.push(res);
    yieldChannel.port2.postMessage(0);
  });
}

export class Engine {
  renderer: THREE.WebGLRenderer;
  ctx!: SceneCtx;
  audio!: AudioData;
  lyrics!: Lyrics;
  post!: Post;
  comp = new Compositor();
  loaded = new Map<string, Loaded>();
  // (the scene targets and the motion-blur sums have a depth buffer: it carries the tile mask of per-tile refinement)
  private rts = [makeRT(), makeRT(), makeRT()];
  // crossfades (overlapping entries) alternate between two targets: a third entry's mix reads the second's
  // while it writes the other one, never the target it reads
  private mixRTs = [makeRT(), makeRT()];
  // a layer entry's picture, the frame's stack composited over in z order, a station's picture and the world it is placed
  // in (three.js allocates a target on its first draw: a film without layers or stations never does)
  private layerRT = makeRT();
  private stackRT = makeRT();
  private cardRT = makeRT();
  private worldRT = makeRT();
  // a punched entry's picture, drawn whole (never tile-masked) before it is scaled into its beat-stack target
  private punchRT = makeRT();
  /** The timeline camera over the stationed entries (cam2d.ts stationCamera), or null. */
  private stations: ReturnType<typeof stationCamera<TimelineEntry>> = null;
  /** Entries with a time curve whose scene read f.pt, and those warned that theirs did not. */
  private ptRead = new Set<string>();
  private ptWarned = new Set<string>();
  // motion-blur sub-frame sums (float: up to hundreds of sub-frames), their average, and the error estimate
  private sumRT = makeRT(W, H, { type: THREE.FloatType });
  private newRT = makeRT(W, H, { type: THREE.FloatType });
  private avgRT = makeRT(W, H, { depthBuffer: false });
  private errRT: THREE.WebGLRenderTarget;
  private maxRT: THREE.WebGLRenderTarget;
  private errPass: FSPass;
  private maxPass: FSPass;
  private errBuf: Float32Array;
  // the strobe check: the last video frame's average, its number and the entries on screen in it, and the read-back of its diff
  private strobePrev: THREE.WebGLRenderTarget | null = null;
  private strobeFrame = -9;
  private strobeKey = '';
  private strobeBuf: Float32Array | null = null;
  // per-tile refinement: a tile is one texel of maxRT (R x R error blocks); which tiles still refine (255), and
  // the gain (1 / its sub-frame count) each tile's sum is averaged with
  private tileOn: Uint8Array;
  private tileTex: THREE.DataTexture;
  private gainBuf: Float32Array;
  private gainTex: THREE.DataTexture;
  private maskPass: FSPass;
  private errTilePass: FSPass;
  private gainPass: FSPass;
  /**
   * The targets that carry the tile mask, with the margin (in tiles) it is widened by: the engine's own
   * (everything a sub-frame's scenes draw into) and the targets scenes declare in Scene.tileMasked.
   */
  private maskedRTs = new Map<THREE.WebGLRenderTarget, { margin: number; moving?: boolean }>();
  private tileOnWide: Uint8Array;
  private tileTexWide: THREE.DataTexture;
  /** Masking: draws into maskedRTs are depth-tested against the mask. `depthSeen`: a draw there wanted its own depth test. */
  private masking = false;
  private depthSeen = false;
  /** Timeline entries seen drawing with a depth test of their own: never masked (their 3D needs the depth buffer). */
  private depthEntries = new Set<string>();
  /** Sub-frames used for the last rendered frame. */
  lastSamples = 1;
  private finalRT = new THREE.WebGLRenderTarget(PW, PH, { type: THREE.UnsignedByteType, depthBuffer: false });
  private blit: FSPass;
  /** Entries already told they overlap with no cut named. */
  private uncut = new Set<string>();
  private accum: FSPass;
  private lastT = -1;
  errors: string[] = [];

  timeline: TimelineEntry[] = [];

  constructor(public canvas: HTMLCanvasElement, private makeTimeline: (lyrics: Lyrics, audio: AudioData) => TimelineEntry[]) {
    this.renderer = new THREE.WebGLRenderer({ canvas, antialias: false, alpha: false, preserveDrawingBuffer: true, powerPreference: 'high-performance' });
    this.renderer.setPixelRatio(1);
    this.renderer.setSize(PW, PH, false);
    this.renderer.autoClear = false;
    this.blit = new FSPass(`uniform sampler2D src; void main(){ fragColor = texture(src, vUv); }`, { src: { value: null } });
    // adds a sub-frame to a sum; a non-finite pixel (a stray NaN from some shader in one sub-frame out of
    // hundreds) is dropped, or it would poison the average and bloom into a disc
    // (a sub-frame's own shake, zoom and roll go on as it is added: motion.ts kick is read at each sub-frame's time, so a hit smears along its direction)
    this.accum = new FSPass(`uniform sampler2D src; uniform float zoom, roll; uniform vec2 shake, res;
      ${FRAME_UV_GLSL}
      void main() {
        vec4 c = texture(src, zoom == 1.0 && roll == 0.0 && shake == vec2(0.0) ? vUv : frameUv(vUv, zoom, shake, roll, res));
        bool ok = abs(c.r) <= 6e4 && abs(c.g) <= 6e4 && abs(c.b) <= 6e4 && abs(c.a) <= 6e4;
        fragColor = ok ? c : vec4(0.0);
      }`, { src: { value: null }, zoom: { value: 1 }, roll: { value: 0 }, shake: { value: new THREE.Vector2() }, res: { value: new THREE.Vector2(W, H) } }, { blending: THREE.CustomBlending, transparent: true });
    const am = this.accum.mat;
    am.blendEquation = THREE.AddEquation;
    am.blendSrc = THREE.OneFactor; am.blendDst = THREE.OneFactor;
    am.blendSrcAlpha = THREE.ZeroFactor; am.blendDstAlpha = THREE.OneFactor;
    // sampling error: per block of B x B physical px (2x2 logical), how far the displayed average moves when a
    // step's new sub-frames (2n, summed in b) are merged with the n before them (summed in a): 2/3 of the gap
    const B = 2 * SCALE, ew = Math.ceil(PW / B), eh = Math.ceil(PH / B), R = 16;
    const small = { depthBuffer: false, type: THREE.FloatType, minFilter: THREE.NearestFilter, magFilter: THREE.NearestFilter, pxScale: 1 } as const;
    this.errRT = makeRT(ew, eh, small);
    this.maxRT = makeRT(Math.ceil(ew / R), Math.ceil(eh / R), small);
    this.errBuf = new Float32Array(this.maxRT.width * this.maxRT.height * 4);
    // `tiled`: the error of tiles no longer refining is forced to 0 (their sums hold nothing new)
    const errGlsl = (tiled: boolean) => /* glsl */ `
      uniform sampler2D a; uniform sampler2D b; uniform float invA, invB;${tiled ? ' uniform sampler2D tiles;' : ''}
      ${TONE_GLSL}
      vec3 disp(vec3 x) { return toSRGB(sat(toneNeutral(max(x, 0.0)))); }
      void main() {
        ivec2 p0 = ivec2(gl_FragCoord.xy) * ${B}, lim = ivec2(${PW - 1}, ${PH - 1});
        vec3 sa = vec3(0.0), sb = vec3(0.0);
        for (int y = 0; y < ${B}; y++) for (int x = 0; x < ${B}; x++) {
          ivec2 p = min(p0 + ivec2(x, y), lim);
          sa += texelFetch(a, p, 0).rgb; sb += texelFetch(b, p, 0).rgb;
        }
        vec3 e = abs(disp(sa * (invA / ${B * B}.0)) - disp(sb * (invB / ${B * B}.0)));
        float on = ${tiled ? `texelFetch(tiles, ivec2(gl_FragCoord.xy) / ${R}, 0).r` : '1.0'};
        fragColor = vec4(170.0 * max(e.r, max(e.g, e.b)) * on, 0.0, 0.0, 1.0);
      }`;
    this.errPass = new FSPass(errGlsl(false), { a: { value: null }, b: { value: null }, invA: { value: 1 }, invB: { value: 1 } });
    this.maxPass = new FSPass(/* glsl */ `
      uniform sampler2D e;
      void main() {
        ivec2 p0 = ivec2(gl_FragCoord.xy) * ${R};
        float m = 0.0;
        for (int y = 0; y < ${R}; y++) for (int x = 0; x < ${R}; x++) {
          ivec2 p = p0 + ivec2(x, y);
          if (p.x < ${ew} && p.y < ${eh}) m = max(m, texelFetch(e, p, 0).r);
        }
        fragColor = vec4(m, 0.0, 0.0, 1.0);
      }`, { e: { value: null } });

    // per-tile refinement (see render): TP = physical px per tile side
    const tw = this.maxRT.width, th = this.maxRT.height, TP = B * R;
    this.tileOn = new Uint8Array(tw * th);
    this.tileTex = new THREE.DataTexture(this.tileOn, tw, th, THREE.RedFormat, THREE.UnsignedByteType);
    this.tileOnWide = new Uint8Array(tw * th);
    this.tileTexWide = new THREE.DataTexture(this.tileOnWide, tw, th, THREE.RedFormat, THREE.UnsignedByteType);
    this.gainBuf = new Float32Array(tw * th);
    this.gainTex = new THREE.DataTexture(this.gainBuf, tw, th, THREE.RedFormat, THREE.FloatType);
    for (const t of [this.tileTex, this.tileTexWide, this.gainTex]) { t.unpackAlignment = 1; t.minFilter = t.magFilter = THREE.NearestFilter; t.generateMipmaps = false; }
    // the tile mask in a depth buffer: 1 where a tile still refines, 0 where it has converged
    // (map: the target's px to output px, gl_FragCoord.xy * map.xy + map.zw)
    this.maskPass = new FSPass(/* glsl */ `
      uniform sampler2D tiles; uniform vec4 map;
      void main() {
        vec2 p = gl_FragCoord.xy * map.xy + map.zw;
        if (p.x < 0.0 || p.y < 0.0 || p.x >= ${PW}.0 || p.y >= ${PH}.0) discard;
        if (texelFetch(tiles, ivec2(floor(p / ${TP}.0)), 0).r < 0.5) discard;
        gl_FragDepth = 1.0;
        fragColor = vec4(0.0);
      }`, { tiles: { value: this.tileTex }, map: { value: new THREE.Vector4(1, 1, 0, 0) } });
    const mm = this.maskPass.mat;
    mm.colorWrite = false; mm.depthTest = true; mm.depthWrite = true; mm.depthFunc = THREE.AlwaysDepth;
    // (the card a station is drawn into is read moved and scaled: never masked)
    for (const rt of [...this.rts, ...this.mixRTs, this.layerRT, this.stackRT, this.worldRT, this.newRT, this.sumRT]) this.maskedRTs.set(rt, { margin: 0 });
    this.hookDepthState();
    this.errTilePass = new FSPass(errGlsl(true), { a: { value: null }, b: { value: null }, invA: { value: 1 }, invB: { value: 1 }, tiles: { value: this.tileTex } });
    // the final average with a gain per tile: the Compositor's 'replace' draw (same uv maths, so a tile
    // comes out exactly as the whole-frame average at its count would) with opacity read from gainTex
    this.gainPass = new FSPass(/* glsl */ `
      uniform sampler2D tex; uniform vec3 tint; uniform vec4 uvXform; uniform bool premult; uniform sampler2D gain;
      void main() {
        vec2 uv = (vUv - 0.5) * uvXform.xy + 0.5 + uvXform.zw;
        if (uv.x < 0.0 || uv.x > 1.0 || uv.y < 0.0 || uv.y > 1.0) discard;
        vec4 c = texture(tex, uv);
        c.rgb *= tint;
        if (premult) c.rgb *= c.a;
        fragColor = vec4(c.rgb, c.a) * texelFetch(gain, ivec2(gl_FragCoord.xy) / ${TP}, 0).r;
      }`, { tex: { value: null }, tint: { value: new THREE.Vector3(1, 1, 1) }, uvXform: { value: new THREE.Vector4(1, 1, 0, 0) }, premult: { value: false }, gain: { value: this.gainTex } });
  }

  /**
   * Masked drawing for per-tile refinement. While `masking` is on, every draw into one of maskedRTs is
   * depth-tested (LEQUAL, no depth writes, clears included) against the tile mask, whatever its material
   * says: the draws scenes make are at depth <= 1, so they pass where the mask is 1 and converged tiles
   * (mask 0) are rejected before their fragments are shaded (early-Z). Draws into other targets (scenes'
   * own) keep their materials' depth state. A material that wants its own depth test while drawing into a
   * masked target sets depthSeen (its sub-frame is then drawn again unmasked, see render).
   */
  private hookDepthState() {
    const r = this.renderer, st = r.state, d = st.buffers.depth;
    const setTest = d.setTest.bind(d), setFunc = d.setFunc.bind(d), setMask = d.setMask.bind(d);
    let forced = false;
    const force = (on: boolean) => {
      if (on === forced) return;
      forced = on;
      if (on) { setTest(true); setFunc(THREE.LessEqualDepth); setMask(false); }
    };
    d.setTest = (v: boolean) => { if (!forced) setTest(v); };
    d.setFunc = (f: THREE.DepthModes) => { if (!forced) setFunc(f); };
    d.setMask = (m: boolean) => { if (!forced) setMask(m); };
    const setRenderTarget = r.setRenderTarget.bind(r);
    r.setRenderTarget = (target, ...rest) => {
      setRenderTarget(target, ...rest);
      force(this.masking && !!target && this.maskedRTs.has(target as THREE.WebGLRenderTarget));
    };
    const setMaterial = st.setMaterial.bind(st);
    st.setMaterial = (m, ...rest) => {
      if (forced && m.depthTest) this.depthSeen = true;
      setMaterial(m, ...rest);
    };
    this.setMasking = (on: boolean) => {
      this.masking = on;
      const t = r.getRenderTarget();
      force(on && !!t && this.maskedRTs.has(t));
    };
  }
  private setMasking: (on: boolean) => void = () => {};

  /** Write tileOn into the depth buffer of the masked targets (1 = still refining, 0 = converged). */
  private writeTileMask() {
    const was = this.masking;
    if (was) this.setMasking(false);
    this.tileTex.needsUpdate = true;
    // the mask widened by a tile, for scene targets read a little off the pixel
    const on = this.tileOn, wide = this.tileOnWide, tw = this.maxRT.width, th = this.maxRT.height;
    wide.fill(0);
    for (let y = 0; y < th; y++) for (let x = 0; x < tw; x++) {
      if (!on[y * tw + x]) continue;
      for (let yy = Math.max(0, y - 1); yy <= Math.min(th - 1, y + 1); yy++)
        for (let xx = Math.max(0, x - 1); xx <= Math.min(tw - 1, x + 1); xx++) wide[yy * tw + xx] = 255;
    }
    this.tileTexWide.needsUpdate = true;
    // (a moving target is drawn whole unless its scene maps the mask, see mapTileMask)
    for (const [rt, m] of this.maskedRTs) this.drawMask(rt, m.margin, m.moving ? null : new THREE.Vector4(PW / rt.width, PH / rt.height, 0, 0));
    if (was) this.setMasking(true);
  }

  /** Write the tile mask into rt's depth buffer, through `map` (rt px -> output px); null: all of rt on. */
  private drawMask(rt: THREE.WebGLRenderTarget, margin: number, map: THREE.Vector4 | null) {
    const r = this.renderer, d = r.state.buffers.depth;
    r.setRenderTarget(rt);
    if (!map) { r.clear(false, true, false); return; }
    d.setClear(0);
    r.clear(false, true, false);
    d.setClear(1);
    this.maskPass.u.tiles!.value = margin ? this.tileTexWide : this.tileTex;
    (this.maskPass.u.map!.value as THREE.Vector4).copy(map);
    this.maskPass.render(r, rt);
  }

  /** SceneCtx.mapTileMask: `map` takes rt uv to screen uv. */
  private mapTileMask(rt: THREE.WebGLRenderTarget, map: THREE.Vector4 | null) {
    const m = this.maskedRTs.get(rt);
    if (!this.masking || !m?.moving) return;
    const r = this.renderer, prev = r.getRenderTarget(), x = new THREE.Vector4();
    if (map) x.set((map.x * PW) / rt.width, (map.y * PH) / rt.height, map.z * PW, map.w * PH);
    this.setMasking(false);
    this.drawMask(rt, m.margin, map ? x : null);
    this.setMasking(true);
    r.setRenderTarget(prev);
  }

  async init(only?: (e: TimelineEntry) => boolean) {
    [this.audio, this.lyrics] = await Promise.all([AudioData.load(), Lyrics.load(), loadFonts(), loadStrokeFonts(), loadIcons()]) as [AudioData, Lyrics, void, void, void];
    this.timeline = this.makeTimeline(this.lyrics, this.audio);
    const repeated = repeatedIds(this.timeline);
    if (repeated) throw new Error(repeated);
    // (a span no entry covers renders black: name every uncovered range instead of shipping it silently)
    try {
      const spans = this.timeline.map((e) => [Number(e.start), Number(e.end)] as [number, number]).filter(([a, b]) => Number.isFinite(a) && Number.isFinite(b) && b > a).sort((x, y) => x[0] - y[0]);
      let covered = 0;
      for (const [a, b] of spans) {
        if (a > covered + 0.05) console.warn(`engine: the timeline covers nothing ${covered.toFixed(2)}-${a.toFixed(2)} s: those frames render black; overlap the entries or add a beat there`);
        covered = Math.max(covered, b);
      }
    } catch { /* the entries still load */ }
    this.ctx = { renderer: this.renderer, audio: this.audio, lyrics: this.lyrics, comp: this.comp, W, H, id: '', params: {}, start: 0, end: 0, mapTileMask: (rt, map) => this.mapTileMask(rt, map) };
    this.post = new Post();
    await this.post.loadGrade();
    const entries = only ? this.timeline.filter(only) : this.timeline;
    await Promise.all(entries.map((e) => this.loadEntry(e)));
    this.stations = stationCamera(this.timeline);
  }

  private async loadEntry(e: TimelineEntry) {
    const rec: Loaded = { entry: e, scene: null, lastT: -1 };
    this.loaded.set(e.id, rec);
    void checkParams(e).catch(() => {});
    try {
      const mod = await e.load();
      // (what the scene's construction and the synchronous part of its init() put in the motion log is
      // this entry's: its cameras, made there, log their moves under it)
      let s: Scene, ready: Promise<void> | void;
      setMotionScene(e.id, e.start, e.end);
      try {
        s = new mod.default({ ...this.ctx, id: e.id, params: e.params ?? {}, start: e.start, end: e.end });
        ready = s.init();
      } finally { setMotionScene(''); }
      await ready;
      rec.scene = s;
      for (const m of s.tileMasked) this.maskedRTs.set(m.rt, { margin: m.margin, moving: m.moving });
    } catch (err) {
      rec.error = String((err as Error)?.stack ?? err);
      this.errors.push(`[${e.id}] ${rec.error}`);
      console.error(`scene ${e.id} failed`, err);
    }
  }

  /** Hot-swap a scene module (used by Vite HMR in preview). */
  async reload(id: string) {
    const e = this.timeline.find((x) => x.id === id);
    if (!e) return;
    const old = this.loaded.get(id)?.scene;
    for (const m of old?.tileMasked ?? []) this.maskedRTs.delete(m.rt);
    old?.dispose();
    await this.loadEntry(e);
    this.lastT = -1;
  }

  get duration() { return this.audio.duration; }

  /** Entries whose scene has let go of its media (cleared once the film comes back near them). */
  private released = new Set<string>();
  /**
   * Lets every scene on screen around t load what it needs (footage frames) before t renders, and
   * every scene the film has moved well away from let go of it (a 4K clip's cache is ~200 MB of VRAM):
   * its release(), then the Layer2D and PrintPlate canvases and textures it holds in its fields (each
   * recreated, and redrawn through stale(), if the film comes back).
   */
  async prepare(t: number) {
    const near = this.timeline.filter((e) => t >= e.start - 0.05 && t < e.end + 0.05);
    for (const e of this.timeline) {
      const far = t < e.start - 1 || t > e.end + 1;
      if (far && !this.released.has(e.id)) {
        const s = this.loaded.get(e.id)?.scene;
        if (s) { s.release(); releaseHeld(s); }
        this.released.add(e.id);
      }
      if (!far) this.released.delete(e.id);
    }
    // (an entry with a time curve loads for its picture's time, held inside its span as render holds it)
    await Promise.all(near.map((e) => this.loaded.get(e.id)?.scene?.prepare(e.time ? e.time(Math.min(Math.max(t, e.start), e.end - 1e-6)) : t)));
  }

  /**
   * prepare(t), then render(t): a footage frame a scene's prepare() missed is loaded and t rendered again, from the
   * same clock (a stateful scene steps twice: the BROWSER LOG names the scene whose prepare to fix), so an exported
   * frame never shows a neighbour of the frame it asked for. Returns render's sub-frame count.
   */
  async renderReady(t: number, dt = 1 / FPS, toScreen = true, samples: number | AdaptiveSampling = 1, shutter = 0.5): Promise<number> {
    await this.prepare(t);
    const last = this.lastT;
    let n = this.render(t, dt, toScreen, samples, shutter);
    while (await settleFootage()) { this.lastT = last; n = this.render(t, dt, toScreen, samples, shutter); }
    return n;
  }

  private frameFor(e: TimelineEntry, t: number, dt: number, seeked: boolean, preroll: boolean, under: THREE.Texture | null, tin: number, tout: number): Frame {
    const beat = this.audio.beatAt(t), bar = this.audio.barAt(t);
    const pt = e.time ? e.time(t) : t;
    const f: Frame = {
      t, dt, lt: t - e.start, p: (t - e.start) / (e.end - e.start), pt, lpt: pt - e.start, start: e.start, end: e.end, seeked, preroll,
      beat, bar, beatPhase: beat - Math.floor(beat), barPhase: bar - Math.floor(bar),
      a: this.audio.sample(t), under, tin, tout, ...(e.station && this.stations ? { cam: this.stations.cam } : {}),
    };
    if (!e.time || this.ptRead.has(e.id)) return f;
    // (whether the scene moves on the curve at all: a scene reading only f.t ignores it, said once below)
    const read = () => this.ptRead.add(e.id);
    return Object.defineProperties(f, { pt: { get: () => (read(), pt), enumerable: true }, lpt: { get: () => (read(), pt - e.start), enumerable: true } });
  }

  /**
   * Render film time t. `dt` is the nominal frame step (1/fps). A non-sequential t counts as a
   * seek: stateful scenes are reset and fast-forwarded.
   *
   * Motion blur (offline export; the preview uses 1 sample): `samples` > 1 renders that many sub-frames
   * spread evenly over `shutter` x dt around t and averages them before post-processing, which gives real
   * motion blur plus temporal anti-aliasing. With an AdaptiveSampling the count is chosen per frame:
   * sub-frames are added in nested steps (4, 12, 36 … each set evenly spread over the shutter, see
   * ternaryOffsets) until the estimated remaining error is below `tol` levels. Stepped copies of a moving
   * edge shrink as 1/count, so when a step changes the frame by e, what is left is about e/2
   * (e·(1/3 + 1/9 + …)). A still frame stops at 3 x min; a whip pan goes on until its streaks are
   * continuous instead of stepped copies.
   * Returns the number of sub-frames used.
   */
  render(t: number, dt = 1 / FPS, toScreen = true, samples: number | AdaptiveSampling = 1, filmShutter = 0.5): number {
    const r = this.renderer;
    // (the shutter of the entry on screen, when it names one, else the film's: render.ts --shutter)
    const angled = this.timeline.filter((e) => !e.layer && e.shutter !== undefined && t >= e.start && t < e.end).pop();
    const shutter = angled ? Math.max(0, Math.min(2, angled.shutter! / 360)) : filmShutter;
    const seeked = this.lastT < 0 || t < this.lastT - 1e-6 || t - this.lastT > Math.max(0.25, dt * 4);
    const frame = Math.round(t * FPS);
    clearPasses(r);
    clearMarks();
    // (the strings scenes draw are traced on every exported frame: the type table and the reading time see each one's seconds)
    setTracing(CHECK_TYPE);
    // (the print plate blurs its ink over the same shutter the sub-frames span)
    SUBFRAME.shutter = shutter;
    SUBFRAME.t = t;
    this.lastT = t;
    let outTex: THREE.Texture;
    let post: PostParams = { ...DEFAULT_POST };
    let n = 1;
    if (samples === 1) {
      ({ outTex, post } = this.composite(t, dt, seeked));
      PASSES.subs = 1;
    } else {
      const adaptive = typeof samples !== 'number';
      let maxAdaptive = adaptive ? samples.max : 0;
      if (adaptive) {
        // sub-frames are rendered out of time order: fine for pure functions of t, not for scenes that integrate state
        const w = dt * shutter;
        const on = this.timeline.filter((e) => t + w / 2 >= e.start && t - w / 2 < e.end);
        const st = on.find((e) => this.loaded.get(e.id)?.scene?.stateful);
        if (st) throw new Error(`adaptive sampling needs stateless scenes; '${st.id}' is stateful (use a fixed --samples)`);
        for (const e of on) if (e.maxSamples) maxAdaptive = Math.min(maxAdaptive, e.maxSamples);
      }
      // post parameters (bloom, fades, invert, grade...) are read at one point of the shutter, 1/8 of it after t: the point
      // the look was tuned at (the third of 4 sub-frames) and one every adaptive set includes. The frame's shake, zoom and roll
      // are not: each sub-frame goes on with its own (accum), and the flash is the mean of theirs, as a shutter sees it.
      const POST_U = 0.125;
      let nearest = Infinity, flashSum = 0, subs = 0, moved = false;
      // sub-frame k at shutter offset u (-0.5..0.5), summed into `into`; `step` = the sub-frame spacing
      const sub = (k: number, u: number, into: THREE.WebGLRenderTarget, step: number) => {
        SUBFRAME.k = k;
        // (clamped at 0: before the film starts no scene is active, and frame 0 would come out half black)
        const ts = Math.max(0, t + dt * shutter * u);
        let res: ReturnType<Engine['composite']>;
        if (!this.masking) res = this.composite(ts, step, seeked && k === 0, t);
        else {
          // a scene that depth-tests its own 3D can't draw over the mask: its sub-frames are drawn unmasked
          // (and the mask written again after, since it has cleared and drawn into the scene target's depth)
          const ids = this.timeline.filter((e) => t >= e.start && t < e.end).map((e) => e.id);
          let own = ids.some((id) => this.depthEntries.has(id));
          if (!own) {
            this.depthSeen = false;
            res = this.composite(ts, step, seeked && k === 0, t);
            if (this.depthSeen) { own = true; for (const id of ids) this.depthEntries.add(id); }
          }
          if (own) {
            this.setMasking(false);
            res = this.composite(ts, step, seeked && k === 0, t);
            this.writeTileMask();
            this.setMasking(true);
          }
        }
        const pp = res!.post, shaken = !RAW && (pp.shake[0] !== 0 || pp.shake[1] !== 0 || pp.roll !== 0);
        const a = this.accum.u;
        a.src!.value = res!.outTex;
        a.zoom!.value = pp.zoom;
        a.roll!.value = RAW ? 0 : pp.roll;
        (a.shake!.value as THREE.Vector2).set(shaken ? pp.shake[0] : 0, shaken ? pp.shake[1] : 0);
        if (shaken || pp.zoom !== 1) moved = true;
        flashSum += pp.flash; subs++;
        if (passFrame()) PASSES.subs++;
        this.accum.render(r, into);
        const d = Math.abs(u - POST_U);
        if (d < nearest - 1e-9 || (d < nearest + 1e-9 && u > POST_U)) { nearest = d; post = res!.post; }
      };
      clearRT(r, this.sumRT, [0, 0, 0], 0);
      let perTile = false;
      // (each tile's error after the first set of sub-frames: 0 where the sub-frames agree)
      let firstErr: Float32Array | null = null;
      if (!adaptive) {
        n = samples;
        for (let k = 0; k < n; k++) sub(k, (k + 0.5) / n - 0.5, this.sumRT, dt / n);
      } else {
        const lg3 = (x: number) => Math.log(x / 4) / Math.log(3);
        const lo = Math.max(0, Math.round(lg3(samples.min))), hi = Math.max(lo, Math.floor(lg3(maxAdaptive) + 1e-9));
        const u = ternaryOffsets(hi);
        n = 4 * 3 ** lo;
        for (let k = 0; k < n; k++) sub(k, u[k]!, this.sumRT, dt / n);
        // (a frame whose sub-frames shake or zoom is refined whole: a tile mask is in the drawn frame's px, not the shaken one's)
        if ((samples.refine ?? 'tiles') === 'frame' || moved) {
          for (let l = lo; l < hi; l++) {
            clearRT(r, this.newRT, [0, 0, 0], 0);
            for (let k = n; k < 3 * n; k++) sub(k, u[k]!, this.newRT, dt / (3 * n));
            const err = this.sampleError(n) / 2;
            this.comp.draw(r, this.newRT.texture, this.sumRT, { mode: 'add', opacity: 1, premult: false });
            n *= 3;
            if (err < samples.tol) break;
          }
        } else {
          // Per-tile refinement: after each set, a tile goes on to the next only while it or one of its 8
          // neighbours is still at or over `tol`; a tile that stopped never restarts. Later sub-frames are
          // drawn with converged tiles masked out by the depth test (rejected before shading), only the tiles
          // still refining are added to the sums, and each tile is averaged over its own count. So every
          // tile is exactly the whole-frame sampler's frame had it stopped at that tile's count.
          const on = this.tileOn, tw = this.maxRT.width, th = this.maxRT.height, T = on.length;
          on.fill(255); // (an R8 texture: 255 reads as 1.0)
          const tileN = this.gainBuf; // count per tile, turned into the gain at the end
          tileN.fill(0);
          let live = T, refined = false;
          for (let l = lo; l < hi && live > 0; l++) {
            const masked = live < T;
            clearRT(r, this.newRT, [0, 0, 0], 0);
            if (masked) { this.writeTileMask(); this.setMasking(true); }
            for (let k = n; k < 3 * n; k++) sub(k, u[k]!, this.newRT, dt / (3 * n));
            if (masked) this.setMasking(false);
            this.sampleError(n, masked); // (fills errBuf, read per tile below)
            if (l === lo) firstErr = this.errBuf.slice();
            if (masked) this.setMasking(true);
            this.comp.draw(r, this.newRT.texture, this.sumRT, { mode: 'add', opacity: 1, premult: false });
            if (masked) this.setMasking(false);
            refined = true;
            n *= 3;
            const e = this.errBuf, next = new Uint8Array(T);
            for (let y = 0; y < th; y++) for (let x = 0; x < tw; x++) {
              const i = y * tw + x;
              if (!on[i]) continue;
              let m = 0;
              for (let yy = Math.max(0, y - 1); yy <= Math.min(th - 1, y + 1); yy++)
                for (let xx = Math.max(0, x - 1); xx <= Math.min(tw - 1, x + 1); xx++) m = Math.max(m, e[(yy * tw + xx) * 4]!);
              if (m / 2 >= samples.tol) next[i] = 255;
              else { tileN[i] = n; live--; }
            }
            on.set(next);
          }
          if (refined) {
            // tiles still refining when the sets ran out end at the last count, which is the frame's
            for (let i = 0; i < T; i++) if (on[i]) tileN[i] = n;
            perTile = tileN.some((c) => c !== n);
            if (perTile) { for (let i = 0; i < T; i++) tileN[i] = 1 / tileN[i]!; this.gainTex.needsUpdate = true; }
          }
        }
      }
      SUBFRAME.k = -1;
      if (perTile) {
        this.gainPass.u.tex!.value = this.sumRT.texture;
        this.gainPass.render(r, this.avgRT);
      } else this.comp.draw(r, this.sumRT.texture, this.avgRT, { mode: 'replace', opacity: 1 / n, premult: false });
      outTex = this.avgRT.texture;
      post = { ...post, shake: [0, 0], zoom: 1, roll: 0, flash: subs ? flashSum / subs : post.flash };
      if (!toScreen && firstErr && shutter >= STROBE_SHUTTER) this.strobeCheck(t, frame, outTex, firstErr);
    }
    this.lastSamples = n;
    this.post.render(r, outTex, this.finalRT, RAW ? { ...post, ...RAW_POST } : post, t, !RAW);
    // a still (drawn to the screen) is always checked, a video's frames every 6th (each problem is reported
    // once per word, scene and place); the type's colour is checked as post's invert leaves it
    // (only the entries on screen at the frame's own time: on a cut, sub-frames early in the shutter draw
    // the outgoing scene, whose type is not what the frame shows)
    setTracing(false);
    if (CHECK_TYPE) {
      // (two entries on screen at once are a seam or a crossfade, the two pictures mixed: an entry's type is
      // checked only while the frame is nearly all its own, so a seam's first and landing frames are measured
      // and its middle is not; frame 0 under two entries is the first one's, as composite() draws it)
      // (a layer is on screen whole over its span, never a seam's share)
      const on = this.timeline.filter((e) => t >= e.start && t < e.end);
      const live = shownEntries(on.filter((e) => !e.layer), t);
      for (const e of on) if (e.layer) live.add(e.id);
      const shown = (id: string) => !id || live.has(id);
      if (toScreen || frame % 6 === 0) checkLegibility(r, this.finalRT, t, post.invert, shown);
      // a video's frames: which key words are up on each (the render measures how long each stays), and the seconds
      // big type owns on their audited frame, one line each (render.ts gathers both into its sidecar)
      if (!toScreen) recordShown(frame, shown);
      if (!toScreen && frame % FPS === AUDITED && typeOwns(shown)) console.warn(`type-owned: ${Math.floor(frame / FPS)}`);
    }
    if (toScreen) {
      this.blit.u.src!.value = this.finalRT.texture;
      this.blit.render(r, null);
    }
    return n;
  }

  /**
   * The tiles that jumped since the frame before while their sub-frames agreed (`first`: each tile's error after
   * the first set): a mover drawn once a frame, not at each sub-frame's time, strobes. A video frame with STROBE_TILES
   * tiles or more over STROBE_JUMP (and at most half the frame: a cut, a fade or a whole-frame flash is the whole picture)
   * logs `strobe: <frame> <tiles>` for render.ts's sidecar. Checked only on the frame after the one rendered before it,
   * with the same entries on screen (a cut or a layer arriving is no mover).
   */
  private strobeCheck(t: number, frame: number, out: THREE.Texture, first: Float32Array) {
    const r = this.renderer;
    const key = this.timeline.filter((e) => t >= e.start && t < e.end).map((e) => e.id).join(',');
    const prev = this.strobePrev ??= makeRT(W, H, { depthBuffer: false });
    if (frame === this.strobeFrame + 1 && key === this.strobeKey) {
      this.errPass.u.a!.value = prev.texture;
      this.errPass.u.b!.value = out;
      this.errPass.u.invA!.value = 1;
      this.errPass.u.invB!.value = 1;
      this.errPass.render(r, this.errRT);
      this.maxPass.u.e!.value = this.errRT.texture;
      this.maxPass.render(r, this.maxRT);
      const d = this.strobeBuf ??= new Float32Array(this.errBuf.length);
      r.readRenderTargetPixels(this.maxRT, 0, 0, this.maxRT.width, this.maxRT.height, d);
      let tiles = 0;
      for (let i = 0; i < d.length; i += 4) if (d[i]! >= STROBE_JUMP && first[i]! < 1) tiles++;
      if (tiles >= STROBE_TILES && tiles <= d.length / 8) console.warn(`strobe: ${frame} ${tiles}`);
    }
    this.comp.draw(r, out, prev, { mode: 'replace', opacity: 1, premult: false });
    this.strobeFrame = frame;
    this.strobeKey = key;
  }

  /**
   * How far the displayed frame (8-bit levels, worst block) moves when the 2n sub-frames summed in newRT
   * are merged with the n summed in sumRT. Stepped copies of a fast edge differ between the two
   * interleaved sets; a converged streak does not.
   */
  private sampleError(n: number, tiles = false) {
    const r = this.renderer;
    // (with some tiles stopped, the error of those is forced to 0: their sums hold nothing new)
    const p = tiles ? this.errTilePass : this.errPass;
    p.u.a!.value = this.sumRT.texture;
    p.u.b!.value = this.newRT.texture;
    p.u.invA!.value = 1 / n;
    p.u.invB!.value = 1 / (2 * n);
    p.render(r, this.errRT);
    this.maxPass.u.e!.value = this.errRT.texture;
    this.maxPass.render(r, this.maxRT);
    r.readRenderTargetPixels(this.maxRT, 0, 0, this.maxRT.width, this.maxRT.height, this.errBuf);
    let m = 0;
    for (let i = 0; i < this.errBuf.length; i += 4) m = Math.max(m, this.errBuf[i]!);
    return m;
  }

  /**
   * Render and composite the scenes on screen into an HDR texture (no post), at time t. `dt` is the step
   * handed to scenes (the frame step, or the sub-frame spacing); `seeked` says time jumped before this call.
   * The scenes on screen are those of `frameT`, the frame's own time: a cut lands between two frames, so a
   * motion-blur sub-frame that strays across it renders its own entry held at the entry's edge, never the
   * scene on the other side of the cut (which would blend the two into a one-frame dissolve).
   * The frame is a stack: layers under (negative `layer`), the stationed entries placed in the world by the timeline
   * camera, the beat stack with its seams, layers over; each composited premultiplied over what is under it. Only the
   * beat stack and the stations merge post.
   */
  private composite(t: number, dt: number, seeked: boolean, frameT = t): { outTex: THREE.Texture; post: PostParams } {
    const r = this.renderer;

    const on = this.timeline.filter((e) => frameT >= e.start && frameT < e.end);
    const stack = on.filter((e) => !e.layer && !(e.station && this.stations)).sort((a, b) => a.start - b.start);
    const layers = on.filter((e) => e.layer).sort((a, b) => a.layer! - b.layer! || a.start - b.start);
    const placed = this.stations?.shown(frameT) ?? [];
    let post: PostParams = { ...DEFAULT_POST };
    let under: THREE.Texture | null = null;
    let outTex: THREE.Texture | null = null;
    let mixes = 0;

    stack.forEach((e, idx) => {
      const rt = this.rts[idx % this.rts.length]!;
      const prev = stack[idx - 1], next = stack[idx + 1];
      const te = Math.min(Math.max(t, e.start), e.end - 1e-6);
      const tin = prev ? Math.min(1, (te - e.start) / Math.max(1e-3, prev.end - e.start)) : 1;
      const tout = next ? Math.max(0, (te - next.start) / Math.max(1e-3, e.end - next.start)) : 0;
      // (a punch or reframe: the picture drawn whole, then scaled about its new centre; screen uv u samples it at
      // (u - 0.5) / scale + 0.5 + offset, uv y up)
      const k = e.frame?.(te);
      const punched = !!k && (Math.abs(k.scale - 1) > 1e-4 || Math.abs(k.x - 0.5) > 1e-4 || Math.abs(k.y - 0.5) > 1e-4);
      const d = this.drawEntry(e, punched ? this.punchRT : rt, t, dt, seeked, idx > 0 ? under : null, tin, tout);
      if (punched && d.scene) {
        clearRT(r, rt, [0, 0, 0]);
        this.comp.draw(r, this.punchRT.texture, rt, { scale: [1 / k!.scale, 1 / k!.scale], offset: [k!.x - 0.5, 0.5 - k!.y], premult: false });
      }
      if (!d.scene) { if (punched) clearRT(r, rt, [0.25, 0.0, 0.0]); under = rt.texture; outTex = rt.texture; return; }
      post = { ...post, ...d.ov };
      if (idx > 0 && !d.scene.handlesTransition && d.fr && inSeam(d.fr)) {
        // the entry's cut (a defocus cut unless it names one): never a crossfade
        if (!e.cut && !this.uncut.has(e.id)) {
          this.uncut.add(e.id);
          console.warn(`timeline: entry ${e.id} overlaps the one before and names no cut: a defocus cut. Name the change's transition (E(..., { cut: { mode: 'whip', angle } }) or any seam), or end the entry before at its start for a hard cut`);
        }
        const mix = this.mixRTs[mixes++ % 2]!;
        entryCut(r, d.fr, rt, mix, e.cut);
        outTex = mix.texture;
      } else outTex = rt.texture;
      under = outTex;
    });

    // the stations: each picture drawn whole, then placed where the timeline camera sees it at this sub-frame's time
    // (so a move between stations blurs as any camera move does), over a clear world
    let world: THREE.Texture | null = null;
    if (placed.length) {
      clearRT(r, this.worldRT, [0, 0, 0], 0);
      for (const e of placed) {
        const d = this.drawEntry(e, this.cardRT, t, dt, seeked, null, 1, 0);
        if (d.scene) post = { ...post, ...d.ov };
        this.comp.draw(r, this.cardRT.texture, this.worldRT, { ...this.stations!.card(t, e.station!), premult: false });
      }
      world = this.worldRT.texture;
    }

    if (layers.length || (world && outTex) || KEY !== null) {
      // z order over an opaque black frame: what no picture covers is black, as a frame with no entry is (or the alpha render's key)
      const acc = this.stackRT, k = KEY === '1' ? 1 : 0;
      clearRT(r, acc, [k, k, k]);
      const over = (tex: THREE.Texture) => this.comp.draw(r, tex, acc, { premult: false });
      const layer = (e: TimelineEntry) => { this.drawEntry(e, this.layerRT, t, dt, seeked, null, 1, 0); over(this.layerRT.texture); };
      for (const e of layers) if (e.layer! < 0) layer(e);
      if (world) over(world);
      if (outTex) over(outTex);
      for (const e of layers) if (e.layer! > 0) layer(e);
      outTex = acc.texture;
    }

    setMarkScene('');
    setMotionScene('');
    outTex ??= world;
    if (!outTex) { clearRT(r, this.rts[0]!, [0, 0, 0]); outTex = this.rts[0]!.texture; }
    return { outTex, post };
  }

  /**
   * Draws entry e into rt at sub-frame time t, held inside its span (for a stateful scene after a seek, its past
   * replayed first). Returns its scene (null when it failed to load: rt is then the red error frame), the Frame it
   * drew and its post overrides.
   */
  private drawEntry(e: TimelineEntry, rt: THREE.WebGLRenderTarget, t: number, dt: number, seeked: boolean, under: THREE.Texture | null, tin: number, tout: number): { scene: Scene | null; fr: Frame | null; ov: PostOverrides } {
    const r = this.renderer;
    const rec = this.loaded.get(e.id);
    const te = Math.min(Math.max(t, e.start), e.end - 1e-6);
    if (!rec?.scene) {
      clearRT(r, rt, [0.25, 0.0, 0.0]);
      return { scene: null, fr: null, ov: {} };
    }
    const s = rec.scene;
    STAGED.drew = false;
    // (the type this entry draws is checked, and reported, as its own; and so is the motion it logs)
    setMarkScene(e.id);
    setMotionScene(e.id, e.start, e.end);
    GROUND.none = e.params?.ground === 'none' ? rt : null;
    // (sub-frames of one frame may step back within its shutter: not a seek)
    const sceneSeeked = seeked || rec.lastT < 0 || Math.abs(te - rec.lastT) > 0.25;
    if (s.stateful && sceneSeeked) {
      s.reset();
      // (the replayed past is not on screen: its type is not checked)
      setMarking(false);
      const from = Math.max(e.start, te - s.prerollMax);
      const step = 1 / FPS;
      let first = true;
      for (let pt = from; pt < te - step * 0.5; pt += step) {
        s.render(this.frameFor(e, pt, first ? 0 : step, first, true, null, 1, 0), rt);
        first = false;
      }
      setMarking(true);
    }
    let ov: PostOverrides | void = undefined;
    let fr: Frame | null = null;
    try {
      fr = this.frameFor(e, te, sceneSeeked ? 0 : dt, sceneSeeked && !s.stateful, false, under, tin, tout);
      ov = s.render(fr, rt);
      // (a scene that cuts with a seam but called none this frame is shown whole, never an older frame)
      if (s.handlesTransition) seamLeftover(r, fr, rt, e.id);
    } catch (err) {
      GROUND.none = null;
      console.error(`scene ${e.id} render error`, err);
      // (once per scene: the export refuses a film with a scene that painted red frames)
      const msg = `[${e.id}] render error at t=${te.toFixed(3)}: ${String((err as Error)?.stack ?? err).split(/\n/).slice(0, 4).join(' | ')}`;
      if (!this.errors.some((x) => x.startsWith(`[${e.id}] render error`))) this.errors.push(msg);
      clearRT(r, rt, [0.25, 0.0, 0.0]);
    }
    GROUND.none = null;
    if (e.time && !this.ptRead.has(e.id) && !this.ptWarned.has(e.id)) {
      this.ptWarned.add(e.id);
      console.warn(`timeline: entry ${e.id} has a time curve but its scene never read f.pt or f.lpt: its picture runs on film time. Move the picture on f.pt (camera keys, Footage.at, the kit call's t)`);
    }
    rec.lastT = te;
    // (the tone curve for a scene that drew through a Stage)
    return { scene: s, fr, ov: { grainSeed: seedOf(e.id), ...(STAGED.drew ? { tone: 1 } : {}), ...(e.post ?? {}), ...(ov ?? {}) } };
  }

  /**
   * RGBA8 pixels of the last rendered frame (bottom-up rows, PW x PH), read through a pixel-pack buffer
   * and a fence instead of a blocking readPixels: several times faster in Chrome (~15 ms instead of ~40 ms at 1080p, ~150 ms at 4K).
   */
  async readPixelsAsync(buf?: Uint8Array) {
    const out = buf ?? new Uint8Array(PW * PH * 4);
    await this.renderer.readRenderTargetPixelsAsync(this.finalRT, 0, 0, PW, PH, out);
    return out;
  }

  private packs: ({ buf: WebGLBuffer; sync: WebGLSync } | undefined)[] = [];
  // the frame as packed RGB (rgb24, a quarter fewer bytes to read back and send than RGBA): texel i of a row
  // holds bytes 4i..4i+3 of the row's R,G,B stream, copied exactly (8-bit in, 8-bit out)
  private rgbRT = new THREE.WebGLRenderTarget((PW * 3) / 4, PH, { type: THREE.UnsignedByteType, depthBuffer: false, minFilter: THREE.NearestFilter, magFilter: THREE.NearestFilter });
  private rgbPass = new FSPass(/* glsl */ `
    uniform sampler2D src;
    void main() {
      ivec2 o = ivec2(gl_FragCoord.xy);
      vec4 v;
      for (int c = 0; c < 4; c++) {
        int b = o.x * 4 + c, i = b / 3, ch = b - i * 3;
        vec4 p = texelFetch(src, ivec2(i, o.y), 0);
        v[c] = ch == 0 ? p.r : ch == 1 ? p.g : p.b;
      }
      fragColor = v;
    }`, { src: { value: null } });
  /** Bytes per frame of readStart/readFinish (packed RGB, bottom-up rows). */
  static readonly RGB_BYTES = PW * PH * 3;
  /**
   * Pipelined readback of the last rendered frame as packed RGB (rgb24, bottom-up rows; the bytes of
   * readPixels() without alpha): queue the copy into pixel-pack buffer `slot` (it runs on the GPU after
   * the frame, so the next frame can be rendered at once), then collect it with readFinish(slot). Two
   * slots let frame n be collected while n+1 renders. (A fresh buffer each time, as three's readback does:
   * Chrome warns on every frame when a read-back buffer is reused, though it reads no faster.)
   */
  readStart(slot: number) {
    const r = this.renderer, gl = r.getContext() as WebGL2RenderingContext;
    const old = this.packs[slot];
    if (old) { gl.deleteSync(old.sync); gl.deleteBuffer(old.buf); } // (left by a stream that failed)
    const buf = gl.createBuffer()!;
    this.rgbPass.u.src!.value = this.finalRT.texture;
    this.rgbPass.render(r, this.rgbRT);
    r.setRenderTarget(this.rgbRT);
    gl.bindBuffer(gl.PIXEL_PACK_BUFFER, buf);
    gl.bufferData(gl.PIXEL_PACK_BUFFER, Engine.RGB_BYTES, gl.STREAM_READ);
    gl.readPixels(0, 0, this.rgbRT.width, PH, gl.RGBA, gl.UNSIGNED_BYTE, 0);
    gl.bindBuffer(gl.PIXEL_PACK_BUFFER, null);
    this.packs[slot] = { buf, sync: gl.fenceSync(gl.SYNC_GPU_COMMANDS_COMPLETE, 0)! };
    gl.flush();
  }

  /** Wait for readStart(slot)'s copy and copy it into `out` (Engine.RGB_BYTES). */
  async readFinish(slot: number, out: Uint8Array) {
    const gl = this.renderer.getContext() as WebGL2RenderingContext, p = this.packs[slot];
    if (!p) throw new Error(`readFinish: nothing queued in slot ${slot}`);
    // (a sync object's status only changes between tasks: yield to the event loop between polls)
    for (;;) {
      const s = gl.clientWaitSync(p.sync, 0, 0);
      if (s === gl.ALREADY_SIGNALED || s === gl.CONDITION_SATISFIED) break;
      if (s === gl.WAIT_FAILED) throw new Error('readFinish: fence wait failed');
      await yieldTask();
    }
    this.packs[slot] = undefined;
    gl.deleteSync(p.sync);
    gl.bindBuffer(gl.PIXEL_PACK_BUFFER, p.buf);
    gl.getBufferSubData(gl.PIXEL_PACK_BUFFER, 0, out);
    gl.bindBuffer(gl.PIXEL_PACK_BUFFER, null);
    gl.deleteBuffer(p.buf);
    return out;
  }
}
