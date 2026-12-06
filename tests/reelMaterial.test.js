// A reel's material and what checks it: page captures, the agency screen, the hook's measured notes, the headless run's blocked tools, the
// frame audit, the novelty pool, the engine's workspace and the measured look. No network, no Claude.
require("./_env"); // isolated even when run on its own
const test = require("node:test");
const assert = require("node:assert/strict");
const fs = require("node:fs");
const path = require("node:path");

const { ROOT, tmp, hasChrome } = require("./_fixtures");

test("a run whose captures all failed is captured again on the retry, though its manifest holds the scout's finds", async () => {
  const browser = require("../lib/captureBrowser");
  const saved = { launch: browser.launch, capture: browser.capture };
  const assetsPath = require.resolve("../lib/assets");
  let up = false;
  try {
    browser.launch = async () => { if (!up) throw new Error("Chrome did not start"); return { isDead: () => false, close: async () => {} }; };
    browser.capture = async (cdp, url, kind, file) => { fs.writeFileSync(file, "jpg"); return { title: "Acme Notes", url, width: 2160, height: 1350 }; };
    delete require.cache[assetsPath];
    const { gatherAssets } = require("../lib/assets");
    const pages = ["desktop", "card", "mobile"].map((k) => `${require("../lib/assets").pageKey("https://93.184.216.34/features")}-${k}`);
    const job = tmp("logo-retry-job");
    const article = { slug: "acme", links: ["https://93.184.216.34/features"] };
    const run = () => gatherAssets(article, job, { maxPages: 3 });
    assert.deepEqual((await run()).map((a) => a.id), [], "Chrome down: nothing");
    // (the material scout's finds are saved into the same manifest)
    const manifest = path.join(job, "assets", "assets.json");
    const foundFile = path.join(job, "assets", "scout-1.jpg");
    fs.mkdirSync(path.dirname(foundFile), { recursive: true });
    fs.writeFileSync(foundFile, "jpg");
    fs.writeFileSync(manifest, JSON.stringify([{ id: "scout-1", kind: "image", file: foundFile }, { id: "scout-2", kind: "image", query: "clock", file: foundFile }]));
    up = true;
    // (the scout's finds stay beside the new captures)
    assert.deepEqual((await run()).map((a) => a.id), [...pages, "scout-1", "scout-2"], "the retry captures the pages");
    assert.deepEqual((await run()).map((a) => a.id), [...pages, "scout-1", "scout-2"], "a manifest with captures is reused");
    // a story with nothing to capture keeps the finds it saved
    const bare = tmp("finds-only-job");
    fs.mkdirSync(path.join(bare, "assets"));
    fs.writeFileSync(path.join(bare, "assets", "assets.json"), JSON.stringify([{ id: "scout-1", kind: "video-clip", file: foundFile }]));
    assert.deepEqual((await gatherAssets({ slug: "bank", links: [] }, bare)).map((a) => a.id), ["scout-1"]);
  } finally {
    Object.assign(browser, saved);
    delete require.cache[assetsPath];
  }
});

test("agency screen: a picture agency or stock library named in an image's address or credit, as whole words", () => {
  const { agencyOf } = require("../lib/assets");
  const named = (url, credit) => (agencyOf(url, credit).match(/names (.+?), a picture agency/) || [])[1] || "";
  assert.equal(named("https://media.gettyimages.com/id/1/photo/x.jpg"), "GettyImages");
  assert.equal(named("https://cdn.example.com/uploads/GettyImages-1234567.jpg"), "GettyImages", "a news site's copy keeps the file name");
  assert.equal(named("https://img.example.com/shutterstock_1234.jpg"), "Shutterstock");
  assert.equal(named("https://example.com/a%20Getty%20Images.jpg"), "Getty", "an encoded address is read decoded");
  assert.equal(named("https://example.com/og.png", "Photo: Justin Sullivan/Getty Images"), "Getty");
  assert.equal(named("https://example.com/og.png", "(AP Photo/Mark Lennihan)"), "AP Photo");
  assert.equal(named("https://example.com/og.png", "REUTERS/Dado Ruvic"), "Reuters");
  assert.equal(named("https://example.com/og.png", "EPA-EFE/John Smith"), "EPA");
  for (const [url, credit] of [["https://pbs.twimg.com/media/GxAbC.jpg", ""], ["https://example.com/gettysburg-address.jpg", "Prepare the apple pie"], ["https://github.com/og.png", "A diagram of the scheduler, by the author"], ["https://www.epa.gov/sites/default/files/epa-power-plant.jpg", ""]]) assert.equal(agencyOf(url, credit), "", `${url} ${credit}`);
  // a namesake's own open images: the US EPA's public-domain photos and the Getty Museum's Open Content, credited to them on their own sites
  assert.equal(agencyOf("https://www.epa.gov/sites/default/files/2021-03/plant.jpg", "Photo: EPA"), "", "the US agency's own photo, on its own site");
  assert.equal(agencyOf("https://media.getty.edu/iiif/image/abc/full/full/0/default.jpg", "The J. Paul Getty Museum, Los Angeles"), "", "the museum's Open Content");
  assert.equal(named("https://news.example.com/og.jpg", "Photo: EPA"), "EPA", "elsewhere an EPA credit is the agency EPA-EFE's");
  assert.equal(named("https://cdn.example.com/getty.edu/GettyImages-1.jpg"), "Getty", "only the host counts, never a word in the path");
  assert.equal(named("https://www.getty.edu/news/og.jpg", "Photo: Justin Sullivan/Getty Images"), "Getty Images", "the museum's site can carry the agency's photo");
});

