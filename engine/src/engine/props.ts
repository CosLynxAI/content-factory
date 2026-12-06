// Props for a Stage's World (stage.ts), for the beats where 3D is the film's world (ENGINE.md, section 9):
// built once in init(), animated from t, freed with the World. Each takes the World, adds itself and
// exposes its object to place it.
//
//   Phone        a photoreal phone (the default device for a product line): a rounded frame in bead-blasted metal,
//                a frosted back with its camera plateau, the REAL material on its screen under a cover glass that
//                reflects the studio, the island, the side keys
//   Laptop       a photoreal laptop: an aluminium deck with its keys in their well and a glass trackpad, a hinge, the
//                REAL page on the lid's screen behind a thin black bezel with its notch, under a cover glass
//   brandObject  a logo (an SVG) as a solid object: extruded and bevelled, raised on a coin, a badge, a slab or a key
//                cap in one of the World's finishes (chrome, iridescent, glass, satin ...), to spin and flip
//   ToyLaptop    the low-poly set's laptop only (gold-lowpoly-3d-sitcom): a faceted deck at toy scale (its keys a
//                field to stand on), the page on its lid; never a product line's device
//   Figure       a low-poly toy person (gold-lowpoly-3d-sitcom): faceted head and hair, glossy eyes, a hoodie,
//                a head that turns and an arm that points, each set per frame by pose()
//   Card         a polaroid-like print of a real photo or logo, lit as a prop in the set, pinned
//   Terrain      a dark landscape from a height function: contour lines in the Stage's line batch carry it;
//                water that rises
//
// Sizes are world units (a desk is ~0.75 high). The subject fills the frame (a 9:16
// frame is ~1.3 units wide at 4 units away). Keep a Terrain near-black and let its contour lines carry the form.
import * as THREE from 'three';
import { RoundedBoxGeometry } from 'three/examples/jsm/geometries/RoundedBoxGeometry.js';
import { SVGLoader } from 'three/examples/jsm/loaders/SVGLoader.js';
import { mediaCanvas, type Media } from './media';
import { MediaPlane, type PlaneOpts, type World } from './stage';
import { extrude } from './type3d';
import { LIN } from './palette';
import { lerp, clamp, hexToLinear, mulberry32 } from './util';

type RGB = [number, number, number];
const scaled = (c: RGB, k: number): RGB => [c[0] * k, c[1] * k, c[2] * k];

/** A rounded rectangle centred on the origin (a phone's plan, a badge, a screen's glass). @internal */
export function roundRect(w: number, h: number, r: number): THREE.Shape {
  const s = new THREE.Shape(), x = w / 2, y = h / 2;
  r = Math.min(r, x, y);
  s.moveTo(-x + r, -y);
  s.lineTo(x - r, -y); s.quadraticCurveTo(x, -y, x, -y + r);
  s.lineTo(x, y - r); s.quadraticCurveTo(x, y, x - r, y);
  s.lineTo(-x + r, y); s.quadraticCurveTo(-x, y, -x, y - r);
  s.lineTo(-x, -y + r); s.quadraticCurveTo(-x, -y, -x + r, -y);
  return s;
}

/**
 * A screen's cover glass: it adds only what the glass reflects (the studio's softboxes, about 4-8% head on, more at a
 * grazing angle) over the picture under it, as a real phone's or laptop's glass does; never a grey veil.
 */
function coverGlass(w: World) {
  return w.own(new THREE.MeshPhysicalMaterial({ color: 0x000000, roughness: 0.03, metalness: 0, clearcoat: 1, clearcoatRoughness: 0.02, transparent: true, blending: THREE.AdditiveBlending, depthWrite: false }));
}

/** Gloss black: a bezel, an island, a lens. */
const gloss = (w: World, c: RGB = [0.006, 0.006, 0.007]) => w.own(new THREE.MeshPhysicalMaterial({ color: new THREE.Color(...c), roughness: 0.12, metalness: 0, clearcoat: 1, clearcoatRoughness: 0.05 }));

// ---------------------------------------------------------------- Phone

/** A Phone's options: its width (world units; default 0.72, a 71.5 mm phone at 1 unit = 100 mm), its frame and back colours (linear). */
export interface PhoneOpts { width?: number; frame?: RGB; back?: RGB; glow?: number; plane?: PlaneOpts }

/**
 * A photoreal phone standing on its root at its centre, the screen facing +z: a current flagship's proportions (19.5:9
 * screen, 2 mm bezel, a corner radius of 15% of its width, 8 mm deep), a bead-blasted metal frame, side keys, a frosted
 * glass back with a three-lens camera plateau at its top left, the real material on its screen (`plane`: set it per
 * footage frame) under a cover glass that reflects the World's environment. Turn `root` to show its back or edge.
 */
export class Phone {
  readonly root = new THREE.Group();
  readonly plane: MediaPlane;
  readonly width: number;
  readonly height: number;

