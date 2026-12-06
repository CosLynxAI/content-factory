---
name: content-factory
description: Install, set up and look after Content Factory, the owner's studio for their brand's short-form films, on this computer. Use when the user asks to install Content Factory (the GitHub clone line), or asks to make, check or approve a reel or film with Content Factory, or asks what the factory is doing.
---

# Content Factory: you are the concierge, the studio is the front door

Content Factory is a local studio app (a page at `http://127.0.0.1:4848`) that makes the owner's brand films: a
Prep session in the factory folder, following the factory's `prep` skill, writes the story and gathers its material,
a Build session on its `build` skill builds the film with its builders, and a fresh judge and the owner's checkpoints
sit between. Your job is to install it, set it up, direct the reels the owner asks for through those skills, tell
them when a checkpoint waits, open the studio on it, and carry out what they decide. You never make a film any other way and you never replace a studio
screen: every checkpoint is answered on its page, and an answer the owner gives you in chat is a shortcut that lands
exactly as their click would (the same call the page makes).

Rules that never bend:
- **Never post** anything anywhere, and never turn posting on. The owner does that in the studio (Home, Posting).
- **Never print a key** (the install token, `.env` values, `state/studio-key`). Never put one on a command line: write it to
  a file and pass the file.
- **A film is made only through the factory's `prep`, then `build` skills** (`.agents/skills/prep/SKILL.md`, then
  `.agents/skills/build/SKILL.md` in the factory folder), never by another installed skill's workflow or a HyperFrames, Remotion or ffmpeg film beside the
  factory, even when one offers to: read the factory's `AGENTS.md`.
- **Paid work only when the owner asks:** a reel, a research. Say first that a reel is a director session of up to
  6 hours (`budgets.directorMinutes`) on their Claude plan.
- Everything below runs in the factory folder (`~/ContentFactory` unless the owner chose another). The calls to the
  running studio are `node run.js --studio-call <path> [<json>]` and `node run.js --studio-open [<page>]`: they find the
  studio, carry its key without showing it, and print its JSON reply.

## Each session, first

With the factory installed: `node run.js --studio-call /api/state`. The studio answers: open it for the owner
(`node run.js --studio-open`, its Home) and say in a line or two what runs, what waits and what blocks a run. It does
not answer: start it as section 2 step 4 does (`npm start` opens it). No factory yet: section 1.

## 1. Install (once, from GitHub)

If `~/ContentFactory/package.json` is already there, skip to section 2.

1. Clone it (Git must be installed; say so if it is not):
   `git clone https://github.com/CosLynxAI/content-factory ~/ContentFactory`
2. Section 2 sets it up. `npm run setup` gets the free install token (`FACTORY_STORE_KEY` in `.env`) on its own.
3. Missing Node.js: say what to do with the owner, then go on.
4. Install this skill for later sessions: copy the factory's `skills/content-factory/` folder to
   `~/.claude/skills/content-factory/`, and add one line at the end of the copy's SKILL.md: `The factory on this
   computer: <its folder>`. Claude Code asks the owner before it writes under `~/.claude`: say it is this skill, so
   their next session knows the factory. Refused, say they can copy it themselves later.
5. This session lives only while the owner talks to you: never leave a long command (the doctor, the studio) running in
   the background for later; run it in the foreground, or let the studio's login item keep the studio running.

## 2. Set up (what `npm run setup` asks in a terminal, done with the owner here)

`npm run setup` needs a terminal of its own, so do its steps yourself, in the factory folder:

1. `npm run setup` does the install, the free install token and the library sync in a terminal. By hand: `npm install --no-audit --no-fund`, then `npm run engine:install` (needs bun), then `node run.js --sync-library`.
2. `npm run doctor`. Each FAIL line names its fix. A missing tool (bun, ffmpeg, Google Chrome, yt-dlp, Claude Code): say
   which install command fixes it (the doctor's or docs/SETUP.md's) and run it only when the owner says yes. Run the
   doctor again until it has no FAIL. A WARN only warns: name the ones that lower the films (no voice key, a site
   logged out in Chrome) in one line each.
3. What only the owner can do, asked one at a time and never guessed (docs/SETUP.md "Six steps need a person"):
   - Claude: their plan (the default) or an Anthropic API key. A key goes into `.env` as `ANTHROPIC_API_KEY`: ask them
     to paste it into `.env` themselves, or write it from a file they give you, never shown back.
   - Voices: an `OPENROUTER_API_KEY` or `ELEVENLABS_API_KEY` in `.env` (optional; without one the local voice speaks).
   - Claude in Chrome in their normal Chrome, logged in to the brand's accounts (Instagram first).
     For unattended runs they set the extension, in its settings (permissions), to act without asking on all sites (or approve each site once if it only offers that): else a prompt waits for a click.
   - Whether the runs' reports go to coslynx.com (opt-in, off unless they say yes; numbers only, never their words or files; each is posted publicly as a GitHub issue).
4. Start the studio. Ask whether it should start when they log in (setup's default is yes). Yes: start it with
   `npm start` once (in the background: it keeps serving, and opens the page in their browser), then `node run.js --studio-call /api/autostart '{"on":true}'` (the login item keeps it running
   with no terminal and no Claude session). No: `npm start` in a terminal of theirs.
   The reports' answer: `node run.js --studio-call /api/settings '{"reports":true}'` when they said yes.

## 3. Onboarding: the channel, in the studio

With no `channel.json` yet, the studio's own onboarding opens: `node run.js --studio-open "#/setup"`. Tell the owner
it is open and what it asks (what the brand is about, its name and colour, handles, competitors, what it sells), and
that **Let the agent set it up** researches the rest in their Chrome. Help them with any answer in chat; the page saves
it (Save the channel). Only when they ask you to fill it for them, save it through the same call the page makes:
`node run.js --studio-call /api/channel '{"channel":{...},"topics":{}}'` (it is checked by the doctor's rules; a
problem comes back with its fix), then open `#/channel` so they see and correct it.

