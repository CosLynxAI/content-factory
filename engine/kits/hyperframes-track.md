# hyperframes-track
any (the second engine: HTML, CSS, SVG and GSAP) kit | scene src/scenes/example-hyperframes.ts | plate plates/hyperframes-track.jpg
MARK (the owner's selection): merge, with its group, into the kit type-moves
DOES: [takes beat, footage] The line `el` collapsing its tracking as it scales (the gold's settle): each glyph's own offset from o.from to o.to em of tracking (+0.06 to -0.03), spread from the line's middle so it stays centred and never reflows, the line scaling ...
PLATE (a demo on made-up material: a beat draws its own subject): HF.track: 'chats that do' in Onest 500 at 11% of the short side, its tracking collapsing from +0.08 to -0.03 em glyph by glyph from the line's middle while the line scales from 1.15 to 0.6 over 1.1 s on power3.inOut and darkens into indigo, never fading; no reflow (each glyph's own translate).
CALLS: (the scene's own)
PARAMS: every param its scene takes is on kits/hyperframes.md
DIALS: on kits/hyperframes.md
RECIPE (the plate's own setting: node run.js kits recipe hyperframes-track [--max]): {"kit":"hyperframes-track","params":{}} (left out, the plate's own drawing: html); its page calls HF.track('#w', { at: 0.3, dur: 1.1, from: 0.08, to: -0.03, scale: [1.15, 0.6], dim: '#3B1F9E' })
MOVE (HF.track, lib/util/hf-kit/hfkit.js: every option, with what it suits): The line `el` collapsing its tracking as it scales (the gold's settle): each glyph's own offset from o.from to o.to em of tracking (+0.06 to -0.03), spread from the line's middle so it stays centred and never reflows, the line scaling o.scale ([1, 0.55]) about its middle and, with o.dim (a colour), darkening into it rather than fading. Tracking under -0.05 em makes glyphs touch; a collapse under 0.5 s reads as a glitch. o: { at (0.3), dur (0.9), from, to, scale, dim, shutter (1/120 s), ease (HF.EASE.move) } Returns the glyphs.
COST: its page renders about 64 s a beat second, then plays at 65 ms a frame (a 4 s beat about 4 min)
FAILS / KEEP OFF:
- tracking under -0.05 em makes glyphs touch and fuse
- a collapse under 0.5 s reads as a glitch, over 1.5 s as drift
