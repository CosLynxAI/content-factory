// Gaussian splats: a product or a store captured on a phone (Polycam, Luma, Scaniverse) shown as it was
// captured, every splat at its place and colour, through Spark (MIT, WebGL2; vendored: vendor/spark). A Splat stands
// in the 3D set as a MediaPlane does: its own small scene drawn after the Stage with the Stage's camera, depth-tested
// against what the Stage drew. Spark sorts the splats for the camera in a worker, so prepare(t) (awaited before every
// frame) sorts them for that frame's camera: a frame is the same at any seek.
//
//   this.splat = await Splat.load(this.ctx.renderer, 'media/shoe.spz');     // in init(): .spz, .splat, .ksplat, a splat .ply, .sog
//   override async prepare(t: number) { this.place(t); await this.splat.sort(this.st.cam); }
//   this.st.render(r, out); this.splat.render(r, out, this.st.cam);          // in render()
//   Splat.photo(renderer, canvas, depth, { plate })                          // a photo, its depth map and clean plate (the lift gate's) as splats
import * as THREE from 'three';
import { SparkRenderer, SplatMesh, type PackedSplats } from './vendor/spark/index.js';

/** The splat files a scene loads (a .ply may be a mesh: loadModel takes those; one with splat fields is loaded here). */
const SPLAT_FILE = /\.(spz|splat|ksplat|ply|sog)$/i;

export class Splat {
  readonly scene = new THREE.Scene();
  private spark: SparkRenderer;

  private constructor(renderer: THREE.WebGLRenderer, readonly mesh: SplatMesh) {
    // (no update of its own each draw: sort() places it for the frame's camera before the frame is drawn)
    this.spark = new SparkRenderer({ renderer, autoUpdate: false });
    this.scene.add(this.spark, mesh);
  }

  /** A splat file the page serves ('media/<file>'), loaded whole. Captures are often Y-down: turn `mesh` (mesh.rotation.x = Math.PI) to stand it up. */
  static async load(renderer: THREE.WebGLRenderer, url: string) {
    if (!SPLAT_FILE.test(url)) throw new Error(`splat ${url}: not a splat file (spz, splat, ksplat, ply, sog)`);
    const mesh = new SplatMesh({ url });
    try { await mesh.initialized; } catch (e) { throw new Error(`splat ${url} could not be read: ${(e as Error).message}`); }
    return new Splat(renderer, mesh);
  }

