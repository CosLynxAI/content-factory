# Setup

From a clean machine to the first post, in order. A person or a coding agent can follow it step by step. Each step gives the command, what success looks like, and the usual failure with its fix. Commands are shown for a POSIX shell (Git Bash on Windows works). PowerShell versions are given where they differ.

```mermaid
flowchart LR
    A["1-3 Tools,<br/>clone, install"] --> B["4 Claude<br/>sign-in"] --> C["5 .env and<br/>the channel"] --> D["6 Claude in Chrome,<br/>brand login"] --> E["7 doctor<br/>no FAIL"] --> F["8 your own<br/>music"] --> G["9 first reel,<br/>never posts"] --> H["10 release<br/>by hand"] --> I["11 first post"] --> J["12 start<br/>at login"]
```

**Contents:** [1. Prerequisites](#1-prerequisites) · [2. Get the factory](#2-get-the-factory) · [3. Install](#3-install) · [4. Claude Code](#4-sign-in-to-claude-code) · [5. Settings](#5-env-and-the-channel) · [6. Chrome](#6-claude-in-chrome-and-your-brand-account) · [7. Doctor](#7-npm-run-doctor) · [8. Music](#8-your-own-music) · [9. First reel](#9-a-first-reel-that-does-not-post) · [10. Release](#10-release-a-held-reel-by-hand) · [11. First post](#11-the-first-post) · [12. Start at login](#12-start-at-login) · [Updating](#updating) · [Troubleshooting](#troubleshooting)

Nothing is ever posted for you until step 11 turns posting on in the studio. A held reel never posts until you release it (step 10).

**The guided way:** once Node and the factory are installed (steps 1-2), `npm run setup` is the only command you need. It installs the packages, then walks nine steps in a terminal: steps 1 to 7 below, with the reel-quality switches after step 6, then the reports and the login item. Each step runs the doctor's own checks again until they pass or you skip it. Its last question is whether the studio starts in the background when you log in. Press Enter for yes, and it opens the studio. Everything after that is in the app.

Along the way it:

- offers this system's install command for a missing tool (winget on Windows, Homebrew on macOS, apt, dnf or pacman on Linux, [below](#on-linux)) and runs it only when you say yes. Then it checks again at once. The new tool goes on its PATH, so you need no new terminal. The studio's Machine page has the same installs as buttons;
- gets your free install token from coslynx.com (it opens the asset vault, with daily download limits) and writes it to `.env` as `FACTORY_STORE_KEY`;
- installs the packages and the library;
- checks the Claude sign-in when you agree, with one short call for each model `config.js` names. A model your plan lacks FAILs there with the fix. A run that meets one later stops at once (`MODEL_ACCESS`) and spends no story's attempt;
- asks for the keys and writes them to `.env` without showing them back. An OpenRouter key is tried once against OpenRouter;
- says how to set up Claude in Chrome and your brand's login in your normal Chrome, then checks your logins there in one short read-only session. A logged-out site only warns;
- lists the reel-quality switches, and asks your Instagram account's type when the check could not read it;
- runs the whole doctor;
- asks whether the runs' reports are sent. This is step 8 of setup's nine, **opt-in**, and Enter means no. If you say yes, a run report of numbers made by code goes to coslynx.com with your install token after every run, and an issue report goes when a run fails or falls below the factory's bar. Each is posted publicly as a GitHub issue (label `run-report`) on the repository. Neither holds your words, a key, e-mail address, name, account, folder, your system, a file or a reel, and both are kept in `state/reports/` either way. Switch it on or off on the studio's Machine page ([SECURITY.md](SECURITY.md#reports)).

It writes nothing but `.env` (readable by you only on macOS and Linux), what the install commands install, the Claude and reports' settings and, when you say yes, the login item ([STUDIO.md](STUDIO.md#start-at-login)). The first time the studio opens, it walks you through the channel (step 5). The steps below are the same work by hand, with every failure and its fix.

> [!IMPORTANT]
> **Six steps need a person.** A coding agent can do everything else, and should stop and ask for exactly these:
> 1. run `claude` and sign in with the Claude plan (a browser sign-in, step 4);
> 2. For ElevenLabs's voices, supply `OPENROUTER_API_KEY` or `ELEVENLABS_API_KEY` (optional, step 5). The install token (`FACTORY_STORE_KEY`) needs no person: setup fetches it;
> 3. decide the channel (step 5). The studio's onboarding or Channel page saves it to `channel.json`. It covers the topic, the form (and product), the audiences, the brand brief, the site line and any comment offer;
> 4. install the Claude extension in your normal Chrome and stay logged in to your brand's accounts there, Instagram first, with any two-factor prompt (step 6);
> 5. decide on the music (step 8). The CC0 tracks may play anywhere. A trending track is mixed into the reel on a creator or personal account. A business account gets none, since Meta allows it only its commercial music library. Any track you add must be licensed for your account;
> 6. watch the first reel and release it, then turn posting on in the studio (steps 10 and 11).

## 1. Prerequisites

What a computer and a person need. The site's FAQ and its free compatibility check show the same record (`requirements.json`). `node lib/requirements.js --setup` writes this block:

<!-- requirements:start (generated: node lib/requirements.js --setup) -->
| Need | |
| --- | --- |
| System | Windows 10 or 11; macOS (Apple Silicon, or an Intel Mac with a dedicated GPU; Metal's render speed is not yet measured on a Mac); Linux (Debian or Ubuntu, Fedora or Arch, with the GPU's own driver) |
| Memory | 16 GB |
| GPU | a dedicated GPU (NVIDIA, AMD or Intel Arc) or an Apple M-series chip; a laptop's integrated GPU renders several times slower, and software drawing takes hours |
| Disk | 40 GB free at install: a run needs 25 GB of it free, because a render spools up to 20 GB of frames |
| Render speed | on a laptop RTX 4050 a 60 s reel renders in about 5 minutes; npm run doctor times your computer; a render may take 30 minutes, and a make that cannot finish one says so before it spends anything |
| Tools | Node.js 22.12.0 or newer, bun, ffmpeg, Google Chrome, Claude Code, Git, yt-dlp, the Visual C++ runtime (on Windows): npm run setup installs each for you; optional: Demucs (about 2 GB with PyTorch): the sound study and the sound judge hear stems |
| Claude | a Claude Pro, Max or Ultra plan; on Max and Ultra the studio runs Claude Opus 5.5 at xhigh and high effort; on Pro one step lower, at high and medium, so a reel fits its limits; a plan's limit pauses a reel part-way and it goes on when the limit resets |
| Time and cost | about 9 to 9.5 hours of work and about 2 to 2.1 five-hour Claude plan windows a reel ($118 to $141 at API prices), measured on our last two reels; a smaller plan's window holds less. It runs unattended and pauses and resumes across plan windows by itself, so a reel can take longer than that from start to finish |
| Language | English unless the channel file sets another (an ElevenLabs or OpenRouter key narrates in many languages; the free voice on your computer is English only) |
| Use | free and open source (MIT): make reels for your own brands or for clients |
<!-- requirements:end -->

The tools in detail:

| Tool | Version | Why | Check |
| --- | --- | --- | --- |
| Node.js | 22.12 or newer (tested on 24.21) | the factory | `node --version` |
| Git | any recent. On Windows `winget install --id Git.Git -e`. On macOS it comes with the Xcode Command Line Tools (Homebrew installs them). On Linux, the distro's package | getting the factory, and the studio's **Update** | `git --version` |
| [bun](https://bun.sh) | tested on 1.4.2 | runs the film engine, the only renderer | `bun --version` |
| ffmpeg and ffprobe | a full build with libx264 and libsoxr. On Windows, [gyan.dev](https://www.gyan.dev/ffmpeg/builds/)'s full build. On macOS, `brew install ffmpeg-full` (plain `ffmpeg` has no libsoxr). On Linux, the distro's package | analysis, frames, the narration's resampling, the mix | `ffmpeg -version` |
| Google Chrome | current, where its installer puts it | the film engine's renderer drives it, and page captures run in it, headless. Your normal Chrome carries Claude in Chrome (step 6) | |
| [Claude Code](https://claude.com/claude-code) | current | the agent that runs every session (`claude -p` on your Claude plan). It is required: no other agent is supported yet. An Anthropic API key is optional (step 4) | `claude --version` |
| A Claude plan | Pro, Max or Ultra; Max recommended (the minimum is not measured yet) | A reel is one director session (`models.director`, xhigh) with its builders and judges, capped at `budgets.directorMinutes` (6 hours); every verb logs its real numbers in the job's `calls.jsonl`. No session runs at max. On Pro every session runs one effort step lower (`models.plan`), and a plan limit is waited out | |
| Disk | about 1 GB for the checkout and its installs, and about 0.13 GB for the library's core pack at setup. Up to `machine.cacheGB` (3 GB) more as runs fetch what they use. Plus 25 GB free beside it for each run | Setup brings the library's core pack (the repositories, Noto Emoji's vectors and the sound effects). Every other file (the music, the models, our films, the asset vault's) downloads the first time a run needs it, into one cache capped at `machine.cacheGB`. Add `node_modules` and the job folders. A reel's render spools up to 20 GB of frames, so a run makes no reel with less than `machine.minFreeGB` (25 GB) free on the state folder's disk | |
| Python 3 with [Demucs](https://github.com/adefossez/demucs) (optional) | Python 3. `npm run setup` offers this system's pip install (on Windows `python -m pip install demucs`), which brings PyTorch (about 2 GB). On an Intel Mac pip finds a PyTorch only for Python 3.12 or older | splits a film's sound into stems, so the sound study and the sound judge hear the music, the effects and the voice apart. `npm run setup` offers the install. Without it, every sound is heard in the whole mix. The CLAP model that names each hit downloads by itself | `python -c "import torch, demucs"` |
| An [OpenRouter](https://openrouter.ai/keys) key, or an ElevenLabs key (optional) | | ElevenLabs's voices and the hook's audition. Without one, the voice is made on this machine (Kokoro-82M). Where that cannot run, the reels go unnarrated | |
| Optional: an Instagram API token | | the full stats ([CONFIGURATION.md](CONFIGURATION.md#stats)) | |

A dedicated GPU is strongly recommended. On a laptop RTX 4050 the film engine renders a 60-second film in about 5 minutes. `npm run doctor` times your computer (its `render speed` line). A make that could not finish one render inside `budgets.renderMinutes` stops before its first Claude session.

The reels are made in the channel's language. That is English unless `channel.language` in `channel.json` says another. The local voice speaks English only, so with no narration key a reel in another language is unnarrated.

### On macOS

Apple Silicon and Intel Macs both work. Where they differ, it says so below. `npm run setup` offers each of these commands itself.

1. **Homebrew** (its installer first installs the Xcode Command Line Tools, which bring `git`; on their own: `xcode-select --install`):

   ```bash
   /bin/bash -c "$(curl -fsSL https://raw.githubusercontent.com/Homebrew/install/HEAD/install.sh)"
   ```

   Then run the two "Next steps" lines it prints and open a new terminal. On Apple Silicon they put `/opt/homebrew/bin` on `PATH`. On Intel, Homebrew lives in `/usr/local`, which is on `PATH` already.
2. **The tools:**

   ```bash
   brew install node ffmpeg-full yt-dlp oven-sh/bun/bun
   brew install --cask google-chrome claude-code   # Chrome into /Applications, the only place the film engine's renderer looks
   ```

   Install `ffmpeg-full`. Homebrew's plain `ffmpeg` has no libsoxr, which the narration needs, so the doctor FAILs it. `ffmpeg-full` is keg-only (not linked into Homebrew's `bin`). The factory puts `$(brew --prefix)/opt/ffmpeg-full/bin` first on its own `PATH`, so nothing more is needed. To run that ffmpeg in your own shell too: `export PATH="$(brew --prefix)/opt/ffmpeg-full/bin:$PATH"`.
3. **Claude in Chrome.** Every logged-in browser step uses it: posting, the posts' numbers, the logins check, the research (the week's trends and questions among it) and a film's material behind a site's sign-in. Without it, posting cannot run, and the rest are skipped while the reel goes on. Use your everyday Chrome profile (the default one, under `~/Library/Application Support/Google/Chrome`). Install the Claude extension from the Chrome Web Store and sign in with the same Claude account as the CLI. Then run `claude --chrome` once in a terminal so the CLI connects to it (step 6).

**The permission prompts you may see.** None is needed beyond these:

- *"Terminal" (or "node") would like to access files in your Documents (Desktop, Downloads) folder*: this shows only when the factory lives in one of those folders. Allow it. Or clone the factory to a folder of its own, such as `~/factory`, and no prompt appears. The studio's login item runs node in the background, where a prompt can go unseen.
- *Background Items Added* (a notification): this shows when you turn on the studio's start at login. It is the factory's LaunchAgent, and System Settings > General > Login Items lists it.
- No Screen Recording, Accessibility, Automation or Local Network permission. Pages are captured in a headless Chrome of the factory's own. Your normal Chrome is driven only through the Claude extension. Every server the factory starts listens on 127.0.0.1 only.

**The GPU, and where Intel differs:**

- The renders run on the GPU through Metal (ANGLE; `machine.renderAngle` `""` picks it), and on the system's own backend where Metal draws on no real GPU. Metal's render speed is not yet measured on a Mac: `npm run doctor` times yours. With 16 GB of memory or more, two render workers run at once (`machine.renderWorkers`).
- On an Intel Mac, `onnxruntime-node` has no build. So the lift gate cannot find a photo's subject or its depth by itself. The agent traces subjects by hand, and the depth is a ground-plane guess. The doctor's `lift gate` line WARNs, and nothing else is lost. Intel Macs without a discrete GPU render slowly.

A run keeps the Mac from idle sleep while it works (`caffeinate`). Closing the lid still sleeps it, so leave it open and plugged in for a run.

### On Linux

`npm run setup` and the studio's Machine page find the package manager (apt on Debian and Ubuntu, dnf on Fedora, pacman on Arch). They offer these installs, and the same doctor checks decide what is missing:

| Tool | apt | dnf | pacman |
| --- | --- | --- | --- |
| ffmpeg | `sudo apt-get install -y ffmpeg` | RPM Fusion's: `sudo dnf install -y https://mirrors.rpmfusion.org/free/fedora/rpmfusion-free-release-$(rpm -E %fedora).noarch.rpm && sudo dnf install -y --allowerasing ffmpeg` (Fedora's own `ffmpeg-free` has no libx264) | `sudo pacman -S --noconfirm ffmpeg` |
| Google Chrome | Google's .deb: `curl -fsSLo /tmp/google-chrome.deb https://dl.google.com/linux/direct/google-chrome-stable_current_amd64.deb && sudo apt-get install -y /tmp/google-chrome.deb` | `sudo dnf install -y https://dl.google.com/linux/direct/google-chrome-stable_current_x86_64.rpm` | the AUR's `google-chrome` (not offered: install it with your AUR helper) |
| Git | `sudo apt-get install -y git` | `sudo dnf install -y git` | `sudo pacman -S --noconfirm git` |
| bun | its installer, after unzip: `sudo apt-get install -y unzip && curl -fsSL https://bun.sh/install \| bash` | the same, with `sudo dnf install -y unzip` | the same, with `sudo pacman -S --needed --noconfirm unzip` |
| Claude Code | its installer, into `~/.local/bin`: `curl -fsSL https://claude.ai/install.sh \| bash` | the same | the same |
| yt-dlp, Demucs | pip, after `sudo apt-get install -y python3-pip`: `PIP_BREAK_SYSTEM_PACKAGES=1 python3 -m pip install --user -U "yt-dlp[default]"` (and `demucs`) | the same pip line | the same, after `sudo pacman -S --needed --noconfirm python-pip` |

Node comes from your distribution or nodejs.org (22.12 or newer). bun and Claude Code install into your home folder, never with `npm -g`, whose folder is root's with those Node builds; the factory finds `~/.bun/bin` and `~/.local/bin` itself, and a terminal opened after the install does too (or log out and in once). `PIP_BREAK_SYSTEM_PACKAGES=1` lets pip install into your own `~/.local`, which Debian's, Ubuntu's and Arch's Python otherwise refuse. The renderer needs Google Chrome, and Chromium will not do. Google ships it for x86-64 Linux only, so an ARM Linux cannot render. With no GPU (a server, a VM) the renders draw in software, many times slower, and the doctor says so. In a terminal, `sudo` asks for your password. The studio has no terminal, so it asks through your desktop's password dialog (`pkexec`). Where there is none, it shows the command to run yourself. The login item is a systemd user unit ([STUDIO.md](STUDIO.md#start-at-login)).

## 2. Get the factory

**With Claude Code** (the easiest): tell Claude Code `Install and set up Content Factory from https://github.com/CosLynxAI/content-factory`.

Claude clones it and does `npm run setup`'s steps with you: the packages, the library, the doctor, each install
only on your yes, and the questions only you can answer. It opens the studio's onboarding, offers a first reel and
installs the factory's skill (`skills/content-factory/`) for later sessions.

You still check and approve in the studio. Claude opens it at each checkpoint. An answer you give in the chat is sent
as the same call as your click on the page.

**In a terminal**:

```bash
git clone https://github.com/CosLynxAI/content-factory
cd content-factory
npm run setup
```

You need Git and Node.js 22.12 or newer first (step 1). `npm run setup` gets your free install token from coslynx.com and writes it to `.env` as `FACTORY_STORE_KEY`, readable by you only. No account, password or payment is involved. A computer needs one token and gets it again on its own if `.env` is lost.

On Windows, a fresh PowerShell runs no scripts (its execution policy is Restricted), and `npm` and `claude` there are
`.ps1` launchers. If PowerShell says "running scripts is disabled", type `npm.cmd` for `npm` (`npm.cmd run setup`), or
run `Set-ExecutionPolicy -Scope CurrentUser RemoteSigned` once (your user only, no admin). Setup step 1 offers it.

The library's large files are not in the repository. Setup fetches only a small core pack: the repositories the agents read, the emoji the engine draws (Noto Emoji's vectors) and the sound effects every mix uses. That is about 130 MB, a minute or so. Everything else reaches this machine the first time a run needs it, to its place under `library/`, and never twice.

A file downloads the first time a verb asks for it (a track picked, a film opened, a vault item fetched). Setup brings the lift gate's models while it asks its other questions. A render reads only what is already here, so the reel still finishes when the store is slow or cut off mid-run.

There are two kinds of file:

- **Files the library store serves** (`library/store.json` lists each with its size and sha256). These are ours or freely licensed: the CC0 music, the free sound effects, the models, our own films and repositories. The store is the public GitHub Release `library` (`machine.libraryStore`). It needs no key. A file is kept only when it matches the list. These files share one cache with the asset vault's files (`state/vault-cache/`), capped at `machine.cacheGB` (3 GB). Past the cap, the least recently used vault files go. A refused token or a backend out of reach is asked again after a short wait (30 s, doubling to 5 minutes). So a token fixed in `.env`, or a backend back up, is used within minutes.
- **Recipes** (`library/recipes.json`): the one repository the public library lists, the P(doom) video's code, made on this machine from its GitHub archive. The recipes of other creators' reels (the films the agents study) and of the trending tracks' recordings are a private file, `owner/recipes.json`: git-ignored, never in this repository, so a copy has no such film's frames or trending track's recording unless you add recipes of your own there. The library store never serves any of them.

  For a film with a recipe, with Download reference films on (the default), it is downloaded with yt-dlp, or from the file its maker publishes. It is kept as `video.mp4` for the reel being made, so the agents study its whole motion and sound, and its frames are made from it. When that reel's run ends (finished, held or failed), every video and recording it downloaded is deleted. Its frames stay, and your own copies in `owner/media/` are never touched. yt-dlp must run here. Setup step 1 offers it, and the doctor says when it does not. A site that blocks the download falls back to the page.

  With that switch off, Claude in Chrome opens each film's public page in your own Chrome, in the background and read only. A film on Instagram, X or YouTube is opened only while Research and viewing on Instagram, X and YouTube is on. Claude pauses the video at the moments the recipe names and takes still frames (contact sheet, sixteen-frame sheet, hook strip). Each frame is tested by its size and a perceptual print, and kept on this machine only. This takes about 1.5-3 minutes a film, Claude's turns included.

  Only the films a run opens are watched (`node run.js shelf open`), the ones it needs now first. The whole shelf is never watched up front. With no browser connected, the viewer waits and tries again later. Until then the agents read each film's written study instead.

  A page may ask for a sign-in or a check, most often because Chrome is logged out of Instagram. Its film stays on the shelf, read through its study, and is watched again after 12 hours. The doctor names these films with the fix: log in to the site in your Chrome. A source that is gone is marked unavailable (`state/library-unavailable.json`) and tried again after a week. Runs pass over it, and the doctor counts them.

  A trending track's recording is made the same way the first time a reel is given it, while the Trending track switch is on.

Step 3's `node run.js --sync-library` brings the core pack. Nothing needs Git LFS, a login or a tool beyond Node. Measured on a fresh copy (2026-10-22), the library part of the install went from 174 s and 465 MB to 68 s and 98 MB. The old install fetched the repositories, the sound effects and 0.37 GB of models, with a 2-3 hour Chrome sync of every film queued behind it.

## 3. Install

The library store is a public GitHub Release and needs no key. The asset vault needs your install token, which `npm run setup` fetches into `.env` (`FACTORY_STORE_KEY`). `npm run doctor` checks it with the backend (the `install token` line).

```bash
npm install                # its packages (hyperframes, gsap, puppeteer-core, sharp, the local voice's kokoro-js and onnxruntime-node, and the rest of package.json)
npm run engine:install     # the film engine's packages (cd engine && bun install)
node run.js --sync-library # the library's core pack (its repositories and sound effects), HyperFrames' Chrome, the music's analysis, the skills linked
```

| Success | Usual failure | Fix |
| --- | --- | --- |
| all three finish without errors; `engine/node_modules/three` and `library/repos/hyperframes` exist | `bun: command not found` | install bun (bun.sh), open a new terminal, run `npm run engine:install` again |
| | `Factory store: ... was not downloaded` | check the network and `machine.libraryStore` in `config.js`, then run the sync again |
| | npm warns that `onnxruntime-node`'s install script did not run (npm 11 asks before running install scripts) | nothing to do. That script only adds CUDA binaries on Linux. The doctor's `lift gate` line checks the package loads |

## 4. Sign in to Claude Code

```bash
brew install --cask claude-code                     # macOS
curl -fsSL https://claude.ai/install.sh | bash      # Linux (into ~/.local/bin)
npm i -g @anthropic-ai/claude-code                  # Windows
claude                     # sign in once with your Claude plan, then exit
claude --version
```

| Success | Usual failure | Fix |
| --- | --- | --- |
| `claude --version` prints a version; `claude` opens without asking to sign in | `claude` not found (a global npm folder or `~/.local/bin` not on `PATH`, or a scheduler with a smaller `PATH`) | open a new terminal (the factory itself looks in `~/.local/bin` and Homebrew's `bin`), add the folder to `PATH`, or set `machine.claudeBin` in `config.js` to the full path |

Every call runs the CLI on the plan you signed in with, unless you choose an API key. `npm run setup` asks once: **Run on your Claude plan (default) or an Anthropic API key?** Enter keeps the plan. Type `key` and paste a key from platform.claude.com/settings/keys. It is not shown, and it goes into `.env` as `ANTHROPIC_API_KEY`. From then on, only the factory's `claude -p` calls get it.

On the plan, you can still let the key carry a run past a plan limit instead of waiting, up to a daily cap in dollars. The studio's Machine page sets both ([CONFIGURATION.md](CONFIGURATION.md#claude-your-plan-or-an-api-key)).

A key is paid from its Console organization's prepaid credits. A Max or Team plan's monthly API credits do not pay for Claude Code, so they do not pay for the factory's calls either ([Anthropic's page](https://platform.claude.com/docs/en/about-claude/api-credits-for-subscribers)). A key that is missing or refused only warns (the doctor's `Claude plan or key` line), and the calls stay on the plan.

## 5. .env and the channel

```bash
cp .env.example .env       # PowerShell: Copy-Item .env.example .env
```

`.env` holds only the keys and the host wiring ([every name](CONFIGURATION.md#env)). The brand's own accounts belong to the channel (`channel.accounts`, the studio's **Your accounts** step and Channel page):

1. **Keys:** `OPENROUTER_API_KEY` (it starts with `sk-or-v1-`) or `ELEVENLABS_API_KEY` gives the reels ElevenLabs's voices and the hook's audition. With neither, the doctor WARNs and the reels are still made. Kokoro-82M narrates them on this machine (downloaded and tested on the first run that needs it). Where it cannot run, they are unnarrated (music, effects and on-screen type). Leave a line empty when you have no key.

   `FIGMA_TOKEN` is for a brand that keeps its look in Figma. Make your own token (Figma, Settings, Security, Personal access tokens, scope `file_content:read`). The Channel page's Brand kit card then reads a Figma link into the kit. The token goes to api.figma.com only.
2. **Host:** leave `FACTORY_HOST_DIR` blank. It is only for a factory run inside another pipeline.

**Make the channel yours in the studio.** The first time the studio opens with no `channel.json`, Home offers its setup. There are two ways in:

- **Let the agent set it up** (recommended) asks only what research cannot know: the topic, the name and colour, your handles, the competitors and places you already know, and what you sell and any comment offer, if you sell something. The agent then researches the rest in Claude in Chrome, in the background. That takes up to an hour, and you can leave and come back. It fills in every other answer, each marked **Filled by the agent** with why. You check and change them before you press Save. With no Claude in Chrome connected, or no Claude on this computer, it says so. It then offers starting answers from your topic, or every question by hand.
- **Answer every question myself** asks the questions below one at a time, in six short parts. The last part lists the tools this computer still lacks, with an Install button each. It shows a preview of what the prompts will read (folded until opened). It also offers an optional research step in Claude in Chrome ([STUDIO.md, the setup](STUDIO.md#the-setup)).

Later, the **Channel** page (and its **Walk me through it**) changes any of it. Both ways save `channel.json` after the doctor checks every value. An update never touches that file.

`config.js` section 1 ships as an empty template and is never yours to edit. Until `channel.json` exists, every command but the studio and the library sync stops with one line that sends you to the onboarding ([channel](CONFIGURATION.md#channel)).

What it asks:

- `channel.topic`: what the channel is about;
- `channel.form`: what kind of reel it makes. There is no default, so you pick one of the nine forms (explainer, product, showreel, launch-story, story, launch, brandfilm, testimonial, teaser). A make's brief picks its own. The product ones need `channel.product`: its name, https address, logo file and pages ([the form](CONFIGURATION.md#the-form));
- `channel.subject`: what a reel may be about in detail, for any subject (a makeup brand, a bank, a cooking channel). It holds the scope, the words and names that keep a reel on subject, and what is near it but off it ([Make it about your subject](CONFIGURATION.md#make-it-about-your-subject));
- `channel.audiences`: who the reels are for. Each audience has its share of the reels, and its own subreddits and feeds;
- `channel.name`, `channel.brand`: the channel's name and its brand kit (colours, faces, logo, read from your site or uploaded). The studio wears the name, and the reels wear the kit;
- `channel.brief`: your brand brief, inline markdown (tone, words, the colours and typefaces to keep, the topics never covered, the call to action);
- `channel.site`: the plain line some captions end with, and how rarely;
- `channel.offer`: a comment keyword, and what a viewer who comments it is sent. It goes out only when someone sends it, since the factory sends nothing. Left empty, as shipped, a reel promises nothing and its caption ends on a question.

No channel ships. A fresh copy starts from the empty template.

Then read the rest of `config.js` top to bottom. Every value has a comment with its units and allowed values, and [CONFIGURATION.md](CONFIGURATION.md) says what each changes. The usual first edits are `instagram.postHours`, `instagram.dailyCap` and, on a slower machine, `budgets`.

| Success | Usual failure | Fix |
| --- | --- | --- |
| in step 7, the first line (`INFO  channel: reels about ..., for ...`) names your topic and audiences, and the `.env` lines pass | an audience list of the wrong shape, shares that do not add up to 1, a subject block of the wrong shape, or a brief over 4,000 characters (a `config.js channel...` FAIL) | fix the channel as the FAIL line says |

## 6. Claude in Chrome and your brand account

Every step that needs a logged-in browser runs through **Claude in Chrome** on your own, normal Chrome (its default profile). The factory has no browser and no login of its own. Each step is one `claude -p --chrome` session with a tight list of tools, an agent on a skill: the research skill (the research with the week's trends and questions, the posted reels' numbers), the onboard skill (the logins check, the account check among it), the prep skill (a page behind a site's sign-in, captured for the film's material) and the post skill (posting). All but posting only read. Posting acts only on instagram.com, and only after a gate in the factory checks the caption it would post ([SECURITY.md](SECURITY.md)).

1. Install the Claude extension in that Chrome (claude.ai/chrome) and sign in with the same Claude account as the CLI. Run `claude --chrome` once in a terminal so the CLI connects to it.
   For unattended runs, open the extension's settings, go to its permissions and set it to act without asking on all sites. Otherwise a per-site prompt waits for a click that nobody is there to give, and the session stalls. If the extension only offers the choice per site, approve each site once (Instagram, and any other you want read) while you are at the computer. The reading sessions only look: they never log in, type, post or change a setting. A session tries logged-out grabs first and uses Chrome only for a page behind a sign-in.
2. Stay logged in there to your brand's accounts, Instagram first, with any two-factor prompt. Their handles belong to the channel (`channel.accounts`, the studio's **Your accounts** step). Before every post, and before its numbers are read, Claude in Chrome opens the Instagram handle's profile. It goes on only when the profile shows its own **Edit profile** button, so nothing is ever posted or read as another account.
3. The week's trends and questions need nothing set. The research skill reads what people search there: Google Trends, and the search suggestions of YouTube, Instagram and other sites, as the session chooses. It also reads Google Search Console's queries when the Google account signed in to that Chrome already has a property. With none, it is skipped without a word.
4. Reel quality (setup step 6b). Setup lists the six reel-quality switches, each on for the best reels, with one line each. Enter keeps them, and n asks about each one ([CONFIGURATION.md](CONFIGURATION.md#the-reel-quality-switches)).

   The login check reads whether your Instagram is a business, creator or personal account, once it knows the handle. The studio's setup checks with the handle you give it, before you save. When it cannot tell, setup asks. A business account gets no trending track, since Meta allows it only its commercial music library. Setup says so once, with how to switch to a creator account. The studio's Machine page changes any of it later.

   The switches act on this computer and in your own browser, as you. What you leave on, and what you post, is yours to answer for.

| Success | Usual failure | Fix |
| --- | --- | --- |
| `npm run doctor` says `PASS  Instagram login` (and the other logins) | `no browser is connected to Claude in Chrome`; logged out, or another account | open Chrome with the extension signed in; log in to instagram.com as the brand account in that Chrome |

Keep that Chrome open while the factory runs. A session with no browser connected skips its step, and posting waits for the next run. Posting goes only through Claude in Chrome (lib/instagramChrome.js).

## 7. npm run doctor

```bash
npm run doctor                     # this machine, the .env names and every config.js value
```

It prints one line per check, a `fix:` under each WARN and FAIL, and a summary. Any FAIL exits 1. Of Claude it asks `claude --version` and `claude --help`, and it checks your logins in one short read-only Claude in Chrome session on the onboard skill (the last lines). It never posts. It checks `.env` by names only and never prints a value. Run it until there is no FAIL. A WARN means a run works with less. The checks, in its order:

| Check | FAIL or WARN means | Fix |
| --- | --- | --- |
| `channel` | INFO, never a problem: the topic and the audiences this setup makes reels for | none yet: run `npm start` (the onboarding); after, the studio's Channel page |
| `platform length` | a form the channel makes is longer than one of `channel.platforms` takes (WARN) | make shorter reels, or take that platform off |
| `Node.js` | older than 22.12 (FAIL) | install Node 22.12+ |
| `ffmpeg` | not on `PATH` (FAIL) | install ffmpeg and put it on `PATH`, or add its folder to `machine.toolDirs` |
| `ffmpeg build` | no libx264 (FAIL: the mix cannot encode); no libsoxr (FAIL: every narration take fails) | install a full ffmpeg build (step 1) |
| `ffmpeg colour` | the reel's picture chain shifts colour in this ffmpeg (FAIL) | install a full ffmpeg build (step 1) |
| `ffprobe` | not on `PATH` (FAIL) | it comes with ffmpeg: put ffmpeg's folder on `PATH`, or in `machine.toolDirs` |
| `bun`, `engine/node_modules` | the film engine cannot run (FAIL). Every film renders through it, and a HyperFrames beat renders to frames it plays | install bun (on `PATH`, or its folder in `machine.toolDirs`), then `npm run engine:install` |
| `Google Chrome` | not found where its installer puts it (FAIL). The engine's renderer drives it | install Google Chrome |
| `engine fonts` | the house fonts or the typewriter face are missing from `engine/fonts` (FAIL). Every film sets its type in them | restore `engine/fonts` from the repository |
| `git`, `Git Bash` | Git is not on PATH (WARN: the studio's Update cannot pull a new version). On Windows, no Git Bash at `CLAUDE_CODE_GIT_BASH_PATH` or beside the Git on PATH (WARN: the claude CLI runs the film agent's shell commands in it) | install Git from git-scm.com (on Windows, Git for Windows brings Git Bash), then open a new terminal |
| `PowerShell scripts` | Windows only. PowerShell's execution policy is Restricted (a fresh Windows' own) or AllSigned (WARN). PowerShell then refuses the `.ps1` launchers npm puts beside `npm` and `claude`, so typing them there stops at "running scripts is disabled". Command Prompt and Git Bash are not affected | setup step 1 offers it: `Set-ExecutionPolicy -Scope CurrentUser RemoteSigned` (your user only, no admin). Or type `npm.cmd` and `claude.cmd` |
| `Visual C++ runtime` | Windows only. onnxruntime-node is installed but does not load (WARN), most often because a fresh Windows lacks the Visual C++ runtime it links. Without it a subject is cut only by hand, the depth is a guess and the local voice cannot speak | setup step 1 offers `winget install --id Microsoft.VCRedist.2015+.x64 -e` (`.arm64` on Windows on Arm). It asks for an administrator's approval |
| `claude CLI` | `machine.claudeBin` did not answer `--version`, or it has no `--safe-mode` (FAIL). Every factory call uses `--safe-mode` to keep this machine's own plugins and hooks out | step 4. For an old Claude Code: `claude update` |
| `render GPU` | the GPU the film engine's renders run on. A software one is a WARN, since a reel then takes hours | install the GPU's own driver. On Windows, use one with Vulkan, or set `machine.renderAngle` to `"d3d11"` |
| `Claude plan or key` | the calls run on the plan, or on an Anthropic API key. WARN when the key is missing from `.env` or Anthropic refuses it, and the calls then stay on the plan | step 4 |
| `yt-dlp` | WARN when it does not run here while Download reference films, the Trending track or Web material is on. The films are then watched in your browser instead, and a trending track is not had. A video page's seconds are not taken as material, and its page is captured instead | the install command it names (setup step 1 offers it) |
| `voice` | the voice this machine uses and why. PASS with a key. WARN with none: Kokoro-82M on this machine, or no voice where it cannot run (reels unnarrated) | set a key for ElevenLabs's voices (step 5) |
| `posting` | posting is on in the studio but `channel.accounts.instagram` is unset (FAIL). Nothing posts without the account it names | set the handle on the Channel page, or turn posting off |
| `library store` | the core pack's files here, how many of the others runs have fetched (and the cache they take), and how many recipes this machine has made. It WARNs in five cases. `machine.libraryStore` is not set. The core pack is not all here (a reel waits for it before it builds, and never renders without it). Recipes wait and no browser has been connected for three days (the films' frames are taken in your Chrome). Films' pages asked for a sign-in (they are read through their studies meanwhile). Some recipes' sources are gone (runs pass over those) | set `machine.libraryStore` in `config.js`. Run `node run.js --sync-library`. Connect Claude in Chrome (step 6). Log in to the site in that Chrome. A gone source needs nothing, since it is tried again after a week |
| `install token` | `FACTORY_STORE_KEY` is empty, or the store refused it (HTTP 401 or 403), or the store did not answer (all WARN) | run `npm run setup` to fetch a token; check the network |
| `lift gate` | the photo cutter cannot find a subject or its depth by itself (WARN). Either `sharp` or `onnxruntime-node` does not load (Intel Macs have no build), or its models are neither in the library nor in `library/store.json`. The agent then traces subjects by hand, and the depth is a guess. While the five models (about 368 MB) download from the library store, the line says how far they are. Setup starts them while it asks its other questions, and waits for the rest at its end. A reel's first session waits for what is left | `npm install`. On an Intel Mac there is nothing more to do. Otherwise, `git checkout -- library/store.json` |
| `person finder` | `onnxruntime-node` or its selfie model does not load (WARN): a measured film's talking head reads as designed motion | `npm install`, then `npm run library` |
| `shelf sheets` | a shelf film has a video but no `sheet16.jpg`, `hook.jpg` or `motion.json` (WARN). A reel given that film makes them first, in `state/shelf-sheets/` and `state/shelf-motion/` | `node run.js --shelf-sheets`, then commit what it makes |
| `gold sound` | the owner's copy only (the gold films' own work). A gold film is not fully heard (WARN; lib/hearing.js fullyHeard: its breakdown named here, its sound.json, and its study's sound written from that measure, meta.json `study.heard`). So its study's sound is guessed or pinned to an older measure | `node run.js --shelf-sheets --only <slug>`, then `node run.js --gold-restudy <slug>` |
| `state folder` | `machine.stateDir` is not writable (FAIL) | fix its permissions or point it elsewhere |
| `disk space` | less free space on `machine.stateDir`'s disk than `machine.minFreeGB` (25 GB), so no reel is made (FAIL). The free space cannot be read (WARN) | free space on that disk, or point `machine.stateDir` at a disk with room |
| `render speed` | how long this computer takes to render a reel (`state/machine.json`). `npm run doctor` and setup time five kinds of picture with the engine's own perf command. That takes a minute or two, and runs again when the GPU, the memory or the suite changes. The line gives the minutes a reel of the longest form in use (or a make's own length) takes in 2D looks and in lit 3D. WARN when only the 2D looks fit `budgets.renderMinutes`. FAIL when not even those do, and a make stops on that before its first Claude session. A render that is going to pass the limit anyway is not left to time out. Its own progress is read, and when it projects past what is left of the budget it restarts a step lower: `--max-samples` 12, then 4 (the sub-frames a tile may take, 36 normally), then a lower ambient-occlusion resolution, then fewer trace samples. Each step is said in the log and the run's events. New reel prices a reel by this timing as the length is typed | make shorter reels, or make them on a computer with a dedicated GPU or an Apple M-series chip |
| `folder` | the factory folder or `machine.stateDir` is inside a OneDrive, iCloud Drive, Dropbox or Google Drive folder (WARN). A render spools up to 20 GB of frames there. The sync client uploads them and the antivirus scans them file by file (EBUSY and EPERM on renames, slower renders, a full cloud quota) | move the factory to `C:\ContentFactory` (Windows) or `~/ContentFactory`, or point `machine.stateDir` outside the synced folder |
| `local hearing` | Demucs (Python with PyTorch) is not installed (WARN). A film's sound is then heard in the whole mix, never split into stems, so the sound study and the sound judge hear less | the doctor's fix names this system's pip install (about 2 GB; setup offers it) |
| `copy` | an owner copy: `FACTORY_OWNER_KEY` is set (INFO). It sees the whole archive, and a make stops on any degraded path. Any other copy's make does not stop there | keep the key out of a copy used to test what a user gets |
| `memory`, `GPU` | under 16 GB of memory (WARN): the renders get fewer workers, and a long film may run out of memory. An integrated GPU, or one with no driver (WARN): the renders run slower, or in software, and `render speed` times how much. This is advice only, never a stop. The GPU is named where the system says so (Windows: `Win32_VideoController`, macOS: `system_profiler`, Linux: `lspci`), else left unsaid | close other programs while a reel is made. Install the GPU's own driver. A machine with 16 GB and a dedicated GPU makes reels faster |
| `last reels` | the two newest reel attempts both failed (WARN), or the ledger cannot be read (WARN) | read their errors (`node run.js --queue`) and their job folders' `director.jsonl` and `failed.md`, and fix what they name. For a ledger that cannot be read, fix `state/queue.json` by hand, or copy `state/queue.json.bak` over it. Never delete it: an empty ledger forgets what was made and posted |
| `reel quality` | INFO: the reel-quality switches that are off, if any | the studio's Machine page, Reel quality |
| `config.js <path>` (or `.env <NAME>`) | FAIL for a value of the wrong type or range, a channel of the wrong shape, a brief over 4,000 characters, budgets that do not fit together, a product or launch-story form with no product name, address or page, a launch story with no product feed, a product logo file that is not there, a story form with no stories folder, a comment keyword with nothing named to send, or offer words with a figure, a web address or a word the caption's gates reject. WARN for a showreel with no brand brief, a stories folder with no story yet, an offer with no keyword, or an unknown key (a typo) | edit that value; its comment lists what it takes |
| `Instagram login`, `TikTok login`, `X login`, `Pinterest login`, `Google Search Console login` | one read-only session on the onboard skill's logins check, in your own Chrome (the studio's Machine page shows the last one; `node run.js logins` prints what it checks and records the answer). Each site logged out or blocked by a captcha is a WARN, and so is Instagram logged in as another account than `channel.accounts.instagram`. The WARN says what the factory does without it (a reel waits for you to post it, and the research reads what any visitor sees) and what a login gives. No browser connected, or no answer recorded, is one `logins` WARN. It is never a FAIL, since no login is needed for a reel | step 6 |

## 8. Your own music

The music comes with the factory, in one folder a mood under `library/music/<mood>/` (educational, emotional, inspirational, storytelling). Each track is chosen by its analysis in `library/music/catalog.json` and brought to this machine the first time a reel is given it, so a fresh clone runs as it is.

There are two kinds of track ([Music](../README.md#music)):

- 57 CC0 tracks by 17 artists, among them HoliznaCC0, Komiku, Loyalty Freak Music, Monplaisir, Maarten Schellekens and Amarent (`Title - Artist.mp3`). They are downloaded from the library store and need no permission on any account;
- trending tracks (`instagram: true`: tempo, energy, drops and a beat map). Their recordings are made on this machine by their recipes.

A reel given a trending track is cut to its beat map and mixes the recording in. A reel made as an ad (New reel's **This reel is an ad**) and a business account get no trending track: they play the CC0 tracks and the ones you add.

To keep a track out, set its `exclude` in `catalog.json` (step 2 below). A track you add must be licensed for your account. To add a track, or to replace the library:

1. Put the file in a mood folder, named `Title - Artist.mp3` (`.m4a`, `.wav`, `.flac`, `.ogg` and `.aac` work too).
2. Run `node run.js --sync-library` (or `npm run library`). It analyses each new or changed track into `catalog.json`: tempo, beats, loudness, energy, drops, and a guess at whether it has vocals. It also installs the film engine's packages, fetches HyperFrames' own Chrome (~/.cache/hyperframes, once) and makes any missing shelf sheet and motion print. To correct a guess, or to keep a track out, set its `vocals` or `exclude` in `catalog.json` by hand. Re-analysis keeps them.
3. Commit `catalog.json`. The recordings stay on this machine, out of git and out of the store, so keep your own copy of them.

| Success | Usual failure | Fix |
| --- | --- | --- |
| `Factory music: analysed <mood>/<file> (<bpm> bpm, <s> s).` for each new track, then `<n> library films, <n> repos, <n> music tracks.` | `could not analyse` (ffmpeg cannot decode the file) | convert it to MP3 with ffmpeg and run the sync again |

## 9. A first reel that does not post

Open the studio (`npm start`, or the login item) and press **New reel** on Home. Say in your own words what the reel is about, give the page it is about, add your own footage if you have some, set the length, and press Start.

A copy with no channel yet needs only that: a brief, a page, footage or examples. The reel sets the channel up from them, so the full setup can wait until you have seen a reel. A reel is one director session of up to `budgets.directorMinutes` (6 hours) on your Claude plan.

The same make from a terminal: `node run.js --make "<what it is about>" --url <the page>`. Add `--check` to see the plan and everything that would stop it, with no call made.

**The storyboard first.** To see the plan before the whole reel is paid for, tick **Storyboard first** in the studio's New reel, or add `--until board`. The make draws a black-and-white outline storyboard (a direction card and one panel per scene: its move, type, ground, cut and sound), puts it to you as the direction question and stops. Approve it or send a note on the job's page, then `node run.js --resume <job folder>` goes on to the reel, built from the approved panels. A storyboard run takes roughly 1.5 to 2 hours and a good share of a 5-hour plan window. A full reel takes more.

- **It never posts** until posting is on in the studio (step 11). The reel waits under **Waiting for you** with its film and cover, and you post it yourself or release it (step 10).
- **It checks the machine first.** Before its first Claude call it checks for ffmpeg, bun, the engine's packages, Google Chrome (and HyperFrames' own, fetched once), the engine fonts, the install token and the free disk space. It times this computer's rendering (`state/machine.json`, which `npm run doctor` writes too). If a reel of that length could not finish one render inside `budgets.renderMinutes` (30), it stops there, before anything is paid for. It says so, with the length that would fit.
- **It stops at your checkpoints** (in Co-pilot and Director): the direction, the script and the film. Co-pilot waits 20 minutes for an answer, then goes on with the system's pick; Director waits up to 6 hours, then stops the run. Start it just after the plan's usage window resets, so a plan limit is less likely to cut it off mid-film. Only one runs at a time. The factory lock refuses a second one beside it.

| Success | Usual failure | Fix |
| --- | --- | --- |
| `The film: <job folder> (rendered)` or `(rejected, held: <why>)`; the reel under **Waiting for you** | `STOPS IT: ...` (what the plan says), a plan limit, a narration failure | see [Troubleshooting](#troubleshooting) |

Review it before anything else. Watch `reel.mp4` in the job folder. Each gate's verdict is in the job's `verdict-<n>.json`, and why a reel could not be finished in `failed.md`. To steer a reel, answer at its checkpoints with a note.

## 10. Release a held reel by hand

A reel the judge held, or that you held, never posts by itself. Only you release it:

1. Once you have looked at it, run `node run.js --release <id>` (`node run.js --queue` lists its `id`). It is set `rendered`. The command needs no pause in the runs. It refuses a reel whose files are gone, or whose Share was clicked before (`state/shared.json`).
2. Dry run: `node run.js --publish --id <id> --dry` walks Instagram's upload flow for that reel and stops before Share.
3. Post it in step 11 with the same `--id`.

A posted reel's film is kept in `state/posted/<job>.mp4`, so you can post it on another platform. The newest are kept up to 1 GB, and the oldest are deleted past it. A held reel keeps the files it posts with (`reel.mp4`, `cover.jpg`) for as long as it is held. Its other media go after `advanced.keepDays.unpostedMedia` (21 days).

What holds a reel, and what releasing it means:

- **The gate** (`heldBy: "gate"`): a reel was mixed, but the film gate never passed it (its reason gives the last round's scores).
- **You** (`heldBy: "owner"`): you held it.

To hold a reel yourself: `node run.js --hold <id> --reason "why"`. Never hold one that may already be on Instagram. `node run.js --queue` lists each held reel with who holds it and why.

## 11. The first post

If you added music of your own, make sure its licence covers the account ([Music](../README.md#music)). Then:

1. **Dry run.** `node run.js --publish --dry` walks Instagram's upload flow for the next rendered reel (`--id <id>` names one). It runs through Claude in Chrome on your own Chrome, with the Instagram login it already has. It stops at the gate, after the caption check and before Share. Its reply is kept in `state/ig-debug/*-chrome-post.json`.
2. **Go live.** Turn posting on in the studio (Home, Posting).
3. **Post.** `node run.js --publish --id <id>` posts that reel (without `--id`, the next rendered one) within `instagram.dailyCap`, `instagram.minGapMinutes` and `instagram.postHours`.

| Success | Usual failure | Fix |
| --- | --- | --- |
| `Instagram: reel shared.`; `--queue` shows `posted` | it stops before Share | posting is off in the studio, the cap, spacing or hours hold it (the log says which), or the caption check failed (below) |

How a post goes out:

- A reel goes up with its own cover: the hook's frame, its line complete.
- Before Share, the caption Instagram will post is read back from its composer. If it differs or cannot be read, the post stops. An unreadable one costs the reel no attempt. One that differs counts as a failed publish.
- A reel is never posted twice. One that Instagram did not confirm is held as `unconfirmed`, for you to check on the profile by hand. The stats reader marks it posted if it turns out to be live.
- After 3 failed publishes that reached Instagram, a reel becomes `publish_failed`.

Browser automation on Instagram is against its terms of use and can get an account limited. The cap, the spacing and the dry-run default reduce that risk but do not remove it.

## 12. Start at login

**Start the studio when I log in** (Home's **Posting and alerts** dialog, or `npm run setup`'s last question) runs the studio in the background from your login, with no terminal ([STUDIO.md](STUDIO.md#start-at-login)). A New reel you start goes on with the browser closed.

- **Alerts (optional).** Set your ntfy topic or Telegram bot and chat in the studio (Home, Posting, Change). Your phone then hears what waits for you.
- **The disk.** Before each make, the finished jobs' media and workspaces are cleared after `advanced.keepDays`. When the disk is under `machine.minFreeGB`, they are cleared after a day. A reel still waiting to post keeps its files (with the disk under the floor, the oldest are parked: the heavy workspace material goes, the reel and its project stay, and it still posts).
- `node run.js --stats` shows how the posted reels are doing; `npm run library` analyses music you add.

## Updating

When a new version is out, Home shows **Update available (vX)**. Press **Update** once no reel is being made. It is `npm run update`, a `git pull` that takes only a fast-forward, runs `npm install` when the packages changed and syncs the library. The studio then starts again on the new version. It does that by itself when it starts at login. If you opened it with `npm start`, close it and run `npm start` again.

Your `.env`, `channel.json` and `state/` (every reel, the ledger, the studio's settings) are yours, and an update never touches them. An edit of your own to a file the new version changes (`config.js`, say) that clashes with it stops the update: the copy then stays as it was, and the update names the file.

## Troubleshooting

Start with the doctor: `npm run doctor`, or the studio's **Machine** page and **Check again**. It checks every tool, key and setting, the library, the disk and Chrome. It prints a `fix:` under each FAIL and WARN ([step 7](#7-npm-run-doctor) lists them all). Fix every FAIL. A WARN means a run works with less.

| Symptom | Cause and fix |
| --- | --- |
| How do I stop a run? | In the studio, press **Stop** in the sidebar (it asks first). In a terminal, press Ctrl+C. Either way the run stops at its next step and keeps what it made. A checkpoint waiting for you is closed with no choice (a stop is never an approval), and a stopped run exits 130. Closing the studio's page or window never stops a run |
| How do I stop the studio that starts at login? | Turn off **Start the studio when I log in** in Home's **Posting and alerts** dialog. The login item goes, and the studio you are on keeps running until you log out. Answering no to `npm run setup`'s last question removes the item and stops the studio now |
| The reel's `director.jsonl` shows `NEAR-EMPTY STILL HOLD` | A beat stands near-empty and still for too long. It is a warning: the film still renders, and the judges see the hold among the gate's measures. The director fills the beat (the subject or its key word large, real material, a move) and renders it again, or excuses a hold your ask or its own plan chose with words quoted from `ask.md` or `chosen.md`, which the judge then shows |
| A reel is held (Home, **Waiting for you**) | You held it, or sent its sign-off back. `node run.js --queue` shows who holds it and why. Watch it, and release it with `node run.js --release <id>` if it is good enough ([step 10](#10-release-a-held-reel-by-hand)) |
| `ffmpeg build` FAILs on a Mac | Homebrew's plain `ffmpeg` has no libsoxr. Run `brew install ffmpeg-full`. Nothing else is needed, since the factory puts its keg-only folder first on its own `PATH` ([On macOS](#on-macos)) |
| Reels are made but never appear on Instagram | Posting is off in the studio (Home, Posting), so each reel waits on its page for you to post it. The doctor's `posting` line says which it is. A New reel never posts by itself. Only Post now or `--publish` does |
| A post waits, or the doctor says Instagram is logged out | Your Chrome lost its Instagram login, or Chrome is closed. Open it, log in to instagram.com as the brand account (`channel.accounts.instagram`), then run `npm run doctor` |
| `disk space` FAILs, or no reel is made for want of room | A run needs `machine.minFreeGB` (25 GB) free on the state folder's disk, because a render spools up to 20 GB of frames. Each run first clears the finished jobs' media and workspaces after `advanced.keepDays`. When the disk is under the floor, it clears those older than a day. A make clears them too before it checks the room. A reel still waiting to post keeps its files. If it is still short, free space on that disk or point `machine.stateDir` at a disk with room |
| A reel has no music, no sound effects or emoji, or the director finds no repository | The library store did not answer, or a repository's recipe source is gone. The CC0 tracks, the sound effects and the emoji come from the store. With the backend down, a fresh copy gets no music, no sound effects and no emoji (the builders draw icons in code), and subjects are traced by hand. `npm run doctor` names the cause (`library store`, `install token`). Then run `node run.js --sync-library` |
| The log says `no browser is connected to Claude in Chrome: the films' frames wait`, or a library film `was not made this time` | Claude in Chrome was not connected, or the session failed. Nothing to do. The agents read that film's written study meanwhile, and the background viewer tries again later |
| The log says a film's `page stopped the watching ... log in to <site> in your Chrome` | The page showed a sign-in wall or a check, most often because your Chrome is logged out of Instagram. Log in there. The film stays on the shelf, read through its study, and is watched again within 12 hours. `npm run doctor` names these films under `library store` |
| `claude` is not found, or asks to sign in | Install Claude Code and run `claude` once in a terminal. The factory uses that sign-in |
| The make stops with `STOPS IT: ...` | The make's checks run before any Claude session: bun, the engine's packages, Google Chrome, HyperFrames' own Chrome or the engine fonts is missing, or the disk has less free than `machine.minFreeGB`. The line names which. Fix what it names (`npm run doctor` gives each fix) |
| A plan limit is hit | Nothing to do. The run waits it out for up to 6 hours, and the director session resumes where it stopped. After that it stops. Start reels just after the plan's usage window resets |
| A run stopped or failed mid-way (a step shows an error, a `STOPPED: ...` line, the computer turned off) | Fix what the step says. What the director made stays in its job folder; a New reel starts again from the start |
| The studio is not there after a restart | Start at login is off. Turn it on in Home's **Posting and alerts** dialog, or answer yes in `npm run setup`. The login item is a LaunchAgent on macOS (System Settings > General > Login Items lists it), a Task Scheduler task "Content Factory Studio" on Windows, and a systemd user unit on Linux. The studio's log is `state/logs/studio.log` |
| The narration fails | Check `OPENROUTER_API_KEY` (or `ELEVENLABS_API_KEY`) and its credit. A refusal is remembered by cause in `state/voice-refusals.json`, across runs. A bad key blocks its provider for 6 hours, and an unusable model for 24. Once the key is fixed, delete that file |
| "another run ... is in progress" | Another factory process (a run, a library sync) holds `state/factory.lock`. A lock whose process is gone is taken over automatically |
| A reel failed with `WORKSPACE_TAMPERED` | An agent changed a file it may not change. The film is discarded. Read `director.jsonl` in its job folder |
| The doctor warns `last reels` | The two newest reel attempts failed. Their errors are in `node run.js --queue`, and their transcripts in their job folders' `director.jsonl` |
| Reels come out without captions | The log says "captions left out" and why. HyperFrames, which draws them in its own Chrome, could not render them. Run `node run.js --sync-library` (it fetches HyperFrames' Chrome) and check the doctor's `Google Chrome` and `bun` lines |
| A held reel does not post | It waits for you: `node run.js --release <id>` (step 10). It keeps the files it posts with while it is held |
| `the ledger's lock .../queue.json.lock cannot be taken` | Another process held `state/queue.json.lock` for a minute, or this folder's permissions refuse new files. A lock whose process is gone, or older than 30 seconds, is taken over by itself. Look at what holds it (an editor, a sync tool) before you delete it |
| `Factory ledger ... is unreadable (...) and newer than its last good copy` | An edit of `state/queue.json` by hand broke its JSON (a trailing comma, a missing quote). `--hold` and `--release` never need a hand edit. The copy is not put back, since it would undo the edit (a hold among them). Fix the edit, or copy `queue.json.bak` over it to drop the edit |
| `state/shared.json is unreadable (...): nothing is posted until it is fixed` | The record of every Share click is broken. Nothing posts, so no reel can go out twice. Fix its JSON by hand (`{ "shares": [...] }`). Never delete it |
| Nothing is posted | The cap, the spacing or `instagram.postHours` holds it back (the log says which), or the run had no `--publish` |
| Publishing stops before Share | Posting is off in the studio. Or the caption Instagram would post differs from the reel's (a failed publish; after 3 of them the reel is `publish_failed`), or it cannot be read back (no attempt counted). Or Instagram's page has changed (`UI_CHANGED`: a button the publisher looks for is not on the page; no attempt counted). Read the posting session's reply in `state/ig-debug/`, then try `node run.js --publish --dry` again. An update of the factory (`npm run update`) may carry steps for the new page |
| Every command says `config.js <path> must be ...` | A value has the wrong type or range. Fix it (its comment lists what it takes), or run `npm run doctor` |
| A setting in `.env` has no effect | `.env` holds only the names in [CONFIGURATION.md](CONFIGURATION.md#env); every other setting is a value in `config.js` |
