# looks-phosphor
photo kit | scene src/scenes/example-looks.ts | plate plates/looks-phosphor.jpg
MARK (the owner's selection): upgrade, into the kit looks
DOES: [takes image, clip] ONE OF SEVEN LOOKS OVER A REAL PICTURE (drawLook, src/engine/looks.ts). (its id sets look phosphor)
PLATE (a demo on made-up material: a beat draws its own subject): Pink phosphor: an old computer in one overdriven magenta on absolute black, the screen's round dot matrix showing in its mid-tones, darker scan rows, the brightest edges whitening into a halo and smearing down, the glass bulging and its corners dark.
CALLS: looks
PARAMS: every param its scene takes is on kits/looks-datamosh.md
DIALS: on kits/looks-datamosh.md
RECIPE (the plate's own setting: node run.js kits recipe looks-phosphor [--max]): {"kit":"looks-phosphor","params":{"look":"phosphor","image":"media/pet.jpg","focus":[700,1000],"grade":{"exposure":0.8}}}
ALSO IN THIS MODULE (no plate draws these; each is one call): a moving clip as the material: drawLook(r, out, footage.at(ct), { ...o, clip: { ct, matte, flow } }) (every look redraws each frame; matte (`Matte.load`, the lift gate's clip cut) is the subject frame by frame: the flash burns each frame's own subject; flow (`loadFlow`, the lift gate's --flow) carries the tracker's boxes and the datamosh's runs with the picture's own motion from the look's first frame, never held where that frame had them); the look dissolving in over the clean picture or another kit's render under it: view.opacity 0..1 from its word; dither in the channel's own pair: ink, paper; `receiptPaper()` (the slip's x edges: words set on the paper beside the print)
OPTIONS: every choice its calls take is on kits/looks-datamosh.md
COST: about 31 ms a frame (a 4 s beat about 4 s)
CLIP (node run.js kit looks-phosphor): opaque-only: it draws its own ground, so never --alpha
FAILS / KEEP OFF:
- a dark grey ground instead of black, or the dot matrix smoothed away
- A look follows the line's mechanism (a codec breaking, a machine seeing, a flash, a till, a scan beam), never a style picked first: lift your own picture (ENGINE.md 7.1) and give it the look its line's mechanism names.
