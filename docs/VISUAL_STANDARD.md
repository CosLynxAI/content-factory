# The studio bar

Every film the factory makes, of every brand, form and frame, is held to one bar: it must stand beside the best hand-made
film of its kind and not look weaker. This page says what that bar is and what holds each part of it: the prep and
build skills (`.agents/skills/`), their toolbox verbs and the judge's gate. Where this page and the code differ, the
code wins.

**Contents:** [The target first](#the-target-first) · [The brand system](#the-brand-system) · [The forms](#the-forms) ·
[Every form's craft](#every-forms-craft) · [How the bar is checked](#how-the-bar-is-checked) · [The film engine](#the-film-engine)

## The target first

A film is made toward the best films of its kind, never toward a style. The owner's examples, when the brief gives any,
lead the bar; then the director studies several gold reels by sight (the `gold-study` skill: their
frames, motion print and sound) before it plans the beats:

- each beat's brief names the gold moment it is held to (`<ws>/out/beats/<beat>/brief.md`), and the shared brief
  (`BRIEF.md`) carries the bar for every builder;
- the landing rate, the holds and the cut lengths are the references', measured from their pixels (`node run.js cuts`,
  `au.landings` in the engine's audio data), never a house number;
- the film judge is shown the owner's own rated films (`library/judge/anchors.json`) and places the film among them in
  the owner's units; it may open the gold films themselves (`node run.js shelf` and `node run.js watch`, read only).

The references set the level, never a look: a gold film's device is never a rule, and a film never copies a reference's
look. The level is the 16-frame grid: a frame of the film must sit in a reference's grid without looking weaker (8 is
beside them; 9-10, a stranger would send it before the reference).

## The brand system

The brand's own look holds every frame of a form whose `brand` is `"world"` (product, showreel, launch-story, launch,
brandfilm, teaser) and leads the accent of the others.

- **The kit.** A product reel whose channel has no brand kit reads the brand's site first (`brandKit.read`): its palette
  with roles, its faces (the font files themselves), its logo files, its pictures and how its UI and films move. The kit
  lives in `channel.json`'s `brand`, its files in `brand/`; the owner corrects it on the Channel page or uploads files
  (`brandKit.upload`). Every stage reads it through `lib/brand.js` (`kit`, `accent`, `faces`).
- **What the brand owns is never a ban.** Its colours, gradients, faces, logo and UI are exempt from every taste rule
  and repeat check (`owns`, lib/brand.js); a channel with no kit leaves the film its own accent.
- **The logo is the file.** It is placed as supplied, never redrawn, traced or recoloured (the brand measure compares
  its pixels).
- **Type.** Type and props come from the subject's world (its interface's faces, its signage, its paper) or the genre's,
  chosen per film from footage, ground and channel colour: no fixed face, size or colour, never a face from
  `engine/fonts/fonts.json`'s `banned` (the typography direction of 2026-10-27).