  constructor(w: World, media: Media, o: PhoneOpts = {}) {
    const W = (this.width = o.width ?? 0.72), H = (this.height = W * 2.056), D = W * 0.109, R = W * 0.15, bev = D * 0.3, m = w.mats;
    const frame = m.metal(o.frame ?? [0.5, 0.5, 0.52], 0.3);
    // the body: the plan's rounded rectangle pushed back, its bevel the frame's rounded edge (caps are glass, sides metal)
    const plan = roundRect(W - bev * 1.6, H - bev * 1.6, R - bev * 0.8);
    const body = new THREE.Mesh(w.own(extrude([plan], 1, D - bev * 2, bev, 24)), [gloss(w), frame]);
    body.position.z = -D / 2 + bev;
    // the back: frosted coloured glass on the back cap, the camera plateau at its top left
    const backMat = w.own(new THREE.MeshPhysicalMaterial({ color: new THREE.Color(...(o.back ?? hexToLinear('#2E3138'))), roughness: 0.55, metalness: 0, clearcoat: 0.4, clearcoatRoughness: 0.45 }));
    const back = new THREE.Mesh(w.own(new THREE.ShapeGeometry(roundRect(W - D * 0.12, H - D * 0.12, R - D * 0.06), 24)), backMat);
    back.position.z = -D / 2 - 0.0004;
    back.rotation.y = Math.PI;
    const P = W * 0.44, plateau = new THREE.Mesh(w.own(extrude([roundRect(P, P, P * 0.24)], 1, D * 0.08, D * 0.06, 16)), [w.own(new THREE.MeshPhysicalMaterial({ color: new THREE.Color(...(o.back ?? hexToLinear('#2E3138'))), roughness: 0.18, metalness: 0, clearcoat: 1, clearcoatRoughness: 0.08 })), frame]);
    plateau.rotation.y = Math.PI;
    plateau.position.set(W / 2 - P / 2 - W * 0.05, H / 2 - P / 2 - W * 0.05, -D / 2 - 0.0005);
    this.root.add(body, back, plateau);
    // three lenses in a triangle: a metal ring, a deep black glass, a pale glint ring inside
    const ring = m.chrome(), lensR = P * 0.19;
    const lensGeo = w.own(new THREE.CylinderGeometry(lensR, lensR * 1.04, D * 0.16, 48).rotateX(Math.PI / 2));
    const glassGeo = w.own(new THREE.SphereGeometry(lensR * 0.82, 32, 16, 0, Math.PI * 2, 0, Math.PI / 2).rotateX(-Math.PI / 2));
    for (const [lx, ly] of [[-0.24, 0.24], [-0.24, -0.24], [0.26, 0]] as const) {
      const at = new THREE.Vector3(plateau.position.x - lx * P, plateau.position.y + ly * P, -D / 2 - D * 0.18);
      const barrel = new THREE.Mesh(lensGeo, ring);
      barrel.position.copy(at);
      const eye = new THREE.Mesh(glassGeo, gloss(w, [0.002, 0.003, 0.006]));
      eye.position.copy(at).setZ(at.z - D * 0.08 - 0.0002);
      eye.scale.z = 0.35;
      this.root.add(barrel, eye);
    }
    // side keys: the action and volume keys on the left edge, the side key on the right
    const key = (y: number, len: number, side: number) => {
      const k = new THREE.Mesh(w.own(new RoundedBoxGeometry(D * 0.18, len, D * 0.42, 3, D * 0.08)), frame);
      k.position.set(side * (W / 2 + D * 0.02), y, 0);
      this.root.add(k);
    };
    key(H * 0.3, W * 0.09, -1); key(H * 0.2, W * 0.18, -1); key(H * 0.07, W * 0.18, -1); key(H * 0.16, W * 0.28, 1);
    // the screen: the real material inside a 2 mm black border, its corners following the frame's
    const bz = W * 0.028, gw = W - bz * 2, gh = H - bz * 2;
    this.plane = w.own(new MediaPlane(media, { width: gw, height: gh, glow: o.glow ?? 0.95, radius: (R - bz) / gw, ...o.plane }));
    this.plane.mesh.position.z = D / 2 + 0.0004;
    this.plane.mesh.userData.noShadow = true;
    // the island: a black pill over the screen's top
    const isl = new THREE.Mesh(w.own(new THREE.ShapeGeometry(roundRect(W * 0.3, W * 0.088, W * 0.044), 16)), gloss(w));
    isl.position.set(0, gh / 2 - W * 0.085, D / 2 + 0.0008);
    const cover = new THREE.Mesh(w.own(new THREE.ShapeGeometry(roundRect(W - bev * 0.4, H - bev * 0.4, R - bev * 0.2), 24)), coverGlass(w));
    cover.position.z = D / 2 + 0.0012;
    cover.renderOrder = 3;
    isl.userData.noShadow = cover.userData.noShadow = true;
    this.root.add(this.plane.mesh, isl, cover);
    w.add(this.root);
  }

  /** The next footage frame (or another source). */
  set(m: Media) { this.plane.set(m); }
}

// ---------------------------------------------------------------- Laptop

/** A Laptop's options: the deck's width (world units, default 3), the lid's angle (degrees), the aluminium's colour (linear). */
export interface LaptopOpts { width?: number; open?: number; glow?: number; body?: RGB; plane?: PlaneOpts }

/** A laptop keyboard's rows: each key's width in key units (a function row at half height, then the five full rows). */
const KEY_ROWS: number[][] = [
  Array(14).fill(14.5 / 14),
  [...Array(13).fill(1), 1.5],
  [1.5, ...Array(12).fill(1), 1],
  [1.75, ...Array(11).fill(1), 1.75],
  [2.25, ...Array(10).fill(1), 2.25],
  [1, 1, 1, 1.25, 5, 1.25, 1, 1, 1, 1],
];

/**
 * A photoreal laptop at any scale (a 14-inch notebook's proportions): `width` the deck's width, its root at the middle
 * of the deck's top. The deck in bead-blasted aluminium, the keys black in their well, a glass trackpad, a dark hinge;
 * the lid hinged at the deck's back edge, open to `open` degrees (default 105), the REAL page on its screen behind a
 * thin black bezel with the camera notch, under a cover glass that reflects the World's environment. glass() is the
 * screen's world centre (a screen fill, a camera's aim).
 */
