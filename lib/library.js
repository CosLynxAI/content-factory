/**
 * The reference library (factory/library/): every film from the two motion galleries and the vendored
 * reference repositories, as knowledge for the film agent. Its films are read from library/videos/<slug>/
 * (meta.json, prompt.md or a gold reel's study.md, contact.jpg, video.mp4, src/). The shelf (shelf.js) reads the films
 * through videos() and film(); this module never requires the shelf.
 */
const fs = require("fs");
const path = require("path");
const store = require("./store");
const { removeTree } = require("./cleanup");
// The library in the factory, and the one a run reads: HOME, or the view of it the run froze at its start (freeze).
const HOME = require("./util/paths").LIBRARY_DIR;
let root = HOME;
const videosDir = () => path.join(root, "videos");
// Snapshots of every repository a library entry links to, vendored and trimmed, tracked in git with the
// factory (library/repos/README.md says where each came from and how to refresh one by hand).
const reposDir = () => path.join(root, "repos");
// The library's notes (the studies, the shelf, the craft cards, each film's meta and motion), copied into a view; every
// other file is hard-linked into it, free on one disk.
const NOTES = /\.(json|md|txt)$/i;
// The library's folders of media and vendored code, which carry no notes and which nothing edits while a run reads them
// (the store and git replace them whole): a view links each one whole (a junction on Windows), not file by file.
const WHOLE = new Set(["repos", "music", "sfx", "models"]);
// The bench's frames of the kits' sources (library/sources/): no run reads them, and some are the owner's alone, so a view leaves them out.
const BENCH_ONLY = new Set(["sources"]);

/**
 * Freezes the library this run reads at `into` (a folder of this process's, kept between its runs): a view of HOME as
 * it is now, its notes copied, every other file hard-linked (copied where a link cannot be made) and each WHOLE folder
 * linked whole, brought up to date
 * file by file when the view is there already (a file changed since is taken again, one gone is removed). Every reader
 * here, the shelf, the writers' craft notes and the film agent (its --add-dir and brief) read the view until thaw(), so
 * an edit to the library while a run reads it (another agent's, the owner's) never reaches the run. Returns the view.
 * `films` (slugs) are the films whose media the run reads (the shelf's and the cited ones: lib/shelf.js neededFilms); every
 * other film comes into the view with its notes only, as a copy has it, so every run sees the same.
 * shortcut: a media file rewritten in place (not replaced) reaches a hard-linked view; the store and the tools that
 * write the library's media replace whole files. Upgrade to copies if one ever rewrites in place.
 */
function freeze(into, { films = null } = {}) {
  const want = films && new Set(films);
  const sync = (from, to, notesOnly = false) => {
    fs.mkdirSync(to, { recursive: true });
    const here = new Set();
    for (const e of fs.readdirSync(from, { withFileTypes: true })) {
      if ((notesOnly && !(e.isFile() && NOTES.test(e.name))) || (from === HOME && BENCH_ONLY.has(e.name))) continue;
      here.add(e.name);
      const [a, b] = [path.join(from, e.name), path.join(to, e.name)];
      // (a WHOLE folder that is itself a link, as a test's view of the library has its repositories, is linked whole too)
      if ((e.isDirectory() || e.isSymbolicLink()) && from === HOME && WHOLE.has(e.name)) {
        if (!fs.lstatSync(b, { throwIfNoEntry: false })?.isSymbolicLink()) { removeTree(b); fs.symlinkSync(a, b, "junction"); }
        continue;
      }
      if (e.isDirectory()) { sync(a, b, Boolean(want) && from === path.join(HOME, "videos") && !want.has(e.name)); continue; }
      if (!e.isFile()) continue;
      const st = fs.statSync(a);
      const was = fs.statSync(b, { throwIfNoEntry: false });
      if (was?.isFile() && was.size === st.size && was.mtimeMs >= st.mtimeMs) continue;
      removeTree(b);
      if (NOTES.test(e.name)) fs.copyFileSync(a, b);
      else try { fs.linkSync(a, b); } catch { fs.copyFileSync(a, b); }
    }
    for (const name of fs.readdirSync(to)) if (!here.has(name)) removeTree(path.join(to, name));
  };
  sync(HOME, into);
  root = into;
  return into;
}

