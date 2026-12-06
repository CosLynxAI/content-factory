# Changelog

Each release is a tag in this repository; docs/UPDATING.md says how to move to one without losing your channel, keys or
reels.

## Unreleased (1.0.0)

### 2026-12-06: Free and open source

Content Factory is now free and open source under the MIT licence, at https://github.com/CosLynxAI/content-factory.

- Install with `git clone` and `npm run setup`, or the one-line installers at coslynx.com/install and install.ps1. Updates are
  `npm run update`, a git fetch and fast-forward that keeps your own edits.
- Setup gets a free install token (`FACTORY_STORE_KEY`) from coslynx.com. It opens the asset vault, with daily download
  limits, for every install.
- Library files (models, CC0 music, sound effects, repository bundles) download with no key from the public GitHub Release
  `library`. The craft cards, studies, shelf and prompts are plain files in the repository.
- Run reports are opt-in and off by default. They hold numbers made by code, never brand, channel, topic, captions, story,
  files, paths, accounts or e-mail, and are posted publicly as GitHub issues (label `run-report`).
- Gone: licence keys, prices, Vault Pro and the starter vault, install limits, the "own brands only" rule and its guard,
  the key watermark in each reel, review links (the zip review pack stays), release bundles, the owner's reports pull, and
  pack upload.
- The guide is free, and points to the repository.

### 2026-12-06

- No image models, ever. The `gen` verb is gone; every picture is real material or drawn in code, and voices are ElevenLabs
  or OpenRouter.
- Material is parts, not screenshots: scouts fetch the parts a scene is built from (a real person's photo cut out with
  `lift --point` or `--part x,y,w,h`, objects, grounds, the subject in use). A page or screenshot is on screen only when
  it is the news itself; facts are checked in Prep. A design board (Behance, Dribbble, Are.na, Pinterest, logged out)
  goes to out/design.md. `job status` prints the parts sheet and a PARTS warning.
- One world per film and one hero action: the story picks a place and its objects, and a new composed scene follows
  about every 2 seconds.
- The storyboard first, when you ask: New reel's **Storyboard first** box (or `node run.js --make --until board`) draws a
  black-and-white outline storyboard (`board --doodle`), puts it to you (`ask concepts`) and stops; `--resume <job>` builds
  the reel from the approved panels. A storyboard run is roughly 1.5 to 2 hours and a good share of a 5-hour plan window.
- Checks: the new film tell PICTURE-ALONE (one still picture alone over 2 seconds) and the workprint (`board --workprint`).
- New premium kits: charts, count, drawing, typecraft, dissolve and smear (`node run.js kits`); kits stay optional
  style examples.
- Claude in Chrome reads signed-in pages (only looks). For unattended runs set the extension to act without asking on all
  sites, or a per-site prompt waits for a click.

### 2026-12-02

- A film is made only by Prep, then Build. The make-film skill and everything only it used are gone: the render, edit,
  mix, sfx, captions, devices, packet, critique, look and hf verbs, the music verb's `edit`, the animatic, the mix's own
  reel (its CC0 bed, audibility pass and sound read), held.md and the critique, and the studio's cards for them. A job
  started on the old path is refused on resume: start it again.

### 2026-11-05

- One toggle per reel, **This reel is an ad** (New reel, `--make --ad`, `job new --ad`), decides its material and music. A
  reel that is no ad (the default) takes the best from anywhere: any public picture, video, film scene, sound or 3D model,
  and any music, a trending song's recording mixed in. An ad is licence-clean: openly licensed material, the CC0 tracks and
  your own, every claim held to its facts, the ads safe zone kept. The Web material and Trending track switches are gone.
- macOS and Linux installs: Claude Code comes from Homebrew's cask on macOS and from its own installer on Linux, and bun
  from its installer on Linux (never `npm -g`, which fails on a root-owned Node folder). yt-dlp and Demucs install with
  pip into your own folder past Homebrew's, Debian's, Ubuntu's and Arch's PEP 668 guard, after pip where the distribution
  lacks it. The factory finds `~/.local/bin` and `~/.bun/bin` itself. An ARM Linux is told Chrome's page.