export class Laptop {
  readonly root = new THREE.Group();
  readonly lid = new THREE.Group();
  readonly plane: MediaPlane;
  readonly width: number;
  readonly depth: number;

  constructor(w: World, media: Media, o: LaptopOpts = {}) {
    const W = (this.width = o.width ?? 3), D = (this.depth = W * 0.708), T = W * 0.034, TL = W * 0.016, m = w.mats;
    // (silver aluminium a shade under white: a softbox on its deck must still read as metal, not paper)
    const alu = m.metal(o.body ?? [0.42, 0.43, 0.45], 0.45);
    const deck = new THREE.Mesh(w.own(new RoundedBoxGeometry(W, T, D, 5, T * 0.45)), alu);
    deck.position.y = -T / 2;
    // the keyboard: a black well, the keys in it row by row (a function row at half height)
    const kbW = W * 0.74, u = kbW / 14.5, gap = u * 0.12, rowsD = u * 5.5 + gap * 5, kz0 = -D / 2 + D * 0.07;
    const well = new THREE.Mesh(w.own(new THREE.PlaneGeometry(kbW + gap * 2, rowsD + gap * 2).rotateX(-Math.PI / 2)), m.matte([0.004, 0.004, 0.005], 0.6));
    well.position.set(0, 0.0004, kz0 + rowsD / 2);
    const keys = new THREE.InstancedMesh(w.own(new RoundedBoxGeometry(1, 1, 1, 2, 0.12)), m.satin([0.012, 0.012, 0.014], 0.5), KEY_ROWS.flat().length);
    let n = 0, z = kz0;
    KEY_ROWS.forEach((row, j) => {
      const rd = (j === 0 ? 0.5 : 1) * u - gap;
      let x = -kbW / 2;
      for (const kw of row) {
        keys.setMatrixAt(n++, new THREE.Matrix4().compose(new THREE.Vector3(x + (kw * u) / 2, T * 0.06, z + rd / 2), new THREE.Quaternion(), new THREE.Vector3(kw * u - gap, T * 0.16, rd)));
        x += kw * u;
      }
      z += rd + gap;
    });
    keys.instanceMatrix.needsUpdate = true;
    // the trackpad: a wide glass panel, smoother than the deck, inset at the front
    const pad = new THREE.Mesh(w.own(new THREE.ShapeGeometry(roundRect(W * 0.42, D * 0.3, W * 0.012), 8).rotateX(-Math.PI / 2)), w.own(new THREE.MeshPhysicalMaterial({ color: new THREE.Color(...scaled(o.body ?? [0.42, 0.43, 0.45], 0.85)), roughness: 0.3, metalness: 0.6, clearcoat: 0.8, clearcoatRoughness: 0.2 })));
    pad.position.set(0, 0.0005, D / 2 - D * 0.2);
    const hinge = new THREE.Mesh(w.own(new THREE.CylinderGeometry(TL * 0.7, TL * 0.7, W * 0.8, 32).rotateZ(Math.PI / 2)), m.metal([0.08, 0.08, 0.09], 0.4));
    hinge.position.set(0, -TL * 0.2, -D / 2 + TL * 0.4);
    // the lid: an aluminium shell, its face black glass, the page inside a thin bezel with the notch at its top
    const LH = D * 0.97, shell = new THREE.Mesh(w.own(new RoundedBoxGeometry(W, LH, TL, 5, TL * 0.45)), alu);
    shell.position.set(0, LH / 2, -TL / 2);
    const face = new THREE.Mesh(w.own(new THREE.ShapeGeometry(roundRect(W - TL * 0.6, LH - TL * 0.6, W * 0.012), 8)), gloss(w));
    face.position.set(0, LH / 2, 0.0004);
    const side = W * 0.022, top = W * 0.026, gw = W - side * 2, gh = Math.min(gw / (media.w / media.h), LH - top - W * 0.03);
    this.plane = w.own(new MediaPlane(media, { width: gw, height: gh, glow: o.glow ?? 0.95, radius: 0.012, ...o.plane }));
    this.plane.mesh.position.set(0, LH - top - gh / 2, 0.0008);
    const notch = new THREE.Mesh(w.own(new THREE.ShapeGeometry(roundRect(W * 0.07, W * 0.022, W * 0.006), 8)), gloss(w));
    notch.position.set(0, LH - top - W * 0.011 + W * 0.004, 0.0012);
    const cover = new THREE.Mesh(w.own(new THREE.ShapeGeometry(roundRect(W - TL * 0.6, LH - TL * 0.6, W * 0.012), 8)), coverGlass(w));
    cover.position.set(0, LH / 2, 0.0016);
    cover.renderOrder = 3;
    this.plane.mesh.userData.noShadow = notch.userData.noShadow = cover.userData.noShadow = true;
    this.lid.add(shell, face, this.plane.mesh, notch, cover);
    this.lid.position.set(0, 0, -D / 2 + TL * 0.4);
    this.lid.rotation.x = -((o.open ?? 105) - 90) * (Math.PI / 180);
    this.root.add(deck, well, keys, pad, hinge, this.lid);
    w.add(this.root);
  }

  /** The screen glass's centre in world space (after the root is placed). */
  glass(): RGB {
    this.root.updateMatrixWorld(true);
    const v = this.plane.mesh.getWorldPosition(new THREE.Vector3());
    return [v.x, v.y, v.z];
  }

