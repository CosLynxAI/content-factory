# capability-physics-bubbles
3d kit | scene src/scenes/example-capability-physics.ts | plate plates/capability-physics-bubbles.jpg | motion strip plates/strips/capability-physics-bubbles.jpg (frames at 0.00, 0.30, 0.60, 1.00, 1.60, 3.00 s, left to right)
MARK (the owner's selection): merge, with its group, into the kit physics
DOES: [takes images] THINGS WITH WEIGHT, BAKED (src/engine/physics.ts). (its id sets show bubbles)
PLATE (a demo on made-up material: a beat draws its own subject): Round crops of real photos rushing in from round the frame and packing into one cluster, each pushed off its neighbours, the largest in the middle.
CALLS: 3D stage, lit set
PARAMS: every param its scene takes is on kits/capability-physics.md
DIALS: on kits/capability-physics.md
RECIPE (the plate's own setting: node run.js kits recipe capability-physics-bubbles [--max]): {"kit":"capability-physics-bubbles","params":{"show":"bubbles"}}
WITH (a menu, never a mandate; each is a few lines of glue): `cardAtlas` takes any canvas (a kit's `layer.canvas`, photos, logos) as the bodies' faces; `rope`, `cloth`, `blob` pinned to a bone (`boneAnchor`) or to a point followed through footage (`trackAnchor`); `packBake` circles packed (d3-force); `drawDotted`; a bake handed to mograph clones (`Clones.use`)
COST: about 66 ms a frame (a 4 s beat about 8 s)
