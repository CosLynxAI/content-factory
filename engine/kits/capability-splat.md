# capability-splat
3d kit | scene src/scenes/example-capability-splat.ts | plate plates/capability-splat.jpg | motion strip plates/strips/capability-splat.jpg (frames at 0.00, 0.90, 1.80, 2.70, 3.50, 4.30 s, left to right)
MARK (the owner's selection): keep, as it is, into the kit splat
DOES: [takes file, image] A 3D CAPTURE AS IT WAS CAPTURED (src/engine/splat.ts).
PLATE (a demo on made-up material: a beat draws its own subject): A real night photo of a tower over its city stood up in depth as Gaussian splats, the camera arcing round it: the near tower slides across the far city as a phone capture's parallax does.
CALLS: 3D stage
PARAMS: { file?: string ('media/<a splat file: .spz, .splat, .ksplat, .ply or .sog>'), image?: string (no file: a photo with its .depth.png beside it (and its .plate.png, the clean plate the camera's move uncovers, and its .cut.png, the subject it arcs round), default 'media/tower-night.jpg'), turn?: number (degrees the camera arcs round it over the entry, default 10: more uncovers what the clean plate only guesses), up?: boolean (the capture is stored Y-down, as most phone apps write it: stood up, default true for a file), size?: number (a file: its largest side in the set's units, default 1.6: the frame's width at 9:16) } The capture stands in the hero's room; nothing to read sits in y 1366..1496, where the factory captions.
DIALS (each choice its code takes, its range and default; opts.<call>.<option> is set as params.opts.<call>.<option>, an option its calls share told on the first, set on each): turn (default 10); up: true|false (default true); size (default 1.6)
RECIPE (the plate's own setting: node run.js kits recipe capability-splat [--max]): {"kit":"capability-splat","params":{}}
WITH (a menu, never a mandate; each is a few lines of glue): drawn after the Stage with its camera, depth-tested against it, so `MediaPlane`s of any kit's layer, `ExtrudedType`, `Shots` and `hits()` share its set; `Splat.photo` any photo with its depth map as splats; drawn into a target it is a picture for any seam, look or `MediaPlane`
COST: about 53 ms a frame (a 4 s beat about 6 s)