  set(m: Media) { this.plane.set(m); }
}

// ---------------------------------------------------------------- brandObject

/** The finishes a brand object takes (World.mats): a mirror, a thin film, real glass, satin plastic, brushed metal, car paint, crystal, velvet. */
export type BrandFinish = 'chrome' | 'iridescent' | 'glass' | 'satin' | 'brushed' | 'carpaint' | 'crystal' | 'velvet';
export interface BrandOpts {
  /** The logo: SVG markup, or a workspace path to an .svg ('media/<file>.svg'). Its filled paths are the logo; strokes are skipped. */
  logo: string;
  /** coin: a turned disc with a raised rim, the logo on both faces; badge: a rounded square tile (an app icon); slab: a bevelled block the logo's shape wide; key: a key cap with the logo on its face. */
  form?: 'coin' | 'badge' | 'slab' | 'key';
  finish?: BrandFinish;
  /** The logo's own finish (default the body's; a satin badge with a chrome logo reads as a product). */
  logoFinish?: BrandFinish;
  /** Colour for satin, car paint, velvet (and a glass tint), linear (default the palette's signal). */
  color?: RGB;
  logoColor?: RGB;
  /** Its size, world units (a coin's diameter; default 1). */
  size?: number;
}

/** A brand object: `root` to place, spin and flip (sub-frame motion blur comes from the engine); `body` the form, `logo` the logo's meshes. */
export interface BrandObject { root: THREE.Group; body: THREE.Mesh; logo: THREE.Group }

/** The logo's filled outlines from SVG markup, flipped y up and centred, in the SVG's units, with their width and height. */
export function logoShapes(svg: string, curve = 12): { shapes: THREE.Shape[]; w: number; h: number } {
  const shapes: THREE.Shape[] = [];
  for (const p of new SVGLoader().parse(svg).paths) {
    const fill = (p.userData as { style?: { fill?: string } } | undefined)?.style?.fill;
    if (fill === 'none' || fill === 'transparent') continue; // shortcut: stroke-only paths are skipped; outline a stroked logo in the SVG first
    for (const s of SVGLoader.createShapes(p)) shapes.push(s);
  }
  if (!shapes.length) throw new Error('brandObject: the logo has no filled path (an SVG with <path>, <circle>, <rect> or <polygon> fills; a stroke-only outline is not drawn, so outline its strokes in the SVG first)');
  // (sampled to points, y flipped as SVG's y runs down, then centred; ExtrudeGeometry winds each outline itself)
  const rings = shapes.map((s) => [s.getPoints(curve), ...s.holes.map((h) => h.getPoints(curve))].map((pts) => pts.map((v) => new THREE.Vector2(v.x, -v.y))));
  const box = new THREE.Box2().setFromPoints(rings.flat(2));
  const c = box.getCenter(new THREE.Vector2()), sz = box.getSize(new THREE.Vector2());
  for (const v of rings.flat(2)) v.sub(c);
  const out = rings.map(([outer, ...holes]) => { const s = new THREE.Shape(outer); s.holes = holes.map((h) => new THREE.Path(h)); return s; });
  return { shapes: out, w: sz.x, h: sz.y };
}

/**
 * A logo as a solid brand object (Pulse It's chrome coin): the SVG's filled outlines extruded with a bevel (type3d.ts's
 * extruder) and raised on its form, both in World materials. Load it in init(); spin, flip or snap `root` in render.
 *   const coin = await brandObject(w, { logo: 'media/mark.svg', form: 'coin', finish: 'iridescent' });
 *   render: coin.root.rotation.y = f.t * 2.4;
 */
