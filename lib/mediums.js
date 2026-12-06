/**
 * How a reel moves between kinds of picture: the one list the writer, the treatment's gates, the film agent's
 * brief, the judges and the factory's measures read. Each script line names the MEDIUM its job takes (a map, a
 * cutaway, units you can count, the real footage...) and, after the first, the CHANGE into it: what kind of
 * step the cut is (down a level, back up, the same thing seen again in a new medium, the next example...) and
 * what carries the eye across it. A film holds together by what it carries (one object, one type system, one
 * accent), never by staying in one medium or one look.
 *
 * The numbers below (COUNTS) are the house norms, counted frame by frame on the library's first hand-made films (science films,
 * cutaways, a diagram film): they change their kind of picture (the medium) every 5-9 s, hard-cut 61-89% of their joins and still
 * carry something across every one. They hold only where THE TARGET says nothing: how many looks a film holds and how often its
 * picture changes is THE TARGET's measured grammar (targetGrammar; its cuts, lib/cuts.js), and every count is advice, never a refusal.
 */
const fs = require("fs");
const path = require("path");

/**
 * The mediums: `key` (what a line's "medium" names), `is` (the picture), `for` (the jobs it does best) and
 * `kit` (the film engine's calls and the example scene that draws it), `sections` (the ENGINE.md sections that teach
 * that kit, which the film brief tells the agent to read first for a line in the medium). `real` marks the mediums that show real
 * material (a line in one needs footage, a photo or a capture as its material; every other medium is drawn in code, over or
 * through real material when its line names some).
 */
