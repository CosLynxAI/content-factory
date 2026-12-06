# ink-whiteboard
sketch kit | scene src/scenes/example-ink.ts | plate plates/ink-whiteboard.jpg | motion strip plates/strips/ink-whiteboard.jpg (frames at 0.00, 1.40, 2.60, 3.60, 4.60, 5.40 s, left to right)
MARK (the owner's selection): merge, with its group, into the kit ink
DOES: [takes image] THE SUBJECT DRAWN OR PAINTED BY HAND AS IT IS SAID, ITS OBJECT ACTING THE SENTENCE OUT. (its id sets look whiteboard)
PLATE (a demo on made-up material: a beat draws its own subject): A hot-air balloon drawn in marker on a whiteboard as it is said, every outline gone round twice and boiling once landed: its envelope hatched in red by hand (patches of strokes, heavier away from the light), the burner, the basket cross-hatched, the accent arrow of hot air on 'heats'; labels written in a print hand, placed off every line and each other; the air's '100 °C' written and ringed beside it; on 'rises' the whole balloon lifts.
CALLS: paper collage, ink, plotter type
PARAMS: every param its scene takes is on kits/ink-brush.md
DIALS: on kits/ink-brush.md
RECIPE (the plate's own setting: node run.js kits recipe ink-whiteboard [--max]): {"kit":"ink-whiteboard","params":{"look":"whiteboard","title":"Why it rises","notes":[{"text":"100 °C","at":[860,640],"word":"inside"}],"accent":"#C21D0B"}} (left out, the plate's own drawing: parts)
ALSO IN THIS MODULE (no plate draws these; each is one call): `inkLine(a, b, opts)` (a line from a to b as an InkShape, drawn and revealed like the rest of the ink kit); `scalePath(d, k)` (SVG path data scaled by k: a traced shape at the size it is drawn); `inkTip(s, t, t0)` (where the pen is, for a spark or a hand riding it); `InkPicture` (made new with picture, rect, {start, said, until}: a picture of words drawn part by part as each is said); `lettered(on)` (a note's lettering for `inkWrite` on a drawing's sheet)
OPTIONS: every choice its calls take is on kits/ink-brush.md
WITH (a menu, never a mandate; each is a few lines of glue): the real subject in ink: `alphaOutline(mediaCanvas(cut))` via `toScreen` into `inkPoly(contour, {closed: true})`, `drawInk` on twos (moving: the clip `Matte`'s `cut.frame(ct).outline`); a ring or note riding a tracked point: `ride(c, {follow, m, view, ct}, () => drawInk(...))`; an icon by hand, the brand's own glyph first: `inkPath(iconPath(name, size), o)`; the brand's mark traced from `alphaOutline(mediaCanvas(logo))`; a word on a tracked page: `inkWrite` into a `planeLayer`, `drawOnPlane` on `trackAt`; over footage (the layer is transparent); a spark or hand riding the pen: `inkTip(s, t, t0)`.
COST: about 121 ms a frame (a 4 s beat about 14 s)
CLIP (node run.js kit ink-whiteboard): --alpha draws it on a transparent ground, to lay over other pictures
PEN: the line is exact by default (`hand` 0, pressure taper, the light side heavier). Wobble is a pen you choose, on its reason: `hand` 0.6 a careful hand, 1 a sketch, 1.6 a hurried one; pencil, charcoal, fineliner, burin and freehand wander by design, rough is rough.js at 1. A film whose unchosen wobble averages over 1.5 px is flagged.
GOLD it answers:
- Marker diagram drawn as it is said: gold-framed-proof-diagram-claims at 22.50-24.60, 28.30-32.20 (a diagram built on the words: an outline box, then an arrow with its italic verb drawing on, then the second box, then a dashed drop into a frame; ...)
- Marker diagram drawn as it is said: gold-story-lens-diagrams at 66.40-68.20, 72.30-74.40 (a stem draws down from a Venn overlap into an empty label box that then types its words; later a winding road draws down from an avatar, small orbs ...)
