# shot
custom kit | scene src/scenes/example-shot.ts | plate plates/shot.jpg
MARK (the owner's selection): merge, with its group, into the kit shot
DOES: [takes image] THE SHOT IN FILM WORDS (src/engine/shot.ts, ENGINE.md 2.1). (its id sets variant wide)
PLATE (a demo on made-up material: a beat draws its own subject): The shot on a wide lens: one photo's depth planes stretched apart as the camera trucks in close and pushes, the near ground sliding far faster than the train and the mountains, most of it sharp, the frame's edges bent by the barrel; a sticker names the lens.
CALLS: type tag, shot, depth parallax
PARAMS: { variant?: 'wide' | 'key' | 'grade' (default 'wide'), image?: string (wide, grade: a photo with its lift gate files, default 'media/bernina.jpg'; key: any photo, default 'media/pet.jpg'), focus?: [x, y] (key: the picture's px at the frame's centre), turnWord?: string (grade: the second act starts on it, default 2.2 s in), tag?: string (a sticker naming the shot; '' for none), tagWord?: string } Every word stays above y 1340: the factory captions the narration in y 1366..1496.
DIALS (each choice its code takes, its range and default; opts.<call>.<option> is set as params.opts.<call>.<option>, an option its calls share told on the first, set on each): variant: wide|key|grade (default wide)
RECIPE (the plate's own setting: node run.js kits recipe shot [--max]): {"kit":"shot","params":{"variant":"wide"}}
WITH (a menu, never a mandate; each is a few lines of glue): `frameFor(size, box)` a shot size (extreme wide, wide, medium, close, insert) as a camera key for `Cam2D` or a View; `keyLight(side)` a key over any 2D picture, `aimLight(world, side)` the same on a Stage; `gradeAt(acts, t)` a colour script over any kit's beat; `lensLayers` over parallax bands
COST: about 180 ms a frame (a 4 s beat about 22 s)