const MEDIUMS = [
  { key: "footage", real: true, is: "real video of the subject (the story's own clip, a page's demo, a clip of its world off the web)", for: "proof it is real; the hook on the thing itself", kit: "Footage, drawMedia, a mark acting on the spoken word (example-footage); freezeTime: the picture stopped dead on its word and marked, then caught up; circle, arrow, heldFrame, liveChip: the subject's clip on a rail of its cards frozen on its word, the part that matters ringed by marker and annotated, then let go (example-freeze); Matte: any subject cut out of any moving picture (a person, a product, an animal, a figure in another kit's render), a new ground or clip behind it, the key word or any kit's layer set behind it while it moves, a sticker rim and a ring that follow its outline (example-matte); loadTrack, trackAt: words or a card stuck to a flat surface tracked through the clip (a screen, a sign, a page, a box's side), riding its perspective (example-track); loadFollow and a mark's track: option: a callout, a ring or a label riding a point followed through the clip (a key on a turning product, a button as a recording scrolls), and loadCamera, solvedCamera: a word in solid letters standing on the ground of a panning shot (example-capability-track); a slab sticker or the brand's logo stuck on a followed point and riding it (the sticker kit's show 'ride')", sections: [7] },
  { key: "photo", real: true, is: "a real photo worked over: engraved, cut out, marked on its own pixels", for: "a named person, product or place as it really looks", kit: "drawMedia, engraveMedia, the marks (example-engrave, example-annotate); a logo or product on a flat ground taken apart into its own pixels and put back (partsOf, assemble, lift: example-parts); one photo taken apart by its depth map into planes the camera moves through (parallaxLayers, ParallaxShot, parallaxKeys: example-parallax); words set into a wall, page or screen in the photo, in its perspective, its light and grain on the letters, the subject in front (planeLayer, drawPlane, drawOnPlane: example-plane); the cut-out held while its medium flips (silhouette, ink, halftone, a negative flash) and its outline becoming the next shape (alphaOutline, cutLook, Morph: example-morph); the photo, cut-out or logo relooked as characters, drained into glyphs cell by cell, its edge traced in matched glyphs and flooded back, a living ASCII field or a word set as an ASCII logo behind a beat (AsciiRelook, asciiPicture, asciiField, asciiText: example-ascii); the same view then and now under one divider that sweeps on its word, or a card turned over to the after (drawMedia clip edge, flipCard: example-compare); the photo, a clip or a kit's render redrawn by the mechanism its line names: a codec breaking (datamosh), a machine seeing (tracker), a flash, a till slip, a scan beam (crt), two colours (dither, the channel's own pair), a phosphor screen (drawLook: example-looks); the photo's subject breaking into dust of its own pixels that swells and drifts in three depths of field, the shape still reading through it, then flying home into it or into another picture (Dissolve: example-dissolve); the picture and a big word with it leaving the frame as a slit-scan scale wipe, its own rows stretched into streaks of its own colours past a moving ragged edge, arriving the same way through the beat before's streaks, or ripped half out on a word and snapping back (Smear, smearPhase: example-smear)", sections: [7] },
  { key: "page", real: true, is: "the real page or screen that IS the subject, a still capture of it annotated (the scam site, the settings screen): never a recording (a recording of the product's screens in use, app-video, is footage, or the screen medium through uiSpace) and never a screen redrawn in code (that is a screen); when named as material, a real logo file may be placed on it unchanged", for: "a screen the story is about, never a source quoted", kit: "cursor, typeInto and control (the part the line acts on rebuilt live over the capture, with its result), the marks (example-annotate); the capture taken apart into its own pixels and back to the source: a thread re-arriving in its real order, a row lifting out leaving its hole, the real words typing themselves back (partsOf, assemble, lift, writeBack: example-parts); the capture's own pieces coming home in one chain, a thread replaying in its order, a checkout built line by line, a page parting into its rows round the one that matters, its hero lifted out above it in large rows (Homing: example-homing); load a logo asset as supplied, never redraw it", sections: [6, 7] },
  { key: "type", is: "the one line or one figure set as the image: slammed, stamped or rolling into place; a named logo asset may be displayed as supplied, never typeset or redrawn", for: "the reel's one claim, verdict or turn; a figure that is the news", kit: "the type roles (src/look.ts TYPE: the line in the claim face, its stressed word in the key face at keyScale (the gold's 1:3 seeded) and set apart by a device chosen for this beat (the accent, a face change, a bar, a decode, your own; italic only as one choice); first-class devices picked per beat: a poster or monument key word, a tracked kicker, typeTag's script, handwritten or sticker tag, wordPair's hero with its modifier) on a ground from the gold's range: the off-white page, blueprint grid, black, a coloured card or a real photo (drawStatement, fitStatement, drawFigure, rollValue, typeTag: example-type); the words moving with the voice in JIZURA's lyric motion (drawStatement mode 'glyphs' letter by letter, 'stroke' drawn on, 'snap' tracking, 'slam' with chromatic ghosts, the stressed word's punch; exit 'scatter', 'slice' or 'ghost'; surface: halftone, outline, hard shadow, burnt edge; glitch: a slice-glitch hold; a monument word or figure cropped by the frame); the key word or figure across most of the frame's width and set BEHIND the photo's subject when the lift gate has cut it out (example-type on a photo with its .cut.png), or the subject dropped onto a sheet as a die-cut with the figure behind it; place a logo image unchanged where it serves the line, never recreate its letterforms; the figure on P(doom)'s digit drums with real carries, rolled from where it stood (drawFigure {style: 'drums'}, rollValue {start}: example-type); the single-stroke plotter fonts with the subject plotted under them by a hot pen on dark graph paper (example-plotter); glyphFlight: a look-alike word's letters flying into the real one (example-letters with from); a giant word in solid, bevelled 3D letters standing in the photo behind its subject (the lift gate's cut drawn after it) or in any Stage, rising letter by letter and turning in space (ExtrudedType: example-extrude); type craft (graphics/typecraft.ts: example-typecraft, the kit typecraft): a beat's hero words set into its picture and lit by it (litOf: a ramp of the picture's own light, a soft halo, a soft drop), standing behind its subject or over it, rising glyph by glyph through their own mask with a real shutter streak and a settle (maskReveal), a variable axis acting the word out (axisText), the word cut out of a flat dark ground as a window onto the picture and the dive through a letter (typeWindow), a figure covered by a plate and stepping on twos to a near miss (numberReveal), a line over a key word lit in the picture's light, an italic line under it (glowLockup), colours read off the picture (situationColour), a seeded scramble only for a word really decoded (decodeText); every per-glyph move is a preset on the text animator (type.ts textState and drawText: any property of characters, words or lines, AE's range selector, the starts spread by where each unit stands), which poses ExtrudedType's solid letters too (pose)", sections: [6, 8] },
  { key: "chart", is: "a chart that builds as it is said, value-true, the hero in the accent", for: "figures compared, a change over time", kit: "Chart: solid blocks with body filling the frame, landing on their words, the hero big in the accent breaking past the title, a paper stock and the real thing's cut-out on top, the yardstick drawn in (bars, waterfall to what is left, ranks re-sorting, a rescale through the frame's top, ref, span: example-charts); P(doom)'s loss chart, the readings drawn by a hot pen with the line riding the curve and the measured thing drawn under it (example-plot); a real chart image's own bars regrowing from its baseline, the counter landing with its bar (barsOf, regrow: example-parts); or rising in a wave with a light on each top, the hero bar landing in the accent, a line or area chart drawn on behind a tagged front (Homing 'grow': example-homing); the rule or sum the story rests on set as TeX sets it, written on as said, each quantity in its own colour on the formula and the graph it draws, turning into the next term by term (drawFormula, formulaMorph: example-formula)", sections: [6] },
  { key: "matrix", is: "a heatmap: a grid of the source's values, each cell's colour its value, a cursor sweeping its rows on the spoken words and the line that matters drawn round the cells over it", for: "a value across two things at once: what a model attends to, how long a password takes by length and characters, risk by age and year", kit: "Heatmap (example-heatmap)", sections: [6] },
  { key: "units", is: "the number as the thing counted: the real thing multiplying as the camera pulls back, a crowd of it with the share kept in its colours as the rest drain, the thing itself filled to its share, a stack of its units running out of the frame; or units you can count, their dots carried into bars or places", for: "a share or a scale (\"1 in 9\", \"18% of everyone\"); a sum made physical; who owns how much (the company's own logo filled to the share); a count that becomes a bar or a place, each dot one item", kit: "multiply (a cut-out heaped on its steps), crowd, fillLevel (a cut-out true to its own area), barOut (stacks of units), each figure landing with its object (drawFigure, rollValue) (example-count); drawUnits, Swarm with swarmBars, swarmAt and unitSlots (the grid's own dots carried into bars or places)", sections: [6] },
  { key: "mechanism", is: "a technical drawing of a real machine of many precise parts that draws itself on its sheet (vellum, a cyanotype, chalk on slate), then works and comes apart on its words: its working is the concept", for: "how a thing works, or how a real device is built and which part does the job, drawn as one machine", kit: "rig (the machine from its parts), iso, lathe, tube (example-drawing): it draws itself part by part, dimensions its height, names its parts on leaders, turns, slides and spins them, runs what travels along its pipes and streams, and comes apart and home with weight", sections: [6] },
  { key: "code", is: "the code itself, typed onto the sheet or lit in a capture of the real screen", for: "the line that does it, a bug, a fix", kit: "agentRun, freezeTime: an agent's run on its real clock in a window over its app's capture, frozen on the step that matters (example-agent)", sections: [6] },
  { key: "collage", is: "cut paper on one table: the story's photos printed, torn and taped, string from cause to effect; a named logo asset may be printed as supplied, never redrawn", for: "a story told through its own photos, documents and dates; a real thing beside each key word", kit: "the paper kit (example-collage); place logo pixels unchanged as a real print; a ransom note: key words pasted up letter by letter, each letter cut from a different print source (its own face, size, case, stock, ink, cut and tilt: tiles with ransom: example-ransom); word props, where a beat needs a real thing beside its key word: the thing cut out of a photo (a \"cutout:\" line's material) printed in black and white, springing in against the word with a tiny modifier tucked on it, on a flat ground lit through a blind or leaves (propPrint, prop, goboGround, wordPair, wordBeats: example-props)", sections: [6] },
  { key: "cutaway", is: "the thing in 3D, sectioned so its insides show, every part named", for: "what is inside, and where each part sits", kit: "Cutaway, carve, cutCallout; CutModel on a real model of the thing (loadModel: example-cutaway)", sections: [6, 9] },
  { key: "3d", is: "a 3D place in real materials the camera moves through, or a character made of the subject's own material", for: "scale, depth, a journey through layers", kit: "Stage, World and its materials (chrome, iridescent, brushed, glass, crystal, car paint, velvet, CC0 texture sets), the photoreal Phone and Laptop, brandObject (a logo as a chrome or glass coin, badge or key), World 'lowpoly' with ToyLaptop, Figure, Card, Terrain, LineBatch (ENGINE.md section 9); any kit's live picture on a screen, card or wall in the set (MediaPlane of targetMedia), 2D drawn under or over the set, the set standing in footage on its solved camera (solvedCamera) (ENGINE.md section 0, Composes with); a real model of the thing (CC0 or CC BY, the model finder) placed with loadModel (USDZ too); things with weight baked from 0 at init: hundreds of real-picture cards pouring into a pile or falling down a line, bubbles packing, letters hung on strings, a cloth falling away (physicsBake, Cards, packBake, verletBake: example-capability-physics); a phone capture as Gaussian splats, or a photo stood up in depth (Splat: example-capability-splat); many of one thing laid out by a rule and moved by fields, never placed by hand (clone, fields, effect, the MoGraph layer): a field of rounded cubes built ring by ring on a wire floor with a pulse through it, the story's pictures as coverflow cards in a lens's depth, two screens landing in a book-open tilt (instancedField, coverflow, splitTilt: example-capability-mograph); a satin band in the accent coiling round the hero, in front of it and behind (Ribbon: example-capability-ribbon)", sections: [9] },
  { key: "map", is: "a real map: places, borders, routes and true distances, the camera flying between them", for: "where, how far, which way it travels", kit: "GeoMap, GeoView, MapCam, greatCircle (example-map); a thing riding the route's head (a plane, a parcel, a sticker), a photo or the logo pinned where cam.anchor puts a place, a flat map set on a tracked wall in footage (drawOnPlane)", sections: [6] },
  { key: "field", is: "a quantity contoured over a place", for: "how heat, signal or a crowd spreads", kit: "ContourField (example-field); the contours over a photo or a map as lines alone (bands: false), a word set along an isoline (isolines, textAlong)", sections: [6] },
  { key: "flows", is: "a Sankey whose ribbons pour, each as wide as what it carries", for: "where a quantity goes, and how much is lost on the way", kit: "Sankey (example-flows); a coin, a cut-out or a label riding the liquid down a ribbon (flow.point), a camera dive into a bar (flow.anchor)", sections: [6] },
  { key: "network", is: "nodes and links, a request travelling hop by hop with its cost adding up", for: "a route, a spread, who is linked to whom", kit: "Network, netMesh (example-network); logos, avatars or cut-outs standing on its nodes, or the nodes pinned to a map's or a photo's own places (net.pos, layout 'given'); the story's words as boxed labels in 3D round a lit hub, bursting out of it as the camera turns round (Constellation: example-capability-constellation)", sections: [6] },
  { key: "circuit", is: "a chip's die or a circuit board, a signal running its traces", for: "what is on the chip, how a signal crosses a board", kit: "ChipDie, Pcb, circuitSignal (example-circuits); a hot pen down any path (an isoline, a route over a photo), a packet or a logo riding a bus (pcb.traces)", sections: [6] },
  { key: "objects", is: "the story's own everyday objects drawn as a clean illustration at their real sizes (a phone in a hand, a jar, a card), each one acting as the mechanism", for: "what a person does with a thing and what it does back: a tap, a pour, a lock, a payment", kit: "graphics/objects.ts, or the story's own object drawn the same way (or the real one cut out of a photo as a word prop: example-props): phone, hand, heldPhone, laptop, smartwatch, earbudsCase, wifiRouter, charger, cable, battery, bankCard, padlock, doorKey, envelope, receipt, mug, deskLamp, parcelBox, bottle (example-objects); or as slab stickers, any icon the film invents (a path, a Lucide icon, a glyph, primitives, the brand's logo die-cut) acting its verb on the word: sticker, stickerWall (example-sticker); a sticker or a plain logo moves anywhere: tossed or flown on keyed arcs that spin, hop and settle (flight), riding a point in footage (track), covering a cut as it whips across the lens (pass)", sections: [6] },
  { key: "screen", is: "the product's real interface, captured and used (the cursor, the click, the result), redrawn in code only where no capture shows it, and acting on its words: the text landing on the lock screen, the code lit, the price's tape", for: "what a person sees and does on a phone or a laptop when no real capture can show it: a scam's text and code, a market", kit: "uiSpace (graphics/uispace.ts, example-uispace) stands several captures, recordings or a HyperFrames beat's frames of the product's own DOM as planes in a 3D space the camera flies through, one sharp and the rest soft, the pointer and the typing riding the planes, lit in a room by `set` (a soft colour wallpaper, a daylit white set with window gobos crossing the planes, a studio cove: one key, a rim, a soft cast shadow, `glass` panes) with one component crop as the frame-filling hero (a tour visit's `fill`); the app no capture can show, a lock screen opening to an app in a held phone (example-device): lockScreen, appScreen, openApp, notification, smsCode, prompt, tickerTape, covered, icon (Lucide), inside heldPhone's, phone's or laptop's content or full frame; voicePill, transcript, voiceWave, replyWords: a question asked by voice, transcribed as said, sent and answered out loud on the warm sand stage (graphics/voice.ts, example-voice)", sections: [6] },
  { key: "cel", is: "the story's place, object or cast painted as an anime background and cels (a server hall at night, a vault, a city in the rain, a key as an eclipse): flat cels in one colour script, held on twos and threes, and its one action a sakuga hit on its word with impact frames", for: "the moment the mechanism strikes: a breach, a key broken, a crash, a model's one decisive move", kit: "graphics/cel.ts: SCRIPTS, celPaint, silhouette, celSky, practical, corona, Drawings, sakuga, impactAt, crackWeb, shards, rainField, speedLines, celType; celStage and celParts (the place and its parts), celFigure (a cast that acts), celObject (any drawing turned to a cel: another kit's picture, a cut-out lifted from a photo, the brand's logo or a render) (example-cel); the colour script from the channel's colours, its planes parallaxing under one Cam2D", sections: [6] },
  { key: "sketch", is: "a diagram drawn by hand in marker as it is said, on a whiteboard: confident lines that land and lift thin with the marker riding each one, regions hatched in on their words, labels and callouts handwritten", for: "how a mechanism works, step by step, the way a person draws it for you: who sends what to whom, a trick laid bare, a before and after", kit: "graphics/ink.ts, eight pens (marker, pencil, brush, plotter, technical, burin, charcoal, fineliner) by one hand: inkRect, inkEllipse, inkLine, inkPoly, inkPath, inkArrow, inkFill (hatch, cross, engrave, section, marker, solid; painted pixel by pixel: wash, dry, carve, grain), drawInk (drawn on by length, on twos, boiling, a hot nib; a paint laid in by its own material), inkReveal (any look made stage by stage: masses, shapes, detail, texture), inkTube, inkTooth, inkWrite, inkLabels, trim; the object acting the sentence out on its word, in a look from whiteboard to engraving or painted (watercolor, penwash, drybrush, linocut, riso, cyanotype: INK_LOOKS) with its labels lettered in the medium, its people and things from reusable figures (head, hand, jacket, bowl, bottle, cup, toaster, walker), printed through a halftone or torn from card (example-ink)", sections: [6] },
  { key: "light", is: "light as the picture: a glow floor and its lit grid, a starfield jumping to light speed, an orb on its orbit rings, shafts cut by a word's letters, a neon line on a real wall, every light emitting past white", for: "a launch, a speed, a signal, a mood the story says is light itself; the brand's own colours as the ground", kit: "stars, Flare, LightField, GodRays, lensStreak, the Ground kinds horizon, mesh, lit and texture, Layer2D emission (example-light); the light veil, a sheet of light dissolving into sparkle dust in the channel's hues, placed for the frame, with type in its dark (Veil, example-veil); particles on the GPU (Particles, emit, dotScreen, blockText: any picture, clip or render as a dot screen of light whose dots scatter and assemble, a word out of pixel blocks, a burst under drag, gravity and a curl flow, thumbnails landing as a sphere: example-capability-particles); a Flare riding a tracked light in real footage, a Sweep shining across the brand's logo (its mask), GodRays through any picture", sections: [2, 6] },
  { key: "motion", is: "weight and time on abstract shapes and cards: a thrown object that winds up, overshoots its mark and settles, a chip trailing it late, the frame jolting on the hit and the hit read on slowed time", for: "a product or brand moment with nothing to film: a feature landing, a figure arriving, a card thrown into place with physical weight", kit: "act, follow, arc, impact, rampTime, tempo (example-motion)", sections: [5, 6] },
];

