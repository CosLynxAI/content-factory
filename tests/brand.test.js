// The brand kit: the WOFF/WOFF2 decoder, what the brand owns, the capture
// read from a frozen page (tests/fixtures/brand/coslynx.json: the live capture of coslynx.com), the roles cast
// to the engine, the files staged into a workspace, what an owner's own file becomes, and the doctor's rule. Nothing
// reaches the network or a browser: the page, its stylesheet and its font are the fixture's.
require("./_env");
const test = require("node:test");
const assert = require("node:assert/strict");
const fs = require("fs");
const path = require("path");
const { withConfig, TMP_ROOT } = require("./_env");
const brand = require("../lib/brand");
const brandKit = require("../lib/brandKit");
const woff = require("../lib/util/woff2");
const doctor = require("../lib/doctor");

const FIX = path.join(__dirname, "fixtures", "brand");
const tmp = (name) => { const d = fs.mkdtempSync(path.join(TMP_ROOT, `${name}-`)); return d; };
const EMPTY = { source: "", palette: [], faces: {}, logo: {}, shots: [], files: [] };
const KIT = {
  source: "https://example.com/",
  palette: [{ hex: "#7C3AED", role: "accent" }, { hex: "#0A0A0A", role: "ground" }, { hex: "#FAFAFA", role: "ink" }],
  faces: { text: { family: "Brand Sans", file: "brand/fonts/brand-sans-400.ttf", weight: 400, licence: "OFL-1.1" } },
  logo: { mark: "brand/logo-mark.svg" }, shots: [], files: [],
};

test("woff2: a WOFF and a WOFF2 (glyf and hmtx transformed, a composite glyph in it) come out as the TrueType they hold, whole-file checksum valid", () => {
  const ttf = fs.readFileSync(path.join(FIX, "mini.ttf"));
  const whole = (b) => { let s = 0; for (let i = 0; i < b.length; i += 4) s = (s + b.readUInt32BE(i)) >>> 0; return s; };
  for (const name of ["mini.woff", "mini.woff2"]) {
    const raw = fs.readFileSync(path.join(FIX, name));
    const out = woff.toSfnt(raw);
    assert.equal(out.readUInt32BE(0), 0x00010000, `${name}: TrueType`);
    // (the table directory: every table of the original is there, and head's checkSumAdjustment makes the file sum 0xB1B0AFBA)
    const tags = (b) => Array.from({ length: b.readUInt16BE(4) }, (_, i) => b.toString("latin1", 12 + 16 * i, 16 + 16 * i)).sort();
    assert.deepEqual(tags(out), tags(ttf), name);
    const padded = Buffer.concat([out, Buffer.alloc((4 - (out.length % 4)) % 4)]);
    assert.equal(whole(padded), 0xb1b0afba, `${name}: the file's checksum`);
    const file = path.join(tmp("woff"), "x.ttf");
    fs.writeFileSync(file, out);
    const info = require("../lib/util/sfnt").fontInfo(file);
    assert.equal(info.family, "Anton");
    assert.ok(info.has(0x41) && info.has(0xe9), `${name}: A and é (the composite) are in it`);
    assert.equal(info.weight, 400);
  }
  assert.ok(woff.isWoff2(fs.readFileSync(path.join(FIX, "mini.woff2"))) && !woff.isWoff2(ttf));
  assert.throws(() => woff.toSfnt(Buffer.from("not a font at all, only text")), /woff|font|not/i);
});

