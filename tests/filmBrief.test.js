// The shelf (lib/shelf, library/shelf.json), the vendored HyperFrames skills and engine/ENGINE.md: what the director
// reads of the library. No Claude is ever called and nothing renders: where a sheet is made, ffmpeg and ffprobe are
// stubbed.
require("./_env");
const test = require("node:test");
const assert = require("node:assert/strict");
const fs = require("node:fs");
const path = require("node:path");
const { ROOT, hasFfprobe, hasWithheldFilms, NO_WITHHELD, hasRepos, NO_REPOS } = require("./_fixtures");
const shelf = require("../lib/shelf");
const motionPrint = require("../lib/motionPrint");
const store = require("../lib/store");
const library = require("../lib/library");
const media = require("../lib/util/media");
const { logger } = require("../lib/util/log");
const { STATE_DIR } = require("../lib/util/paths");
const { removeTree } = require("../lib/cleanup");
// The shelf is every gold reel in the library, so a new one added by a PR counts without editing this file.
const GOLD = fs.readdirSync(path.join(ROOT, "library", "videos")).filter((d) => d.startsWith("gold-")).length;

const VIDEOS = path.join(library.LIB, "videos");
const SHELF_FILE = path.join(library.LIB, "shelf.json");

/**
 * Runs fn with ffprobe and ffmpeg stubbed (lib/util/media, as shelf.js calls them): a film's video probes in the
 * shape its shelf flag says (or `shape(slug)` says: true for 9:16), `seconds` long, and ffmpeg writes a small
 * file where it is told to. The state's shelf-sheets/ starts empty. fn gets the list of ffmpeg calls. The films in
 * `videos` (slugs) have their video on disk and ready (lib/store.js ready) as far as the code can tell, whatever this
 * machine's library holds (a fresh clone downloads one only when a reel needs it; a suite's other tests download and delete them).
 */
async function withStubbedMedia(fn, { seconds = 12.5, shape = null, videos = [] } = {}) {
  const real = { probe: media.probe, ffmpeg: media.ffmpeg, existsSync: fs.existsSync, ready: store.ready };
  const printOf = motionPrint.printOf;
  const present = new Set(videos.map((slug) => path.join(VIDEOS, slug, "video.mp4")));
  fs.existsSync = (p) => present.has(path.resolve(String(p))) || real.existsSync(p);
  const readyRels = new Set(videos.map((slug) => `videos/${slug}/video.mp4`));
  store.ready = (rel, o) => readyRels.has(rel) || real.ready(rel, o);
  const calls = [];
  const flags = new Map(shelf.load().films.map((f) => [f.slug, f.vertical]));
  removeTree(path.join(STATE_DIR, "shelf-sheets"));
  media.probe = (file) => {
    const v = shape ? shape(path.basename(path.dirname(file))) : flags.get(path.basename(path.dirname(file)));
    return v === undefined ? { width: 0, height: 0, seconds: 0 } : { width: v ? 1080 : 1920, height: v ? 1920 : 1080, seconds };
  };
  media.ffmpeg = (args) => { calls.push(args); fs.writeFileSync(args[args.length - 1], "sheet"); };
  // makeSheets also builds motion prints through motionPrint's own ffmpegBytes path.
  motionPrint.printOf = () => ({ v: 2, stats: {}, landings: [] });
  try {
    await fn(calls);
  } finally {
    Object.assign(media, { probe: real.probe, ffmpeg: real.ffmpeg });
    motionPrint.printOf = printOf;
    fs.existsSync = real.existsSync;
    store.ready = real.ready;
    removeTree(path.join(STATE_DIR, "shelf-sheets"));
  }
}

/** Runs fn with these library files (library paths, recipe outputs) on disk and ready as far as the code can tell: never whatever this machine's library holds. */
function withLibraryFiles(rels, fn) {
  const exists = fs.existsSync, ready = store.ready;
  const files = new Set(rels.map((rel) => path.join(library.LIB, rel)));
  fs.existsSync = (p) => files.has(path.resolve(String(p))) || exists(p);
  store.ready = (rel, o) => rels.includes(rel) || ready(rel, o);
  try { return fn(); } finally { fs.existsSync = exists; store.ready = ready; }
}

