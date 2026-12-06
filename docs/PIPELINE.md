# How a reel is made

Every reel is made by two sessions: Claude Code on the `prep` skill, then on the `build` skill (`.agents/skills/`), in the
factory folder, with the toolbox's verbs (`node run.js <verb>`, [TOOLS.md](../TOOLS.md)) as its hands. Code keeps only the
measures, the judge's gate, the owner's checkpoints, the budgets and the safety rules; every creative decision is the
director's. The factory makes no model call of its own: any agent that runs skills brings the thinking, and the factory
brings the verbs, the kits, the library and the studio. Besides `prep`, `build` and their hands (`story`, `look-review`, `beat-builder`,
`material-scout`, `gold-study`, `film-judge`) the skills in `.agents/skills/` are `research`, `onboard` and `post`, each started headless by
the same launcher (`node run.js --task <skill>`). Modules are under `lib/`; [ARCHITECTURE.md](ARCHITECTURE.md) maps them
all, and the settings named here are in `config.js` ([CONFIGURATION.md](CONFIGURATION.md)) unless they are `.env` names.

**Contents:** [At a glance](#at-a-glance) · [The steps](#the-steps) · [After the reel](#after-the-reel) · [The forms](#the-forms) · [Voice and sound](#voice-and-sound) · [Real material and licences](#real-material) · [Every piece gets better](#every-piece-gets-better) · [The reference library](#the-reference-library)

## At a glance

```mermaid
flowchart TD
    M["node run.js --make<br/>or the studio's New reel"] --> P["Preflight<br/>channel · machine · voice"]
    P --> J["Job folder<br/>brief.json · source.md · workspace"]
    J --> S["Prep<br/>story · facts · material · voice · music"] --> C1["brief.md"]
    C1 --> D["Build: the look"] --> B["Beats<br/>builders in parallel"]
    B --> R["film join<br/>out/film-silent.mp4"] --> X["sound<br/>out/reel.mp4"]
    X --> G2{"check · optional defect pass"}
    G2 -- "fixes worth making" --> B
    G2 --> C4["reel.mp4 · caption.txt"] --> L["Lessons"]
```

| Step | Module or verb | What comes out | Main settings |
| --- | --- | --- | --- |
| The make | `make.js`, `makeChannel.js` | the channel it is made on (`state/makes/<id>/channel.json`), the plan, every problem that would stop it | `channel`, `--check` |
| Preflight | `make.js`, `preflight.js`, `filmEngine.js` | a machine that can finish a reel, or a make that runs nothing | (the doctor's FAILs), `machine.minFreeGB` |
| The job | `directorSession.js` (`job new`) | `state/jobs/<job>/`: `brief.json`, `source.md`, the engine's workspace (`agent-pdoom`) | |
| The Prep and Build sessions | `directorSession.js`, the `prep` and `build` skills | the film, its verdicts, the ledger entry | `models.director`, `models.directorAgent`, `budgets.directorMinutes` |
| Story and facts | `research`, `facts` (`lib/facts.js`) | `research/`, `facts.checked.json` | |
| Voice | `voice` (`voice.js`, `boardSound.js`) | `storyboard.json`'s narration taken: `voice.wav`, `voice.json` | `voice.*`, `budgets.voiceMinutes` |
| Material | `grab`, `capture`, `media`, `vault`, `lift`, `models3d` (the `material-scout` skill) | the subject's real material in the workspace, each with its credit | |
| Beats | the `beat-builder` skill, `film render`, `plates`, `kits`, `kit`, `brand` | each beat's stills and code (`out/hf/<beat>/`, `out/beats/<beat>/notes.md`) | |
| The film gate | `judge film`, `judge look`, `judge record` (`filmJudge.js`), the `film-judge` skill | `verdict-<n>.json`: overall 8.5 or more and ai_look 7 or more passes | `models.filmJudge` |
| The film | `film` (`film.js`), `board`, `watch`, `cuts`, `check` | `out/film-silent.mp4`, its contact sheet and cues, the cut sheet | `budgets.renderMinutes` |
| Sound | `music`, `sound` (`sound.js`, `boardSound.js`, `sfx.js`) | `reel.mp4` | `music.*` |
| Caption | `caption` (the `post` skill's The caption) | the job's `caption.txt` and the ledger entry's caption | |
| Checkpoints | `ask` (`checkpoints.js`) | each answer in `decisions/`, with who decided | the studio's run mode |
| Post | `index.js` `publishDue`, `instagramChrome.js` (the `post` skill's Post the reel) | the post, within the cap, spacing and hours | the studio's posting switch, `instagram.*`, `models.tasks`, `budgets.taskMinutes` |

## The steps

1. **The make** (`lib/make.js`). `node run.js --make ["<brief>"] [--url <page>] [--footage ...] [--example ...]` (the
   studio's New reel writes the same request to a file: `--make --request <file>`). The channel is this copy's
   `channel.json`, `--channel`'s file, or one started from the page and the brief (`lib/makeChannel.js`) that the make's
   director then sets up on the `onboard` skill (A channel for one make: `node run.js channel`); the make's own
   settings (form, frame, length, the product's page and running app, the owner's recordings) are laid on it, checked by
   the doctor's rules and written to `state/makes/<id>/channel.json`, so this copy's own channel is never touched.
   `--check` prints the plan and every problem that would stop it, with no call made.

2. **Preflight** (`lib/make.js` `problemsOf`). Before any paid call, the make collects every problem that would stop
   it: the doctor's on the channel, the machine's (the engine, Chrome, the free space on the state folder's disk,
   `machine.minFreeGB`), the product's app not answering, and on the owner's copy the whole preflight of the best run
   (`lib/preflight.js`). Any problem stops the make before it runs anything, and says the fix.

3. **The job** (`lib/directorSession.js` `newJob`). `state/jobs/<date>-reel-<slug>-<id>/` with `brief.json` (the
   owner's words, the page, the form, the frame, the length), `source.md`, and a copy of the film engine (the
   workspace), with the owner's footage in its `footage/owner/` and the examples in its `examples/`. It is entered in the ledger as being made, so the
   studio lists it.

4. **The Prep and Build sessions** (`direct`). A Claude Code session on the `prep` skill, then one on the `build` skill (`models.director`; another
   agent's headless command with `models.directorAgent`), within `budgets.directorMinutes` (a plan limit's wait is not
   counted). It reads the factory and its state, writes only its job folder, and runs the verbs
   (`node run.js <verb>`, the session's `FACTORY_WORKSPACE` set to the workspace), each of which logs a row to the job's `calls.jsonl` and stops at its
   budget. Its stream is kept in `<job>/director.jsonl`; the studio shows the job folder live. The skill's loop:
   - **The story.** One reveal the viewer does not know, written from the channel's persona; the hook lands by 2 s.
     Every claim is the subject's own or a page read (`research`); `facts` holds each fact's span to the story and the
     pages and keeps the ones that hold.
   - **The script and the voice.** The narration is written into `storyboard.json` and taken (`voice take`), every
     word's time in `voice.json`. The story and its script go to the owner at Prep's one checkpoint (`ask concepts`).
   - **The beats.** Prep hands Build `brief.md`, the film's clock (`timeline`: `timeline/timeline.json`, from the voice
     take) and the real material. Build writes the look (`out/beats/shared/LOOK.md`; a fresh `look-review` read of its stills
     when the director wants one), then `beat-builder`s (one a beat: a HyperFrames page) build them in parallel; `material-scout` fetches named
     material; `gold-study` studies the reels a beat is held to.
   - **The film.** `film render <beat>` renders each page at exactly its frames, `film join` joins them into
     `out/film-silent.mp4` with frame checks, and the director reads `check` and watches the cut (`watch`, `cuts`).
   - **Sound.** `sound` lays the voice, the picked track cut by the bed plan and carved under the voice, and an effect on each cue onto the silent film, at -14 LUFS ([Voice and sound](#voice-and-sound)).
   - **The caption.** A film that passed gets its caption from the director, on the `post` skill; `caption` checks it
     against Instagram's limits (2200 characters, 5 hashtags, no link, no @handle), adds the material's credits and keeps it.
   - **The defect pass (optional).** `judge film`, one blind look, `judge record`: its timestamped defects, which the
     director fixes as its time allows; its score is recorded with the reel, never a round. A reel that cannot be finished leaves `failed.md`: never called done, never posted.

5. **The checkpoints** (`node run.js ask`, `lib/checkpoints.js`). The studio's run mode decides who answers:
   Co-pilot waits 20 minutes for the owner, then takes the fallback; Director waits for the owner; Autopilot takes the
   fallback at once. Each answer is kept in the job's `decisions/` with who decided ([STUDIO.md](STUDIO.md#checkpoints-and-the-run-mode)).

6. **Post** (`lib/index.js` `publishDue`, `publishNow`; `lib/instagramChrome.js`). A made reel waits for the owner.
   With posting on in the studio, Post now and `node run.js --publish` post through Claude in Chrome on the owner's own
   Chrome, within the cap, the spacing and the posting hours ([STUDIO.md](STUDIO.md#posting)).
    - **Share** is clicked only in the top dialog, and only when it is enabled. Just before the click, the reel's key is appended to `state/shared.json`; a key whose last record there is a click is never posted again, whatever the ledger says, and the file being unreadable stops every post. When no enabled Share turns up, nothing went out: an "unclicked" record is appended and the reel goes back from `sharing` to `rendered`.
    - **Confirmation** is read only from dialogs with no editor in them, with every line of the caption taken out, so a caption that says "this post was shared" never confirms its own share. A reel whose Share was clicked but not confirmed is held as `unconfirmed`, never posted twice.

The owner's own footage (`--footage`, `lib/inputs.js`) and examples (`--example`, `lib/examples.js`) are read into the
job: each video or picture is copied as it is into the job's `footage/owner/` (nothing is cleaned), and
the director watches it (`watch`), can transcribe a talking head (`transcribe`: Scribe with a key, else local Whisper) and cut it on its words, and uses it as material; each example measured (`breakdown.measure`, its motion print, sheet and hook strip), heard
(`lib/hearing.js`) and studied once as a gold reel's study is written. The copies are deleted when the run ends; the
owner's files are never touched.

## After the reel

When a job's workspace is trimmed (a posted reel, one aged out) its project is written first, `<job>/project.zip`,
beside the clean master, the captions as `.srt` and `.vtt` and the stems as mixed. Review packs (`lib/review.js`)
share the stills or the film with named stakeholders; their notes and decisions come back into the pack
(`<job>/review.json`), and a checkpoint shared with required reviewers waits for their approval
([STUDIO.md](STUDIO.md#review-and-share)).

## The forms

What a reel is comes from the make's brief (`--form`, else the form the make infers), or `channel.form`
([CONFIGURATION.md](CONFIGURATION.md#channel)). `lib/forms.js` is the one list every verb and the judge read: whether
the reel is narrated, its length, its arc and close, what its frame 0 shows and the bar its judge adds. The forms:
explainer, product, showreel, launch-story, story, launch, brandfilm, testimonial and teaser.

## Voice and sound

| Part | How |
| --- | --- |
| **Script** | Written to be heard, and brisk: one idea a line, a concrete noun in every line, contractions. The writer directs the read in the line (the owner's decision of 2026-11-30): a `[tag]`, a CAPS word or an ellipsis reaches the ElevenLabs calls as written, and code adds none; the words, their timings and the local voice leave the tags out (`voice.stripTags`). Each line carries a `perform` (its beat's feel, intensity 1-5 and the 1-2 words it leans on) that the takes are measured against and is never spoken. Advice holds a stressed word on 60% of lines and the say in its written case. Its facts are held by `node run.js facts` before it is taken. |
| **Narrator** | The director casts 1-3 from `VOICES` in `voice.js` (ElevenLabs' premade voices, each with a note on its character), best first; `voice.cast` when it casts none. The brand's own voice comes first (`channel.brand.voice`, the Brand kit's Sound: its narrator, a consented clone with an ElevenLabs key, or the founder's own read of each script, recorded on the reel's Sound page and heard back by Scribe). The hook's audition (`lib/voiceAudition.js`) speaks `voice.hookTakes` takes of the opening lines across the cast, for the script's top hook lines, Scribe hears each back, and `lib/voiceRead.js` measures each (its lines against their perform, its pitch range against the gold narrators', its pace against the film's pace band, `voice.pace`); no hearing model. The nearest take's narrator reads the script (with the winning hook line as line 1, which `storyboard.json` then holds) and that take is laid over the read's opening, at its loudness, every word re-timed; takes that tie get spectrogram strips and the director picks (`voice audition --pick`). No OpenRouter key: the first narrator, one take. No key at all, or a key whose every provider fails on its own side: Kokoro-82M on this machine (`lib/voiceLocal.js`, `voice.local`): the narrator in Kokoro's voice or blend of their gender and accent (`voice.local.voices`, the brand's own first), each line's own marks and its `perform` played in code (pauses, pace, register, stress, a question's rise, pieces over room tone that are the take's clips), timed by the model's own token durations; where it cannot run (its test, kept in `state/voice-local.json`), no voice, and a narrated form is made unnarrated (`formFor`, `narrated: false`). |
| **The take** | `voice.takes` takes of the whole script, each one request: `elevenlabs/eleven-v4`, then `eleven-v3`, through OpenRouter, or the direct models with `ELEVENLABS_API_KEY` (tried first when set; lossless `pcm_44100`, else 192 kbit/s mp3 where the plan refuses it; stability Creative and Natural in turn). The takes are comped a sentence at a time (`voice.comp`): each sentence from the take nearest its lines' perform, brought to take 1's level, every seam held under 1.5 dB and 2 semitones against the take it cuts from. The final read is measured into `voice.json` `read` (pitch range, phrase pace spread, pauses, each line's stress and end): a read under the gold narrators' 25th percentile (`library/craft/voice-band.json`, measured on 25 narrated gold reels by `scripts/voice-band.js`) is FLAT, a note the director fixes by re-directing or re-casting before the build. Scribe (`voice.alignModel`) hears every take back when there is an OpenRouter key, the direct route's too: for word timings, so captions and cuts land on the word, and to check the take reads the script, its figures compared by value (digits or words, money, percent, decimals, years and times). A transcription that fails is asked for once more, and only then are the timings estimated. A take that does not read the script gets a second; the closer of the two is kept when it only misses a word here and there and says every figure, else the next model or provider goes. |
| **Refusals** | Remembered by cause, in `state/voice-refusals.json` so the next run knows them too: a bad key blocks its provider for 6 hours, an unusable model blocks that model for 24. The voice step has a 10-minute deadline (`budgets.voiceMinutes`), and takes are cached by script (`advanced.keepDays.voiceCache`, 30 days). |
| **Music** | Every track is analysed once into `library/music/catalog.json`: tempo and how sure the beat is (`beatConfidence`), loudness, energy and drops, its form (level per bar, sections, breaks and where its music lets go: `music.formOf`), and a guess at whether it has vocals; the beat grid itself is fitted on the window a reel plays (a trending track's comes from its beat map, measured once from the owner's recording by `scripts/measure-music.js`: the recording never enters the library). Its `vocals`, `exclude`, `tags`, `notes` and `mood` can be edited by hand and survive re-analysis. A track is the one the director picks (`music pick`), else chosen for the mood (the mood filters: another mood's track plays only when the mood has no fresh one long enough), unused in the last `music.recentTracks` reels, instrumentals first under the voice, then edit audio, at least 2 s longer than the film. The mix levels it by the stretch that plays. Its window puts the biggest drop exactly on the payoff's hit (else it starts on a downbeat); the beat grid is checked against the kick drum (energy below 120 Hz) and moved half a beat when the kicks fall between its beats. |
| **Sound** | `node run.js sound` (`lib/sound.js`): the voice, the picked track cut by the director's bed plan and carved under the voice, and an effect on each cue, brought to -14 LUFS, onto `out/film-silent.mp4` as the reel. The music's planned edits (one per act turn, its ending on the lockup: `music.planEdits`) and the film's silences and holes (`mix.js` soundEdits) are what the sound checks read. `node run.js help sound` says each rule. |
| **Effects** (`sfx.js`) | The recordings in `library/sfx/`, by kind (each file's source is in its README); with the asset vault set up, its single sounds (`library/sfx/vault.json`, the same in every copy) join their kind's files. Each cue in `out/cues.json` is given the file of its kind that fits it best (`sfx.plan`: as long as its move, rising into an approach, as heavy as the cue, of its texture, the kind's files taking turns): none within 60 ms of a heavier one, never the same sound at the same pitch within 4 s, and a tonal file never twice running nor over 3 times a reel. |
| **Captions** | Viewers watch muted, so a narrated reel carries its narration as captions: `film bake` writes each word with its caption page (`lib/captions.js` pagesOf) into the pages' data, and the pages draw them in the film's own band. |

## Real material

The film's real material comes from the story first (the post's video and photos, captures of its pages, a repo it names), then from the open web: the `material-scout` skill and the builders take what a beat needs through one door, the media gate. For a reel that is no ad (the default) that is any public page's image, GIF, video, sound or 3D model, chosen on quality alone, each studied before use and credited in the caption by its site or author; for an ad (the reel's one toggle, `lib/campaign.js` `ad`), only files from sources whose licence allows that reuse (Unsplash, never Unsplash+; Wikimedia Commons and Openverse items under CC0 or CC BY or in the public domain; US government works such as NASA's; archive.org items marked public domain, CC0 or CC BY; public-domain works of The Met, the Art Institute of Chicago and the Cleveland Museum of Art; Poly Haven's CC0 HDRIs and textures; a 3D model under CC0 or CC BY, the Smithsonian's CC0 scans among them; a brand's own logo, to name it), and captures of the very page, post or product a line is about, as commentary, credited. ShareAlike (CC BY-SA) is refused: it would bind the reel's own licence. Never another creator's video, a personal-use-only site's file or a picture agency's photo. Cut-outs are made from those licensed photos by the factory's own background removal (the lift gate, `lib/util/liftguard.js`). There is no stock API and no API key for material.

| Source | Key | Provides | Used for |
| --- | --- | --- | --- |
| The open web, through the media gate (`lib/grab.js`) | none | from any public address (switch on), or from a licensed source only (off: its licence and author read from Wikimedia Commons', Openverse's and archive.org's own APIs): an image (kept up to 2880 px; a PNG keeps its transparency), an animated GIF or video file as a clip, a sound file (or with `--audio` a licensed video file's sound) as a measured WAV with its waveform, a 3D model; with `--logo` a brand's own logo file (an SVG drawn as a transparent PNG); from any public address, a page captured logged out (framed on given words with `--quote`) and an X post as X shows it. A file anywhere else is refused | the material scout's material and whatever a builder takes, its own sound effects too |
| GitHub | none | a repo's page, and its README's own pictures when its licence is open | a repo the story names (`sources.web.github`) |
| X (x.com, its public embed) | none | a post as X shows it | an X post the story links besides its own (`sources.web.xPosts`) |

- **The media gate.** `node run.js grab <url> <out> [--at <s>] [--seconds <n>] [--audio] [--whole] [--logo] [--page card|mobile|desktop] [--quote "<words>"] [--light]`, run by an agent through the toolbox (lib/grab.js, from its real place in the factory). It takes any public file (with the switch off, a file only from a licensed source; for any other address it reads the headers alone and captures the page, or refuses a file there), writes only inside its workspace (`FACTORY_WORKSPACE`), as `<out>` plus the extension of what came, takes only public addresses (http(s) on 80/443, every redirect hop checked, no credentials, at most 500 characters), never keeps a script, caps a file at 400 MB and a workspace at 80 files, sends no name, e-mail or contact of the owner, and appends each file's address, licence and credit (the licence in the credit where it asks for one) to `<workspace>/grabbed.jsonl`. A clip comes with a numbered contact sheet (`<out>.sheet.jpg`) and each frame's second; a sound as `<out>.wav` (those seconds, 48 kHz) with its waveform (`<out>.wave.png`, its seconds marked, its onset, hit and end drawn) and what it measures as the effects' catalogue is measured (`lib/sfx.js` study: length, onset, hit, end, loudness, peak, floor, clipped samples). A cue in `out/cues.json` that names such a file (`"file"`, with an optional `"hit"`) plays it instead of a library effect, levelled as every effect is (the Mix row): by the role it names, else its kind's, against the voice and the music at its moment. What a builder took is credited and kept beside the job as `grabbed.json` (for a takedown).
- **Credits.** Every file is recorded with its address, its page and its licence where the source states one. With the switch off, a file comes only from a source whose licence lets a reel you post reuse it (a ShareAlike, non-commercial or no-derivatives one refused), and everything else is a capture of the very page, post or product a line is about, used as commentary. Each is recorded with its address and licence in the reel's log (`credits.txt`, shown in the studio's Mix tab). Every CC BY item is credited by title, author and licence, and every other source by its site.
- **Video sources.** The story's own video is taken from X's video CDN or the pages the story links to, every hop checked, capped at 400 MB, and kept only when ffprobe reads a picture stream and a duration in it. Images are capped at 20 MB.
- **No library footage, no generated images.** The reference films in `library/videos/` are for the agents to study, never material for a reel; nothing in the factory generates an image.


## Every piece gets better

| What | How |
| --- | --- |
| **The judge** | A fresh `film-judge` that never saw the maker's script or notes, only the owner's ask, places the stills and the film among films the owner rated, in the owner's units (`lib/filmJudge.js`: its pack, anchors and gate). `judge record` makes no model call: it checks the looks' answers, averages them and applies the gate. |
| **The audience** | After each reel is posted, its numbers are read about once a day (`instagram.statsEveryHours`) for `instagram.statsDays` days (`lib/insights.js`); `node run.js --stats` reads them by hand. With an Instagram API token they are the official insights; without one, while posting is on, the counts the brand account's profile shows, read by one read-only session on the `research` skill (its The posted reels' numbers; `node run.js stats`) in your own Chrome ([Stats](CONFIGURATION.md#instagram)). |
| **Kept apart** | The ledger's recent pieces (`film.noveltyWindow`, `lib/novelty.js`) are what a new film's look, captions and music are kept apart from: a track used by one of the last `music.recentTracks` reels is not used again while a fresh one is long enough. |

## The reference library

`library/` is what the director and its builders learn from. It is knowledge, never a template: the agent takes a film's idea-to-image move, never its look (what a film is held up for, a measure or a look to lift, is its `meta.json` `role`, said in one place, `library.TAKE`), the level a reel is held to is the owner's examples and the gold reels, and the factory measures how much of each scene copies an engine example.

- **The films** (`library/videos/<slug>/`): the motionpromptgallery.com and prompt-motion.com galleries, twelve hand-made shorts (ten from motion studios: flat-vector science films, hardware and mechanical cutaways and a systems diagram film; a flat 2D code reel and a word-props reel; their `meta.json` says `"model": "hand-made"`), mexicat's P(doom) music video (the engine's origin and the owner's craft standard), Leonxlnx's Tessel launch film (made with Claude), and a generated Vox-style cut-paper collage kept for its look, never on the shelf. Each has a `meta.json` (title, source, model, tags, score and the reusable idea), a contact sheet and frame sheets (another creator's viewed from its public page in your Chrome by its recipe, never downloaded; our own films keep their video), some their code; the owner's own notes on the third-party films are in `owner/`, which no run reads and no release carries ([library/videos](../library/videos/README.md)).
- **The shelf** (`library/shelf.json`): the gold reels, the owner's moodboard and the only films a reel studies, each named by the one move it teaches and grouped by what it teaches (awe, how it works, numbers, character, form, type, material), and a negative shelf of 8 that show what an article turned into a video gives. The director finds them with `node run.js shelf` (search, open, moments), each with a 16-frame sheet of the whole film (`sheet16.jpg`), its hook strip (`hook.jpg`: the first 3 s at 8 frames a second) and its motion print (`motion.json`: its rhythm, its camera and its holds, drawn as a strip), all made by `node run.js --shelf-sheets` and committed. A bought copy has each gold reel's study, motion print and credit but never its video or frames (`library/release.json`): there every call that would show a film's sheet reads its study instead, with the original's address (`lib/library.js` `pictureOf`, `studiesBlock`).
- **The vendored repositories** (`library/repos/`): each with what it teaches and which files to open ([library/repos](../library/repos/README.md)). HeyGen's own HyperFrames skills (`repos/hyperframes`, Apache 2.0, v0.8.157: the faceless explainer, the explainer form's genre, motion graphics, animation rules and blueprints, creative direction, keyframes and seams) and the HyperFrames community skills (the Vox-style explainer among them); Anatomy (a machine whose working is the idea); animate (the measured grammar of 16 short animations: formats, cut types, a pace and loudness table by beat); lemo-opuscar (51 film styles written as packs: how code imitates a medium, and each style's native moves); awesome-ai-motion (a card per motion technique, chosen by what a beat must make clear); cinetic (directing and timing a short film); Motion Canvas (code that animates); GreenSock's gsap-skills (eases and timelines, ported or used in a HyperFrames beat); KimiK3Manim (a concept staged from its prerequisites); claude-content-skills (frame 0 as a cover, the words a muted viewer reads); 3brown1blue (the 3Blue1Brown method: what to explain before how); motion-graphics (one hero element carried through stations on one canvas); buildfast-skills and product-film-skill; Paper's shaders, Liquid Logo, Liquid Glass JS and ShaderGradient (a material or a print made in a shader, read for their GLSL); React Three Fiber's docs (a three.js scene that stays fast); and the code of mexicat's P(doom) and Leonxlnx's Tessel film. A film a model generated (the galleries, Tessel) is the floor, never the look: a technique shows its gold reels first, then the hand-made films and P(doom), and names every generated film as such (`library.filmTier`). Most were written for other tools (Remotion, HyperFrames, GSAP, Manim, the web): their HTML, CSS, SVG, GSAP and HyperFrames code may be taken and adapted in a HyperFrames beat (ENGINE.md section 13); from the rest (Remotion, Manim and the like) the agent takes the motion, timing, type and composition and builds them on the film engine, never their runtime, and ENGINE.md section 12 converts their numbers to it. Each repository's upstream and its trims: [library/repos](../library/repos/README.md).
- **The craft cards** (`library/craft/`): 168 technique cards written for this engine (19 of them drawn from the hand-made films), an optional browse; 38 story devices; and `cuts.json`, the transition cards (what the pair must hold, where the picture swaps, how it fails, the engine calls, the films that use it, and six frames of each the engine draws: `node run.js cuts board`); and `techniques.json`, an index of the techniques, transitions and edit moves the library's 2D films use, each with what it is for, the films that show it (and where in each), how to build it on the kit or as a HyperFrames beat, and what never to do ([library/craft](../library/craft/README.md)).
- **The engine's own plates** (`engine/plates/`, and `engine/plates-wide/` for a 16:9 channel): a still of each example scene in its frame, which the agent opens when a beat needs a kit call, never as its film's look ([ENGINE.md](../engine/ENGINE.md)). Beside them, one **kit card** each (`engine/kits/<kit>.md`, written by `scripts/kit-cards.js` from the plate manifest, the example's typed params, the looks' and menu's failure lines and the gold moment it answers; its DIALS are each choice, range and default the scene's code takes, `opts.<call>.<option>` set as a shot's `params.opts`, and its RECIPE the plate's own shot, which `node run.js kits recipe <kit> [--max]` prints ready for shot.json) and, for the kits whose point is time, a **motion strip** (`engine/plates/strips/<kit>.jpg`, six frames side by side; `node run.js kits motion` pages them, and the kit boards (`node run.js kits boards`) show four of its frames in the kit's own tile). Each card says what the kit costs a frame (`bench/plates/ms.json`, from `node scripts/plates.js --ms`, the plates bench) and the boards' legend adds the kit's latest score (`bench/history.json`). A plate that was judged carries the verdict on its card (`JUDGED`, the plate's `read` in `bench/plates/plates.json`: a Claude read of the still beside its source's frames). Plates are cast in 16 looks (`bench/plates/looks.json`), three of them one type tier of the type library each (`text-tier`, `display-tier`, `novelty-tier`). Every graphics export is drawn by a plate or named in an example's `// also:` block, which its cards print (`tests/graphicsReach.test.js`). `node run.js plates <kit>` hands a builder each kit's card and strip with its plate. `node scripts/plates.js --stale` draws again the plates whose example scene changed since (`bench/plates/hashes.json`; the owner copy's doctor names them). `node scripts/plates.js --range [<kit> ...]` draws each still kit's range tile (`engine/plates/range/<kit>.jpg`: its plate with its dials at their default, bottom and top, then as the plate sets them), which its board tile shows in place of the one still. `node scripts/plates.js --clips <dir> [--frame 9:16|16:9] [<plate id> ...]` draws plates as 4-second motion clips of the film's own quality (`<dir>/<id>.mp4`): a showcase of the engine's looks given to a make as footage (`--footage`; its footage read marks each `showcase`, so a look's own sample words claim nothing), never as stills.

Nothing in the library is fetched at run time: every repository is a trimmed snapshot in this repository, and `npm run library` only installs the engine, analyses music and makes missing shelf sheets and motion prints. The agent reads the library and cannot write to it ([SECURITY.md](SECURITY.md#the-agent)).
