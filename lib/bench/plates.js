/**
 * The film engine's plates: a fixed set of stills of the code-drawn kit's example scenes (engine/src/scenes/
 * example-*.ts), rendered the same way on any machine from what git tracks: bench/plates/plates.json (the
 * plates, each with the words its examples find in the narration) and bench/plates/media/ (the few pictures an
 * example draws through). One call lays the plates back to back on one timeline in a fresh
 * copy of the engine, takes every still in one render and each plate's cost per frame in a short one, so a change
 * to the kit is seen, and timed, on the same frames every run.
 *
 * A plate: `id`, `scene` (the example, its file name without .ts), `medium` (a key of lib/mediums.js, or
 * "transition" for a seam), `seconds` (its span on the timeline), `at` (1-3 times in seconds into the span: its
 * stills), `params` (its entry's, {} for the example's defaults), `what` (what the frame shows) and `said` (the
 * words its examples look up in the narration, [{w, at, end}] in seconds into its span, so they move with it). A seam or a
 * carried cut also has `from` {scene, params, seconds, overlap, medium}: the picture it cuts out of, an entry of
 * its own from the span's start to the cut (`seconds` into the span) that runs on `overlap` s under the plate's
 * entry (the seam's length; none for a hard cut); and a carried cut has `handoff`, the Handoff both entries are
 * given (engine/src/engine/handoff.ts) with its `t` set to the cut: `in` on the plate and `out` on the picture it
 * cuts out of, or `handoff` on an example-transition side (its relook's registration). `source` says where a
 * picture in media/ comes from; `fails` how the kit fails, with its numbers (lines its card leads FAILS with). `read` is a judge read of the plate (a Claude read of its still beside its source's frames): `on` (the
 * date), `against` (what it was held beside) and `says` (the verdict), which the kit's card carries (scripts/kit-cards.js). `frames` gives, by frame other than 9:16 (lib/frame.js), the `params` merged over the
 * plate's and the `handoff` that replaces its at that frame: a seam's anchors are screen px, written for 9:16.
 * `plates` {id: at} names the kit plates its stills publish ({} for none: a card's pair); `cards` {card id: [6 seconds into the span]}
 * and `strips` {kit id: [4-6 seconds]} take more stills, which scripts/plates.js lays side by side as the strip of a transition
 * card (library/craft/cuts) and of a kit's motion (engine/plates/strips): 2 frames before a seam, 3 through it, 1 after.
 * `layers` [{scene, layer, params}] draws more kits in the plate's own beat, each an entry over its span (id
 * <id>-l<n>) at that `layer` (engine.ts TimelineEntry.layer: over the beat when positive, under it when negative),
 * usually with `params.ground: 'none'`: several kits in one beat.
 */
const fs = require("fs");
const path = require("path");
const config = require("../../config");
const { prepareEngine, framedFormat, writeEngineData, stopEngineServers, renderEnv, engineMissing, castRoles, bun, ENGINE_DIR } = require("../filmEngine");
const { runTree } = require("../util/proc");
const { ffmpeg } = require("../util/media");
const { removeTree } = require("../cleanup");
const { MEDIUM_KEYS } = require("../mediums");
const { FACTORY_ROOT } = require("../util/paths");
const { FRAMES } = require("../frame");
const { logger } = require("../util/log");
const hfguard = require("../util/hfguard");
const liftguard = require("../util/liftguard");
const { depthBeside, clipStill } = liftguard;
const { fnv1a } = require("../util/hash");

/** The plates, their narration and their pictures (tracked by git). */
const PLATES_DIR = path.join(FACTORY_ROOT, "bench", "plates");
const MANIFEST = path.join(PLATES_DIR, "plates.json");
const MEDIA = path.join(PLATES_DIR, "media");
/** The casts a plate is rendered in (bench/plates/looks.json): each plate names one as its `look`. */
const LOOKS = path.join(PLATES_DIR, "looks.json");
// (every role a cast sets, so no seed colour or face is left in a plate: engine/src/look.ts PALETTE and TYPE)
const PALETTE_ROLES = ["ink", "ink2", "graphite", "ash", "bone", "signal", "ember", "blood", "acid"];
const TYPE_ROLES = ["key", "claim", "label", "tag"];
/**
 * The clips the plates draw through, as recipes rather than files (git would carry megabytes of frames): each made the
 * first time a plate needs it, into FETCHED (ignored by git), then copied in like media/. A recipe is a licensed video
 * file's address with its sha1 (the very file whose licence was read) and the stretch cut from it, or a stretch of one
 * of the engine's own examples rendered; then the lift gate's runs on it (`lift`: its argument lists: a matte, a track).
 */
const CLIPS = path.join(PLATES_DIR, "clips.json");
const FETCHED = path.join(PLATES_DIR, "fetched");
// (Commons asks for a User-Agent naming the tool; never a person's address)
const FETCH_UA = "content-factory-plates/1.0 (the engine's example plates)";
const SCENES = path.join(ENGINE_DIR, "src/scenes");
/** Where the first plate starts: an entry at 0 opens the film, and several examples draw their hook there instead. */
const LEAD = 0.5;
/** The stills' folder in the workspace (render.ts writes only inside the engine's folder). */
const STILLS = "out/plates";
/** How long a plate's cost per frame is measured, from its first still. */
const PERF_SECONDS = 1;
/** How long a showcase clip plays (renderPlates `clips`), unless asked otherwise. */
const CLIP_SECONDS = 4;
// Params an example finds in the narration under names of their own (the others end in Word or Words, or are
// `word` or `words`).
const WORD_PARAMS = { "example-letters": ["dive"] };
// The params a carried cut's Handoff goes in, [on the plate, on the picture it cuts out of], by scene (else in, out).
const HANDOFF_KEYS = { "example-transition": ["handoff", "handoff"] };

