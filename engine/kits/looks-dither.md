# looks-dither
photo kit | scene src/scenes/example-looks.ts | plate plates/looks-dither.jpg
MARK (the owner's selection): upgrade, into the kit looks
DOES: [takes image, clip] ONE OF SEVEN LOOKS OVER A REAL PICTURE (drawLook, src/engine/looks.ts). (its id sets look dither)
PLATE (a demo on made-up material: a beat draws its own subject): One-bit dither in the film's own two colours (its ink and bone, here the cast's deep green and cream: no colour given, so a film's channel pair): a tower's steel lattice seen from below, its levels crushed, every tone of the sky and the steel an ordered 8x8 Bayer pattern of 3 px cells, the edges stepped, no grain, bloom or vignette.
CALLS: looks
PARAMS: every param its scene takes is on kits/looks-datamosh.md
DIALS: on kits/looks-datamosh.md
RECIPE (the plate's own setting: node run.js kits recipe looks-dither [--max]): {"kit":"looks-dither","params":{"look":"dither","image":"media/tower-lattice.jpg"}}
ALSO IN THIS MODULE (no plate draws these; each is one call): a moving clip as the material: drawLook(r, out, footage.at(ct), { ...o, clip: { ct, matte, flow } }) (every look redraws each frame; matte (`Matte.load`, the lift gate's clip cut) is the subject frame by frame: the flash burns each frame's own subject; flow (`loadFlow`, the lift gate's --flow) carries the tracker's boxes and the datamosh's runs with the picture's own motion from the look's first frame, never held where that frame had them); the look dissolving in over the clean picture or another kit's render under it: view.opacity 0..1 from its word; dither in the channel's own pair: ink, paper; `receiptPaper()` (the slip's x edges: words set on the paper beside the print)
OPTIONS: every choice its calls take is on kits/looks-datamosh.md
COST: about 28 ms a frame (a 4 s beat about 3 s)
CLIP (node run.js kit looks-dither): opaque-only: it draws its own ground, so never --alpha
FAILS / KEEP OFF:
- grey left in the transitions or dots of varying size; the mid-tones collapse to mush and faces or the subject vanish
- A look follows the line's mechanism (a codec breaking, a machine seeing, a flash, a till, a scan beam), never a style picked first: lift your own picture (ENGINE.md 7.1) and give it the look its line's mechanism names.
