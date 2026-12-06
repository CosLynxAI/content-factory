# capability-track-camera
footage kit | scene src/scenes/example-capability-track.ts | plate plates/capability-track-camera.jpg | motion strip plates/strips/capability-track-camera.jpg (frames at 0.00, 0.40, 0.80, 1.30, 1.90, 2.50 s, left to right)
MARK (the owner's selection): keep, as it is, into the kit track-callout
DOES: [takes clip] MARKS AND 3D THAT RIDE REAL MOVING FOOTAGE. (its id sets show camera)
PLATE (a demo on made-up material: a beat draws its own subject): A pan across the Tower of David's ruined courtyard from its walls; on 'here' HERE rises in solid red letters out of the courtyard's far ground and stands there, its shadow on the stones, locked to the ground as the camera pans past it.
CALLS: annotated source, 3D stage, extruded type, lit set
PARAMS: every param its scene takes is on kits/capability-track.md
DIALS: on kits/capability-track.md
RECIPE (the plate's own setting: node run.js kits recipe capability-track-camera [--max]): {"kit":"capability-track-camera","params":{"show":"camera","clip":"media/court","text":"HERE","word":"here"}}
WITH (a menu, never a mandate; each is a few lines of glue): follow: any drawing rides the point (`ride(c, { follow, m, view, ct }, draw)`: a sticker, a logo, a chart, a kit's layer), turning and growing with the thing as it turns or comes nearer (the follow's per-frame `scale` and `turn`; the track's `fixed: true` moves it only); the marks' `track:` option (label, callout, marker, circle, arrow, underline, highlight, uiMark, dimension); `followAt` the point itself and `followPose` its place, scale and turn (particles `emit` from it, a rope's end `trackAnchor`); the picture's own motion everywhere, not one point: `--flow` + `loadFlow` and `flowMove(flow, p, from, to)`. camera: anything 3D on the solved ground (a kit's layer on a `MediaPlane`, `ExtrudedType`, `loadModel`, a `Ribbon`), `world.catcher` takes its shadow; the clip's `Matte` drawn after the Stage puts what passes in front of it
COST: about 66 ms a frame (a 4 s beat about 8 s)
