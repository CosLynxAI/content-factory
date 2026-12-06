# footage-cam
footage kit | scene src/scenes/example-footage.ts | plate plates/footage-cam.jpg | motion strip plates/strips/footage-cam.jpg (frames at 0.00, 0.40, 0.80, 1.10, 1.40, 1.80 s, left to right)
MARK (the owner's selection): merge, with its group, into the kit footage
DOES: [takes clip, lut, overlays] REAL FOOTAGE, its KEY WORDS set big over it. Its plate: Real footage moved by a 2D camera like any layer.
PLATE (a demo on made-up material: a beat draws its own subject): Real footage moved by a 2D camera like any layer: a laptop turning on its turntable, pushed in toward its keyboard with a roll and eased back out by Cam2D keys (cam.place), SHIPS TODAY set level over it on its word.
CALLS: footage band, lut grade
PARAMS: every param its scene takes is on kits/footage.md
DIALS: on kits/footage.md
RECIPE (the plate's own setting: node run.js kits recipe footage-cam [--max]): {"kit":"footage-cam","params":{"clip":"media/laptop","text":"Ships today","word":"ships","camera":[{"at":0,"x":540,"y":960,"z":1},{"at":1.2,"x":620,"y":1080,"z":1.6,"r":-0.18},{"at":1.9,"x":560,"y":1000,"z":1.25,"r":0.05}]}}
WITH (a menu, never a mandate; each is a few lines of glue): any kit under or over the clip (its layer through `targetMedia`, a whole kit scene through `Inner`); a kit between the clip and its `Matte` stands behind the subject; a mark riding a point (`ride`, `loadFollow`), words on a tracked surface (`drawOnPlane` at `trackAt`), 3D standing in the shot (`solvedCamera`); `inset` (a loupe), `band`, a View's `clip: { mask }` (a kit's layer or key words as the window onto the clip); the clip on a 3D screen (`MediaPlane.set(clip.at(ct))`); `engraveMedia`, `drawLook` over it; its clock bent by `freezeTime`, `rampTime`, `tempo([hold, ramp, burst, reverse, stutter])`; a card floated over it (`on.lift`); a transition clip over a cut (`clipCut`); the clip moved by a 2D camera like any layer, with the drawings on its sheet: `drawMedia(r, out, clip.at(ct), { ...view, ...cam.place(t, [x, y, w, h], depth) })` (Cam2D: its pans, pushes, rolls, shakes and parallax depth; toScreen through that View lands marks on the moving picture)
COST: about 276 ms a frame (a 4 s beat about 33 s)
CLIP (node run.js kit footage-cam): opaque-only: it draws its own ground, so never --alpha
FAILS / KEEP OFF:
- Generic stock; over 6 words; the narration as headline.
- Acts out of order; working never shown.