/** The mediums by key. */
const MEDIUM_KEYS = MEDIUMS.map((m) => m.key);
/**
 * A medium none of MEDIUMS names, as the writer describes it ("custom: <the picture, in a few words>"): THE MEDIUMS
 * are what the engine already draws well, never the edge of what a film may do. It is drawn in code like any drawn
 * medium; a real medium's material rule holds only for the real keys.
 */
const customMedium = (m) => /^custom\s*:\s*\S/i.test(typeof m === "string" ? m : "");
/**
 * The kinds of change from one line's medium into the next, as the hand-made films make them: `kind` (what a line's
 * "change" names, or a word of the writer's own for a cut none of these is) and `is` (when it is this kind). `carry`
 * says whether the hand-made films carry something across it (every cut but a line that stays in its medium and a cut
 * between two beats that share nothing): advice when a carry is missing, never a rewrite. The transition is the card
 * (library/craft/cuts.json) the board segment picks from the two pictures, never a column here.
 */
const CHANGES = [
  { kind: "stay", carry: false, is: "the same medium, its next station or state" },
  { kind: "down", carry: true, is: "down a level: inside the thing, a smaller scale" },
  { kind: "up", carry: true, is: "back up a level: out to the bigger picture" },
  { kind: "relook", carry: true, is: "the same object in a new representation: photo to drawing, product to X-ray, place to diagram, map to chart" },
  { kind: "next", carry: true, is: "the next place or example at the same level" },
  { kind: "follow", carry: true, is: "cause to effect along a process" },
  { kind: "turn", carry: true, is: "a turn, an act break" },
  { kind: "apart", carry: false, is: "two beats with nothing in common" },
];
/**
 * The composition's house norms, from the hand-made films (science explainers), given to the writer as advice
 * (treatmentAdvice) and to the review as measurements, never a rewrite, and only where THE TARGET does not measure
 * (targetGrammar's `counts` replace them where it does): about `minMediums`-`maxMediums` kinds of picture (in those
 * films one look read as a slide, a new one every line as a patchwork); a long plan built in `kits` board kits or more; a
 * carry of `carryWords` words or more; a picture that changes (timeline entries) about 8 times every 30 s, at least
 * `minChangesPer30`. Two are render budgets the composition gate holds: at most `max3d` lines in 3D (the 3d and cutaway
 * mediums: the film's box rarely builds more) and `maxSakuga` sakuga hits (cel-sakuga-hit: the expensive shot, spent
 * once). How many mediums, how long a picture holds, which techniques and transitions: the idea decides.
 */
