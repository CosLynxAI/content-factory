# Updating

Content Factory is free and open source. An update is a `git pull` of the public repository
(https://github.com/CosLynxAI/content-factory): **Update** in the studio's Home, or in a terminal:

```bash
npm run update
```

It fetches `origin`, fast-forwards the branch you are on, runs `npm install` when the packages changed and
`npm run engine:install` when the film engine's did, and syncs the library. CHANGELOG.md says what each version changes.
No key, account or sign-in is involved. A copy that is not a git clone cannot update: install again with
`git clone https://github.com/CosLynxAI/content-factory` in a new folder, then copy your `.env`, `channel.json` and
`state/` folder over.

## What an update never touches

| Yours | Where |
| --- | --- |
| your keys and switches | `.env` |
| your channel (the studio's Channel page) | `channel.json` |
| your reels, the ledger, your taste, the run mode and the studio's settings | `state/` |
| the library files already downloaded | `library/` |

Your own edits to tracked files are kept too: the update lays them on the new version, as `git stash` would. If the new
version changed the same lines you edited, nothing changes, your copy stays as it was and the message names the file.
Keep the channel on the Channel page so `config.js` stays as shipped. To resolve a clash by hand:

```bash
git stash                      # puts your edits aside
npm run update
git stash pop                  # lays them on the new files; where git reports a conflict, keep both sides' lines by hand
npm run doctor                 # names any value the new version reads differently
```

A new file of yours where the new version adds one of the same name is refused the same way: move it away, then update.
A copy with commits of its own cannot fast-forward: clone again and copy your changes over.

## While it runs

Neither Update nor `npm run update` starts while a reel is being made (the message names the run): a run keeps the code it
started with, and an update in the middle of one would mix two versions. A paused reel resumed after an update draws its
film once more (up to 30 minutes), then mixes as before.

When `npm install` or the film engine's install fails after the move (most often the network), the update puts your copy
back on the version it had: code, your edits and packages as they were. Update again once that is fixed.

The studio keeps the code it started with. Once a new version is on disk it answers every call with how to start it
again. If it was started at login, it restarts on the new code by itself in about 30 seconds: reload the page then. If you
opened it with `npm start`, close it (Ctrl+C) and run `npm start` again. Then run `npm run doctor`.

## Going back

`git checkout <an earlier commit or tag>`, then `npm install` and `npm run engine:install`. Your `.env` and `state/` are
read by either version. `channel.json` carries its `version`: a version that changed its shape reads the old file
migrated, in memory, and your next save in the studio keeps the old file beside the new one as
`channel.json.v<n>-<date>`; to go back past such a version, put that backup back as `channel.json`. Switch back to your
branch (`git checkout main`) before the next update.
