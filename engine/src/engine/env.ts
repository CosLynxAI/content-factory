// The light a lit surface reflects: one environment module for every World, the model studio and the model
// sheet. Every environment is a small scene prefiltered once (PMREM) per renderer and kept for the film:
//   'studio'            (default) a softbox studio: a broad top softbox, two strip lights at the sides, a back strip,
//                        and a floor bounce in the brand's dark, so chrome shows bright bands, dark bands and a clean
//                        edge, and satin a soft gradient, never a grey box
//   { hdri, rotate, blur }   a real place: an equirect .hdr or .exr (loadHdri; Poly Haven's CC0 sets), turned about
//                        the vertical by `rotate` radians and blurred by `blur` (radians of PMREM blur, 0..0.3)
//   { plate, rotate, blur }  the shot's own photo or footage frame wrapped round the set (the picture ahead, its edges behind the camera), so what a 3D object over
//                        the picture reflects is the picture
//
//   const sky = await loadHdri('media/studio_small_09_1k.hdr');
//   new World(st, { light: 'studio', env: { hdri: sky, rotate: 0.6 } });
import * as THREE from 'three';
import { HDRLoader } from 'three/examples/jsm/loaders/HDRLoader.js';
import { EXRLoader } from 'three/examples/jsm/loaders/EXRLoader.js';
import { LIN } from './palette';
import type { Media } from './media';

type RGB = [number, number, number];

export type EnvSpec =
  | 'studio'
  | { hdri: THREE.Texture; rotate?: number; blur?: number }
  | { plate: Media | THREE.Texture; rotate?: number; blur?: number };

/** An equirect .hdr or .exr (linear, half float), for `{ hdri }`. */
export async function loadHdri(url: string): Promise<THREE.DataTexture> {
  const loader = /\.exr$/i.test(url) ? new EXRLoader() : new HDRLoader();
  loader.setDataType(THREE.HalfFloatType);
  const tex = await loader.loadAsync(url);
  tex.mapping = THREE.EquirectangularReflectionMapping;
  tex.colorSpace = THREE.LinearSRGBColorSpace;
  return tex;
}

const SPHERE_VERT = 'varying vec3 vD; void main() { vD = normalize(position); gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0); }';

/** The softbox studio: a light neutral room darkening to a floor in the brand's dark, softboxes as emitting panels. */
function studioScene(floor: RGB) {
  const scene = new THREE.Scene();
  // (the floor bounce is the brand's dark lifted to a reflectable level: a purple brand's chrome picks up purple below)
  const f = floor.map((c) => Math.min(0.12, c * 2.5 + 0.01));
  scene.add(new THREE.Mesh(new THREE.SphereGeometry(10, 48, 24), new THREE.ShaderMaterial({
    side: THREE.BackSide,
    uniforms: { floor: { value: new THREE.Vector3(...f) } },
    vertexShader: SPHERE_VERT,
    fragmentShader: 'uniform vec3 floor; varying vec3 vD; void main() { float y = vD.y; vec3 c = y > 0.0 ? mix(vec3(0.32, 0.32, 0.33), vec3(0.62, 0.62, 0.64), y) : mix(vec3(0.32, 0.32, 0.33), floor, smoothstep(0.0, 0.2, -y)); gl_FragColor = vec4(c, 1.0); }',
  })));
  const box = (w: number, h: number, at: RGB, k: number, warm = 0.95) => {
    const m = new THREE.Mesh(new THREE.PlaneGeometry(w, h), new THREE.MeshBasicMaterial({ color: new THREE.Color(k, k * (0.5 + warm / 2), k * warm), side: THREE.DoubleSide }));
    m.position.set(...at); m.lookAt(0, 0, 0); scene.add(m);
  };
  box(8, 6, [-1, 8, 2], 12);             // the top softbox: the key's broad reflection
  box(1.4, 9, [-7, 2.5, 1], 7, 1);       // strip left: the edge line down a chrome side
  box(1.4, 9, [7, 2.5, -1], 5, 0.9);     // strip right, a touch warmer and lower: the two sides differ
  box(12, 1.2, [0, 3, -8], 6);           // back strip: a rim line on the far edge
  return scene;
}

/** A sphere textured with an equirect (inside view), turned by `rotate`. */
function hdriScene(tex: THREE.Texture, rotate: number) {
  const scene = new THREE.Scene();
  const m = new THREE.Mesh(new THREE.SphereGeometry(10, 64, 32), new THREE.ShaderMaterial({
    side: THREE.BackSide,
    uniforms: { map: { value: tex }, rot: { value: rotate } },
    vertexShader: SPHERE_VERT,
    fragmentShader: 'uniform sampler2D map; uniform float rot; varying vec3 vD; void main() { vec3 d = normalize(vD); float u = atan(d.z, d.x) / 6.2831853 + 0.5 + rot / 6.2831853; float v = asin(clamp(d.y, -1.0, 1.0)) / 3.1415927 + 0.5; gl_FragColor = vec4(min(texture2D(map, vec2(fract(u), v)).rgb, vec3(64.0)), 1.0); }',
  }));
  scene.add(m);
  return scene;
}

/**
 * The picture wrapped round the set: ahead of the camera (-z) the picture itself, out to 90 degrees; behind the camera
 * its edges carried on. What an object reflects has the picture's colours and light, its bright side where the
 * picture's is.
 */
