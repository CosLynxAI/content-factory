/**
 * The arsenal by sight: every kit the film engine draws, as the plate it renders (engine/plates/<id>.jpg, one per
 * example and per variant: ink-linocut, map-dive, transition-iris...). Nothing here is kept by hand: a plate's
 * example is the engine scene its name starts with (engine/src/scenes/example-<name>.ts), its medium the one whose
 * kit (lib/mediums.js MEDIUMS) names that example first (an example no medium names is "custom"), and what a scene
 * must call to be built in it is what its example calls (lookprint's kit names). A transition is a card (lib/cuts.js).
 *
 * The planner looks at the plates tiled into boards (boards, legend: each tile's medium, cost a frame, latest bench score and how
 * often the last reels used it, information and never a quota; a kit whose point is time shows four frames of its strip in its
 * tile), names a line's kit by its id, and the build is handed that plate (plateFor) and records the kit it used.
 */
const fs = require("fs");
const path = require("path");
const { FACTORY_ROOT, STATE_DIR } = require("./util/paths");
const { MEDIUMS } = require("./mediums");
const { kitOf, COMMON_KIT } = require("./lookprint");
const { fnv1a } = require("./util/hash");
const media = require("./util/media");
const { FRAMES } = require("./frame");

const PLATES = path.join(FACTORY_ROOT, "engine", "plates");
// The same kits laid out for the 16:9 frame (ENGINE.md section 2's wide menu), never a 9:16 plate squeezed; the upright frames take PLATES.
const PLATES_WIDE = path.join(FACTORY_ROOT, "engine", "plates-wide");
const SCENES = path.join(FACTORY_ROOT, "engine", "src", "scenes");
const BOARDS = path.join(STATE_DIR, "kit-boards");
// The face each tile's id is lettered in (drawtext reads it from its own folder: a short path).
const FONTS = path.join(FACTORY_ROOT, "engine", "fonts");
const LOOKS_TS = path.join(FACTORY_ROOT, "engine", "src", "engine", "looks.ts");
// A board: COLS x ROWS plates, each TILE px wide, so a board is 1080 px wide (9:16 tiles; 16:9 tiles on the wide frame).
const BOARD = { cols: 5, rows: 4, tile: 216 };
const BOARD_WIDE = { cols: 4, rows: 5, tile: 270 };

// (a frame that is not one of FRAMES reads as the tall one: the doctor names it, the catalog must still load)
const wide = (frame) => !!FRAMES[frame] && FRAMES[frame][0] > FRAMES[frame][1];
/** The folder of frame `frame`'s plates (the channel's when left out). */
const plateDir = (frame = require("./frame").jobFrame()) => (wide(frame) ? PLATES_WIDE : PLATES);
/** The folder of a kit's motion strips at frame `frame` (plates/strips/<kit>.jpg: 4-6 frames of its action side by side). */
const stripDir = (frame) => path.join(plateDir(frame), "strips");
/** The folder of the transition cards' strips at frame `frame` (library/craft/cuts/<card>.jpg, wide/ for 16:9: lib/cuts.js). */
const cardDir = (frame = require("./frame").jobFrame()) => path.join(require("./util/paths").LIBRARY_DIR, "craft", "cuts", ...(wide(frame) ? ["wide"] : []));

// What each kit costs a frame (bench/plates/ms.json, written by scripts/plates.js --ms) and what the benches last scored it (bench/history.json).
const MS_FILE = path.join(FACTORY_ROOT, "bench", "plates", "ms.json");
const HISTORY = path.join(FACTORY_ROOT, "bench", "history.json");

/** bench/plates/ms.json: { on: the machine it was timed on, at, ms: { kit id: ms a frame } }; empty fields without it. */
function msTable() {
  try { const t = JSON.parse(fs.readFileSync(MS_FILE, "utf8")); return { on: String(t.on || ""), at: String(t.at || ""), ms: t.ms && typeof t.ms === "object" ? t.ms : {} }; } catch { return { on: "", at: "", ms: {} }; }
}
/** A kit's ms a frame (the plates bench, 9:16, the render's own sub-frames), or null when never timed. */
const msOf = (id) => { const v = msTable().ms[id]; return Number.isFinite(v) && v > 0 ? v : null; };
// (a HyperFrames page renders in Chromium before the engine plays its frames, ENGINE.md section 13: measured 10.5 min for 9.9 s; the plates bench times only the playing)
const PAGE_S = 64;
// (a kit's example is the scene its id starts with: every page kit is hyperframes or hyperframes-<move>)
const isPage = (id) => /^hyperframes(-|$)/.test(String(id));
/** The seconds kit `id` takes to render `seconds` of film at 30 fps (a page's own render first); null when never timed. */
const renderS = (id, seconds) => { const ms = msOf(id); return ms ? (isPage(id) ? seconds * PAGE_S : 0) + (ms * seconds * 30) / 1000 : null; };
/** The middle engine kit's ms a frame (the plates bench, pages left out); null with none timed. */
const engineMs = () => { const v = Object.entries(msTable().ms).filter(([id, ms]) => !isPage(id) && ms > 0).map(([, ms]) => ms).sort((a, b) => a - b); return v.length ? v[v.length >> 1] : null; };
/** A kit's render cost in words, a 4 s beat's time with it (a page's own render first); "" when never timed. */
function costText(id) {
  const ms = msOf(id);
  if (!ms) return "";
  return isPage(id) ? `its page renders about ${PAGE_S} s a beat second, then plays at ${Math.round(ms)} ms a frame (a 4 s beat about ${Math.round(renderS(id, 4) / 60)} min)` : `about ${Math.round(ms)} ms a frame (a 4 s beat about ${Math.round(renderS(id, 4))} s)`;
}

