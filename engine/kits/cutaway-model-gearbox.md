# cutaway-model-gearbox
cutaway kit | scene src/scenes/example-cutaway.ts | plate plates/cutaway-model-gearbox.jpg
MARK (the owner's selection): merge, with its group, into the kit cutaway
DOES: [takes no media] A REAL OBJECT OPENED UP IN 3D AS A STUDIO RENDER SHOWS ONE (glass casing, section, exploded view). Its plate: A real gearbox model in the studio cove.
PLATE (a demo on made-up material: a beat draws its own subject): A real gearbox model in the studio cove: its frame clear glass, the gear stages sliding apart up the shafts, a brace naming the stages, the pinion driving the output gear; then in on the output gear, measured.
CALLS: real 3D model, 3D stage
PARAMS: every param its scene takes is on kits/cutaway.md
DIALS: on kits/cutaway.md
RECIPE (the plate's own setting: node run.js kits recipe cutaway-model-gearbox [--max]): {"kit":"cutaway-model-gearbox","params":{}} (left out, the plate's own drawing: model)
OPTIONS: every choice its calls take is on kits/cutaway.md
WITH (a menu, never a mandate; each is a few lines of glue): a real model (`loadModel`, `pick`, `assemblyOf`) cut like a built one; `carve(geometry, cutters, op)` subtract, intersect, add; `cutCallout`, `labelColumn`; the cut set over footage on a solved camera (`solvedCamera`) or a photo's ground (`loadGround`, `world.catcher`); the Stage drawn into a target is a picture for any seam or `MediaPlane`
COST: about 1046 ms a frame (a 4 s beat about 126 s)
