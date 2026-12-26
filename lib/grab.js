#!/usr/bin/env node
/**
 * The factory's media gate for its agents (the material scout and the film agent), run from its real place in the
 * factory (an agent cannot edit it):
 *   node <factory>/lib/grab.js <url> <out> [--at <s>] [--seconds <n>] [--audio] [--whole] [--logo] [--page desktop|card|mobile] [--quote "<words>"] [--light]
 *   node <factory>/lib/grab.js <url> <out> [--record] [--light] [--page card|mobile|desktop] --do scroll:<px> --do wait:<ms> --do "click:<words>" (one step a --do)
 *   node <factory>/lib/grab.js <a page of the product's app> <out> --app [--record] [--dark|--light] [--do "<step>" ...]
 * Takes into the workspace (FACTORY_WORKSPACE, else the current folder), as `<out>` plus the extension of what came (any
 * extension `<out>` has is replaced), what a public address serves. For a film that is no ad (lib/campaign.js ad: organic,
 * the default) that is any FILE (an image, a GIF, a video, a sound, a 3D model) and,
 * on a page of any site yt-dlp has its own reader for (a video site's watch page, a news player, a post), the seconds
 * of its video asked with --at (or a video site's page by itself), credited to the video's title and channel, or its
 * sound with --audio (seconds yt-dlp cannot take: the page is captured instead, and `section` says why; a sound fails);
 * its licence and author are recorded where its source states them (licensedSource). For an ad, a FILE comes only from a source
 * whose licence allows that reuse (licensedSource, LICENSED): an Unsplash
 * photo (never Unsplash+), a Wikimedia Commons file or an Openverse item under CC0 or CC BY or in the public
 * domain (its licence and author read from the source's own API), a NASA library item NASA does not credit to someone else
 * (a checked US government work; a bare .gov/.mil address is never enough, and never a Library of Congress file, which
 * may be anyone's),
 * an archive.org item its page marks public domain, CC0 or CC BY (never its 78rpm or Live Music Archive collections), a
 * work The Met, the Art Institute of Chicago or the Cleveland Museum of Art marks public domain (its object page, read
 * from the museum's API: lib/webMaterial.js MUSEUMS), a Poly Haven file (all CC0: an HDRI, a texture), a model off the
 * open 3D mirror under those licences or one the Smithsonian's open record marks CC0 (lib/models3d.js); with --logo, a
 * mark's own image file from its owner's site, to name that very brand; any other address is never downloaded: it is
 * captured as a logged-out visitor sees its page (commentary on that very page, post or product, credited), and a media
 * file there is refused.
 *  - a sound: a sound file, or with --audio a video file's sound: --seconds (8, at most 120) from --at (0) as <out>.wav,
 *    measured as the sound effects' catalogue is (lib/sfx.js study: its seconds, onset, hit, end, loudness, peak, floor
 *    and clipped samples), with its waveform, <out>.wave.png, its seconds marked and its onset, hit and end drawn;
 *  - an X post as X shows it (<out>.png);
 *  - an image file as <out>.jpg (a PNG as <out>.png, its transparency kept; an SVG, such as a brand's logo, drawn at
 *    300 dpi as a transparent <out>.png); an animated GIF or any video file as <out>.mp4 (--seconds from --at) with a
 *    numbered contact sheet, <out>.sheet.jpg, with each frame's second, cleaned on the way in (lib/footage.js: HDR,
 *    interlacing, black bars, the longest shot past a cut, shake; what was done is its `footage`); with --whole every
 *    shot, its own camera move and its sound are kept (only HDR, fields and bars fixed): b-roll edited as it was shot;
 *  - a web page captured logged out (<out>.jpg, --page card by default; dark scheme, --light for the light one), with
 *    --quote the viewport holding those words in its middle and their box in the capture's px (a proof framed on its
 *    sentence, never the page top);
 *  - any other file (a 3D model, a texture) as it came, its own extension kept (never a script, nor a file named as a
 *    runner's config: bunfig.toml, package.json, tsconfig.json, .npmrc, vite.config.*).
 *  - with --app, a page of the product's own app (config.js channel.product.app: local or behind its sign-in, lib/appCapture.js)
 *    as its owner sees it, after the --do steps (click:<words>, hover:<words>, type:<field>=<text>, key:<keys>,
 *    scroll:<px>, wait:<ms>, go:<page>): <out>.jpg at twice its pixels with its map of parts, and with --record the
 *    steps as they happened, <out>.mp4 at 30 fps with a contact sheet; each step's box (and second, recorded) in the
 *    record and in <out>.steps.json, where the film's cursor lands. The app's own theme unless --dark or --light.
 *  - without --app, --do and --record act on and record a public page the same way (lib/appCapture.js capturePage):
 *    logged out, behind the public-only proxy, only scroll, wait and a click on a link or a button that opens or expands
 *    (never a sign-in, a form or a field, a download or a change); kind "page" (a still) or "page-recording".
 *  - with --from <the page it is on>, a file's address (a page's picture or video, as `research <page>` lists them) is
 *    taken as any address is, asked for with that page as its referer and credited to it;
 *  - with --from <url>, a capture Claude in Chrome saved of that page in the owner's own Chrome (its computer tool's
 *    screenshot or zoom with save_to_disk: <temp>/claude-chrome-screenshots-<random>/<file>.jpg|png, nothing else), a page
 *    behind a site's sign-in as the owner sees it: kind "page", copied in and the saved file deleted. Never blurred: a
 *    still has no page to blur, so the capture is framed past personal data.
 * Every address but the app's, and every redirect hop, must be public (http(s) on 80/443, no credentials, at most MAX_URL characters);
 * nothing names the owner. Each file is recorded in <workspace>/grabbed.jsonl (its address, the page, its credit and,
 * where known, its licence, in the credit where it asks for one) for the job's credits.txt, the post's caption and a
 * takedown, and printed as JSON. At most config.sources.maxGrabs files a workspace.
 */
const fs = require("fs");
const path = require("path");

// The factory's code loads its config, which reads the factory's .env into this process: drop those variables again
// at once (Chrome, started below, inherits this environment).
const before = new Set(Object.keys(process.env));
const assets = require("./assets");
const reader = require("./fetch");
const web = require("./webMaterial");
const media = require("./mediaDownload");
const browser = require("./captureBrowser");
const grid = require("./grid");
const models3d = require("./models3d");
const { ffmpeg, frameAt, probe, decodePcm } = require("./util/media");
const sfx = require("./sfx");
const { clean } = require("./footage");
const { removeTree } = require("./cleanup");
const { ENGINE_FONTS } = require("./filmEngine");
const { FREE_LICENCE: FREE, FREE_LICENCE_URL, THIRD_PARTY_CREDIT } = require("./agentCommands");
const sharp = require("sharp");
const appCapture = require("./appCapture");
for (const k of Object.keys(process.env)) if (!before.has(k)) delete process.env[k];

