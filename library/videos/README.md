# The film library

Every film the film agent learns from, one folder each: the owner's gold reels (`gold-*`, the bar), eleven hand-made shorts (`hm-*`: flat-vector science films, hardware and mechanical cutaways and a systems diagram film from motion studios, and a flat 2D code reel), mexicat's `pdoom-music-video` (the engine's origin and the owner's craft standard, directed by hand: `"tier": "hand-directed"` in its meta.json), and the films models generated: the motionpromptgallery.com (`mpg-*`) and prompt-motion.com (`pm-*`) galleries and Leonxlnx's `tessel-launch` (code for P(doom) and Tessel is in `library/repos/`). A generated film is the floor, never the look: wherever a prompt names one beside a technique or in LIBRARY.md it says so (`library.filmTier`), and a technique's films are always shown gold first. A film is here for something to learn from on screen or in code: never generated footage (the factory makes none), never a second copy of another entry. The one exception is `vox-paper-collage-study`, a generated Vox-style cut-paper collage kept as a study of a look the engine rebuilds from real material: it is never on the shelf, and its frames show the look. The videos and frames are made on each machine from their recipes (`library/recipes.json`, `lib/store.js`), the first time a run needs them; the notes beside them (`meta.json`, `motion.json`, a gold reel's `study.md`) are in git.

The `gold-*` entries are the owner's benchmark and the whole shelf: 50 Instagram reels the owner picked as the level to reach, each kept with a beat-by-beat study of its picture and audio in its `study.md`, our own words with the narration reduced to each beat's gist, the one study every copy reads and the one that ships (`model` `"hand-made"` where the reel or its post shows a person made it, else `"unknown"` with any claim it makes, `source` `instagram`). The owner's raw notes on each, which quote the creator, are in `owner/videos/<slug>/prompt.md`: never in the library, never read by a run and never shipped. They are measured against, never copied: their lessons are written into the skills, the gates and the judge. A reel led by a face or a camera serves concepts only (`serves` `["concept"]` on the shelf): it teaches the story and the edit, and no faceless reel takes its pictures as a reference. Reels the owner sent only to teach a strategy are never here; their rules went into the prompts.

## An entry

```
videos/<slug>/
  meta.json      # required
  prompt.md      # an open film's only (tessel-launch, pm-tsukikage-html-anime, pdoom-music-video): how it was made
  study.md       # a gold reel's study, in place of prompt.md: the same sections, in our own words (each beat's
                 #   gist in 12 words or fewer, one hook line of 15 words or fewer quoted at most, no captions, no third-party quotes)
  contact.jpg    # 3x3 frames from the film's opening
  video.mp4      # our own films from the library store; another creator's film downloaded by its recipe (library/recipes.json) while the downloadFilms switch is on, else none: its frames are then viewed from its public page
  sheet16.jpg    # a shelf film's 16 frames across the whole film, 4x4 (node run.js --shelf-sheets)
  hook.jpg       # a shelf film's first 3 s at 8 fps, 24 frames (node run.js --shelf-sheets, or its recipe)
  motion.json    # a shelf film's motion print: its cuts, camera, landings and holds (node run.js --shelf-sheets)
  src/           # optional: the film's code
```

Every entry has a recipe for its frames, a `video.mp4` of our own, or code: its own `src/`, or the vendored repository its `repo` names (`tests/library.test.js` checks both).

The library holds only what every copy has: the owner's factory and a buyer's run the same system. Any other film's prompt or study notes are third-party text or quote it, so they are the owner's alone, in `owner/videos/<slug>/prompt.md`, which no run reads and no release carries; `node scripts/release-check.js` (gaps) fails a note a buyer cannot have that is left in `library/videos/`, and any card, need line, shelf entry or catalog entry that names one.

`meta.json`:

```json
{
  "title": "Tessel launch film (Leonxlnx/claude-launchvideo)",
  "model": "claude",
  "score": 5,
  "why": "One relay object (a red 'now' dot) is handed from shot to shot and never leaves the screen; every act is cut on a bar at 120 bpm. Its score and effects are synthesized in code (FM bells on every toast): take its relay object and its cuts, never its sound.",
  "repo": "https://github.com/Leonxlnx/claude-launchvideo"
}
```

`why` is the film's reusable idea, one line. `repo` is set when the film's code is a repository in `library/repos/` (`https://github.com/<owner>/<repo>`, with `/tree/<branch>/<path>` for a folder inside it). `score` (1-5) orders the catalog, best first. `model` is the tool that made the film; `"hand-made"` marks a film made by hand at a motion studio, which the code reads to put it first among the concept sheets, the references and LIBRARY.md (never the slug). The other fields (`source`, `url`, `engine`, `formats`, `tags`) record where the film came from.

## How a reel uses it

| Where | How |
| --- | --- |
| **The shelf** (`library/shelf.json`, `lib/shelf.js`) | The gold reels alone, the only films a reel studies, each named by the one move it teaches and grouped by what it teaches (awe, how it works, numbers, character, form, type, material), and a negative shelf: films that show what an article or a typed plan turned into a video gives. The concept writer reads the shelf's lines and may name a film; each reel gets a few shelf films as references (`config.js` `film.references`: the treatment's own first, the rest one per group, a film given to a recent reel resting for `film.referenceCooldown` reels), each with its `sheet16.jpg` and its motion strip (drawn from `motion.json`) copied into the workspace's `refs/`. The workspace's `SHELF.md` lists the references and the whole shelf, and the send judge sets the finished reel beside the references' sheets. Every copy has a gold reel's `meta.json`, `study.md` and `motion.json`; its video and frames are the creator's, made on each machine from its recipe, and a call reads the study where a film has no sheet yet. |
| **The films worth opening** (`LIBRARY.md`, `lib/library.js`) | The shelf's films first, each with its study, and its sheet and video where this copy has them; then one line for every film on the shelf or under Not this and every film a craft card or a need line cites: its slug, title and model, what it has (frames, video, code), its `why`, and "(on the shelf)" for a shelf film. The rest are counted, their folders still there. The agent opens a film's folder when a beat needs its technique. |

