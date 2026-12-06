// Type extruded into 3D: a word's own glyph outlines (any face of the type library, read by opentype.js as
// textPath2D reads them) pushed back into solid letters with a bevelled edge, lit by the Stage's World, standing in a
// set or over a real picture (a photo drawn first, its subject's cut-out drawn after: the word behind the subject).
// The word is one group to place, turn and move; each letter is its own mesh about its own centre, so letters can
// rise, spin or fall one by one. The scene picks the material (world.mats, or its own) and the light.
//
//   const word = new ExtrudedType('DEPTH', 'Anton', { height: 1, depth: 0.4, material: w.mats.satin(LIN.bone) });
//   w.add(word.group);                                   // casts and takes the key's shadow
//   render: word.group.rotation.y = 0.3 * Math.sin(f.t); word.pose(f.t, [{ at: said, stagger: { from: 'center' }, props: { y: -1.2, z: 2, flip: 1.4 } }]);
// (pose: the text animator's states, type.ts textState, on the solid letters: the same moves as the flat type)
import * as THREE from 'three';
import { SVGLoader } from 'three/examples/jsm/loaders/SVGLoader.js';
import { toCreasedNormals } from 'three/examples/jsm/utils/BufferGeometryUtils.js';
import { ot, layout, glyphCommands, textState, type TextAnimator, type TextRun, type GlyphState } from './type';
import { LIN } from './palette';

/** The size the outlines are read at (px): only their proportions are kept. */
const READ = 1000;

export interface ExtrudeOpts {
  /** The cap height, world units (default 1). */
  height?: number;
  /** How deep the letters go, a share of the cap height (default 0.35). */
  depth?: number;
  /** The bevel round each face's edge, a share of the cap height (default 0.025; 0 a sharp edge). */
  bevel?: number;
  /** Extra space between letters, em (default 0). */
  tracking?: number;
  /** Where the word's origin sits along its width (default 'center'); it sits on the baseline, its depth centred on z 0. */
  align?: 'left' | 'center' | 'right';
  /** The letters' material: one for all, or [faces, sides and bevel] (default a warm off-white satin). */
  material?: THREE.Material | [THREE.Material, THREE.Material];
  /** Segments per curve of an outline (default 10: a round letter stays round at full frame). */
  curve?: number;
}

/**
 * Outlines (in their own units, y up) pushed back `depth` world units with a `bevel` round each face's edge, scaled by
 * `k` world units a unit: the one extruder for type and logos (props.ts brandObject). Smooth round a curve, a crisp edge
 * where the face meets the side (normals creased at 35 degrees).
 */
export function extrude(shapes: THREE.Shape[], k: number, depth: number, bevel: number, curve = 10): THREE.BufferGeometry {
  const raw = new THREE.ExtrudeGeometry(shapes, { depth: depth / k, bevelEnabled: bevel > 0, bevelThickness: bevel / k, bevelSize: (bevel / k) * 0.8, bevelSegments: 3, curveSegments: curve });
  raw.scale(k, k, k);
  const geo = toCreasedNormals(raw, (35 * Math.PI) / 180);
  if (geo !== raw) raw.dispose();
  return geo;
}

/** One letter: its mesh (positioned at `rest`, turning about its own centre), its character and its advance. */
export interface Letter3D { ch: string; mesh: THREE.Mesh; rest: THREE.Vector3; width: number; i: number }

/**
 * A word in solid letters: `group` (origin on the baseline at `align`), `letters` (each mesh at its rest place inside
 * the group), `width` and `capHeight` in world units. Throws for a face whose licence forbids embedding (its OS/2
 * fsType says restricted): every face in the type library may be embedded.
 */
export class ExtrudedType {
  readonly group = new THREE.Group();
  readonly letters: Letter3D[] = [];
  readonly width: number;
  readonly capHeight: number;
  /** The cap height in em of the read size: the text animator's offsets are in em, so a rise of one cap is `y: capEm`. */
  readonly capEm: number;
  private owned: { dispose(): void }[] = [];
  private run: TextRun;
  private still: GlyphState[];
  private k: number;