// Films the shelf never holds: made of generated imagery (the owner bans image generation and the engine
// cannot make it), the clay video among them.
const GENERATED = ["mpg-elaborate-overnight-scene-from-shared", "mpg-motion-piece-by-anjmaxx-anjmaxx", "mpg-infinite-zoom-landscape-loop-koldo2k", "mpg-one-shot-music-video-from-song-and", "pm-fal-motion-design-showreel", "pm-clay-style-music-video"];
const GENERATORS = /\b(fal\.ai|fal|sdxl|seedance|kling|midjourney|stable diffusion|dall-?e|runway|sora|flux|imagen)\b/i;
const GROUPS = ["awe", "how-it-works", "numbers", "character", "form", "type", "material"];

test("library/shelf.json: the gold reels and 8 negatives, every one a film in the library, none built on generated imagery", { skip: !hasWithheldFilms && NO_WITHHELD }, () => {
  const raw = JSON.parse(fs.readFileSync(SHELF_FILE, "utf8"));
  assert.equal(raw.version, 1);
  assert.equal(raw.films.length, GOLD);
  assert.ok(raw.films.every((f) => f.slug.startsWith("gold-")), "the shelf is the gold reels alone");
  assert.equal(raw.negative.length, 8);
  const slugs = [...raw.films, ...raw.negative].map((f) => f.slug);
  assert.equal(new Set(slugs).size, slugs.length, "no film twice");
  for (const f of raw.films) {
    assert.ok(fs.existsSync(path.join(VIDEOS, f.slug, "meta.json")), `${f.slug} is in library/videos`);
    assert.ok(GROUPS.includes(f.group), `${f.slug}: group ${f.group}`);
    assert.ok(typeof f.device === "string" && f.device.length > 20 && f.device.length <= 200, `${f.slug}: one move, <= 200 characters`);
    // (a face-led gold reel teaches the story only: no faceless film can borrow its pictures)
    assert.ok(["concept,film", "concept"].includes(f.serves.join()), `${f.slug} serves`);
    assert.equal(typeof f.vertical, "boolean", `${f.slug}: vertical`);
    assert.ok(!GENERATED.includes(f.slug), `${f.slug} is not built on generated imagery`);
    const said = `${fs.readFileSync(path.join(VIDEOS, f.slug, "meta.json"), "utf8")}\n${fs.existsSync(path.join(VIDEOS, f.slug, "study.md")) ? fs.readFileSync(path.join(VIDEOS, f.slug, "study.md"), "utf8") : ""}`;
    assert.doesNotMatch(said, GENERATORS, `${f.slug} names no image generator`);
  }
  for (const n of raw.negative) {
    assert.ok(fs.existsSync(path.join(VIDEOS, n.slug, "meta.json")), `${n.slug} is in library/videos`);
    assert.ok(typeof n.lesson === "string" && n.lesson.length > 20, `${n.slug}: its lesson`);
  }
  for (const g of GROUPS) assert.ok(raw.films.some((f) => f.group === g), `the ${g} group has films`);
  assert.ok(raw.films.filter((f) => f.vertical).length >= 4, "enough 9:16 films to keep one among every reel's references");
  const { films, negative } = shelf.load();
  assert.equal(films.length, GOLD, "every film is in the library, so the shelf keeps it");
  assert.equal(negative.length, 8);
  assert.ok(shelf.has("gold-camera-never-stops") && !shelf.has("pm-first-10-yellow-line") && !shelf.has("pm-what-is-git-explainer") && !shelf.has("not-a-film"));
});

