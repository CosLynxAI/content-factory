/**
 * One kit as one clip in the brand's style (node run.js kit, lib/tools/verbs.js): the kit's own recipe (its card's RECIPE,
 * lib/kits.js recipeOf) with the caller's params over it, drawn alone in a fresh copy of the engine whose every palette and
 * type role is the brand style's (lib/brandKit.js cast), never the kit's preview cast, so a HyperFrames film lays the clip on
 * its timeline beside pages set in the same tokens (node run.js brand tokens).
 *
 *   plan(id, opts)    everything the render needs, checked against the kit's card, its media and the word timings; a bad
 *                     param, a missing file or a word not said is refused, named, with what the card asks for it
 *   render(p)         the planned clip rendered and written to p.out: { seconds, ms }
 *   alphaOf(scene)    what an alpha render of that scene gave (bench/plates/alpha.json): "alpha", "opaque" or ""
 */
const fs = require("fs");
const path = require("path");
const config = require("../config");
const kits = require("./kits");
const brand = require("./brand");
const brandKit = require("./brandKit");
const { prepareEngine, castRoles, writeEngineData, stopEngineServers, renderEnv, engineMissing, bun, PERF_FLAGS } = require("./filmEngine");
const { timelineSource, voiceFor, layout, paramWords, publishes, MANIFEST, LEAD } = require("./bench/plates");
const { FRAMES, boxOf } = require("./frame");
const { runTree } = require("./util/proc");
const { ffmpegBytes } = require("./util/media");
const { removeTree } = require("./cleanup");
const { STATE_DIR, FACTORY_ROOT } = require("./util/paths");
const { norm } = require("../engine/src/engine/wordNorm.js");

/** What an alpha render of each scene gave: { at, scenes: { scene: "alpha" | "opaque" } } (scripts/kit-alpha.js writes it). */
const ALPHA_FILE = path.join(FACTORY_ROOT, "bench", "plates", "alpha.json");
// (a clip whose plate is not found plays this long)
const SECONDS = 4;
// (both alpha passes sample alike: render.ts takes a fixed count only)
const ALPHA_SAMPLES = 8;
// (params every scene takes beside its own: the engine's ground switch and its calls' options)
const ENGINE_PARAMS = ["ground", "opts"];

const refuse = (msg) => Object.assign(new Error(msg), { refused: true });
const isObj = (x) => x !== null && typeof x === "object" && !Array.isArray(x);
const r2 = (x) => Math.round(x * 100) / 100;

/** `over` laid on `base`: an object merged key by key, a list or a value replacing, null removing the key. */
function overlay(base, over) {
  const out = { ...base };
  for (const [k, v] of Object.entries(over)) {
    if (v === null) delete out[k];
    else out[k] = isObj(v) && isObj(base[k]) ? overlay(base[k], v) : v;
  }
  return out;
}

/** The card's PARAMS line, following "every param its scene takes is on kits/<x>.md"; "" for none. */
function paramsLine(id, seen = new Set()) {
  const line = /^PARAMS: (.*)$/m.exec(kits.cardText(id))?.[1] || "";
  const home = /on kits\/([\w-]+)\.md$/.exec(line)?.[1];
  if (!home || seen.has(home)) return line;
  seen.add(id);
  return paramsLine(home, seen);
}

const alphaRecord = () => { try { return JSON.parse(fs.readFileSync(ALPHA_FILE, "utf8")).scenes || {}; } catch { return {}; } };
const alphaOf = (scene, record = alphaRecord()) => record[scene] || "";

/** The plate's seconds for kit `id` (the plate that publishes it in bench/plates/plates.json), else SECONDS. */
function plateSeconds(id) {
  // (read plainly: a manifest another hand is editing must not stop a clip)
  try { return JSON.parse(fs.readFileSync(MANIFEST, "utf8")).find((p) => publishes(p)[id] !== undefined)?.seconds || SECONDS; } catch { return SECONDS; }
}

/** The params naming files in public/media (the brand's own, staged with its style, left out): [{ key, value, rel }]. */
function mediaRefs(params) {
  const out = [];
  const walk = (v, key) => {
    if (typeof v === "string") { const m = /^media\/(?!brand\/)(.+)$/.exec(v); if (m) out.push({ key, value: v, rel: m[1] }); }
    else if (Array.isArray(v)) v.forEach((x) => walk(x, key));
    else if (isObj(v)) Object.values(v).forEach((x) => walk(x, key));
  };
  for (const [k, v] of Object.entries(params)) walk(v, k);
  return out;
}

