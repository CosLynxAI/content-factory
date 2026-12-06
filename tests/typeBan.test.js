// The type a viewer sees: no generic AI face anywhere a reel is set (the owner's ban). The banned
// families are engine/fonts/fonts.json's `banned` list (the only place they may be named). Reel-facing code, the film
// agent's prompts, the kit rules and the shipped font files are scanned for any of them, and every shipped face is
// in the manifest with its licence and source. Out of scope: the studio app's own UI (lib/studio) and the
// review pack's page (lib/review.js), which no reel shows.
require("./_env"); // isolated even when run on its own
const test = require("node:test");
const assert = require("node:assert/strict");
const fs = require("node:fs");
const path = require("node:path");

const ROOT = path.join(__dirname, "..");
const FONTS = path.join(ROOT, "engine", "fonts");
const manifest = JSON.parse(fs.readFileSync(path.join(FONTS, "fonts.json"), "utf8"));

// A banned family as a whole word in any case and spacing ("Space Grotesk", "SpaceGrotesk", "space-grotesk",
// F.archivo). Two names are also English words or code: "Inter" and "Outfit" count only as written, followed by a
// style or a quote (Inter 600, "Inter", Outfit Bold), never "inter-frame" or a figure's Outfit type.
const WORDS = new Set(["Inter", "Outfit"]);
const pattern = (name) => {
  const words = name.split(/[\s-]+/).map((w) => w.replace(/[.*+?^${}()|[\]\\]/g, "\\$&"));
  if (WORDS.has(name)) return new RegExp(`\\b${name}(?=\\s*(?:\\d00|Thin|Light|Regular|Medium|Semi|Bold|Extra|Black|Tight|Display|Variable|['"\`]))`);
  return new RegExp(`\\b${words.join("[\\s_-]?")}(?![a-z])`, "i");
};
const BANNED = manifest.banned.families.map((name) => [name, pattern(name)]);

/** The files a reel's type comes from or is told about. */
function scanned() {
  const out = [];
  const walk = (dir, skip = () => false) => {
    for (const e of fs.readdirSync(dir, { withFileTypes: true })) {
      const p = path.join(dir, e.name);
      if (skip(p)) continue;
      if (e.isDirectory()) walk(p, skip);
      else if (/\.(ts|js|json|md|css|html)$/.test(e.name)) out.push(p);
    }
  };
  // (a vendored library's own code names the browser's default faces: no reel's type is set by it)
  walk(path.join(ROOT, "engine", "src"), (p) => p.startsWith(path.join(ROOT, "engine", "src", "engine", "vendor")));
  walk(path.join(ROOT, "engine", "scripts"));
  walk(path.join(ROOT, "lib"), (p) => p.startsWith(path.join(ROOT, "lib", "studio")) || p === path.join(ROOT, "lib", "review.js"));
  walk(path.join(ROOT, "library", "craft"));
  out.push(path.join(ROOT, "engine", "ENGINE.md"), path.join(ROOT, "engine", "index.html"), path.join(ROOT, "bench", "plates", "plates.json"), path.join(ROOT, "config.js"));
  return out.filter((f) => fs.existsSync(f));
}

test("type ban: no banned family is named in reel-facing code, the agent's prompts, the kit rules or the engine's docs", () => {
  const hits = [];
  for (const file of scanned()) {
    const lines = fs.readFileSync(file, "utf8").split("\n");
    lines.forEach((line, i) => {
      for (const [name, re] of BANNED) if (re.test(line)) hits.push(`${path.relative(ROOT, file)}:${i + 1} names ${name}: ${line.trim().slice(0, 120)}`);
    });
  }
  assert.deepEqual(hits, []);
});