export async function brandObject(w: World, o: BrandOpts): Promise<BrandObject> {
  const svg = o.logo.trimStart().startsWith('<') ? o.logo : await (await fetch(o.logo)).text();
  const { shapes, w: lw, h: lh } = logoShapes(svg, 32);
  const S = o.size ?? 1, form = o.form ?? 'coin', m = w.mats;
  const mat = (f: BrandFinish, c: RGB): THREE.Material =>
    f === 'chrome' ? m.chrome() : f === 'iridescent' ? m.iridescent() : f === 'glass' ? m.glass([1, 1, 1], { thickness: S * 0.1, ...(o.color ? { tint: c, depth: S * 0.6 } : {}) })
      : f === 'crystal' ? m.crystal() : f === 'brushed' ? m.brushed() : f === 'carpaint' ? m.carpaint(c) : f === 'velvet' ? m.velvet(c) : m.satin(c, 0.36);
  const bodyMat = mat(o.finish ?? 'chrome', o.color ?? LIN.signal);
  const logoMat = mat(o.logoFinish ?? o.finish ?? 'chrome', o.logoColor ?? o.color ?? LIN.signal);
  const root = new THREE.Group(), logo = new THREE.Group();
  // the form and the logo's box on its face (world units) and how far the face stands out (z)
  let body: THREE.Mesh, face: number, fit: [number, number], two = false;
  if (form === 'coin') {
    // turned: a recessed field inside a raised, rounded rim (the profile from the axis out, top half, mirrored below)
    const R = S / 2, t = S * 0.085, prof: THREE.Vector2[] = [];
    const half: [number, number][] = [[0, t * 0.36], [R * 0.8, t * 0.36], [R * 0.84, t * 0.5], [R * 0.9, t * 0.5]];
    for (let i = 1; i <= 8; i++) { const a = (i / 8) * (Math.PI / 2); half.push([R * 0.9 + Math.sin(a) * R * 0.1, t * 0.5 * Math.cos(a) ** 0.6]); }
    for (const [x, y] of half) prof.push(new THREE.Vector2(x, -y));
    for (const [x, y] of half.slice(0, -1).reverse()) prof.push(new THREE.Vector2(x, y));
    body = new THREE.Mesh(w.own(new THREE.LatheGeometry(prof.map((v) => new THREE.Vector2(v.x, v.y)), 128).rotateX(Math.PI / 2)), bodyMat);
    face = t * 0.36; fit = [R * 1.2, R * 1.2]; two = true;
  } else if (form === 'key') {
    const k = S * 0.5;
    body = new THREE.Mesh(w.own(new RoundedBoxGeometry(S, S, k, 6, S * 0.12)), bodyMat);
    face = k / 2; fit = [S * 0.6, S * 0.6];
  } else {
    // badge: a rounded square tile; slab: a block as wide as the logo's shape asks (bevelled, its edge rounded)
    const bw = form === 'slab' ? S * Math.max(1, Math.min(3, lw / lh)) * 0.9 : S, bh = form === 'slab' ? S * 0.9 : S, d = form === 'slab' ? S * 0.3 : S * 0.14, bev = d * 0.25;
    body = new THREE.Mesh(w.own(extrude([roundRect(bw - bev * 2, bh - bev * 2, form === 'slab' ? S * 0.08 : S * 0.2)], 1, d - bev * 2, bev, 24)), bodyMat);
    body.geometry.translate(0, 0, -(d - bev * 2) / 2);
    face = d / 2; fit = [bw * 0.68, bh * 0.68]; two = form === 'slab';
  }
  // the logo raised on the face (and mirrored onto the back of a coin or slab, so a flip shows it too)
  const k = Math.min(fit[0] / lw, fit[1] / lh), depth = S * 0.035, bevel = S * 0.006;
  const geo = w.own(extrude(shapes, k, depth, bevel, 12));
  for (const side of two ? [1, -1] : [1]) {
    const mesh = new THREE.Mesh(geo, logoMat);
    mesh.position.z = side * face;
    if (side < 0) mesh.rotation.y = Math.PI;
    logo.add(mesh);
  }
  root.add(body, logo);
  w.add(root);
  return { root, body, logo };
}

// ---------------------------------------------------------------- ToyLaptop

/**
 * The low-poly set's laptop (gold-lowpoly-3d-sitcom only; a product line takes Laptop): `width` the deck's width
 * (world units); its root at the middle of the deck's top, so a Figure stood on the keys stands on y 0. The REAL page
 * shows on the lid's glass (`glow` > 1: the screen lights the dark and blooms); `open` is the lid's angle back from the
 * deck (degrees, default 105). glass() is the screen's world centre, for the World's screen fill (w.screen(...)).
 */
export class ToyLaptop {
  readonly root = new THREE.Group();
  readonly lid = new THREE.Group();
  readonly plane: MediaPlane;
  readonly width: number;
  readonly depth: number;

  constructor(w: World, media: Media, o: { width?: number; open?: number; glow?: number; body?: RGB; keys?: RGB; plane?: PlaneOpts } = {}) {
    const W = (this.width = o.width ?? 3), D = (this.depth = W * 0.68), T = W * 0.022, bodyCol = o.body ?? hexToLinear('#3A3D44');
    const body = w.mats.facet(bodyCol, 0.6), keyMat = w.mats.facet(o.keys ?? hexToLinear('#17181C'), 0.75);
    const deck = new THREE.Mesh(w.own(new RoundedBoxGeometry(W, T, D, 2, T * 0.4)), body);
    deck.position.y = -T / 2;
    // the keys: a field of low caps over the deck's back half, the trackpad in front
    const cols = 14, rows = 5, kw = (W * 0.86) / cols, kd = (D * 0.5) / rows;
    const caps = new THREE.InstancedMesh(w.own(new RoundedBoxGeometry(kw * 0.84, T * 0.35, kd * 0.82, 1, T * 0.1)), keyMat, cols * rows);
    for (let j = 0; j < rows; j++) for (let i = 0; i < cols; i++) caps.setMatrixAt(j * cols + i, new THREE.Matrix4().makeTranslation(-W * 0.43 + kw * (i + 0.5), T * 0.12, -D * 0.42 + kd * (j + 0.5)));
    caps.instanceMatrix.needsUpdate = true;
    const pad = new THREE.Mesh(w.own(new THREE.BoxGeometry(W * 0.32, T * 0.1, D * 0.24)), w.mats.facet(scaled(bodyCol, 1.15), 0.5));
    pad.position.set(0, 0, D * 0.3);
    // the lid, hinged at the deck's back edge: its glass the page inside a thin bezel
    const gw = W * 0.92, gh = Math.min(gw / (media.w / media.h), D * 0.95), lh = gh + W * 0.06;
    this.plane = w.own(new MediaPlane(media, { width: gw, height: gh, glow: o.glow ?? 1.35, radius: 0.01, ...o.plane }));
    const shell = new THREE.Mesh(w.own(new RoundedBoxGeometry(W, lh, T * 0.8, 2, T * 0.3)), body);
    shell.position.set(0, lh / 2, -T * 0.4 - 0.002);
    this.plane.mesh.position.set(0, lh / 2, 0.001);
    this.lid.add(shell, this.plane.mesh);
    this.lid.position.set(0, 0, -D / 2);
    this.lid.rotation.x = -((o.open ?? 105) - 90) * (Math.PI / 180);
    this.root.add(deck, caps, pad, this.lid);
    this.plane.mesh.userData.noShadow = true;
    w.add(this.root);
  }

