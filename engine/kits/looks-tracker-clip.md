# looks-tracker-clip
photo kit | scene src/scenes/example-looks.ts | plate plates/looks-tracker-clip.jpg | motion strip plates/strips/looks-tracker-clip.jpg (frames at 0.00, 0.30, 0.60, 0.90, 1.20, 1.50 s, left to right)
MARK (the owner's selection): upgrade, into the kit looks
DOES: [takes image, clip] ONE OF SEVEN LOOKS OVER A REAL PICTURE (drawLook, src/engine/looks.ts). (its id sets look tracker)
PLATE (a demo on made-up material: a beat draws its own subject): The tracker on moving footage: a laptop turning on its turntable darkened to a near-black, the laptop kept brighter frame by frame through its matte, the boxes locking on in turn and then riding the hinge, the keys and the ThinkPad mark as the laptop turns, carried by the clip's own motion, their inset crops reading the live frame.
CALLS: looks
PARAMS: every param its scene takes is on kits/looks-datamosh.md
DIALS: on kits/looks-datamosh.md
RECIPE (the plate's own setting: node run.js kits recipe looks-tracker-clip [--max]): {"kit":"looks-tracker-clip","params":{"look":"tracker","clip":"media/laptop","matte":"media/laptop","flow":"media/laptop","word":"sees","boxes":26}}
ALSO IN THIS MODULE (no plate draws these; each is one call): a moving clip as the material: drawLook(r, out, footage.at(ct), { ...o, clip: { ct, matte, flow } }) (every look redraws each frame; matte (`Matte.load`, the lift gate's clip cut) is the subject frame by frame: the flash burns each frame's own subject; flow (`loadFlow`, the lift gate's --flow) carries the tracker's boxes and the datamosh's runs with the picture's own motion from the look's first frame, never held where that frame had them); the look dissolving in over the clean picture or another kit's render under it: view.opacity 0..1 from its word; dither in the channel's own pair: ink, paper; `receiptPaper()` (the slip's x edges: words set on the paper beside the print)
OPTIONS: every choice its calls take is on kits/looks-datamosh.md
COST: about 145 ms a frame (a 4 s beat about 17 s)
CLIP (node run.js kit looks-tracker-clip): opaque-only: it draws its own ground, so never --alpha
FAILS / KEEP OFF:
- it reads as a neat sci-fi HUD: glowing marks, words to read, perfect boxes on nothing
- A look follows the line's mechanism (a codec breaking, a machine seeing, a flash, a till, a scan beam), never a style picked first: lift your own picture (ENGINE.md 7.1) and give it the look its line's mechanism names.