test("type ban: the shipped faces are the manifest's, none banned, each with its licence and source", () => {
  const files = manifest.faces.flatMap((f) => f.files.map((x) => ({ face: f, ...x })));
  const shipped = fs.readdirSync(FONTS).filter((f) => /\.(ttf|otf|woff2?)$/i.test(f));
  const variable = manifest.faces.flatMap((f) => f.variable || []).map((v) => v.file);
  assert.deepEqual(shipped.sort(), [...new Set([...files.map((x) => x.file), ...variable])].sort(), "every font file is listed in fonts.json, and every listed file ships");
  assert.equal(new Set(files.map((x) => x.family)).size, files.length, "one family key a file");
  for (const f of manifest.faces) {
    const text = JSON.stringify({ ...f, files: f.files.map((x) => [x.family, x.file, x.caption]) });
    for (const [name, re] of BANNED) assert.ok(!re.test(text), `${f.face} names the banned ${name}`);
    for (const k of ["role", "character", "shines", "licence", "copyright", "source", "licenceFile"]) assert.ok(String(f[k] || "").trim(), `${f.face}: ${k}`);
    assert.equal(f.pairs, undefined, `${f.face}: no fixed pairing (each reel casts its own)`);
    assert.match(f.licence, /^(OFL-1\.1|Apache-2\.0)/, `${f.face}: a licence that allows commercial use and redistribution`);
    assert.ok(fs.existsSync(path.join(FONTS, f.licenceFile)), `${f.face}: its licence text ships beside it`);
  }
});

test("fonts: every face has a tier, text workhorses are there, and a novelty face says it is a hand-made voice for one beat", () => {
  for (const f of manifest.faces) assert.ok(["text", "display", "novelty"].includes(f.tier), `${f.face}: tier text | display | novelty`);
  for (const f of manifest.faces.filter((x) => x.tier === "novelty")) assert.match(f.role, /a hand-made voice for one beat/, `${f.face}: a novelty face's place`);
  const text = manifest.faces.filter((f) => f.tier === "text").map((f) => f.face);
  for (const face of ["Mona Sans", "Schibsted Grotesk", "Atkinson Hyperlegible Next", "Source Serif 4", "Commit Mono"]) assert.ok(text.includes(face), `${face} is a text face`);
  assert.ok(manifest.faces.some((f) => f.tier === "display" && f.variable?.some((v) => v.axes.wdth?.[0] <= 75) && /serif/i.test(f.role)), "a condensed roman serif beside the grotesk");
});

test("type ban: the type roles and the HyperFrames kit draw from the library", () => {
  const families = new Set(manifest.faces.flatMap((f) => f.files.map((x) => x.family)));
  const look = fs.readFileSync(path.join(ROOT, "engine", "src", "look.ts"), "utf8");
  for (const role of ["key", "claim", "label", "tag"]) {
    const m = new RegExp(`\\n  ${role}: '([^']+)'`).exec(look);
    assert.ok(m && families.has(m[1]), `TYPE.${role} is a library face (${m && m[1]})`);
  }
  const css = fs.readFileSync(path.join(ROOT, "lib", "util", "hf-kit", "hfkit.css"), "utf8");
  for (const [, file] of css.matchAll(/url\(\.\.\/fonts\/([^)]+)\)/g)) assert.ok(fs.existsSync(path.join(FONTS, file)), `hfkit.css loads ${file} from the library`);
});

test("type ban: a HyperFrames beat that sets a banned or system face is refused, the library's faces pass", () => {
  const { bannedFaceIn } = require("../lib/util/hfguard");
  assert.equal(bannedFaceIn("h1 { font: 900 150px/0.9 'HF Cond'; } p { font-family: \"Anton\"; }"), "");
  assert.equal(bannedFaceIn("p { font: 700 44px/1.15 'HF Sans', sans-serif; }"), "sans-serif", "a generic fallback");
  assert.equal(bannedFaceIn("h1 { font-family: 'Space Grotesk', serif }"), "Space Grotesk");
  assert.equal(bannedFaceIn("ctx.font = '40px Inter';"), "Inter", "a canvas font in a beat's script");
  assert.equal(bannedFaceIn("an interface outfit, inter-frame"), "", "prose is not a font declaration");
});

