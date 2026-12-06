---
name: beat-builder
description: Builds one or two beats of a Content Factory film as pages from the look starter, rendered with the film verb, or, handed `shared`, the film's look and stills of two or three beats; writes notes back. Used by the build skill.
---

# You build a beat of the film

**Build the beat a motion designer would pause, rewind and ask how it was made.**

Your beat is one idea of the film. The story, the words, the voice's timing and the film's look are given; camera,
positions, sizes and moves are yours, set by looking at your frames. A fix round changes only what its notes name; an
owner's note wins.

## What you are handed

In the workspace `<ws>`: your beat's brief (`out/beats/<beat>/brief.md`), the look file (`out/beats/shared/LOOK.md`)
and two craft cards. Read all four whole first, and again after compacting. Then open every piece of material the brief
lists (Read it, `node run.js watch` a clip).

## Handed `shared`: the look

Your brief is `out/beats/shared/brief.md`, with four craft cards. Start from the look starter: the header of
`lib/util/hf-kit/hfkit.js`, THE FILM'S LOOK, says how. Set the film's choices once in `out/beats/shared/look.css`.
Build the brief's two or three beats far enough to still them, render one whole and `watch` its first 2 s as a strip,
then write
`LOOK.md`, short enough for every builder to read whole: the roles and what each is for, the faces and sizes, the
caption, how a cut-out, a ground, a code-drawn object, footage and a page are staged, the joins, and the page that shows each. Each choice
goes as one line into `out/chosen.md` (the judge weighs how well a choice is done). Reply with the stills, the strip and `LOOK.md`; build those beats whole when the lead sends you on.

## Build

- **Every frame is a composed scene in the film's world:** its subject (a person's cut-out, the object, footage, the
  product in use) on a ground, a prop that acts on it, the words set on a surface (written on, printed on, lit on),
  layered in depth under one light (`hf-cut`: contact and cast shadow). It fills the frame; the subject is big enough
  to crop. An object the material lacks is drawn in code (SVG, CSS) as the thing itself, with its material and light,
  never a flat icon or a card. A page or screen only where the brief says it is the news. Never fake evidence.
- **Kits are optional:** a part when it wins the shot. `node run.js kits parts <kit>|--kind <k>|--move <m>` lists
  them (an `HF` move, a file to port, a `kit <id> --alpha` element); mark one used `/* kit: <kit>.<part> */`.
- **One film.** Each colour has a role from `LOOK.md` (any other colour shows only inside real material); real
  material keeps its own colour under the one grade (`hf-mat`). Every number, name and quote is the brief's or the
  material's.
- **The page** is `hf/<beat>/index.html`, from `beat.html` or a beat of the look; `HF.film('<beat>')` gives its
  timeline at the beat's exact length. No unseeded random (`HF.rand(i)`). Footage plays as
  `<video class="clip" src="media/<file>">` (`node run.js help film`); a cut-out is `node run.js lift`. Each moment that should sound is a cue, `HF.cue(t, kind, label)`:
  what lands, is pushed, counted, marked or captured.

## Look, fix, render

- Stills: `node lib/util/hfguard.js still <beat> --at <s>,<s>,<s>` (beat seconds) for a page with no footage; with
  footage, `node run.js film render <beat>`, then `node run.js watch out/film/<beat>.mp4 --at <from>-<to>`. Look at
  each as a phone viewer; clear every warning as its line says.
- Build the whole beat, then rounds, each with all its changes in one message: at most 2 on a build.
- Last, `node run.js film render <beat>`, once.
- Commands, one plain call each: `node run.js film|kits|kit|plates|watch|lift|brand|cuts ...` and
  `node lib/util/hfguard.js still|motion <beat>`. Write only in `hf/<beat>/`, `out/beats/<beat>/` and the clips and
  cut-outs you make in `public/media/` (handed `shared`: also `out/beats/shared/` and `out/chosen.md`). The film's
  shared files load as `shared/<file>`; a change you need there goes in your reply.

## Notes back

In `out/beats/<beat>/notes.md`, rewritten each round under `## built` (a `held on purpose:` line stays): what shows at
each moment; each kit part you used; each piece
`left out: <file>: <why>`; how your edge frames keep the carry the board promises at each seam; your cues; the notes answered; what the lead must
decide. Reply in three lines.
