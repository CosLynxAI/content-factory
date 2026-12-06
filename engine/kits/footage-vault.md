# footage-vault
footage kit | scene src/scenes/example-footage.ts | plate plates/footage-vault.jpg
MARK (the owner's selection): merge, with its group, into the kit footage
DOES: [takes clip, lut, overlays] REAL FOOTAGE, its KEY WORDS set big over it. (its id sets fit band)
PLATE (a demo on made-up material: a beat draws its own subject): Real footage under a .cube look (teal shadows, warm highlights), a light leak shot on black screened over it and film grain on white multiplied, both looping, under the key words.
CALLS: footage band, lut grade
PARAMS: every param its scene takes is on kits/footage.md
DIALS: on kits/footage.md
RECIPE (the plate's own setting: node run.js kits recipe footage-vault [--max]): {"kit":"footage-vault","params":{"clip":"media/walk","fit":"band","y":960,"text":"Under the red legs","word":"legs","emphasis":["legs"],"lut":"media/vault-teal.cube","overlays":[{"clip":"media/vault-leak","blend":"screen","opacity":0.85},{"clip":"media/vault-grain","blend":"multiply"}]}}
WITH (a menu, never a mandate; each is a few lines of glue): any kit under or over the clip (its layer through `targetMedia`, a whole kit scene through `Inner`); a kit between the clip and its `Matte` stands behind the subject; a mark riding a point (`ride`, `loadFollow`), words on a tracked surface (`drawOnPlane` at `trackAt`), 3D standing in the shot (`solvedCamera`); `inset` (a loupe), `band`, a View's `clip: { mask }` (a kit's layer or key words as the window onto the clip); the clip on a 3D screen (`MediaPlane.set(clip.at(ct))`); `engraveMedia`, `drawLook` over it; its clock bent by `freezeTime`, `rampTime`, `tempo([hold, ramp, burst, reverse, stutter])`; a card floated over it (`on.lift`); a transition clip over a cut (`clipCut`); the clip moved by a 2D camera like any layer, with the drawings on its sheet: `drawMedia(r, out, clip.at(ct), { ...view, ...cam.place(t, [x, y, w, h], depth) })` (Cam2D: its pans, pushes, rolls, shakes and parallax depth; toScreen through that View lands marks on the moving picture)
COST: about 454 ms a frame (a 4 s beat about 54 s)
CLIP (node run.js kit footage-vault): opaque-only: it draws its own ground, so never --alpha
FAILS / KEEP OFF:
- Generic stock; over 6 words; the narration as headline.
- Acts out of order; working never shown.