test("type ban: the HyperFrames gate is an allow-list, as the engine's: a system face is a warning, a face declared on a font the beat has passes", () => {
  const { bannedFaceIn, checkBeat } = require("../lib/util/hfguard");
  assert.equal(bannedFaceIn("h1 { font-family: Georgia }"), "Georgia", "a system face no list names");
  assert.equal(bannedFaceIn("h1 { font: italic bold 40px Courier New }"), "Courier New");
  assert.equal(bannedFaceIn('<svg><text font-family="Impact">x</text></svg>'), "Impact");
  assert.equal(bannedFaceIn("h1 { font-family: Anybody-1000-900 } h2 { font: inherit } h3 { font-family: var(--face) }"), "", "a library key, a keyword, a variable");
  assert.equal(bannedFaceIn("@font-face { font-family: Hero; src: url(fonts/Anton-Regular.ttf); } h1 { font: 96px Hero }"), "", "declared on a library file");
  assert.equal(bannedFaceIn("@font-face { font-family: Hero; src: url(fonts/Gone-Regular.ttf); } h1 { font: 96px Hero }"), "Hero", "declared on a file that does not ship: it would fall back");
  assert.equal(bannedFaceIn("@font-face { font-family: 'Space Grotesk'; src: url(fonts/Anton-Regular.ttf); }"), "Space Grotesk", "a banned name, whatever file it names");
  // in a script only quoted strings name a face
  const js = "ctx.font = size + 'px \"HF Sans\"'; el.style.font = f; ctx.font = \"bold 30px Georgia\";";
  assert.equal(bannedFaceIn(`<script>${js}</script>`), "Georgia");
  assert.equal(bannedFaceIn(js, undefined, { script: true }), "Georgia");
  assert.equal(bannedFaceIn("el.style.fontFamily = 'Times New Roman';", undefined, { script: true }), "Times New Roman");

  // a beat's own font, declared in its css and used in its page; a piece's own face in public/fonts
  const ws = require("./_fixtures").tmp("hf-faces");
  const beat = (name, files) => { for (const [f, body] of Object.entries(files)) { fs.mkdirSync(path.dirname(path.join(ws, "hf", name, f)), { recursive: true }); fs.writeFileSync(path.join(ws, "hf", name, f), body); } };
  const page = (body) => `<!doctype html><html><head><link rel="stylesheet" href="a.css"></head><body>${body}</body></html>`;
  beat("own", { "index.html": page("<h1 style=\"font-family: 'Mine'\">x</h1>"), "a.css": "@font-face { font-family: Mine; src: url(type/Mine.woff2); }", "type/Mine.woff2": "x" });
  assert.deepEqual(checkBeat(ws, "own").files.sort(), ["a.css", "index.html", "type/Mine.woff2"]);
  fs.mkdirSync(path.join(ws, "public/fonts"), { recursive: true });
  fs.writeFileSync(path.join(ws, "public/fonts/Piece-Bold.ttf"), "x");
  beat("piece", { "index.html": page("<h1>x</h1>"), "a.css": "@font-face { font-family: P; src: url(fonts/Piece-Bold.ttf); } h1 { font: 90px P }" });
  assert.deepEqual(checkBeat(ws, "piece").warnings, []);
  beat("system", { "index.html": page("<h1>x</h1>"), "a.css": "h1 { font: 90px Georgia, serif }" });
  assert.match(checkBeat(ws, "system").warnings.join("\n"), /^TYPE-FACE: .*never a banned or system face: hf\/system\/a\.css: Georgia/);
});