const r2 = (x) => Math.round(x * 100) / 100;
const r3 = (x) => Math.round(x * 1000) / 1000;
const num = (x) => typeof x === "number" && Number.isFinite(x);
const isObj = (x) => x !== null && typeof x === "object" && !Array.isArray(x);
/** A file as a message names it: from the factory's folder when it is inside it. */
const rel = (p) => { const r = path.relative(FACTORY_ROOT, p); return r.startsWith("..") || path.isAbsolute(r) ? p : r.split(path.sep).join("/"); };
const isExample = (name) => typeof name === "string" && /^example-[a-z0-9-]+$/.test(name) && fs.existsSync(path.join(SCENES, `${name}.ts`));
const knownMedium = (m) => MEDIUM_KEYS.includes(m);
/** A still's time as its file names it ("2.4" for 2.4 s into the plate). */
const stamp = (at) => String(r2(at));

/** The type library's tier of each family key (engine/fonts/fonts.json: text, display or novelty), { family: tier }; {} when it cannot be read. */
function faceTiers() {
  try { return Object.fromEntries(JSON.parse(fs.readFileSync(path.join(ENGINE_DIR, "fonts", "fonts.json"), "utf8")).faces.flatMap((f) => f.files.map((x) => [x.family, f.tier]))); } catch { return {}; }
}

/**
 * The casts, { name: { from, tier?, palette, type } } (a `tier` cast sets all four type roles from that tier of the type library): every palette role a #RRGGBB, type roles the type library's family keys,
 * `from` the gold reel it is cast after. One that cannot be read or is incomplete throws, naming it.
 */