test("library/shelf.json: each film's vertical flag is its video's shape", { skip: !hasFfprobe && "no ffprobe" }, () => {
  for (const f of shelf.load().films) {
    const video = path.join(VIDEOS, f.slug, "video.mp4");
    if (!fs.existsSync(video)) continue;
    const { width, height } = media.probe(video);
    assert.ok(width > 0 && height > 0, `${f.slug}'s video can be read`);
    assert.equal(f.vertical, height > width, `${f.slug} is ${width}x${height}`);
  }
});

test("the shelf never throws: a missing or broken shelf.json is an empty shelf, with one warning", () => {
  const read = fs.readFileSync;
  const warn = logger.warn;
  const warned = [];
  let content = null;
  fs.readFileSync = (file, ...rest) => (path.resolve(String(file)) === path.resolve(SHELF_FILE) ? (content === null ? read(path.join(VIDEOS, "none", "shelf.json"), ...rest) : content) : read(file, ...rest));
  logger.warn = (m) => warned.push(String(m));
  try {
    for (const c of [null, "{ broken", "[1, 2]", JSON.stringify({ films: [{ slug: "../../etc", group: "awe", device: "x", serves: ["film"] }, { slug: "pm-first-10-yellow-line", group: "nope", device: "x", serves: ["film"] }, { slug: "made-up-film", group: "awe", device: "a move", serves: ["film"] }], negative: "no" })]) {
      content = c;
      assert.deepEqual(shelf.load(), { films: [], negative: [] }, `an empty shelf from ${c}`);
      assert.equal(shelf.has("pm-first-10-yellow-line"), false);
    }
    content = "{ broken";
    shelf.load();
  } finally {
    fs.readFileSync = read;
    logger.warn = warn;
  }
  assert.equal(warned.filter((w) => w.includes("cannot be read")).length, 2, "one warning for a missing file and one for a broken one, however often it is read");
});

test("makeSheets (ffprobe and ffmpeg stubbed): the 16-frame sheet of every film with a video, a flag its video contradicts fails its row", async () => {
  // (every film has its video, on disk or in the store: here as far as the code can tell)
  const videos = shelf.load().films.map((f) => f.slug);
  await withStubbedMedia(async (calls) => {
    const rows = shelf.makeSheets({ into: "state" });
    assert.equal(rows.length, GOLD);
    // (a film whose recipe this copy has not made, its source down at the sync, has no video here: it is read through its study)
    const withVideo = shelf.load().films.filter((f) => library.film(f.slug)?.video);
    assert.equal(calls.length, 2 * withVideo.length, "two ffmpeg runs per film with a video: its sheet and its hook strip");
    const slug = "gold-camera-never-stops";
    const sheet = path.join(STATE_DIR, "shelf-sheets", `${slug}.jpg`);
    assert.deepEqual(calls.find((c) => c[1] === path.join(VIDEOS, slug, "video.mp4")), ["-i", path.join(VIDEOS, slug, "video.mp4"), "-vf", "fps=16/12.500,scale=320:-2,tile=4x4", "-frames:v", "1", "-q:v", "4", `${sheet}.part.jpg`]);
    assert.ok(fs.existsSync(sheet) && !fs.existsSync(`${sheet}.part.jpg`), "the sheet is moved into place");
    const hook = path.join(STATE_DIR, "shelf-sheets", `${slug}-hook.jpg`);
    assert.deepEqual(calls.find((c) => c[0] === "-t" && c[3] === path.join(VIDEOS, slug, "video.mp4")), ["-t", "3", "-i", path.join(VIDEOS, slug, "video.mp4"), "-vf", "fps=8,scale=270:-2,tile=4x6", "-frames:v", "1", "-q:v", "4", `${hook}.part.jpg`], "its first 3 s frame by frame, a landscape film 4 wide");
    assert.deepEqual(rows.find((r) => r.slug === slug), { slug, ok: true, vertical: false });
    assert.ok(rows.every((r) => r.ok), "every flag matches its (stubbed) video");
    const committed = path.join(VIDEOS, slug, "sheet16.jpg");
    withLibraryFiles([`videos/${slug}/sheet16.jpg`], () => assert.equal(shelf.sheetPath(slug), committed, "the library's sheet comes first"));
    const exists = fs.existsSync;
    fs.existsSync = (p) => (path.resolve(String(p)) === committed ? false : exists(p));
    try {
      assert.equal(shelf.sheetPath(slug), sheet, "the state's sheet is found when the library has none");
    } finally {
      fs.existsSync = exists;
    }
    calls.length = 0;
    assert.ok(shelf.makeSheets({ into: "state" }).every((r) => r.ok && r.skipped), "a second run skips every film");
    assert.equal(calls.length, 0, "no film's sheet is made twice");
  }, { videos });
  await withStubbedMedia(async () => {
    const rows = shelf.makeSheets({ into: "state" });
    const bad = rows.find((r) => r.slug === "gold-camera-never-stops");
    assert.equal(bad.ok, false);
    assert.equal(bad.vertical, true);
    assert.equal(bad.error, 'library/shelf.json says "vertical": false, but the video is 1080x1920: set it to true');
  }, { shape: () => true, videos });
  await withStubbedMedia(async () => {
    const read = media.ffmpeg;
    media.ffmpeg = (args) => { fs.writeFileSync(args[args.length - 1], "half"); throw new Error("ffmpeg failed: boom"); };
    try {
      const row = shelf.makeSheets({ into: "state" }).find((r) => r.slug === "gold-camera-never-stops");
      assert.deepEqual(row, { slug: "gold-camera-never-stops", ok: false, vertical: false, error: "ffmpeg failed: boom" });
      assert.deepEqual(fs.readdirSync(path.join(STATE_DIR, "shelf-sheets")), [], "a failed sheet leaves no half file");
    } finally {
      media.ffmpeg = read;
    }
  }, { videos });
});

