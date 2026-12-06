# The craft cards

The best techniques of every library (the repositories in `library/repos/`, the films in `library/videos/` and the film engine's own kit), written as cards in the film engine's terms. They are knowledge, not a plan: nothing picks them for a reel. A reel's director and its beat builders read the library directly and open a card when a beat needs one: what it makes clear, the kit calls that build it, its timing and its failure, and the sources to open. The story devices are read the same way.

## Files

| File | What it holds |
| --- | --- |
| `menu.json` | The technique cards, grouped by `intent` (what a beat must do). Search it by intent, then read a card's `line` to see what it makes clear. |
| `devices.json` | The story devices that shape a whole reel: hooks, levers, arcs, formats, turns, plays, the payoff and the closes. The director may already use one; its `build` and `timing` say how it lands on screen. |
| `bar.md` | The failure classes the judges read, made from `lib/filmBar.js` (never edited by hand). |
| `cuts.json` | The transition cards, one for each way two pictures are joined (hard cut that carries, match cut, whip, iris, peel, relook, flash, J-cut...): what it is, what the pair must hold, where the picture swaps, its frames, curve and sound, how it fails, how the engine and HyperFrames draw it and the library films that show it. The ones the engine draws have six frames beside them, `cuts/<card>.jpg` (`cuts/wide/` at 16:9), which `node run.js cuts board` lays out in rows lettered by id and `node run.js cuts card <id>` prints. The director picks each join from both pictures. |
| `techniques.json` | The techniques and transitions the library's 2D films use, as an index the director and the builders pick from: each entry's `kind`, what it is `for`, the `films` that show it (slug, time, engine), how to `build` it on the kit or as a HyperFrames beat, and how it goes wrong (`never`); and the edit moves (below). |
| `research.md` | The rules for the market research stage (Claude in Chrome on the owner's own Chrome, phase P2, not wired yet): the base research at setup (40-100 competitors, outliers at 2x the account's median views, the hooks database, funnel stages) and the research for each reel (demand first, the Story Lens, 7 angles x formats, the contrast, who it applies to, one real artefact per claim, said = shown), with what never happens. |

## The step cards

Six short cards, each read only at the step it governs, its rules ranked by how much they moved rated films and each rule beside the factory tool that does it. Principles and numbers, never a recipe for one film: a device a card names says what it does and when it works.

| File | Read at |
| --- | --- |
| `story-tests.md` | the `story` skill's facts, portrayals, lines and voice steps: the line and structure tests the skill has no room for |
| `type.md` | the look step and any beat setting words: the film's cast, what the fill belongs to, the voice's words once |
| `material.md` | a beat's pictures: the thing itself, the swap test, the picture a place (footage, or a set of real pieces in one light), cut-outs, one grade; a page only as the news |
| `motion.md` | a beat timing its shots, joins, entrances and camera |
| `infographics.md` | a beat showing a number, a share, a span or a cause |
| `sound.md` | writing the bed plan and the cues the `sound` verb reads (`node run.js help sound`) |

## The technique index

`techniques.json` holds the techniques and edit moves, the most useful first, counted from 37 of the library's 2D explainer films and the engine's own kit (the transitions are `cuts.json`'s cards). The hand-made films use about 4 looks and about 10 techniques, a measure and never a quota. Plan a reel by picking a technique per beat, more than one look across the reel, then open each entry's films for timing. An entry whose `build` says "New code" has no kit call yet: build it in the piece's own kit.

## The edit moves

The edit is what the builders add on each beat over its picture: the camera (punch-in, crash zoom, slow push, pull-out, reframe, parallax, rack focus, dolly zoom), the clock (speed ramp, freeze, hold for the read), the cut (jump, smash, J/L, cutaway, flurry, zoom blur, spin, flash, light leak), the layers round the subject (orbit, evidence wall, UI world, frame break, doodle boil, cover story, glass type: on a photo or a frozen frame through the lift gate's cut, as footage has no per-frame matte) and the sound. An edit move is any `techniques.json` entry with `beats`: the 32 of kind `edit` (the director plans them per beat) and the transitions and techniques that are edit moves too (whip-pan, freeze-and-mark, callout-ring...). Each says, beside its `for`, `build` and `never`:

- `beats`: where it goes, of hook, emphasis, reveal, turn, payoff and transition (`EDIT_BEATS` in `lib/library.js`);
- `timing` and `sound` (in the factory's sound kinds: whoosh, swipe, riser, impact, pop, tick...);
- an edit card's `source`: the library pages to open, `path#term` as in a card (the awesome-ai-motion effects first).

`node --test tests/library.test.js` checks every edit move's beats, both engines in its build, an edit card's word limits (for 35, build 60, timing 25, sound 20, never 25) and that its sources exist.

## A card

| Field | What it holds |
| --- | --- |
| `id` | `<library>-<name>`: the prefix names the library (`eng` the engine's kit, `aam` awesome-ai-motion, `cin` cinetic, `pd` pdoom-video, `ana` anatomy, `hf` hyperframes-community-skills, `gal` the films, `mc` motion-canvas, `gs` gsap-skills, `lv` claude-launchvideo, `k3m` KimiK3Manim, `pf` product-film-skill, `bf` buildfast-skills, `mg` motion-graphics, `lo` lemo-opuscar; the devices add `ccs`, claude-content-skills, `ani`, animate, `ig`, short-form hook templates studied from Instagram reels, and `cs`, a creator's cheat sheet of reel formats, verbal hook types and attention triggers, with no library source). Ids are never renamed: the devices' `pairs`, the cards' `fallback` and the kit's list of gaps name them. |
| `intent` | What a beat must do: hook, number, compare, evidence, quote, people-place, mechanism, process, code, reveal, play, type, emphasis, camera, ground, transition or loop. Emphasis, camera, ground, transition and loop cards are layers on any scene; a transition card is the cut out of its scene. |
| `name`, `line` | The card's name, and what it makes clear (24 words at most). |
| `idioms` | The kind of picture it builds: footage, statement, figure, document, chart, units, source, mechanism, code, schematic or 3d. |
| `roles` | `hook`, `turn`, `payoff`: the places in a reel it can hold. A hook card is real footage built with the kit, or, for a reel with no footage, the subject itself drawn full frame and already working (`gal-hm-drawn-hook`). |
| `source` | Where the technique comes from, in the order to open them (the first is the one to build from). Paths are from the factory's root: `engine/...` is the film engine, which a reel's workspace copies (`engine/src/scenes/example-charts.ts` is `src/scenes/example-charts.ts` there); `library/...` is this library; a film (`library/videos/<slug>/`) is its prompt, frames, video and code. `path#term` means: open the path and search for the term. |
| `inEngine` | The kit calls that build it, as `engine/src/engine/` exports them; `""` means new scene code (a helper in the piece's own `src/scenes/<piece>-kit.ts`). Pieces joined by `+`, `;`, `then` or `over` are each needed. A bracketed aside after a space is an option (`drawFigure (+ drawUnits)`); `A/B` or `or` is an alternative, and `...; or C` offers C for the whole chain. In `inEngine`, `said(w)` is the word's time from `this.ctx.lyrics.findWords`. |
| `fallback` | On a card that needs new code (and kept on one a filled gap turned into kit): the kit card to build when the new code does not land. |
| `build`, `timing`, `avoid` | How (40 words at most), its numbers (20) and its failure (15). The figures, names and claims a card puts on screen (in a chip, readout, date, label or stamp) are the treatment's: a card never quotes a figure of its own ('XR 042%') or asks for one the film would work out (a delta, a count, coordinates). A fixed tag the card names in capitals or quotes ('WITHHELD', 'CONFLICT', 'FIG. A') is no claim. A `build` says what the kit does now. |

## A story device

The card's `id`, `intent`, `name`, `line`, `idioms`, `source`, `inEngine`, `build`, `timing` and `avoid` (a device has no `roles` or `fallback`), plus:

- `kind`: `hook` (how the hook stops the scroll), `lever` (what a direction pulls on: emotion, curiosity, relevance, novelty, value or social), `arc` (the reel's shape), `turn`, `payoff`, `play` or `close`;
- `pairs`: the cards that do its job on screen.
- `fits` and `forms` (every hook, and any other device that suits only some reels): `forms` lists the reel forms it is printed to (`lib/forms.js`: explainer, product, showreel, launch-story, story, launch, brandfilm, testimonial, teaser; none means every form), `fits` says when, one line the director reads beside the device, so it picks the best hook for the reel's form. A hook that leans on a presenter, a list or a skit is a device like any other: its `fits` says where it serves.

A device's `source` may be empty: then its line, build and timing are the knowledge.

## Adding a card

1. Write every field above from a source you have read: `source` paths that exist, each `#term` found in its file, and the line, build, timing and avoid within their word limits.
2. Put it among its intent's cards in `menu.json`, under a new id.
3. Kit code: `inEngine` names only calls that `engine/src/engine/` exports. New code: `inEngine` is `""`, and `fallback` names the kit card to build instead.
4. Run `node --test tests/library.test.js`: it checks that every card's and device's sources exist and that every call in `inEngine` is an engine export.

A device goes into `devices.json` the same way, with its `kind` and its `pairs` (ids from `menu.json`).
