/**
 * The cuts of a Build film, measured.
 *
 * THE CUT SHEET (sheet, the `cuts` verb): every join of the joined film (out/film-silent.mp4) as a row of its frames,
 * under it the cut print's verdict and where the join sits: the seam between two beats (their two builders) with the carry
 * out/board.json promised there, or the beat it is inside; the music and the voice there (placeLines); then the film's
 * TEMPO (tempoLines).
 *
 * THE CARDS: library/craft/cuts.json, one card for each way two pictures are joined (the six families of
 * familyOf: what it is, what the pair needs, where the picture swaps, its frames and curve, its sound, how it fails, how
 * the engine and HyperFrames draw it, the library films that show it) and, for the ones the engine draws, library/craft/
 * cuts/<card>.jpg: its six frames (2 before, 3 through, 1 after) from scripts/plates.js, which THE CUT BOARD (cutBoards) letters by id.
 *
 * THE CUT PRINT: a verdict for every join of a render. The joins are the render's own (its sidecar's beat starts, timeline
 * boundaries and seam log, the motion print's cuts, blends and moves) merged within 0.2 s. A logged seam gives the kind,
 * its span and its swap; the pixels, read at the film's rate in the pinned mask's grid, decide only what a log cannot: an
 * unlogged join's kind (a hard cut, a crossfade by the least-squares fit of every in-between frame to (1-a)A + aB, a
 * flash, a wipe, a blur, else a transform), whether a crossfade joins different subjects, what carries across (a textured
 * part that holds, or moves, scales or turns while most of the frame changes; a part pinned across the film's cuts is a
 * fixed overlay and carries nothing), whether the motion continues, and whether an effect or the music lands on it (the
 * onsets a caller hands it). The self-check's notes (notesOf) read it, THE TARGET's ratios beside it as information; the
 * film judge reads it beside its own frames.
 */
const fs = require("fs");
const path = require("path");

const FPS = 30;
const readJson = (f) => { try { return JSON.parse(fs.readFileSync(f, "utf8")); } catch { return null; } };
const s2 = (x) => `${x >= 0 ? "+" : ""}${x.toFixed(2)} s`;

/**
 * The music and the voice at second `t`: `audio` public/data's (its beats, downbeats and drop), `words` the timeline's
 * ([{w, start, end}]). Lines of text.
 */
function pairOf(t, { audio = {}, words = [] } = {}) {
  const beats = audio.beats || [], bars = audio.downbeats || [];
  const near = (list) => list.reduce((b, x) => (Math.abs(x - t) < Math.abs(b - t) ? x : b), Infinity);
  const nb = near(beats), nd = near(bars);
  const music = [];
  if (Number.isFinite(nb)) music.push(`${s2(t - nb)} from the nearest beat`);
  if (Number.isFinite(nd)) music.push(`${s2(t - nd)} from the nearest downbeat`);
  if (Number.isFinite(audio.drop)) music.push(`the drop at ${audio.drop.toFixed(2)} s (${s2(t - audio.drop)})`);
  const before = [...words].reverse().find((w) => w.start < t);
  const after = words.find((w) => w.start >= t);
  const inside = words.find((w) => t > w.start && t < w.end);
  return [
    `  music: ${music.join("; ") || "no music grid"}`,
    `  voice: ${inside ? `inside "${inside.w}" (${inside.start.toFixed(2)}-${inside.end.toFixed(2)} s)` : before && after ? `in a ${(after.start - before.end).toFixed(2)} s gap, "${before.w}" | "${after.w}"` : after ? `before the first word, "${after.w}" at ${after.start.toFixed(2)} s` : before ? `after the last word, "${before.w}"` : "no narration"}`,
  ];
}

// The cut print is kept beside the film it measured (out/cuts.json): a version and the film's signature.
const V = 3;
const sig = (f) => { try { const st = fs.statSync(f); return `${st.size}:${st.mtimeMs}`; } catch { return ""; } };

/**
 * The cut print of the workspace's render `film`, kept in out/cuts.json while the film stays as it was (the self-check
 * and the toolbox's `cuts` read one measure). null when the film's frames cannot be read.
 */
function cutsOf(film, { print, sidecar, pin } = {}) {
  const file = path.join(path.dirname(film), "cuts.json");
  const kept = readJson(file);
  const key = sig(film);
  if (kept?.v === V && kept.sig === key) return kept.cp;
  const cp = cutPrint(film, { print, sidecar, pin });
  if (cp) { try { fs.writeFileSync(file, JSON.stringify({ v: V, sig: key, cp })); } catch { /* measured again next time */ } }
  return cp;
}

/** The seconds a join is looked at by in the render's own frames: 2 frames before its span to 2 after, at most 12, every 2nd or 3rd on a long join. */
function frameTimes(j) {
  const first = Math.round(j.t0 * FPS) - 2, last = Math.round(j.t1 * FPS) + 2, all = [];
  for (let f = Math.max(0, first); f <= last; f++) all.push(f);
  const every = Math.ceil(all.length / 12), picked = all.filter((_, i) => i % every === 0);
  if (picked[picked.length - 1] !== all[all.length - 1]) picked[Math.min(picked.length, 12) - 1] = all[all.length - 1];
  return picked.slice(0, 12).map((f) => r3(f / FPS));
}

/** The transition cards (library/craft/cuts.json), in the file's order: [] when it is missing or broken. */
const cards = () => { const l = readJson(path.join(require("./util/paths").LIBRARY_DIR, "craft", "cuts.json")); return Array.isArray(l) ? l.filter((c) => c && typeof c.id === "string") : []; };
const cardId = (card) => String(card || "").trim().toLowerCase().replace(/[^a-z0-9-]+/g, "-");
/** One card by id (any case), or null: a "hard" cut, a "custom: <how>" and any other name are no card. */
const cardOf = (id) => (id ? cards().find((c) => c.id === cardId(id)) || null : null);

/** A card's own strip at `frame` (the channel's when left out) when the library has one: library/craft/cuts/<card>.jpg, wide/ for 16:9. */
const cardStrip = (card, frame) => { const f = path.join(require("./kits").cardDir(frame), `${cardId(card)}.jpg`); return card && fs.existsSync(f) ? f : null; };

/** A card as the director reads it: what it is, what the pair needs, how it fails, how it is built and the films that show it. */
const cardText = (c) => [
  `${c.id} (${c.family}${c.strip ? "" : "; no strip: watch its references"}): ${c.name}. ${c.is}`,
  `  needs: ${c.needs}. swap: ${c.swap}. energy: ${c.energy}; curve: ${c.curve}${c.frames ? `; frames: ${c.frames}` : ""}`,
  c.sound ? `  sound: ${c.sound}` : null,
  `  fails: ${c.fails || "-"}`,
  `  engine: ${c.kit}`,
  c.hf ? `  HyperFrames: ${c.hf}` : null,
  c.refs.length ? `  watch (node run.js watch <slug> --at <from>-<to>): ${c.refs.slice(0, 6).map((r) => `${r.slug} ${r.at || "-"}`).join("; ")}` : null,
].filter(Boolean).join("\n");