test("type ban: a film's beats are set in its cast (src/look.ts TYPE): uncast and an undeclared library face are warnings, a declared one a scene's own, a plate's cast free", () => {
  const { checkBeat, castOf } = require("../lib/util/hfguard");
  const ws = require("./_fixtures").tmp("hf-cast");
  const cast = (k) => { fs.mkdirSync(path.join(ws, "src"), { recursive: true }); fs.writeFileSync(path.join(ws, "src/look.ts"), `export const TYPE = {\n  key: '${k[0]}',\n  claim: '${k[1]}',\n  label: '${k[2]}',\n  tag: '${k[3]}',\n};\n`); };
  const beat = (name, css) => { fs.mkdirSync(path.join(ws, "hf", name), { recursive: true }); fs.writeFileSync(path.join(ws, "hf", name, "index.html"), `<!doctype html><html><head><style>${css}</style></head><body><h1>x</h1></body></html>`); };
  beat("cast", "h1 { font: 700 90px HankenGrotesk }");
  beat("other", "h1 { font: 90px Unbounded }");
  beat("declared", "@font-face { font-family: Hero; src: url(fonts/Unbounded-VF.ttf); } h1 { font: 90px Hero }");
  cast(["", "", "", ""]);
  const warned = (b) => checkBeat(ws, b).warnings.join("\n");
  assert.match(warned("cast"), /^TYPE-CAST: this film's faces are not cast: set src\/look\.ts TYPE/);
  cast(["BigShouldersDisplay", "HankenGrotesk", "HankenGrotesk", ""]);
  assert.deepEqual(castOf(ws).faces, ["BigShouldersDisplay", "HankenGrotesk"]);
  assert.equal(warned("cast"), "", "a cast face at any weight of its variable font passes");
  assert.match(warned("other"), /^TYPE-FACE: .*this film's cast \(BigShouldersDisplay, HankenGrotesk/, "a library face the film did not cast nor the beat declare");
  assert.equal(warned("declared"), "", "a scene of its own style declares another library face");
  cast(["NotoSerifDisplay-700-500", "NoSuchFace", "HankenGrotesk", ""]);
  assert.match(warned("cast"), /^TYPE-CAST: src\/look\.ts TYPE claim 'NoSuchFace': not a family key/m, "an instance key is a cast face; an unknown one is not");
  const plate = Object.values(JSON.parse(fs.readFileSync(path.join(ROOT, "bench/plates/looks.json"), "utf8")).looks)[0].type;
  cast([plate.key, plate.claim, plate.label, plate.tag]);
  assert.deepEqual(castOf(ws).type, plate, "a film cast like a plate is still a film's cast");
  fs.writeFileSync(path.join(ws, require("../lib/util/hfguard").PLATE_BENCH), "");
  assert.equal(castOf(ws), null, "a plate bench's workspace casts the plates' looks");
  assert.equal(warned("other"), "", "a plate's page may set any library face");
  // (a Build film: its cast is what its look.css casts, each role it leaves the brand tokens'; never src/look.ts)
  const { kitFor } = require("../lib/util/hfguard");
  const film = require("./_fixtures").tmp("hf-cast-build");
  fs.mkdirSync(path.join(film, "out/beats/shared"), { recursive: true });
  fs.writeFileSync(path.join(film, "out/beats/shared/tokens.css"), '/* x */\n@font-face { font-family: "HankenGrotesk"; src: url(fonts/a.ttf); font-weight: 700; }\n:root { --ink: #000; }\n');
  fs.mkdirSync(path.join(film, "src"), { recursive: true });
  fs.writeFileSync(path.join(film, "src/look.ts"), "export const TYPE = {\n  key: '',\n  claim: '',\n  label: '',\n  tag: '',\n};\n");
  assert.deepEqual(castOf(film).faces, ["HankenGrotesk"]);
  fs.cpSync(path.join(ws, "hf"), path.join(film, "hf"), { recursive: true });
  const castWarn = (b) => checkBeat(film, b).warnings.filter((w) => /TYPE-CAST/.test(w)).join("\n");
  assert.match(castWarn("cast"), /^TYPE-CAST: out\/beats\/shared\/look\.css casts no face, so the film wears the kit's own/, "the look is asked to cast, never src/look.ts");
  assert.match(checkBeat(film, "other").warnings.join("\n"), /^TYPE-FACE: /m, "a face outside the cast is still said");
  // (until the look casts, the kit keeps its own variable pair, never the tokens' roles; a comment in look.css casts nothing)
  fs.appendFileSync(path.join(film, "out/beats/shared/tokens.css"), ':root { --type-key: "Noto Serif Display"; --type-label: "Noto Serif Display"; }\n');
  fs.writeFileSync(path.join(film, "out/beats/shared/look.css"), "/* --type-key: 'Anton' */\n:root { --cap-weight: 700; }\n");
  assert.deepEqual(castOf(film).type, { key: "", claim: "", label: "", tag: "" });
  assert.match(castWarn("cast"), /^TYPE-CAST: out\/beats\/shared\/look\.css casts no face, so the film wears the kit's own/);
  assert.doesNotMatch(castWarn("cast"), /not a family key/, "a brand role in tokens.css is never blamed on look.css");
  assert.equal(kitFor("hfkit.css", [1080, 1920], {}, castOf(film), []), fs.readFileSync(path.join(ROOT, "lib/util/hf-kit/hfkit.css"), "utf8"), "the kit's own pair");
  fs.writeFileSync(path.join(film, "out/beats/shared/look.css"), ":root { --type-key: 'HankenGrotesk'; }\n");
  assert.match(kitFor("hfkit.css", [1080, 1920], {}, castOf(film), []), /font-family: "HF Cond"; src: url\(\.\.\/fonts\/HankenGrotesk-VF\.ttf\)/, "the kit wears the cast");
  fs.writeFileSync(path.join(film, "out/beats/shared/look.css"), ":root {\n  --type-key: 'Unbounded';\n  --type-label: 'MonaSans-750-500';\n}\n");
  assert.deepEqual(castOf(film).type, { key: "Unbounded", claim: "", label: "MonaSans-750-500", tag: "" });
  assert.deepEqual(castOf(film).faces, ["HankenGrotesk", "Unbounded", "MonaSans-750-500"]);
  assert.equal(checkBeat(film, "other").warnings.join("\n"), "", "the look cast Unbounded: no warning");
  const css = kitFor("hfkit.css", [1080, 1920], {}, castOf(film), []);
  assert.match(css, /font-family: "HF Cond"; src: url\(\.\.\/fonts\/Unbounded-VF\.ttf\)/, "the kit's hero face is the film's key");
  assert.match(css, /font-family: "HF Sans"; src: url\(\.\.\/fonts\/MonaSans-VF\.ttf\)/, "its label face the film's label, the whole family");
  fs.writeFileSync(path.join(film, "out/beats/shared/look.css"), ":root { --type-key: 'NoSuchFace'; }\n");
  assert.match(castWarn("cast"), /^TYPE-CAST: out\/beats\/shared\/look\.css --type-key 'NoSuchFace': not a family key/m);
  assert.match(kitFor("hfkit.css", [1080, 1920], {}, castOf(film), []), /font-family: 'HF Cond'; src: url\(\.\.\/fonts\/Anybody-w620-900\.ttf\)/, "a face it cannot draw keeps the kit's, never an empty one");
});

test("type: an instance key draws its instance on a page (pinned weight and width), any key its variable face takes is declared, a film may name its cast key", () => {
  const hf = require("../lib/util/hfguard");
  const rule = (page, k) => (page.match(new RegExp(`font-family: "${k}"[^}]*}`)) || [""])[0];
  const page = hf.pageFor("<html><head></head><body></body></html>", [1080, 1920], [], ["Rubik-600", "NoSuchFace-1"]);
  assert.match(rule(page, "MonaSans-750-800"), /MonaSans-VF\.ttf\); font-weight: 800; font-stretch: 75%; \}/, "a listed key on a variable file is its instance");
  assert.match(rule(page, "Rubik-600"), /Rubik-VF\.ttf\); font-weight: 600; \}/, "a cast key the library lists no file for is declared");
  assert.match(rule(page, "Anybody-620-900"), /Anybody-w620-900\.ttf\); font-weight: 1 1000; \}/, "a key with a static file of its own is that file");
  assert.match(rule(page, "Rubik"), /font-weight: 300 900; \}/, "a bare variable family keeps its range");
  assert.equal(rule(page, "NoSuchFace-1"), "");
  assert.match(page, /font-synthesis-weight: none/, "never a fake bold");
  assert.equal(hf.instanceOf("MonaSans-700"), null, "a width-axis face takes its width and its weight");
  const cond = hf.kitFor("hfkit.css", [1080, 1920], {}, { type: { key: "Anybody-1125-900", claim: "", label: "MonaSans-750-800", tag: "" }, faces: [] }, []);
  assert.match(cond, /font-family: "HF Cond"; src: url\(\.\.\/fonts\/Anybody-w1125-900\.ttf\)/);
  assert.match(cond, /font-family: "HF Sans"; src: url\(\.\.\/fonts\/MonaSans-VF\.ttf\); font-weight: 200 900; font-stretch: 75% 125%;/, "HF Sans keeps the kit's own weights");
  const ws = require("./_fixtures").tmp("hf-instance");
  fs.mkdirSync(path.join(ws, "src"), { recursive: true });
  fs.writeFileSync(path.join(ws, "src/look.ts"), "export const TYPE = {\n  key: 'Rubik-600',\n  claim: 'Rubik-600',\n  label: 'Rubik-600',\n  tag: '',\n};\n");
  fs.mkdirSync(path.join(ws, "hf", "k"), { recursive: true });
  fs.writeFileSync(path.join(ws, "hf", "k", "index.html"), "<!doctype html><html><head><style>h1 { font: 90px Rubik-600 }</style></head><body><h1>x</h1></body></html>");
  assert.deepEqual(hf.checkBeat(ws, "k").warnings, [], "the film's own cast key, named on its page");
});

