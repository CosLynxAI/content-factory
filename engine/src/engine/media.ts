// Real material in the engine: photos, page captures and footage drawn into the HDR frame with a
// grade, a camera (push-in, pan, a crop region) and an honest size limit. Everything goes through
// the same post as the rest of the film (bloom on what is truly bright, grain, vignette), so footage
// from different sources looks shot by one camera.
//
//   const photo = await loadImage('media/post-photo1.jpg');              // in init()
//   const clip = await Footage.load('media/scout-2a');                  // frames from ffmpeg, in init()
//   prepare(t) { return clip.prepare(t - this.ctx.start); }             // load the frames render needs
//   drawMedia(r, out, clip.at(f.lt), { zoom: 1 + 0.06 * f.p, grade });  // cover the frame, push in
//   band(r, out, clip.at(f.lt), { y: 760, grade });                      // a landscape clip, sharp, over a blurred copy
//   const [x, y] = toScreen(photo, view, [sx, sy]);                      // where a source pixel lands (to highlight it)
//   const tag = await loadFollow('media/clip-2a');                       // a point the lift gate followed (--follow), in init()
//   label(c, 'USB-C', x, y, t, t0, { track: { follow: tag, m: clip.at(f.lt), view, ct: f.lt } });   // the label rides it
//   const cam = await loadCamera('media/clip-2a');                       // the clip's camera the lift gate solved (--camera)
//   solvedCamera(stage, cam, f.lt, { m: clip.at(f.lt), view });          // the Stage turns and zooms with the footage
import * as THREE from 'three';
import { FSPass, W, H, SUBFRAME, setBlend, FROZEN_CANVASES, makeRT } from './gl';
import { clamp, EASE } from './util';
import { notePicture } from './legible';
import { FPS } from '../format';
import { logMotion, motionScene, motionSpan } from './motionlog';

export interface Media {
  tex: THREE.Texture;
  /** Source size in px. */
  w: number;
  h: number;
  /** Where it came from (for the size warning). */
  name: string;
  /** A page or post capture's parts, measured in the page (its `<name>.boxes.json`, read by loadImage); absent for any other picture. */
  boxes?: CaptureBox[];
  /** Footage.at(ct, { blend: true }): the next frame and its share `k` (0..1), mixed in by drawMedia (and band, inset). */
  next?: { tex: THREE.Texture; k: number };
}

/**
 * What the film shows of its real material, for render.ts's sidecar (`media`): a file a scene loads is `loaded`;
 * one a draw helper (drawMedia and with it band and inset, engraveMedia, drawLook, MediaPlane, mediaCanvas) puts on screen is
 * `drawn` at that whole second. One BROWSER LOG line each, once; a scene's own drawImage of a loaded file stays `loaded`.
 */
const mediaLogged = new Set<string>();
// shortcut: files and footage folders under media/ and footage/ only; upgrade when a scene loads from elsewhere
const mediaFile = (name: string) => /^(?:media|footage)\//.test(name);
/** @internal */
export function markLoaded(name: string) {
  const line = `media-loaded: ${name}`;
  if (mediaFile(name) && !mediaLogged.has(line)) { mediaLogged.add(line); console.warn(line); }
}
/** @internal */
export function markDrawn(m: Media) {
  if (!mediaFile(m.name) || !Number.isFinite(SUBFRAME.t)) return;
  const line = `media-drawn: ${Math.floor(SUBFRAME.t)} ${m.name}`;
  if (!mediaLogged.has(line)) { mediaLogged.add(line); console.warn(line); }
}

/**
 * The grids a frame shows: drawMedia's rects of one frame (its first sub-frame), read when the next frame starts. GRID_MIN
 * or more cells of one size (each side within GRID_SIZE of the cells' median) in 2 rows and 2 columns, or GRID_MIN in one line, are a
 * grid or contact sheet: `media-grid: <second> <cells> <pieces>` (pieces: its distinct files), once a line. A cell drawn twice at one
 * place (a cross-fade) is one cell.
 */
const GRID_MIN = 4, GRID_SIZE = 0.25;
let gridFrame = NaN;
let gridRects: { name: string; rect: [number, number, number, number] }[] = [];
function gridOf(list: typeof gridRects): { cells: number; pieces: number } | null {
  // (a cell is under 60% of the frame each way and over 2% of its width: never a full-frame ground or a speck)
  const fit = list.filter(({ rect: [, , w, h] }) => w > 0.02 * W && w < 0.6 * W && h < 0.6 * H && h > 0.02 * W);
  if (fit.length < GRID_MIN) return null;
  const med = (k: 2 | 3) => fit.map((x) => x.rect[k]).sort((a, b) => a - b)[fit.length >> 1]!;
  const mw = med(2), mh = med(3);
  const cells: typeof gridRects = [];
  for (const x of fit.filter(({ rect: [, , w, h] }) => Math.abs(w - mw) <= GRID_SIZE * mw && Math.abs(h - mh) <= GRID_SIZE * mh)) {
    if (!cells.some((c) => Math.abs(c.rect[0] - x.rect[0]) < 2 && Math.abs(c.rect[1] - x.rect[1]) < 2)) cells.push(x);
  }
  if (cells.length < GRID_MIN) return null;
  const lines = (k: 0 | 1, span: number) => {
    const at = cells.map((c) => c.rect[k] + c.rect[k + 2] / 2).sort((a, b) => a - b);
    return at.filter((v, i) => i === 0 || v - at[i - 1]! > span / 2).length;
  };
  const cols = lines(0, mw), rows = lines(1, mh);
  if (!((rows >= 2 && cols >= 2) || rows >= GRID_MIN || cols >= GRID_MIN)) return null;
  return { cells: cells.length, pieces: new Set(fit.filter((x) => cells.some((c) => Math.abs(c.rect[0] - x.rect[0]) < 2 && Math.abs(c.rect[1] - x.rect[1]) < 2)).map((x) => x.name)).size };
}
function noteGridDraw(m: Media, rect: [number, number, number, number]) {
  if (SUBFRAME.k > 0 || !Number.isFinite(SUBFRAME.t)) return;
  const frame = Math.round(SUBFRAME.t * FPS);
  if (frame !== gridFrame) {
    // shortcut: a frame is read when the next one draws media, so a grid on a render's very last frame alone goes unlogged
    const g = gridRects.length ? gridOf(gridRects) : null;
    if (g) {
      const line = `media-grid: ${Math.floor(gridFrame / FPS)} ${g.cells} ${g.pieces}`;
      if (!mediaLogged.has(line)) { mediaLogged.add(line); console.warn(line); }
    }
    gridFrame = frame; gridRects = [];
  }
  gridRects.push({ name: m.name, rect });
  // (where each picture sits, once a second: the type collision check reads a logo's or a capture's box from it)
  const sec = Math.floor(SUBFRAME.t), key = `media-box: ${sec} ${m.name}`;
  if (!mediaLogged.has(key)) { mediaLogged.add(key); console.warn(`media-box: ${sec} ${rect.map((v) => Math.round(v)).join(' ')} ${m.name}`); }
}

/**
 * One part of a page or post capture as the factory measured it in the page (lib/captureBrowser.js writes them,
 * top to bottom, to `<name>.boxes.json` beside the image): its tag, its role ('text' | 'heading' | 'button' |
 * 'input' | 'image' | 'icon' | 'row' | 'card'), its words (up to 80 characters), its box [x, y, w, h] in the
 * capture's own px (a text's or heading's box is its letters') and `bg`, its own ground laid over the page's
 * ('#rrggbb'): the colour a knock-out of it is painted in.
 */
export interface CaptureBox { tag: string; role: string; text: string; box: [number, number, number, number]; bg: string }

// The file names of each public/ folder, asked once a page (Vite's /__list): a photo's missing map is never fetched,
// so it never puts a 404 in the browser log the agent reads.
const listed = new Map<string, Promise<string[]>>();
const filesIn = (dir: string) => {
  if (!listed.has(dir)) listed.set(dir, fetch(`/__list?dir=${encodeURIComponent(dir)}`).then((r) => (r.ok ? r.json() : [])).catch(() => []));
  return listed.get(dir)!;
};

