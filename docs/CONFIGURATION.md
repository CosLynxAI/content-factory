# Configuration

The factory reads three files.

- **`.env`** holds what is secret or differs per machine: API keys, the free install token and the host-pipeline wiring. Posting is a studio switch, and the Instagram account is in `channel.json`.
- **`config.js`** holds how the system works, as plain values. Each value has a one-line comment with its units and allowed values. It ships in git, and its section 1 is only the channel's empty template.
- **`channel.json`**, beside it, holds your channel. The studio's onboarding (`npm start`) writes it and its Channel page edits it, so you never edit `config.js` to make the channel theirs ([channel](#channel)).

Edit a value and save. The next run uses it.

```mermaid
flowchart LR
    ENV[".env<br/>keys · go-live · account · host"] --> CFG["config.js<br/>loads .env, holds how the system works<br/>section 1: the channel template"]
    CH["channel.json<br/>your channel (the studio writes it)"] --> CFG
    CFG --> DOC["npm run doctor<br/>types, ranges, typos"]
    CFG --> RUN["run.js · lib/"]
    DOC -.->|"a FAIL stops every command"| RUN
```

- `config.js` loads the factory's own `.env`. When there is none, it loads the `.env` in the folder above, but only when that one belongs to a host pipeline (it sets `FACTORY_ENABLED` or `FACTORY_HOST_DIR`). An unrelated one there (`~/.env`, say) is never read, and setup never writes to it. `npm run setup` gives a standalone clone its own `.env` (a copy of `.env.example`). A value already in the environment wins over the file (a CI secret, or a host that loaded its own `.env` first).
- `config.js` reads nothing from the environment except the `.env` names below. Child processes are the one exception. Every render is handed the render workers and GPU backend from `config.machine` explicitly.
- `npm run doctor` checks every value against a type and range schema (`SCHEMA` in `lib/doctor.js`, which holds exactly the settings on this page). It warns on a key `config.js` does not know, which is usually a typo. A wrong value is a FAIL. Every CLI command refuses to start on one, and names the value and what it takes. A form's `seconds` need at least 6 s between its ends.