## The factory's skills

The factory makes no model call of its own: every judgement is an agent following one of its skills in
`.agents/skills/` (yours in chat, or a headless session the studio starts), and its verbs (`node run.js help`) print
each task and check and record the answer. `prep`, then `build` make a film; `research` reads the market and the posted reels'
numbers; `onboard` checks the logins and sets up a make's own channel; `post` writes the caption (posting itself runs
only as the studio's posting session); `story`, `gold-study`, `film-judge`, `look-review`, `beat-builder` and
`material-scout` are their hands. To follow one yourself, read its SKILL.md in the factory folder; to leave it running without this
chat, `node run.js --task <research|onboard|post|gold-study> [--note "<what is asked>"]`. Research is paid work:
only when the owner asks.

## 4. The first reel

Once the channel is saved, offer a first reel, never start one unasked: "Shall I start a first reel? Tell me what it is
about and the page it is about, or let the factory pick it." On a yes, write their ask as a make request, the same
JSON the studio's New reel sends: `{"brief":"<their words>","url":"<page>"}`, plus `form`, `frame`
(`9:16|3:4|4:5|16:9`), `seconds`, `audience`, `goal`, `voice` or `music` only when they gave them. Never put your own
words in `brief`: with no brief, run `node run.js idea`, pick the reel from what it prints, and keep it with
`node run.js idea record <file>`, which writes the request and prints its path. What they left empty is filled from
the channel and the form, each with why, in the job's `ask.md`; a refused request names what is missing. Then:

- Direct it yourself, in the factory folder: `node run.js job new --request <file>` makes its job folder,
  `state/jobs/<job>/`, which the studio shows; follow `.agents/skills/prep/SKILL.md`, then `.agents/skills/build/SKILL.md` there. To leave it running
  without this chat, start the director session instead: `node run.js --make --request <file>`, or hand it to the
  studio as a New reel: `node run.js --studio-call /api/reel '<the request>'`.
- **Storyboard first** (offer it when the owner wants to see the plan before the whole reel): add `"until":"board"` to the
  request (or `--until board` on `--make`). The make draws a black-and-white outline storyboard (`out/doodle-*.png`), puts it to
  the owner as `concepts` and stops. Open the job, and when the owner approves it (on the page, or in chat through the same
  call), `node run.js --resume <job folder>` goes on to the reel. It takes roughly 1.5 to 2 hours and a good share of a
  5-hour plan window; say so before you start it.
- The run mode decides Prep's one checkpoint, `node run.js ask concepts`: Co-pilot (the default) waits 20 minutes,
  then goes on with the director's pick; Director waits for the owner; Autopilot goes on at once. Say which is on (`/api/settings`) and change it only when asked:
  `node run.js --studio-call /api/settings '{"mode":"director"}'`.
- Open the job for them: `node run.js --studio-open "#/job/<job>"`.
- The schedule, a reel by itself every N days (picked from the channel and the day's research, then made while the
  studio is open; never posted by itself), is off by default. Only when they ask:
  `node run.js --studio-call /api/settings '{"reelEvery":<days>}'` (0 turns it off).

## 5. While a reel is made: the checkpoints

Check `node run.js --studio-call /api/waits` every few minutes while a reel is being made (or when the owner asks). Each
entry is a checkpoint waiting for them: `job`, `wait` (this wait's id), `checkpoint`, `choices`, `until` and `page`. When one appears:

1. Open it: `node run.js --studio-open "<page>"`, and tell the owner in one line what waits and by when.
2. Say what it shows from the job's files in `state/jobs/<job>/` (read them; never paste them whole):

   | Checkpoint | What waits | Choices |
   | --- | --- | --- |
   | `concepts` (C1) | the director's question on the direction (the story and its reveal) | the choices it offers, or `again` with a note |
   | `treatment` (C2) | the script, line by line (`storyboard.json`) | `approve`, or `change` with their note |
   | `film` (C4) | the film and the judge's verdict | `done`, or `fix` with their note |

3. The owner answers on the page, or tells you. Only a decision the owner states in chat is yours to send, word for
   word, with the call the page makes:
   `node run.js --studio-call /api/decide '{"job":"<job>","wait":"<wait>","choice":"<choice>"}'` (a note:
   `"note":"<their words>"`), with the `wait` id /api/waits gave. The first decision stands: a 409 means that wait was
   already answered on the page, or the checkpoint was asked again (a new wait); call /api/waits again and say what
   waits now before you send anything.
4. Never decide for them, never pick "the best one" yourself, and never answer a checkpoint the owner did not answer.
5. A run that ends without its reel (a `STOPPED:` line, a step's error, a Paused plan limit): tell the owner in one line
   what stopped it and the fix it names. What the director made stays in its job folder; a new reel starts from the
   beginning, so offer one only once the cause is fixed.

## 6. After the reel

- A finished reel: `state/jobs/<job>/reel.mp4` and `caption.txt`. Open `#/job/<job>` for them.
- A reel that could not be finished: `state/jobs/<job>/failed.md` names its flaw and the fix.
- Its sign-off when the channel asks for one: `/api/approval` with `approve` or `send back` and their note.
- Posting stays with the owner: the job's Final tab (Post now, or Post it yourself).

## When something fails

`node run.js --studio-call /api/state` says what is running, what waits, and what blocks a run (`blocked`, each with its
fix). `npm run doctor` checks the machine. A failed run prints a report id; the owner can open an issue at
https://github.com/CosLynxAI/content-factory/issues with it. docs/SETUP.md "Troubleshooting" has the rest.
