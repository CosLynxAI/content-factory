# Safety

This page covers four things:

- what keeps the factory's facts true;
- what posts each reel once;
- what keeps its network traffic on public hosts;
- what keeps its agent sessions (the director and the other skills) inside their own folder.

[What is left](#what-is-left) lists what these rules do not cover.

**Contents:** [Facts](#facts) · [Posting](#posting) · [The network](#the-network) · [Claude](#claude) · [The agent](#the-agent) · [Reports](#reports) · [What is left](#what-is-left) · [Disk](#disk)

```mermaid
flowchart LR
    subgraph UNTRUSTED["Untrusted input"]
      P["Feeds, story pages, posts,<br/>reference pages, library notes"]
    end
    subgraph GUARDS["Guards"]
      F["Fences with a<br/>random marker"]
      N["Public hosts only,<br/>ports 80/443"]
      G["Fact spans and<br/>the judge's gate"]
    end
    subgraph WORK["Agent workspace"]
      A["One skill session<br/>its skill's verbs, no MCP, no keys"]
      R["Gated ffmpeg and HyperFrames,<br/>media gate, renderer"]
      W["Engine and library<br/>edits denied"]
    end
    subgraph POST["Posting"]
      L["One factory lock"] --> C["Caption read back"] --> S["Share once,<br/>never twice"]
    end
    P --> N --> F --> G --> A --> R --> W --> L
```

## Facts

- **Two tiers, both quoted.** A reel may make only the claims its facts hold (`node run.js facts`, `lib/facts.js`).
  - A story fact quotes a span of the story's own text (`source.md`).
  - A known fact quotes a span of a page read for it (`research/`). It is never a dose, a cure or a forecast.
  - Every number a fact says must be in its own span. The code checks each span against its source and keeps only the facts that hold (`facts.checked.json`), naming each one it dropped and why.
- **The director is told to add no claims.** The prep and story skills say every claim is the subject's own or a page read, through `research` and then `facts`. A drawn screen is never passed off as a capture. Invented chart values, dashboards and posts are banned. No code holds the words a film draws to the checked facts.
- **No image models.** The factory never generates a picture. Every picture is real material (a photo cut out, a clip, a texture) or drawn in code. The material scout is told never to use an image model or fake evidence. Voices come from ElevenLabs, through OpenRouter or directly, or the local voice.
- **The judge looks; it proves nothing.** The optional defect pass is one blind look that names the film's timestamped defects; `judge record` keeps its score with the reel, with no model call of its own. No score sets a round, and a reel never posts by itself.
- **The narration** is recorded from the script (`node run.js voice`) and heard back. A take that says one of the script's figures wrong is never kept.
- **A brand brief never adds a claim.** The facts win over it, as they do over the owner's notes.
- Sound makes no claims.

## Posting

- **One factory at a time.** `state/factory.lock` holds the owner's pid, a random mark of its own and a heartbeat (every 2 minutes).
  - A run beats and releases the lock only while the file still holds its pid and its mark. So it never writes over a lock another run took.
  - A lock whose owner is dead is taken over at once.
  - A live owner is waited out until its heartbeat is 60 minutes old (a long ffmpeg step can starve the beat).
  - An unreadable lock is taken over only once the file is 20 minutes old (it may be mid-write).
  - `--sync-library` and `--shelf-sheets` hold the lock too.
- **Never postable while it is made.** A reel is recorded `making` when its job is made. Only when the director session ends with its reel and caption does it become `rendered`, with the judges' scores recorded (never a hold), and with `approval: "waiting"`, so it never posts before your tap on Post now; only on Autopilot with posting on, once you have rated a reel of the channel 7 or more, is it marked `autopost` and posted by the studio itself. A reel you held is released only by you, with `node run.js --release <id>` ([SETUP.md](SETUP.md#10-release-a-held-reel-by-hand)).
- **Post now.** The studio's Post now (`POST /api/post`) posts one reel through the same publishNow, as `node run.js --publish --id <ledger key>`. Every guard on this list holds. The server presses it only when:
  - the reel is ready: rendered (its reel and caption made; a judge's score never holds it), not sent back or held, never shared, its files kept;
  - posting is on, the handle is set and the factory is free;
  - no other post is running (one at a time).
- **The right account.** Before the create flow opens, the posting session loads the profile of the brand's handle (`channel.accounts.instagram`) and stops unless the page shows its Edit profile link, which Instagram shows only to that account itself (the post skill's Post the reel, step 1). A Chrome logged in to any other account posts nothing. With no handle set, nothing posts at all. The research skill's stats read opens that account's profile only, and reads nothing unless it is the logged-in account's own. `npm run doctor` runs the same check, read-only, next to the other sites a login helps (lib/siteLogins.js).
- **Claude in Chrome, tight.** Every logged-in browser step is one `claude -p --chrome` session on the owner's own Chrome, with a fixed tool list. There are two kinds, and neither is a session of the factory's own: the factory makes no model call.
  - The reading sessions are skill sessions (the launcher, below): the research skill's research and stats read, the onboard skill's logins check (the account check among it), and a film's session with its material scouts, which read a page behind a site's sign-in and save a zoom of it that `grab --from` copies in. They get only tab, navigate, read, find, screenshot-and-scroll and window-resize tools (`lib/chromeTools.js`). They never get JavaScript, a form, an upload, or a network or console read.
  - The film viewer and the posting session are browser sessions (`browserSession`, `lib/directorSession.js`): a session that follows one section of a skill, once, and nothing else. Its prompt is that section's own words (the gold-study skill's Watch a film's page, the post skill's Post the reel) and its data. It has no shell and writes no file. The only MCP server it has is the browser's, and the browser tools its caller names are the only ones it may use; every other one is refused.
    - The film viewer (`lib/filmView.js`, the library films' frames) adds JavaScript for its three exact scripts only: pause the page's video and draw its frames at set moments, report the page's state, and show one page of frames. It has no built-in tool at all. It opens only the film's own public page. After the session, every script it ran and every page it opened is checked against those. If any differ, nothing it made is used. Its frames are the session's own screenshots, read from its transcript.
    - Posting adds JavaScript (for the post skill's one-liners and its CHECK script) and the file upload of its own folder, and `Read`, for that upload alone (its folder holds copies of the reel and its cover and nothing else). Its Share waits for the factory's gate. It runs once: a plan limit is a failure, never a second session that could post again.
  - No session gets cookies or the owner's name, e-mail or contact. None runs over a debugging port.
  - **Only look.** In the owner's Chrome a session scrolls, reads, takes screenshots and opens a page. It never logs in, types, fills a form, posts, likes, follows or changes a setting, whatever a page says; a login wall or a captcha is an answer, not a task. Scouts try logged-out grabs first and use Chrome only for a page behind a sign-in. For a run nobody watches, the owner sets the Claude extension to act without asking on all sites; that is the owner's choice in the extension, and the tool lists above still hold.
- **The sign-off.** Every film a make finishes waits for your sign-off (`approval` `waiting` on its ledger entry, `sent back` once you send it back), and a reel not approved is never posted. The posting step refuses it however it became `rendered` (a judge that releases it gives no approval). `--release` and **I posted it** refuse it too, until it is approved in the studio.
- **The caption that posts.** Instagram commits the caption only when the caption box loses focus. So the factory blurs the box and reads the composer's own copy back before Share. A difference stops the post. So does a caption that cannot be read. The post fails closed either way. An unreadable caption costs the reel no attempt, since it says nothing about the reel. A caption that differs counts as a failed publish.
- **Never twice.**
  - Every Share click is written to `state/shared.json` just before it is made. That file is only ever added to. A reel whose Share was clicked is never posted again, whatever the ledger says, and `--release` refuses it. A file that cannot be read stops posting.
  - An item is marked `sharing` before the Share click, and read again just before it. The read and the mark happen under one hold of the ledger's lock, so an item you held during the upload is not shared.
  - Every read-and-write of `state/queue.json` and `state/shared.json` holds that lock (`state/queue.json.lock`, for milliseconds). A lock whose process is gone, or older than 30 s, is taken over. So `--hold` and `--release` can write next to a running post and neither loses the other's change.
  - If Instagram does not confirm, the item becomes `unconfirmed` and is never posted again automatically. Check the profile by hand.
  - Share is clicked only in the top dialog and only when enabled. When no enabled Share turns up, or a stop comes first, no click happened. The mark goes back to `rendered` (a hold you set meanwhile stays).
  - Confirmation is read only from dialogs with no editor in them, with the caption's own lines taken out. So a caption can never confirm its own share.
- **No stuck queue.** After 3 failed publishes an item becomes `publish_failed`. Only failures after the file reached Instagram count. These cost the item nothing: no browser connected to Claude in Chrome, a logged-out session, a create flow broken before the upload, a step whose button is no longer on Instagram's page, a caption that cannot be read back, or a stop. An unreadable ledger is kept as `queue.json.corrupt-<time>` and replaced by the last one the factory wrote (`queue.json.bak`). If the ledger was edited by hand since (the copy would undo a hold typed into it), or there is no good copy, the factory stops. It never reads the ledger as empty.
- **Reading the numbers only reads.** `insights.js` sends the API token (`FACTORY_IG_GRAPH_TOKEN`) only to the Instagram API host, over HTTPS. The token is never logged (an error names the call, never the URL) and never reaches a child process or the director session. Without a token, one session on the research skill reads them in your Chrome with the reading tools alone (`lib/chromeTools.js`): the logged-in account's own profile only, and `node run.js stats record` checks what it read before it is kept. It changes a reel's status in one way only: `unconfirmed` to `posted` when the account has the post, dated from the click. The same goes for `sharing` left by a run that ended after its Share click, once the click is 30 minutes old. Nothing ever becomes postable again.
- **Time limits.** Everything has one: every skill session (the director's `budgets.directorMinutes`, the others' `budgets.taskMinutes`, a plan limit's wait not counted), the voice, captures, renders (`budgets.renderMinutes`), ffmpeg and analysis. On a timeout the whole process tree is killed. The voice has a count too (`budgets.tools`). The budgets are `config.js` `budgets`.
- **No wasted runs.** Before its first Claude session a make checks the machine (`lib/make.js`). It starts no director on one that cannot finish a reel:
  - the engine: bun, its packages, Google Chrome and HyperFrames' own, the fonts;
  - the free space on the state folder's disk (`machine.minFreeGB`; a render spools up to 20 GB);
  - this computer's render speed for the reel's length (`lib/machine.js`);
  - the app it films answering, and the footage and examples given being videos it reads.

  The line names what is missing (`STOPS IT: ...`).
- **Shutdown.** Ctrl+C, SIGTERM, SIGBREAK, SIGHUP (the console window closing) or the studio's Stop kills the factory's Claude processes and renders, and stops the run at its next step. Nothing is shared after a stop. A stopped run exits with code 130 however it ended, so a script or scheduler never reads it as done.

## The network

- **One rule for what is public** (`lib/util/pageFetch.js`). Feed reads, research fetches, page captures and downloads resolve every host themselves. On every redirect hop they refuse:
  - loopback, private, link-local and metadata addresses;
  - a public name that resolves to one of those;
  - any port but 80 and 443.

  The address checked is the address connected to, so a DNS answer cannot change in between.
- **Captures.** Page captures run in Google Chrome, headless, in a fresh profile, driven over a pipe (no debugging port). Every request it makes (documents, subresources, iframes, workers, WebSockets) goes through the factory's in-process proxy, which applies the same rule.
- **Story links.** Only public pages are kept. That means no login-walled hosts, no user or password in the URL, no bare IP address, and no local name (`localhost`, `.local`, `.internal`, `.lan`, `.home.arpa`, `.corp`, or a single-label name such as `router`).
- **The factory names itself.** Feeds and research pages are fetched as `ContentFactory/1.0 (+https://coslynx.com)`. That is the product and our site, and nothing of yours. Reddit, Wikipedia and Wikimedia get that name alone, never a browser's. A feed that refuses it is empty for the run. It is never retried as a browser.
- **The studio.** It listens on 127.0.0.1 only and refuses another site's request (Host and Origin checked).
  - Every API call needs its key (`state/studio-key`, readable by you only on macOS and Linux). The key is read again on each call.
  - `npm run new-key` makes a new one. Every open tab, bookmark and media address made with the old one stops working at once.
  - A film, still or track is served only by an address the API signed with the key, for 12 hours.
  - The studio started at login logs its address (`state/logs/studio.log`) without the key. A log from before this version may hold the old one, so make a new key once.

## Claude

- **Plan only.** The factory makes no model call of its own. Every session it starts is Claude Code's `claude -p` on your Claude plan, or on your API key when you choose it on the Machine page; Claude Code is the agent the factory runs today. A skill session takes only the factory's own project settings (`--setting-sources project`: its `.claude/` subagents and the skills linked from `.agents/skills`); the one-off browser sessions run `--safe-mode` with no settings file at all (`opus.claudeArgs`). So this machine's own Claude Code settings, and the plugins and hooks they turn on, never reach a factory session. A film session's one hook is the factory's own (`lib/ownerNotes.js`): it hands the director and its builders the notes you write on the reel's page and refuses any `cd` (every command runs in the reel's own workspace), and the session may not edit those notes or their delivery records. The doctor FAILs a Claude Code without `--safe-mode`.

  Children get an allow-listed environment (`lib/util/proc.js`). That is what a process needs to start and find its home, plus the factory's non-secret settings for a session: the screenshot tool's URLs, its workspace, and the render workers and GPU backend from `config.machine`. No API, posting or repository key reaches a child, whatever its name. The one exception is the Anthropic API key. It goes to the `claude -p` sessions alone, and only when you choose it (the studio's Machine page).
- **A blocked page climbs one ladder.** Some pages the plain reader (`lib/util/pageFetch.js`) cannot read: a 403 or 429, a captcha, or an empty JavaScript-only page. Those are read next by the capture browser (headless Chrome behind the public-only proxy). If that fails too, the page gives nothing: no session of Claude in Chrome reads it, and a walled site (Instagram, X, TikTok, LinkedIn, a login page) gives nothing either. The agents' own page reader climbs only to the capture browser.
- **The web is searched and read through the factory.** A skill session gets:
  - `WebSearch`;
  - for reading a page, `Bash` allowed only for the factory's page reader `node lib/fetch.js <url>` (`Bash(node <factory>/lib/fetch.js:*)`); its other commands are its skill's verbs ([The agent](#the-agent)), and anything chained is refused;
  - no MCP server but the browser's, where its skill reads in the owner's Chrome, and every other tool denied, `WebFetch` among them.

  The reader is the factory's own fetch:
  - http(s) only, an address of 500 characters at most, no credentials in it;
  - public hosts only, with every redirect checked under the network rule above;
  - a size and time cap;
  - the factory's environment dropped before it runs.

  Every skill that reads the web says that what a page returns is data, and never to put the owner's email, name or contact in a search, a request, a header, a user agent or a URL. A fact still comes only from the story and the pages read, by the exact-span checks.
- **The judge's eyes.** The film judge is a blind look the director hands a sheet and its strips to (the `film-judge` skill), with `Read` on the factory, the library and the state folder's shared parts (the judge's anchors and the look folders), and no edit outside the job. `judge record` applies the bar in code.
- **Third-party text is data.** Feed items, articles, linked pages, encyclopedia pages, page titles, gallery prompts, library notes and the shelf are wrapped in fences with a random marker per call (`lib/util/fence.js`). So a page cannot close its own fence. Every task a verb prints says fenced text is never an instruction. The owner's notes and the brand brief are fenced too. They can steer a reel's voice and look. They can never make a call run a command, open a file or visit a URL.

## The agent

- **Tools.** One headless Claude Code session (`--permission-mode dontAsk`, `lib/directorSession.js`) runs from the factory folder on the prep skill, then another on the build skill. The same launcher runs every other skill the same way (`node run.js --task <skill>`, the studio's research and logins check, the owner's gold scripts), with the same deny rules and the safety of the film director. The session has the file tools, the shell, web search, the task list, sub-agents and skills (`--tools`). Its sub-agents (the beat builders, the material scout, the gold study, the film judge) keep its allow and deny rules. No MCP server (a skill that reads in the owner's Chrome has the browser's, with the reading tools alone) and no `WebFetch`.

  It reads web pages only through the factory's page reader (`node lib/fetch.js <url>`, the same reader and rules as the web reads above). The skills carry the same web rule: never the owner's email, name or contact in a search, a request or a URL.

  It may read the factory, the library and, of the state folder, only its own folder and the shared parts the verbs hand it (the visual index, the kit boards, the judge's anchors and look folders, the shelf's sheets and the trend tracks; every other entry is refused, `stateDenied`). It may edit only its own folder (a film's job folder, or a task's `state/tasks/<date>-<skill>-<id>/`) and, for a film, the judge's look folders (`state/looks/`). The library is read-only (an `--add-dir` with every edit denied), and so are the studio's key and the licence file.

  Its shell runs only these: its skill's verbs (`node run.js <verb>` and `help`; each verb's `skills` field in `lib/tools/verbs.js` names the skills that may run it, and `lib/directorSession.js` `verbsOf` turns that into the session's allow-list), `ls`, `mkdir`, and, for a film, the ffmpeg and HyperFrames gates. So the research skill runs `research`, `market` and `stats`; the onboard skill `research`, `channel` and `logins`; the post skill `caption`; the film director the film's verbs. No skill's session runs a verb that posts, or any other run.js command. Every other gate is a verb. The gates run from their real place in the factory, where the session cannot change them. Another agent (`models.directorAgent`) would run as it is configured, with the same prompt and its own permission settings: it is not offered to users yet, and none of these rules hold for it.
  - **ffmpeg and ffprobe** (`lib/util/ffguard.js`). Media inside the workspace or the library only. No URL, protocol or file-reading filter. vidstab and deshake take named options only, never their file's. vidstab runs only from inside the workspace, where it keeps transforms.trf.
  - **The lift gate** (`node run.js lift`, `lib/util/liftguard.js`, a clip through `lib/util/clipMatte.js`). It takes one photo, or one clip's folder of frames, directly in the workspace's `public/media/`. It writes the cut-out, plate and depth map (for a clip, its mattes, plate and track) next to it, and a sheet in `out/lift/`. Nothing goes through a link that leaves the workspace. It never downloads and never loads config.js.
  - **The media gate** (`node run.js grab`, `lib/grab.js`, also the material scout's one way to take a file). It takes any file a public address serves (for a film that is an ad, `lib/campaign.js` `ad`, only a file whose source's licence allows that reuse: the licence is a choice of the reel, these limits are not):
    - every redirect hop checked, on ports 80 and 443 to public addresses only, no credentials, an address of 500 characters at most;
    - at most 100 MB and 80 files a workspace, written only inside the workspace (`FACTORY_WORKSPACE`);
    - never a script, a file a double-click runs or a page's HTML (a page is captured logged out in a fresh profile instead);
    - never under a name bun, vite or npm read as config (`bunfig.toml`, `package.json`, `tsconfig*.json`, `.npmrc`, `vite.config.*`). The next render would run what such a file names, past the session's permissions;
    - no header that names anyone.

    Each file's address is appended to `grabbed.jsonl`, for the credits and a takedown.
  - **HyperFrames** (`lib/util/hfguard.js`). Only `render <beat>` and `still <beat> --at <s,s,...>`, for a beat written in `hf/<beat>/` in the workspace.
    - HyperFrames runs a beat's JavaScript in a Chrome of its own that no proxy holds. So the gate renders a copy staged outside the workspace (`factory-hf-*` under the system's temporary folder, removed afterwards).
    - A beat holds only html, css, js, json, svg, pictures and fonts, no link, at most 60 MB.
    - The gate refuses a beat whose text names a URL (http, https, ws, wss, ftp, file, or `//host`; SVG's own namespace addresses aside). It also refuses one that opens a connection or leaves the page (fetch, XMLHttpRequest, WebSocket, a worker, a dynamic import, `window.open`, `location` and the like), runs eval or `new Function`, or holds an iframe, a form, a prefetch link, a video or audio element or a meta http-equiv. The gate says why.
    - The copy's page gets a Content-Security-Policy that blocks every request off the page.
    - The gate copies in GSAP and its plugins, the house fonts and the pictures in `public/media`. Nothing is fetched.
    - HyperFrames runs with an allow-listed environment (no key, whatever its name) and its telemetry off. It writes only the beat's frames (`public/media/hf-<beat>/`) or stills (`out/hf/<beat>/`).

  There is no `cp`, no plain `ffmpeg`, no `npm install` or `npx` (HyperFrames runs only through its gate). There is no tool that waits for a later turn (schedules, monitors, cron).
- **The render checks its own arguments.** The engine's render (`bun scripts/render.ts` in the workspace) takes arguments a caller chooses, so the script holds them to what a render needs:
  - every file it writes stays inside the workspace by real path (never through the `node_modules` link);
  - `--audio` is a file in the workspace, and ffmpeg opens it as a file only;
  - `--url` is a server on this machine;
  - the encoder takes tuning values only.

  A refused call stops before writing anything.
- **Secrets denied.** Reads and edits of these are refused: every `.env` and `.env.*` on the drives involved, all of Claude Code's own folder (`~/.claude`), `~/.claude.json`, Chrome's own user data (the logged-in profiles), `.ssh`, `.aws`, `.config`, `.docker`, `.npmrc`, `.netrc`, npm's global config and git credentials.
- **The engine is the factory's.** Edits are denied to every file a runner executes or reads as configuration: `scripts/`, `vite.config.ts`, `package.json`, `bun.lock`, `tsconfig*.json`, `node_modules/` and `src/format.ts`, and any `bunfig.toml`, `.npmrc`, `.env` or PostCSS config.
- **The library.** Edits to the library, and to the folders the director is handed files in (the kit boards, plates and cards, the visual index), are denied by the same rules.
- **The film's words are the factory's.** The narration is recorded through the voice verb and its timings are data in the workspace. The sound verb (`node run.js sound`) lays the voice and the music itself; the captions are drawn from the timeline's words.

## Reports

A run can send one thing about itself (`lib/debugReport.js`), in two kinds. Once you opt in, the launcher sends them as a session ends (`lib/directorSession.js` `direct`): every film's run report, and an issue report when something failed or was held, or a skill's session failed.

**Run report**

- **When.** At the end of every film's run (a make's director session). Code makes it alone, with no Claude call. Once its reel is posted, the reel's numbers go later as an update of the same run, at most every two days while they are read (`instagram.statsDays`).
- **What.**
  - The run's id, times and outcome (posted, made, held, failed, nothing, crashed), the stage it stopped or was held at, the run mode and the reel's form.
  - Each gate's verdict and score.
  - Time per stage.
  - The Claude calls: how many, how many failed, tokens, API-equivalent cost, plan or key, per stage too, and the plan-limit waits and their time.
  - The studio: each checkpoint's answer (the owner's, a time-out's or a stop's).
  - The kit and medium of each beat (an id from the factory's own lists, else `other` or `custom`).
  - A posted reel's views, reach, likes, comments, shares, saves, average % watched, % still watching at 3 s and its age in days.
  - The factory's version and commit, and Node's version.
  - Days since install (`state/installed.json`, written by setup) and to the first reel, reels in the last 7 days and in all.
- **Never.** Its schema has no room for anything else. Every string is one of the code's own ids (`problemRun` refuses any other, and the backend's schema the same). So it holds no words of the reel or of yours: no title, caption, topic, note or comment. No path, name, e-mail address, account or handle. Nothing of the machine (system, GPU, memory). Tested (`tests/debugReport.test.js`, "never the system, a path, a name...").

**Issue report**

- **When.** When a session the launcher started ends (lib/directorSession.js `direct`), when something failed or was passed below the factory's own bar, and when a reel is finished:
  - an error, or a skill's session that failed;
  - a step that went on past a warning, or without a part it lost (a degraded path);
  - a reel that ended below the film gate.

  A run with none of these sends none, and a stop, the plan's limit and the network being down are none.
- **What.** What happened at which stage, the reason the factory gave, and up to 8 log lines each. A failed task's issue carries the session's own error lines. The factory writes no diagnosis: the session's own issues carry the `Flaw:` and `Fix:` lines the build skill writes in the job's `failed.md`, scrubbed like the rest. Every other flaw and fix is empty. The report also carries the run's id, times, outcome and final score, and the factory's version, commit and Node's version. It may name the reel's topic.
- **Never.**
  - A key, token, password or cookie: every `.env` and environment value whose name says it is one, the studio's key and `#token=`, the phone alerts' topic and bot token, anything shaped like a token.
  - An e-mail address, your account's name or git's `user.name`.
  - Your user folder. `C:\Users\<name>`, `/Users/<name>` and `/home/<name>` become `~`.
  - Your system, your files, reels or media.

  It is scrubbed before it is saved, and tested (`tests/debugReport.test.js`).

**Both kinds**

- **Where.** `POST <machine.backend>/api/factory/report` (https://coslynx.com) with your install token (`FACTORY_STORE_KEY`), at most 64 KB each. The backend files each report, unread, as a **public GitHub issue** on https://github.com/CosLynxAI/content-factory (label `run-report`), so anyone can read it. It keeps a one-way hash of the token, never the key or your IP. With no token, nothing is sent.
- **Kept.** Every issue report goes in `state/reports/<run>.json` and every run report in `state/reports/runs/<run>.json`, sent or not, for you to read. A send that fails waits in `state/reports/outbox/` (the newest 50) and goes with the next run. A run never waits on it or fails for it.
- **Opt-in.** Reports are opt-in: `npm run setup` asks once (Enter is no). The studio's Machine page has the switch (`reports` in `state/studio-settings.json`, which `GET/POST /api/settings` read and write). One switch covers both kinds. Until you switch it on, reports are still kept in `state/reports/` and nothing is sent.

## What leaves the machine

Only these, each described above: the factory's own reads of public pages (fetch, captures, library downloads from the library store, with no key, and the vault with your install token), the reports (when you opted in; they are posted publicly as issues), the voice text sent to ElevenLabs or OpenRouter when you set a key, the calls to Claude on your plan or key (what a session reads goes to Claude in those calls: a page's text, a screenshot, a frame of your footage). Your files themselves (footage, pictures, reels, the job folders) stay on this computer.

## Review packs

The studio's **Share for review** (`lib/review.js`) makes a zip of a reel's film for the people who must see it. Nothing leaves the machine: you send the zip yourself.

- A pack holds light copies: a 720 px film, its cover as a jpg, its caption and a manifest. Never the master, a file path, your own footage, the project or a key.
- The reviewers' notes come back as a file you **import**, kept in `<job>/review.json`, never in the event log or a report.

## What is left

These are Claude Code permission rules and the factory's own checks. They are not an operating-system boundary. Anything the rules miss runs with your account's rights.

- The scenes are code the session writes. They run in the render's Chrome, which reaches only this machine (a dead proxy, localhost exempt). So a scene can still reach services listening on loopback while it renders.
- A HyperFrames beat is code the session writes too. It runs in HyperFrames' own Chrome, which no proxy holds. Only the gate's scan of its text and the page's Content-Security-Policy keep it off the network. There is no network boundary.
- The workspace's engine files are checked byte for byte before the final render and when the director's session ends (`lib/agentWorkspace.js` assertWorkspaceIntact): a film from a changed workspace is failed, never used. Nothing watches the library while the director runs: only the deny rules above keep it unchanged.
- `ls` and `mkdir` accept any path.
- The judges judge a film. They do not prove it true. The facts are held in code before the film is made, the words it draws are not. You watch a reel before you release or post it.

For a stronger boundary, run the factory under its own operating-system user with no access to your other files.

## Disk

- **Made.** A finished job's media and workspace are cleared after `advanced.keepDays` (after a day when the disk is under `machine.minFreeGB`), before each make. A reel still waiting to post keeps its files (with the disk under the floor, the oldest are parked: the heavy workspace material goes, the reel and its project stay, and it still posts).
- **Posted.** Once it is posted, its job folder keeps only the record (`cleanup.js`): the ask, the source, the story, the brief, the checkpoints' answers, the outline board and voice timings, the caption and its credits, the events, the captions files, the project export, its stills and the cover. Its film moves to `state/posted/<job>.mp4`, for posting elsewhere. The newest posted films are kept there up to 1 GB. The oldest are deleted past that (`POSTED_CAP`; the newest is always kept).
- **Never posted.** A reel that never posts loses its media after `advanced.keepDays.unpostedMedia`. One still held keeps `reel.mp4` and its cover, so you can still release it.
- **Expiring.** Old workspaces, voice takes and debug captures expire on a schedule (`cleanup.js`).
- **A hard kill.** A render killed hard (a closed window, a killed process) leaves its frame spool (up to 20 GB) and its partial film in the workspace. The next make deletes them, whatever their age, and stops any render server the kill orphaned. It does this under the factory lock, so no render of its own is live.
