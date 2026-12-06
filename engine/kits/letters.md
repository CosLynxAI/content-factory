# letters
type kit | scene src/scenes/example-letters.ts | plate plates/letters.jpg
MARK (the owner's selection): merge, with its group, into the kit letters
DOES: [takes clip, image] LETTERS THAT FLY INTO THEIR NEW WORD (`from`), or THE WORD IS THE WINDOW. Its plate: One word set across the safe width at weight 900 with a photo of the tower's red lattice playing inside the letters on the dark ground.
PLATE (a demo on made-up material: a beat draws its own subject): One word set across the safe width at weight 900 with a photo of the tower's red lattice playing inside the letters on the dark ground; then the camera diving through the letters.
CALLS: letter flight, clipped media
PARAMS: every param its scene takes is on kits/letters-flight.md
DIALS: on kits/letters-flight.md
RECIPE (the plate's own setting: node run.js kits recipe letters [--max]): {"kit":"letters","params":{"image":"media/tower-lattice.jpg","text":"Steel","focus":[540,520],"dive":"inside"}}
COST: about 31 ms a frame (a 4 s beat about 4 s)
CLIP (node run.js kit letters): opaque-only: it draws its own ground, so never --alpha
FAILS / KEEP OFF:
- Never a bare word; for the stills, one mid-flight (0.35-0.6 s after a cue: the letters in the air, soft, some landed) and one 1.2 s and more after another cue (the new word landed under the one it was).
