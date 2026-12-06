# hyperframes-digits
any (the second engine: HTML, CSS, SVG and GSAP) kit | scene src/scenes/example-hyperframes.ts | plate plates/hyperframes-digits.jpg
MARK (the owner's selection): merge, with its group, into the kit type-moves
DOES: [takes beat, footage] A figure built digit by digit (the gold's appended count: 2, 20, 202, 2026): `el`'s text is the figure as it ends; its characters arrive in turn, o.each (0.12 s) apart, the figure growing from its anchor (centred, it re-centres as it ...
PLATE (a demo on made-up material: a beat draws its own subject): HF.digits: a figure in Pixelify Sans 500 at 30% of the short side, red with a hard dark red extrusion on bone, built 2, 20, 200 a digit at a time, each popping from 1.3 on a spring; then the middle 0 hops up, turns into 3 at the top and drops back: 230. PERCENT sits under it.
CALLS: (the scene's own)
PARAMS: every param its scene takes is on kits/hyperframes.md
DIALS: on kits/hyperframes.md
RECIPE (the plate's own setting: node run.js kits recipe hyperframes-digits [--max]): {"kit":"hyperframes-digits","params":{}} (left out, the plate's own drawing: html); its page calls HF.digits('#n', { at: 0.3, each: 0.18, open: 'pop', hop: { at: 1.5, index: 1, to: 3 } }); HF.ghost('#p', { at: 0.9 })
MOVE (HF.digits, lib/util/hf-kit/hfkit.js: every option, with what it suits): A figure built digit by digit (the gold's appended count: 2, 20, 202, 2026): `el`'s text is the figure as it ends; its characters arrive in turn, o.each (0.12 s) apart, the figure growing from its anchor (centred, it re-centres as it grows), each opening through a thin vertical slit (o.open 'slit', 6 frames: printed into existence, calm) or popping from 1.3 on a spring ('pop': a count with energy). o.hop { at, index, to }: one digit hops up 0.35 em over 4 frames, turns into `to` at the top and drops back on a spring (200 becoming 230: the change felt as a move). A unit after the digits arrives last. o: { at (0.3), each, open, hop } Returns each character's time (a tick each).
COST: its page renders about 64 s a beat second, then plays at 108 ms a frame (a 4 s beat about 4 min)
FAILS / KEEP OFF:
- a hop on a digit that is not the change reads as a bug: hop the one that changed
- more than 6 digits built one by one outstays the read: build the last ones only
