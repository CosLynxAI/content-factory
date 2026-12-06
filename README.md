<div align="center">

# Content Factory

**Short-form reels for your brand or channel. A Claude Code agent researches each one, checks its facts, voices it and builds it frame by frame.**

The brief or you pick the form: product reels, launch stories, launch films, brand films, testimonials, teasers, music-only showreels, explainers, or your own true stories.

<img src="docs/assets/engine-plates.jpg" alt="Seven stills of the film engine's example scenes, each drawn in code: a hand-drawn anime padlock struck by lightning, an isometric machine, a blueprint padlock in section, a salary waterfall chart, a cut-out alarm clock prop, a password-cracking heatmap and a pin-tumbler lock in cutaway" width="100%">

![Node](https://img.shields.io/badge/node-%E2%89%A5%2022.12-339933?logo=node.js&logoColor=white)
![Bun](https://img.shields.io/badge/bun-film%20engine-000000?logo=bun&logoColor=white)
![Claude](https://img.shields.io/badge/Claude-Opus%205.5-D97757?logo=anthropic&logoColor=white)
![Instagram](https://img.shields.io/badge/Instagram-Reels-E4405F?logo=instagram&logoColor=white)
![License](https://img.shields.io/badge/license-MIT-555555)

[Install](#install) · [How a reel is made](#how-a-reel-is-made) · [Docs](#docs) · [Contributing](#contributing) · [Licence](#licence)

</div>

---

Ask for a reel with a brief, a page, your footage or nothing at all. One director session makes it: it finds a story the viewer does not know and the facts it can quote, writes and voices the script, builds each beat in code, mixes the sound to -14 LUFS and hands you `reel.mp4` and `caption.txt`. There are no image models: every picture is real material or drawn in code, and every word on screen is set in code.

It makes product reels, launch films, brand films, testimonials, teasers, explainers, music-only showreels and true stories, in 9:16, 3:4, 4:5 or 16:9. It is free and open source (MIT).

## What it makes

Stills of the film engine's example scenes (`engine/plates/`). This is the kit a reel's film is built with. None of these are frames of a posted reel.

<table>
<tr>
<td align="center" width="20%"><img src="docs/assets/gallery/plate-mechanism.jpg" width="150" alt="Mechanism"><br><sub><b>Mechanism</b><br>a lock in cutaway</sub></td>
<td align="center" width="20%"><img src="docs/assets/gallery/plate-assembly.jpg" width="150" alt="Machine"><br><sub><b>Machine</b><br>parts apart on their word</sub></td>
<td align="center" width="20%"><img src="docs/assets/gallery/plate-cel-eclipse.jpg" width="150" alt="Cel"><br><sub><b>Cel</b><br>hand-drawn anime, a hit frame</sub></td>
<td align="center" width="20%"><img src="docs/assets/gallery/plate-blueprint.jpg" width="150" alt="Blueprint"><br><sub><b>Blueprint</b><br>a drawing in drafting order</sub></td>
<td align="center" width="20%"><img src="docs/assets/gallery/plate-section.jpg" width="150" alt="Section"><br><sub><b>Section</b><br>strata, gauge, the level risen</sub></td>
</tr>
<tr>
<td align="center"><img src="docs/assets/gallery/plate-code.jpg" width="150" alt="Code"><br><sub><b>Code</b><br>its memory drawn</sub></td>
<td align="center"><img src="docs/assets/gallery/plate-heatmap-password.jpg" width="150" alt="Heatmap"><br><sub><b>Heatmap</b><br>a grid that answers</sub></td>
<td align="center"><img src="docs/assets/gallery/plate-charts.jpg" width="150" alt="Charts"><br><sub><b>Charts</b><br>a figure landing on its word</sub></td>
<td align="center"><img src="docs/assets/gallery/plate-count.jpg" width="150" alt="Count"><br><sub><b>Count</b><br>the sum as a heap of it</sub></td>
<td align="center"><img src="docs/assets/gallery/plate-hotink.jpg" width="150" alt="Hot ink"><br><sub><b>Hot ink</b><br>a curve burnt on the grid</sub></td>
</tr>
<tr>
<td align="center"><img src="docs/assets/gallery/plate-collage.jpg" width="150" alt="Collage"><br><sub><b>Collage</b><br>torn halftone, taped</sub></td>
<td align="center"><img src="docs/assets/gallery/plate-props.jpg" width="150" alt="Props"><br><sub><b>Props</b><br>a cut-out photo on its word</sub></td>
<td align="center"><img src="docs/assets/gallery/plate-parts.jpg" width="150" alt="Parts"><br><sub><b>Parts</b><br>the real part lifted out</sub></td>
<td align="center"><img src="docs/assets/gallery/plate-screens.jpg" width="150" alt="Screens"><br><sub><b>Screens</b><br>a phone acting the scam</sub></td>
<td align="center"><img src="docs/assets/gallery/plate-agent-run.jpg" width="150" alt="Agent run"><br><sub><b>Agent run</b><br>a tool run on its true clock</sub></td>
</tr>
<tr>
<td align="center"><img src="docs/assets/gallery/plate-sketch.jpg" width="150" alt="Sketch"><br><sub><b>Sketch</b><br>a marker diagram, drawn</sub></td>
<td align="center"><img src="docs/assets/gallery/plate-stream.jpg" width="150" alt="Chat"><br><sub><b>Chat</b><br>a reply typed live</sub></td>
<td align="center"><img src="docs/assets/gallery/plate-letters.jpg" width="150" alt="Letters"><br><sub><b>Letters</b><br>a photo inside the word</sub></td>
<td align="center"><img src="docs/assets/gallery/plate-footage.jpg" width="150" alt="Footage"><br><sub><b>Footage</b><br>a public-domain clip, key words</sub></td>
<td align="center"><img src="docs/assets/gallery/plate-board.jpg" width="150" alt="Board"><br><sub><b>Board</b><br>one map the camera travels</sub></td>
</tr>
</table>

A reel uses several of these. Each beat gets its own look, and designed transitions join them.

## Install

```bash
git clone https://github.com/CosLynxAI/content-factory
cd content-factory
npm run setup
```

The one-line installers at coslynx.com/install and coslynx.com/install.ps1 do the same. `npm run setup` walks you from a clean machine to a passing `npm run doctor`, then `npm start` opens the studio.

**You need:** Node 22.12+, Google Chrome, a full ffmpeg build, Git, and a Claude plan (Pro, Max or Ultra) signed in to Claude Code, or an Anthropic API key. Setup offers to install any tool that is missing. Plan on 16 GB of memory and 40 GB of free disk. [docs/SETUP.md](docs/SETUP.md) has the rest.

**Token, vault and reports.** Setup gets a free install token from coslynx.com and writes it to `.env` as `FACTORY_STORE_KEY`. No account is needed. It opens the asset vault (footage, cut-outs, textures, with daily download limits). Library files (models, CC0 music, sound effects, repository bundles) download with no key from the public GitHub Release `library`. Run reports are opt-in and off by default: they hold numbers only, never your brand, topic, words or files, and are posted publicly as GitHub issues on this repository (label `run-report`).

## How a reel is made

Two Claude Code sessions make each film (`.agents/skills/`):

1. **Prep** writes the story, researches its facts (every number and quote is verified by `node run.js facts` against its page), fetches the real material and records the voice and the music.
2. **Build** picks the look, builds the beats in parallel, joins them with designed transitions, mixes the sound, runs the checks and writes the caption. A fresh judge that never saw the script may name defects for one fix pass.

The factory makes no model call of its own: the agent brings the thinking, the factory brings the tools, the library and the studio ([TOOLS.md](TOOLS.md)). Posting to Instagram is off until you switch it on, and nothing posts twice.

```bash
npm start                                 # the studio: New reel, Stop, every step as it happens
node run.js --make "a 30-second launch film" --url https://example.com --frame 9:16 --seconds 30
npm run update                            # a git fetch and fast-forward that keeps your own edits
npm run doctor                            # checks the machine and your settings
```

Each reel gets a folder in `state/jobs/`. Your channel (topic, brand, voice, audiences) is set once on the studio's Channel page and saved in `channel.json`, which updates never touch.

## Docs

| | |
| --- | --- |
| [Guide (PDF)](docs/guide/Content-Factory-Guide.pdf) | Reels people send, made by hand with Claude Code and open-source tools: free |
| [Setup](docs/SETUP.md) | A clean machine to the first post, and troubleshooting |
| [Studio](docs/STUDIO.md) | The app: a run started, stopped and watched step by step |
| [Configuration](docs/CONFIGURATION.md) | Every setting, and what to change for what outcome |
| [Pipeline](docs/PIPELINE.md) | The steps of a make |
| [Updating](docs/UPDATING.md) | A new version without losing your channel, keys or reels |
| [Safety](docs/SECURITY.md) | What the factory guarantees, what leaves the machine, and what is left |
| [Architecture](docs/ARCHITECTURE.md) | The code, file by file |
| [Changelog](CHANGELOG.md) | What each version changes |
| [`engine/ENGINE.md`](engine/ENGINE.md) | The film engine, written for the agent |
| [Films](library/videos/README.md) · [Repos](library/repos/README.md) · [Craft](library/craft/README.md) · [Music](library/music/README.md) · [SFX](library/sfx/README.md) | The library |

## Music

The music is a library of tracks in four moods (educational, emotional, inspirational, storytelling). Tracks are picked by their analysis in `library/music/catalog.json`. There are two kinds:

- **CC0 tracks**, 57 of them by 17 artists (HoliznaCC0, Komiku, Loyalty Freak Music, Monplaisir, Maarten Schellekens, Amarent and more). Each downloads from the public `library` release the first time a reel is given it. They need no permission on any account, client work and ads included.
- **Trending tracks**, each with its measured facts: tempo, energy, drops and a beat map of every beat.

A reel plays the track the director picks, or the best fresh fit. The drop lands on the payoff's hit. The track sits steady under the voice at the gold reels' level, is mastered to -14 LUFS, and is cut where the film asks (a drop-out before a turn, a hard entry, a hard stop). The music and effects drop out for a breath before the payoff, and under a line that says a sound stops.

A reel given a trending track is cut to its beat map, and the track's own recording is mixed into the reel. Your machine makes that recording from its public source the first time a reel is given the track, and Instagram recognises the song and credits it. A reel made as an ad (New reel's **This reel is an ad**) is licence-clean and gets no trending track, and nor does an Instagram business account, because Meta allows it only its commercial music library. Those reels play the CC0 tracks and the ones you add ([library/music/README.md](library/music/README.md)).

To add your own, drop `Title - Artist.mp3` in a mood folder and run `npm run library`. Music you add is yours to license.

## Contributing

Issues and pull requests are welcome at https://github.com/CosLynxAI/content-factory. Run reports from copies that opted in arrive as `run-report` issues: they are how the next fixes get chosen. Test a change locally with `npm test`. Maintainers turn on the privacy hooks once per clone with `git config core.hooksPath .githooks`: they scan every commit (files, paths, message) for identities and local paths with `scripts/privacy-scan.js`, and there is no CI on push. Questions: the Discord community, https://discord.gg/BKtA9Cc8B4, or support@coslynx.com.

## Licence

MIT, see [LICENSE](LICENSE). Third-party parts keep their own licences ([THIRD_PARTY.md](THIRD_PARTY.md)); the film engine, music, fonts and vendored repositories are credited there.