/** A capture's parts from `<name>.boxes.json` beside it, or undefined (a photo, a still: no such file). */
async function captureBoxes(url: string): Promise<CaptureBox[] | undefined> {
  try {
    const file = url.replace(/^\//, '').replace(/\.[^./]+$/, '') + '.boxes.json';
    const slash = file.lastIndexOf('/');
    if (!(await filesIn(file.slice(0, Math.max(0, slash)))).includes(file.slice(slash + 1))) return undefined;
    const r = await fetch(file);
    // (Vite answers a missing file with its index page and a 200: the content type tells them apart)
    if (!r.ok || !(r.headers.get('content-type') ?? '').includes('json')) return undefined;
    const list = await r.json();
    return Array.isArray(list) ? list.filter((b) => b && Array.isArray(b.box) && b.box.length === 4 && b.box.every(Number.isFinite) && typeof b.text === 'string' && typeof b.role === 'string' && typeof b.bg === 'string') : undefined;
  } catch {
    return undefined;
  }
}

/** A linear-light grade: the same one on every clip and photo of a piece makes them one film. */
export interface Grade {
  /** Multiplies the light (1 = as shot). */
  exposure?: number;
  /** Contrast around mid grey (1 = as shot, 1.15 = punchier, 0.85 = flatter). */
  contrast?: number;
  /** Raises the blacks toward this linear level (0 = none, 0.01 = a faded print). */
  lift?: number;
  /** Saturation (1 = as shot, 0 = monochrome). */
  sat?: number;
  /** Linear RGB the image is pulled toward (e.g. LIN.ash), and how far (0..1). */
  tint?: [number, number, number];
  tintAmt?: number;
}

export interface View {
  /** Destination in logical px: [x, y, w, h], top-left origin. Default: the whole frame. */
  rect?: [number, number, number, number];
  /** 'cover' fills the rect (cropping), 'contain' fits the whole source inside it. */
  fit?: 'cover' | 'contain';
  /** Source region to frame, in source px [x, y, w, h] (top-left origin). Default: the whole source. */
  crop?: [number, number, number, number];
  /** 1 = the region fitted; > 1 pushes in. */
  zoom?: number;
  /** The source point (px) at the rect's centre; clamped so a cover never shows past the source's edge. */
  focus?: [number, number];
  grade?: Grade;
  opacity?: number;
  /**
   * 0 = sharp; N > 0 softens by about 2^N screen px, whatever the source's size (a mip level, deeper by
   * how far the source is shrunk): 1.6-2.6 is a rack focus's 3-6 px, 5 a backdrop.
   */
  blur?: number;
  /**
   * A lens read from the picture's depth map (the lift gate's <name>.depth.png, near white, loadImage): each point
   * blurred by `size` screen px times its depth's distance from `focus` (0..1, the depth held sharp), so a photo racks
   * focus as a lens would; an element integrated onto it (`on`) takes the blur of the depth at its foot.
   */
  lens?: Lens;
  /** Rounded corners in logical px. */
  radius?: number;
  /**
   * Turns the placed picture about its rect's centre (radians, y down: clockwise), as a Cam2D's roll turns a sheet:
   * `cam.place(t, rect, depth)` gives the rect and the turn of a picture laid on its sheet. toScreen turns with it;
   * clip shapes and masks stay in screen px.
   */
  turn?: number;
  /** A mask the picture is drawn through, in screen px, over its rect (Clip). */
  clip?: Clip;
  /**
   * How it lands on what is there: 'normal' (alpha over, the default), 'screen' or 'add' (a light leak, a flare,
   * sparks or dust shot on black: its black drops out), 'multiply' (grain, paper, a shadow shot on white: its white drops out).
   * Each keeps true alpha over a clear or part-clear target (drawMedia).
   */
  blend?: 'normal' | 'screen' | 'add' | 'multiply';
  /** A colour look from a .cube file (loadLut), after the grade; `lutMix` how much of it (default 1). */
  lut?: Lut;
  lutMix?: number;
  /** The picture this sits on (integrate): set it and the element is matched, wrapped, shadowed and defringed into it. */
  on?: Plate;
}

/** View.lens: the depth map, the depth held sharp (0..1) and the blur, px, a full depth away from it. */
export interface Lens { depth: Media; focus: number; size: number }

/** A 3D colour lookup table (a .cube grade), read by loadLut; `lo` and `hi` its input domain (DOMAIN_MIN/MAX, [0, 0, 0] and [1, 1, 1] unless the file sets them). */
export interface Lut { name: string; size: number; tex: THREE.Data3DTexture; lo: [number, number, number]; hi: [number, number, number] }

/** Reads an Adobe/Resolve .cube 3D LUT (sRGB in, sRGB out, as footage LUTs are made) for View.lut. */
export async function loadLut(url: string): Promise<Lut> {
  const r = await fetch(url);
  if (!r.ok) throw new Error(`lut ${url}: ${r.status}`);
  return parseCube(await r.text(), url);
}

/** A LUT's input domain as the shader takes it: its start and its length per channel (0..1 with none). @internal */
export function lutDomain(l?: Lut | null): { lo: [number, number, number]; span: [number, number, number] } {
  return l ? { lo: l.lo, span: [l.hi[0] - l.lo[0], l.hi[1] - l.lo[1], l.hi[2] - l.lo[2]] } : { lo: [0, 0, 0], span: [1, 1, 1] };
}

/** @internal */
export function parseCube(text: string, name = 'lut'): Lut {
  let size = 0, lo = [0, 0, 0], hi = [1, 1, 1];
  const vals: number[] = [];
  for (const raw of text.split(/\r?\n/)) {
    const s = raw.trim();
    if (!s || s.startsWith('#')) continue;
    const [k, ...rest] = s.split(/\s+/);
    if (k === 'LUT_3D_SIZE') size = +rest[0]!;
    else if (k === 'LUT_1D_SIZE') throw new Error(`lut ${name}: a 1D LUT; only 3D .cube files are read`);
    else if (k === 'DOMAIN_MIN') lo = rest.map(Number);
    else if (k === 'DOMAIN_MAX') hi = rest.map(Number);
    else if (/^[-+.\d]/.test(k!)) vals.push(+k!, +rest[0]!, +rest[1]!);
  }
  if (size < 2 || vals.length !== size ** 3 * 3 || vals.some((v) => !Number.isFinite(v))) throw new Error(`lut ${name}: expected ${size ** 3} rows of 3 numbers for LUT_3D_SIZE ${size}, read ${vals.length / 3}`);
  if (lo.length !== 3 || hi.length !== 3 || !lo.every(Number.isFinite) || !hi.every(Number.isFinite) || lo.some((v, c) => hi[c]! <= v)) throw new Error(`lut ${name}: DOMAIN_MIN and DOMAIN_MAX must be 3 numbers each, the max above the min`);
  // (red runs fastest, then green, then blue: a 3D texture's x, y, z; half floats keep the shadows smooth under linear filtering;
  // the outputs as the file gives them: the domain is the INPUT's range, which the shader maps onto the table)
  const data = new Uint16Array(size ** 3 * 4);
  for (let i = 0; i < size ** 3; i++) {
    for (let c = 0; c < 3; c++) data[i * 4 + c] = THREE.DataUtils.toHalfFloat(vals[i * 3 + c]!);
    data[i * 4 + 3] = THREE.DataUtils.toHalfFloat(1);
  }
  const tex = new THREE.Data3DTexture(data, size, size, size);
  tex.type = THREE.HalfFloatType;
  tex.format = THREE.RGBAFormat;
  tex.minFilter = tex.magFilter = THREE.LinearFilter;
  tex.wrapS = tex.wrapT = tex.wrapR = THREE.ClampToEdgeWrapping;
  tex.unpackAlignment = 1;
  tex.needsUpdate = true;
  return { name, size, tex, lo: lo as [number, number, number], hi: hi as [number, number, number] };
}

/**
 * A mask for drawMedia in screen px: `circle` [cx, cy, r] (a lens, an iris on one photo), `box` [x, y, w, h]
 * with `radius` (a window, a strip), `edge` [x, y, angle] (a half-plane: the side of the line through x, y
 * that `angle` points to, radians: 0 keeps what lies right of it, PI left, PI / 2 below: a before/after
 * divider), `mask` (a texture whose alpha is the mask: a Layer2D's, with key words or any path filled on
 * it, so footage plays inside the letters) or `matte` (a texture laid on the picture itself, its alpha keeps: a
 * clip's subject from the lift gate, Matte.at(ct), so the cut rides the picture's View wherever it is drawn; its
 * colour, the subject's own at its soft edge, is drawn there in place of the picture's, so the old ground's spill
 * never lands on a new one).
 * `feather` softens its edge over that many px (default 1: anti-aliased); `invert` draws the picture outside it
 * instead (a hole: an x-ray torch, a scanner band; with a matte, the picture without its subject).
 */
export interface Clip {
  circle?: [number, number, number];
  box?: [number, number, number, number];
  radius?: number;
  edge?: [number, number, number];
  mask?: THREE.Texture;
  matte?: THREE.Texture;
  feather?: number;
  invert?: boolean;
}

/** How far a source may be enlarged before it turns soft: past this the engine warns (BROWSER LOG). @internal */
export const MAX_UPSCALE = 1.5;

function texFrom(b: ImageBitmap): THREE.Texture {
  const tex = new THREE.Texture(b as unknown as HTMLImageElement);
  // raw bytes: the shaders un-premultiply, then linearise (an sRGB texture would linearise c*a, darkening soft edges)
  tex.colorSpace = THREE.NoColorSpace;
  tex.flipY = false; // decoded flipped (imageOrientation: 'flipY'): uv y up, as GL expects
  tex.generateMipmaps = true; // sharp when shown smaller, and the soft blur reads lower levels
  tex.minFilter = THREE.LinearMipmapLinearFilter;
  tex.magFilter = THREE.LinearFilter;
  tex.anisotropy = 8;
  tex.needsUpdate = true;
  // The decoded pixels live on the GPU once uploaded: free the bitmap then (a 4K frame is 33 MB, and
  // Chrome does not collect bitmap memory on its own), its light read first (a 64 px grid, a fraction of a
  // millisecond) so lumaUnder still answers for it after: label() sizes its plate over a picture with it.
  tex.onUpdate = () => { lumaOf(tex); b.close(); tex.onUpdate = null; };
  return tex;
}

/** Frees a media texture: its GPU copy, its bitmap if it was never uploaded, and its upright canvas copy. */
function freeTex(tex: THREE.Texture) {
  tex.dispose();
  const img = tex.image as ImageBitmap | null;
  if (img && typeof img.close === 'function') img.close();
  // (a canvas's backing store waits for the garbage collector unless sized to nothing: a clip's frames pile up)
  const cv = canvases.get(tex);
  if (cv) { cv.width = cv.height = 0; canvases.delete(tex); }
}

/** The media bytes this page has fetched: a fetch that fails says how much came before it. */
let fetchedFiles = 0, fetchedBytes = 0;

async function bitmap(url: string) {
  const failed = (why: string) => new Error(`media public/${url} could not be fetched (${why}) after ${fetchedFiles} media files (${(fetchedBytes / 1e9).toFixed(2)} GB) this page`);
  const r = await fetch(url).catch((e) => { throw failed((e as Error).message); });
  // (Vite answers a missing file with its index page and a 200: the content type tells them apart)
  const type = r.headers.get('content-type') || '';
  if (!r.ok || /text\/html/i.test(type)) throw new Error(`media not found: public/${url} (HTTP ${r.status}, ${type || 'no content type'})`);
  // Read whole, then made a Blob: Chrome keeps every response.blob() in its blob storage, never freed in a
  // page, and past about 2 GB (a long footage render) every fetch fails with "Failed to fetch".
  const buf = await r.arrayBuffer().catch((e) => { throw failed((e as Error).message); });
  fetchedFiles++; fetchedBytes += buf.byteLength;
  const blob = new Blob([buf], { type });
  // Premultiplied, so the filtering of a transparent cut-out (the post, a page) never pulls the black
  // of its transparent pixels into its edges; the shaders divide it back out before the grade.
  return /svg/i.test(type) || /\.svg(\?|$)/i.test(url) ? svgBitmap(blob) : createImageBitmap(blob, { imageOrientation: 'flipY', premultiplyAlpha: 'premultiply' });
}

/**
 * An SVG (a brand's mark), decoded through an <img>: createImageBitmap refuses a blob of one. Drawn at 1024 px on its long side
 * (its viewBox's shape), so a mark drawn at 48 units stays sharp where it is set large.
 */
async function svgBitmap(blob: Blob) {
  const text = await blob.text();
  const vb = /viewBox\s*=\s*["']\s*[-\d.e]+[\s,]+[-\d.e]+[\s,]+([\d.e]+)[\s,]+([\d.e]+)/i.exec(text);
  const ratio = vb && Number(vb[1]) > 0 && Number(vb[2]) > 0 ? Number(vb[1]) / Number(vb[2]) : 1;
  const [w, h] = ratio >= 1 ? [1024, Math.max(1, Math.round(1024 / ratio))] : [Math.max(1, Math.round(1024 * ratio)), 1024];
  const sized = text.replace(/<svg\b([^>]*)>/i, (_, a: string) => `<svg${a.replace(/\s(?:width|height)\s*=\s*("[^"]*"|'[^']*')/gi, '')} width="${w}" height="${h}">`);
  const url = URL.createObjectURL(new Blob([sized], { type: 'image/svg+xml' }));
  try {
    const img = new Image();
    img.src = url;
    await img.decode();
    const cv = document.createElement('canvas');
    cv.width = w; cv.height = h;
    cv.getContext('2d')!.drawImage(img, 0, 0, w, h);
    return await createImageBitmap(cv, { imageOrientation: 'flipY', premultiplyAlpha: 'premultiply' });
  } finally { URL.revokeObjectURL(url); }
}

/** The pictures loaded with an upright Canvas2D copy (loadImage's `canvas`), by texture. */
const canvases = new WeakMap<THREE.Texture, HTMLCanvasElement>();

/** A bitmap decoded flipped for GL, drawn upright on a canvas of its own. */
function uprightCanvas(b: ImageBitmap) {
  const cv = document.createElement('canvas');
  cv.width = b.width; cv.height = b.height;
  const c = cv.getContext('2d')!;
  c.translate(0, b.height); c.scale(1, -1);
  c.drawImage(b, 0, 0);
  return cv;
}

/**
 * A photo, page capture or the source post (a transparent PNG) from public/. `canvas: true` also keeps an
 * upright copy for Canvas2D (mediaCanvas): the GL texture's bitmap is decoded flipped and freed once uploaded.
 * A capture's parts come with it (`boxes`, from its `<name>.boxes.json` when it has one).
 */
export async function loadImage(url: string, o: { canvas?: boolean } = {}): Promise<Media> {
  const [b, boxes] = await Promise.all([bitmap(url), captureBoxes(url)]);
  const copy = o.canvas ? uprightCanvas(b) : null;
  const m: Media = { tex: texFrom(b), w: b.width, h: b.height, name: url, ...(boxes ? { boxes } : {}) };
  if (copy) { canvases.set(m.tex, copy); FROZEN_CANVASES.add(copy); }
  markLoaded(url);
  return m;
}

/**
 * The picture as an upright canvas for Canvas2D's drawImage, in source px (load it with loadImage(url,
 * { canvas: true })): for what a GL clip cannot do, such as a card turned about its axis, a page shredded into
 * strips or a picture inside a path. Canvas2D draws it without the grade, and without motion blur: keep it
 * for short moves. A clip's frames are GL only: to put footage in letters, draw the letters on a Layer2D and
 * give drawMedia its texture as `clip: { mask }`.
 */
export function mediaCanvas(m: Media): HTMLCanvasElement {
  markDrawn(m);
  const cv = canvases.get(m.tex);
  if (!cv) throw new Error(`mediaCanvas: ${m.name} was loaded without its canvas (loadImage(url, { canvas: true }), Footage.load(dir, { canvas: true }), targetMedia(..., { canvas: true }))`);
  return cv;
}

/**
 * A canvas as media drawMedia can draw (premultiplied, mipmapped, as loadImage's are), its canvas kept for
 * mediaCanvas: any Canvas2D kit's picture (a Layer2D's canvas, a cel, a relook) into every Media kit. Built in
 * init, once; the canvas's pixels are uploaded when it is first drawn.
 */
export async function canvasMedia(cv: HTMLCanvasElement, name = 'canvas'): Promise<Media> {
  const tex = texFrom(await createImageBitmap(cv, { imageOrientation: 'flipY', premultiplyAlpha: 'premultiply' }));
  canvases.set(tex, cv);
  return { tex, w: cv.width, h: cv.height, name };
}

/** Each source's 8-bit copy (targetMedia), made once a source. */
const encoded = new WeakMap<THREE.Texture, THREE.WebGLRenderTarget>();
let encodePass: FSPass | null = null, renders = 0;

/**
 * Another kit's render as Media, in render() and every frame: `src` is a render target's texture (a nested scene's,
 * Inner.render's, a Stage's, f.under: linear HDR, premultiplied) or a Layer2D's texture (sRGB, straight). It is
 * encoded as a Media is (sRGB, premultiplied, 8-bit, mipmapped), so drawMedia, band, inset, engraveMedia, drawLook,
 * a MediaPlane and a seam's clipCut take it with every View (a crop, a push, a blur, a grade, a clip). Light past 1
 * clips (the post's tone curve is for lit 3D only). `canvas: true` also reads it back into a canvas for
 * mediaCanvas (the Canvas2D kits: asciiPicture, cutParts, printOf, Homing): a few ms at 1080x1920, so once a
 * frame at most. A new Media each call (a per-Media cache sees each frame as its own); its texture is the
 * source's one copy, overwritten by the next call.
 */
export function targetMedia(r: THREE.WebGLRenderer, src: THREE.Texture, o: { name?: string; canvas?: boolean } = {}): Media {
  const img = src.image as { width: number; height: number };
  const w = img.width, h = img.height;
  let rt = encoded.get(src);
  if (!rt || rt.width !== w || rt.height !== h) {
    rt?.dispose();
    rt = new THREE.WebGLRenderTarget(w, h, { type: THREE.UnsignedByteType, format: THREE.RGBAFormat, depthBuffer: false, generateMipmaps: true, minFilter: THREE.LinearMipmapLinearFilter, magFilter: THREE.LinearFilter });
    // (raw bytes, as texFrom's: drawMedia un-premultiplies, then linearises)
    rt.texture.colorSpace = THREE.NoColorSpace;
    // (a name of its own: drawLook keeps its state by name)
    rt.texture.name = `render ${++renders}`;
    encoded.set(src, rt);
  }
  encodePass ??= new FSPass(/* glsl */ `
    uniform sampler2D src; uniform bool straight;
    void main() {
      vec4 c = texture(src, vUv);
      float a = clamp(c.a, 0.0, 1.0);
      vec3 s = toSRGB(clamp(straight ? c.rgb : c.rgb / max(c.a, 1e-4), 0.0, 1.0));
      fragColor = vec4(s * a, a);
    }`, { src: { value: null }, straight: { value: false } });
  encodePass.u.src!.value = src;
  // (a canvas texture is a Layer2D's: straight alpha, decoded from sRGB by the sampler)
  encodePass.u.straight!.value = src instanceof THREE.CanvasTexture;
  encodePass.render(r, rt);
  const m: Media = { tex: rt.texture, w, h, name: o.name ?? rt.texture.name };
  if (o.canvas) {
    const px = new Uint8Array(w * h * 4);
    r.readRenderTargetPixels(rt, 0, 0, w, h, px);
    const cv = document.createElement('canvas');
    cv.width = w; cv.height = h;
    cv.getContext('2d')!.putImageData(new ImageData(uprightStraight(px, w, h), w, h), 0, 0);
    canvases.set(m.tex, cv);
    FROZEN_CANVASES.add(cv);
  }
  return m;
}

/** GL's read-back pixels (rows bottom-up, premultiplied) as a canvas's (top-down, straight alpha). @internal */
export function uprightStraight(px: Uint8Array, w: number, h: number): Uint8ClampedArray<ArrayBuffer> {
  const out = new Uint8ClampedArray(w * h * 4);
  for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) {
    const i = ((h - 1 - y) * w + x) * 4, j = (y * w + x) * 4, a = px[i + 3]!;
    const k = a ? 255 / a : 0;
    out[j] = px[i]! * k; out[j + 1] = px[i + 1]! * k; out[j + 2] = px[i + 2]! * k; out[j + 3] = a;
  }
  return out;
}

/**
 * A clip as a frame sequence in public/<dir>, cut with ffmpeg at its own rate (ENGINE.md 7: the ffmpeg gate writes the
 * rate in an fps.txt beside the frames, which load() reads; a sequence without one is taken at the film's rate):
 *   ffguard ffmpeg -ss 1.5 -t 3 -i footage/scout-2.mp4 -vf "scale=-2:'min(ih,1920)'" -q:v 2 public/media/scout-2a/%04d.jpg
 * Frame k shows at clip time k / fps: deterministic, and never out of step with the voice. Each motion-blur sub-frame
 * shows the frame of its own moment, so a 24 fps clip in a 30 fps film averages its frames instead of doubling one in
 * five, and a 120 fps sequence (a HyperFrames beat's, a clip slowed by minterpolate) blurs its moves. A rate under 24
 * plays as a slide show: load() says so unless the scene asks for that cadence ({ cadence: true }).
 * prepare() must be given exactly the clip time(s) render passes to at(): the export reports the first
 * frame it was not given (BROWSER LOG), loads it and renders the frame again (Engine.renderReady), so a film never
 * shows a neighbour; the preview shows the neighbour while the frame loads, and says so on its info line.
 */
export class Footage {
  w = 0;
  h = 0;
  private files: string[] = [];
  /** Each loaded frame's Media, one object a frame: a cache kept per Media (a print, a relook, parts) holds per frame. */
  private cache = new Map<number, Media>();
  private pending = new Map<number, Promise<void>>();
  private warned = false;
  /** Warned that a shot runs past the clip's end (once a clip). */
  private frozen = false;
  private generation = 0;
  /** A vault transition clip's peak (its cover.json, the vault's measure): the clip second it covers the frame most; NaN unknown. */
  peak = NaN;
  private static readonly EXPORT = typeof location !== 'undefined' && new URLSearchParams(location.search).has('export');

  private constructor(public dir: string, public fps: number, private canvas: boolean) {}

  /**
   * `fps` overrides the sequence's own rate; `canvas: true` keeps an upright copy of every prepared frame for
   * mediaCanvas, so the Canvas2D kits (asciiPicture, printOf, cutParts, Homing, drawLook's tracker) read a clip
   * as they read a photo, frame by frame; `cadence: true` says a rate under 24 fps is the look (a stop-motion, a
   * screen recording's own steps), so load() does not report it.
   */
  static async load(dir: string, o: { fps?: number; canvas?: boolean; cadence?: boolean } = {}): Promise<Footage> {
    const d = dir.replace(/\/$/, '');
    // (the engine sets the entry being loaded only for init's synchronous part: taken before the first await)
    const scene = motionScene(), at = motionSpan()?.[0] ?? 0;
    const list = (await (await fetch(`/__list?dir=${encodeURIComponent(d)}`)).json()) as string[];
    const own = list.includes('fps.txt') ? Number(await (await fetch(`${d}/fps.txt`)).text()) : NaN;
    const f = new Footage(d, o.fps ?? (own > 0 ? own : FPS), !!o.canvas);
    if (f.fps < 24 && !o.cadence) {
      // (a line for the BROWSER LOG, and an event for the sidecar the film check turns into a note)
      console.warn(`footage ${d}: plays at ${f.fps} fps, a slide show in a ${FPS} fps film: cut it at its own rate (ENGINE.md 7), or pass { cadence: true } when the steps are the look`);
      logMotion({ k: 'cadence', t: at, fps: f.fps, dir: d, scene });
    }
    if (list.includes('cover.json')) { try { f.peak = Number(((await (await fetch(`${d}/cover.json`)).json()) as { peak: number }).peak); } catch { /* swapped mid-clip */ } }
    f.files = list.filter((x) => /\.(jpe?g|png|webp)$/i.test(x));
    if (!f.files.length) throw new Error(`no frames in public/${f.dir} (cut them with ffmpeg first)`);
    // A HyperFrames beat's GSAP tweens (lib/util/hfguard.js writes tweens.json beside its frames) are its scene's motion: each is an
    // entrance at the entry's start plus its own seconds (the beat plays from there), so the sound spotting hears the beat's moves.
    if (list.includes('tweens.json')) {
      try {
        const tweens = (await (await fetch(`${d}/tweens.json`)).json()) as { start: number; end: number; what: string; how: string }[];
        for (const w of tweens) logMotion({ k: 'enter', what: 'beat', how: w.how, t0: at + w.start, t1: at + w.end, t: at + w.end, via: w.what, scene });
        // a join inside the beat: the registry's templates tween its scene wrappers (#el-<scene>) together, logged as one seam
        const joins = new Map<number, typeof tweens>();
        for (const w of tweens) if (w.what.startsWith('#el-')) joins.set(w.start, [...(joins.get(w.start) ?? []), w]);
        for (const [s0, ws] of joins) {
          const t1 = Math.max(...ws.map((w) => w.end)), mid = at + (s0 + t1) / 2;
          logMotion({ k: 'seam', kind: `hf-${ws[0]!.how}`, t: mid, t0: at + s0, t1: at + t1, swap: mid, dir: 'none', via: 'hyperframes', scene });
        }
      } catch { /* the beat's moves are heard from its pixels */ }
    }
    // Its CUES (cues.json beside its frames, as hfguard read them off the page): the named moments picture and sound share,
    // each at the entry's start plus its page second (lib/sfx.js names it `<scene>.<name>`: a sound's {"cue"} anchor).
    if (list.includes('cues.json')) {
      try {
        const cues = (await (await fetch(`${d}/cues.json`)).json()) as Record<string, number>;
        for (const [name, s] of Object.entries(cues)) logMotion({ k: 'cue', name, t: at + s, scene });
      } catch { /* a beat with no cues: its sounds anchor to words, beats or shots */ }
    }
    await f.ensure(0);
    markLoaded(d);
    return f;
  }

  get frames() { return this.files.length; }
  get seconds() { return this.files.length / this.fps; }
  /** The file of the frame at clip time ct. */
  url(ct: number, loop = false) { return `${this.dir}/${this.files[this.index(ct, loop)]}`; }

  /** Frame index at clip time ct (s), held on the last frame (or looped). */
  index(ct: number, loop = false) {
    const n = this.files.length;
    const k = Math.round(ct * this.fps);
    return loop ? ((k % n) + n) % n : Math.max(0, Math.min(n - 1, k));
  }

  private ensure(i: number): Promise<void> {
    if (this.cache.has(i)) return Promise.resolve();
    let p = this.pending.get(i);
    if (!p) {
      const gen = this.generation;
      p = bitmap(`${this.dir}/${this.files[i]}`).then(
        (b) => {
          if (!this.w) { this.w = b.width; this.h = b.height; }
          this.pending.delete(i);
          // released while it loaded: the frame is not wanted any more (frame 0 always is)
          if (gen !== this.generation && i !== 0) { b.close(); return; }
          // (the upright copy drawn before the upload frees the bitmap)
          const cv = this.canvas ? uprightCanvas(b) : null, m: Media = { tex: texFrom(b), w: b.width, h: b.height, name: this.dir };
          if (cv) { canvases.set(m.tex, cv); FROZEN_CANVASES.add(cv); }
          this.cache.set(i, m);
        },
        (e) => { this.pending.delete(i); throw e; },
      );
      this.pending.set(i, p);
    }
    return p;
  }

  /**
   * Loads the frames render will ask for at clip time(s) `ct` (call it from Scene.prepare with the
   * same times at() gets): every frame within one film frame either side, which covers every sub-frame
   * of the motion-blur shutter, and lets the frames it no longer needs go.
   */
  async prepare(ct: number | number[], loop = false) {
    const times = Array.isArray(ct) ? ct : [ct];
    const want = new Set<number>();
    const n = Math.max(1, Math.round(this.fps / FPS));
    for (const t of times) for (let d = -n; d <= n; d++) want.add(this.index(t + d / this.fps, loop));
    await Promise.all([...want].map((i) => this.ensure(i)));
    const lo = Math.min(...want) - 2, hi = Math.max(...want) + 3;
    for (const [i, m] of this.cache) if (i !== 0 && !want.has(i) && (i < lo || i > hi)) { freeTex(m.tex); this.cache.delete(i); }
  }

  /** Lets every frame but the first go (call it from Scene.release when the scene is over). */
  release() {
    this.generation++;
    for (const [i, m] of this.cache) if (i !== 0) { freeTex(m.tex); this.cache.delete(i); }
  }

  /**
   * The frame at clip time ct (prepared before), as Media for drawMedia/band/MediaPlane/engraveMedia. `blend: true`
   * mixes the two frames either side of ct by where it falls between them (drawMedia, band and inset draw the mix; the
   * rest show the nearer): a clip slowed by a time curve or a slow ramp glides instead of holding each frame.
   */
  at(ct: number, o: boolean | { loop?: boolean; blend?: boolean } = false): Media {
    const loop = typeof o === 'boolean' ? o : !!o.loop;
    if (typeof o === 'object' && o.blend) {
      const x = ct * this.fps, k = x - Math.floor(x), a = this.at(Math.floor(x) / this.fps, loop);
      if (k < 1e-3) return a;
      const b = this.at((Math.floor(x) + 1) / this.fps, loop);
      return b === a ? a : { ...a, next: { tex: b.tex, k } };
    }
    if (!loop && !this.frozen && ct > (this.files.length + 1) / this.fps) {
      this.frozen = true;
      console.warn(`footage ${this.dir}: the shot runs past the clip's last frame (clip time ${ct.toFixed(2)} s, the clip is ${this.seconds.toFixed(2)} s): it holds a still from there; cut more seconds of the clip or shorten the shot`);
    }
    const k = this.index(ct, loop);
    let m = this.cache.get(k);
    if (!m) {
      if (Footage.EXPORT && !this.warned) {
        this.warned = true;
        console.error(`footage ${this.dir}: frame ${k} (clip time ${ct.toFixed(3)} s) was not prepared: pass the same clip times to prepare() as to at()`);
      }
      // (a stand-in while it loads: renderReady renders the frame again once it has)
      let best = -1;
      for (const i of this.cache.keys()) if (best < 0 || Math.abs(i - k) < Math.abs(best - k)) best = i;
      m = this.cache.get(best)!;
      missed = true;
      // (a frame that cannot load fails the render: rendered again and again, it would never settle)
      const p = this.ensure(k).catch((e) => { loadFailures.push(`footage ${this.dir}: frame ${k} did not load (${(e as Error)?.message ?? e})`); });
      loading.add(p);
      void p.finally(() => loading.delete(p));
    }
    return m;
  }
}

/** The loads of frames at() was asked for unprepared, and whether one was since the last settleFootage. */
const loading = new Set<Promise<void>>();
const loadFailures: string[] = [];
let missed = false;

/**
 * Whether a render showed a footage frame its scene had not prepared (a neighbour stood in), once that frame has loaded.
 * Throws when one could not load.
 * @internal
 */
export async function settleFootage(): Promise<boolean> {
  if (!missed) return false;
  missed = false;
  await Promise.all(loading);
  if (loadFailures.length) throw new Error(loadFailures.splice(0).join('\n'));
  return true;
}

/** Whether a footage frame at() was asked for is still loading (the preview's info line says so). @internal */
export const footageLoading = () => loading.size > 0;

/** One frame of a clip's matte, as the lift gate measured it (source px of the clip). */
export interface MatteFrame {
  box: [number, number, number, number] | null;
  centre: [number, number] | null;
  /** The share of the picture the subject covers (0..1). */
  area: number;
  /** The subject's outer outline, clockwise ([] when the frame has none). */
  outline: [number, number][];
  /** The frame's edges the subject runs off ('top', 'bottom', 'left', 'right'): its outline runs along them there. */
  touches: string[];
}

/**
 * A subject cut out of a clip, frame by frame, by the lift gate (node <factory>/lib/util/liftguard.js
 * public/media/<clip>/ [--box | --point | --part] [--as <name>]): any subject (a person, a product, an animal, a
 * machine) out of any frames (web footage, a HyperFrames beat, the engine's own render cut into frames). Its frames'
 * alpha keeps (their colour is the subject's own at its soft edge, the old ground's spill out) and they ride the
 * clip's own View, so the cut lands on the picture wherever it is drawn:
 *   const clip = await Footage.load('media/talk'), cut = await Matte.load('media/talk');     // in init()
 *   prepare(t) { return Promise.all([clip.prepare(ct), cut.prepare(ct)]); }               // the same clip times
 *   drawMedia(r, out, clip.at(ct), view);                                                 // the whole picture
 *   ... type, a card, another kit's layer: anything the subject stands in front of ...
 *   drawMedia(r, out, clip.at(ct), { ...view, clip: { matte: cut.at(ct) } });             // the subject over it
 * `{ matte, invert: true }` draws the picture without its subject (a new ground goes in the hole the plate leaves:
 * `<clip>.plate.png`, the clip's background with the subject gone); `frame(ct).outline` is its outline (source px,
 * through toScreen onto the frame: a doodled ring that follows it, a sticker's rim); `.box` and `.centre` place things
 * round it; `.touches` the frame edges it runs off (`offEdge` drops the outline's runs along them, where a rim
 * or a ring would draw the frame's edge, not the subject's).
 */
export class Matte {
  private constructor(public frames: Footage, private per: MatteFrame[], private step: number) {}

  /** The clip's matte: `base` is the clip ('media/talk') or the clip and the name it was cut as ('media/talk.host'). */
  static async load(base: string): Promise<Matte> {
    const b = base.replace(/\/$/, '');
    const r = await fetch(`${b}.matte.json`);
    if (!r.ok || /text\/html/i.test(r.headers.get('content-type') || '')) throw new Error(`no matte for public/${b}: cut it with the lift gate first (liftguard.js public/media/<clip>/, and --as <name> for a named cut)`);
    const j = (await r.json()) as { per: MatteFrame[]; step: number; fps: number };
    return new Matte(await Footage.load(`${b}.matte`, { fps: j.fps }), j.per, j.step || 1);
  }

  prepare(ct: number | number[], loop = false) { return this.frames.prepare(ct, loop); }
  release() { this.frames.release(); }
  /** The matte at clip time ct (prepared before): drawMedia's `clip: { matte }`. */
  at(ct: number, loop = false): THREE.Texture { return this.frames.at(ct, loop).tex; }
  /** What the gate measured on the frame at clip time ct. */
  frame(ct: number, loop = false): MatteFrame {
    const i = Math.min(this.per.length - 1, Math.round(this.frames.index(ct, loop) / this.step));
    return this.per[Math.max(0, i)]!;
  }
}

/**
 * The runs of a closed outline (source px of a `w` x `h` clip) that are the subject's own edge: the stretches along
 * a frame edge it `touches` dropped (within `tol` px), each run an open polyline from one frame edge to the next. [outline] when it touches none.
 */
export function offEdge(outline: [number, number][], touches: string[], w: number, h: number, tol = Math.max(3, 0.006 * Math.max(w, h))): [number, number][][] {
  if (!touches.length || outline.length < 3) return [outline];
  const on = ([x, y]: [number, number]) => (touches.includes('left') && x <= tol) || (touches.includes('right') && x >= w - 1 - tol) || (touches.includes('top') && y <= tol) || (touches.includes('bottom') && y >= h - 1 - tol);
  const n = outline.length, start = outline.findIndex((p) => on(p));
  if (start < 0) return [outline];
  // (each run from the frame edge it leaves to the one it meets: the loop ends where it began, on an edge)
  const runs: [number, number][][] = [];
  let run: [number, number][] = [], prev = outline[start]!;
  for (let k = 1; k <= n; k++) {
    const p = outline[(start + k) % n]!;
    if (on(p)) { if (run.length) runs.push([...run, p]); run = []; } else { if (!run.length) run.push(prev); run.push(p); }
    prev = p;
  }
  return runs;
}

// ---------------------------------------------------------------- placement

export interface Placement {
  rect: [number, number, number, number];
  /** Source px at the rect's centre, and the source span the rect shows. */
  center: [number, number];
  span: [number, number];
  /** Logical output px per source px (the frame's own scale: a 2x export does not change it). */
  upscale: number;
}

/** Where a view puts a source: the same maths drawMedia uses, for highlights and callouts on it. */
export function place(m: Media, v: View = {}): Placement {
  const rect = v.rect ?? [0, 0, W, H];
  const crop = v.crop ?? [0, 0, m.w, m.h];
  const zoom = Math.max(1e-3, v.zoom ?? 1);
  const s = ((v.fit ?? 'cover') === 'cover' ? Math.max(rect[2] / crop[2], rect[3] / crop[3]) : Math.min(rect[2] / crop[2], rect[3] / crop[3])) * zoom;
  const span: [number, number] = [rect[2] / s, rect[3] / s];
  let cx = v.focus?.[0] ?? crop[0] + crop[2] / 2;
  let cy = v.focus?.[1] ?? crop[1] + crop[3] / 2;
  // the window never shows past the source on an axis where it fits inside it (a cover, or a contain
  // pushed in): no empty band, and no drop shadow showing through a card (a window the source's own size
  // comes out a hair over it in floating point: it fits)
  if (span[0] <= m.w + 1e-6) cx = Math.min(Math.max(cx, span[0] / 2), m.w - span[0] / 2);
  if (span[1] <= m.h + 1e-6) cy = Math.min(Math.max(cy, span[1] / 2), m.h - span[1] / 2);
  return { rect, center: [cx, cy], span, upscale: s };
}

/** Where source pixel [sx, sy] lands on screen (logical px) under a view (its turn too). */
export function toScreen(m: Media, v: View, [sx, sy]: [number, number]): [number, number] {
  const p = place(m, v), dx = ((sx - p.center[0]) / p.span[0]) * p.rect[2], dy = ((sy - p.center[1]) / p.span[1]) * p.rect[3], a = v.turn ?? 0;
  return [p.rect[0] + p.rect[2] / 2 + dx * Math.cos(a) - dy * Math.sin(a), p.rect[1] + p.rect[3] / 2 + dx * Math.sin(a) + dy * Math.cos(a)];
}

/** Each picture's light as a small grid of linear luminances (lumaUnder), read once from its bitmap. */
/** A picture's light on a small grid: linear luminance `l`, linear colour `rgb` (3 a cell) and alpha `a` (0..1). */
export interface LightMap { w: number; h: number; l: Float32Array; rgb: Float32Array; a: Float32Array }
const lumaMaps = new WeakMap<THREE.Texture, LightMap>();

/** A picture's light as a 64-wide grid of linear luminances, read once from its bitmap (null when the bitmap is gone). */
export const lumaMap = (m: Media) => lumaOf(m.tex);

function lumaOf(tex: THREE.Texture) {
  const known = lumaMaps.get(tex);
  if (known) return known;
  const img = tex.image as ImageBitmap | null;
  // (a render target's texture holds no pixels the CPU can read: targetMedia's light is unknown)
  if (!img?.width || typeof document === 'undefined' || (tex as { isRenderTargetTexture?: boolean }).isRenderTargetTexture) return null;
  const w = 64, h = Math.max(1, Math.round((64 * img.height) / img.width));
  const cv = document.createElement('canvas');
  cv.width = w; cv.height = h;
  const c = cv.getContext('2d', { willReadFrequently: true });
  if (!c) return null;
  c.drawImage(img, 0, 0, w, h);
  const d = c.getImageData(0, 0, w, h).data, l = new Float32Array(w * h), rgb = new Float32Array(w * h * 3), a = new Float32Array(w * h);
  const lin = (v: number) => (v <= 10 ? v / 3294.6 : Math.pow((v / 255 + 0.055) / 1.055, 2.4));
  // (a bitmap from texFrom is decoded flipped, as GL wants it, and not flipped again on upload: its first
  // row is the picture's foot)
  const flipped = !tex.flipY;
  for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) {
    const i = ((flipped ? h - 1 - y : y) * w + x) * 4;
    const j = y * w + x, r = lin(d[i]!), g = lin(d[i + 1]!), b = lin(d[i + 2]!);
    l[j] = 0.2126 * r + 0.7152 * g + 0.0722 * b;
    rgb[j * 3] = r; rgb[j * 3 + 1] = g; rgb[j * 3 + 2] = b; a[j] = d[i + 3]! / 255;
  }
  const map = { w, h, l, rgb, a };
  lumaMaps.set(tex, map);
  return map;
}