const COUNTS = { minMediums: 2, maxMediums: 6, max3d: 2, carryWords: 2, minChangesPer30: 6, maxSakuga: 1, kits: 4 };

// A film lib/looks.js counts at this many looks or fewer keeps one look (its calibration: the hand-made films that keep
// one look measure 1-2, an end card or one other shot).
const ONE_LOOK = 2;
// The fewest picture changes a film is held to beside its target's slowest: three quarters of it, as the house floor
// (minChangesPer30, 6) sits under the hand-made films' 8.
const CHANGE_FLOOR = 0.75;
const r1 = (x) => Math.round(x * 10) / 10;
const readJson = (f) => { try { return JSON.parse(fs.readFileSync(f, "utf8")); } catch { return null; } };

/**
 * THE TARGET's films as folders to measure: the owner's examples when given,
 * else the film frozen with the direction and its level films (lib/filmBar.js target). [] with none.
 */
function targetFilms() {
  try {
    const examples = require("./examples");
    const own = examples.load().filter((e) => e && e.key).map((e) => ({ slug: e.slug, dir: examples.folderOf(e) }));
    if (own.length) return own;
    const t = require("./filmBar").target();
    return [...new Set([t?.slug, ...(Array.isArray(t?.level) ? t.level : [])].filter(Boolean))].map((slug) => ({ slug, dir: require("./library").film(slug)?.dir })).filter((f) => f.dir);
  } catch { return []; }
}