- Renders: on macOS Metal, then the system's own GPU backend; with no GPU at all (a server, a VM) Chrome draws in
  software instead of having no WebGL.

### 2026-11-04

- The old scripted chain is deleted: the cycle and its commission, the storyboard segments, the J1-J4 judge seats, the
  hero and film stage, revise, cut-downs and language versions, the schedule and its wake, the topic bank, the stage
  bench and trial.
- One director session makes every reel: the make-film skill (`.agents/skills/make-film`) plus the toolbox verbs
  (`node run.js <verb>`), started by New reel or `node run.js --make`. Its checkpoints go through the `ask` verb, and
  `judge record` applies the gate (overall 8.5, ai_look 7) with no model call of its own. A film still under it after 2
  fix rounds is held with `held.md`.
- `--feedback`, `--cycle`, `--revise`, `--version`, `--cut`, `--from`, `--topic-bank` and `--story-coach` are gone.
- `node run.js sfx guide` prints the cue format and timing rules the old film prompt carried. The studio's post pack is
  Instagram only.

### 2026-10-30

- Every kept film is a draft the buyer owns, held ones too. The Final tab downloads the film, the film without burned
  captions, the captions as `.srt` and `.vtt`, the stems and the project. The project (`project.zip`) holds the code,
  plans, narration, music and material, so a posted film can be rendered again. The buyer's own footage is kept until the
  job is deleted. The Machine page's **Project files** caps a project (300 MB by default).
- **Review and revise** takes notes at a second (with a box on the frame) or on the whole film. It shows the director's
  options for a vague note, plays an earlier version beside the film and prints a change log: each note made, or
  declined and why. `node run.js --revise` rebuilds a gone workspace from the project.
- The board can change a line's words, its material, the narrator and the track. New words are gated again as the
  owner's own statement, spoken alone and laid in as that line's clip. An approved board stays on the page. The run line
  says when the next checkpoint is due.
- Share for review: a board or a film goes to named stakeholders as a link (coslynx.com) or a zip. Their notes come back
  into the notes with their names, and the checkpoint waits for the reviewers marked required.
- More than one brand in one studio: a switcher over `channels/<brand>.json`, with each brand's reels kept apart.
- A failed run keeps what it made so far.
- The board's redo note numbers lines from 1.
- New reel: the form puts the focus on its Brief and names each form with a line on what it makes. You can pick a
  narrator (or no voice) and a track by name (`--voice`, `--music` on the command line) and add your screen recordings.
  It checks each file as you choose it, and keeps what you typed when a start is refused. A copy with no channel yet
  makes its first reel from a brief, a page, footage or examples. A make that fails its pre-checks leaves a run with its
  reason on Home. A New reel after a stop is a new reel (Resume picks the stopped one up).
- A reel's page says what it was made without (a voice, a judge, a medium) and shows a film whole in its own frame. It
  uses plain words and no longer shows the job's slug. A held reel keeps its board's stills.
- Taste is the brand's own file. It offers the principle behind each of a board's notes, to keep or drop.

### 2026-10-29

- Nine forms, each with its own delivery: explainer, product, showreel, launch story, story, launch, brand film,
  testimonial and teaser each carry their length, frames, voice, sound and offer. A reel you ask for (New reel,
  `--make`) takes the form its brief picks, with a length and frames of its own; `channel.reelSeconds` is gone (a
  form's length, or the make's Length, sets it), and the channel's form is only what Autopilot makes.
- One film, every frame: a launch film, a brand film, a testimonial or a teaser is made at its master frame and then
  cut to the form's other frames as the same film (the story, cuts, timing and sound kept, the picture and type laid
  out again for the frame). The studio's Final tab plays each cut with its score; a cut never holds the reel.
- The creative brief: a make's objective, tone, what must be in the film (a logo, an address, a price, a date, a
  legal line) and what must not reach the director and the judges, and each must-have is looked for in the frames the
  render drew; one that never shows is a note.