test("brand.owns: a kit face (any case and spacing), a colour within ΔE 6 of the palette, a file under brand/; a banned face the kit lacks, a far colour and a file elsewhere are not", () => {
  const dir = tmp("owns");
  withConfig({ "channel.brand": KIT }, () => {
    assert.equal(brand.owns({ face: "Brand Sans" }), true);
    assert.equal(brand.owns({ face: "brand-sans" }), true, "any case and spacing");
    assert.equal(brand.owns({ face: "Inter" }), false, "a face the kit does not hold is not owned, however plain");
    assert.equal(brand.owns({ face: "" }), false);
    assert.equal(brand.owns({ hex: "#7D3BEE" }), true, "within ΔE 6 of the accent");
    assert.equal(brand.owns({ hex: "#EDE3D1" }), false, "cream is nobody's but its maker's");
    assert.equal(brand.owns({ file: path.join(brand.dir(), "logo.svg") }), true);
    assert.equal(brand.owns({ file: path.join(dir, "logo.svg") }), false);
    assert.equal(brand.owns({}), false, "a call that asks of nothing owns nothing");
  });
  withConfig({ "channel.brand": EMPTY }, () => {
    assert.equal(brand.owns({ face: "Brand Sans", hex: "#7C3AED" }), false, "a channel with no kit owns nothing");
    assert.equal(brand.accent(), null);
  });
});

test("brand.kit reads a damaged part as empty; fileOf never leaves brand/; displayAddress drops the protocol and the slash, not a handle", () => {
  assert.deepEqual(brand.kit({ palette: "x", faces: [], logo: 3, shots: [1, "brand/a.png"], files: [{ file: "brand/g.pdf", kind: "guide" }, null], motion: 3, voice: "x", music: [], sonic: 4 }),
    { source: "", palette: [], faces: {}, logo: {}, shots: ["brand/a.png"], files: [{ file: "brand/g.pdf", kind: "guide" }], motion: {}, voice: { narrator: "", own: false, clone: { voiceId: "", consent: false }, local: "" }, music: { likes: [], bpm: null, avoid: [] }, sonic: "" });
  const base = tmp("fileof");
  assert.equal(brand.fileOf("brand/fonts/a.ttf", base), path.join(base, "fonts", "a.ttf"));
  assert.equal(brand.fileOf("brand/fonts/a.ttf", base.replace(/\\/g, "/")), path.join(base, "fonts", "a.ttf"), "a base written with forward slashes");
  assert.equal(brand.fileOf("brand/../../secret", base), null);
  assert.equal(brand.fileOf(path.join(base, "x"), base), null, "an absolute path is never a kit path");
  assert.equal(brand.displayAddress("https://coslynx.com/"), "coslynx.com");
  assert.equal(brand.displayAddress("https://www.example.com/shop/?a=1"), "www.example.com/shop/?a=1".replace("/?", "?").replace("shop/", "shop"), "no trailing slash on the path, www kept when the address writes it");
  assert.equal(brand.displayAddress("@brandname"), "@brandname");
  assert.equal(brand.displayAddress(""), "");
});

test("the capture of a page that ships a whole framework palette: the logo's own fill names the accent, the screenshot's colours back it, never the loudest Tailwind token", async () => {
  const raw = JSON.parse(fs.readFileSync(path.join(FIX, "coslynx.json"), "utf8"));
  const dir = path.join(tmp("capture"), "brand");
  const read = await brandKit.read(raw.url, {
    dir, look: false,
    browser: async () => ({ ...raw.page, shots: { desktop: path.join(FIX, "coslynx-hero.jpg"), mobile: null } }),
    text: async (u) => raw.texts[u] || "",
    get: async (u) => Buffer.from(raw.files[u], "base64"),
  });
  const { kit } = read;
  assert.deepEqual(kit.palette, [{ hex: "#7C3AED", role: "accent" }, { hex: "#0A0A0A", role: "ground" }, { hex: "#FAFAFA", role: "ink" }], "purple on near-black, not the amber 400 of the Tailwind tokens");
  assert.equal(kit.faces.text.family, "Inter");
  assert.equal(kit.faces.text.licence, "OFL-1.1", "read from the font's own name table");
  assert.equal(kit.faces.display.weight, 600, "the h1's weight on the same variable file");
  assert.notEqual(kit.faces.display.family, kit.faces.text.family, "one file at two weights is two keys");
  assert.equal(kit.logo.mark, "brand/logo-mark.svg");
  assert.ok(fs.existsSync(brand.fileOf(kit.faces.text.file, dir)) && fs.existsSync(brand.fileOf(kit.logo.mark, dir)), "the files are in brand/");
  assert.equal(require("../lib/util/sfnt").fontInfo(brand.fileOf(kit.faces.text.file, dir)).family, "Inter", "the WOFF2 on the page is TrueType on disk");
  assert.ok(read.notes.some((n) => /SFMono-Regular/.test(n)), "a system face is said, for the owner to send");
  assert.deepEqual(doctor.configProblems({ ...structuredClone(require("../config")), channel: { ...structuredClone(require("../config")).channel, brand: kit } }).filter((p) => /brand/.test(p.path) && p.level === "FAIL"), [], "the doctor takes the kit it was handed");
});

