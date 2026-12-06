# Kit gaps: what the engine does not draw yet

An engineering note, read by people and by `tests/library.test.js` (a craft card whose build names no engine call must be a gap named here), never by a film session.

Ranked by how many craft cards each gap blocks or forces into one-off scene code, and by how central those cards are (real material first, AI stories). Ids refer to `library/craft/menu.json` and `library/craft/devices.json`.

## 1. Transition helpers on `handlesTransition`
The hook exists (`f.under`, `f.tin`), but there is no helper and no example scene, so every seam except the hard cut is improvised.
- **Filled:** `engine/src/engine/seams.ts` (seamInto, into with its iris, lens, window, fill and wake, move, carry, leap, pull, relook, implode, travelCut, peel, strobeAt, flashAt), `matchKey` in cam2d.ts; example-transition. `engine/src/engine/handoff.ts` (Handoff, exitKeys, entryKeys, heldAt, measureHandoff, the render's `handoff:` check) for the carried hard cut, and `matchShot` in shots.ts for a 3D match; example-handoff. `Cutaway.shape(part, t)` (cutaway.ts: a 3D part's cut face on screen as a carry() rect, centre, segments and hull) and `circuitMatch` and `circuitScreenRect` (circuits.ts: a block's or a package's screen rect at the cut and the key that opens on it) for a carry or a match cut into or out of a cutaway, a die or a board. `graphics/morph.ts` (Morph, morphPath, textOutline, svgPts, MORPH); example-morph. Built: aam-iris-from-mark, hf-push-through, pf-magic-move, cin-shape-match (its outline half too: the shape itself changing, not only matched across a cut), pd-relay-mark, ccs-hook-versus-split, gal-hm-lens-dive (across two scenes `into({hold: true})`, inside one example-transition's `scales`), aam-drains-to-drawing, aam-powers-of-ten.
- **Unlocks:** gal-end-inside-frame0 (frame 0 rendered to a texture: gap 12).
- **Build:** frame 0 rendered to a texture for the end-inside-frame-0 zoom (gap 12); every other seam is `seams.ts` (the zoom isolation's matte is the lift gate's cut: gap 6).

## 2. Clip, mask and inset for media
`drawMedia` is a WebGL pass, and Canvas2D cannot stand in for it: `media.tex.image` is decoded flipped and freed once uploaded, so drawImage on it throws. Circle insets, type masks, strips and flips need the kit's own way in.
- **Filled:** drawMedia's `clip` (circle, box, edge, a Layer2D `mask`; feather, invert), `inset`/`insetGeom`/`insetMarks`, `scrim`, `mediaCanvas` with `loadImage(url, {canvas: true})`, `flipCard`; example-compare, example-letters, example-engrave's xray, example-annotate's loupe and drain. Built: aam-before-after-divider, aam-loupe, cin-drain-keep-hero, aam-footage-in-letters, aam-type-window-dive, cin-duotone-featured, aam-card-flip, pd-xray-scan.
- **Unlocks:** aam-document-destroyed (strips are drawMedia crops; the crumple needs a mesh), cin-gap-open-insert.
- **Build:** a crumple (a subdivided plane folding on seeded creases) for aam-document-destroyed; its shred and the gap insert are drawMedia crops and `clip: {box}` today.

## 3. A kit for real captures (scroll, cursor, typing, chat)
There is no scroll, cursor or field-typing primitive. These are vital for AI-agent and product stories.
- **Filled:** `graphics/source.ts` (cursor and cursorAt, typeInto and typeTimes). `graphics/agent.ts` (agentRun and agentRunTimes: an agent's run on its real clock, in a glass window over its capture) and `tokenChunks` (code.ts), so a reply bursts like a model's; example-agent. `graphics/parts.ts` (partsOf, assemble, lift, writeBack: a capture taken apart into its own pixels and back to the source, checked at load); example-parts. Built: cin-prompt-answer, gal-agent-log, lv-hot-typing, cin-select-retype, ccs-launch-as-evidence, chat-replay, agent-run-true-clock, and from the capture's own pixels chat bubbles re-arriving in their real order, a row lifted out of its table, the real figure typing itself back.

## 4. Chart extensions
`Chart` has a fixed domain, vertical bars from zero, a line and a ref, and nothing else.
- **Filled:** Chart's `y.then` (a rescale), `ranks` and `reorder`, `ref` and `span` (the yardstick drawn in); example-charts's rescale, ranks, ref and span. `graphics/flows.ts` (`Sankey`: value-true ribbons and bars on one scale, a tone per node, a flow that runs in on its word, splits on a node's own word and merges from every side, lanes for links that skip a column, the hero's share through a split, a scale-bar key); example-flows. `chart.waterfall` (a running total walked down, totals checked against their steps); example-charts's `waterfall`. `barsOf` and `regrow` (parts.ts): a real chart image's own bars regrowing on their words, its printed figures with them, the counter landing on its bar's frame; example-parts' chart. Built: aam-axis-rescale, lv-leaderboard-reflow, aam-sankey-grow, aam-whole-splits as a flow (the total split into its named shares and merged again, widths true to value), waterfall-bridge, chart-regrow, and aam-table-to-chart (partsOf + lift: the cell's own pixels into its bar).
- **Unlocks:** aam-area-true, aam-whole-splits (its block or outline that cleaves).
- **Build:** area-true circles and blocks (aam-whole-splits' block or outline that cleaves).

## 5. Marks that erase, travel and select many
Kit marks never erase, and there is no redaction mark.
- **Filled:** `{dur, until, erase}` on circle and highlight, `travel`, `redact`; example-annotate's lines, redact and ringUntil. Built: aam-circumscribe, aam-step-list-lit, pd-redaction.
- **Unlocks:** aam-word-emphasis, cin-diff-hunks.
- **Build:** strike, then fold to zero height (cin-diff-hunks); a phrase scaled in its own slot while the rest dims (aam-word-emphasis).

## 6. Subject mattes and tracking in the media step
There is no keyframed tracking.
- **Filled:** `lib/util/liftguard.js` (the lift gate): a subject cut-out, a clean plate and a depth map at the photo's size, by BiRefNet-lite + Depth-Anything-V2-small or hand polygons; ENGINE.md 7.1. Built: hf-hook-behind-subject, hf-zoom-isolation, cin-parallax-truck, aam-segmentation-scan (on a photo the gate's cut or polygons), aam-freeze-exhibit.
- **Unlocks:** aam-tracking-labels (a track file on moving footage).
- **Narrowed:** a part in a 3D set needs no track: `Cutaway.anchor` (cutaway.ts) gives its screen point every frame and whether the camera sees it, so its label rides it (aam-tracking-labels on footage still needs the track file).
- **Narrowed:** material on a flat ground needs no matte: `partsOf` (source.ts) cuts a capture, a document, a chart image or a logo on white into its own pixels with their alpha back-solved, and `lift` lifts one out leaving its hole; a photo's subject on a busy ground still needs the lift gate's cut-out, and tracking stays open.
- **Build:** a hand-keyed or detector track file (source px per frame) that `toScreen` maps.

## 7. Map kit
There is no basemap, projection, coastline, region fill or route trim. The map entries depend on a sourced map image with hand-placed pixels.
- **Filled:** `graphics/map.ts` (the real atlases offline at three details and the US states, places by name with centroid, bounds and area, true great-circle km, an orthographic globe camera that turns and dives in one move, Equal Earth and Natural Earth flat worlds, places lit on their word, land hatched along its parallels, routes drawn by a hot pen with a packet, pins, range rings, a sea's name along its coast, a scale bar, anchors for a cut); example-map. `graphics/fields.ts`, the data side of the survey look: contours of any field from f(x, y, t) or a grid (`ContourField`: index lines, values set along them, a band ramp, a key and a probe; `densityGrid` for points); example-field. Built: aam-map-route, aam-fly-to, cin-pins-accumulate.
- **Unlocks:** pd-survey-map, aam-true-size.
- **Build:** pd-survey-map's contours from DEM tiles (`ContourField` takes them as a grid), a Cam2D keystone tilt, and aam-true-size's outline slid at true area (`GeoPlace.area` and `body` give it the data); the region hatch is `scribble` (gap 8).

## 8. 2D path helpers
`G.pointAlong` and `tube` cover 3D and iso routes only.
- **Filled (formulas):** `graphics/formula.ts`, a tiny TeX after animate's (TeX's spaces round operators and relations, scripts, fractions on the maths axis), a formula written on as it is said and one formula turning into the next term by term (`drawFormula`, `formulaMorph`, `formulaBox` for a term's box); example-formula. Still by hand: roots, sums with limits, matrices.
- **Narrowed:** each module draws its own lines on by length and moves along them at a set speed: `graphics/map.ts` draws a route on and rides a packet along it (`GeoRoute`'s `head`, `packet` and `path`, a path `textAlong` sets a name on); `graphics/network.ts` runs a packet along its cables at a constant speed (never past 640 px/s) and draws each leg on by length (`Network.travel`); `graphics/circuits.ts` routes any polyline at 0/45/90 degrees (`octilinear`) and runs a constant-speed pulse with a hot head along any path (`circuitSignal`). Built: pd-schematic-pulse.
- **Filled (trim):** `graphics/ink.ts` `trim(pts, from, to, L?)`, the stretch of any 2D polyline between two arc lengths, its ends interpolated and clamped; `drawInk` draws on by it and `graphics/drafting.ts` plots its lines by it. A point and its angle at an arc length are `util.pointAtLength(pts, L, s)`. Built: aam-hatch-fill (`inkFill`), marker-diagram, drawing-in-drafting-order.
- **Unlocks:** cin-lead-follow, aam-attention-arcs (draw on by length), aam-message-sequence.
- **Build:** a ride-along that keeps an object facing along a 2D path.

## 9. Data and panels for AI mechanisms
There is no offline tokenizer, attention or embedding data, so every AI mechanism is fully new scene code.
- **Filled (in part):** `graphics/heatmap.ts` (`Heatmap`: a value matrix on a ramp even in lightness, a cursor swept on the words, rings, the frontier along the cell edges, a key that prints ILLUSTRATIVE); example-heatmap's attention matrix over a sentence. The tokenizer, embeddings and odds panels are still new code.
- **Unlocks:** aam-token-split, aam-attention-arcs, aam-next-token-pick, aam-llm-one-plate, aam-context-window, aam-embedding-clusters.
- **Build:** a precompute step (tokenizer split, PCA'd embeddings, a sample distribution) with an `illustrative` flag that prints its label; token-row, odds-panel and continuation-tree helpers.

## 10. Canvas2D motion blur and missing eases
Canvas2D layers get no blur, so slams, whips, scatters, type sweeps and velocity cuts strobe at 30 fps. Today the rule is to keep Canvas2D movers at ~720 px/s or less, or move them on GL.
- **Unlocks:** aam-kinetic-type-sweep.
- **Narrowed:** a velocity cut needs no Canvas2D mover past 720 px/s: a Cam2D carries the carrier (exitKeys, entryKeys) and `cam.smear` blurs the layer with it. `EASE.cam`, `EASE.dolly` and `EASE.contact` are in motion.ts.
- **Narrowed (scatters):** Swarm and every particle draw on the GPU particle core (particles.ts) on every sub-frame, so a scatter or an assemble of thousands of points streaks as GL does at any speed.
- **Narrowed (letters):** `glyphFlight` (graphics/statement.ts) flies its letters on a subframe layer. Built: aam-letter-anagram.
- **Build:** an option to render a layer to a GL texture with directional blur. Add the cinetic eases `E.glide (.47,.2,.15,1)` and `E.rest (.45,0,.1,1)` to `engine/src/engine/motion.ts`.

## 11. Time remap for footage and plates
- **Filled:** `freezeTime(t, at, hold, thaw)` (motion.ts, util.ts): a freeze held 0.6-1.5 s and caught up on a smootherstep with no jolt, logged as `freeze`; example-agent's `freeze`. `rampTime(t, at, span, speed, thaw)` (motion.ts): the picture slowed to 0.2-0.5 of real time on a moment and caught up with no jolt, logged as `ramp`. Built: aam-freeze-exhibit, freeze-and-mark.
- **Unlocks:** pd-loop-rewind, the stutter in pd-schematic-pulse.
- **Build:** `remap(t)` curves for reverse and stutter beside freezeTime and rampTime, plus re-rendering a scene at a remapped time.

## 12. Loop seam
- **Unlocks:** aam-loop-callback, cin-bookend, gal-end-inside-frame0, ccs-loop-replay-rhyme.
- **Build:** a Cam2D "return to key 0" helper, and frame 0 rendered to a texture for the end-inside-frame-0 move (the last frame is already measured against frame 0: filmCheck.loopNote).

## 13. FSPass recipes
- **Filled:** a Sobel edge trace at three scales, thinned to its ridge: `relook({mode: 'edges'})` (seams.ts).
- **Unlocks:** the halftone in gal-engraving-painted, pd-cells-spell (a DataTexture cell mask for exact counts beyond `drawUnits`' ~1,000), and a depixelate (no card has one yet).

## 14. Anatomy that is not ported yet
IsoList sorts by centre depth only, so dense pipe crossings can draw in the wrong order: check 2x stills until the measured order (A.settle and its audit) is ported. Iso drawings have no world-space shaders (water levels, lamp pools). Captures on iso faces need unflipped bitmaps. A figure-plate helper (FIG. n, title, live readout, key) would serve ana-instrument-readout.

## 15. Composites every film rebuilds
A schedule strip (lanes, a TODAY flag, stamped milestones: pd-schedule-strip), an evidence stack with seeded tilt and a fixed source slot (hf-evidence-stack), stamp-on-photo, and pairing a band with a graphic (eng-band-split).
- **Filled:** a lifted crop: `lift` (source.ts) lifts the line's own pixels off the page toward its statement slot, its hole left, its parts from the capture's element map (`m.boxes`); example-parts. A redrawn app screen (notification, SMS code, alert, ticker): `graphics/screens.ts`; Lucide icons vendored in `graphics/lucide.ts` (ISC). Built: aam-lift-quote.
- **Unlocks:** pd-schedule-strip.
- **Build:** a `scheduleStrip()` composite (milestone lanes, a TODAY flag running with the voice, stamped milestones, a dashed slot for a missed step).

## 16. Sound and library hygiene
- **Filled:** `voiceWave` (graphics/voice.ts): a voice's live waveform from the narration's vocal envelope or a quoted voice's word spans; example-voice. Built: live-voice-wave.
- **Filled:** every one of the music catalog's 82 tracks has its tags (`library/music/catalog.json`), beside its measured energy curve.
- Fourteen tracks have beatConfidence < 0.45: cut those on the narration.
- Paper SFX: `stamp-rubber.mp3` (a rubber stamp, kind `stamp`) and `paper-page.mp3` (kind `paper`) are in `library/sfx`; a pencil, a marker squeak and a paper slide are not yet.
- Gallery ranking: almost every film scores 3, so LIBRARY.md's catalog (best score first) falls back to slug order. Re-score the films the craft cards cite to 4-5, and neon, glow, space, mascot and lit-3D films to 1.
