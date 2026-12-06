// The look starter (lib/util/hf-kit: hfkit.js, hfkit.css, look.css, beat.html): the film's colour roles from any brand
// palette (lib/brandKit.js filmRoles, tokens), and a page built on the starter (rack focus, lit type, the word captions in
// the one band) rendered as a still through the HyperFrames gate.
require("./_env");
const test = require("node:test");
const assert = require("node:assert/strict");
const fs = require("node:fs");
const path = require("node:path");
const { TMP_ROOT } = require("./_env");
const brandKit = require("../lib/brandKit");
const { deltaE } = require("../lib/finish");

const rgb = (h) => { const n = parseInt(h.slice(1), 16); return [n >> 16, (n >> 8) & 255, n & 255]; };
const near = (a, b, d = 10) => assert.ok(deltaE(rgb(a), rgb(b)) <= d, `${a} is near ${b}`);
const lum = (h) => rgb(h).reduce((s, v, i) => s + v * [0.2126, 0.7152, 0.0722][i], 0) / 255;
// (the owner's purple on near-black, take 6's film.css worked example; and a light site: cream, forest ink, orange)
const DARK = { palette: [{ hex: "#0A0A0A", role: "ground" }, { hex: "#FAFAFA", role: "ink" }, { hex: "#7C3AED", role: "accent" }] };
const LIGHT = { palette: [{ hex: "#F3EBDC", role: "ground" }, { hex: "#1F3B2D", role: "ink" }, { hex: "#E8641B", role: "accent" }] };

