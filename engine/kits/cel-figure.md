# cel-figure
cel kit | scene src/scenes/example-cel.ts | plate plates/cel-figure.jpg
MARK (the owner's selection): merge, with its group, into the kit cel
DOES: [takes no media] CEL: THE STORY'S ONE ACTION AS AN ANIME SHOT. (its id sets place kitchen, beat sakuga, script festival, flip none)
PLATE (a demo on made-up material: a beat draws its own subject): A cook in an apron and a chef's hat at a kitchen stove, staged in three planes under the festival script: the ready pose, four frames of anticipation down, the flip on twos smeared, the pancake tossed up off the pan on 'flips' and caught, the hold; 'flip once' set above with 'AT THE BUBBLES' in the practical.
CALLS: cel, seam
PARAMS: every param its scene takes is on kits/cel-key.md
DIALS: on kits/cel-key.md
RECIPE (the plate's own setting: node run.js kits recipe cel-figure [--max]): {"kit":"cel-figure","params":{"place":"kitchen","beat":"sakuga","script":"festival","flip":"none","hitWord":"flips","text":"flip once","after":"AT THE BUBBLES","hero":{"figure":{"action":"flip","outfit":"apron","hair":"chef","prop":"pan","toss":true}},"hit":{"effect":"none"}}}
ALSO IN THIS MODULE (no plate draws these; each is one call): `Drawings` (a shot's limited animation: which drawing shows at t, changed on frame boundaries, each held at least `hold` frames) and `DRAWING_BUDGET` ({shot: 3, sakuga: 8}: the distinct drawings a shot may hold; a fourth is refused in the browser log)
OPTIONS: every choice its calls take is on kits/cel-key.md
WITH (a menu, never a mandate; each is a few lines of glue): a real photo's subject or the brand's logo as the hero: `celObject(c, s, key, (g) => g.drawImage(mediaCanvas(cut), ...))` (a lift-gate cut-out; any kit's drawing too: a chart, a rig, a sticker); the colour script from the channel: `colorScript(id, colors)` with its roles, the accent on the practicals; depth parallax: `cam.apply(c, t, CEL_DEPTH.far)` per plane under one `Cam2D`, or the stage's `holdPush`; the hero on a path: drawn at `pointAtLength(...)` in its hero callback; the impact frame as the cut: `flashAt(t, cut)` or `negativeHit()` (seams.ts), a `smear` carrying into the next beat; the hero thrown past the lens: its layer into `pass`; what emits (`practical`, `glow`, `lightCone`, `corona`) writes the glow pass, so a `Flare` at a practical's place (`new Flare().render(r, out, {at, t})`) burns as one light.
COST: about 814 ms a frame (a 4 s beat about 98 s)
FAILS / KEEP OFF:
- A second sakuga; impact frames as a join; glow standing in.
