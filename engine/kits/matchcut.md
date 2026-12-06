# matchcut
custom kit | scene src/scenes/example-matchcut.ts | plate plates/matchcut.jpg | motion strip plates/strips/matchcut.jpg (frames at 0.00, 0.17, 0.23, 0.50, 1.10, 2.10 s, left to right)
MARK (the owner's selection): upgrade, into the kit matchcut
DOES: [takes no media] THE 3D MATCH CUT (shots.ts matchShot).
PLATE (a demo on made-up material: a beat draws its own subject): A 3D match cut: the flat die's lit core hard-cuts to a lit 3D die whose glowing core stands on the same spot at the same size (matchShot), then the camera pulls back and round to the whole chip.
CALLS: 3D stage, lit set, hand-off
PARAMS: { in?: Handoff (the cut that crosses: {id, t, at: [x, y], size, ratio?}, declared once in the timeline beside the entry that cuts out; without it the shot stands settled), core?: string (the core's glow colour, default the accent), settleWord?: string (the pull back begins on it, default 0.5 s after the cut) } The cut is a match cut (the carrier at rest on both sides: no v); a carrier moving through the cut is the 2D kits' exitKeys.
RECIPE (the plate's own setting: node run.js kits recipe matchcut [--max]): {"kit":"matchcut","params":{}}
COST: about 87 ms a frame (a 4 s beat about 10 s)
CLIP (node run.js kit matchcut): --alpha draws it on a transparent ground, to lay over other pictures
