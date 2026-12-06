"use strict";
// where an icon comes from: the brand's own icons captured with the kit, a set chosen for the film, and the measure that names
// a product film drawing stock icons where its brand drew its own.
require("./_env"); // isolated even when run on its own
const test = require("node:test");
const assert = require("node:assert/strict");
const fs = require("node:fs");
const os = require("node:os");
const path = require("node:path");
const { pathToFileURL } = require("node:url");
const { tmp: tmpDir, hasChrome } = require("./_fixtures");
const browser = require("../lib/captureBrowser");
const { iconsOf } = require("../lib/brandKit");
require("dns").promises.lookup = async (host) => { throw Object.assign(new Error(`getaddrinfo ENOTFOUND ${host}`), { code: "ENOTFOUND" }); };
const { iconNotes } = require("../lib/filmCheck");

const one = (name, extra = {}) => ({ name, viewBox: [0, 0, 24, 24], paths: ["M3 12h18M12 3v18"], stroke: 2, fill: false, cap: "round", join: "round", ...extra });
const tmp = () => fs.mkdtempSync(path.join(os.tmpdir(), "icons-"));

test("iconsOf: the page's small icons become brand/icons.json and a kit file that names it", () => {
  const out = tmp();
  const file = iconsOf({ icons: [one("Search"), one("menu"), one("Search", { paths: ["M1 1L5 5"] }), one("")], out });
  assert.equal(file.kind, "icons");
  assert.equal(file.file, "brand/icons.json");
  const kept = JSON.parse(fs.readFileSync(path.join(out, "icons.json"), "utf8")).icons;
  // (a name twice is numbered; a nameless one is `icon`)
  assert.deepEqual(kept.map((i) => i.name), ["search", "menu", "search-2", "icon"]);
  assert.deepEqual(kept[0].viewBox, [0, 0, 24, 24]);
  assert.equal(kept[0].stroke, 2);
  assert.match(file.note, /search, menu/);
});

test("iconsOf: the page is not trusted: only path data, numbers and the three caps and joins are kept, and fewer than 3 is no set", () => {
  const out = tmp();
  assert.equal(iconsOf({ icons: [one("a"), one("b")], out }), null);
  assert.equal(fs.existsSync(path.join(out, "icons.json")), false);
  const file = iconsOf({
    icons: [one("a"), one("b"), one("c", { cap: "javascript:1", join: "x", stroke: -3 }), one("evil", { paths: ["M0 0<script>alert(1)</script>"] }), one("big", { viewBox: [0, 0, 0, 24] }), one("nopath", { paths: [] })],
    out,
  });
  const kept = JSON.parse(fs.readFileSync(path.join(out, "icons.json"), "utf8")).icons;
  assert.deepEqual(kept.map((i) => i.name), ["a", "b", "c"]);
  assert.equal(kept[2].cap, undefined);
  assert.equal(kept[2].join, undefined);
  assert.equal(kept[2].stroke, null);
  assert.ok(file.note.includes("3 own icons"));
});

const ev = (from, name, extra = {}) => ({ k: "icon", t: 4.2, from, name, held: true, ...extra });

test("iconNotes: stock-set icons on a film whose brand holds its own are named; the brand's own glyphs and a brandless film are not", () => {
  assert.deepEqual(iconNotes({ motionEvents: [ev("brand", "search"), ev("brand", "menu", { ratio: 1.9 })] }), []);
  assert.deepEqual(iconNotes({ motionEvents: [ev("lucide", "zap", { held: false }), ev("phosphor", "bell", { held: false })] }), []);
  const notes = iconNotes({ motionEvents: [ev("lucide", "shield-alert"), ev("phosphor", "bell"), ev("brand", "search")] });
  assert.equal(notes.length, 1);
  assert.match(notes[0], /^4 s: 2 icons \(shield-alert, bell\) are drawn from a stock set where the brand kit holds its own icons/);
});

test("iconNotes: a set's icon stroked off the type stem (outside 0.8 to 1.25) is named once", () => {
  assert.deepEqual(iconNotes({ motionEvents: [ev("lucide", "zap", { held: false, ratio: 1 }), ev("phosphor", "bell", { held: false, ratio: 1.22 })] }), []);
  const notes = iconNotes({ motionEvents: [ev("lucide", "zap", { held: false, ratio: 1.6 }), ev("lucide", "bell", { held: false, ratio: 0.5 })] });
  assert.equal(notes.length, 1);
  assert.match(notes[0], /2 icons \(zap, bell\) are stroked at 1\.60 of the type stem/);
});

const PAGE = `<!doctype html><html><head><title>Acme</title><style>body{font:16px sans-serif;margin:0}nav{display:flex;gap:20px;padding:20px}button{display:flex;gap:8px;align-items:center}svg{width:24px;height:24px}</style></head><body><nav>
<a href="#"><svg viewBox="0 0 24 24" fill="none" stroke="#111" stroke-width="1.75" stroke-linecap="round" stroke-linejoin="round" aria-label="Search"><circle cx="11" cy="11" r="7"/><path d="M20 20l-3.5-3.5"/></svg></a>
<button aria-label="Menu"><svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><line x1="4" y1="6" x2="20" y2="6"/><line x1="4" y1="12" x2="20" y2="12"/></svg></button>
<button><svg class="icon-arrow-right" viewBox="0 0 16 16" fill="#0a0a0a"><path d="M2 7h9L8 4l1-1 5 5-5 5-1-1 3-3H2z"/></svg>Next</button>
<a href="#" class="logo"><svg viewBox="0 0 24 24"><path d="M2 2h20v20H2z"/></svg></a>
</nav></body></html>`;

test("a brand page's small inline SVGs are read as path data with their own stroke, caps and fill, named by their words, and become the kit's icons file", { skip: !hasChrome && "needs Google Chrome", timeout: 120000 }, async () => {
  const dir = tmpDir("brand-icons");
  fs.writeFileSync(path.join(dir, "page.html"), PAGE);
  fs.mkdirSync(path.join(dir, "shots"));
  const page = await browser.brandPage(pathToFileURL(path.join(dir, "page.html")).href, path.join(dir, "shots"));
  const icons = page.own.uiIcons;
  assert.deepEqual(icons.map((i) => i.name), ["search", "menu", "arrow-right"], "the nameless mark is not an icon");
  const [search, menu, arrow] = icons;
  assert.equal(search.stroke, 1.75);
  assert.equal(search.cap, "round");
  assert.equal(search.paths.length, 2, "the circle is a path of its own");
  assert.equal(menu.paths.join("|"), "M4 6L20 6|M4 12L20 12", "its lines are paths");
  assert.equal(arrow.fill, true);
  assert.equal(arrow.stroke, null);
  assert.equal(iconsOf({ icons, out: path.join(dir, "brand") }).kind, "icons");
});