- **The house rules.** The owner's recurring character, required or only kits, allowed forms and theme bind every reel
  (`channel.house`, which the judge's sheet carries).

## The forms

A reel's form (a make's brief picks it, else `channel.form`: [CONFIGURATION.md](CONFIGURATION.md#channel))
decides what the film is, its voice, how it opens and closes, its length and frames, and the question its judges add
(`lib/forms.js`). Every form keeps [every form's craft](#every-forms-craft) below; the job's brief carries the form
(what it is, how its film is made, its pace and its close) and the judge adds the form's question to its bar. Each is a
default the owner's ask outranks: a close the brief gives replaces the form's.

| Form | Seconds | Frames | The film | The close | What its judges add |
| --- | --- | --- | --- | --- | --- |
| explainer | 30-60 | the channel's | one cause and effect the viewer did not know, shown working (below) | the reveal landing, on screen; something to do only where the reveal hands one | the reveal |
| product | 30-90 | the channel's | the product in use in its own world, its real interface captured and used (cursor, click, result), never a static screenshot | its real logo, name and address | does the viewer feel the before, see the product change the story, and want it |
| showreel | 30-60 | the channel's | range shown at its extremes, every scene handing on to the next, one transition worth rewinding; no fake clients, logos or metrics; unnarrated, cut to the track's bars | the brand's name or mark | range at its extremes, scenes handing on |
| launch-story | 30-60 | the channel's | a cast acts the story of a release: readable poses, held moments, timing that lands; one or two facts in the world | the release's name with the logo and address | does the release land as the story's turn |
| story | 30-90 | the channel's | the owner's own true story in their words, each line's picture the concrete moment it holds | the payoff, in their words | true, their own, nothing invented |
| launch | 30-120 | 16:9, cut to 9:16 | the product in use in its own world, cut to its music with a designed sound on each move, one held breath; no narration | logo, name and address, with the brief's offer or date, held clear | the product the hero, seen working, cut to its music |
| brandfilm | 45-120 | 16:9, cut to 9:16 | the brand's world, people and objects through one metaphor, the product small or absent | the brand's mark and line | one worldview, no claim its brief does not hold |
| testimonial | 20-60 | 9:16, cut to 4:5 | the customer's footage is the A-roll, cut on their words; the product b-roll in their day | the product's name and address | their story, their words |
| teaser | 6-20 | 9:16, cut to 16:9 | fragments in the brand's world cut to a riser, a glimpse at most | the name and the date | it withholds and ends on one lockup |

A film is made in its form's first frame; since 2026-11-04 no other frame is cut from it. A form led by its music
(showreel, launch, brandfilm, teaser) is cut to the track: each line's beats at its tempo, a held line the only
stretch where nothing new lands.

### The explainer

The explainer is the form the factory was first built for, and the rules below are its own. The evidence behind them is
[REEL_RESEARCH.md](REEL_RESEARCH.md).

- **A viewer's question, never a paper's result.** The director finds the reveal: one thing the viewer does not know,
  shown so they get it. A list of facts, an advice frame or a paper's result read aloud is not a story.
- **The reveal.** How the thing works is shown inside the line that says it: a label, a word or an icon standing for a
  step is not the step shown.
- **The payoff lands on the viewer.** The close names what they can do, check or decide after it, on screen.
- **Length.** 30-60 s (`lengthOf`, lib/forms.js); a story with one turn fills half a minute, a case that names its source,
  shows the mechanism and finds it again elsewhere uses the top of the range.

## Every form's craft

A reel is held to the judges' classes (`lib/filmBar.js`), the prep and build skills' steps, the kit cards its director and
builders open (`engine/kits/*.md`) and the judge's gate. These are the floor, not the ceiling.

### One film across mediums

Each beat's brief names the medium its job needs (a map says where, a cutaway what is inside, units count a
share, footage proves it is real), its technique (how its picture moves) and, after the first, its change: the kind of
cut into it and what carries the eye across (`lib/mediums.js`, `library/craft/techniques.json`). Many looks, one thread:
each beat takes the look its technique and medium want, and what holds the film together is what it carries (the carried
object, one type system, a fixed colour per actor, one accent meaning "this one"). One look throughout reads as a slide;
a new look each line with nothing carried reads as a patchwork.

The hand-made films' measured norms are advice to the director and evidence for the judge, never a quota
(`COUNTS` in lib/mediums.js, measured by `journeyNotes`): how often the picture changes, how many kinds of picture a
film holds, how many lines in 3D and sakuga hits.

The changes, each with the transition it takes first (in the hand-made films every change but stay and apart carries
something; how long a join is comes from its card and its two pictures):

| Change | When | The transition it takes first |
| --- | --- | --- |
| stay | the same medium, its next station or state | a camera move along the sheet, or a state change in place |
| down | down a level: inside the thing, a smaller scale | an iris out of the point the film marked, or a lens holding the next scale |
| up | back up a level, out to the bigger picture | a pull back out into a lens, cell or screen of the bigger picture, mirroring the way in |
| relook | the same object in a new representation: photo to drawing, product to X-ray, map to chart | a registered relook in place: a dissolve, a drain to line and a flood back, an edge trace or a reskin |
| next | the next place or example at the same level | a hard cut that carries something: the subject on the same spot, a pinned element held, the motion continued, or the ground colour keying the act |
| follow | cause to effect along a process | the camera following the carried object across into the next set |
| turn | a turn, an act break | a hard cut on a downbeat with the ground's polarity flipped, the carried object held on its spot |
| apart | two beats with nothing in common | a defocus cut |

A cut kind, a medium (`custom: <the picture>`), a technique or a transition may be the director's own. The joins are
measured as cuts on the render (`lib/cuts.js`) against the catalogue of joins (`library/craft/cuts.json`, one card each
with its engine calls and the films that use it).

Each line's medium is picked by what the line must make clear, never by a style:

| The line… | Medium |
| --- | --- |
| proves it is real, or opens on the thing itself | **footage**: real video of the subject (the story's own clip, a page's demo, a clip off the web), with a mark that acts on the spoken word |
| names a person, product or place as it really looks | **photo**: a real photo worked over: engraved, cut out, marked on its own pixels |
| is about a screen the story is about (never a source quoted) | **page**: the real page or screen that is the subject, a capture of it annotated (never redrawn), the part the line acts on (the toggle, the field, the row) rebuilt live over the capture with its result |
| happens on an app: a scam's text, link and sign-in, a code, a payment, a statement, a market | **screen**: the app's real capture or recording as material, on a device or a plane in a lit set; a state no capture shows is the one to three components that carry it, rebuilt from that app's capture and never passed off as one |
| turns on a filing, a ruling or a receipt | **document**: the document that is the story, printed, its finding typed or stamped |
| is the reel's one claim, verdict or turn, or a figure that is the news | **type**: the one line or figure set as the image, slammed, stamped or rolling into place |
| compares figures, or a change over time | **chart**: built as it is said, value-true, the hero in the accent |
| puts a value across two things at once | **matrix**: a heatmap of the source's values, a cursor sweeping its rows on the spoken words |
| is a share or a scale ("1 in 9"), or a count that becomes its figure | **units** you can count, the share lit in the accent; or as many dots as the count, each keeping its identity |
| explains how a thing works, built as one machine | **mechanism**: an isometric machine of many precise parts whose working is the concept, coming apart on a word |
| explains a measure, a cause, a sequence | **schematic**: a cross-section, a flow, steps or dimension lines on graph paper |
| is about the line that does it, a bug, a fix | **code**: the code itself, typed onto the sheet or lit in a capture of the real screen |
| tells a story through its own photos, documents and dates | **collage**: cut paper on one table, the story's photos printed, torn and taped, string from cause to effect |
| shows what is inside, and where each part sits | **cutaway**: the thing in 3D, sectioned so its insides show, every part named |
| is a scale, a depth or a journey through layers | **3d**: a place in real materials the camera moves through, or a character made of the subject's own material |
| says where, how far, which way it travels | **map**: a real map, its places, borders, routes and true distances, the camera flying between them |
| says the nearest one answers, or how heat, signal or a crowd spreads | **field**: cells that each serve their nearest point, or a quantity contoured over a place |
| says where a quantity goes, and how much is lost on the way | **flows**: a Sankey whose ribbons pour, each as wide as what it carries |
| is a route, a spread, who is linked to whom | **network**: nodes and links, a request travelling hop by hop with its cost adding up |
| is what is on a chip, or how a signal crosses a board | **circuit**: a chip's die or a circuit board, a signal running its traces |
| is what a person does with a thing and what it does back | **objects**: the story's everyday objects drawn as a clean illustration, each one acting as the mechanism |
| is the moment the mechanism strikes: a breach, a key broken, a crash | **cel**: the story's place, object or cast painted as an anime background and cels, its one action a sakuga hit on its word |
| walks through how something works, the way a person would draw it for you | **sketch**: a diagram drawn by hand in marker as it is said, labels and callouts handwritten |
| shows how a real device is built, or the one part that makes it work or fail | **blueprint**: the real object's engineering drawing, projected from its true geometry and plotted in drafting order |

ENGINE.md section 1 and the kit cards (`engine/kits/*.md`) give each medium's calls.

### Real material, the picture and the frame

- **Real material is an anchor, not a quota.** Where the subject has real imagery (the post's video, a photo of the named
  thing, the product's real screen), it carries the beats a drawing cannot: a story with video or photos of its subject
  anchors its film on them, and a real medium shows real material. What it does not
  carry is drawn from the story's own data.
- **The picture fills the frame** edge to edge, in colour and material, from frame 0: the subject drawn as the thing
  itself, precisely, at a scale that owns the frame. A capture is never a static slab: the part the line acts on is
  rebuilt live over it, and every action has a visible result. The frame-fill measure (`lib/filmCheck.js`, dead and
  sparse seconds) is a note in the ledger.
- **The frame** is the channel's (9:16, 3:4, 4:5 or 16:9, at 30 fps: `lib/frame.js`). Everything to read sits inside the
  strictest safe zone of the platforms the reel is made for (`lib/platforms.js`), the captions in its foot; the picture
  runs to every edge, its focal part inside the safe area.
- **The hook.** Frame 0 is the subject as the viewer knows it, already moving: no fade from black, no logo, no title card
  (frame 0 with the sound off shows the subject). The hook's clock (`HOOK`, lib/forms.js) holds it: the key word said
  and shown by 2.2 s, every beat within 3 s, the hook's key words built as the voice says them.
- **Key words, not a transcript.** The narration is the burned-in captions' job (`lib/captions.js`); type that repeats a
  spoken sentence word for word is banned, and a word stays up long enough to read (`READ_TIME`, legible.ts; ENGINE.md
  section 8).
- **Legible.** Every word the film sets is measured at 3:1 against the finished pixels behind it by the renderer
  (`legible.ts`).

### Motion, not slides

A build lands while the camera or the element is still travelling, and the next thing arrives as it settles; the camera
keeps travelling or creeping, and a hold is a beat's last settle, never a locked frame for a whole line. Each beat gets
an edit, not only a composition: the move, at which word, and why (a punch-in on the number as it is said, a whip into
the map, a speed ramp into the click, a freeze on the word). The moves are `library/craft/techniques.json`'s entries of
kind `edit`; the loud ones (a crash zoom, a shake, a flash, a glitch) are rationed. A camera that never travels while
its references' do, and one ease on most moves, are measured (`motionNotes`, `easeNotes`, lib/filmMeasure.js) and are
notes for the director's pass.

**3D** is a route a beat takes where its picture is a place, a camera through space, a material or a capture in a lit
room: an engine kit shot, or a world in the beat's own HyperFrames page (`HF.world`), with real materials, one key light
and depth of field (ENGINE.md section 9).

## How the bar is checked

- **Before a frame is built.** Every claim is checked against the story's own text or a page read (`node run.js facts`,
  lib/facts.js); the owner sees the direction and the script at the checkpoints (`ask`).
- **The stills.** The director looks at every beat's stills and contact sheet beside the references; its notes go back
  to the builders.
- **The film.** The factory measures every second of the render (`lib/filmCheck.js`: dead and sparse seconds, blown
  frames, dead air, the hook, the loop, single-frame pops, flashing; `journeyNotes`: the mediums the film showed against
  its plan) and hands the numbers to the judges as evidence. `judge film` sends one optional blind look for the film's
  timestamped defects, and `judge record` keeps its score with the reel, never a round. Every fix follows one rule: it
  never adds a number, a name, a ranking or a cause that the facts do not hold ([PIPELINE.md](PIPELINE.md#the-steps)).
- **What the owner asks after** is theirs: the review zip and the project export are in
  [STUDIO.md](STUDIO.md#review-and-share).

## The film engine

`engine/` is the P(doom) engine (mexicat/pdoom-video, MIT) made reusable for short-form films in any frame: TypeScript,
three.js, GLSL and Canvas 2D, every frame a pure function of film time, rendered offline in headless Chrome.
[`engine/ENGINE.md`](../engine/ENGINE.md) is the builders' manual (section 0 first: what the engine draws, each claim
naming its call), and each kit is learned from its card (`engine/kits/<kit>.md`) with its plate and strip. HyperFrames is
the second engine, for a line HTML, CSS, SVG and GSAP draw better than the kit (ENGINE.md section 13). The builders write
only a reel's palette, scenes, edit and beats; the renderer, its post and its checks are frozen. The README's
[gallery](../README.md#what-it-makes) shows the kits' finish.