const SECONDS = 8;
const MAX_SECONDS = 120;
// Film and TV clip sites: a moment from a film or a show, kept under 3 s, whatever --seconds asks.
// shortcut: known hosts only; the prompt holds the same limit on film footage from any other site.
const FILM_CLIPS = /(^|\.)(clip\.cafe|getyarn\.io|yarn\.co|playphrase\.me)$/i;
const FILM_SECONDS = 2.9;
const SHEET_FRAMES = 12;
const PAGES = ["card", "mobile", "desktop"];
// Never kept as it came: what a runner, a shell, a browser or a double-click would run.
const RUNNABLE = /^\.(js|mjs|cjs|ts|mts|cts|tsx|jsx|html?|xhtml|shtml|mht|mhtml|php|py|pyw|pl|rb|sh|bash|zsh|tool|bat|cmd|ps1|psm1|psd1|exe|dll|msi|msp|com|scr|pif|cpl|msc|hta|vbs|vbe|jse|wsf|wsh|lnk|reg|scf|jar|app|pkg)$/i;
// Never written under these names: what bun, vite and npm in the agent's workspace read as config (a preload, a
// loader, import paths) would run whatever it names on the next render, past the agent's own permissions.
const RUNNER_CONFIG = /^(\.?bunfig\.toml|package(-lock)?\.json|bun\.lockb?|[jt]sconfig[\w.-]*\.json|\.npmrc|\.yarnrc[\w.-]*|\.env([\w.-]*)?|(vite|vitest|postcss|tailwind|babel)\.config\.[\w.]+|\.postcssrc[\w.]*|\.babelrc[\w.]*)$/i;
const { SIDE } = media;
const AUDIO = /\.(mp3|wav|ogg|oga|opus|flac|m4a|aac|weba)$/i;
const WAVE = { width: 1200, height: 300 };

const hostOf = (url) => { try { return new URL(url).hostname.replace(/^www\./i, ""); } catch { return ""; } };
const workspace = () => process.env.FACTORY_WORKSPACE || process.cwd();

/**
 * `<out>` as a path inside the workspace with no extension, also after resolving junctions and links (its folder is
 * made). No colon past the drive (an NTFS stream), no UNC path, a plain name.
 */
function checkOut(out, root = workspace()) {
  const raw = String(out || "");
  if (!raw || /^[\\/]{2}/.test(raw) || /:/.test(path.resolve(process.cwd(), raw).slice(2))) throw new Error("<out> must be a path inside the workspace");
  const file = path.resolve(process.cwd(), raw).replace(/\.[A-Za-z0-9]{1,5}$/, "");
  if (!/^[\w.-]+$/.test(path.basename(file))) throw new Error("<out>'s name takes letters, digits, '.', '-' and '_' only");
  const ws = fs.realpathSync.native(root);
  const rel0 = path.relative(path.resolve(root), path.dirname(file));
  if (rel0.startsWith("..") || path.isAbsolute(rel0)) throw new Error("<out> must be inside the workspace: a picture public/media/<name>, a clip footage/<name>");
  fs.mkdirSync(path.dirname(file), { recursive: true });
  const rel = path.relative(ws, path.join(fs.realpathSync.native(path.dirname(file)), path.basename(file)));
  if (!rel || rel.startsWith("..") || path.isAbsolute(rel)) throw new Error("<out> must be inside the workspace: a picture public/media/<name>, a clip footage/<name>");
  return file;
}

// The options that take a value (the word after one is never the url or <out>).
const VALUED = ["--at", "--seconds", "--page", "--quote", "--do", "--from", "--tz"];
// Its command line, as the toolbox's grab verb prints it (lib/tools/verbs.js reads it: one text, never two that drift).
const USAGE = `<url> <out> [--at <s>] [--seconds <1-${MAX_SECONDS}>] [--audio] [--whole] [--logo] [--page card|mobile|desktop] [--light] [--quote "<words>"] | <a post or page> <out> --tz <time zone> | <a file's address> <out> --from <the page it is on> | <url> <out> [--record] [--light] [--page card|mobile|desktop] --do scroll:<px> --do wait:<ms> --do "click:<words>" (one step a --do) | <a page of the product's app> <out> --app [--record] [--dark|--light] [--do "<step>" ...] | <a capture Claude in Chrome saved> <out> --from <the page it shows>`;
// What a saved capture takes with it: nothing (it is brought in as it is); a file found on a page, what a file takes.
const NOT_FROM = ["--app", "--do", "--record", "--at", "--seconds", "--quote", "--page", "--audio", "--whole", "--logo", "--light", "--dark", "--tz"];
const FILE_OPTIONS = ["--at", "--seconds", "--audio", "--whole", "--logo"];
const isWeb = (s) => /^https?:\/\//i.test(String(s ?? ""));

/** The options after the url and <out>: --at, --seconds, --page, --quote, --light, --audio, --whole, --logo, --record, each --do; --app and --dark; --from. */
function optionsOf(args) {
  const val = (k) => { const i = args.indexOf(k); return i >= 0 ? args[i + 1] : undefined; };
  const at = val("--at") === undefined ? null : Number(val("--at"));
  if (at !== null && !(at >= 0)) throw new Error("--at takes a second (0 or more)");
  const seconds = val("--seconds") === undefined ? SECONDS : Number(val("--seconds"));
  if (!(seconds > 0 && seconds <= MAX_SECONDS)) throw new Error(`--seconds takes 1-${MAX_SECONDS}`);
  const page = val("--page") ?? "card";
  if (!PAGES.includes(page)) throw new Error(`--page takes ${PAGES.join(", ")}`);
  const quote = String(val("--quote") ?? "").replace(/\s+/g, " ").trim().slice(0, 300);
  const rest = args.filter((a, i) => !a.startsWith("--") && !(i > 0 && VALUED.includes(args[i - 1])));
  const tz = val("--tz");
  if (args.includes("--tz")) { try { new Intl.DateTimeFormat("en", { timeZone: tz }); } catch { throw new Error('--tz takes a time zone as the IANA name ("Asia/Kolkata", "America/Los_Angeles", "UTC")'); } }
  const app = args.includes("--app");
  const steps = args.flatMap((a, i) => (a === "--do" && args[i + 1] !== undefined ? [args[i + 1]] : []));
  if (!app && args.includes("--dark")) throw new Error("--dark takes --app: a public page is captured dark unless --light");
  if (args.includes("--from") && NOT_FROM.some((k) => args.includes(k) && !(isWeb(rest[0]) && FILE_OPTIONS.includes(k)))) throw new Error(isWeb(rest[0]) ? `--from names the page a file is on: ${FILE_OPTIONS.join(", ")} only` : "--from brings a saved capture in as it is: no other option");
  return { url: rest[0], out: rest[1], at, seconds: FILM_CLIPS.test(hostOf(rest[0])) ? Math.min(seconds, FILM_SECONDS) : seconds, page, quote, light: args.includes("--light"), audio: args.includes("--audio"), whole: args.includes("--whole"), logo: args.includes("--logo"), pageAsked: args.includes("--page") || args.includes("--light"), ...(val("--page") ? { viewport: page } : {}), steps, record: args.includes("--record"), ...(tz ? { tz } : {}), ...(app ? { app, dark: args.includes("--dark") } : {}), ...(args.includes("--from") ? { from: val("--from") ?? "" } : {}) };
}

