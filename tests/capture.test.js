// Page captures, in Google Chrome: an error page or a bot wall is never kept as material, every shot goes
// as a plain browser, a Chrome that cannot start says so at once, a dead browser is closed before the next
// one starts, its profile goes through the one tree delete, and CONNECT keeps its port. The agent's shot tool
// writes plain .jpg files only, and the factory's own fetches fail on any status rather than crash.
const { withConfig } = require("./_env"); // isolated even when run on its own
const test = require("node:test");
const assert = require("node:assert/strict");
const fs = require("node:fs");
const path = require("node:path");
const { pathToFileURL } = require("node:url");

const { tmp, hasChrome } = require("./_fixtures");
const browser = require("../lib/captureBrowser");
const { connectTarget } = require("../lib/captureProxy");
const noChrome = !hasChrome && "needs Google Chrome (captures run in it)";
// (no name is looked up here: Chrome's own services (sync, updates, hints) reach the capture proxy, which resolves each
// name it is asked for, and get no address, so nothing leaves the machine; the pages are files and literal addresses)
require("dns").promises.lookup = async (host) => { throw Object.assign(new Error(`getaddrinfo ENOTFOUND ${host}`), { code: "ENOTFOUND" }); };

test("an error status or a short wall page is no material; a long page that mentions a CAPTCHA is", () => {
  const { refusedPage } = browser;
  const article = `${"The study measured how often bots solve the puzzle. ".repeat(60)}`;
  for (const status of [403, 404, 429, 500, 503]) assert.match(refusedPage({ status, title: "Example", text: article }), new RegExp(`HTTP ${status}`));
  assert.match(refusedPage({ status: 200, title: "Just a moment...", text: "Checking your browser before accessing example.com." }), /a wall/);
  assert.match(refusedPage({ status: 200, title: "Example", text: "Access denied. You don't have permission to access this page." }), /a wall/);
  assert.match(refusedPage({ status: 0, title: "Verify you are human", text: "" }), /a wall/);
  assert.equal(refusedPage({ status: 200, title: "Why CAPTCHAs stopped working", text: `Captcha solvers are cheap now. ${article}` }), "");
  assert.equal(refusedPage({ status: 200, title: "A short changelog", text: "Version 2 fixes the cache." }), "");
  assert.equal(refusedPage({ status: 0, title: "Local page", text: "Hello" }), "", "a page with no HTTP status (a file) is judged by its words only");
});

test("CONNECT keeps port 80 (as http, \":80\" would read as no port and the tunnel would go to 443)", () => {
  assert.deepEqual(connectTarget("example.com:80"), { hostname: "example.com", port: 80 });
  assert.deepEqual(connectTarget("example.com:443"), { hostname: "example.com", port: 443 });
  assert.deepEqual(connectTarget("example.com"), { hostname: "example.com", port: 443 });
  assert.deepEqual(connectTarget("EXAMPLE.com:8080"), { hostname: "example.com", port: 8080 });
  assert.deepEqual(connectTarget("[2001:db8::1]:80"), { hostname: "[2001:db8::1]", port: 80 });
});

test("a Chrome that cannot be started is NO_BROWSER at once, never a wait for an exit that cannot come", async () => {
  const missing = path.join(tmp("no-chrome"), "chrome.exe");
  const t0 = Date.now();
  await withConfig({ "machine.chromeBin": missing }, () => assert.rejects(browser.launch(), (e) => e.code === "NO_BROWSER" && e.message.includes(missing) && /machine\.chromeBin/.test(e.message)));
  assert.ok(Date.now() - t0 < 6500, `${Date.now() - t0} ms`);
});

