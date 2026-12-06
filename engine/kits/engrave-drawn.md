# engrave-drawn
photo kit | scene src/scenes/example-engrave.ts | plate plates/engrave-drawn.jpg
MARK (the owner's selection): merge, with its group, into the kit engrave
DOES: [takes clip] REAL MATERIAL AS AN ENGRAVED PLATE. (its id sets ink light)
PLATE (a demo on made-up material: a beat draws its own subject): No picture of the subject: the valve's parts raised out of the plate as the engraver's die would cut them (each closed part a lit step, the parts inside it a step higher, the stem a rib), cut on by the burin as a scratchboard engraving in its oval medallion on the field of engraved plates; its named parts ringed and keyed from the parts themselves (the poppet first); the label in heavy type, as written, on a dark strip over the plate.
CALLS: engraving
PARAMS: every param its scene takes is on kits/engrave.md
DIALS: on kits/engrave.md
RECIPE (the plate's own setting: node run.js kits recipe engrave-drawn [--max]): {"kit":"engrave-drawn","params":{"ink":"light","word":"opens","label":"The poppet valve, 6 bar","emphasis":["6"]}} (left out, the plate's own drawing: parts)
OPTIONS: every choice its calls take is on kits/engrave.md
WITH (a menu, never a mandate; each is a few lines of glue): `engraveMedia(r, out, m, o)` any Media: a clip, a photo, another kit's render (`targetMedia`), as line work under the View's push and crop; `engraveGround` the engraved ground alone; `scratchMaterial` bone lines cut into black on any 3D mesh in a Stage
COST: about 323 ms a frame (a 4 s beat about 39 s)
CLIP (node run.js kit engrave-drawn): opaque-only: it draws its own ground, so never --alpha
FAILS / KEEP OFF:
- A plate in a treatise is captioned: its number (`fig`, when given) over the label, set wide and heavy as written on a dark strip with a rule under it (the stressed words in the accent), over the plate's top (or low, `labelAt: 'low'`), ...
- The hook; over two beats; small faces lost in line.
