/**
 * Page captures run in Google Chrome, headless, with a fresh profile (util/chrome.js chromeProgram:
 * config.machine.chromeBin, else Google Chrome where it installs), driven over the DevTools protocol on
 * a pipe (no debugging port; Chrome exits when this process does).
 */
const fs = require("fs");
const os = require("os");
const path = require("path");
const { spawn } = require("child_process");
const { logger } = require("./util/log");
const cleanup = require("./cleanup");
const { killTree } = require("./util/proc");
const { chromeProgram } = require("./util/chrome");
const { WALL_RE, retrying } = require("./util/pageFetch");
const { channelLanguage } = require("./channel");
const { startProxy } = require("./captureProxy");
const { domFolder, domSnapshot } = require("./domSnapshot");

const NAV_TIMEOUT_MS = 25000;
const CALL_TIMEOUT_MS = 30000;
const CAPTURE_DEADLINE_MS = 75000;
const LAUNCH_TRIES = 3;
const MOBILE_UA = "Mozilla/5.0 (iPhone; CPU iPhone OS 18_0 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/18.0 Mobile/15E148 Safari/604.1";
// Bot walls turn "HeadlessChrome" away: desktop shots go as the plain Chrome of the same version.
const DESKTOP_UA = "Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/150.0.0.0 Safari/537.36";
const desktopUa = (ua) => (ua ? ua.replace(/HeadlessChrome/g, "Chrome") : DESKTOP_UA);
const SHOTS = {
  desktop: { width: 1440, height: 900, dpr: 1.5, mobile: false },
  // Narrow desktop layout at 2x: the page's own text stays readable at phone size inside a reel.
  card: { width: 900, height: 620, dpr: 2, mobile: false },
  mobile: { width: 390, height: 844, dpr: 3, mobile: true, fullMax: 2600 },
};

/**
 * Launches Chrome behind the proxy. Resolves to a client whose close() always cleans up. A Chrome that
 * cannot be started (none installed, or config.machine.chromeBin naming no program) is a NO_BROWSER error.
 * The product's own app (lib/appCapture.js) passes its `profile` (kept: its sign-in stays), the `allow`ed origin the
 * proxy lets through, `scale` (its screencast is taken at the device's pixels only when the browser's own scale is
 * forced) and `headless: false` for the window a person signs in in.
 */
async function launch(opts = {}) {
  // (a Chrome that dies before it answers is a profile its last owner still holds, or a machine too loaded to start one: a moment later it starts)
  for (let i = 1; ; i++) {
    try { return await launchOnce(opts); } catch (e) { if (!e.early || i >= LAUNCH_TRIES) throw e; await new Promise((r) => setTimeout(r, i * 1500)); }
  }
}

async function launchOnce({ profile: kept = null, allow = null, headless = true, scale = 0 }) {
  const exe = chromeProgram();
  const proxy = await startProxy({ allow });
  if (kept) fs.mkdirSync(kept, { recursive: true });
  const profile = kept || fs.mkdtempSync(path.join(os.tmpdir(), "factory-shot-"));
  const args = [
    ...(headless ? ["--headless"] : []), ...(scale ? [`--force-device-scale-factor=${scale}`] : []), "--remote-debugging-pipe", `--user-data-dir=${profile}`,
    `--proxy-server=http://127.0.0.1:${proxy.port}`, "--proxy-bypass-list=<-loopback>",
    "--disable-quic", "--force-webrtc-ip-handling-policy=disable_non_proxied_udp", "--webrtc-ip-handling-policy=disable_non_proxied_udp",
    "--disable-background-networking", "--dns-prefetch-disable", "--no-first-run", "--no-default-browser-check",
    "--hide-scrollbars", "--mute-audio", "--disable-extensions",
    // (macOS: a throwaway profile never asks the login keychain for Chrome's storage key, so no keychain prompt; Linux:
    // nor GNOME's keyring, whose unlock dialog would hold the app's sign-in window; each ignored elsewhere)
    "--use-mock-keychain", "--password-store=basic", "about:blank",
  ];
  let child;
  try {
    child = spawn(exe, args, { stdio: ["ignore", "ignore", "ignore", "pipe", "pipe"], windowsHide: headless });
  } catch (e) {
    await proxy.close();
    if (!kept) removeProfile(profile);
    throw e;
  }
  const out = child.stdio[3];
  const inp = child.stdio[4];
  let nextId = 1;
  let dead = null;
  const pending = new Map();
  const listeners = new Set();
  // (a program that never started has no pid: it emits "error" and never "exit")
  const exited = new Promise((resolve) => {
    child.once("exit", resolve);
    child.once("error", () => { if (!child.pid) resolve(); });
  });
  const die = (why) => {
    if (dead) return;
    dead = why;
    for (const { reject, timer } of pending.values()) { clearTimeout(timer); reject(new Error(`Chrome gone: ${why}`)); }
    pending.clear();
  };
  child.on("error", (e) => die(e.message));
  child.on("exit", (code) => die(`exited (${code})`));
  out.on("error", (e) => die(e.message));
  inp.on("error", (e) => die(e.message));
  inp.on("close", () => die("pipe closed"));
  let buf = "";
  inp.setEncoding("utf8");
  inp.on("data", (chunk) => {
    buf += chunk;
    let end;
    while ((end = buf.indexOf("\0")) >= 0) {
      const raw = buf.slice(0, end);
      buf = buf.slice(end + 1);
      let msg;
      try { msg = JSON.parse(raw); } catch { continue; }
      if (msg.id && pending.has(msg.id)) {
        const { resolve, reject, timer } = pending.get(msg.id);
        pending.delete(msg.id);
        clearTimeout(timer);
        if (msg.error) reject(new Error(msg.error.message));
        else resolve(msg.result);
      } else if (msg.method) for (const fn of listeners) fn(msg);
    }
  });
  const send = (method, params = {}, sessionId, timeoutMs = CALL_TIMEOUT_MS) => new Promise((resolve, reject) => {
    if (dead) return reject(new Error(`Chrome gone: ${dead}`));
    const id = nextId++;
    const timer = setTimeout(() => { pending.delete(id); reject(new Error(`${method} timed out`)); }, timeoutMs);
    pending.set(id, { resolve, reject, timer });
    out.write(`${JSON.stringify({ id, method, params, ...(sessionId ? { sessionId } : {}) })}\0`);
  });
  let closing = null;
  const close = () => (closing ??= (async () => {
    if (!dead) await send("Browser.close", {}, undefined, 3000).catch(() => {});
    const gone = await Promise.race([exited.then(() => true), new Promise((r) => setTimeout(() => r(false), 5000))]);
    if (!gone) killTree(child);
    await Promise.race([exited, new Promise((r) => setTimeout(r, 3000))]);
    await proxy.close();
    // (a Chrome slower to exit than these waits still holds its profile: it is removed once Chrome is gone, its helpers
    // given up to 30 s more, since on a loaded machine they hold its files a few seconds past the browser's own exit)
    if (!kept) try { cleanup.removeTree(profile); } catch { exited.then(() => removeProfile(profile, 30)); }
  })());
  // The pipe is up as soon as Chrome answers; a browser that never answers is torn down.
  let version;
  try {
    version = await send("Browser.getVersion", {}, undefined, 20000);
    // A captured page is only looked at: nothing it offers is saved (a download it starts itself would land in
    // the Downloads folder of whoever runs the factory).
    await send("Browser.setDownloadBehavior", { behavior: "deny" });
  } catch (e) {
    await close();
    if (!child.pid) throw Object.assign(new Error(`No Chrome to capture pages with: "${exe}" did not start (${e.message}). Install Google Chrome, or set machine.chromeBin in config.js to its program.`), { code: "NO_BROWSER" });
    throw Object.assign(new Error(`headless Chrome did not start (${e.message})`), { early: /^Chrome gone/.test(e.message) });
  }
  return { send, on: (fn) => listeners.add(fn), off: (fn) => listeners.delete(fn), close, exited, isDead: () => !!dead, userAgent: desktopUa(version && version.userAgent) };
}