A shelf entry in `shelf.json` carries its `slug`, `group`, `device` (the move), `serves` (`concept`: the writer can imagine from it; `film`: a reel can take it as a reference) and `vertical` (a 9:16 film: every reel's references hold at least one).

## The sheets and motion prints

`node run.js --shelf-sheets` makes each shelf film's `sheet16.jpg` beside its video (16 frames spread over the whole film, 320 px wide, 4x4), its hook strip, `hook.jpg` (the first 3 seconds at 8 frames a second, 24 tiles: how the film opens, cut by cut), and its motion print, `motion.json` (how it moves, measured from its pixels: `lib/motionPrint.js`), and checks its `vertical` flag against the video; commit all three with the library. `node run.js --sync-library` makes any that are missing, and `npm run doctor` warns while one is. A shelf film without a committed sheet, hook strip or print gets one in `state/shelf-sheets/` or `state/shelf-motion/` when a reel first needs it. `pdoom-music-video` has no video: it is read through its code, its plates and `docs/TREATMENT.md` in `library/repos/pdoom-video/`.

## The moment breakdown and the watch tool

A gold reel's `breakdown.json` (`lib/breakdown.js`; its header has the exact format) is every notable moment of the reel (each transition, each entrance, exit or move of a main element, each camera move, each type reveal, each sound hit or music edit), measured from its own frames at its own frame rate and its sound to the millisecond, then named on the owner's copy from what is heard and seen of it there:

- **measured (free, Node, any copy):** per moment, each move's per-frame values (px a frame at the source's size, deg a frame, zoom % a frame), its ease (the named curve that fits best: `EASES`), how fast it speeds up and slows (`factor`, `decel`: 1.45 is a steep ease-in), its overshoot, settle and blur, a spin or a travel carried across a cut, the stagger between its elements, its traits (frames a drawing, `cadence`: 2 is on twos; smear; flash; strobe; parallax; spring; boil), and the sounds on it with their offset to its cut, peak, start or end;
- **named (free, the owner's copy: `scripts/gold-naming.js` name):** its sound heard on the machine (`lib/hearing.js`: Demucs splits it into drums, bass, other and vocals, every stem's onsets are timed to the ms, each hit off the voice is named by CLAP and given the pure-tone test (the bed's own notes are heard as music, and a hit under -40 dB or a guess under CLAP's 0.3 is left unnamed); an effect the mix hid joins its moment), then Claude reads each moment's frames at the film's own rate and its sound strip (the same seconds as a row of frames over the spectrogram and the waveform, every onset a line in its stem's colour) beside its measured line, and names the technique family and the ids of `library/craft/techniques.json` it performs (or `new: <name>`), how it is built (layers, masks, drawn or captured, how the transition is made), its styles (kinetic type, mask reveal, morph, collage, liquid, glitch, chromatic, secondary motion, texture), and what each sound is. A name is pinned to a measured moment by its id; a sound named where nothing was measured is dropped; a filmed subject's own motion is named as what it does, never as an animation style. `heard` says who named it (`claude+clap`); one named by the retired hearing model is measured and named again. A name belongs to its moment's time: when a measure fix re-measures a film, each name moves to the fresh moment covering most of its [t0, t1] (above 50%), and only the moments left without one are named again. Without Python, torch or Demucs the onsets are the whole mix's, and without the CLAP model the hits go unlabelled: each says so in one line and the naming goes on.

It ships like `motion.json` (our own measurement and words): the craft pack carries it, never a frame. `motion.json` stays the reel's rhythm print.

`node <factory>/lib/watch.js <slug | video> --at <from>-<to>` shows any window of any film, a gold reel or a reel's own render: it writes `out/watch/<name>-<from>-<to>.jpg` (every frame of the window, 6 a row) and prints the window measured, with a gold reel's moments there. A library film with no video on this machine is downloaded by its recipe first; the strips are made on each machine and never committed. The film agent runs it through its gates; code calls `watch(slugOrFile, from, to, dest)` and `breakdown.measure(file, {from, to})`, whose `events` and `landings` list every measured move with its ease, for a reel's own checks.

**Made and tested:** `node run.js --shelf-sheets` makes the breakdown of every gold film that has none (measured; on the owner's copy, named) into its folder, for the owner to commit. The films are named in the order the next jobs need them: an app's UI, a SaaS demo, a cursor or a screen first, then products and launches, then type in motion, then the rest (`NAME_FIRST` in `scripts/gold-naming.js`, the owner's alone like the daily round: `scripts/` never ships, matched in each film's tags and title). A studied film measured again whose moments moved is marked for `node run.js --gold-restudy <slug>` (its meta.json `study.heard` false; the doctor's `gold sound` line names it). The rebuild test (a fresh agent rendering one moment from its breakdown alone) was dropped by the owner on 2026-11-01. Nobody runs it by hand: on the owner's copy the studio starts `node run.js --shelf-naming` once a day while no reel or bench runs; it takes the factory lock and costs nothing beyond the Claude plan (`dailyNaming` in `scripts/gold-naming.js`). A buyer's copy gets every named breakdown through the craft pack.

**Our own film's cue sheet:** the send and final judges read `breakdown.cueSheet(film)`: every move the render's code logged (`<film>.json`'s motion log: kit entrances, camera keys with their ease, seams) beside the move measured on screen there, the measured moves no code logged, every sound the mix plays (`cues.json` as the mix plans it, agentFinish.soundPlan: put on the motion, thinned, given its file) with its distance to the nearest landing, headed by the measured ease mix.

## Adding a film

A gold reel on the owner's copy: `node run.js --gold <url> [--note "<why it's gold>"]` (`scripts/gold-intake.js`, never in a buyer's copy) downloads it to a temporary folder (yt-dlp, logged out), measures and hears it here, reads its sound (`sound.json`, from the same Demucs stems as its hits), has Claude name its moments and write its study (every moment row and sound row pinned to the measure), and writes everything below in one pass (meta.json records `study: { by: "cli", heard }` and the video's sha256; `--again` studies a gold reel again under its slug, keeping the measure of the same video file); the video is deleted. `--kind info` (or `both`) puts what the reel teaches into the craft cards and rules, and writes any change elsewhere as a proposal in `state/gold/<slug>/proposals.md`, applied with `--gold-apply <slug> <n>` once approved. By hand:

1. Make `videos/<slug>/` (lowercase letters, digits and dashes) with `meta.json` (a gold reel: and `study.md`, in our own words) and its recipe in `library/recipes.json` (its frames, viewed from its public page: `node scripts/make-recipes.js` writes it from your own copy in `owner/media/videos/<slug>/video.mp4`), or its code. Your own notes on it go in `owner/videos/<slug>/`.
2. To put it on the shelf, add its entry to `library/shelf.json`, run `node run.js --shelf-sheets` and commit the sheet, the hook strip, the motion print and (a gold reel) the breakdown.

The library is read-only to the agent: after every run, changed or deleted files git tracks are restored and new ones are moved to `state/library-quarantine/` ([SECURITY.md](../../docs/SECURITY.md#the-agent)).