/**
 * The mean luminance (linear) an opaque picture shows in the screen box `box` [x0, y0, x1, y1] (logical px)
 * drawn with `views` in order (one view, or bandViews()): each point of the box reads the last view whose
 * rect holds it, graded by that view's exposure, contrast and lift. Read on the CPU from the bitmap the
 * picture was loaded from (a clip's first frame: Footage.at(0)), before anything is drawn: what type set
 * there will sit on (example-footage sizes the shade behind its key words with it). null when the bitmap
 * is gone or the box shows none of the picture.
 */
export function lumaUnder(m: Media, views: View | View[], box: [number, number, number, number]): number | null {
  return under(m, views, box)?.l ?? null;
}

/**
 * The mean colour (linear RGB, graded as lumaUnder grades light) an opaque picture shows in the screen box: what a
 * sticker, a logo or a cut-out lands on, for its shadow's colour (shadowStyle / castShadow `on`). null as lumaUnder.
 */
export function rgbUnder(m: Media, views: View | View[], box: [number, number, number, number]): [number, number, number] | null {
  return under(m, views, box)?.rgb ?? null;
}

function under(m: Media, views: View | View[], box: [number, number, number, number]): { l: number; rgb: [number, number, number] } | null {
  const map = lumaMap(m);
  if (!map) return null;
  const vs = (Array.isArray(views) ? views : [views]).map((v) => ({ v, p: place(m, v) })).reverse();
  let sum = 0, n = 0;
  const rgb: [number, number, number] = [0, 0, 0];
  for (let j = 0; j < 12; j++) for (let i = 0; i < 24; i++) {
    const x = box[0] + ((i + 0.5) / 24) * (box[2] - box[0]), y = box[1] + ((j + 0.5) / 12) * (box[3] - box[1]);
    const hit = vs.find(({ p }) => x >= p.rect[0] && x < p.rect[0] + p.rect[2] && y >= p.rect[1] && y < p.rect[1] + p.rect[3]);
    if (!hit) continue;
    const { v, p } = hit, g = v.grade ?? {};
    const sx = p.center[0] + ((x - p.rect[0]) / p.rect[2] - 0.5) * p.span[0], sy = p.center[1] + ((y - p.rect[1]) / p.rect[3] - 0.5) * p.span[1];
    // (outside the source, a contained picture draws nothing there)
    if (!(sx >= 0 && sx < m.w && sy >= 0 && sy < m.h)) continue;
    const cell = Math.floor((sy / m.h) * map.h) * map.w + Math.floor((sx / m.w) * map.w), l = map.l[cell]!;
    // the grade's light, as gradeCol() sets it (saturation and tint leave a grey's luminance be)
    let k = Math.pow(Math.max(0, l * (g.exposure ?? 1)) / 0.18, g.contrast ?? 1) * 0.18;
    k += (g.lift ?? 0) * (1 - Math.min(1, Math.max(0, k)));
    sum += k * (v.opacity ?? 1); n++;
    // (the colour scaled to the graded light: its hue and chroma as the picture has them)
    const f = l > 1e-5 ? k / l : 0;
    for (let ch = 0; ch < 3; ch++) rgb[ch] += map.rgb[cell * 3 + ch]! * f * (v.opacity ?? 1);
  }
  return n ? { l: sum / n, rgb: [rgb[0] / n, rgb[1] / n, rgb[2] / n] } : null;
}

