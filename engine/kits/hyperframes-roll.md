# hyperframes-roll
any (the second engine: HTML, CSS, SVG and GSAP) kit | scene src/scenes/example-hyperframes.ts | plate plates/hyperframes-roll.jpg
MARK (the owner's selection): merge, with its group, into the kit type-moves
DOES: [takes beat, footage] A slot ticking through words under a fixed lead (the gold's capability queue: "can do" stays while the word after it steps sign in, payments, documents...
PLATE (a demo on made-up material: a beat draws its own subject): HF.roll: 'can do' in Hanken Grotesk 500 at 6.5% of the short side on charcoal, the slot after it stepping through sign in, messaging, company, internal tools, payments, video play, documents, spreadsheets on twos, each step a one-row slide up with its blur, the next three words waiting under it at 14% of the ink, the last staying.
CALLS: (the scene's own)
PARAMS: every param its scene takes is on kits/hyperframes.md
DIALS: on kits/hyperframes.md
RECIPE (the plate's own setting: node run.js kits recipe hyperframes-roll [--max]): {"kit":"hyperframes-roll","params":{}} (left out, the plate's own drawing: html); its page calls HF.roll('#slot', ['sign in', 'messaging', 'company', 'internal tools', 'payments', 'video play', 'documents', 'spreadsheets'], { at: 0.4, each: 0.2 })
MOVE (HF.roll, lib/util/hf-kit/hfkit.js: every option, with what it suits): A slot ticking through words under a fixed lead (the gold's capability queue: "can do" stays while the word after it steps sign in, payments, documents... on twos): `el` is the slot (a span after the lead, on the lead's line, which sets a line-height), `words` the words it shows in turn, one every o.each s (0.2: on twos it reads as a machine ticking through; 0.5 as a list read out), each step a slide up one row over o.slide (0.12 s, out-cubic, blurred by its speed); the next o.queue (3) wait under it at o.dim (0.14) and o.above (0) spent ones stay over it (a picker: the current row between its neighbours), cropped by the slot's mask. The last word stays. The rows are texture to the page's fit: keep the slot and its queue inside the safe area yourself. o: { at (0.3), each, slide, queue, above, dim } Returns each step's time (a tick each for the sound).
COST: its page renders about 64 s a beat second, then plays at 63 ms a frame (a 4 s beat about 4 min)
FAILS / KEEP OFF:
- steps slower than 0.4 s read as a list being read out, not a machine ticking through
- a queue in a second face or colour reads as a menu UI: the same face, only dimmer
