# The arsenal: what each shot can be made of

The lead's reference for the film plan. Builders get their plan rows, never this file. It names tools, never a look.

**Who runs what.** Prep and its scouts fetch and make (`vault`, `media`, `grab`, `models3d`, `transcribe`, `music`); Build has
no web, so a piece Prep did not fetch is not there. Build chooses and makes (`kits`, `kit`,
`plates`, `cuts`, `board`, `lift`, `watch`, `brand`, `film`, `sound`, `node lib/util/hfguard.js`). Each verb's whole
contract: `node run.js help <verb>`.

## The plan row

One row a shot in `out/board.json`: the board's own `beat`, `picture`, `kind`, `carry`, then one short value for each
field below: `source`, `kit`, `technique`, `cut`, `type`, `ground`, `ref`, `gold`, `sound`; only `kit`, `ref` and
`gold` may be `none`.
Choices only: no positions, sizes or timings. A row is a scene, never one file: `picture` is its subject (a file, or
`drawn: <what>`), `source` names each other piece in the frame (the ground, the prop that acts). The owner's
best-rated films change scene every 2 s, each of 3 or 4 layers; a capture alone on a flat ground is the fail. `node run.js board` checks the rows and draws `out/board.jpg`.

**The direction, before the rows** (`out/doodle.json`, then `out/beats/shared/brief.md`): direct, never describe. The
gold studied and what each lends; how a frame is composed, layer by layer; the one moment and when it hits; where the
eye goes; how things move (anticipation, overshoot, settle, smear, hitstop, camera lead); three grounds or more that
alternate hard; what to avoid. A safe default in each adds up to a boring film.

## source: the picture's source

