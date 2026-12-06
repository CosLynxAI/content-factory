# looks-tracker
photo kit | scene src/scenes/example-looks.ts | plate plates/looks-tracker.jpg
MARK (the owner's selection): upgrade, into the kit looks
DOES: [takes image, clip] ONE OF SEVEN LOOKS OVER A REAL PICTURE (drawLook, src/engine/looks.ts). (its id sets look tracker)
PLATE (a demo on made-up material: a beat draws its own subject): Blob tracking: a snowfield under its mountain darkened to a grey near-black, the train kept in its colour, 30 imperfect 1 px boxes locking on in turn on the word (some only corner brackets, some doubled, a few lit or inverted inside), a network of hairline links and nodes, inset crops at 2.2x with leaders, tiny mono data labels; three marks in the accent.
CALLS: looks
PARAMS: every param its scene takes is on kits/looks-datamosh.md
DIALS: on kits/looks-datamosh.md
RECIPE (the plate's own setting: node run.js kits recipe looks-tracker [--max]): {"kit":"looks-tracker","params":{"look":"tracker","image":"media/bernina.jpg","cut":"media/bernina.cut.png","word":"sees","boxes":30}}
ALSO IN THIS MODULE (no plate draws these; each is one call): a moving clip as the material: drawLook(r, out, footage.at(ct), { ...o, clip: { ct, matte, flow } }) (every look redraws each frame; matte (`Matte.load`, the lift gate's clip cut) is the subject frame by frame: the flash burns each frame's own subject; flow (`loadFlow`, the lift gate's --flow) carries the tracker's boxes and the datamosh's runs with the picture's own motion from the look's first frame, never held where that frame had them); the look dissolving in over the clean picture or another kit's render under it: view.opacity 0..1 from its word; dither in the channel's own pair: ink, paper; `receiptPaper()` (the slip's x edges: words set on the paper beside the print)
OPTIONS: every choice its calls take is on kits/looks-datamosh.md
COST: about 121 ms a frame (a 4 s beat about 15 s)
CLIP (node run.js kit looks-tracker): opaque-only: it draws its own ground, so never --alpha
FAILS / KEEP OFF:
- it reads as a neat sci-fi HUD: glowing marks, words to read, perfect boxes on nothing
- A look follows the line's mechanism (a codec breaking, a machine seeing, a flash, a till, a scan beam), never a style picked first: lift your own picture (ENGINE.md 7.1) and give it the look its line's mechanism names.
