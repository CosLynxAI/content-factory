// The brand's own hand-over: a PDF guide read for its words (lib/util/pdfText.js, no PDF library), a Figma file read
// through the REST API with the buyer's own token (lib/figma.js), and a clip with alpha cut to PNG frames. The PDFs are built
// here byte by byte for each case, and the real Content Factory guide (docs/guide, 71 pages, a Chrome export) is read whole;
// the Figma API is a stand-in server on this machine, serving the documented schema; the alpha clips are made by ffmpeg from a real
// logo. Real Figma files recorded from the live API (~/cf-proof/figma-real) are read too when they are on this machine.
require("./_env");
const test = require("node:test");
const assert = require("node:assert/strict");
const fs = require("fs");
const os = require("os");
const path = require("path");
const http = require("http");
const zlib = require("zlib");
const { spawnSync } = require("child_process");
const sharp = require("sharp");
const { TMP_ROOT } = require("./_env");
const { pdfText } = require("../lib/util/pdfText");
const brand = require("../lib/brand");
const brandKit = require("../lib/brandKit");
const figma = require("../lib/figma");
const ffguard = require("../lib/util/ffguard");
const doctor = require("../lib/doctor");

const tmp = (name) => fs.mkdtempSync(path.join(TMP_ROOT, `${name}-`));
const EMPTY = { source: "", palette: [], faces: {}, logo: {}, shots: [], files: [] };
const squash = (s) => s.normalize("NFKC").toLowerCase().replace(/[^\p{L}\p{N}]/gu, "");
const kitProblems = (kit) => doctor.configProblems({ ...structuredClone(require("../config")), channel: { ...structuredClone(require("../config")).channel, brand: kit } }).filter((p) => p.level === "FAIL" && /^channel\.brand/.test(p.path));

// ---- a PDF made here -------------------------------------------------------------------------------------------------

const obj = (n, body) => `${n} 0 obj\n${body}\nendobj\n`;
const stream = (n, dict, data) => `${n} 0 obj\n<< ${dict} /Length ${Buffer.byteLength(data, "latin1")} >>\nstream\n${data}\nendstream\nendobj\n`;
/** A one-page PDF: `content` is the page's content stream, `extra` more objects, `page` more entries of the page, `fonts` the page's font entries (F1 is Helvetica, 5 0 R). */
const pdf = (content, { extra = "", page = "", trailer = "", fonts = "/F1 5 0 R" } = {}) => Buffer.from(
  `%PDF-1.7\n${obj(1, "<< /Type /Catalog /Pages 2 0 R >>")}${obj(2, "<< /Type /Pages /Kids [3 0 R] /Count 1 >>")}`
  + obj(3, `<< /Type /Page /Parent 2 0 R /MediaBox [0 0 600 800] /Resources << /Font << ${fonts} >> /ExtGState << /G1 << /SMask << /Type /Mask /S /Alpha /G 8 0 R >> >> >> >> /Contents 4 0 R ${page} >>`)
  + stream(4, "", content) + obj(5, "<< /Type /Font /Subtype /Type1 /BaseFont /Helvetica /Encoding /WinAnsiEncoding >>") + extra
  + `trailer\n<< /Root 1 0 R ${trailer} >>\n%%EOF\n`, "latin1");

test("pdfText reads the text operators as the format says: lines where the pen moves down, a space where it jumps past a word's gap, escapes, ligatures", () => {
  const text = pdfText(pdf("BT /F1 12 Tf 72 700 Td (Primary \\(brand\\) colour) Tj 0 -14 Td [(Hel) -20 (lo) -300 (World)] TJ 0 -14 Td (Caf\\351 \\251) Tj 14 TL T* (next) Tj ET BT /F1 12 Tf 72 600 Td (Left) Tj 80 0 Td (Right) Tj ET")).text;
  assert.deepEqual(text.split("\n"), ["Primary (brand) colour", "Hello World", "Café ©", "next", "Left Right"]);
  assert.equal(pdfText(pdf("BT /F1 12 Tf 72 700 Td (e\\256) Tj ET")).text, "e®");
});

