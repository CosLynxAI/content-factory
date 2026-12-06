/**
 * The material ledger: what real material the film drew, against what the job holds. Measured from what the
 * engine logged into the render's sidecar (`media`: files loaded, files drawn by second; src/engine/media.ts), never from the
 * agent's own notes. Three queries on one list of pieces, each a ledger note for the film segment's exit, the final judge
 * and the fix segment (the director may decline a piece with a reason):
 *   unused    an owner input (the owner's own picture, footage or capture) neither drawn nor loaded
 *   repeated  an outside piece (a scout's find) drawn in more than one beat
 *   fetches   an out/asks.json "fetch" ask still open: no piece for its line
 *   dropped   a picture or clip a scout grabbed (grabbed.jsonl) that no page, shared file or kit loads
 *   grids     a grid or contact sheet (4 or more pictures of one size in rows and columns, media.ts) with fewer distinct
 *             pieces than cells, or under GRID_PIECES of them: filler cells, the same few pictures again
 *   notesOf({ assets, sidecar, workDir }) -> [{ kind: "material", change }]
 * and the material sheet (`sheet`, job status): every grabbed piece in one picture, each marked used or unused.
 */
const fs = require("fs");
const path = require("path");
const { assetPath } = require("./agentWorkspace");

/** An owner's input: their picture or footage, or one of their own captures of the product. */
const isOwn = (a) => a?.kind === "own-photo" || a?.kind === "own-video" || a?.kind === "app" || a?.kind === "app-video" || a?.id === "app";
/** An outside piece: what a scout found for a line. */
const isOutside = (a) => !isOwn(a) && (a?.line != null || /^scout/.test(String(a?.id || "")));
/** The name the engine gives a piece (what loadImage and Footage.load were asked for). */
const engineName = (a) => assetPath(a).replace(/^public\//, "");
const stemOf = (name) => name.replace(/\.[^./]+$/, "");

/** Whether engine name `u` is piece `a` or one made from it (media/pic2.cut.png, pic2.depth.png, pic2.lift). */
const names = (a, u) => { const n = engineName(a), s = stemOf(n); return u === n || u === s || u.startsWith(`${s}.`); };

/**
 * What the film used: { drawn: Map(name -> Set(second)), loaded: Set(name) } from the sidecar's `media`; null for a render that
 * logged none (an engine before the log: nothing is claimed of what it drew, the agent may have renamed the files).
 */
function usedOf(sidecar) {
  const m = sidecar?.media;
  return m && typeof m === "object" ? { drawn: new Map(Object.entries(m.drawn || {}).map(([k, v]) => [k, new Set(v)])), loaded: new Set(m.loaded || []) } : null;
}

/** Owner inputs `assets` holds that the film neither drew nor loaded. */
function unused(assets, used) {
  return assets.filter((a) => isOwn(a) && a.file && ![...used.drawn.keys(), ...used.loaded].some((u) => names(a, u)));
}

/** The beats (non-layer timeline entries of the sidecar) a set of seconds falls in: the ids. */
function beatsIn(seconds, timeline) {
  const entries = (Array.isArray(timeline) ? timeline : []).filter((e) => e && !e.layer && Number.isFinite(e.start) && Number.isFinite(e.end));
  return new Set(entries.filter((e) => [...seconds].some((s) => e.start < s + 1 && e.end > s)).map((e) => e.id));
}

/** Outside pieces drawn in more than one beat: [{ asset, beats: [id], seconds: [first, last] }] (needs the render's drawn log). */
function repeated(assets, used, timeline) {
  const out = [];
  for (const a of assets.filter(isOutside)) {
    const seconds = new Set();
    for (const [u, s] of used.drawn) if (names(a, u)) for (const x of s) seconds.add(x);
    const beats = beatsIn(seconds, timeline);
    if (beats.size > 1) out.push({ asset: a, beats: [...beats], seconds: [Math.min(...seconds), Math.max(...seconds) + 1] });
  }
  return out;
}

/** The "fetch" asks of out/asks.json that no piece answers (a piece for the ask's line): the asks. */
function fetches(workDir, assets) {
  const file = path.join(workDir, "out/asks.json");
  let asks = null;
  try { asks = JSON.parse(fs.readFileSync(file, "utf8")); } catch (e) {
    // (no ask file is no asks; a damaged one hides its fetch requests: said out loud, never an empty pass)
    if (fs.existsSync(file)) return [{ line: "?", broken: String(e.message).slice(0, 120) }];
    return [];
  }
  const list = Array.isArray(asks) ? asks : Array.isArray(asks?.asks) ? asks.asks : [];
  return list.filter((a) => a?.kind === "fetch" && !assets.some((x) => Number(x?.line) === Number(a.line) && x.file));
}

// A sound is the mix's, never a page's.
const SOUND = /\.(mp3|wav|ogg|m4a|flac|aac|opus)$/i;
/**
 * The pictures and clips grabbed into the workspace (lib/grab.js grabbed), still there, that nothing loads: no page's
 * (hf/<beat>/ and its folders), shared file's or kit beat's shot.json text names the file or its stem (a clip plays as a
 * folder of its frames), the render's log (`used`) names none, and no beat's notes.md says why it is left out. A market
 * reel the pick takes after (the job's brief.json `market`) is studied, never drawn: no note.
 * shortcut: a file name found in a page's text, not a load the page made; upgrade when hfguard logs what a page loads.
 */
function dropped(workDir, used) {
  const all = pageTexts(workDir);
  // (a piece a beat's notes.md declines, `left out: <file>: <why>`, is said: never a note again)
  const said = new Set();
  const beats = path.join(workDir, "out", "beats");
  for (const b of fs.existsSync(beats) ? fs.readdirSync(beats) : []) {
    let notes = "";
    try { notes = fs.readFileSync(path.join(beats, b, "notes.md"), "utf8"); } catch { continue; }
    for (const m of notes.matchAll(/^[\s*-]*left out:\s*`?([^\s:`]+)/gim)) said.add(path.basename(m[1]));
  }
  const { urlKey } = require("./research");
  let market = [];
  try { market = JSON.parse(fs.readFileSync(path.join(path.dirname(workDir), "brief.json"), "utf8")).market || []; } catch { /* none */ }
  const studied = new Set((Array.isArray(market) ? market : []).map((m) => urlKey(String(m?.url || ""))));
  return require("./grab").grabbed(workDir).filter((r) => !SOUND.test(r.file) && !isOwn(r) && fs.existsSync(r.file) && ![r.url, r.page].some((u) => u && studied.has(urlKey(u)))).filter((r) => {
    return !said.has(path.basename(r.file)) && !loads(all, r.file, used);
  });
}