/** The files in `dir` a media param `rel` names: itself and what was made beside it (its depth map, cut-out, track: <stem>.*). */
function filesOf(dir, rel) {
  const src = path.join(dir, rel), folder = path.dirname(src), base = path.basename(src), stem = base.replace(/\.[^.]+$/, "");
  let names = [];
  try { names = fs.readdirSync(folder); } catch { return []; }
  if (!names.some((n) => n === base || n.startsWith(`${base}.`))) return [];
  return names.filter((n) => n === base || n.startsWith(`${stem}.`)).map((n) => path.join(folder, n));
}

/** Whether `q` (a word or a phrase) is said in `said` ([{ w, at }]) inside 0..seconds, as the scene's said() finds it. */
function saidIn(said, q, seconds) {
  const qs = String(q).split(/\s+/).map(norm).filter(Boolean), ws = said.filter((w) => norm(w.w));
  return qs.length > 0 && ws.some((w, i) => w.at >= -0.2 && w.at < seconds && qs.every((x, k) => ws[i + k] && norm(ws[i + k].w) === x));
}

/**
 * Everything a kit clip's render needs, refused with the param and what its card asks when it cannot be drawn: { id, scene,
 * params, seconds, frame, alpha, out, style, cast, mediaDir, media: [files], said }. `params` lies over the recipe's;
 * `words` a voice take (voice.json: { words: [{ w, start, end }] }) whose second `at` is the clip's first, so a param naming a
 * spoken word lands on it; `brand` the style file (brand.style); `cwd` the folder relative names are read from.
 */