test("the vendored HyperFrames skills: HeyGen's licence and a README, seven skills kept as knowledge, never as loadable skills or tools", { skip: !hasRepos && NO_REPOS }, () => {
  const dir = path.join(library.REPOS, "hyperframes");
  assert.match(fs.readFileSync(path.join(dir, "LICENSE"), "utf8"), /^\s*Apache License\s+Version 2\.0, January 2004/);
  const readme = fs.readFileSync(path.join(dir, "README.md"), "utf8");
  for (const s of ["https://github.com/heygen-com/hyperframes", "v0.8.157", "Apache 2.0", "What is left out"]) assert.ok(readme.includes(s), s);
  const skills = fs.readdirSync(path.join(dir, "skills")).sort();
  assert.deepEqual(skills, ["faceless-explainer", "hyperframes-animation", "hyperframes-creative", "hyperframes-keyframes", "motion-doctrine", "motion-graphics", "seam-craft"]);
  for (const s of skills) assert.ok(fs.existsSync(path.join(dir, "skills", s, "SKILL.md")), `${s}/SKILL.md`);
  const files = [];
  const walk = (d) => { for (const e of fs.readdirSync(d, { withFileTypes: true })) { const p = path.join(d, e.name); if (e.isDirectory()) { assert.notEqual(e.name, ".claude", "no skill sits where a tool would load it"); assert.notEqual(e.name, "scripts", "no tooling"); walk(p); } else files.push(p); } };
  walk(path.join(dir, "skills"));
  assert.ok(files.length > 200, `the skills' files (${files.length})`);
  for (const f of files) assert.match(f, /\.(md|html)$/, `${path.relative(dir, f)}: knowledge only (no scripts, fonts or agent configs)`);
});

