# light-neon
light kit | scene src/scenes/example-light.ts | plate plates/light-neon.jpg
MARK (the owner's selection): upgrade, into the kit light
DOES: [takes albedo, normal] LIGHT AS THE PICTURE (graphics/light.ts, the light kit; graphics/grounds.ts's mesh, horizon and texture grounds; graphics/lightField.ts; the glow pass). (its id sets ground texture)
PLATE (a demo on made-up material: a beat draws its own subject): The texture ground: a real scanned plaster wall (albedo and normal) under a raking light, each cell turned and shifted so no tile repeats; a neon word flickering on, its tube pale and its light in the glow pass: a white-hot core, a saturated halo and its hue spilling on the wall.
CALLS: (the scene's own)
PARAMS: every param its scene takes is on kits/light-warp.md
DIALS: on kits/light-warp.md
RECIPE (the plate's own setting: node run.js kits recipe light-neon [--max]): {"kit":"light-neon","params":{"ground":"texture","title":"open","word":"open","albedo":"media/plaster-albedo.jpg","normal":"media/plaster-normal.jpg"}}
OPTIONS: every choice its calls take is on kits/light-warp.md
WITH (a menu, never a mandate; each is a few lines of glue): a flare on a real light in footage, riding it: `flare.render(r, out, {at: toScreen(clip.at(ct), view, followAt(tag, ct)), t})`; a shine across the brand's logo or any drawing: `new Sweep().render(r, out, {t, t0, mask: layer.texture})`; rays through a logo, a window or a footage frame: `GodRays.render(r, src, out, {at})`; anything glowing: `emitInto(r, (g) => ...)` or a `Layer2D` made with `{emission: k}` (a screen, a neon word); an orb on a cel stage or a map place (`Orb.render(r, out, {at, radius, t})`); the warp as the cut: `burn` (seams.ts) flies the `stars` through the swap; tints any palette role (the channel's accent).
COST: about 39 ms a frame (a 4 s beat about 5 s)
FAILS / KEEP OFF:
- Light is the picture only when the subject is light (a lamp, a signal, a laser, stars, a screen); an orb, rays or a sweep behind a word that emits nothing is the tell.
- Unrelated hues; a mesh as the whole idea; fast drift under words.
- Synthwave pastiche with no reason; purple-pink neon by default; the grid shimmering (keep step large).