/** The text of each beat's page folder and its folders, the film's shared files and the kit beats' shot.json (html, js, css and json). */
function pageTexts(workDir) {
  const texts = [];
  const read = (dir, depth) => {
    let es = [];
    try { es = fs.readdirSync(dir, { withFileTypes: true }); } catch { return; }
    for (const e of es) {
      if (e.isDirectory()) { if (depth) read(path.join(dir, e.name), depth - 1); } else if (/\.(html|js|css|json)$/i.test(e.name)) texts.push(fs.readFileSync(path.join(dir, e.name), "utf8"));
    }
  };
  read(path.join(workDir, "hf"), 2);
  read(path.join(workDir, "out", "beats"), 1);
  return texts.join("\n");
}

/** Whether `file` is loaded: `all` (pageTexts) names it or its stem's folder (a clip plays as a folder of its frames), or the render's log `used` names its stem. */
function loads(all, file, used) {
  const base = path.basename(file), stem = stemOf(base);
  return all.includes(base) || all.includes(`${stem}/`) || Boolean(used && [...used.drawn.keys(), ...used.loaded].some((u) => u.includes(stem)));
}

// What the material sheet tiles: a picture, or a clip by its contact sheet (a sound or a model has no face to show).
const VISUAL = /\.(png|jpe?g|webp|gif|mp4|mov|webm|m4v)$/i;
// A piece that moves: a clip, a page recording, a capture flow.
const MOVING = /\.(gif|mp4|mov|webm|m4v)$/i;