// The vault kinds that hold clips a join can be cut with (a card's `vault` names its own: a clip card, one whose engine
// build plays a clip, must; tests/toolKnowledge.test.js holds it).
const CLIP_KINDS = ["transition", "overlay", "vfx", "texture", "footage"];

/**
 * The vault's clips that fit card `c`'s join, from the kinds the card names (`vault`; transition clips for a card that
 * names none), ranked by their measured cover (vault.byFit: the pair's `travel` in degrees, y down, and the brand's
 * accent), shared evenly among its kinds: "" when the vault is not set up here or holds none.
 */
async function vaultClips(c, { travel, n = 6, vault = require("./vault"), hue = require("./brand").accent() } = {}) {
  if (!(await vault.ready())) return "";
  const kinds = (Array.isArray(c.vault) ? c.vault : ["transition"]).filter((k) => CLIP_KINDS.includes(k));
  const each = Math.ceil(n / Math.max(1, kinds.length));
  const rows = (await Promise.all(kinds.map((kind) => vault.search(`${c.name} ${c.family}`, { kind, n: each, ...(Number.isFinite(travel) ? { travel } : {}), ...(hue ? { hue } : {}) })))).flat().slice(0, n);
  if (!rows.length) return "";
  const { line } = require("./vaultTool");
  return `  vault clips for this join, best fit first (a real burn, leak, ink or film clip: vault fetch <id> --to footage, then clipCut swaps at its peak):\n${rows.map((r) => `    ${line(r)}`).join("\n")}`;
}

/**
 * THE CUT BOARD: the cards' strips stacked `perBoard` rows a board into `dir`, each row under its card's id:
 * [{ file, cards }] (every card with a strip at `frame`, in the file's order); [] with none.
 */
function cutBoards(dir, frame, perBoard = frame && require("./frame").FRAMES[frame]?.[0] > require("./frame").FRAMES[frame]?.[1] ? 6 : 4) {
  const have = cards().map((c) => ({ id: c.id, file: cardStrip(c.id, frame) })).filter((c) => c.file);
  const out = [];
  for (let i = 0; i < have.length; i += perBoard) {
    const part = have.slice(i, i + perBoard), file = path.join(dir, `cut-board-${out.length + 1}.jpg`);
    require("./kits").stack(part.map((c) => c.file), part.map((c) => c.id), file, frame);
    out.push({ file, cards: part.map((c) => c.id) });
  }
  return out;
}

// The film the cut sheet reads when none is named: film join's.
const JOINED = "out/film-silent.mp4";

/**
 * THE CUT SHEET of the workspace (the toolbox's `cuts`), { text, files, cp } or { problem }: the render `film` (a video in
 * out/, else out/film-silent.mp4) as one row a join, every frame from 2 before it to 2 after (at most 12; every 2nd on a
 * long join), and under it the cut print's verdict (kind, carry, motion, sound) and where it sits (placeLines).
 */
function sheet(workDir, { film = null } = {}) {
  const render = film || path.join(workDir, JOINED);
  const rel = (f) => path.relative(workDir, f).split(path.sep).join("/");
  if (!fs.existsSync(render)) return { problem: `no render to read at ${rel(render)}: node run.js film join makes it` };
  const audio = readJson(path.join(workDir, "public/data/audio.json")) || {};
  const out = path.join(workDir, "out/cuts");
  require("./cleanup").removeTree(out);
  const cp = cutsOf(render);
  if (!cp) return { problem: `the render's frames cannot be read (${rel(render)})` };
  const sheets = cp.joins.length ? require("./watch").cutSheet(render, cp.joins.map((j) => ({ times: frameTimes(j) })), out) : [];
  const where = (k) => { const s = sheets.findIndex((x) => x.rows.includes(k)); return s < 0 ? "" : `out/cuts/sheet-${s + 1}.jpg row ${sheets[s].rows.indexOf(k) + 1}`; };
  const tl = readJson(path.join(workDir, "timeline/timeline.json")), board = readJson(path.join(workDir, "out/board.json"))?.shots;
  const text = cp.joins.map((j, k) => [`JOIN ${k + 1} at ${j.t.toFixed(2)} s (${where(k)}; frames ${frameTimes(j).join(" ")}):`, `  measured: ${lineOf(j)}`, ...(tl ? placeLines(j, tl, board, { audio }) : [])].join("\n"));
  return { text: `THE CUT SHEET of ${rel(render)}: ${cp.joins.length} joins (${cp.per30} per 30 s); each row is every frame from 2 before the join to 2 after, left to right; Read ${sheets.map((x) => rel(x.file)).join(", ") || "-"}\n${text.join("\n")}\n${[verdictLines(cp).slice(-1)[0] || "", ...tempoLines(cp, tl)].join("\n")}`, files: sheets.map((x) => x.file), cp };
}

// A render join within this of a beat's first frame is that beat's seam, the edge two builders share.
const SEAM_S = 2 / FPS;

/**
 * Where render join `j` sits, for the lead editing the film: the seam between two beats of timeline `tl` (their two
 * builders), with the carry the board (out/board.json's `board` shots: the last row of the beat before) promised there
 * and, when the pixels show nothing carried and no motion across, that they do not; or the beat it is inside (the board
 * has no times to place a join inside a beat). Then pairOf's music and voice there, the stressed words in capitals.
 * A report the lead reads beside the row, never a refusal.
 */
function placeLines(j, tl, board, { audio = {} } = {}) {
  const beats = tl.beats || [];
  const k = beats.findIndex((b, i) => i > 0 && Math.abs(b.start - j.t) <= SEAM_S);
  let at;
  if (k > 0) {
    const a = beats[k - 1].id, b = beats[k].id;
    const promised = String([...(Array.isArray(board) ? board : [])].reverse().find((s) => s?.beat === a)?.carry ?? "").trim();
    const seen = ["held", "moved"].includes(j.carry?.kind) || j.motion === "continued";
    // (the cut print sees a held or moved part and motion, never a shared hue: a colour carry is the lead's eye to judge)
    const unseen = /colou?r|hue|ground|tone|palette/i.test(promised) ? "; the pixels cannot read a colour carry: look at its row" : "; the pixels show nothing carried and no motion across: look at its row";
    at = `  seam ${a} | ${b}: ${!promised || /^cut$/i.test(promised) ? "the board says cut" : `the board carries "${promised}"${seen ? "" : unseen}`}`;
  } else at = `  inside ${beats.find((b) => j.t >= b.start && j.t < b.end)?.id ?? "no beat"}`;
  const words = (tl.words || []).map((w) => (w.key ? { ...w, w: String(w.w).toUpperCase() } : w));
  return [at, ...pairOf(j.t, { audio, words })];
}