test("the hook's measured notes carry their seconds, so a pass that leaves them is told they still fail", () => {
  const { secondsOf } = require("../lib/filmMeasure");
  const { hookNotes } = require("../lib/filmCheck");
  const still = hookNotes("film.mp4", { frameAt: () => new Uint8Array(108 * 192).fill(40) });
  assert.deepEqual(still.map(secondsOf), [[0, 0], [0, 3]]);
});

test("the film agent is one headless run: no tool that waits for a later turn", () => {
  const { DISALLOWED_TOOLS } = require("../lib/agentCommands");
  for (const t of ["ScheduleWakeup", "Monitor", "CronCreate"]) assert.ok(DISALLOWED_TOOLS.includes(t), `${t} is blocked`);
});

test("a page capture drops consent banners, dialogs, backdrops, sign-up prompts and ad slots, never the page or its header", { skip: !hasChrome && "needs Google Chrome (captures run in it)", timeout: 90000 }, async () => {
  const { launch, openTab, navigate, SHOTS } = require("../lib/captureBrowser");
  const { pathToFileURL } = require("node:url");
  // the overlays of a real capture (Nature): none of them says "cookie" in its class
  const page = path.join(tmp("overlays"), "page.html");
  fs.writeFileSync(page, `<!doctype html><html><head><style>
    body { margin: 0; overflow: hidden; font: 16px sans-serif }
    header { position: sticky; top: 0; height: 60px; background: #fff }
    .cc-banner { position: fixed; left: 0; right: 0; bottom: 0; height: 300px; z-index: 5; background: #036 }
    .veil { position: fixed; inset: 0; z-index: 4; background: rgba(0, 0, 0, .4) }
    .box { position: fixed; right: 10px; bottom: 320px; width: 300px; height: 80px }
    .ground { position: fixed; inset: 0; z-index: -1; background: #eee }
    .toc { position: sticky; top: 80px; float: right; width: 200px }
    th { position: sticky; top: 60px }
  </style></head><body>
    <div class="ground" id="ground"></div>
    <header id="header">Site <a>Subscribe</a> <a>Sign up for alerts</a></header>
    <aside class="c-ad c-ad--728x90" id="ad"><p>Advertisement</p><iframe id="google_ads_iframe_1"></iframe></aside>
    <nav class="toc" id="toc">Contents: Multimodal models, Design updates, the dialogue engine</nav>
    <div class="layout with-ads" id="wrap"><article id="article"><h1>Headline</h1><table><tr><th id="th">Subscribers</th></tr></table><p>${"Body text. ".repeat(400)}</p></article></div>
    <section class="cc-banner" id="consent"><h2>Your privacy, your choice</h2><button>Accept all</button></section>
    <div class="veil" id="veil"></div>
    <aside class="box" id="briefing">The day's stories, free in your inbox. Sign up for the Briefing</aside>
    <div id="usercentrics-root"></div>
  </body></html>`);
  const cdp = await launch();
  try {
    const tab = await openTab(cdp, SHOTS.desktop, false);
    try {
      await navigate(cdp, tab, pathToFileURL(page).href, SHOTS.desktop);
      const { result } = await tab.s("Runtime.evaluate", { returnByValue: true, expression: `({ left: ['ground', 'header', 'ad', 'toc', 'wrap', 'article', 'th', 'consent', 'veil', 'briefing', 'usercentrics-root'].filter((id) => document.getElementById(id)), overflow: getComputedStyle(document.body).overflowY })` });
      assert.deepEqual(result.value.left, ["ground", "header", "toc", "wrap", "article", "th"], "a wrapper named for ads that holds the article stays, and so do a sticky contents list and table header whose words only contain a prompt's (Multimodal, Design updates, dialogue, Subscribers)");
      assert.equal(result.value.overflow, "visible", "the scroll lock a dialog left is undone");
    } finally {
      await tab.close();
    }
  } finally {
    await cdp.close();
  }
});

