# hyperframes-strike
any (the second engine: HTML, CSS, SVG and GSAP) kit | scene src/scenes/example-hyperframes.ts | plate plates/hyperframes-strike.jpg
MARK (the owner's selection): merge, with its group, into the kit type-moves
DOES: [takes beat, footage] Words struck out as they are named (the gold's strike bars): a bar drawn across the line through its x-height's middle from the left in o.dur (0.2 s, 6 frames, out-expo), o.width (0.09 em) thick in o.color (var(--hot)); the struck words ...
PLATE (a demo on made-up material: a beat draws its own subject): HF.strike: 'privacy' in STIX Two Text 500 at 12% of the short side on cream paper, struck through by an orange bar drawn in 6 frames with 'sold' riding its end, the word stepping back to 45% of its ink; then FREEDOM in Anton swells under it from a third of its size on a spring to 22% of the short side, in the same orange.
CALLS: (the scene's own)
PARAMS: every param its scene takes is on kits/hyperframes.md
DIALS: on kits/hyperframes.md
RECIPE (the plate's own setting: node run.js kits recipe hyperframes-strike [--max]): {"kit":"hyperframes-strike","params":{}} (left out, the plate's own drawing: html); its page calls HF.ghost('#s', { at: 0.1 }); HF.strike('#s', { at: 0.5, color: '#E2581B', label: 'sold', labelSize: 0.3, swell: '#big' })
MOVE (HF.strike, lib/util/hf-kit/hfkit.js: every option, with what it suits): Words struck out as they are named (the gold's strike bars): a bar drawn across the line through its x-height's middle from the left in o.dur (0.2 s, 6 frames, out-expo), o.width (0.09 em) thick in o.color (var(--hot)); the struck words step back to o.dim (0.45) of their ink. o.label: a small word riding on the bar's end (what the strike says instead: BASICALLY, a price, a year). o.swell (an element): the replacement, hidden until the bar lands, then growing from o.from (0.35) of its size on a spring, so the strike turns the word into the argument (PRIVACY struck, FREEDOM huge). Several words struck in turn as they are said read as the list of what the old way costs. o: { at (0.3), dur, width, y (0.33 em over the baseline), color, dim, label, labelSize (0.2 em), swell, from } Returns the time the swell lands (or the bar).
COST: its page renders about 64 s a beat second, then plays at 64 ms a frame (a 4 s beat about 4 min)
FAILS / KEEP OFF:
- a strike on a word that is not named as it lands reads as a typo: strike it on its spoken word
- a bar under 0.06 em thick vanishes on a phone