test("the look's reply may only name colours the page holds (within ΔE 6), each role once; a reply that names none keeps the code's roles", () => {
  const base = [{ hex: "#7C3AED", role: "accent" }, { hex: "#0A0A0A", role: "ground" }];
  const held = [{ hex: "#7C3AED", from: "--brand" }, { hex: "#0A0A0A", from: "computed ground" }, { hex: "#FAFAFA", from: "--fg" }];
  const got = brandKit.lookOf({ palette: [{ hex: "#7d3bee", role: "accent" }, { hex: "#FF00FF", role: "accent-alt" }, { hex: "#FAFAFA", role: "ink" }, { hex: "#FAFAFA", role: "ink" }] }, held, base);
  assert.deepEqual(got.map((p) => [p.hex, p.role]), [["#7C3AED", "accent"], ["#FAFAFA", "ink"]], "an invented colour goes, a repeated role goes");
  assert.deepEqual(brandKit.lookOf({ palette: [{ hex: "#FF00FF", role: "accent" }] }, held, base), base);
  assert.deepEqual(brandKit.lookOf(null, held, base), base);
  assert.deepEqual(brandKit.lookOf({ palette: [{ hex: "#7C3AED", role: "primary" }, { hex: "#FAFAFA", role: "ink" }] }, held, base), base, "no accent in the reply while the code found one: the code's roles stand");
  assert.deepEqual(brandKit.lookOf({ palette: [{ hex: "#7C3AED", role: "accent" }] }, [held[0]], [{ hex: "#7C3AED", role: "ground" }]).map((p) => p.role), ["accent"], "a one-colour kit takes its one valid role");
});

test("the engine's roles and faces are cast from the kit, and the files are staged in the workspace: faces, logos, EXTRA_FONTS", () => {
  const ws = tmp("stage");
  const bdir = tmp("stagebrand");
  const was = process.env.FACTORY_BRAND_DIR;
  fs.mkdirSync(path.join(bdir, "fonts"), { recursive: true });
  fs.copyFileSync(path.join(FIX, "mini.ttf"), path.join(bdir, "fonts", "brand-sans-400.ttf"));
  fs.writeFileSync(path.join(bdir, "logo-mark.svg"), '<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 4 4"><rect width="4" height="4"/></svg>');
  process.env.FACTORY_BRAND_DIR = bdir;
  try {
    const staged = brandKit.stage(KIT, ws);
    assert.equal(staged.roles.signal, "#7C3AED");
    assert.equal(staged.roles.ink, "#0A0A0A");
    assert.deepEqual(staged.fonts, [{ family: "Brand Sans", file: "brand/brand-sans-400.ttf", weight: 400 }]);
    assert.deepEqual(staged.type, { claim: "Brand Sans", label: "Brand Sans" }, "TYPE.claim and TYPE.label are the brand's text face");
    assert.ok(fs.existsSync(path.join(ws, "public/fonts/brand/brand-sans-400.ttf")));
    assert.deepEqual(JSON.parse(fs.readFileSync(path.join(ws, "public/fonts/brand/faces.json"), "utf8")), [{ family: "Brand Sans", file: "brand-sans-400.ttf", weight: 400 }]);
    assert.ok(fs.existsSync(path.join(ws, "public/media/brand/logo-mark.svg")), "the logo is placed as it is, in the media folder");
    assert.deepEqual(brandKit.stage(null, tmp("nostage")), { roles: null, fonts: [], type: null });
    // (castFonts writes the list the engine loads: look.ts' EXTRA_FONTS, one line)
    const look = path.join(ws, "look.ts");
    fs.writeFileSync(look, "export const EXTRA_FONTS: { family: string; file: string; features?: string; weight?: number }[] = [];\n");
    require("../lib/filmEngine").castFonts(look, staged.fonts);
    assert.equal(fs.readFileSync(look, "utf8"), `export const EXTRA_FONTS: { family: string; file: string; features?: string; weight?: number }[] = ${JSON.stringify(staged.fonts)};\n`);
    assert.throws(() => require("../lib/filmEngine").castFonts(look, []), /no empty EXTRA_FONTS/, "listed twice is a file that was not the seed's");
  } finally {
    if (was === undefined) delete process.env.FACTORY_BRAND_DIR; else process.env.FACTORY_BRAND_DIR = was;
  }
});

