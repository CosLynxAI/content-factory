require("./_env"); // isolated even when run on its own
// The DOM beside a capture: the page's own components as HTML with their computed look, its tokens and its fonts,
// so a beat rebuilds the real interface with the real faces instead of drawing a lookalike.
const test = require("node:test");
const assert = require("node:assert/strict");
const fs = require("node:fs");
const path = require("node:path");
const { pathToFileURL } = require("node:url");
const { tmp, hasChrome } = require("./_fixtures");
const browser = require("../lib/captureBrowser");
require("dns").promises.lookup = async (host) => { throw Object.assign(new Error(`getaddrinfo ENOTFOUND ${host}`), { code: "ENOTFOUND" }); };

const face = fs.readFileSync(path.join(__dirname, "../engine/fonts/Gaegu-Regular.ttf")).toString("base64");
const PAGE = `<!doctype html><html><head><meta name="viewport" content="width=device-width"><title>Acme</title><style>
  @font-face { font-family: "Acme Sans"; src: url(data:font/ttf;base64,${face}) format("truetype"); font-weight: 400; }
  :root { --ink: #0b0b10; --accent: #7c3aed; }
  body { margin: 0; background: var(--ink); color: #f4f4f8; font: 400 18px "Acme Sans", sans-serif; }
  main { display: grid; grid-template-columns: 420px 1fr; gap: 28px; padding: 40px; }
  .card { background: #14141c; border: 1px solid #2a2a38; border-radius: 16px; padding: 24px; }
  input { width: 100%; box-sizing: border-box; padding: 14px 16px; border: 1px solid #34344a; background: #0e0e15; color: #fff; font: inherit; }
  button { margin-top: 16px; padding: 14px 22px; border: 0; background: var(--accent); color: white; font: inherit; }
  ul { list-style: none; margin: 0; padding: 0; } li { display: flex; gap: 12px; padding: 14px 0; } li span { color: #8b8ba0; margin-left: auto; }
</style></head><body><main>
  <section class="card"><h2>Ask the studio</h2><input placeholder="What do you want to make?"><button>Generate</button></section>
  <section class="card"><h2>Recent runs</h2><ul><li>Launch film <span>2 min ago</span></li><li>Teaser cut <span>1 h ago</span></li><li>Brand reel <span>yesterday</span></li></ul></section>
</main></body></html>`;

test("a capture writes its components, tokens and fonts beside it, and a rebuilt control keeps the page's face, its auto margins and no browser border", { skip: !hasChrome && "needs Google Chrome", timeout: 90000 }, async () => {
  const dir = tmp("dom-snapshot");
  const html = path.join(dir, "app.html");
  fs.writeFileSync(html, PAGE);
  const cdp = await browser.launch();
  try {
    const file = path.join(dir, "app.jpg");
    await browser.capture(cdp, pathToFileURL(html).href, "desktop", file);
    const d = browser.domFolder(file);
    const meta = JSON.parse(fs.readFileSync(path.join(d, "components.json"), "utf8"));
    const roles = meta.components.map((c) => c.role);
    assert.ok(roles.includes("form") && roles.includes("list"), `components: ${roles}`);
    assert.deepEqual(meta.fonts.map((f) => f.family), ["Acme Sans"]);
    assert.ok(fs.statSync(path.join(d, "fonts", meta.fonts[0].file)).size > 1000, "the face's bytes are kept");
    const css = fs.readFileSync(path.join(d, "style.css"), "utf8");
    assert.match(css, /@font-face\{font-family:"Acme Sans";src:url\(fonts\//);
    assert.match(css, /margin-left:auto/, "a margin the page left auto is not frozen to pixels (a font a pixel wider would wrap the line)");
    const form = fs.readFileSync(path.join(d, meta.components.find((c) => c.role === "form").file), "utf8");
    const rule = (cls) => css.match(new RegExp(`\\.${cls}\\{[^}]*\\}`))[0];
    const input = rule(/<input class="(c\d+)"/.exec(form)[1]);
    const button = rule(/<button class="(c\d+)"/.exec(form)[1]);
    assert.match(input, /font-family:"Acme Sans"/, "a control does not inherit a font: it is written out");
    assert.match(button, /font-family:"Acme Sans"/);
    assert.match(button, /border:0 none/, "the browser's own button border is switched off");
    assert.match(fs.readFileSync(path.join(d, "tokens.css"), "utf8"), /--accent: #7c3aed/);
  } finally { await cdp.close(); }
});

test("a component holding a frame or a shadow root says what its snapshot cannot hold", { skip: !hasChrome && "needs Google Chrome", timeout: 90000 }, async () => {
  const dir = tmp("dom-gaps");
  const html = path.join(dir, "gaps.html");
  fs.writeFileSync(html, `<!doctype html><body style="margin:0"><main style="width:900px;height:500px"><h2>Plain heading</h2><p>Some text in the panel.</p><button>Go</button><iframe style="width:300px;height:100px" srcdoc="x"></iframe><my-widget></my-widget></main><script>document.querySelector("my-widget").attachShadow({mode:"open"}).innerHTML="<b>inside</b>"</script></body>`);
  const cdp = await browser.launch();
  try {
    const file = path.join(dir, "gaps.jpg");
    await browser.capture(cdp, pathToFileURL(html).href, "desktop", file);
    const meta = JSON.parse(fs.readFileSync(path.join(browser.domFolder(file), "components.json"), "utf8"));
    assert.deepEqual([...new Set(meta.components.flatMap((c) => c.gaps || []))].sort(), ["iframe", "shadow-root"]);
  } finally { await cdp.close(); }
});

test("a capture whose map hits the parts cap says so", { skip: !hasChrome && "needs Google Chrome", timeout: 90000 }, async () => {
  const dir = tmp("boxes-capped");
  const html = path.join(dir, "long.html");
  fs.writeFileSync(html, `<!doctype html><body>${Array.from({ length: browser.MAX_BOXES + 50 }, (_, i) => `<h3 style="display:inline-block;margin:0;width:20px;height:6px;font:5px/6px sans-serif">${i}</h3>`).join("")}</body>`);
  const { logger } = require("../lib/util/log");
  const said = [], info = logger.info;
  logger.info = (m) => said.push(String(m));
  const cdp = await browser.launch();
  try {
    const file = path.join(dir, "long.jpg");
    await browser.capture(cdp, pathToFileURL(html).href, "desktop", file);
    assert.equal(JSON.parse(fs.readFileSync(browser.boxesFile(file), "utf8")).length, browser.MAX_BOXES);
    assert.ok(said.some((m) => /first 400 parts/.test(m)), said.join(" | "));
  } finally { logger.info = info; await cdp.close(); }
});