// ---------------------------------------------------------------- drawing

/** The grade in GLSL (linear light), shared by every way real material is drawn (frame, 3D plane, engraving). @internal */
export const GRADE_GLSL = /* glsl */ `
vec3 gradeCol(vec3 c, float exposure, float contrast, float lift, float saturation, vec3 tint, float tintAmt) {
  vec3 col = c * exposure;
  col = pow(max(col, 0.0) / 0.18, vec3(contrast)) * 0.18;
  col += lift * (1.0 - clamp(col, 0.0, 1.0));
  float l = luma(col);
  col = mix(vec3(l), col, saturation);
  float tl = max(luma(tint), 1e-3);
  return mix(col, l * tint / tl, tintAmt);
}`;

// where a picture lands and how much of it covers a screen px: the element's mapping and clip, shared by its draw
// and by integrate's shadow (which reads the element's coverage elsewhere on screen)
const COVER_GLSL = /* glsl */ `
uniform sampler2D tex;
uniform vec4 rect;      // logical px, top-left origin
uniform vec2 center, span, srcSize, screen;
uniform int clipKind;          // 0 none, 1 circle, 2 box, 3 edge, 4 mask texture (screen), 5 matte (the picture's own uv)
uniform vec4 clipA, clipB;     // the shape; (box radius, feather, invert, -)
uniform sampler2D clipTex;
// the source uv at screen px (the bitmap is flipped: y up), and whether px is inside the rect and the source
vec2 srcUv(vec2 px, out float inside) {
  vec2 q = (px - rect.xy) / rect.zw;
  vec2 s = center + (q - 0.5) * span;
  vec2 uv = vec2(s.x / srcSize.x, 1.0 - s.y / srcSize.y);
  inside = step(0.0, q.x) * step(q.x, 1.0) * step(0.0, q.y) * step(q.y, 1.0) * step(0.0, uv.x) * step(uv.x, 1.0) * step(0.0, uv.y) * step(uv.y, 1.0);
  return clamp(uv, 0.0, 1.0);
}
// the clip's coverage at px (logical, y down); lod < 0 reads the mask at the screen's own level
float clipMask(vec2 px, vec2 uv, float lod) {
  if (clipKind == 0) return 1.0;
  float m;
  if (clipKind == 4) { vec2 su = vec2(px.x / screen.x, 1.0 - px.y / screen.y); m = lod < 0.0 ? texture(clipTex, su).a : textureLod(clipTex, su, lod).a; }
  else if (clipKind == 5) m = lod < 0.0 ? texture(clipTex, uv).a : textureLod(clipTex, uv, lod).a;
  else {
    float sd;
    if (clipKind == 1) sd = length(px - clipA.xy) - clipA.z;
    else if (clipKind == 2) { vec2 h = clipA.zw * 0.5, d = abs(px - clipA.xy - h) - (h - clipB.x); sd = length(max(d, 0.0)) + min(max(d.x, d.y), 0.0) - clipB.x; }
    else sd = -dot(px - clipA.xy, clipA.zw);
    m = clamp(0.5 - sd / max(clipB.y, 1e-3), 0.0, 1.0);
  }
  return clipB.z > 0.5 ? 1.0 - m : m;
}
// how much of the element covers px, its alpha and clip read at mip level lod (a soft read of its matte)
float coverAt(vec2 px, float lod) {
  float inside;
  vec2 uv = srcUv(px, inside);
  return textureLod(tex, uv, lod).a * inside * clipMask(px, uv, lod);
}`;