/** A clip's numbered contact sheet beside it (<out>.sheet.jpg): SHEET_FRAMES frames spread over it, and their seconds. */
function sheetOf(clip, out, seconds) {
  const tmp = fs.mkdtempSync(`${out}-frames-`);
  try {
    const at = Array.from({ length: SHEET_FRAMES }, (_, k) => Number(((seconds * (k + 0.5)) / SHEET_FRAMES).toFixed(2)));
    const files = [], frames = [];
    for (const [k, t] of at.entries()) {
      try { files.push(frameAt(clip, t, path.join(tmp, `${k + 1}.jpg`), { q: 3 })); frames.push({ n: files.length, second: t }); } catch { /* past its end */ }
    }
    if (!files.length) return null;
    grid.contactSheet(files, `${out}.sheet.jpg`);
    return { sheet: `${out}.sheet.jpg`, frames };
  } finally {
    removeTree(tmp);
  }
}

/**
 * A sound's waveform as <out>.wave.png: its seconds marked along it, its onset and end in grey, its hit in red. The
 * labels are set in the type library's grotesk, never a generic family (ffmpeg runs in its folder, so the font's path
 * holds no drive colon).
 */
async function waveOf(x, s, out) {
  const { width: W, height: H } = WAVE, mid = H / 2 - 12;
  const cols = Array.from({ length: W }, (_, c) => {
    let m = 0;
    for (let i = Math.floor((c * x.length) / W); i < Math.floor(((c + 1) * x.length) / W); i++) m = Math.max(m, Math.abs(x[i]));
    return m;
  });
  const top = Math.max(1e-6, ...cols), X = (t) => ((t / s.seconds) * W).toFixed(1);
  const bars = cols.map((m, c) => `M${c + 0.5} ${(mid - (m / top) * (mid - 10)).toFixed(1)}V${(mid + (m / top) * (mid - 10)).toFixed(1)}`).join("");
  const text = (words, size, color, x, y) => `drawtext=fontfile=Anybody-w1000-500.ttf:text='${words}':fontsize=${size}:fontcolor=${color}:x=${x}:y=${y}`;
  const minor = [0.05, 0.1, 0.5, 1].find((k) => s.seconds / k <= 60) || 2;
  const ticks = [];
  const labels = [text(`hit ${s.hit} s`, 14, "0xff4d4d", `${X(s.hit)}+5`, 3)];
  for (let k = 0; k * minor <= s.seconds; k++) {
    const t = k * minor, major = k % 5 === 0;
    ticks.push(`<path d="M${X(t)} ${H - 24}v${major ? 10 : 5}" stroke="#888"/>`);
    if (major) labels.push(text(Number(t.toFixed(2)), 13, "0xaaaaaa", `${X(t)}-tw/2`, H - 15));
  }
  const line = (t, c) => `<path d="M${X(t)} 0V${H - 24}" stroke="${c}" stroke-width="2"/>`;
  const svg = `<svg xmlns="http://www.w3.org/2000/svg" width="${W}" height="${H}"><rect width="100%" height="100%" fill="#111"/><path d="${bars}" stroke="#9fd8ff"/>${line(s.onset, "#777")}${line(s.end, "#777")}${line(s.hit, "#ff4d4d")}${ticks.join("")}</svg>`;
  const plain = `${out}.wave-plain.png`;
  const file = `${out}.wave.png`;
  try {
    await sharp(Buffer.from(svg)).png().toFile(plain);
    ffmpeg(["-i", plain, "-vf", labels.join(","), "-frames:v", "1", file], { cwd: ENGINE_FONTS, timeoutMs: 60000 });
  } finally {
    fs.rmSync(plain, { force: true });
  }
  return file;
}

/** A file with sound `src` as <out>.wav: `seconds` of it from `at`, 48 kHz, with what it measures and its waveform. */
async function soundOf(src, out, { at, seconds }) {
  const file = `${out}.wav`;
  ffmpeg(["-protocol_whitelist", "file", "-ss", String(at || 0), "-t", String(seconds), "-i", src, "-vn", "-ar", "48000", "-c:a", "pcm_s16le", file], { timeoutMs: 120000 });
  const x = decodePcm(file, { sr: 48000 });
  const s = x.length ? sfx.study(x) : null;
  if (!s || s.peak < -60) { fs.rmSync(file, { force: true }); throw new Error("no sound in it"); }
  return { kind: "sound", file, ...s, wave: await waveOf(x, s, out) };
}

/**
 * A downloaded file `src` (of content type `type`, first bytes `head`) made into <out>.<ext>: what came and its size.
 * A sound file, or with `audio` a video file's sound, is a sound (soundOf); `whole` keeps a video's every shot, move and sound.
 */
