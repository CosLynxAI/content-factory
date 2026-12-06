# hyperframes-swap
any (the second engine: HTML, CSS, SVG and GSAP) kit | scene src/scenes/example-hyperframes.ts | plate plates/hyperframes-swap.jpg
MARK (the owner's selection): merge, with its group, into the kit type-moves
DOES: [takes beat, footage] A cut inside a word (the gold's plain, flash, punch-in): at o.at the word `el` swaps weight in one frame (o.weight 800, o.tracking 0.04 em), the whole frame inverts for o.flash frames (2: a hit; 4 is the most before it reads as a strobe), ...
PLATE (a demo on made-up material: a beat draws its own subject): HF.swap: 'more' in Rethink Sans 400 at 24% of the short side; at 0.9 s it swaps to 800 with +0.05 em tracking in one frame, the whole frame inverts for 2 frames (white ground, dark ink), then the word punches in from 1.4 to its size over 0.55 s on expo.out.
CALLS: (the scene's own)
PARAMS: every param its scene takes is on kits/hyperframes.md
DIALS: on kits/hyperframes.md
RECIPE (the plate's own setting: node run.js kits recipe hyperframes-swap [--max]): {"kit":"hyperframes-swap","params":{}} (left out, the plate's own drawing: html); its page calls HF.swap('#w', { at: 0.9, weight: 800, tracking: 0.05, punch: 1.4 })
MOVE (HF.swap, lib/util/hf-kit/hfkit.js: every option, with what it suits): A cut inside a word (the gold's plain, flash, punch-in): at o.at the word `el` swaps weight in one frame (o.weight 800, o.tracking 0.04 em), the whole frame inverts for o.flash frames (2: a hit; 4 is the most before it reads as a strobe), and the word punches in from o.punch (1.35) to its size over 0.55 s on HF.EASE.snap. Set it on the word alone: the swap re-sets its line. o: { at (0.5), weight, tracking, flash (0 for none), punch, fps (30) } Returns the time it lands.
COST: its page renders about 64 s a beat second, then plays at 63 ms a frame (a 4 s beat about 4 min)
FAILS / KEEP OFF:
- an inversion over 4 frames reads as a strobe and a photosensitivity risk; twice in a beat as a glitch
- set on a word inside a line, the swap re-sets the line and its neighbours jump