// One pace: every beat's median shot within this share of the film's (research's "all beats have equal emphasis"). Not
// calibrated: on the 4 gold films with joins here 49-100% of joins carry nothing and 45-88% rest both sides, as ours do
// (88-100%, 69-87%), so the TEMPO lines are a report to read, never a fix-round trigger, until more gold is measured.
const ONE_PACE = 0.2;
const carriesNothing = (j) => !j.carry || j.carry.kind === "none" || j.carry.kind === "fixed";

/**
 * THE TEMPO of cut print `cp` on timeline `tl` ({beats: [{id, start, end}], words: [{start, end}]}): one line a beat (its
 * shots, their median, its joins at rest both sides and carrying nothing; a join is the beat's whose second it is in), how
 * many joins fall in a pause between words or inside a word, the film's picture changes a 30 s beside the owner-rated
 * films' (board.js PACE), and "one pace" when every beat's median shot is within ONE_PACE of the film's. [] with no
 * timeline. A report, never a rule.
 */
function tempoLines(cp, tl) {
  const beats = (tl?.beats || []).filter((b) => Number.isFinite(b.start) && b.end > b.start);
  if (!cp || !beats.length) return [];
  const joins = cp.joins || [], words = (tl.words || []).filter((w) => Number.isFinite(w.start) && Number.isFinite(w.end));
  const medians = [], all = [];
  const out = beats.map((b) => {
    const mine = joins.filter((j) => j.t >= b.start && j.t < b.end), edges = [b.start, ...mine.map((j) => j.t), b.end];
    const shots = edges.slice(1).map((t, i) => t - edges[i]).filter((x) => x > 0);
    medians.push(median(shots));
    all.push(...shots);
    return `TEMPO ${b.id} ${b.start.toFixed(2)}-${b.end.toFixed(2)} s: ${shots.length} shots, median ${median(shots).toFixed(2)} s, joins at rest ${mine.filter((j) => j.motion === "rest").length}/${mine.length}, carrying nothing ${mine.filter(carriesNothing).length}/${mine.length}`;
  });
  const inWord = joins.filter((j) => words.some((w) => j.t > w.start && j.t < w.end)).length;
  if (words.length) out.push(`in a pause: ${joins.length - inWord} of ${joins.length} joins fall between two words, ${inWord} inside a word`);
  if (Number.isFinite(cp.per30)) out.push(`pace: ${cp.per30} picture changes a 30 s (${joins.filter((j) => j.family === "hard").length} hard cuts, ${joins.filter((j) => j.family !== "hard").length} flashes, moves or transforms); ${require("./board").PACE}`);
  const m = median(all);
  if (beats.length > 1 && m > 0 && medians.every((x) => Math.abs(x - m) <= ONE_PACE * m)) out.push(`one pace: every beat's median shot is within ${Math.round(ONE_PACE * 100)}% of the film's ${m.toFixed(2)} s`);
  return out;
}

// ---------------------------------------------------------------- the cut print
// Frames are read at the pinned mask's size and grid (lib/pinned.js), so a carried tile is a pinned tile by its index.
const { frameOf } = require("./frame");
const { ffmpegBytes } = require("./util/media");

const F = frameOf();
const AW = Math.round(F.w / 10), AH = Math.round(F.h / 10), TILE = 6, TX = Math.floor(AW / TILE), TY = Math.floor(AH / TILE);
// a step is part of a join's span from this share of the largest step in its window (and never under HOT_MIN levels)
const HOT = 0.22, HOT_MIN = 2.5;
// a join replaces the picture: this share of the tiles differ across it, a tile differing by more than WHOLE levels
const WHOLE = 16, REPLACED = 0.5;
// a crossfade: at least FADE_FRAMES frames fit (1-a)A + aB within FIT levels, a rising from under 0.5 to over 0.5 (levels 0-255)
const FADE_FRAMES = 3, FIT = 4, FADE_APART = 12;
// a crossfade at least this many frames long rests on both sides, only its opacity changing: 0.5 s
const REST_FRAMES = 15;
// a flash: the in-between frames' mean luma beyond both ends' by this much (white or black)
const FLASH = 40;
// a blur: the sharpest in-between frame holds under this share of the sharper end's detail
const BLURRED = 0.4;
// a wipe: this share of the tiles of every in-between frame are wholly A or wholly B (within CLEAN levels)
const WIPE = 0.75, CLEAN = 5;
// a tile with structure (pinned.js STRUCTURE), unchanged across a join within SAME levels
const STRUCTURE = 5, SAME = 4;
// the main shapes of two pictures overlap under this much, and their edges correlate under EDGES: different subjects
const IOU = 0.3, EDGES = 0.4;
// chrome: held at this share of the picture-replacing joins (and 3), in a piece of at most this share of the frame
const CHROME_VOTES = 0.4, CHROME_SHARE = 0.12;
// a sound within this many frames of the swap lands on it, and counts when its peak is above SOUND_DB
const SOUND_FRAMES = 2, SOUND_DB = -35;
// the families a kind belongs to (the target's measures); a seam name the log gives that is none of these is a transform
const FAMILY = [
  ["hard", /^(hard|cut)$/], ["dissolve", /dissolve|fade|relook|blend|reskin|drain|flood/], ["light", /flash|dip|burn|bloom|leak|strobe|negative|glitch/],
  ["camera", /whip|move|dolly|spin|swoop|travel|slide|defocus|blur|pan|push|zoom|panels|orbit/], ["mask", /wipe|iris|lens|window|fill|wake|portal|paint|peel|shape|cover|pass|clip|panel|split/],
  ["transform", /./],
];
const familyOf = (kind) => cardOf(kind)?.family || FAMILY.find(([, re]) => re.test(String(kind || "").toLowerCase()))[0];
const clamp = (x, a, b) => Math.max(a, Math.min(b, x));
const r2 = (x) => Math.round(x * 100) / 100;
const r3 = (x) => Math.round(x * 1000) / 1000;
const median = (xs) => { const s = xs.filter(Number.isFinite).sort((a, b) => a - b); return s.length ? s[s.length >> 1] : 0; };
const mean = (g) => { let s = 0; for (let i = 0; i < g.length; i++) s += g[i]; return g.length ? s / g.length : 0; };
const meanAbs = (a, b) => { let d = 0; for (let i = 0; i < a.length; i++) d += Math.abs(a[i] - b[i]); return d / a.length; };

/** The frames of `film`, FPS a second, grey, AW x AH: [Uint8Array] ([] when it cannot be read). */
function framesOf(film) {
  let px;
  try { px = ffmpegBytes(["-i", film, "-vf", `fps=${FPS},scale=${AW}:${AH}:flags=area,format=gray`, "-f", "rawvideo", "-"], { timeoutMs: 10 * 60 * 1000, maxBuffer: 1024 * 1024 * 1024 }); } catch { return []; }
  const size = AW * AH;
  return Array.from({ length: Math.floor(px.length / size) }, (_, i) => px.subarray(i * size, (i + 1) * size));
}

/** Mean detail of a grey frame: the mean absolute step to the pixel beside it and below it. */
function detail(g) {
  let s = 0;
  for (let y = 0; y < AH - 1; y++) for (let x = 0; x < AW - 1; x++) { const i = y * AW + x; s += Math.abs(g[i] - g[i + 1]) + Math.abs(g[i] - g[i + AW]); }
  return s / (AW * AH);
}

