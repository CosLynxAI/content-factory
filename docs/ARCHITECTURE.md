# Architecture

How the code is laid out: the modules and what each owns, the state a run writes, and the ledger. For the order things happen in, see [PIPELINE.md](PIPELINE.md); for the settings, [CONFIGURATION.md](CONFIGURATION.md).

**Contents:** [Overview](#overview) · [Modules](#modules) · [The toolbox](#the-toolbox) · [Claude Code under --safe-mode](#claude-code-under---safe-mode) · [State](#state) · [The ledger](#the-ledger)

## Overview

The factory is plain Node.js (CommonJS, Node 22.12+) with one rendering stack beside it: the film engine (`engine/`, TypeScript on bun and Vite, rendered in headless Google Chrome), whose films may play HyperFrames beats (the `hyperframes` npm package with GSAP, run only through `lib/util/hfguard.js`).

The factory makes no AI model call of its own. Any agent that runs skills brings the intelligence; the factory brings the verbs (`node run.js <verb>`, TOOLS.md), the kits, the library and the studio. The skills are in `.agents/skills/` (linked into each agent's own skills folder): `prep`, `build` and their hands (`story`, `look-review`, `beat-builder`, `material-scout`, `gold-study`, `film-judge`), `research` (the market, the competitors' outliers, the audience's words, the week's trends and questions, the brand's own accounts, a channel setup, the posted reels' numbers), `onboard` (the logins check, a channel for one make) and `post` (the caption, the posting session's steps).

Every film is made by two sessions (`lib/directorSession.js`): an agent on the `prep` skill, then one on the `build` skill, started by `node run.js --make` or the studio's New reel through `lib/make.js`. The same launcher starts any other skill headless as a task (`node run.js --task <research|onboard|post|gold-study>`, or the studio, the doctor and the posting), each with the director's safety. The session's hands are the toolbox's verbs (`lib/tools/`), which wrap the factory's measures, media gates, voice, music, mix and judge gate, and the verbs that print a skill's task and check and keep its answer (`market`, `stats`, `logins`, `channel`, `caption`). Code keeps the measures, the judge's gate (`judge record`), the checks on every answer an agent gives, the owner's checkpoints (`ask`), the budgets and the safety rules; every creative decision is the agent's.

Settings come from `config.js`, which loads `.env`; its section 1 is the channel (`channel.json`), read through `lib/channel.js`. `lib/doctor.js` validates the settings before any command runs. `lib/forms.js` holds what a reel is (its form: explainer, product, showreel, launch-story, story, launch, brandfilm, testimonial or teaser). Every Claude Code session the launcher starts goes through `lib/opus.js`: `claude -p --safe-mode` on the plan, or an Anthropic API key when the studio says so, at the model and effort of its stage, with a receipt kept of each.

A host pipeline calls `index.runCycle()`, which posts the next reel that waits when posting is on and makes none; `index.stop()` and `opus.abortAll()` end it on shutdown.

```mermaid
flowchart TD
    CLI["run.js --make"] --> MK["make.js<br/>channel · checks · plan"]
    APP["studio/<br/>New reel"] --> MK
    CFG["config.js + .env<br/>channel.json"] -.-> DOC["doctor.js"]
    DOC -.->|"FAIL stops the make"| MK
    MK --> DS["directorSession.js<br/>job folder · the session"]
    DS --> SK[".agents/skills/<br/>prep · build · story · look-review · beat-builder<br/>material-scout · gold-study · film-judge · research · onboard · post"]
    SK --> TV["tools/verbs.js<br/>node run.js &lt;verb&gt;"]
    TV --> FE["filmEngine.js · hfguard.js<br/>engine/"] & MED["grab · capture · lift · vault"] & SND["voice · music · sfx · mix"] & FJ["filmJudge.js<br/>judge record"] & CK["checkpoints.js<br/>ask"]
    DS --> Q["queue.js<br/>the ledger"]
    HOST["host pipeline"] -->|"runCycle"| IDX["index.js<br/>upkeep · publish"]
    IDX --> IG["instagramChrome.js<br/>publisher (Claude in Chrome)"] & INS["insights.js<br/>stats"]
```

## Modules

Several entry modules lean on focused modules, shown indented under them.

```
run.js                the CLI; --make makes a film, --resume goes on with a paused one, --studio serves the app (lib/studio/), help lists the toolbox
config.js             every setting: section 1 the channel; .env's keys, go-live switch, account and host wiring
                      (this folder's .env, else the host pipeline's); plain commented values for the rest
.agents/skills/       the skills any agent follows: prep, build, story, look-review, beat-builder, material-scout, gold-study, film-judge, research, onboard, post
lib/
  make.js             one way in: the make's request, the channel it is made on (makeChannel.js for a new one), its
                      checks (the doctor's, the machine's, the preflight's) and plan, then its job and director session
    preflight.js      the owner copy's make preflight: everything the best run needs, each missing piece a line that stops it
  directorSession.js  the skill launcher: the job folder (newJob), a task's folder (newTask: state/tasks/<date>-<skill>-<id>/
                      with task.md), the session on any skill run as a factory run (direct: its lock, its event log, its
                      budget, the skill's verb allow-list, resume after a plan limit; config models.directorAgent runs
                      another agent), its stream (director.jsonl), browserSession (a once-only Chrome session whose prompt
                      is one section of a skill: posting, the film viewer), ask (the owner's gold scripts), what a film
                      came to in the ledger (settle), the studio's view
  tools/              the toolbox: index.js runs a verb (its budget, its receipt in calls.jsonl, TOOLS.md), verbs.js
                      wraps today's functions and commands as verbs
  index.js            upkeep and posting: the finished jobs' upkeep (pruneState), parking the oldest reels waiting for
                      sign-off when the disk is under its floor (parkPending), a stop, publishNow and publishDue, and
                      the host pipeline's runCycle
  events.js           the run's event log (state/runs.jsonl, state/runs/<run>.jsonl, <job>/events.jsonl): preflight, the
                      director, its checkpoints C1, C2 and C4 and the post, each step's start, end, notes, waits, failures and files
  checkpoints.js      the owner's checkpoints (the ask verb): the run mode, the wait, the owner's decision or the
                      fallback, kept in the job's decisions/ with who decided
  debugReport.js      the run reporter: a run's numbers and the issues of a run that failed or passed below its bar, both
                      by code (no agent diagnosis); kept in state/reports/ and, while the studio's reports switch is on
                      (opt-in), sent to the backend, which posts each as a public GitHub issue (docs/SECURITY.md)
  taste.js            the owner's taste rules (state/taste/), shown and switched on the studio's Taste page
  studio/             the app (node run.js --studio, npm start): 127.0.0.1, a session token, signed media
    server.js         the HTTP server: its checks, the API, files from inside a job folder by byte range, the live log
                      as Server-Sent Events, the demo replay of a recorded job
    control.js        a run in its own process: started detached, stopped by a request file, a New reel queued
    runs.js           what it reads: the run index, the run going on, the ledger's recent reels, each step's minutes
    public/           the page: plain HTML, CSS and JS, nothing loaded from outside
  channel.js          the channel of config.js section 1 as the code uses it: the topic, the audiences, the house rules,
                      the persona, the brand block
  forms.js            what a reel is: each form with whether it is narrated, its length, its arc, what its hook's frame 0
                      shows, its close, its pace and the bar its judge holds it to; the hook's clock (HOOK)
  subject.js          the subject of config.js (channel.subject) as the code uses it: its word lists as matchers
  facts.js            the facts verb: each fact's span held to the story and the pages read, every number it says to its
                      own span; the number reading and the dose, cure or forecast a known fact never is
  research.js         the account and market research of the onboarding and the Channel page, done by an agent on the
                      research skill: it prints the task (the market verb) and checks and records the answer into the
                      market evidence (state/market.json), the trends and questions included
  inputs.js           the owner's own footage for one make: each file taken by its bytes and copied as it is into the job's footage/owner/
  examples.js         the owner's example videos for one make: downloaded and cut into strips for the director to study as
                      a gold reel is, never kept in the library
  campaign.js         what the owner gave at New reel for that reel only: its goal, audience and sign-off
  assets.js           page captures: shots, share image, video and the article's own pictures
    xpost.js          an X post from its public embed, its photos and videos
    captureBrowser.js headless Google Chrome over the DevTools protocol, behind the proxy; overlays and ads removed
    captureProxy.js   the in-process proxy every capture goes through (public hosts, ports 80/443)
    webMaterial.js    a named GitHub repo's page and its README's pictures (an ad's: its own, under an open licence); an X post as X shows it
    mediaDownload.js  image and video downloads: every hop checked, sizes capped, formats pinned
  appCapture.js       the product's running app, captured and recorded in use
  grab.js             the media gate: any file a public address serves into the workspace, recorded for the credits
    footage.js        every fetched clip cleaned on the way in: HDR tonemapped, fields deinterlaced, bars cropped
  openMedia.js        one search across the open collections (the media verb)
  models3d.js         real 3D models as direct files for grab
  vault.js            the asset vault: footage, music, effects, transitions and pictures by words or likeness
  mediums.js          the kinds of picture a beat can take (each with its kit) and the changes between them
  voice.js            the narration: the narrators, the takes, their comp, word timings
    voiceProviders.js ElevenLabs direct and through OpenRouter, refusals by cause (kept in state/voice-refusals.json)
    voiceAlign.js     word timings from an alignment or a transcript, and the read check (every figure said)
    voiceAudition.js  the hook's audition across the cast
    voiceRead.js      a take measured against its lines' direction and the gold narrators
    voiceLocal.js     Kokoro-82M on this machine when there is no narration key
  boardSound.js       the voice and the track as verbs: each writes its file into the job and settles the film on it
  music.js            music analysis, track choice, window, the beat grid fitted on the window, the payoff's hit
  director.js         the film's measures: its length against the voice, the spoken timeline
  shelf.js            the shelf (library/shelf.json): the gold reels, their sheets, hook strips and motion prints
  library.js          the reference films and repositories, the craft cards, the technique index, the frozen view
  store.js            the library's one way in: the files the backend serves (library/store.json, with the licence
                      key), the recipes' outputs, what counts as here. Lazy: setup fetches only the core pack;
                      every other file comes the first time a run needs it, inside the one cache (machine.cacheGB)
    recipes.js        the recipes (library/recipes.json): a third-party film downloaded while downloadFilms is on, else
                      viewed in the user's own Chrome (filmView.js); a trending track's recording; a repository's code
  kits.js             the arsenal by sight: every engine plate as a kit, the kit boards, a kit's plate
  filmEngine.js       per-job engine workspaces, renders and the engine check
  film.js             the film verb: each Build page rendered at its frames, the beats joined into out/film-silent.mp4
  timeline.js         the film's clock from the voice take (timeline/timeline.json)
  sound.js            the sound verb: the voice, the track and the effects onto the silent film, as the reel
    editRead.js       the film as an editor watches it, beside its references read the same way
    cuts.js           the cuts measured: the cut sheet of the joined film, the cut cards and board
  filmMeasure.js      what the film measures (motion, legibility, eases, sound cues, hook, holds): the check verb's
                      self-check and the edit read's numbers
  filmCheck.js        the rendered film's measured seconds (dead, sparse, blown, dead air), its hook, its cut and its loop
  filmJudge.js        the calibrated film judge: perception packs, the owner-rated anchors, the gate
                      (overall 8.5 and ai_look 7), its rounds; the judge itself is the film-judge skill
  filmBar.js          THE BAR: the owner's failure classes, one list for the judge and the scorecard
  house.js            the channel's house rules as code keeps and measures them
  pinned.js           the pinned chrome of a film, from its pixels at the cuts
  motionPrint.js      how a film moves, from its pixels (cuts, the camera, landings, holds, builds that sit); its strip
  journey.js          the mediums a render showed, from its sidecar
  looks.js            how many looks a film shows, from its pixels
  lookprint.js        a film's measured look and its copies of engine examples
  novelty.js          the ledger's recent pieces, which a new film's look, captions and music are kept apart from
  brandKit.js         the brand kit: read from its site or a Figma file (palette by role, faces, logo), its uploads; the
                      colour roles are set by code, and re-named by the onboard skill
  figma.js            a Figma file through the public REST API with your own FIGMA_TOKEN
  brand.js            the kit as every module reads it, and `owns`: what the brand's own look is
  mix.js, sfx.js      the final mix and the effects (spotted from the picture's own motion events, anchored to them),
                      the music's edits and silences, the hush before the payoff's hit, the sound read
    soundRead.js      the mix's stems and the delivered file measured, held to the closest references
    captions.js       the captions, planned with the film and set over it in HyperFrames
    agentFinish.js    the sound plan the self-check reads (cues on their anchors), the music record, the twin's name
  ratings.js          the owner's ratings of finished reels (state/ratings.jsonl)
  insights.js         how the posted reels did on Instagram (the API, or the profile read by an agent on the research
                      skill: the stats verb)
  instagram.js        the posting rules: the cap, the spacing, the posting hours, the caption check
  instagramChrome.js  the publisher, off until the user switches posting on: Claude in Chrome posts in the user's own
                      Chrome, as the post skill's Post the reel says (browserSession)
  queue.js, lock.js   the ledger (with state/shared.json, every Share click; your hold and release), every
                      read-and-write of the two under the ledger's own lock, and the single-factory lock
  cleanup.js          workspace trims, job lightening, a killed render's spool and partial film, safe tree removal
  project.js          a film's project (project.zip), kept beside the reel when its workspace is trimmed; its captions
  review.js           review packs: the stills or a film shared with named stakeholders as a zip, their notes
                      and approvals brought back into the pack (review.json), the checkpoint waiting for the required ones
  channels.js         more than one brand in a studio: channel.json is the current brand, the others in channels/
  opus.js             the Claude Code client (--safe-mode): per-stage model and effort, time-outs, aborts, plan limits
                      and a network outage waited out (a session resumed with its time left), call receipts
  doctor.js           npm run doctor: this machine, the .env names (never values) and every config.js value against
                      its schema; configProblems also gates every command
  machine.js          what this computer renders: the perf suite timed into state/machine.json, the render estimate
  requirements.js     what a computer and a person need, as one record, built from what the doctor tests
  setup.js, update.js npm run setup and npm run update
  bench/plates.js     the kit's example scenes laid on one timeline and rendered as stills (engine/plates, and
                      engine/plates-wide for 16:9), each in its cast (bench/plates/looks.json); scripts/plates.js
                      publishes them and, with --ms, times each kit's cost a frame (bench/plates/ms.json)
  util/
    pageFetch.js      research fetches (the fetch ladder: plain request, then the capture browser; a walled page gives nothing), and the one rule for which hosts are public
    agentPolicy.js    the agent's permission rules and the workspace check
    ffguard.js        the agent's ffmpeg and ffprobe gate
    hfguard.js        the agent's HyperFrames gate: a beat rendered from a copy that can reach nothing
    liftguard.js      the agent's lift gate: a photo's subject cut-out, clean plate and depth map; a clip's matte and track
    fence.js          random-marker fences for third-party text
    proc.js           the allow-listed child environment, tree kills
    media.js          ffmpeg and ffprobe with hard time limits
    chrome.js         Google Chrome where it installs (renders, captures)
    json.js           atomic JSON state files
    disk.js           the free space on the state folder's disk, and a full disk told from a program's errors
    zip.js            a small ZIP writer and reader for a film's project and a review pack
    pdfText.js        the text of a PDF with no PDF library, for a brand guide sent as a PDF
    wav.js, text.js, hash.js      WAV writing and noise, word helpers, short stable hashes
    paths.js, log.js, banned.js   state and host paths (and the guard that keeps tests off the live state/),
                                  the logger, the banned-word list and its matcher
engine/               the film engine: ENGINE.md, src/engine (core, seams, hand-offs, the cutaway, the
                      legibility checks on every string a frame draws and their reading time),
                      src/engine/graphics (the kit), src/scenes (examples), plates/ (a still of each),
                      scripts/render.ts
library/              videos/ (the reference films), shelf.json, repos/ (vendored), craft/ (the cards, the devices,
                      the transitions catalogue, the technique index), music/, fonts/, sfx/
fixtures/             studio-demo/, a small recorded job the studio's demo replays
tests/                node:test suites: offline, never calling Claude or the network
```

## The toolbox

The factory's measures and gates as tools the director session calls when it wants them: `node run.js <verb>` (lib/tools/index.js runs them; lib/tools/verbs.js wraps today's functions and commands, never a copy of them). Each verb prints its answer up to 12 KB (past that it says so and writes the whole of it to `tools/<verb>-<n>.txt` for the session to Read), then the path of every file it wrote, writes only into the workspace, appends one row to the job's `calls.jsonl` (verb, arguments, seconds, Claude dollars, its own units, files), and is refused past its budget (config.js `budgets.tools`: the voice's characters). TOOLS.md lists every verb in one line (generated: `node run.js help --write`; a test holds it to the code); `node run.js help <verb>` gives one verb's doc. A wrapped tool's verb prints the tool's own USAGE, and tests/toolKnowledge.test.js holds every verb, flag and agent-facing command to what a session can find and run. The `shelf` and `music` searches rank every row by its words (lib/goldMoments.js rank: any word counts). lib/usage.js reads what a job reached (the verbs, kits, mediums, shelf films, cut cards, track, sound kinds, faces, hosts and files) into `<job>/usage.json`; its kit-use ledger (each beat's kit parts as handed, opened, built in its page's code and claimed in its notes, from `director.jsonl`'s subagents and `calls.jsonl`) prints as KITS lines at `film join`, and the studio's Library page shows the last rollup (`state/usage-rollup.json`). Truth and licence gates stay inside the tools (the span check in `facts`, the licence gate in `grab`), and `check` runs the film's own measures so the director can test the film before the judge looks. A builder's Bash may run each verb, and no other run.js command (lib/agentCommands.js agentTools).

