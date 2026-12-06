# capability-particles-sphere
light kit | scene src/scenes/example-capability-particles.ts | plate plates/capability-particles-sphere.jpg | motion strip plates/strips/capability-particles-sphere.jpg (frames at 0.00, 0.60, 1.10, 1.70, 2.50, 4.10 s, left to right)
MARK (the owner's selection): merge, with its group, into the kit particles
DOES: [takes image, depth] PARTICLES ON THE GPU (engine/particles.ts): every particle a pure function of film time in the vertex shader, sprites from one atlas, closed-form forces, legs into forms. (its id sets show sphere)
PLATE (a demo on made-up material: a beat draws its own subject): One hundred and eighty real pictures stream in as thumbnails from all round the camera, trailing, and land as a sphere of faces from its top down, a halo of light dots drawn in to it on the flow, the camera orbiting.
CALLS: 3D stage, particles, dot screen, block glyphs
PARAMS: every param its scene takes is on kits/capability-particles.md
DIALS: on kits/capability-particles.md
RECIPE (the plate's own setting: node run.js kits recipe capability-particles-sphere [--max]): {"kit":"capability-particles-sphere","params":{"show":"sphere"}}
OPTIONS: every choice its calls take is on kits/capability-particles.md
WITH (a menu, never a mandate; each is a few lines of glue): `dotScreen(texture, o)` any texture as a dot screen: a clip's frame, another kit's layer (`layer.texture`), a Stage's render; `blockText` any word as blocks; `emit` a burst from a point (a tracked one: `followAt`); in 2D over footage or inside a Stage
COST: about 65 ms a frame (a 4 s beat about 8 s)
CLIP (node run.js kit capability-particles-sphere): opaque-only: it draws its own ground, so never --alpha
