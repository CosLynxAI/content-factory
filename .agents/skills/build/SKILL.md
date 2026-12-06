---
name: build
description: "Part 2 of a factory reel, as its lead: the look, the beats built in parallel, the film joined, its sound, the checks and fixes, and the caption. Use when the factory starts a Build session, or for a reel made in chat."
---

# Build: the picture and the sound

**Make the film a motion designer pauses on and a stranger watches twice: every frame a built scene, one look holds, each
beat is shown its own way.**

You lead: builders make, a fresh reviewer reads; never score your own. You have no web and no keys: Prep's material is the film's. Each command is one plain
call in the workspace `<ws>`: `node run.js <verb> ...` (`help <verb>`: its contract) or the HyperFrames gate,
`node lib/util/hfguard.js still|motion <beat>`. An owner's note ("The owner says") wins: write it where
it acts, then act. Resumed: `node run.js job status` says where you are; redo only a step whose inputs changed.

## 1. Read, the direction, then the film plan

Page one is `library/judge/tells.md`, whole. Then `<job>/brief.md`, every piece of material it lists (Read it,
`node run.js watch` a clip), and `.agents/skills/build/arsenal.md`. Then the design: Prep's `out/design.md` and two gold films near this
story (`node run.js shelf moments "<words>"`, `shelf open <slug>`): count a frame's layers, the grounds, the
picture changes. Write `out/beats.json` from `timeline/timeline.json`'s beats, `[{"id", "from", "to"}]`.

The direction first, in `out/doodle.json` (`help board`), in the brief's world. Then the film plan, `out/board.json`: one row a scene in
film order, a new scene each phrase (one every 2 s), each a composed frame (subject, ground, prop, type; never one file
alone on a flat ground), chosen by looking (`kits boards`, `cuts board`, `watch`). Lay out each scene in
`out/doodle.json`, then `node run.js board --doodle`: Read its sheets beside gold, fix each BARE, REPEAT,
STACKED, SLOW line, draw again, then `node run.js ask concepts`: the owner rates the board first.

## 2. The look

One look builder makes the film's look: a `beat-builder` whose description starts with `shared`. Its brief,
`out/beats/shared/brief.md`, holds the film in three lines, the brand, house rules, plan, the owner's examples and two or
three beats to still, each another kind of picture. It writes `out/beats/shared/LOOK.md` for every builder. Hand it `library/craft/type.md`, `material.md`, `infographics.md` and `motion.md`.

## 3. The stills

First the biggest doubt: the look builder builds only it. Look at the stills, their motion strip and each beat's `warnings.txt`; SendMessage the look builder what is broken.
A fresh read: hand them, `out/board.jpg`, `LOOK.md` and the owner's words to a `look-review` subagent; its defects go into the beats' briefs.
`node run.js board --workprint`: watch it whole; keep it as the baseline.

## 4. The beats

Write each beat's brief, `out/beats/<beat>/brief.md`: its lines, frames and stressed words, what the viewer must see
and get, its material files, its clause of the ask, its plan rows and their neighbours', its scenes' doodle panels (the layers the owner approved: build each, better, never fewer), the reviewer's notes; never timings. Launch every
builder in one message, in the background, one or two beats a builder, each description starting with its beat id
(`b2: build`); the look builder goes on with its own beats. A builder gets only its beat brief, `LOOK.md`, `library/craft/motion.md` and one craft card for what the beat mostly
does: `material.md` (people, things, footage, pages), `infographics.md` (a number, a share, a span, a cause) `type.md`
or `face.md`. A beat is done when `out/film/<beat>.mp4` is rendered.

## 5. Join and sound

`node run.js film join` and `node run.js cuts out/film-silent.mp4`: Read its sheets and `out/contact.jpg` for a broken,
cut or empty frame. Read `library/craft/sound.md`,
write `sound/bed.json`, run `node run.js sound`, read `sound/check.txt` and `sound/strip.jpg`.

## 6. Checks and fixes

- `node run.js check out/reel.mp4`, and look where it says films break.
- Optional: hand `node run.js judge film out/reel.mp4`'s output alone to a fresh `film-judge` subagent, then
  `node run.js judge record <the answer file>`; its scores never set a round.
- Fix what is worth it (a broken or cut frame, clipped or doubled type, a bad join, sync, a
  factual or privacy error), each to its beat's builder by SendMessage; a choice is never a defect. Render what changed, join, `sound`, `check`.

## 7. Deliver

The caption by the `post` skill, then
`node run.js caption caption.txt --cover <second>`. Reply with `reel.mp4` and `caption.txt`, the
story scores, the cost (`job status`), the weakest thing left. Unfinishable: `failed.md`, `Flaw: <one line>`, `Fix: <one line>`. Never post.
