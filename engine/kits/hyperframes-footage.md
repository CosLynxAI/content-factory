# hyperframes-footage
any (the second engine: HTML, CSS, SVG and GSAP) kit | scene src/scenes/example-hyperframes.ts | plate plates/hyperframes-footage.jpg
MARK (the owner's selection): merge, with its group, into the kit type-on-footage
DOES: [takes beat, footage] ANY HTML, CSS, SVG AND GSAP PAGE, A HYPERFRAMES BEAT, PLAYED IN THE FILM (ENGINE.md, section 13). Its plate: A HyperFrames card played over real footage.
PLATE (a demo on made-up material: a beat draws its own subject): A HyperFrames card played over real footage: a scientist talking in her lab, a paper card wiping in on the blue wall beside her with 2,400 counting on it, integrated into the shot: its own soft drop shadow on the footage away from the lab's light, the room's light wrapped into its edges, the clip's grain on it.
CALLS: (the scene's own)
PARAMS: every param its scene takes is on kits/hyperframes.md
DIALS: on kits/hyperframes.md
RECIPE (the plate's own setting: node run.js kits recipe hyperframes-footage [--max]): {"kit":"hyperframes-footage","params":{"footage":"media/talk"}} (left out, the plate's own drawing: html); its page calls HF.wipe('#card', { at: 0.15, dur: 0.5, from: 'left' }); HF.count('#n', 2400, { at: 0.3, dur: 1.4 })
COST: its page renders about 64 s a beat second, then plays at 97 ms a frame (a 4 s beat about 4 min)
