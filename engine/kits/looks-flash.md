# looks-flash
photo kit | scene src/scenes/example-looks.ts | plate plates/looks-flash.jpg
MARK (the owner's selection): upgrade, into the kit looks
DOES: [takes image, clip] ONE OF SEVEN LOOKS OVER A REAL PICTURE (drawLook, src/engine/looks.ts). (its id sets look flash)
PLATE (a demo on made-up material: a beat draws its own subject): Flash light: the tower burnt past white into a flat glowing silhouette with a soft halo and a thin colour fringe, against a deepened dusk whose street lamps, trees and sky keep their own light.
CALLS: looks
PARAMS: every param its scene takes is on kits/looks-datamosh.md
DIALS: on kits/looks-datamosh.md
RECIPE (the plate's own setting: node run.js kits recipe looks-flash [--max]): {"kit":"looks-flash","params":{"look":"flash","image":"media/tower-night.jpg","cut":"media/tower-night.cut.png","focus":[720,560],"grade":{"exposure":0.6,"contrast":1.1}}}
ALSO IN THIS MODULE (no plate draws these; each is one call): a moving clip as the material: drawLook(r, out, footage.at(ct), { ...o, clip: { ct, matte, flow } }) (every look redraws each frame; matte (`Matte.load`, the lift gate's clip cut) is the subject frame by frame: the flash burns each frame's own subject; flow (`loadFlow`, the lift gate's --flow) carries the tracker's boxes and the datamosh's runs with the picture's own motion from the look's first frame, never held where that frame had them); the look dissolving in over the clean picture or another kit's render under it: view.opacity 0..1 from its word; dither in the channel's own pair: ink, paper; `receiptPaper()` (the slip's x edges: words set on the paper beside the print)
OPTIONS: every choice its calls take is on kits/looks-datamosh.md
COST: about 37 ms a frame (a 4 s beat about 4 s)
CLIP (node run.js kit looks-flash): opaque-only: it draws its own ground, so never --alpha
FAILS / KEEP OFF:
- the subject keeps its detail (a face survives), or the whole frame blows out with it
- A look follows the line's mechanism (a codec breaking, a machine seeing, a flash, a till, a scan beam), never a style picked first: lift your own picture (ENGINE.md 7.1) and give it the look its line's mechanism names.
