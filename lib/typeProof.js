/**
 * The type proof: the film's type read at 1:1, where breaks, kerning, collisions and legibility at phone size
 * show, which a 270-px sheet tile cannot. No model call: ffmpeg crops each distinct type block (the engine's typeCells
 * and the page beats' texts, lib/captions.js typeRowsOf, read as blocks) from the film at the middle of its rest whole,
 * and each caption page at its most-read frame, into one tiled picture. Handed to the film agent's self-check
 * (out/type-proof.jpg, written with every review) with its key: each block beside what the voice says while it stands.
 */
const fs = require("fs");
const os = require("os");
const path = require("path");
const { ffmpeg, probe } = require("./util/media");
const { ENGINE_FONTS } = require("./filmEngine");
const { removeTree } = require("./cleanup");
const { frameOf } = require("./frame");

// A tile is at most this wide and tall (px): a block wider than the tile is shown scaled to it, never enlarged.
const TILE_W = 720;
const TILE_H = 360;
const COLS = 2;
const MAX_BLOCKS = 12;
const MAX_PAGES = 6;
// The crop leaves this much round a block (logical px): a break or a collision is read in its surroundings.
const AIR = 24;

/**
 * The blocks and pages to proof: [{what, t, box, said?}] (box in logical px, t in film seconds). A block is a type
 * block ({text, from, to, box, built?, left?}), once a text, at the middle of its rest whole (from `built` to `left`),
 * with `said`: the voice's words (`words`, [{w, start, end}]) while it stands; a page is a caption page ({from, to,
 * rect: {x, y, w, h}, text}) at 0.7 of its span, when every word has landed and the page is about to leave.
 */
function tilesOf(rows, pages = [], words = []) {
  const seen = new Set();
  const blocksAll = (Array.isArray(rows) ? rows : [])
    .filter((r) => typeof r?.text === "string" && Number.isFinite(r.from) && Number.isFinite(r.to) && Array.isArray(r.box) && r.box.length === 4 && !seen.has(r.text) && seen.add(r.text));
  const capsAll = (Array.isArray(pages) ? pages : []).filter((p) => p?.rect && Number.isFinite(p.from) && Number.isFinite(p.to));
  const blocks = blocksAll
    .slice(0, MAX_BLOCKS)
    .map((r) => {
      const a = Math.max(r.from, r.built ?? r.from), b = Math.min(r.to, r.left ?? r.to);
      const said = (Array.isArray(words) ? words : []).filter((w) => w.start < r.to && w.end > r.from).map((w) => w.w).join(" ");
      return { what: `type "${r.text.slice(0, 60)}"`, t: b > a ? (a + b) / 2 : (r.from + r.to) / 2, box: r.box, ...(said ? { said: said.slice(0, 120) } : {}) };
    });
  const caps = capsAll
    .slice(0, MAX_PAGES)
    .map((p) => ({ what: `caption "${String(p.text || "").slice(0, 60)}"`, t: p.from + 0.7 * (p.to - p.from), box: [p.rect.x, p.rect.y, p.rect.x + p.rect.w, p.rect.y + p.rect.h] }));
  const tiles = [...blocks, ...caps].sort((a, b) => a.t - b.t);
  // (what the proof could not fit: the self-check reports it instead of silently dropping it)
  tiles.omitted = [
    ...blocksAll.slice(MAX_BLOCKS).map((r) => `type "${r.text.slice(0, 60)}"`),
    ...capsAll.slice(MAX_PAGES).map((p) => `caption "${String(p.text || "").slice(0, 60)}"`),
  ];
  return tiles;
}

/**
 * Writes the proof of `film` to `out` (a .jpg): { file, tiles: [{n, what, t, said?}] } with the key of its numbered tiles, or
 * null when the film has no type to proof or cannot be read. `rows`: the film's type blocks; `pages`: the mix's caption
 * pages; `words`: the voice's.
 */
function typeProof(film, { rows, pages = [], words = [], out, F = frameOf() }) {
  const { width, height, seconds } = probe(film);
  // (a row past the film's end has no frame to crop: it joins the omitted, never fails the whole proof)
  const fitted = tilesOf(rows, pages, words);
  const pastEnd = seconds > 0 ? fitted.filter((t) => t.t >= seconds) : [];
  const tiles = seconds > 0 ? fitted.filter((t) => t.t < seconds) : fitted;
  const omitted = [...(fitted.omitted || []), ...pastEnd.map((t) => `${t.what} (past the film's end)`)];
  if (!tiles.length || !width || !height) return null;
  const k = width / F.w, dir = fs.mkdtempSync(path.join(os.tmpdir(), "factory-typeproof-"));
  try {
    const files = tiles.map((tile, i) => {
      // (the crop in the film's own pixels, even-sized and inside the frame)
      const x0 = Math.max(0, Math.floor((tile.box[0] - AIR) * k)), y0 = Math.max(0, Math.floor((tile.box[1] - AIR) * k));
      const w = Math.max(2, 2 * Math.floor((Math.min(width, Math.ceil((tile.box[2] + AIR) * k)) - x0) / 2)), h = Math.max(2, 2 * Math.floor((Math.min(height, Math.ceil((tile.box[3] + AIR) * k)) - y0) / 2));
      const s = Math.min(1, TILE_W / w, TILE_H / h), f = path.join(dir, `${String(i + 1).padStart(3, "0")}.jpg`);
      const label = `drawtext=fontfile=Anybody-w1000-700.ttf:text=${i + 1}:fontsize=26:fontcolor=white:borderw=3:bordercolor=black:x=8:y=6`;
      ffmpeg(["-ss", Math.max(0, tile.t).toFixed(3), "-i", path.resolve(film), "-frames:v", "1", "-vf", `crop=${w}:${h}:${x0}:${y0},scale=${Math.max(2, Math.round(w * s / 2) * 2)}:-2,pad=${TILE_W}:${TILE_H}:0:0:0x202020,${label}`, "-q:v", "2", f], { cwd: ENGINE_FONTS, timeoutMs: 60000 });
      return f;
    });
    ffmpeg(["-framerate", "1", "-i", path.join(dir, "%03d.jpg"), "-vf", `tile=${Math.min(COLS, files.length)}x${Math.ceil(files.length / COLS)}`, "-frames:v", "1", "-q:v", "3", path.resolve(out)], { timeoutMs: 60000 });
    const key = tiles.map((t, i) => ({ n: i + 1, what: t.what, t: Math.round(t.t * 10) / 10, ...(t.said ? { said: t.said } : {}) }));
    // (the key beside the picture, for the film gate's pack: lib/filmJudge.js pack)
    fs.writeFileSync(keyFile(out), `${key.map(keyLine).join("\n")}\n`);
    return { file: out, tiles: key, omitted };
  } finally {
    removeTree(dir);
  }
}
/** A proof tile's line of its key: its number, second, text and the voice's words while it stands. */
const keyLine = (x) => `${x.n} (${x.t} s) ${x.what}${x.said ? ` / the voice: "${x.said}"` : ""}`;
/** Where the proof `out` keeps its key: type-proof.txt beside type-proof.jpg. */
const keyFile = (out) => String(out).replace(/\.jpe?g$/i, "") + ".txt";

module.exports = { typeProof, tilesOf, keyLine, keyFile };