  /** The screen glass's centre in world space (after the root is placed). */
  glass(): RGB {
    this.root.updateMatrixWorld(true);
    const v = this.plane.mesh.getWorldPosition(new THREE.Vector3());
    return [v.x, v.y, v.z];
  }

  set(m: Media) { this.plane.set(m); }
}

// ---------------------------------------------------------------- Figure

/** A Figure's colours (linear) and build. `seed` lays its hair chunks out. */
export interface FigureOpts { height?: number; hoodie?: RGB; trousers?: RGB; skin?: RGB; hair?: RGB; shoes?: RGB; strings?: RGB; seed?: number }

/**
 * A low-poly toy person, `height` world units tall, standing on its root (y 0, facing +z): chunky flat-shaded
 * parts in the facet material, glossy eyes, a contact shadow under its feet. pose() turns its head and points
 * its arm; set it per frame from t (it keeps nothing between frames).
 */
export class Figure {
  readonly root = new THREE.Group();
  readonly head = new THREE.Group();
  readonly armL = new THREE.Group();
  readonly armR = new THREE.Group();
  readonly height: number;
  private brows: THREE.Mesh[] = [];
  private lids: THREE.Mesh[] = [];
  private mouth!: THREE.Mesh;
  private u = 1;

  constructor(w: World, o: FigureOpts = {}) {
    const h = (this.height = o.height ?? 1), u = (this.u = h / 1.12), m = w.mats;
    const box = (sx: number, sy: number, sz: number, mat: THREE.Material, at: RGB, parent: THREE.Object3D = this.root, bevel = 0.012) => {
      const mesh = new THREE.Mesh(w.own(new RoundedBoxGeometry(sx * u, sy * u, sz * u, 1, bevel * u)), mat);
      mesh.position.set(at[0] * u, at[1] * u, at[2] * u);
      parent.add(mesh);
      return mesh;
    };
    const hoodCol = o.hoodie ?? hexToLinear('#2B3550');
    const skin = m.facet(o.skin ?? hexToLinear('#C99572')), hood = m.facet(hoodCol), legs = m.facet(o.trousers ?? hexToLinear('#24262C'));
    const shoes = m.facet(o.shoes ?? hexToLinear('#D9D4CA')), hair = m.facet(o.hair ?? hexToLinear('#2A1B12')), dark = m.facet(hexToLinear('#1A1210'), 0.7);
    for (const sx of [-1, 1]) {
      box(0.11, 0.06, 0.17, shoes, [sx * 0.075, 0.03, 0.02]);
      box(0.1, 0.36, 0.11, legs, [sx * 0.07, 0.24, 0]);
    }
    // the hoodie: a bevelled block, its pocket, its two drawstrings; a collar of hood behind the neck
    box(0.36, 0.38, 0.22, hood, [0, 0.6, 0], this.root, 0.04);
    box(0.22, 0.1, 0.02, m.facet(scaled(hoodCol, 0.75)), [0, 0.5, 0.115]);
    for (const sx of [-1, 1]) box(0.014, 0.1, 0.014, m.facet(o.strings ?? hexToLinear('#D98A3C')), [sx * 0.04, 0.72, 0.118], this.root, 0.003);
    box(0.3, 0.07, 0.12, hood, [0, 0.8, -0.06], this.root, 0.03);
    box(0.08, 0.06, 0.08, skin, [0, 0.82, 0]);
    // arms on shoulder pivots: an upper arm in the hoodie's colour hanging down, a hand
    for (const [arm, sx] of [[this.armL, -1], [this.armR, 1]] as const) {
      arm.position.set(sx * 0.22 * u, 0.76 * u, 0);
      box(0.1, 0.34, 0.11, hood, [0, -0.16, 0], arm, 0.03);
      box(0.08, 0.08, 0.08, skin, [0, -0.36, 0.01], arm);
      this.root.add(arm);
    }
    // the head: a faceted icosahedron, ears, a nose, glossy eyes under dark brows, a mouth; hair as chunky wedges
    this.head.position.set(0, 0.97 * u, 0);
    this.head.add(new THREE.Mesh(w.own(new THREE.IcosahedronGeometry(0.17 * u, 1).scale(1, 1.08, 0.95)), skin));
    for (const sx of [-1, 1]) {
      box(0.03, 0.06, 0.04, skin, [sx * 0.17, 0, -0.01], this.head, 0.006);
      const eye = new THREE.Mesh(w.own(new THREE.SphereGeometry(0.024 * u, 16, 12)), m.eye());
      eye.position.set(sx * 0.062 * u, 0.012 * u, 0.148 * u);
      this.head.add(eye);
      // (its lid: a cap of skin over the eye's top, rolled back to open it; the gold's deadpan is half shut)
      const lid = new THREE.Mesh(w.own(new THREE.SphereGeometry(0.0275 * u, 16, 8, 0, Math.PI * 2, 0, Math.PI / 2)), skin);
      lid.position.copy(eye.position);
      this.head.add(lid);
      this.lids.push(lid);
      this.brows.push(box(0.06, 0.014, 0.02, dark, [sx * 0.062, 0.058, 0.152], this.head, 0.004));
    }
    box(0.03, 0.04, 0.04, skin, [0, -0.025, 0.16], this.head, 0.006);
    this.mouth = box(0.05, 0.012, 0.01, dark, [0, -0.085, 0.146], this.head, 0.003);
    const rnd = mulberry32(o.seed ?? 7);
    for (let i = 0; i < 28; i++) {
      // over the crown and the back of the head, never over the face
      const a = rnd() * Math.PI * 2, el = 0.2 + rnd() * 1.0, r = 0.17;
      const x = Math.cos(a) * Math.cos(el) * r, z = Math.sin(a) * Math.cos(el) * r - 0.02, y = Math.sin(el) * r * 1.05;
      if (z > 0.09 && y < 0.11) continue;
      const chunk = new THREE.Mesh(w.own(new THREE.TetrahedronGeometry((0.06 + rnd() * 0.035) * u, 0).scale(1, 0.55, 1)), hair);
      chunk.position.set(x * u, (y + 0.02) * u, z * u);
      chunk.rotation.set(rnd() * 3, rnd() * 3, rnd() * 3);
      this.head.add(chunk);
    }
    // a faceted cap under the chunks, so no scalp shows between them
    const cap = new THREE.Mesh(w.own(new THREE.SphereGeometry(0.178 * u, 9, 5, 0, Math.PI * 2, 0, Math.PI * 0.42)), hair);
    cap.position.set(0, 0.015 * u, -0.02 * u);
    cap.rotation.x = -0.35;
    this.head.add(cap);
    this.root.add(this.head);
    w.add(this.root);
    this.root.add(w.contact([0, 0, 0], 0.26 * u, 0.85));
  }