  constructor(readonly text: string, family: string, o: ExtrudeOpts = {}) {
    const f = ot(family), fsType = f.tables.os2?.fsType ?? 0;
    if ((fsType & 0xf) === 2) throw new Error(`ExtrudedType: the face "${family}" is licensed with restricted embedding (OS/2 fsType ${fsType}): take another face of the library`);
    // (the cap height in read px: the face's own, else an H's top)
    const capPx = (f.tables.os2?.sCapHeight || f.charToGlyph('H').getBoundingBox().y2 || f.unitsPerEm * 0.7) * (READ / f.unitsPerEm);
    const k = (o.height ?? 1) / capPx;
    this.capHeight = o.height ?? 1;
    this.capEm = capPx / READ;
    const depth = (o.depth ?? 0.35) * this.capHeight, bevel = (o.bevel ?? 0.025) * this.capHeight;
    const mat = o.material ?? this.own(new THREE.MeshPhysicalMaterial({ color: new THREE.Color(...LIN.bone), roughness: 0.38, metalness: 0, clearcoat: 0.4, clearcoatRoughness: 0.35 }));
    const lay = layout(text, family, READ, (o.tracking ?? 0) * READ);
    this.width = lay.width * k;
    this.run = { L: lay, x: 0, y: 0 }; this.still = textState(this.run, 0, []); this.k = k;
    const x0 = o.align === 'left' ? 0 : o.align === 'right' ? -this.width : -this.width / 2;
    for (const g of lay.glyphs) {
      if (!g.ch.trim()) continue;
      // the glyph's outline (y down, in read px) as a ShapePath flipped y up; SVGLoader works out its holes by the
      // nonzero rule, so a face's contour direction (TrueType's or CFF's) never matters
      const sp = new THREE.ShapePath();
      for (const c of glyphCommands(family, g.ch, 0, 0, READ)) {
        if (c.type === 'M') sp.moveTo(c.x, -c.y);
        else if (c.type === 'L') sp.lineTo(c.x, -c.y);
        else if (c.type === 'Q') sp.quadraticCurveTo(c.x1, -c.y1, c.x, -c.y);
        else if (c.type === 'C') sp.bezierCurveTo(c.x1, -c.y1, c.x2, -c.y2, c.x, -c.y);
      }
      (sp as unknown as { userData: unknown }).userData = { style: { fillRule: 'nonzero' } };
      const shapes = SVGLoader.createShapes(sp as unknown as Parameters<typeof SVGLoader.createShapes>[0]);
      if (!shapes.length) continue;
      const geo = this.own(extrude(shapes, k, depth, bevel, o.curve));
      geo.computeBoundingBox();
      const c = geo.boundingBox!.getCenter(new THREE.Vector3());
      geo.translate(-c.x, -c.y, -c.z);
      const mesh = new THREE.Mesh(geo, mat);
      const rest = new THREE.Vector3(x0 + g.x * k + c.x, c.y, 0);
      mesh.position.copy(rest);
      this.group.add(mesh);
      this.letters.push({ ch: g.ch, mesh, rest, width: g.w * k, i: g.i });
    }
  }

  /**
   * Each letter posed by the text animator at t (offsets in em of the cap-height-scaled read size: y up is negative as
   * on the page, z toward the camera; rot about the view axis, flip and spin about the letter's own x and y axes, scale about its
   * centre). Opacity hides a letter under 0.5: solid letters share one material and never fade.
   */
  pose(t: number, anims: TextAnimator[]) {
    const gs = textState(this.run, t, anims), k = this.k;
    for (const l of this.letters) {
      const g = gs.find((s) => s.i === l.i), s0 = this.still.find((s) => s.i === l.i);
      if (!g || !s0) continue;
      l.mesh.position.set(l.rest.x + (g.x - s0.x) * k, l.rest.y - (g.y - s0.y) * k, l.rest.z + g.z * k);
      l.mesh.rotation.set(g.flip, g.spin, -g.rot);
      l.mesh.scale.setScalar(Math.max(1e-4, g.scale));
      l.mesh.visible = g.opacity >= 0.5;
    }
  }

  private own<T extends { dispose(): void }>(x: T): T { this.owned.push(x); return x; }

  /** Frees the letters' geometry (and the default material; a material passed in is its owner's). */
  dispose() {
    this.group.removeFromParent();
    for (const x of this.owned) x.dispose();
    this.owned = [];
  }
}