test("film roles from a dark palette: take 6's ground, deep and lavender ramp", () => {
  const r = brandKit.filmRoles(DARK);
  assert.equal(r.ground, "#0A0A0A");
  assert.equal(r.ground, r.ink);
  assert.ok(lum(r.page) > 0.85, "the page is the light tone");
  near(r.deep, "#1E0A3C");
  ["#A78BFA", "#C4B5FD", "#EDE9FE"].forEach((h, i) => near(r.tint[i], h));
  assert.ok(lum(r.tint[0]) < lum(r.tint[1]) && lum(r.tint[1]) < lum(r.tint[2]), "the ramp climbs to pale");
  assert.equal(r.accent, "#7C3AED");
  assert.match(r.grade, /contrast\(.*saturate\(/);
});

test("film roles from a light palette: a light home ground, its ink dark, the page the other tone, deep still dark", () => {
  const r = brandKit.filmRoles(LIGHT);
  assert.ok(lum(r.ground) > 0.8 && r.ground === r.bone, "a light site's films open on its light ground");
  assert.ok(lum(r.ink) < 0.3 && r.page === r.ink, "ink on the ground is dark; the page is the opposite tone");
  assert.ok(lum(r.deep) < 0.16, "deep is the accent shaded near black");
  assert.ok(r.tint.every((t) => deltaE(rgb(t), rgb("#E8641B")) < deltaE(rgb(t), rgb("#7C3AED"))), "the ramp is the accent's own");
  assert.equal(brandKit.filmRoles({ palette: [{ hex: "#F3EBDC", role: "ground" }] }), null, "no accent: no roles");
});

test("brand tokens writes the film roles (no raw palette line beside them), the cast and the faces", () => {
  const ws = fs.mkdtempSync(path.join(TMP_ROOT, "look-tokens-"));
  fs.mkdirSync(path.join(ws, "fonts"));
  fs.copyFileSync(path.join(__dirname, "../engine/fonts/SchibstedGrotesk-700.ttf"), path.join(ws, "fonts/SchibstedGrotesk-700.ttf"));
  const kit = { ...LIGHT, faces: { text: { family: "Schibsted Grotesk", file: "fonts/SchibstedGrotesk-700.ttf", weight: 700 } }, logo: {}, shots: [], files: [] };
  const css = fs.readFileSync(brandKit.tokens(kit, ws, path.join(ws, "out"))[0], "utf8"), r = brandKit.filmRoles(kit);
  for (const [k, v] of Object.entries({ ground: r.ground, page: r.page, deep: r.deep, ink: r.ink, bone: r.bone, "tint-1": r.tint[0], "tint-3": r.tint[2], accent: r.accent }))
    assert.match(css, new RegExp(`^  --${k}: ${v};$`, "m"), k);
  assert.equal((css.match(/^ {2}--ink: /gm) || []).length, 1, "--ink once: the dark tone, never the site's raw text colour");
  assert.match(css, /^ {2}--grade: contrast\(1\.05\) saturate\(\.92\);$/m);
  assert.match(css, /--type-label: "Schibsted Grotesk";/);
});

test("the owner's channel brand (take 6's faces: Schibsted Grotesk text, Noto Serif Display turn line) gives roles and both faces in brand tokens", () => {
  const ws = fs.mkdtempSync(path.join(TMP_ROOT, "look-own-"));
  fs.mkdirSync(path.join(ws, "fonts"));
  for (const f of ["SchibstedGrotesk-700.ttf", "NotoSerifDisplay-VF.ttf"]) fs.copyFileSync(path.join(__dirname, "../engine/fonts", f), path.join(ws, "fonts", f));
  const kit = { palette: [{ hex: "#7C3AED", role: "accent" }, { hex: "#0A0A0A", role: "ground" }, { hex: "#FAFAFA", role: "ink" }], logo: {}, shots: [], files: [],
    faces: { text: { family: "Schibsted Grotesk", file: "fonts/SchibstedGrotesk-700.ttf", weight: 700 }, display: { family: "Noto Serif Display", file: "fonts/NotoSerifDisplay-VF.ttf", weight: 800 } } };
  const css = fs.readFileSync(brandKit.tokens(kit, ws, path.join(ws, "out"))[0], "utf8");
  assert.match(css, /^ {2}--accent: #7C3AED;$/mi);
  assert.match(css, /--font-text: "Schibsted Grotesk";/);
  assert.match(css, /--font-display: "Noto Serif Display";/);
  assert.ok(fs.existsSync(path.join(ws, "out/fonts/NotoSerifDisplay-VF.ttf")));
});

test("a cut-out rests by its alpha (hf-cut): drop-shadows by the film's one --cast-x / --cast-y, never a box-shadow; a graded cut-out keeps its grade", () => {
  const css = fs.readFileSync(path.join(__dirname, "../lib/util/hf-kit/hfkit.css"), "utf8");
  const rule = (sel) => new RegExp(`^${sel.replace(/\./g, "\\.")} \\{([^}]*)\\}`, "m").exec(css)?.[1] || "";
  const cut = rule(".hf-cut");
  assert.match(cut, /drop-shadow\(var\(--cast-x\) var\(--cast-y\)/);
  assert.doesNotMatch(cut, /box-shadow/);
  assert.match(rule(".hf-cut.hf-mat"), /filter: var\(--grade\) var\(--cut-shadow\)/);
  for (const tone of [/:root, \.ink, \.deep[^{]*\{[^}]*--contact:/, /\.paper, \.accent[^{]*\{[^}]*--contact:/]) assert.match(css, tone);
});

const hf = require("../lib/util/hfguard");
const ENGINE_FONTS = path.join(__dirname, "../engine/fonts");
const needs = { skip: !fs.existsSync(hf.HF_BIN) && "needs the hyperframes package (npm install)", timeout: 600000 };

/** A workspace with the starter's beat as hf/b1, its timeline (4 s, three shots), the brand's tokens (palette `pal`) and the baked data. */
function starterWorkspace(pal = DARK, post) {
  const ws = fs.mkdtempSync(path.join(TMP_ROOT, "look-still-")), kit = path.join(__dirname, "../lib/util/hf-kit");
  const said = [["the", 0.1, 0.25], ["said", 0.3, 0.55], ["phrase", 0.55, 0.95], ["comes", 1.0, 1.2], ["near.", 1.2, 1.5], ["Then", 1.7, 1.9], ["the", 1.9, 2.0], ["turn", 2.0, 2.3], ["lands.", 2.3, 2.7], ["Under", 2.9, 3.1], ["it,", 3.1, 3.3], ["the", 3.3, 3.4], ["captions", 3.4, 3.75], ["run.", 3.75, 3.95]];
  const timeline = { fps: 30, seconds: 4, beats: [{ id: "B1", start: 0, end: 4, frames: 120 }], lines: [{ id: "a", text: "the said phrase comes near. Then the turn lands. Under it, the captions run.", start: 0.1, end: 3.95 }],
    words: said.map(([w, start, end]) => ({ w, start, end, line: "a" })) };
  for (const d of ["timeline", "hf/b1", "out/beats/shared", "public/fonts", "brand/fonts"]) fs.mkdirSync(path.join(ws, d), { recursive: true });
  fs.writeFileSync(path.join(ws, "timeline/timeline.json"), JSON.stringify(timeline));
  fs.copyFileSync(path.join(kit, "beat.html"), path.join(ws, "hf/b1/index.html"));
  fs.copyFileSync(path.join(kit, "look.css"), path.join(ws, "out/beats/shared/look.css"));
  for (const f of ["MonaSans-VF.ttf", "Anybody-w620-900.ttf"]) fs.copyFileSync(path.join(ENGINE_FONTS, f), path.join(ws, "public/fonts", f));
  fs.copyFileSync(path.join(ENGINE_FONTS, "SchibstedGrotesk-700.ttf"), path.join(ws, "brand/fonts/SchibstedGrotesk-700.ttf"));
  if (post) for (const [f, body] of Object.entries(post)) { fs.mkdirSync(path.join(ws, "public/media/demo.dom"), { recursive: true }); fs.writeFileSync(path.join(ws, "public/media/demo.dom", f), body); }
  brandKit.tokens({ ...pal, faces: { text: { family: "Schibsted Grotesk", file: "fonts/SchibstedGrotesk-700.ttf", weight: 700 } }, logo: {}, shots: [], files: [] }, path.join(ws, "brand"), path.join(ws, "out/beats/shared"));
  require("../lib/film").bake(ws);
  return ws;
}

test("the starter's beat renders stills through the gate: rack focus, lit type and the captions, no refusal, no caption or rack read as a fault", needs, () => {
  const ws = starterWorkspace();
  const r = hf.run(["still", "b1", "--at", "1.4,2.6,3.8"], { workspace: ws });
  const dir = path.join(ws, "out/hf/b1"), stills = fs.existsSync(dir) ? fs.readdirSync(dir).filter((f) => /^frame-\d+-at-(1\.4|2\.6|3\.8)s\.png$/.test(f)) : [];
  if (process.env.LOOK_STILLS) for (const f of stills) fs.copyFileSync(path.join(dir, f), path.join(process.env.LOOK_STILLS, f));
  assert.equal(r.status, 0, r.out);
  assert.equal(stills.length, 3, fs.readdirSync(dir).join(", "));
  // (the band and the rack are by design: below the safe foot, words said, layered words)
  assert.doesNotMatch(r.out, /TEXT-CLIP|TEXT-CUT|SAME-WORDS|TEXT-OVER|TEXT-SAID|FAST-MOVE|DWELL|NO-CUES|CHECKS-SKIPPED|refused|Error/, r.out);
});

// A captured post's DOM shape (a card of role card, its CSS with frozen widths, a name cut to an ellipsis, a translate frozen without the centring it went with,
// a time row), in our own words: staged through film bake, HF.post and HF.rack on a light brand's ground.
const POST = {
  "components.json": JSON.stringify({ components: [{ role: "card", file: "card-1.html" }] }),
  "card-1.html": '<article class="c1"><div class="c2"><div class="c3"><div class="c4"></div><div class="c5"><span class="c6">A Small Maker</span><span class="c7">@maker</span></div></div>' +
    '<div class="c8">we shipped the small tool today. try talking with it here, it answers back</div><div class="c9">9:41 AM - Dec 1</div></div></article>',
  "style.css": ".c1{width:598px;background:#fff;border:1px solid #cfd9de;border-radius:16px;box-shadow:0 2px 8px #0003}.c2{padding:16px}.c3{display:flex;gap:12px;align-items:center}" +
    ".c4{width:48px;height:48px;border-radius:50%;background:#7a8;transform:translateX(-50%)}.c5{width:120px}" +
    ".c6{display:block;white-space:nowrap;overflow:hidden;text-overflow:ellipsis;font:700 17px Arial;color:#0f1419}.c7{font:400 15px Arial;color:#536471}" +
    ".c8{width:560px;font:400 23px/1.3 Arial;color:#0f1419;margin-top:12px}.c9{font:400 15px Arial;color:#536471;margin-top:12px}",
};
const POST_PAGE = `<!doctype html><html><head><meta charset="utf-8">
<link rel="stylesheet" href="vendor/hfkit.css"><link rel="stylesheet" href="shared/tokens.css"><link rel="stylesheet" href="shared/look.css">
</head><body><div id="root" data-composition-id="main" data-start="0" data-duration="4" data-width="1080" data-height="1920"><div id="s1"></div></div>
<script src="vendor/gsap.min.js"></script><script src="shared/data.js"></script><script src="vendor/hfkit.js"></script>
<script>
const { tl, T } = HF.film('B1');
HF.shot('#s1', 0, T, { ground: 'ground', cap: false });
HF.rack('#s1', 0, T, { el: HF.post('demo', { w: 400, zoom: 2 }), soft: '.c8', hide: ['.c9'], x: 90, y: 300 })
  .focus('try talking with it', 0.3, { x: 90, y: 1000, w: 800, size: 120, tone: true, mark: [1.0, 1.6] });
HF.done();
window.__timelines["main"] = tl;
</script></body></html>`;

test("a captured post staged by rack focus on a light brand: baked, sized, its chrome hidden, no refusal or fault read", needs, () => {
  const ws = starterWorkspace(LIGHT, POST);
  const said = ["we", "shipped", "the", "small", "tool", "today.", "try", "talking", "with", "it", "here,", "it", "answers", "back"].map((w, i) => ({ w, start: 0.1 + i * 0.25, end: 0.32 + i * 0.25, line: "a" }));
  fs.writeFileSync(path.join(ws, "timeline/timeline.json"), JSON.stringify({ fps: 30, seconds: 4, beats: [{ id: "B1", start: 0, end: 4, frames: 120 }], lines: [{ id: "a", text: said.map((w) => w.w).join(" "), start: 0.1, end: 3.6 }], words: said }));
  assert.deepEqual(require("../lib/film").bake(ws).posts, ["demo"]);
  fs.mkdirSync(path.join(ws, "hf/p1"));
  fs.writeFileSync(path.join(ws, "hf/p1/index.html"), POST_PAGE);
  const r = hf.run(["still", "p1", "--at", "0.2,2.2"], { workspace: ws });
  const dir = path.join(ws, "out/hf/p1");
  if (process.env.LOOK_STILLS && fs.existsSync(dir)) for (const f of fs.readdirSync(dir).filter((f) => f.endsWith(".png"))) fs.copyFileSync(path.join(dir, f), path.join(process.env.LOOK_STILLS, "post-" + f));
  assert.equal(r.status, 0, r.out);
  assert.doesNotMatch(r.out, /TEXT-CLIP|TEXT-CUT|SAME-WORDS|TEXT-OVER|TEXT-SAID|FAST-MOVE|DWELL|NO-CUES|CHECKS-SKIPPED|refused|Error/, r.out);
});
