#!/usr/bin/env node
/**
 * The film verb: a Build session's pages to the film, through the HyperFrames gate (lib/util/hfguard.js), on the
 * timeline's clock (timeline/timeline.json: {fps, beats: [{id, start, frames}], lines, words}).
 *   render <beat>   hf/<beat>/index.html (the timeline's beat id in lower case) to out/film/<beat>.mp4 at exactly the
 *                   beat's frames, the workspace's frame (src/format.ts, 1080x1920) at the timeline's fps. The page is
 *                   staged as the gate stages every beat (its CSP, no network, the house fonts, the brand's faces and
 *                   palette, hf-kit in vendor/, telemetry off) with one difference: it may play <video> (muted: the
 *                   reel's sound is the sound verb's), its files staged from public/media when the page names them as media/<file>. Its root
 *                   composition's data-duration is set to frames / fps. A render whose frame count or size is not the
 *                   asked one is deleted and refused. The page is then read (hfguard readPage): its window.__cues, its
 *                   texts and the gate's lines (hfguard pageNotes, its frames a second) go beside the mp4 as out/film/<beat>.json, with
 *                   the hash of what it was rendered from; a cue outside the beat's length is dropped and said.
 *   render film     hf/film/index.html, one page for the whole film, at the timeline's total frames.
 *   bake            out/beats/shared/data.js: window.FILMDATA = the timeline (each word with `cap`, its caption page:
 *                   captions.js pagesOf) plus `posts` ({<key>: {html, css}}): each
 *                   captured post (a public/media/<key>.dom/ or public/dom/<key>/ snapshot holding a component of role
 *                   card) as its markup and its CSS scoped under .post-<key>. A page loads <script src="shared/data.js">.
 *                   render bakes first, so the file is never stale at a render.
 *   join [film]     the beats in timeline order (or the whole page) into out/film-silent.mp4, each frame-checked
 *                   against the timeline, and refused when its page or a file it loads changed since its render, or
 *                   while a line of hfguard's REFUSE codes stands in its out/film/<beat>.json that its notes.md does not keep;
 *                   the sum against the film; out/contact.jpg (24 stills, 12x2); out/cues.json
 *                   ([{t, kind, beat, label, ...}] in film seconds: each beat's cues plus its start); and the media log
 *                   out/film-silent.mp4.json ({media: {loaded}}: the files the pages named), which caption's credits read;
 *                   then the film's looks kept in the job's looks.json (lib/looks.js record), the job's audit.md and usage.json
 *                   (lib/audit.js write) and the kit-use ledger's KITS lines from it (handed, opened, built, claimed), report only.
 */
const fs = require("fs");
const path = require("path");
const { spawnSync } = require("child_process");
const hf = require("./util/hfguard");
const { ffmpeg, probe } = require("./util/media");

const USAGE = "node film.js render <beat> | render film | bake | join [film]";
const WHOLE = "film";
const TILES = 24;
// A caption page in hf-kit's band: two lines of its ~58 px type across the safe width (840 px on 9:16) hold about this much.
const CAP_WORDS = 6, CAP_CHARS = 48;
const refuse = (msg) => Object.assign(new Error(msg), { refused: true });
const rel = (ws, f) => path.relative(ws, f).split(path.sep).join("/");

/** The workspace's timeline, checked: { fps, beats, words, ... }. */
function timelineOf(ws) {
  let tl;
  try { tl = JSON.parse(fs.readFileSync(path.join(ws, "timeline/timeline.json"), "utf8")); } catch (e) { throw refuse(`no timeline/timeline.json to render on (node run.js timeline writes it): ${e.message}`); }
  const ok = Number.isInteger(tl?.fps) && tl.fps > 0 && Array.isArray(tl.beats) && tl.beats.length
    && tl.beats.every((b) => typeof b?.id === "string" && Number.isInteger(b.frames) && b.frames > 0 && Number.isFinite(b.start));
  if (!ok) throw refuse("timeline/timeline.json needs a whole fps and beats [{id, start, frames}] with whole frame counts");
  return tl;
}