/**
 * Each kit's latest bench score from a bench history (`runs`, oldest first), { id: { overall (0-10), stage: "sources" | "plates", run } }: the
 * newest run that scored the kit's case, the sources bench's before the plates bench's within one run.
 */
function latestScores(runs) {
  const map = {};
  for (const run of [...(Array.isArray(runs) ? runs : [])].reverse()) {
    for (const stage of ["sources", "plates"]) {
      for (const [id, c] of Object.entries(run?.stages?.[stage]?.cases || {})) if (!(id in map) && Number.isFinite(c?.overall)) map[id] = { overall: c.overall, stage, run: run.run };
    }
  }
  return map;
}
let scoreMemo = null;
/** bench/history.json's latestScores, read again when the file changes; {} without a history (a bought copy has no bench). */
function scoreOf(id) {
  try {
    const mtime = fs.statSync(HISTORY).mtimeMs;
    if (scoreMemo?.mtime !== mtime) scoreMemo = { mtime, map: latestScores(JSON.parse(fs.readFileSync(HISTORY, "utf8"))) };
    return scoreMemo.map[id] || null;
  } catch { return null; }
}

/** A kit's card (engine/kits/<id>.md, written by scripts/kit-cards.js: what it is, its params, how it fails, its floors), "" for none. */
const cardText = (id) => { try { return fs.readFileSync(path.join(FACTORY_ROOT, "engine", "kits", `${id}.md`), "utf8"); } catch { return ""; } };
/**
 * What a builder chooses a kit by, from its card: { mark, kit, does }, the owner's mark (keep, merge or upgrade), the kit
 * among the selected it belongs to and its DOES line; null for a card with no mark (no kit the owner selected).
 */
function choiceOf(id) {
  const text = cardText(id), m = /^MARK [^:]*: (keep|merge|upgrade)\b.* into the kit (\S+)$/m.exec(text);
  return m ? { mark: m[1], kit: m[2], does: /^DOES: (.*)$/m.exec(text)?.[1] || "" } : null;
}

const CARDS = path.join(FACTORY_ROOT, "engine", "kits");
/** A kit's function cards (engine/kits/functions/<kit>.json, written by scripts/kit-study.js: its parts), null before its study. */
const functionsOf = (kit) => { try { return JSON.parse(fs.readFileSync(path.join(CARDS, "functions", `${kit}.json`), "utf8")); } catch { return null; } };
// A part's one move (library/craft/motion.md rule 1's verbs) and the kinds of picture it takes (the board's kinds): the
// fixed vocabulary a `kits parts` lookup and a function card share.
const MOVES = ["push", "reveal", "compare", "carry", "transform", "strike", "hold"];
const { KINDS } = require("./board");
/**
 * A part's demo particulars that can only be the demo's (its `carry`): a phrase, a file, a hex or a name. A lone common word
 * ("city", "built") is in any page, HF.built's own name too, so it never says a demo was kept.
 */