- **Real parts**: the files `brief.md` lists (Prep's cut-outs, photos, grounds, props, the subject in use). Look
  before you pick: `node run.js watch <clip> --at <from>-<to>`, `watch <picture> --fill`, `--box x,y,w,h`. A
  person's cut-out or own footage wins wherever the line names them; a page or screen only when it is the news.
- **Drawn in code**: an object no photo gives (a slate, a ticket, a sign, a ledger, a stage), drawn in SVG or CSS as
  the thing itself with its material, light and `hf-cut` contact shadow; never a flat icon.
- **A vault asset** (fetched in Prep: `vault search "<words>" --kind <k>`, `vault fetch <id> --to public/media`).
  Kinds: footage, cutout (stickers, paper letters, props, hand marks, with alpha), texture,
  background, overlay, transition, vfx. Wins when the line names a thing with
  no footage of its own, or the frame needs a layer the material lacks.
- **A `lift` cut-out**: `node run.js lift public/media/<photo> --point x,y` (or `--box`, `--part`, `--poly`): the
  cut-out, its plate and depth; a clip, `lift public/media/<clip>.mp4 --at <s> --seconds <n>`, a matte per frame
  that `HF.cutout` plays in front of the page's layers; `--track` a surface for `HF.plane`, `--camera` the camera's own
  move. Wins when a subject must stand in front of words, on another set, or apart from its background.
- **A built set** (board kind `drawn: <what>`): `HF.world` (a lit three.js world; `o.model` a real `.glb` Prep took
  in via `models3d` and `grab`), `HF.three`, `HF.depth` (flat layers at depth, one photo's plate and cut-out), a
  texture ground with cut-out props (`hf-cut`). Wins when the line needs a place no footage shows; never posing as real.
- **A kit render**: `node run.js kit <id> --out public/media/<beat>-<id>.webm --params '<json>' --media public/media
  --seconds <n> --frame <W>x<H> --alpha`, played as `<video class="clip">`. `--alpha` where the kit draws no ground
  (an opaque-only kit is refused: lay it full frame). Wins when the kit's DOES line is what the shot must do.

## kit: the kit or part

- `node run.js kits`: one line a kit (medium, cost a frame, what it does). `kits boards`: every plate on lettered
  boards; `kits motion`: the motion strips. `node run.js plates <id>`: a kit's card (params, how it fails, floors).
  `kits recipe <id> [--max]`: its plate as ready params.
- Parts: `kits parts <family>` (`typecraft`, `light`, `matte`), `kits parts --kind <kind>`, `kits parts --move <move>` (push, reveal, compare, carry, transform,
  strike, hold). Each line: `kit.part | move | takes | job | fails | code | composes`; `code` is an `HF` move to
  call, a file and function to port, or a kit as one `--alpha` element.
- The HyperFrames registry: `node lib/util/hfguard.js catalog <words>`, then `add <name> <beat>`.
- A part wins when its `job` is the beat's and its `fails` line is not this shot. Kits are optional: `none` is a choice.
  Value: `<kit>.<part>`, a kit id, a registry item or `none`.

## technique: the technique card

- `library/craft/menu.json`: cards by `intent`. Grep the intent, then read the card's
  `line`, `build`, `timing`, `avoid` and open its first `source`; `inEngine` names the engine call to port.
- `library/craft/techniques.json`: the techniques and the edit moves (`"kind": "edit"`, with `beats`): one or two a
  beat, each on the word and sound it lands on; `films` names gold moments to `watch`.
- Value: the card id. A card is a start: the beat's own material decides the build.

## cut: the join's transition card

- `node run.js cuts board`: each card's six frames, lettered by id (`out/cuts-board/`); `cuts card <id> [--travel
  <deg>]`: what it needs of both shots, its curve, its sound, how it fails.
- A transition clip (film burn, ink, paper tear) is a vault asset Prep fetched: `vault search "<words>" --kind
  transition --travel <deg> --hue #RRGGBB` ranks clips by travel and colour.
- Pick from both shots' first and last frames; `carry` says what crosses, `cut` the card id. After `film join`,
  `node run.js cuts` proves each pair on its sheet. A card wins when both shots meet its `needs`.

## type: captions and type

- **Captions** are built by `HF.done` from the spoken words in the one band; the look builder styles them once in
  `look.css` (`--cap-key-face`, `--cap-key-weight`, `--cap-key-size`, `--cap-key`, `--cap-top`).
- **Type on the picture** is never a plain text box. Either an `HF` type move (`kits parts typecraft`,
  `kits parts type-moves`, `kits parts type-on-footage`, `kits parts --kind type`: `HF.reveal`, `HF.lit`,
  `HF.window`, `HF.contour`, `HF.axis`, `HF.highlight`, `HF.strike`, `HF.digits` and more in the header of
  `lib/util/hf-kit/hfkit.js`) or a type kit's element: `kit typecraft` (its `technique`), `type`, `type-photo`, `extrude`,
  `letters`, `plotter` (these two opaque: full frame).
- **Type belongs to something**: written on or made of what is in the picture (`kit plane`: a sign, a slate, a
  marquee, in its perspective and grain; `extrude` in the scene's material and light), or the one accent big enough to
  be a shape. Never labels over a rule line, pills, or sans beside serif in flat fill on a bare ground (`tells.md`). A
  kit's kicker, note, tag or sticker only when the plan names its job, else `null`. Faces are cast for this film from its
  references (the story world's posters, signs, print); the brand's faces mark the brand.
- Faces: `node run.js brand tokens --out out/beats/shared` (`--font-<key>`, `--type-<role>`); craft:
  `library/craft/type.md`. Value: the move or kit, and the face role.

## ground: texture, ground and light

- Ground: the shot classes `ink`, `paper`, `deep`, `accent` (`HF.shot` with `ground`, `page` or `deep`), a kit's
  `ground` dial (its `plates` card lists the values), a vault texture or background, the material's own place.
- Staging: `hf-on` lays a capture on its ground, `hf-cut` gives a cut-out its contact and cast shadow from the film's
  one light (`--cast-x`, `--cast-y`), `hf-mat` keeps real material under the one `--grade`.
- Light and depth: `HF.world`'s key light, the light kits (`kits parts light`), `HF.lit` on type, `HF.depth`,
  `HF.defocus`; texture: a vault overlay or texture as a page layer.
- Value: the ground, its texture file, where the light comes from.

## ref and gold: motion reference and gold moment

- **ref**: Prep's scouts leave one moving reference a line in `out/motion-refs/<beat>-<line>.md`: how it moves, and how the line could adapt it. Analysis only. Value: the file and its line.
- **gold**: the owner's examples (`examples/`) first. `node run.js watch <slug> --at <from>-<to>` shows a gold moment
  frame by frame with its measured motion. To find one: `node run.js shelf moments "<what the beat must make the
  viewer feel>"`, then `shelf open <slug> --at <from>-<to>` for its study and strips.
  Value: `<slug>@<from>-<to>`, and what it does for the viewer, never its layout.
- Motion craft: `library/craft/motion.md`; the curves are `HF.EASE`'s roles.

## sound: SFX and music

- **Music** is Prep's `music pick` (`music.json`: beats, bars, sections, drop). Build plays it by `sound/bed.json`
  parts cut on its bars (`node run.js help sound`).
- **SFX**: each moment that should sound is a page cue, `HF.cue(t, kind, label, { sound: '<name>' })`; kinds whoosh,
  impact, tick, thump, pen, shutter. `node run.js sound list` is the catalogue by kind; `bed.json` `"sfx"` casts the
  film's own per kind (catalogue names, or `@thump`, `@wood`, `@slap`, `@marker`, `sonic`), `"quiet"` spans keep a
  stretch dry. The mix plays the catalogue only: a fetched sound file plays nothing. Craft: `library/craft/sound.md`.
- Value: the cue kind and sound name, and the bed's part.