/** The tiles of a grey frame: [mean, standard deviation] each, TX x TY of them. */
function tilesOf(g) {
  const out = new Float32Array(TX * TY * 2);
  for (let j = 0; j < TY; j++) for (let i = 0; i < TX; i++) {
    let s = 0, q = 0;
    for (let y = j * TILE; y < (j + 1) * TILE; y++) for (let x = i * TILE; x < (i + 1) * TILE; x++) { const v = g[y * AW + x]; s += v; q += v * v; }
    const m = s / (TILE * TILE);
    out[(j * TX + i) * 2] = m;
    out[(j * TX + i) * 2 + 1] = Math.sqrt(Math.max(0, q / (TILE * TILE) - m * m));
  }
  return out;
}

/** Per tile, the mean absolute difference between two grey frames. */
function tileDiff(a, b) {
  const out = new Float32Array(TX * TY);
  for (let j = 0; j < TY; j++) for (let i = 0; i < TX; i++) {
    let d = 0;
    for (let y = j * TILE; y < (j + 1) * TILE; y++) for (let x = i * TILE; x < (i + 1) * TILE; x++) d += Math.abs(a[y * AW + x] - b[y * AW + x]);
    out[j * TX + i] = d / (TILE * TILE);
  }
  return out;
}

/** The largest connected region of pixels that stand out from the frame's median grey by more than 32 levels (a boolean mask). */
function mainShape(g) {
  const hist = new Uint32Array(256);
  for (let i = 0; i < g.length; i++) hist[g[i]]++;
  let acc = 0, med = 0;
  while (med < 255 && (acc += hist[med]) < g.length / 2) med++;
  const on = Uint8Array.from(g, (v) => (Math.abs(v - med) > 32 ? 1 : 0)), seen = new Uint8Array(g.length);
  let best = null;
  for (let k0 = 0; k0 < on.length; k0++) {
    if (!on[k0] || seen[k0]) continue;
    const stack = [k0], px = [];
    seen[k0] = 1;
    while (stack.length) {
      const k = stack.pop();
      px.push(k);
      const x = k % AW, y = (k - x) / AW;
      for (const n of [x > 0 ? k - 1 : -1, x < AW - 1 ? k + 1 : -1, y > 0 ? k - AW : -1, y < AH - 1 ? k + AW : -1]) if (n >= 0 && on[n] && !seen[n]) { seen[n] = 1; stack.push(n); }
    }
    if (!best || px.length > best.length) best = px;
  }
  const mask = new Uint8Array(g.length);
  for (const k of best || []) mask[k] = 1;
  return mask;
}

/** The overlap of two masks: shared pixels over the pixels either holds (a mask dilated by one pixel on the other's side). */
function iou(a, b) {
  let both = 0, either = 0;
  for (let i = 0; i < a.length; i++) {
    const near = (m) => m[i] || (i % AW && m[i - 1]) || (i % AW < AW - 1 && m[i + 1]) || (i >= AW && m[i - AW]) || (i < a.length - AW && m[i + AW]);
    if ((a[i] && near(b)) || (b[i] && near(a))) both++;
    if (a[i] || b[i]) either++;
  }
  return either ? both / either : 0;
}

/** The correlation of two frames' edges (the mean absolute step to the next pixel across and down), -1 to 1. */
function edgeCorr(a, b) {
  const e = (g) => { const o = new Float32Array(g.length); for (let y = 0; y < AH - 1; y++) for (let x = 0; x < AW - 1; x++) { const i = y * AW + x; o[i] = Math.abs(g[i] - g[i + 1]) + Math.abs(g[i] - g[i + AW]); } return o; };
  const x = e(a), y = e(b), mx = mean(x), my = mean(y);
  let sxy = 0, sxx = 0, syy = 0;
  for (let i = 0; i < x.length; i++) { sxy += (x[i] - mx) * (y[i] - my); sxx += (x[i] - mx) ** 2; syy += (y[i] - my) ** 2; }
  return sxx && syy ? sxy / Math.sqrt(sxx * syy) : 0;
}

/** The (dx, dy) in pixels a grey frame moved into the next by (the median of nine blocks' best match within 6 px); null on a flat frame. */
function shiftOf(a, b) {
  const R = 6, S = 16, vx = [], vy = [];
  for (const fy of [0.25, 0.5, 0.75]) for (const fx of [0.25, 0.5, 0.75]) {
    const x0 = Math.round(fx * AW - S / 2), y0 = Math.round(fy * AH - S / 2);
    if (x0 < R || y0 < R || x0 + S + R > AW || y0 + S + R > AH) continue;
    let sd = 0, m = 0;
    for (let y = 0; y < S; y++) for (let x = 0; x < S; x++) m += a[(y0 + y) * AW + x0 + x];
    m /= S * S;
    for (let y = 0; y < S; y++) for (let x = 0; x < S; x++) sd += Math.abs(a[(y0 + y) * AW + x0 + x] - m);
    if (sd / (S * S) < 4) continue;
    let best = Infinity, bx = 0, by = 0;
    for (let dy = -R; dy <= R; dy++) for (let dx = -R; dx <= R; dx++) {
      let s = 0;
      for (let y = 0; y < S; y += 2) for (let x = 0; x < S; x += 2) s += Math.abs(a[(y0 + y) * AW + x0 + x] - b[(y0 + y + dy) * AW + x0 + x + dx]);
      if (s < best - 1e-9 || (s <= best + 1e-9 && Math.hypot(dx, dy) < Math.hypot(bx, by))) { best = s; bx = dx; by = dy; }
    }
    vx.push(bx); vy.push(by);
  }
  return vx.length >= 3 ? [median(vx), median(vy)] : null;
}

/** Whether the motion either side of a join continues: "continued", "rest" (both sides still), "broken", or null (unreadable). */
function motionAcross(frames, first, last) {
  if (first < 4 || last + 3 >= frames.length) return null;
  const u = shiftOf(frames[first - 4], frames[first - 1]), v = shiftOf(frames[last], frames[last + 3]);
  if (!u || !v) return null;
  const mu = Math.hypot(...u) / 3, mv = Math.hypot(...v) / 3;
  if (mu < 0.4 && mv < 0.4) return "rest";
  if (mu < 0.4 || mv < 0.4) return "broken";
  const ang = Math.acos(clamp((u[0] * v[0] + u[1] * v[1]) / (Math.hypot(...u) * Math.hypot(...v)), -1, 1));
  return ang <= (35 * Math.PI) / 180 && mv / mu >= 0.5 && mv / mu <= 2 ? "continued" : "broken";
}

/** The caption band's tile rows: captions are never a carry (they come and go with the words, not with the pictures). */
const BAND_ROWS = [Math.floor((F.captions.top / F.h) * TY), Math.ceil((F.captions.bottom / F.h) * TY)];