const MEDIA_FRAG = /* glsl */ `
${COVER_GLSL}
uniform sampler2D nextTex;
uniform float nextK;    // Footage.at's blend: the next frame's share
uniform float opacity, blur, radius, exposure, contrast, lift, saturation, tintAmt, turn;
uniform vec3 tint;
precision highp sampler3D;
uniform sampler3D lut;
uniform float lutSize, lutMix;
uniform vec3 lutLo, lutSpan;   // the .cube's input domain: DOMAIN_MIN and MAX less MIN
// integrate: the plate under it (its own mapping), the wrap's reach and strength, the matched grain, the defringe
uniform sampler2D plateTex;
uniform vec4 pRect; uniform vec2 pCenter, pSpan, pSize;
uniform float pExposure, wrapR, wrapK, wrapLod, plateLod, grainAmt, grainSize, grainSeed, defringe;
// View.lens: the depth map (same uv as the picture), the blur in screen px a full depth from focus, the mip offset of the picture's scale
uniform sampler2D depthTex;
uniform float lensK, lensFocus, lensUp;
${GRADE_GLSL}
// how far a point of the depth map is from focus, in blur px (the mip of a gather's own reach for a tap)
float cocAt(vec2 q, float lod) { return lensK * abs(textureLod(depthTex, q, lod).r - lensFocus); }
vec4 tap(vec2 uv, float lod) { vec4 c = textureLod(tex, uv, lod); return nextK > 0.0 ? mix(c, textureLod(nextTex, uv, lod), nextK) : c; }
// the plate's light at px (linear), soft: read at mip level lod
vec3 plateAt(vec2 px, float lod) {
  vec2 q = (px - pRect.xy) / pRect.zw, s = pCenter + (q - 0.5) * pSpan;
  vec4 c = textureLod(plateTex, clamp(vec2(s.x / pSize.x, 1.0 - s.y / pSize.y), 0.0, 1.0), lod);
  return toLinear(c.rgb / max(c.a, 1e-4)) * pExposure;
}
void main() {
  vec2 px = vec2(vUv.x, 1.0 - vUv.y) * screen;            // logical px, y down
  // (the picture's own px: the screen turned back by View.turn about the rect's centre)
  vec2 rc = rect.xy + rect.zw * 0.5, rd = px - rc, lp = rc + vec2(cos(turn) * rd.x + sin(turn) * rd.y, cos(turn) * rd.y - sin(turn) * rd.x);
  // outside the rect or the source: a mask, not discard (texture lookups after a non-uniform
  // discard have undefined derivatives: sparkling edges on some GPUs)
  float inside;
  vec2 uv = srcUv(lp, inside);
  vec4 c;
  float bl = blur, coc = 0.0;
  if (lensK > 0.0) { coc = cocAt(uv, 0.0); if (coc > 1.0) bl = max(bl, log2(coc) + lensUp); }
  if (bl > 0.0 && coc > 1.0) {
    // (a lens-soft point gathers from taps no sharper than itself: a sharp subject's edge never rims the soft ground behind
    // it. Each tap's own blur is read from the depth map at the level the gather reaches; a tap as soft as the point keeps its
    // full weight, so a smooth ground blurs as it did)
    vec2 o = exp2(bl) / srcSize;
    float lod = max(bl - 1.0, 0.0);
    vec2 d[8] = vec2[8](vec2(o.x, 0.0), vec2(-o.x, 0.0), vec2(0.0, o.y), vec2(0.0, -o.y), o, -o, vec2(o.x, -o.y), vec2(-o.x, o.y));
    c = tap(uv, bl) * 0.25;
    float ws = 0.25;
    for (int i = 0; i < 8; i++) {
      float w = (i < 4 ? 0.125 : 0.0625) * smoothstep(0.25, 0.75, cocAt(uv + d[i], lod) / coc);
      c += tap(uv + d[i], bl) * w; ws += w;
    }
    c /= ws;
  } else if (bl > 0.0) {
    vec2 o = exp2(bl) / srcSize;
    c = tap(uv, bl) * 0.25;
    c += (tap(uv + vec2(o.x, 0.0), bl) + tap(uv - vec2(o.x, 0.0), bl) + tap(uv + vec2(0.0, o.y), bl) + tap(uv - vec2(0.0, o.y), bl)) * 0.125;
    c += (tap(uv + o, bl) + tap(uv - o, bl) + tap(uv + vec2(o.x, -o.y), bl) + tap(uv + vec2(-o.x, o.y), bl)) * 0.0625;
  } else c = nextK > 0.0 ? mix(texture(tex, uv), texture(nextTex, uv), nextK) : texture(tex, uv);
  c.rgb = toLinear(c.rgb / max(c.a, 1e-4)); // premultiplied sRGB bytes -> straight linear colour
  // a matte's soft edge in the subject's own colour (the lift gate's: the old ground's spill taken out); full size,
  // as the colour is stored only in a band round the edge
  if (clipKind == 5 && clipB.z < 0.5) { vec4 f = textureLod(clipTex, uv, 0.0); if (f.a > 0.0 && f.a < 0.998) c.rgb = toLinear(f.rgb / f.a); }
  // defringe a picture that came with its own soft alpha: its edge pulled to the alpha-weighted mean of the subject
  // round it (blur-fusion's first step, as the lift gate's foreground estimate does), so no old ground rims it
  else if (defringe > 0.5 && c.a > 0.004 && c.a < 0.98) { vec4 f = textureLod(tex, uv, 2.5); c.rgb = mix(c.rgb, toLinear(f.rgb / max(f.a, 1e-4)), 1.0 - c.a); }
  vec3 col = gradeCol(c.rgb, exposure, contrast, lift, saturation, tint, tintAmt);
  if (lutMix > 0.0) {
    vec3 e = clamp(toSRGB(col), 0.0, 1.0);
    col = mix(col, toLinear(texture(lut, (clamp((e - lutLo) / lutSpan, 0.0, 1.0) * (lutSize - 1.0) + 0.5) / lutSize).rgb), lutMix);
  }
  // light wrap: the plate's soft light screened into the element where its matte, read wrapR px round, is thin
  if (wrapK > 0.0) {
    float b = 0.0;
    for (int i = 0; i < 12; i++) { float an = float(i) * 0.5236; b += coverAt(lp + wrapR * (i < 8 ? 1.0 : 0.5) * vec2(cos(an), sin(an)), wrapLod); }
    float edge = clamp(1.0 - b / 12.0, 0.0, 1.0);
    vec3 pl = plateAt(px, plateLod) * edge * wrapK;
    col = col + pl * (1.0 - clamp(col, 0.0, 1.0));
  }
  // the plate's grain, held (one pattern while the shot holds), at the plate's own grain size, in sRGB units
  if (grainAmt > 0.0) col = toLinear(max(toSRGB(max(col, 0.0)) + (hash12(floor(px / grainSize) + grainSeed) - 0.5) * grainAmt, 0.0));
  // rounded corners, anti-aliased over one logical px
  vec2 h = rect.zw * 0.5, d = abs(lp - rect.xy - h) - (h - radius);
  float sd = length(max(d, 0.0)) + min(max(d.x, d.y), 0.0) - radius;
  float a = c.a * clamp(0.5 - sd, 0.0, 1.0) * opacity * inside * clipMask(px, uv, -1.0);
  fragColor = vec4(col * a, a);
}`;

// integrate's shadow, multiplied into the plate before the element: a contact shadow (ambient occlusion where its foot
// meets the ground) and the element's matte cast along the fitted ground, away from the plate's light, softer with height
const CATCH_FRAG = /* glsl */ `
${COVER_GLSL}
uniform vec2 foot, dropOff; uniform float hImg, sx, sy, horizonY, opacity, contactK, soft, coverBias, lensLod, drop; uniform vec3 shade;
// (never sharper than the plate's lens leaves the ground at the foot)
float lodFor(float px) { return max(0.0, max(log2(max(px, 1.0)), lensLod) + coverBias); }
void main() {
  vec2 px = vec2(vUv.x, 1.0 - vUv.y) * screen;
  // a floating element (Plate.lift): its own shape thrown onto the picture, offset away from the light, drop px soft
  if (drop > 0.0) { fragColor = vec4(mix(vec3(1.0), shade, clamp(coverAt(px - dropOff, lodFor(drop)) * opacity, 0.0, 1.0)), 1.0); return; }
  float d = px.y - foot.y, aoR = max(4.0, 0.06 * hImg);
  // (the element just above px, in its lowest quarter: its whole resting edge darkens the ground under it, a slanted one too)
  float contact = 0.0;
  for (int i = 1; i <= 6; i++) { float dy = float(i) * 0.4 * aoR; contact = max(contact, coverAt(px - vec2(0.0, dy), lodFor(0.5 * dy)) * exp(-dy / (1.5 * aoR))); }
  contact *= step(foot.y - 0.25 * hImg, px.y) * step(horizonY, px.y);
  float thrown = 0.0, hh = d / sy;
  if (hh > 0.0 && px.y > horizonY) thrown = coverAt(vec2(px.x - hh * sx, foot.y - hh), lodFor(1.0 + hh * soft)) * (1.0 - 0.6 * smoothstep(0.0, 1.5 * hImg, hh));
  // (contact is occlusion, near black whatever the light; the thrown shadow as hard and dark as the plate's light makes it)
  float s = clamp(max(contactK * contact, thrown * opacity), 0.0, 1.0);
  fragColor = vec4(mix(vec3(1.0), shade, s), 1.0);
}`;

const SHADOW_FRAG = /* glsl */ `
uniform vec4 rect; uniform vec2 screen; uniform float radius, soft, opacity;
void main() {
  vec2 px = vec2(vUv.x, 1.0 - vUv.y) * screen;
  vec2 h = rect.zw * 0.5, d = abs(lp - rect.xy - h) - (h - radius);
  float sd = length(max(d, 0.0)) + min(max(d.x, d.y), 0.0) - radius;
  float a = (1.0 - smoothstep(-soft * 0.3, soft, sd)) * opacity;
  fragColor = vec4(0.0, 0.0, 0.0, a);
}`;

let mediaPass: FSPass | null = null;
let shadowPass: FSPass | null = null;
const warned = new Set<string>();

function premultPass(frag: string, uniforms: Record<string, THREE.IUniform>) {
  const p = new FSPass(frag, uniforms, { blending: THREE.CustomBlending, transparent: true });
  const m = p.mat;
  m.blendEquation = THREE.AddEquation;
  m.blendSrc = THREE.OneFactor;
  m.blendDst = THREE.OneMinusSrcAlphaFactor;
  m.blendSrcAlpha = THREE.OneFactor;
  m.blendDstAlpha = THREE.OneMinusSrcAlphaFactor;
  return p;
}

/** The clip's uniforms (none: kind 0). */
function setClip(u: Record<string, THREE.IUniform>, k?: Clip) {
  const A = u.clipA!.value as THREE.Vector4, B = u.clipB!.value as THREE.Vector4;
  u.clipTex!.value = null;
  B.set(k?.radius ?? 0, k?.feather ?? 1, k?.invert ? 1 : 0, 0);
  if (!k) u.clipKind!.value = 0;
  else if (k.mask) { u.clipKind!.value = 4; u.clipTex!.value = k.mask; }
  else if (k.matte) { u.clipKind!.value = 5; u.clipTex!.value = k.matte; }
  else if (k.circle) { u.clipKind!.value = 1; A.set(k.circle[0], k.circle[1], k.circle[2], 0); }
  else if (k.box) { u.clipKind!.value = 2; A.set(...k.box); B.x = Math.min(k.radius ?? 0, k.box[2] / 2, k.box[3] / 2); }
  else if (k.edge) { u.clipKind!.value = 3; A.set(k.edge[0], k.edge[1], Math.cos(k.edge[2]), Math.sin(k.edge[2])); }
  else u.clipKind!.value = 0;
}