test("pdfText: a flate stream, objects packed in an object stream, the last definition of an object (an incremental update) and text drawn twice in one place", () => {
  const packed = [`<< /Type /Pages /Kids [3 0 R] /Count 1 >>`, `<< /Type /Page /Parent 2 0 R /MediaBox [0 0 600 800] /Resources << /Font << /F1 5 0 R >> >> /Contents 4 0 R >>`, `<< /Type /Font /Subtype /Type1 /BaseFont /Helvetica >>`];
  const head = `2 0 3 ${packed[0].length + 1} 5 ${packed[0].length + packed[1].length + 2} `;
  const objstm = Buffer.from(head + packed.join("\n"), "latin1");
  const flate = zlib.deflateSync(Buffer.from("BT /F1 12 Tf 72 700 Td (old text) Tj ET", "latin1"));
  const body = Buffer.concat([
    Buffer.from(`%PDF-1.5\n${obj(1, "<< /Type /Catalog /Pages 2 0 R >>")}`, "latin1"),
    Buffer.from(`6 0 obj\n<< /Type /ObjStm /N 3 /First ${head.length} /Filter /FlateDecode /Length ${zlib.deflateSync(objstm).length} >>\nstream\n`, "latin1"), zlib.deflateSync(objstm), Buffer.from("\nendstream\nendobj\n", "latin1"),
    Buffer.from(`4 0 obj\n<< /Filter /FlateDecode /Length ${flate.length} >>\nstream\n`, "latin1"), flate, Buffer.from("\nendstream\nendobj\n", "latin1"),
    // the same object again, further on: an update replaces the first
    Buffer.from(stream(4, "", "BT /F1 12 Tf 72 700 Td (new text) Tj 0 0 Td (new text) Tj ET BT /F1 12 Tf 72 700 Td (new text) Tj ET") + "trailer\n<< /Root 1 0 R >>\n", "latin1"),
  ]);
  const r = pdfText(body);
  assert.equal(r.pages, 1);
  assert.equal(r.text, "new text", "the packed page tree is read, the later definition wins, and a string drawn again where it already is (a shadow) is read once");
});

test("pdfText: a composite font's ToUnicode map (a ligature read as its letters), widths from /W, Type3 widths from the font matrix", () => {
  const cmap = "/CIDInit /ProcSet findresource begin 12 dict begin begincmap\n1 begincodespacerange <0000> <FFFF> endcodespacerange\n3 beginbfchar <0001> <0042> <0002> <0072> <0003> <FB01> endbfchar\n1 beginbfrange <0010> <0012> <0061> endbfrange\nendcmap end end";
  const extra = stream(6, "", cmap)
    + obj(7, "<< /Type /Font /Subtype /Type0 /BaseFont /X /Encoding /Identity-H /DescendantFonts [<< /Type /Font /Subtype /CIDFontType2 /DW 500 /W [1 [600 500 400] 16 18 300] >>] /ToUnicode 6 0 R >>")
    + obj(9, "<< /Type /Font /Subtype /Type3 /FontMatrix [1 0 0 1 0 0] /FirstChar 65 /LastChar 66 /Widths [0.6 0.6] /CharProcs << >> /Encoding << /Type /Encoding /Differences [65 /A /B] >> >>")
    + stream(8, "/Type /XObject /Subtype /Form /BBox [0 0 600 800] /Resources << /Font << /F1 5 0 R >> >>", "BT /F1 12 Tf 72 500 Td (shaped) Tj ET");
  const content = "BT /F7 12 Tf 72 700 Td <00010002000300100011> Tj ET BT /F9 10 Tf 72 650 Td (AB) Tj 12 0 Td (AB) Tj ET /G1 gs";
  const r = pdfText(pdf(content, { extra, fonts: "/F1 5 0 R /F7 7 0 R /F9 9 0 R" }));
  assert.deepEqual(r.text.split("\n"), ["Brfiab", "ABAB", "shaped"], "codes mapped to text, NFKC makes the ligature fi, the soft-mask form's text (a gradient fill's shape) is read, two Type3 glyphs set side by side stay one word");
});