- Type reads the same on every frame: sized in phone points of the frame's width, so a word on 16:9 is as legible as
  on 9:16, and 16:9 captions run one line.
- The story names the product's part (hero, guide, turn, proof or resolve), held to the roles its form allows.
- Joins are read more truly: a carried part that comes back larger or turned still counts as a carry, and the sound on a
  join is an effect's or the music's, never a word of the voice (it needs the local Demucs install; without it the
  sound on a join is not read).

### 2026-10-25

- Captions never cover the picture: in every frame (9:16, 3:4, 4:5, 16:9) the drawing, machine or chart a beat shows now
  fills the room between its header and the caption band, and only its ground runs on under the captions.
- The rest of the kits follow: maps, coverage cells, heat fields, steps, formulas, voice, app screens, the stage, page
  parts, collage, word plates, cel scenes and the meter's pictures all end their subject above the caption band at
  every frame, their ground running on under it.
- Machine labels: no two leader lines ever cross, even while parts move, and each ends on its own part.
- Anatomy's machines stand on a gridded bench mat that runs on to the card's foot, so the room under the captions is
  ground, never an empty card.
- Captions show a whole clause at a time, on up to two rows, so a still never shows a phrase cut in two.
- Anatomy's machines: a casing over working parts is drawn as glass round them (its body behind, its edges in front),
  so the parts inside keep their crisp edges instead of showing through a veil; a lever or pendulum that swings leaves
  a dashed ghost where it stood; the machine takes nearly all of the room's height; and a busy machine (many parts,
  pipes and spinning wheels) no longer fails to render.

### 2026-10-24

- Run reports: after every run your copy sends a report of its numbers, made by code with no Claude call: the outcome,
  the judges' scores and rounds, time per stage, Claude calls, tokens, cost and plan-limit waits, your studio choices and
  edits (which field changed, never your words), the kit and medium of each beat, the version, days to your first reel and
  reels a week; a posted reel's numbers follow later. It never holds your words, names, accounts, paths or system. The
  debug reports are now its issue reports and no longer name your system. One switch covers both: setup asks, and the
  studio's Machine page now has it. docs/SECURITY.md lists every field.

### 2026-10-23

- The topic scout can see what X and YouTube are talking about today, only when you switch on Reference films (studio,
  Posting and alerts; or `film.viewPlatforms`): the same scout call also takes a short, read-only look at X's and
  YouTube's own search and a video's transcript in your browser, and an X post it names is read through X's public embed.
  Off (the default), the scout is unchanged.
- Credits in the post: a reel's caption names its sources (the story's page or post, and the pages and posts it shows
  as commentary) and credits every CC BY photo, clip, 3D model and sound it uses by title, author and licence
  ("Photo: Tokyo Tower, Eckhard Pecher, CC BY 2.5"), above the hashtags, so the post-it-yourself pack carries them too.
  When they leave the caption too little room, the short form goes (each author and licence). The whole credits stay in
  `credits.txt`, now with the sounds and the music the mix played.
- ShareAlike material (CC BY-SA photos, clips, 3D models, sounds and README pictures) is refused by the media gate, as
  it would bind the reel's own licence. CC0, CC BY and the public domain are taken as before.
- AI labels: every reel file marks itself as AI-generated in its metadata, posting through your browser switches on
  Instagram's "Add AI label" where it is offered, and the post-it-yourself pack says to.