/** The textured tiles of a join of grey frames `a` to `b` that hold on their spot, and how much of the frame changes: { changed, held: [tile] }. */
function heldOf(a, b) {
  const d = tileDiff(a, b), ta = tilesOf(a), tb = tilesOf(b);
  let changed = 0;
  for (const v of d) if (v > WHOLE) changed++;
  const held = [];
  for (let k = 0; k < d.length; k++) {
    const row = Math.floor(k / TX);
    if (d[k] <= SAME && ta[k * 2 + 1] >= STRUCTURE && tb[k * 2 + 1] >= STRUCTURE && !(row >= BAND_ROWS[0] && row < BAND_ROWS[1])) held.push(k);
  }
  return { changed: changed / d.length, held };
}

/**
 * The tiles that are chrome (a bar, a label, a border): held at 3 joins or more and at 40% of the joins that replace
 * the picture, and in a piece of at most CHROME_SHARE of the frame (a ground or a world that persists is no chrome), joined
 * to the film's pinned mask (lib/pinned.js).
 */
function chromeOf(helds, pin) {
  const votes = new Uint16Array(TX * TY);
  // (a thin rail's tick marks hold in different tiles from one join to the next: each join votes for the tiles round a held one)
  for (const held of helds) {
    const near = new Set();
    for (const k of held) for (const n of around(k)) near.add(n);
    for (const k of near) votes[k]++;
  }
  const need = Math.max(3, Math.ceil(CHROME_VOTES * helds.length));
  const on = Uint8Array.from(votes, (v, k) => (v >= need || (pin?.mask && pin.tx === TX && pin.mask[k]) ? 1 : 0));
  const seen = new Uint8Array(on.length), chrome = new Set();
  for (let k0 = 0; k0 < on.length; k0++) {
    if (!on[k0] || seen[k0]) continue;
    const stack = [k0], piece = [];
    seen[k0] = 1;
    while (stack.length) {
      const k = stack.pop();
      piece.push(k);
      for (const n of around(k)) if (on[n] && !seen[n]) { seen[n] = 1; stack.push(n); }
    }
    if (piece.length <= CHROME_SHARE * TX * TY) for (const k of piece) chrome.add(k);
  }
  return chrome;
}

/** The tiles in the 3 x 3 round tile `k`. */
function around(k) {
  const x = k % TX, y = Math.floor(k / TX), out = [];
  for (let dy = -1; dy <= 1; dy++) for (let dx = -1; dx <= 1; dx++) if (x + dx >= 0 && x + dx < TX && y + dy >= 0 && y + dy < TY) out.push((y + dy) * TX + x + dx);
  return out;
}

/**
 * What carries across a join of `a` to `b`, from its held tiles `held` and the film's `chrome` tiles: kind "held" (a
 * textured part of the picture holds on its spot: the subject or the world stays), "moved" (a textured block of `a` is
 * found again in `b`: moved, scaled or turned), "fixed" (everything that holds is chrome: nothing carries) or "none".
 */
function carryOf(a, b, { changed, held }, chrome) {
  const isChrome = (k) => around(k).some((n) => chrome.has(n));
  const free = held.filter((k) => !isChrome(k)), fixed = held.filter(isChrome);
  const out = { changed: r2(changed), kind: "none", tiles: 0 };
  if (free.length >= 2) Object.assign(out, { kind: "held", tiles: free.length });
  else if (movedBlock(a, b, held)) Object.assign(out, { kind: "moved", tiles: 4 });
  else if (fixed.length >= 2) Object.assign(out, { kind: "fixed", tiles: fixed.length });
  const at = out.kind === "fixed" ? fixed : free;
  if (at.length) {
    const xs = at.map((k) => k % TX), ys = at.map((k) => Math.floor(k / TX));
    out.at = [r2(Math.min(...xs) / TX), r2(Math.min(...ys) / TY), r2((Math.max(...xs) + 1) / TX), r2((Math.max(...ys) + 1) / TY)];
  }
  return out;
}

// A carry that moved, scaled or turned across a join: a textured BLOCK of `a` is looked for in `b` under a coarse
// grid of scales and turns (its best few places kept, matched by normalised correlation so a change of light is no
// miss), each place then climbed to its own spot, size and turn; two blocks that agree on the move are a carry.
const SCALES = [0.5, 0.7, 1, 1.4, 2], TURNS = Array.from({ length: 12 }, (_, i) => ((i * 30 - (i > 6 ? 360 : 0)) * Math.PI) / 180);
const BLOCK = 12, NCC_MIN = 0.95, HALF = BLOCK / 2 - 1, AXIS = Array.from({ length: BLOCK / 2 }, (_, i) => 2 * i - HALF);
const SAMPLES = AXIS.flatMap((oy) => AXIS.map((ox) => [ox, oy]));
const COARSE = SAMPLES.filter((_, k) => k % 2 === 0);
const unit = (v) => { const m = mean(v), z = v.map((x) => x - m), n = Math.hypot(...z) || 1; return z.map((x) => x / n); };

/** `g` at (x, y), bilinear. */
const at2 = (g, x, y) => {
  const x0 = Math.floor(x), y0 = Math.floor(y), fx = x - x0, fy = y - y0, i = y0 * AW + x0;
  return (g[i] * (1 - fx) + g[i + 1] * fx) * (1 - fy) + (g[i + AW] * (1 - fx) + g[i + AW + 1] * fx) * fy;
};

/** The match (-1 to 1) of samples `o` (offsets from a block's middle, `z` their unit values) put on `b` at (px, py), scaled by `s`, turned by `q` (-1: off the frame, or flat). */
function nccAt(o, z, b, px, py, s, q) {
  const r = Math.ceil(HALF * Math.SQRT2 * s) + 1, cos = Math.cos(q) * s, sin = Math.sin(q) * s;
  if (px < r || py < r || px >= AW - r || py >= AH - r) return -1;
  let sv = 0, sq = 0, sz = 0;
  for (let k = 0; k < o.length; k++) { const v = at2(b, px + cos * o[k][0] - sin * o[k][1], py + sin * o[k][0] + cos * o[k][1]); sv += v; sq += v * v; sz += z[k] * v; }
  const va = sq - (sv * sv) / o.length;
  return va > o.length * 64 ? sz / Math.sqrt(va) : -1;
}

/** Hypothesis `h` ({ px, py, s, q }) climbed to its own best match: a step either way in each, halved (as breakdown.js bestAt does). */
function climb(c, b, h) {
  let best = { ...h, n: nccAt(SAMPLES, c.z, b, h.px, h.py, h.s, h.q) };
  for (let st = 1, ds = 0.1; st >= 0.25; st /= 2, ds /= 2) for (let it = 0; it < 12; it++) {
    let moved = false;
    for (const [dx, dy, m, dq] of [[st, 0, 1, 0], [-st, 0, 1, 0], [0, st, 1, 0], [0, -st, 1, 0], [0, 0, 1 + ds, 0], [0, 0, 1 / (1 + ds), 0], [0, 0, 1, ds], [0, 0, 1, -ds]]) {
      const t = { px: best.px + dx, py: best.py + dy, s: best.s * m, q: best.q + dq }, n = nccAt(SAMPLES, c.z, b, t.px, t.py, t.s, t.q);
      if (n > best.n + 1e-3) { best = { ...t, n }; moved = true; }
    }
    if (!moved) break;
  }
  return best;
}

