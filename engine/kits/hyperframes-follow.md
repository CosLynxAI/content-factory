# hyperframes-follow
any (the second engine: HTML, CSS, SVG and GSAP) kit | scene src/scenes/example-hyperframes.ts | plate plates/hyperframes-follow.jpg
MARK (the owner's selection): merge, with its group, into the kit type-on-footage
DOES: [takes beat, footage] Words living in the picture: `el` (placed in #root) carried by a point that moves with the picture, as tracked (o.path: [[t, x, y], ...] in frame px, from the material's tracker or the camera's own move, held at its ends) or as an element ...
PLATE (a demo on made-up material: a beat draws its own subject): HF.follow: '333 m of lit steel' in Newsreader 400 rides a point on the tower in a night photo of Tokyo Tower while the camera pushes from 1 to 1.3 and pans, the line's centre held 330 px left of the point every frame, so the words live in the picture instead of on the screen.
CALLS: (the scene's own)
PARAMS: every param its scene takes is on kits/hyperframes.md
DIALS: on kits/hyperframes.md
RECIPE (the plate's own setting: node run.js kits recipe hyperframes-follow [--max]): {"kit":"hyperframes-follow","params":{}} (left out, the plate's own drawing: html); its page calls HF.push('#world', { from: 1.0, to: 1.3, x: -80, y: 60, origin: '40% 70%' }); HF.follow('#w', { on: '#pt', offset: [-330, 40] }); HF.ghost('#w', { at: 0.3 })
MOVE (HF.follow, lib/util/hf-kit/hfkit.js: every option, with what it suits): Words living in the picture: `el` (placed in #root) carried by a point that moves with the picture, as tracked (o.path: [[t, x, y], ...] in frame px, from the material's tracker or the camera's own move, held at its ends) or as an element of the scene moves (o.on: its centre read every frame, so a word rides a pushed or panned picture), its centre on the point plus o.offset ([0, 0] px). A word that lags its point by a frame reads as stuck on, not in. o: { path, on, offset }
COST: its page renders about 64 s a beat second, then plays at 108 ms a frame (a 4 s beat about 4 min)
FAILS / KEEP OFF:
- a word that lags its point by even a frame reads as stuck on, not in
- a point tracked on something that leaves the frame carries the word off it