/** Draws a photo, capture or footage frame into `out` (over what is there). Returns its placement. */
export function drawMedia(renderer: THREE.WebGLRenderer, out: THREE.WebGLRenderTarget, m: Media, v: View = {}): Placement {
  const p = place(m, v);
  markDrawn(m);
  if (mediaFile(m.name)) noteGridDraw(m, p.rect);
  // (what it shows where, for type that sets its own backing over it: label()'s knock plate)
  notePicture((box) => lumaUnder(m, v, box));
  // (a view capped at the limit, as example-annotate's dive is, lands on it give or take a rounding: not over it)
  if (!v.blur && p.upscale > MAX_UPSCALE + 1e-9 && !warned.has(m.name)) {
    warned.add(m.name);
    console.warn(`media ${m.name} is enlarged ${p.upscale.toFixed(1)}x (limit ${MAX_UPSCALE}x): it will look soft. Show it as a card or a print on a document, crop less, or zoom less.`);
  }
  mediaPass ??= premultPass(MEDIA_FRAG, {
    tex: { value: null }, nextTex: { value: null }, nextK: { value: 0 }, rect: { value: new THREE.Vector4() }, center: { value: new THREE.Vector2() }, span: { value: new THREE.Vector2() },
    srcSize: { value: new THREE.Vector2() }, screen: { value: new THREE.Vector2(W, H) }, opacity: { value: 1 }, blur: { value: 0 }, radius: { value: 0 }, turn: { value: 0 },
    exposure: { value: 1 }, contrast: { value: 1 }, lift: { value: 0 }, saturation: { value: 1 }, tint: { value: new THREE.Vector3(1, 1, 1) }, tintAmt: { value: 0 },
    clipKind: { value: 0 }, clipA: { value: new THREE.Vector4() }, clipB: { value: new THREE.Vector4() }, clipTex: { value: null },
    lut: { value: null }, lutSize: { value: 2 }, lutMix: { value: 0 }, lutLo: { value: new THREE.Vector3() }, lutSpan: { value: new THREE.Vector3(1, 1, 1) },
    plateTex: { value: null }, pRect: { value: new THREE.Vector4() }, pCenter: { value: new THREE.Vector2() }, pSpan: { value: new THREE.Vector2() }, pSize: { value: new THREE.Vector2(1, 1) },
    pExposure: { value: 1 }, wrapR: { value: 0 }, wrapK: { value: 0 }, wrapLod: { value: 0 }, plateLod: { value: 0 }, grainAmt: { value: 0 }, grainSize: { value: 1 }, grainSeed: { value: 0 }, defringe: { value: 0 },
    depthTex: { value: null }, lensK: { value: 0 }, lensFocus: { value: 0 }, lensUp: { value: 0 },
  });
  // (on a plate: the shadow drawn under it first, its grade, sharpness, wrap and grain matched to the plate)
  const fit = v.on ? integrateParts(renderer, out, m, v, p) : null;
  const u = mediaPass.u, g = fit?.grade ?? v.grade ?? {}, blur = Math.max(v.blur ?? 0, fit?.blur ?? 0);
  setIntegrate(u, v.on, fit);
  // a soft cut-out (a matched blur, the plate's lens) is blurred cut out: its own pixels only, so its old ground never bleeds into the edge
  const matted = blur > 0 && v.clip?.matte && !v.clip.invert ? mattedTex(renderer, m, v.clip.matte) : null;
  setClip(u, matted ? undefined : v.clip);
  u.tex!.value = matted ?? m.tex;
  u.nextTex!.value = matted ?? m.next?.tex ?? m.tex;
  u.nextK!.value = matted ? 0 : m.next?.k ?? 0;
  (u.rect!.value as THREE.Vector4).set(...p.rect);
  (u.center!.value as THREE.Vector2).set(...p.center);
  (u.span!.value as THREE.Vector2).set(...p.span);
  (u.srcSize!.value as THREE.Vector2).set(m.w, m.h);
  u.opacity!.value = v.opacity ?? 1;
  // (a mip level averages 2^lod source px: on a source shown at `upscale` screen px per source px, the
  // level that spans 2^blur screen px is blur - log2(upscale); never sharper than `blur` itself)
  u.blur!.value = blur ? blur + Math.max(0, -Math.log2(p.upscale)) : 0;
  u.depthTex!.value = v.lens?.depth.tex ?? null;
  u.lensK!.value = v.lens ? Math.max(0, v.lens.size) : 0;
  u.lensFocus!.value = v.lens?.focus ?? 0;
  u.lensUp!.value = Math.max(0, -Math.log2(p.upscale));
  u.radius!.value = Math.min(v.radius ?? 0, p.rect[2] / 2, p.rect[3] / 2);
  u.turn!.value = v.turn ?? 0;
  u.exposure!.value = g.exposure ?? 1;
  u.contrast!.value = g.contrast ?? 1;
  u.lift!.value = g.lift ?? 0;
  u.saturation!.value = g.sat ?? 1;
  (u.tint!.value as THREE.Vector3).set(...(g.tint ?? [1, 1, 1]));
  u.tintAmt!.value = g.tintAmt ?? 0;
  u.lut!.value = v.lut?.tex ?? null;
  u.lutSize!.value = v.lut?.size ?? 2;
  const dom = lutDomain(v.lut);
  (u.lutLo!.value as THREE.Vector3).set(...dom.lo);
  (u.lutSpan!.value as THREE.Vector3).set(...dom.span);
  u.lutMix!.value = v.lut ? clamp(v.lutMix ?? 1, 0, 1) : 0;
  const mat = mediaPass.mat, blend = v.blend ?? 'normal';
  setBlend(mat, blend);
  // True alpha (W3C compositing, premultiplied): the coverage is the union of the picture's and what is there, so a
  // screen, add or multiply overlay on a clear or part-clear target (a layer, a nested scene) keeps its own alpha;
  // over an opaque picture nothing changes. Multiply also shows its source where nothing is there to darken: a
  // second pass adds it over the uncovered part (1 - the target's alpha, which the first pass leaves as it was).
  if (blend === 'screen' || blend === 'add') { mat.blendSrcAlpha = THREE.OneFactor; mat.blendDstAlpha = THREE.OneMinusSrcAlphaFactor; }
  mediaPass.render(renderer, out);
  if (blend === 'multiply') {
    mat.blendSrc = mat.blendSrcAlpha = THREE.OneMinusDstAlphaFactor;
    mat.blendDst = mat.blendDstAlpha = THREE.OneFactor;
    mediaPass.render(renderer, out);
  }
  return p;
}

// a matte's cut-out at its source's size, premultiplied, mipmapped: its edge band in the subject's own colour (the
// lift gate's: the old ground's spill taken out), the rest the frame's colour times the matte
const MATTED_FRAG = /* glsl */ `
uniform sampler2D tex, nextTex, matte; uniform float nextK;
void main() {
  vec4 c = mix(texture(tex, vUv), texture(nextTex, vUv), nextK), f = texture(matte, vUv);
  fragColor = f.a > 0.0 && f.a < 0.998 ? f : c * f.a;
}`;
let mattedPass: FSPass | null = null;
// shortcut: one target, re-made when a cut-out of another size is drawn soft; keep one per size if two soft cut-outs share a frame
let mattedRT: THREE.WebGLRenderTarget | null = null;
function mattedTex(r: THREE.WebGLRenderer, m: Media, matte: THREE.Texture): THREE.Texture {
  if (!mattedRT || mattedRT.width !== m.w || mattedRT.height !== m.h) {
    mattedRT?.dispose();
    mattedRT = makeRT(m.w, m.h, { pxScale: 1, depthBuffer: false, generateMipmaps: true, minFilter: THREE.LinearMipmapLinearFilter });
  }
  mattedPass ??= new FSPass(MATTED_FRAG, { tex: { value: null }, nextTex: { value: null }, matte: { value: null }, nextK: { value: 0 } });
  const u = mattedPass.u;
  u.tex!.value = m.tex; u.nextTex!.value = m.next?.tex ?? m.tex; u.nextK!.value = m.next?.k ?? 0; u.matte!.value = matte;
  mattedPass.render(r, mattedRT);
  return mattedRT.texture;
}

/** A soft drop shadow under a card (a capture framed as an object): draw it before the card. */
export function drawShadow(renderer: THREE.WebGLRenderer, out: THREE.WebGLRenderTarget, rect: [number, number, number, number], o: { radius?: number; soft?: number; opacity?: number; offset?: [number, number] } = {}) {
  shadowPass ??= premultPass(SHADOW_FRAG, { rect: { value: new THREE.Vector4() }, screen: { value: new THREE.Vector2(W, H) }, radius: { value: 0 }, soft: { value: 40 }, opacity: { value: 0.6 } });
  const off = o.offset ?? [0, 18];
  (shadowPass.u.rect!.value as THREE.Vector4).set(rect[0] + off[0], rect[1] + off[1], rect[2], rect[3]);
  shadowPass.u.radius!.value = o.radius ?? 0;
  shadowPass.u.soft!.value = o.soft ?? 40;
  shadowPass.u.opacity!.value = o.opacity ?? 0.6;
  shadowPass.render(renderer, out);
}

/**
 * A landscape clip or photo in a full-width band, sharp, over a blurred and darkened copy of itself
 * filling the frame: the honest way to put a 16:9 source in a 9:16 frame. `y` is the band's centre.
 */
export function band(renderer: THREE.WebGLRenderer, out: THREE.WebGLRenderTarget, m: Media, o: BandOpts = {}): Placement {
  const [back, front] = bandViews(m, o);
  drawMedia(renderer, out, m, back);
  return drawMedia(renderer, out, m, front);
}

export interface BandOpts { y?: number; height?: number; zoom?: number; focus?: [number, number]; grade?: Grade; backdrop?: number; opacity?: number; radius?: number; lut?: Lut; lutMix?: number }

/** The two views band() draws, in order: the blurred, darkened copy filling the frame, and the sharp band (for lumaUnder). */
export function bandViews(m: Media, o: BandOpts = {}): [View, View] {
  const g = o.grade ?? {};
  const h = o.height ?? Math.min(H, (W * m.h) / m.w);
  const y = (o.y ?? H / 2) - h / 2;
  return [
    { fit: 'cover', blur: 5, zoom: 1.15, grade: { ...g, exposure: (g.exposure ?? 1) * (o.backdrop ?? 0.32) }, opacity: o.opacity, lut: o.lut, lutMix: o.lutMix },
    { rect: [0, y, W, h], fit: 'cover', zoom: o.zoom, focus: o.focus, grade: g, opacity: o.opacity, radius: o.radius, lut: o.lut, lutMix: o.lutMix },
  ];
}

// ---------------------------------------------------------------- the loupe

export interface InsetOpts {
  /** The detail on the source (source px): the lens is centred on it. */
  spot: [number, number];
  /** The lens's centre on screen (px), clear of the detail, and its radius (default 160: a 260-380 px lens is 130-190). */
  at: [number, number];
  size?: number;
  /** How much closer than the page the lens shows the detail (default 3; 2.5-5), held to MAX_UPSCALE of the source's own px. */
  mag?: number;
  /** The frame's time, and the word the lens opens on: 0.25 -> 1 of its size over `dur` s (default 0.6) on EASE.enter. */
  t: number;
  t0: number | undefined;
  dur?: number;
  grade?: Grade;
}

/** Where a loupe is at t: its lens (centre, radius) and the region of the page it shows (centre, radius), screen px. */
export interface InsetGeom { at: [number, number]; r: number; src: [number, number]; srcR: number; t0: number; crop: [number, number, number, number] }

/** inset()'s geometry at o.t without drawing it (insetMarks reads it at the layer's frame time); null before its word. */
export function insetGeom(m: Media, view: View, o: InsetOpts): InsetGeom | null {
  if (o.t0 === undefined || o.t < o.t0) return null;
  const p = place(m, view), size = o.size ?? 160;
  let up = p.upscale * (o.mag ?? 3);
  if (up > MAX_UPSCALE) {
    if (!warned.has(`inset ${m.name}`)) {
      warned.add(`inset ${m.name}`);
      console.warn(`inset ${m.name}: a ${(o.mag ?? 3).toFixed(1)}x lens would enlarge the source ${up.toFixed(1)}x (limit ${MAX_UPSCALE}x): it shows the detail at ${MAX_UPSCALE}x of its own px instead. Use a sharper capture, or show the page smaller.`);
    }
    // (a hair under the limit: the lens's own drawMedia must not warn again)
    up = MAX_UPSCALE * 0.999;
  }
  // the source px the full lens holds, kept inside the source (a detail at its edge moves the circle on the page with it)
  const span = Math.min((2 * size) / up, m.w, m.h);
  const cx = clamp(o.spot[0], span / 2, m.w - span / 2), cy = clamp(o.spot[1], span / 2, m.h - span / 2);
  const k = EASE.enter(clamp((o.t - o.t0) / (o.dur ?? 0.6)));
  return { at: o.at, r: size * (0.25 + 0.75 * k), src: toScreen(m, view, [cx, cy]), srcR: (span / 2) * p.upscale, t0: o.t0, crop: [cx - span / 2, cy - span / 2, span, span] };
}

/**
 * A loupe: a circular lens over the page showing one detail of it closer (the same source, `mag` times the
 * page's scale), opening on its word, with a soft shadow under it: the page stays in view. Draw its ring and
 * the two leaders to the spot with insetMarks() on the layer above, from the same options at the frame's
 * time. Returns its geometry (null before its word).
 */
export function inset(renderer: THREE.WebGLRenderer, out: THREE.WebGLRenderTarget, m: Media, view: View, o: InsetOpts): InsetGeom | null {
  const g = insetGeom(m, view, o);
  if (!g) return null;
  const rect: [number, number, number, number] = [g.at[0] - g.r, g.at[1] - g.r, 2 * g.r, 2 * g.r];
  drawShadow(renderer, out, rect, { radius: g.r, soft: 34, opacity: 0.55, offset: [0, 12] });
  drawMedia(renderer, out, m, { rect, crop: g.crop, fit: 'cover', radius: g.r, grade: o.grade ?? view.grade });
  return g;
}

// ---------------------------------------------------------------- integrate

/** The ground the lift gate fitted from a picture's depth map (<name>.ground.json): its horizon, in the picture's source px. */
// ---- moving footage read by the lift gate: a point followed (--follow), the camera solved (--camera) ----

/**
 * A point the lift gate followed through a clip: per frame its place (source px), its scale and turn since the
 * frame at `at` (a similarity: the thing it rides turning, coming nearer or going away), and its drift.
 */
export interface Follow {
  fps: number;
  width: number;
  height: number;
  /** The box given, on the frame at `at` (s): a mark set for that frame rides from there. */
  box: [number, number, number, number];
  at: number;
  drift: { fb: number | null; loop: number };
  /** `scale` the size over the frame at `at`'s (1 there), `turn` the rotation since it (radians, y down: clockwise). */
  frames: { at: [number, number]; scale: number; turn: number; held: boolean }[];
}

/** Fetches `<base>.<kind>.json` the lift gate wrote beside a clip, or throws saying how to make it. */
async function besideClip<T>(base: string, kind: string, ask: string): Promise<T> {
  const r = await fetch(`${base.replace(/\/$/, '')}.${kind}.json`);
  if (!r.ok || /text\/html/i.test(r.headers.get('content-type') || '')) throw new Error(`no ${kind} for public/${base}: make it with the lift gate first (liftguard.js public/${base}/ ${ask})`);
  return (await r.json()) as T;
}

/** The point `<base>.follow.json` the lift gate followed ('media/clip-2a' or 'media/clip-2a.tag'). */
export const loadFollow = (base: string) => besideClip<Follow>(base, 'follow', '--follow x,y,w,h');

/** Frame f of a clip's per-frame list and the next, and the share between them (a motion-blur sub-frame lands between). */
function clipFrame<T>(list: T[], fps: number, ct: number): [T, T, number] {
  const n = list.length, f = clamp(ct * fps, 0, n - 1), i = Math.floor(f);
  return [list[i]!, list[Math.min(n - 1, i + 1)]!, f - i];
}

/** The followed point at clip time ct (source px). */
export function followAt(tr: Follow, ct: number): [number, number] {
  return followPose(tr, ct).at;
}

/** The followed point at clip time ct: its place (source px), its scale and its turn (radians) since the frame at `at`. */
export function followPose(tr: Follow, ct: number): { at: [number, number]; scale: number; turn: number } {
  const [a, b, u] = clipFrame(tr.frames, tr.fps, ct), mix = (p: number, q: number) => p + u * (q - p);
  // (a follow lifted before scale and turn were read has neither: it rides as a point, level and its own size, never NaN)
  return { at: [mix(a.at[0], b.at[0]), mix(a.at[1], b.at[1])], scale: mix(a.scale ?? 1, b.scale ?? 1), turn: mix(a.turn ?? 0, b.turn ?? 0) };
}

/**
 * A mark riding a followed point: the clip's frame now and its View, and the clip time. `fixed: true` keeps the mark
 * level and its size (a caption-like label beside a part); by default it turns and grows with the thing it rides.
 */
