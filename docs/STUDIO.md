# The studio

The studio is the factory's app. `npm start` (`node run.js --studio`) serves it on this machine and opens it in the browser. From it you start a reel, stop it and watch every step as it happens. It asks for your decision at the checkpoints the director sets. It writes only what you set in it: a checkpoint's decision, the run mode, the posting switch, phone alerts and the login item, your channel (`channel.json`), your taste rules, and the research you start.

```bash
npm start                                           # http://127.0.0.1:4848/#token=...  (npm start -- --port <n> for another port)
```

The address it prints ends in the app's key (`#token=...`). Keep it to yourself. The key is kept in `state/studio-key` across starts. `npm run new-key` makes a new one at once, and a studio already running reads it: every open tab, bookmark and media address then stops working, and `npm start` opens the studio with the new key. Media (a film, a still, a track) is served by addresses the API signs with the key. Each is good for 12 hours. The page asks for them again each hour, and an older one tells you to reload. The studio started at login writes its address to `state/logs/studio.log` without the key. Ctrl+C closes the app, and a reel being made keeps going. With start at login on ([Start at login](#start-at-login)), the studio always runs in the background and you never need `npm start`.

It takes port 4848, or the next free one up to 4857 when another program holds it. A second `npm start` finds the studio open on any of them and opens it in the browser. `--port <n>` takes that port only.

## What it shows

It looks like a web app, and nothing like the reels. On the left is a sidebar with the channel's name, the status, the doctor's last check as a small chip (all passed, warnings or what to fix, from `npm run doctor` or the Machine page; it opens the Machine page), **New reel** (and **Stop** while a run can be stopped), the pages (Home, Channel, Taste, Library, Machine) and the run mode. The run mode is labelled **How much it asks you**, with a line under it saying what the chosen mode does. The page sits beside the sidebar.

The wording is plain. Steps are named for what they do (Getting ready, Directing the film, Your script). The doctor's levels read Must fix, Advice, Info and OK.

The type is Inter, a plain UI face, with Geist Mono for code and file names. Both are OFL and served from `lib/studio/public/fonts/`, and the reels never use them. Colours, radii, spacing, type scale, shadows and motion are the design tokens in `lib/studio/public/tokens.css`, the same values as the site's own (its `app/globals.css`). The look follows the sales site's (coslynx.com) tiles: filled tiles on the ground with no outline and no shadow at rest, a darker fragment for fields and inner controls, one radius (8 px), one gap (8 px), and Inter at two weights with large titles.

Purple is the only colour. The selected item (the page in the sidebar, the run mode, a reel's tab, a setup step, a toggle) is violet-600. The open or live panel of a view (the run on Home, a checkpoint waiting for you, the Channel page's save bar) wears the site's purple mesh. Paper Shaders' MeshGradient draws it live on the GPU (`lib/studio/public/mesh.js` on the vendored `public/vendor/paper-shaders`, Apache-2.0). At most three run at once, they hold still when the system asks for reduced motion, and a CSS mesh sits under them. Status shows only as a small dot or a word. Primary buttons are solid ink (white on dark, black on light). The others are a soft tint.

Home opens on one board. The purple lead tile (the reel being made, else **New reel**) sits beside two glance tiles: Waiting for you and Posting to Instagram. Together they show what is running, what needs you and whether reels post. A reel's Steps tab opens on a bento of unequal tiles: the reel's film playing (muted, with a pause button; still when the system asks for reduced motion), the judge's score, what it recorded with its hours of work, the plan it used, the steps, and **Measured**: its work time, its share of the 5-hour plan window, its tokens and its cost at API prices beside what a reel takes.