  /**
   * The figure this frame: head turned `head` radians (+ to its left), tilted `nod`; the right arm raised `point` (0
   * down, 1 straight out ahead); `react` the face's surprise (0 none, 1 brows up and in, the eyes wide open, the mouth
   * an open o, the head tipped back); `speak` the mouth's opening as it talks (0..1).
   */
  pose(o: { head?: number; nod?: number; point?: number; talk?: number; react?: number; speak?: number } = {}) {
    const rc = clamp(o.react ?? 0), sp = clamp(o.speak ?? 0);
    // (the lids half shut at rest, rolled right back on the reaction)
    for (const l of this.lids) l.rotation.x = -0.15 - 1.05 * rc;
    this.head.rotation.set((o.nod ?? 0) - 0.1 * rc, o.head ?? 0, 0);
    this.brows.forEach((b, i) => { b.position.y = (0.058 + 0.024 * rc) * this.u; b.rotation.z = (i ? -1 : 1) * 0.3 * rc; });
    this.mouth.scale.set(1 - 0.35 * Math.max(rc, sp * 0.5), 1 + 3.2 * Math.max(rc, sp * 0.7), 1);
    const k = clamp(o.point ?? 0), g = clamp(o.talk ?? 0);
    this.armR.rotation.set(-k * 1.45, 0, k * 0.25);
    // (talk: the other hand up and out as it speaks, never a figure standing with both arms down)
    this.armL.rotation.set(-g * 0.95, 0, -0.06 - g * 0.4);
  }
}

// ---------------------------------------------------------------- Card

/**
 * A polaroid-like print of a real photo or logo (`media` loaded with loadImage(url, { canvas: true })): a cream
 * card `width` wide, the picture square in its upper part (centre-cropped), lit by the set like any prop (never
 * self-lit), pinned at its top with a red pin (`pin: false` for none), a little askew. Its root sits at the card's
 * centre, facing +z; `photo` is the picture's mesh (where a logo lifts off from).
 */
export class Card {
  readonly root = new THREE.Group();
  readonly photo: THREE.Mesh;
  readonly width: number;

  constructor(w: World, media: Media, o: { width?: number; pin?: boolean; frame?: RGB; seed?: number } = {}) {
    const W = (this.width = o.width ?? 1), H = W * 1.2, ps = W * 0.86;
    const frame = new THREE.Mesh(w.own(new RoundedBoxGeometry(W, H, W * 0.012, 1, W * 0.004)), w.mats.facet(o.frame ?? hexToLinear('#E6DDC6'), 0.9));
    // the picture centre-cropped to a square, as an sRGB map (from its upright canvas copy: the GL bitmap is gone once uploaded)
    const src = mediaCanvas(media), side = Math.min(src.width, src.height), cv = document.createElement('canvas');
    cv.width = cv.height = Math.min(1024, side);
    cv.getContext('2d')!.drawImage(src, (src.width - side) / 2, (src.height - side) / 2, side, side, 0, 0, cv.width, cv.height);
    const tex = w.own(new THREE.CanvasTexture(cv));
    tex.colorSpace = THREE.SRGBColorSpace;
    tex.anisotropy = 8;
    this.photo = new THREE.Mesh(w.own(new THREE.PlaneGeometry(ps, ps)), w.own(new THREE.MeshStandardMaterial({ map: tex, roughness: 0.55, metalness: 0 })));
    this.photo.position.set(0, H / 2 - W * 0.07 - ps / 2, W * 0.0065);
    this.root.add(frame, this.photo);
    if (o.pin ?? true) {
      const pin = new THREE.Mesh(w.own(new THREE.SphereGeometry(W * 0.045, 12, 8)), w.mats.facet(hexToLinear('#C8281E'), 0.45));
      pin.position.set(0, H / 2 - W * 0.035, W * 0.05);
      this.root.add(pin);
    }
    this.root.rotation.z = (mulberry32(o.seed ?? 3)() - 0.5) * 0.12;
    w.add(this.root);
  }
}

// ---------------------------------------------------------------- Terrain

