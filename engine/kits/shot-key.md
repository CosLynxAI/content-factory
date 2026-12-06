# shot-key
custom kit | scene src/scenes/example-shot.ts | plate plates/shot-key.jpg
MARK (the owner's selection): merge, with its group, into the kit shot
DOES: [takes image] THE SHOT IN FILM WORDS (src/engine/shot.ts, ENGINE.md 2.1). (its id sets variant key)
PLATE (a demo on made-up material: a beat draws its own subject): A motivated key light on a real object: a hard warm window light from the upper left falling across an old computer at eight to one to a cool fill, the far side in shadow, a warm rim on the edges that face the window, the light drifting as a cloud passes while the camera pushes in; a sticker names the light.
CALLS: type tag, shot, depth parallax
PARAMS: every param its scene takes is on kits/shot.md
DIALS: on kits/shot.md
RECIPE (the plate's own setting: node run.js kits recipe shot-key [--max]): {"kit":"shot-key","params":{"variant":"key"}}
WITH (a menu, never a mandate; each is a few lines of glue): `frameFor(size, box)` a shot size (extreme wide, wide, medium, close, insert) as a camera key for `Cam2D` or a View; `keyLight(side)` a key over any 2D picture, `aimLight(world, side)` the same on a Stage; `gradeAt(acts, t)` a colour script over any kit's beat; `lensLayers` over parallax bands
COST: about 162 ms a frame (a 4 s beat about 19 s)
