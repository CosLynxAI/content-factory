// The kit verb (lib/kitClip.js plan) and the brand style it draws in (lib/brand.js style, lib/brandKit.js cast and
// tokens): the params laid over the kit's recipe, the word timings shifted to the clip's start, the cast taken from the
// brand style alone, and each refusal naming what is wrong. Nothing renders: the plan is everything a render reads.
require("./_env");
const test = require("node:test");
const assert = require("node:assert/strict");
const fs = require("fs");
const path = require("path");
const { TMP_ROOT } = require("./_env");
const kitClip = require("../lib/kitClip");
const brandKit = require("../lib/brandKit");
const kits = require("../lib/kits");
const { castRoles, ENGINE_DIR } = require("../lib/filmEngine");

const STYLE = {
  palette: [{ hex: "#F3EBDC", role: "ground" }, { hex: "#1F3B2D", role: "ink" }, { hex: "#E8641B", role: "accent" }],
  faces: { display: { family: "Gloock", file: "fonts/Gloock-Regular.ttf", weight: 400 }, text: { family: "Schibsted Grotesk", file: "fonts/SchibstedGrotesk-700.ttf", weight: 700 } },
  logo: { mark: "logo.svg" },
};

/** The count kit's recipe without its demo pictures (a workspace holds none of them). */
const NO_MEDIA = { image: null, albedo: null, normal: null };

/** A job workspace: brand/style.json (`style`) with its faces, and material/ holding compare's two pictures. */
function workspace(style = STYLE) {
  const ws = fs.mkdtempSync(path.join(TMP_ROOT, "kit-"));
  fs.mkdirSync(path.join(ws, "brand", "fonts"), { recursive: true });
  for (const f of ["Gloock-Regular.ttf", "SchibstedGrotesk-700.ttf"]) fs.copyFileSync(path.join(ENGINE_DIR, "fonts", f), path.join(ws, "brand", "fonts", f));
  fs.writeFileSync(path.join(ws, "brand", "style.json"), JSON.stringify(style));
  fs.mkdirSync(path.join(ws, "material"));
  for (const f of ["a.jpg", "b.jpg", "b.depth.png"]) fs.writeFileSync(path.join(ws, "material", f), "x");
  return ws;
}
const MINE = { before: "media/a.jpg", after: "media/b.jpg" };
const refused = (fn, re) => assert.throws(fn, (e) => e.refused && re.test(e.message));

test("overlay: an object merged key by key, a list or a value replacing, null leaving the recipe's key out", () => {
  const base = { line: "Lit after dark", labels: ["Day", "Night"], opts: { sticker: { border: 3, fill: "main" } }, motif: "media/x.png" };
  assert.deepEqual(kitClip.overlay(base, { labels: ["Then"], opts: { sticker: { border: 5 } }, motif: null }), { line: "Lit after dark", labels: ["Then"], opts: { sticker: { border: 5, fill: "main" } } });
});

test("plan: the caller's params over the kit's recipe, its files (and what was made beside them) from --media, its length the plate's", () => {
  const ws = workspace();
  const p = kitClip.plan("compare", { out: "clip.mp4", cwd: ws, params: { ...MINE, line: "Cut in half" } });
  const recipe = kits.recipeOf("compare").params;
  assert.equal(p.scene, "example-compare");
  assert.deepEqual(p.params, { ...recipe, ...MINE, line: "Cut in half" });
  assert.deepEqual(p.media.map((f) => path.basename(f)).sort(), ["a.jpg", "b.depth.png", "b.jpg"]);
  assert.ok(p.seconds > 0);
  assert.equal(p.out, path.join(ws, "clip.mp4"));
  // (an alpha clip draws no ground of its own)
  assert.equal(kitClip.plan("count", { out: "clip.webm", alpha: true, cwd: ws, seconds: 2, params: NO_MEDIA }).params.ground, "none");
});