/**
 * THE TARGET's measured grammar: what the films this reel must belong beside do, from their own pixels, never a house
 * norm. `films` ([{ slug, dir }], default THE TARGET's: targetFilms) are read from what their study left beside them: the
 * looks lib/looks.js counted (breakdown.json `look`) and the motion print's transitions (motion.json: a cut, a blend, or
 * the camera carried to a new place). Returns null when none of them measures (the house norms, COUNTS, then hold as
 * advice), else:
 *   films         [{ slug, looks, changesPer30 }] each film's own numbers (null where it has no measure)
 *   looks         [fewest, most] looks a film holds (a new ground, palette or rendering: in a capture, a new screen is one)
 *   kinds         [fewest, most] kinds of picture: a film of ONE_LOOK looks or fewer holds one
 *   changesPer30  [slowest, fastest] times the whole picture changes every 30 s (Polar: 0 in 61 s)
 *   counts        COUNTS with the composition's norms taken from it: minMediums 1 where a target film holds one look (one
 *                 look is right), maxMediums its most kinds of picture, kits (the board kits a long plan draws in) never
 *                 over its fewest kinds, minChangesPer30 CHANGE_FLOOR of its slowest; a norm it does not measure stays the house's
 * The writer, the gates, the journey and the judges read the same numbers (grammarLine says them in one line).
 */
