// What the film engine's renderer (engine/scripts/render.ts) takes from the factory, by FACTORY_RENDER_GUARD (set for every
// render the factory starts and in the agent's sessions: lib/filmEngine.js renderEnv), as it loads lib/emoji.js: a video's
// inputs for its sidecar (inputHash), room for its film over the disk's floor (cleanup.makeRoom) and its spool's share of
// that room (disk), and a render slot on this machine (disk.renderSlot). Light: no config, no logger.
const fs = require("fs");
const { filmCode, filmInputs } = require("./inputHash");
const { joinRenders, spoolShare, renderSlot } = require("./disk");
const { makeRoom } = require("../cleanup");

// What a frame of a film render takes, CRF 10 4:4:4 at 1080x1920 (a render of a 55 s film is about 170 MB), until a render
// at that path has a size of its own to measure.
const FILM_FRAME_BYTES = 0.1e6;

/**
 * About what a video render of `frames` frames, `pixels` each, writes to `out`: at the bytes a frame of the last render
 * there took (its size over its sidecar's frames), else FILM_FRAME_BYTES at this size.
 */
function filmBytes(out, frames, pixels) {
  let per = (FILM_FRAME_BYTES * pixels) / (1080 * 1920);
  try { const n = JSON.parse(fs.readFileSync(`${out}.json`, "utf8")).frames; if (n > 0) per = fs.statSync(out).size / n; } catch { /* no render there yet */ }
  return frames * per;
}

module.exports = { filmCode, filmInputs, filmBytes, makeRoom, joinRenders, spoolShare, renderSlot };
