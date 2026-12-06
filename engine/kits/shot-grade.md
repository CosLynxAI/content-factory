# shot-grade
custom kit | scene src/scenes/example-shot.ts | plate plates/shot-grade.jpg
MARK (the owner's selection): merge, with its group, into the kit shot
DOES: [takes image] THE SHOT IN FILM WORDS (src/engine/shot.ts, ENGINE.md 2.1). (its id sets variant grade)
PLATE (a demo on made-up material: a beat draws its own subject): A colour script across three acts on one moving photo: cold graphite blue with a blue-cyan split, sodium amber flooding in on the word that turns it, then blue again with the amber's warmth kept in the highlights, each turn eased over half a second; a sticker names the script.
CALLS: type tag, shot, depth parallax
PARAMS: every param its scene takes is on kits/shot.md
DIALS: on kits/shot.md
RECIPE (the plate's own setting: node run.js kits recipe shot-grade [--max]): {"kit":"shot-grade","params":{"variant":"grade","turnWord":"turns"}}
WITH (a menu, never a mandate; each is a few lines of glue): `frameFor(size, box)` a shot size (extreme wide, wide, medium, close, insert) as a camera key for `Cam2D` or a View; `keyLight(side)` a key over any 2D picture, `aimLight(world, side)` the same on a Stage; `gradeAt(acts, t)` a colour script over any kit's beat; `lensLayers` over parallax bands
COST: about 63 ms a frame (a 4 s beat about 8 s)
