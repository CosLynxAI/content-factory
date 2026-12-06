# capability-ribbon
3d kit | scene src/scenes/example-capability-ribbon.ts | plate plates/capability-ribbon.jpg | motion strip plates/strips/capability-ribbon.jpg (frames at 0.00, 0.40, 0.80, 1.30, 1.90, 2.90 s, left to right)
MARK (the owner's selection): keep, as it is, into the kit ribbon
DOES: [takes images, albedo, normal] A RIBBON SWEEPING ROUND THE HERO (src/engine/mograph.ts Ribbon).
PLATE (a demo on made-up material: a beat draws its own subject): The product's real screens as a fanned stack of cards in a lit set; a satin band in the accent sweeps in and coils round them, in front of the stack and behind it, twisting, then its tail follows it out; the key line lands over it.
CALLS: 3D stage, lit set
PARAMS: { images?: string[] ('media/<file>', 1-4 screens: the stack; each card is a landscape window on the screen's top, its full width by 62% of that, so a portrait screen shows its header and first rows: crop a tall screen to a landscape view first), word?: string (the sweep; default 0.5 s in), line?: string (the key line over it, at most 4 words; default 'In one place'), finish?: 'satin' (default) | 'matte' | 'glow', albedo?: 'media/<file>', normal?: 'media/<file>' (the floor's CC0 texture set; without one a procedural plaster) } Every word stays above y 1340: the factory captions the narration in y 1366..1496.
DIALS (each choice its code takes, its range and default; opts.<call>.<option> is set as params.opts.<call>.<option>, an option its calls share told on the first, set on each): finish: satin|matte|glow (default satin)
RECIPE (the plate's own setting: node run.js kits recipe capability-ribbon [--max]): {"kit":"capability-ribbon","params":{"word":"everything","albedo":"media/concrete_floor_worn_001_diff_512.jpg","normal":"media/concrete_floor_worn_001_nor_gl_512.jpg"}}
COST: about 120 ms a frame (a 4 s beat about 14 s)