A channel's colour never paints the studio. The channel's name comes from `channel.json` (`channel.name`). Its brand kit (`channel.brand`, empty in `config.js`'s template; the doctor checks both) is for the reels. The studio shows it only as the swatches, faces and logo where you edit it. The studio follows the system's light or dark theme, and the sidebar's theme button sets light, dark or the system's for this browser. At phone width the sidebar becomes a header over the page.

**The keyboard:** N starts a New reel; G then H, C, T, L or M opens Home, Channel, Taste, Library or Machine; the arrow keys move the run mode and a reel's parts once one is focused; ? lists them all. None fires while you type in a field.

### Home

- **The lead tile** shows the run going on:
  - its title and the step it is on (Idea, Story, Material, Voice in Prep; Look, Film, Sound, Done in Build);
  - its work so far and about how much is left (see [Estimates and timings](#estimates-and-timings)), and the plan window it used against what a reel takes;
  - its bar (its work against the longest reel so far), its film once there is one, and **Watch it being made**.

  A checkpoint waiting for you sits under the board. With no run, the tile offers **New reel** (on a phone the header's New reel then steps aside), with one line on the last reel: its title, what it came to (or the step it stopped at) and its score.
- **The glance tiles:**
  - **Waiting for you**: how many, and of what kind (a choice in the reel being made, held below the bar, ready to post, waiting for sign-off). **Review** scrolls to them.
  - **Posting to Instagram**: on or off, and what that means: a reel ready to post goes out with **Post now** on its page. **Change** opens Posting and alerts.
- **Above the board**, while there is one:
  - **Not set up**: no `channel.json` yet, with **Set up my channel**.
  - **Not ready**: each setting that stops a run before it starts (the doctor's FAILs of `config.js`, `channel.json` and `.env`, `GET /api/state`'s `blocked`), with its fix and the way to it. New reel then says why it cannot start and does not start. The studio refuses to start or queue one meanwhile (`POST /api/reel` answers 409 with each reason).
  - **Update available (vX)** when a newer version is out, with **Update**, which runs `npm run update`, a git pull ([SETUP.md](SETUP.md#updating); `GET`/`POST /api/update`, `lib/update.js`).
  - Once a new version is on disk, the studio answers every call 503 with how to start it again. So it never mixes its loaded code with the new files. The login item's studio exits and starts again on the new version by itself.
  - An unreadable `channel.json` is said once, as the cause.
- **Waiting for you** lists:
  - a choice or a step the reel being made waits for;
  - the factory busy;
  - the reels held (by the film gate or you), or made and waiting for your sign-off or for posting.

  Each says what it means in plain words (held under the bar, ready to post, not confirmed by Instagram), with the judge's own reason under it. **Review** opens a held reel on its Final tab. A plain rejection waits for nothing and is not listed.
- **Your reels** is the ledger's last 12, with how many were posted beside it. It is a gallery of their covers, each with its status, score and length. Hovering one plays it, muted. A reel whose job folder is gone shows as such and opens nothing.
- **Run history**, folded under them, lists the recent runs.
- **Home's last reel** (under New reel) shows its reel and what it came to. Or it shows where it stopped and why, in the run's own words. A make the pre-checks refuse (an app that does not answer, a key missing) leaves its reason here and in the run's log. Home is never silent about it.

### The run view

A run, or any reel from the ledger, opens on:

- its title and status;
- the scorecard (lib/scorecard.js). It shows each class of the bar as a stage measured it, held to its band: green, amber or red. A red class is the page's first line, above any checkpoint. Steps shows the whole card, red first;
- for a made reel, what it came to and what you can do, with the way to that tab:
  - held under the bar: it is a draft you own, so Final has its download, its review and the way to post it yourself;
  - ready: posted with **Post now** on its Final tab, or by you;
  - not confirmed;
  - failed: Steps shows where.

Then its tabs, each filled in live:

- **Making** (a director's reel opens on it): the film as it is made, refreshed every few seconds while it runs.
  - The film's steps, the one it is on lit.
  - The stage: the newest picture or clip the director brought in or made, the film once it is cut; pick any thumb on
    the desk beside it to look at it. The desk is grouped by beat (the beats whose briefs name a piece), and each piece
    says what it is: your footage or example, a page capture and its site, a beat's still.
  - The storyboard: a card a beat (a make that ends at its board shows its black-and-white panels here), with its time, its line, its newest still and whether it is planned, building or
    built.
  - The director's words (`<job>/director.jsonl`), its tool calls folded between them, and your notes where it read
    them. Write a note, on the whole film or one beat: the director reads it at its next step, in seconds,
    and the builder on that beat at its own; a render running finishes first. A note that names a beat opens a fix round on it; one that names none opens one round for any beat. It wins like your ask, and the director answers in a line (`POST /api/director-note`).
  - Under it: the ask and the judge's verdict.
- **Steps**: every step with its state and time, under the bento;
- **Voice & music**: the voice (playable) and the music;
- **Mix**: the mixed reel, its cover and caption (the director writes the caption on the post skill, and `node run.js caption` checks and keeps it);
- **Final**: your notes on the film (C4), the post (a reel the factory parked to free disk says so under Recorded: re-rendering it needs its project archive restored, posting is unaffected), **Post now**, the downloads, **Post it yourself** and **Share for review**.

A reel made before the event log shows what its folder holds.

## Checkpoints and the run mode

**The storyboard checkpoint.** A make asked to end at its board (New reel's **Storyboard first** box, `node run.js --make --until board`, or `"until": "board"` in the make request) ends after Build draws a black-and-white outline storyboard: a direction card plus one panel per scene with its move, type, ground, cut and sound. Build fixes bare, repeated, stacked and slow frames before showing it. The board comes to you as the direction checkpoint (C1, **Make this direction?**) on the reel's page, and the make stops there. Approving it and **Resume now** (or `node run.js --resume <job>`) go on to the reel, with the approved panels in each beat's brief. A board run takes roughly 1.5 to 2 hours, a good share of a five-hour plan window; a full reel takes more.

The director session asks you at its checkpoints with the toolbox's `ask` verb (`node run.js ask <concepts | treatment | film> --question "<text>" --choices "<a>|<b>" --fallback <choice>`, TOOLS.md). Each is a step on the reel's page: C1 your pick of direction, C2 your script, C4 your notes on the film. Prep asks one, `ask concepts`: the story and its script. The question is the director's own, the choices are the ones it offers, and the fallback is its pick.

The mode switch in the sidebar (Co-pilot, Director, Autopilot) sets how a run started from the app goes (`state/studio-settings.json`):

| Mode | At C1, C2 and C4 |
| --- | --- |
| **Co-pilot** (default) | waits 20 minutes for your answer, then takes the director's pick |
| **Director** | waits until you answer |
| **Autopilot** | never waits: the director's pick |

In every mode a finished film waits for your sign-off (**Approve** on Waiting for you) and is never posted by the run that made it (`lib/directorSession.js` settle).

Director waits 6 hours at most at a checkpoint (`DIRECTOR_WAIT_MS`, `lib/checkpoints.js`). The run holds the factory meanwhile. So with no answer by then it stops, says why on its step and on your phone, and frees the factory for an update. It writes no decision: start the reel again when you can answer.

**Answering.** A waiting checkpoint shows the director's question, its choices (the director's pick marked) and a box for your note. A choice that asks for a change (`again` at C1, `fix` at C4, `change`) needs your note, which the director reads and acts on. The decision goes to `<job>/decisions/<wait>.json`, and the `ask` verb prints it back to the session.

**Taste.** The **Taste** page lists the taste rules this copy keeps (`state/taste/<channel id>.json`, `lib/taste.js`), each on or off, or deleted, and any suggested principle, with **Keep** or **Drop**. When a reel starts, its enabled rules are copied into that job (`references/taste.md`) and its director folds them into the shared brief, so a change applies to the next reel, never one already started. A rule every reel of the channel must keep, whoever makes it, goes in the channel's house rules (the Channel page), which bind each reel.

**How a waiting checkpoint reaches you.** It shows as **Waiting for you** on Home and above the run's tabs, with its choices and its countdown. It also shows:

- as a desktop notification while the app's tab is open (allowed on your first click of New reel or the mode);
- on your phone, when you name your own ntfy topic or Telegram bot ([Posting](#posting)). The alert says what waits and its minutes, nothing of the reel.

The run writes a `wait` line with the wait's own id (`wait`, like `film-1a2b3c4d5e6f`) and waits for `<job>/decisions/<wait>.json`. Your click writes it, or the run does when the time is up. The file is created once, so the first decision for that wait stands. A checkpoint asked again (the director asking after your note, or a reel started again) is a new wait with a new id: a click from a tab still showing the earlier one is turned away (409), and the page shows the wait open now. The app shows the decision afterwards, read-only.

- The time a checkpoint waits counts toward no budget.
- Stop ends the run at a waiting checkpoint: the wait is recorded as `stopped`, nothing is chosen (never an approval), and the reel started again asks you again. Director's time out does the same, recorded as `timeout`.
- Holding a reel in the studio is the same hold as `node run.js --hold`, and `--release` frees it.
- Runs from the command line and a host pipeline's runs are always Autopilot.

## The channel

The **Channel** page is the channel the reels are made for. It holds:

- its name (the studio wears it) and brand kit (the reels wear it: colours, faces, logo, read from your site or uploaded);
- its topic, form, reel length, frame and the platforms it is made for;
- each audience with its share and sources;
- the brand brief, and the persona (the director's point of view, never a character on screen);
- the house rules: a recurring character, kits, kinds of reel, a theme and rules every reel keeps;
- the caption's site line and offer, the brand's accounts and the topic sources;
- as JSON, the subject block and the product.

**Save the channel** checks every value with the doctor's own rules. It saves only what differs from `config.js` to `channel.json` (CONFIGURATION.md, channel). Nothing is written while the doctor fails a value, and the page lists what it failed. The next run reads it. A run already going keeps the channel it started with.

A `channel.json` you edit by hand while the studio is open is read again on the studio's next call. So the page, Home's **Not ready** and the Machine page show it as it is. A save from a page opened before the file changed (another tab's save, or your hand edit) is refused with nothing written. Open the Channel page again to see the file as it is now.

The page also holds each audience's profile and awareness stage, the research ([the setup](#the-setup)) and **Walk me through it**, which opens the setup again (the agent's way or question by question).

Its parts (Name and topic, Brand kit, Reels, Audiences, Point of view, Brand brief, Captions, Your accounts, Research, Where your audience talks, Advanced) sit next to an index that scrolls to each. Each audience is folded to its name, share and who until opened. The subject and the product, as JSON, are folded under Advanced. The page names no file. It says Saved, Not saved yet, or that the saved channel cannot be read.

## The library

The **Library** page shows what the factory works from. It is read only, one part at a time as tabs (Films, Music, Sound effects, each with its count):

- the films the film agent studies before it builds, each with a sheet of its frames and the device it teaches;
- the music, with each track's tempo and length (filtered by mood);
- the sound effects.

A track or an effect the library store has downloaded plays on the page. To add music, put `Title - Artist.mp3` in a mood folder of `library/music` and run `npm run library`.

## The machine

The **Machine** page runs the doctor's checks (`npm run doctor`). They are read only and safe while a reel is made. They take about a minute, in a process of their own, so every other page keeps answering meanwhile. They cover every tool, key and setting, the channel file, the library, the disk and Chrome.

The page opens on the answer: Ready to make reels, or how many to fix before a reel can start. Then come each Must fix and Advice with its fix, the facts (Info), and the checks that passed, folded. **Check again** runs them again after a fix.

**One-click fixes.** A line one command fixes has a button for it, next to the command it runs (`lib/setup.js` `fixFor`, the same commands `npm run setup` offers):

- **Install** for ffmpeg, bun, Google Chrome, Claude Code, Node.js, Git, yt-dlp and Demucs, and on Windows the Visual C++ runtime (winget on Windows, Homebrew on macOS, apt, dnf or pacman on Linux: [SETUP.md](SETUP.md#on-linux));
- **Let PowerShell run npm and claude (your user only)** on Windows, where the script policy blocks them;
- **Install the engine's packages** (`npm run engine:install`);
- **Download the library's core pack** (`node run.js --sync-library`);
- **Restore the engine's fonts** (`git checkout -- engine/fonts`).

`POST /api/install` runs it from the factory folder, one at a time and never next to a run (a reel waits for it, as for an update). The line shows its last output as it comes (`GET /api/install`). It ends with the page checked again, or with what it printed and the command to run yourself. The new tool is put on the studio's PATH, so no restart is needed. Where nothing can run it here (Homebrew missing on macOS, Chrome on Arch, a Linux password prompt with no desktop dialog), the line says how instead. The setup's **This computer** step shows the same lines for the tools alone.

**Your logins**, under them, is the last login check, site by site: Instagram as the brand account, TikTok, X, Pinterest, Google Search Console. Each reads Logged in, Logged out with what a login gives, or Not connected when no browser answers. **Check my logins** (`POST /api/logins`) is one read-only session on the onboard skill's logins check, in your own Chrome, of a few minutes. It shows its progress and goes on while you use other pages. A second press joins the check already running. The setup's Claude in Chrome step has the same card.

**Reel quality**, under the checks, holds the switches that decide what the factory may fetch and study. What material and music a reel takes is no switch here: it is New reel's **This reel is an ad** (CONFIGURATION.md, the reel-quality switches). Each has its one plain line (the same as setup's step 6b). Each is on by default because each makes better reels, and each is yours to turn off (`state/studio-settings.json`; the doctor's `reel quality` line names any that are off):

| Switch | On (the default) | Off |
| --- | --- | --- |
| Download reference films for study | the library's reference films are downloaded to this computer, so the agents study their whole motion and sound | still frames read from each film's public page in your browser |
| Research and viewing on Instagram, X and YouTube | your browser opens the reference films there, as your own logged-in account | the agents read our written study of those films |
| AI mark and Instagram's AI label | every reel file carries an AI-generated mark, and posting switches on Instagram's AI label | neither, except a reel with a generated voice: posting still turns its label on |
| Research starts by itself | a month-old research runs again by itself | Home offers it as one click |

The card also asks your Instagram account's type: business, creator or personal. Until you say, the login check reads it from the profile. A business account gets only Meta's royalty-free music, so its reels never carry a trending track. The card says so and how to switch the account to creator.

The logged-in research (the week's trends, the questions and competitors' reels, on by default) is a source on the Channel page's Sources. Every one of these acts on this computer and in your own browser, as you. What you leave on, and what you post, is yours to answer for ([LICENSE](../LICENSE), sections 2, 6 and 7).

**Claude: your plan or an API key**, after it, is how the factory's Claude sessions sign in. The factory makes no model call of its own: every session is an agent on one of its skills.

- **Run on my Anthropic API key** off (the default) runs every call on your Claude plan. On, every call runs on `ANTHROPIC_API_KEY` from `.env`.
- **Past a plan limit, USD a day** is for the plan. Above 0, a run that a plan limit stops goes on on the key, up to that much a day, instead of waiting. 0 waits.
- **Save** keeps both (`claude` and `keyUsdDay`, `POST /api/settings`) and checks the page again. The doctor's `Claude plan or key` line says which is on and whether Anthropic takes the key. It never shows the key.
- The page never takes the key itself. It lives in `.env` (`npm run setup` asks for it).
- A key is paid from the Console's own credits. A Max or Team plan's monthly API credits do not pay for Claude Code ([CONFIGURATION.md](CONFIGURATION.md#claude-your-plan-or-an-api-key)).

## Start at login

**Start the studio when I log in** (Home's **Posting and alerts** dialog, or `npm run setup`'s last question) sets a login item. It starts the studio in the background, with no terminal and no browser tab (`node run.js --studio --background`, its output in `state/logs/studio.log`), and starts it again after a crash. A reel it started goes on through that.

Each system gets its own kind of item, set for this user only (no admin rights) and removed without a trace (`lib/autostart.js`):

| System | The login item | After a crash |
| --- | --- | --- |
| macOS | a LaunchAgent, `~/Library/LaunchAgents/content-factory.studio.plist` (`launchctl bootstrap gui/<uid>`) | `KeepAlive` on a failed exit, 30 s later |
| Windows | a Task Scheduler task at your logon, "Content Factory Studio", running `state/autostart/studio.cmd` under `conhost --headless` (no window, no VBScript) | the `.cmd` starts it again 30 s later (Task Scheduler restarts only a task that fails to start) |
| Linux | a systemd user unit, `~/.config/systemd/user/content-factory.studio.service` | `Restart=on-failure`, 30 s later |

Turned off in the studio, the item goes, and the studio you are on keeps running until you log out. With the studio already open (`npm start` in a terminal), a second start opens it in the browser instead and ends.

## Posting

Home's **Posting to Instagram** tile (its **Change**) is the posting switch. It is kept in `state/studio-settings.json` next to the run mode.

**Off (the default).** Nothing is posted for you and no browser is opened. A posting run (`--publish`) posts nothing, and each reel made waits for you. `node run.js --publish --dry` rehearses a post up to the caption check, with Share never pressed.

**Post it yourself.** The reel's **Final** tab (where Waiting for you opens it) shows **Post it yourself**. With posting on, it is the fallback when the automatic post cannot run. It gives you:

- the film, the film with a CC0 bed in a trending recording's place (for every platform but Instagram) and the cover to download;
- the caption to copy in one click (its hashtags are its last line);
- what the automatic post sets: the account, Reel, the Original 9:16 crop, the cover, Share to feed on.

Post it from the Instagram app or the website. The factory posts to Instagram only, and an Instagram track is for Instagram alone: anywhere else, post the film with its music bed. Then press **I posted it**. You can add the post's link, and the stats then find it by that.

The reel is then `posted` in the ledger, the same as an automatic post (`postedBy: "hand"`, its Share recorded in `state/shared.json`). The cap, the spacing and the stats count it. It is never posted again, and a run waiting at its post goes on. A reel waiting for its sign-off, or sent back, offers none of this.

**On.** **Post now** and `node run.js --publish` post, within the cap, the spacing and the posting hours. A New reel waits, ready, for Post now; it posts by itself only on Autopilot with posting on, once you have rated a reel of the channel 7 or more. Home's Posting tile says so.

**Post now**, on the Final tab, posts one reel at once. It runs `node run.js --publish --id <its ledger key>` in its own process: the same publishNow, with every gate it keeps (the cap, the spacing, the posting hours, the gate's GO, the ledger's lock, a Share never pressed twice). It is on only when all of these hold:

- the reel is finished (its reel and caption; the judges' scores are shown, never a hold), and you did not send it back (the press is your sign-off);
- it is not held, and its Share was never pressed (not posted, sharing or unconfirmed);
- its files are kept;
- posting is on and the channel's Instagram handle is set;
- the factory is not busy (one post at a time).

When it is off, it says why (the server's `postNow`: the daily cap, the spacing, posting off or not set up, held, sent back). The server refuses a press for the same reasons.

**How a post runs.** Every post goes through Claude in Chrome on your own Chrome (`lib/instagramChrome.js`), with the Instagram login it already has. That session is the one Claude in Chrome session allowed to act, and its steps are the post skill's section Post the reel.

- It gets only the tools posting needs. The upload reads only a folder holding copies of the reel and its cover.
- It goes to `www.instagram.com` only.
- It presses Share only after a gate on `127.0.0.1` has checked the caption Instagram will post and recorded the click in the ledger first.
- After the gate's GO, a reel Instagram did not confirm is `unconfirmed`. It is never posted again by itself.

The switch turns on only once the channel names its Instagram handle (`channel.accounts.instagram`, the Channel page's accounts). The doctor's `posting` line FAILs when posting is on and the handle was removed since.

The Machine page's **Reel quality** card holds the six reel-quality switches, each on by default with its one line, and your Instagram account's type (docs/CONFIGURATION.md, The reel-quality switches). On a business account it says what the account loses (trending audio) and how to switch to a creator account.

**Phone alerts.** The same dialog (**Posting and alerts**) takes the optional phone alerts, and the login item ([Start at login](#start-at-login)). They stay off until you fill one in, and they are never a setup step.

- Use your own ntfy topic (a long random name on ntfy.sh, or your server's https address), a Telegram bot's token and the chat it writes to, or both. They are kept in `state/studio-settings.json`.
- An alert says what waits and its minutes. It never says the reel's title or text, because anyone who knows a topic's name can read it.
- A topic that is neither a name nor an https address, or a bot without its chat, is refused when you save.
- The topic and the bot's token are secrets, so the page is never sent them. One that is set shows as set. Left empty, it stays as saved. **Remove** clears it.

## The plan-limit pause

A run that Claude's plan stopped (a plan limit, Claude unavailable) says so on its step, with the time the limit resets when the error says it.

- A run first waits out a plan limit by itself for up to 6 hours, and the director session goes on where it was (`lib/opus.js`). Or it goes on on your API key, when the Machine page gives it a daily cap.
- While it waits (or waits for the network), its step shows **Waiting: waiting for the plan limit until 15:42**. Your phone hears it once, when you set an alert.

## Review and share

A kept film is a draft you own, and a held reel too. You can always take it further.

- **Download** (Final, every kept reel). You get:
  - the film, the film without burned captions (`master-clean.mp4`) and the film without its music bed;
  - the cover and the caption;
  - the captions as `.srt` and `.vtt` (made from the pages the mix burned);
  - the voice, music and effects as mixed (`stems/`);
  - the **project** (`project.zip`): the film's code, HyperFrames beats, plan, look, cues, target, narration, music and the material originals with their licences. The film can be built again from it.

  **Make the project file** builds it for a film made before it was kept. **Delete this job** removes the folder, your own footage included. Your footage stays whole until then. A posted film keeps its project and captions. The Machine page's **Project files** sets the most a project may hold (300 MB by default; 0 keeps none). Over that, the biggest material files are left out first, and the project's README says which.
- **Share for review** (the film) is for the named people who must see it, without the studio.
  - Name each reviewer and role, and mark who **must approve**.
  - It makes a zip. It holds the files and a page that plays them and saves their notes as a file. You send it yourself, then **import** the notes back.
  - The pack holds light copies only: a 720 px film, its cover as a jpg, its caption and a manifest. Never the master, a path, your files or a key.
  - Their notes and decisions come back, attributed, on the reel's page once you import them.
  - The checkpoint waits for the required reviewers. Your **Approve** asks before going on without them. When they have all approved, the run goes on by itself (`by: stakeholders`).
  - Withdraw forgets the pack.
- **More than one brand** (Channel, **Your brands**). The current channel is `channel.json`. The others are parked in `channels/<brand>.json`.
  - **Switch to this brand** parks the current one and brings the other, with its own format and topics.
  - **Add another brand** parks the current one and starts the onboarding.
  - Each reel records the brand it was made for, and the studio lists the current brand's.
  - A switch waits while a reel is being made.

## A run in its own process

**New reel** starts `node run.js --make --request <file>` detached from the app ([Making the video you ask for](#making-the-video-you-ask-for)). Closing the browser or the app never stops it. The app finds it again when it opens (`state/runs.jsonl`, the run's own log, and the factory lock).

- A New reel pressed while another run (a host pipeline's too) holds the factory lock is queued (`state/studio-queue.json`). It starts once the factory is free, while the app is open.
- One reel waits at a time. New reel is off while one does (Stop cancels it).
- **Stop** is in the sidebar while a run the app can stop is going, or a reel is queued (and beside the reel being made on Home). It asks you first, then reads **Stopping…** until the run ends. Then it asks the run to stop (`state/studio-stop.json`, read by the run every 2 s). It ends the run at its next step, as Ctrl+C does in its terminal; a film's director session is paused by it, not ended.
- A make reads the stop too while it sets its channel up. Stopped then, nothing is run. Once its director session has started, the Stop pauses the reel: everything made so far is kept, and **Resume now** (in Waiting for you on Home, at the top of its page and on Final) goes on from there in a fresh director session (`node run.js --resume <job>`).
- A host pipeline's run is stopped where it runs.
- A New reel posts by itself only on Autopilot with posting on, once you have rated a reel of the channel 7 or more ([Posting](#posting)).

**A run that died.** A run whose process ends without its last line (the computer turned off, the process killed) shows **Stopped without an end** in Home's Run history. Its view keeps what its job folder holds.

A run that stopped or failed shows on its page the step it ended on and why (the step's own error). New reel starts it again from the start. A reel running when the plan window is nearly used up (`budgets.windowStop`) is paused the same way and goes on by itself once the window resets; its page says when.

## The event log

Every step of a run appends one JSON line, `{ t, step, kind, ... }`.

- `kind` is one of:
  - `start`;
  - `done` (with `ms`);
  - `note`, what the studio shows (the brief, a judge's verdict). A note carrying `degraded: { what, why }` is a path that lost a stage, a judge or a medium. The reel's page lists each as **Made without**, and a bug report sends it as a warning;
  - `wait`;
  - `error`;
  - `file`, a file the step wrote, its path from the job folder.
- `step` is one of `preflight`, `director` (the director session), `C1`, `C2` and `C4` (its checkpoints), `post`, or `run` for the run's own start and end.

| File | Holds |
| --- | --- |
| `state/runs.jsonl` | every run: started (by `app` or `cli`, its pid), its job, ended |
| `state/runs/<run>.jsonl` | the run's lines, tailed live by the app |
| `<job>/events.jsonl` | the reel's lines (the run's lines before its job first); kept after the post |
| `state/studio-settings.json` | the run mode (`copilot`, `director`, `autopilot`), posting (`post`), the run and issue reports (`reports`, the Machine page's switch) and the phone alerts |
| `state/research.json` | the last research session: your inputs for it, `running` while the agent works, then `done` (what it found) or `skipped` (with why), its proposals for the channel waiting until you accept some of them into `channel.json` (or the setup fills them in) |
| `state/market.json` | the market evidence each make's director gets the newest of (`references/market.md`): the competitors, their outlier posts (with what their comments say), their ads, the formats, the market map, where the audience talks and what it says, the trends a reel could ride and the questions the audience asks, merged and dated by each research |
| `state/taste/<channel>.json` | the owner's taste rules, each on or off |
| `<job>/decisions/<wait>.json` | a wait's decision (the wait's id is its checkpoint and a tag): the choice of those the director offered, your note, and who made it (`owner`, `stakeholders`, `timeout`; a stop, `stopped`, and Director's time out carry no choice); `approval.json` is the sign-off (approve or send back, with your note) |

Writing is best-effort. An error is logged once and the run goes on.

## The setup

This is the onboarding, in the app. With no `channel.json` yet, Home opens it by itself once in a browser and offers it after that. The Channel page's **Walk me through it** opens it any time.

- It walks the questions below one step at a time, in plain words and six short parts: The basics, Your audience, Your subject, Your voice, Accounts and research, This computer, then Save.
- A bar shows how far it has come, and the optional steps are marked.
- Each step is filled with what `config.js` (or `channel.json`) holds now, and each can be skipped (**Skip** puts the step back as it was).
- Under each step, folded until you open it, **Preview: how the factory names your channel** shows, live, the line the factory gives its agents about the channel. The factory's own code builds it (`POST /api/channel/preview`), with the draft in place of the channel for that call only. It is asked only while the preview is open.
- The last step saves through the Channel page's own save. The doctor checks every value, and nothing is written while one fails. Each problem is listed with its fix and a button to its step.

It starts on a choice of two ways in.

**Let the agent set it up** (recommended) asks, on one page, only what research cannot know:

- what the channel is about;
- its name and colour;
- the brand's handles;
- the competitors and places you already know (optional);
- if you sell something, what, and any comment offer. A story reel's own stories stay yours too, on the Your stories step.

**Start the research** runs the research below as a setup (`POST /api/research` with `setup: true`).

- The agent on the research skill's setup section (Set up the channel) also proposes every other answer: the audiences with their shares, who they are, whether they are insiders and each audience in its own words; the subject; the sources; the kind of reel (never a story or launch story) and its length; the brief, the point of view and its hook style; the captions' closing line.
- Each comes with one line of why, and is checked at the trust boundary like the rest (`setupOf`).
- The page shows the research while it runs (`GET /api/research`: running with the session's last lines, as the Making tab shows a film's, then done, or skipped with why). The draft is kept in this browser, so you can leave and come back.

When it is done, its answers are laid on the draft (`POST /api/research/fill`, `fill` in `lib/research.js`).

- A part goes in only while the doctor's rules pass it. Otherwise the draft's own stays.
- The audiences and the subject get a starting answer from the topic where research gave none.
- Nothing is written yet.
- The steps then open on the first part it filled. Each filled part says **Filled by the agent** with its why, and has a violet dot next to it in the steps. The Save step lists them all. You change anything you like before **Save the channel**.

Sometimes the research cannot run: the session ends on an error or records no answer, or the studio was closed while it researched. Then the page says so in plain words and offers **Fill with starting answers** (the same fill with no research), **Answer every question myself** or **Try again**. **Answer every question myself** is the walk below.

| Step | The question | Field |
| --- | --- | --- |
| About | What is the channel or brand about? | `channel.topic` |
| Name | Its name | `channel.name` |
| Brand kit | Its colours, faces and logo, read from its site or from a Figma file (its link, with your own `FIGMA_TOKEN` in `.env`: it is refused with how to make one when there is none) or uploaded (fonts, SVG and PNG logos, WebP and HEIC pictures, a PDF guide whose words are read, a GLB, FBX or USDZ model, a STEP or IGES file made a GLB by FreeCAD when the computer has it, a Lottie or Rive file, a clip, a ProRes 4444 or WebM clip with its alpha kept) and edited | `channel.brand`, the files in `brand/` |
| Kind of reel | What kind of reel: one of the nine forms (an explainer, a product reel, a showreel, a launch story, your own stories, a launch film, a brand film, a customer story or a teaser)? | `channel.form` (an audience may name its own `form` on the Channel page) |
| Length | How long should a reel run, in which frame (9:16, 3:4, 4:5 or 16:9), and for which platforms (Instagram, TikTok, YouTube, X, LinkedIn)? | the form's `seconds` (a make's own in New reel), `channel.frame` (a make runs on its form's master frame), `channel.platforms` |
| Audiences | Who is it for (one to four audiences, each with its share)? | `channel.audiences[].key`, `share`, `who`, `insider` |
| Subject | What may a reel be about, what is close but off subject, the kinds of topic, the viewer's own world and what is at stake for them? | `channel.subject.scope`, `nearMisses`, `classes`, `viewerWorld`, `stakes` |
| Product | Its name, address, logo, pages and release feeds (only for the product and launch-story forms) | `channel.product` |
| Your stories | The folder of your own true stories (only for the story form) | `channel.stories` |
| Brand brief | Tone, words to use and avoid, colours and type, topics never covered, the call to action | `channel.brief` |
| What the reels are for | trust, reach or both | `channel.goal` |
| Series format | what every reel of the channel holds (`channel.format`, STD-14): its faces, captions, emphasis move, accent and neutrals, grade, opener, sound set and joins, and the fixed parts (code components in `brand/format/`); proposed from the brand kit when it is captured, then yours to write, edit or reset; every new reel stages its parts and the director reads it. The look checks and the novelty rules never count it as a repeat | `channel.format` |
| Brand story | who your customer is and what they want, what stands in their way and the feeling under it, what the brand stands for in one sentence, up to 5 proof points in your own words, why it exists, the customer before and after, the words you use and leave out (the research drafts it from your own pages; every one optional) | `channel.story` |
| Point of view | What is the channel for, what does it believe that others don't, which pain of the audience does it keep coming back to, what limit does it admit, what does it stand against with its audience, how do its hooks open (its hook style), and the hills it will die on (each with why it is asked, every one optional) | `channel.persona` |
| House rules | Anything every reel must have: a recurring character (its picture, cut out of its background once, or a description, which the reels then draw in code) and where it appears, the kits every reel uses or the only ones allowed, the kinds of reel allowed, a theme every story lives in and other rules; you are responsible for the rights to a character you upload (optional) | `channel.house` |
| Captions | A line the caption may end with, and a comment offer | `channel.site`, `channel.offer` |
| Your accounts | The brand's own handle on Instagram, TikTok, YouTube, X and LinkedIn; stay logged in to them in your normal Chrome | `channel.accounts` |
| Research | Research your account and your market (optional, below) | the market evidence (`state/market.json`), and its proposals for the fields here: the brief, the point of view and the hook style among them |
| In their words | Each audience's life, problem, what they tried, objections and desires, and how aware they are | `channel.audiences[].profile`, `awarenessStage` |
| Sources | The public feeds and subreddits of the competitors and the market | `channel.audiences[].feeds`, `subreddits`; `topics.feeds`, `topics.subreddits` |
| Claude in Chrome | Is it connected, and are you logged in? | **Check my logins** (the Machine page's card, here with the Instagram handle you gave, so it reads whether that is a business account before you save), then what uses the extension: the research (the trends and questions among it), the posted reels' numbers, posting (whether it is on) and the film viewer; says that the trends need nothing set, and to stay logged in to the brand's accounts in that Chrome |
| This computer | Does this computer have every tool a reel needs? | the doctor's lines of the tools (ffmpeg, bun, Google Chrome, Claude Code, Node.js, Git, the engine's packages and fonts, the library's core pack): those to fix first, each with its **Install** as on the Machine page, its progress and what failed; those ready folded |
| Save | Check and save | `channel.json` |

For unattended reels, set the Claude in Chrome extension (its settings, permissions) to act without asking on all sites; otherwise a per-site prompt waits for a click. Reels read signed-in pages through it (only looking) and try logged-out grabs first.

The whole setup works without Claude in Chrome. The research is one optional step.

Posting and the posts' numbers need it (docs/SETUP.md step 6). Before every post, and before its numbers are read, Claude in Chrome checks that your normal Chrome is logged in as `channel.accounts.instagram`. `npm run doctor` and Check my logins check it (an onboard-skill session), with TikTok, X, Pinterest and Google. Each logged-out site is a warning with what the reels lose, never a stop.

The week's trends and questions need no setup. The research skill reads them inside each research:

- Google Trends and the search boxes that suggest as you type. When the Google account signed in to that Chrome has a property, it reads Google Search Console too.
- The competitors' outlier posts and their comments, what is trending now on Instagram and across short video, and the questions the audience asks.

**The research** (`lib/research.js`, the Research step and the Channel page's Research card): one agent session on the research skill, started as a task. The factory prints what is asked (`node run.js market`) and checks and keeps the answer (`node run.js market record`).

You give:

- your own pages (your site);
- the competitors you know (a name, an address or both);
- where your audience talks (subreddits as `r/name`, or addresses).

**Research with Claude in Chrome** then runs one Claude Code session on the research skill (`lib/directorSession.js`), with Claude in Chrome on your own default Chrome. Its browser is read only, with the reading tools alone (`lib/chromeTools.js`).

- They never log in, post, comment, follow, like, fill a form, upload or download.
- They never act as an account the browser is signed in to.
- They keep to each site's terms (a person's pace, a page cap each).

The agent chooses where to look. Its answer has these parts:

| Part | What it reads |
| --- | --- |
| The market | every creator's or brand's account that really competes, and every product sold for what yours does (its site, price and accounts), found by searching its category on the social platforms and the web (yours first, then those it finds, 100 at most; one whose first reel on the subject is under 60 days old marked rising), the formats trending now, the market map (each segment, who makes it, the audience it serves and its gap), where the audience talks and what it says, each audience's profile, and the up to 30 competitors whose grids are worth a deep look |
| The outliers | those competitors: each grid's posts that most beat its typical views, on any short-video platform, with their hooks, first frames, formats and triggers (in the agent's own words); one asking for a comment keyword is kept and marked gated, a paid one left out |
| The brand | your own accounts (`channel.accounts`) and pages: your best and worst posts, hooks, rhythm, look and voice; from them a proposed brief, point of view and hook style (`channel.persona.hooks`) |

- A full research takes about an hour and a few dollars of the plan, at 250 pages in all at a person's pace (`DEEP`), within `budgets.taskMinutes`. A part the agent could not read is left out and the rest kept.
- The agent is told the channel's topic, its audiences and your accounts' handles. Never your name, e-mail, brand brief or contact address.
- Its JSON is checked when it is recorded: http(s) addresses only, with no user, password, query or fragment; every field capped; no e-mail address kept. It is kept in `state/research.json` until the next research.
- With no topic, no browser connected, no claude CLI or an agent that records no answer, it is skipped, and the page says why.
- One research runs at a time, started by the studio as a task (`state/tasks/<date>-research-<id>/`).

**What it found of the market** is evidence, and the next film's director reads it at once, with no click. It is merged into `state/market.json`, dated:

- the competitors, with the hooks and formats they use;
- their outlier posts, each with what its top comments argued about, asked, misunderstood or wanted next, and the angle that would have served them better (never a commenter's name or handle);
- their ads, read in the public ad libraries (Meta's, Google's, TikTok's top ads, LinkedIn's), which need no login: the longest-running first, each with who runs it, its page, the day it started when the library says it, its hook, its format and why it holds, since an ad kept running for weeks is one its advertiser keeps paying for;
- where the audience talks, and what they say there (each a finding with its source);
- the formats trending now and the market map's segments.

Competitors and sources are merged by address: the new one replaces the old, and one not seen again stays; a competitor keeps the day it was first found, and the next research starts from yours and the ones found, rising first. Findings already there are not added twice, and older ones keep their dates. Each list is newest first, within its cap. `updated` is the research's date.

**What it proposes for the channel** is never applied by itself. It shows as proposed changes against your draft, each with what it was:

- your brand: its hooks, rhythm, look, voice and best and worst posts;
- the proposed brief, and each point-of-view field and the hook style that differ from yours (each editable before you accept it);
- each audience's profile and awareness stage (editable before you accept it);
- feeds and subreddits where the audience talks.

**Apply the ticked ones** lays the accepted ones on the draft (`POST /api/research/apply`). Only **Save** writes them to `channel.json`, through the doctor.

**Updated over time.** The Channel page is the one place to change everything later. Its Research card shows the market evidence's last date and the last session. **Research again** runs a new research, with its inputs prefilled from the last one. What it proposes is the diff since then.

- Once the last research is 30 days old (`REFRESH_DAYS`), the studio runs it again by itself, once nothing else runs. It uses the same inputs, and the channel's topic, audiences and accounts as they are then. That is the Research starts by itself switch on the Machine page. With it off, Home offers **Refresh research** as one click instead.
- It never runs while a reel is made or posted, or an update runs, since they share your Chrome and Claude plan. The button says why and waits for you to press again. A reel queued meanwhile starts once the research is done.
- Each research also reads the competitors' outlier posts again, from the evidence's accounts on short-video platforms, or the top accounts it finds when there are none.
- It also finds what is trending now that a reel on the topic could ride, worldwide and beyond its niche. That means meme formats and phrases, audios and formats. Each comes with an example post or audio page, how creators use it, when it was first and last seen, and its own idea of how this channel could ride it. It never copies a post. A trend not seen for 14 days (`TREND_DAYS`) is dropped.
- It also finds the questions the audience asks on Reddit (the channel's subreddits and market sources, and any it finds), on other platforms and in what people search around the subject. Each comes with where, how hot as shown, and a thread.
- The director weighs trends as opportunities, never as orders.

**What the factory reads of it**, only when it is there:

- each make's director gets its newest entries, dated (the job's `references/market.md`);
- the week's live audio trends are tracks `node run.js music search` offers (`trendTracks` in `lib/music.js`).

**Not built yet:** a campaign's type (a sale, retargeting, a launch, a festive campaign) and a sign-off of the idea before the script. A reel's own goal and audience, and the sign-off of the finished reel, are built ([below](#campaigns-and-sign-off)).

## Campaigns and sign-off

This is for a campaign of your own, or a reel someone on your team signs off. **New reel** asks two things first. Each is optional, and for that reel only. Its finished reel then waits for your sign-off.

- **Campaign goal**: one line, up to 200 characters ("sign-ups for the spring sale").
  - It rides in the make's request into the job's `brief.json` (`goal`), which the director reads first. It steers the angle, the hook and the close. It never bends a rule or the facts.
  - Typed text is untrusted. Its control characters become spaces and it is cut at 200 characters, by the studio and again by the run (`lib/campaign.js`).
- **Audience**, shown when the channel has more than one. It goes into `brief.json` (`audience`), and the director writes the reel for that audience of the channel.
  - **Everyone** (`all`) makes one reel for all of the channel's audiences at once.
  - **The system's pick** is the channel's main audience, the first one listed, named with the others in the job's `ask.md`.
- **The sign-off.** Every film a make finishes waits for it, with nothing to tick.
  - The finished reel is recorded `rendered` with `approval` `waiting` on its ledger entry (`lib/directorSession.js` settle). That happens in every mode, Autopilot too. No `--release` and no posting run posts it.
  - Waiting for you shows it with its film, cover and caption, and **Approve** or **Send back**.
  - **Approve** releases it to post with **Post now** or the next posting run. A reel a judge also holds stays held for that. A judge that later releases a reel still waiting never posts it: the posting step refuses every reel whose `approval` is not `approved`.
  - **Send back** asks for a note and holds the reel for good (`approval` `sent back`). The note is kept as the reason on its ledger entry.
  - The decision is kept as `<job>/decisions/approval.json` (`approve` or `send back`, with the note). The first one stands.

The studio hands the two to the make in its request (`state/studio-makes/`). A queued New reel keeps them in `state/studio-queue.json`. A make from the command line takes them in its request file (`node run.js --make --request <file>`), and its film waits for your sign-off too.

## Estimates and timings

Every time and usage figure the studio shows is measured, and every estimate is a range from this copy's own finished reels, never a precise figure:

- **Work** is the director's active time on a reel over every run of it: a stop, a paused plan window, a plan limit or a crash and its resume add up, and the waits for your checkpoints and for the plan are left out (`lib/studio/runs.js` measure, from the reel's `events.jsonl`). The clock goes on across a resume, never back to zero.
- **What a reel takes** is the middle and the range (shortest to longest) of the newest 10 finished reels (a film made or held; a stopped or failed one is left out): their work, their share of the 5-hour plan window and their cost at API prices (`estimate`). With none yet, the time, the window share and the cost are the figures measured on our own last reels (`lib/requirements.js`: about 9 to 9.5 hours and about 2 windows a reel), until your first reel measures yours.
- **To go** is that range less the work so far. Past the shortest reel it reads "up to N more"; past the longest, "past the longest reel so far". It never reads zero.
- **By step**: the director notes each Prep and Build step as it reaches it, so a reel's page shows the time each step took and, for the steps ahead, what they take in your finished reels once reels have been made with this.
- **The plan window** is the 5-hour window's share used while the reel ran, as Claude Code reports it: account-wide, so your own work in the same window counts in it. When what is left of a reel's usual share will not fit before `budgets.windowStop`, the page says the reel will pause and when the window resets.
- **Tokens** count each message once (the stream repeats a message's usage on each of its parts), the director's and its builders' together, with cache reads, cache writes, input and output apart. The same figures go into the job's `calls.json` (`GET /api/progress?job=<job>` gives them live).

## Making the video you ask for

**New reel** also takes what the command line's `node run.js --make` does. Each field is optional, in any mix, and each one left empty shows the system's pick before Start:

- a **Brief**: the reel you want, in your words. Left empty, the idea step picks the reel first ([below](#the-idea-step));
- the page it is **About**. A page of your own product (the channel's product address or pages) is the reel's brand and call to action, never its subject. Any other page given alone is the source of the idea;
- **Your app**: the running app's address, filmed in use (`--app`);
- **Your footage**: talking heads, product clips, pictures. Up to 12 files, 2 GB each, 10 minutes of a clip used;
- **Recordings**: your own screen recordings and screenshots of your product. One set in one folder, shown as the product's screens (`--captures`);
- **Make it like**: up to 3 example videos, as files of up to 500 MB or as links, one a line;
- the reel's **Form**, by its name, with a line on what it makes (`--form`);
- its **Voice**: the cast by name, or **No voice**, where the film is cut to its music and carried by its type (`--voice off|<narrator>`);
- its **Music**: a track from the library by name (`--music <id>`);
- its **Frame and length**, which prices the film as you type. A length is `45`, `45s` or `0:45`.

The price is how long it takes to render on this computer, in 2D looks and with lit 3D, from `state/machine.json` (`machine.perSecond`). A line says when only the 2D looks fit, when the length is too long for this computer, when the timing is from another set-up, or when it was never taken.

The studio checks the request the way the command line does (`lib/make.js` requestOf), writes it to `state/studio-makes/` (swept after a day, except the one a queued reel names) and starts `node run.js --make --request <file>`. It runs on the channel's settings, with that reel's frame and length laid on them. Each field you left empty is filled from the channel and the form, and the job's `ask.md` says so under your own words (**The ask** on the reel's page, as **What you asked for** and **What the system picked, and why**): your ask first, then the system's pick, one line a field with why.

- The form puts the focus on its **Brief**; the Brief and the **Form** are in view and the rest sits in three folds (your material with the page it is about, the frame, length, voice and music with the system's pick in its line, the brief's details). The **Estimate** line sits in view above Start: about how many hours of work, how many 5-hour plan windows and what cost at API prices a reel takes ([Estimates and timings](#estimates-and-timings)), and when a reel takes more than one window, that it pauses and goes on by itself. Start the reel stays at the foot as the form scrolls, and Ctrl+Enter in the Brief starts it. An address needs no `https://` (`example.com/page`, `localhost:3000`). A field that is wrong is named, opened and focused.
- Each file is checked as it is chosen (its kind, its size, how many), and the result is said in place.
- If the studio refuses a start (a file that is no video once its bytes are read, a make that fails its pre-checks), the form comes back as it was typed, files included, and says why.
- **Made without**, at its foot, lists what this computer would make the reel without, each with its fix (`GET /api/tiers`). It gives the voice and the words at once. Then it gives the local hearing's Demucs and CLAP models. Those take up to a minute to load and are checked in a child process, once in ten minutes. The row says it is still checking and asks again, and the form never waits on it.
- A copy with no channel yet starts its first reel from a brief, with any page, footage or examples. The reel sets the channel up from them.

The details:

- **Files.** Each is sent on Start, one by one, to `POST /api/upload?kind=footage|example|capture&name=<file>`. A recording names the first one's id as `set`, so a set is one folder.
  - It is kept only when its first bytes say it is a video (MP4, MOV, WebM, MKV) or, for footage, a picture (PNG, JPEG). It goes under `state/uploads/<id>/` with a plain name of its own.
  - It is never run or served back. A reel names it only by that id. A path from the page is refused.
  - An upload past its size, a disk under `machine.minFreeGB`, or a file of another kind is refused with the reason.
  - Footage a make used moves into its job and stays until you delete the job. The other uploads go once the make that used them has made its reel, or after a day.
- **The brand kit's files.** The Channel page's Brand kit card sends each file to `POST /api/brand/upload?name=<file>` (200 MB at most).
  - It sorts the file by its first bytes: a font, an SVG, a PNG or JPEG, a WebP, HEIC or TIFF picture, a PDF, a GLB, FBX or USDZ model, a Lottie or Rive file, or a clip. A STEP, IGES or FreeCAD file is made a GLB by FreeCAD (`lib/util/cad.js`), when the computer has it.
  - It keeps the file in `brand/` next to `channel.json` and returns the page's draft kit with it (sent in a header). The page saves that with the channel.
  - A file of another kind is refused with what to send instead. For a CAD file with no FreeCAD: export it as GLB.
  - A PDF is read for its words (no PDF library: `lib/util/pdfText.js`). The words are kept in a text file next to it. The colours it names by role (`Primary #FF5A1F`) join the kit's free roles. A protected PDF is refused (take off its password and send it again). A scan has no words, so it is kept and the page says so.
  - A clip with an alpha channel (ProRes 4444, a VP9 WebM) is marked in the kit. The film agent cuts it to PNG frames (ENGINE.md section 7), since a JPEG cut would flatten it.
  - `POST /api/brand/read` reads a brand's https address, or a Figma file's link through Figma's REST API (`lib/figma.js`) with your own `FIGMA_TOKEN`. The token goes to api.figma.com and nowhere else. The logos are exported as SVG into the draft kit's free slots. Its colour styles are cast into the free palette roles, the way a site's tokens are. One text file of its styles and faces is kept next to them. Figma's API holds no font files, so send those yourself. The kit it returns is the page's draft until saved.
- **What you gave** is copied into the job's workspace (your footage into `footage/owner/`, the examples into `examples/`) and read first by the director (the prep and build skills).
  - Every clip and picture is copied as it is and the director watches it, can transcribe a talking head and cut it on its words, and uses it as material.
  - Every example is studied for this reel only, never added to the library.
- **The kind of film** is the one you pick in **Form**. Left on its first line, it is the channel's form when the channel holds it, else the first one it holds (CONFIGURATION.md, the form), said with why in `ask.md`.
- **The creative brief** is filled by New reel's **Must be in it** (the logo, an address, a price, a date, a legal line, one a line), **Where it runs** (This reel is an ad, on a website, at an event), **Length** and **Frame**, into the job's `brief.json` (`creative`, and `ad: true` for an ad), which the director reads. The film's self-check (`node run.js check`, `lib/mandatory.js`) looks for each mandatory item in the finished film, and one the film never shows is a note for the director to fix. A reel that is no ad (the default) takes the best material and music from anywhere on the web; an ad takes only licence-clean material and music (CC0, your own or openly licensed), keeps the ads safe zone and holds every claim to its facts.

## The idea step

Every reel starts from one make request, in three ways: New reel; an agent in your chat writing the same request as JSON (`node run.js job new --request <file>` to direct it there, `node run.js --make --request <file>` or `node run.js --studio-call /api/reel '{...}'` to leave it running); or the system picking it from scratch. A request with no brief has no idea yet, so the system picks one first:

- An empty New reel, an empty `node run.js --make` and the schedule all start one research session with the note to pick the next reel (`lib/idea.js`, its folder under `state/tasks/`), shown as the running research.
- Its agent runs `node run.js idea`: the channel's brief, the recent reels with what each did, what the last reels taught (the owner's ratings, held films, the judges' causes), the owner's ask so far and the answer's shape. It weighs its ideas and keeps one with `node run.js idea record <file>`: the idea, a title, why and any field it chose; its ideas.md and the heroes it grabbed (with their credit) ride into the job, its idea never cut.
- That pick is checked like any request, given its title and queued. Its make starts once the research session ends. The job's `ask.md` carries it under **The system's pick**, shown on the reel's page (**The ask**) beside its first checkpoint.
- A step whose session crashed or recorded no reel shows on Home as **Failed**, with why, until a reel is made.
- While another run holds the factory, an empty New reel is refused with that reason: give a brief to queue it, or start it again once the factory is free.

**The schedule.** **A reel by itself** on the Machine page's **Reel quality** card (`reelEvery`, 0 to 60 days; a pick from off, every day, 2 or 3 days, every week, 2 weeks, month) is off by default. Set, the studio starts the idea step once that many days passed since the last reel or idea step, while it is open and nothing else runs or waits. Its reel never posts by itself: posting stays behind its own switch ([Posting](#posting)).

## Security

- It listens on 127.0.0.1 only (`--host` takes nothing else).
- Every API call but `/api/hello` needs the session's key in its `X-Studio-Token` header. The page reads the key once from the address and keeps it in localStorage, which every tab shares and which outlives the browser.
- A video or a picture is fetched by an address the API signed for that file.
- `/api/hello` answers a random challenge with a proof made from the key. So `npm start` finds a studio already open without sending its key to whatever program holds the port.
- A request whose Host or Origin is not the app's own is refused.
- Files are served only from inside a job folder, by their resolved path. No `..`, no dot file such as `.env`, no link out of the folder, so never the state folder's own files or a browser profile. They are served only as media, JSON or text, never as HTML or script. Read only, it also serves a library film's 16-frame sheet and a library track or sound effect.
- The page loads nothing from outside (its fonts are its own files) and runs no inline script.

**The demo** (`node run.js --studio --demo state/jobs/<job> [--port <n>]`) replays one recorded job on the next free port.

- It has a key of its own, made from the kept key for its port. It never uses `state/studio-key` itself. Its address opens only the demo, and `npm start` never takes it for the studio.
- No saved address keeps a studio key (`channel.json`, a make's request, `make.json`). A capture of a local demo adds its key when it opens it (`lib/appCapture.js`).
- Its pages read as the studio's, and its New reel opens with the forms. Everything that would change something is refused: Start the reel, Stop, a setting, the channel, an install, a login check, the research.
- It is what a film of the studio records (`--app` its address). A make whose `--app` is this copy's own live studio stops before it runs, since its film would press Stop or New reel on its own run.

**The sandbox** (`node run.js --studio --sandbox [<channel.json>] --port <n>`, `lib/studio/sandbox.js`) is a second, real studio. It is for filming the flows that change things: the onboarding, New reel, the channel saved.

- Before anything reads its settings, it points `FACTORY_STATE_DIR`, `FACTORY_CHANNEL_FILE` and `FACTORY_BRAND_DIR` into a folder of the temp folder. Every process it starts inherits them.
- The channel given is copied there. With none, it is a fresh copy and the onboarding shows.
- It removes the folder when it exits. One that was killed is removed by the next.
- Its key is its port's demo key, so a capture signs in to it as to a demo.
- It opens no browser tab and sets no login item or install on the machine.
- The owner's state folder and `channel.json` are never written (`tests/sandbox.test.js`).
- Record it with `channel.product.demo` true (a test account: `lib/appCapture.js`). Never press its Start (a real, paid reel on the sandbox's state) or its Research (the owner's Chrome).