/** The profile goes through the factory's one tree delete, tried `tries` times a second apart; never throws. */
async function removeProfile(dir, tries = 1) {
  for (let i = 1; ; i++) {
    try { return cleanup.removeTree(dir); } catch (e) {
      if (i >= tries) return logger.warn(`Factory: could not remove ${dir} (${e.code || e.message}).`);
    }
    await new Promise((r) => setTimeout(r, 1000));
  }
}

const withDeadline = (promise, ms, what) => {
  let timer;
  return Promise.race([promise, new Promise((_, reject) => { timer = setTimeout(() => reject(new Error(`${what} took longer than ${Math.round(ms / 1000)}s`)), ms); })]).finally(() => clearTimeout(timer));
};

/** Opens a tab with the shot's viewport and colour scheme (`dark`: true, false, or null for the page's own; `tz` a time zone). Dialogs are dismissed so they can never block it. */
async function openTab(cdp, shot, dark, { tz } = {}) {
  const { targetId } = await cdp.send("Target.createTarget", { url: "about:blank" });
  let sessionId;
  const onDialog = (msg) => {
    if (msg.sessionId === sessionId && msg.method === "Page.javascriptDialogOpening") cdp.send("Page.handleJavaScriptDialog", { accept: false }, sessionId).catch(() => {});
  };
  const close = async () => { cdp.off(onDialog); await cdp.send("Target.closeTarget", { targetId }, undefined, 5000).catch(() => {}); };
  try {
    ({ sessionId } = await cdp.send("Target.attachToTarget", { targetId, flatten: true }));
    cdp.on(onDialog);
    const s = (m, p, t) => cdp.send(m, p, sessionId, t);
    await s("Page.enable");
    await s("Emulation.setDeviceMetricsOverride", { width: shot.width, height: shot.height, deviceScaleFactor: shot.dpr, mobile: shot.mobile });
    await s("Emulation.setUserAgentOverride", { userAgent: shot.mobile ? MOBILE_UA : cdp.userAgent || DESKTOP_UA, acceptLanguage: channelLanguage().accept });
    // (`dark` null: the page's own scheme, as the product's app is captured unless a theme is asked for)
    if (dark !== null) await s("Emulation.setEmulatedMedia", { features: [{ name: "prefers-color-scheme", value: dark ? "dark" : "light" }] });
    // (`tz`: an IANA zone, so a post or page draws its dates as that place reads them)
    if (tz) await s("Emulation.setTimezoneOverride", { timezoneId: tz });
    return { s, sessionId, close };
  } catch (e) {
    await close();
    throw e;
  }
}

/**
 * Drops what a page lays over its content before a capture: consent and privacy banners (the known
 * consent managers' hosts too, which keep theirs in a shadow root or a frame), dialogs and the
 * backdrops that dim the page behind them, newsletter and app prompts. Only fixed and sticky
 * elements are judged, so the article is never touched, and a slim bar at the top (the site's own
 * header, often with a "Subscribe" link) stays unless it is a consent bar. A page that locked its
 * scrolling behind a dialog is unlocked. Ad slots go too, wherever they sit: a reel that pans a
 * page must not show someone's banner. Returns how many elements went.
 */
const CLEAR_OVERLAYS = `(() => {
  let removed = 0;
  const drop = (el) => { el.remove(); removed++; };
  document.querySelectorAll('#usercentrics-root, #onetrust-consent-sdk, #CybotCookiebotDialog, #didomi-host, .qc-cmp2-container, [id^=sp_message_container], #truste-consent-track').forEach(drop);
  const vw = innerWidth, vh = innerHeight;
  const CONSENT = /cookie|consent|gdpr|privacy|your choices|onetrust|didomi|truste|usercentrics|cookiebot|qc-cmp|sp_message/i;
  const PROMPT = /newsletter|subscribe|sign ?up|briefing|get the app|open in app|install the app|notifications|paywall|modal|popup|pop-up|overlay|backdrop|dialog/i;
  // what an element says is read as whole words: "Multimodal" is no modal, "Design updates" no sign-up
  const CONSENT_TEXT = /\\b(cookies?|consent|gdpr|privacy|your choices)\\b/i;
  const PROMPT_TEXT = /\\b(newsletters?|subscribe|sign ?up|briefing|get the app|open in app|install the app|notifications?|paywall|popup|pop-up)\\b/i;
  for (const el of [...document.querySelectorAll('body *')]) {
    if (!el.isConnected) continue;
    const cs = getComputedStyle(el);
    if (cs.position !== 'fixed' && cs.position !== 'sticky') continue;
    const r = el.getBoundingClientRect();
    const seen = Math.max(0, Math.min(r.right, vw) - Math.max(r.left, 0)) * Math.max(0, Math.min(r.bottom, vh) - Math.max(r.top, 0));
    const names = [el.id, typeof el.className === 'string' ? el.className : '', el.getAttribute('role'), el.getAttribute('aria-label')].join(' ');
    // A sticky element with much to say is the page's own (a table of contents, a table's header):
    // only an overlay, or a short sticky bar, is judged by its words.
    const inner = el.innerText || '';
    const text = cs.position === 'fixed' || inner.length < 600 ? inner.slice(0, 300) : '';
    const dialog = el.tagName === 'DIALOG' || /^(alert)?dialog$/.test(el.getAttribute('role') || '') || el.getAttribute('aria-modal') === 'true';
    // a backdrop: fixed, stacked above the page and covering a third of the screen
    const cover = cs.position === 'fixed' && (parseInt(cs.zIndex, 10) || 0) > 0 && seen > vw * vh * 0.3;
    const header = r.top <= 1 && r.height < vh * 0.2;
    if (CONSENT.test(names) || CONSENT_TEXT.test(text) || dialog || cover || (!header && (PROMPT.test(names) || PROMPT_TEXT.test(text)))) drop(el);
  }
  for (const el of [document.documentElement, document.body]) if (el && getComputedStyle(el).overflowY === 'hidden') el.style.setProperty('overflow', 'visible', 'important');
  // ad slots, wherever they sit: named as one (c-ad, ad-slot, div-gpt-ad-...) or an ad network's
  // frame; never a container holding the article (a page wrapper named "with-ads")
  const AD = /^(ads?|advert(isement)?s?|adsbygoogle|ad-?(slot|unit|container|wrapper|banner)|div-gpt-ad.*|google_ads.*)$|[-_](ads?|advert(isement)?)$|^(ads?|advert)[-_]/i;
  const NETWORK = /doubleclick|googlesyndication|google_ads|amazon-adsystem|adnxs|taboola|outbrain|criteo/i;
  for (const el of [...document.querySelectorAll('body *')]) {
    if (!el.isConnected) continue;
    const names = [el.id, ...(typeof el.className === 'string' ? el.className.split(' ') : [])].filter(Boolean);
    const ad = names.some((t) => AD.test(t)) || (el.tagName === 'IFRAME' && NETWORK.test(el.id + ' ' + (el.src || ''))) || el.getAttribute('aria-label') === 'Advertisement';
    if (ad && !el.querySelector('h1, article, main') && (el.innerText || '').length <= 400) drop(el);
  }
  return removed;
})()`;