/** What page `page` renders: { id (the timeline's), page, start (s), frames }; refused for a page that is no beat and not the whole film. */
function partOf(tl, page) {
  if (page === WHOLE) return { id: WHOLE, page, start: 0, frames: tl.beats.reduce((n, b) => n + b.frames, 0) };
  const b = tl.beats.find((x) => x.id.toLowerCase() === page);
  if (!b) throw refuse(`no beat "${page}" in the timeline: render ${tl.beats.map((x) => x.id.toLowerCase()).join(", ")} or ${WHOLE} (the whole film)`);
  return { id: b.id, page, start: b.start, frames: b.frames };
}

// A data value as a script literal, its strings' characters the gate reads as code (an address, a call, a tag, location.) escaped: the same value, never a match.
const lit = (v) => (typeof v === "string" ? JSON.stringify(v).replace(/[:/().<>=[\]]/g, (c) => `\\u${c.charCodeAt(0).toString(16).padStart(4, "0")}`)
  : Array.isArray(v) ? `[${v.map(lit).join(",")}]`
    : v && typeof v === "object" ? `{${Object.entries(v).map(([k, x]) => `${lit(k)}:${lit(x)}`).join(",")}}` : JSON.stringify(v ?? null));

/** Every captured post in the workspace: { <key>: { html, css } } (a snapshot folder with a component of role card). */
function postsOf(ws) {
  const posts = {};
  for (const [root, keyOf] of [[path.join(ws, "public/media"), (d) => (d.endsWith(".dom") ? d.slice(0, -4) : "")], [path.join(ws, "public/dom"), (d) => d]]) {
    const dirs = fs.existsSync(root) ? fs.readdirSync(root, { withFileTypes: true }).filter((e) => e.isDirectory()) : [];
    for (const e of dirs) {
      const key = keyOf(e.name), dir = path.join(root, e.name);
      if (!/^[\w-][\w.-]{0,80}$/.test(key)) continue;
      let card;
      try { card = JSON.parse(fs.readFileSync(path.join(dir, "components.json"), "utf8")).components.find((c) => c?.role === "card" && /^[\w.-]+\.html$/.test(c.file || "")); } catch { continue; }
      if (!card || !fs.existsSync(path.join(dir, card.file))) continue;
      const css = fs.existsSync(path.join(dir, "style.css")) ? fs.readFileSync(path.join(dir, "style.css"), "utf8") : "";
      // (every rule scoped to its own post, so two posts on one page never share a class)
      posts[key] = { html: fs.readFileSync(path.join(dir, card.file), "utf8"), css: css.replace(/(^|\})\s*([^{}@]+)\{/g, (_, b, sel) => `${b}${sel.split(",").map((s) => `.post-${key} ${s.trim()}`).join(",")}{`) };
    }
  }
  return posts;
}

/** Writes out/beats/shared/data.js (window.FILMDATA: the timeline and the posts): { file, posts: their keys }. */
function bake(ws) {
  const posts = postsOf(ws), file = path.join(ws, "out/beats/shared/data.js"), tl = timelineOf(ws);
  // (each word's caption page by the subtitler's rules, captions.js pagesOf: hf-kit's captions group on it, cut again at each cut)
  const page = new Map();
  for (const p of require("./captions").pagesOf(tl.words || [], { words: CAP_WORDS, chars: CAP_CHARS })) for (const w of p.words) page.set(w, p.i);
  fs.mkdirSync(path.dirname(file), { recursive: true });
  fs.writeFileSync(file, `window.FILMDATA = ${lit({ ...tl, ...(tl.words ? { words: tl.words.map((w) => (page.has(w) ? { ...w, cap: page.get(w) } : w)) } : {}), posts })};\n`);
  return { file, posts: Object.keys(posts) };
}

/** The frames and size of an mp4: { frames, width, height }. */
function framesOf(file) {
  const r = spawnSync("ffprobe", ["-v", "error", "-count_packets", "-select_streams", "v:0", "-show_entries", "stream=nb_read_packets,width,height", "-of", "json", file], { encoding: "utf8", timeout: 120000, windowsHide: true });
  const s = (() => { try { return JSON.parse(r.stdout).streams[0] || {}; } catch { return {}; } })();
  return { frames: Number(s.nb_read_packets) || 0, width: s.width || 0, height: s.height || 0 };
}