test("ENGINE.md: what you can build first, the kit as a menu, 3D as worlds and characters, the library's conversions, each number with its call", () => {
  // (line endings as git stores them: a checkout or an editor may write CRLF)
  const md = fs.readFileSync(path.join(ROOT, "engine/ENGINE.md"), "utf8").replace(/\r\n/g, "\n");
  const heads = ["\n## 0. What you can build here (read this first)\n", "\n## 1. The kit's archetypes (a menu, never a quota)\n", "\n## 2. The frame: scale, colour, light and legibility\n", "\n## 3. Files\n", "\n## 9. 3D: worlds and characters\n", "\n## 11. The edit (`src/timeline.ts`)\n", "\n## 12. Using the library on this engine\n"];
  assert.ok(!md.includes("\n## Appendix A."), "no appendix of numbers: each lives with the call it times");
  let at = -1;
  for (const h of heads) {
    const i = md.indexOf(h);
    assert.ok(i > at, `"${h.trim()}" in its place`);
    at = i;
  }
  const section = (n) => { const from = md.indexOf(`\n## ${n}`); return md.slice(from, md.indexOf("\n## ", from + 4) + 1 || undefined); };
  const s0 = section("0.");
  for (const s of ["three.js", "GLSL", "Canvas 2D", "Media:", "Data:", "Determinism:", "The motion-graphics kit and its examples (optional)", "Never possible here:"]) assert.ok(s0.includes(s), s);
  assert.ok(s0.trim().endsWith("A scene may be any three.js, GLSL or Canvas code. Any quota (how many mediums, which kinds of beat) is the brief's: this file names no kit call a film must make. The examples show the API; build this piece's own scenes."));
  for (const gone of ["The mix for a reel", "at most two beats", "THE HOST", "The craft plan", "a library clip", "`coverAt`", "storyboard", "about half the runtime", "lit plastic 3D sets", "CRAFT.md"]) assert.ok(!md.includes(gone), `no "${gone}"`);
  // P(doom) sets the craft, not the look; the source is never the subject; a locked set that acts is welcome
  assert.ok(md.includes("P(doom) is the bar for craft: ") && md.includes("Its look (paper, ink, forms and stamps) is one look among many, never this film's default: the reference films and the concept set the look."));
  assert.ok(md.includes("| …shows a page or a screen that IS the subject (for example the scam site, the menu page, the settings screen) | **The page itself** inside the film, annotated on its own pixels, or taken apart into its own pixels and back"));
  assert.ok(md.includes("| …quotes a source (a ruling, a statement, a figure a page states) | **The source page itself**, pushed in on the sentence, its words marked on their spoken times (a scan or a printed page: the hand's highlighter; a web page or an app: `uiMark`, square on their own rows); where no capture is sharp enough, the quoted line in your own type over the subject, the source named small |"));
  assert.ok(md.includes("; a capture of someone else's words never opens the reel."));
  assert.ok(md.includes("never the same layout twice in a row, except one locked set where something acts on every line (a re-light, a level, a counter, the carried object)"));
  assert.ok(md.includes("an anchor image or the carried object may return across beats"));
  for (const gone of ["That is the bar.", "Every beat new material", "the hook and most real-material beats", "(the post, the product, the place)"]) assert.ok(!md.includes(gone), `no "${gone}"`);
  const s2 = section("2.");
  for (const moved of ["DUR.camera", "STAGGER.set", "EASE.exit", "Key words, not a transcript", "Pacing.", "Banned on sight"]) assert.ok(!s2.includes(moved), `section 2 is the frame: "${moved}" lives where it acts`);
  assert.ok(section("7.").includes("- **Real material wherever it exists.**") && md.includes("A real thing beats a drawing of it."));
  assert.ok(section("5.").includes("(HeyGen, Apache 2.0, vendored in library/repos/hyperframes)"));
  assert.ok(section("6.").includes("Its numbers: a move between framings takes `DUR.camera`"), "the camera's numbers on Cam2D");
  const s9 = section("9.");
  assert.ok(s9.includes("The director picks its route at the beats step") && s9.includes("`HF.world`") && !s9.includes("best work in two cases"), "3D is a route a beat takes, never gated to two cases");
  assert.ok(s9.includes("Lit grey primitives and default PBR plastic read as stock."));
  assert.ok(s9.includes("**Engraving**") && s9.includes("`Terrain(") && s9.includes("**`MediaPlane("), "the drawn methods stay as options");
  // the materials sections 0 and 9 name are the kit's own keys, every one of them
  const world = fs.readFileSync(path.join(ROOT, "engine/src/engine/stage.ts"), "utf8");
  const kit = [...world.slice(world.indexOf("export function materials("), world.indexOf("export type Materials")).matchAll(/^ {4}(\w+): \(/gm)].map((m) => m[1]);
  assert.deepEqual(kit, ["matte", "facet", "eye", "satin", "metal", "chrome", "iridescent", "brushed", "velvet", "carpaint", "glass", "crystal", "glow", "paper", "wood", "stone"]);
  assert.deepEqual([...md.matchAll(/`world\.mats`: ([^;]+);/g)].map((m) => [...m[1].matchAll(/`(\w+)`/g)].map((x) => x[1])), [kit, kit], "world.mats by its keys");
  assert.ok(s0.includes("in 2D, a lens on the camera: `Cam2D({lens})` blurs each layer by its depth and racks focus (`cam.defocus`, section 9), a View's `blur` on real material, `c.filter = 'blur(4px)'` around what a Canvas2D layer draws"), "a 2D rack focus names the lens and what takes a blur");
  const s12 = section("12.");
  for (const name of ["GSAP", "Remotion", "HyperFrames", "Motion Canvas", "Manim", "cinetic", "awesome-ai-motion"]) assert.ok(s12.includes(name), `section 12 names ${name}`);
  const remotion = s12.split("\n").filter((l) => l.startsWith("| Remotion |")).join("\n");
  for (const s of ["perceptual scale", "a transition overlaps both scenes and shortens the timeline; an overlay sits on the cut without shortening it", "a hand-drawn annotation", "interpolate scale in log space"]) assert.ok(remotion.includes(s), `the Remotion rows: ${s}`);
  assert.ok(s12.includes("Never React, Remotion, Manim or an npm install"), "HTML, SVG and GSAP run as HyperFrames beats; the other runtimes are ported");
  assert.ok(s12.includes("`mediaCanvas(m)`") && s12.includes("said - k*d"), "the old conversions stay");
});

test("ENGINE.md: every example scene and every plate is named, so the agent can find what each one draws", () => {
  const md = fs.readFileSync(path.join(ROOT, "engine/ENGINE.md"), "utf8");
  const examples = fs.readdirSync(path.join(ROOT, "engine/src/scenes")).filter((f) => /^example-.+\.ts$/.test(f)).map((f) => f.slice(0, -3));
  assert.ok(examples.length >= 27);
  for (const e of examples) assert.ok(md.includes(`\`${e}\``), `${e} is named`);
  // (the plates' tables, the stills and the strips of a cut, from their heading to the next section)
  const plates = md.slice(md.indexOf("**The plates**"), md.indexOf("\n## ", md.indexOf("**The plates**")));
  const files = fs.readdirSync(path.join(ROOT, "engine/plates")).filter((f) => f.endsWith(".jpg")).map((f) => f.slice(0, -4));
  assert.ok(files.length >= 38);
  for (const f of files) assert.ok(plates.includes(`\`${f}\``), `plate ${f} is named in the plates' tables`);
  for (const [, name] of plates.matchAll(/`([a-z0-9-]+)`/g)) if (!/^example-/.test(name)) assert.ok(files.includes(name), `the plates' tables name ${name}, which is no plate`);
});

test("engine/src: no host and no storyboard left in the kit's words", () => {
  const files = [];
  const walk = (d) => { for (const e of fs.readdirSync(d, { withFileTypes: true })) { const p = path.join(d, e.name); if (e.isDirectory()) walk(p); else if (/\.(ts|js)$/.test(e.name)) files.push(p); } };
  walk(path.join(ROOT, "engine/src"));
  for (const f of files) {
    const src = fs.readFileSync(f, "utf8");
    assert.doesNotMatch(src, /\bthe host\b|THE HOST|storyboard|one or two beats/i, path.relative(ROOT, f));
  }
});