export interface Ride { follow: Follow; m: Media; view: View; ct: number; fixed?: boolean }

/**
 * Where a mark set for the follow's own frame (its `at`) goes to ride the point at ct, as a canvas transform (screen
 * px, ctx.transform's a..f): about the point, turned by its turn and scaled by its scale since then, and moved from its screen place then
 * to its place now, both through the View, so a View that pushes or pans is ridden too.
 */
function rideMatrix(r: Ride): [number, number, number, number, number, number] {
  const now = followPose(r.follow, r.ct), then = followPose(r.follow, r.follow.at);
  const [ax, ay] = toScreen(r.m, r.view, then.at), [bx, by] = toScreen(r.m, r.view, now.at), k = r.fixed ? 1 : now.scale / then.scale, q = r.fixed ? 0 : now.turn - then.turn;
  const cs = k * Math.cos(q), sn = k * Math.sin(q);
  return [cs, sn, -sn, cs, bx - (cs * ax - sn * ay), by - (sn * ax + cs * ay)];
}

/** Draws `draw` on c through rideMatrix(r): marks, labels, stickers and type set for the follow's frame ride the point, turning and growing with it. */
export function ride<T>(c: CanvasRenderingContext2D, r: Ride, draw: () => T): T {
  c.save(); c.transform(...rideMatrix(r));
  try { return draw(); } finally { c.restore(); }
}

/**
 * The picture's own motion through a clip, read by the lift gate (--flow): a grid on the frame at `at` (point (i, j) at
 * (min(width - 1, i * step), min(height - 1, j * step)), source px), and per frame each point's offset from there.
 */
export interface Flow { fps: number; width: number; height: number; at: number; step: number; gw: number; gh: number; frames: number[][] }

/** The motion `<base>.flow.json` the lift gate read ('media/clip-2a'). */
export const loadFlow = (base: string) => besideClip<Flow>(base, 'flow', '--flow');

/** How far the content at source px p (on the flow's frame at `at`) has moved by clip time ct, bilinear on the grid. */
function flowOffset(fl: Flow, ct: number, [x, y]: [number, number]): [number, number] {
  const [a, b, u] = clipFrame(fl.frames, fl.fps, ct);
  const gx = clamp(x / fl.step, 0, fl.gw - 1.001), gy = clamp(y / fl.step, 0, fl.gh - 1.001), i = Math.floor(gx), j = Math.floor(gy), fx = gx - i, fy = gy - j;
  const at = (d: number[], c: number) => {
    const v = (ii: number, jj: number) => d[2 * (jj * fl.gw + ii) + c]!;
    return (v(i, j) * (1 - fx) + v(i + 1, j) * fx) * (1 - fy) + (v(i, j + 1) * (1 - fx) + v(i + 1, j + 1) * fx) * fy;
  };
  return [0, 1].map((c) => at(a, c) + u * (at(b, c) - at(a, c))) as [number, number];
}

/**
 * Where the content at source px p at clip time `from` is at clip time `to` (source px), carried by the clip's own
 * motion (loadFlow): a box, a mark or a look's damage laid on one frame moves with what is under it.
 * shortcut: the offsets are read at p on the flow's own frame, exact from `at` and close from a frame near it; a look
 * laid far from `at` on fast motion drifts a little (read the flow --at the look's first frame).
 */
export function flowMove(fl: Flow, p: [number, number], from: number, to: number): [number, number] {
  const a = flowOffset(fl, from, p), b = flowOffset(fl, to, p);
  return [p[0] + b[0] - a[0], p[1] + b[1] - a[1]];
}

/** A clip's camera the lift gate solved: a nodal camera's turn and zoom per frame, and the ground under it. */
export interface SolvedCamera {
  fps: number;
  width: number;
  height: number;
  /** The focal length at the frame at `at` (source px) and its vertical field of view (degrees). */
  f: number;
  fov: number;
  at: number;
  /** The horizon (source px) of that frame's depth and the camera's pitch to the ground (radians, + looking down); null with none read. */
  ground: { horizon: number; pitch: number; fit: number } | null;
  frames: { rx: number; ry: number; rz: number; f: number; held: boolean }[];
}

/** The camera `<base>.camera.json` the lift gate solved ('media/clip-2a'). */
export const loadCamera = (base: string) => besideClip<SolvedCamera>(base, 'camera', '--camera');

/**
 * Turns and zooms `stage`'s camera as the footage's camera turned at clip time ct (a nodal solve: it stands at `pos`,
 * default [0, 1, 0], one unit over the ground y 0 when a ground was read), so 3D type and objects placed in the set
 * stay put in the footage under it. `o.m` and `o.view`: the clip's frame and View, whose scale on screen sets the
 * field of view (a clip pushed in 1.2x is seen through a 1.2x longer lens), and where its centre lands on screen sets the
 * principal point (a View that crops off-centre moves the optical axis with the picture: Stage.axisAt).
 */
export function solvedCamera(stage: { cam: THREE.PerspectiveCamera; axisAt?: (x: number, y: number) => void }, cam: SolvedCamera, ct: number, o: { m?: Media; view?: View; pos?: [number, number, number] } = {}) {
  const [a, b, u] = clipFrame(cam.frames, cam.fps, ct), mix = (k: 'rx' | 'ry' | 'rz' | 'f') => a[k] + u * (b[k] - a[k]);
  const pitch = cam.ground?.pitch ?? 0, c = stage.cam;
  // (screen px a source px spans: the View's scale)
  const k = o.m && o.view ? Math.hypot(...(([p, q]) => [q[0] - p[0], q[1] - p[1]])([toScreen(o.m, o.view, [0, 0]), toScreen(o.m, o.view, [0, 1])]) as [number, number]) : H / cam.height;
  c.position.set(...(o.pos ?? [0, 1, 0]));
  // the frame at `at` pitched to the ground, then this frame's turn from it (YXZ, as the solve reads it)
  c.quaternion.setFromEuler(new THREE.Euler(-pitch, 0, 0, 'YXZ')).multiply(new THREE.Quaternion().setFromEuler(new THREE.Euler(mix('rx'), mix('ry'), mix('rz'), 'YXZ')));
  c.fov = (2 * Math.atan(H / 2 / (mix('f') * k)) * 180) / Math.PI;
  c.updateProjectionMatrix();
  // (the optical axis follows the clip's centre; a half px or less off the frame's middle is the middle, and a clip framed about its centre never touches the view window)
  if (o.m && o.view && stage.axisAt) {
    const [x, y] = toScreen(o.m, o.view, [o.m.w / 2, o.m.h / 2]), near = (v: number, mid: number) => (Math.abs(v - mid) > 0.5 ? v : mid);
    stage.axisAt(near(x, W / 2), near(y, H / 2));
  }
}

export interface Ground { horizon: number; slope: number; fit: number }

