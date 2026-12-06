# capability-particles-blocks
light kit | scene src/scenes/example-capability-particles.ts | plate plates/capability-particles-blocks.jpg
MARK (the owner's selection): merge, with its group, into the kit particles
DOES: [takes image, depth] PARTICLES ON THE GPU (engine/particles.ts): every particle a pure function of film time in the vertex shader, sprites from one atlas, closed-form forces, legs into forms. (its id sets show hands)
PLATE (a demo on made-up material: a beat draws its own subject): The word ATTENTION assembles out of white and blue pixel blocks flying in from the dark; its type stands as the blocks lift off and fly up into a real photo of two cupped hands drawn as a dot screen of blue light, each dot its photo's own light, dimmer where the hands fall away; the hands breathe on the flow, then blow away up and to the right as dust.
CALLS: 3D stage, particles, dot screen, block glyphs
PARAMS: every param its scene takes is on kits/capability-particles.md
DIALS: on kits/capability-particles.md
RECIPE (the plate's own setting: node run.js kits recipe capability-particles-blocks [--max]): {"kit":"capability-particles-blocks","params":{"show":"hands","text":"Attention","image":"media/hands.cut.png","depth":"media/hands.depth.png"}}
OPTIONS: every choice its calls take is on kits/capability-particles.md
WITH (a menu, never a mandate; each is a few lines of glue): `dotScreen(texture, o)` any texture as a dot screen: a clip's frame, another kit's layer (`layer.texture`), a Stage's render; `blockText` any word as blocks; `emit` a burst from a point (a tracked one: `followAt`); in 2D over footage or inside a Stage
COST: about 32 ms a frame (a 4 s beat about 4 s)
CLIP (node run.js kit capability-particles-blocks): opaque-only: it draws its own ground, so never --alpha