async function navigate(cdp, tab, url, shot) {
  let timer;
  let onLoad;
  const loaded = new Promise((resolve) => {
    onLoad = (msg) => { if (msg.sessionId === tab.sessionId && msg.method === "Page.loadEventFired") resolve(); };
    cdp.on(onLoad);
    timer = setTimeout(resolve, NAV_TIMEOUT_MS);
  });
  try {
    const nav = await tab.s("Page.navigate", { url }, NAV_TIMEOUT_MS);
    if (nav.errorText) throw new Error(`navigation failed: ${nav.errorText}`);
    await loaded;
  } finally {
    clearTimeout(timer);
    cdp.off(onLoad);
  }
  // Let late layout settle; walk a tall page once so lazy images load; drop what is laid over the page.
  await new Promise((r) => setTimeout(r, 1500));
  if (shot.fullMax) {
    await tab.s("Runtime.evaluate", {
      awaitPromise: true,
      expression: `(async () => { const end = Math.min(document.documentElement.scrollHeight, ${shot.fullMax}); for (let y = 0; y < end; y += 700) { scrollTo(0, y); await new Promise((r) => setTimeout(r, 120)); } scrollTo(0, 0); await new Promise((r) => setTimeout(r, 500)); })()`,
    }, 20000).catch(() => {});
  }
  // twice: a consent manager can put its banner back once after it is removed
  for (const pass of [0, 1]) {
    if (pass) await new Promise((r) => setTimeout(r, 400));
    await tab.s("Runtime.evaluate", { expression: CLEAR_OVERLAYS }).catch(() => {});
  }
  const info = await tab.s("Runtime.evaluate", {
    returnByValue: true,
    // The page's own video (a product demo): og:video, else the first <video> with a real MP4 URL. The
    // main document's HTTP status and opening words tell an error page or a bot wall from the page. The
    // share image's credit is read for the agency screen (assets.js). Its pictures are listed as found (assets.js
    // pageImages picks among them).
    expression: `({ images: ${PAGE_IMAGES}, credit: ${OG_CREDIT},status: (performance.getEntriesByType('navigation')[0] || {}).responseStatus || 0, text: ((document.body && document.body.innerText) || '').replace(/\\s+/g, ' ').trim().slice(0, 2600), title: document.title, url: location.href, og: (document.querySelector('meta[property="og:image"],meta[name="og:image"],meta[name="twitter:image"]') || {}).content || '', video: (document.querySelector('meta[property="og:video:secure_url"],meta[property="og:video:url"],meta[property="og:video"]') || {}).content || ([...document.querySelectorAll('video, video source')].map((v) => v.currentSrc || v.src || '').find((s) => /^https?:[^?#]+\\.mp4([?#]|$)/i.test(s)) || ''), height: Math.max(document.body ? document.body.scrollHeight : 0, document.documentElement.scrollHeight) })`,
  });
  return info.result.value || {};
}

/**
 * In the page: the words that credit its share image (og:image), for the agency screen (assets.js agencyOf):
 * its alt text, and the caption of the figure that shows it (found by the image's file name; else the page's
 * first figure, its lead picture), up to 400 characters.
 */
const OG_CREDIT = `(() => {
  const meta = (q) => (document.querySelector(q) || {}).content || '';
  const name = meta('meta[property="og:image"],meta[name="og:image"],meta[name="twitter:image"]').split(/[?#]/)[0].split('/').pop();
  const figures = [...document.querySelectorAll('figure')];
  const figure = figures.find((f) => name && [...f.querySelectorAll('img, source')].some((i) => [i.currentSrc, i.src, i.srcset].some((u) => String(u || '').includes(name)))) || figures[0];
  return [meta('meta[property="og:image:alt"],meta[name="twitter:image:alt"]'), figure ? figure.innerText : ''].join(' ').replace(/\\s+/g, ' ').trim().slice(0, 400);
})()`;

/**
 * In the page: its pictures as found, for assets.js pageImages: each <img>'s loaded address and natural size, its own srcset and
 * its <picture>'s sources' (the larger files the viewport did not choose), the size it is shown at, the words that name it,
 * and whether it sits in the page's article (`body`) or in a sidebar, menu, footer or related posts (`aside`).
 */
const PAGE_IMAGES = `[...document.images].slice(0, 400).map((i) => {
  const r = i.getBoundingClientRect(), pic = i.parentElement && i.parentElement.tagName === 'PICTURE' ? [...i.parentElement.querySelectorAll('source')] : [];
  return { url: i.currentSrc || i.src || '', w: i.naturalWidth || 0, h: i.naturalHeight || 0, shown: [Math.round(r.width), Math.round(r.height)], sets: [i.srcset || '', ...pic.filter((s) => !/avif|svg/i.test(s.type || '')).map((s) => s.srcset || '')].filter(Boolean), name: [i.id, i.getAttribute('class'), i.alt].filter(Boolean).join(' ').slice(0, 200), body: Boolean(i.closest('article, main, [role=main], [itemprop=articleBody]')), aside: Boolean(i.closest('aside, nav, footer, [role=complementary], [role=navigation], [class*=related i], [class*=recommend i], [id*=related i]')) };
})`;

/**
 * Writes the JPEG, its parts (`<name>.boxes.json`, measureBoxes) and its page's components (`<name>.dom/`, domSnapshot), and
 * returns its pixel size (known from the viewport, no probe needed).
 */
async function screenshot(tab, shot, pageHeight, file) {
  const fullHeight = shot.fullMax && pageHeight > shot.height ? Math.min(pageHeight, shot.fullMax) : 0;
  const params = { format: "jpeg", quality: 88 };
  if (fullHeight) Object.assign(params, { captureBeyondViewport: true, clip: { x: 0, y: 0, width: shot.width, height: fullHeight, scale: 1 } });
  // (measured as the page is laid out now: Chrome draws past the viewport without laying the page out again, a
  // 100vh hero staying the viewport's height)
  const boxes = await measureBoxes(tab, fullHeight ? [0, 0, shot.width, fullHeight] : null, shot.dpr);
  const { data } = await tab.s("Page.captureScreenshot", params, 45000);
  fs.writeFileSync(file, Buffer.from(data, "base64"));
  await groundsFromPixels(boxes, Buffer.from(data, "base64"));
  fs.writeFileSync(boxesFile(file), JSON.stringify(boxes));
  // (the page's own components beside the picture: what a HyperFrames beat rebuilds live, lib/domSnapshot.js)
  await domSnapshot(tab, fullHeight ? [0, 0, shot.width, fullHeight] : null, shot.dpr, domFolder(file));
  // (a clipped page says so: the image stops at fullMax CSS px while the page runs on)
  const cut = fullHeight && pageHeight > shot.fullMax ? [shot.fullMax, Math.round(pageHeight)] : null;
  return { width: Math.round(shot.width * shot.dpr), height: Math.round((fullHeight || shot.height) * shot.dpr), ...(cut ? { truncated: cut } : {}) };
}

/** Parts a capture's map holds at most (the most telling kinds kept first: boxesInPage). */
const MAX_BOXES = 400;

/** Where a capture's map of its parts sits: `<name>.boxes.json` beside its image. */
const boxesFile = (file) => String(file).replace(/\.[^./\\]+$/, "") + ".boxes.json";

/**
 * The parts of the page as the tab lays it out now (boxesInPage), in the capture's own px: `clip` is the captured
 * region [x, y, w, h] in the page's CSS px (null: the viewport), `dpr` the capture's pixel ratio. [] when the page
 * will not say: a map never fails a capture.
 */
async function measureBoxes(tab, clip, dpr) {
  try {
    const { result, exceptionDetails } = await tab.s("Runtime.evaluate", { returnByValue: true, expression: `(${boxesInPage})(${JSON.stringify(clip)}, ${Number(dpr) || 1}, ${MAX_BOXES})` });
    if (!exceptionDetails && Array.isArray(result?.value)) {
      if (result.value.length >= MAX_BOXES) logger.info(`Factory: a capture's map holds its first ${MAX_BOXES} parts: the page's later or lesser parts are not in it.`);
      return result.value;
    }
    logger.info(`Factory: a capture's parts were not measured (${exceptionDetails?.exception?.description?.split("\n")[0] || "no answer"}).`);
  } catch (e) {
    logger.info(`Factory: a capture's parts were not measured (${e.message}).`);
  }
  return [];
}

/** How far (per channel, 0..255) a field's or button's measured ground may differ from its pixels before the pixels' colour replaces it. */
const GROUND_OFF = 16;

