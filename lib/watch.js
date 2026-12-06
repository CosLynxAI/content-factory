#!/usr/bin/env node
/**
 * Watch any window of a film frame by frame, with its measured curves: what the film agent (and its self-check) runs to
 * see how a gold moment moves, or how its own render does, beside each other.
 *
 *   node <factory>/lib/watch.js <slug | file> --at <from>-<to> [--out <dir>]
 *
 * <slug> is a library film (gold-camera-never-stops); <file> a video inside the workspace (FACTORY_WORKSPACE, else the
 * current folder) or the library. It writes <out>/<name>-<from>-<to>.jpg (out: out/watch in the workspace; name: the
 * slug, or the file's name): every frame of the window at the film's own rate, left to right and top to bottom, at most
 * MAX_CELLS (a longer window takes every 2nd or 3rd frame and says so). It prints which frame and second each cell is,
 * then the window measured (lib/breakdown.js measure: each move's per-frame values, its ease, its factor, overshoot and
 * blur, the sound onsets to the ms), its FINE MOTION (lib/breakdown.js fineOf: each frame against the window's first, a
 * hold's breath, sway or creep as amplitude and period, which the move list is too coarse for), and, for a gold reel
 * with a breakdown.json, the moments of it the window overlaps with their names. A library film with no video on this machine is downloaded first (lib/store.js: its recipe).
 *
 *   node <factory>/lib/watch.js out/reel.mp4 --at <from>-<to> --against <slug>@<from>-<to>
 *
 * also holds the window to the gold moment its line takes: the gold's moves there (its breakdown.json, else measured now)
 * against the window's, check by check (lib/breakdown.js compare: present, speed curve, frames, ease family, travel,
 * speed-up, overshoot, a spin carried across a cut), each "ok" or "OFF" with both numbers.
 *
 *   node <factory>/lib/watch.js <picture in the workspace> [--box <x,y,w,h>] [--fill] [--out <dir>]
 *
 * writes that box of the picture 1:1 at its native px (crop), prints its absolute path and its pixels against the film's frame;
 * --fill writes the job's frame at its size as the film fills it edge to edge from the picture (or its box): the crop it
 * keeps, enlarged as the viewer sees it.
 *
 * watch(slugOrFile, from, to, dest, { against }) does the same from code: { strip, cells: [{frame, t}], measured, moments,
 * against, text }.
 */
const fs = require("fs");
const path = require("path");
const { ffmpeg, probe } = require("./util/media");
const breakdown = require("./breakdown");

const HOME = require("./util/paths").LIBRARY_DIR;
// a window's frames, at most (6 a row): 3 s at 30 fps
const MAX_CELLS = 90;
const COLS = 6;
// a cell's long side, px
const CELL = 320;
// a window is at most this long (s): a strip is for a moment, not a film
const MAX_WINDOW = 8;
const SLUG = /^[a-z0-9][a-z0-9-]{0,80}$/;

const low = (p) => (process.platform === "win32" ? p.toLowerCase() : p);
const inside = (p, root) => { const r = path.relative(low(root), low(p)); return r === "" || (!!r && !r.startsWith("..") && !path.isAbsolute(r)); };
const realOr = (p) => { try { return fs.realpathSync.native(p); } catch { return null; } };
const workspace = () => path.resolve(process.env.FACTORY_WORKSPACE || process.cwd());
const libraries = () => [process.env.FACTORY_LIBRARY, HOME].filter(Boolean).map((p) => path.resolve(p));
const refuse = (msg) => Object.assign(new Error(msg), { refused: true });

/** The video of library film `slug` on this machine, downloaded (its recipe) when it is not here yet; null when it cannot be had. */
async function filmVideo(slug) {
  for (const lib of libraries()) {
    const f = path.join(lib, "videos", slug, "video.mp4");
    if (fs.existsSync(f)) return f;
  }
  if (!fs.existsSync(path.join(HOME, "videos", slug, "meta.json"))) return null;
  try { return await require("./store").ensure(`videos/${slug}/video.mp4`); } catch { return null; }
}