// What a piece is to a scene (the owner, 2026-12-06: "all materials are just evidence rather than useful things"): a
// page or screen proves a line; a scene is built of cut-outs, grounds, photos and clips.
const PARTS = ["cut-out", "ground", "photo", "clip", "page"];
function partOf(r) {
  if (/page|post|capture|screen/.test(r.kind || "")) return "page";
  if (MOVING.test(r.file)) return "clip";
  if (fs.existsSync(r.file.replace(/\.[^.\\/]+$/, ".dom"))) return "page";
  if (/\.png$/i.test(r.file) && require("./util/media").hasAlpha(r.file)) return "cut-out";
  return String(r.url).startsWith("vault:") ? "ground" : "photo";
}

/**
 * The material sheet, out/material.jpg: a tile a piece the workspace grabbed (grabbed.jsonl: a picture as itself, a clip by its
 * .sheet.jpg, else its typical frame), each labelled with its file's name, its pixels, "moving" for a clip or recording, and
 * whether a beat's page loads it yet (pageTexts and loads, as `dropped` reads it), and its part (partOf; each `lift`
 * cut-out in public/media is a tile too). Built again only when its pieces or their labels change (the labels kept in
 * out/material.json). { file, pieces, used, moving, movingUsed, parts: {<part>: n} }, or null when nothing visual was grabbed.
 */
function sheet(workDir) {
  // (one tile a file name, its latest record: each capture takes the product's pages again into a fresh folder, under the same names)
  const pieces = [...new Map(require("./grab").grabbed(workDir).filter((r) => VISUAL.test(r.file) && fs.existsSync(r.file) && !path.resolve(r.file).startsWith(path.join(path.resolve(workDir), "refs") + path.sep)).map((r) => [path.basename(r.file), { ...r, part: partOf(r) }])).values()];
  const media = path.join(workDir, "public", "media");
  try { for (const f of fs.readdirSync(media).filter((n) => n.endsWith(".cut.png"))) pieces.push({ file: path.join(media, f), part: "cut-out" }); } catch { /* none */ }
  if (!pieces.length) return null;
  const all = pageTexts(workDir);
  const tiles = pieces.map((r) => {
    const face = r.sheet && fs.existsSync(r.sheet) ? r.sheet : r.file, used = loads(all, r.file, null);
    const moving = MOVING.test(r.file);
    return { face, at: fs.statSync(face).mtimeMs, used, moving, part: r.part, label: [path.basename(r.file), `${r.width && r.height ? `${r.width}x${r.height} ` : ""}${r.part} ${used ? "used" : "unused"}`] };
  });
  const file = path.join(workDir, "out", "material.jpg"), list = path.join(workDir, "out", "material.json");
  const key = JSON.stringify(tiles);
  let was = "";
  try { was = fs.readFileSync(list, "utf8"); } catch { /* the first */ }
  if (was !== key || !fs.existsSync(file)) {
    fs.mkdirSync(path.dirname(file), { recursive: true });
    // (tiles big enough that a label still reads once the Read tool shrinks the whole sheet)
    require("./grid").contactSheet(tiles.map((t) => t.face), file, { w: 400, h: 300, cols: Math.min(6, Math.ceil(Math.sqrt(tiles.length))), labels: tiles.map((t) => t.label) });
    fs.writeFileSync(list, key);
  }
  const parts = Object.fromEntries(PARTS.map((p) => [p, tiles.filter((t) => t.part === p).length]));
  return { file, pieces: tiles.length, used: tiles.filter((t) => t.used).length, moving: tiles.filter((t) => t.moving).length, movingUsed: tiles.filter((t) => t.moving && t.used).length, parts };
}

/** The runs of seconds each photo or capture (a picture file, never a clip) was drawn: [{ id, from, to }] (needs the render's drawn log). */
function stillSpans(assets, sidecar) {
  const used = usedOf(sidecar), out = [];
  if (!used) return out;
  for (const a of (Array.isArray(assets) ? assets : []).filter((x) => x?.file && /\.(png|jpe?g|webp)$/i.test(x.file))) {
    const seconds = [...new Set([...used.drawn].filter(([u]) => names(a, u)).flatMap(([, s]) => [...s]))].sort((x, y) => x - y);
    for (const sec of seconds) {
      const last = out[out.length - 1];
      if (last && last.id === a.id && sec <= last.to) last.to = sec + 1; else out.push({ id: a.id, from: sec, to: sec + 1 });
    }
  }
  return out;
}