/** "https://github.com/o/r/tree/main/skills/x" -> { name: "r", sub: "skills/x" }: its folder in library/repos/. */
function parseRepo(url) {
  const m = String(url || "").match(/^https:\/\/github\.com\/[^/]+\/([^/#?]+?)(?:\.git)?(?:\/tree\/[^/]+\/(.+?))?\/?$/);
  return m ? { name: m[1], sub: m[2] || "" } : null;
}

/** A film's `repo` as its vendored folder in library/repos/, or null when the folder is not there. */
function repoPath(url) {
  const r = parseRepo(url);
  const dir = r && path.join(reposDir(), r.name, r.sub);
  return dir && fs.existsSync(dir) && store.ready(`repos/${r.name}`) ? dir : null;
}

const readJson = (f, fallback) => {
  try { return JSON.parse(fs.readFileSync(f, "utf8")); } catch { return fallback; }
};

/**
 * One film of the library (library/videos/<slug>/), or null when it has no readable meta.json. Each file is set only
 * when it is ready here (lib/store.js ready): our own film's video; another creator's video and frames once this machine
 * downloaded it, or its frames alone once it watched its page (its recipe; a film whose source is gone has none), so a
 * reader looks through pictureOf and studyOf.
 * promptFile is the film's study or prompt: a gold reel's study.md (our own words, the one study every copy reads), an
 * open film's prompt.md (the few whose makers' licence lets them ship); no other film has one in any copy.
 */
function film(slug) {
  const videos = videosDir();
  const dir = path.join(videos, String(slug || ""));
  if (!slug || path.dirname(dir) !== videos) return null;
  const meta = readJson(path.join(dir, "meta.json"), null);
  if (!meta || typeof meta !== "object") return null;
  // (the view of the library a run froze holds the same files: whether one is ready is asked of the library itself; the
  // owner's example a run laid into its view, lib/examples.js into, is the run's own, never the store's)
  const own = meta.source === "example" && root !== HOME;
  const has = (f) => (fs.existsSync(path.join(dir, f)) && (own || store.ready(`videos/${slug}/${f}`)) ? path.join(dir, f) : null);
  return {
    slug,
    dir,
    ...meta,
    promptFile: has(slug.startsWith("gold-") || own ? "study.md" : "prompt.md"),
    contact: has("contact.jpg"),
    sheet: has("sheet16.jpg"),
    hook: has("hook.jpg"),
    video: has("video.mp4"),
    srcDir: has("src"),
    repoDir: repoPath(meta.repo),
  };
}

/** Every film of the library. */
function videos() {
  if (!fs.existsSync(videosDir())) return [];
  return fs.readdirSync(videosDir(), { withFileTypes: true })
    .filter((d) => d.isDirectory())
    .map((d) => film(d.name))
    .filter(Boolean);
}

/** A film's picture for a call that looks at films: its 16-frame sheet, else its frames; null when this copy has neither. */
const pictureOf = (v) => [v?.sheet, v?.contact].find((f) => typeof f === "string" && f && fs.existsSync(f)) || null;

/**
 * A film's study as a stage reads it: its sections whole (graphic components and SFX tables included: the parts a moment
 * can be rebuilt from, its sound design in full), its pacing and sound measured, but not its tables with a time column
 * (beat sheet, moments, type: most of a study's words), whose rows of a window goldMoments.studyRows gives. Only a section of rules for the factory is
 * left out: a study says what a film does, never what a stage must do. "" without a study.
 */
function studyOf(v) {
  let text = "";
  try { text = fs.readFileSync(v.promptFile, "utf8").replace(/\r\n/g, "\n"); } catch { return ""; }
  // (the pacing its frames and sound measure, lib/perception.js: how its cuts sit on the hits, how its peaks build and land)
  const paced = v.dir ? require("./perception").pacingLine(readJson(path.join(v.dir, "breakdown.json"), null)) : "";
  // (its sound measured from its stems, lib/soundRead.js: "sound not measured" for a film with no sound.json)
  const sound = v.dir ? require("./soundRead").line(require("./soundRead").readOf(v.dir)) : "";
  const { withoutRows } = require("./goldMoments");
  const kept = text.split(/^(?=## )/m).filter((s) => !/^## [^\n]*rules for the factory/i.test(s)).map((s) => (/^## (?:\d+\.\s*)?Sound design/i.test(s) ? s : withoutRows(s))).join("");
  return [kept.replace(/\n\s*\n/g, "\n").trim(), paced, sound].filter(Boolean).join("\n");
}

/** A film's role on the shelf (meta.json `role`): "bar" unless it says "look". */
const roleOf = (v) => (v?.role === "look" ? "look" : "bar");

/** A path inside the library as LIBRARY.md writes it: relative to the library, forward slashes. */
const libPath = (p) => path.relative(root, p).split(path.sep).join("/");

/** A film made by hand at a motion studio, as its meta.json records it: the level a reel must beat. */
const isHandMade = (v) => v?.model === "hand-made";

/** The library films a craft card or a device names among its sources (library/videos/<slug>/...), by slug. */
function citedFilms() {
  const out = new Set();
  for (const file of ["menu.json", "devices.json"]) {
    const list = readJson(path.join(root, "craft", file), []);
    for (const e of Array.isArray(list) ? list : []) {
      for (const p of Array.isArray(e?.source) ? e.source : []) {
        const m = /^library\/videos\/([^/#]+)/.exec(String(p));
        if (m) out.add(m[1]);
      }
    }
  }
  for (const [, files] of [...NEEDS, ...HYPERFRAMES]) {
    for (const [p] of files) {
      const m = /^videos\/([^/#]+)/.exec(p);
      if (m) out.add(m[1]);
    }
  }
  return out;
}

/**
 * The library's films worth a line in LIBRARY.md, one line each: its slug, title and model, what it has
 * (frames, video, code: a film's code in a vendored repository says where), its reusable idea, "(on the
 * shelf)" for the films SHELF.md lists (`onShelf`, their slugs) and "(NOT THIS: <lesson>)" for its negatives
 * (`notThis`, each { slug, lesson }). A line goes to every film on the shelf or under Not this and every film a
 * craft card, a device or a need line cites (the shelf is the films a reel studies; a cited film is a technique's
 * source): by tier (filmTier: gold, hand-made, hand-directed, then the generated films, each marked as the floor), then
 * the best scored. The rest are counted (`rest`), their folders still on disk.
 */
function catalog({ onShelf = [], notThis = [] } = {}) {
  const shelf = new Set(onShelf);
  const not = new Map(notThis.map((n) => [n.slug, n.lesson]));
  const cited = citedFilms();
  const all = videos();
  const listed = all
    .filter((v) => shelf.has(v.slug) || not.has(v.slug) || cited.has(v.slug))
    .sort((a, b) => TIERS.indexOf(filmTier(a.slug)) - TIERS.indexOf(filmTier(b.slug)) || (b.score || 0) - (a.score || 0) || a.slug.localeCompare(b.slug));
  const lines = listed.map((v) => {
    const code = v.srcDir ? "code" : v.repoDir ? `code in ${libPath(v.repoDir)}` : "";
    const has = [v.contact && "frames", v.video && "video", !v.contact && !v.video && v.promptFile && "its study only", code].filter(Boolean);
    const mark = shelf.has(v.slug) ? " (on the shelf)" : not.has(v.slug) ? ` (NOT THIS: ${not.get(v.slug)})` : "";
    return `- ${v.slug}${mark} | ${v.title}${v.model ? ` [${v.model}${filmTier(v.slug) === "generated" ? `; ${GENERATED}` : ""}]` : ""}${has.length ? ` (${has.join(", ")})` : ""}: ${v.why || ""}`;
  });
  return { lines: lines.join("\n"), rest: all.length - listed.length };
}

/**
 * The vendored reference repositories (library/repos/, each upstream in its README): what the film agent
 * takes from each and the files to open first, relative to the repository's folder. A repository with no
 * note here is not listed.
 */
const REPO_NOTES = {
  "3brown1blue": {
    teaches: "the 3Blue1Brown method written as a skill: what to explain before how (Grant Sanderson's explanation design: one object, several pictures, one question each; and his pedagogy checklist), 17 visual design principles (a skeleton that stays all scene while additions come and go around it, live values tied to what they measure, a density ramp to the climax), 35 named patterns, the moving camera, and the pictures viewers expect in each field (domains/). Made for Manim and long-form video: take its pictures and its reasoning, never its waits, its monospace type or its caption zone",
    open: ["src/three_b1b/skill/rules/explanation-design.md", "src/three_b1b/skill/rules/visual-design-principles.md", "src/three_b1b/skill/rules/visual-design-catalog.md", "src/three_b1b/skill/rules/pedagogy-checklist.md", "src/three_b1b/skill/rules/updaters-trackers.md", "src/three_b1b/skill/rules/moving-camera.md", "src/three_b1b/skill/domains"],
  },
  anatomy: {
    teaches: "the method behind the engine's iso, lathe and tube kits: an idea built as a real machine of many precise parts (the object is the explanation, a parts list before geometry, a close look at 2x, the machine taken apart on its word)",
    open: ["SKILL.md", "references/craft.md", "references/motion.md", "references/kit.md", "examples"],
  },
  animate: {
    teaches: "the measured grammar of 16 short animations: a short's structure picked by its plot engine, stage and clock (FORMATS.md: each format with its rhythm, checks and what it fits), how a cut links two beats and each beat type's pace and loudness (STORY.md), a 9-point frame checklist, about 60 learned craft rules (silence before the payoff and the loudest hit on it, the busiest moment never the loudest), a measured review (the arc by each act's role; every drawn string traced to the screen and checked against the frame edge) and the math style's tiny TeX with formulas that transform token by token. Made for a 24 fps Canvas2D film on a 120 BPM grid: take its structures and numbers, never its renderer, its synth score or its characters",
    open: ["plugins/animate/skills/animate/grammar/FORMATS.md", "plugins/animate/skills/animate/grammar/STORY.md", "plugins/animate/skills/animate/grammar/FRAME.md", "plugins/animate/skills/animate/craft.md", "plugins/animate/skills/animate/tools/review.mjs", "plugins/animate/skills/animate/tools/textcheck.mjs", "plugins/animate/skills/animate/styles/math/kit.js"],
  },
  "awesome-ai-motion": {
    teaches: "the motion field guide: a card per technique (what it makes clear, its parameters with their ranges, its ease, when it is overused) with its clip, decision tables that pick candidates by what a beat must make clear, and recipes that time a whole sequence (its cards are 16:9: x about 0.56 across our 1080)",
    open: ["references/decision-tables.md", "effects", "recipes", "index.json"],
  },
  "buildfast-skills": {
    teaches: "a style's palette, line and motion: motion graphics from a brief in 51 named styles, every frame drawn in code and cut to the beat (the code of the library film pm-indian-civilisation-history-film), a canvas documentary in chapters, and 44 illustration styles",
    open: ["motion-studio-skill/styles", "generative-film-skill", "html-animation-skill", "create-svg-skill/styles"],
  },
  cinetic: {
    teaches: "a skill that directs and times a short film from concept to review: concepts first, one beat grid for picture and sound, transitions, the camera, copy and type, taste and slop, the review loop, and 273 measured moves with build recipes (it counts frames at 60 fps: one of its frames is half of ours)",
    open: ["skills/cinetic/SKILL.md", "skills/cinetic/references/concept-and-story.md", "skills/cinetic/references/timing-grid.md", "skills/cinetic/references/transitions.md", "skills/cinetic/references/camera.md", "skills/cinetic/references/copy-and-type.md", "skills/cinetic/references/taste-and-slop.md", "skills/cinetic/references/review-loop.md", "skills/cinetic/references/technique-library.md"],
  },
  "claude-content-skills": {
    teaches: "the first 3 seconds as measured on 262 posts (what the winners and the flops showed from frame 0 to 3 s, and an 8-point hook checklist: frame 0 already moving, the claim landing word by word as it is said), frame 0 as a cover, and the words a muted viewer reads (the skills a story device in library/craft/devices.json cites as its source are here too)",
    open: ["skills/virality/SKILL.md", "skills/cover-thumbnail-brief", "skills/on-screen-text-writer"],
  },
  "claude-launchvideo": {
    teaches: "the code of Leonxlnx's Tessel launch film, made with Claude (generated: the floor, never the look; read it for how its sound comes from its timeline): one relay object that never leaves the screen, every act cut on a bar, the sound built from the same timeline and written out as its cue sheet (made in Remotion: read its pacing, type and transitions, never its API)",
    open: ["src/acts", "src/timeline.ts", "out/cues.json"],
  },
  "gsap-skills": {
    teaches: "GreenSock's official skills: eases, timelines and sequencing, and the ideas of SplitText, DrawSVG and MorphSVG to port (ENGINE.md section 12 maps each to this engine)",
    open: ["skills/gsap-core", "skills/gsap-timeline", "skills/gsap-plugins", "skills/gsap-utils", "skills/gsap-performance", "skills/llms.txt"],
  },
  "html-anime": {
    teaches: "the cel method as five short skills (direct: which shots exist and the one sakuga shot; cel: how a frame is painted on a closed colour script; timing: twos, holds and the smear; camera: the cut and the frame; render: the HyperFrames file), its shot plans and colour scripts as data (harness/compile.js, with the test that closes them) and the colour-dip cut (films/roof, an 8 s reference). Its numbers are at 24 fps (ENGINE.md section 12 converts them); its film is the library film pm-tsukikage-html-anime, a timing reference, never a look",
    open: ["skills/html-anime-timing/SKILL.md", "skills/html-anime-cel/SKILL.md", "skills/html-anime-direct/SKILL.md", "skills/html-anime-camera/SKILL.md", "films/roof/index.html", "harness/compile.js"],
  },
  hyperframes: {
    teaches: "HeyGen's own HyperFrames skills (Apache 2.0, v0.8.157): the faceless explainer (a topic turned into invented pictures scene by scene: the explainer form's genre), motion graphics, animation rules and blueprints, creative direction, keyframes, and seams between scenes",
    open: ["skills/faceless-explainer/SKILL.md", "skills/motion-graphics/SKILL.md", "skills/hyperframes-animation/SKILL.md", "skills/hyperframes-creative/SKILL.md", "skills/hyperframes-keyframes/SKILL.md", "skills/seam-craft/SKILL.md", "skills/motion-doctrine/SKILL.md"],
  },
  "hyperframes-community-skills": {
    teaches: "community skills for HyperFrames: an explainer in the Vox style (the genre closest to the explainer form), a hand-made paint layer, words in 3D around a subject, code lit on its sound, and session-story (the code of the library film pm-animated-agent-session-story: a locked room told through props and a character's face)",
    open: ["skills/vox-explainer/SKILL.md", "skills/vox-explainer/references", "skills/p5-paint-animation", "skills/camera-3d-captions", "skills/prod-by-claude", "skills/session-story/references", "skills/session-story/assets/engine/scenes"],
  },
  KimiK3Manim: {
    teaches: "a concept staged from its prerequisites: the prompts of the agents that compose the narrative, design the visuals and critique the render, and staged Manim scenes (its three finished films are in the library)",
    open: ["k3_agents/narrative_composer.py", "k3_agents/visual_designer.py", "k3_agents/render_critic.py", "manim_scenes"],
  },
  "lemo-opuscar": {
    // (only its mechanism-first styles are named: its painterly and retro looks are style first, never a reel's idea)
    teaches: "how code imitates a medium, as style packs: each STYLE.md gives its rendering model and materials, its colour logic, its camera grammar (a table), its sound palette, its pitfalls, and its native moves, each with the content it fits (time rings in a locked frame, the map torn away to the photograph, the empty next cell, erase to a ghost, layers by time); the DEMO.md beside each times its shots to the second with the move each spends; DIRECTOR.md sections 6-8 and 10 are sound, rhythm, camera and the failures seen most. Made for 16:9 films at 24 fps in its own renderer: take the recipes and the moves, never the looks of its other styles",
    open: ["DIRECTOR.md", "styles/_template/STYLE.md", ...["satellite-briefing", "archive-lighttable", "teardown", "microscope", "briefing-board", "lidar-survey", "white-model", "data-physical", "dataviz", "iso-infographic", "blueprint", "whiteboard", "halftone-dossier", "swiss-motion"].map((s) => `styles/${s}/STYLE.md`)],
  },
  "liquid-glass-js": {
    teaches: "real refraction through a pane of glass: container.js is a WebGL shader that bends what lies behind a panel by its distance from the panel's edge, with blur, a rim highlight and a corner radius (vanilla JS for web pages). For glass that IS the subject or a lens over real material (a loupe on the page, a window, a phone's own glass), ported into an FSPass over the beat's own picture; never frosted UI cards",
    open: ["README.md", "container.js", "glass.css"],
  },
  "motion-canvas": {
    teaches: "code that animates in an explainer: diff.ts and CodeDiffer.ts match the tokens of two versions, CodeCursor.ts slides the kept tokens and crossfades the replaced ones, components/Code.ts dims the rest of the code to 20% around a selection; tweening and springs, the docs, and each idea as a small scene. Port a technique to Canvas2D, never its runtime",
    open: ["packages/2d/src/lib/code", "packages/2d/src/lib/components/Code.ts", "packages/core/src/tweening", "packages/docs/docs", "packages/examples/src/scenes"],
  },
  "motion-graphics": {
    teaches: "Bart's motion-graphics skills: one hero element carried through stations laid out on one canvas, each station reacting as it passes, the camera following it on a spring weighted toward each station and pulling out at the climax to show the whole course (explainer-engaging: one sheet and one carried object, in numbers); a shape that carries the eye across every transition on a 120-140 BPM grid (explainer-high-energy; its HUD frame stays banned here); a product's screen rebuilt and filmed up close (only when that screen is the story); one shape that morphs on the spoken words (motion-broll); and a measured sound pass (one real effect per cue, a whoosh 2 frames early, a riser that ends on its hit). Written as HTML pages at 1920x1080: take the moves and the numbers, never the page",
    open: ["skills/explainer-engaging/SKILL.md", "skills/explainer-high-energy/SKILL.md", "skills/motion-broll/SKILL.md", "skills/motion-broll/examples/opus-aoe2", "skills/sound-effects/SKILL.md", "skills/explainer-default/SKILL.md"],
  },
  "paper-shaders": {
    teaches: "Paper's shader library (Apache 2.0), each shader a GLSL string with its uniforms and presets: paper itself (paper-texture: fibres, crumples, folds, drops), print (halftone-dots, halftone-cmyk, image-dithering, dithering), grain and colour (grain-gradient, mesh-gradient, static gradients), and materials (liquid-metal, a flat shape such as a logo or an object's silhouette turned to liquid metal, with toProcessedLiquidMetal making the shape's edge field; water, fluted-glass, lens-distortion, god-rays, metaballs). Port one into an FSPass (GLSL_COMMON already has the noise and the SDFs) where the beat's material asks for it, never its runtime",
    open: ["packages/shaders/src/shaders/paper-texture.ts", "packages/shaders/src/shaders/halftone-dots.ts", "packages/shaders/src/shaders/image-dithering.ts", "packages/shaders/src/shaders/grain-gradient.ts", "packages/shaders/src/shaders/liquid-metal.ts", "packages/shaders/src/shaders/water.ts", "packages/shaders/src/shaders/fluted-glass.ts", "packages/shaders/src/shader-utils.ts"],
  },
  "pdoom-video": {
    teaches: "mexicat's P(doom) music video, the film engine's origin and the owner's craft standard, directed by hand on this engine: every plate as code, its stills, its treatment, and word-synced type from aligned lyrics (data/ holds the same formats this engine reads; its karaoke rules are a music video's: a reel's narration is captioned by the factory and its type is the key words)",
    open: ["app/src/scenes", "app/public/plates", "docs/TREATMENT.md", "data"],
  },
  "product-film-skill": {
    teaches: "a product people use, filmed: the shot list taken from the product's own design system and claims (only when the product's screen is the story; never a UI as the set for another subject)",
    open: ["plugins/product-film/skills/product-film/SKILL.md", "plugins/product-film/skills/product-film/reference", "plugins/product-film/skills/product-film/templates"],
  },
  "react-three-fiber": {
    teaches: "React Three Fiber's docs: how a three.js scene is organised, how it animates frame by frame and how it stays fast (instancing, fewer draw calls, reused geometry and materials: scaling-performance, pitfalls). This engine is plain three.js in a Stage: take the structure and the performance rules, never React",
    open: ["docs/advanced/scaling-performance.mdx", "docs/advanced/pitfalls.mdx", "docs/tutorials/how-it-works.mdx", "docs/tutorials/basic-animations.mdx"],
  },
  shadergradient: {
    teaches: "a slow moving 3D gradient: a plane, a sphere or a water plane displaced by noise, lit and grained (its vertex and fragment shaders, src/shaders, and its presets with their colours, speed, density and grain). For a ground whose colour or motion carries the story's own variable (a temperature, the time of day, a mood turning), under the beat's real content; never the idea itself, never a startup hero",
    open: ["packages/shadergradient/src/shaders", "packages/shadergradient/src/presets.ts", "packages/shadergradient/src/ShaderGradient/Mesh"],
  },
};

/**
 * LIBRARY.md's map of the library: what a beat may need, and the files that teach it (paths inside the
 * library, each with a note on what it holds; "optional" as a third item: a copy without it, whose recipe is the owner's, is whole). HYPERFRAMES is the same for HeyGen's own skills.
 */
const NEEDS = [
  ["a beat's motion, chosen by what it must make clear", [
    ["repos/awesome-ai-motion/references/decision-tables.md", "the candidates by intent and medium"],
    ["repos/awesome-ai-motion/effects", "a card's effects/<slug>/README.md and its clip.mp4; start from the card's defaults in index.json"],
    ["repos/awesome-ai-motion/recipes", "edu-hook, data-story, before-after, concept-explainer: a whole sequence, timed"],
  ]],
  ["directing and timing a short film, from concept to review", [
    ["repos/cinetic/skills/cinetic/SKILL.md"],
    ["repos/cinetic/skills/cinetic/references", "concept-and-story, timing-grid, transitions, camera, copy-and-type, taste-and-slop, review-loop, technique-library"],
  ]],
  ["the explainer genre", [
    ["repos/hyperframes-community-skills/skills/vox-explainer/SKILL.md"],
    ["repos/hyperframes-community-skills/skills/vox-explainer/references"],
  ]],
  ["composing one film across mediums, every cut carrying something", [
    ["craft/techniques.json", "the techniques and edit moves the films use, each with the films that show it (where in each) and how to build it in either engine"],
    ["craft/cuts.json", "each way two pictures are joined, as a card: what the pair needs, how it fails, how it is built, the films that use it, and its six frames beside it (craft/cuts/<card>.jpg)"],
    ["repos/cinetic/skills/cinetic/references/transitions.md", "a transition as a story beat: match, carry, reveal"],
    ["repos/hyperframes/skills/motion-doctrine/SKILL.md", "one camera direction per idea; consecutive moves never ping-pong"],
    ["repos/motion-graphics/skills/explainer-high-energy/SKILL.md", "a shape that carries the eye across every cut"],
  ]],
  ["the edit on each beat: punch-ins, zooms, ramps, shakes, flashes, cuts and their sounds", [
    ["craft/techniques.json", "its entries with `beats` are the edit moves: what each does for the viewer, the beats it serves and never, its timing, its sound and its calls in both engines"],
    ["repos/awesome-ai-motion/references/dictionary/2-transitions-camera.md", "the editor's cuts and the virtual camera, each with when and when not"],
  ]],
  ["one medium travelled as stations", [
    ["repos/motion-graphics/skills/explainer-engaging/SKILL.md", "stations on one canvas, a follow camera on a spring, the pull-out that shows the whole course"],
  ]],
  ["what to explain, and the picture each field expects", [
    ["repos/3brown1blue/src/three_b1b/skill/rules/explanation-design.md"], ["repos/3brown1blue/src/three_b1b/skill/rules/visual-design-principles.md"],
    ["repos/3brown1blue/src/three_b1b/skill/domains", "physics, biology, machine learning, security, algorithms, neuroscience, mathematics"],
  ]],
  ["a machine whose working is the idea", [
    ["repos/anatomy/SKILL.md"], ["repos/anatomy/references/craft.md"], ["repos/anatomy/references/motion.md"],
    ["repos/anatomy/examples", "each machine's build.mjs"],
  ]],
  ["code that animates", [["repos/motion-canvas/packages/2d/src/lib/code"]]],
  ["eases and sequencing", [["repos/gsap-skills/skills/gsap-core"], ["repos/gsap-skills/skills/gsap-timeline"], ["repos/gsap-skills/skills/gsap-plugins"]]],
  ["a concept staged from its prerequisites", [
    ["repos/KimiK3Manim/k3_agents/narrative_composer.py"], ["repos/KimiK3Manim/k3_agents/visual_designer.py"],
    ["repos/KimiK3Manim/k3_agents/render_critic.py"], ["repos/KimiK3Manim/manim_scenes"],
  ]],
  ["P(doom) in code, the engine's origin and the craft standard; the Tessel film's timeline and cue sheet (a generated film: its code, never its look)", [
    ["repos/pdoom-video/app/src/scenes"], ["repos/pdoom-video/app/public/plates"], ["repos/pdoom-video/docs/TREATMENT.md", "its karaoke rules are a music video's, never a reel's"],
    ["repos/claude-launchvideo/src/acts", "the Tessel film"],
  ]],
  ["frame 0 as a cover, and the words a muted viewer reads", [
    ["repos/claude-content-skills/skills/cover-thumbnail-brief"], ["repos/claude-content-skills/skills/on-screen-text-writer"],
  ]],
  ["a style's palette, line and motion", [["repos/buildfast-skills/motion-studio-skill/styles"], ["repos/buildfast-skills/create-svg-skill/styles"]]],
  ["a hand-made layer", [["repos/hyperframes-community-skills/skills/p5-paint-animation"]]],
  ["a story told in cut paper: its photos printed and torn or cut out, tape, string, paint, letters cut from card or typed", [
    ["videos/vox-paper-collage-study/contact.jpg", "a Vox-style cut-paper collage, its frames", "optional"],
    ["repos/hyperframes-community-skills/skills/vox-explainer/SKILL.md"],
  ]],
  ["a material or a print made in a shader: paper fibres, halftone, dithering, grain, liquid metal, water, real glass", [
    ["repos/paper-shaders/packages/shaders/src/shaders", "paper-texture, halftone-dots, halftone-cmyk, image-dithering, grain-gradient, liquid-metal, water, fluted-glass, lens-distortion"],
    ["repos/paper-shaders/packages/shaders/src/shaders/liquid-metal.ts", "a shape as liquid metal (a logo, a key word's outline, an object's silhouette: toProcessedLiquidMetal turns it into the edge field the shader bends its chrome along)"],
    ["repos/liquid-glass-js/container.js", "refraction through a pane of glass"],
    ["repos/shadergradient/packages/shadergradient/src/shaders", "a lit, grained moving gradient: only as a ground that carries the story's variable"],
  ]],
  ["a three.js scene that stays fast", [["repos/react-three-fiber/docs/advanced/scaling-performance.mdx"], ["repos/react-three-fiber/docs/advanced/pitfalls.mdx"]]],
  ["a locked room told through props and a character's face", [
    ["repos/hyperframes-community-skills/skills/session-story/references"],
    ["repos/hyperframes-community-skills/skills/session-story/assets/engine/scenes", "the code of the library film pm-animated-agent-session-story"],
  ]],
  ["a product people use, when its screen is the story", [
    ["repos/product-film-skill/plugins/product-film/skills/product-film/SKILL.md"],
    ["repos/product-film-skill/plugins/product-film/skills/product-film/reference"],
    ["repos/product-film-skill/plugins/product-film/skills/product-film/templates"],
  ]],
  ["the narration's captions (out/look.json \"captions\"): how words arrive, how a word is lifted, type set in a speaker's room", [
    ["videos/gold-glow-bar-type-stat-breakouts/study.md", "the owner's typography gold: a grotesk line locked over a condensed serif key word on a light bar, blur-ghost, caret, scramble and face-roulette entries, every word in the speaker's negative space"],
    ["repos/hyperframes/skills/hyperframes-animation/adapters/animate-text.md", "named text animations to take as a caption entry (the plan's js)"],
  ]],
  ["a sound where the motion lands (out/cues.json)", [["repos/motion-graphics/skills/sound-effects/SKILL.md", "which cue gets which sound, its offset, and the mix, measured"]]],
];
const HYPERFRAMES = [
  ["the faceless explainer, the explainer form's genre: a topic turned into invented pictures, scene by scene", [
    ["repos/hyperframes/skills/faceless-explainer/SKILL.md"],
    ["repos/hyperframes/skills/faceless-explainer/references", "story-design, visual-design, motion-language, cut-catalog"],
  ]],
  ["a short motion-graphic unit (a stat, a chart hit, kinetic type, a map, a UI)", [
    ["repos/hyperframes/skills/motion-graphics/SKILL.md"], ["repos/hyperframes/skills/motion-graphics/references/motion-vocabulary.md"],
    ["repos/hyperframes/skills/motion-graphics/categories"],
  ]],
  ["motion rules, multi-beat scene blueprints and transitions", [
    ["repos/hyperframes/skills/hyperframes-animation/rules-index.md"], ["repos/hyperframes/skills/hyperframes-animation/blueprints-index.md"],
    ["repos/hyperframes/skills/hyperframes-animation/transitions"], ["repos/hyperframes/skills/hyperframes-animation/techniques.md"],
  ]],
  ["palette, type, narration and beat planning", [
    ["repos/hyperframes/skills/hyperframes-creative/SKILL.md"], ["repos/hyperframes/skills/hyperframes-creative/palettes"],
    ["repos/hyperframes/skills/hyperframes-creative/references"], ["repos/hyperframes/skills/hyperframes-creative/frame-presets"],
  ]],
  ["punch-ins, reframes, match and whip handoffs", [
    ["repos/hyperframes/skills/hyperframes-keyframes/SKILL.md"], ["repos/hyperframes/skills/hyperframes-keyframes/references/keyframe-patterns.md"],
  ]],
  ["the cut between two scenes", [["repos/hyperframes/skills/seam-craft/SKILL.md"], ["repos/hyperframes/skills/motion-doctrine/SKILL.md"]]],
];

/**
 * craft/techniques.json: the techniques and transitions the library's films use, each with the films that show it
 * and how to build it here, and the edit moves ([] when the file is missing or broken; read at call time). `kind`:
 * only "technique", only "transition" or only "edit".
 */
function techniques(kind = "") {
  const list = readJson(path.join(root, "craft", "techniques.json"), null);
  return (Array.isArray(list) ? list : []).filter((x) => x && typeof x.id === "string" && typeof x.name === "string" && (!kind || x.kind === kind))
    .map((x) => (Array.isArray(x.films) ? { ...x, films: x.films.filter((f) => f && typeof f.slug === "string").map((f) => ({ ...f, tier: filmTier(f.slug) })).sort((a, b) => TIERS.indexOf(a.tier) - TIERS.indexOf(b.tier)) } : x));
}

// A library film's tier, the order a technique's films are shown in: the owner's gold reels first, then the films
// made by hand at a studio and the one hand-directed on our engine (P(doom), the owner's named craft standard, its
// meta.json "tier"), then every film a model generated (the galleries): those are the floor, never the look.
const TIERS = ["gold", "hand-made", "hand-directed", "generated"];
const tiers = new Map();
/** A film's tier (TIERS) by its slug, from its meta.json; a film this library lacks is generated. */
function filmTier(slug) {
  if (!tiers.has(slug)) {
    const v = String(slug).startsWith("gold-") ? null : film(slug);
    tiers.set(slug, String(slug).startsWith("gold-") ? "gold" : TIERS.includes(v?.tier) ? v.tier : isHandMade(v) ? "hand-made" : "generated");
  }
  return tiers.get(slug);
}
/** How a prompt names a generated film beside the films it cites: the floor of what motion looks like, never the bar. */
const GENERATED = "generated: the floor, never the look";

/**
 * The edit moves (the camera, the cut, the clock and the sound a film agent plans on each beat, over its picture):
 * every entry of craft/techniques.json with `beats`, the "edit" kind and the techniques and transitions that are
 * edit moves too, in the file's order.
 */
const edits = () => techniques().filter((x) => Array.isArray(x.beats) && x.beats.length > 0);

/** craft/devices.json: the story devices (hook, lever, arc, turn, play, payoff, close), each with an id, a name and a kind. */
function devices() {
  const list = readJson(path.join(root, "craft", "devices.json"), null);
  return (Array.isArray(list) ? list : []).filter((x) => x && typeof x.id === "string" && typeof x.name === "string" && typeof x.kind === "string");
}

/** One entry of craft/techniques.json by its id (any case), or null. */
const technique = (id) => (typeof id === "string" && id.trim() ? techniques().find((x) => x.id === id.trim().toLowerCase()) || null : null);

module.exports = { roleOf, videos, film, filmTier, TIERS, GENERATED, pictureOf, studyOf, parseRepo, techniques, technique, edits, devices, HOME, freeze, get LIB() { return root; }, get REPOS() { return reposDir(); }, REPO_NOTES, NEEDS, HYPERFRAMES };
