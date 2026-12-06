# hyperframes-echo
any (the second engine: HTML, CSS, SVG and GSAP) kit | scene src/scenes/example-hyperframes.ts | plate plates/hyperframes-echo.jpg
MARK (the owner's selection): merge, with its group, into the kit type-moves
DOES: [takes beat, footage] Echoes of the word `el` (the gold's text echo): o.n (3) tiny copies of it (scale 0.3-0.5, seeded) drifting out round it on slow orbits and fading, for o.dur (1.4 s) from o.at, in its own glyphs and colour at o.alpha (0.55).
PLATE (a demo on made-up material: a beat draws its own subject): HF.echo: 'one tap' in Geologica 600 at 16% of the short side in a violet radial field with a 1.5 px ring growing; three seeded copies of the word at 0.3-0.5 of its size drift out on slow orbits round it and fade over 1.6 s, at 55% of its colour.
CALLS: (the scene's own)
PARAMS: every param its scene takes is on kits/hyperframes.md
DIALS: on kits/hyperframes.md
RECIPE (the plate's own setting: node run.js kits recipe hyperframes-echo [--max]): {"kit":"hyperframes-echo","params":{}} (left out, the plate's own drawing: html); its page calls HF.push('.ring', { from: 0.7, to: 1.15 }); HF.echo('#w', { at: 0.3, dur: 1.6, n: 3 })
MOVE (HF.echo, lib/util/hf-kit/hfkit.js: every option, with what it suits): Echoes of the word `el` (the gold's text echo): o.n (3) tiny copies of it (scale 0.3-0.5, seeded) drifting out round it on slow orbits and fading, for o.dur (1.4 s) from o.at, in its own glyphs and colour at o.alpha (0.55). More than 5, or copies over a third of its size, read as clutter, not an echo. Call it after the word's other moves (a split remakes the word). o: { at (0.3), dur, n, reach (0.9: the orbit as a share of the word's width), seed (3), alpha } Returns the copies.
COST: its page renders about 64 s a beat second, then plays at 73 ms a frame (a 4 s beat about 4 min)
FAILS / KEEP OFF:
- more than five copies, or copies over half its size, read as clutter, not an echo
- copies that never fade compete with the word for the read