/** The textured blocks of `a` off the tiles that held, the most textured first (a surface's own texture before one edge between two grounds), no two overlapping, at most 6. */
function blocksOf(a, held) {
  const still = new Set(held), cands = [];
  for (let by = 0; by + BLOCK <= AH; by += TILE) for (let bx = 0; bx + BLOCK <= AW; bx += TILE) {
    if (still.has(Math.floor(by / TILE) * TX + Math.floor(bx / TILE))) continue;
    const grad = [], px = [];
    for (let y = 0; y < BLOCK; y++) for (let x = 0; x < BLOCK; x++) { const v = a[(by + y) * AW + bx + x]; px.push(v); if (x < BLOCK - 1 && y < BLOCK - 1) grad.push(Math.abs(v - a[(by + y) * AW + bx + x + 1]) + Math.abs(v - a[(by + y + 1) * AW + bx + x])); }
    const m = mean(px);
    if (px.reduce((s, v) => s + Math.abs(v - m), 0) / px.length < 14) continue;
    const c = { cx: bx + HALF, cy: by + HALF, grad: median(grad) };
    c.v = SAMPLES.map(([ox, oy]) => a[(c.cy + oy) * AW + c.cx + ox]);
    // (a ramp or a plane of light is no texture: what the samples hold beyond their best plane must be 8 levels or more)
    const pm = mean(c.v), sxx = SAMPLES.reduce((s, o) => s + o[0] * o[0], 0), bx2 = c.v.reduce((s, v, k) => s + v * SAMPLES[k][0], 0) / sxx, by2 = c.v.reduce((s, v, k) => s + v * SAMPLES[k][1], 0) / sxx;
    if (c.v.reduce((s, v, k) => s + Math.abs(v - pm - bx2 * SAMPLES[k][0] - by2 * SAMPLES[k][1]), 0) / SAMPLES.length < 8) continue;
    c.z = unit(c.v);
    cands.push(c);
  }
  cands.sort((p, q) => q.grad - p.grad);
  const picked = [];
  for (const c of cands) if (picked.length < 6 && picked.every((p) => Math.abs(p.cx - c.cx) >= BLOCK || Math.abs(p.cy - c.cy) >= BLOCK)) picked.push(c);
  return picked;
}

/**
 * Whether a carry went from `a` to `b` (blocks of `a` not on a tile that held): two blocks found again, a copy that moved
 * (anywhere but where it was) or, scaled or turned, two that agree on the scale and the turn and stand as the move says.
 */
function movedBlock(a, b, held) {
  const blocks = blocksOf(a, held), found = [];
  for (const [i, c] of blocks.entries()) {
    if (found.length + blocks.length - i < 2) break;
    const zc = unit(c.v.filter((_, k) => k % 2 === 0)), hyp = [];
    for (const s of SCALES) for (const q of TURNS) {
      let best = { n: -1 };
      for (let py = 3; py < AH - 3; py += 3) for (let px = 3; px < AW - 3; px += 3) {
        if (s === 1 && q === 0 && Math.abs(px - c.cx) < 4 && Math.abs(py - c.cy) < 4) continue;
        const n = nccAt(COARSE, zc, b, px, py, s, q);
        if (n > best.n) best = { n, px, py, s, q };
      }
      if (best.n > 0) hyp.push(best);
    }
    const mine = hyp.sort((p, q) => q.n - p.n).slice(0, 3).map((h) => climb(c, b, h)).sort((p, q) => q.n - p.n)[0];
    if (mine && mine.n >= NCC_MIN) found.push({ ...mine, c });
  }
  const still = (f) => Math.abs(Math.log(f.s)) < 0.08 && Math.abs(f.q) < 0.1 && (Math.abs(f.px - f.c.cx) >= 4 || Math.abs(f.py - f.c.cy) >= 4);
  if (found.filter(still).length >= 2) return true;
  return found.some((p, i) => found.slice(i + 1).some((q) => {
    const s = Math.sqrt(p.s * q.s), t = (p.q + q.q) / 2, dx = q.c.cx - p.c.cx, dy = q.c.cy - p.c.cy;
    return Math.abs(Math.log(p.s / q.s)) <= 0.25 && Math.abs(Math.atan2(Math.sin(p.q - q.q), Math.cos(p.q - q.q))) <= 0.3
      && Math.hypot(q.px - p.px - s * (Math.cos(t) * dx - Math.sin(t) * dy), q.py - p.py - s * (Math.sin(t) * dx + Math.cos(t) * dy)) <= 5;
  }));
}

/**
 * The kind of a join of `a` to `b` through `inb` (the frames between): "hard", "crossfade", "flash", "wipe", "blur" or
 * "transform" (a camera move is the motion print's, `print` "move"), and for a crossfade the facts: its fit and its frames.
 */
function kindOf(a, b, inb, n, print) {
  if (n <= 2 && !inb.length) return { kind: "hard" };
  const la = mean(a), lb = mean(b), lm = inb.map(mean);
  if (inb.length && Math.max(...lm) - Math.max(la, lb) > FLASH) return { kind: "flash", tone: "white" };
  if (inb.length && Math.min(la, lb) - Math.min(...lm) > FLASH) return { kind: "flash", tone: "black" };
  if (inb.some((f) => corr(f, a) < -0.6)) return { kind: "flash", tone: "negative" };
  if (n <= 2) return { kind: "hard" };
  if (print === "move") return { kind: "move" };
  const gap = meanAbs(a, b);
  if (inb.length >= FADE_FRAMES && gap >= FADE_APART) {
    const alphas = [];
    let worst = 0, den = 0;
    for (let i = 0; i < a.length; i++) den += (b[i] - a[i]) ** 2;
    for (const f of inb) {
      let num = 0;
      for (let i = 0; i < a.length; i++) num += (f[i] - a[i]) * (b[i] - a[i]);
      const al = den ? clamp(num / den, 0, 1) : 0;
      let r = 0;
      for (let i = 0; i < a.length; i++) r += Math.abs(f[i] - (a[i] + al * (b[i] - a[i])));
      worst = Math.max(worst, r / a.length);
      alphas.push(al);
    }
    const rising = alphas.every((x, i) => !i || x >= alphas[i - 1] - 0.08);
    if (worst < FIT && rising && alphas[0] < 0.5 && alphas[alphas.length - 1] > 0.5) return { kind: "crossfade", fit: r2(worst) };
  }
  if (inb.length >= 2) {
    const clean = inb.map((f) => { const da = tileDiff(f, a), db = tileDiff(f, b); let c = 0; for (let k = 0; k < da.length; k++) if (Math.min(da[k], db[k]) < CLEAN) c++; return c / da.length; });
    if (mean(clean) >= WIPE) return { kind: "wipe" };
  }
  const gd = Math.min(detail(a), detail(b));
  if (inb.length && gd > 2 && Math.min(...inb.map(detail)) < BLURRED * gd) return { kind: "blur" };
  return { kind: "transform" };
}
function corr(x, y) {
  const mx = mean(x), my = mean(y);
  let sxy = 0, sxx = 0, syy = 0;
  for (let i = 0; i < x.length; i++) { sxy += (x[i] - mx) * (y[i] - my); sxx += (x[i] - mx) ** 2; syy += (y[i] - my) ** 2; }
  return sxx && syy ? sxy / Math.sqrt(sxx * syy) : 0;
}

