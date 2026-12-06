# map-dive
map kit | scene src/scenes/example-map.ts | plate plates/map-dive.jpg
MARK (the owner's selection): merge, with its group, into the kit map
DOES: [takes no media] A ROUTE ACROSS THE WORLD. Its plate: An engraved globe with a hot great-circle route from Mumbai to Ashburn and its distance rolled in, Virginia lit.
PLATE (a demo on made-up material: a beat draws its own subject): An engraved globe with a hot great-circle route from Mumbai to Ashburn and its distance rolled in, Virginia lit; then the dive to the US east coast with its state lines, the marker, a scale bar and the sea's name.
CALLS: rolling figure, map
PARAMS: every param its scene takes is on kits/map.md
DIALS: on kits/map.md
RECIPE (the plate's own setting: node run.js kits recipe map-dive [--max]): {"kit":"map-dive","params":{"title":"Where one tap goes"}}
ALSO IN THIS MODULE (no plate draws these; each is one call): `arcPoints(cx, cy, r, a0, a1, n)` (along.ts: the points of a circular arc in screen degrees, for a path the text or a mark runs along)
OPTIONS: every choice its calls take is on kits/map.md
WITH (a menu, never a mandate; each is a few lines of glue): something travelling the route: `map.route(...)` returns its `head` and `path`, so a plane, a parcel (objects.ts) or a sticker rides the head; a name along a coast or route: `textAlong(c, name, path, t, t0)`; the brand's logo or a photo pinned at a place: `cam.anchor(t, place)` gives its `{x, y, box}` each frame; a flat map on a tracked wall or screen: `GeoFlat` drawn into a `planeLayer`, then `drawOnPlane` on `trackAt`; the dive as the cut: the next beat opens on `cam.disc(t)` or a key's `centre`; the globe as a `cover` or `into({shape})` mask; hero places lit in the channel's accent (`map.lit`).
COST: about 268 ms a frame (a 4 s beat about 32 s)
CLIP (node run.js kit map-dive): --alpha draws it on a transparent ground, to lay over other pictures
GOLD it answers:
- Map pan, pins and territory fill: gold-numbers-as-objects at 7.23-8.40 (PINS ONLY: a flat Eurasia map fills the frame and small data-centre blocks pop up at places across it as pins, then shrink away; no camera pan and no ...)
- Map pan, pins and territory fill: gold-word-synced-editorial-collage at 5.85-6.15 (ROUTES ONLY: a dark dotted world map with straight lines radiating from one node tagged PRIMARY SERVER, held for a few frames under the word; no pan ...)