/**
 * The colour a box's own pixels show just inside its edge: the median of a two px ring a few px in, per channel, from raw
 * RGB `px` ({ data, width, height, channels }) and `box` [x, y, w, h] in its px; null for a box too small or off the
 * picture. The ring clears a field's border and its text, and a rounded corner's outside, so it is the field's fill.
 * @internal
 */
function ringColour({ data, width, height, channels }, [x, y, w, h]) {
  const inset = Math.round(Math.max(2, Math.min(6, 0.15 * Math.min(w, h))));
  const x0 = Math.max(0, x + inset), y0 = Math.max(0, y + inset), x1 = Math.min(width, x + w - inset), y1 = Math.min(height, y + h - inset);
  if (x1 - x0 < 4 || y1 - y0 < 4) return null;
  const chan = [[], [], []];
  const take = (xx, yy) => { for (let c = 0; c < 3; c++) chan[c].push(data[(yy * width + xx) * channels + c]); };
  for (let yy = y0; yy < y1; yy++) {
    if (yy < y0 + 2 || yy >= y1 - 2) for (let xx = x0; xx < x1; xx++) take(xx, yy);
    else for (const xx of [x0, x0 + 1, x1 - 2, x1 - 1]) take(xx, yy);
  }
  return chan.map((v) => v.sort((a, b) => a - b)[v.length >> 1]);
}

/**
 * Corrects each field's and button's `bg` (the colour the engine knocks the control out with, then rebuilds it live) from
 * the screenshot itself where the measured one does not match it: boxesInPage composites only CSS background colours, so
 * a ground that is a gradient, a picture or a sibling laid behind reads wrong there and the knock would be a flat patch of
 * another colour. A measured ground that matches its pixels is left exactly as it was. Edits `boxes` in place; never
 * throws (a capture's map is never worth a capture).
 */
async function groundsFromPixels(boxes, image) {
  try {
    const want = boxes.filter((b) => b.role === "input" || b.role === "button");
    if (!want.length) return;
    const { data, info } = await require("sharp")(image).removeAlpha().raw().toBuffer({ resolveWithObject: true });
    const px = { data, width: info.width, height: info.height, channels: info.channels };
    for (const b of want) {
      const got = ringColour(px, b.box), was = /^#[0-9a-f]{6}$/i.test(b.bg) ? [1, 3, 5].map((i) => parseInt(b.bg.slice(i, i + 2), 16)) : null;
      if (got && (!was || got.some((v, i) => Math.abs(v - was[i]) >= GROUND_OFF))) b.bg = `#${got.map((v) => v.toString(16).padStart(2, "0")).join("")}`;
    }
  } catch (e) {
    logger.info(`Factory: a capture's control grounds were not read from its pixels (${e.message}).`);
  }
}

/**
 * Runs IN THE PAGE (serialized by measureBoxes: it uses nothing from outside itself). The visible parts that matter,
 * top to bottom: headings, buttons (a link styled as one too), fields, images (an icon at 48 CSS px or less), list
 * and table rows, cards (an article or figure, or a block set off by a border, a shadow or its own ground) and the
 * blocks that hold text, at most `max` (headings, buttons and fields kept first, icons last). Each is
 * {tag, role, text, box: [x, y, w, h] in the capture's px (CSS px x dpr, x the phone's zoom on a viewport shot, from
 * the shot's corner), bg: '#rrggbb'}:
 * a text's or heading's box is its letters' (a Range), any other part's its own; it is cut to the clip and to every
 * ancestor that clips its overflow, and left out when hidden, transparent, under 2 CSS px or outside. `text` is its
 * words (a field's value or placeholder, an image's alt), whitespace folded, up to 80 characters; `bg` its own
 * ground laid over its ancestors' up to the first opaque one (the canvas's when none is: white, or Chrome's dark).
 * A ground that is a gradient or picture, or a sibling laid behind, is not seen here (the colour under it is given):
 * screenshot() reads a field's and a button's from the picture's own pixels where they disagree (groundsFromPixels).
 * shortcut: shadow roots are not walked.
 */
function boxesInPage(clip, dpr, max) {
  // a viewport shot is what the screen shows: a phone zooms a page that names no viewport width out to fit it
  const vv = visualViewport;
  const [cx, cy, cw, ch] = clip || [vv.pageLeft, vv.pageTop, vv.width, vv.height];
  const zoom = dpr * (clip ? 1 : vv.scale);
  const g = Object.assign(document.createElement("canvas"), { width: 1, height: 1 }).getContext("2d", { willReadFrequently: true });
  // [r, g, b, alpha 0..1]: rgb()/rgba() read exactly, any other syntax (oklch(), color()) through a pixel
  const rgba = (css) => {
    const m = /^rgba?\(([\d.]+),\s*([\d.]+),\s*([\d.]+)(?:,\s*([\d.]+))?\)$/.exec(css);
    if (m) return [+m[1], +m[2], +m[3], m[4] === undefined ? 1 : +m[4]];
    g.clearRect(0, 0, 1, 1); g.fillStyle = "rgba(0,0,0,0)"; g.fillStyle = css; g.fillRect(0, 0, 1, 1);
    const d = g.getImageData(0, 0, 1, 1).data;
    return [d[0], d[1], d[2], d[3] / 255];
  };
  const darkCanvas = matchMedia("(prefers-color-scheme: dark)").matches && /dark/.test(getComputedStyle(document.documentElement).colorScheme);
  const style = new Map();
  const css = (e) => { let s = style.get(e); if (!s) style.set(e, (s = getComputedStyle(e))); return s; };
  const grounds = new Map();
  const bgOf = (e) => {
    if (!e) return darkCanvas ? [18, 18, 18] : [255, 255, 255];
    let v = grounds.get(e);
    if (v) return v;
    const c = rgba(css(e).backgroundColor), a = c[3];
    v = a >= 1 ? [c[0], c[1], c[2]] : bgOf(e.parentElement).map((u, i) => Math.round(c[i] * a + u * (1 - a)));
    grounds.set(e, v);
    return v;
  };
  // where an element's content can show, in page px [x0, y0, x1, y1]: the clip, cut by each ancestor clipping its overflow
  const clips = new Map();
  const clipOf = (e) => {
    if (!e || e === document.body || e === document.documentElement) return [cx, cy, cx + cw, cy + ch];
    let v = clips.get(e);
    if (v) return v;
    v = clipOf(e.parentElement);
    const s = css(e), ox = s.overflowX !== "visible", oy = s.overflowY !== "visible";
    if (ox || oy) {
      const r = e.getBoundingClientRect(), x = r.left + scrollX, y = r.top + scrollY;
      v = [ox ? Math.max(v[0], x) : v[0], oy ? Math.max(v[1], y) : v[1], ox ? Math.min(v[2], x + r.width) : v[2], oy ? Math.min(v[3], y + r.height) : v[3]];
    }
    clips.set(e, v);
    return v;
  };
  // the blocks that hold text: each text's nearest ancestor that is not inline
  const texts = new Set();
  const walk = document.createTreeWalker(document.body, NodeFilter.SHOW_TEXT);
  for (let n = walk.nextNode(); n; n = walk.nextNode()) {
    if (!/\S/.test(n.data)) continue;
    let e = n.parentElement;
    if (!e || e.closest("svg, script, style, noscript, template")) continue;
    while (e && e !== document.body && /^(inline|contents)$/.test(css(e).display)) e = e.parentElement;
    if (e && e !== document.body) texts.add(e);
  }
  const ICON = 48;
  // set off from what is behind it: a border all round, a shadow, or a ground of its own
  const boxed = (e, s) => ["Top", "Right", "Bottom", "Left"].every((k) => parseFloat(s[`border${k}Width`]) > 0 && s[`border${k}Style`] !== "none")
    || s.boxShadow !== "none" || (rgba(s.backgroundColor)[3] > 0.1 && String(bgOf(e)) !== String(bgOf(e.parentElement)));
  const roleOf = (e, s, r) => {
    const tag = e.tagName.toLowerCase(), role = e.getAttribute("role") || "";
    if (/^h[1-6]$/.test(tag) || role === "heading") return "heading";
    if (tag === "button" || /^(button|switch|tab|checkbox|radio|menuitemcheckbox)$/.test(role) || (tag === "input" && /^(submit|button|reset|image)$/i.test(e.type))
      || (tag === "a" && r.width <= 480 && r.height <= 96 && boxed(e, s))) return "button";
    if (/^(input|textarea|select)$/.test(tag) || /^(textbox|searchbox|combobox)$/.test(role) || (e.isContentEditable && !e.parentElement?.isContentEditable)) return "input";
    if (/^(img|svg|video|canvas)$/.test(tag) || role === "img" || (s.backgroundImage.includes("url(") && !texts.has(e) && !e.children.length)) return r.width <= ICON && r.height <= ICON ? "icon" : "image";
    if (/^(li|tr|dt)$/.test(tag) || /^(row|listitem|option|menuitem|treeitem)$/.test(role)) return "row";
    if (/^(article|figure)$/.test(tag) || role === "article"
      || (/^(div|section|aside|a|form)$/.test(tag) && r.width >= 120 && r.height >= 60 && r.width < cw * 0.96 && r.height < ch * 0.9 && (e.children.length || texts.has(e)) && boxed(e, s))) return "card";
    return texts.has(e) ? "text" : "";
  };
  const range = document.createRange();
  const found = [];
  for (const e of document.body.querySelectorAll("*")) {
    const s = css(e);
    if (s.display === "none" || s.display === "contents") continue;
    const r = e.getBoundingClientRect();
    if (r.width < 2 || r.height < 2) continue;
    const role = roleOf(e, s, r);
    if (!role || (e.checkVisibility && !e.checkVisibility({ checkOpacity: true, checkVisibilityCSS: true }))) continue;
    const letters = role === "text" || role === "heading";
    if (letters) range.selectNodeContents(e);
    const q = letters ? range.getBoundingClientRect() : r, k = clipOf(letters ? e : e.parentElement);
    const x0 = Math.max(q.left + scrollX, k[0]), y0 = Math.max(q.top + scrollY, k[1]), x1 = Math.min(q.right + scrollX, k[2]), y1 = Math.min(q.bottom + scrollY, k[3]);
    if (x1 - x0 >= 2 && y1 - y0 >= 2) found.push({ e, role, x0, y0, x1, y1 });
  }
  const RANK = { heading: 0, button: 1, input: 2, image: 3, card: 4, row: 5, text: 6, icon: 7 };
  const kept = found.length > max ? found.sort((a, b) => RANK[a.role] - RANK[b.role] || a.y0 - b.y0).slice(0, max) : found;
  kept.sort((a, b) => a.y0 - b.y0 || a.x0 - b.x0);
  const px = (v, o) => Math.round((v - o) * zoom);
  const hex = (c) => `#${c.map((v) => Math.round(v).toString(16).padStart(2, "0")).join("")}`;
  const textOf = (e) => {
    const tag = e.tagName.toLowerCase();
    const t = /^(input|textarea)$/.test(tag) ? (e.type === "password" ? "" : e.value) || e.placeholder
      : tag === "select" ? e.selectedOptions?.[0]?.text
      : /^(img|svg|video|canvas)$/.test(tag) ? e.getAttribute("alt") || e.getAttribute("title") : e.innerText;
    return String(t || e.getAttribute("aria-label") || "").replace(/\s+/g, " ").trim().slice(0, 80);
  };
  return kept.map(({ e, role, x0, y0, x1, y1 }) => ({
    tag: e.tagName.toLowerCase(), role, text: textOf(e),
    box: [px(x0, cx), px(y0, cy), px(x1, cx) - px(x0, cx), px(y1, cy) - px(y0, cy)],
    bg: hex(bgOf(e)),
  }));
}

