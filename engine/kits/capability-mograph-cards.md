# capability-mograph-cards
3d kit | scene src/scenes/example-capability-mograph.ts | plate plates/capability-mograph-cards.jpg | motion strip plates/strips/capability-mograph-cards.jpg (frames at 0.00, 1.10, 1.40, 2.20, 2.50, 3.20 s, left to right)
MARK (the owner's selection): keep, as it is, into the kit mograph
DOES: [takes images] CLONES AND EFFECTORS: MANY OF ONE THING, OR 2-9 REAL PICTURES (CAPTURES, PHOTOS) AS CARDS IN DEPTH, laid out by a rule and moved by fields (src/engine/mograph.ts, the MoGraph layer). (its id sets show cards)
PLATE (a demo on made-up material: a beat draws its own subject): Real pictures as cards in depth, the one in focus square-on and large, the rest turned 45 degrees away and smaller and soft in the lens, the focus stepping card to card on its words (coverflow).
CALLS: 3D stage, lit set
PARAMS: every param its scene takes is on kits/capability-mograph.md
DIALS: on kits/capability-mograph.md
RECIPE (the plate's own setting: node run.js kits recipe capability-mograph-cards [--max]): {"kit":"capability-mograph-cards","params":{"show":"cards","focusWords":["map","tower"]}}
ALSO IN THIS MODULE (no plate draws these; each is one call): clone (layouts grid, radial, spiral, rings, spline, surface, ring, fan, stack), fields (sphere, plane, wave, random, noise, step, audio, mul, max), Clones.effect / use / drop (a physics bake takes over: physics.ts), toInstanced, toObjects, draw2D (Canvas2D tiles and glyphs, far ones first), orbitShots, Constellation (example-capability-constellation), Ribbon (example-capability-ribbon)
OPTIONS: every choice its calls take is on kits/capability-mograph.md
COST: about 108 ms a frame (a 4 s beat about 13 s)
CLIP (node run.js kit capability-mograph-cards): --alpha draws it on a transparent ground, to lay over other pictures
FAILS / KEEP OFF:
- Never placed by hand, every frame a pure function of t.