test("an owner's own file is routed by its bytes: a font a face, an SVG (scripts out) the logo, a PNG a picture, a PDF a guide, a Lottie an animation, a USDZ and a CAD file (through FreeCAD) a model; a stranger is refused", () => {
  const dir = tmp("upload");
  const send = (file, o) => brandKit.upload(file, { kit: structuredClone(EMPTY), dir, ...o });
  const a = send(path.join(FIX, "mini.woff2"), { name: "Brand-Display.woff2", key: "display" });
  assert.deepEqual([a.kit.faces.display.family, a.kit.faces.display.licence], ["Anton", "OFL-1.1"]);
  assert.ok(fs.existsSync(brand.fileOf(a.kit.faces.display.file, dir)), "a WOFF2 sent is TrueType in brand/fonts");
  assert.deepEqual(Object.keys(send(path.join(FIX, "mini.ttf"), { name: "x.ttf" }).kit.faces), ["display"], "a font with no slot takes the first free face");
  assert.deepEqual(Object.keys(send(path.join(FIX, "mini.ttf"), { name: "x.ttf", kit: { ...EMPTY, faces: { display: KIT.faces.text } } }).kit.faces), ["display", "text"]);
  assert.throws(() => send(path.join(FIX, "mini.ttf"), { name: "x.ttf", kit: { ...EMPTY, faces: { display: KIT.faces.text, text: KIT.faces.text, mono: KIT.faces.text } } }), /three faces already/);
  fs.writeFileSync(path.join(dir, "in.svg"), '<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 8 8"><script>alert(1)</script><rect width="8" height="8" onclick="x()"/><image href="https://evil.example/x.png"/></svg>');
  const s = send(path.join(dir, "in.svg"), { name: "in.svg", key: "onDark" });
  assert.equal(s.kit.logo.onDark, "brand/logo-onDark.svg");
  assert.doesNotMatch(fs.readFileSync(brand.fileOf(s.kit.logo.onDark, dir), "utf8"), /script|onclick|evil/, "nothing in it runs or reaches off the file");
  const png = Buffer.from("iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mNkYPhfDwAChwGA60e6kgAAAABJRU5ErkJggg==", "base64");
  fs.writeFileSync(path.join(dir, "p.png"), png);
  assert.deepEqual(send(path.join(dir, "p.png"), { name: "Hero Shot.png" }).kit.shots, ["brand/hero-shot.png"], "a picture with no logo slot is a brand picture, named in plain characters");
  fs.writeFileSync(path.join(dir, "g.pdf"), "%PDF-1.4 brand guide");
  assert.deepEqual(send(path.join(dir, "g.pdf"), { name: "Guide.pdf" }).kit.files.map((f) => f.kind), ["guide"]);
  fs.writeFileSync(path.join(dir, "l.json"), JSON.stringify({ v: "5.7", layers: [] }));
  assert.deepEqual(send(path.join(dir, "l.json"), { name: "Loader.json" }).kit.files.map((f) => f.kind), ["lottie"]);
  // (a USDZ is a zip the engine loads as it is; a file only named .usdz is not one)
  fs.writeFileSync(path.join(dir, "m.usdz"), Buffer.concat([Buffer.from("PK\x03\x04"), Buffer.alloc(60)]));
  assert.deepEqual(send(path.join(dir, "m.usdz"), { name: "Product.usdz" }).kit.files.map((f) => [f.kind, f.file]), [["model", "brand/product.usdz"]]);
  fs.writeFileSync(path.join(dir, "x.bin"), "nothing the factory reads, plain text");
  assert.throws(() => send(path.join(dir, "x.bin"), { name: "model.usdz" }), /not one the factory reads/);
  // a CAD file: made a GLB by FreeCAD (here a stand-in program that writes one) or, with no FreeCAD, refused asking for a GLB
  fs.writeFileSync(path.join(dir, "p.step"), "ISO-10303-21;");
  assert.throws(() => send(path.join(dir, "p.step"), { name: "Part.step", freecad: null }), /FreeCAD, which this computer does not have: export it as GLB/);
  const fake = path.join(dir, "fake-freecad.js");
  // (a GLB: its header, then its JSON chunk; one mesh, or none as FreeCAD wrote before it tessellated: CF_FAKE_EMPTY)
  fs.writeFileSync(fake, `const json = Buffer.from(JSON.stringify({ asset: { version: "2.0" }, meshes: process.env.CF_FAKE_EMPTY ? [] : [{ primitives: [] }] }).padEnd(64));
const head = Buffer.alloc(20); head.writeUInt32LE(0x46546c67, 0); head.writeUInt32LE(2, 4); head.writeUInt32LE(20 + json.length, 8); head.writeUInt32LE(json.length, 12); head.writeUInt32LE(0x4e4f534a, 16);
require("fs").writeFileSync(process.env.CF_CAD_OUT, Buffer.concat([head, json]));`);
  fs.writeFileSync(path.join(dir, "fc.cmd"), `@"${process.execPath}" "${fake}" %*\r\n`);
  fs.writeFileSync(path.join(dir, "fc.sh"), `#!/bin/sh\nexec "${process.execPath}" "${fake}" "$@"\n`, { mode: 0o755 });
  const cad = send(path.join(dir, "p.step"), { name: "Part.step", freecad: process.platform === "win32" ? path.join(dir, "fc.cmd") : path.join(dir, "fc.sh") });
  assert.deepEqual(cad.kit.files.map((f) => [f.kind, f.file]), [["model", "brand/part.glb"]]);
  assert.equal(fs.readFileSync(brand.fileOf("brand/part.glb", dir)).subarray(0, 4).toString(), "glTF", "the GLB FreeCAD wrote is the one kept");
  // a GLB with no mesh in it (an untessellated export) is refused, never kept as the product's model
  process.env.CF_FAKE_EMPTY = "1";
  try {
    assert.throws(() => send(path.join(dir, "p.step"), { name: "Part2.step", freecad: process.platform === "win32" ? path.join(dir, "fc.cmd") : path.join(dir, "fc.sh") }), /FreeCAD could not turn .+\.step into a model/);
  } finally {
    delete process.env.CF_FAKE_EMPTY;
  }
  assert.throws(() => send(path.join(dir, "x.bin"), { name: "x.bin" }), /not one the factory reads/);
  // (the kit with all of that in it passes the doctor's rule)
  assert.equal(doctor.configProblems({ ...structuredClone(require("../config")), channel: { ...structuredClone(require("../config")).channel, brand: send(path.join(FIX, "mini.ttf"), { name: "x.ttf" }).kit } }).filter((p) => p.level === "FAIL" && /brand/.test(p.path)).length, 0);
});

