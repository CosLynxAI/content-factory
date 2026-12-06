# ink-engraving
sketch kit | scene src/scenes/example-ink.ts | plate plates/ink-engraving.jpg
MARK (the owner's selection): merge, with its group, into the kit ink
DOES: [takes image] THE SUBJECT DRAWN OR PAINTED BY HAND AS IT IS SAID, ITS OBJECT ACTING THE SENTENCE OUT. (its id sets look engraving)
PLATE (a demo on made-up material: a beat draws its own subject): A class-1 lever cut as an engraving on white paper: the beam engraved in three crossing sets by tone, the load cross-hatched, the fulcrum engraved dark, the ground cut away below in engraved rows, the two arms measured in the accent (three to one); on 'down' the beam tips about the fulcrum in held steps and '50 N lifts 150 N' is written and ringed; labels in a serif hand.
CALLS: paper collage, ink, plotter type
PARAMS: every param its scene takes is on kits/ink-brush.md
DIALS: on kits/ink-brush.md
RECIPE (the plate's own setting: node run.js kits recipe ink-engraving [--max]): {"kit":"ink-engraving","params":{"look":"engraving","title":"Distance for force","notes":[{"text":"50 N lifts 150 N","at":[480,700],"word":"lifts"}],"accent":"#9E2A1E"}} (left out, the plate's own drawing: parts)
ALSO IN THIS MODULE (no plate draws these; each is one call): `inkLine(a, b, opts)` (a line from a to b as an InkShape, drawn and revealed like the rest of the ink kit); `scalePath(d, k)` (SVG path data scaled by k: a traced shape at the size it is drawn); `inkTip(s, t, t0)` (where the pen is, for a spark or a hand riding it); `InkPicture` (made new with picture, rect, {start, said, until}: a picture of words drawn part by part as each is said); `lettered(on)` (a note's lettering for `inkWrite` on a drawing's sheet)
OPTIONS: every choice its calls take is on kits/ink-brush.md
WITH (a menu, never a mandate; each is a few lines of glue): the real subject in ink: `alphaOutline(mediaCanvas(cut))` via `toScreen` into `inkPoly(contour, {closed: true})`, `drawInk` on twos (moving: the clip `Matte`'s `cut.frame(ct).outline`); a ring or note riding a tracked point: `ride(c, {follow, m, view, ct}, () => drawInk(...))`; an icon by hand, the brand's own glyph first: `inkPath(iconPath(name, size), o)`; the brand's mark traced from `alphaOutline(mediaCanvas(logo))`; a word on a tracked page: `inkWrite` into a `planeLayer`, `drawOnPlane` on `trackAt`; over footage (the layer is transparent); a spark or hand riding the pen: `inkTip(s, t, t0)`.
COST: about 75 ms a frame (a 4 s beat about 9 s)
CLIP (node run.js kit ink-engraving): --alpha draws it on a transparent ground, to lay over other pictures
PEN: the line is exact by default (`hand` 0, pressure taper, the light side heavier). Wobble is a pen you choose, on its reason: `hand` 0.6 a careful hand, 1 a sketch, 1.6 a hurried one; pencil, charcoal, fineliner, burin and freehand wander by design, rough is rough.js at 1. A film whose unchosen wobble averages over 1.5 px is flagged.