**Contents:** [.env](#env) · [Recipes](#recipes) · [channel](#channel) · [instagram](#instagram) · [production](#production) · [topics](#topics) · [models](#models) · [budgets](#budgets) · [sources](#sources) · [voice](#voice) · [film](#film) · [music](#music) · [machine](#machine) · [quality](#quality) · [advanced](#advanced) · [host pipeline](#host-pipeline) · [For a company's account](#for-a-companys-account)

## .env

Copy `.env.example` to `.env`. The doctor looks at these by name only and never prints a value.

| Group | Name | What it is | Lands in |
| --- | --- | --- | --- |
| Keys | `OPENROUTER_API_KEY` | Optional. Used for ElevenLabs voices through OpenRouter, the hook's audition and Scribe's word timings. With neither this key nor `ELEVENLABS_API_KEY`, the voice is made on this machine (Kokoro-82M). Where that cannot run, the reels go unnarrated ([voice](#voice)) | `keys.openrouter` |
| | `ELEVENLABS_API_KEY` | ElevenLabs direct. When set, it is tried before OpenRouter. Either key is enough | `keys.elevenlabs` |
| | `FIGMA_TOKEN` | Optional. Your own Figma personal access token (Figma, Settings, Security, Personal access tokens, scope `file_content:read`). It reads a Figma file's colour styles, faces and logos into the brand kit from its link. It is sent to api.figma.com in `X-Figma-Token` and nowhere else. With none, a Figma link is refused with a note on how to make one | `keys.figma` |
| Install token | `FACTORY_STORE_KEY` | The free install token `npm run setup` fetches from coslynx.com. It goes as `Authorization: Bearer <token>` with every asset vault call, and with the opt-in run reports. Library files need no key. `npm run setup` and the doctor check it with the store | `keys.store` |
| | `FACTORY_OWNER_KEY` | The owner's only. The backend takes uploads with this key (`node run.js --store-upload`). Blank in every other copy | `keys.owner` |
| Claude | `ANTHROPIC_API_KEY` | Optional. An Anthropic Console API key (platform.claude.com/settings/keys, starts with `sk-ant-`). It is used only as the studio's Machine page says ([plan or API key](#claude-your-plan-or-an-api-key)), and only the factory's `claude -p` calls get it | `keys.anthropic` |
| Instagram stats | `FACTORY_IG_GRAPH_TOKEN` | Optional. An Instagram API token for the full stats ([Stats](#stats)) | `instagram.graphToken` |
| | `FACTORY_IG_USER_ID` | Optional. The account id, needed only with a Facebook Login token | `instagram.graphUser` (else `me`) |
| Host | `FACTORY_ENABLED` | The host pipeline reads it from its own `.env`. `true` ends each host run with a factory pass | (the host) |
| | `FACTORY_HOST_DIR` | The host repository (default: the folder above this one) | `host.dir` |

Four more names come from the environment and never from `.env.example`:

- `FACTORY_OFFLINE=1` (the tests set it) makes every library fetch fail the way a refused connection would. It also watches no film and downloads no model.
- `FACTORY_CHANNEL_FILE` reads another channel file in place of `channel.json`, or none with `none` (the tests).
- `FACTORY_LIBRARY` and `FACTORY_EMOJI` are set by the factory itself for the director session and the engine. The first is the library a workspace sees. The second serves `lib/emoji.js`, which hands the engine Noto Emoji's vectors from the library.

The example ships every key empty. The channel is never in `.env`. It lives in `channel.json`, laid over section 1 of `config.js` ([channel](#channel)).

The library path is not a setting. The agent's ffmpeg gate finds `library/` without loading the config. The library's own files and its freely licensed files (the CC0 music and sound effects among them) download from the library store (`machine.libraryStore`). The third-party films are never served by the store. Their recipes (`library/recipes.json`, [SETUP.md, step 2](SETUP.md#2-get-the-factory)) make each one on this machine from its public address: with the `downloadFilms` switch on (the default) the film is downloaded with yt-dlp and its frames cut from it; off, or where its site walls the download, it is viewed in your own Chrome (Claude in Chrome) and only its still frames are kept, for the agents to study. One repository is made from its GitHub code alone. No third-party music or sound effect is made or kept.

## Recipes

| You want | Change |
| --- | --- |
| Make the channel yours | Use the studio's onboarding (`npm start`) or its Channel page. They save `channel.json` over `config.js` section 1 and the sources in `topics`: `channel.topic`, `channel.form` (what kind of reel), `channel.subject` (what a reel may be about), `channel.audiences` (who, their shares), `channel.brief`, `channel.site` ([channel](#channel)), and its sources. Any subject works, such as a makeup brand, a bank or a cooking channel ([Make it about your subject](#make-it-about-your-subject)) |
| Reels about your own product | `channel.form: "product"` (or `"launch-story"` for its releases) and `channel.product`: its name, https address, logo file, pages and feeds ([the form](#the-form)). Its real screens come from `app` and `captures`. `app` is the running app's address, and a local one works too. Sign in once with `node run.js --app-login`. The film records the app in use, sharp, in the factory's own Chrome profile `state/app-browser/`. `demo: true` marks that account a test account, so the film acts on it (an onboarding, a create, a send). It never pays, deletes the account, signs out or changes its password. Every email address on its screens and each of `hide`'s words are blurred in every frame. `captures` is a folder of your own screen recordings and screenshots, named to the director in the reel's ask |
| Music-only reels that show the brand's craft | `channel.form: "showreel"`, with a brand brief that names the brand ([the form](#the-form)) |
| More reels for the second audience | Raise its `share` and lower the first's. The shares add up to 1 |
| No site line in any caption | `channel.site.every: 0` (or `channel.site.line: ""`) |
| Shorter or longer reels | Set the form's own length (`seconds` of each form in `lib/forms.js`). A launch film runs 30-120 s, a teaser 6-20 s. Or set one make's length with New reel's **Length** or `--seconds` ([the reel's length](#the-reels-length)) |
| Post for real | the studio's posting switch (Home, Posting), after a dry run ([SETUP.md](SETUP.md)) |
| Post only in the evening | `instagram.postHours: "17-23"` |
| One post a day | `instagram.dailyCap: 1` |
| Hold a reel or release one | `node run.js --hold <id> [--reason "..."]`, `node run.js --release <id>`. No hand edit of `state/queue.json` is needed |
| A cheaper, quicker film | Lower `models.director.effort` and `budgets.directorMinutes` |
| A cheaper research, logins check or caption task | Lower `models.tasks.effort` and `budgets.taskMinutes` |
| The places the research reads | `topics.subreddits`, `topics.feeds` |
| Other narrators to audition | `voice.cast` (ElevenLabs premade names, or your own voice ids with an ElevenLabs key) |
| ffmpeg or bun not on PATH (a portable ffmpeg, a custom bun install) | `machine.toolDirs: ["C:/ffmpeg/bin", "~/.bun/bin"]` |
| Pin the render GPU backend | `machine.renderAngle: "vulkan"` (or `d3d11`, `metal`, `gl`) |
| Keep job media longer | `advanced.keepDays.unpostedMedia` |

## Make it about your subject

The format is fixed: short films made by the film engine, with the look's craft rules. What kind of reel they are is set by `channel.form` ([the form](#the-form)). What they are about is up to you. The code names no subject: what needs one reads `channel.subject`, and the director reads the whole channel. A makeup brand, a bank or a cooking channel sets these in `channel.json`, through the studio. `config.js` ships them empty.

**The subject block** (`channel.subject`). The idea step (`node run.js idea`) and the writers read it.

| Key | What it is |
| --- | --- |
| `scope` | What a reel may be about, in one sentence |
| `nearMisses` | Tempting topics that are off subject, however interesting |
| `commonWords` | Words so common in this subject that sharing one does not make two titles alike. An entry is a word or a phrase, matched whole (`"app"` never matches `"apple"`); a final `*` stands for any further letters (`"cyber*"`); spaces around one are ignored, with a WARN |
| `viewerWorld` | What "names the viewer's world" means (`["your phone", "your bill"]`) |
| `stakes` | What makes a reel matter to the viewer |
| `classes` | The kinds of reel, `{ "a-key": "what it is about" }` |

The doctor checks every key: its type, and that `scope`, `stakes`, at least one `viewerWorld` phrase and one class are there. Classes must be keys of a-z, 0-9 and `-`. A `*` anywhere but the end of a word is a FAIL.

**The sources** (`topics`). `topics.subreddits` and `topics.feeds` live in `channel.json` with the subject: the research reads them as the places the audience talks, beside the ones it finds.

## config.js, section by section

Defaults below are the shipped values. The doctor's allowed range follows each one where it is not obvious.

### channel

Section 1 of `config.js` is the channel. It holds what the reels are about and the subject's words, who they are for, how long a reel runs, how the brand sounds and looks, and the line some captions end with. **`config.js` ships it as an empty template. Your channel lives in `channel.json` (below), which the studio's onboarding writes, and you never edit `config.js` to make it.** The director and the skills read it through `lib/channel.js` and `lib/subject.js`. No other file names a channel, a subject, an audience or a site ([Make it about your subject](#make-it-about-your-subject)). A fresh copy has no channel yet. The studio opens on its onboarding, and the doctor gives one FAIL (`channel: none yet`, fix: run `npm start`). Every other command stops with one line that sends you there. The tables below give the template's value as each setting's default. Once there is a channel, the doctor's first line says what the setup makes:

**channel.json:** the studio's Channel page (`npm start`, then Channel) saves the channel to `channel.json` beside `config.js`. `config.js` reads it over section 1 and the topic sources (`topics.subreddits`, `feeds`). An object is merged key by key, and a list or a value is replaced whole, so the file holds only what differs from `config.js` (`lib/channelFile.js`). An update of the factory never touches it (git ignores it). The doctor checks its values with every other setting and names them as `channel.json ...`. A file that is not a JSON object of `channel` and `topics` is a FAIL that stops every run. The factory never falls back to `config.js`'s own channel without telling you. Delete the file to go back to the empty template (and the onboarding). The studio's setup (docs/STUDIO.md, The setup) writes it too, question by question, with the research it proposes and you accept.

```
INFO  channel: reels about how AI video, AI agents and the short-video algorithms actually work, for creators 45% (solo creators and small brands who post short video on Instagram and TikTok), marketers 30% (marketers and agencies who make short video for brands and clients), builders 25% (founders and builders who automate their content and their work with AI)
```

| Setting | Default | What it does |
| --- | --- | --- |
| `topic` | `""` | What the channel is about. The director's task calls it "a channel on `<its platforms>` about `<topic>`". `subject` says in detail what a reel may be about |
| `name` | `""` | The channel's name, as the studio (`npm start`) shows it in its sidebar and its tab |
| `brand` | `{ source: "", palette: [], faces: {}, logo: {}, shots: [], files: [] }` | The brand's kit, which replaces the one accent colour. It holds `source` (its page), `palette` (`{ hex, role }`, with the roles `ground`, `ground-alt`, `ink`, `accent`, `accent-alt`, `surface`, `muted`), `faces` (`display`, `text`, `mono`, each `{ family, file, weight, licence }`), `logo` (`full`, `mark`, `onDark`, `onLight`), `shots` (its pictures) and `files` (`{ kind, file, note }` of `clip`, `model`, `lottie`, `rive` or `guide`). The files sit in `brand/` beside `channel.json`. They are never in git and never in a release, since the faces and logos are the brand's and the factory ships only what it may. The studio's Channel page reads the kit from your site (the page's colours, faces and logo) and takes your own uploads (fonts, SVG and PNG logos, WebP and HEIC pictures, a PDF guide, a GLB or FBX model, a Lottie or Rive file, a clip). The doctor checks the shape and that each file is in `brand/`. The director, its beat builders and the film judge read it. The film stays in the brand's own world: its colours, its faces, and its logo drawn as the file, never redrawn. A channel with no kit keeps the film's own look |
| `language` | `"en"` | The language of every spoken and on-screen word, as a BCP 47 tag (`"en"`, `"fr"`, `"pt-BR"`). It stays English unless you change it in `channel.json` by hand. The writers and judges are told it. Research pages that declare another language (their `lang`) are left out, but the brand's own pages (`product.pages`, `product.url`) never are. Nothing filters a page by the script it is written in. The page capture asks for it, and hashtags may be in any script. The voice speaks it through ElevenLabs' multilingual voices. The local Kokoro voice is English only, so with no narration key a reel in another language is unnarrated (the doctor says so). Captions break by the language's own punctuation. The English little-word rules apply to English alone |
| `compliance` | `{ lines: [], forbid: [] }` | For a regulated brand (finance, health, alcohol, legal, real estate). The setup asks when the subject reads as one. `lines` holds up to 10 of `{ text, when }`. `text` sits word for word in the caption and in the last line's key words. `when` is `""` (every reel), or comma-separated words that make the line due when the script says one of them. `forbid` holds up to 50 words or phrases that no line, key word or caption may hold. The director reads both with the channel (THE CHANNEL'S COMPLIANCE, `lib/channel.js`), and the film measures note a due line the frames never show legibly (lib/mandatory.js) |
| `form` | `""` (the onboarding sets it) | The form a reel takes when its brief names none: `"explainer"`, `"product"`, `"showreel"`, `"launch-story"`, `"story"`, `"launch"`, `"brandfilm"`, `"testimonial"` or `"teaser"` ([below](#the-form)). An audience may name its own. A make's brief (New reel's **Make it as**, `--form`) picks its own |
| `stories` | `"stories"` | The folder of your own true stories that a `"story"` reel tells, one `.md` or `.txt` file each, in your own words. It is a path from the factory folder (`""` = none) ([below](#the-form)) |
| `product` | `{ name, url, logo, pages, feeds, app, demo, hide, captures, kind, inUse }` (all empty) | The product a `"product"` or `"launch-story"` reel is about ([below](#the-form)). It stays `""` and `[]` while no form needs it. |
| `audiences` | `[]` | Who the reels are for: 1-4 audiences ([below](#the-audiences)) |
| `frame` | `"9:16"` | The frame a reel is made in when its brief and form name none ([below](#the-form)). The values are `"9:16"` (Instagram's full-screen reel, 1080x1920), `"3:4"` (1440x1920), `"4:5"` (1536x1920) or `"16:9"` (1920x1080). The film engine, the HyperFrames beats, the captions, every prompt and the safe areas follow it (`lib/frame.js`). The platforms' overlay bands (`platforms`, below) are kept clear on 9:16 only. The other frames keep a plain margin of 6% of the short side. Type is sized in phone points (a feed fits the frame's width to the phone, about 390 pt), so a word reads the same size on 16:9 as on 9:16. 16:9 captions are one line at 16 pt, a tenth of the frame up. All four are supported. Every example scene of the engine lays out at each (16:9 sets side by side what the tall frames stack), so a reel is laid out for its frame and never cropped from 9:16 |
| `platforms` | `["instagram"]` | The platforms the reels are made for: one or more of `"instagram"`, `"tiktok"`, `"youtube"` (Shorts), `"x"` and `"linkedin"` (the studio's **Made for**, beside the frame). `lib/platforms.js` keeps one table with each platform's safe zone on 9:16, its caption and hashtag limits, where its link goes (the bio, the first reply, the first comment or the description's first line), its length limit, its preferred frames and the zones a paid placement leaves. Each number was checked against the platform's own pages on 2026-10-30 (`VERIFIED`). The picture keeps the strictest zone of them all. On 9:16, everything to read sits inside the box every platform leaves clear, with the captions in its foot (Instagram alone: x 90..930, y 250..1340, captions 1180..1340; with YouTube too: y 288..1248). Since 2026-11-04 no step writes the platforms' posts (the post copy and the per-platform deliveries were deleted with the old run chain). The factory posts to Instagram only. |
| `subject` | empty | What a reel may be about, the subject's words, the topic classes and examples ([Make it about your subject](#make-it-about-your-subject)) |
| `brief` | `""` | The brand brief, inline markdown, the same for every audience ([below](#the-brief)). `""` = none. At most 4,000 characters |
| `persona` | `{}` | The writers' point of view, the same from reel to reel ([below](#the-persona)). All optional. Left out = none |
| `story` | `{}` | The brand's story platform: its customer, the problem in their way, what it stands for, its proofs and the change it promises ([below](#the-brand-story)). All optional |
| `house` | `{}` | The channel's house rules, binding every reel: recurring characters, required or only kits, allowed forms, a theme and other rules ([below](#the-house-rules)). All optional |
| `format` | `{}` | The channel's series format (`lib/seriesFormat.js`): its signature (faces, captions, emphasis, accent, neutrals, grade, opener, sound set, joins) and fixed parts (`brand/format/`), proposed from the brand kit at onboarding, then yours to write, edit or reset on the Channel page. Every new reel stages its parts into the workspace's `src/series/` and the director reads the format in `references/format.md`, and the novelty rules never count it as a repeat |
| `goal` | `"both"` | What the reels are for: `"trust"`, `"reach"` or `"both"` ([below](#the-brand-story)) |
| `accounts` | `{ instagram: "", tiktok: "", youtube: "", x: "", linkedin: "" }` | The brand's own handles, without the @ (`""` = none there). Reels post to the `instagram` one. Before every post, and before its numbers are read, Claude in Chrome checks that your normal Chrome is logged in as it (its profile shows its own Edit profile button). Otherwise it posts or reads nothing. The research reads all of them for the brand's own profile. The doctor FAILs another platform's key, or a value that is not a handle |
| `site.line` | `""` (until the product's website exists) | A plain line a caption can end with. `""` = never. One line of at most 150 characters, with no #hashtag or @handle |
| `site.every` | `4` | At most one reel in this many carries the line (0 = never, 1 = every reel; 0-50) |
| `offer` | `{ keyword: "", sends: "", how: "" }` | A comment offer: the word a viewer comments and what they are sent for it ([below](#the-offer)). `keyword: ""` = none |
| `captions` | `{}` | The brand's caption look, when it keeps one: any field of a film's caption plan ([ENGINE.md](../engine/ENGINE.md) section 8, for example `{ face: "SchibstedGrotesk", weight: 700, case: "lower" }`), held on every reel over the film's own plan. `{}` = none: each reel sets its captions for its own film |

#### The reel-quality switches

Four switches decide how far the factory reaches for the best reel. Each is on unless you turn it off, in `npm run setup` (step 6b) or on the studio's Machine page (Reel quality), where each has one plain line. They are studio settings (`state/studio-settings.json`, `lib/checkpoints.js` `QUALITY`) and are not values in this file. `npm run doctor` names any that is off.

One toggle per reel decides what material and music it may take: **This reel is an ad** (New reel, `node run.js --make ... --ad`, a make request's `"ad": true`; the job's `brief.json` keeps `ad: true`, `lib/campaign.js` `ad`). A reel that is no ad, the default, takes the best material and music wherever they are: any public picture (a Pinterest pin, a film still), GIF, video (a film's scene, a video page's seconds), sound or 3D model, each analysed before use and credited in the caption, and any music, a trending song's own recording mixed in. An ad is a paid placement and is licence-clean: files only from openly licensed sources (Unsplash, Wikimedia Commons and Openverse under CC0 or CC BY, public-domain and US government works, museum open-access works, Poly Haven, archive.org's open items) and captures of the very page a line is about; music only the CC0 tracks and the ones you add; every claim held to its facts; the ads safe zone kept.

| Switch | On (the default) | Off |
|---|---|---|
| `downloadFilms` | A reference film a reel's agents study is downloaded from its public source (yt-dlp), so they study its whole motion and sound. It is deleted when that reel's run ends, whether it finished, was held or failed. Its frames stay | Still frames read from each film's public page in your browser |
| `viewPlatforms` | Research and viewing on Instagram, X and YouTube: reference films there | Those films are read from their written study |
| `aiLabel` | The reel's file carries an AI-generated mark, and posting turns on Instagram's AI label | Neither, except a reel with a generated voice: posting still turns its label on (Meta names AI-narrated reels) |
| `autoResearch` | A month-old market research runs again by itself, never beside a reel | Home offers the refresh as one click |

**A business account gets no trending track.** Meta lets an Instagram business account use only its own commercial music library, and it may mute other music. So on a business account, a reel's music comes only from the CC0 tracks and the tracks you add, as an ad's does. The login check (`lib/siteLogins.js`) reads the account's type from its own profile and professional dashboard. Setup asks when it cannot tell, and the Machine page sets it (`igAccount`). Setup and the studio each say once what a business account loses and how to switch to a creator account (Instagram: Settings, Account type and tools, Switch to creator account). A creator or personal account gets the track mixed in, and Instagram recognises and credits the song itself.

Posting from your Chrome stays off until you turn it on (Home, Posting).

**The market research is state in `state/market.json`.** What the studio's onboarding finds of the market goes straight there, dated, with no click. That covers the competitors, creators' accounts on short-video platforms (up to 100), their outlier reels, their ads in the public ad libraries (the longest-running first), the formats trending now, the market map, and where the audience talks and what it says. An agent on the research skill finds all of it and `node run.js market record` checks and keeps it (`lib/research.js`), and each make hands its director the newest of it (`references/market.md`). Once the last read is a month old, the studio starts the research again by itself (the Research starts by itself switch; with it off, Home offers it as one click). What the research proposes for the channel itself waits in the studio for your yes: the audiences' profiles, the feeds and subreddits, the brief and the point of view.

#### The form

`form` says what a reel is, for the whole channel. An audience may carry its own `form`, so one channel can make explainers for one audience and product reels for another. `lib/forms.js` holds each form's rules, and the job's brief carries them. No form is assumed. The onboarding asks for it, or its research proposes one for you to check.

Each ending below is a default: a close your brief gives replaces it.

| Form | What it is | Where its reels come from | How it ends |
| --- | --- | --- | --- |
| `explainer` | one cause and effect the viewer did not know, shown working and narrated, landing on the reveal | a make's brief: a page, a question or a topic | the reveal landing, on screen; something to do only where the reveal hands one |
| `product` | one thing the product does for the viewer, narrated. The story chooses its role (hero, guide or turn, proof or resolve), and it is seen working in its real interface where the story needs proof | a make's brief about one feature `product.pages` show. Every claim is a sentence quoted from those pages (no testimonial, rating, price, result, "best" or comparison they do not hold) | the product's real logo, its name and its address on the last frame. The caption ends on the address |
| `launch-story` | a short narrated story whose cast (people, characters or the product's own objects and interface) carries the product's newest release | a make's brief about a release (`product.feeds` lists them), with one or two facts from the product's pages | the release's name, with the logo and the address |
| `story` | one true story of your own, told in your own words and narrated in the first person: problem, pursuit, payoff, climbing to the raw moment | a make's brief naming one of the files of `stories`. Each sentence is a fact a line may shorten and never add to, and nothing is read from the web | the payoff: what changed for you, or the open question your story leaves |
| `showreel` | the craft is the subject. Range shown at its extremes, every scene handing on to the next, cut to the music, with no narration | a make's brief, the brand brief and the library's techniques. It claims nothing the brand brief does not hold | the brand's name or mark, as the brand brief writes it |
| `launch` | a launch film for a product or a release. Its result comes first, shown in its real interface or in hand, cut to the music with every move heard, with no narration. It is the film a launch page or X carries | a brief that says launch, introduce or reveal (a make) | the product's name, its address and the offer, with the logo |
| `brandfilm` | what the brand believes, refuses or stands for, narrated over a world made for it, with the product only where it settles the belief | a brief that states a belief (a make) | the brand's line and mark |
| `testimonial` | a customer's own recording or words, told as their story with the product where it changes it. Their voice, cut on their words | a customer's recording or words given in the brief (a make) | their result, the product's name and the offer |
| `teaser` | a withheld reveal. A fragment raises what it is, cut to the music, 6-20 s, and is never answered before the last beat | a brief that announces something coming (a make) | the name and the date |

A make (New reel, `node run.js --make`) is not tied to the channel's form: its brief may pick one (**Make it as**, `--form`), and the job's `brief.json` keeps it. An ad (the reel's one toggle, above) is no form: a film that is an ad holds every claim to its facts, whatever its form.

Every form carries its delivery in fields (`lib/forms.js`; the doctor checks their shape):

| Field | Values | What it sets |
| --- | --- | --- |
| `voice` | `narrated`, `none`, `speaker`, `any` | whether the film is narrated (`speaker`: the owner's own footage speaks; `any`: a target's grammar may drop it) |
| `lead` | `voice`, `music`, `both` | who carries the sound: a bed under the voice, or the track chosen by its energy and drops with the picture cut to its bars |
| `frames` | the master first | `launch`: 16:9; `brandfilm`: 16:9; `testimonial`: 9:16; `teaser`: 9:16; `[]`: the channel's frame. The other frames listed were cuts, and no step makes them since 2026-11-04 |
| `seconds` | `[min, max]` | the length band (6-180 s) |
| `product` | roles of `hero`, `guide`, `turn`, `proof`, `resolve` | the parts the product may take in the story. A form that lists none asks for none |
| `brand` | `world`, `accent` | the brand's palette, faces and logo hold every frame, or only the channel's accent |
| `hook` | `show`, `question`, `statement`, `mystery` | how the film opens |
| `offer` | true, false | the close may sell, a launch saying "now available" and "try it", the offer held to the product's own words |
| `firstPerson` | false, `owner`, `brand` | who may say "I" or "we" (`brand`: only on a channel whose brand is the owner's own) |
| `shelf`, `pick` | text | the tag its reference films carry in `library/shelf.json`, and the line the brief's reader matches |

The target's grammar (the film the story is matched to) is laid over the form. Its narration or none, spoken-word band, close, pace and use or reveal win over the form's defaults.

`product` is `{ name, url, logo, pages, feeds }`:

- the product's name and its https address, both on the last frame;
- its logo, a file path from the factory folder, copied into the reel's material as it is and placed as it is on the last frame, never redrawn;
- the https pages whose words are its facts, fetched by the factory and captured as material;
- the https feeds whose newest items are its releases.

A brand with no site is fine. With no readable page, the channel's own words (the brand brief and `channel.story`) stand as its page. The last frame then names the product's address, else the brand's handle (the first account under `accounts`).

The doctor FAILs a `"product"` or `"launch-story"` form (the channel's or an audience's) with no product name, or with no page and no brief, story platform or recordings (`captures`) to quote. It also FAILs a logo path that names no file. It WARNs on no address and no account to show on the last frame. It WARNs on a `"launch-story"` with no feed, since its release is then whatever New reel's brief says. It WARNs on a `"showreel"` with no brand brief, since it has no mark to end on. It FAILs a `"story"` form with `stories: ""`, and WARNs while the folder holds no story. A showreel needs no narration key. When no audience's form is narrated, the doctor asks for no key.

`stories` is a folder of your own true stories, one file each, in your own words. A first line that is a `# heading` is the story's title. Otherwise the first line is. Every sentence of three words or more is a fact the reel may shorten and never add to (no detail, feeling, quote or person the story does not hold). A story reel is the only one whose voice says "I".

#### The audiences

Each audience is `{ key, share, who, insider, subreddits, feeds, form, profile, awarenessStage }`, the last three optional. The first one listed is the main audience.

| Field | What it is |
| --- | --- |
| `key` | A short name of a-z, 0-9 and `-`, each used once. Never `all`, which is New reel's **Everyone**, every audience at once (STUDIO.md) |
| `share` | Its part of the reels, above 0 (the shares add up to 1, within 0.01) |
| `who` | Who they are, as every prompt names them: `"solo creators and small brands who post short video on Instagram and TikTok"` |
| `insider` | `true` for an audience that works in the subject itself |
| `subreddits`, `feeds` | Its own sources, besides `topics.subreddits` and `topics.feeds` (names without `r/`; https feed URLs) |
| `form` | Optional. This audience's own form ([the form](#the-form)), in place of `channel.form` |
| `profile`, `awarenessStage` | Optional. What the channel knows of them, `{ life, problem, tried, objections, desires }` (a line each, at most 400 characters), and how aware they are (`"unaware"`, `"problem-aware"`, `"solution-aware"`, `"product-aware"` or `"most-aware"`). The research reads both |

A make may name its audience; the job's `brief.json` keeps it. Since 2026-11-04 no run picks an audience by its share.

#### The reel's length

A form's `seconds` is the one place a reel's length is set. One make can set its own (New reel's **Length**, `--seconds`, the brief's). The director writes the script to it (`lengthOf`, `lib/forms.js`, which the voice verb prints). A story with one turn fills the short end. A case that names its source, shows the mechanism, proves it and finds it again in other places uses the top of the range.

#### The creative brief

A make's brief is more than a sentence. The job's `brief.json` keeps:

- the objective, the proposition and the tone;
- what must be in the film (the logo, an address, a price, a date, a legal line, any text) and what must not;
- where it runs (`organic`, `event`, `website`), and `ad: true` when it is an ad (a paid placement: [the toggle](#the-reel-quality-switches));
- the offer and call to action;
- the length and the frames.

You fill it in New reel (**Make it as**, **Must be in it**, **Length**, **Frames**), and the director reads it. Each mandatory is then looked for in what the render drew (`lib/mandatory.js`: the type up for 0.3 s or more, the pictures drawn). When the frames never show one, the film measures say so, naming it as written.

#### The brief

The brand brief is the channel's, the same for every audience. It covers tone of voice, words to use and avoid, the topics the channel never covers and its call to action. The look comes from the brand kit (`channel.brand`). The director follows it. The facts and the factory's checks still win. A brief never adds a claim, lifts a banned word or turns a reel into an ad. The brand kit's colours, faces and logo stay in every film while the layouts and motion keep changing. Nothing cuts a brief. One over 4,000 characters is a doctor FAIL.

#### The persona

`channel.persona` is the point of view every writer of the reels writes from, kept the same from reel to reel. It is never a character, a mascot or a narrator on screen. It is `{ purpose, worldview, pain, weakness, enemy, hooks, stances }`, every field optional:

- `purpose`: what the channel is for, for its audience;
- `worldview`: what it believes that others in its niche don't;
- `pain`: the audience's pain it keeps coming back to;
- `weakness`: an honest limit it admits;
- `enemy`: a common enemy it shares with the audience (a practice, a myth or a design, never a person or a company);
- `hooks`: its hook style, how its openings work (the research proposes one from the brand's best posts);
- `stances`: up to 5 hills it will die on.

The director writes from it (the prep and story skills: its worldview and its enemy decide what the film argues). It steers which side a reel takes, what the hook challenges and how the lines talk. The facts, the brand brief and the factory's checks win over it. The judges never read it, so they stay independent. The doctor FAILs a persona that is not an object, a key other than those seven, a `purpose`, `pain`, `weakness` or `enemy` over 200 characters, a `worldview` or `hooks` over 240, and `stances` that are not a list of at most 5 non-empty lines of at most 140.

#### The brand story

`channel.story` is the brand's story platform. The onboarding's research drafts it from the brand's own pages and profile, and the owner accepts or edits it (the studio's **Brand story** step and Channel page part). Its fields:

- `customer`: who (240 characters);
- `want`;
- `problem`: the outside problem in their way;
- `feeling`: what is under it (200);
- `proposition`: what the brand stands for, in one sentence;
- `origin`: why it exists (300);
- `before` and `after`: the change it promises (200 each);
- `proofs`: at most 5 lines of 200 characters, in the brand's own words (the product's own-words tier of facts);
- `use` and `avoid`: words to use and leave out, at most 12 of 40.

Every field is optional, and nothing in it is shown or quoted on screen. The director reads it beside the persona. It never appears as a character on screen.

`channel.goal` is `"trust"`, `"reach"` or `"both"`. `"trust"` aims at followers who should believe the brand (a mechanism or a proof). `"reach"` aims at strangers who send the reel on (a broad topic). The research reads it.

#### The house rules

`channel.house` is the owner's own word on every reel (STD-18), set in the studio's **House rules** step and on the Channel page. Every field is optional:

- `characters`: each `{ name, images: ["brand/house/<name>/<file>"], description, appears }`, with an uploaded picture or a description for a drawn one. `appears` is `"every"` (somewhere in every reel), `"hook"` (the first 3 s), `"close"` (the last 3 s) or `"director"` (its choice).
- `kits`: `{ must, only }`, the kit ids or mediums of `node run.js kits` that every reel uses, or the only ones it may use.
- `forms`: the kinds of reel allowed. The brief's pick, New reel and the channel's form keep to them.
- `theme`: a world every story lives in, in words.
- `rules`: other must-dos and must-nots.

An uploaded character is cut out of its background once (the lift gate's subject matte) into `brand/house/<name>/<file>.cut.png`. A described one is drawn by the first reel that needs it, rendered alone on a transparent ground, and kept there with its code. Every later reel places that cut-out as it is, never redrawn.

The rules reach the director as THE HOUSE RULES, above craft, and the story is built inside the theme. The judge's sheet carries the rules, and a miss is a cause the director fixes. The novelty and look-variety rules never count a house character, kit or theme as a repeat. You are responsible for the rights to a character you upload. The doctor checks the shape (a FAIL), warns when a picture is missing from `brand/` or a kit is unknown, and FAILs a channel or audience form the rules do not allow.

#### The site line

Whether the screen names an address depends on the form (`close` in `lib/forms.js`). The product, launch, launch-story and testimonial forms close on the product's real logo, name and address. The teaser closes on the brief's name and date. The explainer, story, showreel and brandfilm name no site in the narration or on screen. `site.line` is due on a caption when the line is set and none of the last `every - 1` reels that went out or wait to go out carried it (`siteLineDue`, lib/instagram.js); the ledger marks that reel `siteLine: true`. Since 2026-11-04 no step writes a reel's caption, so nothing adds it yet.

#### The offer

`offer` is `{ keyword, sends, how }`. `keyword` is one word of 2-24 letters or digits, with a letter among them, that a viewer comments (`"GUIDE"`). `sends` is what they are sent for it (`"the one-page checklist"`), and `how` says how (`"by DM within a day"`, optional). With a keyword, a reel's close ends on it: the comment "GUIDE" and what it sends. A link goes only in that message, never in the caption or a comment. The factory sends no message itself, so set a keyword only when someone, or a tool of yours, answers the comments. With none (the default), a reel promises nothing.

**The doctor** FAILs:

- a `form` that is not one of the nine (the channel's or an audience's);
- a form of this release whose delivery fields are missing or not one of their values (the shape check of `lib/forms.js`);
- a product its forms need but that is not set ([the form](#the-form));
- an audience list of the wrong shape (the fields above), or shares that do not add up to 1;
- a subject block of the wrong shape;
- a brief over 4,000 characters;
- a site line that is not one plain line;
- an offer keyword that is not one word of 2-24 letters or digits with a letter among them (in any script);
- an offer's `sends` or `how` that is not one plain line with no web address, no figure and none of the words the gates reject ("within a day", never "within 24 hours");
- a keyword with nothing in `sends`.

It WARNs on an audience or subject field it does not know (a typo), on a word-list entry with spaces around it, and on an offer's `sends` or `how` with no keyword. An audience's optional fields are each fine left out. Of those, it FAILs a `profile` that is not an object of its five keys, each a string of at most 400 characters, and an `awarenessStage` that is not one of the five (`""` is not set).

### instagram

| Setting | Default | What it does |
| --- | --- | --- |
| `graphToken`, `graphUser` | from `.env` | The stats' API token and account id ([.env](#env)). Posting is the studio's switch (Home, Posting), and the account it posts as is `channel.accounts.instagram` |
| `dailyCap` | `2` | Most pieces published in any 24 hours (1-50) |
| `minGapMinutes` | `180` | Least time between two published pieces (1-10080) |
| `postHours` | `""` (any time) | This machine's local hours when a post may go out. `"17-23"` posts from 17:00 to 22:59 (end excluded). `"22-2"` wraps past midnight. Outside them, a piece waits, rendered |
| `stats` | `"auto"` | How the posted pieces' numbers are read: `auto` (the API with a token, else the brand's profile in the logged-in browser while posting is on), `api`, `web` or `off` |
| `statsEveryHours`, `statsDays` | `20`, `14` | A posted piece's numbers are read at most this often, for this many days after it went out |
| `graphHost` | `"graph.instagram.com"` | `graph.instagram.com` (Instagram Login) or `graph.facebook.com` (Facebook Login) |
| `graphVersion` | `"v25.0"` | The Graph API version in the request path (`""` = unversioned) |

#### Stats

The posting pass reads how the posted pieces did and keeps the numbers on their ledger entries (`stats`, `permalink`). `node run.js --stats` reads and prints them. Give the factory the full set if you can:

- **With an API token** (a Business or Creator account): set `FACTORY_IG_GRAPH_TOKEN` to a long-lived token from the [Instagram API with Instagram Login](https://developers.facebook.com/docs/instagram-platform/instagram-api-with-instagram-login) with the `instagram_business_basic` and `instagram_business_manage_insights` permissions. The factory refreshes it weekly (`state/instagram-token.json`). A Facebook Login token works too, with `instagram.graphHost: "graph.facebook.com"` and the account's `FACTORY_IG_USER_ID`. You get views, reach, average watch time, the share of viewers who skipped in the first 3 s, shares, saves, likes and comments. Instagram can take up to 48 hours to report them.
- **Without one**, while posting is on in the studio, one read-only session on the research skill (its section The posted reels' numbers; `node run.js stats` prints the task and `stats record` keeps the answer) opens the brand account's reels in your own Chrome (`channel.accounts.instagram`). It reads the plays on its grid, then opens each reel of the last `statsDays` for its likes, comments, day and caption. It types nothing and clicks nothing but the reels. It reads nothing when that profile is not the logged-in account's own (no Edit profile button) or the handle is unset. It runs at most every `statsEveryHours`, on `models.tasks`, within `budgets.taskMinutes`.

A piece may be posted in the ledger but missing from the account (deleted, or lost after its Share). Once two reads a day apart miss it, it is flagged (`missingAt`) with a warning and not looked for again. A piece whose Share was never confirmed (`unconfirmed`, or left `sharing` by a run that ended after the click) and that turns out to be live is marked posted, at the time of its Share click.

### production

| Setting | Default | What it does |
| --- | --- | --- |
| `maxAttempts` | `2` | Kept for the ledger's older entries and read by nothing since 2026-11-04: every reel starts from a make you ask for, and no run picks a story or tries one again by itself (1-10) |

### topics

The places the audience talks, kept in `channel.json` with the channel ([Make it about your subject](#make-it-about-your-subject)). The research reads them beside the ones it finds.

| Setting | Default | What it does |
| --- | --- | --- |
| `subreddits` | `[]` (the channel's own, from `channel.json`) | The communities the research reads, names without `r/` |
| `feeds` | `[]` (the channel's own, from `channel.json`) | News feeds (https URLs) the research reads |

### models

The factory makes no model call of its own: each session it starts runs Claude Code (`claude -p`) on this machine, signed in with your Claude plan (or an API key, [below](#claude-your-plan-or-an-api-key)). Claude Code is required today: no other agent is supported yet. A skill session reads only the factory's own `.claude/` settings (its subagents, and its skills linked from `.agents/skills`, `--setting-sources project`), and every other call runs with `--safe-mode`, so this machine's own Claude Code setup (its CLAUDE.md, plugins and their hooks, skills and output styles) never steers a reel (`claudeArgs`, `lib/opus.js`). The doctor FAILs a Claude Code CLI that has no `--safe-mode`. `effort` is `low`, `medium`, `high`, `xhigh` or `max`.

| Setting | Default | What it does |
| --- | --- | --- |
| `model` | `"claude-opus-5-5"` | The model of every stage that names none |
| `effort` | `"xhigh"` | The effort of a call that names no stage |
| `maxOutputTokens` | `128000` | Floor of Claude Code's per-response output cap (16000-256000). Thinking counts against it |
| `plan` | `""` | Your Claude plan. `""` reads it from Claude Code's sign-in. `"pro"` runs every stage one effort step lower (xhigh to high, high to medium) to fit Pro's limits. `"max"` and `"ultra"` run as written |
| `director`, `tasks`, `filmView` | `{ model: "", effort: ... }` each (the table below) | Per stage. `""` takes the defaults above |
| `directorAgent` | `""` | The agent every skill session runs on when no chat is open (the studio's New reel and research, `node run.js --make`, `node run.js --task`). `""` is Claude Code, `claude -p` on the skill, at `director`'s model and effort for a film and `tasks`' for the rest. Leave it `""`: Claude Code is the only agent supported today. Another agent's headless command would run with none of the factory's fence (its deny rules and verb allow-list are Claude Code's, so it could read `.env` and other jobs), and is not offered until that fence is built. The session's stream goes to the job's or task's `director.jsonl` |

| Stage | Effort | What it runs |
| --- | --- | --- |
| `director` | `xhigh` | The director session (`node run.js --make`, New reel): a Prep session on the `prep` skill that writes the story and gathers its material, then a Build session on the `build` skill that directs the beat builders (a fix round opens only the beats the judges' defects or your notes name) and calls every fix. Its subagents run on the models their files in `.claude/agents/` name: the beat builders and the film judge on Opus, the material scout and the gold study on Sonnet |
| `tasks` | `high` | Every skill session that is not a film, started by the studio, `node run.js --task` or the doctor: the research skill (the market, the competitors' outliers, the week's trends and questions, the brand's own accounts, a channel setup, the posted reels' numbers), the onboard skill (the logins check, a make's own channel), the post skill (the caption, and the posting session) and the gold-study skill when the owner's scripts ask it. Its time is `budgets.taskMinutes` |
| `filmView` | `low` (model `"sonnet"`) | The film viewer. For each library film, one Claude in Chrome session opens its public page in your own Chrome (or, where that page is gone, the video file its maker publishes). It runs three fixed scripts that take the still frames its agents study (lib/filmView.js). It only follows steps, so the smallest model does the job |

No stage runs at max. At max a call spends most of its time thinking where it should build, look and fix.

The director's subagents take their model and effort from their files in `.claude/agents/`, each matched to its job: `beat-builder` Opus at `high` (the beats' craft; `xhigh` thinking on every edit of a page cost more than it gained), `film-judge` Opus at `xhigh` (the calibrated, blind verdict: pinned so the director's setting never moves it), `gold-study` Sonnet at `high` (reading reels by sight), `material-scout` Sonnet at `medium` (fetching named material). No stage runs on a costlier model than Opus: a reel's spend is mostly its context re-read on every turn, which the lean loop cuts.

Every call leaves a receipt: the stage, the model and effort it ran at, how many turns it took, its time, its cost and whether it ran on the plan or the API key. A toolbox verb's call is logged to the job's `calls.jsonl`, and the director session's stream to its `director.jsonl`.

#### Claude: your plan or an API key

The factory's Claude calls run on your Claude plan by default. No key reaches them, so Claude Code uses the login you made with `claude`. Two settings change that. They are the studio's (its Machine page, card "Claude: your plan or an API key"; `npm run setup` asks the first). They are kept in `state/studio-settings.json`, so a change applies from the next call:

| Setting | Default | What it does |
| --- | --- | --- |
| `claude` | `"plan"` | `"plan"`: every call runs on your Claude plan, and a plan limit is waited out (until it resets, 6 hours at most). `"apiKey"`: every call runs on `ANTHROPIC_API_KEY`, which the factory hands to each `claude -p` it starts and to nothing else. In `-p` mode, Claude Code always uses `ANTHROPIC_API_KEY` when it is set ([Claude Code docs, Authentication precedence](https://code.claude.com/docs/en/authentication#authentication-precedence)) |
| `projectMB` | `300` | The most a film's project export (`project.zip`, kept beside the reel) may hold, in megabytes (0-20000; `0` keeps none). Over it, the biggest material files are left out first. The Machine page's **Project files**. |
| `keyUsdDay` | `0` | On `"plan"`: what the key may spend a day, in US dollars, to carry a run past a plan limit instead of waiting (0-10000; `0` = never). At a real plan limit, with a key set and this above 0, the calls go on on the key until the plan's reset time, with one log line. Then they go back on the plan. The spend is counted from each call's own reported cost (`total_cost_usd`) in `state/api-spend.json`, per local day. Each call on the key is given what is left of the cap (Claude Code's `--max-budget-usd`). So a long call stops at the cap, and its session goes on, or waits, on the plan. Once the cap is reached, the calls wait for the plan as before |

A key that is missing or that Anthropic refuses never stops a run. There is one warning, and the calls go on the plan. A refused key is not tried again until the next run. The doctor says which mode is on. When the key is used, it asks Anthropic whether it takes the key (a free model listing, no tokens). It never prints the key, and the issue reports scrub it. A plan limit counts only when Claude Code's own error output uses its own words for one: `You've hit your limit · resets 3pm`, `5-hour limit reached ∙ resets 3pm`, `Claude AI usage limit reached`, or the API's `rate_limit_error`. An answer or an error that merely mentions a limit, a quota or a 429 never waits.

**Who pays.** A key is billed to its Console organization's credits, at API prices. A Max or Team plan's monthly API credits do **not** pay for these calls. Anthropic's page lists Claude Code under "Doesn't cover", and a Claude Code session on an organization holding only those credits stops with "Credit balance too low · Add funds" ([API credits for Max and Team plans](https://platform.claude.com/docs/en/about-claude/api-credits-for-subscribers), checked 2026-10-24). Buy credits in the Console (Settings, Billing) for the key, and set a spend limit there too.

#### A make's storyboard stop, and Claude in Chrome

- **Storyboard first.** A make request with `"until": "board"` (`node run.js --make ... --until board`, or `--until board` in a request file) ends once Build has drawn the black-and-white outline storyboard (`out/doodle-*.png`: a direction card and one panel per scene) and put it to you (`ask concepts`). `node run.js --resume <job>` then goes on to the reel. It is the cheap way to check a direction first. As a guide, a storyboard run takes roughly 1.5-2 hours and a good share of a 5-hour plan window, and a full reel more, so mind `budgets.directorMinutes` and `budgets.windowStop`.
- **Claude in Chrome.** Sessions read signed-in pages through the Claude in Chrome extension, which only looks. For a run you are not watching, set the extension to act without asking on all sites (its settings, permissions), or a per-site prompt waits for a click. Scouts try logged-out grabs first and use Chrome only for sign-in pages.

### budgets

Minutes, each 1-360 unless noted. These are caps. A call still running at its cap is stopped. Each cap is set so that a call that is working is never cut off. Raise one before a stage is seen to be stopped mid-work, and never use a cap to force a stage to hurry.

| Setting | Default | What it does |
| --- | --- | --- |
| `directorMinutes` | `360` | The director session's whole time: the story, the beats, both gates and their fixes, the mix. A plan limit's wait is not counted (`lib/directorSession.js`) |
| `windowStop` | `0.95` | How full Claude's 5-hour plan window may get (0.5-1) before the director session is stopped. The gauge is the whole plan's, so it cannot tell a reel's own use from the owner's other sessions: a share per reel would stop a reel whenever the owner works beside it. Past it the reel is paused, never lost: the studio resumes it by itself when the window resets, up to 3 times (a reel stopped in the studio waits for its Resume), or `node run.js --resume <job>`, a fresh director session that goes on from the job's files. `node run.js job status` and the run's report show the window's use while the reel ran beside the spend of the reel's own sessions, killed or stopped ones priced from their messages (`lib/directorSession.js`, `lib/make.js`) |
| `taskMinutes` | `60` | One skill session's whole time (research, onboard, post, gold-study, and the posting session). A plan limit's wait is not counted |
| `voiceMinutes` | `10` | The whole narration stage, every take and provider |
| `renderMinutes` | `30` | One render or mix verb's whole time; the director session's Bash time-out sits 5 minutes above it |
| `tools` | `{ voice: 12000, transcribe: 60 }` | The toolbox's paid verbs, per make's workspace (`node run.js <verb>`, TOOLS.md): narration characters spoken, and clips transcribed. A call past its budget is refused |

### sources

| Setting | Default | What it does |
| --- | --- | --- |
| `maxGrabs` | `150` | Files one workspace's `grab` may take, a capture's own pieces not counted (10-1000) |
| `assetPages` | `4` | The story's linked pages screenshotted as real material, then a product or launch-story reel's own product pages (0-20; 0 = none). Research reads the story's pages either way |
| `web.github` | `true` | A GitHub repo the story names (at most 2). Its page becomes a card capture with its parts' map (unless a page capture of it was made already). Up to 3 pictures come from its README (`readme-image`). They are only the repository's own files, with badges, icons and SVGs left out, and only when its licence lets a posted reel carry them (MIT, Apache-2.0, BSD, ISC, 0BSD, Unlicense, Zlib, CC0 or CC BY; never CC BY-SA). They are credited as `owner/repo (GitHub, <licence>)`. The page capture is credited as `owner/repo (GitHub)` |
| `web.xPosts` | `true` | An X post the story links besides its own (at most 2, `linked-post`). Its page on x.com is cut out along the post. Behind a login wall, X's public embed of it is used. Failing both, nothing is taken (its photos are never downloaded, since no licence covers them). Credited as `x.com/<user>` |

### voice

Every narrated form (all but the showreel) uses the best voice this machine has. It is picked once a make (`node run.js voice`):

- one ElevenLabs take of the whole script, direct with an ElevenLabs key, else through OpenRouter;
- with neither key, Kokoro-82M on this machine (`local`), which also reads a script that every keyed provider failed on its own side (a bad key, a refused model, an outage);
- where that cannot run, the reel is told without a voice (music, effects and on-screen type).

The doctor's `voice` line says which one this machine uses (a WARN without a key, never a FAIL). A refusal is remembered by its cause in `state/voice-refusals.json` (a bad key 6 hours, an unusable model 24), so the next run skips it too.

| Setting | Default | What it does |
| --- | --- | --- |
| `orModels` | `["elevenlabs/eleven-v4", "elevenlabs/eleven-v3"]` | OpenRouter's ElevenLabs models, tried in order |
| `cast` | `["jessica", "liam", "chris"]` | The narrators auditioned when the director casts none: ElevenLabs premade names (`node run.js voice voices` lists the 21 with their character, `dave` British and casual and `jeremy` American and conversational among them), or (with an ElevenLabs key) your own voice ids. A premade narrator is sent by its voice id, direct or through OpenRouter |
| `hookTakes` | `6` | Takes of the hook spoken across the narrators cast. The best one opens the reel, and its narrator reads the rest (0-12; under 2 = one take by the first narrator). Each costs about one line's narration |
| `takes` | `3` | Takes of the whole script (1-5), comped a sentence at a time from the take nearest each line's `perform`. lib/voiceRead.js measures them, with no hearing model. Direct ElevenLabs alternates stability Creative (0) and Natural (0.5) across them. With no OpenRouter key, no take can be heard back, so there is one take |
| `pace` | `{ faceless: [3.2, 3.6], camera: [3.4, 4.3] }` | The pace a film's narration lands in, in words a second: one band for faceless narration, one for a person speaking on camera. The hook's audition ranks against it, and `timeline` speeds or slows the read into it |
| `alignModel` | `"elevenlabs/scribe-v2"` | Hears the take back for word timings, so captions and cuts land on the word |
| `model`, `fallbackModels` | `"eleven_v4"`, `["eleven_v3", "eleven_multilingual_v2"]` | The direct ElevenLabs model, and those tried when it is refused |
| `local.model` | `"onnx-community/Kokoro-82M-v1.0-ONNX-timestamped"` | The voice made on this machine when no key is set (Kokoro-82M, Apache-2.0, about 90 MB, downloaded on first need and tested once). `""` = none, so no key means unnarrated reels |
| `local.voices` | a recipe per narrator | Each narrator of `VOICES` gets Kokoro's voice of their gender, accent and kind. That is a voice name (`"bm_fable"`) or a blend of two (`{ a, b, mix, pace }`): `mix` is b's share, `a` sets the accent, and `pace` (0.8-1.25) scales every speed for a voice that reads slow. Grade A/B voices only. The brand's own recipe (`channel.json` `brand.voice.local`) wins. Kokoro reads words only, so the script's tags and each line's `perform` are played in code (lib/voiceLocal.js). That covers pauses by tag and mark, pace, colour and level per tag, line speed by intensity (0.88-1.14, a tag's speed scaling it), the stressed words lifted in pitch and level, a breath for `[sighs]`, and the pieces joined over room tone |
| `local.hear` | `"onnx-community/whisper-small_timestamped"` | What hears speech (a finished film's narration, a founder's own read) with no OpenRouter key (Scribe hears them with one). It is Whisper small on the CPU (MIT, about 240 MB, downloaded on first need). Its word boundaries are set on the audio's own pauses. `""` = none, so no key means no speech is heard |

### film

| Setting | Default | What it does |
| --- | --- | --- |
| `noveltyWindow` | `15` | Recent pieces whose looks and topics a new film must not repeat (1-200) |
| `sameLooks` | `0.6` | When this share of a film's seconds is in the newest reel's looks, the film measures say so, with how that reel did. It never forces a pass (0 = off; 0-1) |
| `nearLook` | `24` | A film is told so in the film measures when two or more of these match the engine's seed or one of the last 5 reels': its ground, its paper (`src/look.ts` ink and bone, within this RGB distance) and its type roles. It never forces a pass (0 = off; 0-100) |

### music

| Setting | Default | What it does |
| --- | --- | --- |
| `recentTracks` | `8` | Tracks of this many of the last pieces are not used again (0-100) |
| `loudnessLufs` | `-14` | The final mix's integrated loudness (-30 to -5; -14 is Instagram's own target) |
| `voiceOverBedDb` | `10` | In each window where the narration speaks, it must clear the music and the effects by this many dB in the speech band (300 Hz-4 kHz), measured on the mix. A window under it gets the bed ducked harder there and is measured once more. One still under it is a warning in the mix's report, never a stop (0-30). 10 dB is the mixer's rule of thumb for a music bed under dialogue. It falls short of the +15 dB speech-to-noise ratio that ASHA and ANSI/ASA S12.60 ask of a classroom |
| `bedUnderVoiceDb` | `13` | Under a voice the music holds this far under it, steady through the pauses, full band (4-30). The gold reels' beds sit 8-16 dB under their voices and rise under 2.5 dB in the gaps; a bed buried 25 dB and swelling in every pause reads as an auto-ducked edit |
| `hushSeconds` | `0.9` | The music and the effects drop out (24 dB) this long before the payoff's hit, with the voice untouched, so the payoff lands out of a breath. Nothing is cued in it (0-1; 0 = never) |

### machine

Paths: `~` is your home folder, and a relative path is taken from the factory folder.

| Setting | Default | What it does |
| --- | --- | --- |
| `claudeBin` | `"claude"` | The Claude Code CLI: a name on PATH or a full path |
| `toolDirs` | `[]` | Folders searched before PATH for ffmpeg, ffprobe, bun and every other program the factory and its agent start by name, e.g. `["C:/ffmpeg/bin", "~/.bun/bin"]`. ffmpeg and ffprobe have no setting of their own. They are found in these folders, then on PATH, and must be a full build (libx264, libsoxr) |
| `chromeBin` | `""` | The Chrome program for posting and page captures. `""` = Google Chrome where it installs, else `google-chrome` on PATH |
| `renderWorkers` | `""` | Film-engine render workers: `"auto"`, a number, or `""` (the engine's own choice) |
| `renderAngle` | `""` | Film-engine GPU backend (ANGLE): `"vulkan"`, `"d3d11"`, `"metal"`, `"gl"`... `""` = per OS (Windows: Vulkan when it draws on a real GPU, else D3D11; macOS: Metal). Each render's log, and `npm run doctor` (render GPU), say which ran |
| `stateDir` | `"state"` | The ledger, locks, voice cache, jobs and logs |
| `libraryStore` | `"https://github.com/CosLynxAI/content-factory/releases/download/library"` | The public GitHub Release `library`. The library's own and freely licensed files download from it (`<it>/<name>`, no key), the first time a run needs each. `library/store.json` lists what it serves, with each file's size and sha256, and a download that does not match is never kept. The third-party items come from their recipes instead. `""` = only what is on disk and what the recipes make ([SETUP.md, step 2](SETUP.md#2-get-the-factory)) |
| `cacheGB` | `3` | The one cache, in GB, of what is downloaded on first use: the library store's files beyond the core pack (the music, the models) and the asset vault's. Past it, the least recently used vault files are deleted. The store's own files (about 0.45 GB all told) count toward it and stay (1-1000) |
| `minFreeGB` | `25` | The least free space, in GB, on `stateDir`'s disk for a make. A render spools up to 20 GB of frames in its workspace. With less, the make stops before its first Claude session, and the doctor FAILs. Before that stop (and when a reel finishes with the disk under it) the factory parks the oldest finished reels still waiting for sign-off: their project is saved, their staged media, frames and intermediate renders go, and they still post. `0` = not checked (0-1000) |

The film engine is the only renderer. It needs bun, its packages (`npm run engine:install`), the house fonts and the typewriter face in `engine/fonts`, and Google Chrome where its installer puts it. The renderer drives that Chrome whatever `chromeBin` says. The doctor FAILs on each one missing, and a make on such a machine stops before its first Claude session.

### quality

| Setting | Default | What it does |
| --- | --- | --- |
| `rounds.publish` | `2` | More tries at posting a reel whose upload failed (0-2) |

### advanced

| Setting | Default | What it does |
| --- | --- | --- |
| `openrouterBaseUrl` | `"https://openrouter.ai/api/v1"` | The OpenRouter API (or a compatible proxy) |
| `keepDays.unpostedMedia` | `21` | Media of jobs that never became a post (each `keepDays` value 1-3650). A reel still held (the judge's or yours) keeps the files it posts with, so you can still release it |
| `keepDays.workspaces` | `21` | Job workspaces and their logs, and the studio's run logs (`state/runs/`, with their lines in `state/runs.jsonl`) |
| `keepDays.quarantine` | `14` | Library files set aside by the library guard |
| `keepDays.debugShots` | `14` | Instagram debug screenshots |
| `keepDays.voiceCache` | `30` | Cached narration takes |

### host pipeline

This applies only when the factory runs inside a host pipeline. It reads `host.dir` from `.env` (`FACTORY_HOST_DIR`, default the folder above). Each host run ends with a factory pass that posts the next reel that waits, while posting is on.

## For a company's account

| | How |
| --- | --- |
| **The channel** | `channel.json`, which the studio's onboarding writes and its Channel page edits (it lies over section 1 of `config.js`). `topic` says what the channel is about. `form` says what kind of reel a make takes when its brief names none: explainers, your product's features, its launches as short stories or films, brand films, testimonials, teasers, or showreels of your craft (a make's brief picks its own). `product` goes with the product ones. `audiences` says who it is for. `site` is the line some captions end with ([channel](#channel)). Nothing else in the repository names a channel or a subject, so you change only the channel and its sources in [topics](#topics), never the code. |
| **The brief** | `channel.brief` is your brand brief, inline markdown. It covers tone of voice, words to use and avoid, brand colours or typefaces to keep, topics the channel never covers, and its call to action (the onboarding shows the shape). The director follows it. The facts and the factory's checks still win. A brief never adds a claim, lifts a banned word or turns a reel into an ad. A brand colour or typeface it keeps stays in every film while the grounds, layouts, motion and the rest of the palette keep changing. A typeface is kept only when it is one of the house faces or the brand kit's own files. At most 4,000 characters. Nothing cuts it, and the doctor refuses a longer one. |
| **The subject** | `channel.subject` says what a reel may be about, the subject's words and its topic classes ([Make it about your subject](#make-it-about-your-subject)). The code names none. |
| **The reels** | Each reel starts from a make: New reel in the studio, or `node run.js --make "<brief>" [--url <page>]`. A Prep session, then a Build session make it, on the prep and build skills ([AGENTS.md](../AGENTS.md)). |
| **The rest** | Replace the music first ([Music](../README.md#music)). |