/** The plate's ground beside a picture or clip ('media/x.jpg', 'media/x.plate.png', 'media/talk'), or null when the gate wrote none. */
export async function loadGround(picture: string): Promise<Ground | null> {
  const p = picture.replace(/^\//, '').replace(/\/$/, ''), own = p.replace(/\.(?:jpe?g|png|webp)$/i, '');
  // its own, the photo's it was cut from (a .plate.png or .cut.png shares it), or a clip's plate's
  const names = [...new Set([`${own}.ground.json`, `${p.replace(/\.(?:plate|cut)\.png$/i, '')}.ground.json`, `${p}.plate.ground.json`])];
  for (const file of names) {
    const slash = file.lastIndexOf('/');
    if (!(await filesIn(file.slice(0, Math.max(0, slash)))).includes(file.slice(slash + 1))) continue;
    const r = await fetch(file).catch(() => null);
    if (r?.ok && (r.headers.get('content-type') ?? '').includes('json')) return (await r.json()) as Ground;
  }
  return null;
}

/** The picture an element sits on (View.on), as drawn, and how far each part of the integration goes. */
export interface Plate {
  m: Media;
  view: View;
  /** Its ground (loadGround): the cast shadow lies on it, foreshortened by its horizon. Without it a horizon is guessed. */
  ground?: Ground | null;
  /** Where the element meets the ground (screen px; default its rect's bottom middle); null: it floats or the frame cuts it (no shadow). */
  foot?: [number, number] | null;
  /**
   * How far it floats over the plate, px: graphics over footage (a HyperFrames beat, a card, a lower third) cast a
   * drop shadow of their own shape onto the picture, away from its light, further and softer the higher they float.
   * Set, it replaces the ground shadow.
   */
  lift?: number;
  /** Pull a soft edge to the colour inside it (default true: a cut-out's old ground; false for clean graphics). */
  defringe?: boolean;
  /** The element's height on screen (px), the cast shadow's length; default its rect's. */
  height?: number;
  /** The plate's light, when its picture misleads (plateLight reads it): x -1 left .. 1 right, z 1 behind the subject .. -1 behind the camera, hard 0..1. */
  light?: { x: number; z: number; hard: number };
  /** Strengths, 1 the default and 0 off: the light wrap, the shadow, the matches (grade, grain, sharpness). */
  wrap?: number;
  shadow?: number;
  match?: number;
}

/**
 * One element integrated into the plate it sits on: drawMedia with `on: plate`, whatever it draws (a matte's cut-out,
 * a cut-out PNG, a capture card, a clip): (1) the plate's soft light wrapped 2-12 px into
 * its edge by matte distance, wider on a brighter plate; (2) a contact shadow and a cast shadow on the plate's ground
 * fitted from its depth map, away from the plate's light; (3) a 3D element reflects the plate through World({ env:
 * { plate } }) (env.ts); (4) its black and white points, colour cast, grain and sharpness matched to the plate's;
 * (5) a picture with its own soft alpha defringed (the lift gate's cut-outs and mattes are, at the gate).
 */
export function integrate(renderer: THREE.WebGLRenderer, out: THREE.WebGLRenderTarget, el: Media, view: View, plate: Plate): Placement {
  return drawMedia(renderer, out, el, { ...view, on: plate });
}

/** A picture's tones: luminance at its 2nd, 50th and 98th percentile (linear) and its mean colour. */
export interface Levels { lo: number; mid: number; hi: number; mean: [number, number, number] }

/** The levels of a light map's cells (linear rgb, 3 a cell), only those `weight` covers (> 0.5) when given; null under 8 cells. @internal */
export function levelsOf(rgb: ArrayLike<number>, weight: ArrayLike<number> | null = null): Levels | null {
  const ls: number[] = [], mean: [number, number, number] = [0, 0, 0];
  for (let i = 0; i * 3 < rgb.length; i++) {
    if (weight && !(weight[i]! > 0.5)) continue;
    const r = rgb[i * 3]!, g = rgb[i * 3 + 1]!, b = rgb[i * 3 + 2]!;
    ls.push(0.2126 * r + 0.7152 * g + 0.0722 * b);
    mean[0] += r; mean[1] += g; mean[2] += b;
  }
  if (ls.length < 8) return null;
  ls.sort((a, b) => a - b);
  const at = (q: number) => ls[Math.min(ls.length - 1, Math.floor(q * ls.length))]!;
  return { lo: at(0.02), mid: at(0.5), hi: at(0.98), mean: mean.map((v) => v / ls.length) as [number, number, number] };
}

/**
 * The grade that carries an element's levels toward its plate's, `k` of the way (0.7: a match, never a clone): its
 * black and white points mapped onto the plate's (a gain as exposure, the black's offset as lift) and the plate's
 * colour cast laid over it as a tint, by how coloured the plate's light is.
 */
export function matchGrade(el: Levels, plate: Levels, k = 0.7): Grade {
  const gain = 1 + k * (clamp((plate.hi - plate.lo) / Math.max(1e-4, el.hi - el.lo), 0.6, 1.6) - 1);
  const lift = clamp(k * (plate.lo - el.lo * gain), -0.03, 0.05);
  const m = plate.mean, top = Math.max(...m, 1e-4), cast = (top - Math.min(...m)) / top;
  return { exposure: gain, lift, tint: m.map((v) => v / top) as [number, number, number], tintAmt: Math.min(0.25, 0.5 * cast) * k };
}

/** The match grade composed with the element's own (its exposure times the gain, its lift plus the offset, its tint kept when it has one). */
function withGrade(match: Grade, g: Grade = {}): Grade {
  return { ...g, exposure: (g.exposure ?? 1) * (match.exposure ?? 1), lift: (g.lift ?? 0) + (match.lift ?? 0), ...(g.tint ? {} : { tint: match.tint, tintAmt: match.tintAmt }) };
}

/** An element's grade matched to the plate it sits on (for a 3D MediaPlane over a photo: MediaPlane.update({ grade })); its own grade when either picture's light is unknown. */
export function matchTo(el: Media, plate: Media, grade?: Grade, k = 0.7): Grade {
  const a = lumaOf(el.tex), b = lumaOf(plate.tex), la = a && levelsOf(a.rgb, a.a), lb = b && levelsOf(b.rgb);
  return la && lb ? withGrade(matchGrade(la, lb, k), grade) : grade ?? {};
}

/**
 * The noise in a grey picture (0..1 values, w x h): Immerkaer's estimate (1996), the mean absolute response to the
 * Laplacian-difference mask [1 -2 1; -2 4 -2; 1 -2 1] scaled to a Gaussian sigma.
 * @internal
 */
export function noiseSigma(g: ArrayLike<number>, w: number, h: number): number {
  if (w < 3 || h < 3) return 0;
  let s = 0;
  for (let y = 1; y < h - 1; y++) for (let x = 1; x < w - 1; x++) {
    const i = y * w + x, at = (dx: number, dy: number) => g[i + dy * w + dx]!;
    s += Math.abs(at(-1, -1) - 2 * at(0, -1) + at(1, -1) - 2 * at(-1, 0) + 4 * at(0, 0) - 2 * at(1, 0) + at(-1, 1) - 2 * at(0, 1) + at(1, 1));
  }
  return (Math.sqrt(Math.PI / 2) * s) / (6 * (w - 2) * (h - 2));
}

/**
 * Where a plate's light comes from, read off its light map: the brightest 3 % of it, their centroid's side (x, -1 left
 * .. 1 right), whether it is high in the picture (z 0.3-0.8 by its hardness: a sky or a source ahead of the camera, so
 * shadows fall toward it) or not (z -0.5: lit from the camera's side, its shadow falls away), and how hard (0 overcast .. 1 a bright source on a dark
 * ground: the 97th percentile against the median).
 */
export function plateLight(map: { w: number; h: number; l: ArrayLike<number> }): { x: number; z: number; hard: number } {
  const ls = Array.from(map.l).sort((a, b) => a - b), n = ls.length;
  if (!n) return { x: 0, z: -0.5, hard: 0.3 };
  const p97 = ls[Math.floor(0.97 * (n - 1))]!, p50 = ls[Math.floor(0.5 * (n - 1))]!;
  let sx = 0, sy = 0, sw = 0;
  for (let i = 0; i < n; i++) {
    const l = map.l[i]!;
    if (l < p97) continue;
    sx += (i % map.w) * l; sy += Math.floor(i / map.w) * l; sw += l;
  }
  const cx = sw ? (2 * sx) / sw / Math.max(1, map.w - 1) - 1 : 0, cy = sw ? (2 * sy) / sw / Math.max(1, map.h - 1) - 1 : 0;
  const hard = clamp((p97 / Math.max(p50, 1e-4) - 2) / 8);
  return { x: clamp(cx * 1.4, -1, 1), z: cy < -0.1 ? 0.3 + 0.5 * hard : -0.5, hard };
}

/**
 * How far down the screen a ground length equal to the element's height reaches, per px of that height: a standing
 * element of screen height hImg whose foot is footY, under a horizon at horizonY, through a lens of focal length f
 * (screen px). For a camera at height c and the element at distance z, (foot - horizon) = f c / z and hImg = f ho / z,
 * so a ground run of ho from its foot spans (foot - horizon) ho / (z + ho) = (foot - horizon) hImg / (f + hImg).
 * @internal
 */
export function shadowFall(footY: number, horizonY: number, hImg: number, f: number): number {
  return clamp((footY - horizonY) / (f + hImg), 0.02, 1);
}

/**
 * A picture's noise from several patches' greys (0..1 values, each s x s): the median of their sigmas, so a patch of fine
 * texture, text or foliage (which reads as a lot of noise) is outvoted by the plain ones round it.
 * @internal
 */
export function medianNoise(patches: ArrayLike<number>[], s: number): number {
  const v = patches.map((g) => noiseSigma(g, s, s)).sort((a, b) => a - b), n = v.length;
  return n ? (v[(n - 1) >> 1]! + v[n >> 1]!) / 2 : 0;
}

/** Each picture's noise (sRGB sigma) from a 3 x 3 grid of 128 px patches at its own px (those a cut-out leaves clear left out), read once. */
const noises = new WeakMap<THREE.Texture, number>();
function noiseOf(tex: THREE.Texture): number | null {
  const known = noises.get(tex);
  if (known !== undefined) return known;
  const img = tex.image as ImageBitmap | null;
  if (!img?.width || typeof document === 'undefined' || (tex as { isRenderTargetTexture?: boolean }).isRenderTargetTexture) return null;
  const s = Math.min(128, img.width, img.height), cv = document.createElement('canvas');
  cv.width = cv.height = s;
  const c = cv.getContext('2d', { willReadFrequently: true });
  if (!c) return null;
  const grey = (left: number, top: number) => {
    c.clearRect(0, 0, s, s);
    c.drawImage(img, left, top, s, s, 0, 0, s, s);
    const d = c.getImageData(0, 0, s, s).data, g = new Float32Array(s * s);
    let clear = 0;
    for (let i = 0; i < s * s; i++) { g[i] = (0.2126 * d[i * 4]! + 0.7152 * d[i * 4 + 1]! + 0.0722 * d[i * 4 + 2]!) / 255; if (d[i * 4 + 3]! < 250) clear++; }
    return { g, clear: clear / (s * s) };
  };
  // (a patch that is mostly clear is no picture's grain: a cut-out's own outside; the middle one, the old single read, when none is whole)
  const patches: Float32Array[] = [];
  for (const fy of [1 / 6, 3 / 6, 5 / 6]) for (const fx of [1 / 6, 3 / 6, 5 / 6]) {
    const p = grey(Math.round(clamp(img.width * fx - s / 2, 0, img.width - s)), Math.round(clamp(img.height * fy - s / 2, 0, img.height - s)));
    if (p.clear <= 0.02) patches.push(p.g);
  }
  const v = patches.length ? medianNoise(patches, s) : noiseSigma(grey((img.width - s) / 2, (img.height - s) / 2).g, s, s);
  noises.set(tex, v);
  return v;
}

/** The depth map's value (0..1, near white) under screen px `at` of picture m drawn with view v; null outside it or when its bitmap is gone. */
export function depthAt(depth: Media, m: Media, v: View, [x, y]: [number, number]): number | null {
  const map = lumaMap(depth);
  if (!map) return null;
  const p = place(m, v), sx = (p.center[0] + ((x - p.rect[0]) / p.rect[2] - 0.5) * p.span[0]) / m.w, sy = (p.center[1] + ((y - p.rect[1]) / p.rect[3] - 0.5) * p.span[1]) / m.h;
  if (!(sx >= 0 && sx < 1 && sy >= 0 && sy < 1)) return null;
  // (the light map is linear: the grey's own byte back, as the shader reads it)
  const l = map.l[Math.floor(sy * map.h) * map.w + Math.floor(sx * map.w)]!;
  return l <= 0.0031308 ? 12.92 * l : 1.055 * l ** (1 / 2.4) - 0.055;
}

/** What integrate sets on the element's draw. */
interface Fit { grade: Grade; blur: number; wrapR: number; wrapK: number; wrapLod: number; plateLod: number; grain: number; grainSize: number; pp: Placement }

let catchPass: FSPass | null = null;

/** integrate's work before the element is drawn: the shadow multiplied into the plate, and the element's matches. */
function integrateParts(r: THREE.WebGLRenderer, out: THREE.WebGLRenderTarget, m: Media, v: View, p: Placement): Fit {
  const pl = v.on!, pp = place(pl.m, pl.view), E = Math.max(p.upscale, 1e-3), P = Math.max(pp.upscale, 1e-3);
  const em = lumaOf(m.tex), pm = lumaOf(pl.m.tex), mm = v.clip?.matte ? lumaOf(v.clip.matte) : null;
  const weight = em ? Array.from(em.a, (a, i) => a * (mm && mm.a.length === em.a.length ? mm.a[i]! : 1)) : null;
  const el = em && levelsOf(em.rgb, weight), plate = pm && levelsOf(pm.rgb), k = pl.match ?? 1;
  const grade = el && plate && k > 0 ? withGrade(matchGrade(el, plate, 0.7 * k), v.grade) : v.grade ?? {};
  // sharpness: the element no crisper than the plate is where it stands (the plate's own enlargement and blur)
  const soft = Math.max(1, P) ** 2 - Math.max(1, E) ** 2 + (pl.view.blur ? 4 ** pl.view.blur : 0);
  const sharp = k > 0 && soft > 0.44 ? Math.log2(Math.sqrt(soft)) : 0;
  // grain: what the plate has that the element lacks (sigmas add in quadrature), held, at the plate's grain size
  const sp = noiseOf(pl.m.tex), se = noiseOf(m.tex);
  const grain = k > 0 && sp !== null && se !== null ? Math.min(0.05, Math.sqrt(Math.max(0, sp * sp - se * se))) / 0.2887 : 0;
  // the wrap: 2-12 px by the plate's light round the element
  const box: [number, number, number, number] = [p.rect[0], p.rect[1], p.rect[0] + p.rect[2], p.rect[1] + p.rect[3]];
  const lightK = clamp((lumaUnder(pl.m, pl.view, box) ?? 0.18) / 0.5), wrap = pl.wrap ?? 1;
  const wrapR = (2 + 10 * lightK) * Math.min(1, wrap), wrapK = (0.25 + 0.5 * lightK) * wrap;
  // the plate's lens (View.lens): the element as soft as the plate is at the depth of its foot
  const foot: [number, number] | null = pl.foot === null ? null : pl.foot ?? [p.rect[0] + p.rect[2] / 2, p.rect[1] + p.rect[3]] as [number, number], lens = pl.view.lens;
  const d = lens && foot ? depthAt(lens.depth, pl.m, pl.view, [foot[0], foot[1] - 2]) : null, lensPx = lens && d !== null ? lens.size * Math.abs(d - lens.focus) : 0;
  const blur = Math.max(sharp, lensPx > 1 ? Math.log2(lensPx) : 0);
  const fit: Fit = { grade, blur, wrapR, wrapK, wrapLod: Math.max(0, Math.log2(wrapR / 2) - Math.log2(E)), plateLod: Math.max(0, Math.log2(2 * wrapR) - Math.log2(P)), grain, grainSize: Math.max(1, P), pp };
  if ((!foot && !((pl.lift ?? 0) > 0)) || (pl.shadow ?? 1) <= 0) return fit;

  const hImg = pl.height ?? p.rect[3], light = pl.light ?? (pm ? plateLight(pm) : { x: 0, z: -0.5, hard: 0.3 });
  const f = foot ?? [p.rect[0] + p.rect[2] / 2, p.rect[1] + p.rect[3]];
  const horizonY = pl.ground ? toScreen(pl.m, pl.view, [0, pl.ground.horizon])[1] : f[1] - 0.35 * H;
  const fall = shadowFall(f[1], horizonY, hImg, 1.07 * Math.max(W, H)), sy = light.z * 1.2 * fall;
  catchPass ??= (() => {
    const c = new FSPass(CATCH_FRAG, {
      tex: { value: null }, rect: { value: new THREE.Vector4() }, center: { value: new THREE.Vector2() }, span: { value: new THREE.Vector2() }, srcSize: { value: new THREE.Vector2() }, screen: { value: new THREE.Vector2(W, H) },
      clipKind: { value: 0 }, clipA: { value: new THREE.Vector4() }, clipB: { value: new THREE.Vector4() }, clipTex: { value: null },
      foot: { value: new THREE.Vector2() }, hImg: { value: 1 }, sx: { value: 0 }, sy: { value: 0.1 }, horizonY: { value: 0 }, opacity: { value: 0.5 }, contactK: { value: 0.85 }, soft: { value: 0.04 }, coverBias: { value: 0 }, lensLod: { value: 0 }, drop: { value: 0 }, dropOff: { value: new THREE.Vector2() }, shade: { value: new THREE.Vector3() },
    }, { blending: THREE.CustomBlending, transparent: true });
    // (multiplied into what is there; its alpha left as it was)
    const mt = c.mat;
    mt.blendEquation = THREE.AddEquation; mt.blendSrc = THREE.DstColorFactor; mt.blendDst = THREE.ZeroFactor; mt.blendSrcAlpha = THREE.ZeroFactor; mt.blendDstAlpha = THREE.OneFactor;
    return c;
  })();
  const u = catchPass.u;
  setClip(u, v.clip);
  u.tex!.value = m.tex;
  (u.rect!.value as THREE.Vector4).set(...p.rect);
  (u.center!.value as THREE.Vector2).set(...p.center);
  (u.span!.value as THREE.Vector2).set(...p.span);
  (u.srcSize!.value as THREE.Vector2).set(m.w, m.h);
  (u.foot!.value as THREE.Vector2).set(f[0], f[1]);
  // a floating element's drop shadow: away from the plate's light (down, and across by its side), as soft as it is high
  const lift = pl.lift ?? 0;
  u.drop!.value = lift > 0 ? 2 + 0.8 * lift * (1.2 - 0.6 * light.hard) : 0;
  (u.dropOff!.value as THREE.Vector2).set(-light.x * 0.7 * lift, lift);
  u.hImg!.value = hImg;
  u.sx!.value = -light.x * 1.2;
  u.sy!.value = Math.sign(sy || -1) * Math.max(0.08, Math.abs(sy));
  u.horizonY!.value = horizonY;
  u.opacity!.value = (lift > 0 ? 0.45 + 0.3 * light.hard : 0.55 + 0.35 * light.hard) * (pl.shadow ?? 1) * (v.opacity ?? 1);
  u.contactK!.value = 0.85 * (pl.shadow ?? 1) * (v.opacity ?? 1);
  u.soft!.value = 0.01 + 0.04 * (1 - light.hard);
  u.coverBias!.value = -Math.log2(E);
  u.lensLod!.value = lensPx > 1 ? Math.log2(lensPx) : 0;
  // the shadow takes the plate's own cast (its mean light's colour), never a neutral grey
  const mean = plate?.mean ?? [1, 1, 1], top = Math.max(...mean, 1e-4);
  (u.shade!.value as THREE.Vector3).set(...(mean.map((c) => 0.3 * (0.5 + 0.5 * (c / top))) as [number, number, number]));
  catchPass.render(r, out);
  return fit;
}

/** The plate's uniforms on the element's draw (all off without one). */
function setIntegrate(u: Record<string, THREE.IUniform>, pl: Plate | undefined, f: Fit | null) {
  u.wrapK!.value = 0; u.grainAmt!.value = 0; u.defringe!.value = pl && pl.defringe !== false ? 1 : 0;
  if (!pl || !f) return;
  u.plateTex!.value = pl.m.tex;
  (u.pRect!.value as THREE.Vector4).set(...f.pp.rect);
  (u.pCenter!.value as THREE.Vector2).set(...f.pp.center);
  (u.pSpan!.value as THREE.Vector2).set(...f.pp.span);
  (u.pSize!.value as THREE.Vector2).set(pl.m.w, pl.m.h);
  u.pExposure!.value = pl.view.grade?.exposure ?? 1;
  u.wrapR!.value = f.wrapR; u.wrapK!.value = f.wrapK; u.wrapLod!.value = f.wrapLod; u.plateLod!.value = f.plateLod;
  u.grainAmt!.value = f.grain; u.grainSize!.value = f.grainSize;
  // (held: the plate's name seeds one pattern for the shot, as post's held grain does)
  u.grainSeed!.value = [...pl.m.name].reduce((h, ch) => (h * 31 + ch.charCodeAt(0)) % 997, 7);
}