function plan(id, { out, params = {}, seconds, frame = "9:16", media = "material", words = null, at, brand: styleFile, alpha = false, cwd = process.cwd() } = {}) {
  const recipe = typeof id === "string" ? kits.recipeOf(id) : null;
  if (!recipe) throw refuse(`no kit ${id || "named"}: node run.js kits lists them`);
  if (kits.isPage(id)) throw refuse(`${id} is a HyperFrames page: set it in your composition (node run.js plates ${id})`);
  if (typeof out !== "string" || !out) throw refuse("--out names the clip to write (.mp4, or .mov / .webm with --alpha)");
  const ext = path.extname(out).toLowerCase();
  if (alpha ? ![".mov", ".webm"].includes(ext) : ext !== ".mp4") throw refuse(alpha ? `--alpha writes a .mov (ProRes 4444) or a .webm (VP9 with alpha), not ${ext || "no extension"}` : `--out ${out}: a clip is .mp4 (.mov or .webm with --alpha)`);
  if (!FRAMES[frame] && !boxOf(frame)) throw refuse(`--frame ${frame}: one of ${Object.keys(FRAMES).join(", ")}, or an element's box <W>x<H> px (each side even, 64-3840)`);
  if (seconds !== undefined && !(Number.isFinite(seconds) && seconds > 0 && seconds <= 60)) throw refuse("--seconds is the clip's length, over 0 and at most 60");
  if (!isObj(params)) throw refuse("--params is a JSON object of the kit's params");
  if (at !== undefined && !words) throw refuse("--at is the film second the clip starts at in the --words take: give --words too");
  if (at !== undefined && !(Number.isFinite(at) && at >= 0)) throw refuse("--at is a second of the take, 0 or more");

  const scene = kits.sceneOf(recipe), card = paramsLine(id), own = kits.segments(card);
  const known = new Set([...(kits.sceneKeys(scene)?.keys || []).map((k) => k.key), ...Object.keys(recipe.params || {}), ...own.map((s) => s.key), ...ENGINE_PARAMS]);
  const wrong = Object.keys(params).find((k) => !known.has(k));
  const asks = (key) => own.find((s) => s.key === key)?.text.trim().replace(/,$/, "") || "";
  if (wrong) throw refuse(`${id} takes no param ${wrong}: its params are ${card || [...known].join(", ")}`);
  const merged = overlay(recipe.params || {}, params);
  const len = seconds ?? plateSeconds(id);

  const mediaDir = path.resolve(cwd, media);
  const files = mediaRefs(merged).flatMap((m) => {
    const got = filesOf(mediaDir, m.rel);
    if (!got.length) throw refuse(`param ${m.key}: ${m.value} is not in ${mediaDir}${asks(m.key) ? ` (${asks(m.key)})` : ""}${params[m.key] === undefined ? `: the recipe's own demo picture, so give ${m.key} yours, or null to leave it out` : ""}`);
    return got;
  });

  let said = [];
  if (words) {
    const file = path.resolve(cwd, words);
    let take;
    try { take = JSON.parse(fs.readFileSync(file, "utf8")); } catch (e) { throw refuse(`--words ${file} does not read (${e.code === "ENOENT" ? "no such file" : e.message})`); }
    if (!Array.isArray(take?.words)) throw refuse(`--words ${file} is no voice take: it has no words [{ w, start, end }]`);
    const from = at ?? 0;
    // (from LEAD before the clip, the engine's lead, so a word said just ahead of the cut still anchors it)
    said = take.words.filter((w) => typeof w?.w === "string" && Number.isFinite(w.start) && Number.isFinite(w.end) && w.start - from >= -LEAD && w.start - from < len)
      .map((w) => ({ w: w.w, at: r2(w.start - from), end: r2(Math.max(w.end, w.start + 0.02) - from) }));
    for (const key of Object.keys(merged)) {
      const q = paramWords({ [key]: merged[key] }, scene).find((x) => !saidIn(said, x, len));
      if (q) throw refuse(`param ${key}: "${q}" is not said in ${path.basename(file)} from ${from} to ${r2(from + len)} s${asks(key) ? ` (${asks(key)})` : ""}${params[key] === undefined ? `: the recipe's own demo word, so give ${key} yours, or null to leave it out` : ""}`);
    }
  }

  let style, cast;
  try {
    style = brand.style(styleFile, cwd);
    cast = brandKit.cast(style.kit, style.base);
  } catch (e) { throw refuse(`${e.message}${style ? ` (${style.file || `the channel's brand kit in ${style.base}`})` : ""}: a kit clip is drawn in the brand's colours and faces only`); }
  if (alpha && alphaOf(scene) === "opaque") throw refuse(`${id} is opaque-only: its scene ${scene} draws its own ground under ground 'none' (bench/plates/alpha.json); render it as an .mp4 without --alpha`);
  return { id, scene, params: alpha ? { ...merged, ground: "none" } : merged, seconds: len, frame, alpha, out: path.resolve(cwd, out), style, cast, mediaDir, media: files, said };
}

/** Whether an alpha clip came out opaque: under 1% of its pixels (4 frames a second, small) less than half covered. */
function opaque(file) {
  const raw = ffmpegBytes([...(/\.webm$/i.test(file) ? ["-c:v", "libvpx-vp9"] : []), "-i", file, "-vf", "fps=4,alphaextract,scale=48:-2", "-f", "rawvideo", "-pix_fmt", "gray", "-"]);
  return raw.filter((v) => v < 128).length < raw.length * 0.01;
}

/** Renders plan `p` into a fresh copy of the engine (`work`, removed after) and writes the clip to p.out: { seconds, ms }. */
async function render(p, { work = path.join(STATE_DIR, `kit-work-${process.pid}`), timeoutMs = config.budgets.renderMinutes * 60 * 1000 } = {}) {
  const missing = engineMissing();
  if (missing) throw new Error(`the film engine cannot run here: ${missing}`);
  const started = Date.now();
  removeTree(work);
  try {
    prepareEngine(work, { kit: p.style.kit, brandDir: p.style.base, frame: p.frame, format: null });
    castRoles(path.join(work, "src/look.ts"), p.cast.type);
    for (const f of p.media) fs.cpSync(f, path.join(work, "public/media", path.relative(p.mediaDir, f)), { recursive: true });
    const plate = { id: p.id, scene: p.scene, seconds: p.seconds, params: p.params, said: p.said };
    writeEngineData(work, { voice: voiceFor([plate]), music: null, seconds: layout([plate]).seconds, sceneCount: 1 });
    fs.writeFileSync(path.join(work, "src/timeline.ts"), timelineSource([plate]));
    const file = `out/clip${path.extname(p.out)}`;
    const args = ["scripts/render.ts", "video", "--from", LEAD, "--to", LEAD + p.seconds, "--only", p.id, ...(p.alpha ? ["--alpha", "--samples", ALPHA_SAMPLES] : PERF_FLAGS), "--out", file];
    const r = await runTree(bun(), args.map(String), { cwd: work, timeoutMs, env: renderEnv(), keep: new RegExp(`^\\[${p.id}\\] |scene ${p.id} (failed|render error)`) });
    if (r.status !== 0 || !fs.existsSync(path.join(work, file))) throw new Error(`${p.id} did not render: ${[...new Set(r.kept)].join("\n") || String(r.out).trim().split(/\r?\n/).slice(-8).join("\n")}`);
    if (p.alpha && opaque(path.join(work, file))) throw refuse(`${p.id} is opaque-only: its scene ${p.scene} drew its own ground under ground 'none'; render it as an .mp4 without --alpha`);
    fs.mkdirSync(path.dirname(p.out), { recursive: true });
    fs.copyFileSync(path.join(work, file), p.out);
  } finally {
    stopEngineServers(work);
    removeTree(work);
  }
  return { seconds: p.seconds, ms: Date.now() - started };
}

// Its command line, as the toolbox's kit verb prints it (lib/tools/verbs.js reads it).
const USAGE = "<kit id> --out <clip.mp4 | clip.mov | clip.webm> [--params <file.json | JSON>] [--seconds <n>] [--frame 9:16|16:9|4:5|3:4|<W>x<H>] [--media <dir>] [--words <voice.json> [--at <s>]] [--brand <style.json>] [--alpha]";

/** The command line as plan's options: { id, ...opts }. */
function argsOf(args, cwd) {
  const opt = (k) => { const i = args.indexOf(`--${k}`); return i >= 0 ? args[i + 1] : undefined; };
  const takes = ["out", "params", "seconds", "frame", "media", "words", "at", "brand"];
  const id = args.find((a, i) => !a.startsWith("--") && !takes.includes(String(args[i - 1]).slice(2)));
  let params = {};
  const raw = opt("params");
  if (raw !== undefined) {
    const file = path.resolve(cwd, raw);
    try { params = JSON.parse(fs.existsSync(file) ? fs.readFileSync(file, "utf8") : raw); } catch (e) { throw refuse(`--params is neither a JSON file nor inline JSON (${e.message})`); }
  }
  const n = (k) => (opt(k) === undefined ? undefined : Number(opt(k)));
  return { id, out: opt("out"), params, seconds: n("seconds"), frame: opt("frame"), media: opt("media"), words: opt("words"), at: n("at"), brand: opt("brand"), alpha: args.includes("--alpha") };
}

/**
 * The reskin audit's RECIPE-KEPT line for a kit command line (`args`, read from `cwd`): how many of the recipe's params
 * (its media and the variant its id picks left out) the clip draws as they came, and `whole frame` for a clip laid in as
 * the shot (no --alpha, no box --frame); "" when it changed them all, names no kit with a recipe, or its params no longer read.
 */
function keptLine(args, cwd) {
  let a;
  try { a = argsOf(args, cwd); } catch { return ""; }
  const { id, out, params, alpha, frame } = a, recipe = kits.recipeOf(id);
  if (!recipe) return "";
  const skip = new Set([...mediaRefs(recipe.params || {}).map((m) => m.key), ...Object.keys(kits.variantOf(id))]), keys = Object.keys(recipe.params || {}).filter((k) => !skip.has(k));
  const merged = overlay(recipe.params || {}, params), kept = keys.filter((k) => JSON.stringify(merged[k]) === JSON.stringify(recipe.params[k]));
  return kept.length ? `RECIPE-KEPT ${id} (${path.basename(String(out || ""))}): ${kept.length} of ${keys.length} recipe params as they came (${kept.join(", ")})${!alpha && !boxOf(frame || "") ? ", whole frame" : ""}` : "";
}

if (require.main === module) {
  require("./util/log").toStderr();
  const cwd = process.env.FACTORY_WORKSPACE || process.cwd();
  const fail = (e) => { console.error(`kit: ${e.message}`); process.exit(e.refused ? 2 : 1); };
  Promise.resolve().then(async () => {
    const { id, ...o } = argsOf(process.argv.slice(2), cwd);
    const p = plan(id, Object.fromEntries(Object.entries({ ...o, cwd }).filter(([, v]) => v !== undefined)));
    const r = await render(p);
    console.log([`${p.out}: ${p.seconds} s, ${p.frame}${p.alpha ? ", alpha" : ""}, rendered in ${Math.round(r.ms / 1000)} s`, keptLine(process.argv.slice(2), cwd)].filter(Boolean).join("\n"));
  }).catch(fail);
}

module.exports = { USAGE, ALPHA_FILE, overlay, paramsLine, mediaRefs, filesOf, saidIn, plan, render, opaque, alphaOf, argsOf, keptLine };