/**
 * Why a loaded page is no material, or "": an error status (a 404, a bot wall's 403), or a short page
 * whose title or first lines are a wall or an error ("Just a moment...", "Access denied"). A long page
 * that only mentions a CAPTCHA is the page.
 */
function refusedPage({ status = 0, title = "", text = "" } = {}) {
  if (status >= 400) return `HTTP ${status}`;
  const body = String(text || "");
  if (body.length < 2500 && (WALL_RE.test(String(title || "")) || WALL_RE.test(body.slice(0, 700)))) return `a wall or an error page ("${String(title || body).slice(0, 60)}")`;
  return "";
}

/**
 * In the page: the smallest element whose text holds `q` (spaces and case aside) scrolled to the viewport's middle,
 * and its box in CSS px of the viewport ({x, y, w, h, clear}: `clear` the largest block round it with no name the page
 * marks, clipped to the viewport); null when no element holds it.
 */
const QUOTE_BOX = `((q) => {
  const norm = (s) => String(s || '').replace(/\\s+/g, ' ').trim().toLowerCase();
  const want = norm(q);
  let best = null, size = Infinity;
  for (const e of document.body ? document.body.querySelectorAll('*') : []) {
    const t = norm(e.innerText);
    if (t.length < size && t.includes(want)) { best = e; size = t.length; }
  }
  if (!best) return null;
  // (the words themselves where their text nodes say so: each character mapped to its node, spaces folded)
  let text = '', map = [];
  const walk = document.createTreeWalker(best, NodeFilter.SHOW_TEXT);
  for (let n = walk.nextNode(); n; n = walk.nextNode()) {
    for (let i = 0; i < n.data.length; i++) {
      const c = /\\s/.test(n.data[i]) ? ' ' : n.data[i].toLowerCase();
      if (c === ' ' && (text.endsWith(' ') || !text)) continue;
      text += c; map.push([n, i]);
    }
  }
  const at = text.indexOf(want);
  let el = best, range = null;
  if (at >= 0) {
    range = document.createRange();
    range.setStart(map[at][0], map[at][1]);
    range.setEnd(map[at + want.length - 1][0], map[at + want.length - 1][1] + 1);
  }
  el.scrollIntoView({ block: 'center' });
  let r = (range || el).getBoundingClientRect();
  if (range && r.height > 0) {
    const mid = r.y + r.height / 2 - innerHeight / 2;
    if (Math.abs(mid) > 4) { scrollBy(0, mid); r = range.getBoundingClientRect(); }
  }
  // (the largest block round the words with no name the page marks in it: an author, a handle, an avatar, a profile link)
  const NAMED = '[rel~=author], [itemprop=author], [class*=author i], [class*=byline i], [class*=avatar i], [class*=username i], [class*=user-name i], [class*=display-name i], [class*=profile i], a[href*="/user/"], a[href*="/users/"], a[href*="/u/"], a[href*="/profile"], a[href*="/people/"], a[href*="/members/"]';
  const named = (e) => e.matches(NAMED) || Boolean(e.querySelector(NAMED)) || /(^|\\s)@[\\w.]{2,}/.test(e.innerText);
  let c = named(best) ? null : best;
  while (c && c.parentElement && c.parentElement !== document.body && !named(c.parentElement)) c = c.parentElement;
  const k = c ? c.getBoundingClientRect() : r;
  const x0 = Math.max(0, k.left), y0 = Math.max(0, k.top), x1 = Math.min(innerWidth, k.right), y1 = Math.min(innerHeight, k.bottom);
  return { x: r.x, y: r.y, w: r.width, h: r.height, clear: { x: x0, y: y0, w: x1 - x0, h: y1 - y0 } };
})`;

/**
 * One capture with an overall deadline; the tab is always closed. An error page or a bot wall is
 * never kept: it throws with code PAGE_REFUSED and writes no file. With `quote` (words the page says), the capture is
 * the viewport with the element that holds them in its middle, never the page top, and returns their box in the
 * capture's px (`quote`: {x, y, w, h}); words the page does not hold throw (QUOTE_MISSING), with no file written.
 */
