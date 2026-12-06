# compare
photo kit | scene src/scenes/example-compare.ts | plate plates/compare.jpg
MARK (the owner's selection): keep, as it is, into the kit compare
DOES: [takes before, after] THEN AND NOW, ONE DIVIDER.
PLATE (a demo on made-up material: a beat draws its own subject): The tower by day and by night under one vertical divider with its accent rule, each side labelled, the key words over both.
CALLS: dot ground, clipped media, card flip
PARAMS: { before: 'media/<file>', after: 'media/<file>' (the same size and view), crop?: [x, y, w, h] (source px, the same for both), labels?: [before, after] (a year, a name: at most 2 words and about 14 characters each, what the before's side holds at 40 px with the divider at 50%; init warns of a longer one), word?: string (the sweep's word), hold?: number (0..1: where the divider rests before its word; default 0, the before alone; 0.5 on the hook, both), sweep?: 'reveal' (default: on to the far side) | 'compare' (50 -> 35 -> 65 -> 50%, 0.6 s each: both kept in view), line?: string (the key words over both, at most 6: on the hook, the line that names the winner) + lineWord?: string (the spoken word they land on; on the hook each word lands as it is said), emphasis?: string[] (words of `line` larger and in the accent), flip?: boolean (a play instead: the before as a card that turns over to the after on its word, the guess held first: flipCard over mediaCanvas, the pictures loaded with { canvas: true }) } The divider is vertical: 0 is the left edge, 1 the right; the 'after' lies left of it.
DIALS (each choice its code takes, its range and default; opts.<call>.<option> is set as params.opts.<call>.<option>, an option its calls share told on the first, set on each): hold: 0..1 (default 0); sweep: reveal|compare; flip: true|false
RECIPE (the plate's own setting: node run.js kits recipe compare [--max]): {"kit":"compare","params":{"before":"media/tower-day.jpg","after":"media/tower-night-near.jpg","labels":["Day","Night"],"sweep":"compare","line":"Lit after dark","emphasis":["dark"]}}
COST: about 401 ms a frame (a 4 s beat about 48 s)
CLIP (node run.js kit compare): opaque-only: it draws its own ground, so never --alpha
GOLD it answers:
- Split / compare panes: gold-same-number-two-outcomes at 0.00-4.30 (two tiles side by side whose counters rise together to the same 80.0k; then a tag slides over the left tile and it floods green (2.8 s), a tag lands ...)
- Split / compare panes: gold-before-after-editorial-panels at 0.00-4.40 (a vertical divider with a chevron marker splits the frame into a plain Before pane and an edited After pane that run the same line in step; the After ...)