/** What `what` names: { file, name, slug } (a library film by its slug, or a video inside the workspace or the library); throws a refusal otherwise. */
async function resolve(what) {
  const s = String(what || "").trim();
  if (/^[a-z][a-z0-9+.-]*:\/\//i.test(s)) throw refuse("a URL is not a film here: name a library film's slug or a video in the workspace");
  if (SLUG.test(s) && !fs.existsSync(path.resolve(workspace(), s))) {
    const file = await filmVideo(s);
    if (!file) throw refuse(`no video of the library film ${s} on this machine, and none could be downloaded`);
    return { file, name: s, slug: s };
  }
  const file = realOr(path.resolve(workspace(), s));
  if (!file || !fs.statSync(file).isFile()) throw refuse(`no such video: ${s}`);
  const roots = [workspace(), ...libraries()].map((r) => realOr(r) || r);
  if (!roots.some((r) => inside(file, r))) throw refuse(`${s} is outside the workspace and the library`);
  const slug = libraries().map((l) => path.relative(realOr(path.join(l, "videos")) || "", file).split(/[\\/]/)).find((p) => p.length === 2 && SLUG.test(p[0]))?.[0] || null;
  return { file, name: slug || path.basename(file).replace(/\.[^.]+$/, "").replace(/[^\w.-]+/g, "-").slice(0, 60), slug };
}

const num = (x) => Number(Number(x).toFixed(3));

/** One measured move as a line. */
function moveLine(m) {
  const f = (xs) => xs.map((x) => Number(x.toFixed(2))).join(" ");
  return `${m.part} ${m.kind}${m.dir !== undefined ? ` heading ${m.dir} deg` : ""}: ${m.frames} frames, ease ${m.ease} (fit ${m.fit})${m.factor ? `, speeds up x${m.factor}/frame` : ""}${m.decel ? `, slows x${m.decel}/frame` : ""}${m.overshoot ? `, overshoots ${m.overshoot}%` : ""}${m.blur ? `, blur ${m.blur}` : ""}; per frame (${m.unit}): ${f(m.per_frame)}${m.carried ? `; carried across the cut at ${m.carried.across_cut} s: ${f(m.carried.per_frame)}` : ""}`;
}

/** A moment's lines (lib/breakdown.js format). */
function momentText(m) {
  const head = `${m.id} ${m.at[0]}-${m.at[1]} s (frames ${m.frames.join("-")}): ${m.kind}${m.family ? `, ${m.family}` : ""}${Object.keys(m.traits || {}).length ? `; traits ${JSON.stringify(m.traits)}` : ""}${m.stagger ? `; stagger ${m.stagger.join(", ")} s` : ""}`;
  const named = m.construction ? [`  built: ${JSON.stringify(m.construction)}`] : [];
  return [head, ...named, ...m.motion.map((x) => `  ${moveLine(x)}`), ...(m.sound || []).map((s) => `  sound ${s.t} s, ${s.offset_ms} ms to its ${s.to}: ${[s.kind, s.character, s.measured].filter(Boolean).join("; ")}`)].join("\n");
}

/** The fine read of a window (breakdown.fineOf) as lines: each part's breath, sway and creep over the floors a viewer could see. */
function fineText(f) {
  if (!f) return "  too few corners to read";
  if (f.still) return "  no corner moves from the first frame: a true hold";
  // (a swing only where it came back within the window: an eased push with its line taken out is no breath)
  const said = (v, unit, floor, swings, name) => {
    if (!v.period) return v.range >= floor ? `${name} changes ${v.range}${unit} over the window, no swing back` : "";
    const creep = Math.abs(v.drift * f.until) >= floor ? `, ${name} creeps ${v.drift}${unit}/s` : "";
    return v.amp >= floor ? `${swings} ±${v.amp}${unit} every ${v.period} s${creep}` : creep.slice(2);
  };
  const lines = f.parts.map((p) => {
    const bits = [said(p.scale, "%", 0.2, "breathes", "its size"), said(p.roll, " deg", 0.1, "sways", "its turn"), said(p.x, " px", 1, "bobs across", "x"), said(p.y, " px", 1, "bobs up and down", "y")].filter(Boolean);
    return `  a part at [${p.box.join(", ")}] of the frame (${p.n} corners): ${bits.join("; ") || "moves under what shows"}`;
  });
  return [...lines, ...(f.big ? ["  (a move past the fine read's reach is in the window: the move list above has it)"] : []), ...(f.until && !lines.length && !f.big ? ["  corners move, but no part of six or more together"] : [])].join("\n");
}

/**
 * Watches `what` (a slug or a file) from `from` to `to` seconds: the strip written into `dest` (out/watch in the
 * workspace), the window measured, the gold breakdown's moments in it. Returns { strip, cells, measured, moments, text }.
 */
async function watch(what, from, to, dest = path.join(workspace(), "out", "watch"), { against = null } = {}) {
  const a = Number(from), b = Number(to);
  if (!(Number.isFinite(a) && Number.isFinite(b) && a >= 0 && b > a)) throw refuse("--at needs <from>-<to> in seconds, from before to");
  if (b - a > MAX_WINDOW) throw refuse(`a window is ${MAX_WINDOW} s at most: watch the moment, not the film`);
  const { file, name, slug } = await resolve(what);
  const out = path.resolve(dest);
  if (!inside(out, workspace())) throw refuse("the strip is written inside the workspace only");
  fs.mkdirSync(out, { recursive: true });
  const fps = breakdown.fpsOf(file);
  const first = Math.round(a * fps), last = Math.max(first, Math.round(b * fps) - 1);
  const every = Math.max(1, Math.ceil((last - first + 1) / MAX_CELLS));
  const frames = [];
  for (let f = first; f <= last; f += every) frames.push(f);
  const rows = Math.ceil(frames.length / COLS);
  const strip = path.join(out, `${name}-${num(a)}-${num(b)}.jpg`);
  const scale = `scale='if(gte(iw,ih),${CELL},-2)':'if(gte(iw,ih),-2,${CELL})'`;
  ffmpeg(["-ss", (first / fps).toFixed(4), "-t", ((last - first + 1) / fps).toFixed(4), "-i", file, "-vf", `select='not(mod(n,${every}))',${scale},tile=${COLS}x${rows}:padding=4:color=white`, "-frames:v", "1", "-q:v", "3", strip], { timeoutMs: 120000 });
  const cells = frames.map((f) => ({ frame: f, t: num(f / fps) }));
  const measured = breakdown.measure(file, { from: Math.max(0, a - 0.2), to: b + 0.2 });
  const fine = breakdown.fineOf(breakdown.framesOf(file, { from: a, seconds: b - a, long: breakdown.FINE_LONG }));
  let moments = [];
  const bdFile = slug && libraries().map((l) => path.join(l, "videos", slug, "breakdown.json")).find((p) => fs.existsSync(p));
  if (bdFile) {
    try { moments = (JSON.parse(fs.readFileSync(bdFile, "utf8")).moments || []).filter((m) => m.at[0] < b && m.at[1] > a); } catch { moments = []; }
  }
  const text = [
    `${path.relative(workspace(), strip) || strip}: ${frames.length} frames of ${name}, ${COLS} a row, left to right then down; cell k is frame ${first} + k x ${every} at ${fps.toFixed(3)} fps (cell 0 = ${cells[0].t} s, last = ${cells[cells.length - 1].t} s)${every > 1 ? `; every ${every}${every === 2 ? "nd" : "rd"} frame (the window is longer than ${MAX_CELLS} frames)` : ""}.`,
    moments.length ? `\nTHE BREAKDOWN of ${slug} (measured, then named) in this window:\n${moments.map(momentText).join("\n")}` : "",
    `\nMEASURED NOW in ${num(Math.max(0, a - 0.2))}-${num(b + 0.2)} s (lib/breakdown.js):\n${(measured?.moments || []).map(momentText).join("\n") || "nothing moves past the measure's floor"}`,
    `\nFINE MOTION in ${num(a)}-${num(fine?.until ? a + fine.until : b)} s (each frame against the window's first: a breath, sway or creep too small a frame for the moves above, as the numbers a moving hold is built on):\n${fineText(fine)}`,
    measured?.onsets?.length ? `\nsound onsets (s, band, peak Hz, dB, pure tone): ${measured.onsets.map((o) => `${o[0]} ${o[1]} ${o[2]} Hz ${o[3]} dB${o[4] ? " tone" : ""}`).join("; ")}` : "",
  ].filter(Boolean).join("\n");
  const held = against ? await holdTo(against, measured, a) : null;
  return { strip, cells, measured, moments, against: held, text: held ? `${text}\n${held.text}` : text };
}

/**
 * A window's measure (`measured`, starting at `from` s of its film) held to the gold moment `g` ({ slug, from, to }):
 * the gold's moves there (its breakdown.json, else measured now) against the window's, the two windows' starts lined
 * up, by breakdown.compare. { score, checks, text }.
 */
async function holdTo(g, measured, from) {
  const { file, slug } = await resolve(g.slug);
  if (!slug) throw refuse("--against names a library film's slug");
  let gold = null, size = null, fps = 30;
  const bdFile = libraries().map((l) => path.join(l, "videos", slug, "breakdown.json")).find((p) => fs.existsSync(p));
  if (bdFile) try { const b = JSON.parse(fs.readFileSync(bdFile, "utf8")); gold = b.moments; size = b.size; fps = b.fps || fps; } catch { gold = null; }
  if (!gold) { const b = breakdown.measure(file, { from: g.from, to: g.to }); gold = b?.moments || []; size = b?.size; fps = b?.fps || fps; }
  gold = gold.filter((m) => m.kind !== "sound" && m.motion?.length && m.at[0] < g.to && m.at[1] > g.from);
  // (a line sits at its own seconds, never the gold's: its moves are matched by their time in the window; and its
  // travels are read at the gold's frame width, so a move across half of a 1080 px frame matches one across half of 720)
  size ||= [1920, 1080];
  const k = measured?.size?.[0] ? size[0] / measured.size[0] : 1;
  const px = (x) => (x.unit !== "px/frame" ? x : { ...x, per_frame: x.per_frame.map((v) => v * k), total: x.total * k, ...(x.carried ? { carried: { ...x.carried, per_frame: x.carried.per_frame.map((v) => v * k) } } : {}) });
  const ours = (measured?.moments || []).filter((m) => m.kind !== "sound").map((m) => ({ ...m, motion: (m.motion || []).map(px) }));
  const r = breakdown.compare(gold, ours, size, { offset: g.from - from, fps });
  const v = (x) => (x === null || x === undefined ? "none" : JSON.stringify(x));
  const text = `\nAGAINST ${slug} ${g.from}-${g.to} s (the gold moment this line takes; ${r.checks.filter((c) => c.ok).length} of ${r.checks.length} checks met):\n${gold.length ? r.checks.map((c) => `  ${c.ok ? "ok " : "OFF"} ${c.what}: gold ${v(c.gold)}, yours ${v(c.rebuilt)}`).join("\n") : "  the gold has no measured move there"}`;
  return { score: r.score, checks: r.checks, text };
}

/** `--box x,y,w,h` in a picture's own px: { x, y, w, h } (whole numbers, w and h over 0); throws a refusal otherwise. */
function boxOf(s) {
  const m = /^(\d+),(\d+),(\d+),(\d+)$/.exec(String(s || "").replace(/\s+/g, ""));
  if (!m || !(Number(m[3]) > 0 && Number(m[4]) > 0)) throw refuse("--box takes x,y,w,h in the picture's own px: whole numbers, w and h over 0");
  return { x: Number(m[1]), y: Number(m[2]), w: Number(m[3]), h: Number(m[4]) };
}

/**
 * The part `box` of picture `what` (inside the workspace) at its native px, never scaled, as a PNG in `dest` (out/watch): the
 * Read tool shows a whole picture downsampled, so whether its words are sharp is seen here. `fill`: instead the job's frame
 * at its px as the film fills it from the picture (or its box), centred. { file, text }.
 */
async function crop(what, box, dest = path.join(workspace(), "out", "watch"), { fill = false } = {}) {
  const file = realOr(path.resolve(workspace(), String(what || "")));
  if (!file || !fs.statSync(file).isFile()) throw refuse(`no such picture: ${what}`);
  if (!inside(file, realOr(workspace()) || workspace())) throw refuse(`${what} is outside the workspace`);
  if (!/\.(png|jpe?g|webp|gif)$/i.test(file)) throw refuse("--box and --fill take a picture (png, jpg, webp or gif)");
  const out = path.resolve(dest);
  if (!inside(out, workspace())) throw refuse("the crop is written inside the workspace only");
  const sharp = require("sharp");
  const { width, height } = await sharp(file).metadata();
  const b = box || { x: 0, y: 0, w: width, h: height };
  if (b.x + b.w > width || b.y + b.h > height) throw refuse(`the box ${b.x},${b.y},${b.w},${b.h} runs past the picture's ${width}x${height} px`);
  fs.mkdirSync(out, { recursive: true });
  const { FRAMES, jobFrame, fillLine } = require("./frame"), frame = jobFrame(), [W, H] = FRAMES[frame];
  const to = path.join(out, `${path.basename(file).replace(/\.[^.]+$/, "").replace(/[^\w.-]+/g, "-").slice(0, 60)}-box-${b.x}-${b.y}-${b.w}-${b.h}${fill ? `-fill-${frame.replace(":", "x")}` : ""}.png`);
  const part = sharp(file).extract({ left: b.x, top: b.y, width: b.w, height: b.h });
  if (fill) {
    await part.resize(W, H, { fit: "cover" }).png().toFile(to);
    return { file: to, text: `${to}: the ${frame} frame (${W}x${H}) as the film fills it from ${box ? `the box ${b.x},${b.y},${b.w},${b.h} of ` : ""}its ${width}x${height}\n${fillLine(b.w, b.h, frame)}` };
  }
  await part.png().toFile(to);
  return { file: to, text: `${to}: ${b.w}x${b.h} px of its ${width}x${height}, 1:1, never scaled\n${fillLine(b.w, b.h, frame)}` };
}

// Its command line, as the toolbox's watch verb prints it (lib/tools/verbs.js reads it).
const USAGE = "<slug | file> --at <from>-<to> [--against <slug>@<from>-<to>] [--out <dir>] | <picture in the workspace> [--box <x,y,w,h>] [--fill] [--out <dir>]";

if (require.main === module) {
  // (a caller reads this tool's stdout as the measure: the library's log lines never land in it)
  require("./util/log").toStderr();
  const args = process.argv.slice(2);
  const at = args.indexOf("--at"), outAt = args.indexOf("--out"), vs = args.indexOf("--against"), boxAt = args.indexOf("--box");
  const what = args.find((x, i) => !x.startsWith("--") && ![at, outAt, vs, boxAt].some((k) => k >= 0 && i === k + 1));
  const m = /^(\d+(?:\.\d+)?)-(\d+(?:\.\d+)?)$/.exec(String(args[at + 1] || ""));
  const g = /^([a-z0-9][a-z0-9-]*)@(\d+(?:\.\d+)?)-(\d+(?:\.\d+)?)$/.exec(String(args[vs + 1] || ""));
  const fail = (e) => { console.error(e.refused ? `watch: ${e.message}` : `watch failed: ${e.message}`); process.exit(e.refused ? 2 : 1); };
  if (what && (boxAt >= 0 || args.includes("--fill"))) {
    Promise.resolve().then(() => crop(what, boxAt >= 0 ? boxOf(args[boxAt + 1]) : null, outAt >= 0 ? path.resolve(workspace(), args[outAt + 1]) : undefined, { fill: args.includes("--fill") })).then((r) => { console.log(r.text); }).catch(fail);
  } else if (!what || at < 0 || !m || (vs >= 0 && !g)) {
    console.error(`usage: node lib/watch.js ${USAGE}`);
    process.exit(2);
  } else {
    watch(what, Number(m[1]), Number(m[2]), outAt >= 0 ? path.resolve(workspace(), args[outAt + 1]) : undefined, { against: g ? { slug: g[1], from: Number(g[2]), to: Number(g[3]) } : null })
      .then((r) => { console.log(r.text); })
      .catch(fail);
  }
}

// THE CUT SHEET's images: at most this many joins to a sheet, and a sheet about SHEET_W px wide
const ROWS = 5, SHEET_W = 1440;

/**
 * THE CUT SHEET's images: one row a join, its cells the frames at `row.times` (seconds of `file`, at most 12), written as
 * sheets of ROWS rows to `outDir` (sheet-1.jpg, ...), the cell size made for the widest row. Returns [{ file, rows: [index
 * into `rows`] }].
 */
function cutSheet(file, rows, outDir) {
  fs.mkdirSync(outDir, { recursive: true });
  const { width, height } = probe(file);
  const n = Math.max(1, ...rows.map((r) => r.times.length));
  const cw = Math.min(Math.floor(SHEET_W / n) - 2, height > width ? 180 : 320), ch = Math.round((cw * height) / width / 2) * 2;
  const sheets = [];
  for (let s0 = 0; s0 < rows.length; s0 += ROWS) {
    const part = rows.slice(s0, s0 + ROWS), files = [];
    part.forEach((row, k) => {
      const t0 = Math.min(...row.times), strip = path.join(outDir, `row-${s0 + k + 1}.jpg`);
      const pick = row.times.map((t) => `eq(n,${Math.round((t - t0) * 30)})`).join("+");
      ffmpeg(["-y", "-ss", Math.max(0, t0 - 0.5 / 30).toFixed(4), "-i", file, "-vf", `fps=30,select='${pick}',scale=${cw}:${ch},tile=${n}x1:padding=2:color=white`, "-frames:v", "1", "-q:v", "3", strip], { timeoutMs: 120000 });
      files.push(strip);
    });
    const out = path.join(outDir, `sheet-${sheets.length + 1}.jpg`);
    if (files.length === 1) fs.copyFileSync(files[0], out);
    else ffmpeg(["-y", ...files.flatMap((f) => ["-i", f]), "-filter_complex", `${files.map((_, i) => `[${i}:v]`).join("")}vstack=inputs=${files.length}`, "-frames:v", "1", "-q:v", "3", out], { timeoutMs: 120000 });
    for (const f of files) fs.rmSync(f, { force: true });
    sheets.push({ file: out, rows: part.map((_, k) => s0 + k) });
  }
  return sheets;
}

module.exports = { USAGE, cutSheet, watch, crop, boxOf, resolve, filmVideo, momentText, MAX_WINDOW };