test("the frame audit: a one-sided dead band is pointed out; a hero's balanced margins, a lit set and a full frame are not", () => {
  const { measure, auditNotes, tileStats, deadTiles, deadEdges } = require("../lib/filmCheck");
  const W = 108, H = 192;
  const frame = (fill) => { const g = new Uint8Array(W * H); for (let y = 0; y < H; y++) for (let x = 0; x < W; x++) g[y * W + x] = fill(x, y); return g; };
  const noise = (x, y) => (((x * 7919 + y * 104729) % 97) + 60);
  // (the dead rows at a frame's top and foot, from five sampled frames of one picture)
  const edges = (fill) => deadEdges(deadTiles(Array.from({ length: 5 }, () => tileStats(frame(fill))), 2), 18, 32);
  // a small thing floating in a void: dead above and below it, a hero's negative space, never pointed out
  const floating = edges((x, y) => (y > 80 && y < 112 && x > 30 && x < 78 ? noise(x, y) : 4));
  assert.ok(floating.top > 0.35 && floating.foot > 0.35, JSON.stringify(floating));
  assert.deepEqual(auditNotes([{ t: 0, deadTop: floating.top, deadFoot: floating.foot }]), []);
  // a picture over the caption band and bare paper under it: one-sided, a dead foot
  const short = edges((x, y) => (y < 118 ? noise(x, y) : 228));
  assert.ok(short.top === 0 && short.foot > 0.3, JSON.stringify(short));
  assert.deepEqual(edges(noise), { top: 0, foot: 0, left: 0, right: 0 });
  // a dark set receding into fog with its hairlines through every row is lit and drawn, not dead
  assert.deepEqual(edges((x, y) => (x % 18 === 0 || y % 24 === 0 ? 140 : 6)), { top: 0, foot: 0, left: 0, right: 0 });
  const notes = auditNotes([{ t: 8, deadTop: 0, deadFoot: 0.4 }, { t: 9, deadTop: 0, deadFoot: 0.38 }, { t: 12, deadTop: 0, deadFoot: 0.2 }, { t: 15, deadTop: 0.3, deadFoot: 0 }]);
  assert.equal(notes.length, 1, "a dead top alone is under the app's header");
  assert.match(notes[0], /^8-9 s: a dead foot, F1-F4\+CAP\+FOOT \(40% of the frame's height\): flat, no gradient and unchanged, nothing drawn in it; design it \(picture, light, texture or motif\)/);

  // an over-lit set: a third of the frame clipped white is pointed out; the accent's small bloom is not
  const lit = measure(frame((x, y) => (y < 64 ? 255 : noise(x, y))));
  assert.ok(Math.abs(lit.blown - 1 / 3) < 0.01, JSON.stringify(lit));
  assert.deepEqual(auditNotes([{ t: 4, blown: 0.34 }, { t: 5, blown: 0.3 }, { t: 6, blown: 0.05 }]), ["4-5 s: 30-34% of the frame is clipped white (an over-lit surface or a blown source: only the accent and screens should bloom)"]);
});

test("a story skipped as too thin, or a failed one, is not a piece the novelty check compares against", () => {
  const queue = require("../lib/queue");
  const novelty = require("../lib/novelty");
  const file = path.join(queue.STATE_DIR, "queue.json");
  fs.rmSync(file, { force: true });
  try {
    queue.add({ key: "reel:made", format: "reel", status: "rendered", title: "made" });
    queue.add({ key: "reel:thin", format: "reel", status: "skipped", reason: "too thin to teach", title: "thin" });
    queue.add({ key: "reel:broke", format: "reel", status: "failed", title: "broke" });
    queue.add({ key: "reel:live", format: "reel", status: "posted", title: "live" });
    assert.deepEqual(novelty.recent().map((r) => r.key).sort(), ["reel:live", "reel:made"]);
  } finally {
    fs.rmSync(file, { force: true });
  }
});

test("the film engine's workspace gets the plates and the examples the brief points at", () => {
  const { prepareEngine } = require("../lib/filmEngine");
  const ws = path.join(tmp("plates"), "agent-pdoom");
  prepareEngine(ws);
  for (const f of ["footage", "annotate", "charts", "count", "drawing"]) assert.ok(fs.existsSync(path.join(ws, `plates/${f}.jpg`)), `plate ${f}`);
  for (const f of fs.readdirSync(path.join(ROOT, "engine/src/scenes"))) assert.ok(fs.existsSync(path.join(ws, "src/scenes", f)), f);
  // the accent roles start in the channel's colour, never the engine's default orange
  const config = require("../config");
  const look = fs.readFileSync(path.join(ws, "src/look.ts"), "utf8");
  assert.match(look, new RegExp(`signal: '${require("../lib/brand").accent()}'`));
  assert.doesNotMatch(look, /#FF4D12/);
});

test("the engine's roles are cast from the brand kit: ink the darkest ground, bone the lightest, signal the accent with its tint and shade; no accent gives none", () => {
  const { engineRoles } = require("../lib/brandKit");
  const kit = (palette) => ({ source: "", palette, faces: {}, logo: {}, shots: [], files: [] });
  assert.deepEqual(engineRoles(kit([{ hex: "#FF4630", role: "accent" }, { hex: "#0A0A0A", role: "ground" }, { hex: "#FAFAFA", role: "ink" }, { hex: "#F4EFE6", role: "ground-alt" }])),
    { ink: "#0A0A0A", bone: "#F4EFE6", signal: "#FF4630", ember: "#FF8778", blood: "#B33122", acid: "#FF4630", ink2: "#181817", graphite: "#5E5C59", ash: "#9B9892" });
  assert.equal(engineRoles(kit([{ hex: "#0A0A0A", role: "ground" }])), null);
  assert.equal(engineRoles(kit([])), null);
});

test("the measured look: palette, grounds, kit and copied examples are read from the workspace, and the next piece is told to differ", () => {
  const { lookPrint, copyNotes, variety } = require("../lib/lookprint");
  const ws = tmp("lookprint");
  try {
    fs.mkdirSync(path.join(ws, "src/scenes"), { recursive: true });
    fs.writeFileSync(path.join(ws, "src/look.ts"), "export const PALETTE = { ink: '#0C0D0E', ink2: '#17191B', bone: '#EEEAE1', signal: '#F2A93B' };");
    const example = fs.readFileSync(path.join(ROOT, "engine/src/scenes/example-charts.ts"), "utf8");
    fs.writeFileSync(path.join(ws, "src/scenes/example-charts.ts"), example);
    // a scene that is the example with new words, and one of the piece's own
    fs.writeFileSync(path.join(ws, "src/scenes/growth.ts"), example.replace("y: 520", "y: 540"));
    fs.writeFileSync(path.join(ws, "src/scenes/ledger.ts"), `import { Ground, drawFigure, drawUnits } from '../engine/graphics';\nimport { World } from '../engine/stage';\n${Array.from({ length: 20 }, (_, i) => `const row${i} = ledgerRowFor(${i}, { width: ${i * 40}, label: 'row ${i}' });`).join("\n")}\nconst ground = new Ground({ kind: 'grid', polarity: 'ink' }); drawFigure(c, rect, t, { value: 5 }); drawUnits(c, rect, t, { count: 100 }); const w = new World(st, { light: 'day' });`);
    const p = lookPrint(ws);
    assert.deepEqual(p.palette, { ink: "#0C0D0E", signal: "#F2A93B", bone: "#EEEAE1" });
    assert.equal(p.ground, "dark", "one dark ground and one sheet of paper: a tie reads as dark");
    assert.deepEqual(p.rigs, ["day"]);
    for (const k of ["chart", "rolling figure", "unit grid", "grid ground", "lit set"]) assert.ok(p.kit.includes(k), `${k}: ${p.kit.join()}`);
    assert.deepEqual(p.copied, [], "no timeline plays an example: a scene that looks like one is no copy");
    // the timeline plays the example with no params of its own: its sample content reaches the screen, and that is the copy
    fs.writeFileSync(path.join(ws, "src/timeline.ts"), "E('growth', 'example-charts', 0, 6, {}),");
    const q = lookPrint(ws);
    assert.deepEqual(q.copied.map((c) => [c.scene, c.sample]), [["example-charts.ts", true]]);
    const notes = copyNotes(q);
    assert.equal(notes.length, 1);
    assert.match(notes[0], /src\/timeline\.ts plays example-charts\.ts with its own sample content[^\n]*this story's own words, data and material/);
    fs.rmSync(path.join(ws, "src/timeline.ts"));
    const rules = variety([p, { palette: { signal: "#3DB2FF" }, ground: "dark", rigs: [], kit: [] }]);
    assert.ok(!rules.some((r) => /accent|hue/i.test(r)), "the accent is the channel's own: never rotated away from the last pieces'");
    assert.ok(!rules.some((r) => /mostly paper|mostly dark/.test(r)), "never a ground flip: the channel's world is its own");
    assert.match(rules.join("\n"), /built from: chart, rolling figure, unit grid, grid ground, lit set, chart rescale, ranked rows, waterfall. Lead this one with other archetypes/);
    assert.deepEqual(variety([]), []);
  } finally {
    require("./_env").removeTree(ws);
  }
});