- Reference films on Instagram, X and YouTube are watched by your browser only when you switch it on (the studio's Posting
  and alerts, or `film.viewPlatforms`: those sites' terms limit automated access); until then the agents read our study
  of each. The prompt-motion.com films are watched on their own page, not at their video file.
- Update moves your copy to the newest release tag, never past it to the branch's tip, and an install that fails after
  the move puts the copy back on the version it had (its code, your edits and its packages). A studio started at login
  then starts again on the new version by itself; until a studio restarts, it refuses every call and says how.
- `npm run new-key` gives the studio a new key at once (every open tab, bookmark and media address stops working); media
  addresses expire after 12 hours, and the login item's log no longer holds the key. The studio's settings, `.env` and
  the key are readable by you only on macOS and Linux.
- On Windows a schedule that is on wakes a sleeping computer 3 minutes before each reel (a Task Scheduler task, no admin
  rights); macOS and Linux set no wake, and the schedule dialog says so.
- A posted reel's film is kept in `state/posted/`, the newest up to 1 GB, to post on another platform.
- The doctor and setup warn (never stop) on a missing Git or Git Bash, under 16 GB of memory, and an integrated or
  driverless GPU; setup's sign-in check asks with each model `config.js` names, and a run stops at once, with the fix,
  on a model your plan lacks.
- A research session never starts beside a reel, a post or an update; a Director checkpoint unanswered for 6 hours stops
  its run, so a scheduled reel or an update can go on.

### 2026-10-22

- The 3D model finder never takes an editorial-only or no-derivatives model, nor a branded one unless the reel is about
  that brand, and offers CC0 and CC BY models first.
- Debug reports: when a run fails, or passes something below its own bar (a treatment or its material kept below the
  gold reels past its cap, a film past its review passes, a reel the final judge holds, a post that failed), its
  debugging agent (one read-only Claude call, `models.debugReport`, Sonnet at medium) says why the factory let it happen
  and what to change. Scrubbed of every key, token, e-mail address, name and user folder, the report is kept in
  `state/reports/` and sent to coslynx.com with your licence key; setup asks once (Enter is yes), and the studio turns
  it off. docs/SECURITY.md says what is sent and what never is.
- A dropped network (a DNS outage, a reset connection) is waited out like a plan limit, up to 30 minutes, and then
  stops the run without costing the story an attempt; a run never starts a reel while a benchmark is running.
- Real footage may carry a whole reel: the writers are no longer held to about two web scenes, the material scout takes
  as many short clips as a line's edit wants, and a hard cut may take its own sound. The judges and writers count a
  gold reel as watched only when they opened its frames.
- The library comes from one place: the factory's backend (https://coslynx.com/api/library, opened by your licence key)
  serves what is ours or freely licensed. Other creators' reels (the gold reels and library films) ship as a link and
  our notes only: in the background, Claude in Chrome opens each one's public page in your own Chrome and takes the still
  frames the agents study, kept on your machine; until then the agents read the written study. Nothing of anyone
  else's is downloaded, and yt-dlp is gone. A source that has gone is passed over and tried again a week later;
  `npm run doctor` counts them.
- Licence-clean: no commercial recording is shipped, downloaded or mixed. A reel can be cut to a trending track's beat
  map and plays a CC0 bed at the same tempo; the track itself is added from Instagram's own music library when it posts
  (or named in the post-it-yourself pack). Web material comes only from sources whose licence lets a posted reel carry
  it (Unsplash, CC0/CC BY/CC BY-SA on Wikimedia Commons and Openverse, public-domain and government works, archive.org)
  and captures of the very page, post or product a reel is about. Credits are kept in the reel's log in the studio
  (`credits.txt`, the Mix tab), never in the caption or on screen. Reading searches and competitors' reels (`demand`)
  is off until you switch it on; posting through your browser stays off until you switch it on.

### 2026-10-21

- **Update** in the studio: Home shows **Update available (vX)** when a new version is out, and one click moves your copy
  to it (fast-forward only, `npm install` when the packages changed, then the library sync), never over your own edits;
  `npm run update` does the same in a terminal (docs/UPDATING.md).
- Your licence key (in the purchase email from Dodo Payments) is your key to the library store: `npm run setup` asks for
  it before the library downloads and checks it with Dodo, and `npm run doctor` checks it on its `licence key` line.

### 2026-10-20

- Posting is a switch in the studio (Home, Posting), off by default, in place of `FACTORY_IG_POST`. Off, each reel waits
  on its Final tab with its film and cover to download, its caption to copy and what the automatic post sets; **I posted
  it** records it as posted, so the cap, the spacing and the stats count it. Phone alerts moved from `.env` into the
  same dialog, optional. The studio has no web manifest any more: it is a page you bookmark. `node run.js --publish
  --chrome` posts through Claude in Chrome on your own Chrome, its Share held behind a caption check on a local gate.
- Daily with no terminal: the studio starts in the background when you log in (a LaunchAgent on macOS, a Task Scheduler
  task on Windows, a systemd user unit on Linux; offered once in `npm run setup` and switched in the schedule dialog) and
  starts again after a crash. A time the computer slept through is made up the same day; a run a plan limit stopped is
  tried once more that day; the computer stays awake while a reel is made; your phone hears what each scheduled reel
  came to. A scheduled reel posts while posting is on in the studio.
- The setup in the app: your channel walked question by question, with a live preview of what the prompts will read,
  saved through the doctor. An optional research step uses Claude in Chrome on your own browser, read only, to study your
  account, your competitors and where your audience talks; what it finds comes back as proposals you accept or not.
  **Research again** on the Channel page updates it later.
- macOS: Apple Silicon and Intel, Homebrew's `ffmpeg-full` (the doctor fails plain `ffmpeg`), `caffeinate` during a run,
  and the Mac's Chrome profile and Keychain kept from the agent. Intel Macs have no build of the subject finder, so the
  agent traces a photo's subject by hand there.
- A fresh copy ships with no channel: the studio's walk-through writes `channel.json`, and every other command stops
  with one line that sends you there. Nothing in the code or `config.js` names a channel, a person or a site; the
  topic sources (subreddits, feeds) start empty and the topic bank is each copy's own (`state/topics/bank.json`).
- A broken `channel.json` (empty, not JSON, unreadable, a wrong value, an over-long one) is named in one line by the
  doctor, by every command and on the studio's Machine page, with its fix; the studio still opens, and its save refuses
  a bad value and writes nothing.
- The music is 16 CC0 tracks, four per mood, and the sound effects are ones that may ship; every shipped file has its
  licence and credit (THIRD_PARTY.md, `library/licences/`). CC0 music may go on any account, ads included.
- The library store accepts a key: `FACTORY_STORE_KEY` in `.env` is sent with every download and checked by the doctor.
- New looks for the film agent: type set as monuments behind a lifted subject, ASCII art matched to a strong silhouette,
  six painted ink looks (watercolour, drybrush, linocut, riso, cyanotype, pen and wash), a paint wipe, a cast board set.
  Kits of one family are merged into the best of them. Each reel can get a design direction from designer sites, read
  in your own Chrome.
- Material: a company's logo from Wikimedia Commons with its licence, and a named person's own interview or talk frames.
- Covers and captions: the hook's landed still is the cover, made to read shrunk and blurred; the caption's first line adds
  what the cover does not say. A product reel opens on the old way's loose parts before any logo.
- Sound: a film can ask for silence: the music and effects drop out under a line that says a sound stops, the voice
  untouched. A plain cut on the beat stays bare.

### 2026-10-19

- The studio (`npm start`): a reel started, stopped and watched step by step; five checkpoints (the concepts, the treatment,
  a style board before the build and one on the first film, the post) in Co-pilot, Director or Autopilot; the reels as a gallery of their covers; timed notes on a
  film; the taste the style boards teach; a schedule (the days and a time a reel is queued on); the Channel page, which saves
  your channel to `channel.json` after the doctor checks every value; the Library (the shelf the film agent studies, the
  music and the sound effects, each playable); the Machine page (the doctor's checks). It wears the channel's name and
  accent, and sends phone alerts through your own ntfy topic or Telegram bot while a checkpoint waits.
- `npm run setup`: a clean machine to a passing doctor, one guided step at a time.
- `npm run doctor`: every tool, key, setting and the channel file checked, each failure with its fix.
- A plan limit is waited out (up to 6 hours): a call is asked again and the film agent's session resumes where it stopped.
- Review passes run only when something needs fixing; the agent renders previews and the final film once at full quality.