test("a Chrome that dies before it answers (its profile still held, a loaded machine) is started again twice, a pause longer each time, then said", async () => {
  // (node stands in: it refuses Chrome's flags and exits at once, so no Chrome answers any attempt)
  const t0 = Date.now();
  await withConfig({ "machine.chromeBin": process.execPath }, () => assert.rejects(browser.launch(), (e) => e.code !== "NO_BROWSER" && /^headless Chrome did not start \(Chrome gone/.test(e.message)));
  assert.ok(Date.now() - t0 >= 4400, `three tries, 1.5 s then 3 s between them: ${Date.now() - t0} ms`);
});

test("every shot goes as a plain browser, and a wall page is refused without a file", { skip: noChrome, timeout: 90000 }, async () => {
  const dir = tmp("walls");
  const page = (name, html) => { const f = path.join(dir, name); fs.writeFileSync(f, html); return pathToFileURL(f).href; };
  const plain = page("plain.html", `<!doctype html><title>Plain</title><p>${"Body text. ".repeat(300)}</p>`);
  const wall = page("wall.html", "<!doctype html><title>Just a moment...</title><p>Checking your browser before accessing the site.</p>");
  const cdp = await browser.launch();
  try {
    for (const kind of ["desktop", "card", "mobile"]) {
      const tab = await browser.openTab(cdp, browser.SHOTS[kind], true);
      try {
        await browser.navigate(cdp, tab, plain, browser.SHOTS[kind]);
        const { result } = await tab.s("Runtime.evaluate", { returnByValue: true, expression: "navigator.userAgent" });
        assert.ok(!/HeadlessChrome/.test(result.value), `${kind}: ${result.value}`);
        assert.match(result.value, kind === "mobile" ? /iPhone/ : /Chrome\/\d+/);
      } finally {
        await tab.close();
      }
    }
    const shot = path.join(dir, "wall.jpg");
    await assert.rejects(browser.capture(cdp, wall, "desktop", shot), (e) => e.code === "PAGE_REFUSED");
    assert.equal(fs.existsSync(shot), false, "no capture of the wall is written");
    // the main document's status is read from the page: a 404 served in Chrome itself (never sent)
    const tab = await browser.openTab(cdp, browser.SHOTS.desktop, true);
    const html = Buffer.from(`<title>Not here</title><p>${"Missing. ".repeat(400)}</p>`).toString("base64");
    const serve = (m) => { if (m.sessionId === tab.sessionId && m.method === "Fetch.requestPaused") tab.s("Fetch.fulfillRequest", { requestId: m.params.requestId, responseCode: 404, responseHeaders: [{ name: "Content-Type", value: "text/html" }], body: html }).catch(() => {}); };
    cdp.on(serve);
    try {
      await tab.s("Fetch.enable", { patterns: [{ urlPattern: "*" }] });
      const info = await browser.navigate(cdp, tab, "https://refused.invalid/page", browser.SHOTS.desktop);
      assert.equal(info.status, 404);
      assert.equal(browser.refusedPage(info), "HTTP 404", "a long error page is refused by its status");
    } finally {
      cdp.off(serve);
      await tab.close();
    }
    const kept = path.join(dir, "plain.jpg");
    const info = await browser.capture(cdp, plain, "desktop", kept);
    assert.ok(fs.existsSync(kept) && info.width === 2160, "the page itself is captured");
    assert.equal(info.credit, "", "no share image, no credit");
    // the share image's credit: its alt text and the caption of the figure that shows it (found by its file name)
    const credited = page("credited.html", `<!doctype html><title>Chips</title><meta property="og:image" content="https://example.com/img/lead-1200.jpg?w=1200"><meta property="og:image:alt" content="A wafer of chips">
      <figure><img src="https://example.com/logo.png"><figcaption>Our logo</figcaption></figure>
      <p>${"Body text. ".repeat(300)}</p><figure><img src="https://example.com/img/lead-1200.jpg"><figcaption>The new wafer. Photo: Reuters</figcaption></figure>`);
    const shown = await browser.capture(cdp, credited, "desktop", path.join(dir, "credited.jpg"));
    assert.equal(shown.credit, "A wafer of chips The new wafer. Photo: Reuters");
    // each picture says whether it is the article's own or a sidebar's, related post's or footer's (assets.js pageImages keeps the article's)
    const parts = page("parts.html", `<!doctype html><title>Parts</title><article><p>${"Body text. ".repeat(300)}</p><img src="https://example.com/lead.jpg"><div class="Related-Posts"><img src="https://example.com/rel.jpg"></div></article><aside><img src="https://example.com/side.jpg"></aside>`);
    const laid = await browser.capture(cdp, parts, "desktop", path.join(dir, "parts.jpg"));
    assert.equal(laid.title, "Parts", "the page's read still holds");
    assert.deepEqual(Object.fromEntries(laid.images.map((i) => [i.url.split("/").pop(), [i.body, i.aside]])), { "lead.jpg": [true, false], "rel.jpg": [true, true], "side.jpg": [false, true] });
  } finally {
    await cdp.close();
  }
});

test("a captured page saves nothing: a download it starts itself is refused", { skip: noChrome, timeout: 90000 }, async () => {
  const dir = tmp("downloads");
  const saved = path.join(dir, "saved");
  fs.mkdirSync(saved);
  // (the throwaway profile sends its downloads here: one that got through lands in this test's folder, never in
  // the Downloads folder of whoever runs the tests)
  const realMkdtemp = fs.mkdtempSync;
  fs.mkdtempSync = (prefix, ...rest) => {
    const profile = realMkdtemp(prefix, ...rest);
    if (String(prefix).includes("factory-shot-")) {
      fs.mkdirSync(path.join(profile, "Default"));
      fs.writeFileSync(path.join(profile, "Default", "Preferences"), JSON.stringify({ download: { default_directory: saved, prompt_for_download: false } }));
    }
    return profile;
  };
  let cdp;
  try { cdp = await browser.launch(); } finally { fs.mkdtempSync = realMkdtemp; }
  try {
    const page = path.join(dir, "page.html");
    fs.writeFileSync(page, `<!doctype html><title>Plain</title><p>${"Body text. ".repeat(300)}</p><a id="d" href="data:text/plain,dropped" download="dropped.txt">x</a><script>addEventListener("load", () => document.getElementById("d").click());</script>`);
    await browser.capture(cdp, pathToFileURL(page).href, "desktop", path.join(dir, "shot.jpg"));
    await new Promise((r) => setTimeout(r, 2000));
  } finally {
    await cdp.close();
  }
  assert.deepEqual(fs.readdirSync(saved), [], "the page's own download is never saved");
});

test("a capture browser's profile goes through the factory's one tree delete, also when Chrome never started", async () => {
  const cleanup = require("../lib/cleanup");
  const real = cleanup.removeTree;
  const removed = [];
  cleanup.removeTree = (p) => { removed.push(p); return real(p); };
  try {
    const missing = path.join(tmp("no-chrome"), "chrome.exe");
    await withConfig({ "machine.chromeBin": missing }, () => assert.rejects(browser.launch(), (e) => e.code === "NO_BROWSER"));
  } finally {
    cleanup.removeTree = real;
  }
  assert.equal(removed.length, 1, "lib/cleanup.removeTree");
  assert.match(path.basename(removed[0]), /^factory-shot-/);
  assert.equal(fs.existsSync(removed[0]), false, "the profile is gone");
});

test("a capture browser's profile Chrome still holds at its close is removed once Chrome is gone", { skip: noChrome, timeout: 120000 }, async () => {
  const cleanup = require("../lib/cleanup");
  const real = cleanup.removeTree;
  const tries = [];
  // (this browser's profile, as launch() makes it: the temp folder is shared with other test files' Chromes running
  // at the same time, so a listing of it could name theirs)
  let mine = null;
  const realMkdtemp = fs.mkdtempSync;
  fs.mkdtempSync = (prefix, ...rest) => { const p = realMkdtemp(prefix, ...rest); if (String(prefix).includes("factory-shot-")) mine = p; return p; };
  let cdp;
  try { cdp = await browser.launch(); } finally { fs.mkdtempSync = realMkdtemp; }
  assert.ok(mine, "its own profile");
  // (the first delete fails as a Chrome slow to exit makes it fail: EPERM on a file it still holds)
  let gone;
  const removed = new Promise((r) => { gone = r; });
  cleanup.removeTree = (p) => {
    if (p !== mine) return real(p);
    tries.push(p);
    if (tries.length === 1) throw Object.assign(new Error("EPERM: operation not permitted"), { code: "EPERM" });
    real(p);
    gone();
  };
  try {
    await cdp.close();
    // (under load Chrome can outlast close()'s own waits, and its helpers Chrome's own exit: the deletes after the exit,
    // a second apart, end once one gets through, whenever that is)
    await removed;
  } finally {
    cleanup.removeTree = real;
  }
  assert.ok(tries.length >= 2, "removed again after the exit");
  assert.ok(tries.every((p) => p === tries[0]));
  assert.match(path.basename(tries[0]), /^factory-shot-/);
  assert.equal(fs.existsSync(tries[0]), false, "the profile is gone");
});

test("a capture's parts the page will not give are an empty map, said in the log, never a failed capture", async () => {
  const { logger } = require("../lib/util/log");
  const said = [];
  const info = logger.info;
  logger.info = (m) => said.push(String(m));
  try {
    const threw = { s: async () => ({ result: { type: "object" }, exceptionDetails: { exception: { description: "TypeError: visualViewport is null\n    at <anonymous>:1:2" } } }) };
    const gone = { s: async () => { throw new Error("Runtime.evaluate timed out"); } };
    assert.deepEqual(await browser.measureBoxes(threw, null, 2), []);
    assert.deepEqual(await browser.measureBoxes(gone, [0, 0, 900, 2000], 2), []);
  } finally {
    logger.info = info;
  }
  assert.deepEqual(said, ["Factory: a capture's parts were not measured (TypeError: visualViewport is null).", "Factory: a capture's parts were not measured (Runtime.evaluate timed out)."]);
});

test("a status no Response can carry (600-999) is a failed fetch, never an exception that ends the process", { timeout: 15000 }, async () => {
  const net = require("node:net");
  const http = require("node:http");
  const { secureFetch } = require("../lib/util/pageFetch");
  for (const status of [999, 600]) {
    const server = net.createServer((s) => s.once("data", () => s.end(`HTTP/1.1 ${status} Odd\r\nContent-Length: 2\r\n\r\nok`)));
    server.unref();
    await new Promise((r) => server.listen(0, "127.0.0.1", r));
    const realRequest = http.request;
    // (secureFetch refuses loopback: its request for a public address goes to this server instead; the
    // request is made at once, so the stub is gone before anything is awaited)
    http.request = (target, opts, cb) => realRequest({ host: "127.0.0.1", port: server.address().port, path: "/", method: "GET", signal: opts.signal }, cb);
    let got;
    try { got = secureFetch("http://93.184.216.34/page"); } finally { http.request = realRequest; }
    await assert.rejects(got, new RegExp(`HTTP ${status}`));
    server.close();
  }
});

test("gathering material: in an ad, an embedded clip keeps the author and licence its source states, not the embedding page's host", async () => {
  const saved = { launch: browser.launch, capture: browser.capture };
  const media = require("../lib/mediaDownload");
  const grab = require("../lib/grab");
  const real = { downloadVideo: media.downloadVideo, licensed: grab.licensedSource };
  const assetsPath = require.resolve("../lib/assets");
  try {
    browser.launch = async () => ({ isDead: () => false, close: async () => {} });
    browser.capture = async (cdp, url, kind, file) => { fs.writeFileSync(file, "jpg"); return { title: "Page", url, width: 2160, height: 1350, video: "https://93.184.216.34/clip.mp4" }; };
    media.downloadVideo = async (src, file) => { fs.writeFileSync(file, "mp4"); return { seconds: 3 }; };
    grab.licensedSource = async (src) => ({ file: src, page: src, licence: "CC BY 4.0", credit: "Clip by Ada (CC BY 4.0)" });
    delete require.cache[assetsPath];
    const { gatherAssets } = require("../lib/assets");
    process.env.FACTORY_CAMPAIGN = JSON.stringify({ ad: true });
    let got;
    try { got = await gatherAssets({ slug: "s", links: ["https://93.184.216.34/a"], media: [] }, tmp("clip-credit"), { maxPages: 1 }); } finally { delete process.env.FACTORY_CAMPAIGN; }
    const clip = (got.assets || got).find((x) => x.kind === "page-video");
    assert.equal(clip.credit, "Clip by Ada (CC BY 4.0)");
    assert.equal(clip.licence, "CC BY 4.0");
  } finally {
    Object.assign(browser, saved);
    media.downloadVideo = real.downloadVideo;
    grab.licensedSource = real.licensed;
    delete require.cache[assetsPath];
  }
});

test("gathering material: in an ad, a share image or a post's photo whose address or credit names a picture agency is never fetched, and the log says why; a film that is no ad takes them all", async () => {
  const saved = { launch: browser.launch, capture: browser.capture };
  const media = require("../lib/mediaDownload");
  const { logger } = require("../lib/util/log");
  const real = { downloadImage: media.downloadImage, info: logger.info };
  const assetsPath = require.resolve("../lib/assets");
  const grab = require("../lib/grab");
  const licensed = grab.licensedSource;
  const fetched = [];
  const said = [];
  try {
    browser.launch = async () => ({ isDead: () => false, close: async () => {} });
    const pages = { a: { og: "https://93.184.216.34/uploads/GettyImages-1234.jpg" }, b: { og: "https://93.184.216.34/lead.jpg", credit: "The new chip. Photo: Reuters" }, c: { og: "https://93.184.216.34/diagram.png", credit: "How the scheduler works" } };
    browser.capture = async (cdp, url, kind, file) => { fs.writeFileSync(file, "jpg"); return { title: "Page", url, width: 2160, height: 1350, ...pages[url.slice(-1)] }; };
    media.downloadImage = async (src) => { fetched.push(src); };
    logger.info = (m) => said.push(m);
    // (the ad's share images need a licence the source states: only the diagram's page grants one)
    grab.licensedSource = async (src) => (src.endsWith("/diagram.png") ? { file: src, page: src, licence: "CC0", credit: "diagram (CC0)" } : null);
    // assets.js takes these when it loads: load it again with them in place
    delete require.cache[assetsPath];
    const { gatherAssets } = require("../lib/assets");
    const links = ["a", "b", "c"].map((p) => `https://93.184.216.34/${p}`);
    const gather = () => gatherAssets({ slug: "s", links, media: ["https://93.184.216.34/shutterstock_99.jpg", "https://93.184.216.34/own.jpg"] }, tmp("agency"), { maxPages: 3 });
    await gather();
    assert.equal(fetched.length, 5, "no ad: every picture is fetched");
    fetched.length = 0;
    said.length = 0;
    process.env.FACTORY_CAMPAIGN = JSON.stringify({ ad: true });
    try { await gather(); } finally { delete process.env.FACTORY_CAMPAIGN; }
    assert.deepEqual(fetched, ["https://93.184.216.34/own.jpg", "https://93.184.216.34/diagram.png"], "only the story's own pictures are fetched");
    const why = said.filter((m) => /picture agency/.test(m));
    assert.equal(why.length, 3);
    assert.match(why[0], /shutterstock_99\.jpg .*its address names Shutterstock/);
    assert.match(why[1], /og:image of https:\/\/93\.184\.216\.34\/a .*its address names GettyImages/);
    assert.match(why[2], /its credit names Reuters/);
  } finally {
    grab.licensedSource = licensed;
    Object.assign(browser, saved);
    media.downloadImage = real.downloadImage;
    logger.info = real.info;
    delete require.cache[assetsPath];
  }
});

test("gathering pages: a page's id and file come from its address, never its position in the call", async () => {
  const saved = { launch: browser.launch, capture: browser.capture };
  const assetsPath = require.resolve("../lib/assets");
  try {
    browser.launch = async () => ({ isDead: () => false, close: async () => {} });
    browser.capture = async (cdp, url, kind, file) => { fs.writeFileSync(file, url); return { title: "Page", url, width: 2160, height: 1350 }; };
    delete require.cache[assetsPath];
    const { gatherAssets, pageKey } = require("../lib/assets");
    const first = await gatherAssets({ slug: "s", links: ["https://93.184.216.34/a"] }, tmp("keyed-a"), { maxPages: 1 });
    const other = await gatherAssets({ slug: "s", links: ["https://93.184.216.34/b"] }, tmp("keyed-b"), { maxPages: 1 });
    const again = await gatherAssets({ slug: "s", links: ["https://93.184.216.34/a"] }, tmp("keyed-c"), { maxPages: 1 });
    const ids = (g) => g.map((a) => a.id);
    assert.equal(ids(first).filter((id) => ids(other).includes(id)).length, 0, "two different first pages never share an id");
    assert.deepEqual(ids(again), ids(first), "the same page keeps its id");
    assert.ok(ids(first).every((id) => id.startsWith(pageKey("https://93.184.216.34/a"))));
  } finally {
    Object.assign(browser, saved);
    delete require.cache[assetsPath];
  }
});

test("gathering pages: a dead browser is closed before the next starts; a refused page leaves nothing, not even its share image", async () => {
  const saved = { launch: browser.launch, capture: browser.capture };
  const assetsPath = require.resolve("../lib/assets");
  const events = [];
  let clients = 0;
  try {
    // assets.js takes launch and capture when it loads: load it again with these in their place.
    browser.launch = async () => {
      const n = ++clients;
      events.push(`launch ${n}`);
      let dead = false;
      return { n, isDead: () => dead, kill: () => { dead = true; }, close: async () => { events.push(`close ${n}`); } };
    };
    browser.capture = async (cdp, url, kind, file) => {
      events.push(`${kind} ${url.slice(-1)}`);
      if (url.endsWith("b")) throw Object.assign(new Error("HTTP 404"), { code: "PAGE_REFUSED" });
      fs.writeFileSync(file, "jpg");
      if (kind === "desktop") cdp.kill(); // Chrome died after this shot
      return { title: "Page", url, width: 2160, height: 1350, og: url.endsWith("a") ? "" : "https://93.184.216.34/og.png" };
    };
    delete require.cache[assetsPath];
    const { gatherAssets } = require("../lib/assets");
    const out = tmp("gather");
    // literal public addresses: the egress check passes without a DNS lookup
    // (a page under a second spelling, its trailing slash, is captured once)
    const got = await gatherAssets({ slug: "s", links: ["https://93.184.216.34/a", "https://93.184.216.34/a/", "https://93.184.216.34/b"] }, out, { maxPages: 2 });
    const { pageKey } = require("../lib/assets");
    assert.deepEqual(got.map((a) => a.id), ["desktop", "card", "mobile"].map((k) => `${pageKey("https://93.184.216.34/a")}-${k}`));
    assert.deepEqual(events, ["launch 1", "desktop a", "close 1", "launch 2", "card a", "mobile a", "desktop b", "close 2"],
      "the dead client is closed (its proxy and profile go) before a new one; the refused page stops at its first shot and keeps the browser");
  } finally {
    Object.assign(browser, saved);
    delete require.cache[assetsPath];
  }
});

test("a capture maps its parts beside it: each visible heading, button, field, image, row, card and text block in the capture's own px with the colour behind it; nothing hidden, clipped or outside", { skip: noChrome, timeout: 120000 }, async () => {
  const { hasFfmpeg } = require("./_fixtures");
  const { execFileSync } = require("node:child_process");
  const dir = tmp("boxes");
  const page = (name, html) => { const f = path.join(dir, name); fs.writeFileSync(f, html); return pathToFileURL(f).href; };
  const url = page("page.html", `<!doctype html><html><head><meta name="viewport" content="width=device-width"><title>On hold</title><style>
    body { margin: 0; background: #f4f5f7; font: 16px sans-serif; }
    .hero { height: 50vh; display: flex; align-items: flex-end; justify-content: center; }
    .verify { background: #ff0000; color: #fff; border: 0; width: 300px; height: 120px; font-size: 24px; }
    .card { margin: 20px; padding: 16px; max-width: 300px; background: #ffffff; border-radius: 12px; box-shadow: 0 2px 8px rgba(0,0,0,.2); }
    .wrap { height: 40px; overflow: hidden; } .wrap p { margin: 0; height: 40px; }
  </style></head><body>
    <button style="position: absolute; left: 20px; top: 10px; width: 200px; height: 50px; background: #00ff00; border: 0">Probe</button>
    <div class="hero"><button class="verify">Verify account</button></div>
    <h1>Your account is on hold</h1>
    <p>We noticed   unusual
      activity.</p>
    <div class="card"><h2>Step 1</h2><input placeholder="Email address"><div style="background: rgba(0,0,0,0.5)"><p>Half shade</p></div></div>
    <ul><li>First reason</li><li>Second reason</li></ul>
    <img alt="Bank logo" width="200" height="80" src="data:image/svg+xml,${encodeURIComponent('<svg xmlns="http://www.w3.org/2000/svg" width="200" height="80"><rect width="200" height="80" fill="#333"/></svg>')}">
    <svg width="24" height="24"><circle cx="12" cy="12" r="10" fill="#333"/></svg>
    <p style="visibility: hidden">Hidden words</p><p style="display: none">Gone words</p><p style="opacity: 0">Clear words</p>
    <div class="wrap"><p>Shown line</p><p>Clipped line</p></div>
    <p style="position: absolute; left: -900px; top: 300px">Offscreen words</p>
    <p>${"Footer text. ".repeat(400)}</p>
  </body></html>`);
  const cdp = await browser.launch();
  try {
    const wall = page("wall.html", "<!doctype html><title>Just a moment...</title><p>Checking your browser before accessing the site.</p>");
    await assert.rejects(browser.capture(cdp, wall, "desktop", path.join(dir, "wall.jpg")), (e) => e.code === "PAGE_REFUSED");
    assert.equal(fs.existsSync(path.join(dir, "wall.boxes.json")), false, "a refused page leaves no map either");
    const got = {};
    for (const kind of ["desktop", "mobile"]) {
      const file = path.join(dir, `page-${kind}.jpg`);
      const info = await browser.capture(cdp, url, kind, file);
      assert.equal(browser.boxesFile(file), path.join(dir, `page-${kind}.boxes.json`));
      const boxes = JSON.parse(fs.readFileSync(browser.boxesFile(file), "utf8"));
      got[kind] = { info, boxes, file };
      for (const b of boxes) {
        assert.deepEqual(Object.keys(b), ["tag", "role", "text", "box", "bg"], "the map's fixed format");
        assert.ok(["text", "heading", "button", "input", "image", "icon", "row", "card"].includes(b.role), b.role);
        assert.ok(b.box.every(Number.isInteger) && b.box[2] > 0 && b.box[3] > 0, `${b.text}: ${b.box}`);
        assert.ok(b.box[0] >= 0 && b.box[1] >= 0 && b.box[0] + b.box[2] <= info.width && b.box[1] + b.box[3] <= info.height, `${b.text} inside the ${info.width}x${info.height} capture: ${b.box}`);
        assert.match(b.bg, /^#[0-9a-f]{6}$/);
        assert.ok(b.text.length <= 80);
      }
      assert.deepEqual(boxes.map((b) => b.box[1]), boxes.map((b) => b.box[1]).sort((a, b) => a - b), "top to bottom");
      const texts = boxes.map((b) => b.text).join(" | ");
      for (const gone of ["Hidden words", "Gone words", "Clear words", "Clipped line", "Offscreen words"]) assert.ok(!texts.includes(gone), `${kind}: "${gone}" is not visible: ${texts}`);
    }
    const find = (kind, text, role) => got[kind].boxes.find((b) => b.text === text && (!role || b.role === role));
    // CSS px x the capture's pixel ratio (1.5 on the desktop shot, 3 on the phone's)
    assert.deepEqual(find("desktop", "Probe"), { tag: "button", role: "button", text: "Probe", box: [30, 15, 300, 75], bg: "#00ff00" });
    assert.deepEqual(find("mobile", "Probe").box, [60, 30, 600, 150]);
    // the phone's whole-page shot as Chrome draws it past the viewport, never laid out again: its 50vh hero is half of 844 px
    const verify = find("mobile", "Verify account", "button");
    assert.deepEqual([verify.box[1], verify.box[3], verify.bg], [(422 - 120) * 3, 360, "#ff0000"]);
    if (hasFfmpeg) {
      const [x, y] = [verify.box[0] + 30, verify.box[1] + 30];
      const px = execFileSync("ffmpeg", ["-v", "error", "-i", got.mobile.file, "-vf", `crop=2:2:${x}:${y},scale=1:1`, "-f", "rawvideo", "-pix_fmt", "rgb24", "-"]);
      assert.ok(px[0] > 220 && px[1] < 40 && px[2] < 40, `the capture shows the red button where its box says (${[...px]})`);
    }
    for (const kind of ["desktop", "mobile"]) {
      assert.equal(find(kind, "Your account is on hold").role, "heading");
      assert.equal(find(kind, "Your account is on hold").bg, "#f4f5f7", "the page's ground");
      assert.equal(find(kind, "We noticed unusual activity.").role, "text", "whitespace folded");
      assert.deepEqual([find(kind, "Step 1").bg, find(kind, "Email address").role], ["#ffffff", "input"]);
      assert.equal(find(kind, "Half shade").bg, "#808080", "a translucent ground laid over the card's white");
      assert.ok(got[kind].boxes.some((b) => b.role === "card" && b.text.startsWith("Step 1")), "the card");
      assert.deepEqual(["First reason", "Second reason"].map((t) => find(kind, t, "row")?.tag), ["li", "li"]);
      assert.equal(find(kind, "Bank logo").role, "image");
      assert.ok(got[kind].boxes.some((b) => b.tag === "svg" && b.role === "icon"));
    }
    assert.ok(find("mobile", "Shown line"), "the line its clipping box shows (the desktop shot ends above it)");
    // a page that names no viewport width is laid out 980 px wide on the phone: its shot is the left 390 px, as the map says
    const wide = page("wide.html", `<!doctype html><body style="margin:0;background:#fff"><button style="position:absolute;left:20px;top:10px;width:200px;height:50px;background:#00ff00;border:0">Probe</button><p style="position:absolute;left:600px;top:40px">Past the shot</p></body>`);
    await browser.capture(cdp, wide, "mobile", path.join(dir, "wide.jpg"));
    const wideBoxes = JSON.parse(fs.readFileSync(path.join(dir, "wide.boxes.json"), "utf8"));
    assert.deepEqual(wideBoxes.map((b) => [b.text, b.box]), [["Probe", [60, 30, 600, 150]]]);
    // a crowded page keeps 400 parts, the most telling first: its heading among them
    const crowd = page("crowd.html", `<!doctype html><body style="margin:0"><ul style="margin:0;padding:0">${'<li style="display:inline-block;width:20px;height:20px">x</li>'.repeat(1000)}</ul><h1>Under the crowd</h1></body>`);
    await browser.capture(cdp, crowd, "desktop", path.join(dir, "crowd.jpg"));
    const crowded = JSON.parse(fs.readFileSync(path.join(dir, "crowd.boxes.json"), "utf8"));
    assert.equal(crowded.length, browser.MAX_BOXES);
    assert.ok(crowded.some((b) => b.role === "heading" && b.text === "Under the crowd"));
  } finally {
    await cdp.close();
  }
});

test("a field or button over a gradient takes its knock colour from the screenshot's pixels; a ground that matches them stays exactly as measured", async () => {
  const sharp = require("sharp");
  // a 400 x 200 page whose ground runs from red (left) to blue (right); a solid white card sits at the bottom
  const raw = Buffer.alloc(400 * 200 * 3);
  for (let y = 0; y < 200; y++) for (let x = 0; x < 400; x++) {
    const i = (y * 400 + x) * 3, card = y >= 140;
    raw.set(card ? [255, 255, 255] : [Math.round(255 * (1 - x / 399)), 40, Math.round(255 * (x / 399))], i);
  }
  const image = await sharp(raw, { raw: { width: 400, height: 200, channels: 3 } }).jpeg({ quality: 95 }).toBuffer();
  const boxes = [
    { tag: "input", role: "input", text: "email", box: [300, 40, 80, 40], bg: "#ffffff" }, // transparent over the gradient: the page said white
    { tag: "button", role: "button", text: "go", box: [20, 40, 80, 40], bg: "#ffffff" },
    { tag: "input", role: "input", text: "name", box: [20, 150, 100, 36], bg: "#ffffff" }, // a real white field: measured right
    { tag: "div", role: "card", text: "", box: [300, 40, 80, 40], bg: "#123456" }, // not a control: left alone
  ];
  await browser.groundsFromPixels(boxes, image);
  const rgb = (hex) => [1, 3, 5].map((i) => parseInt(hex.slice(i, i + 2), 16));
  const near = (got, want, tol) => got.every((v, i) => Math.abs(v - want[i]) <= tol);
  assert.ok(near(rgb(boxes[0].bg), [255 * (1 - 340 / 399), 40, 255 * (340 / 399)], 12), `the field over the gradient: ${boxes[0].bg}`);
  assert.ok(near(rgb(boxes[1].bg), [255 * (1 - 60 / 399), 40, 255 * (60 / 399)], 12), `the button over the gradient: ${boxes[1].bg}`);
  assert.equal(boxes[2].bg, "#ffffff", "a measured ground that matches its pixels is not replaced by a sampled near-miss");
  assert.equal(boxes[3].bg, "#123456");
  // a box off the picture, or a picture that will not decode, leaves the map as it was
  const off = [{ role: "input", box: [900, 900, 50, 50], bg: "#abcdef" }];
  await browser.groundsFromPixels(off, image);
  await browser.groundsFromPixels(off, Buffer.from("not a picture"));
  assert.equal(off[0].bg, "#abcdef");
  assert.equal(browser.ringColour({ data: Buffer.alloc(12), width: 2, height: 2, channels: 3 }, [0, 0, 2, 2]), null);
});
