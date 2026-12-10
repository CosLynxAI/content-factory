#!/usr/bin/env node
/**
 * HyperFrames for the film agent, through a gate (it may run only this file, from its real place in the factory,
 * never the CLI itself):
 *   node <factory>/lib/util/hfguard.js render <beat>             the beat's frames, RGBA PNG at 120 fps, into
 *                                                                public/media/hf-<beat>/ (Footage.load('media/hf-<beat>'))
 *   node <factory>/lib/util/hfguard.js still <beat> --at 0.4,1.6  stills of the beat at those seconds, its first and last frame, into out/hf/<beat>/
 *   node <factory>/lib/util/hfguard.js motion <beat> [--at 0-4]   a draft of the beat moving (its first seconds, watch's window at most, or
 *                                                                that window) at PROXY_FPS, out/watch/hf-<beat>.mp4, and watch's read of it
 *   node <factory>/lib/util/hfguard.js catalog [words]            the hosted registry's blocks and components that match
 *   node <factory>/lib/util/hfguard.js add <name> <beat>          installs one into hf/<beat>/ (its licence read and recorded,
 *                                                                non-permissive refused; its CDN scripts pointed at the vendored copies)
 * After render, still and motion alike, the beat's page is swept (readPage): a line for each text clipped by the frame's margin, too
 * small, too brief or too fast to read, a capture shown too small, a face that failed, a request refused and the page's
 * errors, naming the beat, the span, the element and its words, the measure and its limit (warnings, never a stop); a read
 * that could not run leads the lines as CHECKS-SKIPPED with its reason. The DOM read never sees what a canvas draws (an
 * HF.world's sheets): a still's own pixels are read for that (filmCheck.stillTells). What reads the rendered frames'
 * pixels (EMPTY-HOLD, DEAD-FOOT) waits for the render.
 *
 * A beat is a HyperFrames project the agent writes at hf/<beat>/ in its workspace: index.html (a composition of
 * the workspace's frame, W x H of its src/format.ts, whose GSAP timeline is window.__timelines["main"]), its css, js, svg, json and pictures. HyperFrames
 * runs the project's JavaScript in a Chrome of its own that no proxy holds, so the gate renders a copy that can
 * reach nothing: a text file that names a remote address or an API that opens one is refused, the copy's
 * index.html gets a Content-Security-Policy that blocks every request off the page, and the libraries, the type
 * and the pictures a beat may use are copied in beside it (vendor/: GSAP and its plugins, three.js (as a module and as
 * the global THREE), lottie-web and Rive's canvas runtime with its wasm, from the factory's installs, and the house kit
 * hfkit.js and hfkit.css from lib/util/hf-kit; fonts/: the workspace's house fonts;
 * media/: the pictures directly in public/media, and each frame sequence public/media/<dir>/ the beat's files name as
 * media/<dir>/..., one level: a clip's frames, another beat's or a render's; dom/<id>/: each snapshot of a captured page's
 * own DOM, CSS, tokens and fonts the beat names, from public/dom/<id>/; shared/: each of the film's shared files in
 * out/beats/shared/ the beat names as shared/<file>, and those they name, checked as the beat's own). A beat's data file (a Lottie's json, a
 * Rive .riv) is also written beside itself as a script (<file>.js), since a page that may not fetch reads data from a
 * script: HF.lottie and HF.rive take it by its name. After a render the beat's sharpest
 * frame and its depth map are written beside its frames (liftguard's clipStill), as the ffmpeg gate does for a clip,
 * so the engraving and the lift gate take the beat as they take footage. HyperFrames runs with no keys in its environment and its
 * telemetry off. The workspace is FACTORY_WORKSPACE (set by the factory for the agent), else the current folder.
 */
const fs = require("fs");
const os = require("os");
const path = require("path");
const { spawnSync } = require("child_process");
const { removeTree, makeRoom } = require("../cleanup");
const { renderSlotSync } = require("./disk");
const { INPUTS, WARNINGS, hashOf, fileHash } = require("./inputHash");
const { readPalette } = require("../lookprint");