/**
 * A landscape: height(x, z) over a size x depth rectangle (world units), shaded by the World's light,
 * with a water surface you raise. Keep it dark (`color`) and let its contour lines (contours(), in the
 * Stage's hairlines on top) carry the form.
 */
export class Terrain {
  readonly mesh: THREE.Mesh;
  /** The water surface (a child of `mesh`: place the mesh, the water goes with it). */
  readonly water: THREE.Mesh;
  readonly size: number;
  readonly depth: number;
  constructor(w: World, readonly height: (x: number, z: number) => number, o: { size?: number; depth?: number; segments?: number; color?: RGB; water?: RGB } = {}) {
    const sx = (this.size = o.size ?? 8), sz = (this.depth = o.depth ?? sx), seg = o.segments ?? 200;
    const geo = w.own(new THREE.PlaneGeometry(sx, sz, seg, Math.round((seg * sz) / sx)));
    geo.rotateX(-Math.PI / 2);
    const p = geo.attributes.position!;
    for (let i = 0; i < p.count; i++) p.setY(i, height(p.getX(i), p.getZ(i)));
    geo.computeVertexNormals();
    this.mesh = new THREE.Mesh(geo, w.mats.matte(o.color ?? scaled(LIN.ash, 0.35), 0.9, false));
    const wg = w.own(new THREE.PlaneGeometry(sx, sz));
    wg.rotateX(-Math.PI / 2);
    this.water = new THREE.Mesh(wg, w.own(new THREE.MeshPhysicalMaterial({ color: new THREE.Color(...(o.water ?? scaled(LIN.acid, 0.45))), roughness: 0.06, metalness: 0, transparent: true, opacity: 0.85, clearcoat: 1, envMapIntensity: 2.2 })));
    this.water.visible = false;
    w.add(this.mesh);
    this.mesh.add(this.water);
    this.water.receiveShadow = true;
  }

  /** Water at height y (null: none). */
  setWater(y: number | null) { this.water.visible = y !== null; if (y !== null) this.water.position.y = y; }

  /**
   * Contour lines every `step` of height into a LineBatch (stage.lines) by marching squares on a
   * res x res grid: P(doom)'s map idiom on a solid ground, placed wherever the mesh is. Call each
   * frame after lines.clear(); the segments are computed once (again only when step, res or lift
   * change). Every fifth level is a heavier major line.
   */
  contours(lines: { seg: (ax: number, ay: number, az: number, bx: number, by: number, bz: number, w: number, r: number, g: number, b: number, a?: number) => void }, o: { step: number; res?: number; width?: number; color?: RGB; lift?: number }) {
    const res = o.res ?? 120, col = o.color ?? scaled(LIN.bone, 0.35), lift = o.lift ?? 0.004;
    const key = `${res}|${o.step}|${lift}`;
    if (this.iso?.key !== key) this.iso = { key, segs: this.isolines(res, this.size, this.depth, o.step, lift) };
    this.mesh.updateWorldMatrix(true, false);
    const m = this.mesh.matrixWorld, a = this.va, b = this.vb, segs = this.iso.segs;
    for (let i = 0; i < segs.length; i += 7) {
      const kk = segs[i + 6]!;
      a.set(segs[i]!, segs[i + 1]!, segs[i + 2]!).applyMatrix4(m);
      b.set(segs[i + 3]!, segs[i + 4]!, segs[i + 5]!).applyMatrix4(m);
      lines.seg(a.x, a.y, a.z, b.x, b.y, b.z, (o.width ?? 1.6) * kk, col[0] * kk, col[1] * kk, col[2] * kk, 1);
    }
  }

  private iso: { key: string; segs: number[] } | null = null;
  private va = new THREE.Vector3();
  private vb = new THREE.Vector3();
  private isolines(res: number, sx: number, sz: number, step: number, lift: number) {
    const out: number[] = [];
    const hx = sx / res, hz = sz / res;
    const H = (i: number, j: number) => this.height(-sx / 2 + i * hx, -sz / 2 + j * hz);
    const grid: number[] = [];
    for (let j = 0; j <= res; j++) for (let i = 0; i <= res; i++) grid.push(H(i, j));
    const g = (i: number, j: number) => grid[j * (res + 1) + i]!;
    for (let j = 0; j < res; j++) for (let i = 0; i < res; i++) {
      const a = g(i, j), b = g(i + 1, j), c = g(i + 1, j + 1), d = g(i, j + 1);
      const lo = Math.min(a, b, c, d), hi = Math.max(a, b, c, d);
      for (let lv = Math.ceil(lo / step) * step; lv < hi; lv += step) {
        const pts: [number, number][] = [];
        const edge = (p: number, q: number, x0: number, z0: number, x1: number, z1: number) => { if ((p < lv) !== (q < lv)) { const u = (lv - p) / (q - p); pts.push([lerp(x0, x1, u), lerp(z0, z1, u)]); } };
        edge(a, b, i, j, i + 1, j); edge(b, c, i + 1, j, i + 1, j + 1); edge(c, d, i + 1, j + 1, i, j + 1); edge(d, a, i, j + 1, i, j);
        for (let k = 0; k + 1 < pts.length; k += 2) {
          const [x0, z0] = pts[k]!, [x1, z1] = pts[k + 1]!;
          const major = Math.abs(lv / (step * 5) - Math.round(lv / (step * 5))) < 1e-6;
          out.push(-sx / 2 + x0 * hx, lv + lift, -sz / 2 + z0 * hz, -sx / 2 + x1 * hx, lv + lift, -sz / 2 + z1 * hz, major ? 1.6 : 1);
        }
      }
    }
    return out;
  }
}
