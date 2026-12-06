# hyperframes-window
any (the second engine: HTML, CSS, SVG and GSAP) kit | scene src/scenes/example-hyperframes.ts | plate plates/hyperframes-window.jpg
MARK (the owner's selection): merge, with its group, into the kit type-on-footage
DOES: [takes beat, footage] ANY HTML, CSS, SVG AND GSAP PAGE, A HYPERFRAMES BEAT, PLAYED IN THE FILM (ENGINE.md, section 13). Its plate: Type as a window.
PLATE (a demo on made-up material: a beat draws its own subject): Type as a window: TALL in a condensed grotesk across the frame, the photo of Tokyo Tower seen only through its letters on the ink, the letters rising through their mask; then the camera flies into the T until the photo fills the frame, a small line ghosting in over the sky.
CALLS: (the scene's own)
PARAMS: every param its scene takes is on kits/hyperframes.md
DIALS: on kits/hyperframes.md
RECIPE (the plate's own setting: node run.js kits recipe hyperframes-window [--max]): {"kit":"hyperframes-window","params":{}} (left out, the plate's own drawing: html); its page calls HF.reveal('#w', { at: 0.15, dur: 1 }); HF.window('#w', { src: 'media/tower-day.jpg', fly: { at: 1.7, dur: 0.75, glyph: 0 } }); HF.ghost('#cap', { at: 2.75, each: 0.1 })
COST: its page renders about 64 s a beat second, then plays at 91 ms a frame (a 4 s beat about 4 min)