const FACTORY = path.resolve(__dirname, "../..");
// (the installs as Node finds them: a worktree's node_modules is its parent folder's)
const NODE_MODULES = (() => { try { return path.resolve(path.dirname(require.resolve("hyperframes/package.json")), ".."); } catch { return path.join(FACTORY, "node_modules"); } })();
const HF_BIN = path.join(NODE_MODULES, "hyperframes/bin/hyperframes.mjs");
const GSAP_DIST = path.join(NODE_MODULES, "gsap/dist");
// The other libraries a beat may load, as the factory's installs hold them (vendor/ below): three.js is the engine's own copy.
const THREE_BUILD = path.join(FACTORY, "engine/node_modules/three/build");
const LOTTIE_DIST = path.join(NODE_MODULES, "lottie-web/build/player");
const RIVE_DIST = path.join(NODE_MODULES, "@rive-app/canvas-advanced");
// The kit a beat may load beside GSAP (vendor/hfkit.js, vendor/hfkit.css): its moves, and grounds in the film's palette.
const HF_KIT = path.join(__dirname, "hf-kit");
const BEAT = /^[a-z0-9][a-z0-9-]{0,40}$/;
// What a beat may hold: its page, code, data and pictures (a video would be decoded by a clock, not by the timeline).
const FILES = /\.(html?|css|m?js|json|svg|png|jpe?g|webp|gif|woff2?|ttf|otf|txt|riv)$/i;
// What a page `film render` plays may also hold: footage and sound, which HyperFrames decodes on the page's own clock.
const MEDIA = /\.(mp4|webm|mov|m4a|mp3|wav)$/i;
const TEXT = /\.(html?|css|m?js|json|svg|txt)$/i;
// The folders the gate fills itself: a beat's own copy would be overwritten.
const RESERVED = new Set(["vendor", "fonts", "media", "dom", "shared"]);
// The film's shared files (the director's), staged as shared/ beside each beat that names them: read, never copied by a builder.
const SHARED = "out/beats/shared";
const MAX_BYTES = 60 * 1024 * 1024;
const RENDER_MS = 20 * 60 * 1000;
const STILL_MS = 5 * 60 * 1000;
const MAX_STILLS = 12;
const STILL_JS = `require(${JSON.stringify(path.join(__dirname, "liftguard.js"))}).clipStill(process.argv[1]).then(() => process.exit(0), (e) => { console.error(String(e?.message || e)); process.exit(1); })`;
// Four frames to each of the film's: a motion-blur sub-frame plays the beat's frame of its own moment, so the
// beat's moves blur as the film's do (at 30 fps every sub-frame of a frame showed one PNG). The rate is written
// beside the frames (fps.txt), where Footage.load reads it.
const HF_FPS = 120;
// A motion draft's rate: the film's, which watch measures a move's frames and ease at (HyperFrames' --end takes 24, 25, 30 or 60).
const PROXY_FPS = 30;
// Every request off the page is blocked; inline scripts and styles, data: and blob: stay (GSAP and HyperFrames use them).
// (a wasm runtime, Rive's, compiles from bytes the page already holds: 'wasm-unsafe-eval' lets it, 'unsafe-eval' stays off)
const CSP = "default-src 'self' 'unsafe-inline' data: blob:; script-src 'self' 'unsafe-inline' 'wasm-unsafe-eval' blob:; connect-src 'none'; frame-src 'none'; child-src 'none'; worker-src 'none'; form-action 'none'; object-src 'none'; base-uri 'none'";
// A remote address, or an API that opens one or leaves the page. SVG's own namespace addresses are taken out first.
const BANNED = [
  // (a socket's address only with its slashes: a script's own key `ws: []` is no address)
  [/\b(?:https?|ftp):|\bwss?:\/\//i, "a URL"],
  // (file: is a URL only as one: a script's own key `file: 3.8` is no address)
  [/\bfile:\/\/|\b(?:src|href)\s*=\s*["'`]?\s*file:|url\(\s*["']?\s*file:/i, "a file URL"],
  [/(?:^|[\s"'(=,])\/\/[a-z0-9-]+(?:\.[a-z0-9-]+)+/im, "a protocol-relative URL"],
  [/\bfetch\s*\(/, "fetch()"], [/XMLHttpRequest/, "XMLHttpRequest"], [/WebSocket/, "WebSocket"], [/EventSource/, "EventSource"],
  [/sendBeacon/, "sendBeacon"], [/importScripts/, "importScripts"], [/RTCPeerConnection/, "RTCPeerConnection"], [/serviceWorker/, "serviceWorker"],
  [/\bimport\s*\(/, "a dynamic import()"], [/\bnew\s+(?:Shared)?Worker\b/, "a Worker"], [/\bwindow\s*\.\s*open\s*\(/, "window.open()"],
  [/\blocation\s*(?:\.|=|\[)/, "location"], [/\bnavigation\s*\./, "navigation"], [/document\s*\.\s*(?:cookie|domain|write)/, "document.cookie/domain/write"],
  [/\beval\s*\(/, "eval()"], [/\bnew\s+Function\s*\(/, "new Function()"],
  [/<\s*(?:iframe|frame|object|embed|form|base|portal)\b/i, "an iframe, frame, object, embed, form, base or portal"],
  [/<\s*link\b[^>]*\brel\s*=\s*["']?(?:prefetch|preconnect|dns-prefetch|preload|prerender)/i, "a prefetch link"],
  [/http-equiv/i, "a meta http-equiv (the gate sets the page's policy)"],
];
// (refused on the PNG route only: `film render`'s pages play footage)
const NO_MEDIA = [/<\s*video\b|<\s*audio\b/i, "a video or audio element (put footage in the film engine; the beat is pictures)"];

const fail = (msg) => { const e = new Error(msg); e.refused = true; throw e; };
const low = (p) => (process.platform === "win32" ? p.toLowerCase() : p);
const inside = (p, root) => { const r = path.relative(low(root), low(p)); return r === "" || (!!r && !r.startsWith("..") && !path.isAbsolute(r)); };
const realOr = (p) => { try { return fs.realpathSync.native(p); } catch { return null; } };

/** The beat's files, relative to its folder (`media`: footage and sound allowed, film render's pages). */
function filesOf(dir, media = false) {
  const label = `hf/${path.basename(dir)}`;
  const out = [];
  let bytes = 0;
  const walk = (d, rel) => {
    for (const e of fs.readdirSync(d, { withFileTypes: true })) {
      const r = rel ? `${rel}/${e.name}` : e.name;
      if (e.isSymbolicLink()) fail(`${label}/${r} is a link`);
      if (e.isDirectory()) {
        if (!rel && RESERVED.has(e.name)) fail(`${label}/${e.name}/ is the gate's own (it copies in vendor/, fonts/, media/, dom/ and shared/): rename yours`);
        walk(path.join(d, e.name), r);
      } else if (e.isFile()) {
        if (!FILES.test(e.name) && !(media && MEDIA.test(e.name))) fail(`${label}/${r}: a beat holds html, css, js, json, svg, pictures and fonts only${media ? ", and footage and sound (mp4, webm, mov, m4a, mp3, wav)" : ""}`);
        bytes += fs.statSync(path.join(d, e.name)).size;
        out.push(r);
      }
    }
  };
  walk(dir, "");
  if (bytes > MAX_BYTES) fail(`${label} is ${Math.round(bytes / 1048576)} MB: it holds at most ${MAX_BYTES / 1048576} MB`);
  return out;
}

/**
 * The shared files a beat's `texts` name (shared/<file>), and the shared files those name in turn (by their path in the
 * folder): [[shared/<file>, its path]]. Only these are staged and hashed, so a change to one re-renders the beats that read it.
 */
function sharedOf(ws, texts) {
  if (!texts.some((t) => t.includes("shared/"))) return [];
  const root = realOr(path.join(ws, SHARED));
  if (!root || !inside(root, ws) || !fs.statSync(root).isDirectory()) return [];
  // (listed, not checked: a brief or notes beside the page files is no page content; only the named ones are checked below)
  const files = [], links = new Set();
  const walk = (d, rel) => {
    for (const e of fs.readdirSync(d, { withFileTypes: true })) {
      const r = rel ? `${rel}/${e.name}` : e.name;
      if (e.isDirectory()) walk(path.join(d, e.name), r);
      else if (FILES.test(e.name) && (e.isFile() || e.isSymbolicLink())) { files.push(r); if (e.isSymbolicLink()) links.add(r); }
    }
  };
  walk(root, "");
  const esc = (f) => f.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
  // A reference, never a mention in a comment: the name (or a data file's twin script, <file>.js) quoted or in url( / src= / href=.
  const refers = (t, f, prefix) => new RegExp(`["'\`(=]\\s*(?:\\./)?${prefix}${esc(f)}(?:\\.js)?(?=["'\`)?#\\s])`).test(t);
  // (a path built at run time, `shared/${f}` or "shared/" + f, names no file: every shared file then)
  const named = new Set(texts.some((t) => /shared\/(?:\$\{|['"`]\s*\+)/.test(t)) ? files : files.filter((f) => texts.some((t) => refers(t, f, "shared/"))));
  for (let grew = true; grew;) {
    const read = [...named].filter((f) => TEXT.test(f) && !links.has(f)).map((f) => fs.readFileSync(path.join(root, f), "utf8"));
    const more = files.filter((f) => !named.has(f) && read.some((t) => refers(t, f, "(?:shared/)?")));
    more.forEach((f) => named.add(f));
    grew = more.length > 0;
  }
  const linked = [...named].filter((f) => links.has(f));
  if (linked.length) fail(`${linked.map((f) => `${SHARED}/${f}`).join(", ")}: a link`);
  const bytes = [...named].reduce((n, f) => n + fs.statSync(path.join(root, f)).size, 0);
  if (bytes > MAX_BYTES) fail(`the shared files this beat names are ${Math.round(bytes / 1048576)} MB: at most ${MAX_BYTES / 1048576} MB`);
  return [...named].sort().map((f) => [`shared/${f}`, path.join(root, f)]);
}

// A querySelector whose selector is a template literal with a substitution (HyperFrames 0.9's template_literal_selector).
const TEMPLATE_SELECTOR = /querySelector(?:All)?\s*\(\s*`[^`]*\$\{/;

/** The first thing in a text file that could reach off the page: { what, line, snippet } (its line, 1-based, and the text round the match), or null. `media`: a video or audio element allowed. */
function bannedIn(text, media = false) {
  const t = text.replace(/https?:\/\/www\.w3\.org\/[\w./#-]*/g, "");
  for (const [re, what] of media ? BANNED : [...BANNED, NO_MEDIA]) {
    const m = re.exec(t);
    if (!m) continue;
    // (its own line round the match)
    const from = t.lastIndexOf("\n", m.index - 1) + 1, to = t.indexOf("\n", m.index) < 0 ? t.length : t.indexOf("\n", m.index);
    return { what, line: t.slice(0, m.index).split("\n").length, snippet: t.slice(Math.max(from, m.index - 40), Math.min(to, m.index + m[0].length + 40)).replace(/\s+/g, " ").trim() };
  }
  return null;
}

// A beat sets its type in the type library's faces (engine/fonts/fonts.json; the gate copies them into fonts/), as the
// engine's own font gate allows (type.ts): a family key of the library, a face of the house kit (hfkit.css), or a name
// the beat declares itself in an @font-face (or a FontFace) of a font it has (a library file, a piece's own in
// public/fonts, or one in the beat), never a banned face, a system face or a generic fallback.
const LIBRARY = JSON.parse(fs.readFileSync(path.join(__dirname, "../../engine/fonts/fonts.json"), "utf8"));
const BANNED_FACES = LIBRARY.banned.families;
const LIBRARY_FILES = new Set(LIBRARY.faces.flatMap((f) => f.files.map((x) => x.file)));
const squash = (s) => s.toLowerCase().replace(/[\s_-]/g, "");
// (a brand's own faces are never banned: `own` is the family names a workspace's brand kit staged, brandFaces)
const banned = (name, own = []) => BANNED_FACES.some((b) => squash(b) === squash(name)) && !own.some((o) => squash(o) === squash(name));
/** The brand's own faces a workspace was staged with (public/fonts/brand/faces.json, written by lib/brandKit.js stage): [{ family, file, weight }], [] with none. */
function brandFaces(ws) {
  try {
    return JSON.parse(fs.readFileSync(path.join(ws, "public/fonts/brand/faces.json"), "utf8")).filter((f) => typeof f?.family === "string" && /^[^"',;{}\\]+$/.test(f.family) && typeof f.file === "string" && /^[\w.-]+$/.test(f.file));
  } catch { return []; }
}
/** The faces of the captured pages (public/dom/<id>/components.json, lib/domSnapshot.js) the texts name as dom/<id>/: [{ family, file }]. */
function domFaces(ws, texts) {
  const root = path.join(ws, "public/dom"), out = [];
  for (const id of domsIn(texts)) {
    const real = realOr(path.join(root, id));
    if (!real || !inside(real, root)) continue;
    try {
      for (const f of JSON.parse(fs.readFileSync(path.join(real, "components.json"), "utf8")).fonts || []) {
        if (typeof f?.family === "string" && /^[^"',;{}\\]+$/.test(f.family) && typeof f.file === "string" && /^[\w.-]+$/.test(f.file)) out.push({ family: f.family, file: f.file });
      }
    } catch { /* no snapshot there, or an unreadable one: no faces */ }
  }
  return out;
}
// (words a font shorthand holds beside its family: CSS-wide keywords, a style, a weight, a bare unit)
const KEYWORDS = new Set(["inherit", "initial", "unset", "revert", "revert-layer", "normal", "bold", "bolder", "lighter", "italic", "oblique", "small-caps", "px", "em", "rem"]);

// Every face is a Latin face first: a staged beat's font-family lists and font shorthands end in the library's script
// faces (fonts.json `fallback`), declared in its index.html, so a run of Cyrillic, Greek, Devanagari, Arabic, Hebrew,
// Thai, Japanese, Chinese or Korean its face lacks is drawn in the script's face, as the engine's canvas type is
// (type.ts fallbackFor). A variable fallback takes the element's own weight (and stretch) on its axes.
// Every library face a beat may name (allowedFaces) is declared too: a bare family key with no @font-face of the beat's
// own would pass the gate and draw in the first fallback (a declared face loads only when a page uses it).
const FALLBACK = LIBRARY.fallback.faces;
const VARS = new Map(LIBRARY.faces.flatMap((f) => f.variable || []).map((v) => [v.family, v]));
const KEYS = new Map(LIBRARY.faces.flatMap((f) => f.files).map((x) => [x.family, x.file]));
const VAR_FILES = new Set([...VARS.values()].map((v) => v.file));
/**
 * A variable family's instance key as the engine reads it (type.ts variableKey: "MonaSans-750-800" wdth 75 and wght 800,
 * "Rubik-600" wght 600, clamped to its axes): { v, wdth (null for a face with no width axis), wght }, or null.
 */
function instanceOf(key) {
  for (const v of VARS.values()) {
    if (!String(key).startsWith(`${v.family}-`)) continue;
    const n = String(key).slice(v.family.length + 1).split("-");
    if (n.length !== (v.axes.wdth ? 2 : 1) || !n.every((x) => /^\d+$/.test(x))) continue;
    const clamp = (x, [a, b]) => Math.min(b, Math.max(a, x));
    return { v, wdth: v.axes.wdth ? clamp(Number(n[0]) / 10, v.axes.wdth) : null, wght: clamp(Number(n[n.length - 1]), v.axes.wght) };
  }
  return null;
}
/**
 * The @font-face rule that sets type named `name` in `family` (a library family key, or one of the brand's `own` faces),
 * its files under `dir`; "" for a family neither has. A static face takes every weight (the browser never thickens it
 * into a fake bold); a variable family its axes' range, so the element's own weight and stretch set its instance; an
 * instance key its one weight and stretch, which the browser clamps the font's axes to, so the key draws its instance.
 */
function faceRule(name, family, own = [], dir = "fonts") {
  const b = own.find((f) => f.family === family);
  if (b) return `@font-face { font-family: "${name}"; src: url(${dir}/brand/${b.file}); font-weight: ${b.weight || 400}; }`;
  const v = VARS.get(family);
  if (v) return `@font-face { font-family: "${name}"; src: url(${dir}/${v.file}); font-weight: ${v.axes.wght.join(" ")};${v.axes.wdth ? ` font-stretch: ${v.axes.wdth[0]}% ${v.axes.wdth[1]}%;` : ""} }`;
  // (a key with a static file of its own, an instance cut for the plates, is that file)
  const file = KEYS.get(family), i = instanceOf(family);
  if (i && !(file && !VAR_FILES.has(file))) return `@font-face { font-family: "${name}"; src: url(${dir}/${i.v.file}); font-weight: ${i.wght};${i.wdth ? ` font-stretch: ${i.wdth}%;` : ""} }`;
  return file ? `@font-face { font-family: "${name}"; src: url(${dir}/${file}); font-weight: 1 1000; }` : "";
}
// (the brand's own: one instance each at the weight the kit read it at, fonts/brand/; `faces`: keys a page sets beyond
// the library's listed ones, the film's cast or a caption plan's)
const libraryFaces = (own = [], faces = []) => [...new Set([...FALLBACK, ...KEYS.keys(), ...VARS.keys(), ...faces])].map((f) => faceRule(f, f)).filter(Boolean).concat(own.map((f) => faceRule(f.family, f.family, [f]))).join("\n");

// A film's faces are its cast, in one place: its src/look.ts TYPE (key, claim, label, tag), where the factory casts the
// brand's own faces first (filmEngine.prepareEngine) and leaves every other role uncast ("") for the director
// (agentWorkspace.prepareWorkspace). A plate bench's workspace (lib/bench/plates.js) holds the PLATE_BENCH marker: its
// casts are the plates' looks, its pages may set any library face and its kit keeps its own. A film cast like a plate
// is still a film.
const ROLES = ["key", "claim", "label", "tag"];
const roleIn = (src, k) => new RegExp(`^\\s*${k}:\\s*'([^']*)'`, "m").exec(src)?.[1];
const PLATE_BENCH = ".plate-bench";
/**
 * The film's cast in workspace `ws`: { type: { key, claim, label, tag } ("" uncast), faces: the family keys it casts (the
 * brand's first) }, or null outside a film's workspace (no src/look.ts or no TYPE in it, or a plate bench's). A Build film's
 * cast is what its look casts in out/beats/shared/look.css (--type-<role>), with the brand tokens' faces (tokens.css,
 * written by brand tokens); a role it leaves keeps the kit's own face (its variable axes). `build` marks it, `cast` that
 * the look cast a role.
 */
function castOf(ws) {
  let src;
  try { src = fs.readFileSync(path.join(ws, SHARED, "tokens.css"), "utf8"); } catch { /* not a Build film */ }
  if (src) {
    let look = "";
    try { look = fs.readFileSync(path.join(ws, SHARED, "look.css"), "utf8").replace(/\/\*[\s\S]*?\*\//g, ""); } catch { /* no look yet */ }
    const role = (css, k) => new RegExp(`--type-${k}\\s*:\\s*["']([^"']+)["']`).exec(css)?.[1].trim();
    const type = Object.fromEntries(ROLES.map((k) => [k, role(look, k) || ""]));
    const brand = [...src.matchAll(/@font-face\s*\{[^}]*font-family:\s*["']?([^"';}]+)/g)].map((m) => m[1].trim());
    return { type, faces: [...new Set([...brand, ...ROLES.map((k) => type[k]).filter(Boolean)])], build: true, cast: ROLES.some((k) => type[k]) };
  }
  try { src = fs.readFileSync(path.join(ws, "src/look.ts"), "utf8"); } catch { return null; }
  const set = ROLES.map((k) => roleIn(src, k));
  if (fs.existsSync(path.join(ws, PLATE_BENCH)) || set.every((v) => v === undefined)) return null;
  const type = Object.fromEntries(ROLES.map((k, i) => [k, set[i] ?? ""]));
  return { type, faces: [...new Set([...brandFaces(ws).map((f) => f.family), ...ROLES.map((k) => type[k]).filter(Boolean)])] };
}
/** Every family key of the library faces `keys` belong to (casting a key casts its face: its weights, widths and italic). */
const facesOf = (keys) => LIBRARY.faces.filter((f) => [...f.files, ...(f.variable || [])].some((x) => keys.some((k) => k === x.family || (VARS.has(x.family) && k.startsWith(`${x.family}-`))))).flatMap((f) => [...f.files, ...(f.variable || [])]);
const CSS_WIDE = /^\s*(?:inherit|initial|unset|revert|revert-layer)\s*(?:!important)?\s*$/i;
/** CSS with the script fallbacks after each font-family list and font shorthand (an @font-face block, and a CSS-wide keyword, kept as they are). */
const withFallback = (css) => css.replace(/@font-face\s*\{[^}]*\}|(\bfont(?:-family)?\s*:\s*)([^;{}]*)/gi, (m, k, v) => (!k || !v.trim() || CSS_WIDE.test(v) ? m
  : k + v.replace(/\s*(!important)?\s*$/i, (_, imp) => `, ${FALLBACK.join(", ")}${imp ? " !important" : ""}`)));
/** A staged text file with the fallbacks: a stylesheet's declarations, or an HTML file's <style> blocks and style attributes (never a script). */
function staged(f, text) {
  if (/\.css$/i.test(f)) return withFallback(text);
  if (!/\.html?$/i.test(f)) return text;
  return text.replace(/(<style\b[^>]*>)([\s\S]*?)(<\/style>)/gi, (_, a, css, b) => a + withFallback(css) + b)
    .replace(/(\sstyle\s*=\s*)(["'])([\s\S]*?)\2/gi, (_, a, q, css) => a + q + withFallback(css) + q);
}

/** The family names a CSS font or font-family value names (a size and what comes before it dropped). */
const familiesOf = (value) => value.split(/[,'"`]/).map((f) => f.trim().replace(/^.*\d[a-z%]*(?:\/\S+)?\s+/i, "").replace(/\s*!important$/i, "").trim())
  .filter((f) => /^[a-z][\w -]*$/i.test(f) && !KEYWORDS.has(f.toLowerCase()));

/** The faces a text file declares on a font in `fonts` (file names): @font-face blocks and FontFace(name, 'url(...)'). */
function declaredIn(text, fonts, own = []) {
  const has = (urls) => urls.length > 0 && urls.every((u) => fonts.has(path.posix.basename(u)));
  const out = [];
  for (const [block] of text.matchAll(/@font-face\s*\{[^}]*\}/gi)) {
    const name = /font-family\s*:\s*["']?([^"';}]+)/i.exec(block)?.[1]?.trim();
    if (name && has([...block.matchAll(/url\(\s*["']?([^"')]+)/gi)].map((m) => m[1]))) out.push(name);
  }
  for (const m of text.matchAll(/new\s+FontFace\s*\(\s*["'`]([^"'`]+)["'`]\s*,\s*["'`]\s*url\(\s*["']?([^"')]+)/gi)) if (has([m[2]])) out.push(m[1]);
  return out.filter((n) => !banned(n, own));
}

// The house kit's own names for faces (hfkit.css 'HF Cond', 'HF Sans'): the plates' look, or this film's cast (kitFor).
const KIT_FACES = declaredIn(fs.readFileSync(path.join(HF_KIT, "hfkit.css"), "utf8"), LIBRARY_FILES);
/** The names a beat may set type in: the film's cast (castOf: its faces' keys, an instance key it casts among them) or, on a plate bench, every library family key; the house kit's faces; `declared` and `own`. */
const allowedFaces = (declared = [], own = [], cast = null) => new Set([...(cast ? [...facesOf(cast.faces).map((x) => x.family), ...cast.faces] : LIBRARY.faces.flatMap((f) => [...f.files, ...(f.variable || [])]).map((x) => x.family)), ...KIT_FACES, ...declared, ...own].map(squash));

/**
 * The first face a text file sets type in that it may not (a CSS font or font-family, an SVG font-family, a canvas
 * font = or a fontFamily set in a script, whose quoted strings are read), or "". `allowed`: squashed names (allowedFaces).
 */
function bannedFaceIn(text, allowed = allowedFaces(declaredIn(text, LIBRARY_FILES)), { script = false, own = [] } = {}) {
  // (in a script only the quoted strings name a face: `ctx.font = size + 'px "HF Sans"'` names one, `el.style.font = f` none)
  const scripts = script ? [text] : [];
  const css = script ? "" : text.replace(/<script\b[^>]*>([\s\S]*?)<\/script>/gi, (_, js) => { scripts.push(js); return ""; });
  const decls = (t) => t.match(/font(?:-family|Family)?\s*[:=][^;{}\n]*/gi) || [];
  const values = [...decls(css).map((d) => d.replace(/^font(?:-family|Family)?\s*[:=]/i, "")), ...scripts.flatMap(decls).flatMap((d) => [...d.matchAll(/(["'])((?:(?!\1).)*)\1/g)].map((m) => m[2]))];
  for (const v of values) for (const f of familiesOf(v)) if (banned(f, own) || !allowed.has(squash(f))) return f;
  return "";
}

/**
 * The beat's folder, its files and the shared files it names (sharedOf: [[shared/<file>, path]]), all checked: refused with
 * every reason a file is refused for; its type off the film's cast or the library said in `warnings`. `media`: footage and
 * sound allowed (film render's pages; the PNG route never passes it).
 */
function checkBeat(ws, beat, { media = false } = {}) {
  if (!BEAT.test(String(beat || ""))) fail("a beat is named with a-z, 0-9 and dashes (hf/<beat>/ in the workspace)");
  const dir = realOr(path.join(ws, "hf", beat));
  if (!dir || !inside(dir, ws)) fail(`no folder hf/${beat}/ in the workspace`);
  if (!fs.existsSync(path.join(dir, "index.html"))) fail(`hf/${beat}/index.html is missing (the composition)`);
  const beatFiles = filesOf(dir, media);
  const shared = sharedOf(ws, beatFiles.filter((f) => TEXT.test(f)).map((f) => fs.readFileSync(path.join(dir, f), "utf8")));
  const where = new Map([...beatFiles.map((f) => [f, path.join(dir, f)]), ...shared]);
  const files = [...where.keys()];
  const text = (f) => fs.readFileSync(where.get(f), "utf8");
  const name = (f) => (f.startsWith("shared/") ? `out/beats/${f}` : `hf/${beat}/${f}`);
  const problems = files.filter((f) => TEXT.test(f)).map((f) => [f, bannedIn(text(f), media)]).filter(([, b]) => b);
  if (problems.length) fail(`nothing in a beat may reach off the page (the gate copies GSAP into vendor/ and the house fonts into fonts/; a picture goes in the beat's folder or public/media): ${problems.map(([f, b]) => `${name(f)}:${b.line}: ${b.what} in "${b.snippet}"`).join("; ")}`);
  // (HyperFrames' strict render refuses it at the film's render; refused here, the builder sees it on its first still)
  const templated = files.filter((f) => /\.(html?|m?js)$/i.test(f) && TEMPLATE_SELECTOR.test(text(f)));
  if (templated.length) fail(`a selector built from a template literal stops HyperFrames' bundler: write it as a plain string or join it with + (${templated.map(name).join(", ")})`);
  const own = files.filter((f) => /\.(woff2?|ttf|otf)$/i.test(f));
  let piece = [];
  try { piece = fs.readdirSync(path.join(ws, "public/fonts")); } catch { /* no fonts copied in */ }
  // (a captured product's own faces, from the folders the beat names, are the product's own like the brand's: never banned)
  const product = domFaces(ws, files.filter((f) => TEXT.test(f)).map(text));
  const brandOwn = brandFaces(ws), mine = [...brandOwn.map((f) => f.family), ...product.map((f) => f.family)];
  // (a film sets its type in its cast: a role no face fills, or one the library and the brand lack, is said on every beat)
  const warnings = [], cast = castOf(ws), wrong = cast ? ROLES.filter((k) => cast.type[k] && !faceRule("x", cast.type[k], brandOwn)) : [];
  if (cast && !cast.faces.length) warnings.push("TYPE-CAST: this film's faces are not cast: set src/look.ts TYPE (key, claim, label) to the faces you cast from its content, family keys of engine/fonts/fonts.json; captions and every scene that does not declare its own face are set in them");
  if (cast?.build && !cast.cast) warnings.push("TYPE-CAST: out/beats/shared/look.css casts no face, so the film wears the kit's own: cast this film's there, --type-key (the hero: HF Cond), --type-label (labels and the caption: HF Sans) and --type-tag (a third voice), family keys of engine/fonts/fonts.json chosen for its subject and footage (library/craft/type.md 1)");
  if (wrong.length) warnings.push(`TYPE-CAST: ${cast.build ? "out/beats/shared/look.css --type-" : "src/look.ts TYPE "}${wrong.map((k) => `${k} '${cast.type[k]}'`).join(", ")}: not a family key of engine/fonts/fonts.json nor one of the brand's faces`);
  // (a scene that is its own style may declare any library face in its own @font-face: the cast is the default, not a cap)
  const fonts = new Set([...LIBRARY_FILES, ...piece, ...brandOwn.map((f) => f.file), ...product.map((f) => f.file), ...own.map((f) => path.posix.basename(f))]);
  const allowed = allowedFaces(files.filter((f) => TEXT.test(f)).flatMap((f) => declaredIn(text(f), fonts, mine)), mine, cast);
  const faces = files.map((f) => [f, own.includes(f) ? BANNED_FACES.find((b) => squash(path.basename(f)).includes(squash(b)) && !mine.some((m) => squash(m) === squash(b))) || "" : TEXT.test(f) ? bannedFaceIn(text(f), allowed, { script: /\.m?js$/i.test(f), own: mine }) : ""]).filter(([, what]) => what);
  if (faces.length) warnings.push(`TYPE-FACE: a beat sets its type in ${cast ? `this film's cast (${cast.faces.join(", ")}: src/look.ts TYPE and the brand's) or a library face the beat declares in its own @font-face` : "the type library's faces (fonts/, public/fonts/fonts.json)"}, never a banned or system face: ${faces.map(([f, what]) => `${name(f)}: ${what}`).join("; ")}`);
  if (!headTag(fs.readFileSync(path.join(dir, "index.html"), "utf8"))) fail(`hf/${beat}/index.html has no <head> before its <body>`);
  return { dir, files: beatFiles, shared, warnings };
}

/** The workspace's frame [w, h], from its src/format.ts (the factory writes the channel's frame there); 1080x1920 without one. */
function frameOf(ws) {
  let src = "";
  try { src = fs.readFileSync(path.join(ws, "src/format.ts"), "utf8"); } catch { /* not an engine workspace */ }
  const n = (k, d) => Number(new RegExp(`^export const ${k} = (\\d+);$`, "m").exec(src)?.[1] || d);
  return [n("W", 1080), n("H", 1920)];
}

/**
 * Where a beat's words may sit, { x0, x1, y0, y1 }: the workspace's src/format.ts SAFE with its foot raised to the CAPTIONS
 * band's top (the film's own words stay above the band), and `band` the CAPTIONS band itself { y0, y1 } (HF.BAND, where the film's
 * captions sit); each the engine's own (9:16's, as frameOf's 1080x1920) where it names none.
 */
function safeOf(ws) {
  const read = (f) => { try { return fs.readFileSync(f, "utf8"); } catch { return ""; } };
  const srcs = [read(path.join(ws, "src/format.ts")), read(path.join(__dirname, "../../engine/src/format.ts"))];
  const box = (k) => Object.fromEntries([...(srcs.map((src) => new RegExp(`^export const ${k} = \\{([^}]*)\\};$`, "m").exec(src)?.[1]).find(Boolean) || "").matchAll(/(\w+): (-?[\d.]+)/g)].map(([, a, v]) => [a, Number(v)]));
  const s = box("SAFE"), c = box("CAPTIONS");
  return { x0: s.left, x1: s.right, y0: s.top, y1: Math.min(s.bottom, c.top), band: { y0: c.top, y1: c.bottom } };
}

/** The brand's curves the film cast (its src/look.ts MOTION.curves: filmEngine castMotion), { enter, exit, move, pop: [x1, y1, x2, y2] } as set; {} outside one. */
function curvesOf(ws) {
  let src = "";
  try { src = fs.readFileSync(path.join(ws, "src/look.ts"), "utf8"); } catch { return {}; }
  const line = /^\s*curves: \{(.*)\},$/m.exec(src)?.[1] || "";
  return Object.fromEntries([...line.matchAll(/(\w+): \[([^\]]*)\]/g)].map(([, r, b]) => [r, b.split(",").map(Number)]).filter(([, b]) => b.length === 4 && b.every(Number.isFinite)));
}

/** The workspace's palette (its src/look.ts PALETTE: ink, bone, ash, signal, each null when unset), or {} outside one. */
function paletteOf(ws) {
  try { return readPalette(fs.readFileSync(path.join(ws, "src/look.ts"), "utf8"), ["ink", "bone", "ash", "signal"]); } catch { return {}; }
}

/**
 * House kit file `f` set to this film: its frame [w, h] over the kit's 1080x1920, `palette` over hfkit.css's colours (a role
 * unset keeps the kit's), `cast` over its faces ('HF Cond' in the key face, 'HF Sans' in the label face; the other roles stand in
 * for one left uncast; `own` the brand's faces), its `safe` over HF.SAFE (its band over HF.BAND) and its brand `curves` over HF.EASE. With no cast (a
 * plate bench) the kit keeps its own faces. 'HF Sans' sets labels and lines at the kit's own weights, so it takes a label
 * instance's whole variable family.
 */
function kitFor(f, [w, h], palette = {}, cast = null, own = [], { safe = null, curves = {} } = {}) {
  const vars = { ink: palette.ink, bone: palette.bone, ash: palette.ash, accent: palette.signal };
  const t = cast?.type || {}, sans = t.label || t.claim || t.key, faceFor = { Cond: t.key || t.claim || t.label, Sans: (sans && instanceOf(sans)?.v.family) || sans };
  return fs.readFileSync(path.join(HF_KIT, f), "utf8")
    .replace("const FW = 1080, FH = 1920;", `const FW = ${w}, FH = ${h};`)
    .replace(/^ {2}const SAFE = \{[^}]*\};$/m, (line) => (safe ? `  const SAFE = { x0: ${safe.x0}, x1: ${safe.x1}, y0: ${safe.y0}, y1: ${safe.y1} };` : line))
    .replace(/^ {2}const BAND = \{[^}]*\};$/m, (line) => (safe?.band ? `  const BAND = { y0: ${safe.band.y0}, y1: ${safe.band.y1} };` : line))
    .replace(/^ {4}enter: .*, WHIP_CUT,$/m, (line) => ["enter", "move", "exit", "pop"].reduce((l, r) => (curves[r] ? l.replace(new RegExp(`${r}: '[^']*'`), `${r}: bezier(${curves[r].join(", ")})`) : l), line))
    .replace("width: 1080px; height: 1920px;", `width: ${w}px; height: ${h}px;`)
    .replace(/^:root \{ --ink: [^}]*\}$/m, (line) => Object.entries(vars).reduce((l, [k, v]) => (v ? l.replace(new RegExp(`--${k}: #[0-9A-Fa-f]{6};`), `--${k}: ${v};`) : l), line))
    .replace(/^@font-face \{ font-family: 'HF (Cond|Sans)';.*$/gm, (line, k) => (cast && faceFor[k] && faceRule(`HF ${k}`, faceFor[k], own, "../fonts")) || line);
}

/**
 * A beat's index.html at frame [w, h]: in <head> its CSP, UTF-8 (a server that names no charset reads Cyrillic or CJK
 * as Latin-1) and the script faces, the library's and `faces` (keys it sets beyond the library's listed ones); its root
 * composition's data-width and data-height the frame's (HyperFrames sizes the render by them). A face is never
 * thickened into a fake bold: an instance key or a brand face drawn heavier than it is stays as it is.
 */
function pageFor(html, [w, h], own = [], faces = []) {
  const head = headTag(html);
  if (!head) throw new Error("a page with no <head> before its <body> gets no CSP: not rendered");
  const at = head.index + head[0].length;
  return `${html.slice(0, at)}\n<meta http-equiv="Content-Security-Policy" content="${CSP}" />\n<meta charset="utf-8" />\n<style>\n:root { font-synthesis-weight: none; }\n${libraryFaces(own, faces)}\n</style>${html.slice(at)}`
    .replace(/<[^>]*data-composition-id="main"[^>]*>/, (tag) => tag.replace(/data-width="[^"]*"/, `data-width="${w}"`).replace(/data-height="[^"]*"/, `data-height="${h}"`));
}

/** The page's own <head> tag (its match): never a <header>, one inside a comment, or one after <body> (which is ignored). */
function headTag(html) {
  for (const m of html.matchAll(/<head(?=[\s>/])[^>]*>/gi)) {
    const before = html.slice(0, m.index);
    if (before.lastIndexOf("<!--") > before.lastIndexOf("-->")) continue;
    return /<body(?=[\s>/])/i.test(before) ? null : m;
  }
  return null;
}

/**
 * The libraries a beat may load, by their file under vendor/: a path, or the bytes of a file made from one. Whatever is not
 * installed here is left out (a beat that names it is told so, never handed an empty file).
 */
function libraries() {
  const out = new Map();
  const add = (name, file) => { if (fs.existsSync(file)) out.set(name, file); };
  for (const f of fs.existsSync(GSAP_DIST) ? fs.readdirSync(GSAP_DIST).filter((x) => x.endsWith(".min.js")) : []) add(f, path.join(GSAP_DIST, f));
  // three.js as a module (a beat's `import * as THREE from './vendor/three.module.js'`) and as the global THREE a classic script reads
  for (const f of ["three.module.js", "three.core.js"]) add(f, path.join(THREE_BUILD, f));
  if (out.has("three.module.js")) out.set("three.min.js", () => threeGlobal());
  // (three's glTF loader and the two utils it imports, from the same install as three.module.js, so they never drift: HF.world's o.model)
  if (out.has("three.module.js") && fs.existsSync(path.join(THREE_JSM, GLTF[0]))) for (const f of GLTF) out.set(path.basename(f), () => threeAddon(f));
  add("lottie.min.js", path.join(LOTTIE_DIST, "lottie.min.js"));
  // Rive's canvas runtime is a module that loads its wasm by fetch, which a beat may not: the bytes ride in a script (rive-wasm.js) it takes as `wasmBinary`
  add("canvas_advanced.mjs", path.join(RIVE_DIST, "canvas_advanced.mjs"));
  if (out.has("canvas_advanced.mjs")) out.set("rive-load.js", () => "window.__riveLoad = () => import('/vendor/canvas_advanced.mjs');\n");
  if (fs.existsSync(path.join(RIVE_DIST, "rive.wasm"))) out.set("rive-wasm.js", () => `window.__riveWasm = "${fs.readFileSync(path.join(RIVE_DIST, "rive.wasm")).toString("base64")}";\n`);
  return out;
}

/** three's current build as a classic script that sets window.THREE (esbuild's iife of the module, made once a version, kept in the temp folder). */
function threeGlobal() {
  const src = path.join(THREE_BUILD, "three.module.js");
  const kept = path.join(os.tmpdir(), `factory-three-global-${fs.statSync(src).size}.js`);
  if (!fs.existsSync(kept)) {
    const { buildSync } = require("esbuild");
    const r = buildSync({ entryPoints: [src], bundle: true, format: "iife", globalName: "THREE", minify: true, write: false });
    fs.writeFileSync(kept, r.outputFiles[0].contents);
  }
  return fs.readFileSync(kept);
}

const THREE_JSM = path.join(THREE_BUILD, "../examples/jsm"), GLTF = ["loaders/GLTFLoader.js", "utils/BufferGeometryUtils.js", "utils/SkeletonUtils.js"];
/** A three addon (`rel` under examples/jsm) as vendor/ serves it: its imports pointed at the files beside it; any other import refused. */
function threeAddon(rel, jsm = THREE_JSM) {
  // (an import statement's line, never a doc comment's `@three_import ... from 'three/addons/...'`)
  return fs.readFileSync(path.join(jsm, rel), "utf8").replace(/^(\s*(?:import|export|\})[^\n]*?\bfrom\s*)(['"])([^'"]+)\2/gm, (_, from, q, spec) => {
    const to = spec === "three" ? "./three.module.js" : GLTF.some((f) => path.posix.join(path.posix.dirname(rel), spec) === f) ? `./${path.posix.basename(spec)}` : null;
    if (!to) throw new Error(`three addon ${rel} imports ${spec}, which vendor/ does not hold`);
    return `${from}${q}${to}${q}`;
  });
}

/** A data file's twin script: a page that may not fetch reads it as `window.__hfData[<path>]` from <path>.js (HF.data). */
function twinOf(rel, file) {
  const body = /\.json$/i.test(rel) ? fs.readFileSync(file, "utf8").trim() : JSON.stringify(fs.readFileSync(file).toString("base64"));
  return `window.__hfData = window.__hfData || {};\nwindow.__hfData[${JSON.stringify(rel)}] = ${body};\n`;
}
// (a beat's own ledger and a registry block's template notes are no animation's data)
const NO_TWIN = /(?:^|\/)(?:blocks|package|hyperframes|hyperframes\.lock)\.json$|\.boxes\.json$/i;

/** The snapshot folders a text names as dom/<id>/... : their ids (HTML, CSS and fonts of a captured page: lib/captureBrowser.js domSnapshot). */
const domsIn = (texts) => [...new Set(texts.flatMap((t) => [...t.matchAll(/(?:^|[^\w.-])dom\/([\w-][\w.-]{0,80})\//g)].map((m) => m[1]).filter((d) => !/^\.+$/.test(d))))];

/**
 * What the copy of a beat to render holds, as [path in the copy, source]: the source a file to copy, or a function that
 * makes its text. Refused as checkBeat refuses. `media` (film render): footage and sound allowed, and each such file in
 * public/media the beat names as media/<file> staged beside the pictures (only those named: footage is large).
 */
function entriesOf(ws, beat, { media: footage = false } = {}) {
  const { dir, files, shared } = checkBeat(ws, beat, { media: footage });
  const frame = frameOf(ws), palette = paletteOf(ws), cast = castOf(ws), own = brandFaces(ws), look = { safe: safeOf(ws), curves: curvesOf(ws) };
  const mine = [...files.map((f) => [f, path.join(dir, f)]), ...shared];
  const read = (from) => fs.readFileSync(from, "utf8");
  const out = mine.map(([f, from]) => [f, f === "index.html" ? () => pageFor(staged(f, read(from)), frame, own, cast?.faces) : TEXT.test(f) ? () => staged(f, read(from)) : from]);
  for (const [f, from] of libraries()) out.push([`vendor/${f}`, from]);
  for (const [f, from] of mine.filter(([x]) => /\.(json|riv)$/i.test(x) && !NO_TWIN.test(x))) out.push([`${f}.js`, () => twinOf(f, from)]);
  for (const f of fs.readdirSync(HF_KIT)) out.push([`vendor/${f}`, () => staged(f, kitFor(f, frame, palette, cast, own, look))]);
  // (a folder's files, links to files followed as a copy follows them; a link to a folder never)
  const under = (root, to, { links = true } = {}) => {
    const walk = (d, rel) => {
      for (const e of fs.readdirSync(d, { withFileTypes: true })) {
        const p = path.join(d, e.name), r = `${rel}/${e.name}`;
        if (e.isDirectory()) walk(p, r);
        else if (e.isFile() || (links && e.isSymbolicLink() && fs.statSync(p, { throwIfNoEntry: false })?.isFile())) out.push([r, p]);
      }
    };
    walk(root, to);
  };
  const fonts = path.join(ws, "public/fonts");
  if (fs.existsSync(fonts)) under(fonts, "fonts");
  const media = path.join(ws, "public/media");
  const picture = (e) => e.isFile() && /\.(png|jpe?g|webp|gif|svg)$/i.test(e.name);
  const texts = mine.filter(([f]) => TEXT.test(f)).map(([, from]) => read(from));
  if (fs.existsSync(media)) {
    for (const e of fs.readdirSync(media, { withFileTypes: true })) if (picture(e)) out.push([`media/${e.name}`, path.join(media, e.name)]);
    const named = footage ? new Set(texts.flatMap((t) => [...t.matchAll(/(?:^|[^\w.-])media\/([\w-][\w.-]{0,120})/g)].map((m) => m[1]))) : new Set();
    for (const e of fs.readdirSync(media, { withFileTypes: true })) if (e.isFile() && MEDIA.test(e.name) && named.has(e.name)) out.push([`media/${e.name}`, path.join(media, e.name)]);
    // (a model and a clip's track the beat names, read by HF.data from their twins: media/<file>.js; HF.world o.model, HF.plane)
    for (const n of named) for (const f of [n, `${n}.track.json`, `${n}.matte.json`]) if (/\.(glb|track\.json|matte\.json)$/i.test(f) && fs.statSync(path.join(media, f), { throwIfNoEntry: false })?.isFile()) out.push([`media/${f}.js`, () => twinOf(`media/${f}`, path.join(media, f))]);
    // (a sequence's own folder, never a link out of the workspace: its pictures only; a cut-out's mattes, HF.cutout)
    for (const d of new Set([...sequencesIn(texts), ...[...named].map((n) => `${n}.matte`).filter((d) => fs.existsSync(path.join(media, `${d}.json`)))])) {
      const from = path.join(media, d), real = realOr(from);
      if (!real || !inside(real, media) || !fs.lstatSync(from).isDirectory()) continue;
      for (const e of fs.readdirSync(from, { withFileTypes: true })) if (picture(e)) out.push([`media/${d}/${e.name}`, path.join(from, e.name)]);
    }
  }
  // (one folder a name, never a link out of the workspace)
  const doms = path.join(ws, "public/dom");
  for (const d of domsIn(texts)) {
    const from = path.join(doms, d), real = realOr(from);
    if (!real || !inside(real, doms) || !fs.lstatSync(from).isDirectory()) continue;
    under(from, `dom/${d}`, { links: false });
  }
  return out;
}

/** A Build film's workspace: its clock is timeline/timeline.json (node run.js timeline). */
const timelineIn = (ws) => { try { return JSON.parse(fs.readFileSync(path.join(ws, "timeline", "timeline.json"), "utf8")); } catch { return null; } };
/** The timeline's beat whose page is hf/<beat> (its id in lower case), or null. */
const beatIn = (tl, beat) => (tl?.beats || []).find((b) => String(b.id).toLowerCase() === beat) || null;

/**
 * `entries` with the page as long as its beat on the Build film's timeline (frames / fps): the root composition's
 * data-duration set (or added), so a still, a motion draft and the render all play the page at the length HF.film checks.
 */
function withBeat(ws, beat, entries, seconds = null) {
  if (seconds === null) {
    const tl = timelineIn(ws), b = beatIn(tl, beat);
    if (!b) return entries;
    seconds = b.frames / tl.fps;
  }
  return entries.map(([rel, from]) => [rel, rel !== "index.html" ? from : () => {
    const html = String(from()), root = /<[^>]*data-composition-id="main"[^>]*>/.exec(html);
    if (!root) fail(`hf/${beat}/index.html has no root composition (data-composition-id="main")`);
    return html.replace(root[0], /data-duration="[^"]*"/.test(root[0]) ? root[0].replace(/data-duration="[^"]*"/, `data-duration="${seconds}"`) : root[0].replace(/>$/, ` data-duration="${seconds}">`));
  }]);
}

// (a beat in a film with its timeline is staged as film render stages it, footage allowed; one without, as its shot)
const entriesNow = (ws, beat) => (timelineIn(ws) ? withBeat(ws, beat, entriesOf(ws, beat, { media: true })) : entriesOf(ws, beat));

/** A copy of the beat to render, outside the workspace (`entries`, entriesNow): its folder. */
function stage(ws, beat, entries = entriesNow(ws, beat)) {
  const to = fs.mkdtempSync(path.join(os.tmpdir(), "factory-hf-"));
  // (a copy that fails half-way, a full disk, never leaves its half in the temp folder)
  try {
    fs.mkdirSync(path.join(to, "media"));
    for (const [rel, from] of entries) {
      const at = path.join(to, rel);
      fs.mkdirSync(path.dirname(at), { recursive: true });
      if (typeof from === "function") fs.writeFileSync(at, from());
      else fs.copyFileSync(from, at);
    }
  } catch (e) {
    removeTree(to);
    throw e;
  }
  return to;
}

const HF_VERSION = (() => { try { return JSON.parse(fs.readFileSync(path.join(path.dirname(HF_BIN), "../package.json"), "utf8")).version; } catch { return ""; } })();

/**
 * What a render of the beat reads (`entries`, entriesOf) as [name, body] parts: HyperFrames' version and arguments, the
 * beat's files, the libraries, the kit in this film's frame and palette, the fonts, the media and the snapshots it is
 * copied with. A picture straight in public/media that none of the beat's files names is left out of the hash, unless
 * the beat builds media paths at run time (a `media/${...}` template or string concat): then every staged media file
 * joins, so a replaced image re-renders the beat. Their hash is the beat's inputs (inputsOf).
 */
function partsOf(beat, entries) {
  const body = (from) => (typeof from === "function" ? from() : fs.readFileSync(from));
  const own = entries.filter(([r]) => TEXT.test(r) && (r.startsWith("shared/") || !RESERVED.has(r.split("/")[0]))).map(([, from]) => String(body(from))).join("\n");
  // (a path the beat builds at run time, `media/${file}` or "media/" + name, names no file statically: hash every
  // staged top-level media file then, or a replaced image would keep the old frames)
  const dynamic = /media\/\$\{|['"]\s*\+[^;\n]*media|media[^\n'"]{0,60}['"]\s*\+/.test(own);
  const parts = [["hyperframes", JSON.stringify([HF_VERSION, ...argsFor("render", beat, [], "", "").filter(Boolean)])]];
  for (const [rel, from] of entries) if (!/^media\/[^/]+$/.test(rel) || own.includes(rel) || dynamic) parts.push([rel, body(from)]);
  return parts;
}
const inputsOf = (beat, entries) => hashOf(partsOf(beat, entries));
/** What the beat's frames record (INPUTS): the inputs hash and each part's own, beside its frames. */
function recordOf(beat, entries) {
  const parts = partsOf(beat, entries);
  return { hash: hashOf(parts), files: Object.fromEntries(parts.map(([name, body]) => [name, fileHash(body)])) };
}

/** The public/media folders a beat's text names as media/<dir>/... (a frame sequence it plays): their names. */
function sequencesIn(texts) {
  const dirs = new Set();
  for (const t of texts) for (const m of t.matchAll(/(?:^|[^\w.-])media\/([\w-][\w.-]{0,80})\//g)) if (!/^\.+$/.test(m[1])) dirs.add(m[1]);
  return [...dirs];
}

/**
 * HyperFrames' environment: what Node and Chrome need to start, never a key; telemetry, the update check and the skills
 * refresh off (from 0.9.11 the CLI prints a line telling "the user" to run an update, which a session must never act on).
 */
function hfEnv() {
  const keep = ["PATH", "Path", "SYSTEMROOT", "SystemRoot", "WINDIR", "TEMP", "TMP", "TMPDIR", "HOME", "USERPROFILE", "LOCALAPPDATA", "APPDATA", "PROGRAMFILES", "ProgramFiles", "PROGRAMDATA", "ComSpec", "PATHEXT", "NUMBER_OF_PROCESSORS", "PROCESSOR_ARCHITECTURE", "OS", "LANG", "XDG_CACHE_HOME"];
  const env = {};
  for (const k of keep) if (process.env[k] !== undefined) env[k] = process.env[k];
  return { ...env, HYPERFRAMES_NO_TELEMETRY: "1", DO_NOT_TRACK: "1", NO_UPDATE_NOTIFIER: "1", HYPERFRAMES_NO_UPDATE_CHECK: "1", HYPERFRAMES_SKIP_SKILLS: "1" };
}

/**
 * The staged beat read in HyperFrames' own Chrome at the frame's size `frame` (lib/util/hf-tweens.js), on a sweep of the whole
 * beat, for a still as for a render: { tweens, cues, warnings }. `tweens` ([{start, end, what, how}] from the beat's own zero)
 * and `cues` (the page's CUES, {name: seconds}) go beside a render's frames (tweens.json, cues.json): the film engine's Footage.load
 * logs each at its scene's start, so the sound spotting (lib/sfx.js spot) hears a beat's moves and a sound anchors to its named
 * moments on the film's own clock. `texts` ([{text, from, to}], its readable texts) go beside them as texts.json, where the
 * must-show check (lib/mandatory.js) reads the words a page draws into its own frames. `warnings` are its legibility, loading
 * and type lines (lib/util/hf-tweens.js), each with its time span; TEXT-CLIP is text outside `safe` (safeOf); `words`, the
 * beat's spoken words, are never small-ok. A page that cannot be read
 * gives no tweens (its moves are heard from its pixels) and one warning that says so; it never stops the render.
 */
function readPage(staged, frame, { spawn = spawnSync, safe, words = "" } = {}) {
  const skipped = (why) => ({ tweens: null, cues: null, warnings: [`${SKIPPED} type, crop and overlap checks did NOT run: ${String(why).slice(0, 200)}. Nothing on this page was measured: read every still by eye for cut, small, tilted and overlapping words`] });
  try {
    const where = spawn(process.execPath, [HF_BIN, "browser", "path"], { encoding: "utf8", env: hfEnv(), timeout: 60 * 1000, windowsHide: true });
    const chrome = String(where?.stdout || "").trim().split("\n").pop();
    if (!chrome || !fs.existsSync(chrome)) return skipped("HyperFrames' Chrome was not found");
    const r = spawn(process.execPath, [path.join(__dirname, "hf-tweens.js"), staged, chrome, frame.join("x"), [safe.x0, safe.y0, safe.x1, safe.y1].join(","), ...(words ? [`--words=${words}`] : [])], { encoding: "utf8", env: hfEnv(), timeout: READ_MS, windowsHide: true, maxBuffer: 64 * 1024 * 1024 });
    // (the reader prints one JSON line, or exits with its reason on stderr: that reason is what the builder needs)
    const line = String(r?.stdout || "").trim().split("\n").pop();
    if (!line) return skipped(r?.error?.code === "ETIMEDOUT" ? `the page read ran past ${READ_MS / 60000} min` : String(r?.stderr || r?.error?.message || "").trim().split("\n").pop() || `the reader exited ${r?.status ?? "with no answer"}`);
    const read = JSON.parse(line);
    return { tweens: Array.isArray(read?.tweens) ? read.tweens : null, cues: read?.cues && typeof read.cues === "object" ? read.cues : null, filmCues: Array.isArray(read?.filmCues) ? read.filmCues : null, caps: Array.isArray(read?.caps) ? read.caps : null, texts: Array.isArray(read?.texts) ? read.texts : null, crops: Array.isArray(read?.crops) ? read.crops : [], overs: Array.isArray(read?.overs) ? read.overs : [], warnings: Array.isArray(read?.warnings) ? read.warnings : [] };
  } catch (e) {
    return skipped(String(e?.message || e));
  }
}
const SKIPPED = "CHECKS-SKIPPED:", READ_MS = 3 * 60 * 1000;

/** The words the voice says while `beat` plays (a Build film's timeline words in its beat; else voice.json's words inside its out/beats.json span), from `back` s before it, [{w, start, end}] from the beat's zero, [] when either is missing. */
function spokenWords(ws, beat, back = 0) {
  const tl = timelineIn(ws);
  if (tl) {
    const b = beatIn(tl, beat);
    return b && Array.isArray(tl.words) ? tl.words.filter((w) => w?.end > b.start - back && w?.start < b.end).map((w) => ({ w: String(w.w || ""), start: w.start - b.start, end: w.end - b.start })) : [];
  }
  try {
    const b = JSON.parse(fs.readFileSync(path.join(ws, "out", "beats.json"), "utf8")).find((x) => x?.id === beat);
    const words = JSON.parse(fs.readFileSync(path.join(ws, "voice.json"), "utf8")).words;
    return b && Array.isArray(words) ? words.filter((w) => w?.end > b.from - back && w?.start < b.to).map((w) => ({ w: String(w.w || ""), start: w.start - b.from, end: w.end - b.from })) : [];
  } catch { return []; }
}
const spokenIn = (ws, beat) => spokenWords(ws, beat).map((w) => w.w).join(" ");
/** The capture a page draws from `src` (in media/ or the beat's own folder): { rel, parts: those of its map that hold words, null with no map }, or null off those folders. */
function wordParts(ws, beat, src) {
  const rel = decodeURIComponent(String(src || "").split(/[?#]/)[0]).replace(/^\/+/, "");
  if (!rel || rel.split("/").includes("..")) return null;
  const file = rel.startsWith("media/") ? path.join(ws, "public", rel) : path.join(ws, "hf", beat, rel);
  let parts;
  try { parts = JSON.parse(fs.readFileSync(file.replace(/\.[^./\\]+$/, "") + ".boxes.json", "utf8")); } catch { return { rel, parts: null }; }
  return { rel, parts: (Array.isArray(parts) ? parts : []).filter((p) => String(p?.text || "").trim() && p.role !== "icon" && p.role !== "card" && Array.isArray(p.box)) };
}
/**
 * CROP-WORDS lines for the captures a page shows cropped through their words: each crop (`crops`: [{src, rect: [x0, y0, x1, y1]
 * in the picture's px, t, e: its element}] from hf-tweens) read against the picture's map of its parts (`<name>.boxes.json` beside it,
 * lib/captureBrowser.js; a picture without one is not read). A part is cut when a crop edge runs through its words: a side
 * edge inside it on a line the crop shows, or a top or foot edge across a one-line part (CROP_SLACK and CROP_LINE: hf-tweens).
 */
function cropNotes(ws, beat, crops) {
  const { CROP_SLACK, CROP_LINE } = require("./hf-tweens");
  const out = [], said = new Set();
  for (const { src, rect, t, e } of crops) {
    const map = Array.isArray(rect) && rect.length === 4 ? wordParts(ws, beat, src) : null;
    if (!map?.parts) continue;
    const { rel, parts } = map, [cx0, cy0, cx1, cy1] = rect, cut = [];
    for (const p of parts) {
      const [x, y, w, h] = p.box, x1 = x + w, y1 = y + h;
      const seenY = Math.min(y1, cy1) - Math.max(y, cy0), seenX = Math.min(x1, cx1) - Math.max(x, cx0);
      if (seenY <= 0 || seenX <= 0) continue;
      const inside = (e, a, b) => e > a + CROP_SLACK && e < b - CROP_SLACK;
      const side = seenY >= 0.6 * Math.min(h, CROP_LINE) && (inside(cx0, x, x1) || inside(cx1, x, x1));
      const across = h <= CROP_LINE && (inside(cy0, y, y1) || inside(cy1, y, y1));
      if (side || across) cut.push(String(p.text).replace(/\s+/g, " ").trim().slice(0, 40));
    }
    const key = `${rel} ${cut.join("|")}`;
    if (!cut.length || said.has(key)) continue;
    said.add(key);
    out.push(`CROP-WORDS ${Number(t || 0).toFixed(2)} s: ${e ? `${e} ` : ""}${rel}'s crop (x ${cx0}..${cx1}, y ${cy0}..${cy1} in its px) has an edge over ${CROP_SLACK} px inside its words (${cut.slice(0, 3).map((c) => `"${c}"`).join(", ")}${cut.length > 3 ? ` and ${cut.length - 3} more` : ""}): crop to whole words and lines, or end a cut line on "…"`);
  }
  return out;
}
/**
 * TEXT-OVER lines for the page's texts lying on a capture's own words: each text on a capture (`overs`: hf-tweens oversOf, its
 * box in the picture's px) read against the picture's map of its parts as two page texts are (over OVER of the smaller's box).
 * One line a text and capture, at its first time. A picture without a map (no OCR here) is one line naming its texts and
 * their moments, with the still that shows them, for the eye to read; a frame sequence's (footage, media/<dir>/) is none.
 */
function overNotes(ws, beat, overs) {
  const { OVER } = require("./hf-tweens");
  const maps = new Map(), said = new Map(), unread = new Map();
  for (const { src, t, e, s, box } of overs) {
    if (!Array.isArray(box) || box.length !== 4) continue;
    if (!maps.has(src)) maps.set(src, wordParts(ws, beat, src));
    const map = maps.get(src), key = `${src}|${e}|${s}`, area = (box[2] - box[0]) * (box[3] - box[1]);
    if (map && !map.parts && !/^media\/[^/]+\//.test(map.rel)) {
      const u = unread.get(map.rel) || unread.set(map.rel, new Map()).get(map.rel);
      if (!u.has(`${e}|${s}`)) u.set(`${e}|${s}`, { t, e, s });
    }
    for (const p of map?.parts || []) {
      const [x, y, w, h] = p.box, cut = Math.max(0, Math.min(box[2], x + w) - Math.max(box[0], x)) * Math.max(0, Math.min(box[3], y + h) - Math.max(box[1], y));
      const k = cut / Math.max(1, Math.min(area, w * h));
      if (k <= OVER) continue;
      const o = said.get(key) || said.set(key, { t, e, s, rel: map.rel, k: 0, words: [] }).get(key), word = String(p.text).replace(/\s+/g, " ").trim().slice(0, 40);
      o.k = Math.max(o.k, k);
      if (!o.words.includes(word)) o.words.push(word);
    }
  }
  return [...said.values()].map((o) => `TEXT-OVER ${Number(o.t || 0).toFixed(2)} s: ${o.e ? `${o.e} ` : ""}"${o.s}" lies on ${o.rel}'s own words (${o.words.slice(0, 3).map((w) => `"${w}"`).join(", ")}${o.words.length > 3 ? ` and ${o.words.length - 3} more` : ""}), ${Math.round(o.k * 100)}% of the smaller's box (limit ${Math.round(OVER * 100)}%): they read as one; move it onto a quiet part of the capture, or crop the capture so its words leave (data-over-ok where the overlap is the point)`).concat([...unread].map(([rel, u]) => {
    const texts = [...u.values()], at = [...new Set(texts.map((x) => Number(Number(x.t || 0).toFixed(2))))].slice(0, 12);
    return `TEXT-OVER unread ${at[0].toFixed(2)} s: ${rel} has no word map (.boxes.json), so the page's text on it is not read against its words: ${texts.slice(0, 4).map((x) => `${x.e ? `${x.e} ` : ""}"${x.s}" at ${Number(x.t || 0).toFixed(2)} s`).join(", ")}${texts.length > 4 ? ` and ${texts.length - 4} more` : ""}. Look for its words under them: node lib/util/hfguard.js still ${beat} --at ${at.join(",")}; move a text onto a quiet part of it, or crop its words away (data-over-ok where the overlap is the point)`;
  }));
}
/** A text's content words as the captions read them (lib/captions.js plainWords, no function word). */
const contentWords = (t) => { const { plainWords, FUNCTION_WORD } = require("../captions"); return plainWords(t).filter((w) => !FUNCTION_WORD.test(w)); };

// The codes film join refuses while one stands that the beat's notes.md does not keep (keepOf). EMPTY-PLACE is no refusal:
// gold letterboxes its pictures on black (gold-countup-to-flying-tasks: the foot band 0.31 or more in 63% of its frames), as
// wide as the owner's "bottom half empty" stills of 2026-12-01 (0.31-0.44); pixels alone cannot part them.
const REFUSE = new Set(["SAME-WORDS", "TEXT-CUT", "CROP-WORDS", "EDGE-WORDS", "TEXT-CLIP"]);
const codeOf = (line) => String(line).split(/[\s:]/)[0];
// The picture tells (plan-visual 3): report-only, kept as a REFUSE code is, until calibrated into REFUSE and STILL_DEFECTS.
const PICTURE_TELLS = new Set(["PICTURE-CARD", "PICTURE-GLOW", "BLUR-GROUND", "TYPE-ALONE", "PICTURE-ALONE"]);
/**
 * What keeps a tell on beat `beat` of workspace `ws`: { beat, excuse(code) }, the accepted reason ({ reason, cites }) of a
 * `kept <CODE>: "<quote>": why` line in out/beats/<beat>/notes.md quoting the owner's ask or the plan as it stood before the
 * build (filmCheck.holdReason), else null.
 */
function keepOf(ws, beat) {
  const fc = require("../filmCheck"), notes = (() => { try { return fs.readFileSync(path.join(ws, "out", "beats", beat, "notes.md"), "utf8"); } catch { return ""; } })();
  let context = null;
  return { beat, excuse: (code) => (notes ? fc.holdReason(notes, (context ??= fc.holdContext(path.basename(ws) === "agent-pdoom" ? path.dirname(ws) : ws)), `kept ${code}`) : null) };
}

/** Film render's mp4 `film` as a still a second from 0.5 s (past the entrance): { dir (a temp folder to remove), stills: [{file, t}] }. */
function secondStills(film) {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), "factory-stills-"));
  require("./media").ffmpeg(["-ss", "0.5", "-i", film, "-vf", "fps=1", path.join(dir, "s-%03d.png")], { timeoutMs: STILL_MS });
  return { dir, stills: fs.readdirSync(dir).sort().map((f, i) => ({ file: path.join(dir, f), t: 0.5 + i })) };
}

/**
 * Every line on beat `beat`'s read page (`page`, readPage's, its own warnings first), the one list the gate and film render
 * write: its words against its voice and the other beats (TEXT-SAID, REPEAT-TEXT, SAME-WORDS), its caption pages (CAPTION-BREAK, CAP-CONTRAST on the stills), its captures' crops and the
 * text on them, NO-CUES, and what its frames show (`frames`): { dir } a render's PNG frames (EMPTY-HOLD, DEAD-FOOT), { film }
 * film render's mp4 (those, and the still tells a second), { stills } a still call's (the still tells; with them the reskin
 * audit's report lines, reskinNotes). A REFUSE code's
 * line says how to keep it, or is said as kept.
 */
function pageNotes(ws, beat, page, frames = {}) {
  const tw = require("./hf-tweens"), fc = require("../filmCheck"), keep = keepOf(ws, beat);
  const kept = (l) => (REFUSE.has(codeOf(l)) || PICTURE_TELLS.has(codeOf(l)) ? fc.tellLine(codeOf(l), l, keep) : l);
  const out = (page.warnings || []).map(kept);
  if (page.texts) {
    // (the page's words against its voice, on stills as on the render, and against every other beat's)
    out.push(...tw.saidNotes(page.texts, spokenWords(ws, beat, 2), contentWords));
    const others = fs.readdirSync(path.join(ws, "hf")).filter((b) => b !== beat).map((b) => ({ beat: b, texts: tw.pageTexts(ws, b) })).filter((o) => o.texts);
    out.push(...tw.repeatNotes(page.texts, others).map((l) => fc.tellLine("REPEAT-TEXT", l, keep)), ...tw.sameNotes(page.texts, contentWords, Math.min(...frameOf(ws))).map(kept));
  }
  out.push(...cropNotes(ws, beat, page.crops || []).map(kept), ...overNotes(ws, beat, page.overs || []), ...require("../captions").capNotes(page.caps));
  if (page.tweens && !(page.cues && Object.keys(page.cues).length) && !page.filmCues?.length) out.push("NO-CUES: the page has no CUES (<script>const CUES = { <name>: <s> };</script>, or HF.cue's window.__cues): no sound can anchor to its moments");
  if (frames.dir || frames.film) {
    // (the near-empty still holds and the dead foot the film's check reads, said to the builder who can fill them)
    try {
      for (const h of frames.dir ? fc.framesHolds(frames.dir) : fc.filmHolds(frames.film)) out.unshift(`EMPTY-HOLD ${h.from.toFixed(2)}-${h.to.toFixed(2)} s: at most ${Math.round(h.ink * 100)}% of the read zone carries strong detail (limit ${Math.round(fc.HOLD.ink * 100)}%) and nothing in it moves (mean change under ${fc.HOLD.change} of 255) for ${(h.to - h.from).toFixed(1)} s (limit ${fc.HOLD.seconds} s): a warning; fill it, or excuse it in out/beats/${beat}/notes.md (help render)`);
    } catch (e) { out.push(`EMPTY-HOLD unmeasured: ${String(e?.message || e).split("\n")[0].slice(0, 160)}`); }
    try { out.unshift(...fc.pageDeadNotes(frames.dir || frames.film, beat)); } catch (e) { out.push(`DEAD-FOOT unmeasured: ${String(e?.message || e).split("\n")[0].slice(0, 160)}`); }
  }
  if (frames.stills || frames.film) {
    // (what the stills show, drawn in a canvas as in the page: words cut by the frame, nothing placed, a sheet at a slant)
    let made = null;
    try {
      made = frames.film ? secondStills(frames.film) : null;
      out.push(...fc.stillTells(made ? made.stills : frames.stills, keep));
      try { out.push(...require("../captions").contrastNotes(made ? made.stills : frames.stills, page.caps)); } catch (e) { out.push(`CAP-CONTRAST unmeasured: ${String(e?.message || e).split("\n")[0].slice(0, 160)}`); }
      // (the reskin audit beside them: report only, never a refusal)
      try { out.push(...reskinNotes(ws, beat, made ? made.stills : frames.stills)); } catch (e) { out.push(`RESKIN unmeasured: ${String(e?.message || e).split("\n")[0].slice(0, 160)}`); }
    } catch (e) { out.unshift(`${SKIPPED} the still tells (words cut by the frame, nothing placed, a sheet at a slant) did NOT run: ${String(e?.message || e).split("\n")[0].slice(0, 160)}`); } finally { if (made) removeTree(made.dir); }
  }
  return out;
}

/**
 * The reskin audit of beat `beat`'s stills (`stills`: [{ file, t }]), lines for its warnings, never a refusal. From the kit
 * parts its page uses (kits.partsIn): RECIPE-KEPT, each kit clip it lays in that kept recipe params (kitClip.keptLine);
 * CARRYOVER, a used kit's demo particular (its function cards' `carry`) in the page; RESKIN, a still whose colour-free layout
 * (looks.layoutOf) is within looks.LAYOUT_SAME of a used kit's plate or strip frame, a plate as alike as a quarter of all
 * plates spared (a common form is no copy). And REPEAT-LAYOUT, a still in a look of one of the newest other jobs' looks.json
 * (looks.recent; looks.distance, or rendering alone where the brand owns both) with that look's layout; a look kept with no
 * layout is said unmeasured, never a pass. MOVE-KEPT, an HF move of a kit part called as it comes (no options, or its demo's).
 * A beat the channel's house rules bind (a kits.must part, a house character's picture) is never a REPEAT-LAYOUT: the house
 * returning is the channel's signature. `reels`: [{ id, title, looks }] in place of looks.recent; `house`: channel.houseOf's.
 */
function reskinNotes(ws, beat, stills = [], { layouts = null, reels = null, house = require("../channel").houseOf() } = {}) {
  const K = require("../kits"), looks = require("../looks"), out = [], kept = new Set();
  const p = K.partsIn(ws, beat), real = p.used.filter((u) => !/^(catch-all|off-card)\./.test(u.part)), clips = K.clipsOf(ws);
  for (const u of real.filter((x) => x.how === "clip")) {
    const row = clips.filter((c) => c.out.split(/[\\/]/).pop() === u.file).pop(), line = row && require("../kitClip").keptLine(row.args, ws);
    if (line) { out.push(line); kept.add(u.part.split(".")[0]); }
  }
  for (const m of p.moves.filter((x) => x.kept && !/^(catch-all|off-card)\./.test(x.part))) {
    out.push(`MOVE-KEPT ${beat}: HF.${m.fn} as it comes (${m.kept} call${m.kept > 1 ? "s" : ""})`);
    kept.add(m.part.split(".")[0]);
  }
  const housed = real.some((u) => house.kits.must.includes(u.part.split(".")[0])) || house.characters.some((c) => c.images.some((f) => p.text.includes(path.basename(f))));
  for (const kit of new Set(real.map((u) => u.part.split(".")[0]))) {
    for (const c of new Set((K.functionsOf(kit)?.parts || []).flatMap(K.carryOf))) if (p.text.includes(c)) { out.push(`CARRYOVER ${kit}: "${c}"`); kept.add(kit); }
  }
  // (the newest other jobs' looks.json, film join's record; this film's own is no other reel: a look across its beats is its grammar)
  const job = path.basename(ws) === "agent-pdoom" ? path.dirname(ws) : ws;
  const recent = (housed ? [] : reels ?? looks.recent(job)).filter((it) => it?.id !== path.basename(job))
    .map((it) => ({ title: String(it?.title || it?.id || ""), rec: it?.looks })).filter((x) => x.rec?.v === looks.V && Array.isArray(x.rec.looks));
  if (!stills.length || (!real.length && !recent.length)) return out;
  const [W, H] = frameOf(ws), { w, h } = looks.sizeOf(W, H);
  const shots = stills.map((s) => {
    const px = require("./media").ffmpegBytes(["-i", s.file, "-vf", `scale=${w}:${h}:flags=area,format=rgb24`, "-frames:v", "1", "-f", "rawvideo", "-"]);
    return { t: s.t, sig: looks.sigOf(px, w, h), layout: looks.layoutOf(px, w, h) };
  });
  if (real.length) {
    const L = layouts || K.plateLayouts(), ids = Object.keys(L);
    const cards = [...new Set(real.flatMap((u) => (u.card ? [u.card] : u.how === "port" ? ids.filter((id) => K.choiceOf(id)?.kit === u.part.split(".")[0]) : [])))].filter((id) => L[id]);
    const common = (id) => ids.filter((o) => o !== id && looks.layoutSame(L[id].plate, L[o].plate) >= looks.LAYOUT_SAME).length >= 0.25 * (ids.length - 1);
    // (gold itself sits near a plate: 120 of 927 owner-rated gold frames, 6.5-8.5, reach LAYOUT_SAME. A layout alone is no
    // fault; a reskin is a layout near a kit whose recipe, move or demo words were kept too)
    const demos = cards.filter((id) => !common(id) && kept.has(K.choiceOf(id)?.kit));
    for (const s of shots) {
      let best = null;
      for (const id of demos) for (const d of [L[id].plate, ...L[id].strip]) { const r = looks.layoutSame(s.layout, d); if (r >= looks.LAYOUT_SAME && !(best?.r >= r)) best = { id, r }; }
      if (best) out.push(`RESKIN ${s.t} s: layout ${best.r.toFixed(2)} to plate ${best.id} (${path.relative(FACTORY, path.join(K.plateDir(), `${best.id}.jpg`)).split(path.sep).join("/")})`);
    }
  }
  const owned = (() => { try { return require("../filmMeasure").brandOwnsLook; } catch { return () => false; } })();
  const own = (sig) => { try { return owned(sig); } catch { return false; } };
  const unmeasured = new Set();
  for (const s of shots) {
    const hit = recent.flatMap((x) => (x.rec.looks || []).map((lk) => ({ ...x, lk }))).find(({ lk, title }) => {
      if (!lk?.sig || !(own(s.sig) && own(lk.sig) ? looks.renderDistance(s.sig, lk.sig) < looks.RENDER_THRESHOLD : looks.distance(s.sig, lk.sig) < looks.THRESHOLD)) return false;
      if (!Array.isArray(lk.layout)) { unmeasured.add(title); return false; }
      return looks.layoutSame(s.layout, lk.layout) >= looks.LAYOUT_SAME;
    });
    if (hit) out.push(`REPEAT-LAYOUT ${s.t} s: as "${hit.title.slice(0, 80)}" at its look ${hit.lk.id} (layout ${looks.layoutSame(s.layout, hit.lk.layout).toFixed(2)}, same look)`);
  }
  out.push(...[...unmeasured].map((t) => `REPEAT-LAYOUT unmeasured against "${t.slice(0, 80)}"`));
  return out;
}

/** HyperFrames' own Chrome (its cache, ~/.cache/hyperframes): found, or fetched once before a run, never mid-film where the agent has no network. */
const ensureChrome = () => spawnSync(process.execPath, [HF_BIN, "browser", "ensure"], { encoding: "utf8", env: hfEnv(), timeout: 10 * 60 * 1000, windowsHide: true }).status === 0;

/** The HyperFrames arguments for a command, checked: what it renders and where, nothing else. */
function argsFor(cmd, beat, rest, ws, staged) {
  if (cmd === "render") {
    if (rest.length) fail("render takes only the beat's name");
    return ["render", staged, "--format", "png-sequence", "--fps", String(HF_FPS), "-o", path.join(ws, "public/media", `hf-${beat}`), "--strict", "--no-best-effort", "--frames-cache-dir", "off", "--quiet"];
  }
  if (cmd === "still") {
    if (rest.length !== 2 || rest[0] !== "--at") fail("still takes the beat's name and --at <seconds,seconds,...>");
    const at = rest[1].split(",").map((x) => x.trim());
    if (!at.length || at.length > MAX_STILLS || !at.every((x) => /^\d+(\.\d+)?$/.test(x))) fail(`--at is 1-${MAX_STILLS} times in seconds, comma separated`);
    // (the beat's first frame always, and its last: HyperFrames' own end frame, kept by leaving out --no-end)
    return ["snapshot", staged, "--at", [...new Set([0, ...at.map(Number)])].join(","), "-o", path.join(ws, "out/hf", beat)];
  }
  if (cmd === "motion") {
    const max = require("../watch").MAX_WINDOW, m = rest.length === 2 && rest[0] === "--at" ? /^(\d+(?:\.\d+)?)-(\d+(?:\.\d+)?)$/.exec(rest[1]) : null;
    if (rest.length && !(m && Number(m[2]) > Number(m[1]) && Number(m[2]) - Number(m[1]) <= max)) fail(`motion takes the beat's name, and --at <from>-<to> (seconds, at most ${max} s) for a window other than its first`);
    return ["render", staged, "--format", "mp4", "--fps", String(PROXY_FPS), "--quality", "draft", "-o", proxyOf(ws, beat), "--frames-cache-dir", "off", "--quiet", ...(m ? ["--start", m[1], "--end", m[2]] : [])];
  }
  return fail(USAGE);
}
const USAGE = "usage: node hfguard.js render <beat> | still <beat> --at 0.5,1.2 | motion <beat> [--at 0-4]";
/** Where beat `beat`'s motion draft goes: out/watch/, beside watch's strips (never out/hf/<beat>/, whose stills a still call replaces). */
const proxyOf = (ws, beat) => path.join(ws, "out/watch", `hf-${beat}.mp4`);
/** The staged page's length (its root composition's data-duration), s; 0 without one. */
const secondsOf = (staged) => Number(/data-duration="([\d.]+)"/.exec(/<[^>]*data-composition-id="main"[^>]*>/.exec(fs.readFileSync(path.join(staged, "index.html"), "utf8"))?.[0] || "")?.[1]) || 0;

// What a frame of a beat's render takes, RGBA PNG at 1080x1920 (measured: about 7 GB a round of a 55 s
// film's beats), scaled to the frame's area until the beat has frames of its own to measure.
const HF_FRAME_BYTES = 1.1e6;

/**
 * About what a render of the staged beat writes, net: its frames (the root composition's data-duration at HF_FPS) at the
 * bytes a frame of its last render took (HF_FRAME_BYTES before one), less what removing the frames it replaces frees.
 * shortcut: a page with no data-duration counts no frames (the floor is still held); read HF.timeline's seconds if one ships without it.
 */
function renderBytes(ws, staged, outDir) {
  const frames = Math.ceil(secondsOf(staged) * HF_FPS);
  let n = 0, bytes = 0, freed = 0;
  for (const f of fs.existsSync(outDir) ? fs.readdirSync(outDir).filter((x) => x.endsWith(".png")) : []) {
    const st = fs.lstatSync(path.join(outDir, f));
    n++; bytes += st.size;
    // (a frame a pass put aside holds as a hard link frees nothing)
    if (st.nlink < 2) freed += st.size;
  }
  const [w, h] = frameOf(ws);
  return frames * (n ? bytes / n : (HF_FRAME_BYTES * w * h) / (1080 * 1920)) - freed;
}

// A sheet read costs w x h / 750 tokens: HyperFrames' (3 stills a row, 600 px each) is cut to SHEET_PX, about 1.5k tokens,
// its long side SHEET_LONG at most: each still on it is still read as a phone shows it.
const SHEET_PX = 1.1e6, SHEET_LONG = 1300;
/** The contact sheet `file` scaled down in place to SHEET_PX and SHEET_LONG (never up); said into `warnings` when it cannot be. */
function shrinkSheet(file, warnings) {
  const tmp = `${file}.tmp.jpg`;
  try {
    require("./media").ffmpeg(["-i", file, "-vf", `scale=w='trunc(iw*min(1,min(${SHEET_LONG}/max(iw,ih),sqrt(${SHEET_PX}/(iw*ih))))/2)*2':h=-2:flags=area`, "-q:v", "3", tmp], { timeoutMs: 60000 });
    fs.renameSync(tmp, file);
  } catch (e) {
    fs.rmSync(tmp, { force: true });
    warnings.push(`SHEET-SIZE: ${path.basename(file)} kept at its own size (${String(e?.message || e).slice(0, 120)})`);
  }
}

/** What a still call says it wrote in `dir`: the contact sheet by its path in workspace `ws` (the session's folder) and the stills in that folder, so the next step reads them without a search. */
function stillsSaid(beat, n, dir, ws) {
  const at = `${path.relative(ws, dir).split(path.sep).join("/")}/`, wrote = fs.existsSync(dir) ? fs.readdirSync(dir).sort() : [];
  const sheets = wrote.filter((x) => /^contact-sheet(-\d+)?\.jpg$/.test(x)).map((x) => at + x);
  return `hfguard: ${n} still(s) of ${beat}: ${sheets.length ? `the sheet ${sheets.join(", ")}; ` : ""}the stills in ${at}: ${wrote.filter((x) => x.endsWith(".png")).join(", ")}`;
}

/** What a motion call says: its draft of the beat's seconds `from`-`to` watched whole (lib/watch.js, in a child: run is synchronous), its strip and measured moves. */
function motionSaid(ws, beat, [from, to], spawn) {
  const rel = path.relative(ws, proxyOf(ws, beat)).split(path.sep).join("/"), len = Number((to - from).toFixed(3));
  const w = spawn(process.execPath, [path.join(__dirname, "..", "watch.js"), rel, "--at", `0-${len}`], { encoding: "utf8", cwd: ws, env: { ...process.env, FACTORY_WORKSPACE: ws }, timeout: STILL_MS, windowsHide: true, maxBuffer: 16 * 1024 * 1024 });
  const read = `${w?.stdout || ""}${w?.status === 0 ? "" : w?.stderr || w?.error?.message || ""}`.trim();
  return `hfguard: motion of ${beat}, ${from}-${to} s of the beat, a draft at ${PROXY_FPS} fps in ${rel} (its second 0 is the beat's ${from} s):\n${read || "watch read nothing"}`;
}

/** The free space the disk keeps, GB (config.machine.minFreeGB; FACTORY_MIN_FREE_GB in the agent's sessions, which never load config.js). */
const floorGb = () => Number(process.env.FACTORY_MIN_FREE_GB ?? require("../../config").machine.minFreeGB) || 0;

/**
 * Runs one command for the workspace `workspace`; returns { status, out } (refusals throw). A render records the hash of
 * its inputs beside its frames (INPUTS: inputsOf), and is not run, with a note, when its frames would take the disk under
 * its floor even after the job's superseded renders are cleared (cleanup.makeRoom), or when no render slot of this machine
 * came free in time (disk.renderSlotSync: `slot`, its options).
 * shortcut: the slot is waited for synchronously, as the render itself runs (spawnSync); in the factory's own process
 * that holds its event loop as the render does. Upgrade both to a child process if a wait ever starves it.
 */
function run(argv, { workspace = process.env.FACTORY_WORKSPACE || process.cwd(), spawn = spawnSync, slot = {} } = {}) {
  const [cmd, beat, ...rest] = argv;
  const ws = realOr(workspace);
  if (!ws) fail("no workspace");
  if (!["render", "still", "motion"].includes(cmd)) fail(USAGE);
  // (a Build film's page reads shared/data.js: baked fresh from the timeline and the posts, as film render bakes it)
  if (timelineIn(ws)) require("../film").bake(ws);
  const entries = entriesNow(ws, beat);
  const staged = stage(ws, beat, entries);
  try {
    const max = cmd === "motion" ? require("../watch").MAX_WINDOW : 0, long = cmd === "motion" && !rest.length && secondsOf(staged) > max;
    const args = argsFor(cmd, beat, long ? ["--at", `0-${max}`] : rest, ws, staged);
    const outDir = cmd === "render" ? path.join(ws, "public/media", `hf-${beat}`) : cmd === "still" ? path.join(ws, "out/hf", beat) : path.dirname(proxyOf(ws, beat));
    const record = recordOf(beat, entries), inputs = record.hash;
    // (a motion draft is one small mp4)
    if (inputs && cmd !== "motion") {
      const note = makeRoom(ws, renderBytes(ws, staged, outDir), floorGb());
      if (note) return { status: 1, out: `hfguard: hf-${beat} was not rendered: ${note}` };
    }
    const held = cmd !== "still" ? renderSlotSync({ say: (m) => console.error(`hfguard: ${m}`), ...slot }) : null;
    // (a builder's wait is never past its shell's cap: no slot by then fails, its note saying why, never a render it did not make)
    if (held && !held.ok) return { status: 1, slot: true, out: `hfguard: hf-${beat}: ${held.note}` };
    let r;
    try {
      if (cmd === "motion") fs.rmSync(proxyOf(ws, beat), { force: true });
      else removeTree(outDir);
      fs.mkdirSync(cmd === "motion" ? outDir : path.dirname(outDir), { recursive: true });
      r = spawn(process.execPath, [HF_BIN, ...args], { encoding: "utf8", env: hfEnv(), timeout: cmd === "still" ? STILL_MS : RENDER_MS, windowsHide: true, maxBuffer: 64 * 1024 * 1024 });
    } finally {
      held?.release();
    }
    const out = `${r.stdout || ""}${r.stderr || ""}`;
    // (a render that failed or timed out leaves no frames: half a sequence without its fps.txt plays slowed at 30 fps)
    if ((r.error || r.status !== 0) && cmd === "render") removeTree(outDir);
    if (r.error) return { status: 1, out: `hfguard: HyperFrames did not finish (${r.error.message})\n${out}` };
    if (r.status !== 0) return { status: r.status ?? 1, out };
    const frames = cmd === "motion" ? +fs.existsSync(proxyOf(ws, beat)) : fs.existsSync(outDir) ? fs.readdirSync(outDir).filter((f) => f.endsWith(".png")).length : 0;
    const page = frames ? readPage(staged, frameOf(ws), { spawn, safe: safeOf(ws), words: spokenIn(ws, beat) }) : { tweens: null, warnings: [] };
    page.warnings.unshift(...checkBeat(ws, beat, { media: Boolean(timelineIn(ws)) }).warnings);
    if (inputs && frames && cmd === "render") {
      fs.writeFileSync(path.join(outDir, "fps.txt"), String(HF_FPS));
      fs.writeFileSync(path.join(outDir, INPUTS), JSON.stringify(record));
      if (page.tweens) fs.writeFileSync(path.join(outDir, "tweens.json"), JSON.stringify(page.tweens));
      if (page.texts) fs.writeFileSync(path.join(outDir, "texts.json"), JSON.stringify(page.texts));
      if (page.cues && Object.keys(page.cues).length) fs.writeFileSync(path.join(outDir, "cues.json"), JSON.stringify(page.cues));
      // (its still and depth map, made in a child: run is synchronous on every path, the CLI's and the factory's)
      const still = spawn(process.execPath, ["-e", STILL_JS, outDir], { encoding: "utf8", timeout: STILL_MS, windowsHide: true });
      if (still?.status !== 0) page.warnings.push(`NO-STILL: no still of hf-${beat} (${String(still?.error?.message || still?.stderr || "").trim().slice(0, 160)})`);
    } else if (inputs && frames && cmd === "still") for (const f of fs.readdirSync(outDir).filter((x) => /^contact-sheet(-\d+)?\.jpg$/.test(x))) shrinkSheet(path.join(outDir, f), page.warnings);
    const stills = () => fs.readdirSync(outDir).map((f) => [f, /^frame-\d+-at-([\d.]+)s\.png$/.exec(f)]).filter(([, m]) => m).map(([f, m]) => ({ file: path.join(outDir, f), t: Number(m[1]) }));
    if (frames) page.warnings = pageNotes(ws, beat, page, !inputs ? {} : cmd === "render" ? { dir: outDir } : cmd === "still" ? { stills: stills() } : {});
    // (the warnings beside the frames they measured: the film judge reads them)
    if (frames && cmd !== "motion") fs.writeFileSync(path.join(outDir, WARNINGS), page.warnings.join("\n"));
    const said = cmd === "render"
      ? `hfguard: hf-${beat}: ${frames} frames (${(frames / HF_FPS).toFixed(2)} s at ${HF_FPS} fps) in public/media/hf-${beat}: draw them with Footage.load('media/hf-${beat}')`
      : cmd === "still" ? stillsSaid(beat, frames, outDir, ws) : frames && motionSaid(ws, beat, args.includes("--start") ? ["--start", "--end"].map((k) => Number(args[args.indexOf(k) + 1])) : [0, secondsOf(staged) || max], spawn);
    // (a check that did not run leads: never a quiet line under the others)
    const lines = [...page.warnings.filter((w) => w.startsWith(SKIPPED)), ...page.warnings.filter((w) => !w.startsWith(SKIPPED))];
    return { status: frames ? 0 : 1, out: frames ? [said, ...lines.map((w) => `hfguard: ${beat} ${w}`)].join("\n") : `hfguard: HyperFrames wrote nothing\n${out}` };
  } finally {
    removeTree(staged);
  }
}

// ---------------------------------------------------------------- the hosted registry: blocks the director may install

// The registry's own repository: its manifests, and the source files an item's licence is read from (never the manifest's
// word alone: a manifest's `license` is checked against the repository's LICENSE and the item's own licence files).
const SOURCE = "https://raw.githubusercontent.com/heygen-com/hyperframes/main";
const REGISTRY = `${SOURCE}/registry`;
const LISTING = "https://api.github.com/repos/heygen-com/hyperframes/contents/registry";
const REGISTRY_DIRS = { "hyperframes:block": "blocks", "hyperframes:component": "components" };
// A licence as its own text says it (the first of BSD's two forms that matches wins).
const LICENCE_TEXTS = [
  ["Apache-2.0", /Apache License,?\s+Version 2\.0/i],
  ["MIT", /\bMIT License\b|Permission is hereby granted, free of charge, to any person obtaining a copy/i],
  ["0BSD", /Permission to use, copy, modify, and\/or distribute this software for any\s+purpose with or without fee is hereby granted\.\s/i],
  ["ISC", /\bISC License\b|Permission to use, copy, modify, and\/or distribute this software for any\s+purpose with or without fee is hereby granted, provided/i],
  ["BSD-3-Clause", /Redistribution and use in source and binary forms[\s\S]{0,2000}Neither the name/i],
  ["BSD-2-Clause", /Redistribution and use in source and binary forms/i],
  ["OFL-1.1", /SIL OPEN FONT LICENSE|SIL Open Font License/i],
  ["CC0-1.0", /\bCC0 1\.0\b|Creative Commons Zero/i],
  ["Unlicense", /free and unencumbered software released into the public domain/i],
  ["Zlib", /\bzlib License\b|provided 'as-is', without any express or implied\s+warranty/i],
];
// Words that mark a licence a film may not carry, wherever they appear in an item's files.
const NOT_FREE = /GNU (?:Lesser |Library |Affero )?General Public License|Creative Commons Attribution[- ](?:Non-?Commercial|No-?Derivatives)|\bCC[- ]BY[- ]NC\b|\bAGPL\b|\bLGPL\b/i;
const LICENCE_FILE = /(^|\/)(LICEN[CS]E|COPYING|NOTICE)[^/]*$|THIRD[-_]PARTY/i;
const FONT = /\.(woff2?|ttf|otf)$/i;

function licencesIn(text) {
  const s = String(text || "");
  const ids = [...s.matchAll(/SPDX-License-Identifier:\s*([^\n*]+?)\s*(?:\*\/|-->|$)/gim)].flatMap((m) => m[1].replace(/[()]/g, " ").split(/\s+(?:AND|OR|WITH)\s+|\s+/i).filter(Boolean));
  const named = [];
  for (const [id, re] of LICENCE_TEXTS) if (re.test(s) && !(id === "BSD-2-Clause" && named.includes("BSD-3-Clause")) && !(id === "ISC" && named.includes("0BSD"))) named.push(id);
  return [...new Set([...ids, ...named])];
}

/**
 * The licence of registry item `name` (in `dir`) from its source files (the repository's LICENSE, the item's licence files, its
 * SPDX headers), never its manifest alone, and no text that marks a licence a film may not carry. A font needs a licence file of the item's own (a typeface is rarely the repository's
 * work). Refused when any of it is unknown or not redistributable, or when the manifest names a licence the files do not show.
 * { licence (an SPDX expression), from: [evidence files] }.
 */
async function sourceLicence({ dir, name, manifest, texts, get }) {
  const read = async (url, what) => {
    const r = await get(url).catch((e) => ({ ok: false, status: e.message }));
    if (!r.ok) fail(`${name}'s ${what} could not be read to verify its licence (HTTP ${r.status}): not installed`);
    return r;
  };
  const root = licencesIn(await (await read(`${SOURCE}/LICENSE`, "repository LICENSE")).text());
  if (root.length !== 1 || !permissive(root[0])) fail(`${name}'s repository LICENSE states ${root.join(", ") || "no licence the gate knows"}: not installed`);
  // (the item's folder, its subfolders listed in turn: the files the CLI does not copy, its licence files among them)
  const own = [];
  const walk = async (rel, depth) => {
    const list = await (await read(`${LISTING}/${rel}`, "file list")).json();
    for (const f of Array.isArray(list) ? list : []) {
      if (f?.type === "dir" && depth < 3) await walk(`${rel}/${f.name}`, depth + 1);
      else if (f?.type === "file" && LICENCE_FILE.test(f.name)) own.push(String(f.path || `${rel}/${f.name}`).replace(/^registry\//, ""));
    }
  };
  await walk(`${dir}/${name}`, 0);
  const found = new Map([["LICENSE (the repository)", root]]);
  for (const p of own) {
    const text = await (await read(`${REGISTRY}/${p}`, p)).text();
    if (NOT_FREE.test(text)) fail(`${name}'s ${p} carries a licence a film may not (${NOT_FREE.exec(text)[0]}): not installed`);
    const ids = licencesIn(text);
    if (!ids.length) fail(`${name}'s ${p} states no licence the gate knows: not installed`);
    found.set(p, ids);
  }
  for (const [f, body] of texts) {
    if (!TEXT.test(f)) continue;
    if (NOT_FREE.test(body)) fail(`${name}'s ${f} carries a licence a film may not (${NOT_FREE.exec(body)[0]}): not installed`);
    const ids = [...String(body).matchAll(/SPDX-License-Identifier/gi)].length ? licencesIn(body) : [];
    if (ids.length) found.set(f, ids);
  }
  const all = [...new Set([...found.values()].flat())];
  const bad = all.filter((id) => !permissive(id));
  if (bad.length) fail(`${name} is licensed ${bad.join(", ")} in its files: not a permissive licence (MIT, Apache-2.0, ISC, BSD, CC0, OFL for type), so it is not installed`);
  if ([...texts.keys()].some((f) => FONT.test(f)) && !own.length) fail(`${name} ships a font with no licence file of its own: its licence is unknown, so it is not installed`);
  const said = typeof manifest?.license === "string" ? manifest.license.replace(/[()]/g, " ").split(/\s+(?:AND|OR|WITH)\s+|\s+/i).filter(Boolean) : [];
  const unseen = said.filter((id) => !all.includes(id));
  if (unseen.length) fail(`${name}'s manifest names ${unseen.join(", ")}, which none of its files shows (${[...found].map(([f, ids]) => `${f}: ${ids.join(", ")}`).join("; ")}): its licence is unknown, so it is not installed`);
  return { licence: all.join(" AND "), from: [...found.keys()] };
}
// Licences a film may use freely (the beat's pictures carry no obligation beyond the notice kept in its ledger).
const PERMISSIVE = new Set(["MIT", "Apache-2.0", "ISC", "BSD-2-Clause", "BSD-3-Clause", "0BSD", "Unlicense", "CC0-1.0", "Zlib", "OFL-1.1"]);

/** Whether an SPDX expression is permissive: every term of an AND, or one side of an OR. */
function permissive(expr) {
  const ok = (e) => String(e).split(/\s+OR\s+/i).some((alt) => alt.split(/\s+AND\s+/i).every((t) => PERMISSIVE.has(t.replace(/[()]/g, "").replace(/\s+WITH\s+.*$/i, "").trim())));
  return typeof expr === "string" && expr.trim() !== "" && ok(expr);
}

// Where a registry block loads a library from, and the vendored copy that stands for it (relative to the page: ./vendor/).
const CDN = [
  [/https:\/\/cdn\.jsdelivr\.net\/npm\/gsap@[\d.]+\/dist\/([\w.-]+\.min\.js)/g, (_, f) => `./vendor/${f}`],
  [/https:\/\/cdn\.jsdelivr\.net\/npm\/three@[\d.]+\/(?:build\/three\.module\.js|\+esm)/g, () => "./vendor/three.module.js"],
  [/https:\/\/(?:cdn\.jsdelivr\.net\/npm\/three@[\d.]+\/build\/three\.min\.js|cdnjs\.cloudflare\.com\/ajax\/libs\/three\.js\/[\w.]+\/three\.min\.js)/g, () => "./vendor/three.min.js"],
  [/https:\/\/(?:cdn\.jsdelivr\.net\/npm\/lottie-web@[\d.]+\/build\/player\/lottie(?:\.min)?\.js|cdnjs\.cloudflare\.com\/ajax\/libs\/lottie-web\/[\d.]+\/lottie(?:\.min)?\.js)/g, () => "./vendor/lottie.min.js"],
];
// Web-font links: a beat sets its type in the house faces (fonts/), so a block's own links go.
const FONT_LINKS = [/<link\b[^>]*(?:fonts\.googleapis\.com|fonts\.gstatic\.com)[^>]*>[ \t]*\r?\n?/gi, /@import\s+url\([^)]*fonts\.googleapis\.com[^)]*\)\s*;?/gi];
// What a text says only in a comment (a licence link, an issue address) is no request.
const COMMENTS = [/<!--[\s\S]*?-->/g, /\/\*[\s\S]*?\*\//g, /^[ \t]*\/\/.*$/gm];

function localise(text) {
  let t = text;
  for (const [re, to] of CDN) t = t.replace(re, to);
  for (const re of FONT_LINKS) t = t.replace(re, "");
  for (const re of COMMENTS) t = t.replace(re, (m) => m.replace(/https?:\/\/[^\s"'`)<>]+/g, "<address removed>"));
  return t;
}

/** The distinct addresses a text still holds (what the gate has no copy of), at most `max`. */
const addressesIn = (text, max = 3) => [...new Set((text.replace(/https?:\/\/www\.w3\.org\/[\w./#-]*/g, "").match(/https?:\/\/[^\s"'`)<>]+/g) || []).map((u) => u.slice(0, 80)))].slice(0, max);

const runHf = (args, spawn, cwd) => spawn(process.execPath, [HF_BIN, ...args], { encoding: "utf8", env: hfEnv(), timeout: 90 * 1000, windowsHide: true, maxBuffer: 16 * 1024 * 1024, ...(cwd ? { cwd } : {}) });

/** The JSON a HyperFrames command printed (after any banner line), or fails with what it said. */
function jsonOf(r, what) {
  const out = String(r.stdout || "");
  for (const m of out.matchAll(/^[[{]/gm)) { try { return JSON.parse(out.slice(m.index)); } catch { /* a banner line: the next */ } }
  return fail(`the registry did not answer for ${what} (${String(r.stderr || out || r.error?.message || "no output").trim().slice(0, 200)})`);
}

/** The registry's blocks and components matching `words`, as lines for a session to read: name, size, seconds, tags, what it is. */
function catalog(words, { spawn = spawnSync, max = 12 } = {}) {
  const word = String(words || "").split(/\s+/).filter((w) => /^[\w-]+$/.test(w));
  // (the whole list is an array; a search is an object whose `results` are the matches)
  const got = jsonOf(runHf(["catalog", "--json", ...word], spawn), "the catalog");
  const items = (Array.isArray(got) ? got : got.results || []).filter((i) => REGISTRY_DIRS[`hyperframes:${i.type}`]);
  const lines = items.slice(0, max).map((i) => `${i.name} (${i.type}${i.dimensions ? `, ${i.dimensions.width}x${i.dimensions.height}` : ""}${i.duration ? `, ${Math.round(i.duration * 10) / 10} s` : ""}) [${(i.tags || []).slice(0, 5).join(", ")}]: ${String(i.description || "").slice(0, 110)}`);
  return `${items.length} match${items.length === 1 ? "" : "es"}${items.length > max ? ` (first ${max})` : ""}${lines.length ? `:\n${lines.join("\n")}` : ". Try other words, or none for the whole list."}\nInstall one: node lib/util/hfguard.js add <name> <beat>`;
}

/** A root index.html for a beat that holds one registry block as a sub-composition, at the film's frame [w, h]. */
function hostPage(name, sub, item, [w, h]) {
  const d = Math.round((item.duration || 5) * 100) / 100, dim = item.dimensions || { width: w, height: h };
  return [
    "<!doctype html>", "<html><head>", '<link rel="stylesheet" href="vendor/hfkit.css">', '<script src="vendor/gsap.min.js"></script>', '<script src="vendor/hfkit.js"></script>', "</head><body>",
    `<div id="root" data-composition-id="main" data-start="0" data-duration="${d}" data-width="${w}" data-height="${h}">`,
    `  <!-- ${name} is ${dim.width}x${dim.height}: fit it to this ${w}x${h} frame (a scale on its host, or edit the block), and set its words, faces and palette for this film -->`,
    sub ? `  <div data-composition-id="${name}" data-composition-src="${sub}" data-start="0" data-duration="${d}" data-width="${dim.width}" data-height="${dim.height}"></div>` : "",
    "</div>", "<script>", `const tl = HF.timeline(${d});`, 'HF.done(); window.__timelines["main"] = tl;', "</script>", "</body></html>", ""].join("\n");
}

/**
 * Installs registry item `name` into hf/<beat>/ and says what it did. The CLI writes it into a scratch folder; the gate
 * reads its licence from the source files (sourceLicence), points its library addresses at the vendored copies, refuses any
 * other address (the gate has no copy of it) and records the item in the beat's ledger (hf/<beat>/blocks.json). A block gets
 * a root index.html at the film's frame when the beat has none, to be sized and adapted to this film.
 */
async function add(name, beat, { workspace = process.env.FACTORY_WORKSPACE || process.cwd(), spawn = spawnSync, get = (u) => fetch(u, { signal: AbortSignal.timeout(30 * 1000) }) } = {}) {
  if (!/^[a-z0-9]([a-z0-9-]*[a-z0-9])?$/.test(String(name || ""))) fail("a registry item is named in a-z, 0-9 and dashes");
  if (!BEAT.test(String(beat || ""))) fail("a beat is named with a-z, 0-9 and dashes (hf/<beat>/ in the workspace)");
  const ws = realOr(workspace);
  if (!ws) fail("no workspace");
  const scratch = fs.mkdtempSync(path.join(os.tmpdir(), "factory-hf-add-"));
  try {
    fs.writeFileSync(path.join(scratch, "hyperframes.json"), "{}");
    const got = jsonOf(runHf(["add", name, "--dir", scratch, "--json", "--no-clipboard"], spawn), name);
    if (!got.ok) fail(`the registry did not install ${name}: ${String(got.error || got.message || "").slice(0, 200)}`);
    const dir = REGISTRY_DIRS[got.type];
    if (!dir) fail(`${name} is ${got.type}: only a block or a component installs into a beat (an example is a whole project: read it, never install it)`);
    // the manifest (its author and frame; its licence only as a claim the source files must show)
    const res = await get(`${REGISTRY}/${dir}/${name}/registry-item.json`);
    if (!res.ok) fail(`the registry holds no ${name} manifest to read its licence from (HTTP ${res.status}): not installed`);
    const item = await res.json();
    if (typeof item.license === "string" && item.license.trim() && !permissive(item.license.trim())) fail(`${name} is licensed ${item.license.trim()}: not a permissive licence (MIT, Apache-2.0, ISC, BSD, CC0, OFL for type), so it is not installed`);
    const files = (got.written || []).map((f) => path.relative(scratch, f).split(path.sep).join("/")).filter((f) => !/^TEMPLATE\.md$/i.test(f) && !f.startsWith("..") && !path.isAbsolute(f) && FILES.test(f));
    const texts = new Map(files.map((f) => [f, TEXT.test(f) ? localise(fs.readFileSync(path.join(scratch, f), "utf8")) : fs.readFileSync(path.join(scratch, f))]));
    const { licence, from } = await sourceLicence({ dir, name, manifest: item, texts, get });
    const left = [...texts].filter(([f, t]) => TEXT.test(f) && addressesIn(t, 1).length).map(([f, t]) => `${f}: ${addressesIn(t).join(", ")}`);
    if (left.length) fail(`${name} loads from outside the page, and the gate holds no copy of it (${left.join("; ")}): not installed. Build the beat from the parts it holds, or take another block`);
    const target = path.join(ws, "hf", beat), fresh = !fs.existsSync(path.join(target, "index.html"));
    // (hf/ and hf/<beat> are the workspace's own folders, never a link out of it: nothing is written through one)
    const linked = (p) => { try { return fs.lstatSync(p).isSymbolicLink(); } catch { return false; } };
    for (const p of [path.join(ws, "hf"), target]) if (linked(p) || (fs.existsSync(p) && !inside(realOr(p) || "", ws))) fail(`hf/${beat} leads out of the workspace: ${name} is not installed`);
    for (const [f, body] of texts) {
      const into = path.join(target, f);
      fs.mkdirSync(path.dirname(into), { recursive: true });
      if (linked(into) || !inside(realOr(path.dirname(into)) || "", target)) fail(`hf/${beat}/${f} leads out of the beat: ${name} is not installed`);
      fs.writeFileSync(into, body);
    }
    const sub = files.find((f) => /^compositions\/.+\.html$/.test(f));
    if (fresh && got.type === "hyperframes:block") fs.writeFileSync(path.join(target, "index.html"), hostPage(name, sub, item, frameOf(ws)));
    const ledger = path.join(target, "blocks.json");
    let list = [];
    try { list = JSON.parse(fs.readFileSync(ledger, "utf8")); } catch { /* the first */ }
    list = [...list.filter((x) => x.name !== name), { name, type: got.type.split(":")[1], license: licence, licenseFrom: from, author: item.author || "", source: `heygen-com/hyperframes registry/${dir}/${name}` }];
    fs.writeFileSync(ledger, JSON.stringify(list, null, 2));
    const host = sub ? ` Its sub-composition is hf/${beat}/${sub}${fresh && got.type === "hyperframes:block" ? `, hosted by hf/${beat}/index.html` : `: put its host <div data-composition-id="${name}" data-composition-src="${sub}" ...> in your index.html`}.` : "";
    return `hfguard: installed ${name} (${licence}) into hf/${beat}/: ${files.join(", ")}.${host} Adapt it to this film's frame, words, faces and palette, then look: node hfguard.js still ${beat} --at ...`;
  } finally {
    removeTree(scratch);
  }
}

/** The page beats the film plays, in its order: timeline/timeline.json's beats (in lower case, as film render names them) with a page in hf/, or hf/film, the whole film's page. */
function played(ws) {
  const ids = (timelineIn(ws)?.beats || []).map((b) => String(b?.id || "").toLowerCase()).filter((b) => BEAT.test(b));
  const has = (b) => fs.existsSync(path.join(ws, "hf", b, "index.html"));
  const beats = ids.filter(has);
  return beats.length ? beats : has("film") ? ["film"] : [];
}

/**
 * How long a command-line render or motion draft (a builder's) waits for a render slot: what the session's shell cap
 * (BASH_DEFAULT_TIMEOUT_MS, lib/directorSession.js sessionEnv) leaves past its own run (RENDER_MS; a render's still after
 * it), so it waits for a slot instead of failing a turn; outside a session, disk.renderSlotSync's own wait.
 */
function cliSlot(cmd, env = process.env) {
  const shell = Number(env.BASH_DEFAULT_TIMEOUT_MS) || 0;
  return shell ? { timeoutMs: Math.max(0, shell - RENDER_MS - (cmd === "render" ? STILL_MS : 0) - 60 * 1000) } : {};
}

async function main() {
  let r;
  const argv = process.argv.slice(2);
  try {
    if (!argv.length || ["help", "--help", "-h"].includes(argv[0])) { console.log(`${USAGE} | catalog [<words>] | add <block> <beat>`); return; }
    if (argv[0] === "catalog") { console.log(catalog(argv.slice(1).join(" "))); return; }
    if (argv[0] === "add") { console.log(await add(argv[1], argv[2])); return; }
    r = run(argv, { slot: cliSlot(argv[0]) });
  } catch (e) {
    console.error(`hfguard refused: ${e.message}`);
    process.exit(2);
  }
  console.log(r.out.trim());
  process.exit(r.status);
}

if (require.main === module) main();

module.exports = { main, cliSlot, HF_BIN, REFUSE, codeOf, keepOf, pageNotes, reskinNotes, entriesOf, withBeat, timelineIn, inputsOf, frameOf, WARNINGS, cropNotes, overNotes, run, RENDER_MS, hfEnv, instanceOf, PLATE_BENCH, readPage, safeOf, curvesOf, checkBeat, played, bannedIn, bannedFaceIn, argsFor, ensureChrome, kitFor, castOf, sequencesIn, stage, pageFor, withFallback, brandFaces, CSP, catalog, add, localise, permissive, libraries, threeAddon };
