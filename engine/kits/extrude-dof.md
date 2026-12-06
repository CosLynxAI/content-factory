# extrude-dof
type kit | scene src/scenes/example-extrude.ts | plate plates/extrude-dof.jpg
MARK (the owner's selection): merge, with its group, into the kit extrude
DOES: [takes image] A GIANT WORD IN SOLID LETTERS STANDING IN THE PHOTO, BEHIND ITS SUBJECT (ExtrudedType, src/engine/type3d.ts). (its id sets finish metal)
PLATE (a demo on made-up material: a beat draws its own subject): The same giant word standing in the Bernina photo in brushed metal letters, seen through a lens: the first letter sharp, the others softening by how far they stand from it as the word turns.
CALLS: 3D stage, extruded type, lit set
PARAMS: every param its scene takes is on kits/extrude.md
DIALS: on kits/extrude.md
RECIPE (the plate's own setting: node run.js kits recipe extrude-dof [--max]): {"kit":"extrude-dof","params":{"word":"ALPS","finish":"metal","riseWord":"Alps","dof":{"letter":0,"range":0.35,"blur":16}}}
COST: about 107 ms a frame (a 4 s beat about 13 s)
