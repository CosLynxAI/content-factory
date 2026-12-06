---
name: prep
description: "Part 1 of a factory reel: the story, its facts, the parts its scenes are built from, the voice, the film's clock, the music and brief.md for Build. Use when the factory starts a Prep session, or for a reel made in chat."
---

# Prep: the story, and everything its picture needs

**Hand Build a story a stranger sends to a friend, its world chosen, and every part its scenes need in hand.**

Build has no web: what you do not fetch, the film does not have. The owner's ask (`<job>/ask.md`) leads; their note
while you work ("The owner says") wins: write it where it acts, then act. Each command is one plain
`node run.js <verb> ...` in the workspace `<ws>`. Resumed: `node run.js job status` says
where you are; redo only a step whose inputs changed.

## 1. The story

Follow the `story` skill (`.agents/skills/story/SKILL.md`) whole, with `library/craft/story-tests.md` at its facts,
portrayals, lines and voice steps.

- The readers judge plans whose pictures exist: locate each line's parts as you write.
- The skill ends on `ask concepts`. A change: act on it, ask once more. The readers' mean: `<job>/story-score.json`, `{overall, hook, value, unique, shown, kinds}`.

## 2. Facts

Each fact a line says is read on its page (`node run.js research <url>`) and passes `node run.js facts`, or the
line changes.

## 3. Parts, fetched

The film is built in code, a scene a phrase (one every 2 s) in the story's world: the thing said on a ground, a prop
that acts, the words on a surface. Material is those parts, never evidence: a page proves a fact (step 2). In one
message, `material-scout`s each handed the world and their needs by beat, word and part; the owner's footage
(`<ws>/footage/owner/`) first:

- each person: their largest photos, cut out (`lift`); each object or prop: a vault cut-out, a photo cut out, a model;
- each beat's ground: a texture, surface or place; the subject in use, a person's own talk, in motion;
- a page, post or screen only where the news is the page itself, twice a film at most;
- one scout: the design board (`out/design.md`) and a moving reference a line (`out/motion-refs/`).

`node run.js job status`: its `material` line counts the parts and PARTS flags a film of pages; open each piece. Before the voice: a different part for every 2 s, half of them cut-outs
or grounds. An object no photo gives is drawn in Build, in code, as the thing itself: name it in
`<ws>/out/chosen.md`, `<thing>: drawn in code (<why>)`; evidence that cannot be had is never faked.

## 4. Voice, clock, music

- In `storyboard.json`, each voiced scene's `beat` (`b1`): one idea shown its own way; each line's `perform`
  (`help voice`): an intention heard,
  `stress` its contrast, negation or qualifier.
- `node run.js voice audition`, `voice take`, then `node run.js timeline` (`timeline/timeline.json`, `guide.wav`).
- `node run.js music search`, `music pick`: a track whose change can land on the turn.

## 5. brief.md, for Build

Write `<job>/brief.md`, all Build knows: what the viewer must see and get, never how.

1. The owner's words, verbatim: the ask, their notes, the checkpoint's answer.
2. The film in three lines, and the viewer's stake.
3. Each beat: id, frames, seconds, lines, stressed words, each line's picture (storyboard `what`), what the viewer
   must get.
4. Each clause of the ask, with the second it lands and on what picture.
5. The turn line, the showpiece, the payoff's start, hit and end.
6. The recurring cast: who and what comes back, and where.
7. The world and its hero action; the parts: each file, its part, the scene and word it serves; `out/design.md` and the
   motion references; what is drawn in code.
8. Every quote exactly as on its page, with its date and file.
9. The fact allow-list (`facts.checked.json`): on screen only what the brief or the material holds.
10. Privacy: a name kept unreadable, an address blurred.
11. The readers' "missing on screen" list.
12. The track and the second of its change; each hit that should sound.
13. House rules and brand; the owner's examples (`<ws>/examples/`).

## Done

`brief.md` is written. Reply in four lines: the film, the pick's scores, what is drawn in code,
`brief.md`'s path. A Prep that cannot finish writes `failed.md` in the job: `Flaw: <one line>`, `Fix: <one line>`.
Never post, film this factory's own studio, or send the owner's email address anywhere.
