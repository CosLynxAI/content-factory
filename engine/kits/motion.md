# motion
motion kit | scene src/scenes/example-motion.ts | plate plates/motion.jpg | motion strip plates/strips/motion.jpg (frames at 0.00, 0.14, 0.29, 0.42, 0.64, 1.24 s, left to right)
MARK (the owner's selection): upgrade, into the kit motion
DOES: [takes no media] WEIGHT AND TIME (act, follow, arc, impact, rampTime, tempo).
PLATE (a demo on made-up material: a beat draws its own subject): A card thrown on a curved path with weight: wound up, overshooting its mark and settling, its chip trailing late, the frame jolting on the contact, a ring and sparks reading the hit on slowed time.
CALLS: weight and time
PARAMS: { line?: string (the key words, at most 6; default 'Weight is in the wind-up'), lineWord?: string (they land on it, and the throw starts 0.2 s after; default 0.4 s in), emphasis?: string[] (default ['wind-up']), dur?: number (the throw's length, s; default 0.55), antic?: number (the wind-up's depth, default 0.07), over?: number (the overshoot, default 0.1), bend?: number (the path's bow, default 0.3; 0 is straight) } Every word stays above y 1340: the factory captions the narration in y 1366..1496.
DIALS (each choice its code takes, its range and default; opts.<call>.<option> is set as params.opts.<call>.<option>, an option its calls share told on the first, set on each): dur (default 0.55); antic (default 0.07); over (default 0.1); bend (default 0.3); opts.act.settle (default 0.25); opts.act.wind (default 4); opts.follow.lag (default 2); opts.follow.share (default 0.6)
RECIPE (the plate's own setting: node run.js kits recipe motion [--max]): {"kit":"motion","params":{}}
OPTIONS (every choice a call takes): act's `antic`, `over`, `settle`, `wind`, `ease`; follow's `lag` and `share` (a part pulled along behind its leader); kick's `px`, `dir`, `roll`, `zoom`, `hl` (its half-life), `seed`; stagger's `from`, `span`, `ease`, `jitter` (0 is a machine), `seed`.
WITH (a menu, never a mandate; each is a few lines of glue): every kit moves on these: `act` (wind-up, throw, overshoot), `follow`, `kick` and `impact`, `spring`, `arc(k, a, b, { bend, orient, bank })` a throw along a bowed path (any polyline: `pointAtLength`), `stagger` (start, end, centre, edges), `punch(keys)` a framing over a picture's View, time bent by `freezeTime`, `rampTime`, `tempo([hold, ramp, burst, reverse, stutter])`, `keys(t, [[t, v], ...])` (util) a chain of poses passing through each at speed, a key naming an `EASE` that curve rest to rest (acting: an ease on every key stops at every pose)
COST: about 300 ms a frame (a 4 s beat about 36 s)
CLIP (node run.js kit motion): --alpha draws it on a transparent ground, to lay over other pictures
FAILS / KEEP OFF:
- The shapes only exercise the calls: move your own scene's positions, scales and rotations on them, never opacity or colour.
