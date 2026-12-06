# cel-sakuga
cel kit | scene src/scenes/example-cel.ts | plate plates/cel-sakuga.jpg | motion strip plates/strips/cel-sakuga.jpg (frames at 0.00, 0.15, 0.30, 0.60, 1.00, 1.40 s, left to right)
MARK (the owner's selection): merge, with its group, into the kit cel
DOES: [takes no media] CEL: THE STORY'S ONE ACTION AS AN ANIME SHOT. (its id sets place hall, beat sakuga, script indigo, flip eclipse)
PLATE (a demo on made-up material: a beat draws its own subject): the sakuga hit: the request flying into the vault door on twos smeared along its own path, impact frames drawn from the staged hall flickering negative and positive, a colour frame in bloom, the cut back to colour in the eclipse script, cracks of light across the door, debris
CALLS: cel, seam
PARAMS: every param its scene takes is on kits/cel-key.md
DIALS: on kits/cel-key.md
RECIPE (the plate's own setting: node run.js kits recipe cel-sakuga [--max]): {"kit":"cel-sakuga","params":{"place":"hall","beat":"sakuga","script":"indigo","flip":"eclipse","hitWord":"strikes","text":"1 request","after":"VAULT OPEN","move":{"part":"request","kind":"fly","from":[-0.4,1.5]},"hit":{"part":"door","effect":["glow","burst"]}}} (left out, the plate's own drawing: hero)
ALSO IN THIS MODULE (no plate draws these; each is one call): `Drawings` (a shot's limited animation: which drawing shows at t, changed on frame boundaries, each held at least `hold` frames) and `DRAWING_BUDGET` ({shot: 3, sakuga: 8}: the distinct drawings a shot may hold; a fourth is refused in the browser log)
OPTIONS: every choice its calls take is on kits/cel-key.md
WITH (a menu, never a mandate; each is a few lines of glue): a real photo's subject or the brand's logo as the hero: `celObject(c, s, key, (g) => g.drawImage(mediaCanvas(cut), ...))` (a lift-gate cut-out; any kit's drawing too: a chart, a rig, a sticker); the colour script from the channel: `colorScript(id, colors)` with its roles, the accent on the practicals; depth parallax: `cam.apply(c, t, CEL_DEPTH.far)` per plane under one `Cam2D`, or the stage's `holdPush`; the hero on a path: drawn at `pointAtLength(...)` in its hero callback; the impact frame as the cut: `flashAt(t, cut)` or `negativeHit()` (seams.ts), a `smear` carrying into the next beat; the hero thrown past the lens: its layer into `pass`; what emits (`practical`, `glow`, `lightCone`, `corona`) writes the glow pass, so a `Flare` at a practical's place (`new Flare().render(r, out, {at, t})`) burns as one light.
COST: about 970 ms a frame (a 4 s beat about 116 s)
FAILS / KEEP OFF:
- A second sakuga; impact frames as a join; glow standing in.
GOLD it answers:
- Sakuga hit: the one action, on a pause, impact frames and a hold: pm-tsukikage-html-anime at 27.77-31.0, 53.93-60.0