function targetGrammar(films = targetFilms()) {
  const each = films.map(({ slug, dir }) => {
    const sigs = readJson(path.join(dir, "breakdown.json"))?.look?.sigs;
    const print = require("./motionPrint").readPrint(path.join(dir, "motion.json")) || (slug ? require("./shelf").motionOf(slug) : null);
    const looks = sigs && typeof sigs === "object" ? Object.keys(sigs).length : null;
    const changesPer30 = print?.seconds > 0 && Array.isArray(print.transitions) ? r1((print.transitions.length * 30) / print.seconds) : null;
    return { slug, looks: looks || null, changesPer30 };
  }).filter((f) => f.looks !== null || f.changesPer30 !== null);
  if (!each.length) return null;
  const range = (xs) => (xs.length ? [Math.min(...xs), Math.max(...xs)] : null);
  const looks = range(each.map((f) => f.looks).filter((n) => n !== null));
  const kinds = looks && looks.map((n) => (n <= ONE_LOOK ? 1 : n));
  const changesPer30 = range(each.map((f) => f.changesPer30).filter((n) => n !== null));
  const counts = { ...COUNTS };
  if (kinds) Object.assign(counts, { minMediums: Math.min(COUNTS.minMediums, kinds[0]), maxMediums: kinds[1], kits: Math.min(COUNTS.kits, kinds[0]) });
  if (changesPer30) counts.minChangesPer30 = r1(CHANGE_FLOOR * changesPer30[0]);
  return { films: each, looks, kinds, changesPer30, counts };
}

/** The words of a line's "carry", counted as the gates count them. */
const carryWords = (s) => (typeof s === "string" ? s.trim().split(/\s+/).filter(Boolean).length : 0);

/** A line's medium, as written: lower case, trimmed ("" when none). */
const mediumOf = (line) => (line && typeof line.medium === "string" ? line.medium.trim().toLowerCase() : "");

/** A line's change into it: { kind, carry } trimmed, kind lower case ("" each when none). */
function changeOf(line) {
  const c = line && line.change && typeof line.change === "object" && !Array.isArray(line.change) ? line.change : {};
  const low = (v) => (typeof v === "string" ? v.trim().toLowerCase() : "");
  return { kind: low(c.kind), carry: typeof c.carry === "string" ? c.carry.trim() : "" };
}

/** One medium by key, or null. */
const medium = (key) => MEDIUMS.find((m) => m.key === key) || null;

/** One kind of change by kind, or null. */
const change = (kind) => CHANGES.find((c) => c.kind === kind) || null;

module.exports = { MEDIUMS, MEDIUM_KEYS, customMedium, CHANGES, COUNTS, targetGrammar, mediumOf, changeOf, medium, change };