async function capture(cdp, url, kind, file, dark = true, { quote = "" } = {}) {
  const shot = SHOTS[kind] || SHOTS.desktop;
  const run = async () => {
    const tab = await openTab(cdp, shot, dark);
    try {
      const { text, ...info } = await navigate(cdp, tab, url, shot);
      const refused = refusedPage({ ...info, text });
      if (refused) throw Object.assign(new Error(`${url} answered with ${refused}`), { code: "PAGE_REFUSED" });
      if (!quote) return { ...info, ...(await screenshot(tab, shot, info.height || 0, file)) };
      const { result } = await tab.s("Runtime.evaluate", { returnByValue: true, expression: `${QUOTE_BOX}(${JSON.stringify(String(quote))})` });
      const box = result?.value;
      if (!box) throw Object.assign(new Error(`${url} does not hold the words "${String(quote).slice(0, 80)}"`), { code: "QUOTE_MISSING" });
      await new Promise((r) => setTimeout(r, 400));
      // (the viewport only: the scrolled page with the words in its middle)
      const size = await screenshot(tab, { ...shot, fullMax: 0 }, 0, file);
      const px = (b) => ({ x: Math.round(b.x * shot.dpr), y: Math.round(b.y * shot.dpr), w: Math.round(b.w * shot.dpr), h: Math.round(b.h * shot.dpr) });
      return { ...info, ...size, quote: { ...px(box), clear: px(box.clear) } };
    } finally {
      await tab.close();
    }
  };
  // (a navigation that failed on a blip, a dropped tunnel or connection, is tried again in a fresh tab)
  return withDeadline(retrying(run), CAPTURE_DEADLINE_MS, `capture of ${url}`);
}

/**
 * A page as Chrome renders it, its DOM after the scripts ran (pageFetch.fetchPage's fallback for a page the plain fetch
 * cannot read: a script-built landing page, a bot wall that lets a browser through): { url, html }, or null for an error
 * page, a wall, no Chrome or a render that took too long. The caller extracts its text as it does any page.
 */
async function renderHtml(url) {
  const cdp = await launch();
  try {
    return await withDeadline((async () => {
      const tab = await openTab(cdp, SHOTS.desktop, null);
      try {
        const info = await navigate(cdp, tab, url, { ...SHOTS.desktop, fullMax: 0 });
        if (refusedPage(info)) return null;
        const { result } = await tab.s("Runtime.evaluate", { returnByValue: true, expression: "document.documentElement.outerHTML" });
        return typeof result?.value === "string" ? { url: info.url || url, html: result.value.slice(0, 4000000) } : null;
      } finally {
        await tab.close();
      }
    })(), CAPTURE_DEADLINE_MS, `render of ${url}`);
  } catch {
    return null;
  } finally {
    await cdp.close();
  }
}


// ---- the brand kit's page read (lib/brandKit.js) ---------------------------------------------------------------------

/**
 * Runs IN THE PAGE (serialized by brandPage: it uses nothing from outside itself). What a brand's own page says of its look:
 * its colour custom properties (every `--name` its stylesheets declare on :root, html or body that resolves to an opaque
 * colour, `--tw-*` left out), the computed colours of body, header and hero, its buttons (background, text, area, in the
 * hero or not) and links, the families and weights it sets h1, h2, body, button and code in, its logo candidates (an inline
 * SVG with its styles written into it, or an image's address), its icons, its stylesheets' addresses and its inline CSS, and its motion (the addresses of its own films and the transitions its UI runs).
 * Colours are read through a canvas, so lab(), oklch() and color-mix() come out as sRGB.
 */
