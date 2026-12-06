# hyperframes-typed-cut
any (the second engine: HTML, CSS, SVG and GSAP) kit | scene src/scenes/example-hyperframes.ts | plate plates/hyperframes-typed-cut.jpg
MARK (the owner's selection): merge, with its group, into the kit type-moves
DOES: [takes beat, footage] Characters typed into a field, behind a caret: seeded keystroke rhythm (quicker on a space, a breath after a full stop), the newest letters in the accent relaxing to the field's ink, a [word] in brackets becoming a chip as it is typed, the ...
PLATE (a demo on made-up material: a beat draws its own subject): HF.type with then: 'say it with a tap.' typed small (Hanken Grotesk 400, 3.8% of the short side) behind a solid caret on an irregular keystroke rhythm, the caret held 12 frames, then a hard cut to 'TAP.' in Big Shoulders Display 800 at 44% of the short side, settling from 1.15 to its size over 0.67 s.
CALLS: (the scene's own)
PARAMS: every param its scene takes is on kits/hyperframes.md
DIALS: on kits/hyperframes.md
RECIPE (the plate's own setting: node run.js kits recipe hyperframes-typed-cut [--max]): {"kit":"hyperframes-typed-cut","params":{}} (left out, the plate's own drawing: html); its page calls HF.type('#t', 'say it with a tap.', { at: 0.2, dur: 1.0, then: '#big' })
MOVE (HF.type, lib/util/hf-kit/hfkit.js: every option, with what it suits): Characters typed into a field, behind a caret: seeded keystroke rhythm (quicker on a space, a breath after a full stop), the newest letters in the accent relaxing to the field's ink, a [word] in brackets becoming a chip as it is typed, the caret blinking on through the hold. `el` holds the typed text; a `placeholder` element hides at the first key. o.then: a small typed setup paying off: the caret held o.hold (0.4 s, 12 frames), then a hard cut to that element (the big word, hidden until then), which settles from o.settle (1.15) to its size over 0.67 s. o: { at, dur (0.055 s a character), placeholder, caret (true), then, hold, settle }. Returns { end, when, cut } (when[i]: the time character i lands; cut, with then).
COST: its page renders about 64 s a beat second, then plays at 66 ms a frame (a 4 s beat about 4 min)
FAILS / KEEP OFF:
- a typed setup under about 3% of the short side is unreadable on a phone; over 6% it stops being a setup
- a crossfade into the big word instead of the cut loses the hit
