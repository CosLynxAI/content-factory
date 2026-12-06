// EXAMPLE (a starting point, not a look): A REAL OBJECT OPENED UP IN 3D AS A STUDIO RENDER SHOWS ONE (glass
// casing, section, exploded view). Standing in a seamless cove under a strong key and a bright rim, each part smooth in its own material (metal
// mirroring the room, satin plastic, matte rubber), its casing a clear grey glass, a section through the rest with each
// cut face solid in its part's colour, the parts sliding apart along an axis, one broad red arrow driving into the
// part it acts on, the named parts on black tags on clear ground, each on a fine leader ending in a dot on its part,
// the title a small card over the render, and the camera pushing in on the part the line is about.
// with: a real model (`loadModel`, `pick`, `assemblyOf`) cut like a built one; `carve(geometry, cutters, op)` subtract,
//   intersect, add; `cutCallout`, `labelColumn`; the cut set over footage on a solved camera (`solvedCamera`) or a photo's
//   ground (`loadGround`, `world.catcher`); the Stage drawn into a target is a picture for any seam or `MediaPlane`
// options: `keys` (the section's moves: at, yaw, tilt, reach, move, ease: a cut that travels, turns or opens a notch),
//   `origin`, `side` (the notch's stop plane: right, left, top); a part's `cap` (false leaves an open shell hollow),
//   `section` (its cap's hatch), `edges` (its hairlines, false for none), `ghost` (glass on its word), `occludes` (hides
//   what is behind it from anchors).
// params: { model: {title?, parts: 1-30 [{name, label?, shape: 'box' | 'cylinder' | 'tube' | 'ring' | 'cone' | 'sphere' |
// 'capsule' | 'spring' | 'gear' | 'blades' | 'profile' | 'outline' | 'pipe' | 'dial', at: [x,y,z], axis?, size?, r?, length?, rIn?, r1?,
// points?, coils?, wire?, teeth?, wall?, finish?: ModelFinish, color?, detail?: 'cells' | 'traces' | 'grain' | 'ribs' | 'knurl' | 'mesh' | 'print' |
// 'brushed', detailSize?, text?, repeat?, move?, spin?, word?, glass?: true | word, cut?, lit?}], cutWord?,
// focus?, focusWord?, dimension: {part, label, axis?}, apart?: {word?, axis?, gap?, parts?}, arrow?: {from, to? | around?,
// label?, word?}, stack?: {parts, label, axis?, word?}} }.
// FIRST, A REAL MODEL: look for a real 3D model of the thing before building one (the model finder,
// `node lib/models3d.js "<its plain name>"`, lists CC0 and CC BY models as direct .glb files with their
// credit; take one through the media gate, which writes the credit, or use a model file already in the workspace).
// Real geometry is what makes the frame read as the thing: its true parts in their true places, which no build from
// shapes matches. Read the model's report and sheet (below), then cut it, glass its shell, slide its parts apart
// and name them by its own nodes. Build from shapes only when no model of the thing fits (none found, another
// thing, a photo-textured scan, a game's prop, a room round the thing), or to add what a model lacks inside it. A model
// of one mesh is still the thing's true shell: it is cut and capped on the section, its works built inside it.
// Model the subject's own mechanism, never stand-ins: each part in its true form, colour and finish, at its true size
// and place, 14-26 entries, the small ones too (screws, ribs, contacts, seams, a printed face) that make it read as
// the real thing; a plain structure gets the fittings a real one carries (its pipes in and out, valves, hatches,
// ladders, rails), never a bare silhouette.
// Where the real thing is many of one part (a die's transistors and wires, a comb's cells, a cable's strands, a wall's
// bricks), build them as copies at their true pitch filling their whole area (`repeat`, up to 64 a row and 400 a
// part), so the density itself reads as the thing, never a few large stand-ins; a `dimension` on such a part measures one copy.
// A turned part (a nozzle, a piston, a bottle, a valve stem) is a `profile`: its outline as
// [radius, along] points revolved about its axis; a cut or stamped part (a lever, a bracket, a cam, a key, a contact) is
// an `outline`: its [x, y] points face-on, `length` thick along its axis (across x its drawing stays upright, its x
// along z); a part of several forms is several entries under one name, which move, come apart, are named, framed
// and measured as one. A rotor's or a fan's blades are `blades`: `teeth` twisted airfoil blades from the hub `rIn`
// to the tip `r`, `length` their depth along the axis. A ring of copies round an axis (a stage of vanes, the bolts
// round a flange) is one part with `repeat: {n, around: [x,y,z], axis}`; a bent tube, wire or hose is a `pipe`
// through `points` [[x,y,z], ...] with its `r`. A `dial` is a disc (r, length thick, facing along its axis, default z) whose face is printed as
// one: a rim ring, ticks and its `text` split at spaces as the numbers round it ('0 1 2 3 4 5 6 7 8 9' by default):
// a meter's register, a gauge, a lock's ring, a clock face; its pointer is an `outline` that `spin`s over it.
// Build it as it is put together, one compact assembly: each inner part inside the bore, slot or housing that holds
// it at its true place (a lock's pins in bores through its plug and shell, a valve in its seat, cells in their can),
// never beside it or floating, so the section through the middle bares them in place, layer by named layer.
// Give each surface its own `detail` at its true `detailSize` (a board's traces, a comb's cells, wood's grain, a
// grille's holes, windings or fins as ribs, a knurled grip); it is pressed into the surface and catches the light.
// Where the subject carries words or marks, give that part its real `text` (a chip's marking, a key's legend, a dial's
// numbers, a plate's rating, an inscription's own lines; a dial's numbers are a `dial`): it is printed and pressed in
// once across the face of the part that carries it in the real thing (a nameplate lies flush on its body, never a
// sign standing up on its own),
// and the section leaves it whole (the section cuts away everything else in front of the model's middle, so a face
// that must be read is a `text` part or `cut: false`). Colours as the real thing's, light against dark so each part
// reads off its neighbours: a metal part in a metal finish (steel, brass, copper, never a coloured plastic), a body in
// its real neutral (off-white, grey, black), a strong colour only where the real part has one. The camera frames the
// working parts (those named, moving, spinning, lit, apart, the arrow's and the focus; a long thing lies diagonal across
// the frame) and lets a plain part round
// them (a backing plate, a wall, a mount) run off the frame: build what the line is about, and leave out a slab that
// carries nothing of it rather than letting it fill the frame. A casing is glass only where the real one is seen through; a flat panel lying over the
// working parts (a cover, a lid, a screen) is left out or slid `apart`, so the insides fill the frame.
// A casing that is opaque in the real thing (a cabinet, a cassette, a safe, a tank, a can, a meter's case) is
// hollow: give its box, cylinder, cone, sphere, capsule or profile its true `wall` thickness and its real finish. The
// section cuts it on one plane (leaning back to face the camera) and caps its walls solid in its colour, so what it
// holds stands bared in place and each cut layer reads as a band: a true section, never a ghost shell. What holds
// another part is cut, what is held stands whole in its bore (a lock's pins, a shaft, a spring, a gear, blades);
// `cut` overrides it. Glass is
// for a casing the real one is clear (a jar, a bulb, a watch glass, a sight tube).
// Build each component from its real pieces, several entries under one name: a cassette's note stack as thin
// sheets repeated, its spring pusher (a spring and a plate), its shutter; a gauge's `dial` with its scale's real
// numbers, its needle an `outline` that spins, its bezel a `tube`; a roller's rubber sleeve on its steel shaft.
// When the subject is not itself an object (a process, a rule, an account), open the physical thing at its heart that the
// line is about (the meter, the card's chip, the valve, the lock), never labelled blocks. Show it working: slide its
// parts `apart` along its main axis (the exploded view) and run the `arrow` through it for the one force or flow the
// line is about, and catch it mid-action: the part that acts `move`s on its word or `spin`s;
// a part that moves or spins leaves faint copies at its earlier places and turns (a gear's, a lever's, a pointer's
// turn shows; a plain disc's does not), so a still shows what acted and which way.
// Its key beats, each mid-action: (1) the arrow's word + 0.4 s in the wide view, the parts apart and the arrow
// driving into the part it acts on while that part `move`s on the same word (give the arrow and the acting part's
// move one word, at least 2.5 s after cutWord); (2) focusWord + 1.6 s, the camera landed close on the focus part,
// its `spin` or `move` running, its tag and its `dimension` on (always give one: the focus part's true size in a real
// unit, mm, cm, m or in, along the axis that shows it; a size in a model's 'units' or one too small on screen to
// read is not drawn; it stands beside the part, or with no room there runs across the part, its size in a block clear of the tags; it shows in the wide view too unless a `stack` does). Every frame
// carries one measure: where the line is about layers (a stack of plates, cells, strata, windings, coats), give
// `stack` the stacked parts in order, its label the count or what they are; a brace stands beside them in the wide
// view, each layer named on its tick where the names have room, else the label alone at its point. A part the arrow or the stack names stays whole in front of the section. The focus is the part with working detail (teeth, a spring, contacts, words), never a plain
// slab, and it acts in the close-up: give it its `spin` or `move` there, and the close-up draws its own smaller arrow,
// a turn round it or a push beside it, so the close-up is the part working, never a slide of it;
// the camera dives through any glass until it spans 60% of the frame's width, the assembly round it still in view. A big object is cropped as a close render crops: the
// camera fills the frame with it. Name at most 4 parts (label: false on the rest; the focus and a lit part are named
// first): each tag sits off its own part with a pointer onto it. Keep words above y 1340 (factory captions occupy
// y 1366..1496).
// A REAL MODEL, read before use (bun scripts/render.ts model media/<file>: six views, a section, x-ray, its parts map,
// and every node's id, name, triangles, size, centre and whether its surface is closed: a closed one, or one with only
// pinholes, is capped solid in its colour where the section cuts it; one open wide shows its hollow). The engine
// clears what stands round the thing (a skybox's sphere, a studio dome, a ground plane; the report names them) and
// splits a model whose solids were merged into one mesh into its pieces ('<mesh> piece 1', largest first), so each
// can be named, moved or slid apart. `file` loads it in the same studio; each part is its `nodes` (no shape or `at`),
// cut, ghosted, slid apart, moved, spun and named as a built part is, its tag's leader landing on the part itself.
// Name the parts the line is about from the report and the parts map: the working ones (what moves, meshes, carries
// the flow) by their nodes; the shell the eye must see through (a housing, a case, a frame, a cylinder) `glass: true`,
// clear with its edges drawn, or `rest: 'glass'` for all the model no part names; give a part its real `color` where
// the model's is a plain default (a body's tissue, a painted part) and a `finish` for its surface. `apart` with no
// `parts` slides the whole model apart along its axis in the groups its maker built it in (its assembly), the named
// parts with them; with `parts`, only those. A model need not hold every part the line names: what it lacks (the works
// inside an outside-only shell, a piece fused into another mesh that has to move) is built in it as a part with a
// `shape` and `at`, in its units and axes, sized and placed from its report's sizes and centres, the shell `glass` or
// cut to bare them. The section removes what stands wholly in front of the model's middle: put the parts the line
// is about where it bares them, or keep one whole with `cut: false`. A download page is not the file: take the file
// its download link points to. Its units are the model's (its report gives them): at, by and a move's are in them.
// model.file?: 'media/<3D model: .glb, .gltf, .obj, .fbx, .stl, .ply, .3mf or .usdz>', model.turn?: [x, y, z] (degrees, to
// stand it upright, y up), model.rest?: 'solid' | 'glass' | 'hide', part.nodes?: string[] (node names, '*' for any run
// of characters, or report ids 'n12'); built parts may stand beside it in its units.
// under?: 'example-<name>' + underParams?: its params: another kit's own picture in place of the studio's cove, the
// object, its shadows, glass, tags and arrow standing over it (CutModel.render with ground: false): the engine over the
// field it heats, the valve over its own drawing.
import * as THREE from 'three';
import { Scene, type Frame } from '../engine/scene';
import { Stage } from '../engine/stage';
import { CutModel, type ModelParams } from '../engine/model';
import { loadModel } from '../engine/realModel';
import { Inner } from '../engine/inner';