  /**
   * A photo stood up in depth as splats: one round splat each `step` px of `pic`, pushed back by its `depth` (the lift
   * gate's depth map, white near) across `deep` world units, the picture `width` units wide, centred on the origin. The
   * camera moving round it sees true parallax. Where the depth jumps (a subject's outline) no splat is stood: one there
   * would hang between the two depths as a ghost of the outline. With `plate` (the lift gate's clean plate: the photo
   * with its subject painted out) a back layer of it stands behind the subject at the depth round it, so what the
   * camera's move uncovers is the place behind, never a hole. With `cut` (its cut-out) its `subject` is the cut-out's middle.
   */
  static async photo(renderer: THREE.WebGLRenderer, pic: HTMLCanvasElement, depth: HTMLCanvasElement, o: { step?: number; width?: number; deep?: number; plate?: HTMLCanvasElement | null; cut?: HTMLCanvasElement | null } = {}) {
    const step = Math.max(1, o.step ?? 3), width = o.width ?? 4, deep = o.deep ?? 2.5, w = pic.width, h = pic.height, k = width / w;
    const read = (cv: HTMLCanvasElement) => { const c = document.createElement('canvas'); c.width = w; c.height = h; const x = c.getContext('2d')!; x.drawImage(cv, 0, 0, w, h); return x.getImageData(0, 0, w, h).data; };
    // (a sidecar is stretched over the photo: a different aspect is another picture's map, not this one's)
    for (const [name, cv] of [['depth', depth], ['plate', o.plate], ['cut', o.cut]] as const) {
      if (cv && Math.abs(cv.width / cv.height / (w / h) - 1) > 0.03) throw new Error(`Splat.photo: the ${name} map is ${cv.width}x${cv.height}, not the photo's ${w}x${h} aspect: it belongs to another picture`);
    }
    const rgb = read(pic), z = read(depth), back = o.plate ? read(o.plate) : null, cut = o.cut ? read(o.cut) : null;
    const near = (x: number, y: number) => z[(Math.min(h - 1, Math.max(0, y)) * w + Math.min(w - 1, Math.max(0, x))) * 4]! / 255;
    const edge = (x: number, y: number) => { const v = near(x, y), r = step + 1; return Math.max(...[[r, 0], [-r, 0], [0, r], [0, -r]].map(([dx, dy]) => Math.abs(near(x + dx!, y + dy!) - v))) > 0.06; };
    // the back layer's depth: the farthest depth within 3% of the width (a min filter of the near map), so it stands behind the subject's outline
    const far = minFilter(Array.from({ length: w * h }, (_, i) => z[i * 4]! / 255), w, h, Math.round(w * 0.03));
    // under the cut-out the window is too narrow for a wide subject (its core would keep its own depth and leave a hole there that the
    // camera's move uncovers): there it stands at the farther of the window's depths either side of the subject on its row
    const inCut = (i: number) => !!cut && cut[i * 4 + 3]! > 128;
    if (cut) for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) {
      if (!inCut(y * w + x)) continue;
      let x1 = x;
      while (x1 < w && inCut(y * w + x1)) x1++;
      const d = Math.min(x > 0 ? far[y * w + x - 1]! : 1, x1 < w ? far[y * w + x1]! : 1);
      for (let k = x; k < x1; k++) far[y * w + k] = d;
      x = x1;
    }
    const p = new THREE.Vector3(), s = new THREE.Vector3(), q = new THREE.Quaternion(), c = new THREE.Color();
    const n = Math.ceil(w / step) * Math.ceil(h / step);
    const mesh = new SplatMesh({
      maxSplats: 2 * n,
      constructSplats: (out: PackedSplats) => {
        const put = (x: number, y: number, d: number, px: Uint8ClampedArray) => {
          const i = (y * w + x) * 4, r = step * k * 0.62 * (1 + d / 6);
          // (a splat further back is wider by the same share, so the picture seen from the front has no holes)
          p.set((x - w / 2) * k * (1 + d / 6), (h / 2 - y) * k * (1 + d / 6), -d);
          out.pushSplat(p, s.set(r, r, r * 0.4), q, 1, c.setRGB(px[i]! / 255, px[i + 1]! / 255, px[i + 2]! / 255, THREE.SRGBColorSpace));
        };
        for (let y = 0; y < h; y += step) for (let x = 0; x < w; x += step) {
          const e = edge(x, y), f = far[y * w + x]!;
          if (!e) put(x, y, (1 - near(x, y)) * deep, rgb);
          // the back layer: behind the near front (the plate: the photo there would be a second subject), and wherever an outline splat
          // was dropped (the plate, else the photo); not where the photo is already far, as it would sit on it
          if (e || (back && (inCut(y * w + x) || near(x, y) - f > 0.06))) put(x, y, (1 - f) * deep + 0.02, back ?? rgb);
        }
      },
    });
    await mesh.initialized;
    // its subject: the middle of the lift gate's cut-out (what the photo is of), at its depth, where a camera aims
    const out = new Splat(renderer, mesh);
    if (cut) {
      let sx = 0, sy = 0, sz = 0, sn = 0;
      for (let y = 0; y < h; y += 4) for (let x = 0; x < w; x += 4) if (inCut(y * w + x)) { sx += x; sy += y; sz += near(x, y); sn++; }
      const d = sn ? (1 - sz / sn) * deep : 0;
      if (sn) out.subject.set((sx / sn - w / 2) * k * (1 + d / 6), (h / 2 - sy / sn) * k * (1 + d / 6), -d);
    }
    return out;
  }

  /** Where its subject stands (Splat.photo with a cut: the cut-out's middle at its depth; else the origin, where a scene fits a capture). */
  readonly subject = new THREE.Vector3();

  /** Sorts the splats for `cam` as it stands now: call it in the scene's prepare(t), after placing the camera for t. */
  async sort(cam: THREE.Camera) {
    cam.updateMatrixWorld();
    await this.spark.update({ scene: this.scene, camera: cam });
  }

  /** Draws the splats into `out` over what it holds, depth-tested against the Stage drawn just before it with the same camera. */
  render(renderer: THREE.WebGLRenderer, out: THREE.WebGLRenderTarget, cam: THREE.Camera) {
    renderer.setRenderTarget(out);
    renderer.render(this.scene, cam);
  }

  dispose() { this.mesh.dispose(); this.spark.dispose(); }
}

/** The least of `v` (w x h) within `r` of each place (a square window, two passes): an erosion of the near map. */
function minFilter(v: number[], w: number, h: number, r: number) {
  const a = new Float32Array(w * h), b = new Float32Array(w * h);
  for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) { let m = 1; for (let d = Math.max(0, x - r); d <= Math.min(w - 1, x + r); d++) m = Math.min(m, v[y * w + d]!); a[y * w + x] = m; }
  for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) { let m = 1; for (let d = Math.max(0, y - r); d <= Math.min(h - 1, y + r); d++) m = Math.min(m, a[d * w + x]!); b[y * w + x] = m; }
  return b;
}
