/**
 * What a film-engine piece really looks like, measured from its workspace instead of taken from the
 * agent's own description: the palette in src/look.ts, its grounds (dark or paper), the kit pieces
 * (and so the archetypes) the scenes its timeline plays use, and how much of each scene is an engine example
 * (an example file the timeline loads directly is a full copy). The next pieces are told what not to repeat
 * (variety()), the ledger gets the copies (copyNotes()), and the journey is told what each timeline
 * entry's scene is built from (entryScenes(), by the scene file its render recorded for it).
 */
const fs = require("fs");
const path = require("path");
const brand = require("./brand");

/**
 * Kit pieces a scene can be built from (name -> how its use reads in code): the engine names it is drawn with, which
 * count only in a file that imports them from the engine (a scene's own helper named phone() is not the kit), or a
 * pattern for a use no name of its own says (a kit object's method, an option).
 */
const KIT = {
  chart: ["Chart"],
  "rolling figure": ["drawFigure"],
  "type tag": ["typeTag"],
  "unit grid": ["drawUnits"],
  "count objects": ["multiply", "crowd", "fillLevel", "barOut"],
  flow: ["flow"],
  "annotated source": ["highlight", "circle", "callout"],
  "dimension lines": ["dimension"],
  "isometric mechanism": ["IsoList", "paintSolid", "iso", "extrude", "lathe"],
  "turned parts": ["solidOf", "ringBand", "sphereOf", "bandsOf"],
  pipework: ["tubePieces"],
  // a machine built from its parts and drawn on its sheet (graphics/rig.ts: example-drawing)
  "machine rig": ["IsoRig", "RigShot", "readRig"],
  // a found 3D model (realModel.ts), cut in a studio render (model.ts)
  "real 3D model": ["loadModel", "CutModel"],
  "coming apart": ["apart"],
  "grid ground": /kind:\s*['"`]grid/,
  "dot ground": /kind:\s*['"`]dots/,
  engraving: ["engraveMedia"],
  // a real picture as a look: datamosh, tracker, flash, receipt, CRT, dither, phosphor (engine/src/engine/looks.ts)
  looks: ["drawLook"],
  // the shot in film words: a lens, a key light, the colour script, a shot size (engine/src/engine/shot.ts)
  shot: ["keyLight", "aimLight", "gradeAt", "lensLayers", "lensDepth", "frameFor"],
  "footage band": ["band"],
  "3D stage": ["Stage"],
  // a word in solid, bevelled 3D letters (src/engine/type3d.ts)
  "extruded type": ["ExtrudedType"],
  // any mesh drawn as scratchboard: thin lines scraped out of black (scratchboard.ts)
  scratchboard: ["scratchMaterial"],
  "lit set": ["World"],
  screen: ["Screen"],
  terrain: ["Terrain"],
  "world type": ["WorldPhrase", "WordPlane"],
  "media plane": ["MediaPlane"],
  "paper collage": ["paperGround", "piece", "print", "printOf", "cutout", "cutPaper"],
  "cut letters": ["cutType"],
  "typed tiles": ["tiles"],
  // letters each cut from a different print source (graphics/props.ts tiles with `ransom`)
  "ransom note": /\bransom\s*:/,
  "paint and string": ["brush", "loop"],
  // a real picture per stressed word, the layout switching on each (graphics/props.ts)
  "word plates": ["wordPlates", "drawWordPlate"],
  // a real thing cut out of a photo beside each key word (graphics/props.ts)
  "word props": ["propPrint", "prop", "goboGround", "wordPair", "wordBeats"],
  // the mediums drawn by the kit's own modules
  cutaway: ["Cutaway"],
  map: ["GeoMap", "MapCam"],
  flows: ["Sankey"],
  network: ["Network"],
  field: ["ContourField"],
  circuit: ["ChipDie", "Pcb"],
  "everyday objects": ["phone", "hand", "heldPhone", "laptop", "smartwatch", "earbudsCase", "earbud", "wifiRouter", "charger", "cable", "connector", "battery", "bankCard", "doorKey", "envelope", "receipt", "mug", "deskLamp", "parcelBox", "bottle"],
  // slab stickers: any icon as an isometric sticker acting on its own rig (graphics/sticker.ts)
  "sticker icons": ["sticker", "stickerWall"],
  formula: ["drawFormula", "formulaMorph"],
  cel: ["celPaint", "silhouette", "celSky", "corona", "Drawings", "sakuga", "impactAt", "crackWeb", "shards", "celStage", "celParts", "celObject", "celFigure"],
  heatmap: ["Heatmap"],
  "point swarm": ["Swarm"],
  // any picture a kit draws taken apart into grains of its own pixels, blown off as dust or gathered from it (graphics/count.ts)
  // the GPU particle core (particles.ts): emitters, forms, a picture as a dot screen of light, a word out of pixel blocks
  particles: ["Particles", "emit"],
  "dot screen": ["dotScreen"],
  "block glyphs": ["blockText"],
  "agent run": ["agentRun"],
  "token stream": ["tokenChunks"],
  "voice wave": ["voiceWave", "voicePill", "transcript"],
  "letter flight": ["glyphFlight"],
  // crafted type entries and type devices (graphics/typecraft.ts): a masked per-glyph reveal, a decode, a variable axis that
  // carries the meaning, type as a window onto a picture, a covered number stepping in, the light-band lockup
  "masked reveal": ["maskReveal"],
  decode: ["decodeText"],
  // the text animator itself (type.ts): any property of characters, words or lines, staggered by where they stand
  "text animator": ["textState", "drawText"],
  "axis type": ["axisText"],
  "type window": ["typeWindow"],
  "number reveal": ["numberReveal"],
  "glow lockup": ["glowLockup"],
  "ui mark": ["uiMark"],
  // (a redrawn app's screens: "screen" above is the 3D Screen)
  "app screens": ["panel", "lockScreen", "appScreen", "openApp", "notification", "smsCode", "prompt", "tickerTape"],
  // the product's screens as planes in a 3D space the camera flies through (graphics/uispace.ts)
  "ui space": ["UiSpace", "uiLayout"],
  ink: ["inkRect", "inkEllipse", "inkLine", "inkPoly", "inkPath", "inkArrow", "inkFill", "drawInk", "inkWrite", "inkLabels", "InkPicture"],
  // the moves between and inside beats
  seam: ["seamInto", "move", "peel", "relook", "implode", "travelCut", "dip", "strobeAt", "flashAt"],
  "shape reveal": ["into", "pull"],
  "hand-off": ["exitKeys", "entryKeys", "measureHandoff", "matchShot"],
  morph: ["morphPath", "Morph"],
  "magic move": ["carry"],
  "match cut": ["matchKey"],
  "relay leap": ["leap"],
  "weight and time": ["act", "follow", "arc", "impact", "rampTime", "tempo"],
  loupe: ["inset"],
  drain: ["scrim"],
  "time freeze": ["freezeTime", "heldFrame"],
  "clipped media": /\bclip:\s*(?:\{|[\w.]+\(|[^,;\n]*\?[^,;\n]*\{)/,
  "card flip": ["flipCard"],
  // the vault's real assets composited (media.ts View.blend and lut, seams.ts clipCut)
  "clip transition": ["clipCut"],
  "blended overlay": /\bdrawMedia\([^;]*\bblend:\s*['"](?:screen|add|multiply)['"]/,
  "lut grade": ["loadLut"],
  "lit list": ["travel"],
  redaction: ["redact"],
  // the proof on the source: one block of a real capture floated as a card, its words highlighted as said; real
  // material in a thin frame (graphics/source.ts)
  // real material taken apart into its own pixels (graphics/source.ts)
  "real parts": ["partsOf", "assemble", "lift", "writeBack"],
  // one photo's depth planes under one camera; words set into a surface of the photo; a cut-out's medium flipped (graphics/parallax.ts, plane.ts, morph.ts)
  "depth parallax": ["ParallaxShot"],
  "type on a surface": ["drawOnPlane"],
  // a subject cut out of moving pictures, and a surface tracked through them (media.ts Matte, plane.ts trackAt)
  "moving cut-out": /\bmatte:\s*[\w.]+\.at\(/,
  "surface track": ["trackAt"],
  "cut-out relook": ["cutLook"],
  // one kit's picture as another's material: a render or a canvas made Media (media.ts), a scene nested in this one (inner.ts)
  "render as media": ["targetMedia", "canvasMedia"],
  "nested scene": /\bInner\.load\(/,
  "chart regrow": ["barsOf", "regrow"],
  // one picture's own pieces coming home in one chain, a chart's own bars rising back (graphics/homing.ts)
  homing: ["Homing"],
  // a picture breaking into dust of its own pixels and coming home, into it or another (graphics/dissolve.ts)
  "picture to dust": ["Dissolve"],
  // a sheet of light dissolving into sparkle dust (graphics/veil.ts)
  "light veil": ["Veil"],
  // a picture leaving or arriving as a slit-scan scale wipe, its rows stretched into streaks (graphics/smear.ts)
  "slit-scan smear": ["Smear"],
  // any picture, cut-out, field or word as characters (graphics/ascii.ts)
  ascii: ["AsciiGrid", "AsciiRelook", "asciiPicture", "asciiImage", "asciiField", "asciiText"],
  // one sheet the camera travels, a station per step (graphics/board.ts)
  "board stations": ["Board"],
  // the single-stroke plotter fonts written on with the voice (stroke.ts)
  "plotter type": ["strokeText"],
  pointer: ["cursor", "cursorPath", "clickRipple"],
  typing: ["typeInto"],
  "chart rescale": /\bthen\s*[:=][^;\n]{0,40}?\{\s*domain\b/,
  "ranked rows": /\.ranks\(/,
  waterfall: /\.waterfall\(/,
  "kinetic statement": ["drawStatement"],
  "2D narration": ["drawPhrase"],
};

// The engine's namespaces (graphics/index.ts exports them `* as`): a kit name is called on them (`k.apart(`).
const ENGINE_NAMESPACES = new Set(["iso", "lathe", "tube", "rig"]);

/** What a file imports from the engine (src/engine), its local name -> the engine's (`*` for `* as ns`). */
function engineImports(src) {
  const bound = new Map();
  for (const [, clause] of src.matchAll(/\bimport\s+([^;'"]+?)\s+from\s+['"](?:\.\.\/)+engine\/[^'"]*['"]/g)) {
    // (a type is never drawn with: `import type` and `{ type X }` bind nothing a scene draws)
    if (/^type\s/.test(clause.trim())) continue;
    for (const spec of (/\{([^}]*)\}/.exec(clause)?.[1] ?? "").split(",")) {
      if (/^\s*type\s/.test(spec)) continue;
      const [name, local = name] = spec.trim().split(/\s+as\s+/);
      if (name) bound.set(local, name);
    }
    const star = /\*\s*as\s+([\w$]+)/.exec(clause)?.[1];
    if (star) bound.set(star, "*");
  }
  return bound;
}

// A call (or a `new`) of one of a kit's names, bare or on a namespace: [the namespace or undefined, the name].
const callsOf = (names) => new RegExp(`(?<![\\w$.])(?:([\\w$]+)\\.)?(${names.join("|")})\\(`, "g");
const CALLS = new Map(Object.entries(KIT).filter(([, k]) => Array.isArray(k)).map(([name, k]) => [name, callsOf(k)]));

/** The kit pieces the files use (each file's code; its comments never count), in KIT's order: ["chart", "rolling figure", ...]. */
function kitOf(codes) {
  const files = codes.map(stripComments).map((code) => ({ code, bound: engineImports(code) }));
  const engine = (bound, on, called) => (on ? bound.get(on) === "*" || ENGINE_NAMESPACES.has(bound.get(on)) : bound.has(called));
  const uses = (name, k) => files.some(({ code, bound }) => (Array.isArray(k)
    ? [...code.matchAll(CALLS.get(name))].some(([, on, called]) => engine(bound, on, called))
    : k.test(code)));
  return Object.keys(KIT).filter((name) => uses(name, KIT[name]));
}

/** Generic kit pieces (narration, type, the stage, media planes, one kit's picture handed to another): they say nothing about a piece's look. */
const COMMON_KIT = new Set(["kinetic statement", "2D narration", "world type", "media plane", "render as media", "nested scene"]);
// (one pass, strings kept whole: a `/*` or `//` inside a string, a glob or an address, is no comment)
const stripComments = (src) => String(src).replace(/("(?:\\.|[^"\\\n])*"|'(?:\\.|[^'\\\n])*'|`(?:\\.|[^`\\])*`)|\/\*[\s\S]*?\*\/|\/\/[^\n]*/g, (m, str) => str ?? "");

function readScenes(dir) {
  try {
    return fs.readdirSync(dir).filter((f) => f.endsWith(".ts")).map((f) => ({ name: f, src: fs.readFileSync(path.join(dir, f), "utf8") }));
  } catch {
    return [];
  }
}

/** '#RGB' / '#RRGGBB' (/ '#RRGGBBAA') -> '#RRGGBB', else null. */
function hex6(v) {
  const m = /^#([0-9a-f]{3}|[0-9a-f]{6}|[0-9a-f]{8})$/i.exec(String(v || "").trim());
  if (!m) return null;
  const h = m[1].length === 3 ? [...m[1]].map((c) => c + c).join("") : m[1].slice(0, 6);
  return `#${h.toUpperCase()}`;
}

/** #RRGGBB -> its HSL lightness (0..1); null when it is not a colour. */
function lightness(hex) {
  const v = hex6(hex);
  if (!v) return null;
  const n = parseInt(v.slice(1), 16);
  const [r, g, b] = [(n >> 16) & 255, (n >> 8) & 255, n & 255].map((x) => x / 255);
  return (Math.max(r, g, b) + Math.min(r, g, b)) / 2;
}

/** The `roles` of src/look.ts's PALETTE block, each #RRGGBB or null (comments ignored; any quotes, #RGB or #RRGGBB). */
function readPalette(lookSrc, roles = ["ink", "signal", "bone"]) {
  const src = stripComments(lookSrc);
  const block = /PALETTE\s*=\s*\{([\s\S]*?)\}/.exec(src)?.[1] ?? "";
  const role = (k) => hex6((new RegExp(`(?:^|[\\s,{])['"\`]?${k}['"\`]?\\s*:\\s*['"\`]([^'"\`]+)['"\`]`).exec(block) || [])[1]);
  return Object.fromEntries(roles.map((k) => [k, role(k)]));
}

/** A quoted string (any of ' " `) starting at `text[i]`: its length, or 0. */
function quoted(text, i) {
  const q = text[i];
  if (q !== "'" && q !== '"' && q !== "`") return 0;
  for (let k = i + 1; k < text.length; k++) {
    if (text[k] === "\\") k++;
    else if (text[k] === q) return k - i + 1;
  }
  return 0;
}

/** The index of the bracket closing the one at `i` in `text` (strings kept whole), or -1. */
function closing(text, i) {
  let depth = 0;
  for (let k = i; k < text.length; k++) {
    const n = quoted(text, k);
    if (n) k += n - 1;
    else if ("([{".includes(text[k])) depth++;
    else if (")]}".includes(text[k]) && --depth === 0) return k;
  }
  return -1;
}

/** The top-level entries of the `{...}` at `text[open]`: [{ key, type }] (type: the text after its colon up to the next comma; "" for a shorthand). */
function objectKeys(text, open) {
  const end = closing(text, open);
  if (end < 0) return [];
  const body = text.slice(open + 1, end), out = [];
  let depth = 0, start = 0;
  const flush = (to) => {
    const m = /^\s*([A-Za-z_$][\w$]*)\s*\??\s*(?::([\s\S]*))?$/.exec(body.slice(start, to));
    if (m) out.push({ key: m[1], type: (m[2] || "").trim() });
  };
  for (let k = 0; k < body.length; k++) {
    const n = quoted(body, k);
    if (n) k += n - 1;
    else if ("([{".includes(body[k])) depth++;
    else if (")]}".includes(body[k])) depth--;
    else if (body[k] === "," && depth === 0) { flush(k); start = k + 1; }
  }
  flush(body.length);
  return out;
}

// An example's header names its params (`// params: { image: 'media/<file>', title?: string, theme?: 'dark' | 'light', ... }`): the
// keys whose value is not a number, a boolean or a choice of quoted words carry the piece's content (its text, data or media).
const STYLE_TYPE = /^(?:number|boolean|true|false|'[^'<>/]*'(?:\s*\|\s*'[^'<>/]*')*\s*(?:$|\())/;
/** The content keys an example scene's `// params:` header names (the file's source `src`); [] for a header that is prose. */
function contentKeys(src) {
  const lines = String(src).split("\n"), at = lines.findIndex((l) => /^\s*\/\/\s*params:/.test(l));
  if (at < 0) return [];
  const text = [];
  for (let k = at; k < lines.length && /^\s*\/\//.test(lines[k]); k++) text.push(lines[k].replace(/^\s*\/\/ ?/, "").replace(/^params:\s*/, ""));
  const joined = text.join("\n"), open = joined.indexOf("{");
  return open < 0 ? [] : objectKeys(joined, open).filter((e) => !STYLE_TYPE.test(e.type)).map((e) => e.key);
}

/**
 * The examples src/timeline.ts plays with their own sample content: an entry that loads an example and passes it no
 * params, or none of the content keys its header names, so its default text, data or media reach the screen. [{ example (the
 * file), keys (the content keys it was given none of) }]. An example played with the story's params is the intended build.
 */
function sampleEntries(workDir, examples) {
  let src = "";
  try { src = stripComments(fs.readFileSync(path.join(workDir, "src/timeline.ts"), "utf8")); } catch { return []; }
  const out = [];
  for (const ex of examples) {
    const keys = contentKeys(ex.src), name = ex.name.replace(/\.ts$/, "");
    for (const m of src.matchAll(new RegExp("['\"`]" + name + "['\"`]", "g"))) {
      let open = -1, d = 0;
      for (let k = m.index - 1; k >= 0 && open < 0; k--) { if (src[k] === ")") d++; else if (src[k] === "(") { if (d === 0) open = k; else d--; } }
      const end = open < 0 ? -1 : closing(src, open);
      if (end < 0) continue;
      const call = src.slice(open, end + 1), p = /\bparams\s*:\s*\{/.exec(call);
      const passed = p ? new Set(objectKeys(call, p.index + p[0].length - 1).map((e) => e.key)) : null;
      if (!passed || (keys.length && !keys.some((k) => passed.has(k)))) out.push({ example: ex.name, keys });
    }
  }
  return out;
}

/** The example scenes the timeline loads directly (an example with new words). */
function timelineExamples(workDir) {
  try {
    const src = stripComments(fs.readFileSync(path.join(workDir, "src/timeline.ts"), "utf8"));
    return [...new Set([...src.matchAll(/['"`](example-[\w-]+)['"`]/g)].map((m) => `${m[1]}.ts`))];
  } catch {
    return [];
  }
}

/** The quoted strings of src/timeline.ts, comments aside, in order ([] without one). */
function timelineLiterals(workDir) {
  let src = "";
  try { src = stripComments(fs.readFileSync(path.join(workDir, "src/timeline.ts"), "utf8")); } catch { return []; }
  return [...src.matchAll(/(['"`])([^'"`\n]{1,160})\1/g)].map((m) => m[2]);
}

/** The scene file a quoted string names ('shelf', './scenes/shelf' and 'scenes/shelf.ts' are all shelf.ts), or null. */
const sceneNamed = (lit, byName) => {
  const name = `${String(lit).replace(/^(?:\.{1,2}\/)*(?:src\/)?(?:scenes\/)?/, "").replace(/\.ts$/, "")}.ts`;
  return byName.has(name) ? name : null;
};

/** A scene file with the local scene modules it imports, each once: what the film draws when it plays it. */
function withImports(name, byName, seen = new Set()) {
  const s = byName.get(name);
  if (!s || seen.has(name)) return [];
  seen.add(name);
  // (a scene nested by name, Inner.load(ctx, 'route'), is drawn by this one too)
  const code = stripComments(s.src);
  const deps = [...code.matchAll(/from\s+['"]\.\/([\w.-]+?)(?:\.ts)?['"]/g), ...code.matchAll(/\bInner\.load\([^,()]*,\s*['"`]([\w.-]+?)(?:\.ts)?['"`]/g)].map((m) => `${m[1]}.ts`);
  return [s, ...deps.flatMap((d) => withImports(d, byName, seen))];
}

/**
 * The scene files the film plays (`all`: the workspace's): each one src/timeline.ts names, by its name or its
 * path, with the local modules it imports; null when the timeline names none (one that builds its names in code).
 * A file nothing plays (a scene left behind) is never part of the film.
 */
function playedScenes(workDir, all) {
  const byName = new Map(all.map((s) => [s.name, s]));
  const named = [...new Set(timelineLiterals(workDir).map((l) => sceneNamed(l, byName)).filter(Boolean))];
  if (!named.length) return null;
  const seen = new Set();
  return named.flatMap((n) => withImports(n, byName, seen));
}

// A three.js world of the scene's own (a mesh or a camera it makes), not the types of three every scene imports.
const THREE_WORLD = /\bnew\s+(?:THREE\.)?(?:Mesh|InstancedMesh|PerspectiveCamera|OrthographicCamera|Points|LineSegments)\s*\(/;
// Real material it draws (the story's images in public/media, its clips' frames), a HyperFrames beat's frames aside.
const REAL_MEDIA = /['"`](?:media\/(?!hf-)|footage\/)/;
const HF_FRAMES = /['"`]media\/hf-/;

/**
 * What each timeline entry's scene is built from, for the journey (journey.js): a function of an entry's id giving
 * {file, kit (KIT's names), three (a three.js world of its own), hf (it plays a HyperFrames beat's frames), media
 * (real material)}, for the scene file the render recorded the entry playing (its sidecar's `timeline`: each
 * entry's `scene`, the module whose class it played), with the modules it imports; null when it recorded none.
 */
function entryScenes(workDir, sidecar) {
  const byName = new Map(readScenes(path.join(workDir, "src/scenes")).map((s) => [s.name, s]));
  const played = new Map((Array.isArray(sidecar?.timeline) ? sidecar.timeline : []).filter((e) => typeof e?.scene === "string").map((e) => [e.id, e.scene]));
  const cache = new Map();
  return (id) => {
    const file = played.get(id);
    if (!byName.has(file)) return null;
    if (!cache.has(file)) {
      const codes = withImports(file, byName).map((x) => stripComments(x.src));
      const code = codes.join("\n");
      const kit = kitOf(codes);
      // (drawLook draws real material however its path is given)
      cache.set(file, { file, kit, three: THREE_WORLD.test(code), hf: HF_FRAMES.test(code), media: REAL_MEDIA.test(code) || kit.includes("looks"), code });
    }
    return cache.get(file);
  };
}

/**
 * The measured look of a workspace: {palette: {ink, signal, bone}, ground: "dark"|"light"|null (the
 * grounds its scenes are drawn on, by count; the palette's ink when none is declared), rigs: ["night",
 * ...] (3D light rigs), kit: ["chart", ...], copied: [{scene, example, sample, missing}]} (one entry per example the
 * timeline plays with its own sample content).
 */
function lookPrint(workDir) {
  const look = (() => { try { return fs.readFileSync(path.join(workDir, "src/look.ts"), "utf8"); } catch { return ""; } })();
  const palette = readPalette(look);
  const ink = lightness(palette.ink);
  const all = readScenes(path.join(workDir, "src/scenes"));
  const examples = all.filter((s) => s.name.startsWith("example-"));
  const loaded = timelineExamples(workDir);
  // what the film is made of: the scenes its timeline plays (with any example it plays as it is), else the
  // piece's own scenes and those examples
  const used = playedScenes(workDir, all) ?? all.filter((s) => !s.name.startsWith("example-") || loaded.includes(s.name));
  const codes = used.map((s) => stripComments(s.src));
  const code = codes.join("\n");
  const rigs = [...new Set([...code.matchAll(/light:\s*['"`](night|studio|day|paper)['"`]/g)].map((m) => m[1]))];
  const kit = kitOf(codes);
  const count = (re) => (code.match(re) || []).length;
  // (a Ground with no kind is the off-white page; a texture in the bone colour, or a paper default, is paper too)
  const paper = count(/polarity:\s*['"`]bone/g) + count(/light:\s*['"`]paper/g) + count(/kind:\s*['"`](?:paper|lined)/g) + count(/new Ground\(\s*\)/g) + count(/new Ground\(\{[^}]*colour:\s*HEX\.bone/g) + count(/kind:[^,}]*\?\?\s*['"`](?:paper|lined)/g);
  const dark = count(/polarity:\s*['"`]ink/g) + count(/kind:\s*['"`](?:black|photo)/g) + count(/new Ground\(\{[^}]*colour:\s*HEX\.ink/g);
  // (an example played with its own sample content is the copy; one played with the story's params is the intended build)
  const played = examples.filter((e) => used.some((u) => u.name === e.name) || loaded.includes(e.name));
  const copied = [...new Map(sampleEntries(workDir, played).map((c) => [c.example, { scene: c.example, example: c.example, sample: true, missing: c.keys }])).values()];
  const ground = paper + dark ? (paper > dark ? "light" : "dark") : ink !== null ? (ink > 0.5 ? "light" : "dark") : null;
  return { palette, ground, rigs, kit, copied, type: typePrint(workDir, look, used, kit) };
}

/** Exit notes for examples the film plays with their own sample content: the kit is the way to build it, the sample is not the piece. */
function copyNotes(print) {
  return (print?.copied || []).map((c) => `src/timeline.ts plays ${c.example} with its own sample content${c.missing?.length ? ` (none of ${c.missing.slice(0, 6).join(", ")} passed in its params)` : " (no params)"}: its default text, data or media reach the screen; the example is the kit, the piece is yours: pass this story's own words, data and material in its params`);
}

/**
 * Rules for the next film-engine piece from the measured looks of the recent ones (newest first): other archetypes
 * leading, and the type's variety. Never a ground to flip to: a channel's world is its own, reel after reel; the house rules' kits are never named.
 * [] when nothing has been measured yet.
 */
function variety(prints) {
  const ps = (prints || []).filter((p) => p && typeof p === "object").slice(0, 5);
  if (!ps.length) return [];
  const rules = [];
  // (THE HOUSE RULES' kits are the channel's own: never a repeat to move off)
  const house = require("./house").exemptKeys();
  const kit = (Array.isArray(ps[0].kit) ? ps[0].kit : []).filter((k) => typeof k === "string" && !COMMON_KIT.has(k) && !house.has(k));
  if (kit.length) rules.push(`The last piece was built from: ${kit.join(", ")}. Lead this one with other archetypes and devices, from this story's own subject (one may return in one beat, never as the main device).`);
  return [...rules, ...typeVariety(ps)];
}

// ---- what the code draws against what the plan and the notes say: free checks, notes for the next pass, never a gate ----

/** The scene files the film plays (playedScenes), else every scene but the examples. */
const filmScenes = (workDir) => {
  const all = readScenes(path.join(workDir, "src/scenes"));
  return playedScenes(workDir, all) ?? all.filter((s) => !s.name.startsWith("example-"));
};
const wordRe = (w) => new RegExp(`(?<![\\w$])${w.replace(/[$]/g, "\\$")}(?![\\w$])`);

/**
 * The swaps the agent declared in out/treatment.md, one line each: "SWAP line <n>: <the planned thing> -> <what it drew>:
 * <why>" (Markdown around it aside): [{line, text}].
 */
function swapsOf(notes) {
  return [...String(notes || "").matchAll(/^[ \t*>-]*SWAP\**\s+line\s+(\d+)\**\s*:\s*(.+)$/gim)].map((m) => ({ line: Number(m[1]), text: m[2].trim() }));
}

/**
 * The engine names a scene the film plays imports and never draws with (no use but its import, or only `void x`: a
 * planned kit kept out of the picture): [{file, names}].
 */
function droppedImports(workDir) {
  return filmScenes(workDir).map((s) => {
    const code = stripComments(s.src);
    const body = code.replace(/\bimport\s+[^;'"]+?\s+from\s+['"][^'"]*['"]/g, "").replace(/\bvoid\s*\(?\s*[\w$]+\s*\)?/g, "");
    return { file: s.name, names: [...engineImports(code).keys()].filter((n) => !wordRe(n).test(body)) };
  }).filter((x) => x.names.length);
}

// A line of the agent's notes that says something left the picture.
const GONE = /\b(?:gone|removed|dropped|deleted|no longer|taken out)\b/i;

/**
 * What out/treatment.md (`notes`) says is gone that a scene the film plays still draws: the quoted words ("..." or
 * curly quotes) and the upper-case words of each line that says something left the picture, found in a scene's strings
 * (a quoted phrase in any case, an upper-case word as written): [{said, word, file}].
 */
function stillDrawn(workDir, notes) {
  const strings = filmScenes(workDir).map((s) => ({ file: s.name, text: [...stripComments(s.src).matchAll(/(['"`])((?:\\.|(?!\1)[^\\\n])*)\1/g)].map((m) => m[2]).join("\n") }));
  const out = [];
  for (const line of String(notes || "").split(/\r?\n/)) {
    if (!GONE.test(line)) continue;
    const quoted = [...line.matchAll(/["“]([^"”\n]{3,40})["”]/g)].map((m) => m[1].trim());
    const caps = [...line.matchAll(/\b[A-Z][A-Z0-9]{3,}\b/g)].map((m) => m[0]);
    for (const w of new Set([...quoted, ...caps])) {
      const hit = strings.find((x) => (quoted.includes(w) ? x.text.toLowerCase().includes(w.toLowerCase()) : wordRe(w).test(x.text)));
      if (hit) out.push({ said: line.replace(/^[\s*>-]+/, "").trim(), word: w, file: hit.file });
    }
  }
  return out;
}

/**
 * The planned-vs-drawn notes the factory derives from the code, for the next pass (cue notes, never a pass of their
 * own): each engine import a played scene never draws with, and each thing out/treatment.md (`notes`) says is gone that
 * a scene still draws. An import a declared swap names (swapsOf) is the agent's call, said: no note.
 */
function handoffNotes(workDir, notes = "") {
  const declared = swapsOf(notes).map((x) => x.text.toLowerCase()).join("\n");
  const dropped = droppedImports(workDir).map((d) => ({ ...d, names: d.names.filter((n) => !declared.includes(n.toLowerCase())) })).filter((d) => d.names.length);
  const them = (n) => (n.length === 1 ? "it" : "them");
  return [
    ...dropped.map((d) => `src/scenes/${d.file} imports ${d.names.join(", ")} from the engine and never draws with ${them(d.names)}: where THE PLAN's thing was to be drawn with ${them(d.names)}, the picture swapped it silently; draw it, or declare the swap in out/treatment.md ("SWAP line <n>: <planned> -> <drawn>: <why>")`),
    ...stillDrawn(workDir, notes).map((g) => `out/treatment.md says "${g.said.slice(0, 160)}", and src/scenes/${g.file} still draws "${g.word}": check the film against the notes`),
  ];
}

/** The type roles src/look.ts casts in TYPE (key, claim, label: family keys, null for one it does not set). */
function readType(lookSrc) {
  const block = /TYPE\s*=\s*\{([\s\S]*?)\}/.exec(stripComments(lookSrc))?.[1] ?? "";
  const role = (k) => (new RegExp(`(?:^|[\\s,{])['"\`]?${k}['"\`]?\\s*:\\s*['"\`]([^'"\`]+)['"\`]`).exec(block) || [])[1] || null;
  return { key: role("key"), claim: role("claim"), label: role("label") };
}

/** How far apart two colours are in RGB (0-441); Infinity when either is not one. */
function rgbDistance(a, b) {
  const [x, y] = [hex6(a), hex6(b)];
  if (!x || !y) return Infinity;
  const ch = (h) => [1, 3, 5].map((i) => parseInt(h.slice(i, i + 2), 16));
  const [p, q] = [ch(x), ch(y)];
  return Math.hypot(p[0] - q[0], p[1] - q[1], p[2] - q[2]);
}

// The engine's own src/look.ts: the defaults every kit renders in, which a film that chose nothing keeps.
const SEED_LOOK = path.join(__dirname, "..", "engine", "src", "look.ts");

// The type library's text-tier faces (engine/fonts/fonts.json `tier`): workhorses a channel keeps as its voice, so
// sharing one with the seed or a recent reel is never a kept look. Keyed by every family key: a static file's, and a
// variable font's own family (its keys are <family>-<instance>).
const TEXT_FACES = (() => {
  try {
    const lib = JSON.parse(fs.readFileSync(path.join(__dirname, "..", "engine", "fonts", "fonts.json"), "utf8"));
    const text = lib.faces.filter((f) => f.tier === "text");
    return { keys: new Set(text.flatMap((f) => f.files.map((x) => x.family))), vars: text.flatMap((f) => (f.variable || []).map((v) => `${v.family}-`)) };
  } catch { return { keys: new Set(), vars: [] }; }
})();
// The library's novelty faces (fonts.json tier "novelty"), by family key: each face's name and the library's own rating of it
// (its role's "Novelty: ..." clause, "a hand-made voice for one beat").
const NOVELTY = (() => {
  try {
    const lib = JSON.parse(fs.readFileSync(path.join(__dirname, "..", "engine", "fonts", "fonts.json"), "utf8")), out = new Map();
    for (const f of lib.faces.filter((x) => x.tier === "novelty")) {
      const rating = /Novelty:\s*([^.;]+)/.exec(f.role || "")?.[1]?.trim() || "a face for one beat";
      for (const k of [f.keys, ...(f.files || []).map((x) => x.family), ...(f.variable || []).map((v) => v.family)]) if (k) out.set(k, { face: f.face, rating });
    }
    return out;
  } catch { return new Map(); }
})();
// A novelty face set in more beats than this is cast film-wide, past what the library rates it for.
const NOVELTY_BEATS = 2;

/**
 * The library's novelty faces cast across the film: one in a TYPE role of src/look.ts (`type`, readType's: every scene sets it),
 * or named, quoted as a family, in the own files of more than NOVELTY_BEATS of the HyperFrames beats the film plays (`beats`,
 * hf/<beat>/). One note a face, with the library's rating; a measure of its own rule, never a ban.
 */
function noveltyNotes(workDir, type = {}, beats = []) {
  const hits = new Map();
  for (const [role, fam] of Object.entries(type || {})) {
    const n = typeof fam === "string" && [...NOVELTY].find(([k]) => fam === k || fam.startsWith(`${k}-`))?.[1];
    if (n && ["key", "claim", "label"].includes(role)) (hits.get(n.face) || hits.set(n.face, { ...n, roles: [], beats: new Set() }).get(n.face)).roles.push(`TYPE.${role}`);
  }
  for (const beat of beats) {
    let text = "";
    try { text = fs.readdirSync(path.join(workDir, "hf", beat)).filter((f) => /\.(html?|css|js)$/i.test(f)).map((f) => fs.readFileSync(path.join(workDir, "hf", beat, f), "utf8")).join("\n"); } catch { continue; }
    for (const [k, n] of NOVELTY) if (new RegExp(`["'\`]${k.replace(/[.*+?^${}()|[\]\\]/g, "\\$&")}(?:-[\\w-]+)?["'\`]`).test(text)) (hits.get(n.face) || hits.set(n.face, { ...n, roles: [], beats: new Set() }).get(n.face)).beats.add(beat);
  }
  return [...hits.values()].filter((h) => h.roles.length || h.beats.size > NOVELTY_BEATS).map((h) => `the film's type: ${h.face}, which the library rates "${h.rating}", is cast film-wide (${[h.roles.join(", "), h.beats.size ? `set in ${h.beats.size} of its ${beats.length} page beats` : ""].filter(Boolean).join("; ")}): one beat's voice used everywhere reads as a template's font; keep it for the beat whose words need it, and set the rest in the film's cast`);
}

/** True when a font() family key is one of the library's text-tier faces. */
const isTextFace = (family) => typeof family === "string" && (TEXT_FACES.keys.has(family) || TEXT_FACES.vars.some((v) => family.startsWith(v)));

/**
 * Where a film's look (`lookSrc`, its src/look.ts) sits on one it did not choose: its ground and paper (PALETTE ink and
 * bone) each within `near` (RGB) of the engine's seed (`seed`, its src/look.ts) and its type roles in the seed's faces,
 * or the same beside a recent reel's (`recents`: [{title, palette: {ink, bone}, fonts: [family keys]}], as the ledger
 * keeps their looks); a text-tier face (isTextFace) is the channel's voice and never counts. Two of them or more is a note, one for the seed and one for the recent reels at most (the choice
 * stays the agent's, as with config film.sameLooks); [] with `near` 0 or a look that sets none of them.
 */
function nearLookNotes(lookSrc, { seed = "", recents = [], near = 0 } = {}) {
  if (!(near > 0)) return [];
  const p = readPalette(lookSrc), t = readType(lookSrc);
  // (an ink or bone the brand owns is its world, never a look kept by habit)
  const close = (other) => ["ink", "bone"].filter((k) => !brand.owns({ hex: p[k] }) && !require("./seriesFormat").owns({ hex: p[k] }) && rgbDistance(p[k], other?.[k]) <= near);
  const named = (cs, other) => cs.map((k) => `${k === "ink" ? "ground" : "paper"} ${p[k]} (${hex6(other[k])})`).join(" and ");
  const notes = [];
  const s = readPalette(seed), st = readType(seed);
  const cs = close(s), faces = ["key", "claim", "label"].filter((k) => t[k] && t[k] === st[k] && !isTextFace(t[k]));
  if (cs.length + faces.length >= 2) notes.push(`the film: its look is src/look.ts's seed, kept rather than chosen: ${[cs.length ? `its ${named(cs, s)} sit${cs.length === 1 ? "s" : ""} within a hair of the seed's` : "", faces.length ? `TYPE ${faces.join(", ")} ${faces.length === 1 ? "is the seed's own face" : "are the seed's own faces"}` : ""].filter(Boolean).join("; ")}. The seed is there so every kit renders: cast this film's ground, paper and type from its own story and material; the choice is yours`);
  const ours = Object.values(t).filter((f) => f && !isTextFace(f));
  const beside = (Array.isArray(recents) ? recents : []).map((r) => {
    const c = close(r?.palette || {}), f = [...new Set(ours.filter((x) => Array.isArray(r?.fonts) && r.fonts.includes(x)))];
    return c.length + f.length >= 2 ? `"${String(r.title || "a recent reel").slice(0, 60)}" (${[c.length ? named(c, r.palette) : "", f.join(", ")].filter(Boolean).join("; ")})` : null;
  }).filter(Boolean);
  if (beside.length) notes.push(`the film: its ground, paper and faces sit beside the channel's recent reels': ${beside.slice(0, 3).join(", ")}; reels on different subjects in one look read as one reel again: cast this film's own, or write in out/chosen.md why this look returns (the judges read it under ai_look)`);
  return notes;
}

// ---- the type's variety and craft: advice the agent and the judges read, never a ban ----

/** The type devices among KIT's pieces (a statement's entrance mode and a HyperFrames beat's moves are added by typePrint). */
const TYPE_KIT = new Set(["type tag", "letter flight", "extruded type", "pixel dust", "masked reveal", "decode", "text animator", "axis type", "type window", "number reveal", "glow lockup", "rolling figure", "plotter type", "cut letters", "ransom note", "world type", "typing", "word props"]);
// A HyperFrames beat's plumbing moves, never a type device.
const HF_PLUMBING = new Set(["timeline", "every", "done", "fit", "push", "wipe", "rand", "split", "steps", "decodeAt", "fmt"]);
/** A family key's face: "BodoniModaItalic-700" -> "BodoniModaItalic", "Anybody-1125-900" -> "Anybody". */
const faceOf = (key) => String(key || "").replace(/(?:-\d+)+$/, "");
const isItalic = (key) => /italic/i.test(String(key || ""));
/** The TYPE block of a src/look.ts, comments aside ("" without one). */
const typeBlock = (lookSrc) => /TYPE\s*=\s*\{([\s\S]*?)\}/.exec(stripComments(lookSrc))?.[1] ?? "";

/** The colour family of an accent: neutral, or a hue's name (10 bands); null when it is not a colour. */
function hueFamily(hex) {
  const v = hex6(hex);
  if (!v) return null;
  const n = parseInt(v.slice(1), 16);
  const [r, g, b] = [(n >> 16) & 255, (n >> 8) & 255, n & 255].map((x) => x / 255);
  const max = Math.max(r, g, b), min = Math.min(r, g, b), l = (max + min) / 2, d = max - min;
  const s = d === 0 ? 0 : d / (1 - Math.abs(2 * l - 1));
  if (s < 0.18 || l < 0.1 || l > 0.94) return "neutral";
  const h = (max === r ? ((g - b) / d + 6) % 6 : max === g ? (b - r) / d + 2 : (r - g) / d + 4) * 60;
  return [[15, "red"], [40, "orange"], [65, "yellow"], [90, "lime"], [150, "green"], [190, "cyan"], [250, "blue"], [285, "violet"], [330, "magenta"], [361, "red"]].find(([top]) => h < top)[1];
}

/** The workspace's HyperFrames pages (hf/<beat>/index.html): [{beat, src}]. */
function hfPages(workDir) {
  let beats = [];
  try { beats = fs.readdirSync(path.join(workDir, "hf")); } catch { return []; }
  return beats.map((b) => { try { return { beat: b, src: fs.readFileSync(path.join(workDir, "hf", b, "index.html"), "utf8") }; } catch { return null; } }).filter(Boolean);
}

/**
 * The film's type as the variety and craft notes read it: {devices (its type devices: KIT's, each statement entrance
 * mode as "statement <mode>", each HyperFrames move as "HF <move>"), accent (PALETTE.signal's colour family), faces
 * ("<key> + <claim>" faces when they differ, else a beat's two @font-face families; null), emphasis ("<key face> key,
 * <keyScale>x", ", italic" with an italic key), keyItalic, italic: {n, of} (the scenes and beats setting type that set
 * italic, of those setting type)}.
 */
function typePrint(workDir, lookSrc, used, kit) {
  const t = readType(lookSrc), pages = hfPages(workDir);
  const scale = Number(/(?:^|[\s,{])['"`]?keyScale['"`]?\s*:\s*([\d.]+)/.exec(typeBlock(lookSrc))?.[1]);
  const code = used.map((s) => stripComments(s.src));
  const modes = [...new Set(code.flatMap((c) => (/\bdrawStatement\(/.test(c) ? [...c.matchAll(/\bmode:\s*['"`](wipe|glyphs|stroke|snap|slam|stamp|rise)['"`]/g)].map((m) => `statement ${m[1]}`) : [])))];
  const hf = [...new Set(pages.flatMap((p) => [...p.src.matchAll(/\bHF\.(\w+)\(/g)].map((m) => m[1]).filter((m) => !HF_PLUMBING.has(m)).map((m) => `HF ${m}`)))];
  const fontFaces = pages.map((p) => [...new Set([...p.src.matchAll(/@font-face\s*\{[^}]*?font-family:\s*['"]?([^'";}]+)/g)].map((m) => m[1].trim()))]).find((f) => f.length >= 2);
  const faces = t.key && t.claim && faceOf(t.key) !== faceOf(t.claim) ? `${faceOf(t.key)} + ${faceOf(t.claim)}` : fontFaces ? fontFaces.slice(0, 2).join(" + ") : null;
  const sets = [...code.filter((c) => /\b(?:fillText|drawStatement|wordPair|typeTag|font)\(/.test(c)), ...pages.map((p) => p.src)];
  const italic = sets.filter((c) => /Italic|\bF\.serif\([^)]*,\s*true|font-style:\s*italic|<em\b|<i\b/.test(c)).length;
  return {
    devices: [...kit.filter((k) => TYPE_KIT.has(k)), ...modes, ...hf],
    accent: hueFamily(readPalette(lookSrc).signal),
    faces,
    emphasis: t.key ? `${faceOf(t.key)} key, ${Number.isFinite(scale) ? scale : "?"}x${isItalic(t.key) ? ", italic" : ""}` : null,
    keyItalic: isItalic(t.key),
    italic: { n: italic, of: sets.length },
  };
}

/** What a film's type (`type`: typePrint's) repeats from the recent reels (`recents`: [{title, type}], newest first): each thing in 2 of the last 3. */
function typeRepeats(type, recents) {
  const last = (Array.isArray(recents) ? recents : []).filter((r) => r?.type && typeof r.type === "object").slice(0, 3);
  if (!type || last.length < 2) return [];
  const twice = (has) => { const hits = last.filter(has); return hits.length >= 2 ? hits.map((r) => `"${String(r.title || "a recent reel").slice(0, 50)}"`) : null; };
  const out = [];
  for (const d of Array.isArray(type.devices) ? type.devices : []) { const w = twice((r) => Array.isArray(r.type.devices) && r.type.devices.includes(d)); if (w) out.push({ what: `the type device ${d}`, where: w }); }
  for (const [k, name] of [["accent", "the accent's colour family"], ["faces", "the face pairing"], ["emphasis", "the emphasis method"]]) {
    if (!type[k] || type[k] === "neutral") continue;
    // (the brand's own accent and faces repeat by design)
    // (and the series format's signature)
    const held = require("./seriesFormat").get().signature;
    if (k === "accent" && [...brand.kit().palette.map((c) => c.hex), held.accent].filter(Boolean).some((c) => hueFamily(c) === type.accent)) continue;
    if (k === "faces" && String(type.faces).split(" + ").every((f) => brand.owns({ face: f }) || require("./seriesFormat").owns({ face: f }))) continue;
    if (k === "emphasis" && held.emphasis) continue;
    const w = twice((r) => r.type[k] === type[k]);
    if (w) out.push({ what: `${name} ${type[k]}`, where: w });
  }
  return out;
}

/** A rule for the next piece's brief when the newest reel's type repeated the ones before it (`prints`: lookPrint results, newest first). */
function typeVariety(prints) {
  const [newest, ...rest] = prints.filter((p) => p?.type && typeof p.type === "object");
  if (!newest) return [];
  const reps = typeRepeats(newest.type, rest.map((p) => ({ type: p.type })));
  return reps.length ? [`The recent reels kept repeating their type (${reps.map((r) => r.what).join("; ")}): set this one's type from its own footage, ground and story (another device, face pairing, emphasis and colour family); the channel's brand colour and text face may stay.`] : [];
}

// A hero word: a type row this tall (px) or taller. shortcut: absolute px, drawn for the 1920 px long side; scale by the frame if 16:9 heroes go unflagged.
const HERO_PX = 90;
// An entrance this near a row's first frame (s) is its own; a row up within CUT_S of its entry's start came in on the cut.
const ENTRY_S = 0.5, CUT_S = 0.1;
// One entrance on this many beats, and this share of the beats that bring type in, is a reel set in one device.
const SAME_BEATS = 3, SAME_SHARE = 0.6;
// A beat whose tallest type row stands under this many times its next is set at one timid size (the gold's key word is 3x its line).
const PALE_RATIO = 1.7;

/**
 * The type's variety and craft notes for a film (advice the pass and the judges weigh, never a gate): what its type
 * repeats from the recent reels (`recents`: [{title, type}] as the ledger keeps their measured looks); one entrance
 * device on too many of its beats (the sidecar's motion events); italic as its default emphasis; and each hero word
 * (a type row HERO_PX tall or more, not up on its entry's cut) that arrives with no entrance near it, or only a fade;
 * and the pale tell beside the costume: no type device in the whole film, or most type beats at one timid size
 * (the tallest row under PALE_RATIO times the next, none of them a hero word twice HERO_PX tall).
 * A hero word's note starts "<s> s:".
 */
function typeNotes(workDir, sidecar, recents = []) {
  let type = null;
  try { type = lookPrint(workDir).type; } catch { /* a workspace that cannot be read gives no type notes */ }
  const notes = typeRepeats(type, recents).map((r) => `the film's type: ${r.what} repeats from ${r.where.join(" and ")}: a feed reads one reel again; set it from this reel's footage, ground and channel colour (the brand's own colour and text face may stay)`);
  let pages = [];
  try { pages = require("./util/hfguard").played(workDir); } catch { /* no plan or scenes to read: no page beats */ }
  notes.push(...noveltyNotes(workDir, readType((() => { try { return fs.readFileSync(path.join(workDir, "src", "look.ts"), "utf8"); } catch { return ""; } })()), pages));
  const events = Array.isArray(sidecar?.motionEvents) ? sidecar.motionEvents : [];
  const entries = events.filter((e) => e?.k === "enter" && ["word", "text", "figure", "tag"].includes(e.what) && typeof e.scene === "string");
  const by = new Map();
  for (const e of entries) {
    const d = e.via || (e.mode ? `statement ${e.mode}` : e.what === "tag" && e.style ? `tag ${e.style}` : null);
    if (d) (by.get(d) || by.set(d, new Set()).get(d)).add(e.scene);
  }
  const beats = new Set(entries.map((e) => e.scene)).size;
  for (const [d, scenes] of by) if (scenes.size >= SAME_BEATS && scenes.size >= SAME_SHARE * beats) notes.push(`the film's type: ${d} brings the words in on ${scenes.size} of its ${beats} type beats (${[...scenes].slice(0, 4).join(", ")}): one device on every beat reads as a template; give each beat the entrance its word means`);
  if (type?.keyItalic) notes.push("the film's type: TYPE.key is an italic face, so every stressed word is italic: italic is one emphasis among many (weight, size, width, colour, a bar, a box, a face change, light); choose it per word, never as the default");
  else if (type && type.italic.n >= 2 && type.italic.n >= type.italic.of / 2) notes.push(`the film's type: ${type.italic.n} of its ${type.italic.of} scenes and beats that set type set italic: italic is one emphasis among many; choose it per word, never as the default`);
  if (type && type.italic.of > 0 && !type.devices.length) notes.push("the film's type: no type device in the whole film, plain words on their grounds: a pale frame fails as surely as a costume; give the beats that carry the claim a design idea (a huge key word over a small line, a cut-out, a marker note, a stamp, a lockup bar, the word behind the subject, footage in its letters, 3D type, a decode), picked per beat for what it says");
  const rows = new Map();
  for (const r of Array.isArray(sidecar?.typeCells) ? sidecar.typeCells : []) if (Array.isArray(r?.box) && typeof r.scene === "string") (rows.get(r.scene) || rows.set(r.scene, []).get(r.scene)).push(r.box[3] - r.box[1]);
  const timid = [...rows].filter(([, hs]) => { const [a, b] = hs.sort((x, y) => y - x); return b > 0 && a < PALE_RATIO * b && a < 2 * HERO_PX; }).map(([s]) => s);
  if (timid.length >= SAME_BEATS && timid.length >= SAME_SHARE * rows.size) notes.push(`the film's type: ${timid.length} of its ${rows.size} type beats set their words at about one size (${timid.slice(0, 4).join(", ")}: the tallest row under ${PALE_RATIO}x the next): a timid hierarchy reads pale; let one word or figure lead at about 3x its line (the gold's 1:3) or give the beat a device`);
  const starts = new Map((Array.isArray(sidecar?.timeline) ? sidecar.timeline : []).map((e) => [e.id, e.start]));
  for (const r of Array.isArray(sidecar?.typeCells) ? sidecar.typeCells : []) {
    if (!Array.isArray(r?.box) || r.box[3] - r.box[1] < HERO_PX || !Number.isFinite(r.from)) continue;
    if (Number.isFinite(starts.get(r.scene)) && r.from - starts.get(r.scene) < CUT_S) continue;
    const near = events.filter((e) => e?.k === "enter" && e.scene === r.scene && Number.isFinite(e.t0) && Math.abs(e.t0 - r.from) <= ENTRY_S);
    if (near.some((e) => e.how !== "fade")) continue;
    notes.push(`${Math.floor(r.from)} s: "${String(r.text).slice(0, 40)}" in [${r.scene}] (${r.box[3] - r.box[1]} px tall) just appears${near.length ? " with a fade" : ""}: a hero word gets an entry with craft (a mask with shutter blur, a decode, a stroke, a slam, an axis, a roll: typecraft, drawStatement's modes, the HF moves)`);
  }
  return notes;
}

module.exports = { typePrint, typeNotes, noveltyNotes, typeVariety, typeRepeats, hueFamily, lookPrint, copyNotes, variety, readPalette, readType, entryScenes, filmScenes, kitOf, COMMON_KIT, swapsOf, droppedImports, stillDrawn, handoffNotes, rgbDistance, nearLookNotes, isTextFace, SEED_LOOK };