function plateScene(tex: THREE.Texture, rotate: number) {
  const scene = new THREE.Scene();
  scene.add(new THREE.Mesh(new THREE.SphereGeometry(10, 64, 32), new THREE.ShaderMaterial({
    side: THREE.BackSide,
    uniforms: { map: { value: tex }, rot: { value: rotate } },
    vertexShader: SPHERE_VERT,
    fragmentShader: `uniform sampler2D map; uniform float rot; varying vec3 vD;
vec3 lin(vec3 c) { return mix(c / 12.92, pow((c + 0.055) / 1.055, vec3(2.4)), step(0.04045, c)); }
void main() {
  vec3 d = normalize(vD); float c = cos(rot), s = sin(rot); d.xz = mat2(c, -s, s, c) * d.xz;
  // the picture fills the half of the sphere the camera looks into (-z): its centre straight ahead, its edges 90
  // degrees off; behind the camera, where nothing is seen, its edges carry on (a face turned to the camera reflects the
  // picture's surroundings, never its centre)
  float th = acos(clamp(-d.z, -1.0, 1.0));
  vec2 dir = length(d.xy) > 1e-4 ? normalize(d.xy) : vec2(0.0, 1.0);
  vec4 p = texture2D(map, 0.5 + dir * 0.5 * min(th / 1.5707963, 1.0));   // (media is decoded flipped: v runs up, as d.y does)
  gl_FragColor = vec4(lin(p.rgb / max(p.a, 1e-4)), 1.0);
}`,
  })));
  return scene;
}

const cache = new WeakMap<THREE.WebGLRenderer, Map<string, THREE.Texture>>();
const ids = new WeakMap<object, number>();
let nextId = 1;
const idOf = (o: object) => ids.get(o) ?? (ids.set(o, nextId++), nextId - 1);

/**
 * The prefiltered environment for `spec` (made once per renderer and spec, never disposed mid-film). `floor`: the
 * studio's floor bounce colour (linear; default the palette's ink, the brand's dark). A footage plate is wrapped from
 * the frame it shows when first asked (reflections hold its light; re-prefiltering every frame would cost a PMREM a frame).
 * @internal
 */
export function envTexture(renderer: THREE.WebGLRenderer, spec: EnvSpec = 'studio', o: { floor?: RGB } = {}): THREE.Texture {
  const floor = o.floor ?? LIN.ink;
  const src = spec === 'studio' ? null : 'hdri' in spec ? spec.hdri : (spec.plate as Media).tex ?? (spec.plate as THREE.Texture);
  const rotate = spec === 'studio' ? 0 : spec.rotate ?? 0, blur = spec === 'studio' ? 0.02 : Math.min(0.3, Math.max(0, spec.blur ?? (('plate' in spec) ? 0.06 : 0)));
  const key = spec === 'studio' ? `studio:${floor.map((c) => c.toFixed(4))}` : `${'hdri' in spec ? 'hdri' : 'plate'}:${idOf(src!)}:${rotate}:${blur}`;
  let m = cache.get(renderer);
  if (!m) cache.set(renderer, (m = new Map()));
  const hit = m.get(key);
  if (hit) return hit;
  const scene = spec === 'studio' ? studioScene(floor) : 'hdri' in spec ? hdriScene(src!, rotate) : plateScene(src!, rotate);
  const pm = new THREE.PMREMGenerator(renderer);
  const tex = pm.fromScene(scene, blur).texture;
  scene.traverse((x) => { const mesh = x as THREE.Mesh; mesh.geometry?.dispose(); (mesh.material as THREE.Material | undefined)?.dispose?.(); });
  pm.dispose();
  m.set(key, tex);
  return tex;
}

const raw = new WeakMap<THREE.WebGLRenderer, Map<string, THREE.Texture>>();
/**
 * The environment unfiltered, for the path tracer (Tracer), which samples it by direction itself: an hdri's own
 * equirect, the studio's or the plate's scene caught in a cube (512 px a face).
 * @internal
 */
export function envSource(renderer: THREE.WebGLRenderer, spec: EnvSpec = 'studio', o: { floor?: RGB } = {}): THREE.Texture {
  if (spec !== 'studio' && 'hdri' in spec) return spec.hdri;
  const floor = o.floor ?? LIN.ink;
  const src = spec === 'studio' ? null : (spec.plate as Media).tex ?? (spec.plate as THREE.Texture);
  const key = spec === 'studio' ? `studio:${floor.map((c) => c.toFixed(4))}` : `plate:${idOf(src!)}:${spec.rotate ?? 0}`;
  let m = raw.get(renderer);
  if (!m) raw.set(renderer, (m = new Map()));
  const hit = m.get(key);
  if (hit) return hit;
  const scene = spec === 'studio' ? studioScene(floor) : plateScene(src!, spec.rotate ?? 0);
  const rt = new THREE.WebGLCubeRenderTarget(512, { type: THREE.HalfFloatType });
  const prev = renderer.getRenderTarget();
  new THREE.CubeCamera(0.1, 100, rt).update(renderer, scene);
  renderer.setRenderTarget(prev);
  scene.traverse((x) => { const mesh = x as THREE.Mesh; mesh.geometry?.dispose(); (mesh.material as THREE.Material | undefined)?.dispose?.(); });
  m.set(key, rt.texture);
  return rt.texture;
}