const carryOf = (p) => (Array.isArray(p?.carry) ? p.carry : []).map(String).filter((c) => /\S\s+\S/.test(c) || /\.\w{2,4}$/.test(c) || /^#[0-9a-f]{3,8}$/i.test(c) || /^[A-Z]/.test(c));
/** The cards of kit `kit` (each card whose owner's mark puts it in that kit), sorted. */
const cardsOf = (kit) => list(CARDS, /\.md$/).map((f) => f.slice(0, -3)).filter((id) => choiceOf(id)?.kit === kit);
/** The example scene files kit `kit`'s cards draw with (each card's `scene src/scenes/<file>` head line), in the engine. */
const scenesOf = (kit) => [...new Set(cardsOf(kit).map((id) => /\| scene (src\/scenes\/[\w.-]+\.ts)/.exec(cardText(id))?.[1]).filter(Boolean))].map((s) => path.join(FACTORY_ROOT, "engine", s));
/** What kit `kit`'s study was made from (its cards' text and scene files) as a hash: a function card with another is stale. */
const studyHash = (kit) => fnv1a([...cardsOf(kit).map(cardText), ...scenesOf(kit).map((f) => { try { return fs.readFileSync(f, "utf8"); } catch { return ""; } })].join("\n")).toString(36);
/** The selected kits with no function card yet (`unstudied`) and those studied before their kit changed (`stale`). */
function studyState() {
  const kits = [...moveIndex().kits].sort();
  return { unstudied: kits.filter((k) => !functionsOf(k)), stale: kits.filter((k) => functionsOf(k) && functionsOf(k).hash !== studyHash(k)) };
}
// The page's frame hfkit.js gives every beat (its clock, data, shots, captions and cues, fitting): no kit's move.
const PLUMBING = new Set(["timeline", "every", "data", "building", "built", "done", "film", "post", "at", "shot", "cue", "split", "fit", "steps", "decodeAt", "rand", "fmt"]);
/**
 * Where each HF move is carded: { own: { fn: card } (a MOVE (HF.<fn> line), named: Set (any card names it), studied:
 * { fn: "<kit>.<part>" } (a function card's code), parts: ["<kit>.<part>"] (every studied part, then every own-card move),
 * kits: Set (the kits the owner selected) }.
 */
function moveIndex() {
  const own = {}, named = new Set(), studied = {}, parts = new Set(), kits = new Set();
  for (const id of list(CARDS, /\.md$/).map((f) => f.slice(0, -3))) {
    const t = cardText(id), kit = choiceOf(id)?.kit;
    if (kit) kits.add(kit);
    for (const m of t.matchAll(/^MOVE \(HF\.(\w+)/gm)) own[m[1]] ??= id;
    for (const m of t.matchAll(/\bHF\.(\w+)/g)) named.add(m[1]);
  }
  for (const kit of list(path.join(CARDS, "functions"), /\.json$/).map((f) => f.slice(0, -5))) {
    for (const p of functionsOf(kit)?.parts || []) {
      parts.add(`${kit}.${p.part}`);
      // (a move its own card carries goes to that card's kit's part: another kit naming it as a twin never takes it)
      for (const m of String(p.code || "").matchAll(/\bHF\.(\w+)/g)) if (!own[m[1]] || choiceOf(own[m[1]])?.kit === kit) studied[m[1]] ??= `${kit}.${p.part}`;
    }
  }
  for (const [fn, card] of Object.entries(own)) if (!studied[fn]) parts.add(`${choiceOf(card)?.kit || card}.${fn}`);
  return { own, named, studied, parts: [...parts].sort(), kits };
}
/** The studied parts a `kits parts` lookup gives (`args`: <kit> | --kind <k> | --move <m>): [{ kit, part }], `part` its card. */
function partsBy(args, dir = path.join(CARDS, "functions")) {
  const [a, v] = args, all = list(dir, /\.json$/).map((f) => f.slice(0, -5));
  const of = (kit) => { try { return JSON.parse(fs.readFileSync(path.join(dir, `${kit}.json`), "utf8")).parts || []; } catch { return []; } };
  return (a === "--kind" || a === "--move" ? all : all.filter((k) => k === a)).flatMap((kit) => of(kit)
    .filter((p) => (a === "--kind" ? (p.takes || []).includes(v) : a === "--move" ? p.move === v : true)).map((p) => ({ kit, part: p })));
}
/** The same lookup's ids: ["<kit>.<part>"]. */
const partsFor = (args, dir) => partsBy(args, dir).map((x) => `${x.kit}.${x.part.part}`);
/** A part as a builder reads it, its builder fields only (never the demo's carry or look): "`kit.part` | move | takes | job | fails | code | composes". */
const partLine = (kit, p) => `\`${kit}.${p.part}\` | ${p.move} | ${(p.takes || []).join(", ")} | ${p.job} | ${p.fails} | ${p.code} | ${(p.composes || []).join("; ")}`;
/** The line a kit studied before its cards or scene changed carries, "" for a kit studied as it is. */
const staleLine = (kit) => (functionsOf(kit) && functionsOf(kit).hash !== studyHash(kit) ? `(${kit} was studied before its kit changed: node scripts/kit-study.js ${kit})` : "");
/** The workspace's kit clips (calls.jsonl's `kit` rows that rendered): [{ card, out, args }], oldest first. */
function clipsOf(ws) {
  let rows = [];
  try { rows = fs.readFileSync(path.join(ws, "calls.jsonl"), "utf8").split("\n").flatMap((l) => { try { return [JSON.parse(l)]; } catch { return []; } }); } catch { /* no calls yet */ }
  return rows.filter((r) => r?.verb === "kit" && r.ok !== false && Array.isArray(r.args)).map((r) => {
    const i = r.args.indexOf("--out");
    return { card: String(r.args[0] || ""), out: i >= 0 ? String(r.args[i + 1] || "") : "", args: r.args };
  });
}
const base = (f) => String(f).split(/[\\/]/).pop();
/** The text of the call whose `(` is at `open` in `s`, to its closing `)` (strings and nesting kept whole), "" when unclosed. */
function argsAt(s, open) {
  let d = 0, q = "";
  for (let i = open; i < s.length; i++) {
    const c = s[i];
    if (q) { if (c === "\\") i++; else if (c === q) q = ""; continue; }
    if (c === "'" || c === '"' || c === "`") q = c;
    else if ("([{".includes(c)) d++;
    else if (")]}".includes(c) && --d === 0) return s.slice(open + 1, i);
  }
  return "";
}
/** `s` split at its top-level commas, each trimmed (strings and nesting kept whole). */
function topSplit(s) {
  const out = [];
  let d = 0, q = "", from = 0;
  for (let i = 0; i < s.length; i++) {
    const c = s[i];
    if (q) { if (c === "\\") i++; else if (c === q) q = ""; continue; }
    if (c === "'" || c === '"' || c === "`") q = c;
    else if ("([{".includes(c)) d++;
    else if (")]}".includes(c)) d--;
    else if (c === "," && d === 0) { out.push(s.slice(from, i).trim()); from = i + 1; }
  }
  out.push(s.slice(from).trim());
  return out.filter(Boolean);
}
/**
 * Each HF move call in `text`: [{ fn, opts }], `opts` its options object (its last argument when that is a `{...}`) with its
 * keys sorted and its spaces collapsed, "" for a call with none: the move as it comes.
 */
function callsIn(text) {
  return [...String(text).matchAll(/\bHF\.(\w+)\s*\(/g)].map((m) => {
    const last = topSplit(argsAt(text, m.index + m[0].length - 1)).pop() || "";
    return { fn: m[1], opts: last.startsWith("{") ? `{ ${topSplit(last.slice(1, -1)).map((x) => x.replace(/\s+/g, " ")).sort().join(", ")} }` : "" };
  });
}
/**
 * What kit parts beat `beat`'s page (hf/<beat>/*.html|js, `text`) uses: { used: [{ part, how: move | clip | port, card?, file?, opts? }],
 * catchAll: [fn] (a move only the catch-all card's prose names: a part to write), offCard: [fn] (named on no card), comments: [part], text }.
 * An HF move goes to its studied part, else its own card's kit; a media/<file> to the kit clip whose --out made it; a
 * `/* kit: <kit>.<part> *\/` comment is a port (`unknown` when the kit's function cards have no such part).
 */
function partsIn(ws, beat, { index = moveIndex(), clips = clipsOf(ws) } = {}) {
  const dir = path.join(ws, "hf", beat);
  const text = list(dir, /\.(html?|m?js)$/i).map((f) => { try { return fs.readFileSync(path.join(dir, f), "utf8"); } catch { return ""; } }).join("\n");
  const used = [], catchAll = [], offCard = [], comments = [];
  const add = (u) => {
    const had = used.find((x) => x.part === u.part && x.how === u.how && x.file === u.file);
    if (!had) used.push(u); else if (u.opts) had.opts = [...new Set([...(had.opts || []), ...u.opts])].sort();
  };
  const calls = callsIn(text), moves = [];
  for (const fn of [...new Set(calls.map((c) => c.fn))].filter((f) => !PLUMBING.has(f))) {
    // (the options each call of it was given, sorted: a part kept with the same options reel after reel is a repeat)
    const mine = calls.filter((c) => c.fn === fn), opts = [...new Set(mine.map((c) => c.opts))].sort();
    const part = index.studied[fn] || (index.own[fn] ? `${choiceOf(index.own[fn])?.kit || index.own[fn]}.${fn}` : index.named.has(fn) ? `catch-all.${fn}` : `off-card.${fn}`);
    if (part.startsWith("catch-all.")) catchAll.push(fn);
    if (part.startsWith("off-card.")) offCard.push(fn);
    add({ part, how: "move", ...(index.own[fn] ? { card: index.own[fn] } : {}), opts });
    // (as it comes: no options, or the very options its card's demo calls it with)
    const demo = new Set((index.own[fn] ? [index.own[fn]] : cardsOf(part.split(".")[0])).flatMap((id) => callsIn(/^RECIPE .*$/m.exec(cardText(id))?.[0] || "").filter((c) => c.fn === fn && c.opts).map((c) => c.opts)));
    moves.push({ fn, part, n: mine.length, kept: mine.filter((c) => !c.opts || demo.has(c.opts)).length });
  }
  const byFile = new Map(clips.filter((c) => c.out).map((c) => [base(c.out), c.card]));
  for (const m of text.matchAll(/(?:^|[^\w.-])media\/([\w./-]+)/g)) {
    const card = byFile.get(base(m[1]));
    if (card) add({ part: `${choiceOf(card)?.kit || card}.${card}`, how: "clip", card, file: base(m[1]) });
  }
  for (const m of text.matchAll(/\/\*\s*kit:\s*([\w-]+)\.([\w-]+)\s*\*\//g)) {
    const part = `${m[1]}.${m[2]}`, f = functionsOf(m[1]);
    comments.push(part);
    add({ part, how: "port", ...(f && !(f.parts || []).some((p) => p.part === m[2]) ? { unknown: true } : {}) });
  }
  return { used, catchAll, offCard, comments, moves, text };
}
/**
 * The top-level keys of a card's typed `{ ... }` (its PARAMS) and each one's own text: [{ key, text }]. A key is `name:` or
 * `name?:`, or bare (`name?,` or the first `name,`) where it has no type; keys inside brackets or prose are not.
 */
function segments(params) {
  const s = String(params || ""), start = s.indexOf("{");
  if (start < 0) return [];
  const out = [];
  let depth = 0, expect = false, first = false, end = s.length;
  for (let i = start; i < s.length; i++) {
    const c = s[i];
    if ("{([".includes(c)) { depth++; if (depth === 1) expect = first = true; continue; }
    if ("})]".includes(c)) { depth--; if (depth === 0) { end = i; break; } continue; }
    if (depth === 1 && c === ",") { expect = true; first = false; continue; }
    if (depth === 1 && expect && /\S/.test(c)) {
      const m = /^([A-Za-z_$][\w$]*)(\?)?\s*(:)?/.exec(s.slice(i));
      // (`units: share?: number`: a mode's label, its keys after it)
      if (m?.[3] && /^\s*[A-Za-z_$][\w$]*\??\s*:/.test(s.slice(i + m[0].length))) { i += m[0].length - 1; continue; }
      if (m && (m[3] || ((m[2] || first) && /^\s*[,}]/.test(s.slice(i + m[0].length))))) out.push({ key: m[1], at: i });
      expect = false;
    }
  }
  return out.map((k, n) => ({ key: k.key, text: s.slice(k.at, out[n + 1]?.at ?? end) })).filter((k, n, a) => a.findIndex((x) => x.key === k.key) === n);
}

/** The JSON object that opens `s` (its first `{` to the brace that closes it), parsed; null for none. */
function leadingJson(s) {
  const at = s.indexOf("{");
  if (at < 0) return null;
  let d = 0, q = false;
  for (let i = at; i < s.length; i++) {
    const c = s[i];
    if (q) { if (c === "\\") i++; else if (c === '"') q = false; continue; }
    if (c === '"') q = true;
    else if (c === "{") d++;
    else if (c === "}" && --d === 0) return JSON.parse(s.slice(at, i + 1));
  }
  return null;
}

/**
 * A kit's dials (its card's DIALS, or its scene's first card's): [{ name, values?, range?: [[lo, hi], ...], def? }], each a
 * scene param or an option `opts.<call>.<option>` (set as params.opts.<call>.<option>); [] for none.
 */
function dialsOf(id) {
  const line = /^DIALS(?: \([^)]*\))?: (.*)$/m.exec(cardText(id))?.[1] || "";
  const home = /^on kits\/([\w-]+)\.md$/.exec(line)?.[1];
  if (home) return home === id ? [] : dialsOf(home);
  return line.split("; ").filter(Boolean).map((item) => {
    const m = /^(\S+?)(?:: (.*?))?(?: \(default (.*)\))?$/.exec(item);
    const spec = m[2] || "", d = { name: m[1] };
    if (/^-?[\d.]+\.\.-?[\d.]+(?:\/-?[\d.]+\.\.-?[\d.]+)*$/.test(spec)) d.range = spec.split("/").map((r) => r.split("..").map(Number));
    else if (spec) d.values = spec.split("|");
    if (m[3] !== undefined) d.def = m[3];
    return d;
  });
}

/**
 * A kit's shot as its plate sets it ({ kit, params }: its card's RECIPE), null for a kit with no card. `at` moves its dials:
 * 'max' or 'min' each ranged dial to its top or bottom (the lowest top, the highest bottom where its modes differ, so every
 * mode takes it), 'default' each dial with a default to it but those its id picks (variantOf); an option's under params.opts.<call>.
 */
function recipeOf(id, { at = null } = {}) {
  const line = /^RECIPE \([^)]*\): (.*)$/m.exec(cardText(id))?.[1];
  const shot = line ? leadingJson(line) : null;
  if (!shot || !at) return shot;
  const own = at === "default" ? Object.keys(variantOf(id)) : [];
  const lit = (s) => (/^-?\d+(?:\.\d+)?$/.test(s) ? Number(s) : s === "true" ? true : s === "false" ? false : s);
  // (a progress or an opacity at its bottom draws nothing, at its top stops the move: left as the plate sets it)
  for (const d of dialsOf(id).filter((x) => !/(?:^|\.)(?:reveal|alpha|opacity)$/.test(x.name))) {
    // (a dial the plate leaves unset is at its default already)
    const v = at === "default" ? (own.includes(d.name) || d.def === undefined || !(d.name in shot.params) ? undefined : lit(d.def))
      : d.range && (at === "max" ? Math.min(...d.range.map(([, hi]) => hi)) : Math.max(...d.range.map(([lo]) => lo)));
    if (v === undefined) continue;
    const [head, call, opt] = d.name.split(".");
    if (head !== "opts") shot.params[d.name] = v;
    else ((shot.params.opts ||= {})[call] ||= {})[opt] = v;
  }
  return shot;
}

/** The params of a kit's recipe that pick its variant (a value of a dial's own values, or a switch): what its id means beyond its scene. */
function variantOf(id) {
  const shot = recipeOf(id), dials = new Map(dialsOf(id).map((d) => [d.name, d]));
  return Object.fromEntries(Object.entries(shot?.params || {}).filter(([k, v]) => dials.get(k)?.values?.includes(String(v))));
}

/** A kit's motion strip at frame `frame` (the file, plates/strips/<id>.jpg), "" for a kit whose point is not time. */
const stripOf = (id, frame) => { const f = path.join(stripDir(frame), `${id}.jpg`); return fs.existsSync(f) ? f : ""; };
/** The folder of the still kits' range tiles at frame `frame` (plates/range/<kit>.jpg: its plate at its dials' default, bottom and top, then as set: scripts/plates.js --range). */
const rangeDir = (frame) => path.join(plateDir(frame), "range");
/** A kit's range tile at frame `frame`, "" for none. */
const rangeOf = (id, frame) => { const f = path.join(rangeDir(frame), `${id}.jpg`); return fs.existsSync(f) ? f : ""; };

const list = (dir, re) => { try { return fs.readdirSync(dir).filter((f) => re.test(f)).sort(); } catch { return []; } };

/**
 * Every plate as a kit: { id, medium, example, plate }, in MEDIUMS' order and, inside a medium, its examples in the
 * order its kit names them; then the kits no medium names. [] without plates.
 */
function catalog(frame = require("./frame").jobFrame()) {
  const dir = plateDir(frame);
  const examples = list(SCENES, /^example-[a-z0-9-]+\.ts$/).map((f) => f.slice(8, -3)).sort((a, b) => b.length - a.length);
  const owner = new Map();
  MEDIUMS.forEach((m, mi) => [...m.kit.matchAll(/example-([a-z0-9-]+)/g)].forEach(([, ex], k) => { if (!owner.has(ex)) owner.set(ex, { medium: m.key, rank: mi * 100 + k }); }));
  // (the HyperFrames example is the second engine, which any medium may take)
  owner.set("hyperframes", { medium: "any (the second engine: HTML, CSS, SVG and GSAP)", rank: 2e6 - 1 });
  const kits = list(dir, /^[a-z0-9-]+\.jpg$/).map((f) => {
    const id = f.slice(0, -4);
    const ex = examples.find((e) => id === e || id.startsWith(`${e}-`)) || null;
    const own = ex && owner.get(ex);
    const medium = own ? own.medium : "custom";
    return { id, medium, example: ex ? `example-${ex}` : null, plate: path.join(dir, f), rank: own ? own.rank : 2e6 };
  });
  // (the plate named as its example comes first: "freeze" before "freeze-drawn")
  return kits.sort((a, b) => a.rank - b.rank || (a.id === a.example?.slice(8) ? -1 : 0) - (b.id === b.example?.slice(8) ? -1 : 0) || a.id.localeCompare(b.id))
    .map(({ rank, ...k }) => k);
}

/** One kit by id, or null. */
const kit = (id) => (typeof id === "string" && id.trim() ? catalog().find((k) => k.id === id.trim().toLowerCase()) || null : null);
/** A kit's medium ("" for an unknown id). */
const mediumOf = (id) => kit(id)?.medium || "";

/** The kit names (lookprint's) a scene built in kit `id` calls: what its example calls, the common ones dropped; [] when unknown. */
const keysOf = (id) => exampleKeys(kit(id)?.example);
/**
 * What an example scene calls of lookprint's kit names, the common ones dropped; [] for none. An example that extends
 * another's class (example-plot) calls what that one calls too.
 */
function exampleKeys(example, seen = new Set()) {
  if (!example || seen.has(example)) return [];
  seen.add(example);
  try {
    const src = fs.readFileSync(path.join(SCENES, `${example}.ts`), "utf8");
    const cls = /\bextends\s+([\w$]+)/.exec(src)?.[1];
    const base = cls && new RegExp(`import\\s+${cls.replace(/\$/g, "\\$")}\\s+from\\s+['"]\\.\\/(example-[a-z0-9-]+)['"]`).exec(src)?.[1];
    return [...new Set([...kitOf([src]), ...exampleKeys(base, seen)])].filter((x) => !COMMON_KIT.has(x));
  } catch { return []; }
}

/**
 * How many of the `recent` reels (the ledger, newest first) used each kit: one that names it among its line kits
 * (`kits`), or whose measured look (look.measured.kit) calls what the kit's example calls. { id: count }.
 */
function usage(recent = []) {
  const keys = new Map();
  const out = {};
  for (const k of catalog()) {
    if (!keys.has(k.example)) keys.set(k.example, exampleKeys(k.example));
    const want = keys.get(k.example);
    out[k.id] = recent.filter((r) => (Array.isArray(r?.kits) && r.kits.includes(k.id))
      || (want.length && Array.isArray(r?.look?.measured?.kit) && want.some((x) => r.look.measured.kit.includes(x)))).length;
  }
  return out;
}

// Each plate's layout and its strip frames' (lib/looks.js layoutOf), kept by the files' mtimes: the reskin audit's demos.
const LAYOUTS = path.join(STATE_DIR, "kit-layouts.json");
/**
 * Every plate's layout at frame `frame`: { id: { key, plate: layout, strip: [layout, ...] } }, each decoded once and kept in
 * `file` until its plate or strip changes.
 */
function plateLayouts(frame = require("./frame").jobFrame(), { file = LAYOUTS } = {}) {
  const looks = require("./looks"), [cw, ch] = wide(frame) ? CELL.wide : CELL.tall, { w, h } = looks.sizeOf(cw, ch);
  let cache = {};
  try { cache = JSON.parse(fs.readFileSync(file, "utf8")); } catch { /* none kept yet */ }
  // (`cells` frames side by side, each w x h once scaled)
  const decode = (f, cells) => {
    const px = media.ffmpegBytes(["-i", f, "-vf", `scale=${w * cells}:${h}:flags=area,format=rgb24`, "-frames:v", "1", "-f", "rawvideo", "-"]);
    return Array.from({ length: cells }, (_, c) => {
      const cell = Buffer.alloc(w * h * 3);
      for (let y = 0; y < h; y++) px.copy(cell, y * w * 3, (y * w * cells + c * w) * 3, (y * w * cells + c * w + w) * 3);
      return looks.layoutOf(cell, w, h);
    });
  };
  const out = {};
  let changed = false;
  for (const k of catalog(frame)) {
    const strip = stripOf(k.id, frame), key = `${fs.statSync(k.plate).mtimeMs}:${strip ? fs.statSync(strip).mtimeMs : 0}`;
    if (cache[k.id]?.key === key) { out[k.id] = cache[k.id]; continue; }
    try {
      out[k.id] = { key, plate: decode(k.plate, 1)[0], strip: strip ? decode(strip, Math.max(1, Math.round(media.probe(strip).width / cw))) : [] };
      changed = true;
    } catch { /* a plate that does not decode is no demo to compare */ }
  }
  if (changed || Object.keys(cache).length !== Object.keys(out).length) {
    fs.mkdirSync(path.dirname(file), { recursive: true });
    fs.writeFileSync(file, JSON.stringify(out));
  }
  return out;
}

/**
 * The catalog tiled into boards in state/kit-boards/ (made once for a set of plates, kept until a plate changes):
 * [{ file, kits }], each board BOARD.cols x BOARD.rows plates in catalog order, read left to right and top to bottom, each
 * tile lettered with its id.
 * [] without plates.
 */
function boards(frame = require("./frame").jobFrame()) {
  const all = catalog(frame);
  const B = wide(frame) ? BOARD_WIDE : BOARD;
  const per = B.cols * B.rows;
  const out = [];
  for (let i = 0; i < all.length; i += per) {
    const kits = all.slice(i, i + per);
    // ("tiles": the boards whose motion kits show their strip in their tile; older ones are made again)
    const strips = kits.map((k) => stripOf(k.id, frame) || rangeOf(k.id, frame));
    const sig = fnv1a(`tiles|${B.tile}|${kits.map((k, n) => `${k.id}:${fs.statSync(k.plate).mtimeMs}:${strips[n] ? fs.statSync(strips[n]).mtimeMs : 0}`).join("|")}`).toString(36);
    const file = path.join(BOARDS, `board-${out.length + 1}-${sig}.jpg`);
    if (!fs.existsSync(file)) {
      fs.mkdirSync(BOARDS, { recursive: true });
      const part = `${file}.part.jpg`;
      const [w, h] = wide(frame) ? [B.tile, Math.round((B.tile * 9) / 16)] : [B.tile, Math.round((B.tile * 16) / 9)];
      // (each tile lettered with its id at its top left, so a writer names the tile it sees, never one counted to)
      const label = (k) => `drawtext=fontfile=Anybody-w1000-700.ttf:text=${k.id}:fontsize=17:fontcolor=white:borderw=3:bordercolor=black:x=5:y=5`;
      // (a kit whose point is time shows four of its strip's frames, left to right and top to bottom, in place of the one still; a
      // still kit with a range tile its default, bottom, top and plate setting)
      const [cw, ch] = wide(frame) ? CELL.wide : CELL.tall, hw = w / 2, hh = h / 2;
      const tile = (k, n) => {
        if (!strips[n]) return `[${n}:v]scale=${w}:${h},setsar=1,${label(k)}[t${n}]`;
        const cells = Math.max(4, Math.round(media.probe(strips[n]).width / cw)), pick = [0, 1, 2, 3].map((i) => Math.round((i * (cells - 1)) / 3));
        return [`[${n}:v]split=4${pick.map((_, i) => `[s${n}_${i}]`).join("")}`, ...pick.map((c, i) => `[s${n}_${i}]crop=${cw}:${ch}:${c * cw}:0,scale=${hw}:${hh},setsar=1[q${n}_${i}]`),
          `${pick.map((_, i) => `[q${n}_${i}]`).join("")}xstack=inputs=4:layout=0_0|${hw}_0|0_${hh}|${hw}_${hh}[m${n}]`, `[m${n}]${label(k)}[t${n}]`].join(";");
      };
      const scaled = kits.map(tile).join(";");
      const at = kits.map((_, n) => `${(n % B.cols) * w}_${Math.floor(n / B.cols) * h}`).join("|");
      try {
        // (xstack takes two inputs or more: a board of one plate is that plate, scaled)
        const graph = kits.length > 1 ? `${scaled};${kits.map((_, n) => `[t${n}]`).join("")}xstack=inputs=${kits.length}:layout=${at}:fill=black` : scaled.replace(/\[t0\]$/, "");
        media.ffmpeg([...kits.flatMap((k, n) => ["-i", strips[n] || k.plate]), "-filter_complex", graph, "-frames:v", "1", "-q:v", "4", part], { cwd: FONTS, timeoutMs: 60000 });
        fs.renameSync(part, file);
      } finally {
        fs.rmSync(part, { force: true });
      }
      // (the board it replaces, made from plates since changed, is never read again)
      const mine = `board-${out.length + 1}-`;
      for (const f of list(BOARDS, /^board-\d+-[a-z0-9]+\.jpg$/)) if (f.startsWith(mine) && path.join(BOARDS, f) !== file) fs.rmSync(path.join(BOARDS, f), { force: true });
    }
    out.push({ file, kits: kits.map((k) => k.id) });
  }
  return out;
}

// A strip's cell: 216 x 384 px on the upright frames, 320 x 180 on 16:9 (six cells: 1296 or 1920 px wide).
const CELL = { tall: [216, 384], wide: [320, 180] };
/**
 * `files` (stills of one frame, one or more) laid side by side as the strip image `out`, each cell lettered at its top left with its
 * `labels` entry (a time, a frame): a transition card's six frames or a kit's four, which the director reads as one picture.
 * `q`: ffmpeg's JPEG quality (2 best, 31 worst).
 */
function strip(files, labels, out, frame, { q = 3 } = {}) {
  const [w, h] = wide(frame) ? CELL.wide : CELL.tall;
  fs.mkdirSync(path.dirname(out), { recursive: true });
  const part = `${out}.part.jpg`;
  const label = (t) => `drawtext=fontfile=Anybody-w1000-700.ttf:text=${String(t).replace(/[^0-9a-zA-Z.+\-]/g, "")}:fontsize=16:fontcolor=white:borderw=3:bordercolor=black:x=5:y=5`;
  const graph = `${files.map((_, n) => `[${n}:v]scale=${w}:${h},setsar=1,${label(labels[n] ?? "")}[t${n}]`).join(";")};${files.map((_, n) => `[t${n}]`).join("")}${files.length > 1 ? `hstack=inputs=${files.length}` : "null"}`;
  try {
    media.ffmpeg([...files.flatMap((f) => ["-i", f]), "-filter_complex", graph, "-frames:v", "1", "-q:v", String(q), part], { cwd: FONTS, timeoutMs: 60000 });
    fs.renameSync(part, out);
  } finally {
    fs.rmSync(part, { force: true });
  }
}

/**
 * The motion kits' strips (the kits whose point is time: stripOf) stacked four to a page in state/kit-boards/motion-<n>-<sig>.jpg, each
 * row under a band lettered with its kit id (made once for a set of strips): [{ file, kits }]; [] for none. A still cannot show a
 * wind-up, a carry or a flight; the strip does.
 */
function motionBoards(frame = require("./frame").jobFrame()) {
  const ids = catalog(frame).map((k) => k.id).filter((id) => stripOf(id, frame));
  const out = [];
  for (let i = 0; i < ids.length; i += 4) {
    const page = ids.slice(i, i + 4), files = page.map((id) => stripOf(id, frame));
    const sig = fnv1a(`motion|${wide(frame)}|${files.map((f) => `${f}:${fs.statSync(f).mtimeMs}`).join("|")}`).toString(36);
    const file = path.join(BOARDS, `motion-${out.length + 1}-${sig}.jpg`);
    if (!fs.existsSync(file)) {
      stack(files, page, file, frame);
      for (const f of list(BOARDS, new RegExp(`^motion-${out.length + 1}-[a-z0-9]+[.]jpg$`))) if (path.join(BOARDS, f) !== file) fs.rmSync(path.join(BOARDS, f), { force: true });
    }
    out.push({ file, kits: page });
  }
  return out;
}

/**
 * The boards' legend for a prompt: per board, each tile in order with its kit id, its medium, `motion tile` for a tile of four frames of its strip (`range tile` for one of its dials), its
 * cost in ms a frame (the plates bench) and latest bench score out of 10 where it has them, and how many of `recent` used it.
 */
function legend(made, recent = []) {
  const used = usage(recent);
  const by = new Map(catalog().map((k) => [k.id, k]));
  return made.map((b, i) => `Board ${i + 1}, left to right, top to bottom: ${b.kits.map((id, n) => {
    const ms = msOf(id), sc = scoreOf(id);
    return `${n + 1}. ${id} (${by.get(id)?.medium || "custom"}${stripOf(id) ? "; motion tile" : rangeOf(id) ? "; range tile: default, bottom, top, plate" : ""}${ms ? `; ${isPage(id) ? `its page ${PAGE_S} s a beat second, then ` : ""}${Math.round(ms)} ms a frame` : ""}${sc ? `; bench ${sc.overall}` : ""}${recent.length ? `; ${used[id] || 0} of the last ${recent.length} reels` : ""})`;
  }).join("; ")}`).join("\n");
}

/**
 * How a looks-<name> kit fails (its card in engine/src/engine/looks.ts, LOOKS[name].fails), the judges' check on its stills;
 * a variant plate (looks-crt-chart) is its look's; "" for any other kit.
 */
function lookFails(id) {
  const name = /^looks-([a-z]+)(?:-[a-z0-9-]+)?$/.exec(typeof id === "string" ? id.trim().toLowerCase() : "")?.[1];
  if (!name) return "";
  try {
    return new RegExp(`^  ${name}: \\{ is: '(?:[^'\\\\]|\\\\.)*', fails: '((?:[^'\\\\]|\\\\.)*)' \\},$`, "m").exec(fs.readFileSync(LOOKS_TS, "utf8"))?.[1] || "";
  } catch {
    return "";
  }
}

/**
 * Strip images (`files`, one frame each) stacked into one board `out`, each row under a band lettered with its `labels` entry:
 * the cut board's page of cards, the card named on the band a director reads the strip beneath it by.
 */
function stack(files, labels, out, frame) {
  const [w, h] = wide(frame) ? CELL.wide : CELL.tall;
  const band = 24;
  fs.mkdirSync(path.dirname(out), { recursive: true });
  const part = `${out}.part.jpg`;
  const label = (t) => `drawtext=fontfile=Anybody-w1000-700.ttf:text=${String(t).replace(/[^0-9a-zA-Z.+-]/g, "")}:fontsize=18:fontcolor=white:x=6:y=3`;
  const rows = files.map((_, n) => `[${n}:v]pad=${w * 6}:${h + band}:0:${band}:black,${label(labels[n] ?? "")}[r${n}]`).join(";");
  const graph = files.length > 1 ? `${rows};${files.map((_, n) => `[r${n}]`).join("")}vstack=inputs=${files.length}` : rows.slice(0, -4);
  try {
    media.ffmpeg([...files.flatMap((f) => ["-i", f]), "-filter_complex", graph, "-frames:v", "1", "-q:v", "4", part], { cwd: FONTS, timeoutMs: 60000 });
    fs.renameSync(part, out);
  } finally {
    fs.rmSync(part, { force: true });
  }
}

/**
 * The keys a scene's `// params: { ... }` header names, { keys: [{key, optional}] }, or null when its header names none
 * as an object (prose, or no header). Only keys at the header's outer brace count: those inside parentheses, nested
 * objects or quotes are their details. The engine reads headers the same way (engine.ts headerKeys).
 */
function headerKeys(src) {
  const at = /^\/\/ params:\s*\{/m.exec(src);
  if (!at) return null;
  const text = src.slice(at.index).split(/\r?\n/).filter((l, i) => i === 0 || l.startsWith("//")).map((l) => l.replace(/^\/\/ ?(params:)?/, "")).join("\n");
  const keys = [];
  // (`prev`: the last character that was not white space; a key follows "{", "," or "+")
  let depth = 0, quote = "", prev = "";
  for (let i = text.indexOf("{"); i < text.length; i++) {
    const c = text[i];
    if (quote) { if (c === quote) quote = ""; continue; }
    if (/\s/.test(c)) continue;
    if ((c === "'" || c === '"' || c === "`") && ":,[({|=+?".includes(prev)) { quote = c; prev = c; continue; }
    if ("{[(".includes(c)) { depth++; prev = c; continue; }
    if ("}])".includes(c)) { if (--depth === 0) break; prev = c; continue; }
    // (a bare key, `{ technique, ...` or `ink?,`, has no type: the first one, or one marked optional)
    const m = depth === 1 && "{,+".includes(prev) ? /^([A-Za-z_$][\w$]*)(\??)(?::|(?=[,}]))/.exec(text.slice(i)) : null;
    if (m && (m[0].endsWith(":") || m[2] || prev === "{")) { keys.push({ key: m[1], optional: m[2] === "?", first: !text.slice(0, i).includes("\n") }); i += m[0].length - 1; prev = m[0].endsWith(":") ? ":" : m[0].slice(-1); continue; }
    prev = c;
  }
  return keys.length ? { keys } : null;
}

function sceneKeys(file, dir = SCENES) {
  for (const d of [dir, SCENES]) { try { return headerKeys(fs.readFileSync(path.join(d, `${file}.ts`), "utf8")); } catch { /* next */ } }
  return null;
}

/** The keys scene `file`'s header names (headerKeys), or null for no scene or no such header. */
function sceneKeys(file) {
  try { return headerKeys(fs.readFileSync(path.join(SCENES, `${file}.ts`), "utf8")); } catch { return null; }
}

/** The scene file a recipe or shot plays: its own scene, else its kit's example; null when neither names one. */
function sceneOf(shot) {
  if (typeof shot?.scene === "string" && shot.scene.trim()) return shot.scene.trim().replace(/\.ts$/, "");
  const id = typeof shot?.kit === "string" ? shot.kit.trim().toLowerCase() : "";
  if (!id) return null;
  if (id.startsWith("example-")) return id;
  return catalog().find((k) => k.id === id)?.example || null;
}

module.exports = { headerKeys, sceneKeys, sceneOf, BOARDS, cardText, choiceOf, functionsOf, MOVES, KINDS, carryOf, callsIn, cardsOf, scenesOf, studyHash, studyState, PLUMBING, moveIndex, partsFor, partsBy, partLine, staleLine, clipsOf, partsIn, plateLayouts, LAYOUTS, segments, dialsOf, recipeOf, variantOf, stripOf, rangeOf, msTable, msOf, renderS, engineMs, costText, isPage, PAGE_S, scoreOf, latestScores, motionBoards, catalog, kit, mediumOf, keysOf, usage, boards, legend, lookFails, strip, stack, PLATES, PLATES_WIDE, plateDir, stripDir, rangeDir, cardDir, BOARD, BOARD_WIDE };
