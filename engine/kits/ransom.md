# ransom
collage kit | scene src/scenes/example-ransom.ts | plate plates/ransom.jpg
MARK (the owner's selection): merge, with its group, into the kit props
DOES: [takes image] A RANSOM NOTE (tiles with `ransom`, graphics/props.ts).
PLATE (a demo on made-up material: a beat draws its own subject): A ransom note pasted up on a kraft table: WE HAVE / YOUR / DATA, every letter cut from a different print source (a condensed headline, a Didone, a fat serif, a typed slip; newsprint, yellow and black card, a red-inked page), each its own size, case, cut and tilt, landing letter by letter, its last line pasted over the top of the photo of a Commodore PET printed as a halftone, torn and taped, with a plain typed label slip.
CALLS: paper collage, typed tiles, ransom note
PARAMS: { image?: string (default 'media/pet.jpg': the photo printed on the table), lines?: string[] (the note, one to three short lines, default ['WE HAVE', 'YOUR', 'DATA']), label?: string (typed under the print, default 'PET 2001, 1977'), ground?: 'kraft' | 'slate' | 'cream' (the table, default kraft), seed?: number (the note's print sources), noteWord?: string (the note starts on it; default 0.3 s in), labelWord?: string } Every word sits inside SAFE and above the caption band (CAPTIONS.top); the print runs on down to SAFE.bottom.
DIALS (each choice its code takes, its range and default; opts.<call>.<option> is set as params.opts.<call>.<option>, an option its calls share told on the first, set on each): ground: kraft|slate|cream; seed (default 7)
RECIPE (the plate's own setting: node run.js kits recipe ransom [--max]): {"kit":"ransom","params":{"lines":["WE HAVE","YOUR","DATA"],"noteWord":"have","labelWord":"nineteen"}}
WITH (a menu, never a mandate; each is a few lines of glue): letters cut from the story's own photos (`tiles` per letter or word over any picture); a tile row riding a tracked point: `ride(c, {follow, m, view, ct}, () => tiles(...))`; set along a path: each tile at `pointAtLength(path, polylineLengths(path), s)`; on a torn `piece` or any ground; the cut as paper: `peel(r, f, out, {mode: 'rip'})`.
COST: about 143 ms a frame (a 4 s beat about 17 s)