## Claude Code under --safe-mode

Measured by a stub session (a script since deleted: an agent's own flags in a scratch workspace, a canary `.env`, no film; Claude Code 2.1.287, Opus 5.5, on the plan, 2026-10-28):

- **What a session is offered.** The `--tools` set alone. No MCP server, and no workspace skill: a `.claude/skills/` folder does not load under `--safe-mode`, even with the Skill tool. So a safe-mode session's docs are files it reads (`TOOLS.md`, the craft files), never skills.
- **Permissions.** `--safe-mode` keeps the machine's permission settings: a `~/.claude/settings.json` allowing a bare `Bash` let the agent run any command, `node -e` reading `.env` included. The agent's flags pass `--setting-sources ""`, so no settings file (the machine's, the project's or one the agent writes) reaches it. With it, the vault's command, `ls` and Read in the workspace work; Read and `cat` of `.env`, a write to `scripts/` and any command off the allow list are refused.
- **Effort** is per launch: `--resume` takes the `--effort` it is given.
- **The system part** is recorded at a session's first request and sent as recorded on every resume, until a compaction.
- **The cache** `claude -p` writes is the 1-hour one (sub-agents write the 5-minute one).
- **The window.** The model holds 1M tokens (`modelUsage.contextWindow`). A session compacts where Claude Code does by itself (the factory sets no override; `calls.json` counts each compaction and its minutes); `/compact` works headless and leaves a `compact_boundary` event (trigger, tokens before and after).

The director session itself runs with the factory's own `.claude/` loaded (its skills and subagents), reads the factory and its state (never the studio's or the licence's key), writes only its job folder and the judge's look folders, and is refused what a builder is (lib/agentCommands.js agentDenied). A plan-limit or network wait always resumes it (`opus.runClaude`): the session is mid-work.

## State

Everything a run writes lives in `state/` (gitignored; `config.machine.stateDir` moves it, and a test run refuses the live one):

| Path | What it holds |
| --- | --- |
| `queue.json` | the ledger: every reel made, being made, waiting, posted or held, and every make that failed |
| `queue.json.bak` | a copy of the last ledger written, for a main file broken in place (`queue.json.corrupt-<time>` keeps the bad one); never put over one written after it (an edit by hand) |
| `queue.json.lock` | the ledger's lock, held for milliseconds by every read-and-write of `queue.json` and `shared.json`, so a `--hold` or `--release` beside a running post loses neither's change; one whose process is gone, or older than 30 s, is taken over |
| `factory.lock` | the single-factory lock: owner pid, label, heartbeat |
| `runs.jsonl`, `runs/<run>.jsonl` | the studio's run index (started by whom, its job, ended) and each run's event log (`lib/events.js`; a job keeps its own as `events.jsonl`), kept `keepDays.workspaces` days |
| `studio-queue.json`, `studio-stop.json`, `studio-settings.json` | a New reel the studio queued while the factory was busy; the Stop it asked a run for; the run mode, posting, the reports and the phone alerts (docs/STUDIO.md) |
| `makes/<id>/` | a make's request and the channel file it was made on (`lib/make.js`) |
| `tasks/<date>-<skill>-<id>/` | one skill session that is not a film (`node run.js --task`, the studio's research, the logins check): `task.md` (what it is asked), its answer, `director.jsonl` |
| `jobs/<date>-reel-<slug>-<id>/` | one reel: `brief.json`, `source.md`, the workspace (`agent-pdoom`), `storyboard.json`, `voice.json`, each gate's `verdict-<n>.json`, `failed.md`, `decisions/`, `events.jsonl`, `calls.jsonl`, `director.jsonl`, the reel |
| `reports/<run>.json`, `reports/runs/<run>.json`, `reports/outbox/` | each run's issue report and run report (`lib/debugReport.js`), sent or not; the reports a failed send left for the next run |
| `installed.json` | the day setup ran, for the run report's days to the first reel |
| `research.json`, `market.json` | the last research session (`running`, then `done`, or `skipped` with why) and what it proposed; the market evidence (docs/STUDIO.md) |
| `shelf-sheets/`, `shelf-motion/` | 16-frame sheets, 3-second hook strips and motion prints made for shelf films that have none committed |
| `kit-boards/` | every engine plate tiled into the kit boards (`lib/kits.js`), made again when a plate changes |
| `voice-cache/` | narration takes, cached by script |
| `library-view/<pid>/` | the library as a run froze it at its start (`library.freeze`): its notes copied, its media hard-linked; a view whose process is gone is removed by the next run |
| `library-quarantine/` | files an agent added to the library, moved aside |
| `library-downloads.json` | the library files this machine has: a store file's sha256, or the recipe that made it |
| `library-unavailable.json` | recipes whose source is gone, with why and when: passed over, tried again after a week; and films whose page asked for a sign-in (`blocked`): kept on the shelf, read through their studies, watched again after 12 hours |
| `posted/` | each posted reel's film, `<job>.mp4`, moved here when its job is lightened: the newest up to 1 GB (`cleanup.POSTED_CAP`), the oldest deleted past it |
| `vault-cache/` | the asset vault's files and thumbnails, fetched on first use; with the library store's own files it makes the one cache of `machine.cacheGB` |
| `film-view-queue.json`, `film-view.log` | the films whose frames wait to be watched in Claude in Chrome, and the background viewer's log |
| `recipe-work/` | a recipe's half-made download, kept so the next try goes on from it |
| `ig-debug/` | screenshots of the publisher's steps |
| `shared.json` | every Share click, written just before it is made and only ever added to: a reel whose Share was clicked is never posted again; an unreadable file stops posting |
| `voice-refusals.json` | narration refusals by cause, so the next run skips them too (a bad key 6 hours, an unusable model 24) |
| `instagram-token.json` | the refreshed Instagram API token (with `FACTORY_IG_GRAPH_TOKEN`) |
| `logs/factory.log` | the factory's log (rotated at 5 MB, 5 files) |

## The ledger

Each item in `state/queue.json` has a status:

```mermaid
stateDiagram-v2
    [*] --> rendered: made (waits for the owner's sign-off)
    [*] --> failed: the session ended with no finished reel (failed.md)
    rejected --> rendered: released by hand
    rendered --> sharing: just before the Share click
    sharing --> posted: Instagram confirms
    sharing --> rendered: no enabled Share (nothing went out)
    sharing --> unconfirmed: never confirmed
    unconfirmed --> posted: found live by the stats reader
    rendered --> publish_failed: 3 failures after the upload
    rendered --> rejected: held back (by the judge or by hand)
```

| Status | Meaning |
| --- | --- |
| `rendered` | made and waiting to be posted (`approval: "waiting"` until the owner signs it off) |
| `sharing` | marked just before the Share click, until Instagram confirms; back to `rendered` when no enabled Share was found (nothing went out); one a run left behind when it ended after the click is looked for on the account like `unconfirmed` once the click is 30 minutes old |
| `posted` | live on Instagram |
| `unconfirmed` | Share was clicked but never confirmed: it may be live, so it is never retried automatically, and it counts toward the cap and spacing |
| `publish_failed` | publishing failed 3 times after the file reached Instagram (a caption that could not be read back is not counted) |
| `failed` | the director session ended with no film and no held report (`error` says why) |
| `rejected` | held by hand (`heldBy: "owner"`, `node run.js --hold <id>`, or a sign-off sent back). Never posted automatically |

What a reel's entry keeps besides its status: its `key`, `id`, `format` and job folder (`dir`); the files that post (`upload`, `cover`); its `title` and `form`; the film gate's score (`send.final.score`); its sign-off (`approval`); and once posted its numbers (`stats`), `permalink`, `postedAt` and `shareClickedAt`.

The ledger is also the source of the daily cap and spacing. A ledger that cannot be read is restored from its copy (`queue.json.bak`, the last one written, so no `sharing` mark is lost) and the bad file is kept aside. One written after its copy (an edit by hand with a slip in it) is not: the copy would undo the edit, a hold among them. Then, as with no good copy, the factory stops instead of reading it as empty.