/**
 * The joins of a render, merged: the sidecar's timeline boundaries and beat starts and its seam log (kind, t0, t1, swap t), the motion print's
 * transitions. [{ t, t0, t1, logged, print }] sorted by t; moments within 0.2 s are one join (the log's span and name win).
 */
function joinsOf({ print = null, sidecar = null } = {}) {
  const all = [];
  for (const e of Array.isArray(sidecar?.motionEvents) ? sidecar.motionEvents : []) {
    if (e?.k !== "seam" || !Number.isFinite(Number(e.t))) continue;
    all.push({ t: Number(e.t), t0: Number.isFinite(Number(e.t0)) ? Number(e.t0) : Number(e.t), t1: Number.isFinite(Number(e.t1)) ? Number(e.t1) : Number(e.t), logged: String(e.kind || "seam"), ...(e.dir !== undefined ? { dir: e.dir } : {}) });
  }
  for (const x of Array.isArray(print?.transitions) ? print.transitions : []) {
    if (!Number.isFinite(Number(x?.t))) continue;
    all.push({ t: Number(x.t), t0: Number.isFinite(Number(x.from)) ? Number(x.from) : Number(x.t), t1: Number(x.t), print: x.kind });
  }
  for (const e of [...(Array.isArray(sidecar?.timeline) ? sidecar.timeline : []), ...(Array.isArray(sidecar?.beats) ? sidecar.beats : [])]) if (!e?.layer && Number(e?.start) > 0.1) all.push({ t: Number(e.start), t0: Number(e.start), t1: Number(e.start), timeline: true });
  all.sort((a, b) => a.t - b.t);
  const out = [];
  for (const j of all) {
    const last = out[out.length - 1];
    if (last && j.t - last.t <= 0.2 + 1e-9) {
      if (j.logged && !last.logged) Object.assign(last, { logged: j.logged, t: j.t, t0: Math.min(last.t0, j.t0), t1: Math.max(last.t1, j.t1), ...(j.dir !== undefined ? { dir: j.dir } : {}) });
      else { last.t0 = Math.min(last.t0, j.t0); last.t1 = Math.max(last.t1, j.t1); }
      if (j.print && !last.print) last.print = j.print;
    } else out.push({ ...j });
  }
  return out;
}

/**
 * The cut print of `film`: { seconds, per30, joins: [{ t, t0, t1, frames, kind, via ("log" | "pixels"), logged?, family,
 * subjects ("same" | "different"), carry: {kind, tiles, at?, changed}, motion, sound, fade? (a crossfade: {frames, rests}),
 * }] }, or null when the film's frames cannot be read. `print` the motion print and `sidecar` the render's (both optional:
 * read here when left out), `pin` its pinned mask (lib/pinned.js), `onsets` its effects' and music's onsets, [{t, db}]
 * (left out, the sound on its joins is unread).
 */
function cutPrint(film, { print = undefined, sidecar = undefined, pin = undefined, onsets = null } = {}) {
  const frames = framesOf(film);
  if (frames.length < 8) return null;
  print = print === undefined ? require("./motionPrint").printOf(film) : print;
  sidecar = sidecar === undefined ? readJson(`${film}.json`) : sidecar;
  const seconds = frames.length / FPS;
  const cands = joinsOf({ print, sidecar });
  pin = pin === undefined ? require("./pinned").pinnedMask(film, { cuts: cands.map((j) => j.t).filter((t) => t > 0.2) }) : pin;
  const found = [];
  for (const j of cands) {
    const lo = Math.max(1, Math.round(j.t0 * FPS) - 3), hi = Math.min(frames.length - 1, Math.round(j.t1 * FPS) + 3);
    if (hi <= lo) continue;
    const d = [];
    for (let i = lo; i <= hi; i++) d[i] = meanAbs(frames[i - 1], frames[i]);
    const dmax = Math.max(...d.filter(Number.isFinite));
    if (!(dmax >= 3)) continue;
    const hot = d.map((v, i) => (v >= Math.max(HOT_MIN, HOT * dmax) ? i : -1)).filter((i) => i >= 0);
    // (a timeline boundary alone, where the picture holds, is no join)
    const first = hot[0], last = hot[hot.length - 1];
    const a = frames[first - 1], b = frames[last];
    const h = heldOf(a, b);
    if (h.changed < REPLACED) continue;
    found.push({ j, first, last, a, b, h });
  }
  const chrome = chromeOf(found.map((f) => f.h.held), pin);
  const joins = [];
  for (const { j, first, last, a, b, h } of found) {
    const inb = frames.slice(first, last), n = last - first + 1;
    const pix = kindOf(a, b, inb, n, j.print);
    const kind = j.logged || pix.kind;
    const swap = j.logged ? j.t : r3(((first + last) / 2) / FPS);
    const different = pix.kind === "crossfade" || /dissolve|relook|fade/i.test(String(j.logged || "")) ? iou(mainShape(a), mainShape(b)) < IOU && edgeCorr(a, b) < EDGES : false;
    const near = (onsets || []).some((o) => Math.abs(o.t - swap) <= SOUND_FRAMES / FPS && o.db > SOUND_DB);
    const row = {
      t: r3(swap), t0: r3(first / FPS), t1: r3(last / FPS), frames: n, kind, via: j.logged ? "log" : "pixels", ...(j.logged ? { look: pix.kind } : {}), family: familyOf(j.logged || pix.kind),
      subjects: different ? "different" : "same", carry: carryOf(a, b, h, chrome), motion: motionAcross(frames, first, last), sound: onsets ? near : null, ground: [Math.round(mean(a)), Math.round(mean(b))],
      ...(pix.kind === "crossfade" ? { fade: { frames: n, rests: n >= REST_FRAMES, fit: pix.fit } } : {}),
    };
    joins.push(row);
  }
  return { seconds: r2(seconds), per30: r2((joins.length * 30) / seconds), joins };
}

// ---------------------------------------------------------------- THE TARGET's cuts

/**
 * The cut grammar of a film, from its cut print (or, for a film we only have the motion print of, from that): { per30,
 * hardShare, families: {family: share}, framesMedian: {family: n}, carry ("world" | "subject" | "camera" | "none"),
 * soundOnCut (the share of joins with a sound on them), signature (the family repeated most among the designed joins, or "") }.
 * What the board's cut plan, the final judge and the film segment read beside a film's own cuts (ratioLine).
 */
