# sticker-photo
objects kit | scene src/scenes/example-sticker.ts | plate plates/sticker-photo.jpg
MARK (the owner's selection): merge, with its group, into the kit stickers
DOES: [takes photo, clip] STICKER ICONS OVER ANY PHOTO OR CLIP, OR ON THEIR OWN (graphics/sticker.ts), animated isometric slab stickers: a bold ink outline, a slab side cast one way, flat fills with one highlight, each layer acting on its own rig. (its id sets mode scatter)
PLATE (a demo on made-up material: a beat draws its own subject): The same six slab stickers scattered over a real photo with their own alpha, each turned a little, acting their verbs over the picture.
CALLS: dot ground, sticker icons, seam
PARAMS: every param its scene takes is on kits/sticker.md
DIALS: on kits/sticker.md
RECIPE (the plate's own setting: node run.js kits recipe sticker-photo [--max]): {"kit":"sticker-photo","params":{"photo":"media/word-card.jpg","mode":"scatter"}}
ALSO IN THIS MODULE (no plate draws these; each is one call): `stickerStar(cx, cy, r, inner, n, round)` (a star as a rounded polygon whose convex corners crease the slab: a badge, a rating, a reward); a sticker in perspective on a tracked surface: draw it on a planeLayer with drawPlane, then drawOnPlane onto trackAt's quad (example-track); in a 3D Stage: its Layer2D's texture on a MediaPlane, or its place from a world point's .project(cam); a sticker (or a logo, a wall) as an overlay file with real transparency: its entry with ground: 'none', then: bun scripts/render.ts video --alpha --samples 8 --out out/sticker.mov (ProRes 4444; .webm is VP9 with alpha), for an editor, the factory's mix or a HyperFrames beat to composite over any footage
OPTIONS: every choice its calls take is on kits/sticker.md
COST: about 129 ms a frame (a 4 s beat about 16 s)
CLIP (node run.js kit sticker-photo): --alpha draws it on a transparent ground, to lay over other pictures
FAILS / KEEP OFF:
- Never a wall of icons as decoration under a line that names none of them; never the same preset on every icon (the verb picks it).
- Decorative icons the line never names; one preset on every icon; idle wiggle.