test("the doctor's rule for the kit: a colour that is no colour, a face with a quote in it, a file that leaves brand/, an unknown part, a role twice; a missing file is a WARN naming where", () => {
  const rule = (b) => doctor.configProblems({ ...structuredClone(require("../config")), channel: { ...structuredClone(require("../config")).channel, brand: b } }).filter((p) => /^channel\.brand/.test(p.path));
  assert.deepEqual(rule(KIT).map((p) => p.level), ["WARN", "WARN"], "its font and logo are not in brand/ here");
  assert.match(rule(KIT)[0].problem, /not in brand\/ beside channel\.json/);
  assert.equal(rule({ ...EMPTY, palette: [{ hex: "lime", role: "accent" }] })[0].level, "FAIL");
  assert.equal(rule({ ...EMPTY, palette: [{ hex: "#000000", role: "accent" }, { hex: "#111111", role: "accent" }] })[0].level, "FAIL");
  assert.equal(rule({ ...EMPTY, faces: { text: { family: 'A"B', file: "brand/f.ttf" } } })[0].level, "FAIL");
  assert.equal(rule({ ...EMPTY, logo: { full: "brand/../../x.svg" } })[0].level, "FAIL");
  assert.equal(rule({ ...EMPTY, extra: 1 })[0].level, "FAIL");
  assert.deepEqual(rule(EMPTY), []);
});