// The kinds that are real footage or a real photo of the world: a capture of the product's own UI is the product's, not the world's.
const REAL_KINDS = new Set(["own-photo", "own-video", "aroll", "video-clip", "photo", "post-video", "page-video", "video-frame"]);

/** The share (0..1) of the film's seconds with real footage or a real photo on screen, from the render's drawn log; null without one. */
function realShare(assets, sidecar, seconds) {
  const used = usedOf(sidecar);
  if (!used || !(seconds > 0)) return null;
  const on = new Set();
  for (const a of (Array.isArray(assets) ? assets : []).filter((x) => REAL_KINDS.has(x?.kind))) for (const [u, s] of used.drawn) if (names(a, u)) s.forEach((x) => on.add(x));
  return Math.round(Math.min(1, on.size / Math.ceil(seconds)) * 1000) / 1000;
}

// A grid shows at least this many distinct pieces, or one per cell when it has fewer cells.
const GRID_PIECES = 6;

/** The runs of seconds whose grid has too few pieces, from the sidecar's media.grids: [{ from, to, cells, pieces }]. */
function thinGrids(sidecar) {
  const out = [];
  for (const g of (Array.isArray(sidecar?.media?.grids) ? sidecar.media.grids : []).filter((x) => x.pieces < Math.min(x.cells, GRID_PIECES))) {
    const last = out[out.length - 1];
    if (last && g.t <= last.to) { last.to = g.t + 1; last.cells = Math.max(last.cells, g.cells); last.pieces = Math.min(last.pieces, g.pieces); } else out.push({ from: g.t, to: g.t + 1, cells: g.cells, pieces: g.pieces });
  }
  return out;
}

/** The ledger notes of one film: { kind: "material", change }. */
function notesOf({ assets, sidecar, workDir }) {
  const list = Array.isArray(assets) ? assets : [];
  const used = usedOf(sidecar);
  const title = (a) => `${a.id} (${String(a.title || a.kind || "").slice(0, 60)})`;
  const notes = [
    ...(used ? unused(list, used) : []).map((a) => `the owner's ${title(a)} is never on screen: they gave it for this film; put it in a beat, or decline it with a reason`),
    ...(used ? repeated(list, used, sidecar?.timeline) : []).map((r) => `${r.seconds[0]}-${r.seconds[1]} s: ${title(r.asset)} is drawn in ${r.beats.length} beats (${r.beats.slice(0, 4).join(", ")}): one outside picture repeated reads as filler; give each beat its own material (node run.js vault, media or grab), or say why it comes back`),
    ...thinGrids(sidecar).map((g) => `${g.from}-${g.to} s: a grid of ${g.cells} cells shows only ${g.pieces} distinct picture${g.pieces === 1 ? "" : "s"}: a contact sheet of repeats reads as filler; give it ${Math.min(g.cells, GRID_PIECES)} or more real pieces (node run.js vault, media or grab), fewer cells, or say why it repeats`),
    ...dropped(workDir, used).map((r) => `${path.basename(r.file)} (${String(r.title || r.kind || "").slice(0, 60)}), grabbed for this film, is loaded by no page or kit: put it in a beat, or say in that beat's notes.md why it is left out`),
    ...fetches(workDir, list).map((a) => a.broken ? `out/asks.json cannot be read (${a.broken}): its fetch asks cannot be checked; repair or remove the file` : `out/asks.json still asks to fetch material for line ${a.line}${a.why ? ` (${String(a.why).slice(0, 80)})` : ""} and none arrived: fetch it (node run.js vault, media or grab), or change the ask to a drawn plan with its reason`),
  ];
  return notes.map((change) => ({ kind: "material", change }));
}

module.exports = { PARTS, partOf, names, notesOf, thinGrids, realShare, stillSpans, unused, repeated, fetches, dropped, sheet, isOwn, engineName };