test("plan: --words and --at shift the take to the clip's first second, so a param's word lands on it; one not said in the window is refused", () => {
  const ws = workspace();
  fs.writeFileSync(path.join(ws, "voice.json"), JSON.stringify({ words: [{ w: "Before", start: 9.6, end: 9.9 }, { w: "then", start: 10.1, end: 10.4 }, { w: "night,", start: 11.2, end: 11.6 }, { w: "later", start: 20, end: 20.3 }] }));
  const p = kitClip.plan("compare", { out: "c.mp4", cwd: ws, words: "voice.json", at: 10, seconds: 3, params: { ...MINE, word: "Night", lineWord: null } });
  assert.deepEqual(p.said, [{ w: "Before", at: -0.4, end: -0.1 }, { w: "then", at: 0.1, end: 0.4 }, { w: "night,", at: 1.2, end: 1.6 }]);
  refused(() => kitClip.plan("compare", { out: "c.mp4", cwd: ws, words: "voice.json", at: 10, seconds: 3, params: { ...MINE, word: "later", lineWord: null } }), /^param word: "later" is not said in voice\.json from 10 to 13 s \(word\?: string/);
  // (the recipe's own demo word, never said in this take: give yours or leave it out)
  refused(() => kitClip.plan("count", { out: "c.mp4", cwd: ws, words: "voice.json", at: 10, params: NO_MEDIA }), /^param steps: "four" is not said .*give steps yours, or null/);
  refused(() => kitClip.plan("compare", { out: "c.mp4", cwd: ws, at: 10, params: MINE }), /--at .* give --words too/);
});

test("cast: every palette and type role from the brand style, none left at the engine's seed, and tokens.css says the same", () => {
  const ws = workspace();
  const p = kitClip.plan("compare", { out: "c.mp4", cwd: ws, params: MINE });
  assert.equal(p.style.file, path.join(ws, "brand", "style.json"));
  assert.deepEqual(p.cast.type, { key: "Gloock", claim: "Schibsted Grotesk", label: "Schibsted Grotesk", tag: "Gloock", ghost: p.cast.palette.ember });
  assert.equal(p.cast.palette.signal, "#E8641B");
  // (the workspace's look as render() casts it: prepareEngine the palette, then the type roles)
  const look = path.join(ws, "look.ts"), seed = fs.readFileSync(path.join(ENGINE_DIR, "src/look.ts"), "utf8");
  fs.writeFileSync(look, seed);
  castRoles(look, { ...p.cast.palette, ...p.cast.type });
  const roles = (src, block) => Object.fromEntries([...new RegExp(`export const ${block}[^{]*\\{([\\s\\S]*?)\\n\\};`).exec(src)[1].matchAll(/^\s*(\w+):\s*'([^']*)'/gm)].map((m) => [m[1], m[2]]));
  for (const block of ["PALETTE", "TYPE"]) {
    const was = roles(seed, block), now = roles(fs.readFileSync(look, "utf8"), block);
    assert.ok(Object.keys(was).length >= 4, block);
    for (const k of Object.keys(was)) assert.notEqual(now[k], was[k], `${block}.${k} still the kit's own`);
  }
  const files = brandKit.tokens(p.style.kit, p.style.base, path.join(ws, "tokens"));
  const css = fs.readFileSync(files[0], "utf8");
  for (const [role, hex] of Object.entries(p.cast.palette)) assert.match(css, new RegExp(`--cast-${role}: ${hex};`));
  assert.match(css, /--accent: #E8641B;/);
  assert.match(css, /@font-face \{ font-family: "Gloock"; src: url\(fonts\/Gloock-Regular\.ttf\); font-weight: 400; \}/);
  assert.ok(fs.existsSync(path.join(ws, "tokens", "fonts", "SchibstedGrotesk-700.ttf")));
  // (a brand read from a site: its address in the header without a scheme, which the render gate would refuse)
  const sited = fs.readFileSync(brandKit.tokens({ ...p.style.kit, source: "https://example.com/" }, p.style.base, path.join(ws, "tokens2"))[0], "utf8");
  assert.match(sited, /^\/\* The brand style of example\.com\//);
  assert.doesNotMatch(sited, /https?:/);
});

test("plan refuses, naming what is wrong and what the kit's card asks", () => {
  const ws = workspace();
  refused(() => kitClip.plan("no-such-kit", { out: "c.mp4", cwd: ws }), /^no kit no-such-kit: node run\.js kits lists them/);
  refused(() => kitClip.plan("compare", { out: "c.mp4", cwd: ws, params: { ...MINE, befor: "media/a.jpg" } }), /^compare takes no param befor: its params are \{ before: 'media\/<file>'/);
  refused(() => kitClip.plan("compare", { out: "c.mp4", cwd: ws, params: { before: "media/gone.jpg", after: "media/b.jpg" } }), /^param before: media\/gone\.jpg is not in .*material \(before: 'media\/<file>'\)$/);
  // (the recipe's demo picture, not in the caller's media)
  refused(() => kitClip.plan("compare", { out: "c.mp4", cwd: ws, params: { after: "media/b.jpg" } }), /^param before: media\/tower-day\.jpg .*give before yours, or null/);
  refused(() => kitClip.plan("compare", { out: "c.mov", cwd: ws, params: MINE }), /a clip is \.mp4/);
  refused(() => kitClip.plan("compare", { out: "c.mp4", alpha: true, cwd: ws, params: MINE }), /--alpha writes a \.mov .* or a \.webm/);
  refused(() => kitClip.plan("compare", { out: "c.mp4", frame: "1:1", cwd: ws, params: MINE }), /--frame 1:1: one of 9:16/);
  refused(() => kitClip.plan("compare", { out: "c.mp4", frame: "701x500", cwd: ws, params: MINE }), /or an element.s box <W>x<H> px \(each side even/);
  assert.equal(kitClip.plan("count", { out: "c.webm", alpha: true, frame: "700x500", cwd: ws, params: NO_MEDIA }).frame, "700x500");
  // (a kit whose scene an alpha render found drawing its own ground: bench/plates/alpha.json)
  const opaque = kits.catalog("9:16").find((k) => !kits.isPage(k.id) && kits.recipeOf(k.id)?.kit && kitClip.alphaOf(k.example) === "opaque");
  if (opaque) refused(() => kitClip.plan(opaque.id, { out: "c.mov", alpha: true, cwd: ws, media: path.join(__dirname, "..", "bench", "plates", "media") }), new RegExp(`^${opaque.id} is opaque-only: its scene ${opaque.example} draws its own ground`));
  const faceless = workspace({ ...STYLE, faces: {} });
  refused(() => kitClip.plan("compare", { out: "c.mp4", cwd: faceless, params: MINE }), /^the brand style has no a face with its file .*style\.json\): a kit clip is drawn in the brand's colours and faces only/);
  refused(() => kitClip.plan("compare", { out: "c.mp4", cwd: ws, brand: "other.json", params: MINE }), /the brand style .*other\.json does not read \(no such file\)/);
});

test("argsOf: the command line as plan's options, --params a file or inline JSON", () => {
  const ws = workspace();
  fs.writeFileSync(path.join(ws, "p.json"), JSON.stringify(MINE));
  assert.deepEqual(kitClip.argsOf(["compare", "--out", "c.mov", "--params", "p.json", "--at", "3", "--alpha"], ws), { id: "compare", out: "c.mov", params: MINE, seconds: undefined, frame: undefined, media: undefined, words: undefined, at: 3, brand: undefined, alpha: true });
  assert.deepEqual(kitClip.argsOf(["--params", '{"line":"x"}', "compare"], ws).params, { line: "x" });
  assert.throws(() => kitClip.argsOf(["compare", "--params", "{nope"], ws), (e) => e.refused && /--params is neither a JSON file nor inline JSON/.test(e.message));
});

test("kit: RECIPE-KEPT counts the recipe params a clip draws as they came (its media and its id's variant left out), whole frame without --alpha or a box", () => {
  const recipe = kits.recipeOf("uispace-lit").params, variant = Object.keys(kits.variantOf("uispace-lit"));
  const free = Object.keys(recipe).filter((k) => !variant.includes(k) && !kitClip.mediaRefs({ [k]: recipe[k] }).length);
  assert.ok(free.length >= 2, "the recipe has params of its own to change");
  const changed = Object.fromEntries(free.slice(1).map((k) => [k, typeof recipe[k] === "number" ? recipe[k] + 1 : "changed"]));
  const line = kitClip.keptLine(["uispace-lit", "--out", "public/media/c.mp4", "--params", JSON.stringify(changed)], TMP_ROOT);
  assert.equal(line, `RECIPE-KEPT uispace-lit (c.mp4): 1 of ${free.length} recipe params as they came (${free[0]}), whole frame`);
  assert.doesNotMatch(kitClip.keptLine(["uispace-lit", "--out", "c.webm", "--alpha", "--params", JSON.stringify(changed)], TMP_ROOT), /whole frame/);
  assert.equal(kitClip.keptLine(["uispace-lit", "--out", "c.mp4", "--params", JSON.stringify(Object.fromEntries(free.map((k) => [k, null])))], TMP_ROOT), "", "every param changed (null removes one)");
  assert.equal(kitClip.keptLine(["no-such-kit", "--out", "c.mp4"], TMP_ROOT), "");
});