test("pdfText: a form field's or a stamp's text, which lives in its annotation's appearance stream, is read", () => {
  const extra = obj(6, "<< /Type /Annot /Subtype /Widget /Rect [100 100 300 140] /AP << /N 7 0 R >> >>")
    + stream(7, "/Type /XObject /Subtype /Form /BBox [0 0 200 40] /Resources << /Font << /F1 5 0 R >> >>", "BT /F1 10 Tf 4 20 Td (Digitally signed by the owner) Tj ET");
  assert.equal(pdfText(pdf("BT /F1 12 Tf 72 700 Td (Order) Tj ET", { extra, page: "/Annots [6 0 R]" })).text, "Order\nDigitally signed by the owner");
});

test("pdfText refuses a protected PDF and anything that is not one, a scan has no words, and a stream that inflates into a bomb is dropped, not run", () => {
  assert.throws(() => pdfText(pdf("BT ET", { trailer: "/Encrypt 9 0 R" })), /protected PDF: send it unlocked/);
  assert.throws(() => pdfText(Buffer.from("PK\u0003\u0004 not a pdf")), /not a PDF/);
  assert.equal(pdfText(pdf("q 600 0 0 800 0 0 cm /Im0 Do Q")).text, "", "a page that is a picture has no text layer");
  const bomb = zlib.deflateSync(Buffer.alloc(150 * 1024 * 1024));
  const body = Buffer.concat([Buffer.from(`%PDF-1.5\n${obj(1, "<< /Type /Catalog /Pages 2 0 R >>")}${obj(2, "<< /Type /Pages /Kids [3 0 R] /Count 1 >>")}${obj(3, "<< /Type /Page /Parent 2 0 R /Contents 4 0 R >>")}4 0 obj\n<< /Filter /FlateDecode /Length ${bomb.length} >>\nstream\n`, "latin1"), bomb, Buffer.from("\nendstream\nendobj\ntrailer\n<< /Root 1 0 R >>\n", "latin1")]);
  assert.equal(pdfText(body).text, "");
});

