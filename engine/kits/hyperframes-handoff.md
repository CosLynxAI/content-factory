# hyperframes-handoff
any (the second engine: HTML, CSS, SVG and GSAP) kit | scene src/scenes/example-hyperframes.ts | plate plates/hyperframes-handoff.jpg
MARK (the owner's selection): merge, with its group, into the kit type-moves
DOES: [takes beat, footage] One letter carried from a word into the next (the gold's kept-letter handoff: three scenes read as one gesture): at o.at the other glyphs of `from` grey out and go in 0.2 s while its glyph o.keep travels, scaling, to where the same letter ...
PLATE (a demo on made-up material: a beat draws its own subject): HF.handoff: KNOWS in STIX Two Text 700 caps, black on white at 14% of the short side; its other letters grey out and go while its W travels and grows into the W of WORK, set in Anton at 30% of the short side, whose other letters slide out of the W with their streaks, nearest first.
CALLS: (the scene's own)
PARAMS: every param its scene takes is on kits/hyperframes.md
DIALS: on kits/hyperframes.md
RECIPE (the plate's own setting: node run.js kits recipe hyperframes-handoff [--max]): {"kit":"hyperframes-handoff","params":{}} (left out, the plate's own drawing: html); its page calls HF.handoff('#a', '#b', { at: 0.5, dur: 0.5, keep: 3, into: 0 })
MOVE (HF.handoff, lib/util/hf-kit/hfkit.js: every option, with what it suits): One letter carried from a word into the next (the gold's kept-letter handoff: three scenes read as one gesture): at o.at the other glyphs of `from` grey out and go in 0.2 s while its glyph o.keep travels, scaling, to where the same letter stands in `to` over o.dur (0.5 s, HF.EASE.move, streaked by its own speed), and `to`'s other glyphs grow out of it, each sliding from the kept letter's place to its own, nearest first. o.keep and o.into default to the first letter the two words share; both lines rest in #root where they end, apart or in one place (`to` is marked data-over-ok: the word becoming the next where it stands; the kept letter may change size and face between them: the cut is at its landing). A word becoming the next word, a name built from the last scene's letter, a chapter word turning into its answer. o: { at (0.3), dur, keep, into, grey (var(--muted)), stagger (0.03) } Returns the time `to` has landed.
COST: its page renders about 64 s a beat second, then plays at 63 ms a frame (a 4 s beat about 4 min)
FAILS / KEEP OFF:
- two words with no letter in common have no handoff: pick the next word for it, or cut
- a kept letter that travels over 0.8 s reads as a logo animation, not a thought