test("fonts: every face records its scripts, and each script fallback is a library face that covers its script", () => {
  const faces = new Map(manifest.faces.flatMap((f) => [...f.files.map((x) => [x.family, f]), ...(f.variable || []).map((v) => [v.family, f])]));
  for (const f of manifest.faces) assert.ok(Array.isArray(f.scripts) && f.scripts.length, `${f.face}: its scripts, read from its cmap`);
  const covers = (key) => faces.get(key).scripts.join(" ");
  assert.deepEqual(manifest.fallback.faces.map((k) => { assert.ok(faces.has(k), `${k} is a library face`); return covers(k); }).map((s) => s.match(/Cyrillic|Devanagari|Arabic|Hebrew|Thai|Kana|Hangul|Han/g)?.slice(0, 2).join(" ")),
    ["Cyrillic", "Devanagari", "Arabic", "Hebrew", "Thai", "Kana Han", "Han", "Hangul"]);
  assert.match(covers("Tektur"), /Greek/);
});

test("fonts: a staged HyperFrames beat falls back per glyph run to the script faces, in its CSS, its style attributes and the house kit", { skip: !require("./_fixtures").hasChrome && "needs Google Chrome", timeout: 120000 }, async () => {
  const http = require("node:http");
  const hf = require("../lib/util/hfguard");
  const ws = require("./_fixtures").tmp("hf-scripts");
  fs.cpSync(FONTS, path.join(ws, "public/fonts"), { recursive: true });
  const dir = path.join(ws, "hf", "mixed");
  fs.mkdirSync(dir, { recursive: true });
  fs.writeFileSync(path.join(dir, "a.css"), "@font-face { font-family: Anton; src: url(fonts/Anton-Regular.ttf); } .a { font: 900 80px Anton; }");
  fs.writeFileSync(path.join(dir, "index.html"), `<!doctype html><html><head><link rel="stylesheet" href="vendor/hfkit.css"><link rel="stylesheet" href="a.css"></head><body>
<span class="a" id="cyr">Cause Жизнь</span><br><span id="heb" style="font-family: Anton; font-size: 80px; font-weight: 400">Hi שלום</span><br><span class="hf-line" id="deva" style="position: static">Hi नमस्ते</span>
</body></html>`);
  const staged = hf.stage(ws, "mixed");
  const types = { ".html": "text/html", ".css": "text/css", ".ttf": "font/ttf", ".js": "text/javascript" };
  const server = http.createServer((req, res) => {
    const f = path.join(staged, decodeURIComponent(req.url.split("?")[0]));
    if (!f.startsWith(staged) || !fs.existsSync(f) || fs.statSync(f).isDirectory()) { res.writeHead(404); return res.end(); }
    res.writeHead(200, { "content-type": types[path.extname(f)] || "application/octet-stream" });
    fs.createReadStream(f).pipe(res);
  });
  await new Promise((r) => server.listen(0, "127.0.0.1", r));
  const browser = await require("puppeteer-core").launch({ executablePath: require("../lib/util/chrome").googleChrome(), headless: true, userDataDir: require("./_fixtures").tmp("chrome"), args: ["--no-first-run", "--no-default-browser-check"] });
  try {
    const page = await browser.newPage();
    await page.goto(`http://127.0.0.1:${server.address().port}/index.html`);
    // each line's width against the same line set run by run: its Latin in its own face, the rest in the script's face alone
    const got = await page.evaluate(async () => {
      await document.fonts.ready;
      const run = (text, css) => { const s = document.createElement("span"); s.textContent = text; s.style.cssText = `${css}; white-space: pre; position: absolute`; document.body.append(s); return s; };
      const line = async (id, latin, script, face, own) => {
        const el = document.getElementById(id), cs = getComputedStyle(el), at = `font-size: ${cs.fontSize}; font-weight: ${cs.fontWeight}`;
        const a = run(latin, `${at}; font-family: ${own}`), b = run(script, `${at}; font-family: ${face}`);
        await document.fonts.ready;
        return [el.getBoundingClientRect().width, a.getBoundingClientRect().width + b.getBoundingClientRect().width];
      };
      return {
        cyr: await line("cyr", "Cause ", "Жизнь", "Tektur", "Anton"),
        heb: await line("heb", "Hi ", "שלום", "SecularOne", "Anton"),
        deva: await line("deva", "Hi ", "नमस्ते", "Sarpanch-700", "'HF Sans'"),
      };
    });
    for (const [k, [w, sum]] of Object.entries(got)) assert.ok(Math.abs(w - sum) < 1, `${k}: the line (${w}) is its runs (${sum})`);
  } finally {
    await browser.close();
    server.close();
    fs.rmSync(staged, { recursive: true, force: true });
  }
});