test("pdfText reads the real Content Factory guide (71 pages, a Chrome export, composite fonts with no spaces drawn): every chapter title is in it, in its words", () => {
  const dir = path.join(__dirname, "..", "docs", "guide");
  const r = pdfText(fs.readFileSync(path.join(dir, "Content-Factory-Guide.pdf")), { maxChars: 1e7, maxPages: 200 });
  const all = squash(r.text);
  const titles = fs.readdirSync(path.join(dir, "chapters")).flatMap((f) => [...fs.readFileSync(path.join(dir, "chapters", f), "utf8").matchAll(/<h1>([^<]+)<\/h1>/g)].map((m) => m[1].replace(/&amp;/g, "&").replace(/&#39;|&rsquo;/g, "'")));
  const found = titles.filter((t) => all.includes(squash(t)));
  assert.equal(r.pages, 71);
  assert.ok(r.text.split(/\s+/).length > 15000, `the guide's words are read: ${r.text.split(/\s+/).length}`);
  assert.ok(found.length >= titles.length * 0.9, `${found.length} of ${titles.length} chapter titles found`);
  assert.match(r.text, /an explainer reel has one job/i);
  assert.doesNotMatch(r.text, /ﬁ|ﬂ/, "no ligature code points are left");
});

// ---- the PDF in the kit ----------------------------------------------------------------------------------------------

test("a PDF guide is kept with its words in a text file beside it, and the colours it names by role join the kit's free roles, never over a role the kit holds", () => {
  const dir = tmp("guide");
  const guide = pdf("BT /F1 12 Tf 72 700 Td (Brand guide) Tj 0 -20 Td (Primary #FF5A1F) Tj 0 -14 Td (Secondary: #1A2B3C) Tj 0 -14 Td (Background #101010 Text #FAFAFA) Tj 0 -14 Td (Neutral #8899AA) Tj 0 -14 Td (Headline face: Gilroy Bold) Tj ET");
  fs.writeFileSync(path.join(dir, "g.pdf"), guide);
  const got = brandKit.upload(path.join(dir, "g.pdf"), { name: "Brand Guide 2026.pdf", kit: { ...EMPTY, palette: [{ hex: "#7C3AED", role: "accent" }] }, dir });
  assert.deepEqual(got.kit.files.map((f) => [f.kind, f.file]), [["guide", "brand/brand-guide-2026.pdf"], ["guide", "brand/brand-guide-2026.txt"]]);
  assert.match(fs.readFileSync(brand.fileOf("brand/brand-guide-2026.txt", dir), "utf8"), /Primary #FF5A1F[^]*Headline face: Gilroy Bold/);
  assert.deepEqual(got.kit.palette.map((p) => `${p.role} ${p.hex}`), ["accent #7C3AED", "accent-alt #1A2B3C", "ground #101010", "ink #FAFAFA", "muted #8899AA"], "the site's accent stays; the guide fills the free roles");
  assert.match(got.note, /words read; its accent-alt #1A2B3C, ground #101010, ink #FAFAFA, muted #8899AA joined the palette/);
  assert.deepEqual(kitProblems(got.kit), [], "the kit with it passes the doctor's rule");
  assert.deepEqual(brandKit.guideColours("Primary #f50 and Secondary #123456\nAccent\n#abcdef"), [{ hex: "#FF5500", role: "accent" }, { hex: "#123456", role: "accent-alt" }], "a short hex, the word before it on its line; a role once");
  // (a scan has no words: kept, and said; a protected one is refused)
  fs.writeFileSync(path.join(dir, "s.pdf"), pdf("q 600 0 0 800 0 0 cm /Im0 Do Q"));
  const scan = brandKit.upload(path.join(dir, "s.pdf"), { name: "scan.pdf", kit: structuredClone(EMPTY), dir });
  assert.deepEqual(scan.kit.files.map((f) => f.file), ["brand/scan.pdf"]);
  assert.match(scan.note, /no words to read/);
  fs.writeFileSync(path.join(dir, "p.pdf"), pdf("BT ET", { trailer: "/Encrypt 9 0 R" }));
  assert.throws(() => brandKit.upload(path.join(dir, "p.pdf"), { name: "locked.pdf", kit: structuredClone(EMPTY), dir }), /this PDF is protected: send it unlocked/);
});

// ---- a clip with alpha -----------------------------------------------------------------------------------------------

const encoders = spawnSync("ffmpeg", ["-hide_banner", "-encoders"], { encoding: "utf8" }).stdout || "";
const CAN_ALPHA = /prores_ks/.test(encoders) && /libvpx-vp9/.test(encoders) && /libx264/.test(encoders);
const MARK = `<svg xmlns="http://www.w3.org/2000/svg" width="120" height="120" viewBox="0 0 120 120"><circle cx="60" cy="60" r="44" fill="#7C3AED"/><rect x="52" y="20" width="16" height="80" fill="#FAFAFA"/></svg>`;

test("a clip with alpha is told so in the kit, and is cut to PNG frames through the ffmpeg gate with its alpha: a ProRes 4444 MOV and a VP9 WebM; the opaque MP4 is not marked", { skip: !CAN_ALPHA && "ffmpeg here has no ProRes, VP9 or x264 encoder" }, async () => {
  const dir = tmp("alpha");
  await sharp(Buffer.from(MARK), { density: 144 }).png().toFile(path.join(dir, "mark.png"));
  const make = (name, enc) => { const r = spawnSync("ffmpeg", ["-v", "error", "-y", "-loop", "1", "-framerate", "24", "-i", path.join(dir, "mark.png"), "-t", "1", ...enc, path.join(dir, name)], { encoding: "utf8" }); assert.equal(r.status, 0, r.stderr); };
  make("mark.mov", ["-vf", "format=rgba,fade=t=in:st=0:d=0.5:alpha=1", "-c:v", "prores_ks", "-profile:v", "4444", "-pix_fmt", "yuva444p10le"]);
  make("mark.webm", ["-vf", "format=rgba,fade=t=in:st=0:d=0.5:alpha=1", "-c:v", "libvpx-vp9", "-pix_fmt", "yuva420p", "-auto-alt-ref", "0", "-b:v", "0", "-crf", "34"]);
  make("opaque.mp4", ["-vf", "format=yuv420p", "-c:v", "libx264", "-pix_fmt", "yuv420p"]);
  const up = (f) => brandKit.upload(path.join(dir, f), { name: f, kit: structuredClone(EMPTY), dir: path.join(dir, "brand-out") });
  for (const f of ["mark.mov", "mark.webm"]) { const g = up(f); assert.match(g.kit.files[0].note, /with its alpha: play it with its alpha kept .*never JPEG frames/, f); assert.match(g.note, /alpha kept/, f); }
  assert.doesNotMatch(up("opaque.mp4").kit.files[0].note, /alpha/, "an MP4 has none");
  assert.match(fs.readFileSync(path.join(__dirname, "..", "engine", "ENGINE.md"), "utf8"), /A clip with alpha[^\n]*-pix_fmt rgba[^\n]*-c:v libvpx-vp9/, "the film agent is told how");

  // the cut, as ENGINE.md section 7 tells it, through the gate: a workspace with the clip in footage/
  const ws = path.join(dir, "ws");
  fs.mkdirSync(path.join(ws, "footage"), { recursive: true });
  const cut = async (clip, input, to) => {
    fs.copyFileSync(path.join(dir, clip), path.join(ws, "footage", clip));
    fs.mkdirSync(path.join(ws, "public", "media", to), { recursive: true });
    const args = ["-ss", "0", "-t", "1", ...input, "-i", `footage/${clip}`, "-vf", "scale=-2:'min(ih,1920)'", "-pix_fmt", "rgba", `public/media/${to}/%04d.png`];
    const was = process.cwd();
    process.chdir(ws);
    let forwarded;
    try { forwarded = ffguard.guard("ffmpeg", args, { workspace: ws }); } finally { process.chdir(was); }
    const r = spawnSync("ffmpeg", ["-v", "error", "-nostdin", ...forwarded], { cwd: ws, encoding: "utf8" });
    assert.equal(r.status, 0, r.stderr);
    const frames = fs.readdirSync(path.join(ws, "public", "media", to)).filter((f) => f.endsWith(".png")).sort();
    const alpha = async (f) => (await sharp(path.join(ws, "public", "media", to, f)).stats()).channels[3];
    return { frames, first: await alpha(frames[0]), last: await alpha(frames[frames.length - 1]) };
  };
  for (const [clip, input] of [["mark.mov", []], ["mark.webm", ["-c:v", "libvpx-vp9"]]]) {
    const c = await cut(clip, input, clip.split(".")[1]);
    assert.equal(c.frames.length, 24, `${clip}: a PNG for each frame`);
    assert.equal(c.first.max, 0, `${clip}: the first frame is fully transparent (the fade-in)`);
    assert.ok(c.last.min === 0 && c.last.max === 255 && c.last.mean > 20 && c.last.mean < 200, `${clip}: the last frame keeps its transparent ground and its opaque mark (alpha mean ${c.last.mean})`);
  }
});

// ---- a Figma file ----------------------------------------------------------------------------------------------------

/** A file as GET /v1/files/<key> answers (the documented schema: document > CANVAS > FRAME > ..., styles by node id). */
const fig = (n) => ({ r: ((n >> 16) & 255) / 255, g: ((n >> 8) & 255) / 255, b: (n & 255) / 255, a: 1 });
const FILE = {
  name: "Tallyline brand", lastModified: "2026-10-01T00:00:00Z", version: "1", schemaVersion: 0,
  styles: { "1:1": { key: "a", name: "Brand/Accent", styleType: "FILL" }, "1:2": { key: "b", name: "Brand/Background", styleType: "FILL" }, "1:3": { key: "c", name: "Brand/Text", styleType: "FILL" }, "1:4": { key: "d", name: "Display", styleType: "TEXT" } },
  document: {
    id: "0:0", name: "Document", type: "DOCUMENT", children: [{
      id: "0:1", name: "Brand", type: "CANVAS", backgroundColor: fig(0xe5e5e5), children: [
        { id: "2:1", name: "Cover", type: "FRAME", fills: [{ type: "SOLID", color: fig(0x101820) }], styles: { fill: "1:2" }, children: [
          { id: "2:2", name: "Tag", type: "RECTANGLE", fills: [{ type: "SOLID", color: fig(0xff5a1f) }], styles: { fill: "1:1" } },
          { id: "2:3", name: "Headline", type: "TEXT", characters: "Tally", fills: [{ type: "SOLID", color: fig(0xf5f5f5) }], styles: { fill: "1:3", text: "1:4" }, style: { fontFamily: "Gilroy", fontWeight: 800, fontSize: 64 } },
          { id: "2:4", name: "Body", type: "TEXT", characters: "x", fills: [{ type: "SOLID", color: fig(0xf5f5f5) }], style: { fontFamily: "Inter", fontWeight: 400, fontSize: 16 } },
        ] },
        { id: "3:1", name: "Logo / On dark", type: "COMPONENT", children: [{ id: "3:2", name: "Logo / inner", type: "VECTOR", fills: [{ type: "SOLID", color: fig(0xffffff) }] }] },
        { id: "3:3", name: "Logo mark", type: "FRAME", children: [] },
        { id: "3:4", name: "Hidden", type: "FRAME", fills: [{ type: "SOLID", visible: false, color: fig(0x00ff00) }], children: [] },
      ],
    }],
  },
};
const SVG = (fill) => `<svg xmlns="http://www.w3.org/2000/svg" width="64" height="64"><script>alert(1)</script><circle cx="32" cy="32" r="30" fill="${fill}"/></svg>`;

/** A stand-in for api.figma.com and the storage its exported images are on: records each request's path and whether it carried the token. */
function standIn(handlers = {}) {
  const seen = [];
  const srv = http.createServer((req, res) => {
    const url = new URL(req.url, "http://x");
    seen.push({ path: url.pathname, query: url.search, token: req.headers["x-figma-token"] || "" });
    const h = Object.entries(handlers).find(([p]) => url.pathname.startsWith(p))?.[1];
    if (h) return h(req, res, url);
    if (url.pathname.startsWith("/v1/files/") && url.pathname.endsWith("/nodes")) return res.end(JSON.stringify({ name: FILE.name, nodes: { "2:1": { document: FILE.document.children[0].children[0], styles: FILE.styles } } }));
    if (url.pathname.startsWith("/v1/files/")) return res.end(JSON.stringify(FILE));
    if (url.pathname.startsWith("/v1/images/")) {
      const ids = url.searchParams.get("ids").split(",");
      return res.end(JSON.stringify({ err: null, images: Object.fromEntries(ids.map((i) => [i, `http://127.0.0.1:${srv.address().port}/s3/${encodeURIComponent(i)}.svg`])) }));
    }
    if (url.pathname.startsWith("/s3/")) { res.setHeader("content-type", "image/svg+xml"); return res.end(SVG(url.pathname.includes("3%3A1") ? "#FFFFFF" : "#FF5A1F")); }
    res.statusCode = 404;
    res.end("{}");
  });
  return new Promise((resolve) => srv.listen(0, "127.0.0.1", () => resolve({ seen, host: `http://127.0.0.1:${srv.address().port}`, close: () => srv.close() })));
}

test("a Figma link: the key and the frame come out of it, anything else is refused, and no token refuses before a single request", async (t) => {
  assert.deepEqual(figma.parse("https://www.figma.com/design/AbCdEf1234567890xyZ/My-Brand?node-id=12-34&t=x"), { key: "AbCdEf1234567890xyZ", node: "12:34" });
  assert.deepEqual(figma.parse("https://figma.com/file/AbCdEf1234567890xyZ"), { key: "AbCdEf1234567890xyZ", node: "" });
  for (const bad of ["https://evil.example/design/AbCdEf1234567890xyZ/x", "https://www.figma.com/", "https://www.figma.com/community/file/123", "not a link", ""]) assert.throws(() => figma.parse(bad), /not a Figma (file )?link/, bad);
  const s = await standIn();
  t.after(s.close);
  await assert.rejects(() => brandKit.fromFigma("https://www.figma.com/design/AbCdEf1234567890xyZ/x", { host: s.host, kit: structuredClone(EMPTY) }), /with your own Figma token[^]*FIGMA_TOKEN=<it> in \.env/);
  assert.equal(s.seen.length, 0, "nothing was called");
  assert.equal(require("../config").keys.figma, "", "the tests' .env holds no token");
});

test("a Figma file is read into the kit: the logos exported as SVG into free slots (scripts out), the palette cast from its styles, its faces named, the token sent to the API only", async (t) => {
  const s = await standIn();
  t.after(s.close);
  const dir = tmp("figma");
  const kit = { ...EMPTY, logo: { mark: "brand/logo-mark.png" }, palette: [{ hex: "#222222", role: "muted" }] };
  const got = await brandKit.fromFigma("https://www.figma.com/design/AbCdEf1234567890xyZ/Brand", { dir, token: "figd_secret", host: s.host, kit });
  assert.deepEqual(s.seen.map((r) => [r.path.replace(/^\/s3\/.*/, "/s3/<logo>"), Boolean(r.token)]), [["/v1/files/AbCdEf1234567890xyZ", true], ["/v1/images/AbCdEf1234567890xyZ", true], ["/s3/<logo>", false], ["/s3/<logo>", false]],
    "the token goes to the API on both calls and never to the address an exported picture is fetched from");
  assert.ok(s.seen.every((r) => r.token === "" || r.token === "figd_secret"));
  assert.equal(got.kit.logo.onDark, "brand/logo-onDark.svg", "the component named On dark");
  assert.equal(got.kit.logo.mark, "brand/logo-mark.png", "a slot the kit holds is kept: the frame named mark is not exported over it");
  assert.doesNotMatch(fs.readFileSync(brand.fileOf(got.kit.logo.onDark, dir), "utf8"), /script/, "a logo's scripts are taken out");
  assert.equal(got.kit.palette.find((p) => p.role === "accent")?.hex, "#FF5A1F", "the style named Accent");
  assert.equal(got.kit.palette.find((p) => p.role === "ground")?.hex, "#101820", "the style named Background");
  assert.equal(got.kit.palette.find((p) => p.role === "ink")?.hex, "#F5F5F5", "the style named Text");
  assert.equal(got.kit.palette.find((p) => p.role === "muted")?.hex, "#222222", "a role the kit holds is not taken over");
  assert.ok(!got.kit.palette.some((p) => p.hex === "#00FF00"), "a hidden fill is no colour");
  const text = fs.readFileSync(brand.fileOf(got.kit.files[0].file, dir), "utf8");
  assert.match(text, /Brand\/Accent: #FF5A1F[^]*Display: Gilroy, weight 800, 64 px[^]*- Gilroy: 1 text layer/);
  assert.match(text, /- Inter: 1 text layer/);
  assert.match(got.note, /onDark logo exported; accent, ground, ink colours joined the palette; it sets (Gilroy, Inter|Inter, Gilroy) \(send the font files to use them\)/);
  assert.deepEqual(kitProblems(got.kit), [], "the kit passes the doctor's rule");
  assert.ok(!JSON.stringify(got).includes("figd_secret"), "the token is in no answer");
  // (a link to one frame reads that node, not the whole file)
  const nodes = await standIn();
  t.after(nodes.close);
  const one = await brandKit.fromFigma("https://www.figma.com/design/AbCdEf1234567890xyZ/Brand?node-id=2-1", { dir: tmp("figma1"), token: "figd_secret", host: nodes.host, kit: structuredClone(EMPTY) });
  assert.equal(nodes.seen[0].path, "/v1/files/AbCdEf1234567890xyZ/nodes");
  assert.equal(nodes.seen[0].query, "?ids=2%3A1");
  assert.match(one.note, /read Tallyline brand: no logo node found/);
});

test("Figma's refusals are said in words a buyer can act on: a token without the scope, a missing file, too many requests, a file too large, no connection", async (t) => {
  const answer = (status, body = "{}") => (req, res) => { res.statusCode = status; res.end(body); };
  const link = "https://www.figma.com/design/AbCdEf1234567890xyZ/x";
  for (const [status, message] of [[403, /refused the token: it needs the file_content:read scope/], [404, /no such file/], [429, /too many requests: try again in a minute/], [500, /answered 500/]]) {
    const s = await standIn({ "/v1/files": answer(status) });
    await assert.rejects(() => figma.read(link, { token: "t", host: s.host }), message, String(status));
    s.close();
  }
  const huge = await standIn({ "/v1/files": (req, res) => res.end(`{"x":"${"a".repeat(61 * 1024 * 1024)}"}`) });
  await assert.rejects(() => figma.read(link, { token: "t", host: huge.host }), /too large to read whole: send a link to one frame/);
  huge.close();
  await assert.rejects(() => figma.read(link, { token: "t", host: "http://127.0.0.1:1" }), /Figma could not be reached/);
  t.diagnostic("each refusal checked");
});

test("real Figma files, as the live API answered them (recorded in ~/cf-proof/figma-real): every one is read, a design system's colour styles, text styles and faces and a landing page's logos come out", { skip: !fs.existsSync(path.join(os.homedir(), "cf-proof", "figma-real")) && "no recorded Figma files on this machine" }, () => {
  const dir = path.join(os.homedir(), "cf-proof", "figma-real");
  const read = (name) => { const j = JSON.parse(fs.readFileSync(path.join(dir, `${name}.json`), "utf8")); const got = j.document ? [j] : Object.values(j.nodes); return figma.summarise(got.map((x) => x.document), Object.assign({}, ...got.map((x) => x.styles || {})), j.name); };
  const files = fs.readdirSync(dir).filter((f) => f.endsWith(".json")).map((f) => f.replace(/\.json$/, ""));
  assert.ok(files.length >= 6, `${files.length} recorded files`);
  const sums = Object.fromEntries(files.map((f) => [f, read(f)]));
  for (const [f, s] of Object.entries(sums)) assert.ok(s.bg || s.pages.length === 0, `${f}: a ground is found`);
  assert.ok(sums.m3.fills.length >= 5 && sums.m3.families.some(([n]) => n === "Roboto"), "a Material kit: its colour styles and its face");
  assert.ok(sums.theme.fills.length >= 3 && sums.theme.texts.length >= 2, "a theme file: colour styles and text styles by their names");
  assert.ok(sums.mntn?.logos.length >= 1 && sums.mntn.fills.some((f) => /accent/i.test(f.name)) && sums.mntn.families.some(([n]) => n === "Gilroy"), "a landing page: its logo nodes, its Accent style and its faces");
});
