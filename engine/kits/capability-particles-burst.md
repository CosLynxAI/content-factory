# capability-particles-burst
light kit | scene src/scenes/example-capability-particles.ts | plate plates/capability-particles-burst.jpg | motion strip plates/strips/capability-particles-burst.jpg (frames at 0.00, 0.15, 0.40, 0.95, 1.75, 3.05 s, left to right)
MARK (the owner's selection): merge, with its group, into the kit particles
DOES: [takes image, depth] PARTICLES ON THE GPU (engine/particles.ts): every particle a pure function of film time in the vertex shader, sprites from one atlas, closed-form forces, legs into forms. (its id sets show burst)
PLATE (a demo on made-up material: a beat draws its own subject): A word's dots burst from one point with a spray of triangles cooling to blue and fading over their life, slowed by drag and curled by the flow; then the dots fly back and land as the word's blocks.
CALLS: 3D stage, particles, dot screen, block glyphs
PARAMS: every param its scene takes is on kits/capability-particles.md
DIALS: on kits/capability-particles.md
RECIPE (the plate's own setting: node run.js kits recipe capability-particles-burst [--max]): {"kit":"capability-particles-burst","params":{"show":"burst","text":"Pulse"}}
OPTIONS: every choice its calls take is on kits/capability-particles.md
WITH (a menu, never a mandate; each is a few lines of glue): `dotScreen(texture, o)` any texture as a dot screen: a clip's frame, another kit's layer (`layer.texture`), a Stage's render; `blockText` any word as blocks; `emit` a burst from a point (a tracked one: `followAt`); in 2D over footage or inside a Stage
COST: about 78 ms a frame (a 4 s beat about 9 s)
CLIP (node run.js kit capability-particles-burst): opaque-only: it draws its own ground, so never --alpha
