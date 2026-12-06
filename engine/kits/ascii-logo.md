# ascii-logo
photo kit | scene src/scenes/example-ascii.ts | plate plates/ascii-logo.jpg
MARK (the owner's selection): merge, with its group, into the kit ascii
DOES: [takes image, logo] TEXT MODE (graphics/ascii.ts, ported from ascii.rest). (its id sets mode logo)
PLATE (a demo on made-up material: a beat draws its own subject): A logo as characters: its square mark the hero across the frame in big glowing cells, its name over it on fine cells, a thin frame of twinkling stars and sea with the mark's reflection rippling on it; a command typed in behind a cursor, the logo scanned in in its own four colours and grey, each cell the glyph matching its edge; a glint; two glitch bursts.
CALLS: ascii
PARAMS: every param its scene takes is on kits/ascii-relook.md
DIALS: on kits/ascii-relook.md
RECIPE (the plate's own setting: node run.js kits recipe ascii-logo [--max]): {"kit":"ascii-logo","params":{"mode":"logo"}}
ALSO IN THIS MODULE (no plate draws these; each is one call): `typeInSeconds(cells)` (the seconds an ASCII type-in takes at the source's pace: 40 characters a second, all of them in 3 s past 120); another kit relooked as characters: asciiPicture(layer.canvas, rect, g.area()) on its Layer2D (a chart, a map, a word); `ramp`: RAMPS.blocks (░▒▓█), dots, lines, stars, sea, detailed (70 steps) or any string; the grid's layer goes on a Stage plane, under a Cam2D push, behind a matte subject, or as a seam's cover
OPTIONS: every choice its calls take is on kits/ascii-relook.md
COST: about 136 ms a frame (a 4 s beat about 16 s)
CLIP (node run.js kit ascii-logo): opaque-only: it draws its own ground, so never --alpha
FAILS / KEEP OFF:
- The rest of the photo stays as characters too, dim, in one grey and never brighter than '+' (the gold's lit cut-out over its own scene).