function loadLooks(file = LOOKS) {
  let looks;
  try { looks = JSON.parse(fs.readFileSync(file, "utf8")).looks; } catch (e) { throw new Error(`${rel(file)} is not readable JSON (${e.message})`); }
  if (!isObj(looks) || !Object.keys(looks).length) throw new Error(`${rel(file)} has no looks`);
  const tiers = faceTiers();
  for (const [name, l] of Object.entries(looks)) {
    const bad = !isObj(l) ? "is not an object"
      : typeof l.from !== "string" || !/^gold-[a-z0-9-]+$/.test(l.from) ? "names no gold reel it is cast after (from)"
      : !isObj(l.palette) || PALETTE_ROLES.some((r) => !/^#[0-9A-F]{6}$/i.test(l.palette[r] ?? "")) || Object.keys(l.palette).some((r) => !PALETTE_ROLES.includes(r)) ? `palette is not every role of ${PALETTE_ROLES.join(", ")} as #RRGGBB`
      : !isObj(l.type) || TYPE_ROLES.some((r) => typeof l.type[r] !== "string" || !/^[A-Za-z][A-Za-z0-9-]*$/.test(l.type[r])) || Object.keys(l.type).some((r) => !TYPE_ROLES.includes(r)) ? `type is not every role of ${TYPE_ROLES.join(", ")} as a family key`
      : l.tier !== undefined && TYPE_ROLES.some((r) => tiers[l.type[r]] !== l.tier) ? `is a ${l.tier}-tier cast but ${TYPE_ROLES.filter((r) => tiers[l.type[r]] !== l.tier).map((r) => `${r} ${l.type[r]}`).join(", ")} is not a ${l.tier}-tier face of engine/fonts/fonts.json`
      : "";
    if (bad) throw new Error(`${rel(file)}: look ${name} ${bad}`);
  }
  return looks;
}

/** Why a plate cannot be rendered ("" when it can); `looks` the cast names it may take. */
function plateProblem(p, looks = []) {
  if (!isObj(p)) return "not an object";
  if (typeof p.id !== "string" || !/^[a-z0-9][a-z0-9-]*$/.test(p.id)) return "no id (lower-case letters, digits and dashes)";
  if (!looks.includes(p.look)) return `look ${JSON.stringify(p.look)} is not one of ${looks.join(", ")} (bench/plates/looks.json)`;
  if (!isExample(p.scene)) return `scene ${JSON.stringify(p.scene)} is not an example in engine/src/scenes`;
  if (p.medium !== "transition" && !knownMedium(p.medium)) return `medium ${JSON.stringify(p.medium)} is not one of ${MEDIUM_KEYS.join(", ")} or transition`;
  if (!num(p.seconds) || p.seconds <= 0) return "seconds is not a positive number";
  if (!Array.isArray(p.at) || p.at.length < 1 || p.at.length > 3 || !p.at.every((t) => num(t) && t >= 0 && t < p.seconds)) return `at is not 1-3 times inside its ${p.seconds} s`;
  if (new Set(p.at.map(stamp)).size !== p.at.length) return "two of its stills are at the same time";
  if (p.plates !== undefined && (!isObj(p.plates) || Object.entries(p.plates).some(([id, t]) => !/^[a-z0-9][a-z0-9-]*$/.test(id) || !p.at.some((a) => num(t) && stamp(a) === stamp(t))))) return "plates is not { id: one of its at times } (the kit plates its stills publish, {} for none)";
  for (const [key, n] of [["cards", [6, 6]], ["strips", [4, 6]]]) {
    if (p[key] === undefined) continue;
    const bad = !isObj(p[key]) || Object.entries(p[key]).some(([id, ts]) => !/^[a-z][a-z0-9-]*$/.test(id) || !Array.isArray(ts) || ts.length < n[0] || ts.length > n[1] || !ts.every((t, i) => num(t) && t >= 0 && t < p.seconds && (i === 0 || t > ts[i - 1])));
    if (bad) return `${key} is not { id: [${n[0] === n[1] ? n[0] : `${n[0]}-${n[1]}`} rising seconds inside its ${p.seconds} s] }`;
  }
  if (!isObj(p.params)) return "params is not an object";
  if (typeof p.what !== "string" || !p.what.trim()) return "no what (the line on what the frame shows)";
  if (p.source !== undefined && typeof p.source !== "string") return "source is not a line";
  if (p.fails !== undefined && !(Array.isArray(p.fails) && p.fails.length && p.fails.every((f) => typeof f === "string" && f.trim()))) return "fails is not a list of lines (how the kit fails, with its numbers)";
  if (p.read !== undefined && !(isObj(p.read) && /^\d{4}-\d\d-\d\d$/.test(p.read.on) && [p.read.against, p.read.says].every((x) => typeof x === "string" && x.trim()))) return "read is not { on (a date), against (what the plate was held beside), says (the verdict) }";
  if (p.frames !== undefined) {
    if (!isObj(p.frames)) return "frames is not an object";
    const bad = Object.entries(p.frames).find(([f, o]) => !FRAMES[f] || f === "9:16" || !isObj(o) || Object.keys(o).some((k) => !["params", "handoff"].includes(k) || !isObj(o[k])));
    if (bad) return `frames.${bad[0]} is not a frame other than 9:16 with only params and handoff objects`;
  }
  if (p.said !== undefined) {
    if (!Array.isArray(p.said)) return "said is not a list of words";
    const bad = p.said.findIndex((w, i) => !isObj(w) || typeof w.w !== "string" || !w.w.trim() || !num(w.at) || !num(w.end) || w.at < 0 || w.end <= w.at || w.end > p.seconds || (i > 0 && w.at < p.said[i - 1].end));
    if (bad >= 0) return `said's word ${bad + 1} is not {w, at, end} inside its ${p.seconds} s, after the word before it`;
  }
  if (p.layers !== undefined && (!Array.isArray(p.layers) || !p.layers.length || p.layers.some((l) => !isObj(l) || !isExample(l.scene) || !Number.isInteger(l.layer) || l.layer === 0 || (l.params !== undefined && !isObj(l.params))))) return "layers is not [{scene (an example), layer (a whole number, not 0), params}]";
  if (p.from === undefined) {
    if (p.medium === "transition") return "a transition has no `from` (the picture it cuts out of)";
    if (p.handoff !== undefined) return "a handoff needs `from` (the picture it carries out of)";
    return "";
  }
  const f = p.from;
  if (!isObj(f)) return "from is not an object";
  if (!isExample(f.scene)) return `from.scene ${JSON.stringify(f.scene)} is not an example in engine/src/scenes`;
  if (f.medium !== undefined && !knownMedium(f.medium)) return `from.medium ${JSON.stringify(f.medium)} is not one of ${MEDIUM_KEYS.join(", ")}`;
  if (f.params !== undefined && !isObj(f.params)) return "from.params is not an object";
  if (!num(f.seconds) || f.seconds <= 0 || f.seconds >= p.seconds) return `from.seconds (the cut) is not inside its ${p.seconds} s`;
  const overlap = f.overlap ?? 0;
  if (!num(overlap) || overlap < 0 || f.seconds + overlap >= p.seconds) return "from.overlap is not 0 or more, ending before the plate does";
  if (p.handoff !== undefined && !isObj(p.handoff)) return "handoff is not an object";
  return "";
}

/**
 * The plates, in the manifest's order (all of them, or those `only` names). A manifest that cannot be read, a
 * plate that cannot be rendered or an id used twice throws, and so does an id `only` names that has no plate.
 */
function loadPlates({ only = null, file = MANIFEST, looks = Object.keys(loadLooks()) } = {}) {
  let plates;
  try { plates = JSON.parse(fs.readFileSync(file, "utf8")); } catch (e) { throw new Error(`${rel(file)} is not readable JSON (${e.message})`); }
  if (!Array.isArray(plates)) throw new Error(`${rel(file)} is not an array of plates`);
  if (only) {
    const missing = only.filter((id) => !plates.some((p) => p.id === id));
    if (missing.length) throw new Error(`no plate ${missing.join(", ")} in ${rel(file)} (its plates: ${plates.map((p) => p.id).join(", ")})`);
    plates = plates.filter((p) => only.includes(p.id));
  }
  // (a plate with `from` also takes <id>-from, the entry of the picture it cuts out of)
  const ids = new Set(), kits = new Set();
  plates.forEach((p, i) => {
    const problem = plateProblem(p, looks);
    if (problem) throw new Error(`${rel(file)}: plate ${i + 1}${typeof p?.id === "string" ? ` (${p.id})` : ""}: ${problem}`);
    for (const id of entryIds(p)) {
      if (ids.has(id)) throw new Error(`${rel(file)}: plate ${i + 1} (${p.id}): the id ${id} is taken twice`);
      ids.add(id);
    }
    for (const id of Object.keys(publishes(p))) {
      if (kits.has(id)) throw new Error(`${rel(file)}: plate ${i + 1} (${p.id}): the kit plate ${id} is published twice`);
      kits.add(id);
    }
    for (const { kind, id } of strips(p)) {
      if (kits.has(`${kind}:${id}`)) throw new Error(`${rel(file)}: plate ${i + 1} (${p.id}): the ${kind} strip ${id} is published twice`);
      kits.add(`${kind}:${id}`);
    }
  });
  return plates;
}

/**
 * What each plate was last rendered from (bench/plates/hashes.json: { frame: { plate id: hash of its example scene file } }), so a scene
 * changed since names the plates it made stale. shortcut: the scene file only (and the one a seam comes from), never the
 * graphics modules it calls: a kit module's change re-plates its kits by hand, node scripts/plates.js <kit ids>.
 */
const HASHES = path.join(PLATES_DIR, "hashes.json");
const hashesOf = (file) => { try { return JSON.parse(fs.readFileSync(file, "utf8")); } catch { return {}; } };
// (the scene's code: its leading `//` header is the manual's, so an edit of the header never makes a plate stale)
const codeHash = (src) => fnv1a(String(src).replace(/\r\n/g, "\n").replace(/^(?:\/\/.*\n)+/, "")).toString(36);
const sceneHash = (p) => [p.scene, p.from?.scene].filter(Boolean).map((s) => codeHash(fs.readFileSync(path.join(SCENES, `${s}.ts`), "utf8"))).join("+");
/** The plates (manifest entries) whose scene file differs from the one they were rendered from at `frame` (never rendered: stale too). */
const stale = (frame, plates = loadPlates(), file = HASHES) => { const got = hashesOf(file)[frame] || {}; return plates.filter((p) => got[p.id] !== sceneHash(p)); };
/** Records that plates `done` (manifest entries) were rendered at `frame` from the scene files as they are; the ones no manifest plate names are forgotten. */
function recordHashes(frame, done, all = loadPlates(), file = HASHES) {
  const all_ = hashesOf(file), keep = new Set(all.map((p) => p.id));
  const mine = Object.fromEntries(Object.entries(all_[frame] || {}).filter(([id]) => keep.has(id)));
  for (const p of done) mine[p.id] = sceneHash(p);
  const out = { ...all_, [frame]: Object.fromEntries(Object.entries(mine).sort(([a], [b]) => a.localeCompare(b))) };
  fs.writeFileSync(file, `${JSON.stringify(out, null, 1)}\n`);
}

/**
 * Writes what each kit costs a frame (bench/plates/ms.json: { on: the machine, at, ms: { kit id: ms } }, read by lib/kits.js msTable): `ms` by kit,
 * as scripts/plates.js --ms timed the plates; a kit no manifest plate publishes is dropped.
 */
function recordMs(ms, all = loadPlates(), file = path.join(PLATES_DIR, "ms.json")) {
  const keep = new Set(all.flatMap((p) => Object.keys(publishes(p)))), m = require("../machine").identity();
  const out = { on: `${m.gpu || m.platform}, ${m.ramGb} GB`, at: new Date().toISOString().slice(0, 10), ms: Object.fromEntries(Object.entries(ms).filter(([id]) => keep.has(id)).sort(([a], [b]) => a.localeCompare(b))) };
  fs.writeFileSync(file, `${JSON.stringify(out, null, 1)}
`);
}

/** The kit plates (engine/plates/<id>.jpg) a plate's stills publish, { id: at }: its `plates`, else its own id at its first still. */
const publishes = (p) => p.plates ?? { [p.id]: p.at[0] };

/** The strips a plate publishes: [{ kind: "card" | "kit", id, times }] (a card's is library/craft/cuts/<id>.jpg, a kit's engine/plates/strips/<id>.jpg). */
const strips = (p) => [...Object.entries(p.cards ?? {}).map(([id, times]) => ({ kind: "card", id, times })), ...Object.entries(p.strips ?? {}).map(([id, times]) => ({ kind: "kit", id, times }))];

/** Every time a plate is taken at, in seconds into its span: its `at` stills and its strips' frames, each once, in order. */
const takenAt = (p) => { const seen = new Set(); return [...p.at, ...strips(p).flatMap((s) => s.times)].filter((t) => !seen.has(stamp(t)) && seen.add(stamp(t))).sort((a, b) => a - b); };

/** The plate as it is drawn at `frame`: its `frames` entry for that frame over it. */
function atFrame(p, frame) {
  const o = p.frames?.[frame];
  return o ? { ...p, params: { ...p.params, ...o.params }, ...(o.handoff ? { handoff: o.handoff } : {}) } : p;
}

/** The timeline entries a plate takes: its own, after the one of the picture it cuts out of, then its layers'. */
const entryIds = (p) => [...(p.from ? [`${p.id}-from`] : []), p.id, ...(p.layers ?? []).map((_, i) => `${p.id}-l${i + 1}`)];

/**
 * Where each plate runs: back to back from LEAD, in order, each {plate, start, end, cut} (cut: where its own entry
 * starts, after the picture it cuts out of), and the film's length, `seconds`.
 */
function layout(plates) {
  let t = LEAD;
  const spans = plates.map((plate) => {
    const start = r3(t), end = r3(t + plate.seconds);
    t = end;
    return { plate, start, end, cut: plate.from ? r3(start + plate.from.seconds) : start };
  });
  return { spans, seconds: r3(t) };
}

/**
 * The timeline's entries for `plates` laid out: {id, scene, start, end, medium, params} each. A plate with `from`
 * gives the picture it cuts out of first (id <id>-from), running on under its own entry for the overlap; a
 * carried cut's Handoff, its `t` the cut, goes to both (HANDOFF_KEYS).
 */
function timelineEntries(plates) {
  return layout(plates).spans.flatMap(({ plate: p, start, end, cut }) => {
    const h = p.handoff ? { ...p.handoff, t: cut } : null;
    const own = { id: p.id, scene: p.scene, start: cut, end, medium: p.medium, params: h ? { ...p.params, [(HANDOFF_KEYS[p.scene] ?? ["in", "out"])[0]]: h } : p.params };
    const layers = (p.layers ?? []).map((l, i) => ({ id: `${p.id}-l${i + 1}`, scene: l.scene, start: cut, end, layer: l.layer, params: l.params ?? {} }));
    if (!p.from) return [own, ...layers];
    const fromParams = p.from.params ?? {};
    const from = { id: `${p.id}-from`, scene: p.from.scene, start, end: r3(cut + (p.from.overlap ?? 0)), medium: p.from.medium ?? null, params: h ? { ...fromParams, [(HANDOFF_KEYS[p.from.scene] ?? ["in", "out"])[1]]: h } : fromParams };
    return [from, own, ...layers];
  });
}

/** src/timeline.ts for `plates`: their entries, back to back (timelineEntries), each with its medium and params. */
function timelineSource(plates) {
  const q = JSON.stringify;
  const rows = timelineEntries(plates).map((e) => `    { id: ${q(e.id)}, load: scene(${q(e.scene)}), start: ${e.start}, end: ${e.end}, ${e.medium ? `medium: ${q(e.medium)}, ` : ""}${e.layer ? `layer: ${e.layer}, ` : ""}params: ${q(e.params)} },`);
  return [
    "// The film engine's plates (factory/bench/plates/plates.json) back to back, written by factory/lib/bench/plates.js.",
    "import type { TimelineEntry } from './engine/engine';",
    "import type { SceneClass } from './engine/scene';",
    "",
    "const modules = import.meta.glob<{ default: SceneClass }>('./scenes/*.ts');",
    "const scene = (name: string) => () => {",
    "  const m = modules[`./scenes/${name}.ts`];",
    "  return m ? m() : Promise.reject(new Error(`scene module not found: scenes/${name}.ts`));",
    "};",
    "",
    "export function makeTimeline(): TimelineEntry[] {",
    "  return [",
    ...rows,
    "  ];",
    "}",
    "",
  ].join("\n");
}

/**
 * The narration for `plates` laid out, as the voice module gives it ({words: [{w, start, end, scene}], scenes:
 * [{scene, start, end}]}): each plate's `said`, placed where its span starts, its line its place among them.
 */
function voiceFor(plates) {
  const words = layout(plates).spans.flatMap(({ plate, start }, i) => (plate.said ?? []).map((w) => ({ w: w.w, start: r3(start + w.at), end: r3(start + w.end), scene: i + 1 })));
  const lines = [...new Set(words.map((w) => w.scene))];
  return { words, scenes: lines.map((scene) => { const ws = words.filter((w) => w.scene === scene); return { scene, start: ws[0].start, end: ws[ws.length - 1].end }; }) };
}

/**
 * The words an example looks up in the narration through these params (the values of keys ending in Word, of
 * `word`, the items of keys ending in Words and of `words`, at any depth, and the scene's own WORD_PARAMS).
 */
function paramWords(params, scene) {
  const out = [];
  const own = WORD_PARAMS[scene] ?? [];
  const walk = (v, key) => {
    if (typeof v === "string") { if (/^(\w*Word|word)$/.test(key) || own.includes(key)) out.push(v); }
    else if (Array.isArray(v)) for (const x of v) walk(x, /^(\w*Words|words)$/.test(key) ? "word" : key);
    else if (isObj(v)) for (const [k, x] of Object.entries(v)) walk(x, /^(\w*Words|words)$/.test(key) ? "word" : k);
  };
  walk(params, "");
  return out.filter((w) => w.trim());
}

/** The words a plate's entries look up in the narration: [{q, entry}], entry "from" (the picture it cuts out of) or "own". */
const wordsOf = (p) => [
  ...(p.from ? paramWords(p.from.params ?? {}, p.from.scene).map((q) => ({ q, entry: "from" })) : []),
  ...paramWords(p.params, p.scene).map((q) => ({ q, entry: "own" })),
];

/**
 * A line of a render's output that is an error of one of these entries (ids are lower-case letters, digits and
 * dashes): its scene error ("[id] Error: ..." under SCENE ERRORS) or the page's own line for it ("scene id
 * failed", "scene id render error"). A legibility note that names the entry is not one.
 */
const errorLine = (ids) => new RegExp(`^\\[(${ids.join("|")})\\] |scene (${ids.join("|")}) (failed|render error)`);
/** A legibility note on one of these entries (words cut by the frame, outside the safe area, type over type): the engine names its entry in it, "in [id]". */
const noteLine = (ids) => new RegExp(`legibility: .*\\[(${ids.join("|")})\\]`);

/** The line `render.ts perf` prints its timing on (kept whole: a long legibility log would push it out of the output's tail). */
const PERF_LINE = /frames \d+\s+avg ([\d.]+)ms/;

/** One render.ts call in the workspace, as the factory runs its renders, the error lines and legibility notes of `plates` kept whole. */
const render = (workDir, args, timeoutMs, plates) => runTree(bun(), ["scripts/render.ts", ...args.map(String)], { cwd: workDir, timeoutMs, env: renderEnv(), keep: new RegExp(`${errorLine(plates.flatMap(entryIds)).source}|${noteLine(plates.flatMap(entryIds)).source}|^${PERF_LINE.source}`) });

/** The lines of a render's output that are errors of a plate's entries (or, with `re`, that match it), or "". */
function linesOf(out, p, re = errorLine(entryIds(p))) {
  return [...new Set(String(out).split(/\r?\n/).map((l) => l.trim()).filter((l) => re.test(l)))].join("\n");
}

/** A render's legibility notes on a plate's entries, each from where it says "legibility:", or "". */
const notesOf = (out, p) => linesOf(out, p, noteLine(entryIds(p))).split("\n").map((l) => l.replace(/^.*?legibility: /, "")).filter(Boolean).join("\n");

/** A failed render's last lines, for a plate with nothing of its own to show for it. */
const tailOf = (out) => String(out).trim().split(/\r?\n/).slice(-8).join("\n");

/**
 * The HyperFrames beats the plates play (example-hyperframes): a plate whose params give `html`, a beat's whole
 * index.html, has it rendered through the film agent's own gate (lib/util/hfguard.js, `run` here) as hf/plate-<n>/ in
 * the workspace `dir` (n: its place among `plates`), and plays it by that name. Returns, by plate, the params its
 * entry takes (`html` swapped for `beat`) and why its beat was not rendered (null when it was, or it has none).
 */
function renderBeats(dir, plates, run = hfguard.run) {
  // (marked a plate bench, so the HyperFrames gate reads its casts as the plates' looks, never a film's)
  fs.mkdirSync(dir, { recursive: true });
  fs.writeFileSync(path.join(dir, hfguard.PLATE_BENCH), "");
  return plates.map((p, i) => {
    if (typeof p.params?.html !== "string") return { params: p.params, error: null };
    const { html, ...rest } = p.params, beat = `plate-${i + 1}`, folder = path.join(dir, "hf", beat);
    fs.mkdirSync(folder, { recursive: true });
    fs.writeFileSync(path.join(folder, "index.html"), html);
    let error = null;
    try {
      const r = run(["render", beat], { workspace: dir });
      if (r.status !== 0) error = `its HyperFrames beat did not render: ${tailOf(r.out)}`;
    } catch (e) {
      error = `its HyperFrames beat was refused: ${e.message}`;
    }
    return { params: { ...rest, beat }, error };
  });
}

/** The clip recipes (bench/plates/clips.json): { name: recipe }. */
function loadClips(file = CLIPS) {
  try { return JSON.parse(fs.readFileSync(file, "utf8")).clips || {}; } catch { return {}; }
}

/** The recipe clips the plates name in their params ("media/<clip>" or "media/<clip>.<cut>"). */
function clipsOf(plates, clips = loadClips()) {
  const names = new Set();
  const walk = (v) => {
    if (typeof v === "string") { const m = /^media\/([a-z0-9-]+)(?:\.[a-z0-9-]+)?$/.exec(v); if (m && clips[m[1]]) names.add(m[1]); }
    else if (v && typeof v === "object") Object.values(v).forEach(walk);
  };
  plates.forEach((p) => walk(p.params));
  return [...names];
}

/**
 * Each recipe clip the plates need, into the workspace `dir`'s public/media with what the lift gate made of it: from
 * FETCHED when it was made before by the same recipe, else made now and kept there.
 * A clip that cannot be made is said; its plates then fail on their missing media, as any plate does.
 */
async function clipRecipes(dir, plates, { timeoutMs } = {}) {
  const clips = loadClips(), media = path.join(dir, "public", "media");
  for (const name of clipsOf(plates, clips)) {
    const c = clips[name], sig = fnv1a(JSON.stringify(c)).toString(36), stamp = path.join(FETCHED, `${name}.${sig}.done`);
    const own = (f) => f === name || f.startsWith(`${name}.`);
    if (fs.existsSync(stamp)) {
      // (a clip two casts play is in place from the first: copying over it fails while the engine's server still maps its frames)
      for (const f of fs.readdirSync(FETCHED).filter((f) => own(f) && !f.endsWith(".done") && !fs.existsSync(path.join(media, f)))) fs.cpSync(path.join(FETCHED, f), path.join(media, f), { recursive: true });
      continue;
    }
    try {
      const frames = path.join(media, name), src = path.join(dir, "out", `clip-${name}${path.extname(new URL(c.file).pathname)}`);
      fs.mkdirSync(frames, { recursive: true }); fs.mkdirSync(path.dirname(src), { recursive: true });
      const res = await fetch(c.file, { headers: { "User-Agent": FETCH_UA } });
      if (!res.ok) throw new Error(`${c.file} answered ${res.status}`);
      const buf = Buffer.from(await res.arrayBuffer()), sha1 = require("crypto").createHash("sha1").update(buf).digest("hex");
      if (sha1 !== c.sha1) throw new Error(`${c.file} is not the file its licence was read for (sha1 ${sha1})`);
      fs.writeFileSync(src, buf);
      ffmpeg(["-ss", String(c.from), "-t", String(c.seconds), "-i", src, "-vf", c.vf, "-q:v", "2", path.join(frames, "%04d.jpg")], { timeoutMs: 120000 });
      fs.rmSync(src, { force: true });
      let lifted = true;
      for (const args of c.lift || []) {
        // (no time budget: a plate is published, so a busy machine must not cut its matte short)
        const r = await liftguard.run([frames, ...args], { workspace: dir, budget: Infinity });
        if (r.status !== 0) { lifted = false; logger.warn(`Plates: the lift gate on ${name} ${args.join(" ")}: ${r.out.split("\n").slice(-2).join(" ")}`); }
        else logger.info(`Plates: the lift gate on ${name} ${args.join(" ")}: ${r.out.split("\n").slice(0, 2).join(" ")}`);
      }
      // (a clip whose cut or track failed is never kept: the next run makes it again)
      if (!lifted) continue;
      fs.mkdirSync(FETCHED, { recursive: true });
      for (const f of fs.readdirSync(FETCHED).filter((f) => own(f))) removeTree(path.join(FETCHED, f));
      for (const f of fs.readdirSync(media).filter(own)) fs.cpSync(path.join(media, f), path.join(FETCHED, f), { recursive: true });
      fs.writeFileSync(stamp, `${new Date().toISOString()}\n`);
    } catch (e) {
      logger.warn(`Plates: the clip ${name} was not made (${String(e.message).slice(0, 200)}).`);
    }
  }
}

/**
 * Renders the plates (all of them, or those `only` names, or `plates` given as a list of plates of its own) into a
 * fresh copy of the engine at `workDir` (a folder that is empty, missing, or an earlier copy: it is replaced), every
 * still in one render (with `stills: false`, none) and, with `perf`, each
 * plate's milliseconds per frame over `perfSeconds` (PERF_SECONDS; or a function of the plate) from its first still (one sample a frame, or the render's own
 * flags in `perfArgs`; only its entries loaded). `media` is the folder copied in as the engine's public/media (the plates' own, unless another is given;
 * null: none). `frame` is the frame they are drawn in (the channel's: lib/frame.js). `timeoutMs` bounds each render. The engine's servers are stopped
 * at the end, however it ends. Returns [{id, scene, medium, what, images: [{file, label, at}], notes, msPerFrame,
 * error}] in the manifest's order: a still is out/plates/<id>-<t>.jpg in the workspace (t, its `at`, in seconds into
 * the plate), `notes` the engine's legibility notes on the plate's entries ("" for none), and a plate that failed
 * has the lines of the render's log that name it as its `error` (null when it rendered), never another's.
 * With `clips` {dir, seconds}, each plate is also rendered as a clip of the film's own quality (the render's flags in `perfArgs`) of
 * `seconds` (CLIP_SECONDS) around its first still, copied to `dir`/<id>.mp4, its path the result's `clip`: a look shown in motion
 * as footage (a showcase), never a still.
 */
/**
 * Each still a plate's `clip` names gets its depth map beside it in the workspace, as the lift gate writes one in a
 * film's (a kit shapes its lines on it); one the depth model cannot make is left out, and the kit draws without it.
 */
async function depthMaps(dir, plates) {
  const clips = plates.map((p) => p.params?.clip).filter((c) => typeof c === "string" && /^media\/[^/.]+$/.test(c));
  // (a clip's sharpest frame as its still, with its depth map, made as the film agent's ffmpeg gate makes it)
  for (const rel of new Set(clips)) {
    const src = path.join(dir, "public", rel);
    if (!fs.existsSync(src) || !fs.statSync(src).isDirectory()) continue;
    try { await clipStill(src); } catch (e) { logger.warn(`Plates: no still of ${rel} (${String(e.message).slice(0, 120)}).`); }
  }
  const pics = new Set(plates.map((p) => p.params?.clip).filter((c) => typeof c === "string" && /^media\/[^/]+\.(jpe?g|png|webp)$/i.test(c)));
  for (const rel of pics) {
    const src = path.join(dir, "public", rel);
    if (!fs.existsSync(src) || fs.existsSync(src.replace(/\.[^.]+$/, ".depth.png"))) continue;
    try { await depthBeside(src); } catch (e) { logger.warn(`Plates: no depth map for ${rel} (${String(e.message).slice(0, 120)}).`); }
  }
}

async function renderPlates(workDir, { only = null, plates = loadPlates({ only }), perf = true, perfSeconds = PERF_SECONDS, stills = true, perfArgs = [], clips = null, media = MEDIA, frame = config.channel.frame, timeoutMs = config.budgets.renderMinutes * 60 * 1000 } = {}) {
  const missing = engineMissing();
  if (missing) throw new Error(`the film engine cannot run here: ${missing}`);
  const dir = path.resolve(workDir);
  plates = plates.map((p) => atFrame(p, frame));
  if (fs.existsSync(dir) && fs.readdirSync(dir).length && !fs.existsSync(path.join(dir, "scripts/render.ts"))) throw new Error(`${dir} is neither empty nor a copy of the engine: the plates are rendered into a folder of their own`);
  const looks = loadLooks();
  const results = plates.map((p) => ({ id: p.id, scene: p.scene, medium: p.medium, what: p.what, images: [], notes: "", msPerFrame: null, clip: null, error: null }));
  removeTree(dir);
  try {
    // (a plate is the kit's in its cast, never a channel's, so its stills never change with the channel)
    prepareEngine(dir, { kit: null, frame });
    if (media && fs.existsSync(media)) fs.cpSync(media, path.join(dir, "public/media"), { recursive: true });
    // one render a cast: the plates that name it, laid back to back, under its palette and faces
    for (const name of [...new Set(plates.map((p) => p.look))]) {
      const idx = plates.flatMap((p, i) => (p.look === name ? [i] : []));
      const group = idx.map((i) => plates[i]);
      castLook(dir, looks[name]);
      const { spans, seconds } = layout(group);
      await clipRecipes(dir, group, { timeoutMs });
      writeEngineData(dir, { voice: voiceFor(group), music: null, seconds, sceneCount: group.length });
      await depthMaps(dir, group);
      // (a beat is rendered after the media are in: the gate gives it the pictures in public/media)
      const beats = renderBeats(dir, group);
      fs.writeFileSync(path.join(dir, "src/timeline.ts"), timelineSource(group.map((p, i) => ({ ...p, params: beats[i].params }))));

      // (`stills: false`: the cost per frame alone, as the machine's perf suite takes it, lib/machine.js)
      const shots = stills ? spans.flatMap(({ plate, start }, i) => takenAt(plate).map((at) => ({ i, at, t: r2(start + at) }))) : [];
      logger.info(`Plates: ${shots.length} stills of ${group.length} plates in the ${name} cast (${seconds} s of timeline).`);
      const r = stills ? await render(dir, ["stills", "--t", shots.map((s) => s.t).join(","), "--out", STILLS], timeoutMs, group) : { status: 0, out: "" };
      const log = [...(r.kept ?? []), r.out].join("\n");
      for (const s of shots) {
        const png = path.join(dir, STILLS, `f_${s.t.toFixed(2).padStart(7, "0")}.png`);
        if (!fs.existsSync(png)) continue;
        const res = results[idx[s.i]], file = path.join(dir, STILLS, `${res.id}-${stamp(s.at)}.jpg`);
        ffmpeg(["-i", png, "-frames:v", "1", "-q:v", "2", file], { timeoutMs: 60000 });
        fs.rmSync(png, { force: true });
        res.images.push({ file, label: `${res.id} at ${stamp(s.at)} s`, at: s.at });
      }
      spans.forEach(({ plate }, i) => {
        const res = results[idx[i]], own = beats[i].error || linesOf(log, plate);
        res.notes = notesOf(log, plate);
        if (own) res.error = own;
        else if (stills && res.images.length < takenAt(plate).length) res.error = r.status === 0 ? `${takenAt(plate).length - res.images.length} of its stills were not written` : tailOf(r.out);
      });

      if (perf) {
        for (const [i, { plate, start, end }] of spans.entries()) {
          const res = results[idx[i]];
          if (res.error) continue;
          const secs = typeof perfSeconds === "function" ? perfSeconds(plate) : perfSeconds;
          const from = r2(Math.max(start, Math.min(start + Math.min(...plate.at), end - secs)));
          const to = r2(Math.min(end, from + secs));
          const p = await render(dir, ["perf", "--from", from, "--to", to, "--only", entryIds(plate).join(","), ...perfArgs], timeoutMs, [plate]);
          const m = PERF_LINE.exec([...(p.kept ?? []), p.out].join("\n"));
          if (m && p.status === 0) res.msPerFrame = Number(m[1]);
          else res.error = linesOf([...(p.kept ?? []), p.out].join("\n"), plate) || tailOf(p.out);
        }
      }
      for (const [i, { plate, start, end }] of clips ? spans.entries() : []) {
        const res = results[idx[i]];
        if (res.error) continue;
        const [from, to] = clipWindow(plate, start, end, clips.seconds);
        const out = `out/clip-${plate.id}.mp4`;
        const v = await render(dir, ["video", "--from", from, "--to", to, "--only", entryIds(plate).join(","), ...perfArgs, "--out", out], timeoutMs, [plate]);
        if (v.status !== 0 || !fs.existsSync(path.join(dir, out))) { res.error = linesOf([...(v.kept ?? []), v.out].join("\n"), plate) || tailOf(v.out); continue; }
        fs.mkdirSync(clips.dir, { recursive: true });
        res.clip = path.join(clips.dir, `${plate.id}.mp4`);
        fs.copyFileSync(path.join(dir, out), res.clip);
      }
    }
  } finally {
    stopEngineServers(dir);
  }
  return results;
}

/** A showcase clip of plate `p` (its span start..end): `seconds` long, around its first still, inside its span; [from, to]. */
function clipWindow(p, start, end, seconds = CLIP_SECONDS) {
  const len = Math.min(seconds, end - start);
  const from = Math.max(start, Math.min(start + Math.min(...p.at) - len * 0.4, end - len));
  return [r2(from), r2(from + len)];
}

/** The workspace's src/look.ts as the engine ships it, with cast `look`'s palette and type roles written over it. */
function castLook(dir, look) {
  const file = path.join(dir, "src/look.ts");
  fs.copyFileSync(path.join(ENGINE_DIR, "src/look.ts"), file);
  castRoles(file, { ...look.palette, ...look.type });
}

module.exports = { stale, recordHashes, recordMs, codeHash, notesOf, atFrame, loadPlates, loadLooks, publishes, strips, takenAt, loadClips, clipsOf, renderPlates, clipWindow, renderBeats, isExample, layout, timelineSource, voiceFor, paramWords, wordsOf, entryIds, PLATES_DIR, MANIFEST, MEDIA, LEAD };