function studyOf(cp) {
  const joins = cp?.joins || [];
  if (!joins.length) return null;
  const share = (xs, f) => r2(xs.filter(f).length / xs.length);
  const families = {};
  for (const j of joins) families[j.family] = (families[j.family] || 0) + 1;
  for (const f of Object.keys(families)) families[f] = r2(families[f] / joins.length);
  const framesMedian = Object.fromEntries(Object.keys(families).map((f) => [f, median(joins.filter((j) => j.family === f).map((j) => j.frames))]));
  const kinds = { held: 0, moved: 0, camera: 0 };
  for (const j of joins) { if (j.carry?.kind === "held") kinds.held++; else if (j.carry?.kind === "moved") kinds.moved++; if (j.motion === "continued") kinds.camera++; }
  const top = Object.entries(kinds).sort((a, b) => b[1] - a[1])[0];
  const designed = Object.entries(families).filter(([f]) => f !== "hard").sort((a, b) => b[1] - a[1])[0];
  return {
    per30: cp.per30, hardShare: share(joins, (j) => j.family === "hard"), families, framesMedian,
    carry: top[1] >= joins.length * 0.25 ? { held: "world", moved: "subject", camera: "camera" }[top[0]] : "none",
    soundOnCut: joins.some((j) => j.sound !== null) ? share(joins.filter((j) => j.sound !== null), (j) => j.sound) : null,
    signature: designed && designed[1] * joins.length >= 3 ? designed[0] : "",
  };
}

/**
 * The film's cut grammar beside THE TARGET's, as one measured line for the agent and the judges to read: joins per
 * 30 s and their ratio to the target's, its kinds of join against the target's, each family's share against the target's.
 * Information, never a gate: a film that cuts differently and better is not below. "" with no target grammar or no
 * joins: a measure is never invented.
 */
function ratioLine(cp, target) {
  const joins = cp?.joins || [];
  if (!joins.length || !target || !(target.per30 > 0)) return "";
  const coarse = Object.keys(target.families || {}).includes("blend");
  const fam = (j) => (coarse && !["hard", "camera"].includes(j.family) ? "blend" : j.family);
  const mine = {};
  for (const j of joins) mine[fam(j)] = (mine[fam(j)] || 0) + 1 / joins.length;
  const pct = (x) => `${Math.round(100 * (x || 0))}%`;
  const shares = [...new Set([...Object.keys(target.families || {}), ...Object.keys(mine)])].map((f) => `${f} ${pct(mine[f])} (its ${pct(target.families?.[f])})`).join(", ");
  return `The cuts, measured beside THE TARGET (information, never a gate: cutting differently is never below on its own): ${cp.per30} joins per 30 s where it has ${target.per30} (${Math.round((100 * cp.per30) / target.per30) / 100}x); ${Object.keys(mine).length} kinds of join where it uses ${Object.keys(target.families || {}).length}; ${shares}.`;
}

// the join notes the ledger takes from one film, the worst (first) of them
const MAX_NOTES = 6;
const at = (j) => `${j.t.toFixed(2)} s`;
const kindText = (j) => `${j.kind}${j.via === "log" ? " (logged)" : ""}`;

/**
 * The self-check's notes for the cuts, { kind: "cuts", seconds, change }: a crossfade between different subjects; a join whose only carry is a fixed overlay; a crossfade of 0.5 s or
 * more where both sides rest and only opacity changes. At most MAX_NOTES, the worst first (THE TARGET's ratios: ratioLine).
 */
function notesOf(cp) {
  if (!cp) return [];
  const out = [];
  for (const [k, j] of cp.joins.entries()) {
    for (const change of flagsOf(j)) out.push({ kind: "cuts", seconds: Math.floor(j.t), change: `${at(j)}: [JOIN ${k + 1} of THE CUT SHEET, node run.js cuts; measured: ${lineOf(j)}] ${change}` });
  }
  return out.slice(0, MAX_NOTES);
}

/** What is wrong with one join of the cut print, as the words that tell the director what to do (the three checks). */
function flagsOf(j) {
  const out = [];
  if (j.look === "crossfade" || j.kind === "crossfade" || j.fade) {
    if (j.subjects === "different") out.push(`a crossfade between two different pictures (${j.frames} frames): nothing joins them but their opacity; carry a shape, a motion or the ground across, or cut`);
    if (j.fade?.rests) out.push(`both pictures rest for ${j.frames} frames while only their opacity changes: it is a dissolve to nowhere; move something across it, or cut`);
  }
  if (j.carry?.kind === "fixed") out.push("the only thing that stays across this join is a bar, label or border that sits on the same spot at every cut: that is no carry; carry the subject, the world or the motion");
  return out;
}

/** A frame's polarity by its mean grey (0-255): dark, mid or light. */
const toneOf = (l) => (l < 85 ? "dark" : l > 170 ? "light" : "mid");
/** A join's ground polarity, A's last frame to B's first: a flip (dark to light or back) is a move of its own. */
const groundText = (g) => (Array.isArray(g) ? `; ground ${toneOf(g[0])} (${g[0]}) to ${toneOf(g[1])} (${g[1]})${toneOf(g[0]) !== toneOf(g[1]) && toneOf(g[0]) !== "mid" && toneOf(g[1]) !== "mid" ? ", a polarity flip" : ""}` : "");
/** One join's measured verdict as a line: its kind, frames, what carries, whether the motion continues and a sound lands, its ground. */
const lineOf = (j) => `${kindText(j)}, ${j.frames} frame${j.frames === 1 ? "" : "s"}; carries ${{ held: "a part that holds", moved: "a part that moves across", fixed: "only a fixed bar or label (nothing)", none: "nothing" }[j.carry?.kind || "none"]}; motion ${j.motion || "unread"}; sound ${j.sound === null ? "unread" : j.sound ? "on it" : "none on it"}${j.subjects === "different" && (j.look || j.kind) === "crossfade" ? "; a crossfade between different pictures" : ""}${groundText(j.ground)}`;

/** The cut print as the lines the judge's MEASURED block reads: one a join, then the film's. */
function verdictLines(cp) {
  if (!cp?.joins?.length) return [];
  return [
    ...cp.joins.map((j, k) => `join ${k + 1} at ${at(j)}: ${lineOf(j)}`),
    `the film: ${cp.joins.length} joins in ${cp.seconds} s (${cp.per30} per 30 s); ${Object.entries(cp.joins.reduce((o, j) => ({ ...o, [j.family]: (o[j.family] || 0) + 1 }), {})).map(([f, n]) => `${f} ${n}`).join(", ")}`,
  ];
}

module.exports = { tempoLines, placeLines, shiftOf, pairOf, sheet, cutsOf, frameTimes, cards, cardOf, cardStrip, cardText, vaultClips, cutBoards, cutPrint, lineOf, joinsOf, studyOf, ratioLine, notesOf, familyOf, framesOf, FPS };
