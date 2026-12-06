# capability-physics-strings
3d kit | scene src/scenes/example-capability-physics.ts | plate plates/capability-physics-strings.jpg | motion strip plates/strips/capability-physics-strings.jpg (frames at 0.00, 0.50, 1.10, 2.40, 2.70, 3.20 s, left to right)
MARK (the owner's selection): upgrade, into the kit physics
DOES: [takes images] THINGS WITH WEIGHT, BAKED (src/engine/physics.ts). (its id sets show strings)
PLATE (a demo on made-up material: a beat draws its own subject): A word's letters hung on dotted strings from a bar that drops in from above, the letters swinging in; then the bar tilts and the swing runs along the word.
CALLS: 3D stage, lit set
PARAMS: every param its scene takes is on kits/capability-physics.md
DIALS: on kits/capability-physics.md
RECIPE (the plate's own setting: node run.js kits recipe capability-physics-strings [--max]): {"kit":"capability-physics-strings","params":{"show":"strings","text":"Trillion"}}
WITH (a menu, never a mandate; each is a few lines of glue): `cardAtlas` takes any canvas (a kit's `layer.canvas`, photos, logos) as the bodies' faces; `rope`, `cloth`, `blob` pinned to a bone (`boneAnchor`) or to a point followed through footage (`trackAnchor`); `packBake` circles packed (d3-force); `drawDotted`; a bake handed to mograph clones (`Clones.use`)
COST: about 52 ms a frame (a 4 s beat about 6 s)