export default class ExampleCutaway extends Scene {
  private st = new Stage({ fov: 30, lines: 160000 });
  private model!: CutModel;
  /** under: the kit example drawn first, the object over it. */
  private under: Inner | null = null;

  override async init() {
    const model = this.ctx.params.model;
    if (!model || !Array.isArray(model.parts) || model.parts.length < 1 || model.parts.length > 30) throw new Error('example-cutaway: params.model.parts must contain 1-30 real parts');
    // (a real model of the subject, when one was found and suits it: its parts are its own nodes)
    const real = typeof model.file === 'string' && model.file ? await loadModel(model.file, this.ctx.renderer) : null;
    this.model = new CutModel(this.ctx, this.st, (w) => this.said(w), model as ModelParams, real);
    if (this.ctx.params.under) this.under = await Inner.load(this.ctx, String(this.ctx.params.under), this.ctx.params.underParams ?? {});
  }

  override prepare(t: number) { return this.under?.prepare(t); }
  override release() { this.under?.release(); }

  override render(f: Frame, out: THREE.WebGLRenderTarget) {
    if (!this.under) return this.model.render(f, out);
    this.under.draw(f, out);
    return this.model.render(f, out, { ground: false });
  }

  override dispose() {
    this.model.dispose();
    this.under?.dispose();
  }
}
