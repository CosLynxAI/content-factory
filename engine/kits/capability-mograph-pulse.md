# capability-mograph-pulse
3d kit | scene src/scenes/example-capability-mograph.ts | plate plates/capability-mograph-pulse.jpg
MARK (the owner's selection): merge, with its group, into the kit mograph
DOES: [takes images] CLONES AND EFFECTORS: MANY OF ONE THING, OR 2-9 REAL PICTURES (CAPTURES, PHOTOS) AS CARDS IN DEPTH, laid out by a rule and moved by fields (src/engine/mograph.ts, the MoGraph layer). Its plate: A field of rounded cubes in the accent and its paper, ring by ring of concentric squares on a wire floor with node dots, rising out of the floor from the ....
PLATE (a demo on made-up material: a beat draws its own subject): A field of rounded cubes in the accent and its paper, ring by ring of concentric squares on a wire floor with node dots, rising out of the floor from the centre as the camera orbits down over it; then one pulse leaving the centre lifts and lights each cube it passes.
CALLS: 3D stage, lit set
PARAMS: every param its scene takes is on kits/capability-mograph.md
DIALS: on kits/capability-mograph.md
RECIPE (the plate's own setting: node run.js kits recipe capability-mograph-pulse [--max]): {"kit":"capability-mograph-pulse","params":{"buildWord":"node","waveWord":"pulse"}}
ALSO IN THIS MODULE (no plate draws these; each is one call): clone (layouts grid, radial, spiral, rings, spline, surface, ring, fan, stack), fields (sphere, plane, wave, random, noise, step, audio, mul, max), Clones.effect / use / drop (a physics bake takes over: physics.ts), toInstanced, toObjects, draw2D (Canvas2D tiles and glyphs, far ones first), orbitShots, Constellation (example-capability-constellation), Ribbon (example-capability-ribbon)
OPTIONS: every choice its calls take is on kits/capability-mograph.md
COST: about 171 ms a frame (a 4 s beat about 21 s)
CLIP (node run.js kit capability-mograph-pulse): --alpha draws it on a transparent ground, to lay over other pictures
FAILS / KEEP OFF:
- Never placed by hand, every frame a pure function of t.