/** The media a page's texts name: media/<file>, dom/<id>/, and the posts (`keys`) it names quoted. */
function namedMedia(texts, keys) {
  const all = texts.join("\n"), out = new Set();
  for (const m of all.matchAll(/(?:^|[^\w.-])(?:media|dom)\/([\w-][\w.-]{0,120})/g)) out.add(m[1]);
  for (const k of keys) if (all.includes(`'${k}'`) || all.includes(`"${k}"`) || all.includes(`\`${k}\``)) out.add(k);
  return [...out].sort();
}

/** The page as a render stages it (footage allowed, `seconds` long): what its frames are made from, and what join hashes again. */
const entriesFor = (ws, page, seconds) => hf.withBeat(ws, page, hf.entriesOf(ws, page, { media: true }), seconds);

/**
 * Renders page `page` to out/film/<page>.mp4 at its exact frames (render, above): { text, file }. `spawn` runs HyperFrames
 * and the page read (tests pass their own); `slot` the render slot's options.
 */
function render(ws, page, { spawn = spawnSync, slot = {} } = {}) {
  const tl = timelineOf(ws), part = partOf(tl, page), frame = hf.frameOf(ws);
  const { posts } = bake(ws);
  const seconds = part.frames / tl.fps;
  const entries = entriesFor(ws, page, seconds);
  const texts = entries.filter(([r]) => /\.(html?|m?js|css)$/i.test(r) && !/^(vendor|fonts)\//.test(r) && r !== "shared/data.js").map(([, from]) => String(typeof from === "function" ? from() : fs.readFileSync(from)));
  const staged = hf.stage(ws, page, entries);
  const file = path.join(ws, "out/film", `${page}.mp4`), side = file.replace(/\.mp4$/, ".json");
  try {
    fs.mkdirSync(path.dirname(file), { recursive: true });
    for (const f of [file, side]) fs.rmSync(f, { force: true });
    const held = require("./util/disk").renderSlotSync({ say: (m) => console.error(`film: ${m}`), ...slot });
    if (!held.ok) throw new Error(`hf/${page}: ${held.note}`);
    const started = Date.now();
    let r;
    try {
      r = spawn(process.execPath, [hf.HF_BIN, "render", staged, "--format", "mp4", "--fps", String(tl.fps), "-o", file, "--strict", "--no-best-effort", "--frames-cache-dir", "off", "--quiet"],
        { encoding: "utf8", env: hf.hfEnv(), timeout: Math.max(hf.RENDER_MS, seconds * 60 * 1000), windowsHide: true, maxBuffer: 64 * 1024 * 1024 });
    } finally { held.release(); }
    if (r.error || r.status !== 0 || !fs.existsSync(file)) {
      fs.rmSync(file, { force: true });
      throw new Error(`HyperFrames did not render hf/${page}${r.error ? ` (${r.error.message})` : ""}\n${`${r.stdout || ""}${r.stderr || ""}`.trim().slice(-1500)}`);
    }
    const got = framesOf(file);
    if (got.frames !== part.frames || got.width !== frame[0] || got.height !== frame[1]) {
      fs.rmSync(file, { force: true });
      throw refuse(`hf/${page} rendered ${got.frames} frames at ${got.width}x${got.height}; the timeline asks ${part.frames} frames (${seconds.toFixed(3)} s at ${tl.fps} fps) at ${frame.join("x")}: the render is deleted`);
    }
    const words = (tl.words || []).filter((w) => w.start >= part.start - 0.05 && w.start < part.start + seconds - 0.03).map((w) => w.w).join(" ");
    const read = hf.readPage(staged, frame, { spawn, safe: hf.safeOf(ws), words });
    const timed = (read.filmCues || []).filter((c) => Number.isFinite(c?.t) && typeof c.kind === "string");
    // (a cue past the page's own length would sound in the next beat's picture)
    const cues = timed.filter((c) => c.t >= 0 && c.t < seconds);
    // (the gate's whole list, as its own render writes it: the page read, its words, its crops, its frames a second)
    const warnings = hf.pageNotes(ws, page, { ...read, warnings: [...hf.checkBeat(ws, page, { media: true }).warnings, ...read.warnings] }, { film: file });
    if (cues.length < timed.length) warnings.push(`CUE-OUTSIDE: ${timed.filter((c) => !cues.includes(c)).map((c) => `${c.kind} at ${c.t} s`).join(", ")} outside the beat's 0-${seconds.toFixed(3)} s: dropped; time it from HF.at or T`);
    fs.writeFileSync(side, JSON.stringify({ id: part.id, page, start: part.start, frames: part.frames, fps: tl.fps, inputs: hf.inputsOf(page, entries), cues, media: namedMedia(texts, posts), ...(read.texts ? { texts: read.texts } : {}), warnings }, null, 1));
    const said = `film: hf/${page} -> ${rel(ws, file)}: ${got.frames} frames (${seconds.toFixed(3)} s at ${tl.fps} fps), ${cues.length} cue(s), rendered in ${Math.round((Date.now() - started) / 1000)} s`;
    return { text: [said, ...warnings.map((w) => `film: ${page} ${w}`)].join("\n"), file };
  } finally {
    require("./cleanup").removeTree(staged);
  }
}

/** Joins the rendered beats in timeline order (or the whole page `film`) into out/film-silent.mp4 with its contact sheet, cues and media log (join, above). */
function join(ws, whole = false) {
  const tl = timelineOf(ws);
  const parts = whole ? [partOf(tl, WHOLE)] : tl.beats.map((b) => partOf(tl, b.id.toLowerCase()));
  const total = parts.reduce((n, p) => n + p.frames, 0);
  const out = (f) => path.join(ws, "out", f);
  const read = parts.map((p) => {
    const file = path.join(ws, "out/film", `${p.page}.mp4`);
    if (!fs.existsSync(file)) throw refuse(`no out/film/${p.page}.mp4: node run.js film render ${p.page}`);
    let side;
    try { side = JSON.parse(fs.readFileSync(file.replace(/\.mp4$/, ".json"), "utf8")); } catch { throw refuse(`out/film/${p.page}.json is missing: render ${p.page} again`); }
    const n = framesOf(file).frames;
    if (n !== p.frames) throw refuse(`out/film/${p.page}.mp4 has ${n} frames, the timeline gives ${p.id} ${p.frames}: render it again`);
    // (a page, the look, the timeline's data or a picture changed since the render: its frames are not what the page now says)
    if (side.inputs !== hf.inputsOf(p.page, entriesFor(ws, p.page, p.frames / tl.fps))) throw refuse(`out/film/${p.page}.mp4 is older than hf/${p.page} or the files it loads: node run.js film render ${p.page}`);
    return { ...p, file, side };
  });
  // (a refusing check's line stands until the beat is fixed and rendered again, or its notes.md keeps it: read now, so a kept line needs no render)
  const stands = read.flatMap((p) => { const keep = hf.keepOf(ws, p.page); return (p.side.warnings || []).filter((w) => hf.REFUSE.has(hf.codeOf(w)) && !keep.excuse(hf.codeOf(w))).map((w) => `${p.page}: ${w}`); });
  if (stands.length) throw refuse(`the film is not joined: ${stands.length} check line(s) refuse it (${[...hf.REFUSE].join(", ")}). Fix each and render its beat again, or keep one in out/beats/<beat>/notes.md with kept <CODE>: "<20+ characters quoted from ask.md or out/chosen.md>": why\n${stands.join("\n")}`);
  fs.mkdirSync(out(""), { recursive: true });
  const list = out("film-concat.txt");
  fs.writeFileSync(list, read.map((p) => `file '${p.file.split(path.sep).join("/").replace(/'/g, "'\\''")}'`).join("\n") + "\n");
  const film = out("film-silent.mp4");
  try {
    ffmpeg(["-f", "concat", "-safe", "0", "-i", list, "-an", "-vf", `fps=${tl.fps},format=yuv420p`, "-c:v", "libx264", "-crf", "15", "-preset", "slow", film]);
  } finally { fs.rmSync(list, { force: true }); }
  const got = framesOf(film).frames;
  if (got !== total) { fs.rmSync(film, { force: true }); throw new Error(`the joined film has ${got} frames, its beats sum to ${total}: it is deleted`); }
  const seconds = total / tl.fps;
  ffmpeg(["-i", film, "-vf", `fps=${(TILES / seconds).toFixed(6)},scale=216:-2,tile=${TILES / 2}x2`, "-frames:v", "1", out("contact.jpg")]);
  const cues = read.flatMap((p) => (p.side.cues || []).map(({ t, kind, label, what, ...rest }) => ({ t: Math.round((p.start + t) * 1000) / 1000, kind, beat: p.id, label: label ?? what ?? "", ...rest }))).sort((a, b) => a.t - b.t);
  fs.writeFileSync(out("cues.json"), JSON.stringify(cues, null, 1));
  const loaded = [...new Set(read.flatMap((p) => p.side.media || []))].sort();
  fs.writeFileSync(`${film}.json`, JSON.stringify({ fps: tl.fps, frames: total, beats: read.map((p) => ({ id: p.id, start: p.start, frames: p.frames })), media: { loaded } }, null, 1));
  // (the film's looks kept for the next reels' REPEAT-LAYOUT, and the job's audit with its usage.json, the kit-use ledger
  // printed from it: report only, never a lost join)
  const job = path.basename(ws) === "agent-pdoom" ? path.dirname(ws) : ws;
  let kits = [];
  // shortcut: the cast's first face stands for its display face (castOf lists the brand's first); upgrade when LOOK.md names its display role
  const faces = (() => { try { return require("./util/hfguard").castOf(ws)?.faces || null; } catch { return null; } })();
  try { require("./looks").record(job, film, faces); } catch (e) { kits.push(`LOOKS unrecorded: ${String(e?.message || e).split("\n")[0].slice(0, 160)}`); }
  require("./audit").write(job);
  try { const k = JSON.parse(fs.readFileSync(path.join(job, "usage.json"), "utf8")).kits; kits.push(...require("./usage").kitLines(k), ...require("./usage").repeatLines(job, faces || [])); } catch (e) { kits.push(`KITS unmeasured: ${String(e?.message || e).split("\n")[0].slice(0, 160)}`); }
  return { text: [`film: out/film-silent.mp4, ${total} frames (${seconds.toFixed(3)} s at ${tl.fps} fps) from ${read.map((p) => p.page).join(", ")}; out/contact.jpg; out/cues.json, ${cues.length} cue(s); out/film-silent.mp4.json, ${loaded.length} media file(s) for the credits`, ...kits.map((l) => `film: ${l}`)].join("\n"), file: film };
}

/** The verb's command line: { text }. */
function main(args, ws) {
  const [cmd, page, ...rest] = args;
  // (a session's render waits for a slot only as long as its shell's cap leaves, as the gate's own CLI does)
  if (cmd === "render" && page && !rest.length) return render(ws, page, { slot: hf.cliSlot("render") });
  if (cmd === "bake" && !page) { const b = bake(ws); return { text: `film: ${rel(ws, b.file)}, the timeline and ${b.posts.length} post(s)${b.posts.length ? ` (${b.posts.join(", ")})` : ""}` }; }
  if (cmd === "join" && (!page || page === WHOLE) && !rest.length) return join(ws, page === WHOLE);
  throw refuse(`usage: ${USAGE.replace(/^node \S+ /, "")}`);
}

if (require.main === module) {
  try {
    console.log(main(process.argv.slice(2), path.resolve(process.env.FACTORY_WORKSPACE || process.cwd())).text);
  } catch (e) {
    console.error(`film: ${e.message}`);
    process.exit(e.refused ? 2 : 1);
  }
}

module.exports = { USAGE, timelineOf, partOf, postsOf, bake, render, join, entriesFor, framesOf, namedMedia, lit };