function brandInPage() {
  const probe = document.createElement('i');
  probe.style.cssText = 'position:absolute;width:0;height:0;visibility:hidden';
  document.body.appendChild(probe);
  const cx = document.createElement('canvas').getContext('2d', { willReadFrequently: true });
  cx.canvas.width = cx.canvas.height = 1;
  const hexOf = (value) => {
    if (!value) return null;
    probe.style.color = '';
    probe.style.color = value;
    if (!probe.style.color) return null;
    cx.clearRect(0, 0, 1, 1);
    cx.fillStyle = getComputedStyle(probe).color;
    cx.fillRect(0, 0, 1, 1);
    const d = cx.getImageData(0, 0, 1, 1).data;
    return d[3] < 250 ? null : '#' + [d[0], d[1], d[2]].map((v) => v.toString(16).padStart(2, '0')).join('');
  };
  const cs = (el) => getComputedStyle(el);
  const canvasBg = () => (cs(document.documentElement).colorScheme.includes('dark') && matchMedia('(prefers-color-scheme: dark)').matches ? '#121212' : '#ffffff');
  const bgOf = (el) => {
    for (let e = el; e; e = e.parentElement) { const h = hexOf(cs(e).backgroundColor); if (h) return h; }
    return canvasBg();
  };
  const out = { title: document.title || '', vars: [], computed: {}, buttons: [], links: [], fonts: {}, logos: [], icons: [], sheets: [], css: '' };
  // the colour tokens
  const names = new Set();
  const walk = (rules) => {
    for (const r of rules || []) {
      if (r.cssRules && !r.selectorText) walk(r.cssRules);
      if (r.selectorText && /(^|,)\s*(:root|html|body|:host)\b/.test(r.selectorText)) for (const p of r.style || []) if (p.startsWith('--') && !p.startsWith('--tw-')) names.add(p);
    }
  };
  for (const sheet of document.styleSheets) { try { walk(sheet.cssRules); } catch (e) { /* a cross-origin sheet: the factory reads it from its address */ } }
  for (const name of names) { const h = hexOf('var(' + name + ')'); if (h) out.vars.push({ name, hex: h }); if (out.vars.length >= 80) break; }
  // computed colours
  const body = document.body;
  const header = document.querySelector('header, [role=banner], nav');
  const h1 = document.querySelector('h1');
  const hero = h1 && (h1.closest('section, header, main > div, [class*=hero i]') || h1.parentElement);
  out.computed.body = { bg: bgOf(body), color: hexOf(cs(body).color) };
  if (header) out.computed.header = { bg: hexOf(cs(header).backgroundColor), color: hexOf(cs(header).color) };
  if (hero) out.computed.hero = { bg: bgOf(hero), color: hexOf(cs(hero).color) };
  const seen = new Set();
  for (const el of document.querySelectorAll('a, button, [role=button]')) {
    const r = el.getBoundingClientRect();
    if (r.width < 48 || r.height < 24 || r.top > innerHeight * 2 || r.bottom < 0) continue;
    const bg = hexOf(cs(el).backgroundColor);
    if (bg && !seen.has(bg + r.width)) { seen.add(bg + r.width); out.buttons.push({ bg, color: hexOf(cs(el).color), area: Math.round(r.width * r.height), hero: Boolean(hero && hero.contains(el)), text: (el.innerText || '').trim().slice(0, 30) }); }
    else if (!bg && el.tagName === 'A' && !el.closest('nav, header') && out.links.length < 4) { const c = hexOf(cs(el).color); if (c && !out.links.includes(c)) out.links.push(c); }
    if (out.buttons.length >= 12) break;
  }
  // type
  const fam = (sel) => { const el = document.querySelector(sel); return el ? { family: cs(el).fontFamily, weight: cs(el).fontWeight, size: cs(el).fontSize } : null; };
  out.fonts = { h1: fam('h1'), h2: fam('h2'), body: fam('p') || fam('main') || { family: cs(body).fontFamily, weight: cs(body).fontWeight }, button: fam('button, [role=button]'), code: fam('code, pre, kbd, samp') };
  // logos: an image or inline SVG in the header, or named for a logo, near the top
  const named = (el) => /logo|brand|wordmark/i.test([el.id, el.getAttribute('class'), el.getAttribute('alt'), el.getAttribute('aria-label'), el.getAttribute('src'), el.closest('a') && el.closest('a').getAttribute('aria-label')].join(' '));
  const ns = 'http://www.w3.org/2000/svg';
  for (const el of document.querySelectorAll('img, svg')) {
    const r = el.getBoundingClientRect();
    if (r.width < 16 || r.height < 12 || r.width > 700 || r.top > 420 || r.bottom < 0) continue;
    const inHeader = Boolean(el.closest('header, nav, [role=banner]'));
    const a = el.closest('a');
    const home = Boolean(a && /^(\/|\.\/|#)?$|^https?:\/\/[^/]+\/?$/.test(a.getAttribute('href') || ''));
    if (!(named(el) || (inHeader && home))) continue;
    const base = { inHeader, home, named: named(el), w: Math.round(r.width), h: Math.round(r.height) };
    if (el.tagName === 'IMG') { if (el.currentSrc || el.src) out.logos.push({ ...base, kind: 'img', url: el.currentSrc || el.src, dark: null }); continue; }
    const copy = el.cloneNode(true);
    const from = [el, ...el.querySelectorAll('*')], to = [copy, ...copy.querySelectorAll('*')];
    from.forEach((o, i) => {
      const c = cs(o), t = to[i];
      if (!['svg', 'g', 'defs', 'symbol', 'use', 'title'].includes(o.tagName)) for (const k of ['fill', 'stroke']) { const v = c[k]; const h = v === 'none' ? 'none' : hexOf(v); if (h) t.setAttribute(k, h); }
    });
    copy.setAttribute('xmlns', ns);
    if (!copy.getAttribute('viewBox')) copy.setAttribute('viewBox', '0 0 ' + Math.round(r.width) + ' ' + Math.round(r.height));
    for (const k of ['width', 'height']) copy.removeAttribute(k);
    for (const u of copy.querySelectorAll('use')) {
      const ref = document.getElementById((u.getAttribute('href') || u.getAttribute('xlink:href') || '').replace(/^.*#/, ''));
      if (!ref) continue;
      const g = document.createElementNS(ns, 'g');
      g.innerHTML = ref.tagName === 'symbol' ? ref.innerHTML : ref.outerHTML;
      if (ref.tagName === 'symbol' && ref.getAttribute('viewBox')) copy.setAttribute('viewBox', ref.getAttribute('viewBox'));
      u.replaceWith(g);
    }
    const ink = hexOf(cs(el).color);
    copy.style.color = ink || '';
    const svg = copy.outerHTML;
    if (svg.length < 160000) out.logos.push({ ...base, kind: 'svg', svg, dark: ink ? parseInt(ink.slice(1, 3), 16) * 0.3 + parseInt(ink.slice(3, 5), 16) * 0.59 + parseInt(ink.slice(5, 7), 16) * 0.11 < 128 : null });
  }
  // ui icons: the small inline SVGs of its controls (a search glass, a menu, an arrow) as path data on their own grid with the
  // stroke they are drawn at, so a film can draw the brand's UI in the brand's own glyphs: one of each shape, at most 48
  out.uiIcons = [];
  {
    const num = (s, k) => parseFloat(s.getAttribute(k)) || 0;
    const shape = (s) => {
      const t = s.tagName.toLowerCase();
      if (t === 'path') return s.getAttribute('d') || '';
      if (t === 'circle') { const x = num(s, 'cx'), y = num(s, 'cy'), r = num(s, 'r'); return r > 0 ? 'M' + (x - r) + ' ' + y + 'a' + r + ' ' + r + ' 0 1 0 ' + 2 * r + ' 0a' + r + ' ' + r + ' 0 1 0 ' + -2 * r + ' 0' : ''; }
      if (t === 'ellipse') { const x = num(s, 'cx'), y = num(s, 'cy'), a = num(s, 'rx'), b = num(s, 'ry'); return a > 0 && b > 0 ? 'M' + (x - a) + ' ' + y + 'a' + a + ' ' + b + ' 0 1 0 ' + 2 * a + ' 0a' + a + ' ' + b + ' 0 1 0 ' + -2 * a + ' 0' : ''; }
      if (t === 'rect') {
        const x = num(s, 'x'), y = num(s, 'y'), w = num(s, 'width'), h = num(s, 'height'), r = Math.min(num(s, 'rx') || num(s, 'ry'), w / 2, h / 2);
        if (!(w > 0 && h > 0)) return '';
        return r ? 'M' + (x + r) + ' ' + y + 'h' + (w - 2 * r) + 'a' + r + ' ' + r + ' 0 0 1 ' + r + ' ' + r + 'v' + (h - 2 * r) + 'a' + r + ' ' + r + ' 0 0 1 ' + -r + ' ' + r + 'h' + -(w - 2 * r) + 'a' + r + ' ' + r + ' 0 0 1 ' + -r + ' ' + -r + 'v' + -(h - 2 * r) + 'a' + r + ' ' + r + ' 0 0 1 ' + r + ' ' + -r + 'z' : 'M' + x + ' ' + y + 'h' + w + 'v' + h + 'h' + -w + 'z';
      }
      if (t === 'line') return 'M' + num(s, 'x1') + ' ' + num(s, 'y1') + 'L' + num(s, 'x2') + ' ' + num(s, 'y2');
      if (t === 'polyline' || t === 'polygon') {
        const p = (s.getAttribute('points') || '').trim().split(/[\s,]+/).map(Number);
        if (p.length < 4 || p.some(Number.isNaN)) return '';
        let d = 'M' + p[0] + ' ' + p[1];
        for (let i = 2; i + 1 < p.length; i += 2) d += 'L' + p[i] + ' ' + p[i + 1];
        return d + (t === 'polygon' ? 'z' : '');
      }
      return '';
    };
    const SHAPES = 'path, circle, ellipse, rect, line, polyline, polygon';
    const own = (s) => !s.closest('defs, clipPath, mask, symbol, linearGradient, radialGradient, pattern');
    const kept = new Set();
    for (const el of document.querySelectorAll('svg')) {
      if (out.uiIcons.length >= 48) break;
      const r = el.getBoundingClientRect();
      if (r.width < 10 || r.height < 10 || r.width > 64 || r.height > 64 || r.width / r.height < 0.6 || r.width / r.height > 1.7) continue;
      if (named(el) || !el.closest('a, button, [role=button], nav, li, summary, label')) continue;
      const parts = [...el.querySelectorAll(SHAPES)].filter(own);
      for (const u of el.querySelectorAll('use')) {
        const ref = document.getElementById((u.getAttribute('href') || u.getAttribute('xlink:href') || '').replace(/^.*#/, ''));
        if (ref) parts.push(...(ref.matches(SHAPES) ? [ref] : [...ref.querySelectorAll(SHAPES)]));
      }
      const paths = parts.map(shape).filter(Boolean);
      // (a complex icon is not silently dropped: its shape count and size are reported for the brand read)
      if (paths.length > 8 || paths.join('').length > 4000) { (out.uiIconsSkipped ||= []).push({ name: (el.getAttribute('aria-label') || '').slice(0, 32) || null, shapes: paths.length, chars: paths.join('').length, why: paths.length > 8 ? `more than 8 shapes (${paths.length})` : `path data over 4000 characters (${paths.join('').length})` }); }
      if (!paths.length || paths.length > 8 || paths.join('').length > 4000 || kept.has(paths.join(''))) continue;
      kept.add(paths.join(''));
      const c = cs(parts[0]);
      let vb = (el.getAttribute('viewBox') || '').trim().split(/[\s,]+/).map(Number);
      if (vb.length !== 4 || vb.some(Number.isNaN)) vb = [0, 0, num(el, 'width') || r.width, num(el, 'height') || r.height];
      const host = el.closest('a, button, [role=button]');
      const fromClass = (el.getAttribute('class') || '').split(/\s+/).map((k) => (/^(?:icon|ic|i|lucide|tabler-icon|ph|fa|bi|ri|fi)-([a-z0-9-]+)$/.exec(k) || [])[1]).find((k) => k && !/^(?:sm|md|lg|xl|xs|small|medium|large|\d+|svg|inline|fw)$/.test(k));
      const words = [el.getAttribute('aria-label'), (el.querySelector('title') || {}).textContent, fromClass, host && host.getAttribute('aria-label'), host && host.getAttribute('title'), host && (host.innerText || '').trim().slice(0, 24)];
      // (an icon no word names cannot be asked for: it stays the page's)
      const name = (words.find((w) => w && w.trim()) || '').toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-+|-+$/g, '').slice(0, 32);
      if (!name) continue;
      out.uiIcons.push({ name, viewBox: vb, paths, stroke: c.stroke !== 'none' && parseFloat(c.strokeWidth) > 0 ? parseFloat(c.strokeWidth) : null, fill: c.fill !== 'none' && !/,\s*0\)$/.test(c.fill), cap: c.strokeLinecap, join: c.strokeLinejoin });
    }
  }
  // icons
  for (const l of document.querySelectorAll('link[rel~=icon], link[rel=apple-touch-icon], link[rel=mask-icon]')) {
    const sizes = parseInt((l.getAttribute('sizes') || '').split('x')[0], 10) || 0;
    if (l.href) out.icons.push({ url: l.href, size: /svg/i.test(l.type || l.href) ? 9999 : sizes, svg: /svg/i.test(l.type || l.href) });
  }
  // the stylesheets
  out.sheets = [...document.querySelectorAll('link[rel~=stylesheet]')].map((l) => l.href).filter(Boolean);
  out.css = [...document.querySelectorAll('style')].map((s) => s.textContent).join('\n').slice(0, 400000);
  // motion: the brand's own films (a social-card video, an embedded or linked film from a video site, a <video> on the
  // page), and how its UI moves: the transitions and animations in effect on its buttons, links, inputs and cards (their
  // computed curve and time), counted
  const films = new Set();
  const film = (u) => { try { const a = new URL(u, location.href); if (/^https?:$/.test(a.protocol)) films.add(a.href); } catch (e) { /* not an address */ } };
  for (const m of document.querySelectorAll('meta[property^="og:video"], meta[name="twitter:player:stream"]')) if (/^(?:https?:)?\//.test(m.getAttribute('content') || '')) film(m.getAttribute('content'));
  for (const a of document.querySelectorAll('iframe[src], a[href]')) { const u = a.getAttribute('src') || a.getAttribute('href') || ''; if (/(?:youtube(?:-nocookie)?\.com\/(?:embed\/|watch\?)|youtu\.be\/|player\.vimeo\.com\/video\/|vimeo\.com\/\d)/.test(u)) film(u); }
  for (const v of document.querySelectorAll('video')) { film(v.currentSrc || v.getAttribute('src') || ''); for (const s of v.querySelectorAll('source')) film(s.getAttribute('src') || ''); }
  const ui = new Map();
  const seconds = (d) => (/ms\s*$/.test(d) ? parseFloat(d) / 1000 : parseFloat(d)) || 0;
  const list = (s) => s.split(/,(?![^(]*\))/).map((x) => x.trim());
  for (const el of [...document.querySelectorAll('a, button, [role=button], input, summary, [class*=card i], [class*=btn i]')].slice(0, 160)) {
    const c = cs(el);
    for (const [times, curves] of [[c.transitionDuration, c.transitionTimingFunction], [c.animationName !== 'none' ? c.animationDuration : '0s', c.animationTimingFunction]]) {
      const d = list(times).map(seconds), f = list(curves);
      d.forEach((s, i) => { if (s > 0.01 && s <= 3) { const k = f[i % f.length] + ' ' + Math.round(s * 1000); ui.set(k, (ui.get(k) || 0) + 1); } });
    }
  }
  out.motion = { films: [...films].slice(0, 12), ui: [...ui].sort((a, b) => b[1] - a[1]).slice(0, 12).map(([k, n]) => ({ ease: k.slice(0, k.lastIndexOf(' ')), ms: Number(k.slice(k.lastIndexOf(' ') + 1)), n })) };
  probe.remove();
  return out;
}

const BRAND_DEADLINE_MS = 150000;

/**
 * One brand page read (lib/brandKit.js): the page in the light scheme (its tokens, computed colours, type, logos and the
 * hero's screenshot at desktop size), in the dark scheme (its body's colours only) and on a phone (the hero's screenshot),
 * each in a tab of its own behind the capture proxy, the overlays a consent manager lays over the page dropped. Writes
 * hero-desktop.jpg and hero-mobile.jpg to `dir`. { url, own, flipped, shots: { desktop, mobile } }; an error page or a bot
 * wall throws PAGE_REFUSED.
 */
async function brandPage(url, dir) {
  const cdp = await launch();
  try {
    return await withDeadline((async () => {
      const visit = async (shot, dark, file) => {
        const tab = await openTab(cdp, shot, dark);
        try {
          const info = await navigate(cdp, tab, url, { ...shot, fullMax: 0 });
          const refused = refusedPage(info);
          if (refused) throw Object.assign(new Error(`${url} answered with ${refused}`), { code: "PAGE_REFUSED" });
          if (file) {
            fs.writeFileSync(file, Buffer.from((await tab.s("Page.captureScreenshot", { format: "jpeg", quality: 88 }, 45000)).data, "base64"));
            return { url: info.url || url };
          }
          const read = await tab.s("Runtime.evaluate", { returnByValue: true, expression: `(${brandInPage})()` });
          if (read.exceptionDetails) throw new Error(String(read.exceptionDetails.exception?.description || "the page's colours were not read").split("\n")[0]);
          return { url: info.url || url, own: read.result.value };
        } finally {
          await tab.close();
        }
      };
      const light = await visit(SHOTS.desktop, false, null);
      const desktop = path.join(dir, "hero-desktop.jpg"), mobile = path.join(dir, "hero-mobile.jpg");
      await visit(SHOTS.desktop, false, desktop);
      const dark = await visit(SHOTS.desktop, true, null).catch(() => null);
      await visit(SHOTS.mobile, null, mobile).catch(() => {});
      return { url: light.url, own: light.own, flipped: dark?.own || null, shots: { desktop, mobile: fs.existsSync(mobile) ? mobile : null } };
    })(), BRAND_DEADLINE_MS, `brand read of ${url}`);
  } finally {
    await cdp.close();
  }
}

/**
 * A page of HTML drawn to a PNG (the brand sheet): headless Chrome, the page set as the tab's document (every picture
 * and font in it a data: address), `width` px wide and as tall as it is (4000 px at most).
 */
async function htmlShot(html, file, { width = 1600 } = {}) {
  const cdp = await launch();
  try {
    await withDeadline((async () => {
      const tab = await openTab(cdp, { width, height: 900, dpr: 1, mobile: false }, null);
      try {
        const { frameTree } = await tab.s("Page.getFrameTree");
        await tab.s("Page.setDocumentContent", { frameId: frameTree.frame.id, html }, 30000);
        const { result } = await tab.s("Runtime.evaluate", { returnByValue: true, awaitPromise: true, expression: "document.fonts.ready.then(() => Math.ceil(document.documentElement.scrollHeight))" });
        const height = Math.min(Number(result?.value) || 900, 4000);
        const { data } = await tab.s("Page.captureScreenshot", { format: "png", captureBeyondViewport: true, clip: { x: 0, y: 0, width, height, scale: 1 } }, 45000);
        fs.writeFileSync(file, Buffer.from(data, "base64"));
      } finally {
        await tab.close();
      }
    })(), 60000, "the brand sheet");
  } finally {
    await cdp.close();
  }
}

module.exports = { CAPTURE_DEADLINE_MS, CLEAR_OVERLAYS, SHOTS, MAX_BOXES, launch, withDeadline, openTab, navigate, refusedPage, capture, renderHtml, screenshot, boxesFile, domFolder, measureBoxes, ringColour, groundsFromPixels, brandPage, brandInPage, htmlShot };