test("make.js hands a make on this copy's own channel the owner's brand/ to carry beside its channel.json", async () => {
  const make = require("../lib/make");
  const r = make.requestOf(make.rawOf(["--make", "x"]));
  const base = await make.baseOf(r, make.dirOf(r), { newChannel: () => assert.fail("this copy has a channel") });
  assert.equal(base.brandFrom, brand.dir(), "an own make carries this copy's brand/");
});

test("a brand's own face is never banned: a beat sets type in a face the library bans when the kit is that brand's, and not otherwise; a caption plan may name it", () => {
  const hfguard = require("../lib/util/hfguard");
  const ws = tmp("ws");
  fs.mkdirSync(path.join(ws, "hf/b"), { recursive: true });
  fs.writeFileSync(path.join(ws, "hf/b/index.html"), `<html><head><style>h1 { font-family: "Inter"; }</style></head><body><h1>hi</h1></body></html>`);
  assert.match(hfguard.checkBeat(ws, "b").warnings.join("\n"), /Inter/, "Inter is a banned face for any other channel");
  fs.mkdirSync(path.join(ws, "public/fonts/brand"), { recursive: true });
  fs.copyFileSync(path.join(FIX, "mini.ttf"), path.join(ws, "public/fonts/brand/inter-400.ttf"));
  fs.writeFileSync(path.join(ws, "public/fonts/brand/faces.json"), JSON.stringify([{ family: "Inter", file: "inter-400.ttf", weight: 400 }]));
  assert.deepEqual(hfguard.checkBeat(ws, "b").warnings, [], "the brand's own Inter is the brand's voice");
  assert.deepEqual(hfguard.brandFaces(ws).map((f) => f.family), ["Inter"]);

  const dir = tmp("brand");
  fs.mkdirSync(path.join(dir, "fonts"));
  fs.copyFileSync(path.join(FIX, "mini.ttf"), path.join(dir, "fonts/brand-sans-400.ttf"));
  const captions = require("../lib/captions");
  const own = { ...KIT, faces: { text: { family: "Brand Sans", file: "brand/fonts/brand-sans-400.ttf", weight: 400, licence: "OFL-1.1" } } };
  const was = process.env.FACTORY_BRAND_DIR;
  process.env.FACTORY_BRAND_DIR = dir;
  try {
    withConfig({ "channel.brand": own }, () => {
      assert.equal(captions.defaultsOf({ fonts: [] }).face, "Brand Sans", "the brand's text face leads the captions");
      assert.equal(captions.defaultsOf({ fonts: [] }).accent, "#7C3AED", "and its accent");
      assert.equal(captions.planOf({ face: "Brand Sans" }).problems?.length ?? 0, 0, "a plan may name the brand's face");
    });
    withConfig({ "channel.brand": EMPTY }, () => assert.notEqual(captions.defaultsOf({ fonts: [] }).face, "Brand Sans"));
  } finally { if (was === undefined) delete process.env.FACTORY_BRAND_DIR; else process.env.FACTORY_BRAND_DIR = was; }
});

test("a channel's grounds are its world: the look rules never order a ground flip, kit or not", () => {
  const { variety } = require("../lib/lookprint");
  const dark = [{ ground: "dark" }, { ground: "dark" }, { ground: "dark" }];
  for (const b of [EMPTY, KIT]) withConfig({ "channel.brand": b }, () => assert.doesNotMatch(variety(dark).join("\n"), /mostly paper|ground/));
});