function keep(src, type, head, url, out, { at, seconds, audio = false, whole = false }) {
  const gif = head.subarray(0, 4).toString("latin1") === "GIF8";
  const png = head[0] === 0x89 && head[1] === 0x50;
  const image = /^image\//.test(type) && !/svg/.test(type);
  const raw = /^(application\/octet-stream|binary\/octet-stream)$/.test(type);
  const moving = /^video\//.test(type) || gif || (raw && /\.(mp4|mov|webm|m4v)$/i.test(new URL(url).pathname));
  const safe = ["-max_pixels", String(media.MAX_DECODE_PIXELS), "-protocol_whitelist", "file"];
  // (a sound file is one by its type or its name whatever else it is served as: application/ogg, a binary stream; and
  // with --audio anything that is not a picture is asked for its sound)
  if (/^audio\//.test(type) || (!image && !moving && AUDIO.test(new URL(url).pathname)) || (audio && !image && !gif)) return soundOf(src, out, { at, seconds });
  if (moving) {
    const file = `${out}.mp4`;
    // (cleaned on the way in: HDR, fields, bars, a cut, shake; what was done is on the record, `footage`)
    // (kept up to the stills' long side, so a push of 1.5x into the 1920 frame stays sharp)
    const c = clean(src, file, { at: gif ? 0 : at || 0, seconds: gif ? 0 : seconds, input: safe, vf: `scale='min(${media.SIDE},iw)':'min(${media.SIDE},ih)':force_original_aspect_ratio=decrease,scale=trunc(iw/2)*2:trunc(ih/2)*2`, encode: ["-c:v", "libx264", "-crf", "18", "-pix_fmt", "yuv420p", ...(whole && !gif ? ["-c:a", "aac", "-b:a", "192k"] : []), "-movflags", "+faststart"], ...(whole && !gif ? { oneShot: false, stabilise: false, audio: true } : {}) });
    const p = probe(file);
    if (!p.width || !p.seconds) { fs.rmSync(file, { force: true }); throw new Error("not a playable picture"); }
    // (a one-frame GIF is a still)
    if (gif && p.seconds < 0.2) { fs.rmSync(file, { force: true }); return keep(src, "image/gif-still", Buffer.alloc(4), url, out, {}); }
    return { kind: "video-clip", file, width: p.width, height: p.height, seconds: Number(p.seconds.toFixed(2)), ...(gif ? {} : { from: Number(c.at.toFixed(2)) }), ...(c.done.length ? { footage: c.done } : {}), ...(c.shots ? { shots: c.shots } : {}), ...sheetOf(file, out, p.seconds) };
  }
  if (image || type === "image/gif-still") {
    const file = `${out}.${png ? "png" : "jpg"}`;
    ffmpeg([...safe, "-i", src, "-frames:v", "1", "-vf", `scale='min(${SIDE},iw)':'min(${SIDE},ih)':force_original_aspect_ratio=decrease`, ...(png ? [] : ["-q:v", "2"]), file], { timeoutMs: 60000 });
    const p = probe(file);
    if (!p.width) { fs.rmSync(file, { force: true }); throw new Error("not a readable image"); }
    return { kind: "image", file, width: p.width, height: p.height };
  }
  const ext = (path.extname(new URL(url).pathname).toLowerCase().match(/^\.[a-z0-9]{1,6}$/) || [""])[0] || (/svg/.test(type) ? ".svg" : ".bin");
  if (RUNNABLE.test(ext)) throw new Error(`a ${ext} file is never kept`);
  const file = `${out}${ext}`;
  if (RUNNER_CONFIG.test(path.basename(file))) throw new Error(`${path.basename(file)} is a runner's config: never written`);
  fs.copyFileSync(src, file);
  return { kind: "file", file, type, bytes: fs.statSync(file).size };
}

/** An SVG file `src` drawn as <out>.png: 300 dpi, held to SIDE px, transparent (librsvg loads nothing it names). */
async function svgPng(src, out) {
  const file = `${out}.png`;
  await sharp(src, { density: 300, limitInputPixels: 50000000 }).resize({ width: SIDE, height: SIDE, fit: "inside", withoutEnlargement: true }).ensureAlpha().png().toFile(file);
  const { width, height } = await sharp(file).metadata();
  return { kind: "image", file, width, height };
}

const MEDIA_FILE = /\.(jpe?g|png|gif|webp|avif|bmp|tiff?|svgz?|heic|mp4|m4v|mov|webm|mkv|avi|ogv|mp3|wav|ogg|oga|opus|flac|m4a|aac|weba|glb|gltf|obj|fbx|stl|ply|3mf|usdz|usda|usdc|usd|spz|splat|ksplat|sog)$/i;
const strip = (html) => String(html || "").replace(/<[^>]*>/g, " ").replace(/\s+/g, " ").trim().slice(0, 120);
const LICENSED = "an Unsplash photo (images.unsplash.com, never Unsplash+), a Wikimedia Commons file or an Openverse item (its page) under CC0 or CC BY (never CC BY-SA) or in the public domain, a NASA library item NASA does not credit to someone else (a checked US government work; a bare .gov/.mil address is never enough, and never the Library of Congress's), an archive.org item marked public domain, CC0 or CC BY, a public-domain work's page at The Met, the Art Institute of Chicago or the Cleveland Museum of Art, a Poly Haven file (dl.polyhaven.org), a model off the 3D search under those licences, or with --logo a brand's own logo file";
// archive.org's collections never taken whatever an item's licence field says: the 78rpm records (Great 78) and the Live
// Music Archive's tapes (the 78s' rights are unsettled; live tapes are shared for non-commercial trading only).
const ARCHIVE_REFUSED = new Set(["78rpm", "georgeblood", "etree"]);
// A Poly Haven file (an HDRI, a texture, a model's file): its asset is its folder, or the file's name before its size.
const POLY_HAVEN = /^\/file\/ph-assets\/[^/]+\/[^/]+\/[^/]+\/(?:([\w-]+)\/[^/]+|([\w-]+?)_\d+k\.\w+)$/;

// A source that did not answer (its read carries the HTTP `status`, 0 for none; a dropped connection has none) is no
// licence refusal: the grab fails so the agent retries, never takes the file as an uncredited address.
const sourceFailed = (e) => typeof e?.status === "number" || e instanceof TypeError || e?.name === "TimeoutError";

/**
 * Where a file at `url` may come from (the media gate's licence check, at the trust boundary): { file (the address to
 * download), page, licence, credit, and where the source names them the work's title and author (`work`, `author`: the
 * post's credit) } for a source whose licence lets a user's posted reel reuse it, read from the
 * source's own API where it has one (Wikimedia Commons, Openverse, NASA, archive.org, the three museums, Poly Haven, the
 * Smithsonian's open data); null for any other address (captured as its page, never downloaded). Throws for a source that is licensed in general but not this item (an Unsplash+
 * photo, a Commons file or an Openverse item under another licence).
 */
async function licensedSource(url) {
  const u = new URL(url);
  const host = u.hostname.toLowerCase().replace(/^www\./, "");
  const model = models3d.creditOf(url);
  if (model) {
    if (!FREE.test(model.licence)) throw new Error(`this model's licence (${model.licence || "none named"}) is not CC0 or CC BY`);
    return { file: url, page: model.page, licence: model.licence, credit: model.credit, work: model.name, author: model.author };
  }
  if (host === "3d-api.si.edu") {
    const si = await models3d.smithsonianOf(url);
    if (si) return { file: url, page: si.page, licence: si.licence, credit: si.credit, work: si.name, author: si.author };
  }
  const work = await web.museumWork(url);
  if (work) return { file: work.file, page: work.page, licence: work.licence, credit: work.credit, work: work.work, author: work.author };
  if (host === "dl.polyhaven.org") {
    const m = POLY_HAVEN.exec(u.pathname);
    if (!m) throw new Error("this Poly Haven address names no asset");
    const id = m[1] || m[2];
    // (every Poly Haven asset is CC0: one its API knows is theirs to give)
    const a = await web.io.getJson(`https://api.polyhaven.com/info/${encodeURIComponent(id)}`);
    if (!a?.name) throw new Error(`Poly Haven has no asset ${id}`);
    const author = strip(Object.keys(a.authors || {}).join(", "));
    return { file: url, page: `https://polyhaven.com/a/${encodeURIComponent(id)}`, licence: "CC0", credit: `${author || a.name}, CC0 (Poly Haven)`, work: strip(a.name), author };
  }
  // (the Library of Congress holds others' works under every kind of rights, and its rights field cannot be read from
  // here (its API answers a bot check): none of its files is a US government work)
  if (host === "loc.gov" || host.endsWith(".loc.gov")) return null;
  if (host === "plus.unsplash.com") throw new Error("an Unsplash+ photo is paid: take a free Unsplash photo (images.unsplash.com)");
  if (host === "images.unsplash.com") return { file: url, page: "https://unsplash.com", licence: "Unsplash License", credit: "Unsplash" };
  // (a File: page, its Special:FilePath address, or index.php?title=File:...: each names the same file)
  const commons = host === "commons.wikimedia.org" ? /^\/wiki\/(?:File:|Special:FilePath\/(?:File:)?)(.+)$/.exec(u.pathname)?.[1] ?? /^File:(.+)$/.exec(u.searchParams.get("title") || "")?.[1]?.replace(/%/g, "%25")
    : host === "upload.wikimedia.org" ? /^\/wikipedia\/commons\/(?:thumb\/)?[0-9a-f]\/[0-9a-f]{2}\/([^/]+)/.exec(u.pathname)?.[1] : null;
  if (commons) {
    const title = decodeURIComponent(commons);
    const j = await web.io.getJson(`https://commons.wikimedia.org/w/api.php?action=query&format=json&titles=${encodeURIComponent(`File:${title}`)}&prop=imageinfo&iiprop=url|mime|extmetadata&iiurlwidth=${SIDE}`);
    const info = Object.values(j?.query?.pages || {})[0]?.imageinfo?.[0];
    const m = info?.extmetadata || {};
    const licence = strip(m.LicenseShortName?.value);
    if (!info || !FREE.test(licence)) throw new Error(`File:${title} on Wikimedia Commons is under ${licence || "no licence it states"}, not CC0, CC BY or the public domain`);
    const raster = /^image\/(jpeg|png|webp|tiff)$/.test(info.mime || "") && info.thumburl;
    return { file: raster ? info.thumburl : info.url, page: info.descriptionurl || `https://commons.wikimedia.org/wiki/File:${encodeURIComponent(title)}`, licence, credit: `${strip(m.Artist?.value) || title}, ${licence} (Wikimedia Commons)`, work: title.replace(/\.[a-z0-9]+$/i, "").replace(/_/g, " "), author: strip(m.Artist?.value) };
  }
  const ov = host === "openverse.org" ? /^(?:\/[a-z]{2}(?:-[a-z]{2})?)?\/(image|audio)\/([0-9a-f-]{36})/i.exec(u.pathname) : null;
  if (ov) {
    const j = await web.io.getJson(`https://api.openverse.org/v1/${ov[1]}${ov[1] === "image" ? "s" : ""}/${ov[2]}/`);
    const code = String(j?.license || "").toLowerCase();
    const licence = ["cc0", "pdm"].includes(code) ? code.toUpperCase() : `CC ${code.toUpperCase()} ${j?.license_version || ""}`.trim();
    if (!j?.url || !FREE.test(licence)) throw new Error(`this Openverse item is under ${code ? licence : "no licence it states"}, not CC0, CC BY or the public domain`);
    reader.checkUrl(j.url);
    return { file: j.url, page: j.foreign_landing_url || url, licence, credit: `${strip(j.creator) || strip(j.title) || "its author"}, ${licence} (${strip(j.source || j.provider) || "Openverse"})`, work: strip(j.title), author: strip(j.creator) };
  }
  // (a NASA library file is read from NASA's own API: an item it credits to someone else is theirs, and skipped)
  const nasa = host === "images-assets.nasa.gov" ? /^\/(?:image|video|audio)\/([^/]+)\//.exec(u.pathname)?.[1] : null;
  if (nasa) {
    const id = decodeURIComponent(nasa);
    const d = (await web.io.getJson(`https://images-api.nasa.gov/search?nasa_id=${encodeURIComponent(id)}`))?.collection?.items?.[0]?.data?.[0];
    if (!d) throw new Error(`NASA's library has no item ${id}`);
    if (THIRD_PARTY_CREDIT.test(`${d.description || ""} ${d.secondary_creator || ""} ${d.photographer || ""}`)) throw new Error(`NASA credits ${id} to someone else (${strip(d.secondary_creator || d.photographer) || "its description says so"}): it is theirs, not a US government work`);
    return { file: url, page: `https://images.nasa.gov/details/${encodeURIComponent(id)}`, licence: "public domain (a US government work)", credit: `NASA (${strip(d.title) || id}), public domain` };
  }
  // (no suffix makes a work the government's: state and local works on .gov/.mil hosts are copyrighted, and not
  // everything on a federal site is a federal work. Only a pipeline that checks the asset itself passes: NASA's above.)
  if (/\.(gov|mil)$/.test(host)) throw new Error(`no licence could be read for ${url}: a .gov/.mil address alone is not a US government work (state and local works on them are copyrighted); use a source whose page or API states the licence`);
  const ia = host === "archive.org" ? /^\/download\/([^/]+)\//.exec(u.pathname)?.[1] : null;
  if (ia) {
    const j = await web.io.getJson(`https://archive.org/metadata/${encodeURIComponent(ia)}`);
    const lic = String(j?.metadata?.licenseurl || "");
    const refused = [].concat(j?.metadata?.collection || []).find((c) => ARCHIVE_REFUSED.has(String(c).toLowerCase()));
    if (refused) throw new Error(`archive.org item ${ia} is in its ${refused} collection, which no reel takes from`);
    if (!FREE_LICENCE_URL.test(lic)) throw new Error(`archive.org item ${ia} is not marked public domain, CC0 or CC BY (its licence: ${lic || "none stated"})`);
    return { file: url, page: `https://archive.org/details/${ia}`, licence: lic, credit: `${strip([].concat(j.metadata.creator || [])[0]) || ia} (archive.org, ${lic.replace(/^https?:\/\//, "")})`, work: strip([].concat(j.metadata.title || [])[0]), author: strip([].concat(j.metadata.creator || [])[0]) };
  }
  return null;
}

/**
 * One grab: what it wrote, as the ledger records it. `open` (a film that is no ad, lib/campaign.js ad): any address's file,
 * a video page's seconds or its sound (web.siteSection), else its page captured; off, a file only from a licensed
 * source (licensedSource), or with `logo` a brand's own image, and any other address is captured as its page, a media
 * file there refused.
 */
/**
 * A page's own video file, as its HTML serves it (og:video, a <video>/<source> src, a plain .mp4/.webm/.mov address):
 * the largest by the height its address names (…-1080.mp4), else the first; null when the page serves none. A free
 * footage site's clip page (Mixkit, Coverr) that yt-dlp cannot read gives its clip this way.
 */
function videoFileOf(html, base) {
  const found = [];
  const add = (s) => { try { const u = new URL(String(s).replace(/&amp;/g, "&"), base); if (/^https?:$/.test(u.protocol) && /\.(mp4|webm|mov|m4v)$/i.test(u.pathname)) found.push(u.href); } catch { /* not an address */ } };
  for (const m of String(html).matchAll(/<meta[^>]+(?:property|name)=["']og:video(?::secure_url|:url)?["'][^>]*content=["']([^"']+)["']/gi)) add(m[1]);
  for (const m of String(html).matchAll(/<(?:video|source)\b[^>]*\bsrc=["']([^"']+)["']/gi)) add(m[1]);
  for (const m of String(html).matchAll(/https?:\/\/[^\s"'<>()]+\.(?:mp4|webm|mov|m4v)(?:\?[^\s"'<>()]*)?/gi)) add(m[0]);
  const height = (u) => Number((/[-_](\d{3,4})p?\.(?:mp4|webm|mov|m4v)/i.exec(u) || [])[1]) || 0;
  return [...new Set(found)].sort((a, b) => height(b) - height(a))[0] || null;
}

async function pageVideo(url) {
  // (getRaw: public addresses only, each redirect hop checked, the body capped; null on any failure)
  const got = await require("./util/pageFetch").getRaw(url, { userAgent: "Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/130 Safari/537.36", accept: "text/html,*/*", timeoutMs: 20000, maxBytes: 4_000_000 });
  return got ? videoFileOf(got.text, got.url) : null;
}

// A wall met once is the job's: walls.jsonl in the workspace, a line a host and mode ("app", "logged-out"), so no later
// scout tries it again. A bare 404 is one page's, never the host's.
const WALLED = /HTTP (401|403|429)|a wall/;
const modeOf = ({ app }) => (app ? "app" : "logged-out");
/** The walls this workspace met (its walls.jsonl): [{ host, mode, url, why, at }]. */
function walls(root = workspace()) {
  try { return fs.readFileSync(path.join(root, "walls.jsonl"), "utf8").split("\n").filter(Boolean).map((l) => JSON.parse(l)); } catch { return []; }
}
/** What a known wall tells a scout: the wall, when, and the way past it. */
function wallSaid(w) {
  const lift = w.mode === "app" ? "the owner signs in once with node run.js --app-login" : "look at it in the owner's Chrome (Claude in Chrome, read only), save a screenshot or zoom of it (save_to_disk) and bring it in with grab <saved file> <out> --from <its url>";
  return `${w.host} is a known wall in this job (${w.mode}: ${w.why}, at ${w.url}, ${w.at}): not tried again${w.mode === "app" ? "" : " (a page under that one, a post under a walled profile, still is)"}; ${lift}`;
}

// Where Claude in Chrome's computer tool saves a screenshot or zoom (save_to_disk): the one local folder grab takes from.
const CHROME_SAVES = /^claude-chrome-screenshots-[\w-]+$/;
const PNG_SIGN = Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]);
/** A capture Claude in Chrome saved, checked at the trust boundary: { file (its real path), type, head }; throws for any other file. */
function chromeSave(file) {
  const said = "--from takes only a capture Claude in Chrome saved, or one the capture verb made in this workspace's capture/ folder (its screenshot or zoom with save_to_disk: <temp>/claude-chrome-screenshots-<random>/<file>.jpg or .png)";
  let real;
  try { real = fs.realpathSync.native(path.resolve(String(file || ""))); } catch { throw new Error(`${said}: no such file`); }
  // (a capture the factory's own `capture` verb made in this workspace's capture/ folder is brought in as it is, and kept)
  const mine = path.relative(path.join(fs.realpathSync.native(workspace()), "capture"), real);
  const own = !!mine && !mine.startsWith("..") && !path.isAbsolute(mine);
  const parts = path.relative(fs.realpathSync.native(require("os").tmpdir()), real).split(path.sep);
  if (!own && (parts.length !== 2 || !CHROME_SAVES.test(parts[0]) || !/^[\w.-]+\.(jpe?g|png)$/i.test(parts[1]))) throw new Error(said);
  if (!fs.statSync(real).isFile()) throw new Error(said);
  const head = Buffer.alloc(8), fd = fs.openSync(real, "r");
  try { fs.readSync(fd, head, 0, 8, 0); } finally { fs.closeSync(fd); }
  const type = head[0] === 0xff && head[1] === 0xd8 && head[2] === 0xff ? "image/jpeg" : head.equals(PNG_SIGN) ? "image/png" : "";
  if (!type) throw new Error(`${said}: this one is no JPEG or PNG`);
  return { file: real, type, head, own };
}

// A picture a beat loads is served from the workspace's public/media: one written anywhere else is never seen.
const PICTURES = ["image", "page", "post"];
/** A picture `got` outside public/media moved there with its map of parts and page folder (`got` updated); throws on a name taken there. */
function served(got) {
  const media = path.join(workspace(), "public", "media");
  const r = path.relative(media, got.file);
  if (!r.startsWith("..") && !path.isAbsolute(r)) return;
  // (a design or motion reference in refs/ is studied, never served: it stays there, no part of the film's material)
  const ref = path.relative(path.join(workspace(), "refs"), got.file);
  if (!ref.startsWith("..") && !path.isAbsolute(ref)) return;
  const parts = [got.file, browser.boxesFile(got.file), require("./domSnapshot").domFolder(got.file), got.file.replace(/\.[^./\\]+$/, ".steps.json")].filter((f) => fs.existsSync(f));
  const taken = parts.find((f) => fs.existsSync(path.join(media, path.basename(f))));
  if (taken) {
    for (const f of parts) removeTree(f);
    throw new Error(`a picture goes in public/media/ (the folder the film serves), and public/media/${path.basename(taken)} is taken: grab it again as public/media/<another name>`);
  }
  fs.mkdirSync(media, { recursive: true });
  for (const f of parts) fs.renameSync(f, path.join(media, path.basename(f)));
  got.file = path.join(media, path.basename(got.file));
  if (got.boxes) got.boxes = browser.boxesFile(got.file);
}

/**
 * downloadFile, asked once more on a 403 with a referer (a CDN that serves its files only to its own pages): the page a
 * capture of this workspace found the file on, else the file's own site. A failure says the ways past it.
 */
async function download(url, file, o) {
  try {
    return await media.downloadFile(url, file, o);
  } catch (e) {
    if (e?.status === 403 && !o.referer) {
      const found = grabbed(workspace()).find((g) => g.url === url && g.page && g.page !== url)?.page;
      try { return await media.downloadFile(url, file, { ...o, referer: found || `${new URL(url).origin}/` }); } catch (again) { e = again; }
    }
    if (typeof e?.status === "number") e.message = `${e.message} for ${url}: take the same thing from its page (--page --quote), the official source or another outlet, or read it in the owner's Chrome and grab the saved capture with --from`;
    throw e;
  }
}

async function grab(opts) {
  // (a saved capture is how a wall is passed: never refused by one)
  if (opts.from !== undefined && !isWeb(opts.url)) return grabOnce(opts);
  const host = hostOf(opts.url), mode = modeOf(opts);
  // (the app signed in to again after its wall was met may have lifted it: tried again)
  const signedSince = (w) => { try { return mode === "app" && fs.statSync(require("./appCapture").SESSION()).mtimeMs > Date.parse(w.at); } catch { return false; } };
  // (a page under a logged-out wall is tried: a profile walls while its single posts open logged out)
  const deeper = (w) => { try { const p = new URL(w.url).pathname.replace(/\/+$/, ""); return mode !== "app" && Boolean(p) && new URL(opts.url).pathname.startsWith(`${p}/`); } catch { return false; } };
  const known = host && walls().find((w) => w.host === host && w.mode === mode && !signedSince(w) && !deeper(w));
  if (known) throw new Error(wallSaid(known));
  try {
    return await grabOnce(opts);
  } catch (e) {
    if (host && (e.code === "SIGNED_OUT" || (e.code === "PAGE_REFUSED" && WALLED.test(e.message)))) fs.appendFileSync(path.join(workspace(), "walls.jsonl"), `${JSON.stringify({ host, mode, url: opts.url, why: String(e.message).split("\n")[0].slice(0, 160), at: new Date().toISOString() })}\n`);
    throw e;
  }
}

async function grabOnce({ url: raw, out: outArg, at, seconds, page, quote, light, audio, whole = false, logo = false, pageAsked, app = false, from, steps = [], record: recording = false, dark = false, viewport, tz, open = !require("./campaign").ad() }) {
  if (!raw || !outArg) throw new Error(`usage: node grab.js ${USAGE}`);
  const saved = from === undefined || isWeb(raw) ? null : chromeSave(raw);
  // (a file's address found on a page: that page is its referer and its credit)
  const found = from !== undefined && !saved ? reader.checkUrl(from).href : null;
  const u = reader.checkUrl(saved ? from : raw);
  // (a route fragment is the page: only the studio's own #token= key is scrubbed, never a client-side route)
  u.hash = /^#token=/.test(u.hash) ? "" : u.hash;
  const url = u.href;
  const out = checkOut(outArg);
  const ledger = path.join(workspace(), "grabbed.jsonl");
  let n = 0;
  // (grab's own pieces: a capture's shots and page pictures are its own, never counted against these)
  try { n = fs.readFileSync(ledger, "utf8").split("\n").filter((l) => l && !l.startsWith('{"by":"capture"')).length; } catch { /* the first */ }
  const max = require("../config").sources.maxGrabs;
  if (n >= max) throw new Error(`this workspace has its ${max} grabs`);
  const dir = path.dirname(out);
  const name = path.basename(out);
  let got;
  let src = null;
  const acted = app || recording || steps.length > 0;
  const post = acted || saved ? null : web.postsOf(url)[0];
  if (saved) {
    got = { ...(await keep(saved.file, saved.type, saved.head, url, out, {})), kind: "page" };
    if (!saved.own) fs.rmSync(saved.file, { force: true });
    src = { page: url, credit: hostOf(url), licence: "a capture of a page as the owner sees it in their own Chrome, as commentary on it" };
  } else if (acted) {
    // (the product's own app, as its owner sees it: never a third party's, so it needs no licence of its own; any other
    // page logged out, behind the public-only proxy, only looked at)
    got = app ? await appCapture.captureApp(url, out, { steps: appCapture.stepsOf(steps), record: recording, dark: dark ? true : light ? false : null })
      : await appCapture.capturePage(url, out, { steps: appCapture.publicStepsOf(steps), record: recording, dark: !light, ...(viewport ? { shot: browser.SHOTS[viewport] } : {}), ...(tz ? { tz } : {}) });
    if (recording) Object.assign(got, sheetOf(got.file, out, got.seconds));
    fs.writeFileSync(`${out}.steps.json`, JSON.stringify(got.steps));
    if (app) {
      // (the same caution the gathered app assets carry: its words are its own, its live figures only that moment's)
      got.shows = assets.APP_SHOWS;
      src = { page: url, credit: String(require("../config").channel.product?.name || "").trim() || hostOf(url), licence: "the product's own app, captured from its owner's session" };
    }
  } else if (post) {
    const cdp = await browser.launch();
    try {
      const [a] = await web.xPostMaterial(post, dir, `${name}-grab`, { cdp, ...(tz ? { tz } : {}) });
      const file = `${out}${path.extname(a.file)}`;
      fs.renameSync(a.file, file);
      // (credited to its account, as the material's own credit names it: x.com/<user>, never the bare site)
      got = { kind: "post", file, width: a.width, height: a.height, credit: a.credit };
    } finally {
      await cdp.close();
    }
  } else {
    const tmp = `${out}.download`;
    try {
      const html = (t) => !t || /^(text\/html|application\/xhtml)/.test(t);
      const asPage = pageAsked || quote;
      // (open: a licensed source still gives its licence and author for the credit; any other address is taken as it is)
      if (!asPage && open) src = (await licensedSource(url).catch((e) => { if (sourceFailed(e)) throw e; return null; })) || { file: url, page: found || url, credit: hostOf(found || url), logo };
      else if (!asPage) src = (await licensedSource(url)) || (logo ? { file: url, page: url, licence: "a brand's own mark, shown to name it", credit: hostOf(url), logo: true } : null);
      if (!asPage && !src) {
        // (an address no licence covers: only its headers are read, and a file there is never taken)
        const head = await download(url, tmp, { skip: () => true });
        if (!html(head.type) || MEDIA_FILE.test(u.pathname)) throw new Error(`${hostOf(url)} is no licensed source, so a file there is never taken: take ${LICENSED}; or capture the page it is on (--page) when that very page is the subject`);
      }
      const d = src ? await download(src.file, tmp, { skip: html, ...(found ? { referer: found } : {}) }) : { saved: false };
      const shoot = async () => {
        const file = `${out}.jpg`;
        const info = await assets.shootOne(url, file, { kind: page, quote, dark: !light });
        return { kind: "page", file, width: info.width, height: info.height, title: String(info.title || "").slice(0, 200), boxes: browser.boxesFile(file), ...(info.quote ? { quote: { words: quote, box: info.quote } } : {}) };
      };
      // (a licensed site's page, a .gov article, is captured as any page is)
      if (d.saved) got = /svg/.test(d.type) || /\.svgz?$/i.test(new URL(src.file).pathname) ? await svgPng(tmp, out) : await keep(tmp, d.type, d.head, src.file, out, { at, seconds, audio, whole });
      else if (open && !asPage && !logo && (audio || at !== null || web.youtubeOf(url))) {
        // (a page with a video: those seconds of it, or its sound, as a file served there would be kept)
        const from = at ?? web.youtubeOf(url)?.start ?? 0;
        let file = null;
        try {
          file = await web.siteSection(url, from, seconds, dir, `${name}-section`, { audio, whole });
        } catch (e) {
          if (audio) throw e;
          // (yt-dlp cannot read it: the page's own video file, as its HTML serves it, is taken instead; failing that, no
          // yt-dlp here, a bot wall, a format it cannot read: the page is captured as any other, and the reply says why)
          const own = await pageVideo(url).catch(() => null);
          const v = own ? await media.downloadFile(own, tmp, { skip: html, referer: url }).catch(() => ({ saved: false })) : { saved: false };
          if (v.saved) got = { ...(await keep(tmp, v.type, v.head, own, out, { at: from, seconds, audio, whole })), from, credit: hostOf(url) };
          else got = { ...(await shoot()), section: `its seconds were not taken (${String(e.message).slice(0, 200)}): its page is captured instead` };
        }
        if (file) {
          try {
            // (credited to the video's own title and channel where its site names them, never only to the site)
            const info = await web.videoInfo(url);
            got = { ...(await keep(file, audio ? "audio/mp4" : "video/mp4", Buffer.alloc(4), `https://section.local/${path.basename(file)}`, out, { at: 0, seconds, audio, whole })), from, ...(info.title || info.channel ? { credit: web.creditOf(info.title, info.channel, hostOf(url)) } : {}) };
          } finally {
            fs.rmSync(file, { force: true });
          }
        }
      } else got = await shoot();
      if (src?.logo && got.kind !== "image") {
        fs.rmSync(got.file, { force: true });
        throw new Error("--logo takes a logo's image file (SVG, PNG, JPEG, WebP) only");
      }
    } finally {
      fs.rmSync(tmp, { force: true });
    }
  }
  if (PICTURES.includes(got.kind)) served(got);
  const rel = (f) => path.relative(workspace(), f).split(path.sep).join("/");
  // (a capture is commentary on its page; a file from an address that states no licence is credited to where it came from)
  const licence = src?.licence || (["page", "page-recording", "post"].includes(got.kind) ?"a capture of a public page or post, as commentary on it" : "");
  const record = { ...got, file: rel(got.file), ...(got.still ? { still: rel(got.still) } : {}), ...(got.sheet ? { sheet: rel(got.sheet) } : {}), ...(got.boxes ? { boxes: rel(got.boxes) } : {}), ...(got.wave ? { wave: rel(got.wave) } : {}), url: src?.file || url, page: src?.page || url, credit: got.credit || src?.credit || hostOf(url), ...(licence ? { licence } : {}), ...(src?.work ? { work: src.work } : {}), ...(src?.author ? { author: src.author } : {}), grabbedAt: new Date().toISOString() };
  fs.appendFileSync(ledger, `${JSON.stringify(record)}\n`);
  return record;
}

/** What a workspace grabbed (its grabbed.jsonl), each with its file's absolute path; lines that do not read are passed over. */
function grabbed(root) {
  let text = "";
  try { text = fs.readFileSync(path.join(root, "grabbed.jsonl"), "utf8"); } catch { return []; }
  // (a path on another drive is absolute even relative to the workspace: outside it too)
  const inside = (f) => { const r = path.relative(path.resolve(root), f); return Boolean(r) && !r.startsWith("..") && !path.isAbsolute(r); };
  return text.split("\n").filter(Boolean).map((l) => { try { return JSON.parse(l); } catch { return null; } })
    .filter((r) => r && typeof r.file === "string" && typeof r.url === "string" && (r.sheet === undefined || typeof r.sheet === "string"))
    .map((r) => ({ ...r, file: path.resolve(root, r.file), ...(r.sheet ? { sheet: path.resolve(root, r.sheet) } : {}) }))
    .filter((r) => inside(r.file) && (!r.sheet || inside(r.sheet)));
}

if (require.main === module) {
  const started = Date.now();
  Promise.resolve().then(() => grab(optionsOf(process.argv.slice(2)))).then(
    // (its pixels against the film's frame, computed: the Read tool shows a picture downsampled, so sharpness is never a guess)
    (r) => {
      console.log(JSON.stringify(r, null, 1));
      const line = r.kind === "sound" ? "" : require("./frame").fillLine(r.width, r.height);
      if (line) console.log(line);
      // (the line is the whole file's: a post inside a collage or a panel of a page is only as sharp as its own box)
      const b = r.quote?.box, box = (q) => `${q.x},${q.y},${q.w},${q.h}`;
      if (line && PICTURES.includes(r.kind)) console.log(`the whole file; a part used alone is as sharp as its own box: node run.js watch ${r.file} --box ${b ? `${box(b)} (the quote's lines)${b.clear ? `; the quote with no name the page marks round it (an author, a handle, an avatar): --box ${box(b.clear)}` : ""}` : "x,y,w,h"}`);
      if (r.kind === "video-clip") console.log(`${r.seconds} s kept at ${r.width}x${r.height} (${(fs.statSync(path.resolve(workspace(), r.file)).size / 1e6).toFixed(1)} MB), taken in ${Math.round((Date.now() - started) / 1000)} s: a beat takes only its moment (--at, --seconds), read on the sheet`);
      process.exit(0);
    },
    (e) => { console.error(`grab failed: ${e.message}`); process.exit(1); },
  );
}

module.exports = { grab, grabbed, walls, videoFileOf, checkOut, optionsOf, keep, svgPng, licensedSource, MAX_SECONDS, FILM_SECONDS, USAGE };
