/**
 * Google's Noto Emoji as vectors, by character (github.com/googlefonts/noto-emoji at its tag v2026-09-24-unicode18_0: the
 * images Apache-2.0, Copyright 2013 Google, Inc.; the flags, third_party/region-flags, public domain: THIRD_PARTY.md). They
 * are one repository of the library store, repos/noto-emoji (2D/svg and third_party/region-flags/svg with their LICENSE
 * files), in the core pack that setup and every run's start fetch from our backend (lib/store.js), and are read from
 * library/repos/noto-emoji with no network at all.
 * The engine's server (engine/vite.config.ts) loads this file from FACTORY_EMOJI and answers the page's
 * /__emoji?c=<character> with svg(): the page itself reaches nothing (graphics/screens.ts loadEmoji, emoji).
 * A tag-sequence flag (England, Scotland, Wales) is not mapped: it has no file under this name, so svg() says so.
 */
const fs = require("fs");
const path = require("path");

const NOTO = path.join(require("./util/paths").LIBRARY_DIR, "repos", "noto-emoji");

/**
 * A character's file in the repository: Noto's emoji_u<code points in lowercase hex, 4 digits at least, joined by _>.svg
 * under 2D/svg with every FE0F (the emoji presentation selector) dropped, as Noto names them; a flag (two regional
 * indicators) is its country's file in third_party/region-flags/svg, since Noto's own flag images are PNG only.
 */
function noto(char) {
  const cps = Array.from(String(char), (c) => c.codePointAt(0));
  if (!cps.length) throw new Error("no emoji given");
  if (cps.length === 2 && cps.every((c) => c >= 0x1f1e6 && c <= 0x1f1ff)) return `third_party/region-flags/svg/${String.fromCharCode(...cps.map((c) => c - 0x1f1e6 + 65))}.svg`;
  return `2D/svg/emoji_u${cps.filter((c) => c !== 0xfe0f).map((c) => c.toString(16).padStart(4, "0")).join("_")}.svg`;
}

/**
 * A character's SVG text from the library (`dir`, the tests pass their own). Throws when the character is not in Noto
 * Emoji, or when the library store never delivered the repository (its backend did not answer at setup or at the run's
 * start): then the film draws no emoji, and the message says what to draw instead.
 */
async function svg(char, { dir = NOTO } = {}) {
  const rel = noto(char);
  try {
    return fs.readFileSync(path.join(dir, ...rel.split("/")), "utf8");
  } catch (e) {
    if (e.code !== "ENOENT") throw e;
    if (!fs.existsSync(dir)) throw new Error(`${char}: Noto Emoji is not on this machine: the library store has not sent its core pack (its backend did not answer; npm run library fetches it), so a film draws no emoji until then. Draw this icon in code instead: a Lucide icon or the sketch strokes`);
    throw new Error(`${char} is not in Noto Emoji (${rel})`);
  }
}

module.exports = { noto, svg };
